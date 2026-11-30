/**
 * Core Data Models and Types for School Timetable Management System
 * Trường THCS (Junior High School) Timetable Scheduler
 */

export type DayOfWeek = 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI';
export const DAYS_OF_WEEK: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];

export const DAY_NAMES: Record<DayOfWeek, string> = {
  MON: 'Thứ 2',
  TUE: 'Thứ 3',
  WED: 'Thứ 4',
  THU: 'Thứ 5',
  FRI: 'Thứ 6',
};

export type SessionType = 'MORNING' | 'AFTERNOON';
export type AllowedSession = 'MORNING' | 'AFTERNOON' | 'BOTH';
export type PreferredSession = 'MORNING' | 'AFTERNOON' | 'NONE';

export type WeekPattern = 'EVERY_WEEK' | 'ODD_WEEK' | 'EVEN_WEEK' | 'CUSTOM';
export type AcademicWeekPattern = 'EVERY' | 'ODD' | 'EVEN';

export type AvailabilityStatus = 'AVAILABLE' | 'UNAVAILABLE' | 'PREFERRED_OFF';
export type FixedPeriodType = 'FLAG_CEREMONY' | 'HOMEROOM' | 'SPECIAL_EVENT' | 'SUBJECT_FIXED';
export type EntrySource = 'AUTO' | 'MANUAL' | 'FIXED';
export type UserRole = 'ADMIN' | 'SCHEDULER' | 'TEACHER' | 'VIEWER';

export type RoomType = 'STANDARD' | 'PM_TIN' | 'SAN_GDTC' | 'LAB_KHTN' | 'HOITRUONG';

export interface SchoolSettings {
  id: string;
  school_name: string;
  school_code: string;
  school_year: string; // e.g. "2026-2027"
  semester: number; // 1 or 2
  morning_periods: number; // 5
  morning_periods_by_day?: Partial<Record<DayOfWeek, number>>;
  afternoon_periods: number; // 4
  school_days: DayOfWeek[];
  minimum_afternoon_periods: number; // 0, 1, 2, 3, 4
  created_at: string;
  updated_at: string;
}

export interface AcademicWeek {
  id: string;
  school_year: string;
  semester: number;
  week_number: number;
  start_date: string;
  end_date: string;
  week_pattern: 'ODD' | 'EVEN';
  active: boolean;
  version_id?: string; // Specific timetable version assigned to this week
  notes?: string;
}

