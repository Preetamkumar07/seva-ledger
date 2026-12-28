"""Data-grounded AI NGO Assistant.

Answers administrator operational questions strictly from live SQL database
queries. Never fabricates financial figures. Optionally enriches wording via an
external LLM API if `LLM_API_KEY` is configured, while working 100% offline.
"""

from datetime import datetime, timedelta, timezone
from decimal import Decimal
import httpx
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.models.entities import (
    Beneficiary,
    Campaign,
    DistributionRecord,
    Donation,
    Expense,
    InventoryBatch,
    InventoryItem,
    Volunteer,
    VolunteerTask,
)


def _gather_live_metrics(db: Session) -> dict:
    now = datetime.now(timezone.utc)
    month_start = now.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
    soon_cutoff = now + timedelta(days=30)

    total_donations = db.execute(
        select(func.coalesce(func.sum(Donation.amount), 0)).where(Donation.status == "VERIFIED")
    ).scalar_one()

    month_donations = db.execute(
        select(func.coalesce(func.sum(Donation.amount), 0)).where(
            Donation.status == "VERIFIED",
            Donation.created_at >= month_start,
        )
    ).scalar_one()

    month_donation_count = db.execute(
        select(func.count(Donation.id)).where(
            Donation.status == "VERIFIED",
            Donation.created_at >= month_start,
        )
    ).scalar_one()

    total_expenses = db.execute(select(func.coalesce(func.sum(Expense.amount), 0))).scalar_one()
    month_expenses = db.execute(
        select(func.coalesce(func.sum(Expense.amount), 0)).where(Expense.transaction_date >= month_start)
    ).scalar_one()

    expiring_batches = db.execute(
        select(InventoryBatch, InventoryItem)
        .join(InventoryItem, InventoryBatch.item_id == InventoryItem.id)
        .where(
            InventoryBatch.quantity_available > 0,
            InventoryBatch.expiry_date.is_not(None),
            InventoryBatch.expiry_date >= now,
            InventoryBatch.expiry_date <= soon_cutoff,
        )
        .order_by(InventoryBatch.expiry_date.asc())
    ).all()

    active_campaigns = db.execute(
        select(Campaign).where(Campaign.status == "ACTIVE")
    ).scalars().all()

    neediest_campaigns = sorted(
        active_campaigns,
        key=lambda c: float(c.raised_amount / c.target_amount) if c.target_amount > 0 else 1.0,
    )[:3]

    active_volunteers = db.execute(
        select(func.count(Volunteer.id)).where(Volunteer.status == "ACTIVE")
    ).scalar_one()

    open_tasks = db.execute(
        select(func.count(VolunteerTask.id)).where(VolunteerTask.status == "OPEN")
    ).scalar_one()

    total_beneficiaries = db.execute(select(func.count(Beneficiary.id))).scalar_one()
    month_distributions = db.execute(
        select(func.count(DistributionRecord.id)).where(DistributionRecord.distributed_at >= month_start)
    ).scalar_one()

    return {
        "month_label": now.strftime("%B %Y"),
        "total_verified_donations": float(Decimal(total_donations)),
        "month_verified_donations": float(Decimal(month_donations)),
        "month_donation_count": int(month_donation_count),
        "total_expenses": float(Decimal(total_expenses)),
        "month_expenses": float(Decimal(month_expenses)),
        "available_balance": float(Decimal(total_donations) - Decimal(total_expenses)),
        "expiring_batches": [
            {
                "batch_code": b.batch_code,
                "item_name": item.name,
                "quantity": float(b.quantity_available),
                "unit": item.unit,
                "expiry_date": b.expiry_date.strftime("%Y-%m-%d") if b.expiry_date else None,
            }
            for b, item in expiring_batches
        ],
        "neediest_campaigns": [
            {
                "title": c.title,
                "raised": float(c.raised_amount),
                "target": float(c.target_amount),
                "gap": float(max(Decimal("0"), c.target_amount - c.raised_amount)),
                "pct": round(float(c.raised_amount / c.target_amount) * 100, 1) if c.target_amount else 0.0,
            }
            for c in neediest_campaigns
        ],
        "active_volunteers": int(active_volunteers),
        "open_tasks": int(open_tasks),
        "total_beneficiaries": int(total_beneficiaries),
        "month_distributions": int(month_distributions),
    }


