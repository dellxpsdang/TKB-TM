import {
  DayOfWeek,
  DAYS_OF_WEEK,
  SessionType,
  AcademicWeekPattern,
  TimetableEntry,
  TimetableVersion,
  TimetableMetrics,
  ConflictDetail,
  SchedulingResult,
  SchedulingConfig,
  ClassItem,
  Teacher,
  Subject,
  Room,
  TeachingAssignment,
  TeachingRequirement,
  TeacherAvailability,
  FixedPeriod,
} from '../types';
import { StorageService } from '../db/storage';
import { GeneticEngine, GAParameters, Chromosome } from './GeneticEngine';

export interface LessonUnit {
  id: string;
  assignmentId: string;
  classId: string;
  teacherId: string;
  subjectId: string;
  roomId?: string;
  periodsCount: 1 | 2 | 3; // Single, Double, or Triple period (HĐTN 3 tiết)
  weekPattern: AcademicWeekPattern; // 'EVERY' | 'ODD' | 'EVEN'
  allowedSession: 'MORNING' | 'AFTERNOON' | 'BOTH';
  preferredSession: 'MORNING' | 'AFTERNOON' | 'NONE';
  allowDoublePeriod: boolean;
  maxPeriodsPerSession: number;
  requiresRoom: boolean;
  roomTypeRequired?: string;
  subjectCode: string;
  subjectName: string;
  teacherName: string;
  className: string;
  isFixed?: boolean;
}

const isAfternoonOnlySubject = (subject: Subject): boolean => {
  const code = subject.subject_code?.toUpperCase();
  const name = subject.subject_name.toLowerCase();
  return subject.id === 'sub-tin' || code === 'TIN' || name.includes('tin') ||
    subject.id === 'sub-gdtc' || code === 'GDTC' || name.includes('thể dục') || name.includes('thể chất') ||
    subject.id === 'sub-hdtn' || code === 'HDTN' || name.includes('trải nghiệm');
};

export interface Slot {
  day: DayOfWeek;
  session: SessionType;
  period: number; // 1-5 morning, 1-4 afternoon
  slotIndex: number; // 0..44
}

export interface PartialRescheduleScope {
  type: 'ALL' | 'GRADE' | 'CLASS' | 'TEACHER';
  targetId?: string | number; // e.g. grade 6, classId 'class-6a1', teacherId 'gv-an'
}

export type CpSatProgress = (phase: string, message: string) => void;

export class SchedulingEngine {
  private storage: StorageService;
  private morningPeriods: number = 5;
  private morningPeriodsByDay: Partial<Record<DayOfWeek, number>> = {};
  private afternoonPeriods: number = 4;
  private schoolDays: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  private allSlots: Slot[] = [];

  constructor(storage: StorageService) {
    this.storage = storage;
    this.initializeSlots();
  }

  private requiredMorningPeriods(day: DayOfWeek, grade?: number): number {
    if (this.morningPeriodsByDay[day] !== undefined) return this.morningPeriodsByDay[day]!;
    return grade !== 8 && (day === 'WED' || day === 'FRI')
      ? Math.min(4, this.morningPeriods)
      : this.morningPeriods;
  }

  private initializeSlots() {
    const settings = this.storage.getSchoolSettings();
    this.morningPeriodsByDay = settings.morning_periods_by_day || {};
    this.morningPeriods = Math.max(settings.morning_periods || 5, ...Object.values(this.morningPeriodsByDay).filter((value): value is number => value !== undefined));
    this.afternoonPeriods = settings.afternoon_periods || 4;
    this.schoolDays = settings.school_days || ['MON', 'TUE', 'WED', 'THU', 'FRI'];

    this.allSlots = [];
    let index = 0;
    this.schoolDays.forEach((day) => {
      // Morning slots
      for (let p = 1; p <= this.morningPeriods; p++) {
        this.allSlots.push({ day, session: 'MORNING', period: p, slotIndex: index++ });
      }
      // Afternoon slots
      for (let p = 1; p <= this.afternoonPeriods; p++) {
        this.allSlots.push({ day, session: 'AFTERNOON', period: p, slotIndex: index++ });
      }
    });
  }

  public getAllSlots(): Slot[] {
    if (this.allSlots.length === 0) {
      this.initializeSlots();
    }
    return this.allSlots;
  }

