import React, { useState, useEffect, useMemo } from 'react';
import {
  BookOpen,
  Plus,
  Edit2,
  Trash2,
  Search,
  Upload,
  Layers,
  Sparkles,
  Sun,
  Moon,
  Repeat,
  Info,
  CheckCircle2,
  Table,
  Sliders,
  RotateCcw,
  Zap,
  Check,
  Award,
  Download,
  CheckSquare,
  Square,
  AlertTriangle,
  X,
} from 'lucide-react';
import { Subject, AllowedSession, PreferredSession, RoomType, ClassItem } from '../types';
import { StorageService } from '../db/storage';
import { ExcelImportService } from '../engine/ExcelImportService';

interface SubjectManagementViewProps {
  storage: StorageService;
  onOpenImport: (type: 'SUBJECTS') => void;
}

export const SubjectManagementView: React.FC<SubjectManagementViewProps> = ({ storage, onOpenImport }) => {
  // Reactive state synced with storage
  const [subjects, setSubjects] = useState<Subject[]>(() => storage.getSubjects());
  const [classes, setClasses] = useState<ClassItem[]>(() => storage.getClasses());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setSubjects([...storage.getSubjects()]);
      setClasses([...storage.getClasses()]);
    });
    return () => unsub();
  }, [storage]);

  const [activeTab, setActiveTab] = useState<'PPCT_MATRIX' | 'SUBJECT_LIST'>('PPCT_MATRIX');
  const [searchTerm, setSearchTerm] = useState('');
  const [sessionFilter, setSessionFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'BOTH'>('ALL');
  const [editingSub, setEditingSub] = useState<Subject | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [quickToast, setQuickToast] = useState<{ message: string; type?: 'success' | 'info' } | null>(null);

  // In-App Confirm Delete Modal state (Reliable inside iFrame)
  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean;
    ids: string[];
    names: string[];
    isBulk: boolean;
  } | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('Toán - Tin');
  const [allowedSession, setAllowedSession] = useState<AllowedSession>('MORNING');
  const [preferredSession, setPreferredSession] = useState<PreferredSession>('MORNING');
  const [allowDouble, setAllowDouble] = useState<boolean>(false);
  const [maxPerSession, setMaxPerSession] = useState<number>(2);
  const [requiresRoom, setRequiresRoom] = useState<boolean>(false);
  const [roomTypeRequired, setRoomTypeRequired] = useState<RoomType>('STANDARD');
  const [color, setColor] = useState('#2563EB');
  const [grade6Periods, setGrade6Periods] = useState<number>(4);
  const [grade7Periods, setGrade7Periods] = useState<number>(4);
  const [grade8Periods, setGrade8Periods] = useState<number>(4);
  const [grade9Periods, setGrade9Periods] = useState<number>(4);

  const GRADES = [6, 7, 8, 9];

  // Calculate live total periods for each grade
  const gradeTotals: Record<number, number> = { 6: 0, 7: 0, 8: 0, 9: 0 };
  subjects.forEach((sub) => {
    GRADES.forEach((g) => {
      const p = sub.periods_per_grade?.[g] ?? sub.default_periods_per_week ?? 2;
      gradeTotals[g] += p;
    });
  });

  const filteredSubjects = useMemo(() => {
    return subjects.filter((s) => {
      const matchSearch =
        s.subject_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.subject_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        s.department.toLowerCase().includes(searchTerm.toLowerCase());

      if (!matchSearch) return false;

      if (sessionFilter === 'MORNING') return s.allowed_session === 'MORNING';
      if (sessionFilter === 'AFTERNOON') return s.allowed_session === 'AFTERNOON';
      if (sessionFilter === 'BOTH') return s.allowed_session === 'BOTH';
      return true;
    });
  }, [subjects, searchTerm, sessionFilter]);

  const showNotification = (msg: string, type: 'success' | 'info' = 'success') => {
    setQuickToast({ message: msg, type });
    setTimeout(() => setQuickToast(null), 3500);
  };

  // Bulk selection logic
  const isAllSelected =
    filteredSubjects.length > 0 &&
    filteredSubjects.every((s) => selectedSubjectIds.includes(s.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(filteredSubjects.map((s) => s.id));
      setSelectedSubjectIds(selectedSubjectIds.filter((id) => !visibleIds.has(id)));
    } else {
      const newIds = new Set([...selectedSubjectIds, ...filteredSubjects.map((s) => s.id)]);
      setSelectedSubjectIds(Array.from(newIds));
    }
  };

  const handleToggleSubject = (id: string) => {
    if (selectedSubjectIds.includes(id)) {
      setSelectedSubjectIds(selectedSubjectIds.filter((item) => item !== id));
    } else {
      setSelectedSubjectIds([...selectedSubjectIds, id]);
    }
  };

  // Open In-App Confirmation dialog for bulk delete
  const openBulkDeleteDialog = () => {
    if (selectedSubjectIds.length === 0) return;
    const names = subjects
      .filter((s) => selectedSubjectIds.includes(s.id))
      .map((s) => `${s.subject_name} (${s.subject_code})`);

    setDeleteDialog({
      isOpen: true,
      ids: selectedSubjectIds,
      names,
      isBulk: true,
    });
  };

  // Open In-App Confirmation dialog for single delete
  const openSingleDeleteDialog = (sub: Subject) => {
    setDeleteDialog({
      isOpen: true,
      ids: [sub.id],
      names: [`${sub.subject_name} (${sub.subject_code})`],
      isBulk: false,
    });
  };

  // Confirm delete and immediately sync
  const handleConfirmDelete = () => {
    if (!deleteDialog || deleteDialog.ids.length === 0) return;

    const idsToDelete = deleteDialog.ids;
    const count = idsToDelete.length;

    // Call storage deletion
    storage.deleteMultipleSubjects(idsToDelete);

    // Immediately update local component state
    const remaining = storage.getSubjects();
    setSubjects([...remaining]);
    setSelectedSubjectIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
    setDeleteDialog(null);

    showNotification(`Đã xóa thành công ${count} môn học và tự động đồng bộ phân công, TKB!`);
  };

  const handleMatrixChange = (subjectId: string, grade: number, val: number) => {
    const clampedVal = Math.max(0, Math.min(10, val));
    const sub = subjects.find((s) => s.id === subjectId);
    if (!sub) return;

    const currentGradeMap = sub.periods_per_grade || { 6: 2, 7: 2, 8: 2, 9: 2 };
    const updated: Subject = {
      ...sub,
      periods_per_grade: {
        ...currentGradeMap,
        [grade]: clampedVal,
      },
      updated_at: new Date().toISOString(),
    };

    storage.saveSubject(updated);
    setSubjects([...storage.getSubjects()]);
  };

  const handleApplyPPCTToClasses = () => {
    const res = storage.applyPPCTToAssignments();
    showNotification(
      `✅ Đã đồng bộ PPCT vào tất cả ${classes.length} lớp học (${res.updatedCount} phân công chuyên môn đã được cập nhật định mức tiết)!`
    );
  };

  const handleResetPPCT = () => {
    storage.resetPPCTToDefault();
    setSubjects([...storage.getSubjects()]);
    showNotification('🔄 Đã khôi phục ma trận PPCT chuẩn Bộ GD&ĐT (2018) và đồng bộ vào các lớp.');
  };

  const handleQuickSessionToggle = (sub: Subject, targetSession: 'MORNING' | 'AFTERNOON' | 'BOTH') => {
    const updated: Subject = {
      ...sub,
      allowed_session: targetSession,
      preferred_session: targetSession === 'BOTH' ? 'NONE' : targetSession,
      updated_at: new Date().toISOString(),
    };
    storage.saveSubject(updated);
    setSubjects([...storage.getSubjects()]);
    const label =
      targetSession === 'MORNING'
        ? '☀️ Buổi SÁNG (Khóa chặt)'
        : targetSession === 'AFTERNOON'
        ? '🌙 Buổi CHIỀU'
        : '🔄 CẢ HAI BUỔI';
    showNotification(`Đã chuyển môn ${sub.subject_name} (${sub.subject_code}) sang ${label}`);
  };

  const openAddModal = () => {
    setEditingSub(null);
    setCode('');
    setName('');
    setDepartment('Toán - Tin');
    setAllowedSession('MORNING');
    setPreferredSession('MORNING');
    setAllowDouble(false);
    setMaxPerSession(2);
    setRequiresRoom(false);
    setRoomTypeRequired('STANDARD');
    setColor('#2563EB');
    setGrade6Periods(4);
    setGrade7Periods(4);
    setGrade8Periods(4);
    setGrade9Periods(4);
    setIsModalOpen(true);
  };

  const openEditModal = (s: Subject) => {
    setEditingSub(s);
    setCode(s.subject_code);
    setName(s.subject_name);
    setDepartment(s.department);
    setAllowedSession(s.allowed_session);
    setPreferredSession(s.preferred_session);
    setAllowDouble(s.allow_double_period);
    setMaxPerSession(s.max_periods_per_session);
    setRequiresRoom(s.requires_room);
    setRoomTypeRequired(s.room_type_required || 'STANDARD');
    setColor(s.color);
    setGrade6Periods(s.periods_per_grade?.[6] ?? s.default_periods_per_week ?? 4);
    setGrade7Periods(s.periods_per_grade?.[7] ?? s.default_periods_per_week ?? 4);
    setGrade8Periods(s.periods_per_grade?.[8] ?? s.default_periods_per_week ?? 4);
    setGrade9Periods(s.periods_per_grade?.[9] ?? s.default_periods_per_week ?? 4);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !name) return;

    const subItem: Subject = {
      id: editingSub ? editingSub.id : `sub-${code.toLowerCase().replace(/\s+/g, '')}`,
      subject_code: code.toUpperCase().trim(),
      subject_name: name.trim(),
      department,
      allowed_session: allowedSession,
      preferred_session: preferredSession,
      allow_double_period: allowDouble,
      max_periods_per_session: maxPerSession,
      requires_room: requiresRoom,
      room_type_required: requiresRoom ? roomTypeRequired : undefined,
      color,
      periods_per_grade: {
        6: Number(grade6Periods),
        7: Number(grade7Periods),
        8: Number(grade8Periods),
        9: Number(grade9Periods),
      },
      default_periods_per_week: Number(grade6Periods),
      active: true,
      created_at: editingSub ? editingSub.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    storage.saveSubject(subItem);
    storage.applyPPCTToAssignments();
    setSubjects([...storage.getSubjects()]);
    setIsModalOpen(false);
    showNotification(`Đã lưu môn học ${name} (${code.toUpperCase()}) thành công!`);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Educational Standard Notice */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm border border-blue-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/30 flex items-center justify-center border border-blue-400/30 shrink-0">
              <Award className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-400/20 text-amber-300 border border-amber-300/30">
                  Chuẩn GDPT 2018
                </span>
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  QUẢN LÝ MÔN HỌC & CẤU HÌNH PHÂN PHỐI CHƯƠNG TRÌNH (PPCT)
                </h2>
              </div>
              <p className="text-xs text-blue-200 mt-1 leading-relaxed">
                📌 Quản lý toàn diện môn học: Thêm môn học mới, chọn xóa nhiều môn đồng bộ tức thì, cấu hình số tiết từng khối và khóa cứng buổi sáng / chiều.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={handleApplyPPCTToClasses}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-900 bg-amber-300 hover:bg-amber-200 rounded-xl shadow-sm transition-all cursor-pointer"
            >
              <Zap className="w-4 h-4 text-amber-900 fill-amber-900" />
              <span>Đồng bộ PPCT vào các Lớp</span>
            </button>
          </div>
        </div>
      </div>

      {/* Navigation Tabs & Actions Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => setActiveTab('PPCT_MATRIX')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'PPCT_MATRIX'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table className="w-4 h-4" />
            <span>1. MA TRẬN PPCT (SỐ TIẾT/TUẦN TỪNG KHỐI)</span>
          </button>
          <button
            onClick={() => setActiveTab('SUBJECT_LIST')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'SUBJECT_LIST'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>2. DANH MỤC MÔN HỌC & BUỔI DẠY (SÁNG / CHIỀU)</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Download Template Excel */}
          <button
            onClick={() => ExcelImportService.downloadSubjectTemplate()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
            title="Tải file Excel mẫu thêm môn học"
          >
            <Download className="w-3.5 h-3.5 text-emerald-600" />
            <span>Tải File Mẫu Excel</span>
          </button>

          {activeTab === 'PPCT_MATRIX' && (
            <button
              onClick={handleResetPPCT}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
              title="Khôi phục số tiết chuẩn 2018"
            >
              <RotateCcw className="w-3.5 h-3.5 text-slate-500" />
              <span>Khôi phục PPCT Chuẩn</span>
            </button>
          )}

          <button
            onClick={() => onOpenImport('SUBJECTS')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Nhập Excel</span>
          </button>

          {/* Button Thêm Môn học */}
          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>+ Thêm Môn Học Mới</span>
          </button>
        </div>
      </div>

      {/* Toast Notification */}
      {quickToast && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{quickToast.message}</span>
        </div>
      )}

      {/* BULK ACTION BAR */}
      {selectedSubjectIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-5 h-5 text-amber-700" />
            <span className="font-bold text-xs">
              Đã chọn <strong>{selectedSubjectIds.length}</strong> môn học
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedSubjectIds([])}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
            >
              Bỏ chọn tất cả
            </button>
            <button
              onClick={openBulkDeleteDialog}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa {selectedSubjectIds.length} môn đã chọn (Đồng bộ ngay)</span>
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: PPCT MATRIX CONFIGURATION */}
      {activeTab === 'PPCT_MATRIX' && (
        <div className="space-y-4">
          {/* Grade Summary Cards */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {GRADES.map((g) => {
              const total = gradeTotals[g];
              const isStandard = total >= 28 && total <= 30;
              return (
                <div
                  key={g}
                  className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-2xs flex flex-col justify-between"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black text-slate-500 uppercase tracking-wider">
                      Khối {g}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        isStandard
                          ? 'bg-emerald-100 text-emerald-800'
                          : total > 30
                          ? 'bg-red-100 text-red-800'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {isStandard ? '✓ Chuẩn GDPT' : total > 30 ? '⚠️ Quá tải' : 'ℹ️ Chưa đủ'}
                    </span>
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5">
                    <span className="text-2xl font-black text-slate-900">{total}</span>
                    <span className="text-xs text-slate-500 font-medium">tiết/tuần</span>
                  </div>
                  <div className="mt-2 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isStandard ? 'bg-emerald-500' : total > 30 ? 'bg-red-500' : 'bg-amber-500'
                      }`}
                      style={{ width: `${Math.min(100, (total / 30) * 100)}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Matrix Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-blue-600 animate-pulse" />
                <h3 className="font-black text-sm text-slate-900">
                  Bảng Cấu Hình Số Tiết / Tuần Chi Tiết (Phân Phối Chương Trình)
                </h3>
              </div>
              <span className="text-xs text-slate-500">
                Nhập số tiết trực tiếp hoặc dùng nút +/- để chỉnh nhanh cho từng môn theo khối
              </span>
            </div>

            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs border-collapse min-w-[750px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <th className="p-3 w-10 text-center">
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
                    <th className="p-3 w-12 text-center">STT</th>
                    <th className="p-3">Môn học</th>
                    <th className="p-3">Tổ bộ môn</th>
                    <th className="p-3 text-center">Buổi học quy định</th>
                    <th className="p-3 text-center bg-blue-50/50 w-28">Khối 6 (Tiết)</th>
                    <th className="p-3 text-center bg-indigo-50/50 w-28">Khối 7 (Tiết)</th>
                    <th className="p-3 text-center bg-purple-50/50 w-28">Khối 8 (Tiết)</th>
                    <th className="p-3 text-center bg-amber-50/50 w-28">Khối 9 (Tiết)</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {subjects.map((sub, idx) => {
                    const g6 = sub.periods_per_grade?.[6] ?? sub.default_periods_per_week ?? 4;
                    const g7 = sub.periods_per_grade?.[7] ?? sub.default_periods_per_week ?? 4;
                    const g8 = sub.periods_per_grade?.[8] ?? sub.default_periods_per_week ?? 4;
                    const g9 = sub.periods_per_grade?.[9] ?? sub.default_periods_per_week ?? 4;
                    const isSelected = selectedSubjectIds.includes(sub.id);

                    return (
                      <tr
                        key={sub.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSubject(sub.id)}
                            className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-blue-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="p-3 text-center font-medium text-slate-400">{idx + 1}</td>
                        <td className="p-3 font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            <span
                              className="w-3 h-3 rounded-full shrink-0 shadow-2xs"
                              style={{ backgroundColor: sub.color }}
                            />
                            <span>{sub.subject_name}</span>
                            <span className="text-[10px] font-mono text-slate-400">({sub.subject_code})</span>
                          </div>
                        </td>
                        <td className="p-3 text-slate-600 font-medium">{sub.department}</td>
                        <td className="p-3 text-center">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              sub.allowed_session === 'MORNING'
                                ? 'bg-amber-100 text-amber-800'
                                : sub.allowed_session === 'AFTERNOON'
                                ? 'bg-purple-100 text-purple-800'
                                : 'bg-blue-100 text-blue-800'
                            }`}
                          >
                            {sub.allowed_session === 'MORNING'
                              ? '☀️ Buổi Sáng'
                              : sub.allowed_session === 'AFTERNOON'
                              ? '🌙 Buổi Chiều'
                              : '🔄 Cả ngày'}
                          </span>
                        </td>

                        {/* Grade 6 Cell */}
                        <td className="p-2 text-center bg-blue-50/20">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 6, g6 - 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={g6}
                              onChange={(e) => handleMatrixChange(sub.id, 6, parseInt(e.target.value) || 0)}
                              className="w-9 text-center font-black bg-white border border-slate-300 rounded py-0.5 text-xs text-blue-700"
                            />
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 6, g6 + 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>

                        {/* Grade 7 Cell */}
                        <td className="p-2 text-center bg-indigo-50/20">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 7, g7 - 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={g7}
                              onChange={(e) => handleMatrixChange(sub.id, 7, parseInt(e.target.value) || 0)}
                              className="w-9 text-center font-black bg-white border border-slate-300 rounded py-0.5 text-xs text-indigo-700"
                            />
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 7, g7 + 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>

                        {/* Grade 8 Cell */}
                        <td className="p-2 text-center bg-purple-50/20">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 8, g8 - 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={g8}
                              onChange={(e) => handleMatrixChange(sub.id, 8, parseInt(e.target.value) || 0)}
                              className="w-9 text-center font-black bg-white border border-slate-300 rounded py-0.5 text-xs text-purple-700"
                            />
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 8, g8 + 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>

                        {/* Grade 9 Cell */}
                        <td className="p-2 text-center bg-amber-50/20">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 9, g9 - 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              -
                            </button>
                            <input
                              type="number"
                              min={0}
                              max={10}
                              value={g9}
                              onChange={(e) => handleMatrixChange(sub.id, 9, parseInt(e.target.value) || 0)}
                              className="w-9 text-center font-black bg-white border border-slate-300 rounded py-0.5 text-xs text-amber-700"
                            />
                            <button
                              type="button"
                              onClick={() => handleMatrixChange(sub.id, 9, g9 + 1)}
                              className="w-5 h-5 rounded bg-slate-200 hover:bg-slate-300 font-bold text-slate-700 flex items-center justify-center cursor-pointer"
                            >
                              +
                            </button>
                          </div>
                        </td>

                        <td className="p-3 text-right space-x-1">
                          <button
                            onClick={() => openEditModal(sub)}
                            className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                            title="Sửa môn học"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => openSingleDeleteDialog(sub)}
                            className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            title="Xóa môn học"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className="bg-slate-900 text-white font-black border-t-2 border-slate-900">
                    <td colSpan={5} className="p-3.5 text-right uppercase tracking-wider text-xs">
                      TỔNG SỐ TIẾT / TUẦN THEO KHỐI:
                    </td>
                    <td className="p-3.5 text-center text-sm text-amber-300 font-black bg-slate-800">
                      {gradeTotals[6]} tiết
                    </td>
                    <td className="p-3.5 text-center text-sm text-amber-300 font-black bg-slate-800">
                      {gradeTotals[7]} tiết
                    </td>
                    <td className="p-3.5 text-center text-sm text-amber-300 font-black bg-slate-800">
                      {gradeTotals[8]} tiết
                    </td>
                    <td className="p-3.5 text-center text-sm text-amber-300 font-black bg-slate-800">
                      {gradeTotals[9]} tiết
                    </td>
                    <td className="p-3.5 text-right">
                      <button
                        onClick={handleApplyPPCTToClasses}
                        className="px-3 py-1 bg-amber-400 hover:bg-amber-300 text-slate-900 text-xs font-black rounded-lg shadow-sm transition-all cursor-pointer"
                      >
                        Đồng bộ
                      </button>
                    </td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: SUBJECT LIST & SESSION PREFERENCES */}
      {activeTab === 'SUBJECT_LIST' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 sm:gap-3">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                <input
                  type="text"
                  placeholder="Tìm kiếm môn học..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200 overflow-x-auto">
                <button
                  onClick={() => setSessionFilter('ALL')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                    sessionFilter === 'ALL'
                      ? 'bg-white text-blue-600 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Tất cả ({subjects.length})
                </button>
                <button
                  onClick={() => setSessionFilter('MORNING')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                    sessionFilter === 'MORNING'
                      ? 'bg-white text-amber-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  ☀️ Chỉ Buổi Sáng
                </button>
                <button
                  onClick={() => setSessionFilter('AFTERNOON')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                    sessionFilter === 'AFTERNOON'
                      ? 'bg-white text-purple-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  🌙 Chỉ Buổi Chiều
                </button>
                <button
                  onClick={() => setSessionFilter('BOTH')}
                  className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all shrink-0 cursor-pointer ${
                    sessionFilter === 'BOTH'
                      ? 'bg-white text-blue-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  🔄 Cả 2 Buổi
                </button>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500">
              <span>Hiển thị {filteredSubjects.length} môn học</span>
              {selectedSubjectIds.length > 0 && (
                <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                  Đã chọn: {selectedSubjectIds.length}
                </span>
              )}
            </div>
          </div>

          {/* Subjects List Table */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
            <div className="overflow-x-auto scrollbar-thin">
              <table className="w-full text-left text-xs border-collapse min-w-[700px]">
                <thead>
                  <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                    <th className="p-3 w-10 text-center">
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
                    <th className="p-3 w-16 text-center">Màu</th>
                    <th className="p-3">Mã môn</th>
                    <th className="p-3">Tên môn học</th>
                    <th className="p-3">Tổ chuyên môn</th>
                    <th className="p-3 text-center">Chuyển Nhanh Buổi Học</th>
                    <th className="p-3 text-center">Tiết đôi</th>
                    <th className="p-3 text-center">Phòng bộ môn</th>
                    <th className="p-3 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredSubjects.map((sub) => {
                    const isSelected = selectedSubjectIds.includes(sub.id);
                    return (
                      <tr
                        key={sub.id}
                        className={`transition-colors ${
                          isSelected ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50/70'
                        }`}
                      >
                        <td className="p-3 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleSubject(sub.id)}
                            className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                          >
                            {isSelected ? (
                              <CheckSquare className="w-4 h-4 text-blue-600" />
                            ) : (
                              <Square className="w-4 h-4 text-slate-400" />
                            )}
                          </button>
                        </td>
                        <td className="p-3 text-center">
                          <div
                            className="w-5 h-5 rounded-full mx-auto shadow-2xs border border-white"
                            style={{ backgroundColor: sub.color }}
                          />
                        </td>
                        <td className="p-3 font-bold text-slate-900">{sub.subject_code}</td>
                        <td className="p-3 font-semibold text-slate-800">{sub.subject_name}</td>
                        <td className="p-3 text-slate-600">{sub.department}</td>

                        {/* Quick Session Toggle Buttons */}
                        <td className="p-3 text-center">
                          <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                            <button
                              onClick={() => handleQuickSessionToggle(sub, 'MORNING')}
                              title="Khóa cứng chỉ học buổi Sáng"
                              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                                sub.allowed_session === 'MORNING'
                                  ? 'bg-amber-500 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              ☀️ Sáng
                            </button>
                            <button
                              onClick={() => handleQuickSessionToggle(sub, 'AFTERNOON')}
                              title="Khóa cứng học buổi Chiều (Môn học khác)"
                              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                                sub.allowed_session === 'AFTERNOON'
                                  ? 'bg-purple-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              🌙 Chiều
                            </button>
                            <button
                              onClick={() => handleQuickSessionToggle(sub, 'BOTH')}
                              title="Linh hoạt cả hai buổi"
                              className={`px-2.5 py-1 text-[11px] font-bold rounded-md transition-all cursor-pointer ${
                                sub.allowed_session === 'BOTH'
                                  ? 'bg-blue-600 text-white shadow-xs'
                                  : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              🔄 Cả 2
                            </button>
                          </div>
                        </td>

                        <td className="p-3 text-center">
                          {sub.allow_double_period ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                              Cho phép
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>

                        <td className="p-3 text-center">
                          {sub.requires_room ? (
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800">
                              {sub.room_type_required || 'Phòng riêng'}
                            </span>
                          ) : (
                            <span className="text-slate-400">Phòng lớp</span>
                          )}
                        </td>

                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => openEditModal(sub)}
                              className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              title="Chỉnh sửa chi tiết"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => openSingleDeleteDialog(sub)}
                              className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                              title="Xóa môn"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}

                  {filteredSubjects.length === 0 && (
                    <tr>
                      <td colSpan={9} className="p-8 text-center text-slate-500">
                        Không tìm thấy môn học nào phù hợp với bộ lọc.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* IN-APP CONFIRMATION DELETE DIALOG (Works 100% reliably in iFrame) */}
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
                    ? `Xác nhận xóa ${deleteDialog.ids.length} môn học?`
                    : 'Xác nhận xóa môn học?'}
                </h3>
                <p className="text-xs text-slate-500">Thao tác này sẽ đồng bộ ngay dữ liệu liên quan</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700 max-h-36 overflow-y-auto mb-4">
              <p className="font-bold text-slate-800 mb-1">Danh sách môn học sẽ xóa:</p>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                {deleteDialog.names.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-slate-600 mb-4 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900 leading-relaxed">
              ⚠️ <strong>Cơ chế tự động đồng bộ:</strong> Toàn bộ phân công chuyên môn, yêu cầu xếp tiết và các tiết học trong Thời khóa biểu của các môn học này sẽ được tự động xóa bỏ ngay lập tức.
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

      {/* Edit / Add Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600" />
              <span>{editingSub ? 'CHỈNH SỬA MÔN HỌC & PPCT' : 'THÊM MÔN HỌC MỚI'}</span>
            </h3>

            <form onSubmit={handleSave} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Mã môn (*):</label>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="VD: TOAN, VAN, TIN..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold uppercase focus:ring-2 focus:ring-blue-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tên môn học (*):</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="VD: Toán học, Tin học..."
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tổ chuyên môn:</label>
                <input
                  type="text"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  placeholder="VD: Toán - Tin, Khoa học Tự nhiên..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              {/* PPCT per grade configuration */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="block font-black text-slate-900 mb-2">
                  📊 Định mức Số tiết / tuần theo từng Khối (PPCT):
                </label>
                <div className="grid grid-cols-4 gap-2 text-center">
                  <div>
                    <span className="block text-[11px] font-bold text-blue-700 mb-1">Khối 6</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={grade6Periods}
                      onChange={(e) => setGrade6Periods(parseInt(e.target.value) || 0)}
                      className="w-full text-center font-black bg-white border border-slate-300 rounded p-1.5 text-xs text-blue-700"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-indigo-700 mb-1">Khối 7</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={grade7Periods}
                      onChange={(e) => setGrade7Periods(parseInt(e.target.value) || 0)}
                      className="w-full text-center font-black bg-white border border-slate-300 rounded p-1.5 text-xs text-indigo-700"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-purple-700 mb-1">Khối 8</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={grade8Periods}
                      onChange={(e) => setGrade8Periods(parseInt(e.target.value) || 0)}
                      className="w-full text-center font-black bg-white border border-slate-300 rounded p-1.5 text-xs text-purple-700"
                    />
                  </div>
                  <div>
                    <span className="block text-[11px] font-bold text-amber-700 mb-1">Khối 9</span>
                    <input
                      type="number"
                      min={0}
                      max={10}
                      value={grade9Periods}
                      onChange={(e) => setGrade9Periods(parseInt(e.target.value) || 0)}
                      className="w-full text-center font-black bg-white border border-slate-300 rounded p-1.5 text-xs text-amber-700"
                    />
                  </div>
                </div>
              </div>

              {/* Session Rules */}
              <div className="bg-blue-50/70 p-3 rounded-xl border border-blue-200">
                <label className="block font-bold text-blue-900 mb-1.5">
                  Quy định Buổi học (Allowed Session):
                </label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAllowedSession('MORNING');
                      setPreferredSession('MORNING');
                    }}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      allowedSession === 'MORNING'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    ☀️ Sáng (Khóa cứng)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAllowedSession('AFTERNOON');
                      setPreferredSession('AFTERNOON');
                    }}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      allowedSession === 'AFTERNOON'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    🌙 Chiều (Khác)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAllowedSession('BOTH');
                      setPreferredSession('NONE');
                    }}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      allowedSession === 'BOTH'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    🔄 Cả hai buổi
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDouble}
                    onChange={(e) => setAllowDouble(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-semibold text-slate-800">Cho phép Tiết đôi (2 tiết)</span>
                </label>

                <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requiresRoom}
                    onChange={(e) => setRequiresRoom(e.target.checked)}
                    className="rounded text-blue-600 focus:ring-blue-500"
                  />
                  <span className="font-semibold text-slate-800">Cần phòng bộ môn</span>
                </label>
              </div>

              {requiresRoom && (
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Loại phòng yêu cầu:</label>
                  <select
                    value={roomTypeRequired}
                    onChange={(e) => setRoomTypeRequired(e.target.value as RoomType)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                  >
                    <option value="PM_TIN">Phòng máy tính (Tin học)</option>
                    <option value="LAB_KHTN">Phòng thí nghiệm KHTN</option>
                    <option value="SAN_GDTC">Sân thể dục / Nhà thi đấu</option>
                    <option value="HOITRUONG">Hội trường đa năng</option>
                    <option value="STANDARD">Phòng học tiêu chuẩn</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">Màu nhận diện trên TKB:</label>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={color}
                    onChange={(e) => setColor(e.target.value)}
                    className="w-10 h-8 rounded border border-slate-300 cursor-pointer p-0.5"
                  />
                  <span className="font-mono text-xs text-slate-600">{color}</span>
                </div>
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
                  Lưu Môn học
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
