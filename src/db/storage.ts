import {
  SchoolSettings,
  AcademicWeek,
  ClassItem,
  Teacher,
  Subject,
  Room,
  TeachingAssignment,
  TeachingRequirement,
  TeacherAvailability,
  ClassAvailability,
  FixedPeriod,
  CrossSessionPairing,
  FixedSubjectSessionRule,
  TimetableVersion,
  TimetableEntry,
  SchedulingConfig,
  UserRole,
  DayOfWeek,
  TeacherDayOffSuggestion,
  GradeInformaticsConfig,
  WeekPattern,
} from '../types';
import {
  initialSchoolSettings,
  initialAcademicWeeks,
  initialSubjects,
  initialRooms,
  initialClasses,
  initialTeachers,
  initialTeacherAvailability,
  initialClassAvailability,
  initialFixedPeriods,
  initialCrossSessionPairings,
  initialFixedSubjectRules,
  generateInitialAssignments,
  initialSchedulingConfig,
} from './initialData';

export interface AppDatabase {
  schoolSettings: SchoolSettings;
  academicWeeks: AcademicWeek[];
  classes: ClassItem[];
  teachers: Teacher[];
  subjects: Subject[];
  rooms: Room[];
  teachingAssignments: TeachingAssignment[];
  teachingRequirements: TeachingRequirement[];
  teacherAvailability: TeacherAvailability[];
  classAvailability: ClassAvailability[];
  fixedPeriods: FixedPeriod[];
  crossSessionPairings: CrossSessionPairing[];
  fixedSubjectRules: FixedSubjectSessionRule[];
  timetableVersions: TimetableVersion[];
  timetableEntries: TimetableEntry[];
  schedulingConfig: SchedulingConfig;
  userRole: UserRole;
  informaticsGradeConfigs?: Record<number, GradeInformaticsConfig>;
}

export const LEGACY_STORAGE_KEY = 'THCS_TIMETABLE_DB_V1';
export const LOCAL_DATABASE_KEY = 'THCS_TIMETABLE_DB_V2';
const PENDING_CLOUD_DATABASE_KEY = 'THCS_TIMETABLE_PENDING_CLOUD_SYNC_V1';

type DatabaseWriter = (data: AppDatabase) => Promise<void>;

function cloneDatabase(data: AppDatabase): AppDatabase {
  return JSON.parse(JSON.stringify(data)) as AppDatabase;
}

export class StorageService {
  private static instance: StorageService;
  private db: AppDatabase;
  private listeners: Set<() => void> = new Set();
  private currentRole: UserRole | null = null;
  private lastPersistedDb: AppDatabase | null = null;
  private databaseWriter: DatabaseWriter | null = null;
  private writeQueue: Promise<void> = Promise.resolve();
  private writeError: string | null = null;
  private pendingCloudDatabase: AppDatabase | null = null;
  private cloudRetryTimer: ReturnType<typeof setTimeout> | null = null;
  private cloudRetryAttempt = 0;
  private readonly persistLocal: boolean;

  private constructor(persistLocal = true) {
    this.persistLocal = persistLocal;
    const defaults = this.createDefaultDatabase();
    let savedDatabase: AppDatabase | null = null;
    if (persistLocal) {
      try {
        const saved = typeof localStorage === 'undefined'
          ? null
          : localStorage.getItem(LOCAL_DATABASE_KEY) || localStorage.getItem(LEGACY_STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as Partial<AppDatabase>;
          if (parsed.schoolSettings && Array.isArray(parsed.classes) && Array.isArray(parsed.teachers)) {
            savedDatabase = parsed as AppDatabase;
          }
        }
      } catch (error) {
        console.warn('Could not load the local database; starting with the default database:', error);
      }
    }
    this.db = this.sanitizeAndMigrate(savedDatabase || defaults);
    if (persistLocal) {
      try {
        const pending = localStorage.getItem(PENDING_CLOUD_DATABASE_KEY);
        if (pending) {
          const parsed = JSON.parse(pending) as Partial<AppDatabase>;
          if (parsed.schoolSettings && Array.isArray(parsed.classes) && Array.isArray(parsed.teachers)) {
            this.pendingCloudDatabase = this.sanitizeAndMigrate(parsed as AppDatabase);
          }
        }
      } catch (error) {
        console.warn('Could not load the pending Firebase sync snapshot:', error);
      }
    }
    this.lastPersistedDb = cloneDatabase(this.db);
    if (persistLocal) this.persistLocalDatabase(this.db);
  }

  public static getInstance(): StorageService {
    if (!StorageService.instance) {
      StorageService.instance = new StorageService();
    }
    return StorageService.instance;
  }

  private sanitizeAndMigrate(db: AppDatabase): AppDatabase {
    // 1. Ensure subjects have required fields if missing
    db.subjects = (db.subjects || []).map((sub) => {
      return {
        ...sub,
        periods_per_grade: sub.periods_per_grade || { 6: 2, 7: 2, 8: 2, 9: 2 },
        default_periods_per_week: sub.default_periods_per_week ?? 2,
        allowed_session: sub.allowed_session || 'MORNING',
        preferred_session: sub.preferred_session || 'MORNING',
      };
    });

    if (!db.fixedPeriods || !Array.isArray(db.fixedPeriods)) {
      db.fixedPeriods = [];
    }

    // 2. Strict Session Sync: If subject is MORNING or AFTERNOON, enforce in teachingRequirements
    const subjectMap = new Map((db.subjects || []).map((s) => [s.id, s]));
    const asgMap = new Map((db.teachingAssignments || []).map((a) => [a.id, a]));

    db.teachingRequirements = (db.teachingRequirements || []).map((req) => {
      const asg = asgMap.get(req.assignment_id);
      if (asg) {
        const sub = subjectMap.get(asg.subject_id);
        if (sub) {
          if (sub.allowed_session === 'MORNING') {
            return { ...req, allowed_session: 'MORNING', preferred_session: 'MORNING' };
          }
          if (sub.allowed_session === 'AFTERNOON') {
            return { ...req, allowed_session: 'AFTERNOON', preferred_session: 'AFTERNOON' };
          }
        }
      }
      return req;
    });

    // 3. Ensure array types exist without auto-injecting mock items
    if (!db.crossSessionPairings || !Array.isArray(db.crossSessionPairings)) {
      db.crossSessionPairings = [];
    }
    if (!db.fixedSubjectRules || !Array.isArray(db.fixedSubjectRules)) {
      db.fixedSubjectRules = [];
    }

    // 4. Ensure timetableVersions have apply_from_week and apply_to_week
    if (db.timetableVersions && Array.isArray(db.timetableVersions)) {
      db.timetableVersions.forEach((v) => {
        if (v.apply_from_week === undefined) v.apply_from_week = 1;
        if (v.apply_to_week === undefined) v.apply_to_week = 18;
      });
    }

    // 5. Ensure schedulingConfig has uniform 4-period morning settings
    if (!db.schedulingConfig) {
      db.schedulingConfig = { ...initialSchedulingConfig };
    } else {
      if (!db.schedulingConfig.four_period_morning_days || db.schedulingConfig.four_period_morning_days.length === 0) {
        db.schedulingConfig.four_period_morning_days = ['TUE', 'THU'];
      }
      if (db.schedulingConfig.enforce_uniform_four_period_days === undefined) {
        db.schedulingConfig.enforce_uniform_four_period_days = false;
      }
    }

    // 6. Restore missing collections without replacing user-managed records.
    // Older versions replaced all school data when a database had fewer than
    // 16 classes or 32 teachers, which silently destroyed legitimate data.
    db.academicWeeks = Array.isArray(db.academicWeeks) ? db.academicWeeks : [...initialAcademicWeeks];
    db.classes = Array.isArray(db.classes) ? db.classes : [...initialClasses];
    db.teachers = Array.isArray(db.teachers) ? db.teachers : [...initialTeachers];
    db.subjects = Array.isArray(db.subjects) ? db.subjects : [...initialSubjects];
    db.rooms = Array.isArray(db.rooms) ? db.rooms : [...initialRooms];
    db.teachingAssignments = Array.isArray(db.teachingAssignments) ? db.teachingAssignments : [];
    db.teachingRequirements = Array.isArray(db.teachingRequirements) ? db.teachingRequirements : [];
    db.teacherAvailability = Array.isArray(db.teacherAvailability) ? db.teacherAvailability : [...initialTeacherAvailability];
    db.classAvailability = Array.isArray(db.classAvailability) ? db.classAvailability : [...initialClassAvailability];
    db.timetableVersions = Array.isArray(db.timetableVersions) ? db.timetableVersions : [];
    db.timetableEntries = Array.isArray(db.timetableEntries) ? db.timetableEntries : [];
    db.userRole = db.userRole || 'ADMIN';

    // 7. Prune any duplicate timetable entries in storage
    if (db.timetableEntries && Array.isArray(db.timetableEntries)) {
      const uniqueEntryMap = new Map<string, TimetableEntry>();
      db.timetableEntries.forEach((e) => {
        const key = `${e.version_id}_${e.class_id}_${e.day_of_week}_${e.session}_${e.period}_${e.academic_week_pattern}`;
        if (!uniqueEntryMap.has(key)) {
          uniqueEntryMap.set(key, e);
        }
      });
      db.timetableEntries = Array.from(uniqueEntryMap.values());
    }

    return db;
  }

