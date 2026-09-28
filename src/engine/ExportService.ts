import * as XLSX from 'xlsx';
import {
  TimetableEntry,
  ClassItem,
  Teacher,
  Subject,
  Room,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  SessionType,
} from '../types';
import { StorageService } from '../db/storage';

export type ExportSessionMode =
  | 'ALL'           // Cả hai buổi (Chính khóa + Chéo buổi phụ)
  | 'MAIN_ONLY'     // Chỉ xuất học Chính khóa (thường là Buổi Sáng)
  | 'CROSS_ONLY'    // Chỉ xuất học Chéo buổi / Phụ (thường là Buổi Chiều - Tin học, Thể dục, HĐTN...)
  | 'SPLIT_SHEETS'; // Tách riêng 2 Sheet: Sheet Chính khóa & Sheet Chéo buổi phụ trong cùng 1 file Excel

export interface ExportOptions {
  sessionMode?: ExportSessionMode;
  sessionFilter?: 'ALL' | 'MORNING' | 'AFTERNOON'; // backward compatibility
  gradeFilter?: number | 'ALL';
  classId?: string;
  teacherId?: string;
  versionId?: string;
  selectedSubjectIds?: string[];
  includeRoomInfo?: boolean;
  includeWeekPattern?: boolean;
  includeTeacherName?: boolean;
}

