"""Inventory Management Portal API (items, batches, FEFO allocation, QR codes, alerts, distributions)."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import uuid
from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.core.database import get_db
from app.core.ledger import append_ledger_entry
from app.core.security import INVENTORY_ROLES
from app.models.entities import (
    Beneficiary,
    Campaign,
    DistributionRecord,
    InventoryAllocation,
    InventoryBatch,
    InventoryItem,
    Notification,
    User,
)
from app.schemas.api_schemas import (
    BatchAdjustRequest,
    FefoDistributeRequest,
    InventoryBatchCreate,
    InventoryItemCreate,
)
from app.services.fefo_engine import BatchInput, run_fefo_allocation
from app.services.pdf_service import generate_qr_png_bytes

router = APIRouter(prefix="/inventory", tags=["Inventory Portal"])


def _compute_batch_status(qty_avail: Decimal, expiry_date: datetime | None, reorder_threshold: Decimal, now: datetime) -> str:
    if qty_avail <= Decimal("0"):
        return "DEPLETED"
    if expiry_date is not None:
        exp = expiry_date.replace(tzinfo=timezone.utc) if expiry_date.tzinfo is None else expiry_date
        if exp < now:
            return "EXPIRED"
        if exp <= now + timedelta(days=30):
            return "EXPIRING_SOON"
    if qty_avail <= reorder_threshold:
        return "LOW"
    return "AVAILABLE"


@router.get("/dashboard")
def get_inventory_dashboard(
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    soon = now + timedelta(days=30)

    items = db.execute(select(InventoryItem).options(joinedload(InventoryItem.batches))).unique().scalars().all()
    batches = db.execute(select(InventoryBatch).options(joinedload(InventoryBatch.item))).scalars().all()
    distributions = db.execute(
        select(DistributionRecord, Beneficiary, InventoryItem)
        .join(Beneficiary, DistributionRecord.beneficiary_id == Beneficiary.id)
        .join(InventoryItem, DistributionRecord.item_id == InventoryItem.id)
        .order_by(DistributionRecord.distributed_at.desc())
        .limit(8)
    ).all()

    total_qty = sum((b.quantity_available for b in batches if not (b.expiry_date and b.expiry_date.replace(tzinfo=timezone.utc) < now)), Decimal("0"))
    expiring_soon = [
        b for b in batches
        if b.quantity_available > 0 and b.expiry_date and now <= (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) <= soon
    ]
    expired = [
        b for b in batches
        if b.quantity_available > 0 and b.expiry_date and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now
    ]

    low_stock_items = []
    for it in items:
        avail = sum(
            (
                b.quantity_available
                for b in it.batches
                if not (b.expiry_date and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now)
            ),
            Decimal("0"),
        )
        if avail <= it.reorder_threshold:
            low_stock_items.append({"id": it.id, "name": it.name, "available": float(avail), "threshold": float(it.reorder_threshold), "unit": it.unit})

    return {
        "kpis": {
            "total_items": len(items),
            "total_available_quantity": float(total_qty),
            "expiring_soon_batches": len(expiring_soon),
            "expired_batches": len(expired),
            "low_stock_items": len(low_stock_items),
            "total_distributions": db.execute(select(func.count(DistributionRecord.id))).scalar_one(),
        },
        "low_stock_list": low_stock_items,
        "recent_distributions": [
            {
                "distribution_code": d.distribution_code,
                "item_name": it.name,
                "unit": it.unit,
                "allocated_quantity": float(d.allocated_quantity),
                "beneficiary_code": ben.beneficiary_code,
                "location": d.location,
                "distributed_at": d.distributed_at.isoformat(),
            }
            for d, ben, it in distributions
        ],
    }


@router.get("/items")
def list_inventory_items(_user: User = Depends(require_roles(*INVENTORY_ROLES)), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    items = db.execute(select(InventoryItem).options(joinedload(InventoryItem.batches)).order_by(InventoryItem.name.asc())).unique().scalars().all()
    result = []
    for it in items:
        usable_qty = sum(
            (
                b.quantity_available
                for b in it.batches
                if not (b.expiry_date and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now)
            ),
            Decimal("0"),
        )
        result.append(
            {
                "id": it.id,
                "sku": it.sku,
                "name": it.name,
                "category": it.category,
                "unit": it.unit,
                "reorder_threshold": float(it.reorder_threshold),
                "storage_requirements": it.storage_requirements,
                "description": it.description,
                "usable_quantity": float(usable_qty),
                "batch_count": len(it.batches),
                "is_low_stock": usable_qty <= it.reorder_threshold,
            }
        )
    return {"items": result}


@router.post("/items", status_code=status.HTTP_201_CREATED)
def create_inventory_item(
    payload: InventoryItemCreate,
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    existing = db.execute(select(InventoryItem).where(InventoryItem.sku == payload.sku.strip().upper())).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Item SKU already exists.")
    item = InventoryItem(
        sku=payload.sku.strip().upper(),
        name=payload.name.strip(),
        category=payload.category.strip(),
        unit=payload.unit.strip(),
        reorder_threshold=payload.reorder_threshold,
        storage_requirements=payload.storage_requirements.strip(),
        description=payload.description.strip(),
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return {"id": item.id, "sku": item.sku, "name": item.name}


@router.get("/batches")
def list_inventory_batches(
    item_id: int | None = None,
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    stmt = select(InventoryBatch).options(joinedload(InventoryBatch.item)).order_by(InventoryBatch.expiry_date.asc())
    if item_id:
        stmt = stmt.where(InventoryBatch.item_id == item_id)
    batches = db.execute(stmt).scalars().all()
    return {
        "items": [
            {
                "id": b.id,
                "batch_code": b.batch_code,
                "item_id": b.item_id,
                "item_name": b.item.name,
                "sku": b.item.sku,
                "unit": b.item.unit,
                "campaign_id": b.campaign_id,
                "quantity_initial": float(b.quantity_initial),
                "quantity_available": float(b.quantity_available),
                "received_date": b.received_date.isoformat(),
                "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
                "storage_location": b.storage_location,
                "status": _compute_batch_status(b.quantity_available, b.expiry_date, b.item.reorder_threshold, now),
                "qr_payload": b.qr_payload,
            }
            for b in batches
        ]
    }


@router.post("/batches", status_code=status.HTTP_201_CREATED)
def create_inventory_batch(
    payload: InventoryBatchCreate,
    user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    item = db.execute(select(InventoryItem).where(InventoryItem.id == payload.item_id)).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Inventory item not found.")

    now = datetime.now(timezone.utc)
    exp = payload.expiry_date
    if exp is not None and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)

    bcode = f"BCH-{item.sku.split('-')[1] if '-' in item.sku else 'GEN'}-{uuid.uuid4().hex[:5].upper()}"
    b_status = _compute_batch_status(payload.quantity_initial, exp, item.reorder_threshold, now)
    batch = InventoryBatch(
        batch_code=bcode,
        item_id=item.id,
        campaign_id=payload.campaign_id,
        quantity_initial=payload.quantity_initial,
        quantity_available=payload.quantity_initial,
        received_date=now,
        expiry_date=exp,
        storage_location=payload.storage_location.strip(),
        status=b_status,
        qr_payload=f"SEVA-BATCH|{bcode}|{item.sku}|{payload.storage_location.strip()}",
    )
    db.add(batch)
    db.flush()

    append_ledger_entry(
        db,
        transaction_id=bcode,
        transaction_type="INVENTORY_BATCH_RECEIVED",
        amount=Decimal("0.00"),
        description=f"Received {payload.quantity_initial} {item.unit} of {item.name} at {payload.storage_location}",
        actor_id=user.id,
        created_at=now,
    )
    db.commit()
    db.refresh(batch)
    return {"id": batch.id, "batch_code": batch.batch_code, "qr_payload": batch.qr_payload, "status": batch.status}


@router.post("/batches/{batch_id}/adjust")
def adjust_batch_quantity(
    batch_id: int,
    payload: BatchAdjustRequest,
    user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    """Audited stock movement endpoint (prevents negative stock and logs to audit ledger)."""
    batch = db.execute(
        select(InventoryBatch).options(joinedload(InventoryBatch.item)).where(InventoryBatch.id == batch_id)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(status_code=404, detail="Batch not found.")

    new_qty = batch.quantity_available + payload.delta_quantity
    if new_qty < Decimal("0"):
        raise HTTPException(status_code=400, detail="Adjustment rejected: stock quantity cannot become negative.")

    now = datetime.now(timezone.utc)
    batch.quantity_available = new_qty
    batch.status = _compute_batch_status(new_qty, batch.expiry_date, batch.item.reorder_threshold, now)

    append_ledger_entry(
        db,
        transaction_id=f"{batch.batch_code}-ADJ-{uuid.uuid4().hex[:4].upper()}",
        transaction_type="INVENTORY_ADJUSTMENT",
        amount=Decimal("0.00"),
        description=f"Adjusted {batch.batch_code} ({batch.item.name}) by {payload.delta_quantity}: {payload.reason}",
        actor_id=user.id,
        created_at=now,
    )
    db.commit()
    return {"batch_code": batch.batch_code, "quantity_available": float(batch.quantity_available), "status": batch.status}


@router.get("/batches/{batch_id}/qr.png")
def get_batch_qr_png(
    batch_id: int,
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    batch = db.execute(select(InventoryBatch).where(InventoryBatch.id == batch_id)).scalar_one_or_none()
    if batch is None:
        raise HTTPException(status_code=404, detail="Batch not found.")
    return Response(content=generate_qr_png_bytes(batch.qr_payload, box_size=7), media_type="image/png")


@router.get("/batches/scan/{code_or_payload:path}")
def scan_batch_qr(
    code_or_payload: str,
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    token = code_or_payload.strip()
    if token.startswith("SEVA-BATCH|"):
        parts = token.split("|")
        batch_code = parts[1] if len(parts) > 1 else token
    else:
        batch_code = token

    batch = db.execute(
        select(InventoryBatch).options(joinedload(InventoryBatch.item)).where(InventoryBatch.batch_code == batch_code)
    ).scalar_one_or_none()
    if batch is None:
        raise HTTPException(status_code=404, detail=f"No batch found matching '{batch_code}'.")

    return {
        "id": batch.id,
        "batch_code": batch.batch_code,
        "item_name": batch.item.name,
        "sku": batch.item.sku,
        "unit": batch.item.unit,
        "quantity_available": float(batch.quantity_available),
        "expiry_date": batch.expiry_date.isoformat() if batch.expiry_date else None,
        "storage_location": batch.storage_location,
        "status": batch.status,
    }


@router.get("/alerts")
def get_inventory_alerts(_user: User = Depends(require_roles(*INVENTORY_ROLES)), db: Session = Depends(get_db)):
    now = datetime.now(timezone.utc)
    soon = now + timedelta(days=30)

    batches = db.execute(select(InventoryBatch).options(joinedload(InventoryBatch.item))).scalars().all()
    items = db.execute(select(InventoryItem).options(joinedload(InventoryItem.batches))).unique().scalars().all()

    expired = []
    expiring_soon = []
    for b in batches:
        if b.quantity_available <= 0 or b.expiry_date is None:
            continue
        exp = b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date
        entry = {
            "id": b.id,
            "batch_code": b.batch_code,
            "item_name": b.item.name,
            "quantity_available": float(b.quantity_available),
            "unit": b.item.unit,
            "expiry_date": exp.isoformat(),
            "days_remaining": (exp - now).days,
            "storage_location": b.storage_location,
        }
        if exp < now:
            expired.append(entry)
        elif exp <= soon:
            expiring_soon.append(entry)

    low_stock = []
    for it in items:
        avail = sum(
            (
                b.quantity_available
                for b in it.batches
                if not (b.expiry_date and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now)
            ),
            Decimal("0"),
        )
        if avail <= it.reorder_threshold:
            low_stock.append(
                {
                    "id": it.id,
                    "sku": it.sku,
                    "name": it.name,
                    "available": float(avail),
                    "reorder_threshold": float(it.reorder_threshold),
                    "unit": it.unit,
                }
            )

    return {
        "expired_batches": sorted(expired, key=lambda x: x["expiry_date"]),
        "expiring_soon_batches": sorted(expiring_soon, key=lambda x: x["expiry_date"]),
        "low_stock_items": low_stock,
    }


@router.post("/fefo/preview")
def preview_fefo_allocation(
    item_id: int,
    requested_quantity: Decimal,
    _user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    """Dry-run FEFO simulation without mutating stock."""
    if requested_quantity <= 0:
        raise HTTPException(status_code=400, detail="requested_quantity must be positive.")
    item = db.execute(select(InventoryItem).where(InventoryItem.id == item_id)).scalar_one_or_none()
    if item is None:
        raise HTTPException(status_code=404, detail="Inventory item not found.")

    batches = db.execute(select(InventoryBatch).where(InventoryBatch.item_id == item_id)).scalars().all()
    batch_map = {b.id: b for b in batches}
    res = run_fefo_allocation(
        [BatchInput(batch_id=b.id, expiry_date=b.expiry_date, available_qty=b.quantity_available) for b in batches],
        requested_quantity,
    )
    return {
        "item_name": item.name,
        "unit": item.unit,
        "requested_quantity": float(requested_quantity),
        "total_allocated": float(res["total_allocated"]),
        "is_full_allocation": res["is_full"],
        "algorithm_used": res["algorithm_used"],
        "c_library_loaded": res["c_library_loaded"],
        "allocations": [
            {
                "batch_id": s.batch_id,
                "batch_code": batch_map[s.batch_id].batch_code,
                "expiry_date": batch_map[s.batch_id].expiry_date.isoformat() if batch_map[s.batch_id].expiry_date else None,
                "storage_location": batch_map[s.batch_id].storage_location,
                "available_before": float(batch_map[s.batch_id].quantity_available),
                "allocated_quantity": float(s.allocated_qty),
                "available_after": float(batch_map[s.batch_id].quantity_available - s.allocated_qty),
            }
            for s in res["slices"]
        ],
    }


@router.post("/distribute", status_code=status.HTTP_201_CREATED)
def execute_fefo_distribution(
    payload: FefoDistributeRequest,
    user: User = Depends(require_roles(*INVENTORY_ROLES)),
    db: Session = Depends(get_db),
):
    """Execute transactional FEFO stock allocation, prevent negative stock, and log to audit ledger."""
    camp = db.execute(select(Campaign).where(Campaign.id == payload.campaign_id)).scalar_one_or_none()
    ben = db.execute(select(Beneficiary).where(Beneficiary.id == payload.beneficiary_id)).scalar_one_or_none()
    item = db.execute(select(InventoryItem).where(InventoryItem.id == payload.item_id)).scalar_one_or_none()
    if camp is None or ben is None or item is None:
        raise HTTPException(status_code=404, detail="Campaign, Beneficiary, or Inventory Item not found.")

    now = datetime.now(timezone.utc)
    # Lock eligible rows on PostgreSQL (`with_for_update`); SQLite uses transactional write lock
    stmt = select(InventoryBatch).where(InventoryBatch.item_id == item.id)
    if db.bind and db.bind.dialect.name == "postgresql":
        stmt = stmt.with_for_update()
    batches = db.execute(stmt).scalars().all()
    batch_map = {b.id: b for b in batches}

    res = run_fefo_allocation(
        [BatchInput(batch_id=b.id, expiry_date=b.expiry_date, available_qty=b.quantity_available) for b in batches],
        payload.requested_quantity,
        now=now,
    )
    if res["total_allocated"] <= Decimal("0"):
        raise HTTPException(status_code=400, detail="Insufficient non-expired stock available for FEFO allocation.")

    dist_code = f"SL-DST-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    dist = DistributionRecord(
        distribution_code=dist_code,
        campaign_id=camp.id,
        beneficiary_id=ben.id,
        item_id=item.id,
        requested_quantity=payload.requested_quantity,
        allocated_quantity=res["total_allocated"],
        location=payload.location.strip(),
        notes=payload.notes.strip(),
        distributed_by=user.id,
        distributed_at=now,
    )
    db.add(dist)
    db.flush()

    allocation_details = []
    for s in res["slices"]:
        b = batch_map[s.batch_id]
        if b.quantity_available - s.allocated_qty < Decimal("0"):
            db.rollback()
            raise HTTPException(status_code=409, detail="Concurrent stock conflict detected. Please retry.")

        b.quantity_available -= s.allocated_qty
        b.status = _compute_batch_status(b.quantity_available, b.expiry_date, item.reorder_threshold, now)

        db.add(
            InventoryAllocation(
                distribution_id=dist.id,
                batch_id=b.id,
                allocated_quantity=s.allocated_qty,
                algorithm_used=res["algorithm_used"],
                batch_expiry_snapshot=b.expiry_date,
                allocated_at=now,
            )
        )
        allocation_details.append(
            {
                "batch_code": b.batch_code,
                "allocated_quantity": float(s.allocated_qty),
                "remaining_in_batch": float(b.quantity_available),
                "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
            }
        )

    append_ledger_entry(
        db,
        transaction_id=dist_code,
        transaction_type="INVENTORY_DISTRIBUTED",
        amount=Decimal("0.00"),
        description=f"FEFO ({res['algorithm_used']}) allocated {res['total_allocated']} {item.unit} of {item.name} to {ben.beneficiary_code}",
        actor_id=user.id,
        created_at=now,
    )

    camp.beneficiaries_reached += ben.household_size

    # Check if item dropped below reorder threshold
    usable_remaining = sum(
        (
            b.quantity_available
            for b in batches
            if not (b.expiry_date and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now)
        ),
        Decimal("0"),
    )
    if usable_remaining <= item.reorder_threshold:
        db.add(
            Notification(
                role_target="INVENTORY_MANAGER",
                title=f"Low Stock Alert: {item.name}",
                message=f"Usable stock dropped to {float(usable_remaining)} {item.unit} (threshold {float(item.reorder_threshold)}).",
                severity="ALERT",
                link_path="/inventory/alerts",
            )
        )

    db.commit()
    return {
        "distribution_code": dist_code,
        "requested_quantity": float(payload.requested_quantity),
        "allocated_quantity": float(res["total_allocated"]),
        "is_full_allocation": res["is_full"],
        "algorithm_used": res["algorithm_used"],
        "allocations": allocation_details,
    }


@router.get("/distributions")
def list_distributions(_user: User = Depends(require_roles(*INVENTORY_ROLES)), db: Session = Depends(get_db)):
    rows = db.execute(
        select(DistributionRecord, Beneficiary, InventoryItem, Campaign)
        .join(Beneficiary, DistributionRecord.beneficiary_id == Beneficiary.id)
        .join(InventoryItem, DistributionRecord.item_id == InventoryItem.id)
        .join(Campaign, DistributionRecord.campaign_id == Campaign.id)
        .options(joinedload(DistributionRecord.allocations))
        .order_by(DistributionRecord.distributed_at.desc())
    ).unique().all()

    batch_lookup = {
        b.id: b.batch_code
        for b in db.execute(select(InventoryBatch)).scalars().all()
    }

    return {
        "items": [
            {
                "id": d.id,
                "distribution_code": d.distribution_code,
                "campaign_title": camp.title,
                "beneficiary_code": ben.beneficiary_code,
                "item_name": it.name,
                "unit": it.unit,
                "requested_quantity": float(d.requested_quantity),
                "allocated_quantity": float(d.allocated_quantity),
                "location": d.location,
                "distributed_at": d.distributed_at.isoformat(),
                "batches_used": [
                    {
                        "batch_code": batch_lookup.get(a.batch_id, str(a.batch_id)),
                        "allocated_quantity": float(a.allocated_quantity),
                        "algorithm_used": a.algorithm_used,
                    }
                    for a in d.allocations
                ],
            }
            for d, ben, it, camp in rows
        ]
    }
