/**
 * Genetic Algorithm (GA) Engine for School Timetabling (Trường THCS)
 * 
 * Features:
 * - Chromosome & Gene representation for timetable units
 * - Strict Hard & Soft constraint Fitness Function:
 *   + Hard: 0 conflicts for Teacher, Class, Room, Respect Teacher Unavailable Slots,
 *           Strict 4 periods on T3 & T5 Morning (Period 5 off for all classes),
 *           Locked slots (Flag ceremony T2 Period 1, Homeroom T6 Period 5).
 *   + Soft: Heavy penalty for Teacher Window Gaps (tiết lủng),
 *           Heavy penalty for Student Gaps / Late starts (học sinh lủng tiết),
 *           Reward for full day-off for teachers,
 *           Avoid same single-period subjects on consecutive days,
 *           Reward for pairing Tin học & GDTC on the same day.
 * - Uniform Class/Day Crossover operator (preserving fixed periods).
 * - Smart Guided Mutation operator with valid domain bounds.
 */

import {
  DayOfWeek,
  SessionType,
  AcademicWeekPattern,
  Teacher,
  ClassItem,
  Subject,
  TeachingAssignment,
  TeachingRequirement,
  TeacherAvailability,
  FixedPeriod,
  Room,
  SchoolSettings,
  TimetableEntry,
  EntrySource,
} from '../types';

export interface TimeSlot {
  day: DayOfWeek;
  session: SessionType;
  period: number; // 1-5 for morning, 1-4 for afternoon
  slotIndex: number;
}

export interface Gene {
  id: string;
  assignmentId: string;
  classId: string;
  teacherId: string;
  subjectId: string;
  periodsCount: number; // 1 (single), 2 (double), 3 (triple/HĐTN)
  weekPattern: AcademicWeekPattern; // 'EVERY' | 'ODD' | 'EVEN'
  isFixed: boolean; // Locked periods such as Monday assembly
  allowedSession: 'MORNING' | 'AFTERNOON' | 'BOTH';
  preferredSession: 'MORNING' | 'AFTERNOON' | 'NONE';
  requiresRoom: boolean;
  assignedRoomId?: string;
  assignedSlot: TimeSlot;
}

export interface ChromosomeMetrics {
  teacherGaps: number;
  classGaps: number;
  lateMorningStarts: number;
  teacherDaysOff: number;
  pairedSubjectsSameDay: number;
  consecutiveDayRepetitions: number;
}

export interface Chromosome {
  genes: Gene[];
  fitness: number;
  hardViolations: number;
  softScore: number;
  metrics: ChromosomeMetrics;
}

export interface GAParameters {
  populationSize?: number;
  generations?: number;
  mutationRate?: number;
  crossoverRate?: number;
  eliteCount?: number;
  enforceUniform4Days?: boolean;
  uniform4Days?: DayOfWeek[];
}

export class GeneticEngine {
  private schoolDays: DayOfWeek[];
  private morningPeriods: number;
  private morningPeriodsByDay: Partial<Record<DayOfWeek, number>>;
  private afternoonPeriods: number;
  private classes: ClassItem[];
  private teachers: Teacher[];
  private subjects: Subject[];
  private assignments: TeachingAssignment[];
  private requirements: TeachingRequirement[];
  private fixedPeriods: FixedPeriod[];
  private teacherAvailabilities: TeacherAvailability[];
  private rooms: Room[];
  private settings: SchoolSettings;

  // Precomputed lookup sets
  private teacherBusySet: Set<string>; // `${teacherId}_${day}_${session}`
  private uniform4Days: DayOfWeek[];
  private enforceUniform4Days: boolean;
  private tinSubjectIds: Set<string>;
  private gdtcSubjectIds: Set<string>;
  private availableSlotsCache: TimeSlot[] = [];

