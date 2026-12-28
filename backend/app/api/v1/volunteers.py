"""Volunteer Management Portal API (registration, skill matching, tasks, Haversine attendance, events)."""

from datetime import datetime, timezone
from decimal import Decimal
import json
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.api.deps import get_current_user, require_roles
from app.core.database import get_db
from app.core.ledger import append_ledger_entry
from app.core.security import (
    ADMIN_ROLES,
    ROLE_VOLUNTEER,
    create_access_token,
    hash_password,
)
from app.models.entities import (
    DeliveryProof,
    Event,
    Notification,
    Role,
    User,
    Volunteer,
    VolunteerAttendance,
    VolunteerSkill,
    VolunteerTask,
)
from app.schemas.api_schemas import (
    AssignVolunteerRequest,
    AttendanceCheckInRequest,
    DeliveryTaskStatusUpdateRequest,
    EventCreateRequest,
    TaskStatusUpdateRequest,
    VolunteerPublicRegisterRequest,
    VolunteerTaskCreate,
)
from app.services.delivery_proof_service import (
    ALLOWED_PROOF_TYPES,
    resolve_proof_image_path,
    serialize_delivery_proof,
    validate_and_save_proof_image,
)
from app.services.geolocation import verify_event_proximity
from app.services.volunteer_matcher import parse_skills_json, score_volunteer_for_task

