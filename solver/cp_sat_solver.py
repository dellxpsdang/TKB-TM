from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any, Callable

try:
    from ortools.sat.python import cp_model
except ImportError as exc:  # surfaced by the health endpoint and UI
    cp_model = None
    _ortools_import_error = str(exc)
else:
    _ortools_import_error = ""


DAYS = ("MON", "TUE", "WED", "THU", "FRI")


def required_morning_periods(day: str, grade: int, morning_periods: int) -> int:
    """Khối 6, 7, 9 học bốn tiết sáng vào thứ Tư và thứ Sáu."""
    if grade != 8 and day in ("WED", "FRI"):
        return min(4, morning_periods)
    return morning_periods


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def pattern_weeks(pattern: str) -> tuple[str, ...]:
    return ("ODD", "EVEN") if pattern == "EVERY" else (pattern,)


def patterns_overlap(left: str, right: str) -> bool:
    return left == "EVERY" or right == "EVERY" or left == right


@dataclass
class Unit:
    id: str
    assignment_id: str
    class_id: str
    teacher_id: str
    subject_id: str
    periods: int
    required_equivalent: int
    pattern: str
    allowed_session: str
    preferred_session: str
    max_periods_per_session: int
    requires_room: bool
    room_type_required: str | None
    room_id: str | None
    subject_code: str
    subject_name: str
    class_name: str
    teacher_name: str

    def report(self) -> dict[str, Any]:
        return {
            "assignment_id": self.assignment_id,
            "class_id": self.class_id,
            "className": self.class_name,
            "subject_id": self.subject_id,
            "subjectName": self.subject_name,
            "teacher_id": self.teacher_id,
            "teacherName": self.teacher_name,
            "missing_periods": self.periods,
            "missing_required_periods": self.required_equivalent,
        }


@dataclass(frozen=True)
class Candidate:
    day: str
    session: str
    start: int
    room_id: str | None
    variable: Any


def _make_entry(
    *,
    entry_id: str,
    class_id: str,
    teacher_id: str,
    subject_id: str,
    room_id: str | None,
    day: str,
    session: str,
    period: int,
    pattern: str = "EVERY",
    source: str = "FIXED",
    locked: bool = True,
    double_part: int = 0,
) -> dict[str, Any]:
    return {
        "id": entry_id,
        "version_id": "pending-version",
        "academic_week_pattern": pattern,
        "class_id": class_id,
        "teacher_id": teacher_id,
        "subject_id": subject_id,
        "room_id": room_id,
        "day_of_week": day,
        "session": session,
        "period": period,
        "slot_index": DAYS.index(day) * 9 + (period - 1 if session == "MORNING" else 5 + period - 1),
        "is_double_period_part": double_part,
        "locked": locked,
        "source": source,
        "created_at": now_iso(),
        "updated_at": now_iso(),
    }