  constructor(
    settings: SchoolSettings,
    classes: ClassItem[],
    teachers: Teacher[],
    subjects: Subject[],
    assignments: TeachingAssignment[],
    requirements: TeachingRequirement[],
    fixedPeriods: FixedPeriod[],
    teacherAvailabilities: TeacherAvailability[],
    rooms: Room[],
    options?: { enforceUniform4Days?: boolean; uniform4Days?: DayOfWeek[] }
  ) {
    this.settings = settings;
    this.classes = classes.filter((c) => c.active);
    this.teachers = teachers.filter((t) => t.active);
    this.subjects = subjects.filter((s) => s.active);
    this.assignments = assignments.filter((a) => a.active && !this.subjects.some((subject) =>
      subject.id === a.subject_id && (subject.subject_code?.toUpperCase() === 'SHL' || subject.subject_name.toLowerCase().includes('sinh hoạt lớp'))
    ));
    this.requirements = requirements;
    this.fixedPeriods = fixedPeriods.filter((period) => period.type !== 'HOMEROOM' && !this.subjects.some((subject) =>
      subject.id === period.subject_id && (subject.subject_code?.toUpperCase() === 'SHL' || subject.subject_name.toLowerCase().includes('sinh hoạt lớp'))
    ));
    this.teacherAvailabilities = teacherAvailabilities;
    this.rooms = rooms.filter((r) => r.active);

    this.schoolDays = settings.school_days.length > 0 ? settings.school_days : ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    this.morningPeriodsByDay = settings.morning_periods_by_day || {};
    this.morningPeriods = Math.max(settings.morning_periods || 5, ...Object.values(this.morningPeriodsByDay).filter((value): value is number => value !== undefined));
    this.afternoonPeriods = settings.afternoon_periods || 4;

    this.enforceUniform4Days = options?.enforceUniform4Days ?? true;
    this.uniform4Days = options?.uniform4Days ?? ['TUE', 'THU'];

    // Build Teacher Unavailable Map
    this.teacherBusySet = new Set<string>();
    this.teacherAvailabilities.forEach((ta) => {
      if (ta.availability === 'UNAVAILABLE') {
        if (ta.session === 'ALL_DAY') {
          this.teacherBusySet.add(`${ta.teacher_id}_${ta.day_of_week}_MORNING`);
          this.teacherBusySet.add(`${ta.teacher_id}_${ta.day_of_week}_AFTERNOON`);
        } else {
          this.teacherBusySet.add(`${ta.teacher_id}_${ta.day_of_week}_${ta.session}`);
        }
      }
    });

    // Classify Tin & GDTC subjects
    this.tinSubjectIds = new Set<string>();
    this.gdtcSubjectIds = new Set<string>();
    this.subjects.forEach((s) => {
      const code = s.subject_code.toUpperCase();
      const name = s.subject_name.toLowerCase();
      if (code.includes('TIN') || name.includes('tin học')) {
        this.tinSubjectIds.add(s.id);
      }
      if (code.includes('GDTC') || code.includes('TD') || name.includes('thể dục') || name.includes('giáo dục thể chất')) {
        this.gdtcSubjectIds.add(s.id);
      }
    });

    // Build TimeSlot cache
    this.buildTimeSlotsCache();
  }

  /**
   * Pre-build all candidate time slots across the week
   */
  private buildTimeSlotsCache(): void {
    this.availableSlotsCache = [];
    let idx = 0;
    this.schoolDays.forEach((day) => {
      // Morning slots
      const morningMax = this.morningPeriodsByDay[day] ?? this.morningPeriods;
      for (let p = 1; p <= morningMax; p++) {
        this.availableSlotsCache.push({
          day,
          session: 'MORNING',
          period: p,
          slotIndex: idx++,
        });
      }
      // Afternoon slots
      const afternoonMax = this.afternoonPeriods;
      for (let p = 1; p <= afternoonMax; p++) {
        this.availableSlotsCache.push({
          day,
          session: 'AFTERNOON',
          period: p,
          slotIndex: idx++,
        });
      }
    });
  }

  /**
   * Get valid start slots for a gene given its constraints
   */
  public getValidSlotsForGene(gene: Gene): TimeSlot[] {
    const slots: TimeSlot[] = [];
    const isTinOrGdtc = this.tinSubjectIds.has(gene.subjectId) || this.gdtcSubjectIds.has(gene.subjectId);

    for (const slot of this.availableSlotsCache) {
      // Check session constraint
      if (gene.allowedSession === 'MORNING' && slot.session !== 'MORNING') continue;
      if (gene.allowedSession === 'AFTERNOON' && slot.session !== 'AFTERNOON') continue;

      // Rule: Tin & GDTC in afternoon if specified
      if (isTinOrGdtc && gene.allowedSession === 'AFTERNOON' && slot.session !== 'AFTERNOON') continue;

      // Check max period bounds for session
      const grade = this.classes.find((item) => item.id === gene.classId)?.grade;
      const sessionMax = slot.session === 'MORNING'
        ? (this.morningPeriodsByDay[slot.day] ?? (grade !== 8 && (slot.day === 'WED' || slot.day === 'FRI') ? Math.min(4, this.morningPeriods) : this.morningPeriods))
        : this.afternoonPeriods;

      if (slot.period + gene.periodsCount - 1 > sessionMax) {
        continue;
      }

      // Check teacher unavailability
      if (this.teacherBusySet.has(`${gene.teacherId}_${slot.day}_${slot.session}`)) {
        continue;
      }

      slots.push(slot);
    }

    return slots;
  }

