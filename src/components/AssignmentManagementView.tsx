import React, { useState, useEffect, useMemo } from 'react';
import {
  FileCheck2,
  Plus,
  Edit2,
  Trash2,
  Search,
  Upload,
  Filter,
  Zap,
  CheckCircle2,
  Download,
  CheckSquare,
  Square,
  AlertTriangle,
  Sparkles,
  BookOpen,
  Users,
  GraduationCap,
  Layers,
  RotateCcw,
  Check,
  X,
} from 'lucide-react';
import { TeachingAssignment, TeachingRequirement, WeekPattern, ClassItem, Teacher, Subject } from '../types';
import { StorageService } from '../db/storage';
import { ExcelImportService } from '../engine/ExcelImportService';

interface AssignmentManagementViewProps {
  storage: StorageService;
  onOpenImport: (type: 'ASSIGNMENTS') => void;
}

export const AssignmentManagementView: React.FC<AssignmentManagementViewProps> = ({
  storage,
  onOpenImport,
}) => {
  // Reactive states synced with storage
  const [db, setDb] = useState(() => storage.getDB());
  const [assignments, setAssignments] = useState<TeachingAssignment[]>(() => storage.getTeachingAssignments());
  const [classes, setClasses] = useState<ClassItem[]>(() => storage.getClasses());
  const [teachers, setTeachers] = useState<Teacher[]>(() => storage.getTeachers());
  const [subjects, setSubjects] = useState<Subject[]>(() => storage.getSubjects());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setDb({ ...storage.getDB() });
      setAssignments([...storage.getTeachingAssignments()]);
      setClasses([...storage.getClasses()]);
      setTeachers([...storage.getTeachers()]);
      setSubjects([...storage.getSubjects()]);
    });
    return () => unsub();
  }, [storage]);

  const [selectedClassFilter, setSelectedClassFilter] = useState('');
  const [selectedTeacherFilter, setSelectedTeacherFilter] = useState('');
  const [selectedSubjectFilter, setSelectedSubjectFilter] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [editingAsg, setEditingAsg] = useState<TeachingAssignment | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGenerateModalOpen, setIsGenerateModalOpen] = useState(false);
  const [generateOverwrite, setGenerateOverwrite] = useState(false);
  const [selectedAsgIds, setSelectedAsgIds] = useState<string[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // In-App Confirm Delete Modal state (Reliable inside iFrame)
  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean;
    ids: string[];
    descriptions: string[];
    isBulk: boolean;
  } | null>(null);

  // Form states
  const [classId, setClassId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [periodsPerWeek, setPeriodsPerWeek] = useState<number>(4);
  const [notes, setNotes] = useState('');
  const [bulkTeacherId, setBulkTeacherId] = useState('');
  const [bulkSelectedSubjects, setBulkSelectedSubjects] = useState<Set<string>>(new Set());
  const [bulkPeriods, setBulkPeriods] = useState<Record<string, number>>({});
  const [bulkClassSearch, setBulkClassSearch] = useState('');
  const [bulkGradeFilter, setBulkGradeFilter] = useState('ALL');
  const [bulkSubjectSearch, setBulkSubjectSearch] = useState('');
  const [quickAddClassId, setQuickAddClassId] = useState('');
  const [quickAddSubjectId, setQuickAddSubjectId] = useState('');
  const [quickAddPeriods, setQuickAddPeriods] = useState(1);
  const [periodDrafts, setPeriodDrafts] = useState<Record<string, string>>({});

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const filteredAssignments = useMemo(() => {
    return assignments.filter((a) => {
      if (selectedClassFilter && a.class_id !== selectedClassFilter) return false;
      if (selectedTeacherFilter && a.teacher_id !== selectedTeacherFilter) return false;
      if (selectedSubjectFilter && a.subject_id !== selectedSubjectFilter) return false;

      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const cls = classes.find((c) => c.id === a.class_id);
        const tch = teachers.find((t) => t.id === a.teacher_id);
        const sub = subjects.find((s) => s.id === a.subject_id);

        const match =
          (cls?.class_code || '').toLowerCase().includes(term) ||
          (cls?.class_name || '').toLowerCase().includes(term) ||
          (tch?.full_name || '').toLowerCase().includes(term) ||
          (tch?.teacher_code || '').toLowerCase().includes(term) ||
          (sub?.subject_name || '').toLowerCase().includes(term) ||
          (sub?.subject_code || '').toLowerCase().includes(term);

        if (!match) return false;
      }

      return true;
    });
  }, [assignments, classes, teachers, subjects, selectedClassFilter, selectedTeacherFilter, selectedSubjectFilter, searchTerm]);

  const matrixClasses = useMemo(() => classes.filter((cls) => cls.active &&
    (!selectedClassFilter || cls.id === selectedClassFilter) &&
    (!selectedTeacherFilter || filteredAssignments.some((a) => a.class_id === cls.id)) &&
    (!searchTerm.trim() || `${cls.class_code} ${cls.class_name}`.toLowerCase().includes(searchTerm.trim().toLowerCase()) || filteredAssignments.some((a) => a.class_id === cls.id))),
  [classes, selectedClassFilter, selectedTeacherFilter, searchTerm, filteredAssignments]);
  const matrixSubjects = useMemo(() => subjects.filter((subject) => subject.active &&
    (!selectedSubjectFilter || subject.id === selectedSubjectFilter) &&
    (!selectedTeacherFilter || filteredAssignments.some((a) => a.subject_id === subject.id)) &&
    (!searchTerm.trim() || `${subject.subject_name} ${subject.subject_code}`.toLowerCase().includes(searchTerm.trim().toLowerCase()) || filteredAssignments.some((a) => a.subject_id === subject.id))),
  [subjects, selectedSubjectFilter, selectedTeacherFilter, searchTerm, filteredAssignments]);

  // Bulk selection logic
  const isAllSelected =
    filteredAssignments.length > 0 &&
    filteredAssignments.every((a) => selectedAsgIds.includes(a.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(filteredAssignments.map((a) => a.id));
      setSelectedAsgIds(selectedAsgIds.filter((id) => !visibleIds.has(id)));
    } else {
      const newIds = new Set([...selectedAsgIds, ...filteredAssignments.map((a) => a.id)]);
      setSelectedAsgIds(Array.from(newIds));
    }
  };

  const handleToggleAssignment = (id: string) => {
    if (selectedAsgIds.includes(id)) {
      setSelectedAsgIds(selectedAsgIds.filter((item) => item !== id));
    } else {
      setSelectedAsgIds([...selectedAsgIds, id]);
    }
  };

  // Open In-App Confirmation dialog for bulk delete
  const openBulkDeleteDialog = () => {
    if (selectedAsgIds.length === 0) return;
    const descriptions = assignments
      .filter((a) => selectedAsgIds.includes(a.id))
      .map((a) => {
        const cls = classes.find((c) => c.id === a.class_id);
        const sub = subjects.find((s) => s.id === a.subject_id);
        const tch = teachers.find((t) => t.id === a.teacher_id);
        return `${cls?.class_code || 'Lớp'} - ${sub?.subject_name || 'Môn'} (${tch?.full_name || 'GV'})`;
      });

    setDeleteDialog({
      isOpen: true,
      ids: selectedAsgIds,
      descriptions,
      isBulk: true,
    });
  };

  // Open In-App Confirmation dialog for single delete
  const openSingleDeleteDialog = (a: TeachingAssignment) => {
    const cls = classes.find((c) => c.id === a.class_id);
    const sub = subjects.find((s) => s.id === a.subject_id);
    const tch = teachers.find((t) => t.id === a.teacher_id);

    setDeleteDialog({
      isOpen: true,
      ids: [a.id],
      descriptions: [`${cls?.class_code || 'Lớp'} - ${sub?.subject_name || 'Môn'} (${tch?.full_name || 'GV'})`],
      isBulk: false,
    });
  };

  // Confirm delete and immediately sync
  const handleConfirmDelete = () => {
    if (!deleteDialog || deleteDialog.ids.length === 0) return;

    const idsToDelete = deleteDialog.ids;
    const count = idsToDelete.length;

    // Call storage deletion
    storage.deleteMultipleAssignments(idsToDelete);

    // Update local state
    const remaining = storage.getTeachingAssignments();
    setAssignments([...remaining]);
    setSelectedAsgIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
    setDeleteDialog(null);

    showToast(`Đã xóa thành công ${count} phân công chuyên môn!`);
  };

  // Auto-generate sample teaching assignments
  const handleGenerateSampleAssignments = () => {
    const result = storage.generateSampleAssignments(generateOverwrite);
    const updated = storage.getTeachingAssignments();
    setAssignments([...updated]);
    setIsGenerateModalOpen(false);

    if (result.createdCount > 0) {
      showToast(`⚡ Đã tạo thành công ${result.createdCount} phân công chuyên môn chuẩn GDPT 2018 cho tất cả các lớp!`);
    } else {
      showToast('Tất cả các lớp đã có đầy đủ phân công chuyên môn!');
    }
  };

  const handleSyncPPCT = () => {
    const res = storage.applyPPCTToAssignments();
    setAssignments([...storage.getTeachingAssignments()]);
    showToast(`✅ Đã đồng bộ thành công định mức tiết theo PPCT cho tất cả các lớp (${res.updatedCount} phân công cập nhật).`);
  };

  const handleSubjectChangeInModal = (newSubId: string) => {
    setSubjectId(newSubId);
    const cls = classes.find((c) => c.id === classId);
    const sub = subjects.find((s) => s.id === newSubId);
    if (cls && sub && sub.periods_per_grade) {
      const g = cls.grade;
      const p = sub.periods_per_grade[g] ?? sub.default_periods_per_week ?? 4;
      setPeriodsPerWeek(p);
    }
  };

  const handleClassChangeInModal = (newClassId: string) => {
    setClassId(newClassId);
    const cls = classes.find((c) => c.id === newClassId);
    const sub = subjects.find((s) => s.id === subjectId);
    if (cls && sub && sub.periods_per_grade) {
      const g = cls.grade;
      const p = sub.periods_per_grade[g] ?? sub.default_periods_per_week ?? 4;
      setPeriodsPerWeek(p);
    }
  };

  const openAddModal = () => {
    setEditingAsg(null);
    const initialTeacherId = teachers.find((teacher) => teacher.active)?.id || '';
    const existingKeys = assignments.filter((assignment) => assignment.teacher_id === initialTeacherId).map((assignment) => bulkKey(assignment.class_id, assignment.subject_id));
    setBulkTeacherId(initialTeacherId);
    setBulkSelectedSubjects(new Set(existingKeys));
    setBulkPeriods(Object.fromEntries(assignments.filter((assignment) => assignment.teacher_id === initialTeacherId).map((assignment) => [bulkKey(assignment.class_id, assignment.subject_id), assignment.periods_per_week])));
    setBulkClassSearch('');
    setBulkGradeFilter('ALL');
    setBulkSubjectSearch('');
    setNotes('');
    setIsModalOpen(true);
  };

  const openEditModal = (a: TeachingAssignment) => {
    setEditingAsg(a);
    setClassId(a.class_id);
    setTeacherId(a.teacher_id);
    setSubjectId(a.subject_id);
    setPeriodsPerWeek(a.periods_per_week);
    setNotes(a.notes || '');
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!classId || !teacherId || !subjectId || periodsPerWeek <= 0) return;

    const sub = subjects.find((s) => s.id === subjectId);
    const asgItem: TeachingAssignment = {
      id: editingAsg ? editingAsg.id : `asg-${classId}-${subjectId}-${Date.now()}`,
      class_id: classId,
      teacher_id: teacherId,
      subject_id: subjectId,
      periods_per_week: periodsPerWeek,
      notes: notes || undefined,
      active: true,
    };

    storage.saveAssignment(asgItem, {
      periods_per_cycle: periodsPerWeek,
      allowed_session: sub?.allowed_session || 'MORNING',
      preferred_session: sub?.preferred_session || 'MORNING',
    });

    setAssignments([...storage.getTeachingAssignments()]);
    setIsModalOpen(false);
    showToast(editingAsg ? 'Đã cập nhật phân công chuyên môn!' : 'Đã thêm phân công chuyên môn mới!');
  };

  const bulkKey = (classKey: string, subjectKey: string) => `${classKey}::${subjectKey}`;

  const getDefaultPeriods = (classKey: string, subjectKey: string) => {
    const cls = classes.find((item) => item.id === classKey);
    const sub = subjects.find((item) => item.id === subjectKey);
    if (!cls || !sub) return 1;
    return sub.periods_per_grade?.[cls.grade] ?? sub.default_periods_per_week ?? 4;
  };

  const toggleBulkSubject = (classKey: string, subjectKey: string) => {
    const key = bulkKey(classKey, subjectKey);
    setBulkSelectedSubjects((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
    setBulkPeriods((current) => ({
      ...current,
      [key]: current[key] ?? getDefaultPeriods(classKey, subjectKey),
    }));
  };

  const handleSaveBulkAssignments = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bulkTeacherId || bulkSelectedSubjects.size === 0) return;

    const selected = Array.from(bulkSelectedSubjects);
    const deselectedAssignments = assignments.filter((assignment) =>
      assignment.teacher_id === bulkTeacherId && !bulkSelectedSubjects.has(bulkKey(assignment.class_id, assignment.subject_id))
    );
    if (deselectedAssignments.length) {
      storage.deleteMultipleAssignments(deselectedAssignments.map((assignment) => assignment.id));
    }
    for (const key of selected) {
      const [selectedClassId, selectedSubjectId] = key.split('::');
      const cls = classes.find((item) => item.id === selectedClassId);
      const sub = subjects.find((item) => item.id === selectedSubjectId);
      if (!cls || !sub) continue;

      const existing = assignments.find((item) => item.class_id === cls.id && item.subject_id === sub.id);
      const periods = Math.max(1, Number(bulkPeriods[key] ?? getDefaultPeriods(cls.id, sub.id)) || 1);
      storage.saveAssignment({
        id: existing?.id ?? `asg-${cls.id}-${sub.subject_code.toLowerCase()}`,
        class_id: cls.id,
        teacher_id: bulkTeacherId,
        subject_id: sub.id,
        periods_per_week: periods,
        notes: notes || undefined,
        active: true,
      }, {
        periods_per_cycle: periods,
        allowed_session: sub.allowed_session,
        preferred_session: sub.preferred_session,
      });
    }

    await storage.waitForPendingWrites();
    const persistenceError = storage.getPersistenceError();
    if (persistenceError) {
      showToast(`Chưa đồng bộ được PCCM: ${persistenceError}`);
      return;
    }

    setAssignments([...storage.getTeachingAssignments()]);
    setIsModalOpen(false);
    showToast(`Đã lưu ${selected.length} môn phân công cho giáo viên.`);
  };

  // Quick statistics
  const totalPeriods = useMemo(() => {
    return assignments.reduce((sum, a) => sum + (a.periods_per_week || 0), 0);
  }, [assignments]);

  const selectedTeacher = teachers.find((teacher) => teacher.id === selectedTeacherFilter);
  const selectedTeacherAssignments = useMemo(
    () => assignments.filter((assignment) => assignment.teacher_id === selectedTeacherFilter),
    [assignments, selectedTeacherFilter]
  );
  const selectedTeacherPeriods = selectedTeacherAssignments.reduce(
    (sum, assignment) => sum + (assignment.periods_per_week || 0),
    0
  );

  const handleQuickAssignmentUpdate = (assignment: TeachingAssignment, changes: Partial<TeachingAssignment>) => {
    const updated = { ...assignment, ...changes };
    const requirement = storage.getTeachingRequirements().find((item) => item.assignment_id === assignment.id);
    const subject = subjects.find((item) => item.id === updated.subject_id);
    const subjectChanged = changes.subject_id !== undefined;
    storage.saveAssignment(updated, {
      ...(requirement || {}),
      periods_per_cycle: updated.periods_per_week,
      allowed_session: subjectChanged ? subject?.allowed_session || 'MORNING' : requirement?.allowed_session || subject?.allowed_session || 'MORNING',
      preferred_session: subjectChanged ? subject?.preferred_session || 'NONE' : requirement?.preferred_session || subject?.preferred_session || 'NONE',
    });
    setAssignments([...storage.getTeachingAssignments()]);
  };

  const handleQuickAddAssignment = () => {
    if (!selectedTeacherFilter || !quickAddClassId || !quickAddSubjectId || quickAddPeriods < 1) return;
    const duplicate = selectedTeacherAssignments.some(
      (assignment) => assignment.class_id === quickAddClassId && assignment.subject_id === quickAddSubjectId
    );
    if (duplicate) {
      showToast('Giáo viên đã được phân công môn này cho lớp đã chọn.');
      return;
    }
    const subject = subjects.find((item) => item.id === quickAddSubjectId);
    const id = `asg-${quickAddClassId}-${quickAddSubjectId}-${Date.now()}`;
    storage.saveAssignment({
      id,
      class_id: quickAddClassId,
      teacher_id: selectedTeacherFilter,
      subject_id: quickAddSubjectId,
      periods_per_week: quickAddPeriods,
      active: true,
    }, {
      periods_per_cycle: quickAddPeriods,
      allowed_session: subject?.allowed_session || 'MORNING',
      preferred_session: subject?.preferred_session || 'NONE',
    });
    setAssignments([...storage.getTeachingAssignments()]);
    showToast('Đã thêm phân công cho giáo viên.');
  };

  return (
    <div className="space-y-6">
      <div className={isModalOpen && !editingAsg ? 'hidden' : 'space-y-6'}>
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-50 via-sky-50 to-indigo-50 text-slate-800 rounded-2xl p-5 shadow-sm border border-blue-100">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-blue-100 flex items-center justify-center border border-blue-200 shrink-0">
              <FileCheck2 className="w-6 h-6 text-blue-700" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-white/80 text-blue-700 border border-blue-200">
                  Phân công chuyên môn (PCCM)
                </span>
                <h2 className="text-lg font-black tracking-tight">
                  QUẢN LÝ PHÂN CÔNG CHUYÊN MÔN & TẠO MẪU TỰ ĐỘNG
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                Gán giáo viên giảng dạy môn học cho từng lớp theo chuẩn GDPT 2018 • Mẫu Excel mới bố trí <strong>thứ/tiết theo hàng, lớp theo cột</strong>.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Tự động tạo mẫu phân công chuyên môn */}
            <button
              onClick={() => {
                setGenerateOverwrite(false);
                setIsGenerateModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-gradient-to-r from-amber-300 to-yellow-400 hover:from-amber-400 hover:to-yellow-500 rounded-xl shadow-md shadow-amber-300/20 transition-all cursor-pointer"
              title="Tự động gán giáo viên theo chuyên môn và số tiết chuẩn PPCT cho tất cả các lớp"
            >
              <Sparkles className="w-4 h-4 text-amber-950 fill-amber-950" />
              <span>⚡ Tạo Mẫu PCCM Tự Động</span>
            </button>

            {/* Tải file Excel Mẫu Phân Công Chuyên Môn */}
            <button
              onClick={() => ExcelImportService.downloadAssignmentTemplate(storage)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-emerald-800 bg-emerald-100 hover:bg-emerald-200 border border-emerald-300 rounded-xl transition-colors cursor-pointer shadow-xs"
              title="Tải mẫu PCCM ma trận: hàng là thứ/tiết, cột là lớp; kèm các sheet tra cứu mã"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              <span>Tải Mẫu Ma Trận (Thứ × Lớp)</span>
            </button>

            <button
              onClick={handleSyncPPCT}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-white/80 hover:bg-white border border-indigo-200 rounded-xl transition-colors cursor-pointer"
              title="Tự động cập nhật số tiết theo ma trận PPCT từng khối"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Đồng bộ PPCT Khối</span>
            </button>

            <button
              onClick={() => onOpenImport('ASSIGNMENTS')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white/80 hover:bg-white border border-slate-200 rounded-xl transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Import Excel</span>
            </button>

            <button
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-md shadow-blue-600/20 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Thêm Phân Công</span>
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

      {/* Summary Stats Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Tổng số phân công
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-slate-900">{assignments.length}</span>
            <span className="text-xs text-slate-500">lượt gán</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Tổng số tiết / tuần
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-blue-700">{totalPeriods}</span>
            <span className="text-xs text-slate-500">tiết toàn trường</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Số lớp học đã gán
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-emerald-700">
              {new Set(assignments.map((a) => a.class_id)).size} / {classes.length}
            </span>
            <span className="text-xs text-slate-500">lớp</span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs">
          <span className="text-[11px] font-bold text-slate-500 uppercase tracking-wider block">
            Số giáo viên tham gia
          </span>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl font-black text-indigo-700">
              {new Set(assignments.map((a) => a.teacher_id)).size} / {teachers.length}
            </span>
            <span className="text-xs text-slate-500">giáo viên</span>
          </div>
        </div>
      </div>

      {/* BULK ACTION BAR */}
      {selectedAsgIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-5 h-5 text-amber-700" />
            <span className="font-bold text-xs">
              Đã chọn <strong>{selectedAsgIds.length}</strong> phân công chuyên môn
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedAsgIds([])}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
            >
              Bỏ chọn tất cả
            </button>
            <button
              onClick={openBulkDeleteDialog}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa {selectedAsgIds.length} phân công đã chọn (Đồng bộ ngay)</span>
            </button>
          </div>
        </div>
      )}

      {/* Filter and Table Card */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-56">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Tìm kiếm lớp, môn, GV..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Lớp:</span>
              <select
                value={selectedClassFilter}
                onChange={(e) => setSelectedClassFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">Tất cả các lớp</option>
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.class_code} ({c.class_name})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Môn học:</span>
              <select
                value={selectedSubjectFilter}
                onChange={(e) => setSelectedSubjectFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">Tất cả môn học</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.subject_name} ({s.subject_code})
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-600">Giáo viên:</span>
              <select
                value={selectedTeacherFilter}
                onChange={(e) => setSelectedTeacherFilter(e.target.value)}
                className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                <option value="">Tất cả giáo viên</option>
                {teachers.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.full_name} ({t.teacher_code}) · {assignments.filter((a) => a.teacher_id === t.id).reduce((sum, a) => sum + (a.periods_per_week || 0), 0)} tiết/tuần
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Hiển thị {filteredAssignments.length} phân công</span>
            {selectedAsgIds.length > 0 && (
              <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                Đã chọn: {selectedAsgIds.length}
              </span>
            )}
          </div>
        </div>

        {(!selectedTeacherFilter || selectedTeacher) && (
          <section className="border-b border-blue-100 bg-blue-50/60 p-4" aria-label="Phân công của giáo viên được chọn">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-sm text-slate-900">Danh sách giáo viên được phân công</h3>
                <p className="text-xs text-slate-600">{selectedTeacher ? `${selectedTeacher.teacher_code}${selectedTeacher.department ? ` · ${selectedTeacher.department}` : ''}` : 'Tổng hợp phân công theo giáo viên'}</p>
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
              <table className="w-full min-w-[620px] text-left text-xs">
                <thead className="bg-slate-100 text-slate-600"><tr>
                  <th className="w-14 p-2.5 text-center">STT</th><th className="min-w-48 p-2.5">Họ tên</th><th className="p-2.5">Môn dạy</th><th className="w-32 p-2.5 text-right">Tổng tiết</th>
                </tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {teachers.filter((teacher) => !selectedTeacherFilter || teacher.id === selectedTeacherFilter).map((teacher, index) => {
                    const teacherAssignments = assignments.filter((assignment) => assignment.teacher_id === teacher.id);
                    if (!teacherAssignments.length) return null;
                    const subjectIds = Array.from(new Set(teacherAssignments.map((assignment) => assignment.subject_id)));
                    const subjectSummary = subjectIds.map((subjectId) => {
                      const subject = subjects.find((item) => item.id === subjectId);
                      const classCodes = teacherAssignments.filter((assignment) => assignment.subject_id === subjectId).map((assignment) => classes.find((item) => item.id === assignment.class_id)?.class_code).filter(Boolean);
                      return `${subject?.subject_name || 'Môn'}: ${classCodes.join(', ')}`;
                    }).join(' · ');
                    const periodTotal = teacherAssignments.reduce((total, assignment) => total + (assignment.periods_per_week || 0), 0);
                    return <tr key={teacher.id}><td className="p-2.5 text-center">{index + 1}</td><td className="p-2.5 font-semibold">{teacher.full_name}</td><td className="p-2.5">{subjectSummary}</td><td className="p-2.5 text-right font-bold text-blue-700">{periodTotal}</td></tr>;
                  })}
                  {assignments.filter((assignment) => !selectedTeacherFilter || assignment.teacher_id === selectedTeacherFilter).length === 0 && <tr><td colSpan={4} className="p-4 text-center text-slate-500">Chưa có phân công nào.</td></tr>}
                </tbody>
              </table>
            </div>

            <div className="hidden">
              <label className="min-w-40 flex-1 text-[11px] font-semibold text-slate-600">Thêm lớp<select value={quickAddClassId} onChange={(event) => { const nextClass = event.target.value; setQuickAddClassId(nextClass); setQuickAddPeriods(getDefaultPeriods(nextClass, quickAddSubjectId || subjects[0]?.id || '')); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs">
                <option value="">Chọn lớp</option>{classes.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.class_code} · Khối {item.grade}</option>)}
              </select></label>
              <label className="min-w-44 flex-1 text-[11px] font-semibold text-slate-600">Môn học<select value={quickAddSubjectId} onChange={(event) => { setQuickAddSubjectId(event.target.value); setQuickAddPeriods(getDefaultPeriods(quickAddClassId || classes.find((item) => item.active)?.id || '', event.target.value)); }} className="mt-1 w-full rounded-md border border-slate-300 bg-white px-2 py-2 text-xs">
                <option value="">Chọn môn</option>{subjects.filter((item) => item.active).map((item) => <option key={item.id} value={item.id}>{item.subject_name} ({item.subject_code})</option>)}
              </select></label>
              <label className="w-28 text-[11px] font-semibold text-slate-600">Tiết/tuần<input type="number" min={1} max={10} value={quickAddPeriods} onChange={(event) => setQuickAddPeriods(Number(event.target.value))} className="mt-1 w-full rounded-md border border-slate-300 px-2 py-2 text-xs font-bold text-blue-700"/></label>
              <button type="button" onClick={handleQuickAddAssignment} disabled={!quickAddClassId || !quickAddSubjectId || quickAddPeriods < 1} className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-40"><Plus className="h-4 w-4"/>Thêm phân công</button>
            </div>
          </section>
        )}

        <div className="overflow-x-auto">
          <table className="w-full min-w-max border-collapse text-xs text-left">
            <thead className="sticky top-0 z-20 bg-slate-100 text-slate-700 uppercase text-[11px]"><tr>
              <th className="sticky left-0 z-30 min-w-52 border-b border-r bg-slate-100 p-4"><div className="flex items-center gap-2"><button type="button" onClick={handleToggleSelectAll} className="p-1 rounded hover:bg-slate-200">{isAllSelected ? <CheckSquare className="h-4 w-4 text-blue-600" /> : <Square className="h-4 w-4 text-slate-400" />}</button><span>Lớp học</span></div></th>
              {matrixSubjects.map((subject) => <th key={subject.id} className="min-w-40 border-b border-r bg-slate-100 p-2.5 align-top"><b className="block text-xs text-blue-800 normal-case">{subject.subject_name}</b><span className="mt-0.5 block text-[10px] font-medium text-slate-500 normal-case">{subject.subject_code}</span></th>)}
            </tr></thead>
            <tbody className="divide-y divide-slate-200">
              {matrixClasses.map((cls) => <tr key={cls.id} className="hover:bg-slate-50/70">
                <th className="sticky left-0 z-10 min-w-44 border-r bg-white p-2.5 align-top"><b className="block text-xs text-slate-900 normal-case">{cls.class_code}</b><span className="mt-0.5 block text-[10px] font-medium text-slate-500 normal-case">{cls.class_name} · Khối {cls.grade}</span></th>
                {matrixSubjects.map((subject) => {
                  const cellAssignments = filteredAssignments.filter((a) => a.class_id === cls.id && a.subject_id === subject.id);
                  return <td key={subject.id} className="min-w-40 border-r p-1.5 align-top">{cellAssignments.length ? <div className="space-y-1.5">{cellAssignments.map((assignment) => {
                    const teacher = teachers.find((item) => item.id === assignment.teacher_id);
                    const isSelected = selectedAsgIds.includes(assignment.id);
                    return <div key={assignment.id} className={isSelected ? 'rounded-lg border border-blue-300 bg-blue-50 p-2' : 'rounded-lg border border-slate-200 bg-white p-2'}>
                      <div className="flex items-start gap-1.5"><button type="button" onClick={() => handleToggleAssignment(assignment.id)} className="mt-0.5 p-0.5 rounded">{isSelected ? <CheckSquare className="h-3.5 w-3.5 text-blue-600" /> : <Square className="h-3.5 w-3.5 text-slate-400" />}</button>
                        <div className="min-w-0 flex-1"><p className="font-bold text-xs text-slate-800 normal-case">{teacher?.full_name || 'Chưa rõ giáo viên'}</p><p className="truncate text-[10px] text-slate-500 normal-case">{teacher?.teacher_code}{teacher?.department ? ' · ' + teacher.department : ''}</p><span className="mt-1 inline-flex rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-black text-blue-800 normal-case">{assignment.periods_per_week} tiết/tuần</span>{assignment.notes && <p className="mt-1 text-[10px] text-slate-500 normal-case">{assignment.notes}</p>}</div>
                        <div className="flex flex-col gap-0.5"><button onClick={() => openEditModal(assignment)} className="rounded p-1 text-slate-500 hover:bg-blue-50 hover:text-blue-700" title="Chỉnh sửa"><Edit2 className="h-3.5 w-3.5" /></button><button onClick={() => openSingleDeleteDialog(assignment)} className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Xóa"><Trash2 className="h-3.5 w-3.5" /></button></div>
                      </div>
                    </div>;
                  })}</div> : <div className="flex min-h-20 items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 px-3 py-4 text-center text-[11px] text-slate-400">Chưa phân công</div>}</td>;
                })}
              </tr>)}
              {(matrixSubjects.length === 0 || matrixClasses.length === 0) && <tr><td colSpan={matrixSubjects.length + 1} className="p-10 text-center text-slate-500">Không có phân công phù hợp với bộ lọc.</td></tr>}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: KHỞI TẠO MẪU PHÂN CÔNG CHUYÊN MÔN TỰ ĐỘNG */}
      </div>
      {isGenerateModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-amber-600 mb-4">
              <div className="w-10 h-10 rounded-xl bg-amber-100 flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5 text-amber-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  KHỞI TẠO MẪU PHÂN CÔNG CHUYÊN MÔN TỰ ĐỘNG
                </h3>
                <p className="text-xs text-slate-500">
                  Chuẩn hóa theo Chương trình GDPT 2018 và tổ chuyên môn giáo viên
                </p>
              </div>
            </div>

            <div className="space-y-3.5 text-xs text-slate-700">
              <p className="leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                Hệ thống sẽ tự động quét danh sách <strong>{classes.length} lớp học</strong>, đối chiếu với ma trận định mức tiết <strong>PPCT từng khối (6, 7, 8, 9)</strong> của <strong>{subjects.length} môn học</strong>, và ghép giáo viên theo tổ bộ môn / môn chính một cách <strong>cân đối định mức tiết/tuần</strong>.
              </p>

              <div className="space-y-2 pt-1">
                <label className="block font-bold text-slate-800">Chọn chế độ khởi tạo:</label>
                <div className="space-y-2">
                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-slate-200 hover:bg-slate-50 cursor-pointer transition-colors">
                    <input
                      type="radio"
                      name="generate_mode"
                      checked={!generateOverwrite}
                      onChange={() => setGenerateOverwrite(false)}
                      className="mt-0.5 text-blue-600 focus:ring-blue-500"
                    />
                    <div>
                      <span className="font-bold text-slate-900 block">
                        Chỉ bổ sung các môn còn thiếu (Khuyên dùng)
                      </span>
                      <span className="text-[11px] text-slate-500">
                        Giữ nguyên các phân công đã có, chỉ tự động tạo phân công cho những môn và lớp chưa được gán giáo viên.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 p-3 rounded-xl border border-amber-300 bg-amber-50/50 hover:bg-amber-50 cursor-pointer transition-colors">
                    <input
                      type="radio"
                      name="generate_mode"
                      checked={generateOverwrite}
                      onChange={() => setGenerateOverwrite(true)}
                      className="mt-0.5 text-amber-600 focus:ring-amber-500"
                    />
                    <div>
                      <span className="font-bold text-amber-950 block">
                        Tạo lại toàn bộ mẫu mới từ đầu (Ghi đè tất cả)
                      </span>
                      <span className="text-[11px] text-amber-800">
                        Làm mới lại toàn bộ bảng phân công chuyên môn cho tất cả các lớp theo cấu trúc chuẩn sạch nhất.
                      </span>
                    </div>
                  </label>
                </div>
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsGenerateModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Hủy bỏ
                </button>
                <button
                  type="button"
                  onClick={handleGenerateSampleAssignments}
                  className="px-4 py-2 rounded-xl text-slate-950 bg-gradient-to-r from-amber-400 to-yellow-400 hover:from-amber-500 hover:to-yellow-500 text-xs font-bold shadow-md shadow-amber-400/20 cursor-pointer"
                >
                  ⚡ Xác Nhận Tạo Mẫu PCCM
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRMATION DELETE DIALOG */}
      {deleteDialog && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-red-600 mb-3">
              <div className="w-10 h-10 rounded-xl bg-red-100 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {deleteDialog.isBulk
                    ? `Xác nhận xóa ${deleteDialog.ids.length} phân công?`
                    : 'Xác nhận xóa phân công?'}
                </h3>
                <p className="text-xs text-slate-500">Thao tác này sẽ đồng bộ ngay dữ liệu liên quan</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700 max-h-36 overflow-y-auto mb-4">
              <p className="font-bold text-slate-800 mb-1">Danh sách phân công sẽ xóa:</p>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                {deleteDialog.descriptions.map((desc, idx) => (
                  <li key={idx}>{desc}</li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-slate-600 mb-4 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900 leading-relaxed">
              ⚠️ <strong>Cơ chế tự động đồng bộ:</strong> Toàn bộ yêu cầu xếp tiết tương ứng của các phân công này sẽ được tự động xóa bỏ.
            </p>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setDeleteDialog(null)}
                className="px-4 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 rounded-xl text-white bg-red-600 hover:bg-red-700 text-xs font-bold shadow-md shadow-red-600/20 cursor-pointer"
              >
                Xác nhận Xóa ngay
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add assignments by teacher and class-subject checklist */}
      {isModalOpen && !editingAsg && (
        <section className="w-full min-h-[calc(100vh-8rem)] rounded-2xl border border-slate-200 bg-slate-50 shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 bg-gradient-to-r from-blue-50 to-indigo-50 flex items-center justify-between gap-4">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-blue-700">Thiết lập phân công</p>
                <h3 className="mt-0.5 text-lg sm:text-xl font-black text-slate-900">Thêm phân công theo lớp và môn</h3>
                <p className="mt-1 text-sm text-slate-600">Chọn giáo viên, sau đó đánh dấu môn cho từng lớp trong bảng.</p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="shrink-0 inline-flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-100">
                <X className="w-4 h-4" /><span>Đóng</span>
              </button>
          </div>

            <form onSubmit={handleSaveBulkAssignments} className="flex flex-col">
              <div className="p-4 sm:p-6 border-b border-slate-200 bg-white grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-[minmax(300px,1.4fr)_minmax(160px,0.65fr)_minmax(200px,0.8fr)_minmax(240px,1fr)] gap-4 items-end">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Giáo viên phụ trách</label>
                  <select
                    value={bulkTeacherId}
                    onChange={(e) => {
                      const nextTeacherId = e.target.value;
                      const teacherAssignments = assignments.filter((assignment) => assignment.teacher_id === nextTeacherId);
                      setBulkTeacherId(nextTeacherId);
                      setBulkSelectedSubjects(new Set(teacherAssignments.map((assignment) => bulkKey(assignment.class_id, assignment.subject_id))));
                      setBulkPeriods(Object.fromEntries(teacherAssignments.map((assignment) => [bulkKey(assignment.class_id, assignment.subject_id), assignment.periods_per_week])));
                    }}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                  >
                    <option value="">Chọn giáo viên</option>
                    {teachers.filter((teacher) => teacher.active).map((teacher) => (
                      <option key={teacher.id} value={teacher.id}>{teacher.full_name} ({teacher.teacher_code}) · {teacher.department}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Khối</label>
                  <select value={bulkGradeFilter} onChange={(e) => setBulkGradeFilter(e.target.value)} className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm">
                    <option value="ALL">Tất cả khối</option>
                    {[6, 7, 8, 9].map((grade) => <option key={grade} value={String(grade)}>Khối {grade}</option>)}
                  </select>
                </div>
                <div className="lg:col-span-1">
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Tìm lớp</label>
                  <div className="relative">
                    <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
                    <input value={bulkClassSearch} onChange={(e) => setBulkClassSearch(e.target.value)} placeholder="Mã lớp..." className="w-full bg-white border border-slate-300 rounded-lg pl-8 pr-3 py-2 text-sm" />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5">Lọc môn</label>
                  <input value={bulkSubjectSearch} onChange={(e) => setBulkSubjectSearch(e.target.value)} placeholder="Tên hoặc mã môn..." className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>

              <div className="px-5 py-3 bg-blue-50 border-b border-blue-100 flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate-700">Đánh dấu môn để phân công cho giáo viên đã chọn. Có thể chỉnh số tiết/tuần tại từng ô.</span>
                <span className="font-bold text-blue-800">Đã chọn {bulkSelectedSubjects.size} phân công</span>
              </div>

              <div className="p-4 sm:p-6 bg-slate-50">
                {!bulkTeacherId ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">Chọn giáo viên để bắt đầu phân công.</div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                    <table className="w-full table-auto border-collapse text-xs text-left">
                      <thead className="bg-slate-100"><tr><th className="sticky left-0 z-10 w-9 border-b-2 border-r bg-slate-100 px-1.5 py-2 text-center">STT</th><th className="w-20 border-b-2 border-r bg-slate-100 px-2 py-2">Tên lớp</th>{subjects.filter((sub) => sub.active && `${sub.subject_name} ${sub.subject_code}`.toLowerCase().includes(bulkSubjectSearch.trim().toLowerCase())).map((sub) => <th key={sub.id} title={sub.subject_name} className="w-12 min-w-10 border-b-2 border-r px-1 py-2 text-center text-[10px] leading-tight"><span className="block break-words">{sub.subject_code || sub.subject_name}</span></th>)}</tr></thead>
                      <tbody>{classes.filter((cls) => cls.active && (bulkGradeFilter === 'ALL' || cls.grade === Number(bulkGradeFilter)) && `${cls.class_code} ${cls.class_name}`.toLowerCase().includes(bulkClassSearch.trim().toLowerCase())).map((cls, rowIndex) => <tr key={cls.id} className={`border-b-2 border-slate-200 ${rowIndex % 2 ? 'bg-slate-50' : 'bg-white'}`}><td className="sticky left-0 z-10 w-9 border-r border-slate-200 px-1.5 py-1.5 text-center text-[10px] text-slate-500">{rowIndex + 1}</td><th className="w-20 border-r border-slate-200 px-2 py-1.5 text-left font-bold whitespace-nowrap">{cls.class_code}</th>{subjects.filter((sub) => sub.active && `${sub.subject_name} ${sub.subject_code}`.toLowerCase().includes(bulkSubjectSearch.trim().toLowerCase())).map((sub) => { const key = bulkKey(cls.id, sub.id); const existing = assignments.find((item) => item.class_id === cls.id && item.subject_id === sub.id); const checked = bulkSelectedSubjects.has(key); return <td key={sub.id} className={`w-12 border-r border-slate-200 px-1 py-1 text-center ${checked ? 'bg-blue-50' : ''}`}><div className="flex items-center justify-center gap-1"><input type="checkbox" checked={checked} onChange={() => toggleBulkSubject(cls.id, sub.id)} aria-label={`Phân công ${sub.subject_name} cho lớp ${cls.class_code}`} className="h-4 w-4 accent-blue-600" />{checked && <input type="number" min={1} max={10} value={bulkPeriods[key] ?? existing?.periods_per_week ?? getDefaultPeriods(cls.id, sub.id)} onChange={(e) => setBulkPeriods((current) => ({ ...current, [key]: Number(e.target.value) || 1 }))} aria-label={`Tiết ${sub.subject_name} lớp ${cls.class_code}`} className="w-10 rounded border border-slate-300 px-0.5 py-1 text-center text-[10px]" />}</div></td>; })}</tr>)}</tbody>
                    </table>
                  </div>
                )}
              </div>

              <div className="p-4 sm:px-6 border-t border-slate-200 bg-white flex flex-col sm:flex-row sm:items-center gap-3">
                <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Ghi chú chung (không bắt buộc)" className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs" />
                <div className="flex items-center justify-end gap-2">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200">Hủy</button>
                  <button type="submit" disabled={!bulkTeacherId || bulkSelectedSubjects.size === 0} className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed">Lưu {bulkSelectedSubjects.size} phân công</button>
                </div>
              </div>
            </form>
        </section>
      )}

      {/* Edit one assignment */}
      {isModalOpen && editingAsg && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in">
            <h3 className="text-base font-bold text-slate-900 mb-4">CẬP NHẬT PHÂN CÔNG CHUYÊN MÔN</h3>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Chọn Lớp học:</label>
                <select
                  value={classId}
                  onChange={(e) => handleClassChangeInModal(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.class_code} - Khối {c.grade} ({c.class_name})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Chọn Môn học:</label>
                <select
                  value={subjectId}
                  onChange={(e) => handleSubjectChangeInModal(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} ({s.subject_code}) - {s.allowed_session === 'MORNING' ? '☀️ Buổi Sáng' : s.allowed_session === 'AFTERNOON' ? '🌙 Buổi Chiều' : '🔄 Cả ngày'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Chọn Giáo viên giảng dạy:</label>
                <select
                  value={teacherId}
                  onChange={(e) => setTeacherId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.teacher_code}) - Tổ {t.department}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Số tiết / tuần (Định mức PPCT):</label>
                <input
                  type="number"
                  min={1}
                  max={10}
                  value={periodsPerWeek}
                  onChange={(e) => setPeriodsPerWeek(parseInt(e.target.value) || 1)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-black text-blue-700"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú phân công:</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="VD: Dạy thực hành phòng máy, chuyên đề..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm cursor-pointer"
                >
                  Lưu Phân Công
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
