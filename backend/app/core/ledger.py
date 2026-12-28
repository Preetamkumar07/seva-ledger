"""SHA-256 tamper-evident hash-chained audit ledger engine.

Note: Hash chaining provides strong cryptographic tamper detection within the
application's database, though it is not equivalent to a decentralized blockchain.
"""

from datetime import datetime, timezone
from decimal import Decimal
import hashlib
import json
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.entities import AuditLedger

GENESIS_HASH = "0" * 64


def canonical_json(data: dict[str, Any]) -> str:
    """Serialize transaction payload into deterministic canonical JSON."""
    return json.dumps(data, sort_keys=True, separators=(",", ":"), ensure_ascii=True)


def compute_entry_hash(previous_hash: str, canonical_payload: str) -> str:
    """Compute SHA256(previous_hash + canonical_payload)."""
    raw = f"{previous_hash}{canonical_payload}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def build_canonical_payload(
    *,
    sequence_no: int,
    transaction_id: str,
    transaction_type: str,
    amount: Decimal | float | str,
    description: str,
    actor_id: int | None,
    timestamp_iso: str,
) -> str:
    """Build deterministic payload string used for hashing and re-verification."""
    normalized_amount = f"{Decimal(str(amount)):.2f}"
    return canonical_json(
        {
            "sequence_no": sequence_no,
            "transaction_id": transaction_id,
            "transaction_type": transaction_type,
            "amount": normalized_amount,
            "description": description,
            "actor_id": actor_id,
            "timestamp": timestamp_iso,
        }
    )


def append_ledger_entry(
    db: Session,
    *,
    transaction_id: str,
    transaction_type: str,
    amount: Decimal | float | str,
    description: str,
    actor_id: int | None = None,
    created_at: datetime | None = None,
) -> AuditLedger:
    """Append a new immutable entry to the SHA-256 hash chain inside the active transaction."""
    last_entry = db.execute(
        select(AuditLedger).order_by(AuditLedger.sequence_no.desc()).limit(1)
    ).scalar_one_or_none()

    next_seq = 1 if last_entry is None else last_entry.sequence_no + 1
    prev_hash = GENESIS_HASH if last_entry is None else last_entry.current_hash

    raw_ts = created_at or datetime.now(timezone.utc)
    if raw_ts.tzinfo is None:
        raw_ts = raw_ts.replace(tzinfo=timezone.utc)
    ts = raw_ts.astimezone(timezone.utc)
    ts_iso = ts.strftime("%Y-%m-%dT%H:%M:%SZ")

    payload = build_canonical_payload(
        sequence_no=next_seq,
        transaction_id=transaction_id,
        transaction_type=transaction_type,
        amount=amount,
        description=description,
        actor_id=actor_id,
        timestamp_iso=ts_iso,
    )
    curr_hash = compute_entry_hash(prev_hash, payload)

    entry = AuditLedger(
        ledger_code=f"SL-LDG-{next_seq:06d}",
        sequence_no=next_seq,
        transaction_id=transaction_id,
        transaction_type=transaction_type,
        amount=Decimal(f"{Decimal(str(amount)):.2f}"),
        description=description,
        actor_id=actor_id,
        canonical_payload=payload,
        previous_hash=prev_hash,
        current_hash=curr_hash,
        created_at=ts,
    )
    db.add(entry)
    db.flush()
    return entry


def verify_ledger_chain(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """Verify sequence continuity, previous_hash linking, and SHA-256 hash integrity.

    Accepts a list of ordered ledger entry dicts so both the real database ledger
    and disposable tamper-simulation copies can be verified through the exact same logic.
    """
    ordered = sorted(entries, key=lambda e: e["sequence_no"])
    total = len(ordered)
    verified_count = 0
    anomalies: list[dict[str, Any]] = []

    expected_prev = GENESIS_HASH
    expected_seq = 1

    for idx, row in enumerate(ordered):
        seq = row["sequence_no"]
        row_ok = True

        # 1. Detect missing sequence numbers / deleted records
        if seq != expected_seq:
            row_ok = False
            anomalies.append(
                {
                    "sequence_no": seq,
                    "ledger_code": row.get("ledger_code", ""),
                    "issue": "MISSING_SEQUENCE",
                    "detail": f"Expected sequence_no {expected_seq}, found {seq} (possible deleted entry).",
                }
            )

        # 2. Detect broken previous_hash chain link
        if row["previous_hash"] != expected_prev:
            row_ok = False
            anomalies.append(
                {
                    "sequence_no": seq,
                    "ledger_code": row.get("ledger_code", ""),
                    "issue": "BROKEN_CHAIN_LINK",
                    "detail": f"previous_hash mismatch at sequence {seq}.",
                }
            )

        # 3. Recompute canonical payload from current column values to detect field tampering
        ts_val = row["created_at"]
        if isinstance(ts_val, datetime):
            if ts_val.tzinfo is None:
                ts_val = ts_val.replace(tzinfo=timezone.utc)
            ts_iso = ts_val.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        else:
            ts_iso = str(ts_val)

        recomputed_payload = build_canonical_payload(
            sequence_no=seq,
            transaction_id=row["transaction_id"],
            transaction_type=row["transaction_type"],
            amount=row["amount"],
            description=row["description"],
            actor_id=row.get("actor_id"),
            timestamp_iso=ts_iso,
        )
        recomputed_hash = compute_entry_hash(row["previous_hash"], recomputed_payload)

        if recomputed_payload != row["canonical_payload"] or recomputed_hash != row["current_hash"]:
            row_ok = False
            anomalies.append(
                {
                    "sequence_no": seq,
                    "ledger_code": row.get("ledger_code", ""),
                    "issue": "HASH_MISMATCH",
                    "detail": f"Transaction payload or hash tampered at {row.get('ledger_code', seq)}.",
                }
            )

        if row_ok:
            verified_count += 1

        expected_prev = row["current_hash"]
        expected_seq = seq + 1

    status = "LEDGER INTEGRITY VERIFIED" if len(anomalies) == 0 else "TAMPERING DETECTED"
    return {
        "status": status,
        "is_valid": len(anomalies) == 0,
        "total_transactions": total,
        "verified_transactions": verified_count,
        "anomaly_count": len(anomalies),
        "anomalies": anomalies,
        "disclaimer": (
            "SHA-256 hash chaining detects unauthorized modifications, deletions, or "
            "reordering within the ledger database, but is not equivalent to a "
            "decentralized public blockchain."
        ),
    }
