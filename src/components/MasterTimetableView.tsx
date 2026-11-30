import React, { useState, useEffect, useMemo } from 'react';
import {
  TableProperties,
  Sparkles,
  Printer,
  FileSpreadsheet,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Layers,
  Filter,
  Eye,
  RefreshCw,
  Search,
  School,
  Lock,
  Unlock,
  AlertCircle,
  Users,
  GraduationCap,
  LayoutGrid,
  Columns,
  Rows,
  Wrench,
  Edit3,
} from 'lucide-react';
import {
  ClassItem,
  Teacher,
  Subject,
  Room,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  SessionType,
  AcademicWeekPattern,
  TimetableEntry,
  ConflictDetail,
} from '../types';
import { StorageService } from '../db/storage';
import { SchedulingEngine } from '../engine/SchedulingEngine';
import { ExportService } from '../engine/ExportService';
import { ConflictQuickFixModal } from './ConflictQuickFixModal';
import { formatEntryCell, formatTeacherShortName, formatSubjectShortName } from '../utils/formatters';
import { getConflictGuidance } from '../utils/conflictGuidance';

interface MasterTimetableViewProps {
  storage: StorageService;
  engine: SchedulingEngine;
  onOpenAutoScheduler: () => void;
  readOnly?: boolean;
}

type ViewLayoutMode = 'CLASS_COLUMNS' | 'TEACHER_COLUMNS' | 'CLASS_ROWS';

interface ScheduleRowSlot {
  key: string;
  day: DayOfWeek;
  dayName: string;
  session: SessionType;
  period: number;
  isFirstRowOfDay: boolean;
  totalDayRows: number;
  isFirstRowOfSession: boolean;
  sessionRowsCount: number;
}

interface HorizontalColumnSlot {
  key: string;
  day: DayOfWeek;
  session: SessionType;
  period: number;
  label: string;
}

interface QuickFixState {
  isOpen: boolean;
  entry?: TimetableEntry | null;
  conflict?: ConflictDetail | null;
  day?: DayOfWeek;
  session?: SessionType;
  period?: number;
  classId?: string;
  teacherId?: string;
}