  /**
   * Initialize prototype genes from Teaching Assignments & Fixed Periods
   */
  public createInitialGenes(): Gene[] {
    const genes: Gene[] = [];
    let geneIndex = 1;

    // 1. Process fixed periods other than homeroom/SHL.
    const fixedSlotsMap = new Map<string, FixedPeriod>();
    this.fixedPeriods.forEach((fp) => {
      if (fp.locked) {
        const key = `${fp.class_id || 'ALL'}_${fp.day_of_week}_${fp.session}_${fp.period}`;
        fixedSlotsMap.set(key, fp);
      }
    });

    // Add fixed periods for each class
    this.classes.forEach((cls) => {
      this.fixedPeriods.forEach((fp) => {
        if (!fp.locked) return;
        if (fp.class_id && fp.class_id !== cls.id) return;

        const sub = this.subjects.find((s) => s.id === fp.subject_id) || {
          id: fp.subject_id || 'sub-fixed',
          subject_code: fp.type,
          subject_name: fp.notes || fp.type,
          department: 'Nhà trường',
          allowed_session: 'BOTH' as const,
          preferred_session: 'NONE' as const,
          allow_double_period: false,
          max_periods_per_session: 1,
          requires_room: false,
          color: '#3b82f6',
          active: true,
          created_at: '',
          updated_at: '',
        };

        const teacherId = fp.teacher_id || cls.homeroom_teacher_id || 'gv-fixed';
        const slot: TimeSlot = {
          day: fp.day_of_week,
          session: fp.session,
          period: fp.period,
          slotIndex: 0,
        };

        genes.push({
          id: `gene-fixed-${cls.id}-${fp.id}-${geneIndex++}`,
          assignmentId: `asg-fixed-${fp.id}`,
          classId: cls.id,
          teacherId,
          subjectId: sub.id,
          periodsCount: 1,
          weekPattern: 'EVERY',
          isFixed: true,
          allowedSession: fp.session === 'MORNING' ? 'MORNING' : 'AFTERNOON',
          preferredSession: fp.session === 'MORNING' ? 'MORNING' : 'AFTERNOON',
          requiresRoom: false,
          assignedRoomId: fp.room_id || cls.fixed_room_id,
          assignedSlot: slot,
        });
      });
    });

    // 2. Process regular Teaching Assignments
    this.assignments.forEach((asg) => {
      const cls = this.classes.find((c) => c.id === asg.class_id);
      const tch = this.teachers.find((t) => t.id === asg.teacher_id);
      const sub = this.subjects.find((s) => s.id === asg.subject_id);
      if (!cls || !tch || !sub || sub.subject_code?.toUpperCase() === 'SHL' || sub.subject_name.toLowerCase().includes('sinh hoạt lớp')) return;

      const req = this.requirements.find((r) => r.assignment_id === asg.id);
      let count = asg.periods_per_week;

      // Deduct any fixed periods already assigned for this class and subject
      const fixedCountForThis = genes.filter(
        (g) => g.classId === cls.id && g.subjectId === sub.id && g.isFixed
      ).length;
      count = Math.max(0, count - fixedCountForThis);

      const allowDouble = req?.allow_double_period ?? sub.allow_double_period;
      const allowedSession = req?.allowed_session ?? sub.allowed_session;
      const preferredSession = req?.preferred_session ?? sub.preferred_session;

      // Case 0A: Tin học (1 tiết/tuần theo PPCT nhưng mỗi lần học 2 tiết liền, học 1 tuần nghỉ 1 tuần)
      // Khối 6 & 9 học Tuần Lẻ (ODD); Khối 7 & 8 học Tuần Chẵn (EVEN) -> luân phiên hoàn hảo không đụng nhau
      if (this.tinSubjectIds.has(sub.id)) {
        const tinPattern = (cls.grade === 6 || cls.grade === 9) ? 'ODD' : 'EVEN';
        genes.push({
          id: `gene-${asg.id}-tin-biweekly-${geneIndex++}`,
          assignmentId: asg.id,
          classId: cls.id,
          teacherId: tch.id,
          subjectId: sub.id,
          periodsCount: 2,
          weekPattern: tinPattern,
          isFixed: false,
          allowedSession: 'AFTERNOON',
          preferredSession: 'AFTERNOON',
          requiresRoom: false,
          assignedRoomId: cls.fixed_room_id,
          assignedSlot: { day: 'TUE', session: 'AFTERNOON', period: 1, slotIndex: 0 },
        });
        count = 0;
      }

      // Case 0B: Thể dục (GDTC) 2 tiết chéo buổi, không chặn sân bãi
      if (this.gdtcSubjectIds.has(sub.id) && count >= 2) {
        genes.push({
          id: `gene-${asg.id}-gdtc-${geneIndex++}`,
          assignmentId: asg.id,
          classId: cls.id,
          teacherId: tch.id,
          subjectId: sub.id,
          periodsCount: 2,
          weekPattern: 'EVERY',
          isFixed: false,
          allowedSession: 'AFTERNOON',
          preferredSession: 'AFTERNOON',
          requiresRoom: false,
          assignedRoomId: cls.fixed_room_id,
          assignedSlot: { day: 'TUE', session: 'AFTERNOON', period: 3, slotIndex: 0 },
        });
        count -= 2;
      }

      // Special rule for HĐTN: allow 3 consecutive periods if >= 3
      const isHdtn =
        sub.subject_code === 'HDTN' ||
        sub.id === 'sub-hdtn' ||
        sub.subject_name.toLowerCase().includes('trải nghiệm');
      if (isHdtn && count >= 3) {
        genes.push({
          id: `gene-${asg.id}-tpl-${geneIndex++}`,
          assignmentId: asg.id,
          classId: cls.id,
          teacherId: tch.id,
          subjectId: sub.id,
          periodsCount: 3,
          weekPattern: 'EVERY',
          isFixed: false,
          allowedSession,
          preferredSession,
          requiresRoom: sub.requires_room,
          assignedRoomId: req?.room_id || cls.fixed_room_id,
          assignedSlot: { day: 'MON', session: 'AFTERNOON', period: 1, slotIndex: 0 },
        });
        count -= 3;
      }

      // Double periods (2 periods/lesson)
      if (allowDouble) {
        while (count >= 2) {
          genes.push({
            id: `gene-${asg.id}-dbl-${geneIndex++}`,
            assignmentId: asg.id,
            classId: cls.id,
            teacherId: tch.id,
            subjectId: sub.id,
            periodsCount: 2,
            weekPattern: 'EVERY',
            isFixed: false,
            allowedSession,
            preferredSession,
            requiresRoom: sub.requires_room,
            assignedRoomId: req?.room_id || cls.fixed_room_id,
            assignedSlot: { day: 'MON', session: 'MORNING', period: 1, slotIndex: 0 },
          });
          count -= 2;
        }
      }

      // Single periods
      while (count > 0) {
        genes.push({
          id: `gene-${asg.id}-sgl-${geneIndex++}`,
          assignmentId: asg.id,
          classId: cls.id,
          teacherId: tch.id,
          subjectId: sub.id,
          periodsCount: 1,
          weekPattern: 'EVERY',
          isFixed: false,
          allowedSession,
          preferredSession,
          requiresRoom: sub.requires_room,
          assignedRoomId: req?.room_id || cls.fixed_room_id,
          assignedSlot: { day: 'MON', session: 'MORNING', period: 1, slotIndex: 0 },
        });
        count -= 1;
      }
    });

    return genes;
  }

