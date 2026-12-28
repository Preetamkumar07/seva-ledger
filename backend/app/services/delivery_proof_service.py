"""Shared services for Donation Delivery Proofs, privacy-safe journeys, and secure image storage."""

from datetime import datetime
from io import BytesIO
from pathlib import Path
import uuid
from fastapi import HTTPException, UploadFile, status
from PIL import Image, UnidentifiedImageError
from sqlalchemy.orm import Session

from app.core.config import BASE_DIR
from app.models.entities import DeliveryProof, ItemDonation

PROOF_STORAGE_DIR = (BASE_DIR / "secure_storage" / "delivery_proofs").resolve()

ALLOWED_PROOF_TYPES = {
    "ITEM_HANDOVER_PHOTO",
    "BENEFICIARY_CONSENT_PHOTO",
    "SIGNED_ACKNOWLEDGEMENT",
}

ALLOWED_DELIVERY_STATUSES = {
    "PENDING_DELIVERY",
    "ASSIGNED_TO_VOLUNTEER",
    "OUT_FOR_DELIVERY",
    "DELIVERED",
    "PROOF_SUBMITTED",
    "VERIFIED",
    "REJECTED",
}

_FORMAT_TO_EXT_MIME = {
    "JPEG": (".jpg", "image/jpeg"),
    "PNG": (".png", "image/png"),
    "WEBP": (".webp", "image/webp"),
}

_EXT_SET = {".jpg", ".jpeg", ".png", ".webp"}
MAX_PROOF_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB


def ensure_proof_storage_dir() -> Path:
    PROOF_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
    return PROOF_STORAGE_DIR


def validate_and_save_proof_image(upload_file: UploadFile, proof_code: str) -> tuple[str, str]:
    """Validate uploaded delivery proof image (type, magic bytes, size) and store securely outside web root."""
    filename = (upload_file.filename or "").strip()
    ext = Path(filename).suffix.lower()
    if ext not in _EXT_SET:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file extension. Allowed formats: JPG, JPEG, PNG, WebP.",
        )

    raw = upload_file.file.read(MAX_PROOF_IMAGE_BYTES + 1)
    if not raw:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded photograph file is empty.")
    if len(raw) > MAX_PROOF_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Photograph exceeds maximum allowed size of 5 MB.",
        )

    try:
        with Image.open(BytesIO(raw)) as img:
            img.verify()
        with Image.open(BytesIO(raw)) as img_check:
            fmt = (img_check.format or "").upper()
    except (UnidentifiedImageError, OSError) as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid or corrupted image file. Upload a valid JPG, PNG, or WebP photograph.",
        ) from exc

    if fmt not in _FORMAT_TO_EXT_MIME:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Only JPG, JPEG, PNG, and WebP images are permitted.",
        )

    safe_ext, mime_type = _FORMAT_TO_EXT_MIME[fmt]
    storage_dir = ensure_proof_storage_dir()
    safe_code = "".join(c for c in proof_code if c.isalnum() or c in {"-", "_"})
    stored_name = f"{safe_code}_{uuid.uuid4().hex[:10]}{safe_ext}"
    target = (storage_dir / stored_name).resolve()
    if storage_dir not in target.parents:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid storage path.")

    target.write_bytes(raw)
    return stored_name, mime_type


def resolve_proof_image_path(stored_name: str) -> Path:
    """Resolve stored image path safely inside PROOF_STORAGE_DIR."""
    if not stored_name:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="No delivery proof image on file.")
    storage_dir = ensure_proof_storage_dir()
    candidate = (storage_dir / Path(stored_name).name).resolve()
    if storage_dir not in candidate.parents or not candidate.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Delivery proof image file not found.")
    return candidate


def _iso(dt: datetime | None) -> str | None:
    return dt.isoformat() if dt else None


def get_latest_proof(item_donation: ItemDonation) -> DeliveryProof | None:
    if not item_donation.delivery_proofs:
        return None
    return sorted(item_donation.delivery_proofs, key=lambda p: (p.updated_at or p.created_at, p.id), reverse=True)[0]