export const MasterTimetableView: React.FC<MasterTimetableViewProps> = ({
  storage,
  engine,
  onOpenAutoScheduler,
  readOnly = false,
}) => {
  const [db, setDb] = useState(() => storage.getDB());

  const handleSyncData = () => {
    setDb({ ...storage.getDB() });
    showToast('🔄 Đã đồng bộ và làm mới toàn bộ dữ liệu từ bộ nhớ!');
  };

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setDb({ ...storage.getDB() });
    });
    return () => unsub();
  }, [storage]);

  const classes = db.classes || [];
  const teachers = db.teachers || [];
  const subjects = db.subjects || [];
  const rooms = db.rooms || [];
  const settings = db.schoolSettings;
  const academicWeeks = db.academicWeeks || [];

  const [layoutMode, setLayoutMode] = useState<ViewLayoutMode>('CLASS_COLUMNS');
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(1);
  const [selectedSessionFilter, setSelectedSessionFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON'>('ALL');
  const showSessionColumn = selectedSessionFilter === 'ALL';
  const [selectedGradeFilter, setSelectedGradeFilter] = useState<number | 'ALL'>('ALL');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string | 'ALL'>('ALL');
  const [displayMode, setDisplayMode] = useState<'SHORT_NAME' | 'FULL_NAME' | 'SUBJECT_ONLY'>('SHORT_NAME');
  const [printOrientation, setPrintOrientation] = useState<'portrait' | 'landscape'>('landscape');
  const [searchQuery, setSearchQuery] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);

  // Quick Fix Modal State
  const [quickFixState, setQuickFixState] = useState<QuickFixState>({ isOpen: false });

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // Active version & entries
  const currentWeek = academicWeeks.find((w) => w.week_number === selectedWeekNumber) || academicWeeks[0];
  const activeVersion = storage.getActiveVersionForWeek(selectedWeekNumber);
  const allEntries = storage.getTimetableEntries(activeVersion?.id);

  // Departments list for teachers
  const departments = useMemo(() => {
    const set = new Set<string>();
    teachers.forEach((t) => {
      if (t.department) set.add(t.department);
    });
    return Array.from(set);
  }, [teachers]);

  // Conflicts check
  const conflicts: ConflictDetail[] = useMemo(() => {
    return engine.detectConflicts(allEntries);
  }, [engine, allEntries]);

  // Conflict lookup keys
  const classConflictMap = useMemo(() => {
    const map = new Map<string, ConflictDetail[]>();
    conflicts.forEach((c) => {
      if (c.class_id && c.day && c.session && c.period) {
        const key = `${c.class_id}_${c.day}_${c.session}_${c.period}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(c);
      }
    });
    return map;
  }, [conflicts]);

  const teacherConflictMap = useMemo(() => {
    const map = new Map<string, ConflictDetail[]>();
    conflicts.forEach((c) => {
      if (c.teacher_id && c.day && c.session && c.period) {
        const key = `${c.teacher_id}_${c.day}_${c.session}_${c.period}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key)!.push(c);
      }
    });
    return map;
  }, [conflicts]);

  // Filter classes
  const filteredClasses = useMemo(() => {
    return classes.filter((c) => {
      if (!c.active) return false;
      if (selectedGradeFilter !== 'ALL' && c.grade !== selectedGradeFilter) return false;
      if (searchQuery.trim() && layoutMode !== 'TEACHER_COLUMNS') {
        const q = searchQuery.toLowerCase();
        const tchName = teachers.find((t) => t.id === c.homeroom_teacher_id)?.full_name?.toLowerCase() || '';
        return c.class_name.toLowerCase().includes(q) || c.class_code.toLowerCase().includes(q) || tchName.includes(q);
      }
      return true;
    });
  }, [classes, selectedGradeFilter, searchQuery, teachers, layoutMode]);

  // Filter teachers
  const filteredTeachers = useMemo(() => {
    return teachers.filter((t) => {
      if (!t.active) return false;
      if (selectedDeptFilter !== 'ALL' && t.department !== selectedDeptFilter) return false;
      if (searchQuery.trim() && layoutMode === 'TEACHER_COLUMNS') {
        const q = searchQuery.toLowerCase();
        const mainSubName = subjects.find((s) => s.id === t.main_subject_id)?.subject_name?.toLowerCase() || '';
        return t.full_name.toLowerCase().includes(q) || t.teacher_code.toLowerCase().includes(q) || mainSubName.includes(q);
      }
      return true;
    });
  }, [teachers, selectedDeptFilter, searchQuery, subjects, layoutMode]);

  // Precompute flat row slots for pure, error-free React table rendering
  const scheduleRowSlots = useMemo<ScheduleRowSlot[]>(() => {
    const slots: ScheduleRowSlot[] = [];
    const showMorning = selectedSessionFilter !== 'AFTERNOON';
    const showAfternoon = selectedSessionFilter !== 'MORNING';
    const morningCount = showMorning ? settings.morning_periods : 0;
    const afternoonCount = showAfternoon ? settings.afternoon_periods : 0;
    const totalDayRows = morningCount + afternoonCount;

    DAYS_OF_WEEK.forEach((day) => {
      let isFirstDayRow = true;

      if (showMorning) {
        for (let p = 1; p <= settings.morning_periods; p++) {
          slots.push({
            key: `slot-${day}-MORNING-${p}`,
            day,
            dayName: DAY_NAMES[day],
            session: 'MORNING',
            period: p,
            isFirstRowOfDay: isFirstDayRow,
            totalDayRows,
            isFirstRowOfSession: p === 1,
            sessionRowsCount: settings.morning_periods,
          });
          isFirstDayRow = false;
        }
      }

      if (showAfternoon) {
        for (let p = 1; p <= settings.afternoon_periods; p++) {
          slots.push({
            key: `slot-${day}-AFTERNOON-${p}`,
            day,
            dayName: DAY_NAMES[day],
            session: 'AFTERNOON',
            period: p,
            isFirstRowOfDay: isFirstDayRow,
            totalDayRows,
            isFirstRowOfSession: p === 1,
            sessionRowsCount: settings.afternoon_periods,
          });
          isFirstDayRow = false;
        }
      }
    });

    return slots;
  }, [selectedSessionFilter, settings.morning_periods, settings.afternoon_periods]);

  // Precompute horizontal column slots for classic matrix view
  const horizontalColumns = useMemo<HorizontalColumnSlot[]>(() => {
    const cols: HorizontalColumnSlot[] = [];
    const showMorning = selectedSessionFilter !== 'AFTERNOON';
    const showAfternoon = selectedSessionFilter !== 'MORNING';

    DAYS_OF_WEEK.forEach((day) => {
      if (showMorning) {
        for (let p = 1; p <= settings.morning_periods; p++) {
          cols.push({
            key: `col-m-${day}-${p}`,
            day,
            session: 'MORNING',
            period: p,
            label: `S${p}`,
          });
        }
      }
      if (showAfternoon) {
        for (let p = 1; p <= settings.afternoon_periods; p++) {
          cols.push({
            key: `col-a-${day}-${p}`,
            day,
            session: 'AFTERNOON',
            period: p,
            label: `C${p}`,
          });
        }
      }
    });

    return cols;
  }, [selectedSessionFilter, settings.morning_periods, settings.afternoon_periods]);

  // Open Quick Fix for a cell or conflict
  const handleOpenQuickFix = (
    classId?: string,
    day?: DayOfWeek,
    session?: SessionType,
    period?: number,
    entry?: TimetableEntry | null,
    conflict?: ConflictDetail | null,
    teacherId?: string
  ) => {
    if (readOnly) return;
    setQuickFixState({
      isOpen: true,
      classId,
      day,
      session,
      period,
      entry,
      conflict,
      teacherId,
    });
  };

  // Clear Timetable Data
  const handleClearTimetable = () => {
    if (readOnly) return;
    const res = storage.clearAllTimetableData();
    setIsConfirmClearOpen(false);
    showToast(`🗑️ Đã làm sạch toàn bộ dữ liệu TKB cũ (${res.clearedEntries} tiết đã xóa). Sẵn sàng xếp mới!`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="space-y-4">
      <style>{`@media print { @page { size: A4 ${printOrientation}; margin: 8mm 6mm; } #printable-timetable .overflow-x-auto { overflow: visible !important; } #printable-timetable table { min-width: 0 !important; } }`}</style>
      {/* Week Selector & Action Bar (Hidden on print) */}
      <div className="no-print bg-gradient-to-r from-blue-50 via-sky-50 to-slate-50 text-slate-800 rounded-2xl p-4 shadow-sm border border-blue-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <School className="w-5 h-5 text-blue-700" />
            <h1 className="text-base sm:text-lg font-black tracking-wide">
              THỜI KHÓA BIỂU TOÀN TRƯỜNG THCS
            </h1>
          </div>

          {!readOnly && <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={handleSyncData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 rounded-lg transition-all cursor-pointer"
              title="Đồng bộ lại toàn bộ dữ liệu từ bộ nhớ"
            >
              <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
              <span>Đồng bộ dữ liệu</span>
            </button>

            <button
              onClick={() => setIsConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-red-600/90 hover:bg-red-700 text-white rounded-lg shadow-sm transition-all cursor-pointer"
              title="Xóa toàn bộ tiết đã xếp để chuẩn bị xếp lại từ đầu"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Làm sạch dữ liệu TKB cũ</span>
            </button>

            <button
              onClick={onOpenAutoScheduler}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-extrabold bg-gradient-to-r from-blue-500 to-indigo-600 hover:from-blue-600 hover:to-indigo-700 text-white rounded-lg shadow-sm transition-all hover:scale-105 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 animate-pulse" />
              <span>Xếp TKB Tự Động</span>
            </button>
          </div>}
        </div>

        {/* Academic Weeks Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
          {academicWeeks.map((w) => {
            const isSelected = w.week_number === selectedWeekNumber;
            return (
              <button
                key={w.id}
                onClick={() => setSelectedWeekNumber(w.week_number)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-md ring-2 ring-blue-300'
                    : 'bg-white/80 hover:bg-white text-slate-700 border border-slate-200'
                }`}
              >
                <span>Tuần {w.week_number}</span>
                <span className={`text-[10px] px-1 rounded font-black ${w.week_pattern === 'ODD' ? 'bg-amber-400 text-slate-900' : 'bg-purple-400 text-slate-900'}`}>
                  {w.week_pattern === 'ODD' ? 'LẺ' : 'CHẴN'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Layout Switcher & Filters (Hidden on print) */}
      <div className="no-print bg-white rounded-2xl border border-slate-200 p-3.5 shadow-sm space-y-3">
        {/* Row 1: Primary Layout Mode Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setLayoutMode('CLASS_COLUMNS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                layoutMode === 'CLASS_COLUMNS'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <Columns className="w-4 h-4" />
              <span>MỖI LỚP 2 CỘT: MÔN / GV</span>
            </button>

            <button
              onClick={() => setLayoutMode('TEACHER_COLUMNS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                layoutMode === 'TEACHER_COLUMNS'
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-700 hover:bg-white/70'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>MỖI GIÁO VIÊN 1 CỘT (QUẢN LÝ BGH)</span>
            </button>

            <button
              onClick={() => setLayoutMode('CLASS_ROWS')}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                layoutMode === 'CLASS_ROWS'
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'text-slate-600 hover:bg-white/70'
              }`}
            >
              <Rows className="w-4 h-4" />
              <span>Ma trận Hàng ngang</span>
            </button>
          </div>

          {/* Export & Print Group */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (layoutMode === 'TEACHER_COLUMNS') {
                  ExportService.exportMasterByTeacherColumns(storage, {
                    weekNumber: selectedWeekNumber,
                    versionId: activeVersion?.id,
                    sessionFilter: selectedSessionFilter,
                    teacherIds: filteredTeachers.map((teacher) => teacher.id),
                  });
                } else if (layoutMode === 'CLASS_ROWS') {
                  ExportService.exportMasterByClassRows(storage, {
                    weekNumber: selectedWeekNumber,
                    versionId: activeVersion?.id,
                    sessionFilter: selectedSessionFilter,
                    gradeFilter: selectedGradeFilter,
                    classIds: filteredClasses.map((cls) => cls.id),
                  });
                } else {
                  ExportService.exportMasterByClassColumns(storage, {
                    weekNumber: selectedWeekNumber,
                    versionId: activeVersion?.id,
                    sessionFilter: selectedSessionFilter,
                    gradeFilter: selectedGradeFilter,
                    classIds: filteredClasses.map((cls) => cls.id),
                    displayMode,
                  });
                }
                showToast('📊 Đã xuất file Excel theo bố cục đang xem trên web!');
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
              <span>Xuất Excel ({layoutMode === 'TEACHER_COLUMNS' ? 'Mỗi GV 1 Cột' : layoutMode === 'CLASS_ROWS' ? 'Ma trận hàng ngang' : 'Mỗi Lớp: Môn / GV'})</span>
            </button>

            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In TKB (Bản in chuẩn)</span>
            </button>

            <label className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <span>Giấy in:</span>
              <select
                value={printOrientation}
                onChange={(event) => setPrintOrientation(event.target.value as 'portrait' | 'landscape')}
                className="bg-white border border-slate-300 rounded-lg px-2 py-1.5"
                aria-label="Chọn khổ giấy in thời khóa biểu"
              >
                <option value="portrait">A4 đứng</option>
                <option value="landscape">A4 ngang</option>
              </select>
            </label>
          </div>
        </div>

        {/* Row 2: Secondary Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Session Filter */}
            <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                onClick={() => setSelectedSessionFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  selectedSessionFilter === 'ALL' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Cả ngày
              </button>
              <button
                onClick={() => setSelectedSessionFilter('MORNING')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  selectedSessionFilter === 'MORNING' ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                ☀️ Sáng
              </button>
              <button
                onClick={() => setSelectedSessionFilter('AFTERNOON')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  selectedSessionFilter === 'AFTERNOON' ? 'bg-white text-purple-700 shadow-2xs' : 'text-slate-600'
                }`}
              >
                🌙 Chiều
              </button>
            </div>

            {/* Grade Filter */}
            {layoutMode !== 'TEACHER_COLUMNS' && (
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Khối:</span>
                <select
                  value={selectedGradeFilter}
                  onChange={(e) => setSelectedGradeFilter(e.target.value === 'ALL' ? 'ALL' : Number(e.target.value))}
                  className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg px-2 py-1"
                >
                  <option value="ALL">Tất cả khối (6,7,8,9)</option>
                  <option value={6}>Khối 6 (Tin Tuần Lẻ)</option>
                  <option value={7}>Khối 7 (Tin Tuần Chẵn)</option>
                  <option value={8}>Khối 8 (Tin Tuần Chẵn)</option>
                  <option value={9}>Khối 9 (Tin Tuần Lẻ)</option>
                </select>
              </div>
            )}

            {/* Department Filter */}
            {layoutMode === 'TEACHER_COLUMNS' && (
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-bold text-slate-500 uppercase">Tổ bộ môn:</span>
                <select
                  value={selectedDeptFilter}
                  onChange={(e) => setSelectedDeptFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg px-2 py-1"
                >
                  <option value="ALL">Tất cả tổ chuyên môn</option>
                  {departments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Display Cell Mode */}
            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold text-slate-500 uppercase">Hiển thị ô:</span>
              <select
                value={displayMode}
                onChange={(e) => setDisplayMode(e.target.value as any)}
                className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg px-2 py-1 font-bold"
              >
                <option value="SHORT_NAME">Môn | Tên GV viết tắt (Toán | T. Mai)</option>
                <option value="FULL_NAME">Đầy đủ (Toán • Trần Văn Mai)</option>
                <option value="SUBJECT_ONLY">Chỉ Tên Môn</option>
              </select>
            </div>
          </div>

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={layoutMode === 'TEACHER_COLUMNS' ? 'Tìm GV, môn...' : 'Tìm lớp, GVCN...'}
              className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg pl-8 pr-2.5 py-1 w-36 sm:w-48"
            />
          </div>
        </div>
      </div>

      {/* Conflict Alert Banner with 1-Click Fix Buttons (Hidden on print) */}
      {conflicts.length > 0 && (
        <div className="no-print bg-red-50 border-2 border-red-300 rounded-2xl p-4 shadow-sm animate-in fade-in">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 flex-1">
              <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5 animate-pulse" />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-extrabold text-sm text-red-900">
                    CẢNH BÁO TRÙNG LỊCH & VI PHẠM: Phát hiện {conflicts.length} vi phạm
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-red-200 text-red-900 animate-pulse">
                    ⚡ Click vào từng lỗi bên dưới để sửa ngay
                  </span>
                </div>
                <p className="text-xs text-red-700">
                  Nhấp trực tiếp vào bất kỳ mục cảnh báo hoặc ô viền đỏ nào để mở bảng công cụ <strong>Đổi Giáo Viên / Chuyển Tiết / Đổi Vị Trí</strong> tức thì:
                </p>

                {/* Clickable conflict badges */}
                <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pt-1">
                  {conflicts.map((c, i) => (
                    (() => {
                      const guidance = getConflictGuidance(c);
                      return (
                    <button
                      disabled={readOnly}
                      key={`conflict-btn-${c.id || ''}-${i}`}
                      type="button"
                      onClick={() => handleOpenQuickFix(c.class_id, c.day, c.session, c.period, null, c, c.teacher_id)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold bg-white hover:bg-red-100/80 border-2 border-red-300 text-red-900 shadow-xs hover:scale-102 transition-all cursor-pointer text-left"
                    >
                      <Wrench className="w-3.5 h-3.5 text-red-600 shrink-0" />
                      <span className="flex flex-col gap-1 flex-1">
                        <span>{c.message}</span>
                        <span className="font-medium text-[11px] text-slate-700"><strong>Vì sao:</strong> {guidance.reason}</span>
                        <span className="font-medium text-[11px] text-blue-800"><strong>Đề xuất:</strong> {guidance.suggestion}</span>
                      </span>
                      <span className="text-[10px] px-1.5 py-0.2 bg-red-600 text-white rounded font-bold ml-1">
                        Sửa ngay ➔
                      </span>
                    </button>
                      );
                    })()
                  ))}
                </div>
              </div>
            </div>

            {!readOnly && <button
              onClick={onOpenAutoScheduler}
              className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-extrabold text-xs rounded-xl shadow-md cursor-pointer shrink-0 transition-transform hover:scale-105 flex items-center gap-1.5"
            >
              <Sparkles className="w-4 h-4" />
              <span>⚡ Tự động sửa 100%</span>
            </button>}
          </div>
        </div>
      )}

      {toastMsg && (
        <div className="no-print bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* ========================================================================= */}
      {/* PRINTABLE TIMETABLE CONTAINER (Optimized for Screen & Print Landscape A3/A4) */}
      {/* ========================================================================= */}
      <div id="printable-timetable" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden print:border-0 print:shadow-none print:m-0 print:p-0">
        <div className="hidden print:grid print:grid-cols-[1fr_2fr] print:items-center print:gap-3 print:border-b-2 print:border-black print:p-2 print:text-[11px]">
          <strong>PHÂN HIỆU {settings.school_name.toUpperCase()}</strong>
          <strong className="text-right">THỜI KHÓA BIỂU NĂM HỌC {settings.school_year} - HỌC KỲ {settings.semester}</strong>
          <strong className="col-span-2 text-center">Áp dụng từ Tuần {String(selectedWeekNumber).padStart(2, '0')} ({selectedSessionFilter === 'MORNING' ? 'BUỔI SÁNG' : selectedSessionFilter === 'AFTERNOON' ? 'BUỔI CHIỀU' : 'SÁNG VÀ CHIỀU'})</strong>
        </div>
        
        {/* Formal Header (Visible on Screen & Print) */}
        <div className="p-4 border-b border-slate-200 bg-slate-50/80 print:hidden">
          <div className="grid grid-cols-3 items-start text-xs print:text-[10px]">
            {/* Top Left */}
            <div className="text-left">
              <p className="font-bold text-slate-700 uppercase tracking-wider print:text-black">PHÒNG GD&ĐT HUYỆN / THÀNH PHỐ</p>
              <p className="font-black text-slate-900 text-sm sm:text-base uppercase tracking-wide print:text-black">
                {settings.school_name.toUpperCase()}
              </p>
            </div>

            {/* Top Center */}
            <div className="text-center">
              <h2 className="text-base sm:text-lg font-black text-blue-900 uppercase tracking-wide print:text-black">
                {layoutMode === 'TEACHER_COLUMNS'
                  ? 'THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO GIÁO VIÊN'
                  : 'THỜI KHÓA BIỂU TOÀN TRƯỜNG THEO LỚP'}
              </h2>
              <p className="font-bold text-slate-700 text-xs print:text-black">
                Năm học: {settings.school_year} • Học kỳ {settings.semester} • 
                <span className="text-blue-700 print:text-black font-black"> Tuần {selectedWeekNumber} ({currentWeek?.week_pattern === 'ODD' ? 'TUẦN LẺ' : 'TUẦN CHẴN'})</span>
              </p>
              <p className="text-[10px] text-slate-500 italic print:text-black">
                {selectedSessionFilter === 'MORNING' ? 'BUỔI SÁNG' : selectedSessionFilter === 'AFTERNOON' ? 'BUỔI CHIỀU' : 'TÁCH RIÊNG BUỔI SÁNG VÀ CHIỀU'}
                {' • Khối 6, 9 học Tin học tuần lẻ • Khối 7, 8 học Tin học tuần chẵn'}
              </p>
            </div>

            {/* Top Right */}
            <div className="text-right">
              <p className="text-slate-600 print:text-black font-semibold">Áp dụng từ: <strong>{currentWeek?.start_date || 'Đầu học kỳ'}</strong></p>
              <p className="text-slate-500 print:text-black text-[10px]">Mẫu chuẩn Bộ GD&ĐT • Khổ A4 {printOrientation === 'portrait' ? 'đứng' : 'ngang'}</p>
            </div>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* VIEW 1: TOÀN TRƯỜNG THEO LỚP (MỖI LỚP 1 CỘT - CHUẨN IN ẤN BẢNG TIN) */}
        {/* ===================================================================== */}
        {layoutMode === 'CLASS_COLUMNS' && (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full border-collapse text-[11px] print:text-[9px] min-w-[1100px] print:min-w-full border border-slate-300 print:border-black">
              <thead>
                <tr className="bg-slate-900 text-white print:bg-slate-200 print:text-black text-center font-extrabold border-b border-slate-700 print:border-black">
                  <th rowSpan={2} className="p-2 w-14 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300 sticky left-0 z-20">
                    Thứ
                  </th>
                  {showSessionColumn && <th rowSpan={2} className="p-2 w-12 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300">Buổi</th>}
                  <th rowSpan={2} className="p-2 w-10 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300">
                    Tiết
                  </th>
                  {filteredClasses.map((cls) => (
                    <th
                      key={`col-class-${cls.id}`}
                      colSpan={2}
                      className="p-2 border-r border-slate-700 print:border-black min-w-[80px] max-w-[120px] text-center"
                    >
                      <span className="text-xs sm:text-sm font-black text-blue-300 print:text-black block">
                        {cls.class_code}
                      </span>
                      <span className="text-[9px] font-normal text-slate-300 print:text-black block">
                        Khối {cls.grade}
                      </span>
                    </th>
                  ))}
                </tr>

                <tr className="bg-slate-800 text-slate-200 print:bg-slate-100 print:text-black text-center font-bold border-b border-slate-400 print:border-black text-[9px]">
                  {filteredClasses.map((cls) => <React.Fragment key={`subheaders-${cls.id}`}>
                    <th className="w-16 border-r border-slate-700 print:border-black bg-blue-950/60 print:bg-slate-100">Môn</th>
                    <th className="w-16 border-r border-slate-700 print:border-black bg-indigo-950/60 print:bg-slate-100">GV</th>
                  </React.Fragment>)}
                </tr>

                <tr className="bg-slate-800 text-slate-200 print:bg-slate-100 print:text-black text-center font-bold border-b border-slate-400 print:border-black text-[10px]">
                  <th colSpan={showSessionColumn ? 3 : 2} className="p-1 border-r border-slate-700 print:border-black bg-slate-900 print:bg-slate-200 text-right pr-2">
                    GV Chủ nhiệm:
                  </th>
                  {filteredClasses.map((cls) => {
                    const homeroomTch = teachers.find((t) => t.id === cls.homeroom_teacher_id);
                    return (
                      <th
                        key={`homeroom-${cls.id}`}
                        colSpan={2}
                        className="p-1 border-r border-slate-700 print:border-black truncate text-[10px] font-semibold text-slate-200 print:text-black"
                        title={homeroomTch?.full_name || 'Chưa phân'}
                      >
                        {formatTeacherShortName(homeroomTch?.full_name) || '---'}
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {scheduleRowSlots.map((slot) => {
                  const isMorning = slot.session === 'MORNING';
                  const rowBg = isMorning
                    ? slot.period % 2 === 0
                      ? 'bg-slate-50/50'
                      : 'bg-white'
                    : slot.period % 2 === 0
                    ? 'bg-purple-50/20'
                    : 'bg-white';

                  return (
                    <tr
                      key={slot.key}
                      className={`border-b border-slate-200 print:border-black hover:bg-blue-50/30 transition-colors ${rowBg}`}
                    >
                      {slot.isFirstRowOfDay && (
                        <td
                          rowSpan={slot.totalDayRows}
                          className="p-2 font-black text-xs sm:text-sm text-center border-r-2 border-slate-800 print:border-black bg-slate-100 print:bg-white text-slate-900 sticky left-0 z-10 align-middle uppercase"
                        >
                          {slot.dayName}
                        </td>
                      )}

                      {showSessionColumn && slot.isFirstRowOfSession && (
                        <td
                          rowSpan={slot.sessionRowsCount}
                          className={`p-1.5 font-bold text-[11px] text-center border-r border-slate-300 print:border-black align-middle ${
                            isMorning
                              ? 'bg-amber-50/70 print:bg-white text-amber-900 print:text-black'
                              : 'bg-purple-50/70 print:bg-white text-purple-900 print:text-black'
                          }`}
                        >
                          {isMorning ? 'Sáng' : 'Chiều'}
                        </td>
                      )}

                      <td className="p-1 font-black text-xs text-center border-r border-slate-300 print:border-black bg-slate-100/80 print:bg-white text-slate-700 print:text-black">
                        {slot.period}
                      </td>

                      {/* Class Cells with Click-to-Fix Handler */}
                      {filteredClasses.map((cls) => {
                        const entry = allEntries.find(
                          (e) =>
                            e.class_id === cls.id &&
                            e.day_of_week === slot.day &&
                            e.session === slot.session &&
                            e.period === slot.period
                        );
                        const cellConflicts =
                          classConflictMap.get(`${cls.id}_${slot.day}_${slot.session}_${slot.period}`) || [];
                        const hasConflict = cellConflicts.length > 0;

                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const tch = entry ? teachers.find((t) => t.id === entry.teacher_id) : null;
                        const isFlag = slot.day === 'MON' && slot.session === 'MORNING' && slot.period === 1;

                        return (
                          <React.Fragment key={`cell-${cls.id}-${slot.day}-${slot.session}-${slot.period}`}>
                            <td
                              onClick={() => handleOpenQuickFix(cls.id, slot.day, slot.session, slot.period, entry, cellConflicts[0])}
                              title={hasConflict ? `⚠️ ${cellConflicts.map((c) => c.message).join(' | ')}` : entry ? `${sub?.subject_name} (Click để sửa)` : 'Ô trống (Click để thêm môn học)'}
                              className={`w-16 max-w-20 p-1 text-center border-r border-slate-200 print:border-black align-middle cursor-pointer hover:ring-2 hover:ring-blue-500 ${hasConflict ? 'bg-red-100 text-red-900 font-black' : entry && isFlag ? 'bg-red-50/80 text-red-800 print:bg-white' : !isMorning && entry ? 'bg-blue-50/30' : ''}`}
                            >
                              {entry ? <span className="block truncate font-black text-[10px] print:text-[8px]">{isFlag ? 'Chào cờ' : displayMode === 'FULL_NAME' ? (sub?.subject_name || '') : formatSubjectShortName(sub?.subject_name, sub?.subject_code)}</span> : <span className="text-slate-300 print:text-slate-400">+</span>}
                              {entry && entry.academic_week_pattern !== 'EVERY' && <span className="block text-[8px] text-slate-500">{entry.academic_week_pattern === 'ODD' ? 'Lẻ' : 'Chẵn'}</span>}
                            </td>
                            <td
                              onClick={() => handleOpenQuickFix(cls.id, slot.day, slot.session, slot.period, entry, cellConflicts[0])}
                              title={entry ? `GV: ${tch?.full_name || 'Chưa phân công'}` : 'Ô trống'}
                              className={`w-16 max-w-20 p-1 text-center border-r border-slate-200 print:border-black align-middle cursor-pointer hover:ring-2 hover:ring-blue-500 ${hasConflict ? 'bg-red-100 text-red-900' : !isMorning && entry ? 'bg-blue-50/30' : ''}`}
                            >
                              {entry && displayMode !== 'SUBJECT_ONLY' ? <span className="block truncate text-[10px] print:text-[8px]">{isFlag ? '' : displayMode === 'FULL_NAME' ? tch?.full_name : formatTeacherShortName(tch?.full_name)}</span> : null}
                              {hasConflict && <span className="no-print text-[8px] font-bold text-red-700">!</span>}
                            </td>
                          </React.Fragment>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 2: TOÀN TRƯỜNG THEO GIÁO VIÊN (MỖI GIÁO VIÊN 1 CỘT - QUẢN LÝ BGH) */}
        {/* ========================================================================= */}
        {layoutMode === 'TEACHER_COLUMNS' && (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full border-collapse text-[11px] print:text-[9px] min-w-[1200px] print:min-w-full border border-slate-300 print:border-black">
              <thead>
                <tr className="bg-slate-900 text-white print:bg-slate-200 print:text-black text-center font-extrabold border-b border-slate-700 print:border-black">
                  <th className="p-2 w-14 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300 sticky left-0 z-20">
                    Thứ
                  </th>
                  {showSessionColumn && <th className="p-2 w-12 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300">Buổi</th>}
                  <th className="p-2 w-10 border-r border-slate-700 print:border-black bg-slate-950 print:bg-slate-300">
                    Tiết
                  </th>
                  {filteredTeachers.map((tch) => {
                    const mainSub = subjects.find((s) => s.id === tch.main_subject_id);
                    return (
                      <th
                        key={`col-tch-${tch.id}`}
                        className="p-2 border-r border-slate-700 print:border-black min-w-[85px] max-w-[130px] text-center"
                      >
                        <span className="text-xs sm:text-sm font-black text-indigo-300 print:text-black block truncate" title={tch.full_name}>
                          {formatTeacherShortName(tch.full_name)}
                        </span>
                        <span className="text-[9px] font-normal text-slate-300 print:text-black block truncate" title={tch.department}>
                          {mainSub?.subject_code || tch.department}
                        </span>
                      </th>
                    );
                  })}
                </tr>

                <tr className="bg-slate-800 text-slate-200 print:bg-slate-100 print:text-black text-center font-bold border-b border-slate-400 print:border-black text-[10px]">
                  <th colSpan={showSessionColumn ? 3 : 2} className="p-1 border-r border-slate-700 print:border-black bg-slate-900 print:bg-slate-200 text-right pr-2">
                    Tổng số tiết dạy:
                  </th>
                  {filteredTeachers.map((tch) => {
                    const tchEntries = allEntries.filter((e) => e.teacher_id === tch.id);
                    return (
                      <th
                        key={`count-${tch.id}`}
                        className="p-1 border-r border-slate-700 print:border-black text-[10px] font-bold text-amber-300 print:text-black"
                      >
                        {tchEntries.length} tiết
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody>
                {scheduleRowSlots.map((slot) => {
                  const isMorning = slot.session === 'MORNING';
                  const rowBg = isMorning
                    ? slot.period % 2 === 0
                      ? 'bg-slate-50/50'
                      : 'bg-white'
                    : slot.period % 2 === 0
                    ? 'bg-purple-50/20'
                    : 'bg-white';

                  return (
                    <tr
                      key={`tch-${slot.key}`}
                      className={`border-b border-slate-200 print:border-black hover:bg-indigo-50/30 transition-colors ${rowBg}`}
                    >
                      {slot.isFirstRowOfDay && (
                        <td
                          rowSpan={slot.totalDayRows}
                          className="p-2 font-black text-xs sm:text-sm text-center border-r-2 border-slate-800 print:border-black bg-slate-100 print:bg-white text-slate-900 sticky left-0 z-10 align-middle uppercase"
                        >
                          {slot.dayName}
                        </td>
                      )}

                      {showSessionColumn && slot.isFirstRowOfSession && (
                        <td
                          rowSpan={slot.sessionRowsCount}
                          className={`p-1.5 font-bold text-[11px] text-center border-r border-slate-300 print:border-black align-middle ${
                            isMorning
                              ? 'bg-amber-50/70 print:bg-white text-amber-900 print:text-black'
                              : 'bg-purple-50/70 print:bg-white text-purple-900 print:text-black'
                          }`}
                        >
                          {isMorning ? 'Sáng' : 'Chiều'}
                        </td>
                      )}

                      <td className="p-1 font-black text-xs text-center border-r border-slate-300 print:border-black bg-slate-100/80 print:bg-white text-slate-700 print:text-black">
                        {slot.period}
                      </td>

                      {/* Teacher Cells with Click-to-Fix Handler */}
                      {filteredTeachers.map((tch) => {
                        const entry = allEntries.find(
                          (e) =>
                            e.teacher_id === tch.id &&
                            e.day_of_week === slot.day &&
                            e.session === slot.session &&
                            e.period === slot.period
                        );
                        const cellConflicts =
                          teacherConflictMap.get(`${tch.id}_${slot.day}_${slot.session}_${slot.period}`) || [];
                        const hasConflict = cellConflicts.length > 0;

                        const cls = entry ? classes.find((c) => c.id === entry.class_id) : null;
                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;

                        return (
                          <td
                            key={`tch-cell-${tch.id}-${slot.day}-${slot.session}-${slot.period}`}
                            onClick={() => handleOpenQuickFix(cls?.id, slot.day, slot.session, slot.period, entry, cellConflicts[0], tch.id)}
                            title={
                              hasConflict
                                ? `⚠️ CẢNH BÁO: ${cellConflicts.map((c) => c.message).join(' | ')} (Click để sửa ngay)`
                                : entry
                                ? `Dạy lớp ${cls?.class_code} (${sub?.subject_name}) (Click để đổi lịch)`
                                : 'Tiết trống của giáo viên (Click để thêm)'
                            }
                            className={`p-1 text-center border-r border-slate-200 print:border-black align-middle cursor-pointer transition-all hover:ring-2 hover:ring-indigo-500 ${
                              hasConflict
                                ? 'bg-red-100 text-red-900 font-black ring-2 ring-red-500 animate-pulse'
                                : entry
                                ? 'bg-indigo-50/40 print:bg-white hover:bg-indigo-100/50'
                                : 'text-slate-300 print:text-black hover:bg-slate-100'
                            }`}
                          >
                            {entry ? (
                              <div className="flex flex-col items-center justify-center min-h-[30px] px-0.5 leading-tight">
                                <span className="font-black text-xs print:text-[10px] text-indigo-950 print:text-black">
                                  {cls?.class_code}
                                </span>
                                <span className="text-[10px] print:text-[8px] text-slate-600 print:text-black font-semibold truncate max-w-full">
                                  {sub?.subject_code || sub?.subject_name}
                                </span>
                                {entry.academic_week_pattern === 'ODD' && (
                                  <span className="text-[8px] px-1 bg-amber-100 text-amber-900 rounded font-black print:border print:border-black">
                                    Lẻ
                                  </span>
                                )}
                                {entry.academic_week_pattern === 'EVEN' && (
                                  <span className="text-[8px] px-1 bg-purple-100 text-purple-900 rounded font-black print:border print:border-black">
                                    Chẵn
                                  </span>
                                )}
                                {hasConflict && (
                                  <span className="no-print text-[8px] bg-red-600 text-white font-black px-1 rounded mt-0.5 animate-pulse">
                                    Sửa ➔
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-slate-200 print:text-slate-300 text-[10px]">-</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* ========================================================================= */}
        {/* VIEW 3: TOÀN TRƯỜNG DẠNG MA TRẬN HÀNG NGANG (MỖI LỚP 1 HÀNG) */}
        {/* ========================================================================= */}
        {layoutMode === 'CLASS_ROWS' && (
          <div className="overflow-x-auto scrollbar-thin">
            <table className="w-full border-collapse text-[11px] print:text-[9px] min-w-[1000px] border border-slate-300 print:border-black">
              <thead>
                <tr className="bg-slate-900 text-white text-center font-extrabold border-b border-slate-700">
                  <th rowSpan={2} className="p-2 w-16 border-r border-slate-700 bg-slate-950 sticky left-0 z-10">
                    Lớp
                  </th>
                  <th rowSpan={2} className="p-2 w-28 border-r border-slate-700 bg-slate-950">
                    GVCN
                  </th>
                  {DAYS_OF_WEEK.map((day) => {
                    const mPeriods = selectedSessionFilter !== 'AFTERNOON' ? settings.morning_periods : 0;
                    const aPeriods = selectedSessionFilter !== 'MORNING' ? settings.afternoon_periods : 0;
                    return (
                      <th
                        key={`head-${day}`}
                        colSpan={mPeriods + aPeriods}
                        className="p-2 border-r border-slate-700 text-center font-extrabold tracking-wider"
                      >
                        {DAY_NAMES[day].toUpperCase()}
                      </th>
                    );
                  })}
                </tr>

                <tr className="bg-slate-800 text-slate-200 text-center font-bold border-b border-slate-300 text-[10px]">
                  {horizontalColumns.map((col) => (
                    <th
                      key={col.key}
                      className={`p-1 w-16 sm:w-20 border-r border-slate-700 ${
                        col.session === 'MORNING' ? 'bg-blue-900/40 text-blue-200' : 'bg-amber-900/40 text-amber-200'
                      }`}
                    >
                      {col.label}
                    </th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {filteredClasses.map((cls, classIdx) => {
                  const homeroomTch = teachers.find((t) => t.id === cls.homeroom_teacher_id);
                  const isEvenRow = classIdx % 2 === 0;

                  return (
                    <tr
                      key={`matrix-row-${cls.id}`}
                      className={`border-b border-slate-200 hover:bg-blue-50/30 transition-colors ${
                        isEvenRow ? 'bg-white' : 'bg-slate-50/60'
                      }`}
                    >
                      <td className="p-2 font-black text-xs text-slate-900 text-center border-r border-slate-200 bg-slate-100 sticky left-0 z-10">
                        <span className="px-1.5 py-0.5 rounded bg-blue-100 text-blue-900 font-extrabold block">
                          {cls.class_code}
                        </span>
                        <span className="text-[9px] text-slate-500 font-normal">K{cls.grade}</span>
                      </td>

                      <td className="p-2 border-r border-slate-200 text-[11px] truncate max-w-[120px]">
                        <strong className="text-slate-800 font-bold block truncate">
                          {formatTeacherShortName(homeroomTch?.full_name) || '---'}
                        </strong>
                      </td>

                      {horizontalColumns.map((col) => {
                        const entry = allEntries.find(
                          (e) =>
                            e.class_id === cls.id &&
                            e.day_of_week === col.day &&
                            e.session === col.session &&
                            e.period === col.period
                        );
                        const cellConflicts =
                          classConflictMap.get(`${cls.id}_${col.day}_${col.session}_${col.period}`) || [];
                        const hasConflict = cellConflicts.length > 0;

                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const tch = entry ? teachers.find((t) => t.id === entry.teacher_id) : null;
                        const isFlag = col.day === 'MON' && col.session === 'MORNING' && col.period === 1;

                        return (
                          <td
                            key={`matrix-cell-${cls.id}-${col.key}`}
                            onClick={() => handleOpenQuickFix(cls.id, col.day, col.session, col.period, entry, cellConflicts[0])}
                            className={`p-1 text-center border-r border-slate-200 align-middle cursor-pointer transition-all hover:ring-2 hover:ring-blue-500 ${
                              hasConflict
                                ? 'bg-red-100 text-red-900 font-black ring-2 ring-red-500 animate-pulse'
                                : col.session === 'AFTERNOON'
                                ? 'bg-purple-50/20'
                                : ''
                            }`}
                          >
                            {entry ? (
                              <span className="font-bold text-[10px] text-slate-900 block truncate">
                                {formatEntryCell(sub?.subject_name, sub?.subject_code, tch?.full_name, isFlag, false)}
                              </span>
                            ) : (
                              <span className="text-slate-300">+</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Formal Footer Signatures (Always visible on print) */}
        <div className="p-6 border-t-2 border-slate-300 print:border-black bg-white print:p-4">
          <div className="grid grid-cols-2 text-center text-xs print:text-[11px]">
            <div>
              <p className="font-bold text-slate-500 uppercase tracking-wider print:text-black">NGƯỜI LẬP BIỂU</p>
              <p className="text-[11px] text-slate-400 italic mb-16 print:text-black">(Ký và ghi rõ họ tên)</p>
              <p className="font-extrabold text-slate-800 print:text-black">Ban Thời Khóa Biểu THCS</p>
            </div>

            <div>
              <p className="text-[11px] text-slate-500 italic mb-1 print:text-black">
                Ngày ...... tháng ...... năm 202...
              </p>
              <p className="font-bold text-slate-900 uppercase tracking-wider print:text-black">HIỆU TRƯỞNG PHÊ DUYỆT</p>
              <p className="text-[11px] text-slate-400 italic mb-16 print:text-black">(Ký tên và đóng dấu)</p>
              <p className="font-extrabold text-slate-800 print:text-black">{settings.school_name}</p>
            </div>
          </div>
        </div>
      </div>

      {!readOnly && isConfirmClearOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4" role="presentation">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="clear-timetable-title"
            aria-describedby="clear-timetable-description"
            className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl"
          >
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle className="h-6 w-6" />
            </div>
            <h2 id="clear-timetable-title" className="mb-2 text-center text-base font-bold text-slate-900">
              Làm sạch toàn bộ thời khóa biểu cũ?
            </h2>
            <p id="clear-timetable-description" className="mb-5 text-center text-sm text-slate-600">
              Thao tác này sẽ xóa {db.timetableEntries?.length || 0} tiết và {db.timetableVersions?.length || 0} phiên bản TKB.
              Danh sách lớp, giáo viên, môn học và phân công vẫn được giữ nguyên.
            </p>
            <div className="flex justify-end gap-2 border-t border-slate-200 pt-4">
              <button
                type="button"
                onClick={() => setIsConfirmClearOpen(false)}
                className="rounded-lg bg-slate-100 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleClearTimetable}
                className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white hover:bg-red-700"
              >
                <Trash2 className="h-4 w-4" />
                Xác nhận làm sạch
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Interactive Conflict & Cell Quick-Fix Modal */}
      {!readOnly && quickFixState.isOpen && (
        <ConflictQuickFixModal
          key={`quickfix-${quickFixState.classId || ''}-${quickFixState.teacherId || ''}-${quickFixState.day || ''}-${quickFixState.session || ''}-${quickFixState.period || 0}-${quickFixState.entry?.id || ''}-${quickFixState.conflict?.id || ''}`}
          isOpen={quickFixState.isOpen}
          onClose={() => setQuickFixState({ isOpen: false })}
          storage={storage}
          engine={engine}
          entry={quickFixState.entry}
          conflict={quickFixState.conflict}
          day={quickFixState.day}
          session={quickFixState.session}
          period={quickFixState.period}
          classId={quickFixState.classId}
          teacherId={quickFixState.teacherId}
          versionId={activeVersion?.id}
          onSuccess={(msg) => {
            showToast(msg);
            setDb({ ...storage.getDB() });
          }}
        />
      )}
    </div>
  );
};
