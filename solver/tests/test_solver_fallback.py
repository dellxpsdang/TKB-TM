import unittest
from unittest.mock import patch

from ortools.sat.python import cp_model

from solver import cp_sat_solver


def make_payload():
    return {
        "time_limit_seconds": 10,
        "database": {
            "schoolSettings": {
                "school_days": ["MON", "TUE", "WED", "THU", "FRI"],
                "morning_periods": 5,
                "afternoon_periods": 4,
                "minimum_afternoon_periods": 0,
            },
            "schedulingConfig": {"enforce_uniform_four_period_days": False},
            "classes": [
                {"id": "class-a", "class_code": "6A", "grade": 6, "active": True},
                {"id": "class-b", "class_code": "6B", "grade": 6, "active": True},
            ],
            "teachers": [
                {
                    "id": "teacher-a",
                    "full_name": "Teacher A",
                    "max_periods_per_day": 10,
                    "max_periods_per_week": 1,
                    "active": True,
                }
            ],
            "subjects": [
                {
                    "id": "subject-a",
                    "subject_code": "OTHER",
                    "subject_name": "Subject A",
                    "allowed_session": "MORNING",
                    "preferred_session": "MORNING",
                    "allow_double_period": False,
                    "max_periods_per_session": 1,
                    "requires_room": False,
                    "active": True,
                }
            ],
            "rooms": [],
            "teachingAssignments": [
                {
                    "id": "assignment-a",
                    "class_id": "class-a",
                    "teacher_id": "teacher-a",
                    "subject_id": "subject-a",
                    "periods_per_week": 1,
                    "active": True,
                },
                {
                    "id": "assignment-b",
                    "class_id": "class-b",
                    "teacher_id": "teacher-a",
                    "subject_id": "subject-a",
                    "periods_per_week": 1,
                    "active": True,
                },
            ],
            "teachingRequirements": [],
            "teacherAvailability": [],
            "classAvailability": [],
            "fixedPeriods": [],
            "fixedSubjectRules": [],
            "crossSessionPairings": [],
            "timetableVersions": [],
            "timetableEntries": [],
        },
    }