  /**
   * Seed a randomized chromosome from baseline genes
   */
  public generateRandomChromosome(baseGenes: Gene[]): Chromosome {
    const genes: Gene[] = [];

    // Track slots already filled per class to prioritize contiguous mornings
    const classScheduleMap = new Map<string, number[]>(); // `${classId}_${day}_${session}` -> [periods]

    // Pre-record fixed genes
    baseGenes.forEach((bg) => {
      if (bg.isFixed) {
        genes.push({ ...bg });
        const key = `${bg.classId}_${bg.assignedSlot.day}_${bg.assignedSlot.session}`;
        if (!classScheduleMap.has(key)) classScheduleMap.set(key, []);
        classScheduleMap.get(key)!.push(bg.assignedSlot.period);
      }
    });

    // Randomize non-fixed genes order
    const nonFixedGenes = baseGenes.filter((g) => !g.isFixed).map((g) => ({ ...g }));
    nonFixedGenes.sort(() => Math.random() - 0.5);

    for (const gene of nonFixedGenes) {
      const validSlots = this.getValidSlotsForGene(gene);
      if (validSlots.length === 0) {
        // Fallback to any slot
        genes.push(gene);
        continue;
      }

      // Heuristic selection: Prefer slots that start at 1 or append contiguously
      const preferredSlots = validSlots.filter((s) => {
        const key = `${gene.classId}_${s.day}_${s.session}`;
        const existing = classScheduleMap.get(key) || [];
        if (existing.length === 0) {
          // If morning, prefer starting at period 1
          return s.session === 'MORNING' ? s.period === 1 : true;
        }
        const maxP = Math.max(...existing);
        return s.period === maxP + 1;
      });

      const candidateList = preferredSlots.length > 0 ? preferredSlots : validSlots;
      const chosenSlot = candidateList[Math.floor(Math.random() * candidateList.length)];
      gene.assignedSlot = chosenSlot;

      // Assign Room if needed
      if (gene.requiresRoom) {
        const sub = this.subjects.find((s) => s.id === gene.subjectId);
        const matchingRooms = this.rooms.filter(
          (r) => !sub?.room_type_required || r.room_type === sub.room_type_required
        );
        if (matchingRooms.length > 0) {
          gene.assignedRoomId = matchingRooms[Math.floor(Math.random() * matchingRooms.length)].id;
        }
      }

      const key = `${gene.classId}_${chosenSlot.day}_${chosenSlot.session}`;
      if (!classScheduleMap.has(key)) classScheduleMap.set(key, []);
      for (let off = 0; off < gene.periodsCount; off++) {
        classScheduleMap.get(key)!.push(chosenSlot.period + off);
      }

      genes.push(gene);
    }

    const chromosome: Chromosome = {
      genes,
      fitness: 0,
      hardViolations: 0,
      softScore: 0,
      metrics: {
        teacherGaps: 0,
        classGaps: 0,
        lateMorningStarts: 0,
        teacherDaysOff: 0,
        pairedSubjectsSameDay: 0,
        consecutiveDayRepetitions: 0,
      },
    };

    this.calculateFitness(chromosome);
    return chromosome;
  }