def serialize_delivery_proof(proof: DeliveryProof, *, include_admin_fields: bool = False) -> dict:
    """Uniform serializer for Admin Verification and Volunteer Delivery Dashboard."""
    item_don = proof.item_donation
    volunteer = proof.volunteer
    vol_user = volunteer.user if volunteer else None
    beneficiary = proof.beneficiary

    payload = {
        "id": proof.id,
        "proof_code": proof.proof_code,
        "item_donation_id": proof.item_donation_id,
        "donation_code": item_don.donation_code if item_don else None,
        "distribution_code": proof.distribution.distribution_code if proof.distribution else None,
        "volunteer_task_id": proof.volunteer_task_id,
        "item_name": proof.item_name,
        "category": item_don.category if item_don else "",
        "assigned_quantity": float(proof.assigned_quantity),
        "delivered_quantity": float(proof.delivered_quantity) if proof.delivered_quantity is not None else None,
        "unit": proof.unit,
        "beneficiary_reference_id": proof.beneficiary_reference_id or (beneficiary.beneficiary_code if beneficiary else ""),
        "beneficiary_label": (
            f"{beneficiary.beneficiary_code} · {beneficiary.support_category}"
            if beneficiary
            else proof.beneficiary_reference_id
        ),
        "delivery_location": proof.delivery_location,
        "proof_type": proof.proof_type,
        "beneficiary_consent_confirmed": proof.beneficiary_consent_confirmed,
        "delivery_description": proof.delivery_description,
        "status": proof.status,
        "admin_remarks": proof.admin_remarks,
        "assigned_at": _iso(proof.assigned_at),
        "delivered_at": _iso(proof.delivered_at),
        "submitted_at": _iso(proof.submitted_at),
        "verified_at": _iso(proof.verified_at),
        "has_image": bool(proof.image_storage_path),
        "volunteer_image_url": f"/volunteers/delivery-proofs/{proof.id}/image" if proof.image_storage_path else None,
    }

    if include_admin_fields:
        payload["donor_name"] = item_don.donor.full_name if item_don and item_don.donor else ""
        payload["volunteer"] = (
            {
                "id": volunteer.id,
                "full_name": vol_user.full_name if vol_user else "",
                "email": vol_user.email if vol_user else "",
                "phone": vol_user.phone if vol_user else "",
                "preferred_location": volunteer.preferred_location,
            }
            if volunteer
            else None
        )
        payload["beneficiary_district"] = beneficiary.district if beneficiary else ""
        payload["admin_image_url"] = f"/admin/delivery-proofs/{proof.id}/image" if proof.image_storage_path else None

    return payload


