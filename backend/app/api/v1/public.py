"""Public Portal API endpoints (landing stats, campaigns, sandbox donate, tracking, transparency)."""

from collections import defaultdict
from datetime import datetime, timezone
from decimal import Decimal
import json
import re
import uuid
from fastapi import APIRouter, Depends, HTTPException, Response, status
from fastapi.responses import FileResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, get_optional_user
from app.core.database import engine, get_db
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
    InventoryItem,
    ItemDonation,
    Notification,
    Payment,
    ReceiptRecord,
    User,
    Volunteer,
)
from app.schemas.api_schemas import (
    DonationCreateRequest,
    ItemDonationCreateRequest,
    SandboxPaymentConfirmRequest,
)
from app.services.delivery_proof_service import (
    build_item_donation_journey,
    get_latest_proof,
    resolve_proof_image_path,
)
from app.services.pdf_service import build_donation_receipt_pdf, generate_qr_png_bytes

SANDBOX_UPI_ID = "sevaledger.sandbox@okaxis"

router = APIRouter(prefix="/public", tags=["Public Portal"])


def _campaign_to_dict(c: Campaign) -> dict:
    pct = round(float(c.raised_amount / c.target_amount) * 100, 1) if c.target_amount > 0 else 0.0
    return {
        "id": c.id,
        "slug": c.slug,
        "title": c.title,
        "category": c.category,
        "description": c.description,
        "image_url": c.image_url,
        "location": c.location,
        "target_amount": float(c.target_amount),
        "raised_amount": float(c.raised_amount),
        "progress_percent": min(100.0, pct),
        "beneficiaries_target": c.beneficiaries_target,
        "beneficiaries_reached": c.beneficiaries_reached,
        "status": c.status,
        "start_date": c.start_date.isoformat(),
    }


