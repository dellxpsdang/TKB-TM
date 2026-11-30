import React, { useState, useEffect } from 'react';
import {
  History,
  CheckCircle,
  RotateCcw,
  Copy,
  Trash2,
  Calendar,
  Layers,
  Sparkles,
  Download,
  Cloud,
  CheckCircle2,
  AlertTriangle,
  HardDrive,
} from 'lucide-react';
import { TimetableVersion } from '../types';
import { StorageService } from '../db/storage';
import { ExportService } from '../engine/ExportService';

interface VersionManagerViewProps {
  storage: StorageService;
  onNavigateToTimetable: () => void;
  onOpenFirebase?: () => void;
}

export const VersionManagerView: React.FC<VersionManagerViewProps> = ({
  storage,
  onNavigateToTimetable,
  onOpenFirebase,
}) => {
  const [db, setDb] = useState(() => storage.getDB());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setDb({ ...storage.getDB() });
    });
    return () => unsub();
  }, [storage]);

  const versions = db.timetableVersions || [];
  const entries = db.timetableEntries || [];
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isConfirmClearAllOpen, setIsConfirmClearAllOpen] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleActivate = (id: string) => {
    storage.activateTimetableVersion(id);
    showToast('✅ Đã kích hoạt phiên bản Thời khóa biểu này làm bản chính thức!');
    setTimeout(() => onNavigateToTimetable(), 500);
  };

  const handleClone = (v: TimetableVersion) => {
    const newVersion: TimetableVersion = {
      ...v,
      id: `ver-${Date.now()}`,
      version_code: `${v.version_code}-Copy`,
      version_name: `${v.version_name} (Bản sao)`,
      created_at: new Date().toISOString(),
    };
    const versionEntries = storage.getTimetableEntries(v.id).map((e) => ({
      ...e,
      id: `entry-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      version_id: newVersion.id,
    }));
    storage.saveTimetableVersion(newVersion, versionEntries);
    showToast(`✅ Đã nhân bản phiên bản "${v.version_name}" thành công!`);
  };

  const handleDelete = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa phiên bản Thời khóa biểu này?')) {
      storage.deleteTimetableVersion(id);
      showToast('Đã xóa phiên bản TKB.');
    }
  };

  const handleClearAll = () => {
    const res = storage.clearAllTimetableData();
    setIsConfirmClearAllOpen(false);
    showToast(`🗑️ Đã làm sạch toàn bộ dữ liệu TKB (${res.clearedVersions} phiên bản, ${res.clearedEntries} tiết đã xóa). Sẵn sàng xếp mới!`);
  };

  const handlePruneStorage = () => {
    if (versions.length <= 1) {
      showToast('Bộ nhớ đã được tối ưu, chỉ còn 1 phiên bản chính.');
      return;
    }
    const activeVer = versions.find((v) => v.is_active) || versions[0];
    const removedCount = versions.length - 1;
    // Keep only active version
    versions.forEach((v) => {
      if (v.id !== activeVer.id) {
        storage.deleteTimetableVersion(v.id);
      }
    });
    showToast(`🧹 Đã dọn dẹp ${removedCount} phiên bản cũ, giải phóng bộ nhớ Storage thành công!`);
  };

  const handleExport = (v: TimetableVersion) => {
    ExportService.exportFullSchoolExcel(storage, { versionId: v.id });
    showToast('📊 Đã xuất file Excel TKB toàn trường!');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600" />
            <span>QUẢN LÝ & LÀM SẠCH CÁC PHIÊN BẢN THỜI KHÓA BIỂU</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Lưu vết lịch sử các lần xếp lịch, dọn dẹp dữ liệu cũ trước khi xếp lại, giải phóng bộ nhớ và khôi phục bản lưu
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setIsConfirmClearAllOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            title="Xóa toàn bộ tiết đã xếp để xếp lại từ đầu sạch sẽ"
          >
            <Trash2 className="w-4 h-4" />
            <span>Làm sạch dữ liệu TKB cũ</span>
          </button>

          <button
            onClick={handlePruneStorage}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors cursor-pointer"
            title="Xóa các phiên bản cũ không kích hoạt để giảm dung lượng dữ liệu Firestore"
          >
            <HardDrive className="w-4 h-4 text-slate-500" />
            <span>Dọn dẹp bộ nhớ ({versions.length} bản lưu)</span>
          </button>

          {onOpenFirebase && (
            <button
              onClick={onOpenFirebase}
              className="inline-flex items-center gap-2 px-3.5 py-2 bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-semibold text-xs rounded-lg shadow-sm transition-all cursor-pointer"
            >
              <Cloud className="w-4 h-4" />
              <span>Đồng bộ Đám mây</span>
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Storage & Version Metrics Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tổng số phiên bản TKB</span>
          <p className="text-2xl font-black text-slate-900 mt-1">{versions.length}</p>
          <p className="text-xs text-slate-500 mt-0.5">
            {versions.filter((v) => v.is_active).length} phiên bản đang áp dụng
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Tổng số tiết đã xếp trong bộ nhớ</span>
          <p className="text-2xl font-black text-blue-600 mt-1">{entries.length} tiết</p>
          <p className="text-xs text-slate-500 mt-0.5">
            Phục vụ {db.classes.length} lớp học toàn trường
          </p>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-2xs">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Trạng thái bộ nhớ LocalStorage</span>
          <div className="flex items-center gap-2 mt-1">
            <div className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
            <span className="text-sm font-bold text-emerald-700">Tự động tối ưu dung lượng</span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Tối đa 6 phiên bản lưu trữ an toàn
          </p>
        </div>
      </div>

      {/* Version List */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {versions.map((v) => {
          const vEntriesCount = entries.filter((e) => e.version_id === v.id).length;
          return (
            <div
              key={v.id}
              className={`p-5 rounded-2xl border transition-all ${
                v.is_active
                  ? 'bg-blue-50/40 border-blue-300 shadow-md ring-2 ring-blue-500/20'
                  : 'bg-white border-slate-200 shadow-2xs hover:shadow-md'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full text-xs font-extrabold bg-blue-100 text-blue-800">
                      {v.version_code}
                    </span>
                    <h3 className="font-extrabold text-sm text-slate-900">{v.version_name}</h3>
                    {v.is_active && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                        Đang áp dụng
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{v.description || 'Xếp lịch tự động'}</p>
                </div>

                <div className="text-right">
                  <div className="text-lg font-black text-blue-600">{v.score || 100} đ</div>
                  <div className="text-[10px] text-slate-400">{vEntriesCount} tiết</div>
                </div>
              </div>

              {/* Metrics Grid */}
              {v.metrics && (
                <div className="grid grid-cols-3 gap-2 mt-4 pt-3 border-t border-slate-100 text-center text-xs">
                  <div className="bg-white/80 p-2 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 block">Tỷ lệ hoàn thành</span>
                    <strong className="text-emerald-600 font-bold">{v.metrics.completion_percentage}%</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 block">Tiết trống GV</span>
                    <strong className="text-slate-700 font-bold">{v.metrics.total_teacher_window_gaps}</strong>
                  </div>
                  <div className="bg-white/80 p-2 rounded-lg border border-slate-100">
                    <span className="text-[10px] text-slate-400 block">Xung đột</span>
                    <strong className={v.metrics.total_conflicts === 0 ? 'text-emerald-600 font-bold' : 'text-red-600 font-bold'}>
                      {v.metrics.total_conflicts}
                    </strong>
                  </div>
                </div>
              )}

              {/* Action Toolbar */}
              <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100 text-xs">
                <span className="text-[11px] text-slate-400">
                  {new Date(v.created_at).toLocaleDateString('vi-VN')} {new Date(v.created_at).toLocaleTimeString('vi-VN')}
                </span>

                <div className="flex items-center gap-1.5">
                  {!v.is_active && (
                    <button
                      onClick={() => handleActivate(v.id)}
                      className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg transition-colors cursor-pointer"
                    >
                      Kích hoạt
                    </button>
                  )}
                  <button
                    onClick={() => handleExport(v)}
                    title="Xuất file Excel TKB"
                    className="p-1.5 text-slate-600 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleClone(v)}
                    title="Nhân bản phiên bản này"
                    className="p-1.5 text-slate-600 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Copy className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => handleDelete(v.id)}
                    title="Xóa phiên bản này"
                    className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {versions.length === 0 && (
        <div className="text-center py-12 bg-white rounded-2xl border border-dashed border-slate-300 p-6">
          <History className="w-12 h-12 text-slate-400 mx-auto mb-3" />
          <h3 className="text-sm font-bold text-slate-700">Dữ liệu thời khóa biểu đang hoàn toàn sạch</h3>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            Chưa có phiên bản TKB nào được lưu. Hãy chuyển đến mục "Xếp TKB tự động" để tiến hành xếp mới.
          </p>
        </div>
      )}

      {/* Confirmation Modal: Clear All Timetables */}
      {isConfirmClearAllOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
              <Trash2 className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-slate-900 text-center mb-2">
              LÀM SẠCH TOÀN BỘ DỮ LIỆU TKB ĐÃ TẠO?
            </h3>

            <p className="text-xs text-slate-600 text-center mb-4">
              Thao tác này sẽ xóa sạch tất cả {versions.length} phiên bản và {entries.length} tiết học đã xếp trước đó để bạn có một bảng TKB mới hoàn toàn.
              <br />
              <strong className="text-emerald-700 block mt-2">
                ✓ An toàn: Giữ nguyên toàn bộ Danh sách Giáo viên, Lớp học, Môn học, Phân công chuyên môn (PCCM) và Tiết cố định.
              </strong>
            </p>

            <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
              <button
                type="button"
                onClick={() => setIsConfirmClearAllOpen(false)}
                className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg text-xs cursor-pointer"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                onClick={handleClearAll}
                className="px-4 py-2 font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg text-xs shadow-sm cursor-pointer"
              >
                Xác nhận Làm Sạch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