router = APIRouter(prefix="/volunteers", tags=["Volunteer Portal"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_volunteer(payload: VolunteerPublicRegisterRequest, db: Session = Depends(get_db)):
    existing = db.execute(select(User).where(User.email == payload.email.lower())).scalar_one_or_none()
    if existing:
        raise HTTPException(status_code=409, detail="Email is already registered.")

    vol_role = db.execute(select(Role).where(Role.name == ROLE_VOLUNTEER)).scalar_one_or_none()
    if vol_role is None:
        raise HTTPException(status_code=500, detail="VOLUNTEER role not initialized.")

    user = User(
        role_id=vol_role.id,
        email=payload.email.lower(),
        full_name=payload.full_name.strip(),
        phone=payload.phone.strip(),
        password_hash=hash_password(payload.password),
        is_active=True,
    )
    db.add(user)
    db.flush()

    volunteer = Volunteer(
        user_id=user.id,
        availability=payload.availability.upper(),
        preferred_location=payload.preferred_location.strip(),
        status="ACTIVE",
        bio=payload.bio.strip(),
    )
    db.add(volunteer)
    db.flush()

    seen_skills = set()
    for skill in payload.skills:
        clean = skill.strip()
        if clean and clean.lower() not in seen_skills:
            seen_skills.add(clean.lower())
            db.add(VolunteerSkill(volunteer_id=volunteer.id, skill_name=clean, proficiency_level=4))

    db.add(
        Notification(
            role_target="NGO_ADMIN",
            title=f"New Volunteer Joined: {user.full_name}",
            message=f"Location: {volunteer.preferred_location} | Skills: {', '.join(payload.skills[:4])}",
            severity="INFO",
            link_path="/admin/volunteers",
        )
    )
    db.commit()

    token = create_access_token(subject=user.email, role=ROLE_VOLUNTEER, user_id=user.id)
    return {
        "access_token": token,
        "token_type": "bearer",
        "volunteer_id": volunteer.id,
        "user": {
            "id": user.id,
            "email": user.email,
            "full_name": user.full_name,
            "phone": user.phone,
            "role": ROLE_VOLUNTEER,
            "is_active": True,
            "created_at": user.created_at.isoformat(),
        },
    }


@router.get("")
def list_volunteers(_user: User = Depends(require_roles(*ADMIN_ROLES)), db: Session = Depends(get_db)):
    vols = db.execute(
        select(Volunteer).options(joinedload(Volunteer.user), joinedload(Volunteer.skills)).order_by(Volunteer.total_hours.desc())
    ).unique().scalars().all()
    return {
        "items": [
            {
                "id": v.id,
                "user_id": v.user_id,
                "full_name": v.user.full_name,
                "email": v.user.email,
                "phone": v.user.phone,
                "availability": v.availability,
                "preferred_location": v.preferred_location,
                "total_hours": float(v.total_hours),
                "status": v.status,
                "skills": [{"name": s.skill_name, "proficiency": s.proficiency_level} for s in v.skills],
            }
            for v in vols
        ]
    }


@router.get("/dashboard")
def get_volunteer_dashboard(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    vol = db.execute(
        select(Volunteer).options(joinedload(Volunteer.skills)).where(Volunteer.user_id == current_user.id)
    ).unique().scalar_one_or_none()
    if vol is None:
        raise HTTPException(status_code=404, detail="Volunteer profile not found for this account.")

    my_tasks = db.execute(
        select(VolunteerTask).where(VolunteerTask.assigned_volunteer_id == vol.id).order_by(VolunteerTask.created_at.desc())
    ).scalars().all()

    delivery_tasks = db.execute(
        select(DeliveryProof)
        .options(
            joinedload(DeliveryProof.item_donation),
            joinedload(DeliveryProof.beneficiary),
            joinedload(DeliveryProof.distribution),
            joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
        )
        .where(DeliveryProof.volunteer_id == vol.id)
        .order_by(DeliveryProof.updated_at.desc())
    ).unique().scalars().all()

    open_tasks = db.execute(
        select(VolunteerTask).where(VolunteerTask.status == "OPEN").order_by(VolunteerTask.created_at.desc())
    ).scalars().all()

    events = db.execute(select(Event).order_by(Event.start_time.asc())).scalars().all()
    attendance = db.execute(
        select(VolunteerAttendance, Event)
        .join(Event, VolunteerAttendance.event_id == Event.id)
        .where(VolunteerAttendance.volunteer_id == vol.id)
        .order_by(VolunteerAttendance.check_in_time.desc())
    ).all()

    v_skills = [(s.skill_name, s.proficiency_level) for s in vol.skills]
    recommended = []
    for t in open_tasks:
        req = parse_skills_json(t.required_skills_json)
        score, expl = score_volunteer_for_task(
            volunteer_skills=v_skills,
            volunteer_availability=vol.availability,
            volunteer_location=vol.preferred_location,
            volunteer_status=vol.status,
            task_required_skills=req,
            task_location=t.preferred_location,
            task_priority=t.priority,
        )
        recommended.append(
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "required_skills": req,
                "preferred_location": t.preferred_location,
                "priority": t.priority,
                "estimated_hours": float(t.estimated_hours),
                "match_score": score,
                "match_explanation": expl,
            }
        )
    recommended.sort(key=lambda x: x["match_score"], reverse=True)

    return {
        "profile": {
            "id": vol.id,
            "full_name": current_user.full_name,
            "email": current_user.email,
            "phone": current_user.phone,
            "availability": vol.availability,
            "preferred_location": vol.preferred_location,
            "total_hours": float(vol.total_hours),
            "status": vol.status,
            "bio": vol.bio,
            "skills": [{"name": s.skill_name, "proficiency": s.proficiency_level} for s in vol.skills],
        },
        "stats": {
            "assigned_tasks": sum(1 for t in my_tasks if t.status in {"ASSIGNED", "IN_PROGRESS"}),
            "completed_tasks": sum(1 for t in my_tasks if t.status == "COMPLETED"),
            "delivery_tasks_pending": sum(
                1
                for dt in delivery_tasks
                if dt.status in {"ASSIGNED_TO_VOLUNTEER", "OUT_FOR_DELIVERY", "DELIVERED", "REJECTED"}
            ),
            "upcoming_events": len(events),
            "volunteer_hours": float(vol.total_hours),
            "attendance_count": len(attendance),
        },
        "delivery_tasks": [serialize_delivery_proof(dt, include_admin_fields=False) for dt in delivery_tasks],
        "assigned_tasks": [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "required_skills": parse_skills_json(t.required_skills_json),
                "preferred_location": t.preferred_location,
                "priority": t.priority,
                "status": t.status,
                "match_score": t.match_score,
                "match_explanation": t.match_explanation,
                "estimated_hours": float(t.estimated_hours),
            }
            for t in my_tasks
        ],
        "recommended_opportunities": recommended,
        "events": [
            {
                "id": ev.id,
                "title": ev.title,
                "description": ev.description,
                "location_name": ev.location_name,
                "latitude": ev.latitude,
                "longitude": ev.longitude,
                "allowed_radius_meters": ev.allowed_radius_meters,
                "start_time": ev.start_time.isoformat(),
                "end_time": ev.end_time.isoformat(),
                "status": ev.status,
            }
            for ev in events
        ],
        "attendance_history": [
            {
                "id": att.id,
                "event_title": ev.title,
                "location_name": ev.location_name,
                "check_in_time": att.check_in_time.isoformat(),
                "distance_meters": att.distance_meters,
                "within_radius": att.within_radius,
                "is_demo_location": att.is_demo_location,
                "status": att.status,
                "notes": att.notes,
            }
            for att, ev in attendance
        ],
    }


@router.get("/tasks")
def list_all_tasks(_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    tasks = db.execute(select(VolunteerTask).order_by(VolunteerTask.created_at.desc())).scalars().all()
    vols = {v.id: v.user.full_name for v in db.execute(select(Volunteer).options(joinedload(Volunteer.user))).scalars().all()}
    return {
        "items": [
            {
                "id": t.id,
                "title": t.title,
                "description": t.description,
                "required_skills": parse_skills_json(t.required_skills_json),
                "preferred_location": t.preferred_location,
                "priority": t.priority,
                "status": t.status,
                "assigned_volunteer_id": t.assigned_volunteer_id,
                "assigned_volunteer_name": vols.get(t.assigned_volunteer_id) if t.assigned_volunteer_id else None,
                "match_score": t.match_score,
                "match_explanation": t.match_explanation,
                "estimated_hours": float(t.estimated_hours),
            }
            for t in tasks
        ]
    }


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_volunteer_task(
    payload: VolunteerTaskCreate,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    task = VolunteerTask(
        event_id=payload.event_id,
        campaign_id=payload.campaign_id,
        title=payload.title.strip(),
        description=payload.description.strip(),
        required_skills_json=json.dumps([s.strip() for s in payload.required_skills if s.strip()]),
        preferred_location=payload.preferred_location.strip(),
        priority=payload.priority.upper(),
        estimated_hours=payload.estimated_hours,
        status="OPEN",
    )
    db.add(task)
    db.commit()
    db.refresh(task)
    return {"id": task.id, "title": task.title, "status": task.status}


@router.get("/tasks/{task_id}/matches")
def match_volunteers_for_task(
    task_id: int,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    """Run intelligent skill/availability/location/priority matching across all volunteers."""
    task = db.execute(select(VolunteerTask).where(VolunteerTask.id == task_id)).scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")

    req_skills = parse_skills_json(task.required_skills_json)
    vols = db.execute(select(Volunteer).options(joinedload(Volunteer.user), joinedload(Volunteer.skills))).unique().scalars().all()

    ranked = []
    for v in vols:
        v_skills = [(s.skill_name, s.proficiency_level) for s in v.skills]
        score, expl = score_volunteer_for_task(
            volunteer_skills=v_skills,
            volunteer_availability=v.availability,
            volunteer_location=v.preferred_location,
            volunteer_status=v.status,
            task_required_skills=req_skills,
            task_location=task.preferred_location,
            task_priority=task.priority,
        )
        ranked.append(
            {
                "volunteer_id": v.id,
                "full_name": v.user.full_name,
                "availability": v.availability,
                "preferred_location": v.preferred_location,
                "skills": [s.skill_name for s in v.skills],
                "match_score": score,
                "match_explanation": expl,
            }
        )

    ranked.sort(key=lambda x: x["match_score"], reverse=True)
    return {"task_id": task.id, "task_title": task.title, "matches": ranked}


@router.post("/tasks/{task_id}/assign")
def assign_volunteer_to_task(
    task_id: int,
    payload: AssignVolunteerRequest,
    _user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    task = db.execute(select(VolunteerTask).where(VolunteerTask.id == task_id)).scalar_one_or_none()
    vol = db.execute(
        select(Volunteer).options(joinedload(Volunteer.user), joinedload(Volunteer.skills)).where(Volunteer.id == payload.volunteer_id)
    ).unique().scalar_one_or_none()
    if task is None or vol is None:
        raise HTTPException(status_code=404, detail="Task or Volunteer not found.")

    score, expl = score_volunteer_for_task(
        volunteer_skills=[(s.skill_name, s.proficiency_level) for s in vol.skills],
        volunteer_availability=vol.availability,
        volunteer_location=vol.preferred_location,
        volunteer_status=vol.status,
        task_required_skills=parse_skills_json(task.required_skills_json),
        task_location=task.preferred_location,
        task_priority=task.priority,
    )
    task.assigned_volunteer_id = vol.id
    task.match_score = score
    task.match_explanation = expl
    task.status = "ASSIGNED"
    db.commit()
    return {"task_id": task.id, "assigned_to": vol.user.full_name, "match_score": score, "match_explanation": expl}


@router.post("/tasks/{task_id}/claim")
def self_claim_open_task(
    task_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    vol = db.execute(select(Volunteer).options(joinedload(Volunteer.skills)).where(Volunteer.user_id == current_user.id)).unique().scalar_one_or_none()
    task = db.execute(select(VolunteerTask).where(VolunteerTask.id == task_id)).scalar_one_or_none()
    if vol is None or task is None:
        raise HTTPException(status_code=404, detail="Volunteer profile or task not found.")
    if task.status != "OPEN":
        raise HTTPException(status_code=400, detail="Task is no longer open.")

    score, expl = score_volunteer_for_task(
        volunteer_skills=[(s.skill_name, s.proficiency_level) for s in vol.skills],
        volunteer_availability=vol.availability,
        volunteer_location=vol.preferred_location,
        volunteer_status=vol.status,
        task_required_skills=parse_skills_json(task.required_skills_json),
        task_location=task.preferred_location,
        task_priority=task.priority,
    )
    task.assigned_volunteer_id = vol.id
    task.match_score = score
    task.match_explanation = expl
    task.status = "ASSIGNED"
    db.commit()
    return {"task_id": task.id, "status": task.status, "match_score": score}


@router.patch("/tasks/{task_id}/status")
def update_task_status(
    task_id: int,
    payload: TaskStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    task = db.execute(select(VolunteerTask).where(VolunteerTask.id == task_id)).scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=404, detail="Task not found.")

    role_name = current_user.role.name if current_user.role else ""
    if role_name not in ADMIN_ROLES:
        vol = db.execute(select(Volunteer).where(Volunteer.user_id == current_user.id)).scalar_one_or_none()
        if vol is None or task.assigned_volunteer_id != vol.id:
            raise HTTPException(status_code=403, detail="You can only update tasks assigned to you.")

    prev_status = task.status
    task.status = payload.status
    if payload.status == "COMPLETED" and prev_status != "COMPLETED" and task.assigned_volunteer_id:
        vol = db.execute(select(Volunteer).where(Volunteer.id == task.assigned_volunteer_id)).scalar_one_or_none()
        if vol:
            vol.total_hours += task.estimated_hours

    db.commit()
    return {"task_id": task.id, "status": task.status}


@router.get("/events")
def list_events(_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    events = db.execute(select(Event).order_by(Event.start_time.asc())).scalars().all()
    return {
        "items": [
            {
                "id": e.id,
                "title": e.title,
                "description": e.description,
                "location_name": e.location_name,
                "latitude": e.latitude,
                "longitude": e.longitude,
                "allowed_radius_meters": e.allowed_radius_meters,
                "start_time": e.start_time.isoformat(),
                "end_time": e.end_time.isoformat(),
                "status": e.status,
            }
            for e in events
        ]
    }


@router.post("/events", status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreateRequest,
    admin_user: User = Depends(require_roles(*ADMIN_ROLES)),
    db: Session = Depends(get_db),
):
    ev = Event(
        title=payload.title.strip(),
        campaign_id=payload.campaign_id,
        description=payload.description.strip(),
        location_name=payload.location_name.strip(),
        latitude=payload.latitude,
        longitude=payload.longitude,
        allowed_radius_meters=payload.allowed_radius_meters,
        start_time=payload.start_time,
        end_time=payload.end_time,
        status="UPCOMING",
        created_by=admin_user.id,
    )
    db.add(ev)
    db.commit()
    db.refresh(ev)
    return {"id": ev.id, "title": ev.title}


@router.post("/attendance/check-in")
def check_in_attendance(
    payload: AttendanceCheckInRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Record Haversine-verified volunteer attendance (supports Demo Location mode)."""
    vol = db.execute(select(Volunteer).where(Volunteer.user_id == current_user.id)).scalar_one_or_none()
    if vol is None:
        raise HTTPException(status_code=404, detail="Volunteer profile required for attendance check-in.")

    ev = db.execute(select(Event).where(Event.id == payload.event_id)).scalar_one_or_none()
    if ev is None:
        raise HTTPException(status_code=404, detail="Event not found.")

    geo = verify_event_proximity(
        volunteer_lat=payload.latitude,
        volunteer_lng=payload.longitude,
        event_lat=ev.latitude,
        event_lng=ev.longitude,
        allowed_radius_meters=ev.allowed_radius_meters,
    )

    now = datetime.now(timezone.utc)
    att = VolunteerAttendance(
        volunteer_id=vol.id,
        event_id=ev.id,
        check_in_time=now,
        recorded_lat=payload.latitude,
        recorded_lng=payload.longitude,
        distance_meters=geo["distance_meters"],
        within_radius=geo["within_radius"],
        is_demo_location=payload.is_demo_location,
        status=geo["status"],
        notes=payload.notes.strip() or (
            "Demo coordinates used for presentation." if payload.is_demo_location else "HTML5 Geolocation check-in."
        ),
    )
    db.add(att)
    if geo["within_radius"]:
        vol.total_hours += 2  # Credit 2 base event hours on verified check-in

    db.commit()
    return {
        "attendance_id": att.id,
        "event_title": ev.title,
        "distance_meters": geo["distance_meters"],
        "allowed_radius_meters": geo["allowed_radius_meters"],
        "within_radius": geo["within_radius"],
        "status": geo["status"],
        "is_demo_location": payload.is_demo_location,
        "disclaimer": "Geolocation proximity assists field logging and is not foolproof identity proof.",
    }


def _get_authorized_proof_for_volunteer(db: Session, proof_id: int, current_user: User) -> tuple[DeliveryProof, Volunteer]:
    vol = db.execute(select(Volunteer).where(Volunteer.user_id == current_user.id)).scalar_one_or_none()
    proof = db.execute(
        select(DeliveryProof)
        .options(
            joinedload(DeliveryProof.item_donation),
            joinedload(DeliveryProof.beneficiary),
            joinedload(DeliveryProof.volunteer_task),
            joinedload(DeliveryProof.distribution),
            joinedload(DeliveryProof.volunteer).joinedload(Volunteer.user),
        )
        .where(DeliveryProof.id == proof_id)
    ).unique().scalar_one_or_none()
    if proof is None:
        raise HTTPException(status_code=404, detail="Delivery task not found.")
    if vol is None or proof.volunteer_id != vol.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to access or submit delivery proof for a task not assigned to you.",
        )
    return proof, vol


@router.patch("/delivery-proofs/{proof_id}/status")
def update_volunteer_delivery_status(
    proof_id: int,
    payload: DeliveryTaskStatusUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Advance delivery status for an assigned volunteer delivery task."""
    proof, _vol = _get_authorized_proof_for_volunteer(db, proof_id, current_user)
    if proof.status in {"PROOF_SUBMITTED", "VERIFIED", "PENDING_DELIVERY"}:
        raise HTTPException(status_code=400, detail=f"Cannot change status while delivery is {proof.status}.")

    now = datetime.now(timezone.utc)
    proof.status = payload.status
    if payload.status == "DELIVERED":
        proof.delivered_at = now
    if proof.volunteer_task and proof.volunteer_task.status == "ASSIGNED":
        proof.volunteer_task.status = "IN_PROGRESS"

    db.commit()
    return serialize_delivery_proof(proof)


@router.post("/delivery-proofs/{proof_id}/submit")
def submit_volunteer_delivery_proof(
    proof_id: int,
    delivered_quantity: Decimal = Form(...),
    delivery_description: str = Form(...),
    proof_type: str = Form("ITEM_HANDOVER_PHOTO"),
    beneficiary_consent_confirmed: bool = Form(False),
    photo: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Upload delivery photograph proof for a delivery task assigned to the current volunteer."""
    proof, vol = _get_authorized_proof_for_volunteer(db, proof_id, current_user)

    if proof.status not in {"ASSIGNED_TO_VOLUNTEER", "OUT_FOR_DELIVERY", "DELIVERED", "REJECTED"}:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Delivery proof cannot be submitted while status is {proof.status}.",
        )

    clean_type = proof_type.strip().upper()
    if clean_type not in ALLOWED_PROOF_TYPES:
        raise HTTPException(status_code=400, detail="Unsupported delivery proof type.")

    if not beneficiary_consent_confirmed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Privacy & consent confirmation is required before uploading delivery proof.",
        )

    if delivered_quantity <= Decimal("0") or delivered_quantity > proof.assigned_quantity:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Delivered quantity must be between 0 and assigned quantity ({float(proof.assigned_quantity):g} {proof.unit}).",
        )

    clean_desc = delivery_description.strip()
    if len(clean_desc) < 5:
        raise HTTPException(status_code=400, detail="Please enter a short delivery description (at least 5 characters).")

    stored_name, mime_type = validate_and_save_proof_image(photo, proof.proof_code)

    now = datetime.now(timezone.utc)
    proof.delivered_quantity = delivered_quantity
    proof.delivery_description = clean_desc
    proof.proof_type = clean_type
    proof.beneficiary_consent_confirmed = True
    proof.image_storage_path = stored_name
    proof.image_mime_type = mime_type
    proof.delivered_at = proof.delivered_at or now
    proof.submitted_at = now
    proof.status = "PROOF_SUBMITTED"
    proof.admin_remarks = ""

    if proof.volunteer_task:
        if proof.volunteer_task.status != "COMPLETED":
            vol.total_hours += proof.volunteer_task.estimated_hours
        proof.volunteer_task.status = "COMPLETED"

    donation_code = proof.item_donation.donation_code if proof.item_donation else proof.proof_code
    append_ledger_entry(
        db,
        transaction_id=proof.proof_code,
        transaction_type="DELIVERY_PROOF_SUBMITTED",
        amount=Decimal("0.00"),
        description=f"Volunteer submitted {clean_type} for {donation_code} ({float(delivered_quantity):g} {proof.unit})",
        actor_id=current_user.id,
        created_at=now,
    )

    db.add(
        Notification(
            role_target="NGO_ADMIN",
            title=f"Delivery Proof Submitted ({donation_code})",
            message="New donation delivery proof submitted for verification.",
            severity="INFO",
            link_path="/admin/donations?tab=proofs",
        )
    )
    db.commit()
    return serialize_delivery_proof(proof)


@router.get("/delivery-proofs/{proof_id}/image")
def get_volunteer_delivery_proof_image(
    proof_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Serve stored delivery proof image strictly to the assigned volunteer or NGO Admin."""
    role_name = current_user.role.name if current_user.role else ""
    proof = db.execute(select(DeliveryProof).where(DeliveryProof.id == proof_id)).scalar_one_or_none()
    if proof is None:
        raise HTTPException(status_code=404, detail="Delivery proof not found.")

    if role_name not in ADMIN_ROLES:
        vol = db.execute(select(Volunteer).where(Volunteer.user_id == current_user.id)).scalar_one_or_none()
        if vol is None or proof.volunteer_id != vol.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized to view this image.")

    img_path = resolve_proof_image_path(proof.image_storage_path)
    return FileResponse(
        path=img_path,
        media_type=proof.image_mime_type or "image/jpeg",
        headers={"Cache-Control": "no-store"},
    )
