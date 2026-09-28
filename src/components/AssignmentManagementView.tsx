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
    const firstClassId = classes[0]?.id || '';
    const firstSubjectId = subjects[0]?.id || '';
    setClassId(firstClassId);
    setTeacherId(teachers[0]?.id || '');
    setSubjectId(firstSubjectId);

    const cls = classes[0];
    const sub = subjects[0];
    if (cls && sub && sub.periods_per_grade) {
      setPeriodsPerWeek(sub.periods_per_grade[cls.grade] ?? 4);
    } else {
      setPeriodsPerWeek(4);
    }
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

  // Quick statistics
  const totalPeriods = useMemo(() => {
    return assignments.reduce((sum, a) => sum + (a.periods_per_week || 0), 0);
  }, [assignments]);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-5 shadow-sm border border-indigo-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-blue-500/20 flex items-center justify-center border border-blue-400/30 shrink-0">
              <FileCheck2 className="w-6 h-6 text-blue-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-400/20 text-blue-300 border border-blue-300/30">
                  Phân công chuyên môn (PCCM)
                </span>
                <h2 className="text-lg font-black tracking-tight">
                  QUẢN LÝ PHÂN CÔNG CHUYÊN MÔN & TẠO MẪU TỰ ĐỘNG
                </h2>
              </div>
              <p className="text-xs text-blue-100/90 mt-1 leading-relaxed">
                Gán giáo viên giảng dạy môn học cho từng lớp theo chuẩn GDPT 2018 • Hỗ trợ <strong>tạo mẫu phân công tự động</strong>, tải <strong>File mẫu Excel chuẩn</strong> (kèm sheet tra cứu mã), và đồng bộ định mức tiết PPCT.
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
              title="Tải file Excel mẫu phân công chuyên môn với các sheet tra cứu mã lớp, mã GV, mã môn"
            >
              <Download className="w-4 h-4 text-emerald-700" />
              <span>Tải File Mẫu Excel</span>
            </button>

            <button
              onClick={handleSyncPPCT}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-100 bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl transition-colors cursor-pointer"
              title="Tự động cập nhật số tiết theo ma trận PPCT từng khối"
            >
              <Zap className="w-3.5 h-3.5" />
              <span>Đồng bộ PPCT Khối</span>
            </button>

            <button
              onClick={() => onOpenImport('ASSIGNMENTS')}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-200 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-xl transition-colors cursor-pointer"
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
                    {t.full_name} ({t.teacher_code})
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

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px]">
              <tr>
                <th className="p-3.5 w-10 text-center">
                  <button
                    type="button"
                    onClick={handleToggleSelectAll}
                    className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                    title={isAllSelected ? 'Bỏ chọn tất cả' : 'Chọn tất cả'}
                  >
                    {isAllSelected ? (
                      <CheckSquare className="w-4 h-4 text-blue-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </th>
                <th className="p-3.5">Lớp Học</th>
                <th className="p-3.5">Môn Học</th>
                <th className="p-3.5 text-center">Buổi Học</th>
                <th className="p-3.5">Giáo Viên Phụ Trách</th>
                <th className="p-3.5">Tổ Chuyên Môn</th>
                <th className="p-3.5 text-center">Số Tiết / Tuần</th>
                <th className="p-3.5">Ghi Chú</th>
                <th className="p-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filteredAssignments.map((a) => {
                const cls = classes.find((c) => c.id === a.class_id);
                const tch = teachers.find((t) => t.id === a.teacher_id);
                const sub = subjects.find((s) => s.id === a.subject_id);
                const isSelected = selectedAsgIds.includes(a.id);

                return (
                  <tr
                    key={a.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleAssignment(a.id)}
                        className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="p-3.5 font-bold text-blue-600 text-sm">{cls?.class_code}</td>
                    <td className="p-3.5 font-bold text-slate-900">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: sub?.color || '#3B82F6' }}
                        />
                        <span>
                          {sub?.subject_name} ({sub?.subject_code})
                        </span>
                      </span>
                    </td>
                    <td className="p-3.5 text-center">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          sub?.allowed_session === 'MORNING'
                            ? 'bg-amber-100 text-amber-800'
                            : sub?.allowed_session === 'AFTERNOON'
                            ? 'bg-purple-100 text-purple-800'
                            : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {sub?.allowed_session === 'MORNING'
                          ? '☀️ Sáng'
                          : sub?.allowed_session === 'AFTERNOON'
                          ? '🌙 Chiều'
                          : '🔄 Cả 2'}
                      </span>
                    </td>
                    <td className="p-3.5 font-semibold text-slate-800">{tch?.full_name}</td>
                    <td className="p-3.5 text-slate-500">{tch?.department}</td>
                    <td className="p-3.5 text-center">
                      <span className="px-2.5 py-0.5 rounded-full text-xs font-black bg-blue-100 text-blue-800">
                        {a.periods_per_week} tiết/tuần
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-500">{a.notes || '-'}</td>
                    <td className="p-3.5 text-right space-x-1">
                      <button
                        onClick={() => openEditModal(a)}
                        className="p-1 text-slate-600 hover:text-blue-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Chỉnh sửa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openSingleDeleteDialog(a)}
                        className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Xóa phân công"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredAssignments.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-500">
                    Chưa có phân công chuyên môn nào phù hợp với bộ lọc tìm kiếm. Bạn có thể bấm <strong>"⚡ Tạo Mẫu PCCM Tự Động"</strong> để hệ thống tự động gán mẫu hoàn chỉnh.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* MODAL: KHỞI TẠO MẪU PHÂN CÔNG CHUYÊN MÔN TỰ ĐỘNG */}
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

      {/* Modal Add / Edit */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in">
            <h3 className="text-base font-bold text-slate-900 mb-4">
              {editingAsg ? 'CẬP NHẬT PHÂN CÔNG CHUYÊN MÔN' : 'THÊM PHÂN CÔNG MỚI'}
            </h3>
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
