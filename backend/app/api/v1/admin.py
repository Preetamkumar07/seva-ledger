"""Admin Portal API endpoints (command center, donations, campaigns, expenses, beneficiaries, reports, users, AI)."""

from collections import defaultdict
import csv
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from io import StringIO
import re
import uuid
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import require_roles
from app.core.database import get_db
from app.core.ledger import append_ledger_entry
from app.core.security import ADMIN_ROLES
from app.models.entities import (
    Beneficiary,
    Campaign,
    DeliveryProof,
    DistributionRecord,
    Donation,
    Donor,
    Expense,
    InventoryAllocation,
    InventoryBatch,
    InventoryItem,
    ItemDonation,
    Notification,
    ReceiptRecord,
    Role,
    User,
    Volunteer,
    VolunteerTask,
)
from app.schemas.api_schemas import (
    AiAssistantQuery,
    BeneficiaryCreateRequest,
    BeneficiaryUpdateRequest,
    CampaignCreate,
    CampaignUpdate,
    DeliveryAssignRequest,
    DeliveryProofVerifyRequest,
    ExpenseCreateRequest,
    ItemDonationReviewRequest,
    ItemDonationToInventoryRequest,
    UpdateUserRoleRequest,
)
from app.services.ai_assistant import answer_ngo_question
from app.services.delivery_proof_service import (
    get_latest_proof,
    resolve_proof_image_path,
    serialize_delivery_proof,
)
from app.services.pdf_service import build_tabular_report_pdf
from app.services.seed_service import init_clean_system, seed_demo_data

router = APIRouter(prefix="/admin", tags=["Admin Portal"])


@router.get("/dashboard")
def get_admin_dashboard(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    soon_cutoff = now + timedelta(days=30)

    donations = db.execute(select(Donation).options(joinedload(Donation.donor), joinedload(Donation.campaign))).scalars().all()
    expenses = db.execute(select(Expense).options(joinedload(Expense.campaign))).scalars().all()
    campaigns = db.execute(select(Campaign).where(Campaign.status != "ARCHIVED")).scalars().all()

    verified_donations = [d for d in donations if d.status == "VERIFIED"]
    pending_donations = [d for d in donations if d.status in {"PENDING", "INITIATED"}]

    total_donations = sum((d.amount for d in verified_donations), Decimal("0.00"))
    total_expenses = sum((e.amount for e in expenses), Decimal("0.00"))

    registered_donors = db.execute(select(func.count(Donor.id))).scalar_one()
    total_volunteers = db.execute(select(func.count(Volunteer.id))).scalar_one()
    total_beneficiaries = db.execute(select(func.count(Beneficiary.id))).scalar_one()
    open_tasks = db.execute(select(func.count(VolunteerTask.id)).where(VolunteerTask.status == "OPEN")).scalar_one()

    total_stock_qty = db.execute(select(func.coalesce(func.sum(InventoryBatch.quantity_available), 0))).scalar_one()
    expiring_count = db.execute(
        select(func.count(InventoryBatch.id)).where(
            InventoryBatch.quantity_available > 0,
            InventoryBatch.expiry_date.is_not(None),
            InventoryBatch.expiry_date >= now,
            InventoryBatch.expiry_date <= soon_cutoff,
        )
    ).scalar_one()

    monthly_map: dict[str, dict[str, float]] = defaultdict(lambda: {"donations": 0.0, "expenses": 0.0})
    for d in verified_donations:
        monthly_map[d.created_at.strftime("%Y-%m")]["donations"] += float(d.amount)
    for e in expenses:
        monthly_map[e.transaction_date.strftime("%Y-%m")]["expenses"] += float(e.amount)

    expense_cat_map: dict[str, float] = defaultdict(float)
    for e in expenses:
        expense_cat_map[e.category] += float(e.amount)

    recent_txs = sorted(verified_donations, key=lambda x: x.created_at, reverse=True)[:6]
    item_donations = db.execute(
        select(ItemDonation)
        .options(joinedload(ItemDonation.donor), joinedload(ItemDonation.campaign))
        .order_by(ItemDonation.created_at.desc())
    ).scalars().all()
    pending_item_count = sum(1 for it in item_donations if it.status in {"PENDING_REVIEW", "APPROVED", "COLLECTED"})
    all_proofs = db.execute(
        select(DeliveryProof)
        .options(
            joinedload(DeliveryProof.item_donation).joinedload(ItemDonation.donor),
            joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
            joinedload(DeliveryProof.beneficiary),
            joinedload(DeliveryProof.distribution),
        )
        .order_by(DeliveryProof.updated_at.desc())
    ).unique().scalars().all()
    pending_proofs_count = sum(1 for p in all_proofs if p.status == "PROOF_SUBMITTED")
    alert_batches = db.execute(
        select(InventoryBatch, InventoryItem)
        .join(InventoryItem, InventoryBatch.item_id == InventoryItem.id)
        .where(
            InventoryBatch.quantity_available > 0,
            InventoryBatch.expiry_date.is_not(None),
            InventoryBatch.expiry_date <= soon_cutoff,
        )
        .order_by(InventoryBatch.expiry_date.asc())
        .limit(5)
    ).all()

    return {
        "kpis": {
            "total_donations": float(total_donations),
            "total_expenses": float(total_expenses),
            "available_balance": float(total_donations - total_expenses),
            "active_campaigns": sum(1 for c in campaigns if c.status == "ACTIVE"),
            "registered_donors": int(registered_donors),
            "total_volunteers": int(total_volunteers),
            "total_beneficiaries": int(total_beneficiaries),
            "available_inventory_units": float(Decimal(total_stock_qty)),
            "pending_requests": len(pending_donations) + int(open_tasks) + pending_item_count + pending_proofs_count,
            "pending_item_donations": pending_item_count,
            "pending_delivery_proofs": pending_proofs_count,
            "expiring_batches_count": int(expiring_count),
        },
        "monthly_donations": [
            {"month": m, "donations": round(v["donations"], 2), "expenses": round(v["expenses"], 2)}
            for m, v in sorted(monthly_map.items())
        ],
        "expense_distribution": [
            {"category": k, "amount": round(v, 2)} for k, v in expense_cat_map.items()
        ],
        "campaign_performance": [
            {
                "name": c.title[:28] + ("..." if len(c.title) > 28 else ""),
                "target": float(c.target_amount),
                "raised": float(c.raised_amount),
            }
            for c in campaigns
        ],
        "recent_transactions": [
            {
                "donation_code": d.donation_code,
                "donor_name": "Anonymous" if d.is_anonymous else d.donor.full_name,
                "campaign_title": d.campaign.title,
                "amount": float(d.amount),
                "status": d.status,
                "source_type": d.source_type,
                "created_at": d.created_at.isoformat(),
            }
            for d in recent_txs
        ],
        "inventory_alerts": [
            {
                "batch_code": b.batch_code,
                "item_name": item.name,
                "quantity_available": float(b.quantity_available),
                "unit": item.unit,
                "expiry_date": b.expiry_date.isoformat() if b.expiry_date else None,
                "is_expired": bool(
                    b.expiry_date
                    and (b.expiry_date.replace(tzinfo=timezone.utc) if b.expiry_date.tzinfo is None else b.expiry_date) < now
                ),
            }
            for b, item in alert_batches
        ],
        "recent_item_donations": [
            {
                "id": it.id,
                "donation_code": it.donation_code,
                "donor_name": it.donor.full_name,
                "category": it.category,
                "item_name": it.item_name,
                "quantity": float(it.quantity),
                "unit": it.unit,
                "accepted_quantity": float(it.accepted_quantity) if it.accepted_quantity is not None else None,
                "condition": it.condition,
                "donation_method": it.donation_method,
                "status": it.status,
                "created_at": it.created_at.isoformat(),
            }
            for it in item_donations[:6]
        ],
        "delivery_proofs": [serialize_delivery_proof(p, include_admin_fields=True) for p in all_proofs[:10]],
    }


@router.get("/donations")
def list_admin_donations(
    search: str | None = None,
    campaign_id: int | None = None,
    status_filter: str | None = None,
    date_from: str | None = None,
    date_to: str | None = None,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Donation)
        .options(joinedload(Donation.donor), joinedload(Donation.campaign), joinedload(Donation.payment), joinedload(Donation.receipt))
        .order_by(Donation.created_at.desc())
    )
    if campaign_id:
        stmt = stmt.where(Donation.campaign_id == campaign_id)
    if status_filter:
        stmt = stmt.where(Donation.status == status_filter.upper())
    if date_from:
        try:
            dt_from = datetime.fromisoformat(date_from)
            if dt_from.tzinfo is None:
                dt_from = dt_from.replace(tzinfo=timezone.utc)
            stmt = stmt.where(Donation.created_at >= dt_from)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid date_from format; expected ISO date.") from exc
    if date_to:
        try:
            dt_to = datetime.fromisoformat(date_to)
            if len(date_to.strip()) == 10:
                dt_to = dt_to.replace(hour=23, minute=59, second=59)
            if dt_to.tzinfo is None:
                dt_to = dt_to.replace(tzinfo=timezone.utc)
            stmt = stmt.where(Donation.created_at <= dt_to)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid date_to format; expected ISO date.") from exc

    rows = db.execute(stmt).scalars().all()
    if search:
        q = search.strip().lower()
        rows = [
            d
            for d in rows
            if q in d.donation_code.lower()
            or q in d.donor.full_name.lower()
            or q in d.donor.email.lower()
            or q in d.campaign.title.lower()
        ]

    return {
        "items": [
            {
                "id": d.id,
                "donation_code": d.donation_code,
                "donor_name": "Anonymous" if d.is_anonymous else d.donor.full_name,
                "donor_email": d.donor.email,
                "campaign_id": d.campaign_id,
                "campaign_title": d.campaign.title,
                "amount": float(d.amount),
                "status": d.status,
                "source_type": d.source_type,
                "payment_method": d.payment.payment_method if d.payment else "N/A",
                "receipt_number": d.receipt.receipt_number if d.receipt else None,
                "created_at": d.created_at.isoformat(),
            }
            for d in rows
        ]
    }


