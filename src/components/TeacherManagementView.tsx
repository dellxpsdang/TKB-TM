import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  Search,
  Upload,
  CalendarCheck,
  FileSpreadsheet,
  Download,
  CheckSquare,
  Square,
  AlertTriangle,
  CheckCircle2,
  Check,
  X,
  Sparkles,
} from 'lucide-react';
import { Teacher, Subject } from '../types';
import { StorageService } from '../db/storage';
import { ExcelImportService } from '../engine/ExcelImportService';

interface TeacherManagementViewProps {
  storage: StorageService;
  onOpenImport: (type: 'TEACHERS') => void;
  onNavigateToAvailability: () => void;
}

export const TeacherManagementView: React.FC<TeacherManagementViewProps> = ({
  storage,
  onOpenImport,
  onNavigateToAvailability,
}) => {
  // Reactive state synced with storage
  const [teachers, setTeachers] = useState<Teacher[]>(() => storage.getTeachers());
  const [subjects, setSubjects] = useState<Subject[]>(() => storage.getSubjects());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setTeachers([...storage.getTeachers()]);
      setSubjects([...storage.getSubjects()]);
    });
    return () => unsub();
  }, [storage]);

  const [searchTerm, setSearchTerm] = useState('');
  const [editingTeacher, setEditingTeacher] = useState<Teacher | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedTeacherIds, setSelectedTeacherIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // In-App Confirm Delete Modal state (Reliable in iFrame)
  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean;
    ids: string[];
    teacherNames: string[];
    isBulk: boolean;
  } | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [department, setDepartment] = useState('Toán - Tin');
  const [mainSubjectId, setMainSubjectId] = useState('');
  const [maxDay, setMaxDay] = useState<number>(6);
  const [maxWeek, setMaxWeek] = useState<number>(20);
  const [allowDayOff, setAllowDayOff] = useState<boolean>(true);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const filteredTeachers = useMemo(() => {
    return teachers.filter(
      (t) =>
        t.full_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.teacher_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        t.department.toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [teachers, searchTerm]);

  // Bulk selection logic
  const isAllSelected =
    filteredTeachers.length > 0 &&
    filteredTeachers.every((t) => selectedTeacherIds.includes(t.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(filteredTeachers.map((t) => t.id));
      setSelectedTeacherIds(selectedTeacherIds.filter((id) => !visibleIds.has(id)));
    } else {
      const newIds = new Set([...selectedTeacherIds, ...filteredTeachers.map((t) => t.id)]);
      setSelectedTeacherIds(Array.from(newIds));
    }
  };

  const handleToggleTeacher = (id: string) => {
    if (selectedTeacherIds.includes(id)) {
      setSelectedTeacherIds(selectedTeacherIds.filter((item) => item !== id));
    } else {
      setSelectedTeacherIds([...selectedTeacherIds, id]);
    }
  };

  // Open In-App Confirmation dialog for bulk delete
  const openBulkDeleteDialog = () => {
    if (selectedTeacherIds.length === 0) return;
    const names = teachers
      .filter((t) => selectedTeacherIds.includes(t.id))
      .map((t) => `${t.full_name} (${t.teacher_code})`);

    setDeleteDialog({
      isOpen: true,
      ids: selectedTeacherIds,
      teacherNames: names,
      isBulk: true,
    });
  };

  // Open In-App Confirmation dialog for single delete
  const openSingleDeleteDialog = (t: Teacher) => {
    setDeleteDialog({
      isOpen: true,
      ids: [t.id],
      teacherNames: [`${t.full_name} (${t.teacher_code})`],
      isBulk: false,
    });
  };

  // Execute deletion and immediately update state
  const handleConfirmDelete = () => {
    if (!deleteDialog || deleteDialog.ids.length === 0) return;

    const idsToDelete = deleteDialog.ids;
    const count = idsToDelete.length;

    // Call storage deletion
    storage.deleteMultipleTeachers(idsToDelete);

    // Immediately update local component state
    const remaining = storage.getTeachers();
    setTeachers([...remaining]);
    setSelectedTeacherIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
    setDeleteDialog(null);

    showToast(`Đã xóa thành công ${count} giáo viên và tự động đồng bộ dữ liệu liên quan!`);
  };

  const openAddModal = () => {
    setEditingTeacher(null);
    setCode(`GV0${teachers.length + 1}`);
    setName('');
    setDepartment('Toán - Tin');
    setMainSubjectId(subjects[0]?.id || '');
    setMaxDay(6);
    setMaxWeek(20);
    setAllowDayOff(true);
    setIsModalOpen(true);
  };

  const openEditModal = (t: Teacher) => {
    setEditingTeacher(t);
    setCode(t.teacher_code);
    setName(t.full_name);
    setDepartment(t.department);
    setMainSubjectId(t.main_subject_id || '');
    setMaxDay(t.max_periods_per_day);
    setMaxWeek(t.max_periods_per_week);
    setAllowDayOff(t.allow_day_off);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !name) return;

    const teacherItem: Teacher = {
      id: editingTeacher ? editingTeacher.id : `gv-${code.toLowerCase().replace(/\s+/g, '')}`,
      teacher_code: code,
      full_name: name,
      department,
      main_subject_id: mainSubjectId || undefined,
      max_periods_per_day: maxDay,
      max_periods_per_week: maxWeek,
      allow_day_off: allowDayOff,
      active: true,
      created_at: editingTeacher ? editingTeacher.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    storage.saveTeacher(teacherItem);
    setTeachers([...storage.getTeachers()]);
    setIsModalOpen(false);
    showToast(editingTeacher ? 'Đã cập nhật thông tin giáo viên!' : 'Đã thêm giáo viên mới!');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-600" />
            <span>QUẢN LÝ DANH SÁCH GIÁO VIÊN</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng cộng {teachers.length} giáo viên • Quản lý tổ bộ môn, định mức tiết, tải file mẫu và chọn xóa hàng loạt đồng bộ tức thì
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Nạp bộ dữ liệu chuẩn 16 Lớp & 32 Giáo viên */}
          <button
            onClick={() => {
              storage.load16Classes32TeachersPreset();
              setTeachers([...storage.getTeachers()]);
              showToast('⚡ Đã nạp thành công bộ dữ liệu chuẩn: 32 Giáo viên (định mức 18-20 tiết/tuần) & 16 Lớp!');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg transition-colors cursor-pointer shadow-2xs"
            title="Nạp bộ dữ liệu 32 giáo viên (GV01-GV32) định mức 18-20 tiết/tuần & 16 lớp"
          >
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>Nạp Mẫu 32 GV & 16 Lớp</span>
          </button>

          {/* Tải file mẫu Excel */}
          <button
            onClick={() => ExcelImportService.downloadTeacherTemplate()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
            title="Tải file Excel mẫu thêm giáo viên với hướng dẫn chi tiết"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Tải File Mẫu Excel</span>
          </button>

          <button
            onClick={onNavigateToAvailability}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors cursor-pointer"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Lịch rảnh / Nghỉ</span>
          </button>

          <button
            onClick={() => onOpenImport('TEACHERS')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import Excel</span>
          </button>

          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm Giáo Viên</span>
          </button>
        </div>
      </div>

      {/* Toast message */}
      {toastMessage && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Bulk Action Bar */}
      {selectedTeacherIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-5 h-5 text-amber-700" />
            <span className="font-bold text-xs">
              Đã chọn <strong>{selectedTeacherIds.length}</strong> giáo viên
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedTeacherIds([])}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
            >
              Bỏ chọn tất cả
            </button>
            <button
              onClick={openBulkDeleteDialog}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa {selectedTeacherIds.length} giáo viên đã chọn (Đồng bộ ngay)</span>
            </button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Tìm kiếm theo tên, mã GV, tổ..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Hiển thị {filteredTeachers.length} giáo viên</span>
            {selectedTeacherIds.length > 0 && (
              <span className="font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md border border-indigo-200">
                Đã chọn: {selectedTeacherIds.length}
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
                      <CheckSquare className="w-4 h-4 text-indigo-600" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400" />
                    )}
                  </button>
                </th>
                <th className="p-3.5">Mã GV</th>
                <th className="p-3.5">Họ và Tên</th>
                <th className="p-3.5">Tổ Chuyên Môn</th>
                <th className="p-3.5">Môn Giảng Dạy Chính</th>
                <th className="p-3.5 text-center">Tiết max/ngày</th>
                <th className="p-3.5 text-center">Định mức/tuần</th>
                <th className="p-3.5 text-center">Nghỉ 1 ngày/tuần</th>
                <th className="p-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filteredTeachers.map((t) => {
                const mainSub = subjects.find((s) => s.id === t.main_subject_id);
                const isSelected = selectedTeacherIds.includes(t.id);
                return (
                  <tr
                    key={t.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-indigo-50/70 hover:bg-indigo-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleTeacher(t.id)}
                        className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-indigo-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="p-3.5 font-bold text-indigo-600 text-sm">{t.teacher_code}</td>
                    <td className="p-3.5 text-slate-900 font-semibold">{t.full_name}</td>
                    <td className="p-3.5">
                      <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-800">
                        {t.department}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-700">
                      {mainSub ? mainSub.subject_name : <span className="text-slate-400">Chung</span>}
                    </td>
                    <td className="p-3.5 text-center text-slate-600 font-bold">{t.max_periods_per_day} tiết</td>
                    <td className="p-3.5 text-center text-slate-600 font-bold">{t.max_periods_per_week} tiết</td>
                    <td className="p-3.5 text-center">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${t.allow_day_off ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>
                        {t.allow_day_off ? 'Có' : 'Không'}
                      </span>
                    </td>
                    <td className="p-3.5 text-right space-x-1">
                      <button
                        onClick={() => openEditModal(t)}
                        className="p-1.5 text-slate-600 hover:text-indigo-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Chỉnh sửa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openSingleDeleteDialog(t)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Xóa giáo viên và đồng bộ phân công"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredTeachers.length === 0 && (
                <tr>
                  <td colSpan={9} className="p-8 text-center text-slate-500">
                    Không tìm thấy giáo viên nào phù hợp với từ khóa tìm kiếm.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* IN-APP CONFIRMATION DELETE DIALOG (Works 100% reliably inside IFRAME) */}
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
                    ? `Xác nhận xóa ${deleteDialog.ids.length} giáo viên?`
                    : 'Xác nhận xóa giáo viên?'}
                </h3>
                <p className="text-xs text-slate-500">Thao tác này sẽ đồng bộ ngay dữ liệu liên quan</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700 max-h-36 overflow-y-auto mb-4">
              <p className="font-bold text-slate-800 mb-1">Danh sách giáo viên sẽ xóa:</p>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                {deleteDialog.teacherNames.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-slate-600 mb-4 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900 leading-relaxed">
              ⚠️ <strong>Cơ chế tự động đồng bộ:</strong> Toàn bộ phân công chuyên môn, yêu cầu xếp tiết, lịch rảnh và các tiết dạy trong Thời khóa biểu của các giáo viên này sẽ được tự động xóa bỏ ngay lập tức.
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
              {editingTeacher ? 'CẬP NHẬT GIÁO VIÊN' : 'THÊM GIÁO VIÊN MỚI'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã giáo viên (VD: GV01):</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Họ và tên:</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tổ chuyên môn:</label>
                <select
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                >
                  <option value="Toán - Tin">Toán - Tin</option>
                  <option value="Ngữ văn">Ngữ văn</option>
                  <option value="Ngoại ngữ">Ngoại ngữ</option>
                  <option value="Khoa học tự nhiên">Khoa học tự nhiên (Lý - Hóa - Sinh)</option>
                  <option value="Lịch sử - Địa lí">Lịch sử - Địa lí</option>
                  <option value="Giáo dục thể chất">Giáo dục thể chất</option>
                  <option value="Nghệ thuật">Nghệ thuật (Âm nhạc - Mĩ thuật)</option>
                  <option value="Giáo dục công dân">Giáo dục công dân</option>
                  <option value="Công nghệ">Công nghệ</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Môn giảng dạy chính:</label>
                <select
                  value={mainSubjectId}
                  onChange={(e) => setMainSubjectId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                >
                  <option value="">-- Chọn môn chính --</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} ({s.subject_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tiết tối đa / ngày:</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={maxDay}
                    onChange={(e) => setMaxDay(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Định mức / tuần:</label>
                  <input
                    type="number"
                    min={1}
                    max={40}
                    value={maxWeek}
                    onChange={(e) => setMaxWeek(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                  />
                </div>
              </div>

              <div className="pt-2">
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDayOff}
                    onChange={(e) => setAllowDayOff(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <span>Ưu tiên nghỉ trọn vẹn 1 ngày/tuần</span>
                </label>
              </div>

              <div className="pt-4 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer"
                >
                  Lưu Giáo Viên
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