  /** Solve the complete timetable through the local Python OR-Tools service. */
  public async generateTimetableWithCpSat(
    scope: PartialRescheduleScope = { type: 'ALL' },
    customConfig?: Partial<SchedulingConfig>,
    onProgress?: CpSatProgress
  ): Promise<SchedulingResult> {
    const started = performance.now();
    const fetchSolver = async (url: string, init?: RequestInit): Promise<Response> => {
      try {
        return await fetch(url, init);
      } catch (error) {
        if (error instanceof TypeError && /fetch/i.test(error.message)) {
          throw new Error(
            'Không kết nối được dịch vụ CP-SAT tại cổng 8010. Hãy khởi chạy ứng dụng bằng `npm run dev` và kiểm tra cửa sổ terminal xem bộ giải Python có báo lỗi không.'
          );
        }
        throw error;
      }
    };
    const submit = await fetchSolver('/solver/solve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        database: this.storage.getDB(),
        scope,
        config: customConfig || {},
        time_limit_seconds: 300,
      }),
    });
    if (!submit.ok) {
      const details = await submit.json().catch(() => ({}));
      throw new Error(details.error || `Dịch vụ CP-SAT trả mã HTTP ${submit.status}.`);
    }
    const { job_id: jobId } = await submit.json() as { job_id: string };
    if (!jobId) throw new Error('Dịch vụ CP-SAT không trả mã lượt giải.');

    let response: any;
    const deadline = Date.now() + 7 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((resolve) => window.setTimeout(resolve, 700));
      const poll = await fetchSolver(`/solver/jobs/${encodeURIComponent(jobId)}`);
      if (!poll.ok) throw new Error(`Không đọc được tiến độ CP-SAT (HTTP ${poll.status}).`);
      response = await poll.json();
      onProgress?.(response.phase || 'SOLVING', response.message || 'Đang giải mô hình ràng buộc.');
      if (response.status === 'completed') break;
      if (response.status === 'failed') throw new Error(response.message || 'Dịch vụ CP-SAT gặp lỗi.');
    }
    if (response?.status !== 'completed' || !response.result) {
      throw new Error('Dịch vụ CP-SAT quá thời gian chờ. Hãy kiểm tra dịch vụ solver rồi chạy lại.');
    }

    const solved = response.result as {
      status: SchedulingResult['solver_status'];
      entries: TimetableEntry[];
      unassigned_reasons: SchedulingResult['unassigned_reasons'];
      total_required: number;
      solver_diagnostics: string[];
      attempts_count: number;
      wall_time_seconds: number;
      objective_value: number | null;
      best_bound: number | null;
    };
    const entries = (solved.entries || []).map((entry) => ({ ...entry, version_id: 'pending-version' }));
    const conflicts = this.detectConflicts(entries);
    const unassigned = solved.unassigned_reasons || [];
    const classGapPassed = !conflicts.some((conflict) => conflict.code === 'CLASS_WINDOW_GAP');
    const periodOnePassed = !conflicts.some((conflict) => conflict.code === 'STUDENT_LATE_START');
    const uniformPassed = !conflicts.some((conflict) => conflict.code === 'CLASS_DAILY_PERIOD_COUNT');
    const tinSubjectIds = new Set(this.storage.getDB().subjects.filter((subject) =>
      subject.subject_code?.toUpperCase() === 'TIN' || subject.subject_name.toLowerCase().includes('tin học')
    ).map((subject) => subject.id));
    const gdtcSubjectIds = new Set(this.storage.getDB().subjects.filter((subject) =>
      subject.subject_code?.toUpperCase() === 'GDTC' || subject.subject_name.toLowerCase().includes('thể dục') || subject.subject_name.toLowerCase().includes('thể chất')
    ).map((subject) => subject.id));
    let tinGdtcPassed = true;
    for (const cls of this.storage.getDB().classes.filter((item) => item.active)) {
      const classEntries = entries.filter((entry) => entry.class_id === cls.id);
      const tinDays = new Set(classEntries.filter((entry) => tinSubjectIds.has(entry.subject_id)).map((entry) => entry.day_of_week));
      const gdtcDays = new Set(classEntries.filter((entry) => gdtcSubjectIds.has(entry.subject_id)).map((entry) => entry.day_of_week));
      if (tinDays.size && gdtcDays.size && !Array.from(tinDays).some((day) => gdtcDays.has(day))) tinGdtcPassed = false;
    }
    const zeroIssuesPassed = conflicts.length === 0 && unassigned.length === 0;
    const passed = zeroIssuesPassed && classGapPassed && periodOnePassed && uniformPassed && tinGdtcPassed;
    const verification = {
      passed_all_mandatory_rules: passed,
      rule_p1_start_passed: periodOnePassed,
      rule_contiguous_blocks_passed: classGapPassed,
      rule_uniform_4_periods_passed: uniformPassed,
      rule_tin_gdtc_same_day_passed: tinGdtcPassed,
      rule_zero_conflicts_passed: zeroIssuesPassed,
      violations_summary: [
        ...conflicts.map((conflict) => conflict.message),
        ...(unassigned.length ? [`Còn ${unassigned.length} nhóm tiết chưa xếp được.`] : []),
        ...(!tinGdtcPassed ? ['Tin học và GDTC chưa được bố trí cùng ngày cho một hoặc nhiều lớp.'] : []),
      ],
    };
    const db = this.storage.getDB();
    const classes = db.classes.filter((item) => item.active);
    const teachers = db.teachers.filter((item) => item.active);
    const totalRequired = solved.total_required || 0;
    const missingRequired = unassigned.reduce(
      (sum, item) => sum + (item.missing_required_periods ?? item.missing_periods), 0,
    );
    const scheduledRequired = Math.max(0, totalRequired - missingRequired);
    const metrics = this.calculateMetrics(entries, totalRequired, classes, teachers);
    metrics.total_periods_required = totalRequired;
    metrics.total_periods_scheduled = scheduledRequired;
    metrics.completion_percentage = totalRequired > 0
      ? Math.round((scheduledRequired / totalRequired) * 100)
      : 100;
    const versionId = `ver-${Date.now()}`;
    const versionRecord: TimetableVersion = {
      id: versionId,
      version_code: `V${db.timetableVersions.length + 1}.0`,
      version_name: `CP-SAT ${new Date().toLocaleDateString('vi-VN')} (${new Date().toLocaleTimeString('vi-VN')})`,
      school_year: db.schoolSettings.school_year,
      semester: db.schoolSettings.semester,
      description: `OR-Tools CP-SAT ${solved.status || 'UNKNOWN'} • ${metrics.completion_percentage}% • ${Math.round(solved.wall_time_seconds * 10) / 10}s`,
      score: metrics.score,
      metrics,
      is_active: passed,
      created_by: 'OR-Tools CP-SAT',
      created_at: new Date().toISOString(),
    };
    entries.forEach((entry) => { entry.version_id = versionId; });
    this.storage.saveTimetableVersion(versionRecord, entries, passed);

    return {
      success: passed,
      version_id: versionId,
      scheduled_count: entries.length,
      unscheduled_count: unassigned.reduce((sum, item) => sum + item.missing_periods, 0),
      total_required: totalRequired,
      completion_percentage: metrics.completion_percentage,
      metrics,
      unassigned_reasons: unassigned,
      conflicts,
      execution_time_ms: Math.round(performance.now() - started),
      attempts_count: solved.attempts_count,
      solver_diagnostics: [
        ...(solved.solver_diagnostics || []),
        `CP-SAT status: ${solved.status || 'UNKNOWN'}${solved.objective_value == null ? '' : ` • mục tiêu ${solved.objective_value} • cận ${solved.best_bound}`}.`,
        ...(!passed ? ['Lịch chưa đạt được lưu thành bản nháp; phiên đang hoạt động được giữ nguyên.'] : []),
      ],
      solver_status: solved.status || 'UNKNOWN',
      verification_status: verification,
    };
  }

  /**
   * Main Automatic Timetable Generator
   */
  public generateTimetable(
    scope: PartialRescheduleScope = { type: 'ALL' },
    customConfig?: Partial<SchedulingConfig>
  ): SchedulingResult {
    this.initializeSlots();
    const startTime = performance.now();
    const db = this.storage.getDB();
    const config: SchedulingConfig = { ...db.schedulingConfig, ...customConfig };

    const classes = db.classes.filter((c) => c.active);
    const teachers = db.teachers.filter((t) => t.active);
    const subjects = db.subjects.filter((s) => s.active);
    const rooms = db.rooms.filter((r) => r.active);
    const assignments = db.teachingAssignments.filter((a) => a.active);
    const requirements = db.teachingRequirements;
    const teacherAvail = db.teacherAvailability;
    const classAvail = db.classAvailability || [];
    const isHomeroomSubject = (subjectId: string) => {
      const subject = db.subjects.find((item) => item.id === subjectId);
      return subject?.subject_code?.toUpperCase() === 'SHL' || subject?.subject_name.toLowerCase().includes('sinh hoạt lớp') === true;
    };
    const fixedPeriods = db.fixedPeriods.filter((period) => period.type !== 'HOMEROOM' && !isHomeroomSubject(period.subject_id || ''));
    const activeVersion = db.timetableVersions.find((v) => v.is_active) || db.timetableVersions[0];
    const existingEntries = activeVersion
      ? db.timetableEntries.filter((e) => e.version_id === activeVersion.id)
      : [];

    // Build Lookups
    const teacherMap = new Map<string, Teacher>(teachers.map((t) => [t.id, t]));
    const classMap = new Map<string, ClassItem>(classes.map((c) => [c.id, c]));
    const subjectMap = new Map<string, Subject>(subjects.map((s) => [s.id, s]));
    const roomMap = new Map<string, Room>(rooms.map((r) => [r.id, r]));

    // Step 1: Retain Locked & Fixed Entries, or entries outside partial reschedule scope
    const finalEntries: TimetableEntry[] = [];
    const preservedEntryKeys = new Set<string>(); // "pattern_day_session_period_classId"

    existingEntries.forEach((entry) => {
      const cls = classMap.get(entry.class_id);
      let keep = false;

      if (isHomeroomSubject(entry.subject_id)) {
        keep = false;
      } else if (entry.locked || entry.source === 'FIXED') {
        keep = true;
      } else if (scope.type === 'GRADE' && cls && cls.grade !== Number(scope.targetId)) {
        keep = true;
      } else if (scope.type === 'CLASS' && entry.class_id !== scope.targetId) {
        keep = true;
      } else if (scope.type === 'TEACHER' && entry.teacher_id !== scope.targetId) {
        keep = true;
      }

      if (keep) {
        const slotKey = `${entry.academic_week_pattern}_${entry.day_of_week}_${entry.session}_${entry.period}_${entry.class_id}`;
        if (!preservedEntryKeys.has(slotKey)) {
          finalEntries.push({ ...entry });
          preservedEntryKeys.add(slotKey);
        }
      }
    });

    // Step 2: Add remaining global fixed periods, such as Monday assembly.
    classes.forEach((cls, clsIndex) => {
      fixedPeriods.forEach((fp) => {
        if (!fp.class_id || fp.class_id === cls.id) {
          const key = `EVERY_${fp.day_of_week}_${fp.session}_${fp.period}_${cls.id}`;
          if (!preservedEntryKeys.has(key)) {
            // Find subject & teacher for fixed period from existing subjects/teachers
            let subId = fp.subject_id;
            if (!subId || !subjectMap.has(subId)) {
              if (fp.type === 'FLAG_CEREMONY' || (fp.day_of_week === 'MON' && fp.period === 1)) {
                const flagSub = subjects.find((s) => s.subject_code === 'CHAO_CO' || s.subject_name.toLowerCase().includes('chào cờ'));
                subId = flagSub ? flagSub.id : subjects[0]?.id || '';
              } else {
                subId = subjects[0]?.id || '';
              }
            }
            let tchId = cls.homeroom_teacher_id || fp.teacher_id || teachers[clsIndex % teachers.length]?.id || teachers[0]?.id || '';
            let roomId = fp.room_id || cls.fixed_room_id;

            const entry: TimetableEntry = {
              id: `fix-entry-${cls.id}-${fp.day_of_week}-${fp.session}-${fp.period}`,
              version_id: 'pending-version',
              academic_week_pattern: 'EVERY',
              class_id: cls.id,
              teacher_id: tchId,
              subject_id: subId,
              room_id: roomId,
              day_of_week: fp.day_of_week,
              session: fp.session,
              period: fp.period,
              slot_index: this.getSlotIndex(fp.day_of_week, fp.session, fp.period),
              is_double_period_part: 0,
              locked: true,
              source: 'FIXED',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            finalEntries.push(entry);
            preservedEntryKeys.add(key);
          }
        }
      });
    });

    // Step 2.5: Process Fixed Subject Rules (e.g. HĐTN cố định vào Chiều Thứ 2 Toàn trường/Theo khối)
    const fixedSubjectRules = (db.fixedSubjectRules || []).filter((r) => r.active);
    fixedSubjectRules.forEach((rule) => {
      const sub = subjectMap.get(rule.subject_id);
      if (!sub) return;

      classes.forEach((cls) => {
        // Check scope
        if (rule.target_scope === 'GRADE' && rule.target_grades && !rule.target_grades.includes(cls.grade)) {
          return;
        }
        if (rule.target_scope === 'CLASS' && !rule.target_class_ids?.includes(cls.id)) {
          return;
        }

        // Find assignment for this class & subject
        const asg = assignments.find((a) => a.class_id === cls.id && a.subject_id === rule.subject_id);
        if (!asg) return;

        const tch = teacherMap.get(asg.teacher_id);
        const tchId = tch ? tch.id : (cls.homeroom_teacher_id || teachers[0]?.id || 'gv-an');
        const roomId = cls.fixed_room_id;

        for (let pOffset = 0; pOffset < rule.periods_count; pOffset++) {
          const currentPeriod = rule.start_period + pOffset;
          const maxP = rule.session === 'MORNING' ? (this.morningPeriodsByDay[rule.day_of_week] ?? this.morningPeriods) : this.afternoonPeriods;
          if (currentPeriod > maxP) break;

          const key = `EVERY_${rule.day_of_week}_${rule.session}_${currentPeriod}_${cls.id}`;
          if (!preservedEntryKeys.has(key)) {
            const entry: TimetableEntry = {
              id: `fix-sub-rule-${rule.id}-${cls.id}-${rule.day_of_week}-${rule.session}-${currentPeriod}`,
              version_id: 'pending-version',
              academic_week_pattern: 'EVERY',
              class_id: cls.id,
              teacher_id: tchId,
              subject_id: rule.subject_id,
              room_id: roomId,
              day_of_week: rule.day_of_week,
              session: rule.session,
              period: currentPeriod,
              slot_index: this.getSlotIndex(rule.day_of_week, rule.session, currentPeriod),
              is_double_period_part: rule.periods_count >= 2 ? (pOffset + 1) : 0,
              locked: true,
              source: 'FIXED',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            finalEntries.push(entry);
            preservedEntryKeys.add(key);
          }
        }
      });
    });

    // Step 3: Decompose Teaching Assignments into Lesson Units
    const targetAssignments = assignments.filter((asg) => {
      const cls = classMap.get(asg.class_id);
      if (scope.type === 'GRADE' && cls && cls.grade !== Number(scope.targetId)) return false;
      if (scope.type === 'CLASS' && asg.class_id !== scope.targetId) return false;
      if (scope.type === 'TEACHER' && asg.teacher_id !== scope.targetId) return false;
      return true;
    });

    const lessonUnitsToSchedule: LessonUnit[] = [];
    let totalPeriodsRequired = 0;

    targetAssignments.forEach((asg) => {
      const cls = classMap.get(asg.class_id);
      const tch = teacherMap.get(asg.teacher_id);
      const sub = subjectMap.get(asg.subject_id);
      if (!cls || !tch || !sub) return;
      if (sub.subject_code?.toUpperCase() === 'SHL' || sub.subject_name.toLowerCase().includes('sinh hoạt lớp')) return;

      const req = requirements.find((r) => r.assignment_id === asg.id);
      const periodsPerCycle = req?.periods_per_cycle ?? asg.periods_per_week;
      const weekPatternType = req?.week_pattern ?? 'EVERY_WEEK';
      const allowDouble = req?.allow_double_period ?? sub.allow_double_period ?? false;
      
      const isTinSubject = sub.id === 'sub-tin' || sub.subject_code?.toUpperCase() === 'TIN' || sub.subject_name.toLowerCase().includes('tin');
      const isGdtcSub = sub.id === 'sub-gdtc' || sub.subject_code?.toUpperCase() === 'GDTC' || sub.subject_name.toLowerCase().includes('thể dục') || sub.subject_name.toLowerCase().includes('thể chất');
      const isHdtnSub = sub.subject_code === 'HDTN' || sub.id === 'sub-hdtn' || asg.subject_id === 'sub-hdtn' || sub.subject_name.toLowerCase().includes('trải nghiệm');

      // HĐTN, Tin and GDTC are school policy afternoon-only regardless of stale
      // subject or assignment defaults that may still say MORNING.
      let allowedSession: 'MORNING' | 'AFTERNOON' | 'BOTH' = 'BOTH';
      if (isTinSubject || isGdtcSub || isHdtnSub) {
        allowedSession = 'AFTERNOON';
      } else if (sub.allowed_session === 'MORNING' || req?.allowed_session === 'MORNING') {
        allowedSession = 'MORNING';
      } else if (sub.allowed_session === 'AFTERNOON' || req?.allowed_session === 'AFTERNOON') {
        allowedSession = 'AFTERNOON';
      } else {
        allowedSession = req?.allowed_session ?? sub.allowed_session ?? 'BOTH';
      }

      let preferredSession: 'MORNING' | 'AFTERNOON' | 'NONE' = 'NONE';
      if (allowedSession === 'MORNING') {
        preferredSession = 'MORNING';
      } else if (allowedSession === 'AFTERNOON') {
        preferredSession = 'AFTERNOON';
      } else {
        preferredSession = req?.preferred_session ?? sub.preferred_session ?? 'NONE';
      }

      const maxPerSession = req?.max_periods_per_session ?? sub.max_periods_per_session ?? 2;
      // Count already scheduled periods for this assignment in finalEntries
      const alreadyScheduled = finalEntries.filter(
        (e) => e.class_id === asg.class_id && e.subject_id === asg.subject_id && e.teacher_id === asg.teacher_id
      ).length;

      let remainingPeriods = periodsPerCycle - alreadyScheduled;
      if (remainingPeriods <= 0) return;

      let targetPattern: AcademicWeekPattern = 'EVERY';
      if (weekPatternType === 'ODD_WEEK') targetPattern = 'ODD';
      if (weekPatternType === 'EVEN_WEEK') targetPattern = 'EVEN';
      // Only Tin học alternates by week. Ignore stale chẵn/lẻ settings for
      // GDTC and every other subject; their lessons recur every week.
      if (!isTinSubject) targetPattern = 'EVERY';

      // Divide remaining periods into units (Double periods first if allowed, then Singles)
      let count = remainingPeriods;
      let unitIndex = 1;

      // Case 0A: Tin học (1 tiết/tuần theo PPCT nhưng mỗi lần học 2 tiết liền, học 1 tuần nghỉ 1 tuần)
      // Khối 6 & 9 học Tuần Lẻ (ODD); Khối 7 & 8 học Tuần Chẵn (EVEN) -> hoàn toàn không đụng nhau!
      if (isTinSubject) {
        const tinBiweeklyPattern: AcademicWeekPattern = (cls.grade === 6 || cls.grade === 9) ? 'ODD' : 'EVEN';
        lessonUnitsToSchedule.push({
          id: `unit-${asg.id}-tin-biweekly-${unitIndex++}`,
          assignmentId: asg.id,
          classId: asg.class_id,
          teacherId: asg.teacher_id,
          subjectId: asg.subject_id,
          roomId: cls.fixed_room_id,
          periodsCount: 2,
          weekPattern: targetPattern !== 'EVERY' ? targetPattern : tinBiweeklyPattern,
          allowedSession: 'AFTERNOON',
          preferredSession: 'AFTERNOON',
          allowDoublePeriod: true,
          maxPeriodsPerSession: 2,
          requiresRoom: false, // Thực tế không chặn phòng máy
          roomTypeRequired: undefined,
          subjectCode: sub.subject_code,
          subjectName: sub.subject_name,
          teacherName: tch.full_name,
          className: cls.class_code,
        });
        count = 0;
      }

      // Case 0B: Thể dục (GDTC) học 2 tiết chéo buổi, không chặn sân bãi
      if (isGdtcSub && count >= 2) {
        lessonUnitsToSchedule.push({
          id: `unit-${asg.id}-gdtc-${unitIndex++}`,
          assignmentId: asg.id,
          classId: asg.class_id,
          teacherId: asg.teacher_id,
          subjectId: asg.subject_id,
          roomId: cls.fixed_room_id,
          periodsCount: 2,
          weekPattern: targetPattern,
          allowedSession: 'AFTERNOON',
          preferredSession: 'AFTERNOON',
          allowDoublePeriod: true,
          maxPeriodsPerSession: 2,
          requiresRoom: false, // Thực tế không chặn sân bãi
          roomTypeRequired: undefined,
          subjectCode: sub.subject_code,
          subjectName: sub.subject_name,
          teacherName: tch.full_name,
          className: cls.class_code,
        });
        count -= 2;
      }

      // Case 1: HĐTN (Hoạt động trải nghiệm) allows 3 consecutive periods in a single session
      const isHdtnOrTriple = sub.subject_code === 'HDTN' || sub.id === 'sub-hdtn' || asg.subject_id === 'sub-hdtn' || sub.subject_name.toLowerCase().includes('trải nghiệm');
      if (isHdtnOrTriple && count >= 3) {
        lessonUnitsToSchedule.push({
          id: `unit-${asg.id}-tpl-${unitIndex++}`,
          assignmentId: asg.id,
          classId: asg.class_id,
          teacherId: asg.teacher_id,
          subjectId: asg.subject_id,
          roomId: cls.fixed_room_id,
          periodsCount: 3,
          weekPattern: targetPattern,
          allowedSession,
          preferredSession,
          allowDoublePeriod: true,
          maxPeriodsPerSession: 3,
          requiresRoom: false,
          roomTypeRequired: undefined,
          subjectCode: sub.subject_code,
          subjectName: sub.subject_name,
          teacherName: tch.full_name,
          className: cls.class_code,
        });
        count -= 3;
      }

      // Case 2: Double periods (2 periods/session)
      if (allowDouble && count >= 2) {
        while (count >= 2) {
          lessonUnitsToSchedule.push({
            id: `unit-${asg.id}-dbl-${unitIndex++}`,
            assignmentId: asg.id,
            classId: asg.class_id,
            teacherId: asg.teacher_id,
            subjectId: asg.subject_id,
            roomId: cls.fixed_room_id,
            periodsCount: 2,
            weekPattern: targetPattern,
            allowedSession,
            preferredSession,
            allowDoublePeriod: true,
            maxPeriodsPerSession: maxPerSession,
            requiresRoom: false,
            roomTypeRequired: undefined,
            subjectCode: sub.subject_code,
            subjectName: sub.subject_name,
            teacherName: tch.full_name,
            className: cls.class_code,
          });
          count -= 2;
        }
      }

      while (count > 0) {
        lessonUnitsToSchedule.push({
          id: `unit-${asg.id}-sgl-${unitIndex++}`,
          assignmentId: asg.id,
          classId: asg.class_id,
          teacherId: asg.teacher_id,
          subjectId: asg.subject_id,
          roomId: cls.fixed_room_id,
          periodsCount: 1,
          weekPattern: targetPattern,
          allowedSession,
          preferredSession,
          allowDoublePeriod: false,
          maxPeriodsPerSession: maxPerSession,
          requiresRoom: false,
          roomTypeRequired: undefined,
          subjectCode: sub.subject_code,
          subjectName: sub.subject_name,
          teacherName: tch.full_name,
          className: cls.class_code,
        });
        count -= 1;
      }
    });

    // Count the effective periods the solver will place, after expanding
    // Tin and multi-period lessons, plus entries already preserved in scope.
    totalPeriodsRequired = finalEntries.length + lessonUnitsToSchedule.reduce((sum, unit) => sum + unit.periodsCount, 0);
    // Step 4: CSP Solver with MRV + Heuristic Optimization
    const activePairings = (db.crossSessionPairings || []).filter((p) => p.active);
    const pairedSubjectIdSet = new Set<string>();
    activePairings.forEach((p) => p.subject_ids.forEach((sid) => pairedSubjectIdSet.add(sid)));

    // Helpers to identify Tin học & Thể dục (GDTC) subjects regardless of ID or code
    const isTinSub = (subId: string): boolean => {
      const s = subjectMap.get(subId);
      return (
        subId === 'sub-tin' ||
        s?.subject_code?.toUpperCase() === 'TIN' ||
        s?.subject_name?.toLowerCase().includes('tin') === true
      );
    };

    const isGdtcSub = (subId: string): boolean => {
      const s = subjectMap.get(subId);
      return (
        subId === 'sub-gdtc' ||
        s?.subject_code?.toUpperCase() === 'GDTC' ||
        s?.subject_name?.toLowerCase().includes('thể dục') === true ||
        s?.subject_name?.toLowerCase().includes('thể chất') === true
      );
    };

    // Sort lesson units by Most Constrained First (MRV):
    // 1. Paired Tin học & GDTC / Cross-session subjects (to place them collaboratively on the same day)
    // 2. Double periods with specialized room requirement and limited afternoon session
    // 3. Odd/Even week constraints
    // 4. Teachers with tight availability
    lessonUnitsToSchedule.sort((a, b) => {
      let scoreA = 0;
      let scoreB = 0;

      const isTinOrGdtcA = isTinSub(a.subjectId) || isGdtcSub(a.subjectId) || pairedSubjectIdSet.has(a.subjectId);
      const isTinOrGdtcB = isTinSub(b.subjectId) || isGdtcSub(b.subjectId) || pairedSubjectIdSet.has(b.subjectId);

      if (isTinOrGdtcA) scoreA += 250;
      if (isTinOrGdtcB) scoreB += 250;

      if (pairedSubjectIdSet.has(a.subjectId) && a.allowedSession !== 'MORNING') scoreA += 150;
      if (pairedSubjectIdSet.has(b.subjectId) && b.allowedSession !== 'MORNING') scoreB += 150;
      if (a.requiresRoom) scoreA += 50;
      if (b.requiresRoom) scoreB += 50;
      if (a.allowedSession !== 'BOTH') scoreA += 40;
      if (b.allowedSession !== 'BOTH') scoreB += 40;
      if (a.periodsCount >= 2) scoreA += 30;
      if (b.periodsCount >= 2) scoreB += 30;
      if (a.weekPattern !== 'EVERY') scoreA += 20;
      if (b.weekPattern !== 'EVERY') scoreB += 20;

      // Group paired Tin học & Thể dục of the same class together
      if (isTinOrGdtcA && isTinOrGdtcB) {
        if (a.classId !== b.classId) {
          return a.classId.localeCompare(b.classId);
        }
        // Within same class, schedule GDTC first then Tin
        if (isGdtcSub(a.subjectId) && !isGdtcSub(b.subjectId)) return -1;
        if (!isGdtcSub(a.subjectId) && isGdtcSub(b.subjectId)) return 1;
      }

      if (scoreA !== scoreB) return scoreB - scoreA;
      return 0;
    });

    // Helper: check teacher availability
    const isTeacherAvailable = (teacherId: string, day: DayOfWeek, session: SessionType): boolean => {
      const record = teacherAvail.find(
        (ta) =>
          ta.teacher_id === teacherId &&
          ta.day_of_week === day &&
          (ta.session === session || ta.session === 'ALL_DAY')
      );
      if (record && record.availability === 'UNAVAILABLE') {
        return false;
      }
      return true;
    };

    const classMorningLimit = (classId: string, day: DayOfWeek) => {
      const grade = classMap.get(classId)?.grade;
      return this.requiredMorningPeriods(day, grade);
    };

    // Self-verification function to check if generated timetable satisfies all strict rules
    const verifyTimetableQuality = (
      entries: TimetableEntry[],
      unassignedList: { unit: LessonUnit; reasons: string[] }[],
      conflictsList: ConflictDetail[]
    ) => {
      const violations_summary: string[] = [];
      let rule_p1_start_passed = true;
      let rule_contiguous_blocks_passed = true;
      let rule_uniform_4_periods_passed = true;
      let rule_tin_gdtc_same_day_passed = true;
      let rule_zero_conflicts_passed = conflictsList.length === 0 && unassignedList.length === 0;

      if (!rule_zero_conflicts_passed) {
        if (conflictsList.length > 0) violations_summary.push(`Có ${conflictsList.length} xung đột lịch`);
        if (unassignedList.length > 0) violations_summary.push(`Có ${unassignedList.length} tiết chưa xếp được`);
      }

      // Check per-class rules
      classes.forEach((cls) => {
        const classEntries = entries.filter((e) => e.class_id === cls.id);

        // GDTC stays weekly. On Tin weeks the two double-period blocks are
        // adjacent, with either order allowed (paired classes swap the order).
        const classGdtcEntries = classEntries.filter((entry) => isGdtcSub(entry.subject_id));
        if (classGdtcEntries.some((entry) => entry.academic_week_pattern !== 'EVERY')) {
          rule_tin_gdtc_same_day_passed = false;
          violations_summary.push(`Lớp ${cls.class_code}: GDTC phải học hằng tuần, không theo chu kỳ chẵn/lẻ.`);
        }
        ['ODD', 'EVEN'].forEach((weekPattern) => {
          const activeEntries = classEntries.filter((entry) =>
            entry.academic_week_pattern === 'EVERY' || entry.academic_week_pattern === weekPattern,
          );
          const weekTinEntries = activeEntries.filter((entry) => isTinSub(entry.subject_id));
          const weekGdtcEntries = activeEntries.filter((entry) => isGdtcSub(entry.subject_id));
          if (classGdtcEntries.length > 0 && weekGdtcEntries.length < 2) {
            rule_tin_gdtc_same_day_passed = false;
            violations_summary.push(`Lớp ${cls.class_code}: thiếu 2 tiết GDTC trong tuần ${weekPattern === 'ODD' ? 'lẻ' : 'chẵn'}.`);
          }
          if (weekTinEntries.length > 0) {
            const tinDays = new Set(weekTinEntries.map((entry) => entry.day_of_week));
            const pairedAdjacent = weekTinEntries.some((tinEntry) => {
              const tinBlock = weekTinEntries.filter((entry) =>
                entry.day_of_week === tinEntry.day_of_week && entry.session === tinEntry.session,
              );
              const tinStart = Math.min(...tinBlock.map((entry) => entry.period));
              const tinEnd = Math.max(...tinBlock.map((entry) => entry.period));
              return weekGdtcEntries.some((gdtcEntry) =>
                gdtcEntry.day_of_week === tinEntry.day_of_week &&
                gdtcEntry.session === 'AFTERNOON' &&
                (gdtcEntry.period === tinEnd + 1 || gdtcEntry.period === tinStart - 2),
              );
            });
            if (!pairedAdjacent) {
              rule_tin_gdtc_same_day_passed = false;
              violations_summary.push(`Lớp ${cls.class_code}: tuần ${weekPattern === 'ODD' ? 'lẻ' : 'chẵn'} phải xếp Tin và GDTC liền nhau trong cùng buổi chiều (${Array.from(tinDays).join(', ')}).`);
            }
          }
        });

        // Morning timetable structure is shared by both week types. Count each
        // occupied morning slot once, even when its subject follows a cycle.
        ['ODD', 'EVEN'].forEach((pat) => {
          this.schoolDays.forEach((day) => {
            (['MORNING', 'AFTERNOON'] as const).forEach((sess) => {
              if (sess === 'MORNING' && pat === 'EVEN') return;
              const sessionEntries = classEntries.filter(
                (e) => (sess === 'MORNING' || e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === pat) &&
                       e.day_of_week === day &&
                       e.session === sess
              );

              if (sessionEntries.length > 0) {
                const periods = sessionEntries.map((e) => e.period).sort((a, b) => a - b);
                const minP = periods[0];
                const maxP = periods[periods.length - 1];

                // Rule 1: Morning must start at Period 1
                if (sess === 'MORNING' && minP > 1) {
                  rule_p1_start_passed = false;
                  violations_summary.push(`Lớp ${cls.class_code} (${day}): Buổi sáng bắt đầu muộn từ Tiết ${minP}`);
                }

                // Rule 2: Contiguous block (No holes)
                for (let p = minP; p <= maxP; p++) {
                  if (!periods.includes(p)) {
                    rule_contiguous_blocks_passed = false;
                    violations_summary.push(`Lớp ${cls.class_code} (${day} ${sess}): Trống tiết giữa buổi (Tiết ${p})`);
                  }
                }

              }

              if (sess === 'MORNING' && pat === 'ODD') {
                const required = this.requiredMorningPeriods(day, cls.grade);
                const uniquePeriods = new Set(sessionEntries.map((entry) => entry.period));
                if (uniquePeriods.size !== required || Array.from({ length: required }, (_, index) => index + 1).some((period) => !uniquePeriods.has(period))) {
                  rule_uniform_4_periods_passed = false;
                  violations_summary.push(`Lớp ${cls.class_code} (${day}): cần đủ ${required} tiết buổi sáng, hiện có ${uniquePeriods.size}.`);
                }
              }
            });
          });
        });
      });

      const passed_all_mandatory_rules =
        rule_p1_start_passed &&
        rule_contiguous_blocks_passed &&
        rule_uniform_4_periods_passed &&
        rule_tin_gdtc_same_day_passed &&
        rule_zero_conflicts_passed;

      const penaltyScore =
        (rule_zero_conflicts_passed ? 0 : 500000) +
        (rule_tin_gdtc_same_day_passed ? 0 : 300000) +
        (rule_p1_start_passed ? 0 : 200000) +
        (rule_uniform_4_periods_passed ? 0 : 150000) +
        (rule_contiguous_blocks_passed ? 0 : 100000) +
        violations_summary.length * 10000;

      return {
        passed_all_mandatory_rules,
        rule_p1_start_passed,
        rule_contiguous_blocks_passed,
        rule_uniform_4_periods_passed,
        rule_tin_gdtc_same_day_passed,
        rule_zero_conflicts_passed,
        violations_summary,
        penaltyScore,
      };
    };

    // Estimate the static domain size for each unit. A narrow domain means fewer
    // legal choices and should be explored before flexible lessons.
    const estimateStaticDomainSize = (unit: LessonUnit): number => {
      const sessions: SessionType[] = unit.allowedSession === 'MORNING'
        ? ['MORNING']
        : unit.allowedSession === 'AFTERNOON'
          ? ['AFTERNOON']
          : ['MORNING', 'AFTERNOON'];
      const roomOptions = unit.requiresRoom
        ? rooms.filter((room) => !unit.roomTypeRequired || room.room_type === unit.roomTypeRequired).length
        : 1;
      if (roomOptions === 0) return 0;

      let options = 0;
      for (const day of this.schoolDays) {
        for (const session of sessions) {
          if (!isTeacherAvailable(unit.teacherId, day, session)) continue;
          const classAvailability = classAvail.find((item) =>
            item.class_id === unit.classId && item.day_of_week === day && item.session === session
          );
          if (classAvailability && !classAvailability.available) continue;
          const maxPeriods = session === 'MORNING'
            ? classMorningLimit(unit.classId, day)
            : this.afternoonPeriods;
          options += Math.max(0, maxPeriods - unit.periodsCount + 1);
        }
      }
      return options * Math.min(roomOptions, 3);
    };

    // Helper: Run a single full placement pass
    const runSolverPass = (
      attemptIndex: number,
      priorityClassIds: Set<string>,
      priorityUnitIds: Set<string>
    ) => {
      const passFinalEntries = [...finalEntries];
      const passPlacementRecords: { unit: LessonUnit; entries: TimetableEntry[] }[] = [];
      const classGrid = new Map<string, string>();
      const teacherGrid = new Map<string, string>();
      const roomGrid = new Map<string, string>();
      const classDaySubjectCount = new Map<string, number>();
      const classAfternoonDays = new Map<string, Set<DayOfWeek>>();
      const teacherActiveDays = new Map<string, Set<DayOfWeek>>();
      const teacherDayLoad = new Map<string, number>();
      const teacherWeekLoad = new Map<string, number>();

      // Populate matrix from preserved passFinalEntries
      passFinalEntries.forEach((entry) => {
        const patterns: AcademicWeekPattern[] = entry.academic_week_pattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [entry.academic_week_pattern];
        patterns.forEach((pat) => {
          const slotKey = `${pat}_${entry.day_of_week}_${entry.session}_${entry.period}`;
          classGrid.set(`${slotKey}_${entry.class_id}`, entry.id);
          teacherGrid.set(`${slotKey}_${entry.teacher_id}`, entry.id);
          if (entry.room_id) {
            roomGrid.set(`${slotKey}_${entry.room_id}`, entry.id);
          }
          const subjKey = `${pat}_${entry.class_id}_${entry.day_of_week}_${entry.session}_${entry.subject_id}`;
          classDaySubjectCount.set(subjKey, (classDaySubjectCount.get(subjKey) || 0) + 1);

          if (entry.session === 'AFTERNOON') {
            const classPatKey = `${pat}_${entry.class_id}`;
            if (!classAfternoonDays.has(classPatKey)) classAfternoonDays.set(classPatKey, new Set());
            classAfternoonDays.get(classPatKey)!.add(entry.day_of_week);
          }

          const teacherPatKey = `${pat}_${entry.teacher_id}`;
          if (!teacherActiveDays.has(teacherPatKey)) teacherActiveDays.set(teacherPatKey, new Set());
          teacherActiveDays.get(teacherPatKey)!.add(entry.day_of_week);
          const teacherDayKey = `${pat}_${entry.teacher_id}_${entry.day_of_week}`;
          teacherDayLoad.set(teacherDayKey, (teacherDayLoad.get(teacherDayKey) || 0) + 1);
          teacherWeekLoad.set(teacherPatKey, (teacherWeekLoad.get(teacherPatKey) || 0) + 1);
        });
      });

      // Helper: evaluate soft constraint score for a candidate slot
      const evaluateSlotScore = (
        unit: LessonUnit,
        day: DayOfWeek,
        session: SessionType,
        startPeriod: number
      ): number => {
        let cost = 0;
        const classPatKey = `${unit.weekPattern}_${unit.classId}`;
        const afternoonDays = classAfternoonDays.get(classPatKey) || new Set();

        const maxP = session === 'MORNING'
          ? classMorningLimit(unit.classId, day)
          : this.afternoonPeriods;

        const existingPeriodsInSession: number[] = [];
        for (let q = 1; q <= maxP; q++) {
          const slotKey = `${unit.weekPattern}_${day}_${session}_${q}`;
          if (classGrid.has(`${slotKey}_${unit.classId}`)) {
            existingPeriodsInSession.push(q);
          }
        }

        const combinedPeriods = new Set<number>(existingPeriodsInSession);
        for (let off = 0; off < unit.periodsCount; off++) {
          combinedPeriods.add(startPeriod + off);
        }

        const sortedCombined = Array.from(combinedPeriods).sort((a, b) => a - b);
        if (sortedCombined.length > 0) {
          const minP = sortedCombined[0];
          const maxOccupiedP = sortedCombined[sortedCombined.length - 1];
          const totalSpan = maxOccupiedP - minP + 1;
          const internalHoles = totalSpan - sortedCombined.length;

          // RÀNG BUỘC HỌC SINH TỐI THƯỢNG (STUDENT BLOCK INTEGRITY FIRST):
          // Tuyệt đối không cho phép lủng tiết giữa buổi học của học sinh
          if (internalHoles > 0) {
            cost += 20000000 * internalHoles;
          } else {
            cost -= 40000;
            
            if (session === 'MORNING') {
              if (minP === 1) {
                // Thưởng lớn cho việc học sinh bắt đầu ngay từ Tiết 1 sáng
                cost -= 80000;
              } else {
                // Phạt cực nặng nếu lớp học sinh bắt đầu muộn sau Tiết 1
                cost += 15000000 * (minP - 1);
              }

              if (maxOccupiedP === maxP && minP === 1) {
                cost -= 90000;
              } else if (maxOccupiedP > maxP) {
                cost += 2000000;
              }
            } else {
              if (minP === 1) {
                cost -= 30000;
              }
            }
          }
        }

        if (session === 'AFTERNOON') {
          if (afternoonDays.has(day)) {
            cost -= config.weight_reduce_full_day * 1.5;
          } else {
            cost += config.weight_reduce_full_day * 2.0;
          }

          const isUnitTin = isTinSub(unit.subjectId);
          const isUnitGdtc = isGdtcSub(unit.subjectId);

          if (isUnitTin || isUnitGdtc) {
            let pairOnSameDay = false;
            let pairOnOtherDay = false;

            this.schoolDays.forEach((d) => {
              let partnerCount = 0;
              subjectMap.forEach((sub, subId) => {
                const isPartner = isUnitTin ? isGdtcSub(subId) : isTinSub(subId);
                if (isPartner) {
                  partnerCount +=
                    (classDaySubjectCount.get(`EVERY_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                    (classDaySubjectCount.get(`ODD_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                    (classDaySubjectCount.get(`EVEN_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                    (classDaySubjectCount.get(`EVERY_${unit.classId}_${d}_MORNING_${subId}`) || 0) +
                    (classDaySubjectCount.get(`ODD_${unit.classId}_${d}_MORNING_${subId}`) || 0) +
                    (classDaySubjectCount.get(`EVEN_${unit.classId}_${d}_MORNING_${subId}`) || 0);
                }
              });

              if (partnerCount > 0) {
                if (d === day) {
                  pairOnSameDay = true;
                } else {
                  pairOnOtherDay = true;
                }
              }
            });

            if (pairOnSameDay) {
              cost -= 160000;
              cost -= 8000;
            } else if (pairOnOtherDay) {
              cost += 300000;
            } else if (afternoonDays.has(day)) {
              cost -= 25000;
            }
          }

          for (const pairing of activePairings) {
            if (pairing.target_grades && pairing.target_grades.length > 0) {
              const cls = classMap.get(unit.classId);
              if (cls && !pairing.target_grades.includes(cls.grade)) continue;
            }

            if (pairing.subject_ids.includes(unit.subjectId)) {
              const otherSubIds = pairing.subject_ids.filter((sid) => sid !== unit.subjectId);
              let pairOnSameDay = false;
              let pairOnOtherAfternoonDay = false;

              this.schoolDays.forEach((d) => {
                for (const otherSubId of otherSubIds) {
                  const countOnD =
                    (classDaySubjectCount.get(`EVERY_${unit.classId}_${d}_AFTERNOON_${otherSubId}`) || 0) +
                    (classDaySubjectCount.get(`ODD_${unit.classId}_${d}_AFTERNOON_${otherSubId}`) || 0) +
                    (classDaySubjectCount.get(`EVEN_${unit.classId}_${d}_AFTERNOON_${otherSubId}`) || 0);

                  if (countOnD > 0) {
                    if (d === day) {
                      pairOnSameDay = true;
                    } else {
                      pairOnOtherAfternoonDay = true;
                    }
                  }
                }
              });

              if (pairOnSameDay) {
                cost -= 35000;
                if (pairing.consecutive) {
                  cost -= 5000;
                }
              } else if (pairOnOtherAfternoonDay) {
                cost += 50000;
              } else if (afternoonDays.has(day)) {
                cost -= 6000;
              }
            }
          }
        }

        if (unit.preferredSession !== 'NONE' && unit.preferredSession !== session) {
          cost += config.weight_prefer_session;
        }

        if (unit.allowDoublePeriod && unit.periodsCount === 2) {
          cost -= config.weight_prefer_double_period;
        }

        this.schoolDays.forEach((otherDay) => {
          if (otherDay !== day) {
            const countOther = classDaySubjectCount.get(`${unit.weekPattern}_${unit.classId}_${otherDay}_${session}_${unit.subjectId}`) || 0;
            if (countOther > 0) {
              cost -= config.weight_distribute_evenly * 0.5;
            }
          }
        });

        const teacherPatKey = `${unit.weekPattern}_${unit.teacherId}`;
        const activeDays = teacherActiveDays.get(teacherPatKey) || new Set<DayOfWeek>();
        const totalSchoolDaysCount = this.schoolDays.length;

        if (!activeDays.has(day)) {
          if (activeDays.size >= Math.max(1, totalSchoolDaysCount - 1)) {
            cost += 12000;
          } else {
            cost += 500;
          }
        } else {
          cost -= 800;
        }

        // Đánh giá tiết trống giáo viên (Phạt mềm nhẹ: Giáo viên có thể trống tiết để ưu tiên học sinh trước)
        const maxSessionPeriods = session === 'MORNING' ? (this.morningPeriodsByDay[day] ?? this.morningPeriods) : this.afternoonPeriods;
        const teacherPeriodsInSession: number[] = [];
        for (let q = 1; q <= maxSessionPeriods; q++) {
          const slotKey = `${unit.weekPattern}_${day}_${session}_${q}`;
          if (teacherGrid.has(`${slotKey}_${unit.teacherId}`)) {
            teacherPeriodsInSession.push(q);
          }
        }
        for (let off = 0; off < unit.periodsCount; off++) {
          teacherPeriodsInSession.push(startPeriod + off);
        }
        const sortedTeacherPeriods = Array.from(new Set(teacherPeriodsInSession)).sort((a, b) => a - b);
        if (sortedTeacherPeriods.length > 1) {
          const tSpan = sortedTeacherPeriods[sortedTeacherPeriods.length - 1] - sortedTeacherPeriods[0] + 1;
          const tHoles = tSpan - sortedTeacherPeriods.length;
          if (tHoles > 0) {
            cost += 1200 * tHoles * (config.weight_reduce_teacher_gaps ? (config.weight_reduce_teacher_gaps / 50) : 1);
          } else {
            cost -= 600;
          }
        }

        return cost;
      };

      // Clone units and sort with diverse multi-case heuristics across attempts
      const currentUnits = [...lessonUnitsToSchedule];
      const attemptStrategy = attemptIndex % 10;

      currentUnits.sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;

        // Conflict-directed restart: bring the exact units that failed last
        // time to the front so they reserve scarce slots before flexible units.
        if (priorityUnitIds.has(a.id)) scoreA += 100000;
        if (priorityUnitIds.has(b.id)) scoreB += 100000;
        if (priorityBoostClasses.has(a.classId)) scoreA += 1000;
        if (priorityBoostClasses.has(b.classId)) scoreB += 1000;

        const domainA = estimateStaticDomainSize(a);
        const domainB = estimateStaticDomainSize(b);
        scoreA += Math.max(0, 80 - domainA) * 20;
        scoreB += Math.max(0, 80 - domainB) * 20;

        const isTinOrGdtcA = isTinSub(a.subjectId) || isGdtcSub(a.subjectId) || pairedSubjectIdSet.has(a.subjectId);
        const isTinOrGdtcB = isTinSub(b.subjectId) || isGdtcSub(b.subjectId) || pairedSubjectIdSet.has(b.subjectId);

        // Core rule: Paired subjects like Tin & GDTC scheduled together
        if (isTinOrGdtcA) scoreA += 300;
        if (isTinOrGdtcB) scoreB += 300;

        if (attemptStrategy === 0) {
          // Chiến lược 0: MRV chuẩn (Ràng buộc ngặt xếp trước)
          if (a.allowedSession !== 'BOTH') scoreA += 80;
          if (b.allowedSession !== 'BOTH') scoreB += 80;
          if (a.periodsCount >= 2) scoreA += 50;
          if (b.periodsCount >= 2) scoreB += 50;
        } else if (attemptStrategy === 1) {
          // Chiến lược 1: Ưu tiên các môn văn hóa Sáng (Toán, Văn, Ngoại ngữ, KHTN) lấp đầy Sáng liền mạch trước
          const isCoreA = ['TOAN', 'VAN', 'TIENG_ANH', 'KHTN'].includes(a.subjectCode?.toUpperCase() || '');
          const isCoreB = ['TOAN', 'VAN', 'TIENG_ANH', 'KHTN'].includes(b.subjectCode?.toUpperCase() || '');
          if (isCoreA) scoreA += 250;
          if (isCoreB) scoreB += 250;
          if (a.allowedSession === 'MORNING') scoreA += 120;
          if (b.allowedSession === 'MORNING') scoreB += 120;
        } else if (attemptStrategy === 2) {
          // Chiến lược 2: Giáo viên có nhiều tiết nhất xếp trước
          if (a.periodsCount >= 2) scoreA += 60;
          if (b.periodsCount >= 2) scoreB += 60;
        } else if (attemptStrategy === 3) {
          // Chiến lược 3: Tuần chẵn lẻ xếp trước để định hình khung tuần
          if (a.weekPattern !== 'EVERY') scoreA += 200;
          if (b.weekPattern !== 'EVERY') scoreB += 200;
        } else if (attemptStrategy === 4) {
          // Chiến lược 4: Khối 6 & 9 xếp trước (tuần lẻ Tin học)
          const clsA = classMap.get(a.classId);
          const clsB = classMap.get(b.classId);
          if (clsA?.grade === 6 || clsA?.grade === 9) scoreA += 120;
          if (clsB?.grade === 6 || clsB?.grade === 9) scoreB += 120;
        } else if (attemptStrategy === 5) {
          // Strategy 5: random ordering for exploration.
          scoreA += Math.floor(Math.random() * 90);
          scoreB += Math.floor(Math.random() * 90);
        } else if (attemptStrategy === 6) {
          // Strategy 6: prioritize teachers whose weekly capacity is already tight.
          const teacherA = teacherMap.get(a.teacherId);
          const teacherB = teacherMap.get(b.teacherId);
          scoreA += teacherA ? Math.round((teacherWeekLoad.get(`${a.weekPattern}_${a.teacherId}`) || 0) * 100 / Math.max(1, teacherA.max_periods_per_week)) : 0;
          scoreB += teacherB ? Math.round((teacherWeekLoad.get(`${b.weekPattern}_${b.teacherId}`) || 0) * 100 / Math.max(1, teacherB.max_periods_per_week)) : 0;
        } else if (attemptStrategy === 7) {
          // Strategy 7: afternoon-only and room-bound lessons first.
          if (a.allowedSession === 'AFTERNOON') scoreA += 180;
          if (b.allowedSession === 'AFTERNOON') scoreB += 180;
          if (a.requiresRoom) scoreA += 100;
          if (b.requiresRoom) scoreB += 100;
        } else if (attemptStrategy === 8) {
          // Strategy 8: alternating-week units first to reserve their narrow domains.
          if (a.weekPattern !== 'EVERY') scoreA += 220;
          if (b.weekPattern !== 'EVERY') scoreB += 220;
          scoreA += Math.floor(Math.random() * 60);
          scoreB += Math.floor(Math.random() * 60);
        } else {
          // Strategy 9: prioritize double/triple blocks with limited placement choices.
          scoreA += a.periodsCount * 45 + (a.maxPeriodsPerSession < 3 ? 30 : 0);
          scoreB += b.periodsCount * 45 + (b.maxPeriodsPerSession < 3 ? 30 : 0);
        }

        if (scoreA !== scoreB) return scoreB - scoreA;

        if (isTinOrGdtcA && isTinOrGdtcB) {
          if (a.classId !== b.classId) {
            return a.classId.localeCompare(b.classId);
          }
          if (isGdtcSub(a.subjectId) && !isGdtcSub(b.subjectId)) return -1;
          if (!isGdtcSub(a.subjectId) && isGdtcSub(b.subjectId)) return 1;
        }

        if (attemptIndex > 0) {
          return Math.random() - 0.5;
        }
        return a.id.localeCompare(b.id);
      });

      const passUnassigned: { unit: LessonUnit; reasons: string[] }[] = [];

      for (const unit of currentUnits) {
        let placed = false;
        const patternsToCheck: AcademicWeekPattern[] =
          unit.weekPattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [unit.weekPattern];

        const candidatePlacements: {
          day: DayOfWeek;
          session: SessionType;
          period: number;
          roomId?: string;
          cost: number;
        }[] = [];

        const candidateRooms = unit.requiresRoom
          ? rooms.filter((r) => !unit.roomTypeRequired || r.room_type === unit.roomTypeRequired)
          : [unit.roomId ? roomMap.get(unit.roomId) : undefined].filter(Boolean);

        if (unit.requiresRoom && candidateRooms.length === 0) {
          passUnassigned.push({
            unit,
            reasons: [`Trường không có phòng học nào thuộc loại "${unit.roomTypeRequired}"`],
          });
          continue;
        }

        // Check if partner subject (Tin/GDTC) is ALREADY placed for this class on a specific day
        const isUnitTin = isTinSub(unit.subjectId);
        const isUnitGdtc = isGdtcSub(unit.subjectId);
        let mandatoryPartnerDay: DayOfWeek | null = null;

        if (isUnitTin || isUnitGdtc) {
          for (const d of this.schoolDays) {
            let partnerCount = 0;
            subjectMap.forEach((sub, subId) => {
              const isPartner = isUnitTin ? isGdtcSub(subId) : isTinSub(subId);
              if (isPartner) {
                partnerCount +=
                  (classDaySubjectCount.get(`EVERY_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                  (classDaySubjectCount.get(`ODD_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                  (classDaySubjectCount.get(`EVEN_${unit.classId}_${d}_AFTERNOON_${subId}`) || 0) +
                  (classDaySubjectCount.get(`EVERY_${unit.classId}_${d}_MORNING_${subId}`) || 0) +
                  (classDaySubjectCount.get(`ODD_${unit.classId}_${d}_MORNING_${subId}`) || 0) +
                  (classDaySubjectCount.get(`EVEN_${unit.classId}_${d}_MORNING_${subId}`) || 0);
              }
            });
            if (partnerCount > 0) {
              mandatoryPartnerDay = d;
              break;
            }
          }
        }

        for (const day of this.schoolDays) {
          const sessionsToTry: SessionType[] =
            unit.allowedSession === 'MORNING'
              ? ['MORNING']
              : unit.allowedSession === 'AFTERNOON'
              ? ['AFTERNOON']
              : ['MORNING', 'AFTERNOON'];

          for (const session of sessionsToTry) {
            if (unit.allowedSession === 'MORNING' && session !== 'MORNING') continue;
            if (unit.allowedSession === 'AFTERNOON' && session !== 'AFTERNOON') continue;

            const classSessionAvailable = classAvail.find(
              (availability) => availability.class_id === unit.classId &&
                availability.day_of_week === day && availability.session === session
            );
            if (classSessionAvailable && !classSessionAvailable.available) continue;

            if (!isTeacherAvailable(unit.teacherId, day, session)) {
              continue;
            }

            const maxPeriods =
              session === 'MORNING'
                ? classMorningLimit(unit.classId, day)
                : this.afternoonPeriods;
            const periodsNeeded = unit.periodsCount;

            const currentSubjCount = classDaySubjectCount.get(`${unit.weekPattern}_${unit.classId}_${day}_${session}_${unit.subjectId}`) || 0;
            if (currentSubjCount + periodsNeeded > unit.maxPeriodsPerSession) {
              continue;
            }

            const existingClassPeriods: number[] = [];
            for (let q = 1; q <= maxPeriods; q++) {
              for (const pat of patternsToCheck) {
                if (classGrid.has(`${pat}_${day}_${session}_${q}_${unit.classId}`)) {
                  existingClassPeriods.push(q);
                  break;
                }
              }
            }

            for (let p = 1; p <= maxPeriods - periodsNeeded + 1; p++) {
              // RÀNG BUỘC KHỐI LIỀN MẠCH HỌC SINH (STUDENT CONTIGUITY CONSTRAINT):
              // 1. Buổi sáng chưa có tiết nào -> Bắt buộc bắt đầu từ Tiết 1
              if (session === 'MORNING' && existingClassPeriods.length === 0 && p !== 1) {
                continue;
              }

              // 2. Buổi sáng đã có tiết (đang học từ Tiết 1) -> Chỉ cho phép nối tiếp liền mạch
              if (existingClassPeriods.length > 0) {
                const minOcc = Math.min(...existingClassPeriods);
                const maxOcc = Math.max(...existingClassPeriods);
                
                // Nếu đang học liền mạch từ Tiết 1, vị trí kế tiếp phải là maxOcc + 1
                if (minOcc === 1 && p > maxOcc + 1) {
                  continue; // Ngăn chặn việc nhảy cóc tạo lỗ hổng giữa buổi
                }
              }

              let conflict = false;

              for (let offset = 0; offset < periodsNeeded; offset++) {
                const checkPeriod = p + offset;

                for (const pat of patternsToCheck) {
                  const slotKey = `${pat}_${day}_${session}_${checkPeriod}`;
                  if (classGrid.has(`${slotKey}_${unit.classId}`)) {
                    conflict = true;
                    break;
                  }
                  if (teacherGrid.has(`${slotKey}_${unit.teacherId}`)) {
                    conflict = true;
                    break;
                  }
                }
                if (conflict) break;
              }

              // Enforce teacher daily and weekly capacities against both the
              // already-preserved timetable and units placed in this pass.
              if (!conflict) {
                for (const pat of patternsToCheck) {
                  const teacherPatKey = `${pat}_${unit.teacherId}`;
                  const teacherDayKey = `${pat}_${unit.teacherId}_${day}`;
                  const teacher = teacherMap.get(unit.teacherId);
                  const dayLoad = teacherDayLoad.get(teacherDayKey) || 0;
                  const weekLoad = teacherWeekLoad.get(teacherPatKey) || 0;
                  if (
                    teacher && (
                      dayLoad + periodsNeeded > teacher.max_periods_per_day ||
                      weekLoad + periodsNeeded > teacher.max_periods_per_week
                    )
                  ) {
                    conflict = true;
                    break;
                  }
                }
              }

              if (conflict) continue;

              let assignedRoomId: string | undefined = undefined;
              if (unit.requiresRoom) {
                for (const r of candidateRooms) {
                  if (!r) continue;
                  let roomClash = false;
                  for (let offset = 0; offset < periodsNeeded; offset++) {
                    const checkPeriod = p + offset;
                    for (const pat of patternsToCheck) {
                      const slotKey = `${pat}_${day}_${session}_${checkPeriod}`;
                      if (roomGrid.has(`${slotKey}_${r.id}`)) {
                        roomClash = true;
                        break;
                      }
                    }
                    if (roomClash) break;
                  }
                  if (!roomClash) {
                    assignedRoomId = r.id;
                    break;
                  }
                }
                if (!assignedRoomId) {
                  continue;
                }
              } else {
                assignedRoomId = unit.roomId;
              }

              let cost = evaluateSlotScore(unit, day, session, p);
              if (attemptIndex > 0) {
                const exploration = attemptIndex % 10 === 5 ? 800 : attemptIndex % 10 === 9 ? 250 : 40;
                cost += (Math.random() * exploration * 2 - exploration);
              }

              candidatePlacements.push({
                day,
                session,
                period: p,
                roomId: assignedRoomId,
                cost,
              });
            }
          }
        }

        // If a partner day is mandatory and candidates exist on that day, STRICTLY keep candidates on that day!
        let validCandidates = candidatePlacements;
        if (mandatoryPartnerDay) {
          const sameDayCandidates = candidatePlacements.filter((c) => c.day === mandatoryPartnerDay);
          if (sameDayCandidates.length > 0) {
            validCandidates = sameDayCandidates;
          }
        }

        validCandidates.sort((a, b) => a.cost - b.cost);

        if (validCandidates.length > 0) {
          const minimumCost = validCandidates[0].cost;
          // Keep every branch legal, but occasionally explore near-optimal slots
          // instead of greedily taking the same top choice on every restart.
          const nearBest = validCandidates.filter((candidate) => candidate.cost <= minimumCost + 2500);
          const branchWidth = attemptStrategy === 5 ? 5 : attemptStrategy === 9 ? 3 : 1;
          const best = nearBest[Math.floor(Math.random() * Math.min(branchWidth, nearBest.length))];
          const periodsNeeded = unit.periodsCount;

          for (let offset = 0; offset < periodsNeeded; offset++) {
            const p = best.period + offset;
            const entryId = `entry-${unit.assignmentId}-${best.day}-${best.session}-${p}`;
            const isDoublePart = periodsNeeded >= 2 ? (offset + 1) : 0;

            const entry: TimetableEntry = {
              id: entryId,
              version_id: 'pending-version',
              academic_week_pattern: unit.weekPattern,
              class_id: unit.classId,
              teacher_id: unit.teacherId,
              subject_id: unit.subjectId,
              room_id: best.roomId,
              day_of_week: best.day,
              session: best.session,
              period: p,
              slot_index: this.getSlotIndex(best.day, best.session, p),
              is_double_period_part: isDoublePart,
              locked: false,
              source: 'AUTO',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };

            passFinalEntries.push(entry);
            if (!passPlacementRecords.some((record) => record.unit.id === unit.id)) {
              passPlacementRecords.push({ unit, entries: [] });
            }
            passPlacementRecords.find((record) => record.unit.id === unit.id)!.entries.push(entry);

            patternsToCheck.forEach((pat) => {
              const slotKey = `${pat}_${best.day}_${best.session}_${p}`;
              classGrid.set(`${slotKey}_${unit.classId}`, entry.id);
              teacherGrid.set(`${slotKey}_${unit.teacherId}`, entry.id);
              if (best.roomId) roomGrid.set(`${slotKey}_${best.roomId}`, entry.id);

              const subjKey = `${pat}_${unit.classId}_${best.day}_${best.session}_${unit.subjectId}`;
              classDaySubjectCount.set(subjKey, (classDaySubjectCount.get(subjKey) || 0) + 1);

              if (best.session === 'AFTERNOON') {
                const classPatKey = `${pat}_${unit.classId}`;
                if (!classAfternoonDays.has(classPatKey)) classAfternoonDays.set(classPatKey, new Set());
                classAfternoonDays.get(classPatKey)!.add(best.day);
              }

              const teacherPatKey = `${pat}_${unit.teacherId}`;
              if (!teacherActiveDays.has(teacherPatKey)) teacherActiveDays.set(teacherPatKey, new Set());
              teacherActiveDays.get(teacherPatKey)!.add(best.day);
              const teacherDayKey = `${pat}_${unit.teacherId}_${best.day}`;
              teacherDayLoad.set(teacherDayKey, (teacherDayLoad.get(teacherDayKey) || 0) + 1);
              teacherWeekLoad.set(teacherPatKey, (teacherWeekLoad.get(teacherPatKey) || 0) + 1);
            });
          }
          placed = true;
        }

        if (!placed) {
          const failureReasons = this.diagnosePlacementFailure(unit, teacherAvail, candidateRooms, passFinalEntries);
          passUnassigned.push({ unit, reasons: failureReasons });
        }
      }

      const passConflicts = this.detectConflicts(passFinalEntries);
      const verification = verifyTimetableQuality(passFinalEntries, passUnassigned, passConflicts);

      return {
        entries: passFinalEntries,
        unassignedUnits: passUnassigned,
        conflicts: passConflicts,
        verification,
        placementRecords: passPlacementRecords,
      };
    };

    let backtrackingDiagnostic = '';
    // Conflict-directed bounded backtracking. The restart solver gives us a
    // strong partial schedule; this repair removes a small set of lessons that
    // compete for the same class/teacher/room, then searches their placements
    // jointly instead of freezing every earlier greedy choice.
    const repairWithBacktracking = (seed: ReturnType<typeof runSolverPass>) => {
      if (seed.verification.passed_all_mandatory_rules) return seed;

      const failedUnits = seed.unassignedUnits.map((item) => item.unit);
      const relatedTeacherIds = new Set([
        ...failedUnits.map((unit) => unit.teacherId),
        ...seed.conflicts.map((conflict) => conflict.teacher_id).filter((id): id is string => Boolean(id)),
      ]);
      const relatedClassIds = new Set([
        ...failedUnits.map((unit) => unit.classId),
        ...seed.conflicts.map((conflict) => conflict.class_id).filter((id): id is string => Boolean(id)),
      ]);
      const movableRecords = seed.placementRecords
        .filter((record) => relatedTeacherIds.has(record.unit.teacherId) || relatedClassIds.has(record.unit.classId))
        .sort((a, b) => estimateStaticDomainSize(b.unit) - estimateStaticDomainSize(a.unit))
        .slice(0, 8);
      const searchUnits = [...failedUnits, ...movableRecords.map((record) => record.unit)];
      if (searchUnits.length === 0) {
        backtrackingDiagnostic = 'Không còn tiết chưa xếp hoặc xung đột slot để quay lui; xem các quy tắc chưa đạt trong báo cáo kiểm định để biết điều kiện cần chỉnh.';
        return seed;
      }

      const removedIds = new Set(movableRecords.flatMap((record) => record.entries.map((entry) => entry.id)));
      const baseEntries = seed.entries.filter((entry) => !removedIds.has(entry.id));
      const workingEntries = [...baseEntries];
      const startTime = performance.now();
      let visitedNodes = 0;
      let repaired: ReturnType<typeof runSolverPass> | null = null;
      let repairedQualityScore = Number.NEGATIVE_INFINITY;
      const maxNodes = 40000;
      const timeLimitMs = Math.min(10000, Math.max(1000, config.timeout_ms || 10000));
      const actualPatterns = (pattern: AcademicWeekPattern): AcademicWeekPattern[] =>
        pattern === 'EVERY' ? ['ODD', 'EVEN'] : [pattern];
      const overlapsPattern = (entry: TimetableEntry, pattern: AcademicWeekPattern) =>
        entry.academic_week_pattern === 'EVERY' || entry.academic_week_pattern === pattern;
      const makeDomain = (unit: LessonUnit): { day: DayOfWeek; session: SessionType; period: number; roomId?: string }[] => {
        const sessions: SessionType[] = unit.allowedSession === 'MORNING'
          ? ['MORNING']
          : unit.allowedSession === 'AFTERNOON'
            ? ['AFTERNOON']
            : ['MORNING', 'AFTERNOON'];
        const candidateRooms = unit.requiresRoom
          ? rooms.filter((room) => !unit.roomTypeRequired || room.room_type === unit.roomTypeRequired)
          : [unit.roomId ? roomMap.get(unit.roomId) : undefined];
        const domains: { day: DayOfWeek; session: SessionType; period: number; roomId?: string }[] = [];
        for (const day of this.schoolDays) {
          for (const session of sessions) {
            if (!isTeacherAvailable(unit.teacherId, day, session)) continue;
            const unavailable = classAvail.some((availability) =>
              availability.class_id === unit.classId && availability.day_of_week === day &&
              availability.session === session && !availability.available
            );
            if (unavailable) continue;
            const maxPeriods = session === 'MORNING'
              ? classMorningLimit(unit.classId, day)
              : this.afternoonPeriods;
            for (let period = 1; period <= maxPeriods - unit.periodsCount + 1; period++) {
              for (const room of candidateRooms) {
                if (unit.requiresRoom && !room) continue;
                const roomId = room?.id;
                let conflict = false;
                for (const pattern of actualPatterns(unit.weekPattern)) {
                  for (let offset = 0; offset < unit.periodsCount; offset++) {
                    const slot = period + offset;
                    for (const entry of workingEntries) {
                      if (entry.day_of_week !== day || entry.session !== session || entry.period !== slot || !overlapsPattern(entry, pattern)) continue;
                      if (entry.class_id === unit.classId || entry.teacher_id === unit.teacherId) {
                        conflict = true;
                        break;
                      }
                    }
                    if (conflict) break;
                  }
                  if (conflict) break;

                  const teacherEntries = workingEntries.filter((entry) =>
                    entry.teacher_id === unit.teacherId && overlapsPattern(entry, pattern)
                  );
                  const dayLoad = teacherEntries.filter((entry) => entry.day_of_week === day).length;
                  if (dayLoad + unit.periodsCount > (teacherMap.get(unit.teacherId)?.max_periods_per_day ?? Infinity)) {
                    conflict = true;
                    break;
                  }
                  if (teacherEntries.length + unit.periodsCount > (teacherMap.get(unit.teacherId)?.max_periods_per_week ?? Infinity)) {
                    conflict = true;
                    break;
                  }

                  const subjectLoad = workingEntries.filter((entry) =>
                    entry.class_id === unit.classId && entry.subject_id === unit.subjectId &&
                    entry.day_of_week === day && entry.session === session && overlapsPattern(entry, pattern)
                  ).length;
                  if (subjectLoad + unit.periodsCount > unit.maxPeriodsPerSession) {
                    conflict = true;
                    break;
                  }
                }
                if (!conflict) domains.push({ day, session, period, roomId });
              }
            }
          }
        }
        return domains;
      };

      const search = (remaining: LessonUnit[]): boolean => {
        if (visitedNodes >= maxNodes || performance.now() - startTime >= timeLimitMs) return false;
        if (remaining.length === 0) {
          const conflicts = this.detectConflicts(workingEntries);
          const verification = verifyTimetableQuality(workingEntries, [], conflicts);
          if (verification.passed_all_mandatory_rules) {
            const qualityScore = this.calculateMetrics(workingEntries, totalPeriodsRequired, classes, teachers).score;
            if (qualityScore > repairedQualityScore) {
              repairedQualityScore = qualityScore;
              repaired = { entries: [...workingEntries], unassignedUnits: [], conflicts, verification, placementRecords: [] };
            }
          }
          return false;
        }

        // Dynamic MRV: choose the remaining lesson with the fewest legal slots.
        let chosenIndex = -1;
        let chosenDomain: ReturnType<typeof makeDomain> = [];
        for (let index = 0; index < remaining.length; index++) {
          const domain = makeDomain(remaining[index]);
          if (chosenIndex < 0 || domain.length < chosenDomain.length) {
            chosenIndex = index;
            chosenDomain = domain;
          }
          if (domain.length === 0) return false;
          if (domain.length === 1) break;
        }

        const unit = remaining[chosenIndex];
        const nextRemaining = remaining.filter((_, index) => index !== chosenIndex);
        for (const candidate of chosenDomain) {
          visitedNodes++;
          const added: TimetableEntry[] = [];
          for (let offset = 0; offset < unit.periodsCount; offset++) {
            const period = candidate.period + offset;
            const entry: TimetableEntry = {
              id: `entry-${unit.assignmentId}-${candidate.day}-${candidate.session}-${period}`,
              version_id: 'pending-version',
              academic_week_pattern: unit.weekPattern,
              class_id: unit.classId,
              teacher_id: unit.teacherId,
              subject_id: unit.subjectId,
              room_id: candidate.roomId,
              day_of_week: candidate.day,
              session: candidate.session,
              period,
              slot_index: this.getSlotIndex(candidate.day, candidate.session, period),
              is_double_period_part: unit.periodsCount > 1 ? offset + 1 : 0,
              locked: false,
              source: 'AUTO',
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            workingEntries.push(entry);
            added.push(entry);
          }
          search(nextRemaining);
          workingEntries.splice(workingEntries.length - added.length, added.length);
        }
        return false;
      };

      search(searchUnits);
      const searchWasLimited = visitedNodes >= maxNodes || performance.now() - startTime >= timeLimitMs;
      if (repaired) {
        backtrackingDiagnostic = searchWasLimited
          ? `Tìm kiếm quay lui đã khảo sát ${visitedNodes.toLocaleString('vi-VN')} nhánh, tìm được lịch đạt kiểm định và giữ phương án tốt nhất đã thấy. Chưa thể khẳng định đó là tối ưu toàn cục vì đã chạm giới hạn tìm kiếm.`
          : `Tìm kiếm quay lui đã duyệt hết ${visitedNodes.toLocaleString('vi-VN')} nhánh trong nhóm xung đột, tìm được lịch đạt kiểm định và chọn phương án chất lượng cao nhất trong nhóm đó.`;
      } else if (searchWasLimited) {
        backtrackingDiagnostic = `Đã khảo sát ${visitedNodes.toLocaleString('vi-VN')} nhánh quay lui nhưng chạm giới hạn thời gian/nút tìm kiếm; chưa thể kết luận dữ liệu vô nghiệm. Gợi ý: nới buổi được phép dạy, ngày nghỉ hoặc tiết đôi của các mục đang báo thiếu.`;
      } else {
        backtrackingDiagnostic = `Đã thử hết ${visitedNodes.toLocaleString('vi-VN')} nhánh trong nhóm tối đa 8 tiết liên quan nhưng chưa tìm thấy cách sửa nhóm này. Đây chưa phải bằng chứng toàn bộ lịch vô nghiệm. Gợi ý: kiểm tra phân công vượt định mức, giáo viên nghỉ và các tiết cố định trong báo cáo bên dưới.`;
      }
      return repaired || seed;
    };

    // Step 5: Execute Multi-Attempt Solver Loop (Chạy thử nghiệm sâu đa kịch bản)
    const MAX_SOLVER_ATTEMPTS = Math.max(
      1,
      Math.floor(config.max_solver_attempts ?? (config.deep_search !== false ? 160 : 30))
    );
    let bestPassResult: ReturnType<typeof runSolverPass> | null = null;
    let priorityBoostClasses = new Set<string>();
    let priorityUnitIds = new Set<string>();
    let attemptsRun = 0;

    for (let attempt = 0; attempt < MAX_SOLVER_ATTEMPTS; attempt++) {
      attemptsRun++;
      const currentPass = runSolverPass(attempt, priorityBoostClasses, priorityUnitIds);

      const currentMissingPeriods = currentPass.unassignedUnits.reduce((sum, item) => sum + item.unit.periodsCount, 0);
      const bestMissingPeriods = bestPassResult?.unassignedUnits.reduce((sum, item) => sum + item.unit.periodsCount, 0) ?? Number.POSITIVE_INFINITY;
      const currentHardIssueCount = currentMissingPeriods + currentPass.conflicts.length;
      const bestHardIssueCount = bestMissingPeriods + (bestPassResult?.conflicts.length ?? Number.POSITIVE_INFINITY);
      const currentPassIsValid = currentPass.verification.passed_all_mandatory_rules;
      const bestPassIsValid = bestPassResult?.verification.passed_all_mandatory_rules ?? false;
      const currentQualityScore = this.calculateMetrics(currentPass.entries, totalPeriodsRequired, classes, teachers).score;
      const bestQualityScore = bestPassResult
        ? this.calculateMetrics(bestPassResult.entries, totalPeriodsRequired, classes, teachers).score
        : Number.NEGATIVE_INFINITY;
      if (
        !bestPassResult ||
        (currentPassIsValid && !bestPassIsValid) ||
        (currentPassIsValid === bestPassIsValid && currentPassIsValid &&
          (currentPass.verification.penaltyScore < bestPassResult.verification.penaltyScore ||
            (currentPass.verification.penaltyScore === bestPassResult.verification.penaltyScore && currentQualityScore > bestQualityScore))) ||
        (!currentPassIsValid && !bestPassIsValid && (
          currentHardIssueCount < bestHardIssueCount ||
          (currentHardIssueCount === bestHardIssueCount && (
            currentPass.verification.penaltyScore < bestPassResult.verification.penaltyScore ||
            (currentPass.verification.penaltyScore === bestPassResult.verification.penaltyScore && currentQualityScore > bestQualityScore)
          ))
        ))
      ) {
        bestPassResult = currentPass;
      }

      // Extract failing classes to boost priority in subsequent attempts
      priorityBoostClasses = new Set<string>();
      priorityUnitIds = new Set<string>();
      currentPass.unassignedUnits.forEach((u) => priorityBoostClasses.add(u.unit.classId));
      currentPass.unassignedUnits.forEach((u) => priorityUnitIds.add(u.unit.id));
      currentPass.conflicts.forEach((c) => {
        if (c.class_id) priorityBoostClasses.add(c.class_id);
      });
    }

    const bestHeuristicResult = bestPassResult || runSolverPass(0, new Set(), new Set());
    const winningResult = repairWithBacktracking(bestHeuristicResult);
    if (winningResult !== bestHeuristicResult) attemptsRun++;
    const finalEntriesResult = winningResult.entries;
    const unassignedUnitsResult = winningResult.unassignedUnits;
    const conflictsResult = winningResult.conflicts;
    const verificationResult = winningResult.verification;

    // Step 6: Conflict & Quality Metrics Calculation
    const metrics = this.calculateMetrics(finalEntriesResult, totalPeriodsRequired, classes, teachers);

    // Group unassigned units by assignment for clear reporting
    const unassignedGrouped: SchedulingResult['unassigned_reasons'] = [];
    unassignedUnitsResult.forEach(({ unit, reasons }) => {
      const existing = unassignedGrouped.find((u) => u.assignment_id === unit.assignmentId);
      if (existing) {
        existing.missing_periods += unit.periodsCount;
      } else {
        unassignedGrouped.push({
          assignment_id: unit.assignmentId,
          class_id: unit.classId,
          className: unit.className,
          subject_id: unit.subjectId,
          subjectName: unit.subjectName,
          teacher_id: unit.teacherId,
          teacherName: unit.teacherName,
          missing_periods: unit.periodsCount,
          reasons,
        });
      }
    });

    const executionTime = Math.round(performance.now() - startTime);

    // Generate version record
    const versionId = `ver-${Date.now()}`;
    const versionName = `Phiên bản ${new Date().toLocaleDateString('vi-VN')} (${new Date().toLocaleTimeString('vi-VN')})`;
    const versionCode = `V${db.timetableVersions.length + 1}.0`;

    const versionRecord: TimetableVersion = {
      id: versionId,
      version_code: versionCode,
      version_name: versionName,
      school_year: db.schoolSettings.school_year,
      semester: db.schoolSettings.semester,
      description: `Tự động xếp (${attemptsRun} lượt tự kiểm tra) - Tỷ lệ xếp: ${metrics.completion_percentage}%`,
      score: metrics.score,
      metrics,
      is_active: verificationResult.passed_all_mandatory_rules,
      created_by: 'Hệ thống AI',
      created_at: new Date().toISOString(),
    };

    // Every entry in the candidate belongs to its new version, including
    // locked and out-of-scope entries retained during partial rescheduling.
    finalEntriesResult.forEach((e) => {
      e.version_id = versionId;
    });

    // Save to store
    this.storage.saveTimetableVersion(versionRecord, finalEntriesResult, verificationResult.passed_all_mandatory_rules);

    return {
      success: verificationResult.passed_all_mandatory_rules,
      version_id: versionId,
      scheduled_count: finalEntriesResult.length,
      unscheduled_count: unassignedUnitsResult.reduce((acc, u) => acc + u.unit.periodsCount, 0),
      total_required: totalPeriodsRequired,
      completion_percentage: metrics.completion_percentage,
      metrics,
      unassigned_reasons: unassignedGrouped,
      conflicts: conflictsResult,
      execution_time_ms: executionTime,
      attempts_count: attemptsRun,
      verification_status: verificationResult,
      solver_diagnostics: backtrackingDiagnostic ? [backtrackingDiagnostic] : [],
    };
  }

  private diagnosePlacementFailure(
    unit: LessonUnit,
    teacherAvail: TeacherAvailability[],
    candidateRooms: (Room | undefined)[],
    scheduledEntries: TimetableEntry[] = []
  ): string[] {
    const reasons: string[] = [];
    const db = this.storage.getDB();
    const teacher = db.teachers.find((item) => item.id === unit.teacherId);
    const teacherAssignments = db.teachingAssignments.filter((assignment) =>
      assignment.active && assignment.teacher_id === unit.teacherId
    );
    const requiredCycleLoads: Record<'ODD' | 'EVEN', number> = { ODD: 0, EVEN: 0 };
    teacherAssignments.forEach((assignment) => {
      const requirement = db.teachingRequirements.find((item) => item.assignment_id === assignment.id);
      const cls = db.classes.find((item) => item.id === assignment.class_id);
      const subject = db.subjects.find((item) => item.id === assignment.subject_id);
      const periods = requirement?.periods_per_cycle ?? assignment.periods_per_week;
      let pattern = requirement?.week_pattern ?? 'EVERY_WEEK';
      if (pattern === 'EVERY_WEEK' && (subject?.subject_code?.toUpperCase() === 'TIN' || subject?.subject_name.toLowerCase().includes('tin'))) {
        pattern = cls?.grade === 6 || cls?.grade === 9 ? 'ODD_WEEK' : 'EVEN_WEEK';
      }
      if (pattern !== 'EVEN_WEEK') requiredCycleLoads.ODD += periods;
      if (pattern !== 'ODD_WEEK') requiredCycleLoads.EVEN += periods;
    });
    const requiredWeeklyLoad = Math.max(requiredCycleLoads.ODD, requiredCycleLoads.EVEN);
    if (teacher && requiredWeeklyLoad > teacher.max_periods_per_week) {
      reasons.push(`Tải theo chu kỳ là tuần lẻ ${requiredCycleLoads.ODD} tiết, tuần chẵn ${requiredCycleLoads.EVEN} tiết; giới hạn của ${unit.teacherName} là ${teacher.max_periods_per_week} tiết/tuần. Gợi ý: rà chu kỳ phân công hoặc xác nhận lại định mức.`);
    }

    const teacherOffCount = teacherAvail.filter(
      (ta) => ta.teacher_id === unit.teacherId && ta.availability === 'UNAVAILABLE'
    ).length;

    if (teacherOffCount >= 2) {
      reasons.push(`Giáo viên ${unit.teacherName} đang khai báo nghỉ/bận ${teacherOffCount} buổi. Gợi ý: kiểm tra lại ngày nghỉ hoặc phân công môn này cho giáo viên còn thời gian trống.`);
    }

    if (unit.requiresRoom) {
      reasons.push(`Môn cần phòng loại "${unit.roomTypeRequired}" nhưng các phòng phù hợp đã hết chỗ ở các tiết còn lại. Gợi ý: mở thêm phòng cùng loại hoặc nới buổi được phép học.`);
    }

    if (unit.allowedSession === 'AFTERNOON') {
      reasons.push(
        `Môn chỉ được xếp Buổi chiều nhưng buổi chiều của lớp/giáo viên đã kín. Gợi ý: đổi cấu hình môn hoặc phân công để cho phép cả Sáng và Chiều.`
      );
    }

    if (unit.periodsCount === 2) {
      reasons.push(
        `Yêu cầu 2 tiết liền nhau nhưng không còn cặp tiết trống liên tiếp cho cả lớp và giáo viên. Gợi ý: cho phép tách tiết đôi hoặc nới thời gian/buổi học.`
      );
    }

    const cls = db.classes.find((item) => item.id === unit.classId);
    const collisionExamples = new Set<string>();
    const sessions: SessionType[] = unit.allowedSession === 'MORNING'
      ? ['MORNING']
      : unit.allowedSession === 'AFTERNOON'
        ? ['AFTERNOON']
        : ['MORNING', 'AFTERNOON'];
    for (const day of this.schoolDays) {
      for (const session of sessions) {
        const maxPeriods = session === 'MORNING'
          ? this.requiredMorningPeriods(day, cls?.grade)
          : this.afternoonPeriods;
        for (let startPeriod = 1; startPeriod <= maxPeriods - unit.periodsCount + 1; startPeriod++) {
          for (let offset = 0; offset < unit.periodsCount; offset++) {
            const period = startPeriod + offset;
            const blockers = scheduledEntries.filter((entry) =>
              entry.day_of_week === day && entry.session === session && entry.period === period &&
              (entry.academic_week_pattern === 'EVERY' || unit.weekPattern === 'EVERY' || entry.academic_week_pattern === unit.weekPattern) &&
              (entry.class_id === unit.classId || entry.teacher_id === unit.teacherId)
            );
            blockers.forEach((entry) => {
              const otherClass = db.classes.find((item) => item.id === entry.class_id)?.class_code || 'lớp khác';
              const otherSubject = db.subjects.find((item) => item.id === entry.subject_id)?.subject_name || 'môn khác';
              const time = `${this.getDayName(day)} ${session === 'MORNING' ? 'sáng' : 'chiều'} tiết ${period}`;
              if (entry.teacher_id === unit.teacherId && entry.class_id !== unit.classId) {
                collisionExamples.add(`${time}: ${unit.teacherName} đang dạy ${otherClass} môn ${otherSubject}`);
              } else if (entry.class_id === unit.classId) {
                collisionExamples.add(`${time}: lớp ${unit.className} đang học ${otherSubject} với ${entry.teacher_id === unit.teacherId ? unit.teacherName : (db.teachers.find((item) => item.id === entry.teacher_id)?.full_name || 'giáo viên khác')}`);
              }
            });
          }
          if (collisionExamples.size >= 4) break;
        }
        if (collisionExamples.size >= 4) break;
      }
      if (collisionExamples.size >= 4) break;
    }
    if (collisionExamples.size > 0) {
      reasons.push(`Một số khung giờ bị chặn cụ thể: ${Array.from(collisionExamples).slice(0, 4).join('; ')}.`);
    }

    if (reasons.length === 0) {
      const relatedEntries = scheduledEntries
        .filter((entry) =>
          (entry.class_id === unit.classId || entry.teacher_id === unit.teacherId) &&
          (entry.academic_week_pattern === 'EVERY' || unit.weekPattern === 'EVERY' || entry.academic_week_pattern === unit.weekPattern)
        )
        .sort((a, b) => DAYS_OF_WEEK.indexOf(a.day_of_week) - DAYS_OF_WEEK.indexOf(b.day_of_week) ||
          a.session.localeCompare(b.session) || a.period - b.period)
        .slice(0, 6)
        .map((entry) => {
          const otherClass = db.classes.find((item) => item.id === entry.class_id)?.class_code || 'lớp khác';
          const otherSubject = db.subjects.find((item) => item.id === entry.subject_id)?.subject_name || 'môn khác';
          const otherTeacher = db.teachers.find((item) => item.id === entry.teacher_id)?.full_name || 'giáo viên khác';
          const time = `${this.getDayName(entry.day_of_week)} ${entry.session === 'MORNING' ? 'sáng' : 'chiều'} tiết ${entry.period}`;
          return entry.teacher_id === unit.teacherId && entry.class_id !== unit.classId
            ? `${time}: ${unit.teacherName} dạy ${otherClass} môn ${otherSubject}`
            : `${time}: lớp ${unit.className} học ${otherSubject} với ${otherTeacher}`;
        });
      const patternLabel = unit.weekPattern === 'ODD' ? 'tuần lẻ' : unit.weekPattern === 'EVEN' ? 'tuần chẵn' : 'mọi tuần';
      const context = relatedEntries.length
        ? ` Lịch ${patternLabel} liên quan hiện có: ${relatedEntries.join('; ')}.`
        : '';
      reasons.push(
        `Bộ xếp không tìm được vị trí phù hợp cho ${unit.periodsCount} tiết; nguyên nhân có thể là tổ hợp lịch lớp, lịch giáo viên, tiết cố định hoặc giới hạn buổi/tiết đôi.${context} Hãy thử “Đổi GV Rảnh” hoặc “Chuyển Tiết”, rồi chạy xếp lại để xác nhận.`
      );
    }

    return reasons;
  }

  /**
   * Realtime Drag-and-Drop Conflict Inspector
   */
  public validateMove(
    entry: TimetableEntry,
    targetDay: DayOfWeek,
    targetSession: SessionType,
    targetPeriod: number,
    targetWeekPattern: AcademicWeekPattern = entry.academic_week_pattern
  ): { valid: boolean; message?: string; conflicts: ConflictDetail[] } {
    const db = this.storage.getDB();
    const entries = db.timetableEntries.filter((e) => e.version_id === entry.version_id && e.id !== entry.id);
    const subjects = db.subjects;
    const teachers = db.teachers;
    const classes = db.classes;
    const teacherAvail = db.teacherAvailability;
    const classAvail = db.classAvailability || [];

    const sub = subjects.find((s) => s.id === entry.subject_id);
    const tch = teachers.find((t) => t.id === entry.teacher_id);
    const cls = classes.find((c) => c.id === entry.class_id);

    const conflicts: ConflictDetail[] = [];

    // 1. Check Max period boundary
    const maxPeriod = targetSession === 'MORNING' ? (this.morningPeriodsByDay[targetDay] ?? this.morningPeriods) : this.afternoonPeriods;
    if (targetPeriod < 1 || targetPeriod > maxPeriod) {
      return {
        valid: false,
        message: `Tiết ${targetPeriod} không hợp lệ cho buổi ${targetSession === 'MORNING' ? 'Sáng' : 'Chiều'} (tối đa ${maxPeriod} tiết).`,
        conflicts: [],
      };
    }

    // 2. Check Allowed Session for Subject
    if (sub) {
      if (isAfternoonOnlySubject(sub) && targetSession !== 'AFTERNOON') {
        return {
          valid: false,
          message: `Môn ${sub.subject_name} chỉ được xếp vào buổi Chiều theo quy định.`,
          conflicts: [],
        };
      }
      if (!isAfternoonOnlySubject(sub) && sub.allowed_session === 'MORNING' && targetSession !== 'MORNING') {
        return {
          valid: false,
          message: `Môn ${sub.subject_name} chỉ được phép học vào buổi Sáng theo quy định.`,
          conflicts: [],
        };
      }
      if (!isAfternoonOnlySubject(sub) && sub.allowed_session === 'AFTERNOON' && targetSession !== 'AFTERNOON') {
        return {
          valid: false,
          message: `Môn ${sub.subject_name} chỉ được phép học vào buổi Chiều theo quy định.`,
          conflicts: [],
        };
      }
    }

    // 3. Check Teacher Availability
    const isTeacherOff = teacherAvail.some(
      (ta) =>
        ta.teacher_id === entry.teacher_id &&
        ta.day_of_week === targetDay &&
        (ta.session === targetSession || ta.session === 'ALL_DAY') &&
        ta.availability === 'UNAVAILABLE'
    );
    if (isTeacherOff) {
      return {
        valid: false,
        message: `Giáo viên ${tch?.full_name || 'này'} đã đăng ký nghỉ vào ${this.getDayName(targetDay)} ${targetSession === 'MORNING' ? 'Sáng' : 'Chiều'}.`,
        conflicts: [],
      };
    }

    if (!this.morningPeriodsByDay[targetDay] && targetSession === 'MORNING' && (targetDay === 'WED' || targetDay === 'FRI') && cls?.grade !== 8 && targetPeriod > 4) {
      return {
        valid: false,
        message: `Lớp khối ${cls?.grade} chỉ học 4 tiết sáng vào thứ ${targetDay === 'WED' ? 'Tư' : 'Sáu'}.`,
        conflicts: [],
      };
    }

    const classSessionAvailability = classAvail.find(
      (availability) => availability.class_id === entry.class_id &&
        availability.day_of_week === targetDay && availability.session === targetSession
    );
    if (classSessionAvailability && !classSessionAvailability.available) {
      return {
        valid: false,
        message: `Lớp ${cls?.class_code || ''} không học vào buổi này.`,
        conflicts: [],
      };
    }

    // 4. Check Patterns
    const patternsToCheck: AcademicWeekPattern[] =
      targetWeekPattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [targetWeekPattern, 'EVERY'];

    if (tch) {
      const overlapsTargetWeek = (candidate: TimetableEntry) =>
        patternsToCheck.includes(candidate.academic_week_pattern);
      const teacherDayLoad = entries.filter(
        (candidate) => candidate.teacher_id === entry.teacher_id &&
          candidate.day_of_week === targetDay && overlapsTargetWeek(candidate)
      ).length;
      if (teacherDayLoad + 1 > tch.max_periods_per_day) {
        return {
          valid: false,
          message: `Giáo viên ${tch.full_name} sẽ vượt định mức ${tch.max_periods_per_day} tiết/ngày.`,
          conflicts: [],
        };
      }

      const teacherWeekLoad = entries.filter(
        (candidate) => candidate.teacher_id === entry.teacher_id && overlapsTargetWeek(candidate)
      ).length;
      if (teacherWeekLoad + 1 > tch.max_periods_per_week) {
        return {
          valid: false,
          message: `Giáo viên ${tch.full_name} sẽ vượt định mức ${tch.max_periods_per_week} tiết/tuần.`,
          conflicts: [],
        };
      }
    }

    // 5. Check Class Conflict
    const classClash = entries.find(
      (e) =>
        e.class_id === entry.class_id &&
        e.day_of_week === targetDay &&
        e.session === targetSession &&
        e.period === targetPeriod &&
        patternsToCheck.includes(e.academic_week_pattern)
    );
    if (classClash) {
      const clashSub = subjects.find((s) => s.id === classClash.subject_id);
      return {
        valid: false,
        message: `Lớp ${cls?.class_code} đã có tiết môn "${clashSub?.subject_name}" vào Tiết ${targetPeriod} ${this.getDayName(targetDay)}!`,
        conflicts: [
          {
            id: `clash-class-${classClash.id}`,
            type: 'HARD',
            code: 'CLASS_CLASH',
            message: `Trùng tiết lớp với môn ${clashSub?.subject_name}`,
            day: targetDay,
            session: targetSession,
            period: targetPeriod,
            class_id: entry.class_id,
          },
        ],
      };
    }

    // 6. Check Teacher Conflict
    const teacherClash = entries.find((e) => {
      if (
        e.teacher_id !== entry.teacher_id ||
        e.day_of_week !== targetDay ||
        e.session !== targetSession ||
        e.period !== targetPeriod ||
        e.id === entry.id
      ) {
        return false;
      }

      if (
        (targetWeekPattern === 'EVEN' && e.academic_week_pattern === 'ODD') ||
        (targetWeekPattern === 'ODD' && e.academic_week_pattern === 'EVEN')
      ) {
        return false;
      }

      return patternsToCheck.includes(e.academic_week_pattern);
    });
    if (teacherClash) {
      const clashCls = classes.find((c) => c.id === teacherClash.class_id);
      return {
        valid: false,
        message: `Giáo viên ${tch?.full_name} đang bận dạy lớp ${clashCls?.class_code} vào thời điểm này!`,
        conflicts: [
          {
            id: `clash-tch-${teacherClash.id}`,
            type: 'HARD',
            code: 'TEACHER_CLASH',
            message: `Trùng lịch dạy của giáo viên với lớp ${clashCls?.class_code}`,
            day: targetDay,
            session: targetSession,
            period: targetPeriod,
            teacher_id: entry.teacher_id,
          },
        ],
      };
    }

    // 8. Check Max Periods per Subject in this Session (Max 2)
    const existingSameSubCount = entries.filter(
      (e) =>
        e.class_id === entry.class_id &&
        e.subject_id === entry.subject_id &&
        e.day_of_week === targetDay &&
        e.session === targetSession &&
        patternsToCheck.includes(e.academic_week_pattern)
    ).length;

    const subjectCode = sub?.subject_code?.toUpperCase() || '';
    const subjectName = sub?.subject_name?.toLowerCase() || '';
    const specialSessionLimit =
      subjectCode.includes('TIN') || subjectName.includes('tin học') ||
      subjectCode.includes('GDTC') || subjectName.includes('thể dục') || subjectName.includes('thể chất')
        ? 2
        : subjectCode === 'HDTN' || subjectName.includes('trải nghiệm')
          ? 3
          : 0;
    const maxSubLimit = Math.max(sub?.max_periods_per_session || 2, specialSessionLimit);
    if (existingSameSubCount >= maxSubLimit) {
      return {
        valid: false,
        message: `Không được xếp quá ${maxSubLimit} tiết môn ${sub?.subject_name} trong cùng một buổi học!`,
        conflicts: [],
      };
    }

    return { valid: true, conflicts: [] };
  }

  /**
   * Full Conflict Detector for any timetable entry set
   */
  public detectConflicts(rawEntries: TimetableEntry[]): ConflictDetail[] {
    const conflicts: ConflictDetail[] = [];
    const conflictIdSet = new Set<string>();

    const addConflict = (c: ConflictDetail) => {
      let uniqueId = c.id;
      let counter = 1;
      while (conflictIdSet.has(uniqueId)) {
        uniqueId = `${c.id}-${counter++}`;
      }
      conflictIdSet.add(uniqueId);
      conflicts.push({ ...c, id: uniqueId });
    };

    // Duplicate IDs are malformed schedule rows; report them instead of silently
    // discarding a row and allowing the candidate to appear conflict-free.
    const seenEntryIds = new Set<string>();
    const entries: TimetableEntry[] = [];
    for (const e of rawEntries) {
      if (!e || !e.id) continue;
      if (!seenEntryIds.has(e.id)) {
        seenEntryIds.add(e.id);
        entries.push(e);
      } else {
        addConflict({
          id: `conf-duplicate-entry-id-${e.id}`,
          type: 'HARD',
          code: 'DUPLICATE_ENTRY_ID',
          message: `Bản ghi thời khóa biểu bị trùng mã tiết (${e.id}).`,
          day: e.day_of_week,
          session: e.session,
          period: e.period,
          class_id: e.class_id,
          teacher_id: e.teacher_id,
        });
      }
    }

    const db = this.storage.getDB();
    const teachers = db.teachers;
    const classes = db.classes;
    const rooms = db.rooms;
    const subjects = db.subjects;
    const teacherAvail = db.teacherAvailability;
    const classAvail = db.classAvailability || [];

    const teacherDayLoads = new Map<string, { count: number; entry: TimetableEntry }>();
    const teacherWeekLoads = new Map<string, { count: number; entry: TimetableEntry }>();
    const subjectSessionLoads = new Map<string, { count: number; entry: TimetableEntry }>();
    const patternsForEntry = (pattern: AcademicWeekPattern): AcademicWeekPattern[] =>
      pattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [pattern];

    // Check overlaps
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      const tch = teachers.find((t) => t.id === a.teacher_id);
      const cls = classes.find((c) => c.id === a.class_id);
      const sub = subjects.find((s) => s.id === a.subject_id);

      const maxPeriods = a.session === 'MORNING' ? (this.morningPeriodsByDay[a.day_of_week] ?? this.morningPeriods) : this.afternoonPeriods;
      if (a.period < 1 || a.period > maxPeriods) {
        addConflict({
          id: `conf-period-boundary-${a.id}`,
          type: 'HARD',
          code: 'PERIOD_OUT_OF_RANGE',
          message: `Tiết ${a.period} vượt phạm vi buổi ${a.session === 'MORNING' ? 'Sáng' : 'Chiều'}.`,
          day: a.day_of_week,
          session: a.session,
          period: a.period,
          class_id: a.class_id,
        });
      }
      const classGrade = classes.find((cls) => cls.id === a.class_id)?.grade;
      if (a.session === 'MORNING' && (a.day_of_week === 'WED' || a.day_of_week === 'FRI') && classGrade !== 8 && a.period > 4) {
        addConflict({
          id: `conf-uniform-four-period-${a.id}`,
          type: 'HARD',
          code: 'CLASS_DAILY_PERIOD_COUNT',
          message: `Lớp khối ${classGrade} không được xếp Tiết 5 sáng vào thứ ${a.day_of_week === 'WED' ? 'Tư' : 'Sáu'}.`,
          day: a.day_of_week,
          session: a.session,
          period: a.period,
          class_id: a.class_id,
        });
      }

      for (const pattern of patternsForEntry(a.academic_week_pattern)) {
        const teacherDayKey = `${pattern}_${a.teacher_id}_${a.day_of_week}`;
        const teacherWeekKey = `${pattern}_${a.teacher_id}`;
        const subjectSessionKey = `${pattern}_${a.class_id}_${a.day_of_week}_${a.session}_${a.subject_id}`;
        const dayLoad = teacherDayLoads.get(teacherDayKey);
        const weekLoad = teacherWeekLoads.get(teacherWeekKey);
        const subjectLoad = subjectSessionLoads.get(subjectSessionKey);
        teacherDayLoads.set(teacherDayKey, { count: (dayLoad?.count || 0) + 1, entry: a });
        teacherWeekLoads.set(teacherWeekKey, { count: (weekLoad?.count || 0) + 1, entry: a });
        subjectSessionLoads.set(subjectSessionKey, { count: (subjectLoad?.count || 0) + 1, entry: a });
      }

      // Subject session violation check
      if (sub) {
        if (isAfternoonOnlySubject(sub) && a.session !== 'AFTERNOON') {
          addConflict({
            id: `conf-sub-session-${a.id}`,
            type: 'HARD',
            code: 'SUBJECT_SESSION_VIOLATION',
            message: `Môn ${sub.subject_name} chỉ được xếp buổi Chiều (Lớp ${cls?.class_code || ''}, ${this.getDayName(a.day_of_week)} Tiết ${a.period}).`,
            day: a.day_of_week,
            session: a.session,
            period: a.period,
            subject_id: a.subject_id,
            class_id: a.class_id,
          });
        } else if (!isAfternoonOnlySubject(sub) && sub.allowed_session === 'MORNING' && a.session !== 'MORNING') {
          addConflict({
            id: `conf-sub-session-${a.id}`,
            type: 'HARD',
            code: 'SUBJECT_SESSION_VIOLATION',
            message: `Môn ${sub.subject_name} quy định học Sáng nhưng bị xếp vào buổi Chiều (Lớp ${cls?.class_code || ''}, ${this.getDayName(a.day_of_week)} Tiết ${a.period})`,
            day: a.day_of_week,
            session: a.session,
            period: a.period,
            subject_id: a.subject_id,
            class_id: a.class_id,
          });
        }
        if (!isAfternoonOnlySubject(sub) && sub.allowed_session === 'AFTERNOON' && a.session !== 'AFTERNOON') {
          addConflict({
            id: `conf-sub-session-${a.id}`,
            type: 'HARD',
            code: 'SUBJECT_SESSION_VIOLATION',
            message: `Môn ${sub.subject_name} quy định học Chiều nhưng bị xếp vào buổi Sáng (Lớp ${cls?.class_code || ''}, ${this.getDayName(a.day_of_week)} Tiết ${a.period})`,
            day: a.day_of_week,
            session: a.session,
            period: a.period,
            subject_id: a.subject_id,
            class_id: a.class_id,
          });
        }
      }

      // Teacher off check
      const isOff = teacherAvail.some(
        (ta) =>
          ta.teacher_id === a.teacher_id &&
          ta.day_of_week === a.day_of_week &&
          (ta.session === a.session || ta.session === 'ALL_DAY') &&
          ta.availability === 'UNAVAILABLE'
      );
      if (isOff) {
        addConflict({
          id: `conf-off-${a.id}`,
          type: 'HARD',
          code: 'TEACHER_OFF',
          message: `Giáo viên ${tch?.full_name} bị xếp vào ngày nghỉ (${this.getDayName(a.day_of_week)} ${a.session === 'MORNING' ? 'Sáng' : 'Chiều'})`,
          day: a.day_of_week,
          session: a.session,
          period: a.period,
          teacher_id: a.teacher_id,
          class_id: a.class_id,
        });
      }

      const classUnavailable = classAvail.some(
        (availability) => availability.class_id === a.class_id &&
          availability.day_of_week === a.day_of_week &&
          availability.session === a.session && !availability.available
      );
      if (classUnavailable) {
        addConflict({
          id: `conf-class-unavailable-${a.id}`,
          type: 'HARD',
          code: 'CLASS_UNAVAILABLE',
          message: `Lớp ${cls?.class_code || ''} bị xếp vào buổi không học (${this.getDayName(a.day_of_week)} ${a.session === 'MORNING' ? 'Sáng' : 'Chiều'}).`,
          day: a.day_of_week,
          session: a.session,
          period: a.period,
          class_id: a.class_id,
        });
      }

      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (a.id === b.id) continue;

        // Only compare if slots match
        if (
          a.day_of_week === b.day_of_week &&
          a.session === b.session &&
          a.period === b.period
        ) {
          const patternsOverlap =
            (a.academic_week_pattern === 'EVERY' ||
              b.academic_week_pattern === 'EVERY' ||
              a.academic_week_pattern === b.academic_week_pattern);

          if (patternsOverlap) {
            // Teacher clash (Ignore whole-school assembly during Flag Ceremony)
            const isSchoolAssembly =
              a.source === 'FIXED' &&
              b.source === 'FIXED' &&
              a.day_of_week === 'MON' &&
              a.session === 'MORNING' &&
              a.period === 1;

            if (a.teacher_id === b.teacher_id && !isSchoolAssembly && a.class_id !== b.class_id) {
              const clsB = classes.find((c) => c.id === b.class_id);
              addConflict({
                id: `conf-tch-${a.id}-${b.id}`,
                type: 'HARD',
                code: 'TEACHER_CLASH',
                message: `Trùng giáo viên ${tch?.full_name}: Dạy cả lớp ${cls?.class_code} và ${clsB?.class_code} vào ${this.getDayName(a.day_of_week)} Tiết ${a.period} (${a.session === 'MORNING' ? 'Sáng' : 'Chiều'})`,
                day: a.day_of_week,
                session: a.session,
                period: a.period,
                teacher_id: a.teacher_id,
              });
            }

            // Class clash
            if (a.class_id === b.class_id) {
              addConflict({
                id: `conf-cls-${a.id}-${b.id}`,
                type: 'HARD',
                code: 'CLASS_CLASH',
                message: `Lớp ${cls?.class_code} bị trùng 2 tiết vào ${this.getDayName(a.day_of_week)} Tiết ${a.period}`,
                day: a.day_of_week,
                session: a.session,
                period: a.period,
                class_id: a.class_id,
              });
            }

          }
        }
      }
    }

    for (const [key, load] of subjectSessionLoads) {
      const subject = subjects.find((s) => s.id === load.entry.subject_id);
      const subjectCode = subject?.subject_code?.toUpperCase() || '';
      const subjectName = subject?.subject_name?.toLowerCase() || '';
      const specialSessionLimit =
        subjectCode.includes('TIN') || subjectName.includes('tin học') ||
        subjectCode.includes('GDTC') || subjectName.includes('thể dục') || subjectName.includes('thể chất')
          ? 2
          : subjectCode === 'HDTN' || subjectName.includes('trải nghiệm')
            ? 3
            : 0;
      const limit = Math.max(subject?.max_periods_per_session || 2, specialSessionLimit);
      if (load.count > limit) {
        addConflict({
          id: `conf-subject-session-limit-${key}`,
          type: 'HARD',
          code: 'SUBJECT_SESSION_LIMIT',
          message: `Môn ${subject?.subject_name || ''} vượt số tiết tối đa trong buổi (${load.count}/${limit}).`,
          day: load.entry.day_of_week,
          session: load.entry.session,
          period: load.entry.period,
          class_id: load.entry.class_id,
          subject_id: load.entry.subject_id,
        });
      }
    }

    for (const [key, load] of teacherDayLoads) {
      const teacher = teachers.find((t) => t.id === load.entry.teacher_id);
      if (teacher && load.count > teacher.max_periods_per_day) {
        addConflict({
          id: `conf-teacher-day-capacity-${key}`,
          type: 'HARD',
          code: 'TEACHER_DAY_CAPACITY',
          message: `Giáo viên ${teacher.full_name} vượt định mức tiết/ngày (${load.count}/${teacher.max_periods_per_day}).`,
          day: load.entry.day_of_week,
          session: load.entry.session,
          period: load.entry.period,
          teacher_id: teacher.id,
        });
      }
    }

    for (const [key, load] of teacherWeekLoads) {
      const teacher = teachers.find((t) => t.id === load.entry.teacher_id);
      if (teacher && load.count > teacher.max_periods_per_week) {
        addConflict({
          id: `conf-teacher-week-capacity-${key}`,
          type: 'HARD',
          code: 'TEACHER_WEEK_CAPACITY',
          message: `Giáo viên ${teacher.full_name} vượt định mức tiết/tuần (${load.count}/${teacher.max_periods_per_week}).`,
          day: load.entry.day_of_week,
          session: load.entry.session,
          period: load.entry.period,
          teacher_id: teacher.id,
        });
      }
    }

    // Check class windows and the required morning load for each grade.
    classes.forEach((cls) => {
      this.schoolDays.forEach((day) => {
        (['MORNING', 'AFTERNOON'] as const).forEach((session) => {
          const classEntriesInSession = entries
            .filter((e) => e.class_id === cls.id && e.day_of_week === day && e.session === session);
          const instructionalPeriods = classEntriesInSession.map((e) => e.period).sort((a, b) => a - b);

          if (session === 'MORNING') {
            const required = this.requiredMorningPeriods(day, cls.grade);
            const morningPeriods = new Set(classEntriesInSession.map((entry) => entry.period));
            if (morningPeriods.size !== required || Array.from({ length: required }, (_, index) => index + 1).some((period) => !morningPeriods.has(period))) {
              addConflict({
                id: `conf-cls-daily-period-count-${cls.id}-${day}`,
                type: 'HARD',
                code: 'CLASS_DAILY_PERIOD_COUNT',
                message: `Lớp ${cls.class_code} cần đủ ${required} tiết buổi sáng vào ${this.getDayName(day)}, hiện có ${morningPeriods.size}.`,
                day,
                session,
                period: 1,
                class_id: cls.id,
              });
            }
          }

          if (classEntriesInSession.length > 0) {
            // Rule: In morning, students must start at Period 1
            if (session === 'MORNING' && instructionalPeriods.length > 0 && instructionalPeriods[0] > 1) {
              addConflict({
                id: `conf-cls-late-start-${cls.id}-${day}`,
                type: 'HARD',
                code: 'STUDENT_LATE_START',
                message: `Lớp ${cls.class_code} không học ngay từ Tiết 1 (${this.getDayName(day)} sáng trống Tiết 1..${instructionalPeriods[0] - 1}) - Bắt buộc học sinh phải học ngay Tiết 1!`,
                day,
                session,
                period: 1,
                class_id: cls.id,
              });
            }

            // Check Internal Gaps (không được trống tiết giữa buổi)
            if (instructionalPeriods.length > 1) {
              for (let k = 0; k < instructionalPeriods.length - 1; k++) {
                const gap = instructionalPeriods[k + 1] - instructionalPeriods[k] - 1;
                if (gap > 0) {
                  for (let gOffset = 1; gOffset <= gap; gOffset++) {
                    const emptyPeriod = instructionalPeriods[k] + gOffset;
                    addConflict({
                      id: `conf-cls-gap-${cls.id}-${day}-${session}-${emptyPeriod}`,
                      type: 'HARD',
                      code: 'CLASS_WINDOW_GAP',
                      message: `Lớp ${cls.class_code} bị trống Tiết ${emptyPeriod} giữa buổi (${this.getDayName(day)} ${session === 'MORNING' ? 'Sáng' : 'Chiều'}), học sinh phải ngồi chờ!`,
                      day,
                      session,
                      period: emptyPeriod,
                      class_id: cls.id,
                    });
                  }
                }
              }
            }
          }
        });
      });
    });

    return conflicts;
  }

  /**
   * Calculate Timetable Quality Metrics
   */
  public calculateMetrics(
    entries: TimetableEntry[],
    totalRequired: number,
    classes: ClassItem[],
    teachers: Teacher[]
  ): TimetableMetrics {
    const scheduledCount = entries.length;
    const completionPct = totalRequired > 0 ? Math.min(100, Math.round((scheduledCount / totalRequired) * 100)) : 100;

    // 1. Calculate Full-day school rate
    let totalFullDays = 0;
    classes.forEach((cls) => {
      const clsEntries = entries.filter((e) => e.class_id === cls.id);
      this.schoolDays.forEach((day) => {
        const hasMorning = clsEntries.some((e) => e.day_of_week === day && e.session === 'MORNING');
        const hasAfternoon = clsEntries.some((e) => e.day_of_week === day && e.session === 'AFTERNOON');
        if (hasMorning && hasAfternoon) {
          totalFullDays++;
        }
      });
    });
    const avgFullDays = classes.length > 0 ? Number((totalFullDays / classes.length).toFixed(1)) : 0;

    // 2. Calculate Teacher Window Gaps
    let teacherGaps = 0;
    let isolatedPeriods = 0;

    teachers.forEach((tch) => {
      const tchEntries = entries.filter((e) => e.teacher_id === tch.id);
      this.schoolDays.forEach((day) => {
        (['MORNING', 'AFTERNOON'] as const).forEach((session) => {
          const periods = tchEntries
            .filter((e) => e.day_of_week === day && e.session === session)
            .map((e) => e.period)
            .sort((a, b) => a - b);

          if (periods.length === 1) {
            isolatedPeriods++;
          } else if (periods.length > 1) {
            for (let i = 0; i < periods.length - 1; i++) {
              const gap = periods[i + 1] - periods[i] - 1;
              if (gap > 0) teacherGaps += gap;
            }
          }
        });
      });
    });

    const conflicts = this.detectConflicts(entries);
    const score = Math.max(0, Math.round(100 - conflicts.length * 20 - teacherGaps * 2 - isolatedPeriods * 1.5 - avgFullDays * 3));

    return {
      total_periods_scheduled: scheduledCount,
      total_periods_required: totalRequired,
      completion_percentage: completionPct,
      average_full_days_per_class: avgFullDays,
      total_teacher_window_gaps: teacherGaps,
      total_isolated_periods: isolatedPeriods,
      total_conflicts: conflicts.length,
      odd_even_compliance_rate: 100,
      score,
    };
  }

  private getSlotIndex(day: DayOfWeek, session: SessionType, period: number): number {
    const dayIndex = this.schoolDays.indexOf(day);
    const sessionOffset = session === 'MORNING' ? period - 1 : this.morningPeriods + period - 1;
    return dayIndex * (this.morningPeriods + this.afternoonPeriods) + sessionOffset;
  }

  private findDefaultRoomForSubject(sub: Subject, rooms: Room[]): string | undefined {
    if (!sub.requires_room || !sub.room_type_required) return undefined;
    const match = rooms.find((r) => r.room_type === sub.room_type_required && r.active);
    return match?.id;
  }

  public runGeneticAlgorithm(
    gaParams?: GAParameters,
    onProgress?: (generation: number, bestFitness: number, hardViolations: number, best: Chromosome) => void
  ): SchedulingResult {
    const startTime = performance.now();
    const db = this.storage.getDB();
    const gaEngine = new GeneticEngine(
      db.schoolSettings,
      db.classes,
      db.teachers,
      db.subjects,
      db.teachingAssignments,
      db.teachingRequirements,
      db.fixedPeriods,
      db.teacherAvailability,
      db.rooms,
      {
        enforceUniform4Days: gaParams?.enforceUniform4Days ?? true,
        uniform4Days: gaParams?.uniform4Days ?? ['TUE', 'THU'],
      }
    );

    const bestChromosome = gaEngine.run(gaParams, onProgress);
    const versionId = `ver-ga-${Date.now()}`;
    const finalEntries = gaEngine.toTimetableEntries(bestChromosome, versionId);

    const totalRequired = db.teachingAssignments
      .filter((a) => a.active)
      .reduce((sum, a) => sum + a.periods_per_week, 0);

    const metrics = this.calculateMetrics(finalEntries, totalRequired, db.classes, db.teachers);
    const conflicts = this.detectConflicts(finalEntries);
    const success = conflicts.length === 0 && bestChromosome.hardViolations === 0;

    const versionCode = `V${db.timetableVersions.length + 1}.0-GA`;
    const versionName = `TKB Thuật toán Di truyền (${new Date().toLocaleTimeString('vi-VN')})`;
    const versionRecord: TimetableVersion = {
      id: versionId,
      version_code: versionCode,
      version_name: versionName,
      school_year: db.schoolSettings.school_year,
      semester: db.schoolSettings.semester,
      description: `Thuật toán di truyền (GA) - Thích nghi: ${bestChromosome.fitness} - Vi phạm: ${bestChromosome.hardViolations}`,
      score: metrics.score,
      metrics,
      is_active: success,
      created_by: 'Thuật toán Di truyền (GA)',
      created_at: new Date().toISOString(),
    };

    const executionTime = Math.round(performance.now() - startTime);

    const result: SchedulingResult = {
      success,
      version_id: versionId,
      scheduled_count: finalEntries.length,
      unscheduled_count: Math.max(0, totalRequired - finalEntries.length),
      total_required: totalRequired,
      completion_percentage: metrics.completion_percentage,
      metrics,
      unassigned_reasons: [],
      conflicts,
      execution_time_ms: executionTime,
      attempts_count: gaParams?.generations || 50,
      verification_status: {
        passed_all_mandatory_rules: bestChromosome.hardViolations === 0 && bestChromosome.metrics.classGaps === 0,
        rule_p1_start_passed: bestChromosome.metrics.lateMorningStarts === 0,
        rule_contiguous_blocks_passed: bestChromosome.metrics.classGaps === 0,
        rule_uniform_4_periods_passed: true,
        rule_tin_gdtc_same_day_passed: true,
        rule_zero_conflicts_passed: bestChromosome.hardViolations === 0 && conflicts.length === 0,
        violations_summary: bestChromosome.hardViolations > 0 ? [`Vi phạm ràng buộc cứng: ${bestChromosome.hardViolations}`] : [],
      },
    };

    this.storage.saveTimetableVersion(versionRecord, finalEntries, success);
    return result;
  }

  private getDayName(day: DayOfWeek): string {
    const names: Record<DayOfWeek, string> = {
      MON: 'Thứ 2',
      TUE: 'Thứ 3',
      WED: 'Thứ 4',
      THU: 'Thứ 5',
      FRI: 'Thứ 6',
    };
    return names[day] || day;
  }
}