@router.post("/donations/{donation_id}/verify")
def verify_donation_admin(
    donation_id: int,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    donation = db.execute(
        select(Donation)
        .options(joinedload(Donation.campaign), joinedload(Donation.donor), joinedload(Donation.payment), joinedload(Donation.receipt))
        .where(Donation.id == donation_id)
    ).scalar_one_or_none()
    if donation is None:
        raise HTTPException(status_code=404, detail="Donation not found.")
    if donation.status == "VERIFIED":
        return {"message": "Donation is already verified.", "donation_code": donation.donation_code}
    if donation.payment and donation.payment.status == "FAILED":
        raise HTTPException(status_code=400, detail="Cannot verify a failed payment.")

    now = datetime.now(timezone.utc)
    donation.status = "VERIFIED"
    donation.verified_by = admin_user.id
    donation.verified_at = now
    donation.campaign.raised_amount += donation.amount

    if donation.receipt is None:
        db.add(
            ReceiptRecord(
                receipt_number=f"SL-RCPT-{now.strftime('%Y%m%d')}-{donation.id:04d}",
                donation_id=donation.id,
                issued_to_name="Anonymous Well-Wisher" if donation.is_anonymous else donation.donor.full_name,
                amount=donation.amount,
                is_demo_receipt=True,
                verification_code=f"VER-{uuid.uuid4().hex[:8].upper()}",
                generated_by=admin_user.id,
                generated_at=now,
            )
        )

    ledger = append_ledger_entry(
        db,
        transaction_id=donation.donation_code,
        transaction_type="DONATION_VERIFIED",
        amount=donation.amount,
        description=f"Admin-verified donation to {donation.campaign.title}",
        actor_id=admin_user.id,
        created_at=now,
    )
    db.commit()
    return {"message": "Donation verified and recorded on SHA-256 audit ledger.", "ledger_code": ledger.ledger_code}


@router.get("/donations/export")
def export_donations_csv(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(Donation).options(joinedload(Donation.donor), joinedload(Donation.campaign)).order_by(Donation.created_at.desc())
    ).scalars().all()
    buf = StringIO()
    writer = csv.writer(buf)
    writer.writerow(["Donation Code", "Donor", "Campaign", "Amount (INR)", "Status", "Source", "UTC Timestamp"])
    for d in rows:
        writer.writerow([
            d.donation_code,
            "Anonymous" if d.is_anonymous else d.donor.full_name,
            d.campaign.title,
            f"{float(d.amount):.2f}",
            d.status,
            d.source_type,
            d.created_at.isoformat(),
        ])
    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="seva-ledger-donations.csv"'},
    )