export class ExportService {
  /**
   * Export School Timetable to Excel with full configuration for Main session (Chính khóa) and Cross session (Chéo buổi phụ)
   */
  public static exportFullSchoolExcel(storage: StorageService, options: ExportOptions = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const allEntries = storage.getTimetableEntries(options.versionId);
    
    // Filter classes by grade or specific class
    let classes = db.classes.filter((c) => c.active);
    if (options.gradeFilter && options.gradeFilter !== 'ALL') {
      classes = classes.filter((c) => c.grade === Number(options.gradeFilter));
    }
    if (options.classId) {
      classes = classes.filter((c) => c.id === options.classId);
    }

    // Filter teachers
    let teachers = db.teachers.filter((t) => t.active);
    if (options.teacherId) {
      teachers = teachers.filter((t) => t.id === options.teacherId);
    }

    const subjects = db.subjects;
    const rooms = db.rooms;

    // Determine session mode
    let sessionMode: ExportSessionMode = options.sessionMode || 'ALL';
    if (!options.sessionMode && options.sessionFilter) {
      if (options.sessionFilter === 'MORNING') sessionMode = 'MAIN_ONLY';
      else if (options.sessionFilter === 'AFTERNOON') sessionMode = 'CROSS_ONLY';
      else sessionMode = 'ALL';
    }

    const includeRoom = options.includeRoomInfo !== false;
    const includeWeek = options.includeWeekPattern !== false;
    const includeTeacher = options.includeTeacherName !== false;
    const subjectFilterIds = options.selectedSubjectIds;

    // Helper: format timetable cell text
    const formatCell = (entry?: TimetableEntry): string => {
      if (!entry) return '';
      const sub = subjects.find((s) => s.id === entry.subject_id);
      const tch = teachers.find((t) => t.id === entry.teacher_id);
      const rm = entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;

      let text = sub?.subject_name || '';
      if (includeTeacher && tch) {
        text += ` (${tch.full_name})`;
      }
      if (includeRoom && rm) {
        text += ` [${rm.room_name || rm.room_code}]`;
      }
      if (includeWeek && entry.academic_week_pattern && entry.academic_week_pattern !== 'EVERY') {
        text += entry.academic_week_pattern === 'EVEN' ? ' [Tuần Chẵn]' : ' [Tuần Lẻ]';
      }
      return text;
    };

    // Filter base entries
    const filterEntry = (e: TimetableEntry, targetSession?: SessionType): boolean => {
      if (targetSession && e.session !== targetSession) return false;
      if (subjectFilterIds && subjectFilterIds.length > 0 && !subjectFilterIds.includes(e.subject_id)) return false;
      return true;
    };

    const wb = XLSX.utils.book_new();

    // ----------------------------------------------------
    // BUILDER: Sheet Lớp học (Main, Cross hoặc Cả hai)
    // ----------------------------------------------------
    const buildClassSheet = (
      sheetTitle: string,
      targetSession: 'ALL' | 'MORNING' | 'AFTERNOON',
      subtitleNote: string
    ) => {
      const rows: any[] = [];
      rows.push([`${sheetTitle.toUpperCase()} - ${settings.school_name.toUpperCase()}`]);
      rows.push([`Năm học: ${settings.school_year} | Học kỳ: ${settings.semester} | Chuẩn GDPT 2018`]);
      rows.push([subtitleNote]);

      if (options.gradeFilter && options.gradeFilter !== 'ALL') {
        rows.push([`Khối lớp: Khối ${options.gradeFilter}`]);
      }
      if (subjectFilterIds && subjectFilterIds.length > 0) {
        const subNames = subjects
          .filter((s) => subjectFilterIds.includes(s.id))
          .map((s) => s.subject_name)
          .join(', ');
        rows.push([`Môn học lọc: ${subNames}`]);
      }
      rows.push([]);

      const header = ['Lớp', 'Buổi', 'Tiết'];
      DAYS_OF_WEEK.forEach((d) => header.push(DAY_NAMES[d]));
      rows.push(header);

      classes.forEach((cls) => {
        const clsEntries = allEntries.filter((e) => e.class_id === cls.id);

        // Morning rows
        if (targetSession === 'ALL' || targetSession === 'MORNING') {
          for (let p = 1; p <= settings.morning_periods; p++) {
            const row = [cls.class_code, 'Sáng (Chính)', `Tiết ${p}`];
            DAYS_OF_WEEK.forEach((d) => {
              const entry = clsEntries.find(
                (e) => e.day_of_week === d && e.session === 'MORNING' && e.period === p && filterEntry(e, 'MORNING')
              );
              row.push(formatCell(entry));
            });
            rows.push(row);
          }
        }

        // Afternoon rows
        if (targetSession === 'ALL' || targetSession === 'AFTERNOON') {
          for (let p = 1; p <= settings.afternoon_periods; p++) {
            const row = [cls.class_code, 'Chiều (Chéo/Phụ)', `Tiết ${p}`];
            DAYS_OF_WEEK.forEach((d) => {
              const entry = clsEntries.find(
                (e) => e.day_of_week === d && e.session === 'AFTERNOON' && e.period === p && filterEntry(e, 'AFTERNOON')
              );
              row.push(formatCell(entry));
            });
            rows.push(row);
          }
        }

        rows.push([]); // blank separator between classes
      });

      return XLSX.utils.aoa_to_sheet(rows);
    };

    // ----------------------------------------------------
    // BUILDER: Sheet Giáo viên (Main, Cross hoặc Cả hai)
    // ----------------------------------------------------
    const buildTeacherSheet = (
      sheetTitle: string,
      targetSession: 'ALL' | 'MORNING' | 'AFTERNOON'
    ) => {
      const rows: any[] = [];
      rows.push([`${sheetTitle.toUpperCase()} - ${settings.school_name.toUpperCase()}`]);
      rows.push([`Năm học: ${settings.school_year} | Học kỳ: ${settings.semester}`]);
      rows.push([]);

      const header = ['Giáo viên', 'Tổ bộ môn', 'Buổi', 'Tiết'];
      DAYS_OF_WEEK.forEach((d) => header.push(DAY_NAMES[d]));
      rows.push(header);

      teachers.forEach((tch) => {
        const tchEntries = allEntries.filter((e) => e.teacher_id === tch.id);
        const mainSub = subjects.find((s) => s.id === tch.main_subject_id);

        if (targetSession === 'ALL' || targetSession === 'MORNING') {
          for (let p = 1; p <= settings.morning_periods; p++) {
            const row = [tch.full_name, mainSub?.subject_name || tch.department, 'Sáng (Chính)', `Tiết ${p}`];
            DAYS_OF_WEEK.forEach((d) => {
              const entry = tchEntries.find(
                (e) => e.day_of_week === d && e.session === 'MORNING' && e.period === p && filterEntry(e, 'MORNING')
              );
              if (entry) {
                const cls = classes.find((c) => c.id === entry.class_id);
                const sub = subjects.find((s) => s.id === entry.subject_id);
                const rm = entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;
                const roomTag = rm ? ` [${rm.room_code}]` : '';
                const weekTag = entry.academic_week_pattern !== 'EVERY' ? ` (${entry.academic_week_pattern === 'EVEN' ? 'Tuần Chẵn' : 'Tuần Lẻ'})` : '';
                row.push(`${cls?.class_code || ''} - ${sub?.subject_name || ''}${roomTag}${weekTag}`);
              } else {
                row.push('');
              }
            });
            rows.push(row);
          }
        }

        if (targetSession === 'ALL' || targetSession === 'AFTERNOON') {
          for (let p = 1; p <= settings.afternoon_periods; p++) {
            const row = [tch.full_name, mainSub?.subject_name || tch.department, 'Chiều (Chéo)', `Tiết ${p}`];
            DAYS_OF_WEEK.forEach((d) => {
              const entry = tchEntries.find(
                (e) => e.day_of_week === d && e.session === 'AFTERNOON' && e.period === p && filterEntry(e, 'AFTERNOON')
              );
              if (entry) {
                const cls = classes.find((c) => c.id === entry.class_id);
                const sub = subjects.find((s) => s.id === entry.subject_id);
                const rm = entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;
                const roomTag = rm ? ` [${rm.room_code}]` : '';
                const weekTag = entry.academic_week_pattern !== 'EVERY' ? ` (${entry.academic_week_pattern === 'EVEN' ? 'Tuần Chẵn' : 'Tuần Lẻ'})` : '';
                row.push(`${cls?.class_code || ''} - ${sub?.subject_name || ''}${roomTag}${weekTag}`);
              } else {
                row.push('');
              }
            });
            rows.push(row);
          }
        }

        rows.push([]);
      });

      return XLSX.utils.aoa_to_sheet(rows);
    };

    // ----------------------------------------------------
    // BUILDER: Sheet Lịch Phòng bộ môn Chéo buổi (Phòng máy, Sân bãi)
    // ----------------------------------------------------
    const buildRoomScheduleSheet = () => {
      const rows: any[] = [];
      rows.push([`LỊCH SỬ DỤNG PHÒNG CHUYÊN DỤNG & SÂN BÃI (CHÉO BUỔI PHỤ) - ${settings.school_name.toUpperCase()}`]);
      rows.push([`Theo dõi ca học phòng máy tính Tin học, Sân thể dục GDTC, Phòng thí nghiệm KHTN`]);
      rows.push([]);

      const header = ['Phòng / Sân bãi', 'Loại phòng', 'Buổi', 'Tiết'];
      DAYS_OF_WEEK.forEach((d) => header.push(DAY_NAMES[d]));
      rows.push(header);

      const specialRooms = rooms.filter((r) => r.room_type !== 'STANDARD' || r.active);
      specialRooms.forEach((rm) => {
        const rmEntries = allEntries.filter((e) => e.room_id === rm.id);

        for (let p = 1; p <= settings.afternoon_periods; p++) {
          const row = [rm.room_name, rm.room_type, 'Chiều', `Tiết ${p}`];
          DAYS_OF_WEEK.forEach((d) => {
            const entry = rmEntries.find((e) => e.day_of_week === d && e.session === 'AFTERNOON' && e.period === p);
            if (entry) {
              const cls = classes.find((c) => c.id === entry.class_id);
              const sub = subjects.find((s) => s.id === entry.subject_id);
              const tch = teachers.find((t) => t.id === entry.teacher_id);
              const weekTag = entry.academic_week_pattern !== 'EVERY' ? ` [${entry.academic_week_pattern === 'EVEN' ? 'TC' : 'TL'}]` : '';
              row.push(`${cls?.class_code || ''}: ${sub?.subject_name || ''} (${tch?.full_name || ''})${weekTag}`);
            } else {
              row.push('');
            }
          });
          rows.push(row);
        }
        rows.push([]);
      });

      return XLSX.utils.aoa_to_sheet(rows);
    };

    // ----------------------------------------------------
    // POPULATE WORKBOOK BASED ON SESSION MODE
    // ----------------------------------------------------
    if (sessionMode === 'SPLIT_SHEETS') {
      // 1. Sheet Chính khóa riêng
      const wsMainClass = buildClassSheet(
        'Thời khóa biểu Chính khóa (Buổi Sáng)',
        'MORNING',
        'Phần 1: Lịch học các môn văn hóa chính khóa buổi Sáng (Toán, Văn, Anh, KHTN...)'
      );
      XLSX.utils.book_append_sheet(wb, wsMainClass, 'TKB_Chinh_Khoa');

      // 2. Sheet Chéo buổi riêng
      const wsCrossClass = buildClassSheet(
        'Thời khóa biểu Chéo buổi (Buổi Chiều / Phụ)',
        'AFTERNOON',
        'Phần 2: Lịch học các môn chéo buổi buổi Chiều (Tin học phòng máy, GDTC sân bãi, HĐTN...)'
      );
      XLSX.utils.book_append_sheet(wb, wsCrossClass, 'TKB_Cheo_Buoi_Phu');

      // 3. Sheet Giáo viên chính khóa
      const wsTchMain = buildTeacherSheet('Lịch dạy Giáo viên - Buổi Chính khóa (Sáng)', 'MORNING');
      XLSX.utils.book_append_sheet(wb, wsTchMain, 'TKB_GV_Chinh_Khoa');

      // 4. Sheet Giáo viên chéo buổi
      const wsTchCross = buildTeacherSheet('Lịch dạy Giáo viên - Buổi Chéo (Chiều)', 'AFTERNOON');
      XLSX.utils.book_append_sheet(wb, wsTchCross, 'TKB_GV_Cheo_Buoi');

      // 5. Sheet Phòng chuyên dụng & Sân bãi
      const wsRoom = buildRoomScheduleSheet();
      XLSX.utils.book_append_sheet(wb, wsRoom, 'Lich_Phong_May_San_Bai');
    } else if (sessionMode === 'MAIN_ONLY') {
      // Chỉ xuất học Chính khóa
      const wsMain = buildClassSheet(
        'Thời khóa biểu Học Chính Khóa',
        'MORNING',
        'Lịch học các môn chính khóa ban ngày của học sinh'
      );
      XLSX.utils.book_append_sheet(wb, wsMain, 'TKB_Chinh_Khoa');

      const wsTch = buildTeacherSheet('Lịch giảng dạy Chính Khóa', 'MORNING');
      XLSX.utils.book_append_sheet(wb, wsTch, 'TKB_GV_Chinh_Khoa');
    } else if (sessionMode === 'CROSS_ONLY') {
      // Chỉ xuất học Chéo buổi (Phụ)
      const wsCross = buildClassSheet(
        'Thời khóa biểu Học Chéo Buổi (Phụ)',
        'AFTERNOON',
        'Lịch học các môn chéo buổi (Tin học, Thể dục, HĐTN, phòng chức năng)'
      );
      XLSX.utils.book_append_sheet(wb, wsCross, 'TKB_Cheo_Buoi_Phu');

      const wsTch = buildTeacherSheet('Lịch giảng dạy Chéo Buổi', 'AFTERNOON');
      XLSX.utils.book_append_sheet(wb, wsTch, 'TKB_GV_Cheo_Buoi');

      const wsRoom = buildRoomScheduleSheet();
      XLSX.utils.book_append_sheet(wb, wsRoom, 'Lich_Phong_May_San_Bai');
    } else {
      // Cả hai buổi (ALL)
      const wsFull = buildClassSheet(
        'Thời khóa biểu Toàn trường (Cả ngày)',
        'ALL',
        'Lịch học tổng hợp đầy đủ cả Buổi Sáng (Chính khóa) và Buổi Chiều (Chéo buổi/Phụ)'
      );
      XLSX.utils.book_append_sheet(wb, wsFull, 'TKB_Toan_Truong');

      const wsTch = buildTeacherSheet('Lịch giảng dạy Giáo viên (Cả ngày)', 'ALL');
      XLSX.utils.book_append_sheet(wb, wsTch, 'TKB_Giao_Vien');

      const wsRoom = buildRoomScheduleSheet();
      XLSX.utils.book_append_sheet(wb, wsRoom, 'Lich_Phong_May_San_Bai');
    }

    // Sheet Danh mục môn học và cấu hình buổi học
    const subRows: any[] = [];
    subRows.push(['DANH SÁCH MÔN HỌC & CẤU HÌNH BUỔI HỌC']);
    subRows.push(['Mã môn', 'Tên môn', 'Tổ chuyên môn', 'Quy định buổi học', 'Tiết đôi', 'Phòng yêu cầu']);
    subjects.forEach((s) => {
      subRows.push([
        s.subject_code,
        s.subject_name,
        s.department,
        s.allowed_session === 'MORNING'
          ? 'Chính khóa (Sáng)'
          : s.allowed_session === 'AFTERNOON'
          ? 'Chéo buổi (Chiều)'
          : 'Cả hai buổi linh hoạt',
        s.allow_double_period ? 'Có' : 'Không',
        s.requires_room ? (s.room_type_required || 'Chuyên dụng') : 'Phòng lớp',
      ]);
    });
    const wsSub = XLSX.utils.aoa_to_sheet(subRows);
    XLSX.utils.book_append_sheet(wb, wsSub, 'Danh_Muc_Mon_Hoc');

    // Generate filename
    const dateStr = new Date().toISOString().slice(0, 10);
    const modeTag =
      sessionMode === 'SPLIT_SHEETS'
        ? '_Tach_Chinh_Va_Cheo'
        : sessionMode === 'MAIN_ONLY'
        ? '_Chinh_Khoa'
        : sessionMode === 'CROSS_ONLY'
        ? '_Cheo_Buoi_Phu'
        : '_Full_Ca_Ngay';

    const gradeTag = options.gradeFilter && options.gradeFilter !== 'ALL' ? `_Khoi${options.gradeFilter}` : '';
    const filename = `TKB_${settings.school_year.replace('-', '_')}_HK${settings.semester}${gradeTag}${modeTag}_${dateStr}.xlsx`;

    XLSX.writeFile(wb, filename);
  }

