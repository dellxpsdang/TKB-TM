import React, { useState, useMemo, useEffect } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  X,
  ArrowRightLeft,
  Calendar,
  Clock,
  User,
  BookOpen,
  DoorOpen,
  Trash2,
  Lock,
  Unlock,
  Sparkles,
  Zap,
  Check,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import {
  TimetableEntry,
  ConflictDetail,
  ClassItem,
  Teacher,
  Subject,
  Room,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  SessionType,
  AcademicWeekPattern,
} from '../types';
import { StorageService } from '../db/storage';
import { SchedulingEngine } from '../engine/SchedulingEngine';

interface ConflictQuickFixModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: StorageService;
  engine: SchedulingEngine;
  entry?: TimetableEntry | null;
  conflict?: ConflictDetail | null;
  day?: DayOfWeek;
  session?: SessionType;
  period?: number;
  classId?: string;
  teacherId?: string;
  subjectId?: string;
  missingPeriods?: number;
  unassignedReasons?: string[];
  versionId?: string;
  onSuccess: (message: string) => void;
}

export const ConflictQuickFixModal: React.FC<ConflictQuickFixModalProps> = ({
  isOpen,
  onClose,
  storage,
  engine,
  entry: initialEntry,
  conflict,
  day: propDay,
  session: propSession,
  period: propPeriod,
  classId: propClassId,
  teacherId: propTeacherId,
  subjectId: propSubjectId,
  missingPeriods,
  unassignedReasons,
  versionId,
  onSuccess,
}) => {
  const db = storage.getDB();
  const classes = db.classes || [];
  const teachers = db.teachers || [];
  const subjects = db.subjects || [];
  const rooms = db.rooms || [];
  const settings = db.schoolSettings;
  const assignments = db.teachingAssignments || [];

  // Determine active version and all entries
  const activeVersion = versionId
    ? db.timetableVersions.find((v) => v.id === versionId)
    : db.timetableVersions.find((v) => v.is_active) || db.timetableVersions[0];
  const allEntries = storage.getTimetableEntries(activeVersion?.id);

  // Target coordinates
  const targetDay = initialEntry?.day_of_week || conflict?.day || propDay || 'MON';
  const targetSession = initialEntry?.session || conflict?.session || propSession || 'MORNING';
  const targetPeriod = initialEntry?.period || conflict?.period || propPeriod || 1;
  const targetClassId = initialEntry?.class_id || conflict?.class_id || propClassId || classes[0]?.id;
  const targetTeacherId = initialEntry?.teacher_id || conflict?.teacher_id || propTeacherId;

  // Find exact entry if not provided
  const currentEntry = missingPeriods !== undefined
    ? null
    : initialEntry ||
      allEntries.find(
        (e) =>
          e.class_id === targetClassId &&
          e.day_of_week === targetDay &&
          e.session === targetSession &&
          e.period === targetPeriod
      ) ||
      allEntries.find(
        (e) =>
          e.teacher_id === targetTeacherId &&
          e.day_of_week === targetDay &&
          e.session === targetSession &&
          e.period === targetPeriod
      );

  const targetClass = classes.find((c) => c.id === (currentEntry?.class_id || targetClassId));
  const targetSubject = subjects.find((s) => s.id === (currentEntry?.subject_id || propSubjectId));
  const targetTeacher = teachers.find((t) => t.id === (currentEntry?.teacher_id || targetTeacherId));
  const targetRoom = rooms.find((r) => r.id === currentEntry?.room_id);
  const targetAssignment = assignments.find((assignment) =>
    assignment.class_id === targetClassId && assignment.subject_id === (currentEntry?.subject_id || propSubjectId)
  );
  const targetRequirement = db.teachingRequirements.find((requirement) => requirement.assignment_id === targetAssignment?.id);
  const assignedPattern: AcademicWeekPattern = targetRequirement?.week_pattern === 'ODD_WEEK'
    ? 'ODD'
    : targetRequirement?.week_pattern === 'EVEN_WEEK'
      ? 'EVEN'
      : 'EVERY';

  // Form state
  const [selectedSubjectId, setSelectedSubjectId] = useState<string>(currentEntry?.subject_id || propSubjectId || subjects[0]?.id || '');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(currentEntry?.teacher_id || propTeacherId || teachers[0]?.id || '');
  const [selectedRoomId, setSelectedRoomId] = useState<string>(currentEntry?.room_id || '');
  const [selectedDay, setSelectedDay] = useState<DayOfWeek>(targetDay);
  const [selectedSession, setSelectedSession] = useState<SessionType>(targetSession);
  const [selectedPeriod, setSelectedPeriod] = useState<number>(targetPeriod);
  const [selectedPattern, setSelectedPattern] = useState<AcademicWeekPattern>(currentEntry?.academic_week_pattern || assignedPattern);
  const [activeTab, setActiveTab] = useState<'EDIT' | 'CHANGE_TEACHER' | 'MOVE_PERIOD' | 'SWAP'>('EDIT');

  // Synchronize state whenever props or target changes
  useEffect(() => {
    if (isOpen) {
      const entry = missingPeriods !== undefined
        ? null
        : initialEntry ||
        allEntries.find(
          (e) =>
            e.class_id === targetClassId &&
            e.day_of_week === targetDay &&
            e.session === targetSession &&
            e.period === targetPeriod
        ) ||
        allEntries.find(
          (e) =>
            e.teacher_id === targetTeacherId &&
            e.day_of_week === targetDay &&
            e.session === targetSession &&
            e.period === targetPeriod
        );

      setSelectedSubjectId(entry?.subject_id || propSubjectId || subjects[0]?.id || '');
      setSelectedTeacherId(entry?.teacher_id || targetTeacherId || teachers[0]?.id || '');
      setSelectedRoomId(entry?.room_id || '');
      setSelectedDay(targetDay);
      setSelectedSession(targetSession);
      setSelectedPeriod(targetPeriod);
      setSelectedPattern(entry?.academic_week_pattern || assignedPattern);
      setActiveTab('EDIT');
    }
  }, [isOpen, initialEntry, conflict, missingPeriods, propDay, propSession, propPeriod, propClassId, propTeacherId, propSubjectId, targetClassId, targetTeacherId, targetDay, targetSession, targetPeriod]);

  // Swap target
  const [swapTargetEntryId, setSwapTargetEntryId] = useState<string>('');

  // Find conflicts associated with this cell
  const cellConflicts = useMemo(() => {
    if (!currentEntry) return conflict ? [conflict] : [];
    const detected = engine.detectConflicts(allEntries);
    return detected.filter(
      (c) =>
        (c.class_id === currentEntry.class_id || c.teacher_id === currentEntry.teacher_id) &&
        c.day === currentEntry.day_of_week &&
        c.session === currentEntry.session &&
        c.period === currentEntry.period
    );
  }, [currentEntry, allEntries, engine, conflict]);

  // Qualified teachers for selected subject
  const qualifiedTeachers = useMemo(() => {
    const qualified = teachers.filter(
      (t) =>
        t.active &&
        (t.main_subject_id === selectedSubjectId ||
          assignments.some((a) => a.teacher_id === t.id && a.subject_id === selectedSubjectId))
    );
    return qualified.length > 0 ? qualified : teachers.filter((t) => t.active);
  }, [teachers, selectedSubjectId, assignments]);

  // Check teacher availability at target slot
  const isTeacherFreeAtSlot = (tId: string, d: DayOfWeek, s: SessionType, p: number) => {
    return !allEntries.some(
      (e) =>
        e.id !== currentEntry?.id &&
        e.teacher_id === tId &&
        e.day_of_week === d &&
        e.session === s &&
        e.period === p
    );
  };

  // Other entries of this class for swap selection
  const classOtherEntries = useMemo(() => {
    if (!currentEntry) return [];
    return allEntries.filter(
      (e) => e.class_id === currentEntry.class_id && e.id !== currentEntry.id
    );
  }, [allEntries, currentEntry]);

  // Action 1: Save updated entry
  const handleSaveEdit = () => {
    const dayIdx = DAYS_OF_WEEK.indexOf(selectedDay);
    const slotIdx = (dayIdx >= 0 ? dayIdx : 0) * 9 + (selectedSession === 'AFTERNOON' ? 5 : 0) + selectedPeriod - 1;

    if (!currentEntry) {
      if (!targetClass) return;
      const newEntry: TimetableEntry = {
        id: `entry-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
        version_id: activeVersion?.id || 'ver-default',
        class_id: targetClass.id,
        teacher_id: selectedTeacherId,
        subject_id: selectedSubjectId,
        room_id: selectedRoomId || undefined,
        day_of_week: selectedDay,
        session: selectedSession,
        period: selectedPeriod,
        slot_index: slotIdx,
        is_double_period_part: 0,
        source: 'MANUAL',
        academic_week_pattern: selectedPattern,
        locked: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      storage.updateTimetableEntry(newEntry);
      onSuccess(`✅ Đã thêm tiết học mới cho lớp ${targetClass.class_code}!`);
      onClose();
      return;
    }

    const updated: TimetableEntry = {
      ...currentEntry,
      subject_id: selectedSubjectId,
      teacher_id: selectedTeacherId,
      room_id: selectedRoomId || undefined,
      day_of_week: selectedDay,
      session: selectedSession,
      period: selectedPeriod,
      slot_index: slotIdx,
      academic_week_pattern: selectedPattern,
      updated_at: new Date().toISOString(),
    };

    storage.updateTimetableEntry(updated);
    onSuccess(`✅ Đã cập nhật thành công tiết học lớp ${targetClass?.class_code || ''}!`);
    onClose();
  };

  // Action 2: Quick switch teacher
  const handleQuickChangeTeacher = (newTchId: string) => {
    if (!currentEntry) return;
    const updated: TimetableEntry = {
      ...currentEntry,
      teacher_id: newTchId,
      updated_at: new Date().toISOString(),
    };
    storage.updateTimetableEntry(updated);
    const newTch = teachers.find((t) => t.id === newTchId);
    onSuccess(`✅ Đã đổi giáo viên phụ trách sang ${newTch?.full_name || 'mới'}!`);
    onClose();
  };

  // Action 3: Move to slot
  const handleMovePeriod = (newDay: DayOfWeek, newSession: SessionType, newPeriod: number) => {
    if (!currentEntry) return;
    const updated: TimetableEntry = {
      ...currentEntry,
      day_of_week: newDay,
      session: newSession,
      period: newPeriod,
      updated_at: new Date().toISOString(),
    };
    storage.updateTimetableEntry(updated);
    onSuccess(`✅ Đã chuyển tiết học sang ${DAY_NAMES[newDay]} - ${newSession === 'MORNING' ? 'Sáng' : 'Chiều'} Tiết ${newPeriod}!`);
    onClose();
  };

  // Action 4: Swap with another entry
  const handleSwapEntries = () => {
    if (!currentEntry || !swapTargetEntryId) return;
    const target = allEntries.find((e) => e.id === swapTargetEntryId);
    if (!target) return;

    const entry1Updated: TimetableEntry = {
      ...currentEntry,
      day_of_week: target.day_of_week,
      session: target.session,
      period: target.period,
      updated_at: new Date().toISOString(),
    };

    const entry2Updated: TimetableEntry = {
      ...target,
      day_of_week: currentEntry.day_of_week,
      session: currentEntry.session,
      period: currentEntry.period,
      updated_at: new Date().toISOString(),
    };

    storage.updateTimetableEntry(entry1Updated);
    storage.updateTimetableEntry(entry2Updated);
    onSuccess(`🔄 Đã hoán đổi vị trí 2 tiết học thành công!`);
    onClose();
  };

  // Action 5: Delete entry
  const handleDeleteEntry = () => {
    if (!currentEntry) return;
    storage.deleteTimetableEntry(currentEntry.id);
    onSuccess(`🗑️ Đã xóa tiết học khỏi thời khóa biểu!`);
    onClose();
  };

  // Action 6: Toggle lock
  const handleToggleLock = () => {
    if (!currentEntry) return;
    storage.toggleEntryLock(currentEntry.id);
    onSuccess(currentEntry.locked ? '🔓 Đã mở khóa tiết học!' : '🔒 Đã khóa cố định vị trí tiết học!');
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className={`p-4 border-b flex items-center justify-between ${
          cellConflicts.length > 0
            ? 'bg-gradient-to-r from-red-700 to-amber-700 text-white'
            : 'bg-gradient-to-r from-blue-100 to-indigo-100 text-slate-800'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-white/20 flex items-center justify-center">
              {cellConflicts.length > 0 ? (
                <AlertTriangle className="w-5 h-5 text-amber-200 animate-pulse" />
              ) : (
                <Sparkles className={`w-5 h-5 ${cellConflicts.length > 0 ? 'text-blue-200' : 'text-blue-700'}`} />
              )}
            </div>
            <div>
              <h3 className="text-base font-black tracking-tight">
                {cellConflicts.length > 0 ? 'XỬ LÝ LỖI & ĐIỀU CHỈNH TIẾT HỌC' : 'CHỈNH SỬA & ĐIỀU PHỐI TIẾT HỌC'}
              </h3>
          <p className={`text-xs ${cellConflicts.length > 0 ? 'text-white/80' : 'text-slate-600'}`}>
                Lớp {targetClass?.class_code || '—'} • {targetSubject?.subject_name || 'Chưa rõ môn'} • {targetTeacher?.full_name || 'Chưa rõ giáo viên'}
                {missingPeriods ? ` • Còn thiếu ${missingPeriods} tiết` : ` • ${DAY_NAMES[targetDay]} - ${targetSession === 'MORNING' ? 'Sáng' : 'Chiều'} Tiết ${targetPeriod}`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:bg-white/20 transition-colors text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">

          {missingPeriods !== undefined && (
            <div className="p-3 rounded-xl border border-amber-300 bg-amber-50 text-amber-950 space-y-1">
              <p className="font-extrabold">Đang xử lý phân công chưa xếp được</p>
              <p>Lớp {targetClass?.class_code || '—'} • {targetSubject?.subject_name || 'Chưa rõ môn'} • {targetTeacher?.full_name || 'Chưa rõ giáo viên'} • Thiếu {missingPeriods} tiết.</p>
              {unassignedReasons?.map((reason, index) => <p key={index}>• {reason}</p>)}
            </div>
          )}
          
          {/* Conflict Alert Box with Deep Classification & Explanation */}
          {cellConflicts.length > 0 && (
            <div className="p-4 bg-red-50/80 border-2 border-red-300 rounded-2xl space-y-2.5 text-xs shadow-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-red-900 font-black text-sm">
                  <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 animate-pulse" />
                  <span>PHÁT HIỆN {cellConflicts.length} XUNG ĐỘT / VI PHẠM TẠI VỊ TRÍ NÀY</span>
                </div>
                <span className="text-[10px] bg-red-200 text-red-900 px-2 py-0.5 rounded-full font-black">
                  Cần xử lý
                </span>
              </div>

              <div className="space-y-2 pt-1">
                {cellConflicts.map((c, i) => {
                  const info = (() => {
                    switch (c.code) {
                      case 'TEACHER_CLASH':
                        return {
                          label: '👨‍🏫 Trùng lịch dạy Giáo viên',
                          desc: 'Giáo viên bị xếp dạy cùng lúc ở 2 lớp khác nhau vào cùng một tiết.',
                          solution: '👉 Chuyển sang Tab "Đổi GV Rảnh" để chọn giáo viên khác hoặc "Chuyển Tiết" sang khung giờ giáo viên đang rảnh.',
                          badgeColor: 'bg-red-100 text-red-800 border-red-300',
                        };
                      case 'CLASS_CLASH':
                        return {
                          label: '🏫 Trùng tiết Lớp học',
                          desc: 'Lớp học bị xếp 2 môn học hoặc 2 giáo viên trong cùng 1 tiết.',
                          solution: '👉 Chuyển 1 trong 2 tiết sang ô trống khác hoặc hoán đổi vị trí với môn khác.',
                          badgeColor: 'bg-orange-100 text-orange-800 border-orange-300',
                        };
                      case 'ROOM_CLASH':
                        return {
                          label: '🚪 Trùng Phòng chức năng',
                          desc: '2 lớp cùng được phân công vào 1 phòng thực hành/lab cùng thời điểm.',
                          solution: '👉 Đổi phòng học ở Tab "Chỉnh Sửa" hoặc chuyển tiết sang buổi khác.',
                          badgeColor: 'bg-amber-100 text-amber-800 border-amber-300',
                        };
                      case 'TEACHER_OFF':
                        return {
                          label: '⏳ Vi phạm Giờ nghỉ / Lịch bận Giáo viên',
                          desc: 'Giáo viên đã đăng ký bận/nghỉ nhưng bị xếp tiết dạy.',
                          solution: '👉 Đổi sang giáo viên khác đủ chuyên môn hoặc dời tiết sang ngày giáo viên có mặt tại trường.',
                          badgeColor: 'bg-rose-100 text-rose-800 border-rose-300',
                        };
                      case 'STUDENT_LATE_START':
                        return {
                          label: '⏰ Học sinh không vào học từ Tiết 1',
                          desc: 'Buổi sáng của lớp bắt đầu muộn (Tiết 2 hoặc 3), để trống Tiết 1 đầu buổi.',
                          solution: '👉 Chuyển tiết từ giữa hoặc cuối buổi lên Tiết 1 để đảm bảo học sinh học ngay từ đầu buổi.',
                          badgeColor: 'bg-purple-100 text-purple-800 border-purple-300',
                        };
                      case 'CLASS_WINDOW_GAP':
                        return {
                          label: '⚠️ Lủng tiết học sinh (Trống tiết giữa buổi)',
                          desc: 'Học sinh có tiết trống xen giữa 2 tiết học (phải ngồi chờ tại trường).',
                          solution: '👉 Kéo/chuyển tiết từ buổi khác vào lấp đầy lỗ hổng hoặc chuyển các tiết sau lên liền mạch.',
                          badgeColor: 'bg-yellow-100 text-yellow-900 border-yellow-300',
                        };
                      case 'SUBJECT_SESSION_VIOLATION':
                        return {
                          label: '☀️🌙 Sai quy định Buổi học',
                          desc: 'Môn quy định chỉ học Sáng nhưng bị xếp Chiều hoặc ngược lại.',
                          solution: '👉 Chuyển môn sang đúng buổi Sáng/Chiều quy định tại trường.',
                          badgeColor: 'bg-blue-100 text-blue-800 border-blue-300',
                        };
                      case 'FRIDAY_SHL_VIOLATION':
                        return {
                          label: '👥 Thiếu tiết Sinh hoạt lớp',
                          desc: 'Lớp chưa được bố trí tiết Sinh hoạt lớp (SHL) vào Tiết 5 Thứ 6.',
                          solution: '👉 Bố trí tiết SHL vào Tiết 5 Thứ 6 cho GVCN.',
                          badgeColor: 'bg-indigo-100 text-indigo-800 border-indigo-300',
                        };
                      default:
                        return {
                          label: '⚡ Xung đột Ràng buộc',
                          desc: 'Vi phạm ràng buộc thời khóa biểu hoặc phân công.',
                          solution: '👉 Sử dụng các công cụ Đổi GV, Chuyển Tiết hoặc Đổi Vị Trí bên dưới để xử lý.',
                          badgeColor: 'bg-slate-100 text-slate-800 border-slate-300',
                        };
                    }
                  })();

                  return (
                    <div
                      key={i}
                      className="bg-white p-3 rounded-xl border border-red-200 shadow-2xs space-y-1.5"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`px-2.5 py-0.5 rounded-md text-[11px] font-black border ${info.badgeColor}`}>
                          {info.label}
                        </span>
                        <span className="font-extrabold text-red-900">{c.message}</span>
                      </div>
                      <p className="text-slate-600 text-[11px] font-medium leading-relaxed">
                        • <strong>Bản chất:</strong> {info.desc}
                      </p>
                      <p className="text-blue-800 text-[11px] font-bold bg-blue-50/70 p-2 rounded-lg border border-blue-200">
                        {c.suggestion ? `💡 Gợi ý: ${c.suggestion}` : info.solution}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Tabs */}
          <div className="flex items-center gap-1.5 bg-slate-100 p-1 rounded-xl border border-slate-200">
            <button
              onClick={() => setActiveTab('EDIT')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                activeTab === 'EDIT' ? 'bg-white text-blue-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chỉnh Sửa
            </button>
            <button
              onClick={() => setActiveTab('CHANGE_TEACHER')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                activeTab === 'CHANGE_TEACHER' ? 'bg-white text-indigo-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đổi GV Rảnh
            </button>
            <button
              onClick={() => setActiveTab('MOVE_PERIOD')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                activeTab === 'MOVE_PERIOD' ? 'bg-white text-amber-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Chuyển Tiết
            </button>
            <button
              onClick={() => setActiveTab('SWAP')}
              className={`flex-1 py-1.5 px-2 rounded-lg font-bold text-xs transition-all cursor-pointer ${
                activeTab === 'SWAP' ? 'bg-white text-purple-700 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đổi Vị Trí
            </button>
          </div>

          {/* TAB 1: EDIT FORM */}
          {activeTab === 'EDIT' && (
            <div className="space-y-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="grid grid-cols-2 gap-3">
                {/* Subject */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Môn học:</label>
                  <select
                    value={selectedSubjectId}
                    onChange={(e) => {
                      setSelectedSubjectId(e.target.value);
                      const tchForSub = assignments.find(
                        (a) => a.class_id === targetClass?.id && a.subject_id === e.target.value
                      )?.teacher_id;
                      if (tchForSub) setSelectedTeacherId(tchForSub);
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900"
                  >
                    {subjects.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.subject_name} ({s.subject_code})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Teacher */}
                <div>
                  <label className="block text-[11px] font-bold text-slate-600 mb-1">Giáo viên:</label>
                  <select
                    value={selectedTeacherId}
                    onChange={(e) => setSelectedTeacherId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs font-bold text-slate-900"
                  >
                    {qualifiedTeachers.map((t) => {
                      const isFree = isTeacherFreeAtSlot(t.id, selectedDay, selectedSession, selectedPeriod);
                      return (
                        <option key={t.id} value={t.id}>
                          {t.full_name} ({t.department}) {isFree ? '• [Rảnh]' : '• [Bận]'}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </div>

              {/* Slot picker */}
              <div className="grid grid-cols-3 gap-2 pt-1">
                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Thứ:</label>
                  <select
                    value={selectedDay}
                    onChange={(e) => setSelectedDay(e.target.value as DayOfWeek)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-semibold"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Buổi:</label>
                  <select
                    value={selectedSession}
                    onChange={(e) => setSelectedSession(e.target.value as SessionType)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-semibold"
                  >
                    <option value="MORNING">☀️ Sáng</option>
                    <option value="AFTERNOON">🌙 Chiều</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Tiết:</label>
                  <select
                    value={selectedPeriod}
                    onChange={(e) => setSelectedPeriod(Number(e.target.value))}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-semibold"
                  >
                    {[1, 2, 3, 4, 5].map((p) => (
                      <option key={p} value={p}>
                        Tiết {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Week cycle */}
              <div className="pt-1">
                <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">Áp dụng tuần học:</label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedPattern('EVERY')}
                    className={`flex-1 py-1.5 rounded-lg font-bold text-xs border ${
                      selectedPattern === 'EVERY' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Tất cả các tuần
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPattern('ODD')}
                    className={`flex-1 py-1.5 rounded-lg font-bold text-xs border ${
                      selectedPattern === 'ODD' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Tuần Lẻ (K6, 9)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedPattern('EVEN')}
                    className={`flex-1 py-1.5 rounded-lg font-bold text-xs border ${
                      selectedPattern === 'EVEN' ? 'bg-purple-600 text-white border-purple-600' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Tuần Chẵn (K7, 8)
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: QUICK CHANGE TEACHER */}
          {activeTab === 'CHANGE_TEACHER' && (
            <div className="space-y-2.5">
              <p className="text-slate-600 font-medium">
                Chọn giáo viên thay thế rảnh giờ {DAY_NAMES[targetDay]} Tiết {targetPeriod}:
              </p>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {teachers.filter((t) => t.active).map((tch) => {
                  const isFree = isTeacherFreeAtSlot(tch.id, targetDay, targetSession, targetPeriod);
                  const isCurrent = tch.id === currentEntry?.teacher_id;
                  const isQualified = tch.main_subject_id === currentEntry?.subject_id;

                  return (
                    <div
                      key={tch.id}
                      className={`p-2.5 rounded-xl border flex items-center justify-between transition-all ${
                        isCurrent
                          ? 'bg-blue-50 border-blue-300'
                          : isFree
                          ? 'bg-emerald-50/40 border-emerald-200 hover:bg-emerald-50'
                          : 'bg-slate-50 border-slate-200 opacity-60'
                      }`}
                    >
                      <div>
                        <p className="font-extrabold text-slate-900 flex items-center gap-1.5">
                          <span>{tch.full_name}</span>
                          {isCurrent && <span className="px-1.5 py-0.2 bg-blue-100 text-blue-800 rounded text-[9px]">Đang dạy</span>}
                          {isQualified && <span className="px-1.5 py-0.2 bg-emerald-100 text-emerald-800 rounded text-[9px]">Đúng chuyên môn</span>}
                        </p>
                        <p className="text-[11px] text-slate-500">{tch.department}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          isFree ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                        }`}>
                          {isFree ? '🟢 Rảnh' : '🔴 Bận'}
                        </span>
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={() => handleQuickChangeTeacher(tch.id)}
                            className="px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg text-xs cursor-pointer shadow-2xs"
                          >
                            Đổi ngay
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* TAB 3: MOVE TO ANOTHER SLOT */}
          {activeTab === 'MOVE_PERIOD' && (
            <div className="space-y-3">
              <p className="text-slate-600 font-medium">
                Chọn buổi và tiết còn trống để di chuyển tiết học này sang:
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-56 overflow-y-auto p-1">
                {DAYS_OF_WEEK.map((d) => (
                  <div key={d} className="p-2 rounded-xl bg-slate-50 border border-slate-200 space-y-1">
                    <p className="font-black text-slate-800 text-xs border-b border-slate-200 pb-0.5 text-center">
                      {DAY_NAMES[d]}
                    </p>
                    <div className="space-y-1">
                      {[1, 2, 3, 4, 5].map((p) => {
                        const isSlotOccupiedByClass = allEntries.some(
                          (e) => e.class_id === targetClass?.id && e.day_of_week === d && e.session === 'MORNING' && e.period === p
                        );
                        const isTeacherBusy = !isTeacherFreeAtSlot(currentEntry?.teacher_id || '', d, 'MORNING', p);
                        const isAvailable = !isSlotOccupiedByClass && !isTeacherBusy;

                        return (
                          <button
                            key={`btn-move-${d}-${p}`}
                            type="button"
                            disabled={!isAvailable}
                            onClick={() => handleMovePeriod(d, 'MORNING', p)}
                            className={`w-full py-1 px-1.5 rounded text-[10px] font-bold transition-all text-left flex items-center justify-between cursor-pointer ${
                              isAvailable
                                ? 'bg-emerald-100 hover:bg-emerald-200 text-emerald-900 shadow-2xs'
                                : 'bg-slate-200/60 text-slate-400 cursor-not-allowed'
                            }`}
                          >
                            <span>Sáng T{p}</span>
                            <span>{isAvailable ? '✓ Chọn' : 'Đã kín'}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: SWAP WITH ANOTHER ENTRY */}
          {activeTab === 'SWAP' && (
            <div className="space-y-3">
              <p className="text-slate-600 font-medium">
                Chọn một tiết khác trong tuần của lớp {targetClass?.class_code} để đổi chỗ cho nhau:
              </p>
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {classOtherEntries.map((e) => {
                  const sub = subjects.find((s) => s.id === e.subject_id);
                  const tch = teachers.find((t) => t.id === e.teacher_id);
                  const isSelected = swapTargetEntryId === e.id;

                  return (
                    <div
                      key={e.id}
                      onClick={() => setSwapTargetEntryId(e.id)}
                      className={`p-2.5 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-purple-50 border-purple-400 ring-2 ring-purple-300'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <p className="font-extrabold text-slate-900">
                          {sub?.subject_name} ({DAY_NAMES[e.day_of_week]} - {e.session === 'MORNING' ? 'Sáng' : 'Chiều'} Tiết {e.period})
                        </p>
                        <p className="text-[11px] text-slate-500">GV: {tch?.full_name}</p>
                      </div>

                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          setSwapTargetEntryId(e.id);
                          handleSwapEntries();
                        }}
                        className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg text-xs cursor-pointer shadow-2xs"
                      >
                        Đổi chỗ ngay
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {currentEntry && (
              <>
                <button
                  type="button"
                  onClick={handleDeleteEntry}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-xl transition-colors cursor-pointer"
                  title="Xóa tiết học này khỏi TKB"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa Tiết</span>
                </button>

                <button
                  type="button"
                  onClick={handleToggleLock}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer"
                  title="Khóa/Mở khóa tiết học"
                >
                  {currentEntry.locked ? <Unlock className="w-3.5 h-3.5 text-amber-600" /> : <Lock className="w-3.5 h-3.5 text-slate-600" />}
                  <span>{currentEntry.locked ? 'Mở Khóa' : 'Khóa Vị Trí'}</span>
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-xl"
            >
              Đóng
            </button>

            {activeTab === 'EDIT' && (
              <button
                type="button"
                onClick={handleSaveEdit}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-black text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md transition-all hover:scale-105 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>Lưu Thay Đổi</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
