import React, { useState, useEffect, useMemo } from 'react';
import {
  Lock,
  Unlock,
  AlertCircle,
  AlertTriangle,
  Sparkles,
  Printer,
  Calendar,
  Layers,
  FileSpreadsheet,
  Info,
  CheckCircle,
  MoveHorizontal,
  X,
  Smartphone,
  Sun,
  Moon,
  Eye,
  CalendarDays,
  Settings,
  GitBranch,
} from 'lucide-react';
import { formatTeacherShortName, formatSubjectShortName, formatEntryCell } from '../utils/formatters';
import { getConflictGuidance } from '../utils/conflictGuidance';
import {
  TimetableEntry,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  SessionType,
  AcademicWeekPattern,
  ClassItem,
  Teacher,
  Subject,
  Room,
  AcademicWeek,
  TimetableVersion,
  ConflictDetail,
} from '../types';
import { StorageService } from '../db/storage';
import { SchedulingEngine } from '../engine/SchedulingEngine';
import { ExportService } from '../engine/ExportService';
import { ConflictQuickFixModal } from './ConflictQuickFixModal';

interface TimetableEditorProps {
  storage: StorageService;
  engine: SchedulingEngine;
  onOpenAutoScheduler: () => void;
  readOnly?: boolean;
}

export const TimetableEditor: React.FC<TimetableEditorProps> = ({
  storage,
  engine,
  onOpenAutoScheduler,
  readOnly = false,
}) => {
  const [db, setDb] = useState(() => storage.getDB());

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
  const versions = db.timetableVersions || [];

  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(1);
  const [selectedWeekPattern, setSelectedWeekPattern] = useState<AcademicWeekPattern>('EVERY');
  const [viewSessionFilter, setViewSessionFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON'>('ALL');
  const [activeMobileDay, setActiveMobileDay] = useState<'ALL' | DayOfWeek>('ALL');

  // Ensure selectedClassId always points to a valid class in the system
  useEffect(() => {
    if (classes.length > 0 && !classes.some((c) => c.id === selectedClassId)) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId]);

  // Week version change / create phase modal
  const [isVersionModalOpen, setIsVersionModalOpen] = useState(false);
  const [targetVersionId, setTargetVersionId] = useState<string>('');
  const [applyRangeToWeek, setApplyRangeToWeek] = useState<number>(18);
  const [isCreatingNewPhase, setIsCreatingNewPhase] = useState<boolean>(false);
  const [newPhaseName, setNewPhaseName] = useState<string>('');

  // Drag & Tap-to-Move states
  const [draggedEntry, setDraggedEntry] = useState<TimetableEntry | null>(null);
  const [selectedEntryForMove, setSelectedEntryForMove] = useState<TimetableEntry | null>(null);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [successToast, setSuccessToast] = useState<string | null>(null);

  // Quick fix modal state
  const [quickFixState, setQuickFixState] = useState<{
    isOpen: boolean;
    classId?: string;
    day?: DayOfWeek;
    session?: SessionType;
    period?: number;
    entry?: TimetableEntry | null;
    conflict?: ConflictDetail | null;
    teacherId?: string;
  }>({ isOpen: false });

  const selectedClass = classes.find((c) => c.id === selectedClassId);

  // Active version and week object
  const currentWeek = academicWeeks.find((w) => w.week_number === selectedWeekNumber) || academicWeeks[0];
  const activeVersionForWeek = storage.getActiveVersionForWeek(selectedWeekNumber);
  const allEntries = storage.getTimetableEntries(activeVersionForWeek?.id);

  // Filter entries for selected class with intelligent week pattern matching
  const classEntries = allEntries.filter((e) => {
    if (e.class_id !== selectedClassId) return false;
    if (viewSessionFilter !== 'ALL' && e.session !== viewSessionFilter) return false;

    if (selectedWeekPattern === 'ODD') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'ODD';
    }
    if (selectedWeekPattern === 'EVEN') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'EVEN';
    }

    // Default 'EVERY': adapt to the selected academic week's natural pattern
    if (currentWeek?.week_pattern === 'EVEN') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'EVEN';
    }
    if (currentWeek?.week_pattern === 'ODD') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'ODD';
    }

    return true;
  });

  // Realtime Timetable Conflicts
  const allConflicts = useMemo(() => {
    return engine.detectConflicts(allEntries);
  }, [engine, allEntries]);

  const classConflicts = useMemo(() => {
    return allConflicts.filter((c) => c.class_id === selectedClassId);
  }, [allConflicts, selectedClassId]);

  const classConflictMap = useMemo(() => {
    const map = new Map<string, string[]>();
    classConflicts.forEach((c) => {
      const key = `${c.day}_${c.session}_${c.period}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(c.message);
    });
    return map;
  }, [classConflicts]);

  // Toggle lock
  const handleToggleLock = (e: React.MouseEvent, entryId: string) => {
    e.stopPropagation();
    if (readOnly) return;
    storage.toggleEntryLock(entryId);
  };

  // Perform Move logic
  const executeMove = (
    entryToMove: TimetableEntry,
    targetDay: DayOfWeek,
    targetSession: SessionType,
    targetPeriod: number
  ) => {
    if (readOnly) return;
    // Check if dropping on the exact same slot
    if (
      entryToMove.day_of_week === targetDay &&
      entryToMove.session === targetSession &&
      entryToMove.period === targetPeriod
    ) {
      setDraggedEntry(null);
      setSelectedEntryForMove(null);
      return;
    }

    if (entryToMove.locked) {
      setValidationError('Tiết học đang bị KHÓA 🔒. Vui lòng mở khóa trước khi di chuyển!');
      setDraggedEntry(null);
      setSelectedEntryForMove(null);
      return;
    }

    // Validate move using SchedulingEngine Realtime Conflict Inspector
    const validation = engine.validateMove(
      entryToMove,
      targetDay,
      targetSession,
      targetPeriod,
      entryToMove.academic_week_pattern
    );

    if (!validation.valid) {
      setValidationError(validation.message || 'Không thể chuyển tiết vào ô này do vi phạm ràng buộc!');
      setDraggedEntry(null);
      setSelectedEntryForMove(null);
      return;
    }

    // Move is valid! Update entry
    const updatedEntry: TimetableEntry = {
      ...entryToMove,
      day_of_week: targetDay,
      session: targetSession,
      period: targetPeriod,
      slot_index: 0,
      source: 'MANUAL',
      updated_at: new Date().toISOString(),
    };

    storage.updateTimetableEntry(updatedEntry);
    setDraggedEntry(null);
    setSelectedEntryForMove(null);
    setValidationError(null);

    const subName = subjects.find((s) => s.id === entryToMove.subject_id)?.subject_name || 'Môn học';
    setSuccessToast(
      `Đã chuyển môn ${subName} sang ${DAY_NAMES[targetDay]} Tiết ${targetPeriod} (${
        targetSession === 'MORNING' ? 'Sáng' : 'Chiều'
      })!`
    );
    setTimeout(() => setSuccessToast(null), 4000);
  };

  // Drag Handlers
  const handleDragStart = (e: React.DragEvent, entry: TimetableEntry) => {
    if (readOnly) {
      e.preventDefault();
      return;
    }
    if (entry.locked) {
      e.preventDefault();
      setValidationError('Tiết học đang bị KHÓA 🔒. Vui lòng mở khóa trước khi kéo thả!');
      return;
    }
    setDraggedEntry(entry);
    setSelectedEntryForMove(null);
    setValidationError(null);
    e.dataTransfer.setData('text/plain', entry.id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (
    e: React.DragEvent,
    targetDay: DayOfWeek,
    targetSession: SessionType,
    targetPeriod: number
  ) => {
    e.preventDefault();
    if (readOnly) return;
    if (!draggedEntry) return;
    executeMove(draggedEntry, targetDay, targetSession, targetPeriod);
  };

  // Touch / Tap Handler
  const handleSlotClick = (
    day: DayOfWeek,
    session: SessionType,
    period: number,
    existingEntry?: TimetableEntry
  ) => {
    if (readOnly) return;
    if (selectedEntryForMove) {
      // User tapped a slot while having an entry selected -> execute move!
      executeMove(selectedEntryForMove, day, session, period);
    } else if (existingEntry) {
      // User tapped an existing entry -> select it for moving
      if (existingEntry.locked) {
        setValidationError('Tiết học đang bị KHÓA 🔒. Vui lòng mở khóa trước khi chọn chuyển!');
        return;
      }
      setSelectedEntryForMove(existingEntry);
      setValidationError(null);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleExportClassExcel = () => {
    ExportService.exportFullSchoolExcel(storage, {
      classId: selectedClassId,
      sessionMode:
        viewSessionFilter === 'MORNING'
          ? 'MAIN_ONLY'
          : viewSessionFilter === 'AFTERNOON'
          ? 'CROSS_ONLY'
          : 'ALL',
      includeTeacherName: true,
      includeWeekPattern: true,
      includeRoomInfo: true,
    });
  };

  const displayedDays = activeMobileDay === 'ALL' ? DAYS_OF_WEEK : [activeMobileDay];

  const selectedSubjectForMove = selectedEntryForMove
    ? subjects.find((s) => s.id === selectedEntryForMove.subject_id)
    : null;

  const handleApplyVersionToWeeks = () => {
    if (!targetVersionId) return;

    if (isCreatingNewPhase) {
      if (!newPhaseName.trim()) return;
      storage.cloneVersionForWeekRange(
        targetVersionId,
        `TKB_DOT_${versions.length + 1}`,
        newPhaseName,
        selectedWeekNumber,
        applyRangeToWeek,
        `Áp dụng từ Tuần ${selectedWeekNumber} đến Tuần ${applyRangeToWeek} (Thay đổi PCCM / Lịch dạy)`
      );
      setSuccessToast(`Đã tạo phiên bản TKB mới áp dụng từ Tuần ${selectedWeekNumber} đến Tuần ${applyRangeToWeek}!`);
    } else {
      storage.assignVersionToWeekRange(targetVersionId, selectedWeekNumber, applyRangeToWeek);
      const chosenVer = versions.find((v) => v.id === targetVersionId);
      setSuccessToast(`Đã gán "${chosenVer?.version_name}" áp dụng từ Tuần ${selectedWeekNumber} đến Tuần ${applyRangeToWeek}!`);
    }

    setIsVersionModalOpen(false);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Week Navigation & Schedule Version Selector Banner */}
      <div className="bg-gradient-to-r from-slate-50 via-indigo-50 to-blue-50 text-slate-800 rounded-2xl p-4 shadow-sm border border-indigo-100 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center border border-indigo-200 shrink-0">
              <CalendarDays className="w-5 h-5 text-indigo-700" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm">THEO DÕI TKB TUẦN {selectedWeekNumber}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  currentWeek?.week_pattern === 'EVEN' ? 'bg-indigo-500 text-white' : 'bg-purple-500 text-white'
                }`}>
                  {currentWeek?.week_pattern === 'EVEN' ? 'Tuần Chẵn (có Tin học 2 tiết)' : 'Tuần Lẻ (nghỉ Tin học)'}
                </span>
                <span className="text-xs text-indigo-700">
                  ({currentWeek?.start_date} ➔ {currentWeek?.end_date})
                </span>
              </div>
              <p className="text-[11px] text-slate-600 mt-0.5">
                Phiên bản áp dụng cho tuần này: <strong className="text-slate-800">{activeVersionForWeek?.version_name || 'TKB Mặc định'}</strong> ({activeVersionForWeek?.version_code})
                {activeVersionForWeek?.apply_from_week && ` • Áp dụng Tuần ${activeVersionForWeek.apply_from_week} - ${activeVersionForWeek.apply_to_week}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!readOnly && <button
              onClick={() => {
                setTargetVersionId(activeVersionForWeek?.id || versions[0]?.id || '');
                setApplyRangeToWeek(18);
                setIsCreatingNewPhase(false);
                setNewPhaseName(`TKB Đợt ${versions.length + 1} (Từ Tuần ${selectedWeekNumber})`);
                setIsVersionModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600/80 hover:bg-indigo-600 text-white font-bold text-xs border border-indigo-400/30 transition-all cursor-pointer shadow-xs"
            >
              <GitBranch className="w-3.5 h-3.5" />
              <span>Đổi TKB / Tạo đợt mới từ tuần này</span>
            </button>}
          </div>
        </div>

        {/* Week Selector Carousel Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 scrollbar-thin">
          {academicWeeks.map((w) => {
            const isSelected = w.week_number === selectedWeekNumber;
            const weekVer = storage.getActiveVersionForWeek(w.week_number);
            return (
              <button
                key={w.id}
                onClick={() => setSelectedWeekNumber(w.week_number)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex flex-col items-center ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-md ring-2 ring-blue-300 font-black'
                    : 'bg-white/80 hover:bg-white text-slate-700 border border-slate-200'
                }`}
              >
                <span>Tuần {w.week_number}</span>
                <span className="text-[9px] opacity-80">
                  {w.week_pattern === 'EVEN' ? 'Chẵn (Tin)' : 'Lẻ'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Top Controls Bar */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3 sm:gap-4">
        {/* Class Selector & Week Pattern */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Chọn Lớp học:
            </label>
            <select
              value={selectedClassId}
              onChange={(e) => {
                setSelectedClassId(e.target.value);
                setSelectedEntryForMove(null);
              }}
              className="w-full sm:w-auto bg-slate-50 border border-slate-300 text-slate-900 font-bold text-sm rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 cursor-pointer"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.class_name} (Khối {c.grade})
                </option>
              ))}
            </select>
          </div>

          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Chu kỳ Tuần:
            </label>
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 overflow-x-auto">
              <button
                onClick={() => setSelectedWeekPattern('EVERY')}
                className={`px-2.5 sm:px-3 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  selectedWeekPattern === 'EVERY'
                    ? 'bg-white text-blue-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả các tuần
              </button>
              <button
                onClick={() => setSelectedWeekPattern('ODD')}
                className={`px-2.5 sm:px-3 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  selectedWeekPattern === 'ODD'
                    ? 'bg-white text-purple-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tuần Lẻ (ODD)
              </button>
              <button
                onClick={() => setSelectedWeekPattern('EVEN')}
                className={`px-2.5 sm:px-3 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  selectedWeekPattern === 'EVEN'
                    ? 'bg-white text-indigo-600 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tuần Chẵn (EVEN)
              </button>
            </div>
          </div>

          {/* Session View Filter (Sáng / Chiều / Cả ngày) */}
          <div className="w-full sm:w-auto">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">
              Hiển thị Buổi học:
            </label>
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 overflow-x-auto">
              <button
                onClick={() => setViewSessionFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  viewSessionFilter === 'ALL'
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cả ngày
              </button>
              <button
                onClick={() => setViewSessionFilter('MORNING')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  viewSessionFilter === 'MORNING'
                    ? 'bg-white text-amber-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ☀️ Chỉ Sáng
              </button>
              <button
                onClick={() => setViewSessionFilter('AFTERNOON')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                  viewSessionFilter === 'AFTERNOON'
                    ? 'bg-white text-purple-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🌙 Chỉ Chiều
              </button>
            </div>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2 justify-end">
          <button
            onClick={handleExportClassExcel}
            title="Xuất Excel riêng lớp này theo buổi đã chọn"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Xuất Excel Lớp</span>
          </button>

          <button
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>In TKB</span>
          </button>

          {!readOnly && <button
            onClick={onOpenAutoScheduler}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            <span>Xếp lại lớp này</span>
          </button>}
        </div>
      </div>

      {/* Mobile Day Selector Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 shadow-2xs">
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-blue-600 sm:hidden" />
            Lọc hiển thị theo Ngày:
          </span>
          <span className="text-[11px] text-slate-400">
            {activeMobileDay === 'ALL' ? 'Toàn bộ tuần' : DAY_NAMES[activeMobileDay]}
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          <button
            onClick={() => setActiveMobileDay('ALL')}
            className={`px-2 py-1.5 text-xs font-bold rounded-lg text-center transition-all cursor-pointer ${
              activeMobileDay === 'ALL'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Tất cả (T2-T6)
          </button>
          {DAYS_OF_WEEK.map((day) => (
            <button
              key={day}
              onClick={() => setActiveMobileDay(day)}
              className={`px-2 py-1.5 text-xs font-bold rounded-lg text-center transition-all cursor-pointer ${
                activeMobileDay === day
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {DAY_NAMES[day]}
            </button>
          ))}
        </div>
      </div>

      {/* Floating Tap-to-Move Active Bar */}
      {selectedEntryForMove && (
        <div className="sticky top-16 z-20 bg-blue-600 text-white p-3.5 rounded-xl shadow-lg border border-blue-400/30 flex items-center justify-between gap-3 animate-in slide-in-from-top-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <MoveHorizontal className="w-5 h-5 animate-pulse shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold truncate">
                Đang chọn: <span className="underline">{selectedSubjectForMove?.subject_name}</span> ({DAY_NAMES[selectedEntryForMove.day_of_week]} - Tiết {selectedEntryForMove.period})
              </p>
              <p className="text-[11px] text-blue-100 truncate">
                👉 Chạm vào ô bất kỳ trên bảng để chuyển/đổi tiết này!
              </p>
            </div>
          </div>
          <button
            onClick={() => setSelectedEntryForMove(null)}
            className="p-1.5 text-blue-100 hover:text-white bg-blue-700/80 hover:bg-blue-800 rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">Hủy chọn</span>
          </button>
        </div>
      )}

      {/* Realtime Conflict & Success Notifications */}
      {classConflicts.length > 0 && (
        <div className="bg-red-50 border-2 border-red-300 rounded-xl p-3.5 flex items-start justify-between gap-3 text-red-900 text-xs animate-in fade-in">
          <div className="flex items-start gap-3 flex-1">
            <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5 animate-pulse" />
            <div className="flex-1 space-y-1.5">
              <div className="flex items-center gap-2">
                <p className="font-extrabold text-sm text-red-700">
                  ⚠️ Cảnh báo trùng lịch & vi phạm quy tắc ({classConflicts.length} cảnh báo cho lớp này):
                </p>
                <span className="text-[10px] font-black bg-red-200 text-red-900 px-2 py-0.5 rounded-full animate-pulse">
                  ⚡ Click vào từng lỗi để sửa ngay
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {classConflicts.map((c, i) => (
                  (() => {
                    const guidance = getConflictGuidance(c);
                    return (
                  <button
                    disabled={readOnly}
                    key={`class-conflict-${c.id || 'c'}-${i}`}
                    type="button"
                    onClick={() => {
                      setQuickFixState({
                        isOpen: true,
                        classId: c.class_id,
                        day: c.day,
                        session: c.session,
                        period: c.period,
                        conflict: c,
                        teacherId: c.teacher_id,
                      });
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white hover:bg-red-100 border-2 border-red-300 text-red-900 font-bold rounded-lg text-xs shadow-2xs cursor-pointer hover:scale-102 transition-all text-left"
                  >
                    <span className="flex flex-col gap-1 flex-1">
                      <span>• {c.message}</span>
                      <span className="font-medium text-[11px] text-slate-700"><strong>Vì sao:</strong> {guidance.reason}</span>
                      <span className="font-medium text-[11px] text-blue-800"><strong>Đề xuất:</strong> {guidance.suggestion}</span>
                    </span>
                    <span className="text-[10px] bg-red-600 text-white px-1.5 py-0.2 rounded font-extrabold">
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
            className="px-3.5 py-2 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-xl shadow-md cursor-pointer shrink-0 transition-transform hover:scale-105"
          >
            ⚡ Xếp lại tự động
          </button>}
        </div>
      )}

      {validationError && (
        <div className="bg-red-50 border border-red-300 rounded-xl p-3.5 flex items-start gap-3 text-red-900 text-xs animate-shake">
          <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="font-bold text-sm text-red-700">Xung đột Ràng buộc (Chặn di chuyển):</p>
            <p className="mt-0.5 font-medium">{validationError}</p>
          </div>
          <button
            onClick={() => setValidationError(null)}
            className="text-red-500 hover:text-red-700 font-bold px-2 py-0.5 cursor-pointer"
          >
            ✕
          </button>
        </div>
      )}

      {successToast && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-3 text-emerald-900 text-xs">
          <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
          <p className="font-semibold">{successToast}</p>
        </div>
      )}

      {/* Main Timetable Grid (Printable Area) */}
      <div id="printable-timetable" className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        {/* Header Title for Print */}
        <div className="p-3.5 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              THỜI KHÓA BIỂU {selectedClass?.class_name.toUpperCase()} {viewSessionFilter === 'MORNING' ? '(BUỔI SÁNG)' : viewSessionFilter === 'AFTERNOON' ? '(BUỔI CHIỀU)' : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              GVCN: {teachers.find((t) => t.id === selectedClass?.homeroom_teacher_id)?.full_name || 'Chưa phân công'} • Phòng: {rooms.find((r) => r.id === selectedClass?.fixed_room_id)?.room_name || 'PH01'}
            </p>
          </div>
          <div className="text-right shrink-0">
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">
              {classEntries.length} tiết
            </span>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full border-collapse text-xs min-w-[580px] sm:min-w-[700px]">
            <thead>
              <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                <th className="p-2 sm:p-3 w-12 sm:w-16 text-center border-r border-slate-200">Buổi</th>
                <th className="p-2 sm:p-3 w-12 sm:w-16 text-center border-r border-slate-200">Tiết</th>
                {displayedDays.map((day) => (
                  <th key={day} className="p-2 sm:p-3 text-center border-r border-slate-200 last:border-r-0">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900">{DAY_NAMES[day]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* MORNING SESSIONS (1..5) */}
              {(viewSessionFilter === 'ALL' || viewSessionFilter === 'MORNING') &&
                Array.from({ length: settings.morning_periods }, (_, pIdx) => {
                  const periodNum = pIdx + 1;
                  return (
                    <tr key={`morning-${periodNum}`} className="border-b border-slate-200 hover:bg-slate-50/50 transition-colors">
                      {pIdx === 0 && (
                        <td
                          rowSpan={settings.morning_periods}
                          className="p-2 sm:p-3 text-center font-extrabold text-blue-700 bg-blue-50/40 border-r border-slate-200 select-none"
                        >
                          <div className="flex flex-col items-center justify-center gap-0.5 sm:gap-1">
                            <span className="uppercase tracking-widest text-[10px] sm:text-[11px]">SÁNG</span>
                            <span className="text-[9px] sm:text-[10px] font-normal text-blue-600">(5 tiết)</span>
                          </div>
                        </td>
                      )}
                      <td className="p-1.5 sm:p-2 text-center font-bold text-slate-600 bg-slate-50/60 border-r border-slate-200">
                        T{periodNum}
                      </td>
                      {displayedDays.map((day) => {
                        const entry = classEntries.find(
                          (e) => e.day_of_week === day && e.session === 'MORNING' && e.period === periodNum
                        );
                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const tch = entry ? teachers.find((t) => t.id === entry.teacher_id) : null;
                        const rm = entry && entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;
                        const isSelectedForMove = selectedEntryForMove?.id === entry?.id;
                        const isFlag = day === 'MON' && periodNum === 1;
                        const cellConflicts = classConflictMap.get(`${day}_MORNING_${periodNum}`) || [];
                        const hasConflict = cellConflicts.length > 0;

                        return (
                          <td
                            key={`slot-m-${day}-${periodNum}`}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, day, 'MORNING', periodNum)}
                            onClick={() => handleSlotClick(day, 'MORNING', periodNum, entry)}
                            className={`p-1 sm:p-1.5 h-16 sm:h-20 border-r border-slate-200 last:border-r-0 align-top transition-all relative cursor-pointer ${
                              !entry ? 'hover:bg-blue-50/40' : ''
                            } ${selectedEntryForMove && !entry ? 'bg-blue-50/20 ring-1 ring-blue-300 ring-inset' : ''} ${
                              hasConflict ? 'bg-red-50/50' : ''
                            }`}
                          >
                            {entry ? (
                              <div
                                draggable={!readOnly && !entry.locked}
                                onDragStart={(e) => handleDragStart(e, entry)}
                                className={`h-full w-full p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between shadow-2xs transition-all select-none ${
                                  hasConflict
                                    ? 'border-red-500 ring-2 ring-red-400 bg-red-50/80 shadow-md'
                                    : entry.locked
                                    ? 'bg-slate-100 border-slate-300 opacity-90'
                                    : isSelectedForMove
                                    ? 'ring-2 ring-blue-600 ring-offset-2 scale-[1.02] shadow-md bg-blue-50'
                                    : 'hover:shadow-md cursor-grab active:cursor-grabbing hover:scale-[1.01]'
                                }`}
                                style={{
                                  backgroundColor: hasConflict ? undefined : isSelectedForMove ? undefined : sub ? `${sub.color}15` : '#F1F5F9',
                                  borderColor: hasConflict ? '#EF4444' : isSelectedForMove ? '#2563EB' : sub ? `${sub.color}40` : '#CBD5E1',
                                }}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <span
                                    className="font-extrabold text-[11px] sm:text-xs truncate"
                                    style={{ color: isFlag ? '#DC2626' : sub?.color || '#0F172A' }}
                                  >
                                    {isFlag ? '🚩 Chào cờ' : sub?.subject_name}
                                  </span>
                                  {!readOnly && <button
                                    onClick={(e) => handleToggleLock(e, entry.id)}
                                    title={entry.locked ? 'Tiết đang khóa (Bấm để mở)' : 'Bấm để khóa tiết'}
                                    className={`p-1 -mr-1 -mt-1 rounded-md transition-colors cursor-pointer ${
                                      entry.locked
                                        ? 'text-amber-600 bg-amber-100/80 hover:bg-amber-200'
                                        : 'text-slate-400 hover:text-slate-600 hover:bg-white/80'
                                    }`}
                                  >
                                    {entry.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>}
                                </div>

                                <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
                                  <span className="font-bold truncate text-slate-700">
                                    {isFlag ? 'Toàn trường' : formatTeacherShortName(tch?.full_name) || tch?.full_name}
                                  </span>
                                  {rm && rm.is_specialized && (
                                    <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800 shrink-0">
                                      {rm.room_code}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-1 mt-0.5">
                                  {entry.academic_week_pattern !== 'EVERY' ? (
                                    <span
                                      className={`px-1 py-0.2 rounded text-[8px] sm:text-[9px] font-black uppercase ${
                                        entry.academic_week_pattern === 'EVEN'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-purple-100 text-purple-800'
                                      }`}
                                    >
                                      Tuần {entry.academic_week_pattern === 'EVEN' ? 'Chẵn' : 'Lẻ'}
                                    </span>
                                  ) : (
                                    <span />
                                  )}

                                  {hasConflict && (
                                    <button
                                      disabled={readOnly}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQuickFixState({
                                          isOpen: true,
                                          classId: selectedClassId,
                                          day,
                                          session: 'MORNING',
                                          period: periodNum,
                                          entry,
                                        });
                                      }}
                                      title="Nhấp để sửa ngay xung đột tiết học này"
                                      className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-black bg-red-600 hover:bg-red-700 text-white animate-pulse shadow-xs cursor-pointer"
                                    >
                                      ⚠️ Sửa ngay
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div
                                className={`h-full w-full rounded-lg border border-dashed flex flex-col items-center justify-center text-[10px] ${
                                  hasConflict
                                    ? 'border-red-400 bg-red-50/60 text-red-600 font-bold'
                                    : 'border-slate-200 text-slate-300'
                                }`}
                              >
                                {hasConflict ? (
                                  <span className="text-[9px] text-center px-1">⚠️ {cellConflicts[0]}</span>
                                ) : selectedEntryForMove ? (
                                  'Chạm để đặt'
                                ) : (
                                  'Trống'
                                )}
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

              {/* AFTERNOON SESSIONS (1..4) */}
              {(viewSessionFilter === 'ALL' || viewSessionFilter === 'AFTERNOON') &&
                Array.from({ length: settings.afternoon_periods }, (_, pIdx) => {
                  const periodNum = pIdx + 1;
                  return (
                    <tr key={`afternoon-${periodNum}`} className="border-b border-slate-200 hover:bg-slate-50/50 transition-colors">
                      {pIdx === 0 && (
                        <td
                          rowSpan={settings.afternoon_periods}
                          className="p-2 sm:p-3 text-center font-extrabold text-amber-700 bg-amber-50/40 border-r border-slate-200 select-none"
                        >
                          <div className="flex flex-col items-center justify-center gap-0.5 sm:gap-1">
                            <span className="uppercase tracking-widest text-[10px] sm:text-[11px]">CHIỀU</span>
                            <span className="text-[9px] sm:text-[10px] font-normal text-amber-600">(4 tiết)</span>
                          </div>
                        </td>
                      )}
                      <td className="p-1.5 sm:p-2 text-center font-bold text-slate-600 bg-slate-50/60 border-r border-slate-200">
                        T{periodNum}
                      </td>
                      {displayedDays.map((day) => {
                        const entry = classEntries.find(
                          (e) => e.day_of_week === day && e.session === 'AFTERNOON' && e.period === periodNum
                        );
                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const tch = entry ? teachers.find((t) => t.id === entry.teacher_id) : null;
                        const rm = entry && entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;
                        const isSelectedForMove = selectedEntryForMove?.id === entry?.id;
                        const cellConflicts = classConflictMap.get(`${day}_AFTERNOON_${periodNum}`) || [];
                        const hasConflict = cellConflicts.length > 0;

                        return (
                          <td
                            key={`slot-a-${day}-${periodNum}`}
                            onDragOver={handleDragOver}
                            onDrop={(e) => handleDrop(e, day, 'AFTERNOON', periodNum)}
                            onClick={() => handleSlotClick(day, 'AFTERNOON', periodNum, entry)}
                            className={`p-1 sm:p-1.5 h-16 sm:h-20 border-r border-slate-200 last:border-r-0 align-top transition-all relative cursor-pointer ${
                              !entry ? 'hover:bg-amber-50/40' : ''
                            } ${selectedEntryForMove && !entry ? 'bg-amber-50/20 ring-1 ring-amber-300 ring-inset' : ''} ${
                              hasConflict ? 'bg-red-50/50' : ''
                            }`}
                          >
                            {entry ? (
                              <div
                                draggable={!readOnly && !entry.locked}
                                onDragStart={(e) => handleDragStart(e, entry)}
                                className={`h-full w-full p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between shadow-2xs transition-all select-none ${
                                  hasConflict
                                    ? 'border-red-500 ring-2 ring-red-400 bg-red-50/80 shadow-md'
                                    : entry.locked
                                    ? 'bg-slate-100 border-slate-300 opacity-90'
                                    : isSelectedForMove
                                    ? 'ring-2 ring-blue-600 ring-offset-2 scale-[1.02] shadow-md bg-blue-50'
                                    : 'hover:shadow-md cursor-grab active:cursor-grabbing hover:scale-[1.01]'
                                }`}
                                style={{
                                  backgroundColor: hasConflict ? undefined : isSelectedForMove ? undefined : sub ? `${sub.color}15` : '#F1F5F9',
                                  borderColor: hasConflict ? '#EF4444' : isSelectedForMove ? '#2563EB' : sub ? `${sub.color}40` : '#CBD5E1',
                                }}
                              >
                                <div className="flex items-start justify-between gap-1">
                                  <span
                                    className="font-extrabold text-[11px] sm:text-xs truncate"
                                    style={{ color: sub?.color || '#0F172A' }}
                                  >
                                    {sub?.subject_name}
                                  </span>
                                  {!readOnly && <button
                                    onClick={(e) => handleToggleLock(e, entry.id)}
                                    title={entry.locked ? 'Tiết đang khóa (Bấm để mở)' : 'Bấm để khóa tiết'}
                                    className={`p-1 -mr-1 -mt-1 rounded-md transition-colors cursor-pointer ${
                                      entry.locked
                                        ? 'text-amber-600 bg-amber-100/80 hover:bg-amber-200'
                                        : 'text-slate-400 hover:text-slate-600 hover:bg-white/80'
                                    }`}
                                  >
                                    {entry.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                                  </button>}
                                </div>

                                <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-600 mt-0.5">
                                  <span className="font-bold truncate text-slate-700">
                                    {formatTeacherShortName(tch?.full_name) || tch?.full_name}
                                  </span>
                                  {rm && rm.is_specialized && (
                                    <span className="px-1 py-0.2 rounded text-[9px] font-bold bg-amber-100 text-amber-800 shrink-0">
                                      {rm.room_code}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center justify-between gap-1 mt-0.5">
                                  {entry.academic_week_pattern !== 'EVERY' ? (
                                    <span
                                      className={`px-1 py-0.2 rounded text-[8px] sm:text-[9px] font-black uppercase ${
                                        entry.academic_week_pattern === 'EVEN'
                                          ? 'bg-indigo-100 text-indigo-800'
                                          : 'bg-purple-100 text-purple-800'
                                      }`}
                                    >
                                      Tuần {entry.academic_week_pattern === 'EVEN' ? 'Chẵn' : 'Lẻ'}
                                    </span>
                                  ) : (
                                    <span />
                                  )}

                                  {hasConflict && (
                                    <button
                                      disabled={readOnly}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setQuickFixState({
                                          isOpen: true,
                                          classId: selectedClassId,
                                          day,
                                          session: 'AFTERNOON',
                                          period: periodNum,
                                          entry,
                                        });
                                      }}
                                      title="Nhấp để sửa ngay xung đột tiết học này"
                                      className="px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-black bg-red-600 hover:bg-red-700 text-white animate-pulse shadow-xs cursor-pointer"
                                    >
                                      ⚠️ Sửa ngay
                                    </button>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div
                                className={`h-full w-full rounded-lg border border-dashed flex flex-col items-center justify-center text-[10px] ${
                                  hasConflict
                                    ? 'border-red-400 bg-red-50/60 text-red-600 font-bold'
                                    : 'border-slate-200 text-slate-300'
                                }`}
                              >
                                {hasConflict ? (
                                  <span className="text-[9px] text-center px-1">⚠️ {cellConflicts[0]}</span>
                                ) : selectedEntryForMove ? (
                                  'Chạm để đặt'
                                ) : (
                                  'Trống'
                                )}
                              </div>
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
      </div>

      {/* MODAL: ĐỔI PHIÊN BẢN TKB / TẠO ĐỢT MỚI KHI THAY ĐỔI PCCM */}
      {!readOnly && isVersionModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-indigo-600 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
                <GitBranch className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  CẤU HÌNH TKB CHO TUẦN {selectedWeekNumber}
                </h3>
                <p className="text-xs text-slate-500">
                  Gán TKB có sẵn hoặc tạo phiên bản TKB mới khi thay đổi PCCM
                </p>
              </div>
            </div>

            <div className="space-y-4 text-xs">
              {/* Option toggle: Gán TKB có sẵn vs Tạo đợt TKB mới */}
              <div className="grid grid-cols-2 gap-2 bg-slate-100 p-1 rounded-xl">
                <button
                  type="button"
                  onClick={() => setIsCreatingNewPhase(false)}
                  className={`py-2 px-3 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                    !isCreatingNewPhase
                      ? 'bg-white text-indigo-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Gán TKB có sẵn
                </button>
                <button
                  type="button"
                  onClick={() => setIsCreatingNewPhase(true)}
                  className={`py-2 px-3 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                    isCreatingNewPhase
                      ? 'bg-indigo-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  + Tạo đợt mới (Đổi PCCM)
                </button>
              </div>

              {!isCreatingNewPhase ? (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    Chọn phiên bản TKB áp dụng:
                  </label>
                  <select
                    value={targetVersionId}
                    onChange={(e) => setTargetVersionId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.version_code} - {v.version_name} {v.apply_from_week ? `(Tuần ${v.apply_from_week}-${v.apply_to_week})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Tên đợt TKB mới:
                    </label>
                    <input
                      type="text"
                      value={newPhaseName}
                      onChange={(e) => setNewPhaseName(e.target.value)}
                      placeholder="VD: TKB Đợt 2 (Điều chỉnh PCCM từ Tuần 7)"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-700 mb-1">
                      Sao chép lịch TKB ban đầu từ:
                    </label>
                    <select
                      value={targetVersionId}
                      onChange={(e) => setTargetVersionId(e.target.value)}
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                    >
                      {versions.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.version_code} - {v.version_name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {/* Range: Áp dụng từ tuần X đến tuần Y */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="block font-bold text-slate-700 mb-1.5">
                  Phạm vi tuần áp dụng:
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-bold text-indigo-700">Từ Tuần {selectedWeekNumber}</span>
                  <span className="text-slate-400">➔</span>
                  <span className="text-slate-600 font-semibold">Đến Tuần:</span>
                  <select
                    value={applyRangeToWeek}
                    onChange={(e) => setApplyRangeToWeek(Number(e.target.value))}
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1 font-bold text-slate-800"
                  >
                    {academicWeeks
                      .filter((w) => w.week_number >= selectedWeekNumber)
                      .map((w) => (
                        <option key={w.id} value={w.week_number}>
                          Tuần {w.week_number}
                        </option>
                      ))}
                  </select>
                </div>
                <p className="text-[11px] text-slate-500 mt-2">
                  💡 Giúp bạn linh hoạt phân tách thời khóa biểu cho từng giai đoạn trong năm học (ví dụ: Tuần 1-6 dùng TKB 1, từ Tuần 7 dùng TKB 2).
                </p>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsVersionModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="button"
                  onClick={handleApplyVersionToWeeks}
                  className="px-4 py-2 rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  Xác nhận Áp Dụng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Conflict Quick Fix Modal */}
      {!readOnly && quickFixState.isOpen && (
        <ConflictQuickFixModal
          key={`quickfix-editor-${quickFixState.classId || ''}-${quickFixState.teacherId || ''}-${quickFixState.day || ''}-${quickFixState.session || ''}-${quickFixState.period || 0}-${quickFixState.entry?.id || ''}-${quickFixState.conflict?.id || ''}`}
          isOpen={quickFixState.isOpen}
          onClose={() => {
            setQuickFixState({ isOpen: false });
            setDb({ ...storage.getDB() });
          }}
          storage={storage}
          engine={engine}
          entry={quickFixState.entry}
          conflict={quickFixState.conflict}
          day={quickFixState.day}
          session={quickFixState.session}
          period={quickFixState.period}
          classId={quickFixState.classId}
          teacherId={quickFixState.teacherId}
          onSuccess={(msg) => {
            setSuccessToast(msg);
            setTimeout(() => setSuccessToast(null), 3000);
            setDb({ ...storage.getDB() });
            setQuickFixState({ isOpen: false });
          }}
        />
      )}
    </div>
  );
};