  /**
   * Fitness calculation evaluating both Hard & Soft constraints
   */
  public calculateFitness(chromosome: Chromosome): void {
    let hardViolations = 0;
    let softScore = 100000; // High base score

    // Overlap trackers
    const teacherOccupied = new Set<string>(); // `${pattern}_${day}_${session}_${period}_${teacherId}`
    const classOccupied = new Set<string>();   // `${pattern}_${day}_${session}_${period}_${classId}`

    // Structure metrics
    const teacherSchedule = new Map<string, number[]>(); // `${teacherId}_${day}_${session}` -> [periods]
    const classSchedule = new Map<string, number[]>();   // `${classId}_${day}_${session}` -> [periods]
    const teacherActiveDays = new Map<string, Set<DayOfWeek>>(); // teacherId -> Set<day>
    const classSubjectDays = new Map<string, Set<DayOfWeek>>();  // `${classId}_${subjectId}` -> Set<day>
    const classDayTinGdtc = new Map<string, { hasTin: boolean; hasGdtc: boolean }>(); // `${classId}_${day}`

    let teacherGapsCount = 0;
    let classGapsCount = 0;
    let lateMorningStartsCount = 0;
    let consecutiveDayReps = 0;
    let pairedSameDayBonus = 0;

    // 1. HARD CONSTRAINTS VERIFICATION
    for (const gene of chromosome.genes) {
      const { assignedSlot: slot, periodsCount, teacherId, classId, weekPattern, subjectId } = gene;

      const patternsToCheck: AcademicWeekPattern[] =
        weekPattern === 'EVERY' ? ['EVERY', 'ODD', 'EVEN'] : [weekPattern, 'EVERY'];

      for (let pOffset = 0; pOffset < periodsCount; pOffset++) {
        const p = slot.period + pOffset;
        const timeKey = `${slot.day}_${slot.session}_${p}`;

        // Hard 1: Teacher conflict
        for (const pat of patternsToCheck) {
          const tKey = `${pat}_${timeKey}_${teacherId}`;
          if (teacherOccupied.has(tKey)) {
            hardViolations += 50;
          }
          teacherOccupied.add(tKey);

          // Hard 2: Class conflict
          const cKey = `${pat}_${timeKey}_${classId}`;
          if (classOccupied.has(cKey)) {
            hardViolations += 50;
          }
          classOccupied.add(cKey);

          // Room capacity is not a scheduling constraint; room type is chosen
          // when the gene is created, but simultaneous use does not conflict.
        }

        // Hard 4: Teacher unavailable time
        if (this.teacherBusySet.has(`${teacherId}_${slot.day}_${slot.session}`)) {
          hardViolations += 30;
        }

        // Non-grade-8 classes have four morning periods on Wednesday and Friday.
        if ((slot.day === 'WED' || slot.day === 'FRI') && this.classes.find((item) => item.id === classId)?.grade !== 8 && slot.session === 'MORNING' && p > 4) {
          hardViolations += 100;
        }

        // Record for soft constraints
        const tSchedKey = `${teacherId}_${slot.day}_${slot.session}`;
        if (!teacherSchedule.has(tSchedKey)) teacherSchedule.set(tSchedKey, []);
        teacherSchedule.get(tSchedKey)!.push(p);

        const cSchedKey = `${classId}_${slot.day}_${slot.session}`;
        if (!classSchedule.has(cSchedKey)) classSchedule.set(cSchedKey, []);
        classSchedule.get(cSchedKey)!.push(p);

        if (!teacherActiveDays.has(teacherId)) teacherActiveDays.set(teacherId, new Set());
        teacherActiveDays.get(teacherId)!.add(slot.day);

        const csKey = `${classId}_${subjectId}`;
        if (!classSubjectDays.has(csKey)) classSubjectDays.set(csKey, new Set());
        classSubjectDays.get(csKey)!.add(slot.day);

        // Track Tin & GDTC
        const cDayKey = `${classId}_${slot.day}`;
        if (!classDayTinGdtc.has(cDayKey)) {
          classDayTinGdtc.set(cDayKey, { hasTin: false, hasGdtc: false });
        }
        if (this.tinSubjectIds.has(subjectId)) {
          classDayTinGdtc.get(cDayKey)!.hasTin = true;
        }
        if (this.gdtcSubjectIds.has(subjectId)) {
          classDayTinGdtc.get(cDayKey)!.hasGdtc = true;
        }
      }
    }

    // Hard 6: Student Class Gaps & Late Morning Starts (RÀNG BUỘC CỨNG SƯ PHẠM)
    classSchedule.forEach((periods, key) => {
      periods.sort((a, b) => a - b);
      const uniqueP = Array.from(new Set(periods));
      const isMorning = key.includes('MORNING');

      // Rule: Student morning session MUST start at Period 1
      if (isMorning && uniqueP.length > 0 && uniqueP[0] !== 1) {
        const gapToStart = uniqueP[0] - 1;
        lateMorningStartsCount += gapToStart;
        hardViolations += gapToStart * 50; // Vi phạm ràng buộc cứng: học sinh trễ tiết 1
      }

      // Rule: Contiguous periods (no internal holes for students)
      if (uniqueP.length >= 2) {
        const span = uniqueP[uniqueP.length - 1] - uniqueP[0] + 1;
        const holes = span - uniqueP.length;
        if (holes > 0) {
          classGapsCount += holes;
          hardViolations += holes * 80; // Vi phạm ràng buộc cứng: học sinh lủng tiết
        }
      }
    });

    // If hard constraints violated, drop fitness score heavily
    if (hardViolations > 0) {
      chromosome.hardViolations = hardViolations;
      chromosome.softScore = 0;
      chromosome.fitness = Math.max(0, 1000 - hardViolations * 10);
      chromosome.metrics = {
        teacherGaps: 0,
        classGaps: classGapsCount,
        lateMorningStarts: lateMorningStartsCount,
        teacherDaysOff: 0,
        pairedSubjectsSameDay: 0,
        consecutiveDayRepetitions: 0,
      };
      return;
    }

    // 2. SOFT CONSTRAINTS EVALUATION

    // Soft 1: Teacher Window Gaps (tiết lủng giáo viên - phạt mềm nhẹ để ưu tiên học sinh trước)
    teacherSchedule.forEach((periods) => {
      if (periods.length >= 2) {
        periods.sort((a, b) => a - b);
        const uniqueP = Array.from(new Set(periods));
        const span = uniqueP[uniqueP.length - 1] - uniqueP[0] + 1;
        const holes = span - uniqueP.length;
        if (holes > 0) {
          teacherGapsCount += holes;
          softScore -= holes * 25; // Giáo viên có thể trống tiết nếu bất khả kháng, tối thiểu hóa dần
        }
      }
    });

    // Soft 3: Teacher Day-off Reward (thưởng ngày nghỉ trọn vẹn)
    let teachersWithDayOff = 0;
    const totalDaysCount = this.schoolDays.length;
    teacherActiveDays.forEach((days, teacherId) => {
      const tch = this.teachers.find((t) => t.id === teacherId);
      if (tch && tch.allow_day_off && days.size <= Math.max(1, totalDaysCount - 1)) {
        teachersWithDayOff++;
        softScore += 120; // Reward for full day off
      }
    });

    // Soft 4: Distribute subjects evenly, avoid 2 consecutive days for single periods
    const dayOrder = ['MON', 'TUE', 'WED', 'THU', 'FRI'];
    classSubjectDays.forEach((days) => {
      if (days.size >= 2) {
        const sortedDays = Array.from(days).sort((a, b) => dayOrder.indexOf(a) - dayOrder.indexOf(b));
        for (let i = 0; i < sortedDays.length - 1; i++) {
          const diff = dayOrder.indexOf(sortedDays[i + 1]) - dayOrder.indexOf(sortedDays[i]);
          if (diff === 1) {
            consecutiveDayReps++;
            softScore -= 30; // Small penalty for consecutive days
          }
        }
      }
    });

    // Soft 5: Bonus for Tin học & Thể dục on the same day
    classDayTinGdtc.forEach((status) => {
      if (status.hasTin && status.hasGdtc) {
        pairedSameDayBonus++;
        softScore += 250; // High bonus for Tin & GDTC on the same day
      }
    });

    chromosome.hardViolations = 0;
    chromosome.softScore = Math.max(1, softScore);
    chromosome.fitness = chromosome.softScore;
    chromosome.metrics = {
      teacherGaps: teacherGapsCount,
      classGaps: classGapsCount,
      lateMorningStarts: lateMorningStartsCount,
      teacherDaysOff: teachersWithDayOff,
      pairedSubjectsSameDay: pairedSameDayBonus,
      consecutiveDayRepetitions: consecutiveDayReps,
    };
  }