def build_item_donation_journey(item_donation: ItemDonation, _db: Session | None = None) -> dict:
    """Build the 8-stage donor delivery journey while protecting unverified photos and PII."""
    proof = get_latest_proof(item_donation)
    istatus = item_donation.status
    pstatus = proof.status if proof else None

    is_rejected_donation = istatus == "REJECTED"
    step2_done = istatus in {"APPROVED", "COLLECTED", "ADDED_TO_INVENTORY"}
    step3_done = istatus in {"COLLECTED", "ADDED_TO_INVENTORY"}
    step4_done = istatus == "ADDED_TO_INVENTORY" or item_donation.inventory_batch_id is not None

    step5_done = pstatus in {
        "ASSIGNED_TO_VOLUNTEER",
        "OUT_FOR_DELIVERY",
        "DELIVERED",
        "PROOF_SUBMITTED",
        "VERIFIED",
        "REJECTED",
    }
    step6_done = pstatus in {"DELIVERED", "PROOF_SUBMITTED", "VERIFIED", "REJECTED"}
    step7_done = pstatus in {"PROOF_SUBMITTED", "VERIFIED", "REJECTED"} and bool(proof and proof.image_storage_path)
    step8_done = pstatus == "VERIFIED"

    accepted_qty = float(item_donation.accepted_quantity if item_donation.accepted_quantity is not None else item_donation.quantity)
    batch_ts = item_donation.inventory_batch.created_at if item_donation.inventory_batch else item_donation.reviewed_at

    timeline = [
        {
            "step": 1,
            "title": "Donation Submitted",
            "completed": True,
            "timestamp": _iso(item_donation.created_at),
            "detail": f"Pledged {float(item_donation.quantity):g} {item_donation.unit} of {item_donation.item_name} ({item_donation.donation_method.replace('_', ' ')}).",
        },
        {
            "step": 2,
            "title": "Donation Approved",
            "completed": step2_done,
            "timestamp": _iso(item_donation.reviewed_at) if step2_done else None,
            "detail": "Rejected during admin review." if is_rejected_donation else ("Approved by NGO coordinator." if step2_done else "Pending NGO review."),
        },
        {
            "step": 3,
            "title": "Item Collected",
            "completed": step3_done,
            "timestamp": _iso(item_donation.collected_at) if step3_done else None,
            "detail": f"Collected ({accepted_qty:g} {item_donation.unit} accepted)." if step3_done else "Awaiting drop-off or pickup collection.",
        },
        {
            "step": 4,
            "title": "Added to NGO Inventory",
            "completed": step4_done,
            "timestamp": _iso(batch_ts) if step4_done else None,
            "detail": (
                f"Stocked into inventory batch {item_donation.inventory_batch.batch_code}."
                if step4_done and item_donation.inventory_batch
                else ("Stocked into NGO inventory." if step4_done else "Not yet stocked into inventory.")
            ),
        },
        {
            "step": 5,
            "title": "Assigned to Volunteer",
            "completed": step5_done,
            "timestamp": _iso(proof.assigned_at) if step5_done and proof else None,
            "detail": (
                f"Assigned to field volunteer {proof.volunteer.user.full_name} for {proof.beneficiary_reference_id}."
                if step5_done and proof and proof.volunteer and proof.volunteer.user
                else "Pending volunteer assignment."
            ),
        },
        {
            "step": 6,
            "title": "Delivered to Beneficiary",
            "completed": step6_done,
            "timestamp": _iso(proof.delivered_at) if step6_done and proof else None,
            "detail": (
                f"Handed over at {proof.delivery_location}."
                if step6_done and proof
                else ("Out for delivery to beneficiary." if pstatus == "OUT_FOR_DELIVERY" else "Delivery in progress.")
            ),
        },
        {
            "step": 7,
            "title": "Delivery Proof Uploaded",
            "completed": step7_done,
            "timestamp": _iso(proof.submitted_at) if step7_done and proof else None,
            "detail": (
                "Volunteer uploaded delivery proof for admin audit."
                if step7_done
                else ("Proof rejected — awaiting volunteer re-submission." if pstatus == "REJECTED" else "Awaiting delivery proof upload.")
            ),
        },
        {
            "step": 8,
            "title": "Delivery Verified",
            "completed": step8_done,
            "timestamp": _iso(proof.verified_at) if step8_done and proof else None,
            "detail": (
                "Verified by NGO Administrator on audit ledger."
                if step8_done
                else ("Proof submitted — awaiting admin verification." if pstatus == "PROOF_SUBMITTED" else "Verification pending.")
            ),
        },
    ]

    if is_rejected_donation:
        overall_delivery_status = "REJECTED"
        status_banner = "This physical donation pledge was declined during review."
    elif step8_done:
        overall_delivery_status = "VERIFIED"
        status_banner = "Your donated items have successfully reached their beneficiary!"
    else:
        overall_delivery_status = pstatus or ("PENDING_DELIVERY" if step4_done else istatus)
        status_banner = "Your donation is being processed. Delivery proof will be available once the items reach their destination."

    verified_delivery = None
    if step8_done and proof:
        ben = proof.beneficiary
        vol_name = proof.volunteer.user.full_name if proof.volunteer and proof.volunteer.user else "NGO Field Volunteer"
        # Protect personal beneficiary names & private addresses — expose cohort reference ID & district only
        ben_ref = proof.beneficiary_reference_id or (ben.beneficiary_code if ben else "Protected Cohort")
        ben_cohort_summary = f"{ben_ref} ({ben.support_category}, {ben.district})" if ben else ben_ref
        verified_delivery = {
            "proof_code": proof.proof_code,
            "item_name": proof.item_name,
            "delivered_quantity": float(proof.delivered_quantity or proof.assigned_quantity),
            "unit": proof.unit,
            "delivery_date": _iso(proof.delivered_at or proof.verified_at),
            "beneficiary_reference": ben_cohort_summary,
            "volunteer_name": vol_name,
            "delivery_status": "VERIFIED",
            "proof_type": proof.proof_type,
            "delivery_description": proof.delivery_description,
            "admin_remarks": proof.admin_remarks,
            "image_url": f"/public/item-donations/{item_donation.donation_code}/proof-image",
        }

    return {
        "donation_code": item_donation.donation_code,
        "item_name": item_donation.item_name,
        "category": item_donation.category,
        "quantity": float(item_donation.quantity),
        "accepted_quantity": float(item_donation.accepted_quantity) if item_donation.accepted_quantity is not None else None,
        "unit": item_donation.unit,
        "campaign_title": item_donation.campaign.title if item_donation.campaign else "General NGO Relief Pool",
        "donation_status": istatus,
        "delivery_status": overall_delivery_status,
        "status_message": status_banner,
        "is_verified": step8_done,
        "timeline": timeline,
        "verified_delivery": verified_delivery,
    }