  /**
   * Helper: Quick export Main session only
   */
  public static exportMainOnlyExcel(storage: StorageService, options: Partial<ExportOptions> = {}) {
    this.exportFullSchoolExcel(storage, { ...options, sessionMode: 'MAIN_ONLY' });
  }

  /**
   * Helper: Quick export Cross/Sub session only
   */
  public static exportCrossOnlyExcel(storage: StorageService, options: Partial<ExportOptions> = {}) {
    this.exportFullSchoolExcel(storage, { ...options, sessionMode: 'CROSS_ONLY' });
  }

  /**
   * Helper: Quick export with split sheets
   */
  public static exportSplitMainAndCrossExcel(storage: StorageService, options: Partial<ExportOptions> = {}) {
    this.exportFullSchoolExcel(storage, { ...options, sessionMode: 'SPLIT_SHEETS' });
  }

  /**
   * Xuất Excel Thời khóa biểu Toàn trường theo LỚP (MỖI LỚP LÀ 1 CỘT)
   * Hàng = Thứ / Buổi / Tiết, Cột = Từng Lớp
   */
  public static exportMasterByClassColumns(storage: StorageService, options: { weekNumber?: number; versionId?: string } = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const classes = (db.classes || []).filter((c) => c.active);
    const teachers = db.teachers || [];
    const subjects = db.subjects || [];
    const allEntries = storage.getTimetableEntries(options.versionId);
    const weekNum = options.weekNumber || 1;

    const wb = XLSX.utils.book_new();
    const rows: any[] = [];

    rows.push([`THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO LỚP (MỖI LỚP 1 CỘT)`]);
    rows.push([`Trường THCS: ${settings.school_name.toUpperCase()} | Năm học: ${settings.school_year} | Học kỳ: ${settings.semester} | Tuần: ${weekNum}`]);
    rows.push([]);

    // Header 1: Lớp
    const header1 = ['Thứ', 'Buổi', 'Tiết'];
    classes.forEach((cls) => {
      header1.push(`Lớp ${cls.class_code} (K${cls.grade})`);
    });
    rows.push(header1);

    // Header 2: GVCN
    const header2 = ['', '', 'GVCN:'];
    classes.forEach((cls) => {
      const homeroom = teachers.find((t) => t.id === cls.homeroom_teacher_id);
      header2.push(homeroom ? homeroom.full_name : '---');
    });
    rows.push(header2);

    // Data rows by Day, Session, Period
    DAYS_OF_WEEK.forEach((d) => {
      // Morning
      for (let p = 1; p <= settings.morning_periods; p++) {
        const row = [DAY_NAMES[d], 'Sáng', `Tiết ${p}`];
        classes.forEach((cls) => {
          const entry = allEntries.find(
            (e) => e.class_id === cls.id && e.day_of_week === d && e.session === 'MORNING' && e.period === p
          );
          if (entry) {
            const sub = subjects.find((s) => s.id === entry.subject_id);
            const tch = teachers.find((t) => t.id === entry.teacher_id);
            const isFlag = d === 'MON' && p === 1;
            const isHome = d === 'FRI' && p === 5;
            let text = isFlag ? '🚩 Chào cờ' : isHome ? '👥 Sinh hoạt lớp' : sub?.subject_name || '';
            if (tch && !isFlag && !isHome) text += ` (${tch.full_name})`;
            if (entry.academic_week_pattern === 'ODD') text += ' [Lẻ]';
            if (entry.academic_week_pattern === 'EVEN') text += ' [Chẵn]';
            row.push(text);
          } else {
            row.push('');
          }
        });
        rows.push(row);
      }

      // Afternoon
      for (let p = 1; p <= settings.afternoon_periods; p++) {
        const row = [DAY_NAMES[d], 'Chiều', `Tiết ${p}`];
        classes.forEach((cls) => {
          const entry = allEntries.find(
            (e) => e.class_id === cls.id && e.day_of_week === d && e.session === 'AFTERNOON' && e.period === p
          );
          if (entry) {
            const sub = subjects.find((s) => s.id === entry.subject_id);
            const tch = teachers.find((t) => t.id === entry.teacher_id);
            let text = sub?.subject_name || '';
            if (tch) text += ` (${tch.full_name})`;
            if (entry.academic_week_pattern === 'ODD') text += ' [Lẻ]';
            if (entry.academic_week_pattern === 'EVEN') text += ' [Chẵn]';
            row.push(text);
          } else {
            row.push('');
          }
        });
        rows.push(row);
      }
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'TKB_Theo_Lop_Moi_Lop_1_Cot');
    XLSX.writeFile(wb, `TKB_TOAN_TRUONG_THEO_LOP_COT_TUAN_${weekNum}.xlsx`);
  }

  /**
   * Xuất Excel Thời khóa biểu Toàn trường theo GIÁO VIÊN (MỖI GIÁO VIÊN LÀ 1 CỘT)
   * Hàng = Thứ / Buổi / Tiết, Cột = Từng Giáo Viên
   */
  public static exportMasterByTeacherColumns(storage: StorageService, options: { weekNumber?: number; versionId?: string } = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const teachers = (db.teachers || []).filter((t) => t.active);
    const classes = db.classes || [];
    const subjects = db.subjects || [];
    const allEntries = storage.getTimetableEntries(options.versionId);
    const weekNum = options.weekNumber || 1;

    const wb = XLSX.utils.book_new();
    const rows: any[] = [];

    rows.push([`THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO GIÁO VIÊN (MỖI GIÁO VIÊN 1 CỘT)`]);
    rows.push([`Trường THCS: ${settings.school_name.toUpperCase()} | Năm học: ${settings.school_year} | Học kỳ: ${settings.semester} | Tuần: ${weekNum}`]);
    rows.push([]);

    // Header 1: Giáo viên
    const header1 = ['Thứ', 'Buổi', 'Tiết'];
    teachers.forEach((tch) => {
      header1.push(tch.full_name);
    });
    rows.push(header1);

    // Header 2: Tổ chuyên môn
    const header2 = ['', '', 'Tổ / Môn:'];
    teachers.forEach((tch) => {
      const mainSub = subjects.find((s) => s.id === tch.main_subject_id);
      header2.push(`${tch.department} (${mainSub?.subject_code || ''})`);
    });
    rows.push(header2);

    // Data rows by Day, Session, Period
    DAYS_OF_WEEK.forEach((d) => {
      // Morning
      for (let p = 1; p <= settings.morning_periods; p++) {
        const row = [DAY_NAMES[d], 'Sáng', `Tiết ${p}`];
        teachers.forEach((tch) => {
          const entry = allEntries.find(
            (e) => e.teacher_id === tch.id && e.day_of_week === d && e.session === 'MORNING' && e.period === p
          );
          if (entry) {
            const cls = classes.find((c) => c.id === entry.class_id);
            const sub = subjects.find((s) => s.id === entry.subject_id);
            let text = `${cls?.class_code || ''} (${sub?.subject_code || sub?.subject_name || ''})`;
            if (entry.academic_week_pattern === 'ODD') text += ' [Lẻ]';
            if (entry.academic_week_pattern === 'EVEN') text += ' [Chẵn]';
            row.push(text);
          } else {
            row.push('');
          }
        });
        rows.push(row);
      }

      // Afternoon
      for (let p = 1; p <= settings.afternoon_periods; p++) {
        const row = [DAY_NAMES[d], 'Chiều', `Tiết ${p}`];
        teachers.forEach((tch) => {
          const entry = allEntries.find(
            (e) => e.teacher_id === tch.id && e.day_of_week === d && e.session === 'AFTERNOON' && e.period === p
          );
          if (entry) {
            const cls = classes.find((c) => c.id === entry.class_id);
            const sub = subjects.find((s) => s.id === entry.subject_id);
            let text = `${cls?.class_code || ''} (${sub?.subject_code || sub?.subject_name || ''})`;
            if (entry.academic_week_pattern === 'ODD') text += ' [Lẻ]';
            if (entry.academic_week_pattern === 'EVEN') text += ' [Chẵn]';
            row.push(text);
          } else {
            row.push('');
          }
        });
        rows.push(row);
      }
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, 'TKB_Theo_GV_Moi_GV_1_Cot');
    XLSX.writeFile(wb, `TKB_TOAN_TRUONG_THEO_GV_COT_TUAN_${weekNum}.xlsx`);
  }
}