  /**
   * Crossover Operator: Class-based Uniform Crossover
   * Preserves 100% of fixed periods other than homeroom/SHL.
   */
  public crossover(parentA: Chromosome, parentB: Chromosome): Chromosome {
    const childGenes: Gene[] = [];
    const allClasses = this.classes.map((c) => c.id);
    const inheritFromA = new Set<string>(
      allClasses.filter(() => Math.random() < 0.5)
    );

    for (let i = 0; i < parentA.genes.length; i++) {
      const geneA = parentA.genes[i];
      const geneB = parentB.genes[i];

      // Fixed periods are immutable
      if (geneA.isFixed) {
        childGenes.push({ ...geneA });
        continue;
      }

      if (inheritFromA.has(geneA.classId)) {
        childGenes.push({
          ...geneA,
          assignedSlot: { ...geneA.assignedSlot },
        });
      } else {
        childGenes.push({
          ...geneB,
          assignedSlot: { ...geneB.assignedSlot },
        });
      }
    }

    const child: Chromosome = {
      genes: childGenes,
      fitness: 0,
      hardViolations: 0,
      softScore: 0,
      metrics: {
        teacherGaps: 0,
        classGaps: 0,
        lateMorningStarts: 0,
        teacherDaysOff: 0,
        pairedSubjectsSameDay: 0,
        consecutiveDayRepetitions: 0,
      },
    };

    this.calculateFitness(child);
    return child;
  }

