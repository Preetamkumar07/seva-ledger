"""Intelligent volunteer-to-task matching engine with explainable scoring."""

import json


PRIORITY_BONUS = {
    "CRITICAL": 10.0,
    "HIGH": 7.0,
    "MEDIUM": 4.0,
    "LOW": 1.0,
}


def score_volunteer_for_task(
    *,
    volunteer_skills: list[tuple[str, int]],
    volunteer_availability: str,
    volunteer_location: str,
    volunteer_status: str,
    task_required_skills: list[str],
    task_location: str,
    task_priority: str,
) -> tuple[float, str]:
    """Compute a 0-100 matching score and human-readable explanation.

    Weights:
    - Skill overlap & proficiency: up to 55 pts
    - Location affinity: up to 25 pts
    - Availability readiness: up to 10 pts
    - Priority urgency weighting: up to 10 pts
    """
    if volunteer_status != "ACTIVE":
        return 0.0, "Volunteer status is currently inactive."

    skill_map = {name.strip().lower(): prof for name, prof in volunteer_skills}
    req_normalized = [s.strip().lower() for s in task_required_skills if s.strip()]

    if not req_normalized:
        skill_score = 40.0
        matched_skills = []
    else:
        matched_skills = [s for s in req_normalized if s in skill_map]
        overlap_ratio = len(matched_skills) / len(req_normalized)
        avg_prof = (
            sum(skill_map[s] for s in matched_skills) / len(matched_skills) / 5.0
            if matched_skills
            else 0.0
        )
        skill_score = (overlap_ratio * 42.0) + (avg_prof * 13.0)

    v_loc = volunteer_location.strip().lower()
    t_loc = task_location.strip().lower()
    if v_loc and t_loc and v_loc == t_loc:
        loc_score = 25.0
        loc_reason = f"Exact location match ({task_location})"
    elif v_loc and t_loc and (v_loc in t_loc or t_loc in v_loc or any(w in t_loc for w in v_loc.split(","))):
        loc_score = 18.0
        loc_reason = f"Regional proximity match ({volunteer_location} ~ {task_location})"
    else:
        loc_score = 6.0
        loc_reason = f"Remote/cross-city deployment ({volunteer_location} -> {task_location})"

    avail_map = {"FULL_TIME": 10.0, "ON_CALL": 9.0, "WEEKDAYS": 7.5, "WEEKENDS": 7.5}
    avail_score = avail_map.get(volunteer_availability.upper(), 6.0)

    prio_score = PRIORITY_BONUS.get(task_priority.upper(), 4.0)
    total = round(min(100.0, skill_score + loc_score + avail_score + prio_score), 1)

    skill_text = (
        f"Matched {len(matched_skills)}/{len(req_normalized)} required skills ({', '.join(matched_skills)})"
        if req_normalized
        else "General support task (no specialized skills required)"
    )
    explanation = (
        f"{skill_text}; {loc_reason}; Availability: {volunteer_availability}; "
        f"Priority: {task_priority}."
    )
    return total, explanation


def parse_skills_json(raw_json: str) -> list[str]:
    try:
        parsed = json.loads(raw_json or "[]")
        return [str(x) for x in parsed] if isinstance(parsed, list) else []
    except json.JSONDecodeError:
        return []
