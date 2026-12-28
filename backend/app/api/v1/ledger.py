"""SHA-256 Cryptographic Audit Ledger Explorer & Controlled Tamper Simulation API."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_roles
from app.core.database import get_db
from app.core.ledger import verify_ledger_chain
from app.core.security import ADMIN_ROLES
from app.models.entities import AuditLedger, User
from app.schemas.api_schemas import TamperDemoRequest

router = APIRouter(prefix="/ledger", tags=["Cryptographic Audit Ledger"])


def _serialize_entries(rows: list[AuditLedger]) -> list[dict]:
    return [
        {
            "id": r.id,
            "ledger_code": r.ledger_code,
            "sequence_no": r.sequence_no,
            "transaction_id": r.transaction_id,
            "transaction_type": r.transaction_type,
            "amount": float(r.amount),
            "description": r.description,
            "actor_id": r.actor_id,
            "canonical_payload": r.canonical_payload,
            "previous_hash": r.previous_hash,
            "current_hash": r.current_hash,
            "created_at": r.created_at,
        }
        for r in rows
    ]


@router.get("")
def get_ledger_explorer(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(AuditLedger).order_by(AuditLedger.sequence_no.asc())).scalars().all()
    serialized = _serialize_entries(rows)
    verification = verify_ledger_chain(serialized)

    return {
        "verification": verification,
        "entries": [
            {
                "id": e["id"],
                "ledger_code": e["ledger_code"],
                "sequence_no": e["sequence_no"],
                "transaction_id": e["transaction_id"],
                "transaction_type": e["transaction_type"],
                "amount": e["amount"],
                "description": e["description"],
                "actor_id": e["actor_id"],
                "previous_hash": e["previous_hash"],
                "current_hash": e["current_hash"],
                "created_at": e["created_at"].isoformat(),
            }
            for e in reversed(serialized)
        ],
    }


@router.post("/verify")
def verify_real_ledger(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(AuditLedger).order_by(AuditLedger.sequence_no.asc())).scalars().all()
    return verify_ledger_chain(_serialize_entries(rows))


@router.post("/tamper-demo")
def simulate_tampering_on_disposable_copy(
    payload: TamperDemoRequest,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    """Demonstrate SHA-256 tamper detection on an isolated in-memory disposable copy.

    NEVER modifies or corrupts the real audit_ledger table.
    """
    rows = db.execute(select(AuditLedger).order_by(AuditLedger.sequence_no.asc())).scalars().all()
    disposable_copy = [dict(entry) for entry in _serialize_entries(rows)]

    if not disposable_copy:
        return {"simulation_applied": False, "verification": verify_ledger_chain(disposable_copy)}

    idx = min(max(0, payload.target_sequence_no - 1), len(disposable_copy) - 1)
    target = disposable_copy[idx]
    action_summary = ""

    if payload.tamper_mode == "MODIFY_AMOUNT":
        orig = target["amount"]
        target["amount"] = round(orig + 50000.0, 2)
        action_summary = (
            f"Simulated unauthorized DB edit on disposable copy: changed {target['ledger_code']} "
            f"amount from {orig} to {target['amount']} without recomputing chain."
        )
    elif payload.tamper_mode == "DELETE_ENTRY":
        removed = disposable_copy.pop(idx)
        action_summary = (
            f"Simulated unauthorized row deletion on disposable copy: removed {removed['ledger_code']} "
            f"(seq #{removed['sequence_no']})."
        )
    elif payload.tamper_mode == "BREAK_HASH":
        target["previous_hash"] = "deadbeef" * 8
        action_summary = (
            f"Simulated broken hash link on disposable copy: corrupted previous_hash at {target['ledger_code']}."
        )

    verification = verify_ledger_chain(disposable_copy)
    return {
        "simulation_applied": True,
        "real_ledger_untouched": True,
        "tamper_mode": payload.tamper_mode,
        "action_summary": action_summary,
        "verification": verification,
    }