def prepare_problem(database: dict[str, Any], scope: dict[str, Any]) -> tuple[list[Unit], list[dict[str, Any]], int, dict[str, Any]]:
    settings = database.get("schoolSettings") or {}
    sched_config = database.get("schedulingConfig") or {}
    school_days = [day for day in settings.get("school_days", DAYS) if day in DAYS]
    morning_periods_by_day = {day: max(0, min(5, int(settings.get("morning_periods_by_day", {}).get(day, settings.get("morning_periods", 5))))) for day in DAYS}
    morning_periods = max(int(settings.get("morning_periods", 5)), max(morning_periods_by_day.values(), default=0))
    afternoon_periods = int(settings.get("afternoon_periods", 4))
    classes = [item for item in database.get("classes", []) if item.get("active", True)]
    teachers = [item for item in database.get("teachers", []) if item.get("active", True)]
    subjects = [item for item in database.get("subjects", []) if item.get("active", True)]
    rooms = [item for item in database.get("rooms", []) if item.get("active", True)]
    active_assignments = [item for item in database.get("teachingAssignments", []) if item.get("active", True)]
    # Sample PCCM can remain in a database from earlier scheduler runs. It is
    # useful as a template in management screens, but must never be treated as
    # the school's authoritative teacher allocation by the solver.
    sample_assignments = [
        item for item in active_assignments
        if str(item.get("notes", "")).startswith("Mẫu phân công chuẩn GDPT 2018")
    ]
    assignments = [item for item in active_assignments if item not in sample_assignments]
    requirements = database.get("teachingRequirements", [])
    classes_by_id = {item["id"]: item for item in classes}
    teachers_by_id = {item["id"]: item for item in teachers}
    subjects_by_id = {item["id"]: item for item in subjects}
    assignments_by_id = {item["id"]: item for item in assignments}
    requirement_by_assignment = {item.get("assignment_id"): item for item in requirements}

    active_version = next((version for version in database.get("timetableVersions", []) if version.get("is_active")), None)
    shl_subject_ids = {subject["id"] for subject in subjects if subject.get("subject_code", "").upper() == "SHL" or "sinh hoạt lớp" in subject.get("subject_name", "").lower()}
    old_entries = [
        entry for entry in database.get("timetableEntries", [])
        if active_version and entry.get("version_id") == active_version.get("id")
        and entry.get("subject_id") not in shl_subject_ids
        and not any(subject.get("id") == entry.get("subject_id") and (
            subject.get("subject_code", "").upper() == "SHL" or "sinh hoạt lớp" in subject.get("subject_name", "").lower()
        ) for subject in subjects)
    ]
    kept: list[dict[str, Any]] = []
    seen_keys: set[str] = set()
    target_type = scope.get("type", "ALL")
    target_id = scope.get("targetId")
    for entry in old_entries:
        cls = classes_by_id.get(entry.get("class_id"))
        keep = bool(entry.get("locked") or entry.get("source") == "FIXED")
        if target_type == "GRADE" and cls and cls.get("grade") != int(target_id):
            keep = True
        elif target_type == "CLASS" and entry.get("class_id") != target_id:
            keep = True
        elif target_type == "TEACHER" and entry.get("teacher_id") != target_id:
            keep = True
        if keep:
            key = "_".join(str(entry.get(field, "")) for field in (
                "academic_week_pattern", "day_of_week", "session", "period", "class_id"
            ))
            if key not in seen_keys:
                kept.append({**entry, "version_id": "pending-version"})
                seen_keys.add(key)

    fixed_periods = [item for item in database.get("fixedPeriods", []) if item.get("type") != "HOMEROOM" and item.get("subject_id") not in shl_subject_ids]
    for class_index, cls in enumerate(classes):
        for fixed in fixed_periods:
            if fixed.get("class_id") and fixed.get("class_id") != cls["id"]:
                continue
            day = fixed.get("day_of_week")
            session = fixed.get("session")
            period = int(fixed.get("period", 1))
            key = f"EVERY_{day}_{session}_{period}_{cls['id']}"
            if key in seen_keys:
                continue
            subject_id = fixed.get("subject_id")
            if subject_id not in subjects_by_id:
                subject_id = subjects[0]["id"] if subjects else ""
            teacher_id = cls.get("homeroom_teacher_id") or fixed.get("teacher_id")
            if teacher_id not in teachers_by_id:
                teacher_id = teachers[class_index % len(teachers)]["id"] if teachers else ""
            kept.append(_make_entry(
                entry_id=f"fix-entry-{cls['id']}-{day}-{session}-{period}",
                class_id=cls["id"], teacher_id=teacher_id, subject_id=subject_id,
                room_id=fixed.get("room_id") or cls.get("fixed_room_id"),
                day=day, session=session, period=period,
            ))
            seen_keys.add(key)

    target_assignments = []
    for assignment in assignments:
        cls = classes_by_id.get(assignment.get("class_id"))
        if not cls:
            continue
        if target_type == "GRADE" and cls.get("grade") != int(target_id):
            continue
        if target_type == "CLASS" and assignment.get("class_id") != target_id:
            continue
        if target_type == "TEACHER" and assignment.get("teacher_id") != target_id:
            continue
        target_assignments.append(assignment)

    # Fixed subject rules are mandatory occupied periods when a matching PCCM exists.
    for rule in database.get("fixedSubjectRules", []):
        if not rule.get("active", True):
            continue
        if rule.get("subject_id") in shl_subject_ids:
            continue
        for cls in classes:
            if rule.get("target_scope") == "GRADE" and rule.get("target_grades") and cls.get("grade") not in rule["target_grades"]:
                continue
            if rule.get("target_scope") == "CLASS" and cls["id"] not in (rule.get("target_class_ids") or []):
                continue
            assignment = next((item for item in target_assignments if item.get("class_id") == cls["id"] and item.get("subject_id") == rule.get("subject_id")), None)
            if not assignment:
                continue
            for offset in range(int(rule.get("periods_count", 1))):
                period = int(rule.get("start_period", 1)) + offset
                day = rule.get("day_of_week")
                session = rule.get("session")
                key = f"EVERY_{day}_{session}_{period}_{cls['id']}"
                if key in seen_keys:
                    continue
                teacher_id = assignment.get("teacher_id") or cls.get("homeroom_teacher_id") or (teachers[0]["id"] if teachers else "")
                kept.append(_make_entry(
                    entry_id=f"fix-sub-rule-{rule.get('id')}-{cls['id']}-{day}-{session}-{period}",
                    class_id=cls["id"], teacher_id=teacher_id, subject_id=rule["subject_id"],
                    room_id=cls.get("fixed_room_id"), day=day, session=session, period=period,
                    double_part=(offset + 1 if int(rule.get("periods_count", 1)) >= 2 else 0),
                ))
                seen_keys.add(key)

    tin_subject_ids = {
        subject["id"] for subject in subjects
        if subject.get("subject_code", "").upper() == "TIN"
        or "tin học" in subject.get("subject_name", "").lower()
    }
    normalized_kept: list[dict[str, Any]] = []
    weekly_subject_slots: set[tuple[str, str, str, int, str]] = set()
    for entry in kept:
        if entry.get("subject_id") not in tin_subject_ids:
            # Only Tin học alternates; normalize retained/locked lessons too,
            # so stale parity flags cannot make any other subject disappear.
            entry["academic_week_pattern"] = "EVERY"
            key = (entry.get("class_id", ""), entry.get("day_of_week", ""), entry.get("session", ""),
                   int(entry.get("period", 0)), entry.get("subject_id", ""))
            if key in weekly_subject_slots:
                continue
            weekly_subject_slots.add(key)
        normalized_kept.append(entry)
    kept = normalized_kept

    units: list[Unit] = []
    for assignment in target_assignments:
        cls = classes_by_id.get(assignment.get("class_id"))
        teacher = teachers_by_id.get(assignment.get("teacher_id"))
        subject = subjects_by_id.get(assignment.get("subject_id"))
        if not cls or not teacher or not subject:
            continue
        req = requirement_by_assignment.get(assignment["id"], {})
        per_cycle = int(req.get("periods_per_cycle", assignment.get("periods_per_week", 0)))
        subject = subjects_by_id.get(assignment.get("subject_id"), {})
        code = subject.get("subject_code", "").upper()
        name = subject.get("subject_name", "").lower()
        if code == "SHL" or "sinh hoạt lớp" in name:
            continue
        is_tin = code == "TIN" or subject.get("id") == "sub-tin" or "tin học" in name
        already = sum(1 for entry in kept if entry.get("class_id") == cls["id"] and
                      entry.get("subject_id") == subject["id"] and entry.get("teacher_id") == teacher["id"])
        count = per_cycle - already
        if count <= 0:
            continue
        pattern = {"ODD_WEEK": "ODD", "EVEN_WEEK": "EVEN"}.get(req.get("week_pattern", "EVERY_WEEK"), "EVERY")
        is_gdtc = code == "GDTC" or subject.get("id") == "sub-gdtc" or "thể dục" in name or "thể chất" in name
        is_hdtn = code == "HDTN" or subject.get("id") == "sub-hdtn" or "trải nghiệm" in name
        # Tin học is the only subject that alternates by academic week.
        # Ignore stale requirement patterns on every other subject so GDTC
        # (and all other weekly subjects) remains in both week schedules.
        if not is_tin:
            pattern = "EVERY"
        subject_session = subject.get("allowed_session", "BOTH")
        req_session = req.get("allowed_session", subject_session)
        if is_tin or is_gdtc or is_hdtn:
            allowed_session = "AFTERNOON"
        elif subject_session == "MORNING" or req_session == "MORNING":
            allowed_session = "MORNING"
        elif subject_session == "AFTERNOON" or req_session == "AFTERNOON":
            allowed_session = "AFTERNOON"
        else:
            allowed_session = req_session or "BOTH"
        preferred_session = req.get("preferred_session", subject.get("preferred_session", "NONE"))
        if allowed_session != "BOTH":
            preferred_session = allowed_session
        max_per_session = int(req.get("max_periods_per_session", subject.get("max_periods_per_session", 2)))
        allow_double = bool(req.get("allow_double_period", subject.get("allow_double_period", False)))
        # Room occupancy has no capacity constraint, but lessons that require a
        # room must still use an active room of the configured type.
        room_id = subject.get("room_id") if subject.get("room_id") in {room.get("id") for room in rooms} else None
        requires_room = bool(req.get("requires_room", subject.get("requires_room", False)))
        room_type = req.get("room_type_required", subject.get("room_type_required"))

        def add_unit(suffix: str, periods: int, unit_pattern: str, unit_session: str, unit_preferred: str, unit_double: bool, room_required: bool = requires_room, unit_max_per_session: int = max_per_session, required_equivalent: int | None = None) -> None:
            units.append(Unit(
                id=f"unit-{assignment['id']}-{suffix}", assignment_id=assignment["id"],
                class_id=cls["id"], teacher_id=teacher["id"], subject_id=subject["id"],
                periods=periods, required_equivalent=periods if required_equivalent is None else required_equivalent,
                pattern=unit_pattern, allowed_session=unit_session,
                preferred_session=unit_preferred, max_periods_per_session=unit_max_per_session,
                requires_room=room_required, room_type_required=room_type,
                room_id=room_id, subject_code=subject.get("subject_code", ""),
                subject_name=subject.get("subject_name", ""),
                class_name=cls.get("class_code", cls.get("class_name", "")),
                teacher_name=teacher.get("full_name", ""),
            ))

        unit_index = 1
        if is_tin:
            grade = int(cls.get("grade", 0))
            tin_pattern = pattern if pattern != "EVERY" else ("ODD" if grade in (6, 9) else "EVEN")
            add_unit(f"tin-biweekly-{unit_index}", 2, tin_pattern, "AFTERNOON", "AFTERNOON", True, required_equivalent=2)
            continue
        if is_gdtc and count >= 2:
            add_unit(f"gdtc-{unit_index}", 2, pattern, "AFTERNOON", "AFTERNOON", True)
            count -= 2
            unit_index += 1
        if is_hdtn and count >= 3:
            add_unit(f"tpl-{unit_index}", 3, pattern, allowed_session, preferred_session, True, unit_max_per_session=3)
            count -= 3
            unit_index += 1
        if allow_double:
            while count >= 2:
                add_unit(f"dbl-{unit_index}", 2, pattern, allowed_session, preferred_session, True)
                count -= 2
                unit_index += 1
        while count > 0:
            add_unit(f"sgl-{unit_index}", 1, pattern, allowed_session, preferred_session, False)
            count -= 1
            unit_index += 1

    morning_load_complete_by_class: dict[str, bool] = {}
    for cls in classes:
        required_morning = sum(
            morning_periods_by_day[day] if "morning_periods_by_day" in settings
            else required_morning_periods(day, int(cls.get("grade", 0)), morning_periods)
            for day in school_days
        )
        available_morning = sum(
            int(requirement_by_assignment.get(assignment.get("id"), {}).get("periods_per_cycle", assignment.get("periods_per_week", 0)))
            for assignment in assignments
            if assignment.get("class_id") == cls["id"]
            and assignment.get("subject_id") in subjects_by_id
            and subjects_by_id[assignment["subject_id"]].get("subject_code", "").upper() not in ("TIN", "GDTC", "HDTN", "SHL")
            and subjects_by_id[assignment["subject_id"]].get("id") not in ("sub-tin", "sub-gdtc", "sub-hdtn")
            and "trải nghiệm" not in subjects_by_id[assignment["subject_id"]].get("subject_name", "").lower()
            and "tin học" not in subjects_by_id[assignment["subject_id"]].get("subject_name", "").lower()
            and "thể dục" not in subjects_by_id[assignment["subject_id"]].get("subject_name", "").lower()
            and "thể chất" not in subjects_by_id[assignment["subject_id"]].get("subject_name", "").lower()
            and subjects_by_id[assignment["subject_id"]].get("allowed_session", "BOTH") != "AFTERNOON"
            and requirement_by_assignment.get(assignment.get("id"), {}).get("allowed_session", subjects_by_id[assignment["subject_id"]].get("allowed_session", "BOTH")) != "AFTERNOON"
        )
        available_morning += sum(
            1 for fixed in fixed_periods
            if fixed.get("session") == "MORNING"
            and fixed.get("day_of_week") in school_days
            and (not fixed.get("class_id") or fixed.get("class_id") == cls["id"])
        )
        morning_load_complete_by_class[cls["id"]] = available_morning >= required_morning

    # The percentage denominator must count actual timetable periods, not
    # weekly quota equivalents. Include retained/fixed entries exactly once.
    total_required = len(kept) + sum(unit.periods for unit in units)
    return units, kept, total_required, {
        "days": school_days,
        "morning_periods": morning_periods,
        "morning_periods_by_day": morning_periods_by_day,
        "has_morning_periods_by_day": "morning_periods_by_day" in settings,
        "enforce_daily_morning_load_by_class": morning_load_complete_by_class,
        "afternoon_periods": afternoon_periods,
        "minimum_afternoon_periods": int(settings.get("minimum_afternoon_periods", 0)),
        "classes": classes,
        "teachers": teachers,
        "subjects": subjects,
        "rooms": rooms,
        "teacher_availability": database.get("teacherAvailability", []),
        "class_availability": database.get("classAvailability", []),
        "config": sched_config,
        "ignored_sample_assignment_count": len(sample_assignments),
    }


