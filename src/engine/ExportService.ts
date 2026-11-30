import * as XLSX from 'xlsx-js-style';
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
import { formatEntryCell, formatTeacherShortName, formatSubjectShortName } from '../utils/formatters';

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
   * Xuất Excel Thời khóa biểu Toàn trường theo LỚP.
   * Mỗi lớp có hai cột con (Môn, GV), giữ cùng thứ tự buổi/ngày như bảng trên web.
   */
  public static exportMasterByClassColumns(storage: StorageService, options: { weekNumber?: number; versionId?: string; sessionFilter?: 'ALL' | 'MORNING' | 'AFTERNOON'; sessionMode?: ExportSessionMode; classId?: string; classIds?: string[]; gradeFilter?: number | 'ALL'; selectedSubjectIds?: string[]; includeTeacherName?: boolean; includeWeekPattern?: boolean; displayMode?: 'SHORT_NAME' | 'FULL_NAME' | 'SUBJECT_ONLY' } = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const classes = (db.classes || []).filter((c) => c.active && (!options.classIds || options.classIds.includes(c.id)) && (!options.classId || c.id === options.classId) && (!options.gradeFilter || options.gradeFilter === 'ALL' || c.grade === Number(options.gradeFilter)));
    const teachers = db.teachers || [];
    const subjects = db.subjects || [];
    const allEntries = storage.getTimetableEntries(options.versionId);
    const weekNum = options.weekNumber || 1;

    const wb = XLSX.utils.book_new();
    const buildSessionSheet = (session: SessionType) => {
      const isMorning = session === 'MORNING';
      const periodsCount = isMorning ? settings.morning_periods : settings.afternoon_periods;
      const showSession = options.sessionMode !== 'SPLIT_SHEETS' && (options.sessionFilter === 'ALL' || !options.sessionFilter);
      const lastCol = (showSession ? 2 : 1) + classes.length * 2 - 1;
      const rows: any[][] = [
        [`PHÒNG GD&ĐT HUYỆN / THÀNH PHỐ`, '', '', `THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO LỚP`],
        [`${settings.school_name.toUpperCase()} | Năm học: ${settings.school_year} | Học kỳ ${settings.semester}`],
        [`Áp dụng từ: ${db.academicWeeks?.find((week) => week.week_number === weekNum)?.start_date || 'Đầu học kỳ'} • Tuần ${String(weekNum).padStart(2, '0')} (${showSession ? 'BUỔI SÁNG VÀ CHIỀU' : isMorning ? 'BUỔI SÁNG' : 'BUỔI CHIỀU'})`],
      ];
      const classHeader: any[] = showSession ? ['Thứ', 'Buổi', 'Tiết'] : ['Thứ', 'Tiết'];
      classes.forEach((cls) => classHeader.push(`${cls.class_code}\nKhối ${cls.grade}`, ''));
      rows.push(classHeader);
      const detailHeader: any[] = Array(showSession ? 3 : 2).fill('');
      classes.forEach(() => detailHeader.push('Môn', 'GV'));
      rows.push(detailHeader);
      const homeroomHeader: any[] = Array(showSession ? 3 : 2).fill('');
      homeroomHeader[0] = 'GV Chủ nhiệm:';
      classes.forEach((cls) => {
        const homeroom = teachers.find((teacher) => teacher.id === cls.homeroom_teacher_id);
        homeroomHeader.push(formatTeacherShortName(homeroom?.full_name) || '---', '');
      });
      rows.push(homeroomHeader);

      const dayMergeRanges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
      const sessionMergeRanges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
      const sessions: SessionType[] = options.sessionMode === 'SPLIT_SHEETS'
        ? [session]
        : options.sessionFilter === 'MORNING' ? ['MORNING'] : options.sessionFilter === 'AFTERNOON' ? ['AFTERNOON'] : ['MORNING', 'AFTERNOON'];
      const dayWidth = sessions.reduce((count, session) => count + (session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods), 0);
      DAYS_OF_WEEK.forEach((day) => {
        const firstDataRow = rows.length;
        sessions.forEach((rowSession, sessionIndex) => {
        const rowPeriods = rowSession === 'MORNING' ? settings.morning_periods : settings.afternoon_periods;
        const firstSessionRow = rows.length;
        for (let period = 1; period <= rowPeriods; period++) {
          const row: any[] = [period === 1 && sessionIndex === 0 ? DAY_NAMES[day] : ''];
          if (showSession) row.push(period === 1 ? (rowSession === 'MORNING' ? 'Sáng' : 'Chiều') : '');
          row.push(period);
          classes.forEach((cls) => {
            const entry = allEntries.find((item) => item.class_id === cls.id && item.day_of_week === day && item.session === rowSession && item.period === period && (!options.selectedSubjectIds?.length || options.selectedSubjectIds.includes(item.subject_id)));
            const subject = entry ? subjects.find((item) => item.id === entry.subject_id) : undefined;
            const teacher = entry ? teachers.find((item) => item.id === entry.teacher_id) : undefined;
            const specialTitle = day === 'MON' && rowSession === 'MORNING' && period === 1
              ? 'Chào cờ'
              : options.displayMode === 'FULL_NAME' ? subject?.subject_name || '' : formatSubjectShortName(subject?.subject_name, subject?.subject_code);
            const weekSuffix = options.includeWeekPattern !== false ? (entry?.academic_week_pattern === 'ODD' ? '\nLẻ' : entry?.academic_week_pattern === 'EVEN' ? '\nChẵn' : '') : '';
            row.push(entry ? `${specialTitle}${weekSuffix}` : '', entry && specialTitle !== 'Chào cờ' && options.displayMode !== 'SUBJECT_ONLY' && options.includeTeacherName !== false ? (options.displayMode === 'FULL_NAME' ? teacher?.full_name || '' : formatTeacherShortName(teacher?.full_name)) : '');
          });
          rows.push(row);
        }
        if (showSession && rowPeriods > 1) {
          sessionMergeRanges.push({ s: { r: firstSessionRow, c: 1 }, e: { r: rows.length - 1, c: 1 } });
        }
        });
        if (dayWidth > 1) dayMergeRanges.push({ s: { r: firstDataRow, c: 0 }, e: { r: rows.length - 1, c: 0 } });
      });
      const timetableEndRow = rows.length - 1;
      const rightFooterCol = Math.ceil((lastCol + 1) / 2);
      const footerRow = (left: string, right: string) => {
        const row = Array(lastCol + 1).fill('');
        row[0] = left;
        row[rightFooterCol] = right;
        return row;
      };
      rows.push([], footerRow('NGƯỜI LẬP BIỂU', 'HIỆU TRƯỞNG PHÊ DUYỆT'));
      rows.push(footerRow('(Ký và ghi rõ họ tên)', '(Ký tên và đóng dấu)'));
      rows.push(footerRow('Ban Thời Khóa Biểu THCS', settings.school_name));

      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: Math.min(2, lastCol) } },
        ...(lastCol >= 3 ? [{ s: { r: 0, c: 3 }, e: { r: 0, c: lastCol } }] : []),
        { s: { r: 1, c: 0 }, e: { r: 1, c: lastCol } },
        { s: { r: 2, c: 0 }, e: { r: 2, c: lastCol } },
        ...[1, 2, 3, 4].flatMap((offset) => [
          { s: { r: timetableEndRow + offset, c: 0 }, e: { r: timetableEndRow + offset, c: rightFooterCol - 1 } },
          { s: { r: timetableEndRow + offset, c: rightFooterCol }, e: { r: timetableEndRow + offset, c: lastCol } },
        ]),
        ...Array.from({ length: showSession ? 3 : 2 }, (_, c) => ({ s: { r: 3, c }, e: { r: 4, c } })),
        { s: { r: 5, c: 0 }, e: { r: 5, c: showSession ? 2 : 1 } },
        ...classes.map((_, index) => ({ s: { r: 3, c: (showSession ? 3 : 2) + index * 2 }, e: { r: 3, c: (showSession ? 4 : 3) + index * 2 } })),
        ...classes.map((_, index) => ({ s: { r: 5, c: (showSession ? 3 : 2) + index * 2 }, e: { r: 5, c: (showSession ? 4 : 3) + index * 2 } })),
        ...sessionMergeRanges,
        ...dayMergeRanges,
      ];
      ws['!cols'] = showSession ? [{ wch: 8 }, { wch: 7 }, { wch: 5 }, ...classes.flatMap(() => [{ wch: 10 }, { wch: 12 }])] : [{ wch: 8 }, { wch: 5 }, ...classes.flatMap(() => [{ wch: 10 }, { wch: 12 }])];
      ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
      ws['!rows'] = rows.map((_, index) => ({ hpt: index === 0 ? 24 : index < 3 ? 20 : index < 5 ? 20 : index > timetableEndRow ? 24 : 24 }));

      const border = { top: { style: 'thin', color: { rgb: '64748B' } }, bottom: { style: 'thin', color: { rgb: '64748B' } }, left: { style: 'thin', color: { rgb: '64748B' } }, right: { style: 'thin', color: { rgb: '64748B' } } };
      const cellStyle = (fill: string, bold = false, align: 'left' | 'center' = 'center') => ({
        font: { name: 'Arial', sz: 10, bold, color: { rgb: '172554' } },
        fill: { patternType: 'solid', fgColor: { rgb: fill } },
        alignment: { horizontal: align, vertical: 'center', wrapText: true },
        border,
      });
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c <= lastCol; c++) {
          const address = XLSX.utils.encode_cell({ r, c });
          if (!ws[address]) ws[address] = { t: 's', v: '' };
          if (r === 0) ws[address].s = { ...cellStyle('FFFFFF', true, c === 0 ? 'left' : 'center'), font: { name: 'Arial', sz: 13, bold: true, color: { rgb: '111827' } } };
          else if (r === 2) ws[address].s = { ...cellStyle(isMorning ? 'FEF3C7' : 'EDE9FE', true, 'center'), font: { name: 'Arial', sz: 11, bold: true, color: { rgb: isMorning ? '92400E' : '5B21B6' } } };
          else if (r === 3 || r === 4 || r === 5) ws[address].s = cellStyle(r === 3 ? 'CBD5E1' : 'E2E8F0', true);
          else if (r >= 6 && r <= timetableEndRow) {
            const fill = Math.floor((r - 6) / dayWidth) % 2 === 0 ? 'FFFFFF' : 'EAF2F8';
            ws[address].s = cellStyle(c === 0 ? 'F1F5F9' : fill, c < (showSession ? 3 : 2), 'center');
          } else if (r > timetableEndRow + 1) {
            ws[address].s = cellStyle('FFFFFF', r === timetableEndRow + 2, 'center');
          }
        }
      }
      return ws;
    };

    if (options.sessionMode === 'SPLIT_SHEETS') {
      XLSX.utils.book_append_sheet(wb, buildSessionSheet('MORNING'), 'Buoi_Sang');
      XLSX.utils.book_append_sheet(wb, buildSessionSheet('AFTERNOON'), 'Buoi_Chieu');
    } else if (options.sessionFilter === 'ALL' || !options.sessionFilter) {
      XLSX.utils.book_append_sheet(wb, buildSessionSheet('MORNING'), 'Toan_Truong');
    } else if (options.sessionFilter === 'MORNING') {
      XLSX.utils.book_append_sheet(wb, buildSessionSheet('MORNING'), 'Buoi_Sang');
    } else {
      XLSX.utils.book_append_sheet(wb, buildSessionSheet('AFTERNOON'), 'Buoi_Chieu');
    }
    XLSX.writeFile(wb, `TKB_TOAN_TRUONG_THEO_LOP_${options.sessionMode === 'SPLIT_SHEETS' ? 'TACH_BUOI_' : ''}TUAN_${weekNum}.xlsx`, { cellStyles: true });
  }

  /** Export the horizontal class matrix using the same subject and teacher labels as the web view. */
  public static exportMasterByClassRows(storage: StorageService, options: { weekNumber?: number; versionId?: string; sessionFilter?: 'ALL' | 'MORNING' | 'AFTERNOON'; classIds?: string[]; gradeFilter?: number | 'ALL' } = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const classes = (db.classes || []).filter((cls) => cls.active && (!options.classIds || options.classIds.includes(cls.id)) && (!options.gradeFilter || options.gradeFilter === 'ALL' || cls.grade === Number(options.gradeFilter)));
    const teachers = db.teachers || [];
    const subjects = db.subjects || [];
    const entries = storage.getTimetableEntries(options.versionId);
    const weekNum = options.weekNumber || 1;
    const sessions: SessionType[] = options.sessionFilter === 'MORNING' ? ['MORNING'] : options.sessionFilter === 'AFTERNOON' ? ['AFTERNOON'] : ['MORNING', 'AFTERNOON'];
    const columns = DAYS_OF_WEEK.flatMap((day) => sessions.flatMap((session) => {
      const count = session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods;
      return Array.from({ length: count }, (_, index) => ({ day, session, period: index + 1, label: `${session === 'MORNING' ? 'S' : 'C'}${index + 1}` }));
    }));
    const baseColumns = 2;
    const rows: any[][] = [
      [`THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO LỚP - MA TRẬN HÀNG NGANG`],
      [`${settings.school_name.toUpperCase()} | Năm học: ${settings.school_year} | Học kỳ: ${settings.semester} | Tuần: ${weekNum}`],
      ['Lớp', 'GVCN', ...DAYS_OF_WEEK.flatMap((day) => [DAY_NAMES[day].toUpperCase(), ...Array(Math.max(0, (sessions.reduce((total, session) => total + (session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods), 0)) - 1)).fill('')])],
      ['', '', ...columns.map((column) => column.label)],
    ];
    classes.forEach((cls) => {
      const homeroom = teachers.find((teacher) => teacher.id === cls.homeroom_teacher_id);
      const row: any[] = [`${cls.class_code}\nK${cls.grade}`, formatTeacherShortName(homeroom?.full_name) || '---'];
      columns.forEach((column) => {
        const entry = entries.find((item) => item.class_id === cls.id && item.day_of_week === column.day && item.session === column.session && item.period === column.period);
        const subject = entry ? subjects.find((item) => item.id === entry.subject_id) : undefined;
        const teacher = entry ? teachers.find((item) => item.id === entry.teacher_id) : undefined;
        const isFlag = column.day === 'MON' && column.session === 'MORNING' && column.period === 1;
        row.push(entry ? formatEntryCell(subject?.subject_name, subject?.subject_code, teacher?.full_name, isFlag, false) : '');
      });
      rows.push(row);
    });

    const ws = XLSX.utils.aoa_to_sheet(rows);
    const periodsPerDay = columns.length / DAYS_OF_WEEK.length;
    ws['!merges'] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: baseColumns + columns.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: baseColumns + columns.length - 1 } },
      { s: { r: 2, c: 0 }, e: { r: 3, c: 0 } },
      { s: { r: 2, c: 1 }, e: { r: 3, c: 1 } },
      ...DAYS_OF_WEEK.map((_, index) => ({ s: { r: 2, c: baseColumns + index * periodsPerDay }, e: { r: 2, c: baseColumns + (index + 1) * periodsPerDay - 1 } })),
    ];
    ws['!cols'] = [{ wch: 10 }, { wch: 12 }, ...columns.map(() => ({ wch: 10 }))];
    ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
    const border = { top: { style: 'thin', color: { rgb: '64748B' } }, bottom: { style: 'thin', color: { rgb: '64748B' } }, left: { style: 'thin', color: { rgb: '64748B' } }, right: { style: 'thin', color: { rgb: '64748B' } } };
    for (let r = 0; r < rows.length; r++) {
      for (let c = 0; c < baseColumns + columns.length; c++) {
        const address = XLSX.utils.encode_cell({ r, c });
        if (!ws[address]) ws[address] = { t: 's', v: '' };
        const header = r === 2 || r === 3;
        ws[address].s = {
          font: { name: 'Arial', sz: r === 0 ? 14 : 9, bold: r < 4 || c < 2, color: { rgb: '111827' } },
          fill: { patternType: 'solid', fgColor: { rgb: r === 2 ? 'CBD5E1' : r === 3 ? 'E2E8F0' : r >= 4 && (r - 4) % 2 ? 'F8FAFC' : 'FFFFFF' } },
          alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
          border: r >= 2 ? border : undefined,
        };
      }
    }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Ma_tran_lop');
    XLSX.writeFile(wb, `TKB_TOAN_TRUONG_MA_TRAN_TUAN_${weekNum}.xlsx`, { cellStyles: true });
  }

  /**
   * Xuất Excel theo giáo viên, mỗi buổi là một sheet và mỗi giáo viên là một cột.
   */
  public static exportMasterByTeacherColumns(storage: StorageService, options: { weekNumber?: number; versionId?: string; sessionFilter?: 'ALL' | 'MORNING' | 'AFTERNOON'; sessionMode?: ExportSessionMode; teacherIds?: string[]; selectedSubjectIds?: string[]; includeWeekPattern?: boolean } = {}) {
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const teachers = (db.teachers || []).filter((t) => t.active && (!options.teacherIds || options.teacherIds.includes(t.id)));
    const classes = db.classes || [];
    const subjects = db.subjects || [];
    const allEntries = storage.getTimetableEntries(options.versionId);
    const weekNum = options.weekNumber || 1;

    const wb = XLSX.utils.book_new();
    const buildTeacherSheet = (splitSession?: SessionType) => {
      const sessions: SessionType[] = splitSession ? [splitSession] : options.sessionFilter === 'MORNING' ? ['MORNING'] : options.sessionFilter === 'AFTERNOON' ? ['AFTERNOON'] : ['MORNING', 'AFTERNOON'];
      const showSession = sessions.length > 1;
      const firstTeacherCol = showSession ? 3 : 2;
      const rows: any[][] = [
        [`PHÒNG GD&ĐT HUYỆN / THÀNH PHỐ | THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO GIÁO VIÊN`],
        [`${settings.school_name.toUpperCase()} | Năm học: ${settings.school_year} | Học kỳ: ${settings.semester} | Tuần: ${weekNum}`],
      ];
      rows.push([...(showSession ? ['Thứ', 'Buổi', 'Tiết'] : ['Thứ', 'Tiết']), ...teachers.map((tch) => {
        const mainSub = subjects.find((s) => s.id === tch.main_subject_id);
        return `${formatTeacherShortName(tch.full_name)}\n${mainSub?.subject_code || tch.department || ''}`;
      })]);
      rows.push([...(showSession ? ['Tổng số tiết dạy:', '', ''] : ['Tổng số tiết dạy:', '']), ...teachers.map((tch) => `${allEntries.filter((entry) => entry.teacher_id === tch.id).length} tiết`)]);

      const dayMerges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
      const sessionMerges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [];
      const dailyRows = sessions.reduce((sum, session) => sum + (session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods), 0);
      DAYS_OF_WEEK.forEach((day) => {
        const firstDayRow = rows.length;
        sessions.forEach((session, sessionIndex) => {
          const periodCount = session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods;
          const firstSessionRow = rows.length;
          for (let period = 1; period <= periodCount; period++) {
            const row: any[] = [period === 1 && sessionIndex === 0 ? DAY_NAMES[day] : ''];
            if (showSession) row.push(period === 1 ? session === 'MORNING' ? 'Sáng' : 'Chiều' : '');
            row.push(period);
            teachers.forEach((teacher) => {
              const entry = allEntries.find((item) => item.teacher_id === teacher.id && item.day_of_week === day && item.session === session && item.period === period && (!options.selectedSubjectIds?.length || options.selectedSubjectIds.includes(item.subject_id)));
              if (!entry) {
                row.push('');
                return;
              }
              const cls = classes.find((item) => item.id === entry.class_id);
              const subject = subjects.find((item) => item.id === entry.subject_id);
              const patternLabel = options.includeWeekPattern === false ? '' : entry.academic_week_pattern === 'ODD' ? '\nLẻ' : entry.academic_week_pattern === 'EVEN' ? '\nChẵn' : '';
              row.push(`${cls?.class_code || ''}\n${subject?.subject_code || subject?.subject_name || ''}${patternLabel}`);
            });
            rows.push(row);
          }
          if (showSession && periodCount > 1) sessionMerges.push({ s: { r: firstSessionRow, c: 1 }, e: { r: rows.length - 1, c: 1 } });
        });
        if (dailyRows > 1) dayMerges.push({ s: { r: firstDayRow, c: 0 }, e: { r: rows.length - 1, c: 0 } });
      });

    const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!merges'] = [
        { s: { r: 0, c: 0 }, e: { r: 0, c: firstTeacherCol + teachers.length - 1 } },
        { s: { r: 1, c: 0 }, e: { r: 1, c: firstTeacherCol + teachers.length - 1 } },
        { s: { r: 3, c: 0 }, e: { r: 3, c: firstTeacherCol - 1 } },
        ...sessionMerges,
        ...dayMerges,
      ];
      ws['!cols'] = showSession ? [{ wch: 8 }, { wch: 7 }, { wch: 5 }, ...teachers.map(() => ({ wch: 15 }))] : [{ wch: 8 }, { wch: 5 }, ...teachers.map(() => ({ wch: 15 }))];
      ws['!pageSetup'] = { orientation: 'landscape', fitToWidth: 1, fitToHeight: 0 };
      const border = { top: { style: 'thin', color: { rgb: '64748B' } }, bottom: { style: 'thin', color: { rgb: '64748B' } }, left: { style: 'thin', color: { rgb: '64748B' } }, right: { style: 'thin', color: { rgb: '64748B' } } };
      for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c <= firstTeacherCol + teachers.length - 1; c++) {
          const address = XLSX.utils.encode_cell({ r, c });
          if (!ws[address]) ws[address] = { t: 's', v: '' };
          ws[address].s = {
            font: { name: 'Arial', sz: r < 2 ? 12 : 9, bold: r < 4 || c < firstTeacherCol, color: { rgb: '111827' } },
            fill: { patternType: 'solid', fgColor: { rgb: r === 2 ? 'CBD5E1' : r === 3 ? 'E2E8F0' : r >= 4 && Math.floor((r - 4) / Math.max(1, dailyRows)) % 2 ? 'F8FAFC' : 'FFFFFF' } },
            alignment: { horizontal: 'center', vertical: 'center', wrapText: true },
            border: r >= 2 ? border : undefined,
          };
        }
      }
      return ws;
    };

    if (options.sessionMode === 'SPLIT_SHEETS') {
      XLSX.utils.book_append_sheet(wb, buildTeacherSheet('MORNING'), 'Buoi_Sang');
      XLSX.utils.book_append_sheet(wb, buildTeacherSheet('AFTERNOON'), 'Buoi_Chieu');
    } else {
      const sheetName = options.sessionFilter === 'MORNING' ? 'Buoi_Sang' : options.sessionFilter === 'AFTERNOON' ? 'Buoi_Chieu' : 'Toan_Truong';
      XLSX.utils.book_append_sheet(wb, buildTeacherSheet(), sheetName);
    }
    XLSX.writeFile(wb, `TKB_TOAN_TRUONG_THEO_GV_COT_TUAN_${weekNum}.xlsx`, { cellStyles: true });
  }
}