  /**
   * Smart Guided Mutation Operator:
   * Mutates non-fixed genes to valid candidate slots without breaking session/room constraints
   */
  public mutate(chromosome: Chromosome, mutationRate: number): void {
    let mutated = false;

    for (let i = 0; i < chromosome.genes.length; i++) {
      const gene = chromosome.genes[i];
      if (gene.isFixed) continue; // Never mutate fixed periods

      if (Math.random() < mutationRate) {
        const validSlots = this.getValidSlotsForGene(gene);
        if (validSlots.length > 0) {
          const randomSlot = validSlots[Math.floor(Math.random() * validSlots.length)];
          gene.assignedSlot = { ...randomSlot };
          mutated = true;
        }
      }
    }

    if (mutated) {
      this.calculateFitness(chromosome);
    }
  }

  /**
   * Run the Genetic Algorithm evolution loop
   */
  public run(
    params?: GAParameters,
    onProgress?: (generation: number, bestFitness: number, hardViolations: number, best: Chromosome) => void
  ): Chromosome {
    const popSize = params?.populationSize || 40;
    const maxGen = params?.generations || 60;
    const mutationRate = params?.mutationRate || 0.08;
    const eliteCount = params?.eliteCount || 4;

    const baseGenes = this.createInitialGenes();

    // 1. Initialize population
    let population: Chromosome[] = [];
    for (let i = 0; i < popSize; i++) {
      population.push(this.generateRandomChromosome(baseGenes));
    }

    // Sort descending by fitness
    population.sort((a, b) => b.fitness - a.fitness);
    let bestOverall = population[0];

    // 2. Evolution Loop
    for (let gen = 1; gen <= maxGen; gen++) {
      // Check if perfect fitness reached (0 hard violations & 0 class gaps)
      if (
        bestOverall.hardViolations === 0 &&
        bestOverall.metrics.classGaps === 0 &&
        bestOverall.metrics.lateMorningStarts === 0
      ) {
        if (onProgress) {
          onProgress(gen, bestOverall.fitness, bestOverall.hardViolations, JSON.parse(JSON.stringify(bestOverall)));
        }
        break;
      }

      const nextGen: Chromosome[] = [];

      // Elitism: carry over top individuals
      for (let e = 0; e < eliteCount && e < population.length; e++) {
        nextGen.push(JSON.parse(JSON.stringify(population[e])));
      }

      // Fill rest of the population with crossover & mutation
      while (nextGen.length < popSize) {
        // Tournament selection (tournament size = 3)
        const parentA = this.tournamentSelect(population, 3);
        const parentB = this.tournamentSelect(population, 3);

        const child = this.crossover(parentA, parentB);
        this.mutate(child, mutationRate);

        nextGen.push(child);
      }

      population = nextGen;
      population.sort((a, b) => b.fitness - a.fitness);

      if (population[0].fitness > bestOverall.fitness) {
        bestOverall = JSON.parse(JSON.stringify(population[0]));
      }

      if (onProgress && gen % 5 === 0) {
        onProgress(gen, bestOverall.fitness, bestOverall.hardViolations, bestOverall);
      }
    }

    return bestOverall;
  }