def build_model(units: list[Unit], fixed_entries: list[dict[str, Any]], context: dict[str, Any], relaxed: bool = False):
    model = cp_model.CpModel()
    classes = context["classes"]
    classes_by_id = {item["id"]: item for item in classes}
    teachers = context["teachers"]
    rooms = context["rooms"]
    subjects = context["subjects"]
    teachers_by_id = {item["id"]: item for item in teachers}
    rooms_by_id = {item["id"]: item for item in rooms}
    school_days = context["days"]
    teacher_availability = context["teacher_availability"]
    class_availability = context["class_availability"]
    variables_by_unit: dict[str, list[Candidate]] = {}
    all_variables: list[Any] = []
    class_buckets: dict[tuple[str, str, str, int, str], list[Any]] = defaultdict(list)
    teacher_buckets: dict[tuple[str, str, str, int, str], list[Any]] = defaultdict(list)
    teacher_load_buckets: dict[tuple[str, str, str], list[tuple[Any, int]]] = defaultdict(list)
    teacher_week_buckets: dict[tuple[str, str], list[tuple[Any, int]]] = defaultdict(list)
    subject_load_buckets: dict[tuple[str, str, str, str, str], list[tuple[Any, int]]] = defaultdict(list)
    afternoon_usage: list[tuple[Any, int]] = []
    preference_costs: list[tuple[Any, int]] = []
    fixed_class_slots: set[tuple[str, str, str, int, str]] = set()
    fixed_teacher_slots: set[tuple[str, str, str, int, str]] = set()

    def actual_weeks(pattern: str) -> tuple[str, ...]:
        return pattern_weeks(pattern)

    for entry in fixed_entries:
        for week in actual_weeks(entry.get("academic_week_pattern", "EVERY")):
            key = (entry["class_id"], entry["day_of_week"], entry["session"], int(entry["period"]), week)
            fixed_class_slots.add(key)
            fixed_teacher_slots.add((entry["teacher_id"], key[1], key[2], key[3], week))

    class_availability_map = {
        (item.get("class_id"), item.get("day_of_week"), item.get("session")): item.get("available", True)
        for item in class_availability
    }
    unavailable_teacher_slots = {
        (item.get("teacher_id"), item.get("day_of_week"), item.get("session"))
        for item in teacher_availability if item.get("availability") == "UNAVAILABLE"
    }
    variable_index = 0
    for unit in units:
        sessions = [unit.allowed_session] if unit.allowed_session in ("MORNING", "AFTERNOON") else ["MORNING", "AFTERNOON"]
        room_options: list[str | None]
        if unit.requires_room:
            room_options = [room["id"] for room in rooms if not unit.room_type_required or room.get("room_type") == unit.room_type_required]
        else:
            room_options = [unit.room_id if unit.room_id in rooms_by_id else None]
        candidates: list[Candidate] = []
        for day in school_days:
            for session in sessions:
                if (unit.teacher_id, day, session) in unavailable_teacher_slots or (unit.teacher_id, day, "ALL_DAY") in unavailable_teacher_slots:
                    continue
                if class_availability_map.get((unit.class_id, day, session), True) is False:
                    continue
                max_periods = (context["morning_periods_by_day"][day] if context.get("has_morning_periods_by_day") else context["morning_periods"]) if session == "MORNING" else context["afternoon_periods"]
                if session == "MORNING" and not context.get("has_morning_periods_by_day") and day in ("WED", "FRI") and int(classes_by_id.get(unit.class_id, {}).get("grade", 0)) != 8:
                    max_periods = min(max_periods, 4)
                for start in range(1, max_periods - unit.periods + 2):
                    for room_id in room_options:
                        blocked = False
                        for offset in range(unit.periods):
                            period = start + offset
                            for week in actual_weeks(unit.pattern):
                                if (unit.class_id, day, session, period, week) in fixed_class_slots:
                                    blocked = True
                                if (unit.teacher_id, day, session, period, week) in fixed_teacher_slots:
                                    # Whole-school assembly can share its supervising teacher.
                                    if not (day == "MON" and session == "MORNING" and period == 1):
                                        blocked = True
                        if blocked:
                            continue
                        var = model.NewBoolVar(f"x_{variable_index}")
                        variable_index += 1
                        candidate = Candidate(day, session, start, room_id, var)
                        candidates.append(candidate)
                        all_variables.append(var)
                        for offset in range(unit.periods):
                            period = start + offset
                            for week in actual_weeks(unit.pattern):
                                class_buckets[(unit.class_id, day, session, period, week)].append(var)
                                teacher_buckets[(unit.teacher_id, day, session, period, week)].append(var)
                        for week in actual_weeks(unit.pattern):
                            teacher_load_buckets[(unit.teacher_id, week, day)].append((var, unit.periods))
                            teacher_week_buckets[(unit.teacher_id, week)].append((var, unit.periods))
                            subject_load_buckets[(unit.class_id, unit.subject_id, day, session, week)].append((var, unit.periods))
                        if session == "AFTERNOON":
                            afternoon_usage.append((var, unit.periods))
                        if unit.preferred_session in ("MORNING", "AFTERNOON") and unit.preferred_session != session:
                            preference_costs.append((var, unit.periods))
        variables_by_unit[unit.id] = candidates
        selected_terms = [candidate.variable for candidate in candidates]
        if relaxed:
            unassigned = model.NewBoolVar(f"unassigned_{unit.id}")
            model.Add(sum(selected_terms) + unassigned == 1)
            preference_costs.append((unassigned, 1_000_000 * unit.periods))
            variables_by_unit[unit.id].append(Candidate("", "", 0, None, unassigned))
        elif selected_terms:
            model.AddExactlyOne(selected_terms)
        else:
            model.Add(False)

    for bucket in class_buckets.values():
        model.AddAtMostOne(bucket)
    for bucket in teacher_buckets.values():
        model.AddAtMostOne(bucket)
    # Weekly/daily teacher capacities include retained and fixed lessons as constants.
    for (teacher_id, week, day), terms in teacher_load_buckets.items():
        constant = sum(1 for entry in fixed_entries if entry.get("teacher_id") == teacher_id and entry.get("day_of_week") == day and
                       entry.get("academic_week_pattern", "EVERY") in ("EVERY", week))
        teacher = teachers_by_id.get(teacher_id, {})
        cap = int(teacher.get("max_periods_per_day", 99))
        model.Add(sum(var * periods for var, periods in terms) + constant <= cap)
    for (teacher_id, week), terms in teacher_week_buckets.items():
        constant = sum(1 for entry in fixed_entries if entry.get("teacher_id") == teacher_id and
                       entry.get("academic_week_pattern", "EVERY") in ("EVERY", week))
        cap = int(teachers_by_id.get(teacher_id, {}).get("max_periods_per_week", 999))
        model.Add(sum(var * periods for var, periods in terms) + constant <= cap)
    subject_by_id = {item["id"]: item for item in subjects}
    gdtc_ids = {
        subject["id"] for subject in subjects
        if subject.get("subject_code", "").upper() == "GDTC"
        or "thể dục" in subject.get("subject_name", "").lower()
        or "thể chất" in subject.get("subject_name", "").lower()
    }
    for (class_id, subject_id, day, session, week), terms in subject_load_buckets.items():
        subject = subject_by_id.get(subject_id, {})
        name = subject.get("subject_name", "").lower()
        code = subject.get("subject_code", "").upper()
        special = 2 if "TIN" in code or "tin học" in name or "GDTC" in code or "thể dục" in name or "thể chất" in name else 3 if code == "HDTN" or "trải nghiệm" in name else 0
        max_load = max(int(subject.get("max_periods_per_session", 2)), special)
        constant = sum(1 for entry in fixed_entries if entry.get("class_id") == class_id and entry.get("subject_id") == subject_id and
                       entry.get("day_of_week") == day and entry.get("session") == session and
                       entry.get("academic_week_pattern", "EVERY") in ("EVERY", week))
        model.Add(sum(var * periods for var, periods in terms) + constant <= max_load)

    # Build slot occupancy Booleans for class block rules and teacher-gap objectives.
    class_slot_vars: dict[tuple[str, str, str, int, str], list[Any]] = defaultdict(list)
    teacher_slot_vars: dict[tuple[str, str, str, int, str], list[Any]] = defaultdict(list)
    for unit in units:
        for candidate in variables_by_unit[unit.id]:
            if candidate.start == 0:  # relaxed model's unassigned literal
                continue
            for offset in range(unit.periods):
                for week in actual_weeks(unit.pattern):
                    class_slot_vars[(unit.class_id, candidate.day, candidate.session, candidate.start + offset, week)].append(candidate.variable)
                    teacher_slot_vars[(unit.teacher_id, candidate.day, candidate.session, candidate.start + offset, week)].append(candidate.variable)

    class_occ: dict[tuple[str, str, str, int, str], Any] = {}
    teacher_occ: dict[tuple[str, str, str, int, str], Any] = {}
    all_teacher_ids = [teacher["id"] for teacher in teachers]
    gdtc_start_terms: dict[tuple[str, str, str], list[Any]] = defaultdict(list)
    for unit in units:
        if unit.subject_id not in gdtc_ids:
            continue
        for candidate in variables_by_unit[unit.id]:
            if candidate.start == 3 and candidate.session == "AFTERNOON":
                for week in actual_weeks(unit.pattern):
                    gdtc_start_terms[(unit.class_id, candidate.day, week)].append(candidate.variable)
    for cls in classes:
        for week in ("ODD", "EVEN"):
            for day in school_days:
                for session, max_period in (("MORNING", context["morning_periods_by_day"][day] if context.get("has_morning_periods_by_day") else context["morning_periods"]), ("AFTERNOON", context["afternoon_periods"])):
                    for period in range(1, max_period + 1):
                        key = (cls["id"], day, session, period, week)
                        terms = class_slot_vars.get(key, [])
                        fixed = any(e.get("class_id") == cls["id"] and e.get("day_of_week") == day and e.get("session") == session and
                                    int(e.get("period", 0)) == period and patterns_overlap(e.get("academic_week_pattern", "EVERY"), week)
                                    for e in fixed_entries)
                        occ = model.NewBoolVar(f"class_occ_{cls['id']}_{day}_{session}_{period}_{week}")
                        if fixed:
                            model.Add(occ == 1)
                        elif terms:
                            model.AddMaxEquality(occ, terms)
                        else:
                            model.Add(occ == 0)
                        class_occ[key] = occ

                    if session == "MORNING" and context.get("enforce_daily_morning_load_by_class", {}).get(cls["id"], True):
                        required_periods = max_period if context.get("has_morning_periods_by_day") else required_morning_periods(day, int(cls.get("grade", 0)), max_period)
                        for period in range(1, max_period + 1):
                            model.Add(class_occ[(cls["id"], day, session, period, week)] == (1 if period <= required_periods else 0))

                    # No student windows; morning sessions must begin in period 1.
                    for period in range(1, max_period):
                        next_period_occ = class_occ[(cls["id"], day, session, period + 1, week)]
                        current_period_occ = class_occ[(cls["id"], day, session, period, week)]
                        if session == "AFTERNOON" and period == 2:
                            fixed_gdtc_at_three = any(
                                entry.get("class_id") == cls["id"] and entry.get("subject_id") in gdtc_ids
                                and entry.get("day_of_week") == day and entry.get("session") == "AFTERNOON"
                                and int(entry.get("period", 0)) == 3
                                and patterns_overlap(entry.get("academic_week_pattern", "EVERY"), week)
                                for entry in fixed_entries
                            )
                            if fixed_gdtc_at_three:
                                continue
                            exception_terms = gdtc_start_terms.get((cls["id"], day, week), [])
                            model.Add(next_period_occ <= current_period_occ + sum(exception_terms))
                        else:
                            model.Add(next_period_occ <= current_period_occ)
                    if session == "MORNING":
                        for period in range(2, max_period + 1):
                            model.Add(class_occ[(cls["id"], day, session, period, week)] <= class_occ[(cls["id"], day, session, 1, week)])

    # Teacher occupancy and span variables let CP-SAT minimize gaps exactly.
    teacher_gaps: list[Any] = []
    for teacher_id in all_teacher_ids:
        for week in ("ODD", "EVEN"):
            for day in school_days:
                for session, max_period in (("MORNING", context["morning_periods_by_day"][day] if context.get("has_morning_periods_by_day") else context["morning_periods"]), ("AFTERNOON", context["afternoon_periods"])):
                    if max_period <= 0:
                        continue
                    occs = []
                    for period in range(1, max_period + 1):
                        key = (teacher_id, day, session, period, week)
                        terms = teacher_slot_vars.get(key, [])
                        fixed = any(e.get("teacher_id") == teacher_id and e.get("day_of_week") == day and e.get("session") == session and
                                    int(e.get("period", 0)) == period and patterns_overlap(e.get("academic_week_pattern", "EVERY"), week)
                                    for e in fixed_entries)
                        occ = model.NewBoolVar(f"teacher_occ_{teacher_id}_{day}_{session}_{period}_{week}")
                        if fixed:
                            model.Add(occ == 1)
                        elif terms:
                            model.AddMaxEquality(occ, terms)
                        else:
                            model.Add(occ == 0)
                        teacher_occ[key] = occ
                        occs.append(occ)
                    present = model.NewBoolVar(f"teacher_present_{teacher_id}_{day}_{session}_{week}")
                    model.AddMaxEquality(present, occs)
                    firsts = []
                    lasts = []
                    for index, occ in enumerate(occs):
                        first = model.NewBoolVar(f"first_{teacher_id}_{day}_{session}_{week}_{index}")
                        previous = occs[:index]
                        model.Add(first <= occ)
                        if previous:
                            # first is zero after the first lesson, even if two or
                            # more earlier periods are occupied (e.g. a double period).
                            for earlier in previous:
                                model.Add(first + earlier <= 1)
                            model.Add(first >= occ - sum(previous))
                        else:
                            model.Add(first == occ)
                        firsts.append(first)
                        last = model.NewBoolVar(f"last_{teacher_id}_{day}_{session}_{week}_{index}")
                        following = occs[index + 1:]
                        model.Add(last <= occ)
                        if following:
                            # Multiple later occupied periods must not make the
                            # constraint impossible when last itself is zero.
                            for later in following:
                                model.Add(last + later <= 1)
                            model.Add(last >= occ - sum(following))
                        else:
                            model.Add(last == occ)
                        lasts.append(last)
                    gap = model.NewIntVar(0, max_period, f"gap_{teacher_id}_{day}_{session}_{week}")
                    span = sum((index + 1) * lasts[index] for index in range(max_period)) - sum((index + 1) * firsts[index] for index in range(max_period)) + 1
                    model.Add(gap + sum(occs) == span).OnlyEnforceIf(present)
                    model.Add(gap == 0).OnlyEnforceIf(present.Not())
                    teacher_gaps.append(gap)

    # Tin học and GDTC must share at least one day when both are required for a class.
    tin_ids = {subject["id"] for subject in subjects if subject.get("subject_code", "").upper() == "TIN" or "tin học" in subject.get("subject_name", "").lower()}
    for cls in classes:
        class_tin_units = [unit for unit in units if unit.class_id == cls["id"] and unit.subject_id in tin_ids]
        class_gdtc_units = [unit for unit in units if unit.class_id == cls["id"] and unit.subject_id in gdtc_ids]
        has_fixed_tin = any(entry.get("class_id") == cls["id"] and entry.get("subject_id") in tin_ids for entry in fixed_entries)
        has_fixed_gdtc = any(entry.get("class_id") == cls["id"] and entry.get("subject_id") in gdtc_ids for entry in fixed_entries)
        if not (class_tin_units or has_fixed_tin) or not (class_gdtc_units or has_fixed_gdtc):
            continue
        # At least one shared day, without requiring every Tin/GDTC unit to meet on the same day.
        tin_day_literals = []
        gdtc_day_literals = []
        for day in school_days:
            tin_day = model.NewBoolVar(f"tin_match_{cls['id']}_{day}")
            gdtc_day = model.NewBoolVar(f"gdtc_match_{cls['id']}_{day}")
            tin_vars = [candidate.variable for unit in class_tin_units for candidate in variables_by_unit[unit.id]
                        if candidate.start > 0 and candidate.day == day]
            gdtc_vars = [candidate.variable for unit in class_gdtc_units for candidate in variables_by_unit[unit.id]
                         if candidate.start > 0 and candidate.day == day]
            fixed_tin = any(entry.get("class_id") == cls["id"] and entry.get("subject_id") in tin_ids and entry.get("day_of_week") == day for entry in fixed_entries)
            fixed_gdtc = any(entry.get("class_id") == cls["id"] and entry.get("subject_id") in gdtc_ids and entry.get("day_of_week") == day for entry in fixed_entries)
            if fixed_tin and tin_vars:
                model.AddMaxEquality(tin_day, tin_vars + [model.NewConstant(1)])
            elif fixed_tin:
                model.Add(tin_day == 1)
            elif tin_vars:
                model.AddMaxEquality(tin_day, tin_vars)
            else:
                model.Add(tin_day == 0)
            if fixed_gdtc and gdtc_vars:
                model.AddMaxEquality(gdtc_day, gdtc_vars + [model.NewConstant(1)])
            elif fixed_gdtc:
                model.Add(gdtc_day == 1)
            elif gdtc_vars:
                model.AddMaxEquality(gdtc_day, gdtc_vars)
            else:
                model.Add(gdtc_day == 0)
            tin_day_literals.append(tin_day)
            gdtc_day_literals.append(gdtc_day)
        shared = []
        for index, (tin_day, gdtc_day) in enumerate(zip(tin_day_literals, gdtc_day_literals)):
            both = model.NewBoolVar(f"tin_gdtc_same_day_{cls['id']}_{index}")
            model.Add(both <= tin_day)
            model.Add(both <= gdtc_day)
            model.Add(both >= tin_day + gdtc_day - 1)
            shared.append(both)
        if relaxed:
            pair_unassigned = [
                candidate.variable
                for unit in class_tin_units + class_gdtc_units
                for candidate in variables_by_unit[unit.id]
                if candidate.start == 0
            ]
            model.Add(sum(shared) + sum(pair_unassigned) >= 1)
        else:
            model.Add(sum(shared) >= 1)

        # Tin and GDTC share a two-block afternoon on Tin weeks. Either order is
        # valid: paired classes deliberately swap Tin/GDTC (e.g. 9.1 vs 9.2).
        # On the off week there is no Tin unit, so GDTC keeps its normal slot.
        tin_unit = class_tin_units[0] if class_tin_units else None
        gdtc_unit = class_gdtc_units[0] if class_gdtc_units else None
        if tin_unit and gdtc_unit:
            tin_candidates = [candidate for candidate in variables_by_unit[tin_unit.id] if candidate.start > 0]
            gdtc_candidates = [candidate for candidate in variables_by_unit[gdtc_unit.id] if candidate.start > 0]
            tin_unassigned = [candidate.variable for candidate in variables_by_unit[tin_unit.id] if candidate.start == 0]
            gdtc_unassigned = [candidate.variable for candidate in variables_by_unit[gdtc_unit.id] if candidate.start == 0]

            for tin_candidate in tin_candidates:
                adjacent_gdtc = [candidate.variable for candidate in gdtc_candidates
                                 if candidate.day == tin_candidate.day
                                 and candidate.session == "AFTERNOON"
                                 and abs(candidate.start - tin_candidate.start) == tin_unit.periods]
                model.Add(tin_candidate.variable <= sum(adjacent_gdtc + gdtc_unassigned))

            for gdtc_candidate in gdtc_candidates:
                adjacent_tin = [candidate.variable for candidate in tin_candidates
                                if candidate.day == gdtc_candidate.day
                                and candidate.session == "AFTERNOON"
                                and abs(gdtc_candidate.start - candidate.start) == tin_unit.periods]
                model.Add(gdtc_candidate.variable <= sum(adjacent_tin + tin_unassigned))

    return {
        "model": model,
        "variables_by_unit": variables_by_unit,
        "teacher_gaps": teacher_gaps,
        "afternoon_usage": afternoon_usage,
        "preference_costs": preference_costs,
        "units": units,
        "fixed_entries": fixed_entries,
        "context": context,
    }


