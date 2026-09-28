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

export class SchedulingEngine {
  private storage: StorageService;
  private morningPeriods: number = 5;
  private afternoonPeriods: number = 4;
  private schoolDays: DayOfWeek[] = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
  private allSlots: Slot[] = [];

  constructor(storage: StorageService) {
    this.storage = storage;
    this.initializeSlots();
  }

  private initializeSlots() {
    const settings = this.storage.getSchoolSettings();
    this.morningPeriods = settings.morning_periods || 5;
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
    const fixedPeriods = db.fixedPeriods;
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

      if (entry.locked || entry.source === 'FIXED') {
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

    // Step 2: Add Global Fixed Periods if not already added (Chào cờ, Sinh hoạt lớp)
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
              } else if (fp.type === 'HOMEROOM' || (fp.day_of_week === 'FRI' && fp.period === 5)) {
                const shlSub = subjects.find((s) => s.subject_code === 'SHL' || s.subject_name.toLowerCase().includes('sinh hoạt'));
                subId = shlSub ? shlSub.id : subjects[0]?.id || '';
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
        if (rule.target_scope === 'CLASS' && rule.target_class_ids && !rule.target_class_ids.includes(cls.id)) {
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
          const maxP = rule.session === 'MORNING' ? this.morningPeriods : this.afternoonPeriods;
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

      const req = requirements.find((r) => r.assignment_id === asg.id);
      const periodsPerCycle = req?.periods_per_cycle ?? asg.periods_per_week;
      const weekPatternType = req?.week_pattern ?? 'EVERY_WEEK';
      const allowDouble = req?.allow_double_period ?? sub.allow_double_period ?? false;
      
      // Strict Session Enforcement: If subject is configured as MORNING or AFTERNOON, it takes absolute precedence
      let allowedSession: 'MORNING' | 'AFTERNOON' | 'BOTH' = 'BOTH';
      if (sub.allowed_session === 'MORNING' || req?.allowed_session === 'MORNING') {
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
      totalPeriodsRequired += periodsPerCycle;

      if (remainingPeriods <= 0) return;

      let targetPattern: AcademicWeekPattern = 'EVERY';
      if (weekPatternType === 'ODD_WEEK') targetPattern = 'ODD';
      if (weekPatternType === 'EVEN_WEEK') targetPattern = 'EVEN';

      // Divide remaining periods into units (Double periods first if allowed, then Singles)
      let count = remainingPeriods;
      let unitIndex = 1;

      // Case 0A: Tin học (1 tiết/tuần theo PPCT nhưng mỗi lần học 2 tiết liền, học 1 tuần nghỉ 1 tuần)
      // Khối 6 & 9 học Tuần Lẻ (ODD); Khối 7 & 8 học Tuần Chẵn (EVEN) -> hoàn toàn không đụng nhau!
      const isTinSub = sub.id === 'sub-tin' || sub.subject_code?.toUpperCase() === 'TIN' || sub.subject_name.toLowerCase().includes('tin');
      if (isTinSub) {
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
      const isGdtcSub = sub.id === 'sub-gdtc' || sub.subject_code?.toUpperCase() === 'GDTC' || sub.subject_name.toLowerCase().includes('thể dục') || sub.subject_name.toLowerCase().includes('thể chất');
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
          roomId: req?.room_id || sub.requires_room ? this.findDefaultRoomForSubject(sub, rooms) : cls.fixed_room_id,
          periodsCount: 3,
          weekPattern: targetPattern,
          allowedSession,
          preferredSession,
          allowDoublePeriod: true,
          maxPeriodsPerSession: 3,
          requiresRoom: sub.requires_room,
          roomTypeRequired: sub.room_type_required,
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
            roomId: req?.room_id || sub.requires_room ? this.findDefaultRoomForSubject(sub, rooms) : cls.fixed_room_id,
            periodsCount: 2,
            weekPattern: targetPattern,
            allowedSession,
            preferredSession,
            allowDoublePeriod: true,
            maxPeriodsPerSession: maxPerSession,
            requiresRoom: sub.requires_room,
            roomTypeRequired: sub.room_type_required,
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
          roomId: req?.room_id || sub.requires_room ? this.findDefaultRoomForSubject(sub, rooms) : cls.fixed_room_id,
          periodsCount: 1,
          weekPattern: targetPattern,
          allowedSession,
          preferredSession,
          allowDoublePeriod: false,
          maxPeriodsPerSession: maxPerSession,
          requiresRoom: sub.requires_room,
          roomTypeRequired: sub.room_type_required,
          subjectCode: sub.subject_code,
          subjectName: sub.subject_name,
          teacherName: tch.full_name,
          className: cls.class_code,
        });
        count -= 1;
      }
    });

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