  public createDefaultDatabase(): AppDatabase {
    const { assignments, requirements } = generateInitialAssignments();
    const newDb: AppDatabase = {
      schoolSettings: { ...initialSchoolSettings },
      academicWeeks: [...initialAcademicWeeks],
      classes: [...initialClasses],
      teachers: [...initialTeachers],
      subjects: [...initialSubjects],
      rooms: [...initialRooms],
      teachingAssignments: [...assignments],
      teachingRequirements: [...requirements],
      teacherAvailability: [...initialTeacherAvailability],
      classAvailability: [...initialClassAvailability],
      fixedPeriods: [...initialFixedPeriods],
      crossSessionPairings: [...initialCrossSessionPairings],
      fixedSubjectRules: [...initialFixedSubjectRules],
      timetableVersions: [],
      timetableEntries: [],
      schedulingConfig: { ...initialSchedulingConfig },
      userRole: 'ADMIN',
    };
    return newDb;
  }

  /** Create an isolated in-memory store for tests without reading or writing school data. */
  public static createIsolatedTestInstance(): StorageService {
    return new StorageService(false);
  }

  public setDatabaseWriter(writer: DatabaseWriter | null) {
    this.databaseWriter = writer;
    if (this.cloudRetryTimer) {
      clearTimeout(this.cloudRetryTimer);
      this.cloudRetryTimer = null;
    }
    if (!writer) return;

    if (this.pendingCloudDatabase) {
      // Restore unsynced local edits after the cloud snapshot is loaded, then retry them first.
      this.db = cloneDatabase(this.pendingCloudDatabase);
      this.notifyListeners();
      this.enqueuePendingCloudWrite();
    }
  }

  /** True while a local snapshot still needs to be written to Firebase. */
  public hasPendingCloudSync(): boolean {
    return this.pendingCloudDatabase !== null;
  }

  public initializeDatabase(data: AppDatabase) {
    this.db = this.sanitizeAndMigrate(cloneDatabase(data));
    this.lastPersistedDb = cloneDatabase(this.db);
    this.writeError = null;
    this.persistLocalDatabase(this.db);
    this.notifyListeners();
  }