def solve_problem(payload: dict[str, Any], update: Callable[[str, str], None]) -> dict[str, Any]:
    if cp_model is None:
        raise RuntimeError(f"OR-Tools is not installed in the solver Python environment: {_ortools_import_error}")
    database = payload.get("database") or {}
    scope = payload.get("scope") or {"type": "ALL"}
    units, fixed_entries, total_required, context = prepare_problem(database, scope)
    context["config"] = {**context["config"], **(payload.get("config") or {})}
    context["pairings"] = database.get("crossSessionPairings", [])
    max_seconds = min(300, max(10, int(payload.get("time_limit_seconds", 300))))
    started = __import__("time").monotonic()
    problem = build_model(units, fixed_entries, context, relaxed=False)
    model = problem["model"]
    morning_obj = sum(var * periods for var, periods in problem["afternoon_usage"])
    model.Minimize(morning_obj)
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = max(1.0, max_seconds * 0.40)
    solver.parameters.num_search_workers = max(1, min(8, __import__("os").cpu_count() or 1))
    solver.parameters.random_seed = 42
    # The first phase is a feasibility seed, not an optimality proof. Requiring
    # CP-SAT to optimize morning usage before it has any incumbent can consume
    # the whole phase on a large school model and return UNKNOWN with no lessons.
    # Stop as soon as any hard-constraint-satisfying timetable is found; the
    # second phase performs the quality optimization using this solution as a hint.
    solver.parameters.stop_after_first_solution = True
    update("MORNING", "Đang tìm lịch khả thi đầu tiên, đồng thời giữ ràng buộc đủ chỗ cho buổi chiều.")
    first_status = solver.Solve(model)
    first_status_name = solver.StatusName(first_status)

    final_solver = solver
    final_status = first_status
    final_problem = problem
    stage_messages = [f"Pha tìm khung sáng: {first_status_name}."]

    if first_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        # Keep the morning-configured assignments from the feasible morning
        # phase fixed while the next phase refines afternoon placements.
        for unit in units:
            if unit.allowed_session != "MORNING":
                continue
            for candidate in problem["variables_by_unit"][unit.id]:
                model.Add(candidate.variable == solver.Value(candidate.variable))
        for candidates in problem["variables_by_unit"].values():
            for candidate in candidates:
                if candidate.start == 0:
                    continue
                model.AddHint(candidate.variable, solver.Value(candidate.variable))
        global_config = context["config"]
        gap_weight = int(global_config.get("weight_reduce_teacher_gaps", 90))
        full_day_weight = int(global_config.get("weight_reduce_full_day", 100))
        pref_weight = int(global_config.get("weight_prefer_session", 50))
        global_objective = (
            sum(problem["teacher_gaps"]) * max(1, gap_weight)
            + sum(var * cost * max(1, pref_weight)
                  for var, cost in problem["preference_costs"] if cost < 1_000_000)
        )
        # Afternoon lesson-days: group afternoon lessons so classes do not travel
        # to school on many separate days. Variables remain free to change morning.
        class_afternoon_vars: list[Any] = []
        for cls in context["classes"]:
            for day in context["days"]:
                day_vars = [candidate.variable for unit in units if unit.class_id == cls["id"]
                            for candidate in problem["variables_by_unit"][unit.id]
                            if candidate.start > 0 and candidate.session == "AFTERNOON" and candidate.day == day]
                if day_vars:
                    active = model.NewBoolVar(f"class_afternoon_{cls['id']}_{day}")
                    model.AddMaxEquality(active, day_vars)
                    class_afternoon_vars.append(active)
        global_objective += sum(class_afternoon_vars) * max(1, full_day_weight)
        model.Minimize(global_objective)
        remaining = max(1.0, max_seconds - (__import__("time").monotonic() - started))
        final_solver = cp_model.CpSolver()
        final_solver.parameters.max_time_in_seconds = remaining
        final_solver.parameters.num_search_workers = max(1, min(8, __import__("os").cpu_count() or 1))
        final_solver.parameters.random_seed = 43
        update("AFTERNOON", "Đang tối ưu buổi chiều; nếu cần, CP-SAT được phép quay lại đổi lịch sáng.")
        final_status = final_solver.Solve(model)
        stage_messages.append(f"Pha hoàn thiện chiều/tối ưu: {final_solver.StatusName(final_status)}.")
        if final_status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            # Preserve the known feasible stage-one assignment if the optimization phase
            # runs out of time or does not return an incumbent.
            final_solver = solver
            final_status = first_status
            stage_messages.append("Giữ phương án khả thi của pha trước.")

    if first_status in (cp_model.INFEASIBLE, cp_model.UNKNOWN):
        elapsed = __import__("time").monotonic() - started
        remaining = max(5.0, max_seconds - elapsed)
        left = min(45.0, remaining) if first_status == cp_model.INFEASIBLE else remaining
        if first_status == cp_model.INFEASIBLE:
            update("DIAGNOSIS", "Mô hình đủ tiết vô nghiệm; đang tìm nhóm phân công có thể xung đột để gợi ý sửa.")
        else:
            update("DIAGNOSIS", "Chưa tìm được lịch đầy đủ trong thời gian cho phép; đang tìm lịch gần đủ để giữ lại các tiết có thể xếp.")
        diagnostic_problem = build_model(units, fixed_entries, context, relaxed=True)
        diagnostic_solver = cp_model.CpSolver()
        diagnostic_solver.parameters.max_time_in_seconds = left
        diagnostic_solver.parameters.num_search_workers = max(1, min(8, __import__("os").cpu_count() or 1))
        relaxed_model = diagnostic_problem["model"]
        # A complete all-unassigned hint is always the starting incumbent for
        # the relaxed objective (assuming retained fixed entries are valid).
        # This lets CP-SAT return a usable partial timetable even if it cannot
        # improve the incumbent before the remaining time expires.
        for candidates in diagnostic_problem["variables_by_unit"].values():
            for candidate in candidates:
                relaxed_model.AddHint(candidate.variable, int(candidate.start == 0))
        relaxed_model.Minimize(sum(candidate.variable * unit.periods
                                   for unit in units for candidate in diagnostic_problem["variables_by_unit"][unit.id]
                                   if candidate.start == 0))
        diag_status = diagnostic_solver.Solve(relaxed_model)
        final_problem = diagnostic_problem
        final_solver = diagnostic_solver
        final_status = diag_status
        stage_label = "Chẩn đoán lịch gần đủ" if first_status == cp_model.INFEASIBLE else "Pha tìm lịch gần đủ sau khi hết thời gian"
        stage_messages.append(f"{stage_label}: {diagnostic_solver.StatusName(diag_status)}.")

    chosen_entries = [dict(entry) for entry in fixed_entries]
    unassigned: list[dict[str, Any]] = []
    if final_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        for unit in final_problem["units"]:
            choices = final_problem["variables_by_unit"][unit.id]
            chosen = next((candidate for candidate in choices if final_solver.Value(candidate.variable) == 1), None)
            if chosen is None or chosen.start == 0:
                reasons = []
                if not any(candidate.start > 0 for candidate in choices):
                    reasons.append("Không có khung giờ chiều nào thỏa chu kỳ tuần, lịch lớp, lịch giáo viên và định mức tải. Kiểm tra các ràng buộc này rồi chạy lại.")
                else:
                    reasons.append("Các khung giờ chiều hợp lệ đang xung đột với lịch lớp, lịch giáo viên hoặc định mức tải. Gợi ý: xem lịch cụ thể của lớp/giáo viên, đổi phân công hoặc nới ràng buộc tiết đôi.")
                unassigned.append({**unit.report(), "reasons": reasons})
                continue
            for offset in range(unit.periods):
                period = chosen.start + offset
                chosen_entries.append(_make_entry(
                    entry_id=f"entry-{unit.assignment_id}-{chosen.day}-{chosen.session}-{period}",
                    class_id=unit.class_id, teacher_id=unit.teacher_id, subject_id=unit.subject_id,
                    room_id=chosen.room_id, day=chosen.day, session=chosen.session, period=period,
                    pattern=unit.pattern, source="AUTO", locked=False,
                    double_part=(offset + 1 if unit.periods > 1 else 0),
                ))
    else:
        unassigned = [{**unit.report(), "reasons": ["Bộ giải hết thời gian trước khi tìm được lịch đầy đủ. Trạng thái UNKNOWN không chứng minh dữ liệu vô nghiệm; hãy tăng thời gian hoặc nới ràng buộc hẹp."]} for unit in units]

    status_name = final_solver.StatusName(final_status)
    hard_status = (
        "INFEASIBLE" if first_status == cp_model.INFEASIBLE
        else "UNKNOWN" if first_status == cp_model.UNKNOWN
        else status_name
    )
    diagnostics = list(stage_messages)
    if context.get("ignored_sample_assignment_count", 0):
        diagnostics.append(
            f"Đã bỏ qua {context['ignored_sample_assignment_count']} PCCM gắn nhãn dữ liệu mẫu GDPT 2018; "
            "bộ giải chỉ dùng PCCM thật còn lại. Hãy thay dữ liệu mẫu bằng PCCM chính thức ở mục 7."
        )
    if first_status == cp_model.INFEASIBLE:
        diagnostics.insert(0, "CP-SAT đã chứng minh không có lịch đủ tiết thỏa toàn bộ ràng buộc cứng đang mã hóa.")
        diagnostics.append("Danh sách tiết thiếu bên dưới là một phương án gần đủ và gợi ý xử lý; cần xác nhận thay đổi ràng buộc với nhà trường.")
    elif first_status == cp_model.UNKNOWN and final_status in (cp_model.OPTIMAL, cp_model.FEASIBLE):
        diagnostics.insert(0, "Chưa tìm được lịch đủ tiết trong giới hạn thời gian; bộ giải đã tạo phương án gần đủ để giữ các tiết có thể xếp.")
        diagnostics.append("Trạng thái UNKNOWN không chứng minh dữ liệu vô nghiệm; lịch gần đủ vẫn cần được kiểm tra và không được tự động áp dụng.")
    elif status_name == "OPTIMAL":
        diagnostics.append("Đã chứng minh tối ưu theo hàm mục tiêu mềm đã cấu hình; các ràng buộc cứng đều thỏa.")
    elif status_name == "FEASIBLE":
        diagnostics.append("Đã tìm được lịch thỏa ràng buộc cứng; hết thời gian trước khi chứng minh tối ưu.")
    else:
        diagnostics.append("UNKNOWN: hết giới hạn tìm kiếm trước khi kết luận khả thi/vô nghiệm.")

    if first_status == cp_model.INFEASIBLE and not unassigned:
        # A soft/verification rule can still invalidate an otherwise fully assigned partial model.
        diagnostics.append("Bộ chẩn đoán chưa cô lập được tiết thiếu; kiểm tra dữ liệu đầu vào và các tiết cố định.")

    return {
        "status": hard_status,
        "stage_statuses": stage_messages,
        "entries": chosen_entries,
        "unassigned_reasons": unassigned,
        "total_required": total_required,
        "scheduled_unit_count": len(units) - len(unassigned),
        "solver_diagnostics": diagnostics,
        "objective_value": final_solver.ObjectiveValue() if final_status in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None,
        "best_bound": final_solver.BestObjectiveBound() if final_status in (cp_model.OPTIMAL, cp_model.FEASIBLE) else None,
        "wall_time_seconds": __import__("time").monotonic() - started,
        # Count actual CP-SAT solves: stage one plus either global optimization
        # or the infeasibility diagnosis pass.
        "attempts_count": 2 if first_status in (
            cp_model.OPTIMAL, cp_model.FEASIBLE, cp_model.INFEASIBLE, cp_model.UNKNOWN
        ) else 1,
    }