class UnknownFallbackTests(unittest.TestCase):
    def test_configured_morning_period_limit_is_applied_per_day(self):
        payload = make_payload()
        database = payload["database"]
        database["schoolSettings"].update(
            school_days=["MON", "TUE"],
            morning_periods=5,
            morning_periods_by_day={"MON": 2, "TUE": 4},
            afternoon_periods=0,
        )
        database["classes"] = [{"id": "class-6", "class_code": "6A", "grade": 6, "active": True}]
        database["teachers"][0]["max_periods_per_week"] = 99
        database["teachingAssignments"] = [{
            "id": "assignment-a", "class_id": "class-6", "teacher_id": "teacher-a",
            "subject_id": "subject-a", "periods_per_week": 8, "active": True,
        }]

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        periods_by_day = {
            day: [entry["period"] for entry in result["entries"] if entry["day_of_week"] == day and entry["session"] == "MORNING"]
            for day in ("MON", "TUE")
        }
        self.assertTrue(all(period <= 2 for period in periods_by_day["MON"]))
        self.assertTrue(all(period <= 4 for period in periods_by_day["TUE"]))

    def test_non_grade_8_wednesday_and_friday_morning_period_count(self):
        payload = make_payload()
        database = payload["database"]
        database["schoolSettings"].update(school_days=["WED", "FRI"], morning_periods=5)
        database["classes"] = [
            {"id": "class-6", "class_code": "6A", "grade": 6, "active": True},
            {"id": "class-8", "class_code": "8A", "grade": 8, "active": True},
        ]
        database["subjects"][0]["max_periods_per_session"] = 5
        database["teachers"][0]["max_periods_per_week"] = 99
        database["teachers"].append({"id": "teacher-b", "full_name": "Teacher B", "max_periods_per_day": 10, "max_periods_per_week": 99, "active": True})
        database["teachingAssignments"] = [
            {"id": "assignment-6", "class_id": "class-6", "teacher_id": "teacher-a", "subject_id": "subject-a", "periods_per_week": 8, "active": True},
            {"id": "assignment-8", "class_id": "class-8", "teacher_id": "teacher-b", "subject_id": "subject-a", "periods_per_week": 10, "active": True},
        ]

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["status"], "OPTIMAL")
        periods_by_class_day = {
            (class_id, day): sorted(entry["period"] for entry in result["entries"] if entry["class_id"] == class_id and entry["day_of_week"] == day)
            for class_id in ("class-6", "class-8") for day in ("WED", "FRI")
        }
        self.assertEqual(periods_by_class_day, {
            ("class-6", "WED"): [1, 2, 3, 4],
            ("class-6", "FRI"): [1, 2, 3, 4],
            ("class-8", "WED"): [1, 2, 3, 4, 5],
            ("class-8", "FRI"): [1, 2, 3, 4, 5],
        })

    def test_shl_assignments_and_fixed_periods_are_ignored(self):
        payload = make_payload()
        database = payload["database"]
        database["classes"] = [{"id": "class-6", "class_code": "6A", "grade": 6, "active": True}]
        database["subjects"] = [{
            "id": "shl", "subject_code": "SHL", "subject_name": "Sinh hoạt lớp (SHL)",
            "allowed_session": "MORNING", "preferred_session": "MORNING",
            "allow_double_period": False, "max_periods_per_session": 1,
            "requires_room": False, "active": True,
        }]
        database["teachingAssignments"] = [{
            "id": "shl-assignment", "class_id": "class-6", "teacher_id": "teacher-a",
            "subject_id": "shl", "periods_per_week": 1, "active": True,
        }]
        database["fixedPeriods"] = [{
            "id": "shl-fixed", "day_of_week": "FRI", "session": "MORNING", "period": 5,
            "subject_id": "shl", "type": "HOMEROOM", "locked": True,
        }]

        units, kept, total_required, _ = cp_sat_solver.prepare_problem(database, {"type": "ALL"})

        self.assertEqual(units, [])
        self.assertEqual(kept, [])
        self.assertEqual(total_required, 0)

    def test_tin_week_cycle_by_grade_and_counts_physical_periods(self):
        payload = make_payload()
        database = payload["database"]
        database["classes"] = [
            {"id": f"class-{grade}", "class_code": f"{grade}A", "grade": grade, "active": True}
            for grade in (6, 7, 8, 9)
        ]
        database["teachers"][0]["max_periods_per_week"] = 99
        database["subjects"] = [{
            "id": "tin", "subject_code": "TIN", "subject_name": "Tin hoc",
            "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON",
            "allow_double_period": True, "max_periods_per_session": 2,
            "requires_room": False, "active": True,
        }]
        database["teachingAssignments"] = [{
            "id": f"tin-{grade}", "class_id": f"class-{grade}",
            "teacher_id": "teacher-a", "subject_id": "tin",
            "periods_per_week": 2, "active": True,
        } for grade in (6, 7, 8, 9)]

        units, _, total_required, _ = cp_sat_solver.prepare_problem(database, {"type": "ALL"})

        self.assertEqual(total_required, 8)
        self.assertEqual({unit.class_name: unit.pattern for unit in units}, {
            "6A": "ODD", "7A": "EVEN", "8A": "EVEN", "9A": "ODD",
        })
        self.assertTrue(all(unit.periods == 2 and unit.required_equivalent == 2 for unit in units))

    def test_unplaced_tin_reports_two_missing_physical_periods(self):
        payload = make_payload()
        database = payload["database"]
        database["classes"] = [{"id": "class-a", "class_code": "6A", "grade": 6, "active": True}]
        database["subjects"] = [{
            "id": "tin", "subject_code": "TIN", "subject_name": "Tin hoc",
            "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON",
            "allow_double_period": True, "max_periods_per_session": 2,
            "requires_room": False, "active": True,
        }]
        database["teachingAssignments"] = [{
            "id": "tin-a", "class_id": "class-a", "teacher_id": "teacher-a",
            "subject_id": "tin", "periods_per_week": 2, "active": True,
        }]
        database["schoolSettings"]["afternoon_periods"] = 0

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["total_required"], 2)
        self.assertEqual(result["unassigned_reasons"][0]["missing_periods"], 2)
        self.assertEqual(result["unassigned_reasons"][0]["missing_required_periods"], 2)

    def test_gdtc_is_weekly_and_can_pair_on_either_side_of_tin(self):
        payload = make_payload()
        database = payload["database"]
        database["schoolSettings"].update(school_days=["WED"], afternoon_periods=4)
        database["classes"] = [{"id": "class-71", "class_code": "7.1", "grade": 7, "active": True}]
        database["teachers"] = [
            {"id": "tin-teacher", "full_name": "Tin", "max_periods_per_day": 10, "max_periods_per_week": 99, "active": True},
            {"id": "gdtc-teacher", "full_name": "GDTC", "max_periods_per_day": 10, "max_periods_per_week": 99, "active": True},
        ]
        database["subjects"] = [
            {"id": "tin", "subject_code": "TIN", "subject_name": "Tin hoc", "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON", "allow_double_period": True, "max_periods_per_session": 2, "requires_room": False, "active": True},
            {"id": "gdtc", "subject_code": "GDTC", "subject_name": "The duc", "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON", "allow_double_period": True, "max_periods_per_session": 2, "requires_room": False, "active": True},
        ]
        database["teachingAssignments"] = [
            {"id": "tin-assignment", "class_id": "class-71", "teacher_id": "tin-teacher", "subject_id": "tin", "periods_per_week": 2, "active": True},
            {"id": "gdtc-assignment", "class_id": "class-71", "teacher_id": "gdtc-teacher", "subject_id": "gdtc", "periods_per_week": 2, "active": True},
        ]
        database["teachingRequirements"] = [
            {"id": "tin-requirement", "assignment_id": "tin-assignment", "periods_per_cycle": 2, "week_pattern": "EVEN_WEEK", "allow_double_period": True, "max_periods_per_session": 2, "allowed_session": "AFTERNOON"},
            # An old alternating-week value must not make GDTC biweekly.
            {"id": "gdtc-requirement", "assignment_id": "gdtc-assignment", "periods_per_cycle": 2, "week_pattern": "ODD_WEEK", "allow_double_period": True, "max_periods_per_session": 2, "allowed_session": "AFTERNOON"},
        ]

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["status"], "OPTIMAL")
        tin_periods = sorted(entry["period"] for entry in result["entries"] if entry["subject_id"] == "tin")
        gdtc_entries = [entry for entry in result["entries"] if entry["subject_id"] == "gdtc"]
        gdtc_periods = sorted(entry["period"] for entry in gdtc_entries)
        self.assertIn((tin_periods, gdtc_periods), [([1, 2], [3, 4]), ([3, 4], [1, 2])])
        self.assertTrue(all(entry["academic_week_pattern"] == "EVERY" for entry in gdtc_entries))

    def test_unknown_full_solve_returns_partial_schedule_and_keeps_unknown_status(self):
        real_solver = cp_model.CpSolver
        solver_instances = 0

        class FirstSolveUnknown:
            def __init__(self):
                self.delegate = real_solver()
                self.parameters = self.delegate.parameters

            def Solve(self, model):
                nonlocal solver_instances
                solver_instances += 1
                if solver_instances == 1:
                    return cp_model.UNKNOWN
                return self.delegate.Solve(model)

            def StatusName(self, status):
                return self.delegate.StatusName(status)

            def Value(self, variable):
                return self.delegate.Value(variable)

            def ObjectiveValue(self):
                return self.delegate.ObjectiveValue()

            def BestObjectiveBound(self):
                return self.delegate.BestObjectiveBound()

        with patch.object(cp_sat_solver.cp_model, "CpSolver", FirstSolveUnknown):
            result = cp_sat_solver.solve_problem(make_payload(), lambda *_: None)

        self.assertEqual(result["status"], "UNKNOWN")
        self.assertEqual(len(result["entries"]), 1)
        self.assertEqual(len(result["unassigned_reasons"]), 1)
        self.assertTrue(any("lịch gần đủ" in message.lower() for message in result["solver_diagnostics"]))

    def test_infeasible_full_solve_returns_partial_schedule_when_no_afternoon(self):
        payload = make_payload()
        payload["database"]["schoolSettings"]["afternoon_periods"] = 0

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["status"], "INFEASIBLE")
        self.assertEqual(len(result["entries"]), 1)
        self.assertEqual(len(result["unassigned_reasons"]), 1)

    def test_relaxed_diagnosis_can_skip_unplaceable_tin_gdtc_pair(self):
        payload = make_payload()
        database = payload["database"]
        database["classes"] = [{"id": "class-a", "class_code": "6A", "grade": 6, "active": True}]
        database["teachers"] = [
            {"id": "tin-teacher", "full_name": "Tin", "max_periods_per_day": 10, "max_periods_per_week": 99, "active": True},
            {"id": "gdtc-teacher", "full_name": "GDTC", "max_periods_per_day": 10, "max_periods_per_week": 99, "active": True},
        ]
        database["subjects"] = [
            {"id": "tin", "subject_code": "TIN", "subject_name": "Tin hoc", "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON", "allow_double_period": True, "max_periods_per_session": 2, "requires_room": False, "active": True},
            {"id": "gdtc", "subject_code": "GDTC", "subject_name": "The duc", "allowed_session": "AFTERNOON", "preferred_session": "AFTERNOON", "allow_double_period": True, "max_periods_per_session": 2, "requires_room": False, "active": True},
        ]
        database["teachingAssignments"] = [
            {"id": "tin-assignment", "class_id": "class-a", "teacher_id": "tin-teacher", "subject_id": "tin", "periods_per_week": 1, "active": True},
            {"id": "gdtc-assignment", "class_id": "class-a", "teacher_id": "gdtc-teacher", "subject_id": "gdtc", "periods_per_week": 2, "active": True},
        ]
        database["teacherAvailability"] = [
            {"teacher_id": "gdtc-teacher", "day_of_week": day, "session": "AFTERNOON", "availability": "UNAVAILABLE"}
            for day in ("MON", "TUE", "WED", "THU", "FRI")
        ]

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["status"], "INFEASIBLE")
        self.assertGreater(len(result["entries"]), 0)
        self.assertEqual(len(result["unassigned_reasons"]), 1)

    def test_room_requirements_do_not_block_concurrent_classes(self):
        payload = make_payload()
        database = payload["database"]
        database["schoolSettings"].update(
            school_days=["MON"],
            morning_periods=1,
            afternoon_periods=1,
        )
        database["teachers"] = [
            {"id": "teacher-a", "full_name": "Teacher A", "max_periods_per_day": 10, "max_periods_per_week": 10, "active": True},
            {"id": "teacher-b", "full_name": "Teacher B", "max_periods_per_day": 10, "max_periods_per_week": 10, "active": True},
        ]
        database["subjects"][0].update(
            requires_room=True,
            room_type_required="LAB_KHTN",
            allowed_session="MORNING",
            preferred_session="MORNING",
        )
        database["rooms"] = [
            {"id": "lab-a", "room_code": "LAB-A", "room_type": "LAB_KHTN", "active": True}
        ]
        database["teachingAssignments"][1]["teacher_id"] = "teacher-b"

        result = cp_sat_solver.solve_problem(payload, lambda *_: None)

        self.assertEqual(result["status"], "OPTIMAL")
        self.assertEqual(len(result["unassigned_reasons"]), 0)
        scheduled = [entry for entry in result["entries"] if entry.get("source") == "AUTO"]
        self.assertEqual(len(scheduled), 2)
        self.assertTrue(all(entry["room_id"] == "lab-a" for entry in scheduled))
        self.assertEqual(
            {(entry["day_of_week"], entry["session"], entry["period"]) for entry in scheduled},
            {("MON", "MORNING", 1)},
        )


if __name__ == "__main__":
    unittest.main()