  /**
   * Tournament Selection
   */
  private tournamentSelect(population: Chromosome[], tournamentSize: number): Chromosome {
    let best = population[Math.floor(Math.random() * population.length)];
    for (let i = 1; i < tournamentSize; i++) {
      const contestant = population[Math.floor(Math.random() * population.length)];
      if (contestant.fitness > best.fitness) {
        best = contestant;
      }
    }
    return best;
  }

  /**
   * Convert a winning Chromosome to standard TimetableEntry array for persistence
   */
  public toTimetableEntries(chromosome: Chromosome, versionId: string): TimetableEntry[] {
    const entries: TimetableEntry[] = [];
    let entryIndex = 1;
    const now = new Date().toISOString();

    for (const gene of chromosome.genes) {
      for (let pOffset = 0; pOffset < gene.periodsCount; pOffset++) {
        const period = gene.assignedSlot.period + pOffset;
        const dayIdx = this.schoolDays.indexOf(gene.assignedSlot.day);
        const sessionOffset = gene.assignedSlot.session === 'MORNING' ? 0 : this.morningPeriods;
        const slotIndex = dayIdx * (this.morningPeriods + this.afternoonPeriods) + sessionOffset + (period - 1);

        const isDoublePart =
          gene.periodsCount === 2 ? (pOffset === 0 ? 1 : 2) : 0;

        entries.push({
          id: `tte-${versionId}-${gene.classId}-${gene.assignedSlot.day}-${gene.assignedSlot.session}-${period}-${entryIndex++}`,
          version_id: versionId,
          academic_week_pattern: gene.weekPattern,
          class_id: gene.classId,
          teacher_id: gene.teacherId,
          subject_id: gene.subjectId,
          room_id: gene.assignedRoomId,
          day_of_week: gene.assignedSlot.day,
          session: gene.assignedSlot.session,
          period,
          slot_index: slotIndex,
          is_double_period_part: isDoublePart,
          locked: gene.isFixed,
          source: gene.isFixed ? ('FIXED' as EntrySource) : ('AUTO' as EntrySource),
          created_at: now,
          updated_at: now,
        });
      }
    }

    return entries;
  }
}
