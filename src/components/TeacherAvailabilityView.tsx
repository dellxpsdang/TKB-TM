import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarClock,
  CheckCircle2,
  XCircle,
  Clock,
  HelpCircle,
  Save,
  UserCheck,
  Sparkles,
  RotateCcw,
  CheckSquare,
  Square,
  AlertTriangle,
  Info,
  Calendar,
  Layers,
  ChevronRight,
  ShieldCheck,
  Trash2,
  Check,
  Search,
  Filter,
  Users,
  Building,
  GraduationCap,
  Zap,
} from 'lucide-react';
import {
  Teacher,
  TeacherAvailability,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  AvailabilityStatus,
  TeacherDayOffSuggestion,
  ClassItem,
} from '../types';
import { StorageService } from '../db/storage';

interface TeacherAvailabilityViewProps {
  storage: StorageService;
  initialTeacherId?: string;
}

export const TeacherAvailabilityView: React.FC<TeacherAvailabilityViewProps> = ({ storage, initialTeacherId }) => {
  // Reactive state synced with storage
  const [teachers, setTeachers] = useState<Teacher[]>(() => storage.getTeachers());
  const [teacherAvail, setTeacherAvail] = useState<TeacherAvailability[]>(() => storage.getDB().teacherAvailability || []);
  const [classes, setClasses] = useState<ClassItem[]>(() => storage.getClasses());
  const [schoolDays, setSchoolDays] = useState<DayOfWeek[]>(() => storage.getSchoolSettings().school_days || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
  const [assignments, setAssignments] = useState(() => storage.getDB().teachingAssignments || []);

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setTeachers([...storage.getTeachers()]);
      setTeacherAvail([...(storage.getDB().teacherAvailability || [])]);
      setClasses([...storage.getClasses()]);
      setSchoolDays([...(storage.getSchoolSettings().school_days || ['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'])]);
      setAssignments([...(storage.getDB().teachingAssignments || [])]);
    });
    return () => unsub();
  }, [storage]);

  // View Mode: 'OVERVIEW_MATRIX' (Default) or 'INDIVIDUAL'
  const [viewMode, setViewMode] = useState<'OVERVIEW_MATRIX' | 'INDIVIDUAL'>('OVERVIEW_MATRIX');

  // Filters for Overview Matrix
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedDeptFilter, setSelectedDeptFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'HAS_DAY_OFF' | 'NO_DAY_OFF'>('ALL');

  // Individual Teacher Selector
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(initialTeacherId || teachers[0]?.id || '');
  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  useEffect(() => {
    if (!initialTeacherId) return;
    setSelectedTeacherId(initialTeacherId);
    setViewMode('INDIVIDUAL');
  }, [initialTeacherId]);

  // Suggestion Modal state
  const [isSuggestModalOpen, setIsSuggestModalOpen] = useState(false);
  const [suggestions, setSuggestions] = useState<TeacherDayOffSuggestion[]>([]);
  const [selectedTeacherIdsToApply, setSelectedTeacherIdsToApply] = useState<string[]>([]);
  const [customizedDays, setCustomizedDays] = useState<Record<string, DayOfWeek>>({});
  const [onlyUnassigned, setOnlyUnassigned] = useState(false);

  // Confirm Clear Modal state
  const [isConfirmClearOpen, setIsConfirmClearOpen] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // List of distinct departments
  const departments = useMemo(() => {
    return Array.from(new Set(teachers.map((t) => t.department || 'Bộ môn Chung'))).filter(Boolean);
  }, [teachers]);

  // Compute live statistics on teachers having days off
  const stats = useMemo(() => {
    const activeTeachers = teachers.filter((t) => t.active);
    const teachersWithAllDayOff = new Set<string>();

    teacherAvail.forEach((ta) => {
      if (ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE') {
        teachersWithAllDayOff.add(ta.teacher_id);
      }
    });

    const count = activeTeachers.filter((t) => teachersWithAllDayOff.has(t.id)).length;
    const total = activeTeachers.length;
    const percent = total > 0 ? Math.round((count / total) * 100) : 0;

    return {
      total,
      withDayOff: count,
      withoutDayOff: total - count,
      percent,
    };
  }, [teachers, teacherAvail]);

  // Daily School-wide Day Off Counts
  const dailyDayOffCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    schoolDays.forEach((d) => (counts[d] = 0));

    teachers.filter((t) => t.active).forEach((t) => {
      const allDayOff = teacherAvail.find(
        (ta) => ta.teacher_id === t.id && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE'
      );
      if (allDayOff && counts[allDayOff.day_of_week] !== undefined) {
        counts[allDayOff.day_of_week]++;
      }
    });

    return counts;
  }, [teachers, teacherAvail, schoolDays]);

  // Department staffing check (Ensure no department is left with 0 active teachers on any day)
  const departmentSafetyReport = useMemo(() => {
    const report: Record<string, { totalTeachers: number; dailyAvailable: Record<string, number>; safe: boolean; warning?: string }> = {};

    departments.forEach((dept) => {
      const deptTeachers = teachers.filter((t) => t.active && t.department === dept);
      const total = deptTeachers.length;
      const dailyAvail: Record<string, number> = {};
      let isSafe = true;
      let warn = '';

      schoolDays.forEach((day) => {
        const offTeachers = deptTeachers.filter((t) =>
          teacherAvail.some((ta) => ta.teacher_id === t.id && ta.day_of_week === day && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE')
        );
        const available = total - offTeachers.length;
        dailyAvail[day] = available;

        if (total > 0 && available === 0) {
          isSafe = false;
          warn = `Tổ ${dept} có 0 GV dạy vào ${DAY_NAMES[day]} (Nghỉ trùng 100%!)`;
        }
      });

      report[dept] = {
        totalTeachers: total,
        dailyAvailable: dailyAvail,
        safe: isSafe,
        warning: warn,
      };
    });

    return report;
  }, [departments, teachers, teacherAvail, schoolDays]);

  // Filtered teachers for Overview Matrix
  const filteredTeachersForMatrix = useMemo(() => {
    return teachers.filter((t) => {
      if (!t.active) return false;
      if (selectedDeptFilter !== 'ALL' && t.department !== selectedDeptFilter) return false;

      const hasDayOff = teacherAvail.some(
        (ta) => ta.teacher_id === t.id && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE'
      );
      if (statusFilter === 'HAS_DAY_OFF' && !hasDayOff) return false;
      if (statusFilter === 'NO_DAY_OFF' && hasDayOff) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          t.full_name.toLowerCase().includes(q) ||
          t.teacher_code.toLowerCase().includes(q) ||
          t.department.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [teachers, selectedDeptFilter, statusFilter, searchQuery, teacherAvail]);

  // Open suggestion modal and generate smart proposals
  const openSuggestModal = (unassignedOnly = false) => {
    setOnlyUnassigned(unassignedOnly);
    const suggested = storage.suggestTeacherDaysOff({ onlyUnassigned: unassignedOnly });
    setSuggestions(suggested);

    // Default select all active teachers
    const allIds = suggested.filter((s) => s.can_take_day_off).map((s) => s.teacher_id);
    setSelectedTeacherIdsToApply(allIds);

    // Initial customized days match suggested days
    const customMap: Record<string, DayOfWeek> = {};
    suggested.filter((s) => s.can_take_day_off).forEach((s) => {
      customMap[s.teacher_id] = s.suggested_day_off;
    });
    setCustomizedDays(customMap);

    setIsSuggestModalOpen(true);
  };

  // Re-generate suggestions when toggling unassigned mode
  const handleToggleUnassignedFilter = (unassigned: boolean) => {
    setOnlyUnassigned(unassigned);
    const suggested = storage.suggestTeacherDaysOff({ onlyUnassigned: unassigned });
    setSuggestions(suggested);

    const allIds = suggested.filter((s) => s.can_take_day_off).map((s) => s.teacher_id);
    setSelectedTeacherIdsToApply(allIds);

    const customMap: Record<string, DayOfWeek> = {};
    suggested.filter((s) => s.can_take_day_off).forEach((s) => {
      customMap[s.teacher_id] = s.suggested_day_off;
    });
    setCustomizedDays(customMap);
  };

  // Toggle selection in modal
  const handleToggleSelectAllInModal = () => {
    const eligibleIds = suggestions.filter((s) => s.can_take_day_off).map((s) => s.teacher_id);
    if (selectedTeacherIdsToApply.length === eligibleIds.length) {
      setSelectedTeacherIdsToApply([]);
    } else {
      setSelectedTeacherIdsToApply(eligibleIds);
    }
  };

  const handleToggleTeacherInModal = (id: string) => {
    if (selectedTeacherIdsToApply.includes(id)) {
      setSelectedTeacherIdsToApply(selectedTeacherIdsToApply.filter((item) => item !== id));
    } else {
      setSelectedTeacherIdsToApply([...selectedTeacherIdsToApply, id]);
    }
  };

  // Apply suggestions
  const handleApplySuggestions = () => {
    if (selectedTeacherIdsToApply.length === 0) return;

    const itemsToApply = selectedTeacherIdsToApply.map((tId) => ({
      teacher_id: tId,
      day: customizedDays[tId] || 'WED',
    }));

    const includesInvalidMonday = itemsToApply.some((item) => suggestions.some((suggestion) =>
      suggestion.teacher_id === item.teacher_id && suggestion.current_day_off === 'MON' && (suggestion.is_homeroom || suggestion.teaches_hdtn)
    ));
    const res = storage.applyTeacherDaysOff(itemsToApply, !onlyUnassigned || includesInvalidMonday);
    if (res.conflicts.length > 0) {
      showToast(`Không thể áp dụng vì sẽ thiếu giáo viên trực dạy: ${res.conflicts.join(' ')}`);
      return;
    }
    setIsSuggestModalOpen(false);
    setViewMode('OVERVIEW_MATRIX');
    showToast(`⚡ Đã áp dụng ngày nghỉ chuyên môn cho ${res.appliedCount} giáo viên! Đảm bảo 100% đủ giáo viên giảng dạy.`);
  };

  // Clear all days off
  const handleClearAllDaysOff = () => {
    const res = storage.clearAllTeacherDaysOff();
    setIsConfirmClearOpen(false);
    showToast(`Đã xóa sạch ${res.removedCount} thiết lập ngày nghỉ cả ngày của giáo viên.`);
  };

  // Helper: check teacher availability status for a day
  const getTeacherDayStatus = (teacherId: string, day: DayOfWeek) => {
    const allDayOff = teacherAvail.find(
      (ta) => ta.teacher_id === teacherId && ta.day_of_week === day && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE'
    );
    if (allDayOff) return { type: 'ALL_DAY_OFF', label: '🌟 NGHỈ CẢ NGÀY', color: 'bg-purple-600 text-white font-black' };

    const morningOff = teacherAvail.find(
      (ta) => ta.teacher_id === teacherId && ta.day_of_week === day && ta.session === 'MORNING' && ta.availability === 'UNAVAILABLE'
    );
    const afternoonOff = teacherAvail.find(
      (ta) => ta.teacher_id === teacherId && ta.day_of_week === day && ta.session === 'AFTERNOON' && ta.availability === 'UNAVAILABLE'
    );

    if (morningOff && afternoonOff) {
      return { type: 'ALL_DAY_OFF', label: '🌟 NGHỈ CẢ NGÀY', color: 'bg-purple-600 text-white font-black' };
    }
    if (morningOff) {
      return { type: 'MORNING_OFF', label: '☀️ Nghỉ Sáng', color: 'bg-amber-100 text-amber-900 font-bold border border-amber-300' };
    }
    if (afternoonOff) {
      return { type: 'AFTERNOON_OFF', label: '🌙 Nghỉ Chiều', color: 'bg-indigo-100 text-indigo-900 font-bold border border-indigo-300' };
    }

    return { type: 'AVAILABLE', label: '✓ Rảnh 100%', color: 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100' };
  };

  // Quick toggle teacher day off directly from Matrix cell
  const handleQuickCycleDayOff = (teacherId: string, day: DayOfWeek) => {
    const current = getTeacherDayStatus(teacherId, day);
    const teacher = teachers.find((t) => t.id === teacherId);

    if (current.type === 'AVAILABLE') {
      const conflicts = storage.validateTeacherDayOffSchedule([{ teacher_id: teacherId, day }], false);
      if (conflicts.length > 0) {
        showToast(`Không thể xếp nghỉ: ${conflicts.join(' ')}`);
        return;
      }
    }

    // Clear existing for this teacher & day
    const records = teacherAvail.filter(
      (ta) => ta.teacher_id === teacherId && ta.day_of_week === day
    );
    records.forEach((r) => storage.removeTeacherAvailability(r.id));

    if (current.type === 'AVAILABLE') {
      // Set ALL_DAY off
      const newItem: TeacherAvailability = {
        id: `ta-${teacherId}-${day}-all-${Date.now()}`,
        teacher_id: teacherId,
        day_of_week: day,
        session: 'ALL_DAY',
        availability: 'UNAVAILABLE',
      };
      storage.setTeacherAvailability(newItem);
      showToast(`Đã chuyển ${teacher?.full_name} sang NGHỈ CẢ NGÀY vào ${DAY_NAMES[day]}`);
    } else {
      showToast(`Đã chuyển ${teacher?.full_name} sang RẢNH 100% vào ${DAY_NAMES[day]}`);
    }
  };

  // Individual Mode helpers
  const getIndividualStatus = (day: DayOfWeek, session: 'MORNING' | 'AFTERNOON'): AvailabilityStatus => {
    const allDayRecord = teacherAvail.find(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day && ta.session === 'ALL_DAY'
    );
    if (allDayRecord) return allDayRecord.availability;

    const record = teacherAvail.find(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day && ta.session === session
    );
    return record ? record.availability : 'AVAILABLE';
  };

  const isSelectedTeacherDayOffAllDay = (day: DayOfWeek): boolean => {
    return teacherAvail.some(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE'
    );
  };

  const handleIndividualToggle = (day: DayOfWeek, session: 'MORNING' | 'AFTERNOON') => {
    const current = getIndividualStatus(day, session);
    const next: AvailabilityStatus = current === 'AVAILABLE' ? 'UNAVAILABLE' : 'AVAILABLE';

    const existingRecords = teacherAvail.filter(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day && (ta.session === session || ta.session === 'ALL_DAY')
    );
    existingRecords.forEach((r) => storage.removeTeacherAvailability(r.id));

    if (next === 'UNAVAILABLE') {
      const newItem: TeacherAvailability = {
        id: `ta-${selectedTeacherId}-${day}-${session}`,
        teacher_id: selectedTeacherId,
        day_of_week: day,
        session,
        availability: 'UNAVAILABLE',
      };
      storage.setTeacherAvailability(newItem);
    }
  };

  const handleSetDayOffForSelected = (day: DayOfWeek) => {
    const conflicts = storage.validateTeacherDayOffSchedule([{ teacher_id: selectedTeacherId, day }], false);
    if (conflicts.length > 0) {
      showToast(`Không thể xếp nghỉ: ${conflicts.join(' ')}`);
      return;
    }

    const records = teacherAvail.filter(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day
    );
    records.forEach((r) => storage.removeTeacherAvailability(r.id));

    const newItem: TeacherAvailability = {
      id: `ta-${selectedTeacherId}-${day}-all`,
      teacher_id: selectedTeacherId,
      day_of_week: day,
      session: 'ALL_DAY',
      availability: 'UNAVAILABLE',
    };
    storage.setTeacherAvailability(newItem);
    showToast(`Đã thiết lập ${DAY_NAMES[day]} là ngày nghỉ cho giáo viên ${selectedTeacher?.full_name}`);
  };

  const handleClearDayOffForSelected = (day: DayOfWeek) => {
    const records = teacherAvail.filter(
      (ta) => ta.teacher_id === selectedTeacherId && ta.day_of_week === day
    );
    records.forEach((r) => storage.removeTeacherAvailability(r.id));
    showToast(`Đã mở rảnh ${DAY_NAMES[day]} cho giáo viên ${selectedTeacher?.full_name}`);
  };

  const selectedHomeroomClass = classes.find((c) => c.homeroom_teacher_id === selectedTeacherId);

  return (
    <div className="space-y-6">
      {/* Educational Banner */}
      <div className="bg-gradient-to-r from-violet-50 via-blue-50 to-slate-50 text-slate-800 rounded-2xl p-5 shadow-sm border border-violet-100">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-violet-100 flex items-center justify-center border border-violet-200 shrink-0">
              <CalendarClock className="w-6 h-6 text-violet-700" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-white/80 text-violet-700 border border-violet-200">
                  Chuẩn hóa sư phạm
                </span>
                <h2 className="text-lg font-black tracking-tight">
                  LỊCH NGHỈ CHUYÊN MÔN & QUẢN LÝ GIỜ RẢNH GIÁO VIÊN THCS
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Đề xuất ngày nghỉ cho giáo viên khi vẫn giữ <strong>ít nhất một giáo viên mỗi tổ trong từng ngày học</strong> • Tổ chỉ có 1 giáo viên sẽ không được xếp nghỉ trọn ngày • GVCN tránh Thứ 2 (Chào cờ/HĐTN).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Main Action: Tự động đề xuất ngày nghỉ */}
            <button
              onClick={() => openSuggestModal(false)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-black text-slate-950 bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-400 hover:from-amber-400 hover:to-yellow-500 rounded-xl shadow-md shadow-amber-300/20 transition-all cursor-pointer hover:scale-105"
              title="Thuật toán phân tích tổ bộ môn, chủ nhiệm và định mức tiết để tự động đề xuất ngày nghỉ cho toàn trường"
            >
              <Sparkles className="w-4 h-4 text-amber-950 fill-amber-950 animate-pulse" />
              <span>⚡ Đề Xuất Ngày Nghỉ An Toàn</span>
            </button>

            {/* Clear All Days Off */}
            <button
              onClick={() => setIsConfirmClearOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-violet-700 bg-white/80 hover:bg-white border border-violet-200 rounded-xl transition-colors cursor-pointer"
              title="Xóa tất cả ngày nghỉ cả ngày để xếp lại từ đầu"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Xóa tất cả ngày nghỉ</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Notification */}
      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Summary KPI Cards & Department Capacity Check */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Tổng số giáo viên
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-slate-900">{stats.total}</span>
            <span className="text-xs text-slate-500 font-medium">giáo viên</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Đã có ngày nghỉ trong tuần
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-emerald-600">{stats.withDayOff}</span>
            <span className="text-xs text-slate-500 font-medium">/ {stats.total} GV</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Chưa có ngày nghỉ
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-xl font-black ${stats.withoutDayOff > 0 ? 'text-amber-600' : 'text-emerald-600'}`}>
              {stats.withoutDayOff}
            </span>
            <span className="text-xs text-slate-500 font-medium">GV</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Tỷ lệ bảo đảm ngày nghỉ
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                stats.percent === 100
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {stats.percent === 100 ? '✓ Đạt 100%' : 'Chưa tối ưu'}
            </span>
          </div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-purple-700">{stats.percent}%</span>
          </div>
          <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all ${
                stats.percent === 100 ? 'bg-emerald-500' : 'bg-purple-500'
              }`}
              style={{ width: `${stats.percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Main View Mode Selector Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
          <button
            onClick={() => setViewMode('OVERVIEW_MATRIX')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              viewMode === 'OVERVIEW_MATRIX'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>📊 BẢNG TỔNG HỢP LỊCH NGHỈ TOÀN TRƯỜNG ({teachers.length} GIÁO VIÊN)</span>
          </button>

          <button
            onClick={() => setViewMode('INDIVIDUAL')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black transition-all cursor-pointer ${
              viewMode === 'INDIVIDUAL'
                ? 'bg-indigo-600 text-white shadow-sm'
                : 'text-slate-700 hover:bg-white/70'
            }`}
          >
            <CalendarClock className="w-4 h-4" />
            <span>👤 CHI TIẾT TỪNG GIÁO VIÊN (SÁNG / CHIỀU)</span>
          </button>
        </div>

        {viewMode === 'OVERVIEW_MATRIX' && (
          <div className="flex flex-wrap items-center gap-2">
            {/* Department Filter */}
            <select
              value={selectedDeptFilter}
              onChange={(e) => setSelectedDeptFilter(e.target.value)}
              className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg px-2.5 py-1.5 font-bold"
            >
              <option value="ALL">Tất cả tổ chuyên môn</option>
              {departments.map((dept) => (
                <option key={dept} value={dept}>
                  Tổ {dept}
                </option>
              ))}
            </select>

            {/* Status Filter */}
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg px-2.5 py-1.5 font-bold"
            >
              <option value="ALL">Tất cả trạng thái nghỉ</option>
              <option value="HAS_DAY_OFF">Đã có ngày nghỉ (≥1 ngày)</option>
              <option value="NO_DAY_OFF">Chưa có ngày nghỉ</option>
            </select>

            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm giáo viên, mã GV..."
                className="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-lg pl-8 pr-2.5 py-1.5 w-44"
              />
            </div>
          </div>
        )}
      </div>

      {/* MODE 1: BẢNG TỔNG HỢP LỊCH NGHỈ TOÀN TRƯỜNG */}
      {viewMode === 'OVERVIEW_MATRIX' && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-3 gap-2">
            <div>
              <h3 className="text-base font-black text-slate-900 flex items-center gap-2">
                <Users className="w-5 h-5 text-purple-600" />
                <span>MA TRẬN LỊCH NGHỈ CHUYÊN MÔN TOÀN TRƯỜNG (THỨ 2 ➔ THỨ 7)</span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Nhấp trực tiếp vào bất kỳ ô nào để bật/tắt ngày nghỉ cho giáo viên • Tự động kiểm tra tránh thiếu hụt GV trong tổ
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-purple-600"></span>
                <span>Nghỉ cả ngày</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-amber-200 border border-amber-400"></span>
                <span>Nghỉ sáng</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-emerald-100 border border-emerald-400"></span>
                <span>Rảnh 100%</span>
              </div>
            </div>
          </div>

          {/* School-Wide Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200 shadow-2xs">
            <table className="w-full text-xs text-left border-collapse min-w-[850px]">
              <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px] uppercase">
                <tr>
                  <th className="p-3 w-12 text-center border-r border-slate-200">STT</th>
                  <th className="p-3 w-48 border-r border-slate-200">Giáo viên</th>
                  <th className="p-3 w-32 border-r border-slate-200">Tổ bộ môn</th>
                  <th className="p-3 w-28 text-center border-r border-slate-200">Chủ nhiệm</th>
                  <th className="p-3 w-24 text-center border-r border-slate-200">Định mức</th>
                  {schoolDays.map((day) => (
                    <th key={day} className="p-3 text-center border-r border-slate-200 last:border-r-0 bg-slate-50">
                      <div className="flex flex-col items-center gap-0.5">
                        <span className="font-extrabold text-slate-900 text-xs">{DAY_NAMES[day]}</span>
                        <span className="text-[10px] text-purple-700 font-bold lowercase">
                          ({dailyDayOffCounts[day] || 0} GV nghỉ)
                        </span>
                      </div>
                    </th>
                  ))}
                  <th className="p-3 text-center w-24">Chi tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-medium">
                {filteredTeachersForMatrix.map((teacher, idx) => {
                  const homeroom = classes.find((c) => c.homeroom_teacher_id === teacher.id);
                  const teacherAssignments = assignments.filter((a) => a.teacher_id === teacher.id);
                  const totalPeriods = teacherAssignments.reduce((sum, a) => sum + a.periods_per_week, 0);

                  return (
                    <tr key={teacher.id} className="hover:bg-purple-50/20 transition-colors">
                      <td className="p-3 text-center text-slate-400 font-bold border-r border-slate-200">
                        {idx + 1}
                      </td>

                      <td className="p-3 font-bold text-slate-900 border-r border-slate-200">
                        <div className="font-extrabold text-xs text-purple-950">{teacher.full_name}</div>
                        <span className="text-[10px] text-slate-400 font-mono">({teacher.teacher_code})</span>
                      </td>

                      <td className="p-3 text-slate-700 border-r border-slate-200 font-semibold">
                        {teacher.department}
                      </td>

                      <td className="p-3 text-center border-r border-slate-200">
                        {homeroom ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800">
                            Lớp {homeroom.class_code}
                          </span>
                        ) : (
                          <span className="text-slate-400 text-[11px]">---</span>
                        )}
                      </td>

                      <td className="p-3 text-center font-bold text-slate-800 border-r border-slate-200">
                        {totalPeriods} tiết
                      </td>

                      {/* Day Columns */}
                      {schoolDays.map((day) => {
                        const status = getTeacherDayStatus(teacher.id, day);
                        return (
                          <td
                            key={`cell-${teacher.id}-${day}`}
                            className="p-2 text-center border-r border-slate-200 last:border-r-0 align-middle"
                          >
                            <button
                              type="button"
                              onClick={() => handleQuickCycleDayOff(teacher.id, day)}
                              title={`Nhấp để đổi trạng thái nghỉ của ${teacher.full_name} vào ${DAY_NAMES[day]}`}
                              className={`w-full py-2 px-1.5 rounded-lg text-[10px] font-black transition-all cursor-pointer shadow-2xs ${status.color} hover:scale-102`}
                            >
                              {status.label}
                            </button>
                          </td>
                        );
                      })}

                      <td className="p-3 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTeacherId(teacher.id);
                            setViewMode('INDIVIDUAL');
                          }}
                          className="px-2 py-1 text-[10px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                        >
                          Xem chi tiết →
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {filteredTeachersForMatrix.length === 0 && (
                  <tr>
                    <td colSpan={6 + schoolDays.length} className="p-8 text-center text-slate-500">
                      Không tìm thấy giáo viên nào phù hợp với bộ lọc.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Department Staffing Safety Card */}
          <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-2">
            <h4 className="font-extrabold text-xs text-slate-800 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>KIỂM TRA CÔNG SUẤT GIẢNG DẠY THEO TỔ CHUYÊN MÔN (ĐẢM BẢO ĐỦ GIÁO VIÊN MỖI NGÀY):</span>
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1">
              {departments.map((dept) => {
                const rep = departmentSafetyReport[dept];
                if (!rep) return null;
                return (
                  <div
                    key={dept}
                    className={`p-2.5 rounded-lg border text-xs flex items-center justify-between ${
                      rep.safe ? 'bg-emerald-50/60 border-emerald-200 text-emerald-950' : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    <div>
                      <span className="font-bold">Tổ {dept}</span>
                      <span className="text-[11px] text-slate-500 block">
                        ({rep.totalTeachers} GV) • {rep.safe ? '✓ Đủ GV mọi ngày' : rep.warning}
                      </span>
                    </div>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-black ${rep.safe ? 'bg-emerald-200 text-emerald-900' : 'bg-red-200 text-red-900'}`}>
                      {rep.safe ? 'AN TOÀN' : 'CẦN CHỈNH'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MODE 2: CHI TIẾT THEO TỪNG GIÁO VIÊN */}
      {viewMode === 'INDIVIDUAL' && (
        <div className="space-y-4">
          {/* Header Selector */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <label className="text-xs font-bold text-slate-700">Chọn Giáo viên kiểm tra:</label>
              <select
                value={selectedTeacherId}
                onChange={(e) => setSelectedTeacherId(e.target.value)}
                className="bg-slate-50 border border-slate-300 font-bold text-xs rounded-xl px-3 py-2 focus:ring-2 focus:ring-purple-500 text-slate-900"
              >
                {teachers.map((t) => {
                  const hasOff = teacherAvail.some(
                    (ta) => ta.teacher_id === t.id && ta.session === 'ALL_DAY' && ta.availability === 'UNAVAILABLE'
                  );
                  return (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.department} - {t.teacher_code}) {hasOff ? '✓ Đã có ngày nghỉ' : '⚠️ Chưa có ngày nghỉ'}
                    </option>
                  );
                })}
              </select>
            </div>

            {selectedHomeroomClass && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-blue-50 border border-blue-200 text-blue-900 text-xs font-bold">
                <ShieldCheck className="w-4 h-4 text-blue-600" />
                <span>Chủ nhiệm Lớp {selectedHomeroomClass.class_code} (Tránh T2 & T6)</span>
              </div>
            )}
          </div>

          {/* Matrix Card */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Lịch bận / rảnh của Giáo viên: <span className="text-purple-600 font-black">{selectedTeacher?.full_name}</span>
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tổ {selectedTeacher?.department} • Định mức: {selectedTeacher?.max_periods_per_week} tiết/tuần • {selectedHomeroomClass ? `Chủ nhiệm ${selectedHomeroomClass.class_code}` : 'Dạy bộ môn'}
                </p>
              </div>
              <div className="flex items-center gap-4 text-xs font-semibold">
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-md bg-emerald-100 border border-emerald-400"></span>
                  <span>Rảnh (Có thể dạy)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-3.5 h-3.5 rounded-md bg-red-100 border border-red-400"></span>
                  <span className="text-red-700">Nghỉ / Bận (Cấm xếp)</span>
                </div>
              </div>
            </div>

            {/* Schedule Matrix Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="p-3 text-left w-36 border-r border-slate-200">Buổi dạy</th>
                    {DAYS_OF_WEEK.map((day) => {
                      const dayOff = isSelectedTeacherDayOffAllDay(day);
                      return (
                        <th key={day} className={`p-3 border-r border-slate-200 last:border-r-0 ${dayOff ? 'bg-purple-50/70' : ''}`}>
                          <div className="flex flex-col items-center gap-1">
                            <span className="text-sm font-extrabold text-slate-900">{DAY_NAMES[day]}</span>
                            {dayOff && (
                              <span className="px-2 py-0.5 rounded text-[10px] font-black bg-purple-600 text-white shadow-2xs">
                                🌟 NGÀY NGHỈ
                              </span>
                            )}
                            <div className="mt-1 flex items-center justify-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleSetDayOffForSelected(day)}
                                className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 cursor-pointer"
                                title="Đăng ký nghỉ cả ngày này"
                              >
                                Nghỉ cả ngày
                              </button>
                              <button
                                type="button"
                                onClick={() => handleClearDayOffForSelected(day)}
                                className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                                title="Xóa nghỉ cả ngày"
                              >
                                Rảnh
                              </button>
                            </div>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {/* MORNING */}
                  <tr>
                    <td className="p-4 font-bold text-left text-blue-700 bg-blue-50/40 border-r border-slate-200">
                      Buổi Sáng (5 tiết)
                    </td>
                    {DAYS_OF_WEEK.map((day) => {
                      const status = getIndividualStatus(day, 'MORNING');
                      const isAvailable = status === 'AVAILABLE';
                      const isAllDay = isSelectedTeacherDayOffAllDay(day);
                      return (
                        <td key={`m-${day}`} className={`p-3 border-r border-slate-200 last:border-r-0 ${isAllDay ? 'bg-purple-50/30' : ''}`}>
                          <button
                            type="button"
                            onClick={() => handleIndividualToggle(day, 'MORNING')}
                            className={`w-full py-3 px-2 rounded-xl font-bold border transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                              isAvailable
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 shadow-2xs'
                                : 'bg-red-50 text-red-800 border-red-300 hover:bg-red-100 shadow-2xs'
                            }`}
                          >
                            {isAvailable ? (
                              <div className="flex flex-col items-center justify-center gap-1">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                <span>RẢNH</span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-1">
                                <XCircle className="w-5 h-5 text-red-600" />
                                <span>{isAllDay ? 'NGHỈ CẢ NGÀY' : 'NGHỈ SÁNG'}</span>
                              </div>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>

                  {/* AFTERNOON */}
                  <tr>
                    <td className="p-4 font-bold text-left text-amber-700 bg-amber-50/40 border-r border-slate-200">
                      Buổi Chiều (4 tiết)
                    </td>
                    {DAYS_OF_WEEK.map((day) => {
                      const status = getIndividualStatus(day, 'AFTERNOON');
                      const isAvailable = status === 'AVAILABLE';
                      const isAllDay = isSelectedTeacherDayOffAllDay(day);
                      return (
                        <td key={`a-${day}`} className={`p-3 border-r border-slate-200 last:border-r-0 ${isAllDay ? 'bg-purple-50/30' : ''}`}>
                          <button
                            type="button"
                            onClick={() => handleIndividualToggle(day, 'AFTERNOON')}
                            className={`w-full py-3 px-2 rounded-xl font-bold border transition-all flex flex-col items-center justify-center gap-1 cursor-pointer ${
                              isAvailable
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 shadow-2xs'
                                : 'bg-red-50 text-red-800 border-red-300 hover:bg-red-100 shadow-2xs'
                            }`}
                          >
                            {isAvailable ? (
                              <div className="flex flex-col items-center justify-center gap-1">
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                                <span>RẢNH</span>
                              </div>
                            ) : (
                              <div className="flex flex-col items-center justify-center gap-1">
                                <XCircle className="w-5 h-5 text-red-600" />
                                <span>{isAllDay ? 'NGHỈ CẢ NGÀY' : 'NGHỈ CHIỀU'}</span>
                              </div>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: TỰ ĐỘNG ĐỀ XUẤT NGÀY NGHỈ CHUYÊN MÔN CHO GIÁO VIÊN */}
      {isSuggestModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 overflow-hidden">
            {/* Modal Header */}
            <div className="p-5 border-b border-slate-200 bg-gradient-to-r from-purple-50 to-indigo-50 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shrink-0 shadow-md shadow-purple-600/20">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    BẢNG ĐỀ XUẤT NGÀY NGHỈ GIÁO VIÊN CÓ KIỂM TRA ĐỦ NGƯỜI
                  </h3>
                  <p className="text-xs text-slate-600 mt-0.5">
                    Hệ thống tự động phân bổ so le trong tổ bộ môn, tránh ngày chào cờ & sinh hoạt lớp cho GVCN
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleToggleUnassignedFilter(!onlyUnassigned)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border cursor-pointer ${
                    onlyUnassigned
                      ? 'bg-purple-600 text-white border-purple-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {onlyUnassigned ? 'Đang lọc: Chỉ GV chưa có ngày nghỉ' : 'Tất cả giáo viên'}
                </button>
              </div>
            </div>

            {/* Modal Body: Scrollable Table */}
            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 flex items-start gap-3 text-xs text-blue-900">
                <Info className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                <div className="space-y-1 leading-relaxed">
                  <p>
                    <strong>Nguyên tắc phân bổ sư phạm chuẩn:</strong>
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-blue-800 text-[11px]">
                    <li><strong>Giáo viên chủ nhiệm (GVCN):</strong> Tránh xếp nghỉ Thứ 2 (Chào cờ/HĐTN đầu tuần); có thể đề xuất nghỉ Thứ 3 đến Thứ 6.</li>
                    <li><strong>Giáo viên được phân công HĐTN:</strong> Không đề xuất và không cho chọn nghỉ Thứ 2.</li>
                    <li><strong>Đủ giáo viên trực dạy:</strong> Không đề xuất ngày nghỉ nếu sau đó không còn giáo viên nào trong tổ; hệ thống chặn lịch tùy chỉnh gây thiếu người.</li>
                    <li><strong>Tổ chỉ có 1 giáo viên:</strong> Không xếp nghỉ trọn ngày vì sẽ không còn giáo viên phụ trách môn đó.</li>
                    <li><strong>Tùy chỉnh linh hoạt:</strong> Quý Thầy/Cô có thể nhấp vào cột <strong>"Ngày nghỉ đề xuất"</strong> để chọn ngày nghỉ khác theo nguyện vọng trước khi áp dụng.</li>
                  </ul>
                </div>
              </div>

              {/* Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden shadow-2xs">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200 text-[11px] uppercase">
                    <tr>
                      <th className="p-3 w-10 text-center">
                        <button
                          type="button"
                          onClick={handleToggleSelectAllInModal}
                          className="p-1 rounded hover:bg-slate-200 cursor-pointer"
                          title="Chọn tất cả / Bỏ chọn"
                        >
                          {selectedTeacherIdsToApply.length === suggestions.filter((s) => s.can_take_day_off).length ? (
                            <CheckSquare className="w-4 h-4 text-purple-600" />
                          ) : (
                            <Square className="w-4 h-4 text-slate-400" />
                          )}
                        </button>
                      </th>
                      <th className="p-3">Giáo viên</th>
                      <th className="p-3">Tổ bộ môn</th>
                      <th className="p-3 text-center">Vai trò</th>
                      <th className="p-3 text-center">Định mức tiết</th>
                      <th className="p-3 text-center">Ngày nghỉ hiện tại</th>
                      <th className="p-3 text-center bg-purple-50/60 w-36">Ngày nghỉ đề xuất</th>
                      <th className="p-3">Căn cứ sư phạm</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {suggestions.map((item) => {
                      const isSelected = selectedTeacherIdsToApply.includes(item.teacher_id);
                      const chosenDay = customizedDays[item.teacher_id] || item.suggested_day_off;

                      return (
                        <tr
                          key={item.teacher_id}
                          className={`transition-colors ${
                            isSelected ? 'bg-purple-50/40 hover:bg-purple-50/70' : 'hover:bg-slate-50'
                          }`}
                        >
                          <td className="p-3 text-center">
                            <button
                              type="button"
                              onClick={() => item.can_take_day_off && handleToggleTeacherInModal(item.teacher_id)}
                              disabled={!item.can_take_day_off}
                              className={`p-1 rounded ${item.can_take_day_off ? 'hover:bg-slate-200 cursor-pointer' : 'cursor-not-allowed opacity-40'}`}
                            >
                              {item.can_take_day_off && isSelected ? (
                                <CheckSquare className="w-4 h-4 text-purple-600" />
                              ) : (
                                <Square className="w-4 h-4 text-slate-400" />
                              )}
                            </button>
                          </td>
                          <td className="p-3 font-bold text-slate-900">
                            <div>{item.full_name}</div>
                            <span className="text-[10px] text-slate-400 font-mono">({item.teacher_code})</span>
                          </td>
                          <td className="p-3 text-slate-600">{item.department}</td>
                          <td className="p-3 text-center">
                            {item.is_homeroom ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-black bg-blue-100 text-blue-800">
                                GVCN {item.homeroom_class_code}
                              </span>
                            ) : (
                              <span className="text-slate-400 text-[11px]">Bộ môn</span>
                            )}
                            {item.teaches_hdtn && <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">Dạy HĐTN · Không nghỉ T2</span>}
                          </td>
                          <td className="p-3 text-center font-bold text-slate-800">
                            {item.total_periods} tiết/tuần
                          </td>
                          <td className="p-3 text-center">
                            {item.current_day_off ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-800">
                                {DAY_NAMES[item.current_day_off]}
                              </span>
                            ) : (
                              <span className="text-amber-600 font-bold text-[11px]">Chưa có</span>
                            )}
                          </td>
                          <td className="p-3 text-center bg-purple-50/30">
                            {item.can_take_day_off ? (
                              <select
                                value={chosenDay}
                                onChange={(e) => {
                                  const newDay = e.target.value as DayOfWeek;
                                  setCustomizedDays((prev) => ({ ...prev, [item.teacher_id]: newDay }));
                                }}
                                className="w-full bg-white border border-purple-300 font-black text-purple-900 rounded-lg px-2 py-1 text-xs focus:ring-2 focus:ring-purple-500 cursor-pointer"
                              >
                                {schoolDays.filter((d) => !(d === 'MON' && (item.is_homeroom || item.teaches_hdtn))).map((d) => (
                                  <option key={d} value={d}>
                                    {DAY_NAMES[d]}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="text-[11px] font-semibold text-amber-800">Không đề xuất nghỉ</span>
                            )}
                          </td>
                          <td className="p-3 text-slate-600 text-[11px] leading-relaxed">
                            {item.reason}
                          </td>
                        </tr>
                      );
                    })}

                    {suggestions.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-8 text-center text-slate-500">
                          Không có giáo viên nào cần đề xuất ngày nghỉ.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs text-slate-600 font-semibold">
                Đã chọn: <strong className="text-purple-700">{selectedTeacherIdsToApply.length}</strong> / {suggestions.length} giáo viên
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsSuggestModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 text-xs font-semibold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={handleApplySuggestions}
                  disabled={selectedTeacherIdsToApply.length === 0}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-white bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-xs font-black shadow-md shadow-purple-600/20 disabled:opacity-50 cursor-pointer hover:scale-105 transition-all"
                >
                  <Check className="w-4 h-4" />
                  <span>Áp Dụng & Hiển Thị Bảng Lịch Nghỉ Toàn Trường ({selectedTeacherIdsToApply.length} GV)</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRM MODAL: XÓA TẤT CẢ NGÀY NGHỈ */}
      {isConfirmClearOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Xóa tất cả ngày nghỉ cả ngày?
                </h3>
                <p className="text-xs text-slate-500">Đặt lại toàn bộ giáo viên về trạng thái rảnh</p>
              </div>
            </div>

            <p className="text-xs text-slate-600 mb-4 bg-slate-50 p-3 rounded-xl border border-slate-200 leading-relaxed">
              Thao tác này sẽ gỡ bỏ tất cả các thiết lập nghỉ cả ngày (ALL_DAY) hiện tại của tất cả giáo viên trong trường để bạn có thể đề xuất lại từ đầu.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsConfirmClearOpen(false)}
                className="px-4 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleClearAllDaysOff}
                className="px-4 py-2 rounded-xl text-white bg-red-600 hover:bg-red-700 text-xs font-bold shadow-md shadow-red-600/20 cursor-pointer"
              >
                Xác nhận Xóa
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