  private persistLocalDatabase(data: AppDatabase) {
    if (!this.persistLocal) return;
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(LOCAL_DATABASE_KEY, JSON.stringify(data));
    } catch (error) {
      console.warn('Could not save the local database copy:', error);
    }
  }

  private persistPendingCloudDatabase(data: AppDatabase | null) {
    if (!this.persistLocal) return;
    try {
      if (typeof localStorage === 'undefined') return;
      if (data) localStorage.setItem(PENDING_CLOUD_DATABASE_KEY, JSON.stringify(data));
      else localStorage.removeItem(PENDING_CLOUD_DATABASE_KEY);
    } catch (error) {
      console.warn('Could not persist the pending Firebase sync snapshot:', error);
    }
  }

  private scheduleCloudRetry() {
    if (!this.databaseWriter || !this.pendingCloudDatabase || this.cloudRetryTimer) return;
    const delay = Math.min(30 * 60_000, 60_000 * (2 ** Math.min(this.cloudRetryAttempt, 5)));
    this.cloudRetryAttempt += 1;
    this.cloudRetryTimer = setTimeout(() => {
      this.cloudRetryTimer = null;
      this.enqueuePendingCloudWrite();
    }, delay);
  }

  private enqueuePendingCloudWrite() {
    if (!this.databaseWriter || !this.pendingCloudDatabase) return;
    const snapshot = this.pendingCloudDatabase;
    this.writeQueue = this.writeQueue
      .then(async () => {
        if (!this.databaseWriter) return;
        await this.databaseWriter(snapshot);
        if (this.pendingCloudDatabase === snapshot) {
          this.pendingCloudDatabase = null;
          this.persistPendingCloudDatabase(null);
          this.persistLocalDatabase(snapshot);
          this.lastPersistedDb = snapshot;
        }
        this.cloudRetryAttempt = 0;
        const hadError = this.writeError !== null;
        this.writeError = null;
        if (hadError) this.notifyListeners();
        if (this.pendingCloudDatabase) this.enqueuePendingCloudWrite();
      })
      .catch((error: unknown) => {
        this.writeError = error instanceof Error ? error.message : String(error);
        // Keep a recoverable local copy when Firebase is unavailable or over quota.
        if (this.pendingCloudDatabase) this.persistLocalDatabase(this.pendingCloudDatabase);
        this.persistPendingCloudDatabase(this.pendingCloudDatabase);
        console.error('Firebase database write failed; an automatic retry is scheduled:', error);
        this.notifyListeners();
        this.scheduleCloudRetry();
      });
  }

  public getPersistenceError(): string | null {
    return this.writeError;
  }

  /** Wait until all queued database writes have completed. */
  public async waitForPendingWrites(): Promise<void> {
    await this.writeQueue;
  }

  private saveDatabase(data: AppDatabase) {
    if (this.currentRole !== 'ADMIN') {
      if (this.lastPersistedDb) this.db = cloneDatabase(this.lastPersistedDb);
      this.notifyListeners();
      return;
    }

    // Keep max 6 timetable versions and prune entries belonging to removed versions.
    if (data.timetableVersions && data.timetableVersions.length > 6) {
      const activeId = data.timetableVersions.find((v) => v.is_active)?.id;
      const keptVersions = data.timetableVersions.slice(0, 6);
      if (activeId && !keptVersions.some((v) => v.id === activeId)) {
        const activeVer = data.timetableVersions.find((v) => v.id === activeId);
        if (activeVer) keptVersions[keptVersions.length - 1] = activeVer;
      }
      data.timetableVersions = keptVersions;
    }

    if (data.timetableVersions && data.timetableEntries) {
      const validVersionIds = new Set(data.timetableVersions.map((v) => v.id));
      data.timetableEntries = data.timetableEntries.filter((e) => validVersionIds.has(e.version_id));
    }

    if (!this.databaseWriter) {
      this.persistLocalDatabase(data);
      this.lastPersistedDb = cloneDatabase(data);
      this.writeError = null;
      this.notifyListeners();
      return;
    }

    const snapshot = cloneDatabase(data);
    this.pendingCloudDatabase = snapshot;
    this.writeQueue = this.writeQueue.then(() => this.databaseWriter!(snapshot)).then(() => {
      if (this.pendingCloudDatabase === snapshot) {
        this.pendingCloudDatabase = null;
        this.persistPendingCloudDatabase(null);
        this.persistLocalDatabase(snapshot);
        this.lastPersistedDb = snapshot;
      }
      this.cloudRetryAttempt = 0;
      const hadError = this.writeError !== null;
      this.writeError = null;
      if (hadError) this.notifyListeners();
    }).catch((error: unknown) => {
      this.writeError = error instanceof Error ? error.message : String(error);
      if (this.pendingCloudDatabase) this.persistLocalDatabase(this.pendingCloudDatabase);
      this.persistPendingCloudDatabase(this.pendingCloudDatabase);
      console.error('Firebase database write failed; an automatic retry is scheduled:', error);
      this.scheduleCloudRetry();
    });
    this.notifyListeners();
  }

  public subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notifyListeners() {
    queueMicrotask(() => {
      this.listeners.forEach((listener) => {
        try {
          listener();
        } catch (e) {
          console.error('Error in storage subscriber:', e);
        }
      });
    });
  }

  /**
   * Làm sạch toàn bộ dữ liệu Thời khóa biểu đã tạo (các phiên bản và tiết đã xếp)
   * Giữ nguyên toàn bộ cấu hình trường, lớp, giáo viên, môn, phân công PCCM và ràng buộc cố định.
   */
  public clearAllTimetableData(): { clearedVersions: number; clearedEntries: number } {
    const vCount = this.db.timetableVersions?.length || 0;
    const eCount = this.db.timetableEntries?.length || 0;
    this.db.timetableVersions = [];
    this.db.timetableEntries = [];
    if (this.db.academicWeeks) {
      this.db.academicWeeks.forEach((w) => {
        w.version_id = undefined;
      });
    }
    this.saveDatabase(this.db);
    return { clearedVersions: vCount, clearedEntries: eCount };
  }

  /**
   * Nạp trọn bộ dữ liệu chuẩn 16 Lớp & 32 Giáo viên (định mức 18-20 tiết/tuần)
   * Kèm phân công chuyên môn cân đối, 16 phòng học và giáo viên chủ nhiệm đầy đủ.
   */
  public load16Classes32TeachersPreset(): void {
    const { assignments, requirements } = generateInitialAssignments();
    this.db.classes = [...initialClasses];
    this.db.teachers = [...initialTeachers];
    this.db.rooms = [...initialRooms];
    this.db.teachingAssignments = [...assignments];
    this.db.teachingRequirements = [...requirements];
    this.db.teacherAvailability = [...initialTeacherAvailability];
    this.db.classAvailability = [...initialClassAvailability];
    this.db.fixedPeriods = [...initialFixedPeriods];
    this.db.crossSessionPairings = [...initialCrossSessionPairings];
    this.db.fixedSubjectRules = [...initialFixedSubjectRules];
    this.saveDatabase(this.db);
    this.notifyListeners();
  }

  // Getters
  public getDB(): AppDatabase {
    return this.db;
  }

  public getSchoolSettings(): SchoolSettings {
    return this.db.schoolSettings;
  }

  public getAcademicWeeks(): AcademicWeek[] {
    return this.db.academicWeeks;
  }

  public getClasses(): ClassItem[] {
    return this.db.classes;
  }

  public getTeachers(): Teacher[] {
    return this.db.teachers;
  }

  public getSubjects(): Subject[] {
    return this.db.subjects;
  }

  public getRooms(): Room[] {
    return this.db.rooms;
  }

  public getTeachingAssignments(): TeachingAssignment[] {
    return this.db.teachingAssignments;
  }

  public getTeachingRequirements(): TeachingRequirement[] {
    return this.db.teachingRequirements;
  }

  public getTeacherAvailability(): TeacherAvailability[] {
    return this.db.teacherAvailability;
  }

  public getClassAvailability(): ClassAvailability[] {
    return this.db.classAvailability;
  }

  public getFixedPeriods(): FixedPeriod[] {
    return this.db.fixedPeriods;
  }

  public getTimetableVersions(): TimetableVersion[] {
    return this.db.timetableVersions;
  }

  public getTimetableEntries(versionId?: string): TimetableEntry[] {
    let list: TimetableEntry[];
    if (!versionId) {
      const selectedVersion = this.db.timetableVersions.find((v) => v.is_active) || this.db.timetableVersions[0];
      if (!selectedVersion) {
        list = this.db.timetableEntries;
      } else {
        // If no schedule has passed validation yet, show only the newest draft
        // instead of combining every failed attempt into one inflated count.
        list = this.db.timetableEntries.filter((e) => e.version_id === selectedVersion.id);
      }
    } else {
      list = this.db.timetableEntries.filter((e) => e.version_id === versionId);
    }

    const uniqueMap = new Map<string, TimetableEntry>();
    const seenIds = new Set<string>();
    list.forEach((e) => {
      if (!e || !e.id || seenIds.has(e.id)) return;
      const pattern = e.academic_week_pattern || 'EVERY';
      const key = `${e.class_id}_${e.day_of_week}_${e.session}_${e.period}_${pattern}`;
      if (!uniqueMap.has(key)) {
        uniqueMap.set(key, e);
        seenIds.add(e.id);
      }
    });
    return Array.from(uniqueMap.values());
  }

  public getSchedulingConfig(): SchedulingConfig {
    return this.db.schedulingConfig;
  }

  public getUserRole(): UserRole {
    return this.currentRole || 'VIEWER';
  }

  // Mutators
  public updateSchoolSettings(settings: Partial<SchoolSettings>) {
    this.db.schoolSettings = {
      ...this.db.schoolSettings,
      ...settings,
      updated_at: new Date().toISOString(),
    };
    this.saveDatabase(this.db);
  }

  public setUserRole(role: UserRole) {
    this.currentRole = role;
    this.notifyListeners();
  }

  public updateSchedulingConfig(config: Partial<SchedulingConfig>) {
    this.db.schedulingConfig = { ...this.db.schedulingConfig, ...config };
    this.saveDatabase(this.db);
  }

  // Classes CRUD
  public saveClass(item: ClassItem) {
    const index = this.db.classes.findIndex((c) => c.id === item.id);
    if (index >= 0) {
      this.db.classes[index] = { ...item, updated_at: new Date().toISOString() };
    } else {
      this.db.classes.push({
        ...item,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    this.saveDatabase(this.db);
  }

  public deleteMultipleClasses(classIds: string[]) {
    if (!classIds || classIds.length === 0) return;
    const idSet = new Set(classIds);

    // 1. Remove classes
    this.db.classes = this.db.classes.filter((c) => !idSet.has(c.id));

    // 2. Identify & remove assignments of these classes
    const removedAsgIds = new Set(
      this.db.teachingAssignments.filter((a) => idSet.has(a.class_id)).map((a) => a.id)
    );
    this.db.teachingAssignments = this.db.teachingAssignments.filter((a) => !idSet.has(a.class_id));

    // 3. Remove teaching requirements for these assignments
    this.db.teachingRequirements = this.db.teachingRequirements.filter(
      (r) => !removedAsgIds.has(r.assignment_id)
    );

    // 4. Remove class availability rules
    this.db.classAvailability = this.db.classAvailability.filter((ca) => !idSet.has(ca.class_id));

    // 5. Remove timetable entries of these classes (clean up timetable)
    this.db.timetableEntries = this.db.timetableEntries.filter((e) => !idSet.has(e.class_id));

    // 6. Save and notify all listeners immediately
    this.saveDatabase(this.db);
  }

  public deleteClass(classId: string) {
    this.deleteMultipleClasses([classId]);
  }

  // Teachers CRUD
  public saveTeacher(item: Teacher) {
    const index = this.db.teachers.findIndex((t) => t.id === item.id);
    if (index >= 0) {
      this.db.teachers[index] = { ...item, updated_at: new Date().toISOString() };
    } else {
      this.db.teachers.push({
        ...item,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    this.saveDatabase(this.db);
  }

  public deleteMultipleTeachers(teacherIds: string[]) {
    if (!teacherIds || teacherIds.length === 0) return;
    const idSet = new Set(teacherIds);

    // 1. Remove teachers
    this.db.teachers = this.db.teachers.filter((t) => !idSet.has(t.id));

    // 2. Identify & remove assignments of these teachers
    const removedAsgIds = new Set(
      this.db.teachingAssignments.filter((a) => idSet.has(a.teacher_id)).map((a) => a.id)
    );
    this.db.teachingAssignments = this.db.teachingAssignments.filter((a) => !idSet.has(a.teacher_id));

    // 3. Remove teaching requirements for these assignments
    this.db.teachingRequirements = this.db.teachingRequirements.filter(
      (r) => !removedAsgIds.has(r.assignment_id)
    );

    // 4. Remove teacher availability schedules
    this.db.teacherAvailability = this.db.teacherAvailability.filter((ta) => !idSet.has(ta.teacher_id));

    // 5. Remove timetable entries taught by these teachers (clean up timetable)
    this.db.timetableEntries = this.db.timetableEntries.filter((e) => !idSet.has(e.teacher_id));

    // 6. Unset homeroom_teacher_id in classes if they were homeroom teachers
    this.db.classes.forEach((c) => {
      if (c.homeroom_teacher_id && idSet.has(c.homeroom_teacher_id)) {
        c.homeroom_teacher_id = undefined;
      }
    });

    // 7. Save and notify all listeners immediately
    this.saveDatabase(this.db);
  }

  public deleteTeacher(teacherId: string) {
    this.deleteMultipleTeachers([teacherId]);
  }

  // Subjects CRUD
  public saveSubject(item: Subject) {
    const index = this.db.subjects.findIndex((s) => s.id === item.id);
    if (index >= 0) {
      this.db.subjects[index] = { ...item, updated_at: new Date().toISOString() };
    } else {
      this.db.subjects.push({
        ...item,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }

    // Strictly sync teachingRequirements for this subject's assignments
    const subjectAssignments = this.db.teachingAssignments.filter((a) => a.subject_id === item.id);
    const asgIds = new Set(subjectAssignments.map((a) => a.id));
    this.db.teachingRequirements.forEach((req) => {
      if (asgIds.has(req.assignment_id)) {
        req.allowed_session = item.allowed_session;
        req.preferred_session = item.preferred_session;
        req.allow_double_period = item.allow_double_period;
        req.max_periods_per_session = item.max_periods_per_session;
      }
    });

    this.saveDatabase(this.db);
  }

  /**
   * Save PPCT (Phân phối chương trình) matrix per subject and grade
   */
  public saveCurriculumDistribution(matrix: Record<string, Record<number, number>>) {
    Object.entries(matrix).forEach(([subId, gradeMap]) => {
      const sub = this.db.subjects.find((s) => s.id === subId);
      if (sub) {
        sub.periods_per_grade = { ...sub.periods_per_grade, ...gradeMap };
        sub.updated_at = new Date().toISOString();
      }
    });
    this.saveDatabase(this.db);
  }

  /**
   * Apply PPCT to all class assignments based on each class's grade
   */
  public applyPPCTToAssignments(): { updatedCount: number } {
    const classMap = new Map(this.db.classes.map((c) => [c.id, c]));
    const subMap = new Map(this.db.subjects.map((s) => [s.id, s]));
    let count = 0;

    this.db.teachingAssignments.forEach((asg) => {
      const cls = classMap.get(asg.class_id);
      const sub = subMap.get(asg.subject_id);
      if (cls && sub && sub.periods_per_grade) {
        const gradePeriods = sub.periods_per_grade[cls.grade] ?? sub.default_periods_per_week ?? asg.periods_per_week;
        if (asg.periods_per_week !== gradePeriods) {
          asg.periods_per_week = gradePeriods;
          count++;
        }
        // Also update matching requirement
        const req = this.db.teachingRequirements.find((r) => r.assignment_id === asg.id);
        if (req) {
          req.periods_per_cycle = gradePeriods;
          req.allowed_session = sub.allowed_session;
          req.preferred_session = sub.preferred_session;
        }
      }
    });

    this.saveDatabase(this.db);
    return { updatedCount: count };
  }

  /**
   * Reset PPCT to standard Ministry of Education GDPT 2018 values
   */
  public resetPPCTToDefault(): void {
    const initialMap = new Map(initialSubjects.map((s) => [s.id, s]));
    const initialCodeMap = new Map(initialSubjects.map((s) => [s.subject_code, s]));

    this.db.subjects.forEach((sub) => {
      const init = initialMap.get(sub.id) || initialCodeMap.get(sub.subject_code);
      if (init && init.periods_per_grade) {
        sub.periods_per_grade = { ...init.periods_per_grade };
        sub.default_periods_per_week = init.default_periods_per_week;
        sub.allowed_session = init.allowed_session;
        sub.preferred_session = init.preferred_session;
      }
    });

    this.applyPPCTToAssignments();
    this.saveDatabase(this.db);
  }

  public deleteMultipleSubjects(subjectIds: string[]) {
    if (!subjectIds || subjectIds.length === 0) return;
    const idSet = new Set(subjectIds);

    // 1. Remove subjects
    this.db.subjects = this.db.subjects.filter((s) => !idSet.has(s.id));

    // 2. Identify & remove assignments of these subjects
    const removedAsgIds = new Set(
      this.db.teachingAssignments.filter((a) => idSet.has(a.subject_id)).map((a) => a.id)
    );
    this.db.teachingAssignments = this.db.teachingAssignments.filter((a) => !idSet.has(a.subject_id));

    // 3. Remove teaching requirements for these assignments
    this.db.teachingRequirements = this.db.teachingRequirements.filter(
      (r) => !removedAsgIds.has(r.assignment_id)
    );

    // 4. Remove timetable entries of these subjects (clean up timetable)
    this.db.timetableEntries = this.db.timetableEntries.filter((e) => !idSet.has(e.subject_id));

    // 5. Remove fixed subject rules referencing these subjects
    if (this.db.fixedSubjectRules) {
      this.db.fixedSubjectRules = this.db.fixedSubjectRules.filter((r) => !idSet.has(r.subject_id));
    }

    // 6. Clean up teachers' main_subject_id if referencing deleted subject
    this.db.teachers.forEach((t) => {
      if (t.main_subject_id && idSet.has(t.main_subject_id)) {
        t.main_subject_id = undefined;
      }
    });

    // 7. Save and notify all listeners immediately
    this.saveDatabase(this.db);
  }

  public deleteSubject(subjectId: string) {
    this.deleteMultipleSubjects([subjectId]);
  }

  // Rooms CRUD
  public saveRoom(item: Room) {
    const index = this.db.rooms.findIndex((r) => r.id === item.id);
    if (index >= 0) {
      this.db.rooms[index] = { ...item, updated_at: new Date().toISOString() };
    } else {
      this.db.rooms.push({
        ...item,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
    }
    this.saveDatabase(this.db);
  }

  public deleteRoom(roomId: string) {
    this.db.rooms = this.db.rooms.filter((r) => r.id !== roomId);
    this.saveDatabase(this.db);
  }

  // Assignments & Requirements CRUD
  public saveAssignment(assignment: TeachingAssignment, requirement?: Partial<TeachingRequirement>) {
    const aIndex = this.db.teachingAssignments.findIndex((a) => a.id === assignment.id);
    if (aIndex >= 0) {
      this.db.teachingAssignments[aIndex] = assignment;
    } else {
      this.db.teachingAssignments.push(assignment);
    }

    const reqId = requirement?.id || `req-${assignment.id}`;
    const rIndex = this.db.teachingRequirements.findIndex((r) => r.assignment_id === assignment.id);
    const fullReq: TeachingRequirement = {
      id: reqId,
      assignment_id: assignment.id,
      periods_per_cycle: requirement?.periods_per_cycle ?? assignment.periods_per_week,
      week_pattern: requirement?.week_pattern ?? 'EVERY_WEEK',
      allow_double_period: requirement?.allow_double_period ?? false,
      max_periods_per_session: requirement?.max_periods_per_session ?? 2,
      allowed_session: requirement?.allowed_session ?? 'BOTH',
      preferred_session: requirement?.preferred_session ?? 'NONE',
      room_id: requirement?.room_id,
      notes: requirement?.notes,
    };

    if (rIndex >= 0) {
      this.db.teachingRequirements[rIndex] = fullReq;
    } else {
      this.db.teachingRequirements.push(fullReq);
    }

    this.saveDatabase(this.db);
  }

  public deleteAssignment(assignmentId: string) {
    this.deleteMultipleAssignments([assignmentId]);
  }

  public deleteMultipleAssignments(assignmentIds: string[]) {
    if (!assignmentIds || assignmentIds.length === 0) return;
    const idSet = new Set(assignmentIds);
    this.db.teachingAssignments = this.db.teachingAssignments.filter((a) => !idSet.has(a.id));
    this.db.teachingRequirements = this.db.teachingRequirements.filter((r) => !idSet.has(r.assignment_id));
    this.saveDatabase(this.db);
  }

  /**
   * Gán GVCN và phòng học cho lớp còn thiếu. Danh sách giáo viên do người dùng quản lý,
   * không tự sinh giáo viên giả khi tính thấy thiếu định mức.
   */
  public ensureResourcesForClasses(): void {
    if (this.db.classes.length === 0) return;

    let modified = false;

    // 1. Phân bổ Giáo viên chủ nhiệm riêng biệt cho từng lớp
    // Giáo viên chủ nhiệm cần sẵn sàng cho Chào cờ đầu tuần.
    const validHomeroomCandidates = this.db.teachers.filter((t) => {
      const isOffMonMorn = this.db.teacherAvailability.some(
        (ta) =>
          ta.teacher_id === t.id &&
          ta.day_of_week === 'MON' &&
          (ta.session === 'MORNING' || ta.session === 'ALL_DAY') &&
          ta.availability === 'UNAVAILABLE'
      );
      return !isOffMonMorn;
    });

    const hrPool = validHomeroomCandidates.length > 0 ? validHomeroomCandidates : this.db.teachers;

    this.db.classes.forEach((cls, idx) => {
      if (!cls.homeroom_teacher_id && hrPool.length > 0) {
        cls.homeroom_teacher_id = hrPool[idx % hrPool.length].id;
        modified = true;
      }
    });

    // 2. Không tự thêm giáo viên khi thiếu định mức; chỉ phân công trong danh sách
    // giáo viên hiện có để tránh sinh ra các hồ sơ GVxx không có người thật.
    const classCount = this.db.classes.length;

    // 3. Đảm bảo phòng học chuyên dụng đáp ứng số lượng lớp
    const gdtcRooms = this.db.rooms.filter((r) => r.active && r.room_type === 'SAN_GDTC');
    if (classCount > 8 && gdtcRooms.length < 2) {
      this.db.rooms.push({
        id: `room-san-2`,
        room_code: 'SAN_GDTC_2',
        room_name: 'Sân tập Thể dục Thể thao 2 (Khu B)',
        room_type: 'SAN_GDTC',
        capacity: 100,
        is_specialized: true,
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      modified = true;
    }

    const tinRooms = this.db.rooms.filter((r) => r.active && r.room_type === 'PM_TIN');
    if (classCount > 8 && tinRooms.length < 2) {
      this.db.rooms.push({
        id: `room-pm-2`,
        room_code: 'PM02',
        room_name: 'Phòng máy tính Tin học 2',
        room_type: 'PM_TIN',
        capacity: 45,
        is_specialized: true,
        active: true,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      modified = true;
    }

    // 4. Đảm bảo mọi lớp đều có phòng học cố định
    this.db.classes.forEach((cls, idx) => {
      if (!cls.fixed_room_id) {
        let room = this.db.rooms.find(
          (r) => r.room_name.includes(cls.class_name) || r.room_code === `PH${cls.class_code}`
        );
        if (!room) {
          const roomCode = `PH${String(idx + 1).padStart(2, '0')}`;
          room = this.db.rooms.find((r) => r.room_code === roomCode);
          if (!room) {
            const newRoom: Room = {
              id: `room-${cls.id}`,
              room_code: roomCode,
              room_name: `Phòng học ${cls.class_name}`,
              room_type: 'STANDARD',
              capacity: cls.student_count || 45,
              is_specialized: false,
              active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            this.db.rooms.push(newRoom);
            room = newRoom;
          }
        }
        cls.fixed_room_id = room.id;
        modified = true;
      }
    });

    if (modified) {
      this.saveDatabase(this.db);
    }
  }

  /**
   * Tự động sinh mẫu phân công chuyên môn (PCCM) chuẩn GDPT 2018
   * Gán giáo viên giảng dạy phù hợp theo tổ bộ môn / môn chính và định mức PPCT của từng khối
   */
  public generateSampleAssignments(overwrite: boolean = false): { createdCount: number } {
    if (this.db.classes.length === 0 || this.db.subjects.length === 0) {
      return { createdCount: 0 };
    }

    // Đảm bảo đủ tài nguyên (GV, phòng, GVCN) trước khi phân bổ
    this.ensureResourcesForClasses();

    if (overwrite) {
      this.db.teachingAssignments = [];
      this.db.teachingRequirements = [];
    }

    // Existing assignments map (class_id + '_' + subject_id)
    const existingMap = new Set(
      this.db.teachingAssignments.map((a) => `${a.class_id}_${a.subject_id}`)
    );

    // Track total periods assigned per teacher to balance workload
    const teacherLoad = new Map<string, number>();
    this.db.teachers.forEach((t) => teacherLoad.set(t.id, 0));
    this.db.teachingAssignments.forEach((a) => {
      const current = teacherLoad.get(a.teacher_id) || 0;
      teacherLoad.set(a.teacher_id, current + a.periods_per_week);
    });

    let count = 0;

    // For each class and subject, assign if not already existing
    this.db.classes.forEach((cls) => {
      this.db.subjects.forEach((sub) => {
        const key = `${cls.id}_${sub.id}`;
        if (!existingMap.has(key)) {
          // Determine periods for this class grade
          const periods = sub.periods_per_grade?.[cls.grade] ?? sub.default_periods_per_week ?? 2;
          if (periods <= 0) return;

          // Find candidate teachers:
          // 1. Teachers with main_subject_id === sub.id
          let candidates = this.db.teachers.filter((t) => t.active && t.main_subject_id === sub.id);
          // 2. If none, teachers whose department matches subject.department
          if (candidates.length === 0) {
            candidates = this.db.teachers.filter(
              (t) => t.active && (t.department === sub.department || sub.department.includes(t.department))
            );
          }
          // 3. Fallback: all active teachers
          if (candidates.length === 0) {
            candidates = this.db.teachers.filter((t) => t.active);
          }

          if (candidates.length === 0) return;

          // Pick candidate with minimum current load
          candidates.sort((a, b) => {
            const loadA = teacherLoad.get(a.id) || 0;
            const loadB = teacherLoad.get(b.id) || 0;
            return loadA - loadB;
          });

          let chosenTeacher = candidates[0];
          // Đối với môn HĐTN, ưu tiên tuyệt đối Giáo viên chủ nhiệm của lớp đó phụ trách
          if ((sub.id === 'sub-hdtn' || sub.subject_code === 'HDTN') && cls.homeroom_teacher_id) {
            const hrTeacher = this.db.teachers.find((t) => t.id === cls.homeroom_teacher_id);
            if (hrTeacher && hrTeacher.active) {
              chosenTeacher = hrTeacher;
            }
          }
          const asgId = `asg-${cls.id}-${sub.subject_code.toLowerCase()}`;

          const asg: TeachingAssignment = {
            id: asgId,
            class_id: cls.id,
            teacher_id: chosenTeacher.id,
            subject_id: sub.id,
            periods_per_week: periods,
            notes: `Mẫu phân công chuẩn GDPT 2018 (Khối ${cls.grade})`,
            active: true,
          };

          this.db.teachingAssignments.push(asg);

          // Add teaching requirement
          const req: TeachingRequirement = {
            id: `req-${asgId}`,
            assignment_id: asgId,
            periods_per_cycle: periods,
            week_pattern: 'EVERY_WEEK',
            allow_double_period: sub.allow_double_period ?? false,
            max_periods_per_session: sub.max_periods_per_session ?? 2,
            allowed_session: sub.allowed_session ?? 'BOTH',
            preferred_session: sub.preferred_session ?? 'NONE',
            room_id: sub.requires_room ? this.db.rooms.find((r) => r.room_type === sub.room_type_required)?.id : undefined,
          };
          this.db.teachingRequirements.push(req);

          // Update load and key
          existingMap.add(key);
          const currentLoad = teacherLoad.get(chosenTeacher.id) || 0;
          teacherLoad.set(chosenTeacher.id, currentLoad + periods);
          count++;
        }
      });
    });

    // Ensure every class has an assigned classroom
    this.db.classes.forEach((cls, idx) => {
      if (!cls.fixed_room_id) {
        let room = this.db.rooms.find((r) => r.room_name.includes(cls.class_name) || r.room_code === `PH${cls.class_code}`);
        if (!room) {
          const roomCode = `PH${String(idx + 1).padStart(2, '0')}`;
          room = this.db.rooms.find((r) => r.room_code === roomCode);
          if (!room) {
            const newRoom: Room = {
              id: `room-${cls.id}`,
              room_code: roomCode,
              room_name: `Phòng học ${cls.class_name}`,
              room_type: 'STANDARD',
              capacity: cls.student_count || 45,
              is_specialized: false,
              active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
            };
            this.db.rooms.push(newRoom);
            room = newRoom;
          }
        }
        cls.fixed_room_id = room.id;
      }
    });

    this.saveDatabase(this.db);
    return { createdCount: count };
  }

  // Teacher Availability
  public setTeacherAvailability(item: TeacherAvailability) {
    if (item.session === 'ALL_DAY' && item.availability === 'UNAVAILABLE') {
      const conflicts = this.validateTeacherDayOffSchedule([{ teacher_id: item.teacher_id, day: item.day_of_week }], false);
      if (conflicts.length > 0) throw new Error(conflicts[0]);
    }
    const index = this.db.teacherAvailability.findIndex(
      (ta) => ta.teacher_id === item.teacher_id && ta.day_of_week === item.day_of_week && ta.session === item.session
    );
    if (index >= 0) {
      this.db.teacherAvailability[index] = item;
    } else {
      this.db.teacherAvailability.push(item);
    }
    this.saveDatabase(this.db);
  }

  public removeTeacherAvailability(id: string) {
    this.db.teacherAvailability = this.db.teacherAvailability.filter((ta) => ta.id !== id);
    this.saveDatabase(this.db);
  }

  /**
   * Đề xuất ngày nghỉ cho giáo viên đủ điều kiện, đồng thời giữ ít nhất một giáo viên
   * của mỗi tổ sẵn sàng giảng dạy trong từng ngày học.
   * Cân đối theo:
   * 1. Giáo viên chủ nhiệm: tránh nghỉ Thứ 2 (Chào cờ/HĐTN)
   * 2. Rải đều các ngày nghỉ giữa các giáo viên trong cùng Tổ bộ môn
   * 3. Rải đều các ngày nghỉ trong toàn trường
   * 4. Kiểm tra tải tiết giảng dạy (Đảm bảo các ngày còn lại không bị vượt quá định mức tiết/ngày)
   */
  /**
   * THUẬT TOÁN ĐỀ XUẤT NGÀY NGHỈ CHUYÊN MÔN CHO GIÁO VIÊN (BẢO ĐẢM 100% ĐỦ GIÁO VIÊN GIẢNG DẠY):
   * 1. RÀNG BUỘC CÔNG SUẤT TỔ CHUYÊN MÔN (Department Capacity Constraint):
   *    - Tuyệt đối không để tất cả giáo viên trong cùng một tổ/bộ môn nghỉ trùng cùng 1 ngày (tránh thiếu giáo viên bộ môn).
   *    - Với tổ có N giáo viên, mỗi ngày chỉ cho phép tối đa floor((N - 1) / 2) giáo viên nghỉ (hoặc tối đa 1 GV nếu N <= 2).
   * 2. RÀNG BUỘC GIÁO VIÊN CHỦ NHIỆM (Homeroom Integrity):
   *    - GVCN cần có mặt Thứ 2 (Chào cờ, HĐTN); các ngày còn lại có thể đề xuất nghỉ.
   * 3. RÀNG BUỘC ĐỊNH MỨC TIẾT GIẢNG DẠY (Teaching Load Feasibility):
   *    - Kiểm tra số tiết/tuần của từng GV: Đảm bảo các ngày còn lại đủ khả năng gánh tải (<= 5 tiết/ngày).
   * 4. PHÂN BỔ CÂN BẰNG TOÀN TRƯỜNG:
   *    - Số lượng giáo viên nghỉ trên toàn trường rải đều từ Thứ 2 đến Thứ 6/7, không dồn cục vào bất kỳ ngày nào.
   */
  public suggestTeacherDaysOff(options?: { onlyUnassigned?: boolean }): TeacherDayOffSuggestion[] {
    const teachers = this.db.teachers.filter((t) => t.active);
    const classes = this.db.classes.filter((c) => c.active);
    const assignments = this.db.teachingAssignments.filter((a) => a.active);
    const schoolDays = this.db.schoolSettings.school_days || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    const hdtnSubjectIds = new Set(this.db.subjects.filter((subject) =>
      subject.id === 'sub-hdtn' || subject.subject_code?.toUpperCase() === 'HDTN' || subject.subject_name.toLowerCase().includes('trải nghiệm')
    ).map((subject) => subject.id));
    const hdtnTeacherIds = new Set(assignments.filter((assignment) => hdtnSubjectIds.has(assignment.subject_id)).map((assignment) => assignment.teacher_id));

    // 1. Map homeroom class per teacher
    const homeroomMap = new Map<string, ClassItem>();
    classes.forEach((c) => {
      if (c.homeroom_teacher_id) {
        homeroomMap.set(c.homeroom_teacher_id, c);
      }
    });

    // 2. Map total periods assigned per teacher
    const teacherPeriodsMap = new Map<string, number>();
    teachers.forEach((t) => teacherPeriodsMap.set(t.id, 0));
    assignments.forEach((a) => {
      const cur = teacherPeriodsMap.get(a.teacher_id) || 0;
      teacherPeriodsMap.set(a.teacher_id, cur + a.periods_per_week);
    });

    // 3. Map current all-day unavailable day of week if any
    const currentDayOffMap = new Map<string, DayOfWeek>();
    this.db.teacherAvailability.forEach((ta) => {
      if (ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE') {
        currentDayOffMap.set(ta.teacher_id, ta.day_of_week);
      }
    });

    // 4. Track day off count per day across the school and per department
    const schoolDayCounts: Record<string, number> = {};
    schoolDays.forEach((d) => (schoolDayCounts[d] = 0));

    const departmentDayCounts: Record<string, Record<string, number>> = {};

    // Group teachers by department
    const deptGroups = new Map<string, Teacher[]>();
    teachers.forEach((t) => {
      const dept = t.department || 'Bộ môn Chung';
      const list = deptGroups.get(dept) || [];
      list.push(t);
      deptGroups.set(dept, list);
    });

    // Initialize department counters
    deptGroups.forEach((_, deptName) => {
      departmentDayCounts[deptName] = {};
      schoolDays.forEach((d) => (departmentDayCounts[deptName][d] = 0));
    });

    // Existing days are fixed only when generating suggestions for unassigned teachers.
    if (options?.onlyUnassigned) teachers.forEach((t) => {
      const cur = currentDayOffMap.get(t.id);
      if (cur && schoolDayCounts[cur] !== undefined && !(cur === 'MON' && hdtnTeacherIds.has(t.id))) {
        schoolDayCounts[cur]++;
        const dept = t.department || 'Bộ môn Chung';
        if (departmentDayCounts[dept]) {
          departmentDayCounts[dept][cur] = (departmentDayCounts[dept][cur] || 0) + 1;
        }
      }
    });

    const suggestions: TeacherDayOffSuggestion[] = [];

    // Sort departments: prioritize smaller departments first (e.g. 1-2 teachers) so they get optimal days without conflict
    const sortedDeptEntries = Array.from(deptGroups.entries()).sort((a, b) => a[1].length - b[1].length);

    sortedDeptEntries.forEach(([deptName, deptTeachers]) => {
      const deptSize = deptTeachers.length;
      // Max teachers in this department allowed off on same day
      const maxDeptOffPerDay = deptSize <= 1 ? 0 : Math.min(deptSize - 1, Math.max(1, Math.floor(deptSize / 2)));

      // Sort teachers within department: GVCN first (stricter constraints), then heavy load teachers
      const sortedTeachers = [...deptTeachers].sort((a, b) => {
        const isHomeroomA = homeroomMap.has(a.id) ? 1 : 0;
        const isHomeroomB = homeroomMap.has(b.id) ? 1 : 0;
        if (isHomeroomA !== isHomeroomB) return isHomeroomB - isHomeroomA;

        const loadA = teacherPeriodsMap.get(a.id) || 0;
        const loadB = teacherPeriodsMap.get(b.id) || 0;
        return loadB - loadA;
      });

      sortedTeachers.forEach((teacher) => {
        const homeroomClass = homeroomMap.get(teacher.id);
        const isHomeroom = !!homeroomClass;
        const teachesHdtn = hdtnTeacherIds.has(teacher.id);
        const totalPeriods = teacherPeriodsMap.get(teacher.id) || 0;
        const existingDayOff = currentDayOffMap.get(teacher.id);
        const existingDayOffAllowed = !!existingDayOff && !(existingDayOff === 'MON' && (isHomeroom || teachesHdtn));

        if (deptSize === 1) {
          const allowedFallback = schoolDays.find((day) => !(day === 'MON' && (isHomeroom || teachesHdtn)));
          suggestions.push({
            teacher_id: teacher.id,
            teacher_code: teacher.teacher_code,
            full_name: teacher.full_name,
            department: teacher.department,
            is_homeroom: isHomeroom,
            homeroom_class_code: homeroomClass?.class_code,
            total_periods: totalPeriods,
            teaches_hdtn: teachesHdtn,
            current_day_off: existingDayOff,
            suggested_day_off: existingDayOffAllowed ? existingDayOff : allowedFallback || 'WED',
            can_take_day_off: false,
            alternative_days: [],
            reason: `Tổ ${deptName} chỉ có 1 giáo viên; không thể xếp nghỉ trọn ngày mà vẫn bảo đảm có giáo viên môn này mỗi ngày.`,
          });
          return;
        }

        if (options?.onlyUnassigned && existingDayOffAllowed) {
          suggestions.push({
            teacher_id: teacher.id,
            teacher_code: teacher.teacher_code,
            full_name: teacher.full_name,
            department: teacher.department,
            is_homeroom: isHomeroom,
            homeroom_class_code: homeroomClass?.class_code,
            total_periods: totalPeriods,
            teaches_hdtn: teachesHdtn,
            current_day_off: existingDayOff,
            suggested_day_off: existingDayOff,
            can_take_day_off: true,
            alternative_days: schoolDays.filter((d) => d !== existingDayOff && !(d === 'MON' && (isHomeroom || teachesHdtn))),
            reason: `Đã có lịch nghỉ ngày ${existingDayOff} do giáo viên hoặc trường xếp trước đó`,
          });
          return;
        }

        // Determine candidate days
        let candidateDays = [...schoolDays].filter((day) =>
          (departmentDayCounts[deptName][day] || 0) < maxDeptOffPerDay && !(day === 'MON' && teachesHdtn)
        );

        // Rule for Homeroom: avoid MON when supervising assembly or Monday activities.
        if (isHomeroom) {
          candidateDays = candidateDays.filter((d) => d !== 'MON');
          if (candidateDays.length === 0) {
            candidateDays = schoolDays.filter((d) => d !== 'MON');
          }
        }

        // Pedagogical priority for middle of week
        const dayPriorityOrder: Record<string, number> = {
          WED: 1,
          THU: 2,
          TUE: 3,
          FRI: 4,
          SAT: 5,
          MON: 6,
        };

        // Score each candidate day
        candidateDays.sort((dayA, dayB) => {
          const deptCountA = departmentDayCounts[deptName][dayA] || 0;
          const deptCountB = departmentDayCounts[deptName][dayB] || 0;

          // 1. Department limit strictly enforced: days exceeding capacity get heavily penalized
          // 2. Least department collision
          if (deptCountA !== deptCountB) return deptCountA - deptCountB;

          // 3. School-wide balance
          const schoolA = schoolDayCounts[dayA] || 0;
          const schoolB = schoolDayCounts[dayB] || 0;
          if (schoolA !== schoolB) return schoolA - schoolB;

          // 4. Middle of week preference
          return (dayPriorityOrder[dayA] || 99) - (dayPriorityOrder[dayB] || 99);
        });

        const canTakeDayOff = candidateDays.length > 0;
        const safeFallbackDay = schoolDays.find((day) => !(day === 'MON' && (teachesHdtn || isHomeroom)));
        const chosenDay = candidateDays[0] || (existingDayOffAllowed ? existingDayOff : undefined) || safeFallbackDay || 'WED';
        const altDays = candidateDays.filter((d) => d !== chosenDay);

        // Update tracking counters
        if (canTakeDayOff) {
          departmentDayCounts[deptName][chosenDay] = (departmentDayCounts[deptName][chosenDay] || 0) + 1;
          schoolDayCounts[chosenDay] = (schoolDayCounts[chosenDay] || 0) + 1;
        }

        // Friendly explanatory reason
        let reason = '';
        if (!canTakeDayOff) {
          reason = `Tổ ${deptName} đã đạt giới hạn nghỉ ngày trong khi vẫn phải duy trì giáo viên trực dạy.`;
        } else if (isHomeroom && teachesHdtn) {
          reason = `GVCN dạy HĐTN: tránh nghỉ Thứ 2 ➔ Đề xuất nghỉ ${chosenDay}.`;
        } else if (teachesHdtn) {
          reason = `Được phân công dạy HĐTN: không xếp nghỉ Thứ 2 ➔ Đề xuất nghỉ ${chosenDay}.`;
        } else if (isHomeroom) {
          reason = `GVCN ${homeroomClass.class_code}: Tránh T2 (Chào cờ/HĐTN) ➔ Xếp nghỉ ${chosenDay} (Đủ GV dạy)`;
        } else if (deptSize <= 2) {
          reason = `Tổ ${deptName} (${deptSize} GV): So le 100% không trùng ngày ➔ Đề xuất nghỉ ${chosenDay}`;
        } else {
          reason = `Tổ ${deptName}: Cân đối công suất giảng dạy ➔ Nghỉ ${chosenDay} (Đảm bảo luôn có GV trực dạy)`;
        }

        suggestions.push({
          teacher_id: teacher.id,
          teacher_code: teacher.teacher_code,
          full_name: teacher.full_name,
          department: teacher.department,
          is_homeroom: isHomeroom,
          homeroom_class_code: homeroomClass?.class_code,
          total_periods: totalPeriods,
          teaches_hdtn: teachesHdtn,
          current_day_off: existingDayOff,
          suggested_day_off: chosenDay,
          can_take_day_off: canTakeDayOff,
          alternative_days: altDays,
          reason,
        });
      });
    });

    return suggestions;
  }

  /**
   * Áp dụng các ngày nghỉ đề xuất vào cơ sở dữ liệu lịch bận/rảnh giáo viên
   */
  public applyTeacherDaysOff(
    items: { teacher_id: string; day: DayOfWeek }[],
    clearExistingAllDayOff: boolean = false
  ): { appliedCount: number; conflicts: string[] } {
    if (!items || items.length === 0) return { appliedCount: 0, conflicts: [] };

    const conflicts = this.validateTeacherDayOffSchedule(items, clearExistingAllDayOff);
    if (conflicts.length > 0) return { appliedCount: 0, conflicts };

    const targetTeacherIds = new Set(items.map((i) => i.teacher_id));

    // If requested, clean existing ALL_DAY unavailable records for these teachers
    if (clearExistingAllDayOff) {
      this.db.teacherAvailability = this.db.teacherAvailability.filter(
        (ta) => !(targetTeacherIds.has(ta.teacher_id) && ta.session === 'ALL_DAY')
      );
    }

    let count = 0;
    items.forEach(({ teacher_id, day }) => {
      // Remove any conflicting record for this teacher and this day
      this.db.teacherAvailability = this.db.teacherAvailability.filter(
        (ta) => !(ta.teacher_id === teacher_id && ta.day_of_week === day)
      );

      // Add ALL_DAY off
      const newItem: TeacherAvailability = {
        id: `ta-dayoff-${teacher_id}-${day}-${Date.now()}`,
        teacher_id,
        day_of_week: day,
        session: 'ALL_DAY',
        availability: 'UNAVAILABLE',
      };
      this.db.teacherAvailability.push(newItem);
      count++;
    });

    this.saveDatabase(this.db);
    return { appliedCount: count, conflicts: [] };
  }

  public validateTeacherDayOffSchedule(
    items: { teacher_id: string; day: DayOfWeek }[],
    clearExistingAllDayOff: boolean = false
  ): string[] {
    const activeTeachers = this.db.teachers.filter((teacher) => teacher.active);
    const hdtnSubjectIds = new Set(this.db.subjects.filter((subject) =>
      subject.id === 'sub-hdtn' || subject.subject_code?.toUpperCase() === 'HDTN' || subject.subject_name.toLowerCase().includes('trải nghiệm')
    ).map((subject) => subject.id));
    const hdtnTeacherIds = new Set(this.db.teachingAssignments.filter((assignment) => assignment.active && hdtnSubjectIds.has(assignment.subject_id)).map((assignment) => assignment.teacher_id));
    const homeroomTeacherIds = new Set(this.db.classes.filter((classItem) => classItem.active && classItem.homeroom_teacher_id).map((classItem) => classItem.homeroom_teacher_id!));
    const targetIds = new Set(items.map((item) => item.teacher_id));
    const dayOffByTeacher = new Map<string, Set<DayOfWeek>>();

    this.db.teacherAvailability.forEach((record) => {
      if (record.session !== 'ALL_DAY' || record.availability !== 'UNAVAILABLE') return;
      if (clearExistingAllDayOff && targetIds.has(record.teacher_id)) return;
      const days = dayOffByTeacher.get(record.teacher_id) || new Set<DayOfWeek>();
      days.add(record.day_of_week);
      dayOffByTeacher.set(record.teacher_id, days);
    });
    const conflicts: string[] = [];
    items.forEach(({ teacher_id, day }) => {
      if (day === 'MON' && (hdtnTeacherIds.has(teacher_id) || homeroomTeacherIds.has(teacher_id))) {
        const teacher = this.db.teachers.find((item) => item.id === teacher_id);
        conflicts.push(`${teacher?.full_name || 'Giáo viên'} là GVCN hoặc được phân công HĐTN nên không thể nghỉ Thứ 2.`);
      }
      const days = dayOffByTeacher.get(teacher_id) || new Set<DayOfWeek>();
      days.add(day);
      dayOffByTeacher.set(teacher_id, days);
    });

    const departments = new Map<string, Teacher[]>();
    activeTeachers.forEach((teacher) => {
      const name = teacher.department || 'Bộ môn Chung';
      const members = departments.get(name) || [];
      members.push(teacher);
      departments.set(name, members);
    });

    const days = this.db.schoolSettings.school_days || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
    departments.forEach((members, department) => {
      days.forEach((day) => {
        const availableCount = members.filter((teacher) => !dayOffByTeacher.get(teacher.id)?.has(day)).length;
        if (availableCount === 0) conflicts.push(`Tổ ${department} không còn giáo viên trực dạy vào ${day}.`);
      });
    });
    return conflicts;
  }

  /**
   * Xóa tất cả ngày nghỉ (ALL_DAY) của giáo viên để xếp lại từ đầu
   */
  public clearAllTeacherDaysOff(): { removedCount: number } {
    const before = this.db.teacherAvailability.length;
    this.db.teacherAvailability = this.db.teacherAvailability.filter((ta) => ta.session !== 'ALL_DAY');
    const removedCount = before - this.db.teacherAvailability.length;
    this.saveDatabase(this.db);
    return { removedCount };
  }

  // Fixed Periods
  public saveFixedPeriod(item: FixedPeriod) {
    const index = this.db.fixedPeriods.findIndex((f) => f.id === item.id);
    if (index >= 0) {
      this.db.fixedPeriods[index] = item;
    } else {
      this.db.fixedPeriods.push(item);
    }
    this.saveDatabase(this.db);
  }

  public deleteFixedPeriod(id: string) {
    this.db.fixedPeriods = this.db.fixedPeriods.filter((f) => f.id !== id);
    this.saveDatabase(this.db);
  }

  // Cross-Session Pairings (Ghép cặp môn chéo buổi đi chung)
  public saveCrossSessionPairing(item: CrossSessionPairing) {
    if (!this.db.crossSessionPairings) this.db.crossSessionPairings = [];
    const index = this.db.crossSessionPairings.findIndex((p) => p.id === item.id);
    if (index >= 0) {
      this.db.crossSessionPairings[index] = item;
    } else {
      this.db.crossSessionPairings.push(item);
    }
    this.saveDatabase(this.db);
  }

  public deleteCrossSessionPairing(id: string) {
    if (!this.db.crossSessionPairings) return;
    this.db.crossSessionPairings = this.db.crossSessionPairings.filter((p) => p.id !== id);
    this.saveDatabase(this.db);
  }

  public toggleCrossSessionPairing(id: string) {
    if (!this.db.crossSessionPairings) return;
    const item = this.db.crossSessionPairings.find((p) => p.id === id);
    if (item) {
      item.active = !item.active;
      this.saveDatabase(this.db);
    }
  }

  // Fixed Subject Session Rules (Cố định môn học vào chéo buổi toàn trường / theo khối)
  public saveFixedSubjectRule(item: FixedSubjectSessionRule) {
    if (!this.db.fixedSubjectRules) this.db.fixedSubjectRules = [];
    const index = this.db.fixedSubjectRules.findIndex((r) => r.id === item.id);
    if (index >= 0) {
      this.db.fixedSubjectRules[index] = item;
    } else {
      this.db.fixedSubjectRules.push(item);
    }
    this.saveDatabase(this.db);
  }

  public deleteFixedSubjectRule(id: string) {
    if (!this.db.fixedSubjectRules) return;
    this.db.fixedSubjectRules = this.db.fixedSubjectRules.filter((r) => r.id !== id);
    this.saveDatabase(this.db);
  }

  public toggleFixedSubjectRule(id: string) {
    if (!this.db.fixedSubjectRules) return;
    const item = this.db.fixedSubjectRules.find((r) => r.id === id);
    if (item) {
      item.active = !item.active;
      this.saveDatabase(this.db);
    }
  }

  // --- Cấu hình Môn Tin học học tuần chẵn / tuần lẻ theo từng Khối (K6, K7, K8, K9) ---
  public getInformaticsGradeConfigs(): Record<number, GradeInformaticsConfig> {
    if (!this.db.informaticsGradeConfigs) {
      this.db.informaticsGradeConfigs = {
        6: { grade: 6, mode: 'ODD_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' },
        7: { grade: 7, mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' },
        8: { grade: 8, mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' },
        9: { grade: 9, mode: 'ODD_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' },
      };
      this.saveDatabase(this.db);
    }
    return this.db.informaticsGradeConfigs;
  }

  public applyInformaticsGradePattern(
    grade: number,
    config: Partial<GradeInformaticsConfig>
  ): { updatedCount: number } {
    const configs = this.getInformaticsGradeConfigs();
    const current = configs[grade] || {
      grade,
      mode: grade === 6 || grade === 9 ? 'ODD_WEEK' : 'EVEN_WEEK',
      periods_per_cycle: 2,
      allowed_session: 'AFTERNOON',
    };
    const updatedConfig: GradeInformaticsConfig = {
      ...current,
      ...config,
      grade,
    };
    configs[grade] = updatedConfig;
    this.db.informaticsGradeConfigs = configs;

    // Find Tin học subject safely (by ID, code, or name)
    const tinSub = this.db.subjects.find(
      (s) =>
        s.id === 'sub-tin' ||
        s.subject_code?.toUpperCase() === 'TIN' ||
        s.subject_name?.toLowerCase().includes('tin học') ||
        s.subject_name?.toLowerCase() === 'tin'
    );
    if (!tinSub) return { updatedCount: 0 };

    // Find all classes in this grade
    const gradeClasses = this.db.classes.filter((c) => c.grade === grade);
    let updatedCount = 0;

    // Find PM room if specified or default
    const pmRoom = updatedConfig.room_id
      ? this.db.rooms.find((r) => r.id === updatedConfig.room_id)
      : this.db.rooms.find((r) => r.room_type === 'PM_TIN' || r.room_code === 'PM_TIN' || r.room_name?.toLowerCase().includes('tin'));

    gradeClasses.forEach((cls, classIdx) => {
      // Find or create assignment for Tin học for this class
      let asg = this.db.teachingAssignments.find(
        (a) => a.class_id === cls.id && a.subject_id === tinSub.id
      );

      // Determine pattern and periods for this class
      let targetPattern: WeekPattern = 'EVERY_WEEK';
      let periods = updatedConfig.periods_per_cycle || 2;
      let allowDouble = true;

      if (updatedConfig.mode === 'EVEN_WEEK') {
        targetPattern = 'EVEN_WEEK';
        periods = 2;
        allowDouble = true;
      } else if (updatedConfig.mode === 'ODD_WEEK') {
        targetPattern = 'ODD_WEEK';
        periods = 2;
        allowDouble = true;
      } else if (updatedConfig.mode === 'ALTERNATING_CLASSES') {
        // Odd class index (0, 2, 4...) -> ODD_WEEK; Even (1, 3, 5...) -> EVEN_WEEK
        targetPattern = classIdx % 2 === 0 ? 'ODD_WEEK' : 'EVEN_WEEK';
        periods = 2;
        allowDouble = true;
      } else {
        // EVERY_WEEK
        targetPattern = 'EVERY_WEEK';
        periods = 1;
        allowDouble = false;
      }

      if (!asg) {
        // Auto-assign suitable teacher for Tin học
        const tinTeacher =
          this.db.teachers.find(
            (t) =>
              t.department?.toLowerCase().includes('tin') ||
              t.department?.toLowerCase().includes('toán') ||
              t.full_name?.toLowerCase().includes('cường')
          ) || this.db.teachers[0];

        if (tinTeacher) {
          asg = {
            id: `asg-${cls.id}-${tinSub.id}`,
            class_id: cls.id,
            teacher_id: tinTeacher.id,
            subject_id: tinSub.id,
            periods_per_week: periods,
            notes: `Tin học Khối ${grade}`,
            active: true,
          };
          this.db.teachingAssignments.push(asg);
        }
      } else {
        asg.periods_per_week = periods;
      }

      // Find or create teaching requirement
      if (asg) {
        let req = this.db.teachingRequirements.find((r) => r.assignment_id === asg!.id);
        if (req) {
          req.periods_per_cycle = periods;
          req.week_pattern = targetPattern;
          req.allow_double_period = allowDouble;
          req.allowed_session = updatedConfig.allowed_session || 'AFTERNOON';
          req.preferred_session = updatedConfig.allowed_session === 'AFTERNOON' ? 'AFTERNOON' : 'NONE';
          if (pmRoom) req.room_id = pmRoom.id;
          req.notes = `Tin học Khối ${grade}: ${
            targetPattern === 'EVEN_WEEK'
              ? 'Tuần Chẵn (2 tiết)'
              : targetPattern === 'ODD_WEEK'
              ? 'Tuần Lẻ (2 tiết)'
              : targetPattern === 'EVERY_WEEK'
              ? 'Mỗi tuần (1 tiết)'
              : 'Xoay tua tuần chẵn/lẻ'
          }`;
        } else {
          req = {
            id: `req-${asg.id}`,
            assignment_id: asg.id,
            periods_per_cycle: periods,
            week_pattern: targetPattern,
            allow_double_period: allowDouble,
            max_periods_per_session: 2,
            allowed_session: updatedConfig.allowed_session || 'AFTERNOON',
            preferred_session: updatedConfig.allowed_session === 'AFTERNOON' ? 'AFTERNOON' : 'NONE',
            room_id: pmRoom?.id,
            notes: `Tin học Khối ${grade}: Chu kỳ tuần chẵn/lẻ`,
          };
          this.db.teachingRequirements.push(req);
        }
        updatedCount++;
      }
    });

    this.saveDatabase(this.db);
    return { updatedCount };
  }

  public applyOptimizedInformaticsWholeSchool(): { updatedCount: number } {
    const r6 = this.applyInformaticsGradePattern(6, { mode: 'ODD_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' });
    const r7 = this.applyInformaticsGradePattern(7, { mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' });
    const r8 = this.applyInformaticsGradePattern(8, { mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' });
    const r9 = this.applyInformaticsGradePattern(9, { mode: 'ODD_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' });
    return { updatedCount: r6.updatedCount + r7.updatedCount + r8.updatedCount + r9.updatedCount };
  }

  // Timetable Version & Entries
  public saveTimetableVersion(version: TimetableVersion, entries: TimetableEntry[], activate = true) {
    // Keep the current schedule active when saving an incomplete candidate for review.
    if (activate) {
      this.db.timetableVersions.forEach((v) => {
        v.is_active = false;
      });
    }

    version.is_active = activate;
    const vIndex = this.db.timetableVersions.findIndex((v) => v.id === version.id);
    if (vIndex >= 0) {
      this.db.timetableVersions[vIndex] = version;
    } else {
      this.db.timetableVersions.unshift(version);
    }

    // Replace entries for this version
    this.db.timetableEntries = [
      ...this.db.timetableEntries.filter((e) => e.version_id !== version.id),
      ...entries,
    ];

    this.saveDatabase(this.db);
  }

  public activateTimetableVersion(versionId: string) {
    this.db.timetableVersions.forEach((v) => {
      v.is_active = v.id === versionId;
    });
    this.saveDatabase(this.db);
  }

  public deleteTimetableVersion(versionId: string) {
    this.db.timetableVersions = this.db.timetableVersions.filter((v) => v.id !== versionId);
    this.db.timetableEntries = this.db.timetableEntries.filter((e) => e.version_id !== versionId);
    if (this.db.timetableVersions.length > 0 && !this.db.timetableVersions.some((v) => v.is_active)) {
      this.db.timetableVersions[0].is_active = true;
    }
    // Clean up academicWeeks referencing this version
    this.db.academicWeeks.forEach((w) => {
      if (w.version_id === versionId) w.version_id = undefined;
    });
    this.saveDatabase(this.db);
  }

  /**
   * Lấy phiên bản Thời khóa biểu tương ứng với một tuần học cụ thể
   * (Ví dụ: Tuần 1-6 dùng TKB 1, từ tuần 7 thay đổi PCCM hoặc lịch thì dùng TKB 2)
   */
  public getActiveVersionForWeek(weekNumber: number): TimetableVersion | undefined {
    // 1. Kiểm tra nếu tuần cụ thể đã được gán trực tiếp version_id
    const week = this.db.academicWeeks.find((w) => w.week_number === weekNumber);
    if (week && week.version_id) {
      const v = this.db.timetableVersions.find((ver) => ver.id === week.version_id);
      if (v) return v;
    }

    // 2. Tìm phiên bản có phạm vi tuần bao hàm tuần này (apply_from_week <= weekNumber <= apply_to_week)
    const rangeVersion = this.db.timetableVersions.find(
      (v) =>
        v.apply_from_week !== undefined &&
        v.apply_to_week !== undefined &&
        v.apply_from_week <= weekNumber &&
        weekNumber <= v.apply_to_week
    );
    if (rangeVersion) return rangeVersion;

    // 3. Fallback: phiên bản đang active hoặc phiên bản đầu tiên
    return this.db.timetableVersions.find((v) => v.is_active) || this.db.timetableVersions[0];
  }

  /**
   * Gán phiên bản TKB cho một tuần cụ thể
   */
  public assignVersionToSingleWeek(weekNumber: number, versionId?: string) {
    const week = this.db.academicWeeks.find((w) => w.week_number === weekNumber);
    if (week) {
      week.version_id = versionId || undefined;
      this.saveDatabase(this.db);
    }
  }

  /**
   * Gán phiên bản TKB cho một khoảng tuần (VD: Áp dụng TKB 1 từ Tuần 1 đến 6)
   */
  public assignVersionToWeekRange(versionId: string, fromWeek: number, toWeek: number) {
    const version = this.db.timetableVersions.find((v) => v.id === versionId);
    if (version) {
      version.apply_from_week = fromWeek;
      version.apply_to_week = toWeek;
    }

    this.db.academicWeeks.forEach((w) => {
      if (w.week_number >= fromWeek && w.week_number <= toWeek) {
        w.version_id = versionId;
      }
    });

    this.saveDatabase(this.db);
  }

  /**
   * Sao chép TKB hiện tại sang phiên bản mới áp dụng cho các tuần tiếp theo khi thay đổi PCCM
   * (Ví dụ: từ Tuần 6 hoặc 7 đổi phân công giáo viên hoặc lịch học mới)
   */
  public cloneVersionForWeekRange(
    sourceVersionId: string,
    newVersionCode: string,
    newVersionName: string,
    fromWeek: number,
    toWeek: number,
    description?: string
  ): TimetableVersion {
    const sourceVersion = this.db.timetableVersions.find((v) => v.id === sourceVersionId);
    const newId = `ver-${Date.now()}`;
    const newVersion: TimetableVersion = {
      id: newId,
      version_code: newVersionCode,
      version_name: newVersionName,
      school_year: sourceVersion?.school_year || this.db.schoolSettings.school_year,
      semester: sourceVersion?.semester || this.db.schoolSettings.semester,
      description: description || `Áp dụng từ Tuần ${fromWeek} đến Tuần ${toWeek} (Thay đổi PCCM / Điều chỉnh TKB)`,
      score: sourceVersion?.score || 95,
      metrics: sourceVersion?.metrics || {
        total_periods_scheduled: 0,
        total_periods_required: 0,
        completion_percentage: 100,
        average_full_days_per_class: 0,
        total_teacher_window_gaps: 0,
        total_isolated_periods: 0,
        total_conflicts: 0,
        odd_even_compliance_rate: 100,
        score: 95,
      },
      is_active: false,
      apply_from_week: fromWeek,
      apply_to_week: toWeek,
      created_by: 'Quản trị viên',
      created_at: new Date().toISOString(),
    };

    // Sao chép các tiết TKB từ phiên bản gốc
    const sourceEntries = this.db.timetableEntries.filter((e) => e.version_id === sourceVersionId);
    const newEntries: TimetableEntry[] = sourceEntries.map((e) => ({
      ...e,
      id: `entry-${Date.now()}-${Math.random().toString(36).substr(2, 7)}`,
      version_id: newId,
    }));

    this.db.timetableVersions.unshift(newVersion);
    this.db.timetableEntries.push(...newEntries);

    // Gán các tuần từ fromWeek tới toWeek sang version mới
    this.db.academicWeeks.forEach((w) => {
      if (w.week_number >= fromWeek && w.week_number <= toWeek) {
        w.version_id = newId;
      }
    });

    this.saveDatabase(this.db);
    return newVersion;
  }

  public updateTimetableEntry(entry: TimetableEntry) {
    const index = this.db.timetableEntries.findIndex((e) => e.id === entry.id);
    if (index >= 0) {
      this.db.timetableEntries[index] = {
        ...entry,
        updated_at: new Date().toISOString(),
      };
    } else {
      this.db.timetableEntries.push(entry);
    }
    this.saveDatabase(this.db);
  }

  public toggleEntryLock(entryId: string) {
    const entry = this.db.timetableEntries.find((e) => e.id === entryId);
    if (entry) {
      entry.locked = !entry.locked;
      entry.updated_at = new Date().toISOString();
      this.saveDatabase(this.db);
    }
  }

  public deleteTimetableEntry(entryId: string) {
    this.db.timetableEntries = this.db.timetableEntries.filter((e) => e.id !== entryId);
    this.saveDatabase(this.db);
  }

  // Backup and Restore
  public getFullDatabase(): AppDatabase {
    return { ...this.db };
  }

  public restoreDatabase(newDb: AppDatabase): boolean {
    if (this.currentRole === 'ADMIN' && newDb && newDb.schoolSettings && newDb.classes && newDb.teachers) {
      this.db = this.sanitizeAndMigrate(cloneDatabase(newDb));
      this.saveDatabase(this.db);
      return true;
    }
    return false;
  }

  public exportFullBackup(): string {
    return JSON.stringify(this.db, null, 2);
  }

  public importFullBackup(jsonContent: string): boolean {
    if (this.currentRole !== 'ADMIN') return false;
    try {
      const parsed = JSON.parse(jsonContent);
      if (parsed.schoolSettings && parsed.classes && parsed.teachers) {
        this.db = this.sanitizeAndMigrate(parsed);
        this.saveDatabase(this.db);
        return true;
      }
    } catch (e) {
      console.error('Failed to parse backup JSON:', e);
    }
    return false;
  }

  public resetToDefault() {
    if (this.currentRole !== 'ADMIN') return;
    this.db = this.createDefaultDatabase();
    this.saveDatabase(this.db);
  }
}

export const storage = StorageService.getInstance();
