import React, { useState, useEffect, useMemo } from 'react';
import {
  GraduationCap,
  Plus,
  Edit2,
  Trash2,
  Users,
  DoorOpen,
  Search,
  Upload,
  Download,
  CheckSquare,
  Square,
  AlertTriangle,
  CheckCircle2,
  FileSpreadsheet,
  X,
  Sparkles,
} from 'lucide-react';
import { ClassItem, Teacher, Room } from '../types';
import { StorageService } from '../db/storage';
import { ExcelImportService } from '../engine/ExcelImportService';

interface ClassManagementViewProps {
  storage: StorageService;
  onOpenImport: (type: 'CLASSES') => void;
}

export const ClassManagementView: React.FC<ClassManagementViewProps> = ({ storage, onOpenImport }) => {
  // Reactive states synced with storage
  const [classes, setClasses] = useState<ClassItem[]>(() => storage.getClasses());
  const [teachers, setTeachers] = useState<Teacher[]>(() => storage.getTeachers());
  const [rooms, setRooms] = useState<Room[]>(() => storage.getRooms());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setClasses([...storage.getClasses()]);
      setTeachers([...storage.getTeachers()]);
      setRooms([...storage.getRooms()]);
    });
    return () => unsub();
  }, [storage]);

  const [searchTerm, setSearchTerm] = useState('');
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');
  const [editingClass, setEditingClass] = useState<ClassItem | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // In-App Confirm Delete Modal state (Reliable in iFrame)
  const [deleteDialog, setDeleteDialog] = useState<{
    isOpen: boolean;
    ids: string[];
    classNames: string[];
    isBulk: boolean;
  } | null>(null);

  // Form states
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [grade, setGrade] = useState<number>(6);
  const [homeroomTeacherId, setHomeroomTeacherId] = useState('');
  const [fixedRoomId, setFixedRoomId] = useState('');
  const [studentCount, setStudentCount] = useState<number>(40);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const filteredClasses = useMemo(() => {
    return classes.filter((c) => {
      const matchSearch =
        c.class_code.toLowerCase().includes(searchTerm.toLowerCase()) ||
        c.class_name.toLowerCase().includes(searchTerm.toLowerCase());
      if (!matchSearch) return false;
      if (gradeFilter !== 'ALL' && c.grade !== gradeFilter) return false;
      return true;
    });
  }, [classes, searchTerm, gradeFilter]);

  // Bulk selection logic
  const isAllSelected =
    filteredClasses.length > 0 &&
    filteredClasses.every((c) => selectedClassIds.includes(c.id));

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      const visibleIds = new Set(filteredClasses.map((c) => c.id));
      setSelectedClassIds(selectedClassIds.filter((id) => !visibleIds.has(id)));
    } else {
      const newIds = new Set([...selectedClassIds, ...filteredClasses.map((c) => c.id)]);
      setSelectedClassIds(Array.from(newIds));
    }
  };

  const handleToggleClass = (id: string) => {
    if (selectedClassIds.includes(id)) {
      setSelectedClassIds(selectedClassIds.filter((item) => item !== id));
    } else {
      setSelectedClassIds([...selectedClassIds, id]);
    }
  };

  // Open in-app dialog for bulk delete
  const openBulkDeleteDialog = () => {
    if (selectedClassIds.length === 0) return;
    const names = classes
      .filter((c) => selectedClassIds.includes(c.id))
      .map((c) => `${c.class_name} (${c.class_code})`);

    setDeleteDialog({
      isOpen: true,
      ids: selectedClassIds,
      classNames: names,
      isBulk: true,
    });
  };

  // Open in-app dialog for single delete
  const openSingleDeleteDialog = (c: ClassItem) => {
    setDeleteDialog({
      isOpen: true,
      ids: [c.id],
      classNames: [`${c.class_name} (${c.class_code})`],
      isBulk: false,
    });
  };

  // Execute deletion and immediately update state
  const handleConfirmDelete = () => {
    if (!deleteDialog || deleteDialog.ids.length === 0) return;

    const idsToDelete = deleteDialog.ids;
    const count = idsToDelete.length;

    // Call storage deletion
    storage.deleteMultipleClasses(idsToDelete);

    // Immediately update local component state
    const remaining = storage.getClasses();
    setClasses([...remaining]);
    setSelectedClassIds((prev) => prev.filter((id) => !idsToDelete.includes(id)));
    setDeleteDialog(null);

    showToast(`Đã xóa thành công ${count} lớp học và tự động đồng bộ thời khóa biểu!`);
  };

  const openAddModal = () => {
    setEditingClass(null);
    setCode('');
    setName('');
    setGrade(6);
    setHomeroomTeacherId(teachers[0]?.id || '');
    setFixedRoomId(rooms[0]?.id || '');
    setStudentCount(40);
    setIsModalOpen(true);
  };

  const openEditModal = (c: ClassItem) => {
    setEditingClass(c);
    setCode(c.class_code);
    setName(c.class_name);
    setGrade(c.grade);
    setHomeroomTeacherId(c.homeroom_teacher_id || '');
    setFixedRoomId(c.fixed_room_id || '');
    setStudentCount(c.student_count || 40);
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code || !name) return;

    const classItem: ClassItem = {
      id: editingClass ? editingClass.id : `class-${code.toLowerCase().replace(/\s+/g, '')}`,
      class_code: code,
      class_name: name,
      grade,
      default_session: 'MORNING',
      homeroom_teacher_id: homeroomTeacherId || undefined,
      fixed_room_id: fixedRoomId || undefined,
      student_count: studentCount,
      active: true,
      created_at: editingClass ? editingClass.created_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    storage.saveClass(classItem);
    setClasses([...storage.getClasses()]);
    setIsModalOpen(false);
    showToast(editingClass ? 'Đã cập nhật thông tin lớp học!' : 'Đã thêm lớp học mới!');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <GraduationCap className="w-5 h-5 text-blue-600" />
            <span>QUẢN LÝ LỚP HỌC (THCS KHỐI 6 - 9)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tổng cộng {classes.length} lớp học • Tải file mẫu Excel, phân khối rõ ràng và chọn xóa nhiều lớp đồng bộ tức thì
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Nạp bộ dữ liệu chuẩn 16 Lớp & 32 Giáo viên */}
          <button
            onClick={() => {
              storage.load16Classes32TeachersPreset();
              setClasses([...storage.getClasses()]);
              setTeachers([...storage.getTeachers()]);
              setRooms([...storage.getRooms()]);
              showToast('⚡ Đã nạp thành công bộ dữ liệu chuẩn: 16 Lớp & 32 Giáo viên (định mức 18-20 tiết/tuần)!');
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-300 rounded-lg transition-colors cursor-pointer shadow-2xs"
            title="Nạp bộ dữ liệu 16 lớp (Khối 6-9) & 32 giáo viên phân công đầy đủ chuẩn GDPT 2018"
          >
            <Sparkles className="w-4 h-4 text-indigo-600" />
            <span>Nạp Mẫu 16 Lớp & 32 GV</span>
          </button>

          {/* Tải file mẫu Excel */}
          <button
            onClick={() => ExcelImportService.downloadClassTemplate()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded-lg transition-colors cursor-pointer"
            title="Tải file Excel mẫu thêm lớp học với định dạng chuẩn"
          >
            <Download className="w-4 h-4 text-emerald-600" />
            <span>Tải File Mẫu Excel</span>
          </button>

          <button
            onClick={() => onOpenImport('CLASSES')}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            <span>Import Excel</span>
          </button>

          <button
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Thêm Lớp Mới</span>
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

      {/* Notice for classes without teaching assignments */}
      {(() => {
        const asgs = storage.getTeachingAssignments();
        const asgClassIds = new Set(asgs.map((a) => a.class_id));
        const missing = classes.filter((c) => !asgClassIds.has(c.id));
        if (missing.length === 0) return null;
        return (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950 animate-in fade-in">
            <div className="flex items-center gap-2.5">
              <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0" />
              <div>
                <p className="font-bold text-xs text-amber-900">
                  Có {missing.length}/{classes.length} lớp chưa có Phân công chuyên môn (chưa được gán môn & giáo viên)
                </p>
                <p className="text-[11px] text-amber-800">
                  Thời khóa biểu chỉ có thể xếp cho những lớp đã được phân công. Hãy bấm nút bên phải để tự động gán đủ 11 môn học chuẩn GDPT 2018 cho tất cả các lớp.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const res = storage.generateSampleAssignments(false);
                showToast(`⚡ Đã tự động tạo thành công ${res.createdCount} phân công chuyên môn cho các lớp!`);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer shrink-0"
            >
              <span>⚡ Tạo Mẫu PCCM Cho {missing.length} Lớp Này</span>
            </button>
          </div>
        );
      })()}

      {/* Bulk Action Bar */}
      {selectedClassIds.length > 0 && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-amber-950 animate-in fade-in">
          <div className="flex items-center gap-2.5">
            <CheckSquare className="w-5 h-5 text-amber-700" />
            <span className="font-bold text-xs">
              Đã chọn <strong>{selectedClassIds.length}</strong> lớp học
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedClassIds([])}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100 transition-colors cursor-pointer"
            >
              Bỏ chọn tất cả
            </button>
            <button
              onClick={openBulkDeleteDialog}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              <span>Xóa {selectedClassIds.length} lớp đã chọn (Đồng bộ ngay)</span>
            </button>
          </div>
        </div>
      )}

      {/* Search and Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-200 bg-slate-50/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                placeholder="Tìm kiếm mã lớp, tên lớp..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>

            {/* Filter by Grade */}
            <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200 text-xs">
              <button
                type="button"
                onClick={() => setGradeFilter('ALL')}
                className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                  gradeFilter === 'ALL' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                }`}
              >
                Tất cả khối
              </button>
              {[6, 7, 8, 9].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGradeFilter(g)}
                  className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer transition-colors ${
                    gradeFilter === g ? 'bg-blue-600 text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Khối {g}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span>Hiển thị {filteredClasses.length} lớp</span>
            {selectedClassIds.length > 0 && (
              <span className="font-bold text-blue-600 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                Đã chọn: {selectedClassIds.length}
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
                <th className="p-3.5">Mã Lớp</th>
                <th className="p-3.5">Tên Lớp</th>
                <th className="p-3.5">Khối</th>
                <th className="p-3.5">Giáo viên chủ nhiệm</th>
                <th className="p-3.5">Phòng cố định</th>
                <th className="p-3.5">Sĩ số</th>
                <th className="p-3.5 text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-medium">
              {filteredClasses.map((c) => {
                const homeroom = teachers.find((t) => t.id === c.homeroom_teacher_id);
                const room = rooms.find((r) => r.id === c.fixed_room_id);
                const isSelected = selectedClassIds.includes(c.id);

                return (
                  <tr
                    key={c.id}
                    className={`transition-colors ${
                      isSelected ? 'bg-blue-50/70 hover:bg-blue-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="p-3.5 text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleClass(c.id)}
                        className="p-1 rounded hover:bg-slate-200 transition-colors cursor-pointer"
                      >
                        {isSelected ? (
                          <CheckSquare className="w-4 h-4 text-blue-600" />
                        ) : (
                          <Square className="w-4 h-4 text-slate-400" />
                        )}
                      </button>
                    </td>
                    <td className="p-3.5 font-bold text-blue-600 text-sm">{c.class_code}</td>
                    <td className="p-3.5 text-slate-900 font-semibold">{c.class_name}</td>
                    <td className="p-3.5">
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-blue-100 text-blue-800">
                        Khối {c.grade}
                      </span>
                    </td>
                    <td className="p-3.5 text-slate-700">
                      {homeroom ? homeroom.full_name : <span className="text-slate-400">Chưa có</span>}
                    </td>
                    <td className="p-3.5 text-slate-700">
                      {room ? room.room_name : <span className="text-slate-400">Chưa gán</span>}
                    </td>
                    <td className="p-3.5 text-slate-600">{c.student_count || 40} HS</td>
                    <td className="p-3.5 text-right space-x-1">
                      <button
                        onClick={() => openEditModal(c)}
                        className="p-1.5 text-slate-600 hover:text-blue-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Chỉnh sửa"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => openSingleDeleteDialog(c)}
                        className="p-1.5 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100 cursor-pointer"
                        title="Xóa lớp và đồng bộ thời khóa biểu"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}

              {filteredClasses.length === 0 && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-500">
                    Không tìm thấy lớp học nào phù hợp với bộ lọc.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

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
                    ? `Xác nhận xóa ${deleteDialog.ids.length} lớp học?`
                    : 'Xác nhận xóa lớp học?'}
                </h3>
                <p className="text-xs text-slate-500">Thao tác này sẽ đồng bộ ngay dữ liệu liên quan</p>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700 max-h-36 overflow-y-auto mb-4">
              <p className="font-bold text-slate-800 mb-1">Danh sách lớp học sẽ xóa:</p>
              <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-600">
                {deleteDialog.classNames.map((n, idx) => (
                  <li key={idx}>{n}</li>
                ))}
              </ul>
            </div>

            <p className="text-xs text-slate-600 mb-4 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900 leading-relaxed">
              ⚠️ <strong>Cơ chế tự động đồng bộ:</strong> Toàn bộ phân công giảng dạy, yêu cầu xếp tiết và các tiết học trong Thời khóa biểu của các lớp này sẽ được tự động xóa bỏ ngay lập tức.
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
              {editingClass ? 'CẬP NHẬT THÔNG TIN LỚP HỌC' : 'THÊM LỚP HỌC MỚI'}
            </h3>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã lớp (VD: 6A1, 7B2):</label>
                <input
                  type="text"
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên lớp:</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Khối lớp:</label>
                <select
                  value={grade}
                  onChange={(e) => setGrade(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  <option value={6}>Khối 6</option>
                  <option value={7}>Khối 7</option>
                  <option value={8}>Khối 8</option>
                  <option value={9}>Khối 9</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Giáo viên chủ nhiệm:</label>
                <select
                  value={homeroomTeacherId}
                  onChange={(e) => setHomeroomTeacherId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                >
                  <option value="">-- Chưa chỉ định --</option>
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Phòng học văn hóa cố định:</label>
                <select
                  value={fixedRoomId}
                  onChange={(e) => setFixedRoomId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                >
                  <option value="">-- Chưa chỉ định --</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.room_name} ({r.room_code})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Sĩ số học sinh:</label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={studentCount}
                  onChange={(e) => setStudentCount(Number(e.target.value))}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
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
                  className="px-4 py-2 rounded-lg font-bold text-white bg-blue-600 hover:bg-blue-700 shadow-sm cursor-pointer"
                >
                  Lưu Lớp Học
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