@router.get("/impact")
def get_public_impact(db: Session = Depends(get_db)):
    """Real database-backed summary statistics for the public landing page."""
    total_raised = db.execute(
        select(func.coalesce(func.sum(Donation.amount), 0)).where(Donation.status == "VERIFIED")
    ).scalar_one()
    total_expenses = db.execute(select(func.coalesce(func.sum(Expense.amount), 0))).scalar_one()
    active_campaigns = db.execute(select(func.count(Campaign.id)).where(Campaign.status == "ACTIVE")).scalar_one()
    verified_donations = db.execute(select(func.count(Donation.id)).where(Donation.status == "VERIFIED")).scalar_one()
    total_volunteers = db.execute(select(func.count(Volunteer.id)).where(Volunteer.status == "ACTIVE")).scalar_one()
    beneficiaries_supported = db.execute(select(func.coalesce(func.sum(Beneficiary.household_size), 0))).scalar_one()

    latest_don = db.execute(
        select(Donation)
        .options(joinedload(Donation.campaign))
        .where(Donation.status == "VERIFIED")
        .order_by(Donation.verified_at.desc(), Donation.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()

    raised_dec = Decimal(total_raised)
    exp_dec = Decimal(total_expenses)
    avail_dec = raised_dec - exp_dec
    util_pct = round(float(exp_dec / raised_dec) * 100, 1) if raised_dec > 0 else 0.0

    recent_codes = db.execute(
        select(Donation.donation_code)
        .order_by(Donation.created_at.desc())
        .limit(5)
    ).scalars().all()

    return {
        "total_donations_inr": float(raised_dec),
        "total_expenses_inr": float(exp_dec),
        "available_balance_inr": float(avail_dec),
        "utilization_percent": util_pct,
        "active_campaigns": int(active_campaigns),
        "verified_donations_count": int(verified_donations),
        "active_volunteers": int(total_volunteers),
        "beneficiaries_supported": int(beneficiaries_supported),
        "database_dialect": engine.dialect.name,
        "recent_donation_codes": list(recent_codes),
        "latest_verified_donation": (
            {
                "donation_code": latest_don.donation_code,
                "campaign_title": latest_don.campaign.title,
                "amount": float(latest_don.amount),
                "created_at": (latest_don.verified_at or latest_don.created_at).isoformat(),
            }
            if latest_don
            else None
        ),
    }


@router.get("/campaigns")
def list_public_campaigns(status_filter: str | None = None, db: Session = Depends(get_db)):
    stmt = select(Campaign).where(Campaign.status != "ARCHIVED").order_by(Campaign.created_at.desc())
    if status_filter:
        stmt = stmt.where(Campaign.status == status_filter.upper())
    campaigns = db.execute(stmt).scalars().all()
    return {"items": [_campaign_to_dict(c) for c in campaigns]}


@router.get("/campaigns/{id_or_slug}")
def get_public_campaign(id_or_slug: str, db: Session = Depends(get_db)):
    if id_or_slug.isdigit():
        c = db.execute(select(Campaign).where(Campaign.id == int(id_or_slug))).scalar_one_or_none()
    else:
        c = db.execute(select(Campaign).where(Campaign.slug == id_or_slug)).scalar_one_or_none()
    if c is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Campaign not found.")

    exp_sum = db.execute(
        select(func.coalesce(func.sum(Expense.amount), 0)).where(Expense.campaign_id == c.id)
    ).scalar_one()
    recent_expenses = db.execute(
        select(Expense).where(Expense.campaign_id == c.id).order_by(Expense.transaction_date.desc()).limit(6)
    ).scalars().all()

    data = _campaign_to_dict(c)
    data["total_expenses"] = float(Decimal(exp_sum))
    data["recent_expenses"] = [
        {
            "expense_code": e.expense_code,
            "category": e.category,
            "amount": float(e.amount),
            "vendor_name": e.vendor_name,
            "description": e.description,
            "transaction_date": e.transaction_date.isoformat(),
            "is_simulated": e.is_simulated,
        }
        for e in recent_expenses
    ]
    return data


@router.post("/donations", status_code=status.HTTP_201_CREATED)
def initiate_sandbox_donation(
    payload: DonationCreateRequest,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Create a pending donation and sandbox payment order.

    Never marks a payment successful until sandbox confirmation is explicitly submitted.
    """
    campaign = db.execute(select(Campaign).where(Campaign.id == payload.campaign_id)).scalar_one_or_none()
    if campaign is None or campaign.status not in {"ACTIVE", "DRAFT"}:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Active campaign not found.")

    donor = db.execute(select(Donor).where(Donor.email == payload.donor_email.lower())).scalar_one_or_none()
    if donor is None:
        donor = Donor(
            user_id=current_user.id if current_user else None,
            full_name=payload.donor_name.strip(),
            email=payload.donor_email.lower(),
            phone=payload.donor_phone.strip(),
            city=payload.donor_city.strip(),
            is_anonymous_default=payload.is_anonymous,
        )
        db.add(donor)
        db.flush()

    seq_count = db.execute(select(func.count(Donation.id))).scalar_one() + 1
    don_code = f"SL-DON-2026-{seq_count:04d}-{uuid.uuid4().hex[:4].upper()}"
    order_id = f"SBX-ORD-{uuid.uuid4().hex[:10].upper()}"

    donation = Donation(
        donation_code=don_code,
        donor_id=donor.id,
        campaign_id=campaign.id,
        amount=payload.amount,
        currency="INR",
        is_anonymous=payload.is_anonymous,
        status="INITIATED",
        source_type="SANDBOX_DEMO",
        message=payload.message.strip(),
    )
    db.add(donation)
    db.flush()

    payment = Payment(
        donation_id=donation.id,
        provider="SANDBOX_GATEWAY",
        sandbox_order_id=order_id,
        payment_method=payload.payment_method,
        amount=payload.amount,
        status="CREATED",
        raw_metadata_json=json.dumps({"sandbox": True, "note": "No real payment credentials collected"}),
    )
    db.add(payment)
    db.commit()

    return {
        "donation_code": donation.donation_code,
        "donation_status": donation.status,
        "sandbox_order_id": payment.sandbox_order_id,
        "payment_status": payment.status,
        "payment_method": payment.payment_method,
        "sandbox_upi_id": SANDBOX_UPI_ID,
        "sandbox_qr_url": f"/public/payments/sandbox/{payment.sandbox_order_id}/qr.png",
        "amount": float(donation.amount),
        "campaign_title": campaign.title,
        "is_sandbox": True,
    }


@router.get("/payments/sandbox/{sandbox_order_id}/qr.png")
def get_sandbox_payment_qr(sandbox_order_id: str, db: Session = Depends(get_db)):
    """Generate a sandbox demonstration UPI QR PNG for a pending order."""
    payment = db.execute(
        select(Payment).options(joinedload(Payment.donation)).where(Payment.sandbox_order_id == sandbox_order_id)
    ).scalar_one_or_none()
    if payment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sandbox payment order not found.")

    upi_uri = (
        f"upi://pay?pa={SANDBOX_UPI_ID}"
        f"&pn=SEVA-LEDGER-SANDBOX"
        f"&am={float(payment.amount):.2f}"
        f"&cu=INR"
        f"&tr={payment.sandbox_order_id}"
        f"&tn={payment.donation.donation_code}"
    )
    return Response(content=generate_qr_png_bytes(upi_uri, box_size=7), media_type="image/png")


@router.post("/item-donations", status_code=status.HTTP_201_CREATED)
def submit_item_donation(
    payload: ItemDonationCreateRequest,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Submit a physical item donation (drop-off or pickup) and generate a unique Donation ID."""
    if payload.donation_method == "PICKUP":
        if not payload.pickup_address.strip() or not payload.pickup_contact.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Pickup address and contact number are required when requesting pickup.",
            )

    campaign = None
    if payload.campaign_id is not None:
        campaign = db.execute(select(Campaign).where(Campaign.id == payload.campaign_id)).scalar_one_or_none()
        if campaign is None or campaign.status == "ARCHIVED":
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Selected campaign not found.")

    donor = db.execute(select(Donor).where(Donor.email == payload.donor_email.lower())).scalar_one_or_none()
    if donor is None:
        donor = Donor(
            user_id=current_user.id if current_user else None,
            full_name=payload.donor_name.strip(),
            email=payload.donor_email.lower(),
            phone=payload.donor_phone.strip() or payload.pickup_contact.strip(),
            city="",
            is_anonymous_default=False,
        )
        db.add(donor)
        db.flush()
    elif donor.user_id is None and current_user and current_user.email.lower() == donor.email.lower():
        donor.user_id = current_user.id

    seq_count = db.execute(select(func.count(ItemDonation.id))).scalar_one() + 1
    don_code = f"SL-ITM-2026-{seq_count:04d}-{uuid.uuid4().hex[:4].upper()}"

    item_don = ItemDonation(
        donation_code=don_code,
        donor_id=donor.id,
        campaign_id=campaign.id if campaign else None,
        category=payload.category.strip(),
        item_name=payload.item_name.strip(),
        quantity=payload.quantity,
        unit=payload.unit.strip(),
        condition=payload.condition,
        notes=payload.notes.strip(),
        donation_method=payload.donation_method,
        pickup_address=payload.pickup_address.strip() if payload.donation_method == "PICKUP" else "",
        pickup_contact=payload.pickup_contact.strip() if payload.donation_method == "PICKUP" else "",
        status="PENDING_REVIEW",
    )
    db.add(item_don)
    db.flush()

    db.add(
        Notification(
            role_target="NGO_ADMIN",
            title=f"New Item Donation ({don_code})",
            message=f"{float(payload.quantity):g} {payload.unit} of {payload.item_name} ({payload.donation_method}).",
            severity="INFO",
            link_path="/admin/donations",
        )
    )
    db.commit()
    db.refresh(item_don)

    return {
        "id": item_don.id,
        "donation_code": item_don.donation_code,
        "donor_name": donor.full_name,
        "donor_email": donor.email,
        "campaign_title": campaign.title if campaign else "General NGO Relief Pool",
        "category": item_don.category,
        "item_name": item_don.item_name,
        "quantity": float(item_don.quantity),
        "unit": item_don.unit,
        "condition": item_don.condition,
        "donation_method": item_don.donation_method,
        "status": item_don.status,
        "created_at": item_don.created_at.isoformat(),
    }


@router.get("/donations/history")
def get_donor_donation_history(
    email: str | None = None,
    current_user: User | None = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Return money and item donation history for the signed-in donor or supplied email."""
    target_email = (email or (current_user.email if current_user else "")).strip().lower()
    if not target_email:
        return {"email": None, "items": []}

    donor = db.execute(select(Donor).where(Donor.email == target_email)).scalar_one_or_none()
    if donor is None:
        return {"email": target_email, "items": []}

    money_rows = db.execute(
        select(Donation).options(joinedload(Donation.campaign)).where(Donation.donor_id == donor.id)
    ).scalars().all()
    item_rows = db.execute(
        select(ItemDonation)
        .options(joinedload(ItemDonation.campaign), joinedload(ItemDonation.delivery_proofs))
        .where(ItemDonation.donor_id == donor.id)
    ).unique().scalars().all()

    history = []
    for d in money_rows:
        history.append(
            {
                "type": "MONEY",
                "donation_code": d.donation_code,
                "title": d.campaign.title if d.campaign else "Campaign",
                "detail": f"INR {float(d.amount):,.2f}",
                "amount": float(d.amount),
                "status": d.status,
                "created_at": d.created_at.isoformat(),
            }
        )
    for it in item_rows:
        qty_display = float(it.accepted_quantity if it.accepted_quantity is not None else it.quantity)
        latest_proof = get_latest_proof(it)
        delivery_status = latest_proof.status if latest_proof else (
            "PENDING_DELIVERY" if it.status == "ADDED_TO_INVENTORY" else it.status
        )
        history.append(
            {
                "type": "ITEM",
                "donation_code": it.donation_code,
                "title": it.item_name,
                "detail": f"{qty_display:g} {it.unit} · {it.category} ({it.condition})",
                "quantity": qty_display,
                "unit": it.unit,
                "status": it.status,
                "delivery_status": delivery_status,
                "has_verified_proof": bool(latest_proof and latest_proof.status == "VERIFIED"),
                "created_at": it.created_at.isoformat(),
            }
        )

    history.sort(key=lambda x: x["created_at"], reverse=True)
    return {"email": target_email, "items": history}


def _load_item_donation_with_journey(db: Session, donation_code: str) -> ItemDonation | None:
    return (
        db.execute(
            select(ItemDonation)
            .options(
                joinedload(ItemDonation.donor),
                joinedload(ItemDonation.campaign),
                joinedload(ItemDonation.inventory_batch),
                joinedload(ItemDonation.delivery_proofs).joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
                joinedload(ItemDonation.delivery_proofs).joinedload(DeliveryProof.beneficiary),
            )
            .where(ItemDonation.donation_code == donation_code.strip().upper())
        )
        .unique()
        .scalar_one_or_none()
    )


@router.get("/item-donations/{donation_code}/journey")
def get_item_donation_journey(donation_code: str, db: Session = Depends(get_db)):
    """Return 8-stage delivery journey for a physical item donation (unverified photos & PII protected)."""
    item_don = _load_item_donation_with_journey(db, donation_code)
    if item_don is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item donation not found.")
    return build_item_donation_journey(item_don, db)


@router.get("/item-donations/{donation_code}/proof-image")
def get_verified_donor_proof_image(
    donation_code: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Serve verified delivery photograph ONLY to the owning donor (or NGO Admin)."""
    item_don = _load_item_donation_with_journey(db, donation_code)
    if item_don is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item donation not found.")

    role_name = current_user.role.name if current_user.role else ""
    is_admin = role_name in ADMIN_ROLES
    is_owner = (
        item_don.donor.user_id == current_user.id
        or item_don.donor.email.strip().lower() == current_user.email.strip().lower()
    )
    if not (is_admin or is_owner):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the donating account can access this verified delivery photograph.",
        )

    proof = get_latest_proof(item_don)
    if proof is None or proof.status != "VERIFIED" or not proof.image_storage_path:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Delivery proof has not been verified by an administrator yet.",
        )

    img_path = resolve_proof_image_path(proof.image_storage_path)
    return FileResponse(
        path=img_path,
        media_type=proof.image_mime_type or "image/jpeg",
        headers={"Cache-Control": "no-store"},
    )


@router.post("/payments/sandbox/confirm")
def confirm_sandbox_payment(payload: SandboxPaymentConfirmRequest, db: Session = Depends(get_db)):
    """Confirm or fail a sandbox payment order and transition donation + ledger state."""
    payment = db.execute(
        select(Payment)
        .options(joinedload(Payment.donation).joinedload(Donation.campaign), joinedload(Payment.donation).joinedload(Donation.donor))
        .where(Payment.sandbox_order_id == payload.sandbox_order_id)
    ).scalar_one_or_none()

    if payment is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sandbox payment order not found.")
    if payment.status in {"CAPTURED", "FAILED"}:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Order already finalized as {payment.status}.")

    now = datetime.now(timezone.utc)
    donation = payment.donation
    campaign = donation.campaign
    donor = donation.donor

    if payload.outcome == "FAIL":
        payment.status = "FAILED"
        payment.confirmed_at = now
        donation.status = "FAILED"
        db.commit()
        return {
            "donation_code": donation.donation_code,
            "donation_status": donation.status,
            "payment_status": payment.status,
            "message": "Sandbox payment marked as FAILED. No funds recorded.",
        }

    # SUCCESS path
    payment.status = "CAPTURED"
    clean_utr = (payload.sandbox_utr or "").strip()
    payment.sandbox_payment_ref = clean_utr if clean_utr else f"SBX-PAY-{uuid.uuid4().hex[:10].upper()}"
    payment.confirmed_at = now

    donation.status = "VERIFIED"
    donation.verified_at = now
    campaign.raised_amount += donation.amount

    receipt_num = f"SL-RCPT-{now.strftime('%Y%m%d')}-{donation.id:04d}"
    ver_code = f"VER-{uuid.uuid4().hex[:8].upper()}"
    receipt = ReceiptRecord(
        receipt_number=receipt_num,
        donation_id=donation.id,
        issued_to_name="Anonymous Well-Wisher" if donation.is_anonymous else donor.full_name,
        amount=donation.amount,
        is_demo_receipt=True,
        verification_code=ver_code,
        generated_at=now,
    )
    db.add(receipt)

    ledger_entry = append_ledger_entry(
        db,
        transaction_id=donation.donation_code,
        transaction_type="DONATION_VERIFIED",
        amount=donation.amount,
        description=f"Sandbox-verified donation to {campaign.title}",
        actor_id=donor.user_id,
        created_at=now,
    )

    db.add(
        Notification(
            role_target="NGO_ADMIN",
            title=f"New Verified Sandbox Donation ({donation.donation_code})",
            message=f"INR {float(donation.amount):,.2f} contributed to {campaign.title}.",
            severity="SUCCESS",
            link_path="/admin/donations",
        )
    )
    db.commit()

    return {
        "donation_code": donation.donation_code,
        "donation_status": donation.status,
        "payment_status": payment.status,
        "sandbox_payment_ref": payment.sandbox_payment_ref,
        "receipt_number": receipt_num,
        "ledger_code": ledger_entry.ledger_code,
        "ledger_hash": ledger_entry.current_hash,
        "campaign_title": campaign.title,
        "amount": float(donation.amount),
    }


@router.get("/donations/{donation_code}/track")
def track_donation(donation_code: str, db: Session = Depends(get_db)):
    """Public 6-stage verified timeline for a Donation ID, protecting beneficiary privacy."""
    donation = db.execute(
        select(Donation)
        .options(joinedload(Donation.campaign), joinedload(Donation.donor), joinedload(Donation.payment), joinedload(Donation.receipt))
        .where(Donation.donation_code == donation_code.strip().upper())
    ).scalar_one_or_none()

    if donation is None:
        item_don = _load_item_donation_with_journey(db, donation_code)
        if item_don is not None:
            journey = build_item_donation_journey(item_don, db)
            return {
                "donation_code": item_don.donation_code,
                "donor_display_name": item_don.donor.full_name,
                "amount": float(item_don.accepted_quantity or item_don.quantity),
                "currency": item_don.unit,
                "status": journey["delivery_status"],
                "source_type": "PHYSICAL_ITEM",
                "campaign_title": journey["campaign_title"],
                "receipt_number": None,
                "timeline": journey["timeline"],
                "verified_distributions": [],
            }
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No donation found with that Donation ID.")

    campaign = donation.campaign
    camp_expenses = db.execute(
        select(Expense).where(Expense.campaign_id == campaign.id).order_by(Expense.transaction_date.desc()).limit(5)
    ).scalars().all()
    camp_distributions = db.execute(
        select(DistributionRecord, Beneficiary, InventoryItem)
        .join(Beneficiary, DistributionRecord.beneficiary_id == Beneficiary.id)
        .join(InventoryItem, DistributionRecord.item_id == InventoryItem.id)
        .where(DistributionRecord.campaign_id == campaign.id)
        .order_by(DistributionRecord.distributed_at.desc())
        .limit(5)
    ).all()

    is_verified = donation.status == "VERIFIED"
    has_expenses = len(camp_expenses) > 0 and is_verified
    has_distributions = len(camp_distributions) > 0 and is_verified
    has_impact = campaign.beneficiaries_reached > 0 and is_verified

    timeline = [
        {
            "step": 1,
            "title": "Donation Received",
            "completed": True,
            "timestamp": donation.created_at.isoformat(),
            "detail": f"Recorded INR {float(donation.amount):,.2f} ({donation.source_type}).",
        },
        {
            "step": 2,
            "title": "Donation Verified",
            "completed": is_verified,
            "timestamp": donation.verified_at.isoformat() if donation.verified_at else None,
            "detail": (
                f"Payment status: {donation.payment.status if donation.payment else donation.status}."
                if is_verified
                else f"Current status: {donation.status}. Awaiting confirmation."
            ),
        },
        {
            "step": 3,
            "title": "Campaign Allocation",
            "completed": is_verified,
            "timestamp": donation.verified_at.isoformat() if donation.verified_at else None,
            "detail": f"Allocated to '{campaign.title}' ({campaign.location}).",
        },
        {
            "step": 4,
            "title": "Expenses Recorded",
            "completed": has_expenses,
            "timestamp": camp_expenses[0].transaction_date.isoformat() if has_expenses else None,
            "detail": (
                f"{len(camp_expenses)} verified campaign expense(s) recorded on ledger."
                if has_expenses
                else "No verified campaign expenses recorded yet."
            ),
        },
        {
            "step": 5,
            "title": "Distribution Completed",
            "completed": has_distributions,
            "timestamp": camp_distributions[0][0].distributed_at.isoformat() if has_distributions else None,
            "detail": (
                f"{len(camp_distributions)} FEFO resource distribution(s) dispatched."
                if has_distributions
                else "Resource dispatch pending."
            ),
        },
        {
            "step": 6,
            "title": "Impact Recorded",
            "completed": has_impact,
            "timestamp": campaign.updated_at.isoformat() if has_impact else None,
            "detail": f"{campaign.beneficiaries_reached} of {campaign.beneficiaries_target} beneficiaries reached.",
        },
    ]

    return {
        "donation_code": donation.donation_code,
        "donor_display_name": "Anonymous Donor" if donation.is_anonymous else donation.donor.full_name,
        "amount": float(donation.amount),
        "currency": donation.currency,
        "status": donation.status,
        "source_type": donation.source_type,
        "campaign_title": campaign.title,
        "campaign_slug": campaign.slug,
        "receipt_number": donation.receipt.receipt_number if donation.receipt else None,
        "timeline": timeline,
        # Privacy-protected beneficiary cohort summaries (no personal names exposed publicly)
        "verified_distributions": [
            {
                "distribution_code": d.distribution_code,
                "beneficiary_cohort_id": b.beneficiary_code,
                "support_category": b.support_category,
                "district": b.district,
                "item_name": it.name,
                "allocated_quantity": float(d.allocated_quantity),
                "unit": it.unit,
                "distributed_at": d.distributed_at.isoformat(),
            }
            for d, b, it in camp_distributions
        ],
    }


@router.get("/donations/{donation_code}/receipt.pdf")
def download_public_receipt(donation_code: str, db: Session = Depends(get_db)):
    donation = db.execute(
        select(Donation)
        .options(joinedload(Donation.campaign), joinedload(Donation.donor), joinedload(Donation.payment), joinedload(Donation.receipt))
        .where(Donation.donation_code == donation_code.strip().upper())
    ).scalar_one_or_none()

    if donation is None or donation.status != "VERIFIED":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verified donation receipt not found.")

    rcpt_num = donation.receipt.receipt_number if donation.receipt else f"SL-RCPT-{donation.id:04d}"
    ver_code = donation.receipt.verification_code if donation.receipt else f"VER-{donation.donation_code[-4:]}"
    donor_name = "Anonymous Well-Wisher" if donation.is_anonymous else donation.donor.full_name

    pdf_bytes = build_donation_receipt_pdf(
        receipt_number=rcpt_num,
        donation_code=donation.donation_code,
        donor_name=donor_name,
        campaign_title=donation.campaign.title,
        amount=f"{float(donation.amount):,.2f}",
        currency=donation.currency,
        payment_method=donation.payment.payment_method if donation.payment else "SANDBOX",
        status=donation.status,
        source_type=donation.source_type,
        verification_code=ver_code,
        created_at=donation.created_at,
    )
    safe_name = re.sub(r"[^A-Za-z0-9_-]", "", donation.donation_code)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="receipt-{safe_name}.pdf"'},
    )


