"""In-app Notification Center endpoints."""

from fastapi import APIRouter, Depends
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.database import get_db
from app.models.entities import Notification, User

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("")
def list_my_notifications(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    role_name = current_user.role.name if current_user.role else ""
    if role_name == "NGO_ADMIN":
        cond = or_(
            Notification.user_id == current_user.id,
            Notification.role_target.in_(["NGO_ADMIN", "INVENTORY_MANAGER"]),
        )
    else:
        cond = or_(
            Notification.user_id == current_user.id,
            Notification.role_target == role_name,
        )

    stmt = select(Notification).where(cond).order_by(Notification.created_at.desc()).limit(20)
    rows = db.execute(stmt).scalars().all()
    return {
        "unread_count": sum(1 for n in rows if not n.is_read),
        "items": [
            {
                "id": n.id,
                "title": n.title,
                "message": n.message,
                "severity": n.severity,
                "is_read": n.is_read,
                "link_path": n.link_path,
                "created_at": n.created_at.isoformat(),
            }
            for n in rows
        ],
    }


@router.post("/{notif_id}/read")
def mark_notification_read(notif_id: int, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    n = db.execute(select(Notification).where(Notification.id == notif_id)).scalar_one_or_none()
    if n:
        n.is_read = True
        db.commit()
    return {"ok": True}