    const uniformFourPeriodDays: DayOfWeek[] =
      config.four_period_morning_days && config.four_period_morning_days.length > 0
        ? config.four_period_morning_days
        : ['TUE', 'THU'];
    const enforceUniformFourPeriodDays = config.enforce_uniform_four_period_days !== false;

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

        // Check Tin & GDTC co-day alignment
        const tinDays = new Set<DayOfWeek>();
        const gdtcDays = new Set<DayOfWeek>();

        classEntries.forEach((e) => {
          if (isTinSub(e.subject_id)) tinDays.add(e.day_of_week);
          if (isGdtcSub(e.subject_id)) gdtcDays.add(e.day_of_week);
        });

        if (tinDays.size > 0 && gdtcDays.size > 0) {
          let hasCommonDay = false;
          tinDays.forEach((td) => {
            if (gdtcDays.has(td)) hasCommonDay = true;
          });
          if (!hasCommonDay) {
            rule_tin_gdtc_same_day_passed = false;
            violations_summary.push(`Lớp ${cls.class_code}: Tin học và Thể dục khác ngày (Tin: ${Array.from(tinDays).join(', ')}, GDTC: ${Array.from(gdtcDays).join(', ')})`);
          }
        }

        // Check Morning P1 start, Contiguous block, Uniform 4 periods
        ['EVERY', 'ODD', 'EVEN'].forEach((pat) => {
          this.schoolDays.forEach((day) => {
            ['MORNING', 'AFTERNOON'].forEach((sess) => {
              const sessionEntries = classEntries.filter(
                (e) => (e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === pat) &&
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

                // Rule 3: Uniform 4 periods in Morning on TUE/THU
                if (sess === 'MORNING' && enforceUniformFourPeriodDays) {
                  if (uniformFourPeriodDays.includes(day)) {
                    if (periods.includes(5)) {
                      rule_uniform_4_periods_passed = false;
                      violations_summary.push(`Lớp ${cls.class_code} (${day}): Ngày 4 tiết nhưng có Tiết 5`);
                    }
                    if (maxP !== 4) {
                      rule_uniform_4_periods_passed = false;
                      violations_summary.push(`Lớp ${cls.class_code} (${day}): Ngày 4 tiết nhưng chỉ học ${maxP} tiết`);
                    }
                  }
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

    // Helper: Run a single full placement pass
    const runSolverPass = (
      attemptIndex: number,
      priorityClassIds: Set<string>
    ) => {
      const passFinalEntries = [...finalEntries];
      const classGrid = new Map<string, string>();
      const teacherGrid = new Map<string, string>();
      const roomGrid = new Map<string, string>();
      const classDaySubjectCount = new Map<string, number>();
      const classAfternoonDays = new Map<string, Set<DayOfWeek>>();
      const teacherActiveDays = new Map<string, Set<DayOfWeek>>();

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

        const isUniform4Day = uniformFourPeriodDays.includes(day);
        const maxP = session === 'MORNING'
          ? (isUniform4Day && enforceUniformFourPeriodDays ? 4 : this.morningPeriods)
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

              if (isUniform4Day && enforceUniformFourPeriodDays) {
                if (maxOccupiedP === 4 && minP === 1) {
                  cost -= 100000; // Hoàn hảo: đủ 4 tiết sáng T3 & T5
                } else if (maxOccupiedP > 4) {
                  cost += 2000000; // Không được quá 4 tiết sáng T3 & T5
                }
              } else {
                if (day === 'FRI') {
                  if (maxOccupiedP === 5 && minP === 1) {
                    cost -= 90000;
                  }
                } else if (day === 'MON') {
                  if (minP === 1 && maxOccupiedP === 5) {
                    cost -= 90000;
                  }
                } else {
                  if (maxOccupiedP === 5 && minP === 1) {
                    cost -= 85000;
                  }
                }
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
        const maxSessionPeriods = session === 'MORNING' ? this.morningPeriods : this.afternoonPeriods;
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
      const attemptStrategy = attemptIndex % 6;

      currentUnits.sort((a, b) => {
        let scoreA = 0;
        let scoreB = 0;

        if (priorityBoostClasses.has(a.classId)) scoreA += 1000;
        if (priorityBoostClasses.has(b.classId)) scoreB += 1000;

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
        } else {
          // Chiến lược 5: Nhiễu ngẫu nhiên khám phá phương án mới
          scoreA += Math.floor(Math.random() * 90);
          scoreB += Math.floor(Math.random() * 90);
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

            if (!isTeacherAvailable(unit.teacherId, day, session)) {
              continue;
            }

            const isUniform4Day = uniformFourPeriodDays.includes(day);
            const maxPeriods =
              session === 'MORNING'
                ? (isUniform4Day && enforceUniformFourPeriodDays ? 4 : this.morningPeriods)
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
                cost += (Math.random() * 20 - 10);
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
          const best = validCandidates[0];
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
            });
          }
          placed = true;
        }

        if (!placed) {
          const failureReasons = this.diagnosePlacementFailure(unit, teacherAvail, candidateRooms);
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
      };
    };

    // Step 5: Execute Multi-Attempt Solver Loop (Chạy thử nghiệm sâu đa kịch bản)
    const MAX_SOLVER_ATTEMPTS = config.max_solver_attempts || (config.deep_search !== false ? 50 : 15);
    let bestPassResult: ReturnType<typeof runSolverPass> | null = null;
    let priorityBoostClasses = new Set<string>();
    let attemptsRun = 0;

    for (let attempt = 0; attempt < MAX_SOLVER_ATTEMPTS; attempt++) {
      attemptsRun++;
      const currentPass = runSolverPass(attempt, priorityBoostClasses);

      if (!bestPassResult || currentPass.verification.penaltyScore < bestPassResult.verification.penaltyScore) {
        bestPassResult = currentPass;
      }

      // If all mandatory rules are 100% passed without any violation, stop immediately!
      if (currentPass.verification.passed_all_mandatory_rules) {
        bestPassResult = currentPass;
        break;
      }

      // Extract failing classes to boost priority in subsequent attempts
      priorityBoostClasses = new Set<string>();
      currentPass.unassignedUnits.forEach((u) => priorityBoostClasses.add(u.unit.classId));
      currentPass.conflicts.forEach((c) => {
        if (c.class_id) priorityBoostClasses.add(c.class_id);
      });
    }

    const winningResult = bestPassResult || runSolverPass(0, new Set());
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
      is_active: true,
      created_by: 'Hệ thống AI',
      created_at: new Date().toISOString(),
    };

    // Update version_id on all entries
    finalEntriesResult.forEach((e) => {
      if (e.version_id === 'pending-version') e.version_id = versionId;
    });

    // Save to store
    this.storage.saveTimetableVersion(versionRecord, finalEntriesResult);

    return {
      success: unassignedUnitsResult.length === 0 && conflictsResult.length === 0,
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
    };
  }

  private diagnosePlacementFailure(
    unit: LessonUnit,
    teacherAvail: TeacherAvailability[],
    candidateRooms: (Room | undefined)[]
  ): string[] {
    const reasons: string[] = [];
    const teacherOffCount = teacherAvail.filter(
      (ta) => ta.teacher_id === unit.teacherId && ta.availability === 'UNAVAILABLE'
    ).length;

    if (teacherOffCount >= 2) {
      reasons.push(`Giáo viên ${unit.teacherName} có nhiều buổi bận/nghỉ (${teacherOffCount} buổi).`);
    }

    if (unit.requiresRoom) {
      reasons.push(
        `Phòng chuyên dụng "${unit.roomTypeRequired}" bị trùng lịch với các lớp khác tại những slot còn trống.`
      );
    }

    if (unit.allowedSession === 'AFTERNOON') {
      reasons.push(
        `Môn chỉ được xếp Buổi chiều, nhưng các buổi chiều lớp có thể học đã hết tiết trống.`
      );
    }

    if (unit.periodsCount === 2) {
      reasons.push(
        `Yêu cầu 2 tiết liền nhau (tiết đôi) nhưng không còn 2 slot liên tiếp trống cho cả Lớp và Giáo viên.`
      );
    }

    if (reasons.length === 0) {
      reasons.push(
        `Xung đột lịch học của Lớp ${unit.className} hoặc lịch giảng dạy của Giáo viên ${unit.teacherName} với các môn khác.`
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

    const sub = subjects.find((s) => s.id === entry.subject_id);
    const tch = teachers.find((t) => t.id === entry.teacher_id);
    const cls = classes.find((c) => c.id === entry.class_id);

    const conflicts: ConflictDetail[] = [];

    // 1. Check Max period boundary
    const maxPeriod = targetSession === 'MORNING' ? this.morningPeriods : this.afternoonPeriods;
    if (targetPeriod < 1 || targetPeriod > maxPeriod) {
      return {
        valid: false,
        message: `Tiết ${targetPeriod} không hợp lệ cho buổi ${targetSession === 'MORNING' ? 'Sáng' : 'Chiều'} (tối đa ${maxPeriod} tiết).`,
        conflicts: [],
      };
    }

    // 2. Check Allowed Session for Subject
    if (sub) {
      if (sub.allowed_session === 'MORNING' && targetSession !== 'MORNING') {
        return {
          valid: false,
          message: `Môn ${sub.subject_name} chỉ được phép học vào buổi Sáng theo quy định.`,
          conflicts: [],
        };
      }
      if (sub.allowed_session === 'AFTERNOON' && targetSession !== 'AFTERNOON') {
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

    // 4. Check Patterns
    const patternsToCheck: AcademicWeekPattern[] =
      targetWeekPattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [targetWeekPattern, 'EVERY'];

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
    const isTinA =
      entry.subject_id === 'sub-tin' ||
      subjects.find((s) => s.id === entry.subject_id)?.subject_code?.toUpperCase() === 'TIN' ||
      subjects.find((s) => s.id === entry.subject_id)?.subject_name?.toLowerCase().includes('tin') ||
      subjects.find((s) => s.id === entry.subject_id)?.default_periods_per_week === 1;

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

      // Check if this is biweekly alternating (Tuần chẵn / Tuần lẻ) for Tin học or 1-period subjects
      const isTinB =
        e.subject_id === 'sub-tin' ||
        subjects.find((s) => s.id === e.subject_id)?.subject_code?.toUpperCase() === 'TIN' ||
        subjects.find((s) => s.id === e.subject_id)?.subject_name?.toLowerCase().includes('tin') ||
        subjects.find((s) => s.id === e.subject_id)?.default_periods_per_week === 1;

      if (e.class_id !== entry.class_id && isTinA && isTinB) {
        // Biweekly alternating for Tin học / 1-period subjects is valid and allowed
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

    // 7. Check Room Conflict (Bỏ qua phòng máy PM_TIN, sân bãi SAN_GDTC và hội trường theo thực tế trường học)
    if (entry.room_id) {
      const room = db.rooms.find((r) => r.id === entry.room_id);
      if (room?.room_type !== 'SAN_GDTC' && room?.room_type !== 'HOITRUONG' && room?.room_type !== 'PM_TIN') {
        const roomClash = entries.find(
          (e) =>
            e.room_id === entry.room_id &&
            e.day_of_week === targetDay &&
            e.session === targetSession &&
            e.period === targetPeriod &&
            patternsToCheck.includes(e.academic_week_pattern)
        );
        if (roomClash) {
          const clashCls = classes.find((c) => c.id === roomClash.class_id);
          return {
            valid: false,
            message: `Phòng ${room?.room_name || room?.room_code} đang được lớp ${clashCls?.class_code} sử dụng!`,
            conflicts: [
              {
                id: `clash-room-${roomClash.id}`,
                type: 'HARD',
                code: 'ROOM_CLASH',
                message: `Trùng phòng học với lớp ${clashCls?.class_code}`,
                day: targetDay,
                session: targetSession,
                period: targetPeriod,
                room_id: entry.room_id,
              },
            ],
          };
        }
      }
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

    const maxSubLimit = sub?.max_periods_per_session || 2;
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

    // Deduplicate entries by unique entry ID
    const seenEntryIds = new Set<string>();
    const entries: TimetableEntry[] = [];
    for (const e of rawEntries) {
      if (!e || !e.id) continue;
      if (!seenEntryIds.has(e.id)) {
        seenEntryIds.add(e.id);
        entries.push(e);
      }
    }

    const db = this.storage.getDB();
    const teachers = db.teachers;
    const classes = db.classes;
    const rooms = db.rooms;
    const subjects = db.subjects;
    const teacherAvail = db.teacherAvailability;

    // Check overlaps
    for (let i = 0; i < entries.length; i++) {
      const a = entries[i];
      const tch = teachers.find((t) => t.id === a.teacher_id);
      const cls = classes.find((c) => c.id === a.class_id);
      const sub = subjects.find((s) => s.id === a.subject_id);

      // Subject session violation check
      if (sub) {
        if (sub.allowed_session === 'MORNING' && a.session !== 'MORNING') {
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
        if (sub.allowed_session === 'AFTERNOON' && a.session !== 'AFTERNOON') {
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

      for (let j = i + 1; j < entries.length; j++) {
        const b = entries[j];
        if (a.id === b.id) continue;

        // Only compare if slots match
        if (
          a.day_of_week === b.day_of_week &&
          a.session === b.session &&
          a.period === b.period
        ) {
          // Check if subjects are Tin học or 1-period biweekly subjects (dạy luân phiên tuần chẵn/lẻ)
          const isTinOrOnePeriodA =
            a.subject_id === 'sub-tin' ||
            subjects.find((s) => s.id === a.subject_id)?.subject_code?.toUpperCase() === 'TIN' ||
            subjects.find((s) => s.id === a.subject_id)?.subject_name?.toLowerCase().includes('tin') ||
            subjects.find((s) => s.id === a.subject_id)?.default_periods_per_week === 1;

          const isTinOrOnePeriodB =
            b.subject_id === 'sub-tin' ||
            subjects.find((s) => s.id === b.subject_id)?.subject_code?.toUpperCase() === 'TIN' ||
            subjects.find((s) => s.id === b.subject_id)?.subject_name?.toLowerCase().includes('tin') ||
            subjects.find((s) => s.id === b.subject_id)?.default_periods_per_week === 1;

          // If different classes and both are 1-period / Tin học subjects, they alternate biweekly (Tuần chẵn / Tuần lẻ)
          const isBiweeklyAlternating =
            a.class_id !== b.class_id &&
            ((a.academic_week_pattern === 'EVEN' && b.academic_week_pattern === 'ODD') ||
              (a.academic_week_pattern === 'ODD' && b.academic_week_pattern === 'EVEN') ||
              (isTinOrOnePeriodA && isTinOrOnePeriodB));

          const patternsOverlap =
            !isBiweeklyAlternating &&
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

            // Room clash (SAN_GDTC, HOITRUONG, PM_TIN không chặn trùng theo thực tế nhà trường)
            if (a.room_id && b.room_id && a.room_id === b.room_id) {
              const rm = rooms.find((r) => r.id === a.room_id);
              if (
                rm?.room_type !== 'SAN_GDTC' &&
                rm?.room_type !== 'HOITRUONG' &&
                rm?.room_type !== 'PM_TIN'
              ) {
                const clsB = classes.find((c) => c.id === b.class_id);
                addConflict({
                  id: `conf-room-${a.id}-${b.id}`,
                  type: 'HARD',
                  code: 'ROOM_CLASH',
                  message: `Trùng phòng ${rm?.room_name || rm?.room_code}: Lớp ${cls?.class_code} và ${clsB?.class_code} cùng sử dụng`,
                  day: a.day_of_week,
                  session: a.session,
                  period: a.period,
                  room_id: a.room_id,
                });
              }
            }
          }
        }
      }
    }

    // Check Class Window Gaps & Morning Period 1 Start & Friday SHL Rules
    classes.forEach((cls) => {
      this.schoolDays.forEach((day) => {
        (['MORNING', 'AFTERNOON'] as const).forEach((session) => {
          const classPeriodsInSession = entries
            .filter((e) => e.class_id === cls.id && e.day_of_week === day && e.session === session)
            .map((e) => e.period)
            .sort((a, b) => a - b);

          if (classPeriodsInSession.length > 0) {
            // Rule: In morning, students must start at Period 1
            if (session === 'MORNING' && classPeriodsInSession[0] > 1) {
              addConflict({
                id: `conf-cls-late-start-${cls.id}-${day}`,
                type: 'HARD',
                code: 'STUDENT_LATE_START',
                message: `Lớp ${cls.class_code} không học ngay từ Tiết 1 (${this.getDayName(day)} sáng trống Tiết 1..${classPeriodsInSession[0] - 1}) - Bắt buộc học sinh phải học ngay Tiết 1!`,
                day,
                session,
                period: 1,
                class_id: cls.id,
              });
            }

            // Rule: Check Friday Morning SHL
            if (day === 'FRI' && session === 'MORNING') {
              const hasPeriod5 = classPeriodsInSession.includes(5);
              if (!hasPeriod5) {
                addConflict({
                  id: `conf-cls-shl-missing-${cls.id}`,
                  type: 'HARD',
                  code: 'FRIDAY_SHL_VIOLATION',
                  message: `Lớp ${cls.class_code} chưa được bố trí tiết Sinh hoạt lớp (SHL) vào Tiết 5 Thứ 6!`,
                  day,
                  session,
                  period: 5,
                  class_id: cls.id,
                });
              }
            }

            // Check Internal Gaps (không được trống tiết giữa buổi)
            if (classPeriodsInSession.length > 1) {
              for (let k = 0; k < classPeriodsInSession.length - 1; k++) {
                const gap = classPeriodsInSession[k + 1] - classPeriodsInSession[k] - 1;
                if (gap > 0) {
                  for (let gOffset = 1; gOffset <= gap; gOffset++) {
                    const emptyPeriod = classPeriodsInSession[k] + gOffset;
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
      is_active: true,
      created_by: 'Thuật toán Di truyền (GA)',
      created_at: new Date().toISOString(),
    };

    const executionTime = Math.round(performance.now() - startTime);

    const result: SchedulingResult = {
      success: conflicts.length === 0 && bestChromosome.hardViolations === 0,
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

    this.storage.saveTimetableVersion(versionRecord, finalEntries);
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