def _build_grounded_answer(question: str, m: dict) -> str:
    q = question.lower()

    if any(k in q for k in ["receive", "donation", "this month", "raised", "fund"]):
        return (
            f"In {m['month_label']}, SEVA-LEDGER recorded INR {m['month_verified_donations']:,.2f} "
            f"across {m['month_donation_count']} verified donations. Cumulative verified donations stand at "
            f"INR {m['total_verified_donations']:,.2f}, with INR {m['available_balance']:,.2f} available after "
            f"INR {m['total_expenses']:,.2f} in recorded expenses."
        )

    if any(k in q for k in ["expir", "inventory", "stock", "batch", "fefo"]):
        batches = m["expiring_batches"]
        if not batches:
            return "No active inventory batches are scheduled to expire within the next 30 days."
        lines = [
            f"- {b['batch_code']} ({b['item_name']}): {b['quantity']} {b['unit']} expires on {b['expiry_date']}"
            for b in batches[:5]
        ]
        return (
            f"There are {len(batches)} active batch(es) expiring within 30 days (prioritized first by FEFO):\n"
            + "\n".join(lines)
        )

    if any(k in q for k in ["campaign", "funding", "need", "gap"]):
        camps = m["neediest_campaigns"]
        if not camps:
            return "There are currently no active campaigns requiring additional funding."
        lines = [
            f"- {c['title']}: {c['pct']}% funded (INR {c['raised']:,.2f} / INR {c['target']:,.2f}, gap INR {c['gap']:,.2f})"
            for c in camps
        ]
        return "Active campaigns with the largest remaining funding needs:\n" + "\n".join(lines)

    if any(k in q for k in ["volunteer", "task", "available", "staff"]):
        return (
            f"There are currently {m['active_volunteers']} active registered volunteers and "
            f"{m['open_tasks']} open unassigned field tasks awaiting matching."
        )

    return (
        f"Monthly Summary ({m['month_label']}):\n"
        f"- Verified Donations (Month): INR {m['month_verified_donations']:,.2f} ({m['month_donation_count']} gifts)\n"
        f"- Recorded Expenses (Month): INR {m['month_expenses']:,.2f}\n"
        f"- Net Available Balance (All-Time): INR {m['available_balance']:,.2f}\n"
        f"- Expiring Batches (<30 days): {len(m['expiring_batches'])}\n"
        f"- Active Volunteers: {m['active_volunteers']} | Open Tasks: {m['open_tasks']}\n"
        f"- Distributions This Month: {m['month_distributions']} | Beneficiaries Supported: {m['total_beneficiaries']}"
    )


async def answer_ngo_question(db: Session, question: str) -> dict:
    """Return a database-grounded answer, optionally polished by an external LLM."""
    metrics = _gather_live_metrics(db)
    grounded = _build_grounded_answer(question, metrics)

    settings = get_settings()
    mode = "DATA_GROUNDED_SQL"
    final_answer = grounded

    if settings.llm_api_key:
        try:
            async with httpx.AsyncClient(timeout=8.0) as client:
                resp = await client.post(
                    f"{settings.llm_api_base_url.rstrip('/')}/chat/completions",
                    headers={"Authorization": f"Bearer {settings.llm_api_key}"},
                    json={
                        "model": settings.llm_model,
                        "messages": [
                            {
                                "role": "system",
                                "content": (
                                    "You are SEVA-LEDGER's NGO analytics assistant. Use ONLY the verified "
                                    "database facts provided. Never invent numbers."
                                ),
                            },
                            {
                                "role": "user",
                                "content": f"Question: {question}\n\nVerified Database Facts:\n{metrics}\n\nDraft Answer:\n{grounded}",
                            },
                        ],
                        "temperature": 0.2,
                    },
                )
                if resp.status_code == 200:
                    data = resp.json()
                    content = data.get("choices", [{}])[0].get("message", {}).get("content")
                    if content:
                        final_answer = content
                        mode = "DATA_GROUNDED_LLM"
        except Exception:
            # Graceful fallback: never fail when external LLM is unreachable
            pass

    return {
        "question": question,
        "answer": final_answer,
        "mode": mode,
        "supporting_metrics": metrics,
    }