@router.get("/transparency")
def get_public_transparency(db: Session = Depends(get_db)):
    """Public Rupee-to-Impact transparency data from live PostgreSQL/SQLAlchemy queries."""
    donations = db.execute(select(Donation).where(Donation.status == "VERIFIED")).scalars().all()
    expenses = db.execute(select(Expense)).scalars().all()
    campaigns = db.execute(select(Campaign).where(Campaign.status != "ARCHIVED")).scalars().all()
    distributions = db.execute(
        select(DistributionRecord, Beneficiary, InventoryItem, Campaign)
        .join(Beneficiary, DistributionRecord.beneficiary_id == Beneficiary.id)
        .join(InventoryItem, DistributionRecord.item_id == InventoryItem.id)
        .join(Campaign, DistributionRecord.campaign_id == Campaign.id)
        .order_by(DistributionRecord.distributed_at.desc())
        .limit(12)
    ).all()

    total_donations = sum((d.amount for d in donations), Decimal("0.00"))
    total_expenses = sum((e.amount for e in expenses), Decimal("0.00"))
    remaining_balance = total_donations - total_expenses

    monthly_map: dict[str, dict[str, float]] = defaultdict(lambda: {"donations": 0.0, "expenses": 0.0})
    for d in donations:
        key = d.created_at.strftime("%Y-%m")
        monthly_map[key]["donations"] += float(d.amount)
    for e in expenses:
        key = e.transaction_date.strftime("%Y-%m")
        monthly_map[key]["expenses"] += float(e.amount)

    monthly_trends = [
        {"month": k, "donations": round(v["donations"], 2), "expenses": round(v["expenses"], 2)}
        for k, v in sorted(monthly_map.items())
    ]

    expense_by_campaign: dict[int, Decimal] = defaultdict(lambda: Decimal("0.00"))
    for e in expenses:
        expense_by_campaign[e.campaign_id] += e.amount

    campaign_allocation = [
        {
            "id": c.id,
            "title": c.title,
            "category": c.category,
            "raised_amount": float(c.raised_amount),
            "expenses_amount": float(expense_by_campaign[c.id]),
            "remaining_amount": float(c.raised_amount - expense_by_campaign[c.id]),
            "beneficiaries_reached": c.beneficiaries_reached,
        }
        for c in campaigns
    ]

    source_breakdown: dict[str, float] = defaultdict(float)
    for d in donations:
        source_breakdown[d.source_type] += float(d.amount)

    beneficiaries_supported = db.execute(select(func.coalesce(func.sum(Beneficiary.household_size), 0))).scalar_one()

    return {
        "summary": {
            "total_donations": float(total_donations),
            "total_expenses": float(total_expenses),
            "remaining_balance": float(remaining_balance),
            "beneficiaries_supported": int(beneficiaries_supported),
            "utilization_percent": round(float(total_expenses / total_donations) * 100, 1) if total_donations > 0 else 0.0,
        },
        "source_breakdown": [
            {"source_type": k, "amount": round(v, 2)} for k, v in source_breakdown.items()
        ],
        "campaign_allocation": campaign_allocation,
        "monthly_trends": monthly_trends,
        "distribution_records": [
            {
                "distribution_code": dist.distribution_code,
                "campaign_title": camp.title,
                "beneficiary_cohort": ben.beneficiary_code,
                "district": ben.district,
                "item_name": item.name,
                "allocated_quantity": float(dist.allocated_quantity),
                "unit": item.unit,
                "distributed_at": dist.distributed_at.isoformat(),
            }
            for dist, ben, item, camp in distributions
        ],
    }