# --- Campaign Management ---
@router.get("/campaigns")
def list_admin_campaigns(_user: User = Depends(require_roles(*ADMIN_ROLES)), db: Session = Depends(get_db)):
    rows = db.execute(select(Campaign).order_by(Campaign.created_at.desc())).scalars().all()
    return {
        "items": [
            {
                "id": c.id,
                "slug": c.slug,
                "title": c.title,
                "category": c.category,
                "description": c.description,
                "image_url": c.image_url,
                "location": c.location,
                "target_amount": float(c.target_amount),
                "raised_amount": float(c.raised_amount),
                "beneficiaries_target": c.beneficiaries_target,
                "beneficiaries_reached": c.beneficiaries_reached,
                "status": c.status,
                "created_at": c.created_at.isoformat(),
            }
            for c in rows
        ]
    }


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
def create_campaign(
    payload: CampaignCreate,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    base_slug = re.sub(r"[^a-z0-9]+", "-", payload.title.lower()).strip("-")[:90]
    slug = f"{base_slug}-{uuid.uuid4().hex[:5]}"
    c = Campaign(
        slug=slug,
        title=payload.title.strip(),
        category=payload.category.strip(),
        description=payload.description.strip(),
        image_url=payload.image_url.strip(),
        location=payload.location.strip(),
        target_amount=payload.target_amount,
        beneficiaries_target=payload.beneficiaries_target,
        status=payload.status.upper(),
        created_by=admin_user.id,
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return {"id": c.id, "slug": c.slug, "title": c.title, "status": c.status}


@router.patch("/campaigns/{campaign_id}")
def update_campaign(
    campaign_id: int,
    payload: CampaignUpdate,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    c = db.execute(select(Campaign).where(Campaign.id == campaign_id)).scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    for field, val in payload.model_dump(exclude_none=True).items():
        setattr(c, field, val)
    db.commit()
    return {"id": c.id, "title": c.title, "status": c.status}


@router.delete("/campaigns/{campaign_id}")
def delete_or_archive_campaign(
    campaign_id: int,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    c = db.execute(select(Campaign).where(Campaign.id == campaign_id)).scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")

    has_donations = db.execute(select(func.count(Donation.id)).where(Donation.campaign_id == c.id)).scalar_one() > 0
    has_expenses = db.execute(select(func.count(Expense.id)).where(Expense.campaign_id == c.id)).scalar_one() > 0
    if has_donations or has_expenses:
        c.status = "ARCHIVED"
        db.commit()
        return {"action": "ARCHIVED", "message": "Campaign has linked financial records and was safely archived instead of deleted."}

    db.delete(c)
    db.commit()
    return {"action": "DELETED", "message": "Campaign with no financial records was deleted."}


# --- Expense Management ---
@router.get("/expenses")
def list_expenses(_user: User = Depends(require_roles(*ADMIN_ROLES)), db: Session = Depends(get_db)):
    rows = db.execute(
        select(Expense).options(joinedload(Expense.campaign)).order_by(Expense.transaction_date.desc())
    ).scalars().all()
    return {
        "items": [
            {
                "id": e.id,
                "expense_code": e.expense_code,
                "campaign_id": e.campaign_id,
                "campaign_title": e.campaign.title,
                "category": e.category,
                "amount": float(e.amount),
                "vendor_name": e.vendor_name,
                "description": e.description,
                "document_ref": e.document_ref,
                "transaction_date": e.transaction_date.isoformat(),
                "is_simulated": e.is_simulated,
            }
            for e in rows
        ]
    }


@router.post("/expenses", status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreateRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    camp = db.execute(select(Campaign).where(Campaign.id == payload.campaign_id)).scalar_one_or_none()
    if camp is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")

    tx_date = payload.transaction_date or datetime.now(timezone.utc)
    if tx_date.tzinfo is None:
        tx_date = tx_date.replace(tzinfo=timezone.utc)

    count = db.execute(select(func.count(Expense.id))).scalar_one() + 1
    exp_code = f"SL-EXP-2026-{count:04d}-{uuid.uuid4().hex[:3].upper()}"
    exp = Expense(
        expense_code=exp_code,
        campaign_id=camp.id,
        category=payload.category.strip(),
        amount=payload.amount,
        vendor_name=payload.vendor_name.strip(),
        description=payload.description.strip(),
        document_ref=payload.document_ref.strip(),
        transaction_date=tx_date,
        recorded_by=admin_user.id,
        is_simulated=False,
    )
    db.add(exp)
    db.flush()

    ledger = append_ledger_entry(
        db,
        transaction_id=exp_code,
        transaction_type="EXPENSE_RECORDED",
        amount=payload.amount,
        description=f"{payload.category} — {payload.vendor_name} ({camp.title})",
        actor_id=admin_user.id,
        created_at=tx_date,
    )
    db.commit()
    return {"id": exp.id, "expense_code": exp.expense_code, "ledger_code": ledger.ledger_code}


# --- Beneficiary Management ---
@router.get("/beneficiaries")
def list_beneficiaries(
    _user: User = Depends(require_roles(*ADMIN_ROLES, "INVENTORY_MANAGER")),
    db: Session = Depends(get_db),
):
    rows = db.execute(select(Beneficiary).order_by(Beneficiary.created_at.desc())).scalars().all()
    dist_counts = dict(
        db.execute(
            select(DistributionRecord.beneficiary_id, func.count(DistributionRecord.id)).group_by(DistributionRecord.beneficiary_id)
        ).all()
    )
    return {
        "items": [
            {
                "id": b.id,
                "beneficiary_code": b.beneficiary_code,
                "full_name": b.full_name,
                "support_category": b.support_category,
                "location": b.location,
                "district": b.district,
                "household_size": b.household_size,
                "status": b.status,
                "notes": b.notes,
                "distributions_count": int(dist_counts.get(b.id, 0)),
                "created_at": b.created_at.isoformat(),
            }
            for b in rows
        ]
    }


@router.post("/beneficiaries", status_code=status.HTTP_201_CREATED)
def create_beneficiary(
    payload: BeneficiaryCreateRequest,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    count = db.execute(select(func.count(Beneficiary.id))).scalar_one() + 1
    code = f"SL-BEN-{count:03d}-{uuid.uuid4().hex[:3].upper()}"
    b = Beneficiary(
        beneficiary_code=code,
        full_name=payload.full_name.strip(),
        support_category=payload.support_category.strip(),
        location=payload.location.strip(),
        district=payload.district.strip(),
        household_size=payload.household_size,
        status=payload.status.upper(),
        notes=payload.notes.strip(),
    )
    db.add(b)
    db.commit()
    db.refresh(b)
    return {"id": b.id, "beneficiary_code": b.beneficiary_code}


@router.patch("/beneficiaries/{beneficiary_id}")
def update_beneficiary(
    beneficiary_id: int,
    payload: BeneficiaryUpdateRequest,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    b = db.execute(select(Beneficiary).where(Beneficiary.id == beneficiary_id)).scalar_one_or_none()
    if b is None:
        raise HTTPException(status_code=404, detail="Beneficiary not found.")
    for k, v in payload.model_dump(exclude_none=True).items():
        setattr(b, k, v)
    db.commit()
    return {"id": b.id, "beneficiary_code": b.beneficiary_code, "status": b.status}


# --- PDF Reports ---
@router.get("/reports/{report_type}.pdf")
def generate_admin_pdf_report(
    report_type: str,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    rtype = report_type.lower()

    if rtype == "donations":
        rows = db.execute(
            select(Donation).options(joinedload(Donation.donor), joinedload(Donation.campaign)).order_by(Donation.created_at.desc())
        ).scalars().all()
        total = sum((d.amount for d in rows if d.status == "VERIFIED"), Decimal("0.00"))
        pdf = build_tabular_report_pdf(
            report_title="Donations Audit Report",
            subtitle="All Verified and Pending Contributions",
            summary_lines=[
                ("Total Records", str(len(rows))),
                ("Total Verified Donations", f"INR {float(total):,.2f}"),
            ],
            headers=["Code", "Donor", "Campaign", "Amount (INR)", "Status", "Source"],
            rows=[
                [
                    d.donation_code,
                    "Anonymous" if d.is_anonymous else d.donor.full_name,
                    d.campaign.title[:28],
                    f"{float(d.amount):,.2f}",
                    d.status,
                    d.source_type,
                ]
                for d in rows
            ],
            col_widths_mm=[34, 30, 44, 24, 22, 28],
        )
    elif rtype == "expenses":
        rows = db.execute(
            select(Expense).options(joinedload(Expense.campaign)).order_by(Expense.transaction_date.desc())
        ).scalars().all()
        total = sum((e.amount for e in rows), Decimal("0.00"))
        pdf = build_tabular_report_pdf(
            report_title="Expense Utilization Report",
            subtitle="Recorded Campaign Expenditures",
            summary_lines=[
                ("Total Expense Entries", str(len(rows))),
                ("Total Disbursed", f"INR {float(total):,.2f}"),
            ],
            headers=["Code", "Campaign", "Category", "Vendor", "Amount (INR)", "Date"],
            rows=[
                [
                    e.expense_code,
                    e.campaign.title[:28],
                    e.category,
                    e.vendor_name[:22],
                    f"{float(e.amount):,.2f}",
                    e.transaction_date.strftime("%Y-%m-%d"),
                ]
                for e in rows
            ],
            col_widths_mm=[32, 42, 30, 32, 24, 22],
        )
    elif rtype == "campaigns":
        rows = db.execute(select(Campaign).order_by(Campaign.created_at.desc())).scalars().all()
        pdf = build_tabular_report_pdf(
            report_title="Campaign Performance Report",
            subtitle="Funding Goals vs Verified Progress",
            summary_lines=[("Total Campaigns", str(len(rows)))],
            headers=["Campaign", "Category", "Target (INR)", "Raised (INR)", "Beneficiaries", "Status"],
            rows=[
                [
                    c.title[:34],
                    c.category,
                    f"{float(c.target_amount):,.0f}",
                    f"{float(c.raised_amount):,.0f}",
                    f"{c.beneficiaries_reached}/{c.beneficiaries_target}",
                    c.status,
                ]
                for c in rows
            ],
            col_widths_mm=[50, 30, 26, 26, 26, 24],
        )
    elif rtype == "financial-summary":
        verified = db.execute(select(func.coalesce(func.sum(Donation.amount), 0)).where(Donation.status == "VERIFIED")).scalar_one()
        exp_sum = db.execute(select(func.coalesce(func.sum(Expense.amount), 0))).scalar_one()
        camps = db.execute(select(Campaign)).scalars().all()
        pdf = build_tabular_report_pdf(
            report_title="Financial Summary Report",
            subtitle="NGO Consolidated Fund Balance & Campaign Breakdown",
            summary_lines=[
                ("Total Verified Donations", f"INR {float(Decimal(verified)):,.2f}"),
                ("Total Recorded Expenses", f"INR {float(Decimal(exp_sum)):,.2f}"),
                ("Net Available Balance", f"INR {float(Decimal(verified) - Decimal(exp_sum)):,.2f}"),
            ],
            headers=["Campaign", "Status", "Raised (INR)", "Target (INR)", "% Funded"],
            rows=[
                [
                    c.title[:44],
                    c.status,
                    f"{float(c.raised_amount):,.2f}",
                    f"{float(c.target_amount):,.2f}",
                    f"{round(float(c.raised_amount / c.target_amount) * 100, 1) if c.target_amount else 0}%",
                ]
                for c in camps
            ],
            col_widths_mm=[64, 24, 34, 34, 26],
        )
    elif rtype == "inventory":
        batches = db.execute(
            select(InventoryBatch, InventoryItem).join(InventoryItem, InventoryBatch.item_id == InventoryItem.id).order_by(InventoryBatch.expiry_date.asc())
        ).all()
        pdf = build_tabular_report_pdf(
            report_title="Inventory & Batch Expiry Report",
            subtitle="FEFO Batch Stock Snapshot",
            summary_lines=[("Total Active/Historical Batches", str(len(batches)))],
            headers=["Batch Code", "Item", "Avail / Init", "Expiry Date", "Location", "Status"],
            rows=[
                [
                    b.batch_code,
                    it.name[:28],
                    f"{float(b.quantity_available):g}/{float(b.quantity_initial):g} {it.unit}",
                    b.expiry_date.strftime("%Y-%m-%d") if b.expiry_date else "No Expiry",
                    b.storage_location[:24],
                    b.status,
                ]
                for b, it in batches
            ],
            col_widths_mm=[28, 40, 28, 24, 36, 26],
        )
    elif rtype == "volunteers":
        vols = db.execute(select(Volunteer).options(joinedload(Volunteer.user), joinedload(Volunteer.skills))).unique().scalars().all()
        pdf = build_tabular_report_pdf(
            report_title="Volunteer Activity Report",
            subtitle="Registered Field Force, Skills & Logged Hours",
            summary_lines=[("Total Registered Volunteers", str(len(vols)))],
            headers=["Name", "Location", "Availability", "Hours", "Skills", "Status"],
            rows=[
                [
                    v.user.full_name,
                    v.preferred_location[:24],
                    v.availability,
                    f"{float(v.total_hours):.1f}h",
                    ", ".join(s.skill_name for s in v.skills)[:40],
                    v.status,
                ]
                for v in vols
            ],
            col_widths_mm=[32, 32, 24, 18, 54, 22],
        )
    else:
        raise HTTPException(status_code=400, detail="Unsupported report type.")

    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="seva-ledger-{rtype}-report.pdf"'},
    )


# --- User & Role Management ---
@router.get("/users")
def list_users(_user: User = Depends(require_roles(*ADMIN_ROLES)), db: Session = Depends(get_db)):
    users = db.execute(select(User).options(joinedload(User.role)).order_by(User.created_at.desc())).scalars().all()
    roles = db.execute(select(Role)).scalars().all()
    return {
        "items": [
            {
                "id": u.id,
                "email": u.email,
                "full_name": u.full_name,
                "phone": u.phone,
                "role": u.role.name,
                "is_active": u.is_active,
                "created_at": u.created_at.isoformat(),
            }
            for u in users
        ],
        "roles": [{"id": r.id, "name": r.name, "description": r.description} for r in roles],
    }


@router.patch("/users/{user_id}")
def update_user_role(
    user_id: int,
    payload: UpdateUserRoleRequest,
    current_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    target = db.execute(select(User).where(User.id == user_id)).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if target.id == current_user.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own active Admin session.")

    role = db.execute(select(Role).where(Role.name == payload.role_name.upper())).scalar_one_or_none()
    if role is None:
        raise HTTPException(status_code=400, detail="Unknown role name.")
    target.role_id = role.id
    if payload.is_active is not None:
        target.is_active = payload.is_active
    db.commit()
    return {"id": target.id, "email": target.email, "role": role.name, "is_active": target.is_active}


# --- AI NGO Assistant ---
@router.post("/ai/ask")
async def ask_ai_assistant(
    payload: AiAssistantQuery,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return await answer_ngo_question(db, payload.question)


# --- Demo Reset & Clean Slate ---
@router.post("/settings/reset-demo")
def reset_demo_database(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return seed_demo_data(db, reset=True)


@router.post("/settings/clean-slate")
def reset_clean_slate(
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    return init_clean_system(db, reset=True)


# --- Physical Item Donations Management ---
@router.get("/item-donations")
def list_admin_item_donations(
    status_filter: str | None = None,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    stmt = (
        select(ItemDonation)
        .options(
            joinedload(ItemDonation.donor),
            joinedload(ItemDonation.campaign),
            joinedload(ItemDonation.inventory_batch),
            joinedload(ItemDonation.delivery_proofs).joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
        )
        .order_by(ItemDonation.created_at.desc())
    )
    if status_filter:
        stmt = stmt.where(ItemDonation.status == status_filter.upper())
    rows = db.execute(stmt).unique().scalars().all()
    items_out = []
    for it in rows:
        latest_proof = get_latest_proof(it)
        delivery_status = latest_proof.status if latest_proof else ("PENDING_DELIVERY" if it.status == "ADDED_TO_INVENTORY" else None)
        items_out.append(
            {
                "id": it.id,
                "donation_code": it.donation_code,
                "donor_name": it.donor.full_name,
                "donor_email": it.donor.email,
                "donor_phone": it.donor.phone,
                "campaign_id": it.campaign_id,
                "campaign_title": it.campaign.title if it.campaign else "General NGO Relief Pool",
                "category": it.category,
                "item_name": it.item_name,
                "quantity": float(it.quantity),
                "unit": it.unit,
                "accepted_quantity": float(it.accepted_quantity) if it.accepted_quantity is not None else None,
                "condition": it.condition,
                "notes": it.notes,
                "donation_method": it.donation_method,
                "pickup_address": it.pickup_address,
                "pickup_contact": it.pickup_contact,
                "status": it.status,
                "batch_code": it.inventory_batch.batch_code if it.inventory_batch else None,
                "batch_available_quantity": float(it.inventory_batch.quantity_available) if it.inventory_batch else None,
                "delivery_status": delivery_status,
                "proof_code": latest_proof.proof_code if latest_proof else None,
                "assigned_volunteer_name": (
                    latest_proof.volunteer.user.full_name
                    if latest_proof and latest_proof.volunteer and latest_proof.volunteer.user
                    else None
                ),
                "beneficiary_reference_id": latest_proof.beneficiary_reference_id if latest_proof else None,
                "created_at": it.created_at.isoformat(),
            }
        )
    return {"items": items_out}


@router.post("/item-donations/{item_donation_id}/review")
def review_item_donation(
    item_donation_id: int,
    payload: ItemDonationReviewRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    it = db.execute(select(ItemDonation).where(ItemDonation.id == item_donation_id)).scalar_one_or_none()
    if it is None:
        raise HTTPException(status_code=404, detail="Item donation not found.")
    if it.status == "ADDED_TO_INVENTORY":
        raise HTTPException(status_code=400, detail="Item donation has already been added to inventory.")

    now = datetime.now(timezone.utc)
    if payload.notes is not None and payload.notes.strip():
        it.notes = payload.notes.strip()
    it.reviewed_by = admin_user.id
    it.reviewed_at = now

    if payload.action == "APPROVE":
        it.status = "APPROVED"
    elif payload.action == "REJECT":
        it.status = "REJECTED"
    elif payload.action == "COLLECT":
        if it.status == "REJECTED":
            raise HTTPException(status_code=400, detail="Cannot collect a rejected item donation.")
        it.status = "COLLECTED"
        it.collected_at = now
        it.accepted_quantity = payload.accepted_quantity or it.quantity

    db.commit()
    return {
        "id": it.id,
        "donation_code": it.donation_code,
        "status": it.status,
        "accepted_quantity": float(it.accepted_quantity) if it.accepted_quantity is not None else None,
    }


@router.post("/item-donations/{item_donation_id}/add-to-inventory")
def add_item_donation_to_inventory(
    item_donation_id: int,
    payload: ItemDonationToInventoryRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    it = db.execute(select(ItemDonation).where(ItemDonation.id == item_donation_id)).scalar_one_or_none()
    if it is None:
        raise HTTPException(status_code=404, detail="Item donation not found.")
    if it.status == "REJECTED":
        raise HTTPException(status_code=400, detail="Rejected item donations cannot be stocked into inventory.")
    if it.status == "ADDED_TO_INVENTORY" and it.inventory_batch_id is not None:
        raise HTTPException(status_code=400, detail="This item donation has already been stocked into inventory.")

    now = datetime.now(timezone.utc)
    inv_item = None
    if payload.inventory_item_id:
        inv_item = db.execute(select(InventoryItem).where(InventoryItem.id == payload.inventory_item_id)).scalar_one_or_none()
    if inv_item is None:
        inv_item = db.execute(
            select(InventoryItem).where(func.lower(InventoryItem.name) == it.item_name.strip().lower())
        ).scalar_one_or_none()
    if inv_item is None:
        sku = f"SKU-DON-{uuid.uuid4().hex[:5].upper()}"
        inv_item = InventoryItem(
            sku=sku,
            name=it.item_name.strip(),
            category=it.category.strip(),
            unit=it.unit.strip(),
            reorder_threshold=Decimal("10.00"),
            storage_requirements="Dry Ambient",
            description=f"Stocked from donor physical item contribution ({it.category}).",
        )
        db.add(inv_item)
        db.flush()

    exp = payload.expiry_date
    if exp is not None and exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)

    bcode = f"BCH-ITM-{uuid.uuid4().hex[:5].upper()}"
    batch = InventoryBatch(
        batch_code=bcode,
        item_id=inv_item.id,
        campaign_id=it.campaign_id,
        quantity_initial=payload.accepted_quantity,
        quantity_available=payload.accepted_quantity,
        received_date=now,
        expiry_date=exp,
        storage_location=payload.storage_location.strip(),
        status="AVAILABLE",
        qr_payload=f"SEVA-BATCH|{bcode}|{inv_item.sku}|{payload.storage_location.strip()}",
    )
    db.add(batch)
    db.flush()

    it.accepted_quantity = payload.accepted_quantity
    it.collected_at = it.collected_at or now
    it.reviewed_by = it.reviewed_by or admin_user.id
    it.reviewed_at = it.reviewed_at or now
    it.inventory_batch_id = batch.id
    it.status = "ADDED_TO_INVENTORY"

    proof_code = f"SL-PRF-{now.strftime('%Y')}-{uuid.uuid4().hex[:6].upper()}"
    db.add(
        DeliveryProof(
            proof_code=proof_code,
            item_donation_id=it.id,
            item_name=inv_item.name,
            assigned_quantity=payload.accepted_quantity,
            unit=inv_item.unit,
            delivery_location=payload.storage_location.strip(),
            status="PENDING_DELIVERY",
        )
    )

    ledger = append_ledger_entry(
        db,
        transaction_id=it.donation_code,
        transaction_type="ITEM_DONATION_STOCKED",
        amount=Decimal("0.00"),
        description=f"Added {payload.accepted_quantity} {inv_item.unit} of {inv_item.name} ({it.condition}) to inventory batch {bcode}",
        actor_id=admin_user.id,
        created_at=now,
    )
    db.commit()

    return {
        "donation_code": it.donation_code,
        "status": it.status,
        "accepted_quantity": float(payload.accepted_quantity),
        "batch_code": batch.batch_code,
        "inventory_item_name": inv_item.name,
        "proof_code": proof_code,
        "delivery_status": "PENDING_DELIVERY",
        "ledger_code": ledger.ledger_code,
    }


@router.post("/item-donations/{item_donation_id}/assign-delivery")
def assign_delivery_for_item_donation(
    item_donation_id: int,
    payload: DeliveryAssignRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    """Assign an ADDED_TO_INVENTORY physical donation to a volunteer & beneficiary cohort."""
    it = db.execute(
        select(ItemDonation)
        .options(
            joinedload(ItemDonation.inventory_batch),
            joinedload(ItemDonation.campaign),
            joinedload(ItemDonation.delivery_proofs),
        )
        .where(ItemDonation.id == item_donation_id)
    ).unique().scalar_one_or_none()
    if it is None:
        raise HTTPException(status_code=404, detail="Item donation not found.")
    if it.status != "ADDED_TO_INVENTORY" or it.inventory_batch is None:
        raise HTTPException(status_code=400, detail="Item donation must be added to inventory before assigning delivery.")

    vol = db.execute(
        select(Volunteer).options(joinedload(Volunteer.user)).where(Volunteer.id == payload.volunteer_id)
    ).unique().scalar_one_or_none()
    if vol is None:
        raise HTTPException(status_code=404, detail="Volunteer not found.")

    ben = db.execute(select(Beneficiary).where(Beneficiary.id == payload.beneficiary_id)).scalar_one_or_none()
    if ben is None:
        raise HTTPException(status_code=404, detail="Beneficiary not found.")

    batch = it.inventory_batch
    if batch.quantity_available < payload.quantity:
        raise HTTPException(
            status_code=400,
            detail=f"Requested {payload.quantity} {it.unit} exceeds available stock ({batch.quantity_available} {it.unit}).",
        )

    campaign_id = payload.campaign_id or it.campaign_id
    if campaign_id is None:
        fallback_camp = db.execute(
            select(Campaign).where(Campaign.status != "ARCHIVED").order_by(Campaign.id.asc())
        ).scalars().first()
        if fallback_camp is None:
            raise HTTPException(status_code=400, detail="Create at least one active campaign before dispatching delivery.")
        campaign_id = fallback_camp.id

    now = datetime.now(timezone.utc)
    batch.quantity_available -= payload.quantity
    if batch.quantity_available <= Decimal("0"):
        batch.status = "DEPLETED"

    dist_code = f"SL-DST-{now.strftime('%Y%m%d')}-{uuid.uuid4().hex[:5].upper()}"
    dist = DistributionRecord(
        distribution_code=dist_code,
        campaign_id=campaign_id,
        beneficiary_id=ben.id,
        item_id=batch.item_id,
        requested_quantity=payload.quantity,
        allocated_quantity=payload.quantity,
        location=payload.delivery_location.strip(),
        notes=payload.notes.strip() or f"Volunteer delivery for {it.donation_code}",
        distributed_by=admin_user.id,
        distributed_at=now,
    )
    db.add(dist)
    db.flush()

    db.add(
        InventoryAllocation(
            distribution_id=dist.id,
            batch_id=batch.id,
            allocated_quantity=payload.quantity,
            algorithm_used="DIRECT_DONATION_DISPATCH",
            batch_expiry_snapshot=batch.expiry_date,
            allocated_at=now,
        )
    )

    vtask = VolunteerTask(
        campaign_id=campaign_id,
        title=f"Deliver {it.item_name} ({it.donation_code})",
        description=f"Deliver {float(payload.quantity):g} {it.unit} of {it.item_name} to {ben.beneficiary_code} at {payload.delivery_location.strip()}.",
        required_skills_json='["Logistics", "Field Distribution"]',
        preferred_location=payload.delivery_location.strip(),
        priority="HIGH",
        assigned_volunteer_id=vol.id,
        match_score=100.0,
        match_explanation="Assigned directly by NGO Admin for physical donation delivery.",
        estimated_hours=Decimal("2.00"),
        status="ASSIGNED",
        due_date=now,
    )
    db.add(vtask)
    db.flush()

    proof = get_latest_proof(it)
    if proof is not None and proof.status == "PENDING_DELIVERY":
        proof.distribution_id = dist.id
        proof.volunteer_task_id = vtask.id
        proof.volunteer_id = vol.id
        proof.beneficiary_id = ben.id
        proof.beneficiary_reference_id = ben.beneficiary_code
        proof.assigned_quantity = payload.quantity
        proof.delivery_location = payload.delivery_location.strip()
        proof.assigned_at = now
        proof.status = "ASSIGNED_TO_VOLUNTEER"
    else:
        proof_code = f"SL-PRF-{now.strftime('%Y')}-{uuid.uuid4().hex[:6].upper()}"
        proof = DeliveryProof(
            proof_code=proof_code,
            item_donation_id=it.id,
            distribution_id=dist.id,
            volunteer_task_id=vtask.id,
            volunteer_id=vol.id,
            beneficiary_id=ben.id,
            beneficiary_reference_id=ben.beneficiary_code,
            item_name=it.item_name,
            assigned_quantity=payload.quantity,
            unit=it.unit,
            delivery_location=payload.delivery_location.strip(),
            assigned_at=now,
            status="ASSIGNED_TO_VOLUNTEER",
        )
        db.add(proof)
    db.flush()

    append_ledger_entry(
        db,
        transaction_id=proof.proof_code,
        transaction_type="DELIVERY_TASK_ASSIGNED",
        amount=Decimal("0.00"),
        description=f"Assigned {float(payload.quantity):g} {it.unit} of {it.item_name} ({it.donation_code}) to {vol.user.full_name} for {ben.beneficiary_code}",
        actor_id=admin_user.id,
        created_at=now,
    )

    db.add(
        Notification(
            user_id=vol.user_id,
            title=f"Delivery Task Assigned: {it.donation_code}",
            message=f"Deliver {float(payload.quantity):g} {it.unit} of {it.item_name} to {ben.beneficiary_code} ({payload.delivery_location.strip()}).",
            severity="INFO",
            link_path="/volunteer",
        )
    )
    db.commit()

    return {
        "proof_code": proof.proof_code,
        "donation_code": it.donation_code,
        "distribution_code": dist.distribution_code,
        "volunteer_name": vol.user.full_name,
        "beneficiary_reference_id": ben.beneficiary_code,
        "status": proof.status,
    }


@router.get("/delivery-proofs")
def list_admin_delivery_proofs(
    status_filter: str | None = None,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    stmt = (
        select(DeliveryProof)
        .options(
            joinedload(DeliveryProof.item_donation).joinedload(ItemDonation.donor),
            joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
            joinedload(DeliveryProof.beneficiary),
            joinedload(DeliveryProof.distribution),
        )
        .order_by(DeliveryProof.updated_at.desc())
    )
    if status_filter:
        stmt = stmt.where(DeliveryProof.status == status_filter.upper())
    rows = db.execute(stmt).unique().scalars().all()
    return {"items": [serialize_delivery_proof(p, include_admin_fields=True) for p in rows]}


@router.get("/delivery-proofs/{proof_id}/image")
def get_admin_delivery_proof_image(
    proof_id: int,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    proof = db.execute(select(DeliveryProof).where(DeliveryProof.id == proof_id)).scalar_one_or_none()
    if proof is None:
        raise HTTPException(status_code=404, detail="Delivery proof record not found.")
    img_path = resolve_proof_image_path(proof.image_storage_path)
    return FileResponse(
        path=img_path,
        media_type=proof.image_mime_type or "image/jpeg",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/delivery-proofs/{proof_id}/verify")
def verify_delivery_proof_admin(
    proof_id: int,
    payload: DeliveryProofVerifyRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    """Approve or reject a submitted volunteer delivery proof and notify donor/volunteer."""
    proof = db.execute(
        select(DeliveryProof)
        .options(
            joinedload(DeliveryProof.item_donation).joinedload(ItemDonation.donor),
            joinedload(DeliveryProof.item_donation).joinedload(ItemDonation.campaign),
            joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
            joinedload(DeliveryProof.beneficiary),
            joinedload(DeliveryProof.volunteer_task),
            joinedload(DeliveryProof.distribution),
        )
        .where(DeliveryProof.id == proof_id)
    ).unique().scalar_one_or_none()
    if proof is None:
        raise HTTPException(status_code=404, detail="Delivery proof not found.")
    if proof.status != "PROOF_SUBMITTED" or not proof.image_storage_path:
        raise HTTPException(status_code=400, detail="Only submitted proofs with an uploaded photograph can be reviewed.")

    now = datetime.now(timezone.utc)
    item_don = proof.item_donation
    remarks = payload.remarks.strip()

    if payload.action == "REJECT":
        if not remarks:
            raise HTTPException(status_code=400, detail="Please enter verification remarks explaining why the proof was rejected.")
        proof.status = "REJECTED"
        proof.admin_remarks = remarks
        proof.verified_by = admin_user.id
        proof.verified_at = now
        if proof.volunteer_task:
            proof.volunteer_task.status = "IN_PROGRESS"

        if proof.volunteer:
            db.add(
                Notification(
                    user_id=proof.volunteer.user_id,
                    title=f"Delivery Proof Rejected ({item_don.donation_code})",
                    message=f"Admin remarks: {remarks}. Please re-upload corrected delivery proof.",
                    severity="ALERT",
                    link_path="/volunteer",
                )
            )
        db.commit()
        return {"proof_code": proof.proof_code, "status": proof.status, "admin_remarks": proof.admin_remarks}

    # APPROVE
    proof.status = "VERIFIED"
    proof.admin_remarks = remarks or "Verified and approved by NGO Administrator."
    proof.verified_by = admin_user.id
    proof.verified_at = now

    # Record verified beneficiary reach on linked campaign if available
    target_campaign = item_don.campaign
    if target_campaign is None and proof.distribution:
        target_campaign = db.execute(select(Campaign).where(Campaign.id == proof.distribution.campaign_id)).scalar_one_or_none()
    if target_campaign and proof.beneficiary:
        target_campaign.beneficiaries_reached += proof.beneficiary.household_size

    ledger = append_ledger_entry(
        db,
        transaction_id=item_don.donation_code,
        transaction_type="DELIVERY_PROOF_VERIFIED",
        amount=Decimal("0.00"),
        description=f"Verified delivery of {float(proof.delivered_quantity or proof.assigned_quantity):g} {proof.unit} {proof.item_name} to {proof.beneficiary_reference_id} (Proof {proof.proof_code})",
        actor_id=admin_user.id,
        created_at=now,
    )

    # Notify relevant donor user (linked via donor.user_id or matching registered email)
    donor_user_id = item_don.donor.user_id if item_don and item_don.donor else None
    if donor_user_id is None and item_don and item_don.donor:
        matched_user = db.execute(
            select(User).where(func.lower(User.email) == item_don.donor.email.lower())
        ).scalar_one_or_none()
        if matched_user:
            donor_user_id = matched_user.id
            item_don.donor.user_id = matched_user.id

    if donor_user_id is not None:
        db.add(
            Notification(
                user_id=donor_user_id,
                title=f"Delivery Verified: {item_don.donation_code}",
                message="Great news! Your donated items have reached their beneficiary. View your delivery proof in your SEVA-LEDGER dashboard.",
                severity="SUCCESS",
                link_path=f"/donate?track_item={item_don.donation_code}#history",
            )
        )

    db.commit()
    return {
        "proof_code": proof.proof_code,
        "status": proof.status,
        "admin_remarks": proof.admin_remarks,
        "ledger_code": ledger.ledger_code,
    }