export interface ClassItem {
  id: string;
  class_code: string; // e.g. "6A1", "7A2", "8B1", "9A1"
  class_name: string;
  grade: number; // 6, 7, 8, 9
  default_session: SessionType; // default 'MORNING'
  homeroom_teacher_id?: string;
  fixed_room_id?: string;
  student_count?: number;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Teacher {
  id: string;
  teacher_code: string; // e.g. "GV01", "TOAN01"
  full_name: string;
  email?: string;
  phone?: string;
  department: string; // "Toán - Tin", "Ngữ văn", "KHTN", "Lịch sử - Địa lí", "Ngoại ngữ", "GDTC - Nghệ thuật", "GDCD - HĐTN"
  main_subject_id?: string;
  max_periods_per_day: number; // default 6
  max_periods_per_week: number; // default 22
  allow_day_off: boolean; // allow 1 day off per week
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Subject {
  id: string;
  subject_code: string; // e.g. "TOAN", "VAN", "TIN", "GDTC", "AN", "MT", "KHTN", "LS_DL", "TA", "GDCD", "HDTN", "CONG_NGHE"
  subject_name: string;
  department: string;
  allowed_session: AllowedSession;
  preferred_session: PreferredSession;
  allow_double_period: boolean;
  max_periods_per_session: number; // default 2
  requires_room: boolean;
  room_type_required?: RoomType;
  color: string;
  periods_per_grade?: Record<number, number>; // { 6: 4, 7: 4, 8: 4, 9: 4 }
  default_periods_per_week?: number; // default periods per week
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Room {
  id: string;
  room_code: string; // "PH01", "PM01", "SAN01", "LAB01"
  room_name: string;
  room_type: RoomType;
  capacity: number;
  is_specialized: boolean;
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface TeachingAssignment {
  id: string;
  teacher_id: string;
  class_id: string;
  subject_id: string;
  periods_per_week: number;
  notes?: string;
  active: boolean;
}

export interface TeachingRequirement {
  id: string;
  assignment_id: string;
  periods_per_cycle: number;
  week_pattern: WeekPattern;
  allow_double_period: boolean;
  max_periods_per_session: number;
  allowed_session: AllowedSession;
  preferred_session: PreferredSession;
  room_id?: string;
  notes?: string;
}

export interface TeacherAvailability {
  id: string;
  teacher_id: string;
  day_of_week: DayOfWeek;
  session: 'MORNING' | 'AFTERNOON' | 'ALL_DAY';
  availability: AvailabilityStatus;
}

export interface ClassAvailability {
  id: string;
  class_id: string;
  day_of_week: DayOfWeek;
  session: SessionType;
  available: boolean;
}

export interface FixedPeriod {
  id: string;
  day_of_week: DayOfWeek;
  session: SessionType;
  period: number; // 1-5 for morning, 1-4 for afternoon
  class_id?: string; // null means for all classes
  subject_id?: string;
  teacher_id?: string;
  room_id?: string;
  type: FixedPeriodType;
  locked: boolean;
  notes?: string;
}

export interface CrossSessionPairing {
  id: string;
  name: string; // e.g. "Tin học & Thể dục đi chung chéo buổi"
  subject_ids: string[]; // e.g. ['sub-tin', 'sub-gdtc']
  target_grades?: number[]; // [6, 7, 8, 9] (empty for all grades)
  priority_order: number;
  consecutive: boolean; // schedule continuously (e.g. Periods 1-2 Tin, 3-4 GDTC)
  active: boolean;
  notes?: string;
}

export type GradeInformaticsPatternMode = 'EVERY_WEEK' | 'EVEN_WEEK' | 'ODD_WEEK' | 'ALTERNATING_CLASSES';

export interface GradeInformaticsConfig {
  grade: number; // 6, 7, 8, 9
  mode: GradeInformaticsPatternMode;
  periods_per_cycle: number; // 1 or 2
  allowed_session: AllowedSession; // 'AFTERNOON' | 'MORNING' | 'BOTH'
  room_id?: string;
}

export interface ClassHdtnConfig {
  class_id: string;
  teacher_id?: string;
  day_of_week?: DayOfWeek;
  session?: SessionType;
  period?: number;
  is_fixed?: boolean;
  notes?: string;
}

export interface FixedSubjectSessionRule {
  id: string;
  name: string; // e.g. "Cố định HĐTN vào Chiều Thứ 2 Toàn trường"
  subject_id: string; // 'sub-hdtn'
  day_of_week: DayOfWeek; // 'MON'
  session: SessionType; // 'AFTERNOON'
  start_period: number; // 1
  periods_count: number; // 3
  target_scope: 'ALL_SCHOOL' | 'GRADE' | 'CLASS';
  target_grades?: number[]; // [6, 7, 8, 9]
  target_class_ids?: string[];
  active: boolean;
  notes?: string;
}

export interface TimetableEntry {
  id: string;
  version_id: string;
  academic_week_pattern: AcademicWeekPattern; // 'EVERY' | 'ODD' | 'EVEN'
  class_id: string;
  teacher_id: string;
  subject_id: string;
  room_id?: string;
  day_of_week: DayOfWeek;
  session: SessionType;
  period: number; // 1-5 for morning, 1-4 for afternoon
  slot_index: number; // 0..44 (5 days * 9 periods)
  is_double_period_part: number; // 0: single, 1: part 1, 2: part 2
  locked: boolean;
  source: EntrySource;
  created_at: string;
  updated_at: string;
}

export interface TimetableMetrics {
  total_periods_scheduled: number;
  total_periods_required: number;
  completion_percentage: number;
  average_full_days_per_class: number;
  total_teacher_window_gaps: number;
  total_isolated_periods: number;
  total_conflicts: number;
  odd_even_compliance_rate: number;
  score: number;
}

export interface TimetableVersion {
  id: string;
  version_code: string; // "V1.0", "V1.1-Official"
  version_name: string;
  school_year: string;
  semester: number;
  description?: string;
  score: number;
  metrics: TimetableMetrics;
  is_active: boolean;
  apply_from_week?: number; // e.g. 1
  apply_to_week?: number; // e.g. 6 or 18
  created_by: string;
  created_at: string;
}

export interface SchedulingConfig {
  id: string;
  name: string;
  weight_reduce_full_day: number; // 100
  weight_reduce_teacher_gaps: number; // 90
  weight_reduce_isolated_periods: number; // 80
  weight_distribute_evenly: number; // 70
  weight_max_consecutive_periods: number; // 60
  weight_prefer_session: number; // 50
  weight_prefer_double_period: number; // 40
  minimum_afternoon_periods: number; // 2
  max_iterations: number; // 50000
  timeout_ms: number; // 15000
  four_period_morning_days?: DayOfWeek[]; // Default: ['TUE', 'THU']
  enforce_uniform_four_period_days?: boolean; // Default: false; optionally cap selected mornings at 4 periods
  max_solver_attempts?: number; // Number of multi-case exploration passes (default: 160)
  deep_search?: boolean; // Enable exhaustive multi-heuristic case testing (default: true)
}

export interface ConflictDetail {
  id: string;
  type: 'HARD' | 'SOFT';
  code: string;
  message: string;
  suggestion?: string;
  day: DayOfWeek;
  session: SessionType;
  period: number;
  week_pattern?: AcademicWeekPattern;
  class_id?: string;
  teacher_id?: string;
  room_id?: string;
  subject_id?: string;
}

export interface DiagnosticItem {
  id: string;
  level: 'ERROR' | 'WARNING' | 'VALID'; // 🔴, 🟡, 🟢
  category: string;
  title: string;
  description: string;
  affectedEntity?: {
    type: 'TEACHER' | 'CLASS' | 'SUBJECT' | 'ROOM' | 'ASSIGNMENT';
    id: string;
    name: string;
  };
  suggestedAction?: string;
}

export interface SchedulingResult {
  success: boolean;
  version_id: string;
  scheduled_count: number;
  unscheduled_count: number;
  total_required: number;
  completion_percentage: number;
  metrics: TimetableMetrics;
  unassigned_reasons: {
    assignment_id: string;
    class_id: string;
    className: string;
    subject_id: string;
    subjectName: string;
    teacher_id: string;
    teacherName: string;
    missing_periods: number;
    /** Weekly quota equivalent; Tin học's two-period biweekly block counts as one. */
    missing_required_periods?: number;
    reasons: string[];
  }[];
  conflicts: ConflictDetail[];
  execution_time_ms: number;
  attempts_count?: number;
  solver_diagnostics?: string[];
  solver_status?: 'OPTIMAL' | 'FEASIBLE' | 'INFEASIBLE' | 'UNKNOWN' | 'MODEL_INVALID';
  verification_status?: {
    passed_all_mandatory_rules: boolean;
    rule_p1_start_passed: boolean;
    rule_contiguous_blocks_passed: boolean;
    rule_uniform_4_periods_passed: boolean;
    rule_tin_gdtc_same_day_passed: boolean;
    rule_zero_conflicts_passed: boolean;
    violations_summary: string[];
  };
}

export interface TeacherDayOffSuggestion {
  teacher_id: string;
  teacher_code: string;
  full_name: string;
  department: string;
  is_homeroom: boolean;
  teaches_hdtn: boolean;
  homeroom_class_code?: string;
  total_periods: number;
  current_day_off?: DayOfWeek;
  suggested_day_off: DayOfWeek;
  can_take_day_off: boolean;
  alternative_days: DayOfWeek[];
  reason: string;
}
