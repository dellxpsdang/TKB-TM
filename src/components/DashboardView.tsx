import React, { useState } from 'react';
import {
  Sparkles,
  GraduationCap,
  Users,
  BookOpen,
  DoorOpen,
  AlertTriangle,
  CheckCircle2,
  Clock,
  CalendarCheck,
  FileSpreadsheet,
  Layers,
  ArrowRight,
  Trash2,
} from 'lucide-react';
import { StorageService } from '../db/storage';
import { DiagnosticItem, TimetableVersion } from '../types';
import { ExportService } from '../engine/ExportService';

interface DashboardViewProps {
  storage: StorageService;
  onNavigate: (tab: any, item?: DiagnosticItem) => void;
  onOpenAutoScheduler: () => void;
  diagnostics: DiagnosticItem[];
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  storage,
  onNavigate,
  onOpenAutoScheduler,
  diagnostics,
}) => {
  const [clearMessage, setClearMessage] = useState<string | null>(null);
  const db = storage.getDB();
  const classes = db.classes;
  const teachers = db.teachers;
  const subjects = db.subjects;
  const rooms = db.rooms;
  const assignments = db.teachingAssignments;
  const activeVersion = db.timetableVersions.find((v) => v.is_active);
  const displayedVersion = activeVersion || db.timetableVersions[0];
  const entries = storage.getTimetableEntries(displayedVersion?.id);

  const assignedRequirementTotal = assignments.filter((assignment) => assignment.active).reduce((sum, assignment) => {
    const subject = subjects.find((item) => item.id === assignment.subject_id);
    if (!subject || subject.subject_code?.toUpperCase() === 'SHL' || subject.subject_name.toLowerCase().includes('sinh hoạt lớp')) return sum;
    const requirement = db.teachingRequirements.find((item) => item.assignment_id === assignment.id);
    const requiredPeriods = requirement?.periods_per_cycle ?? assignment.periods_per_week;
    const isTin = subject.id === 'sub-tin' || subject.subject_code?.toUpperCase() === 'TIN' || subject.subject_name.toLowerCase().includes('tin');
    // Each alternating-week TIN lesson occupies two timetable periods.
    return sum + (isTin ? 2 : requiredPeriods);
  }, 0);
  const totalRequiredPeriods = displayedVersion?.metrics.total_periods_required || assignedRequirementTotal;
  const totalScheduled = displayedVersion?.metrics.total_periods_scheduled ?? entries.length;
  const completionPercentage = totalRequiredPeriods > 0 ? Math.min(100, Math.round((totalScheduled / totalRequiredPeriods) * 100)) : 0;

  const errorCount = diagnostics.filter((d) => d.level === 'ERROR').length;
  const warningCount = diagnostics.filter((d) => d.level === 'WARNING').length;

  const handleClearTimetable = () => {
    if (db.timetableEntries.length === 0 && db.timetableVersions.length === 0) {
      setClearMessage('Hiện không có thời khóa biểu nào cần làm sạch.');
      return;
    }
    if (!window.confirm(`Xóa toàn bộ thời khóa biểu hiện có? Thao tác này xóa ${db.timetableEntries.length} tiết và ${db.timetableVersions.length} phiên bản; dữ liệu lớp, giáo viên và phân công vẫn được giữ.`)) return;
    const result = storage.clearAllTimetableData();
    setClearMessage(`Đã làm sạch ${result.clearedEntries} tiết và ${result.clearedVersions} phiên bản thời khóa biểu.`);
  };

  return (
    <div className="space-y-6">
      {/* Hero Banner */}
      <div className="bg-gradient-to-r from-sky-100 via-blue-50 to-indigo-100 rounded-2xl p-5 sm:p-6 text-slate-800 shadow-sm border border-blue-100 relative overflow-hidden">
        <div className="absolute right-0 top-0 bottom-0 opacity-[0.12] pointer-events-none flex items-center pr-10">
          <Sparkles className="w-72 h-72 text-blue-500" />
        </div>

        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-white/70 text-blue-800 border border-blue-200">
            <Sparkles className="w-3 h-3" />
            <span>Thuật toán CSP & Tối ưu hóa Ràng buộc Đa mục tiêu</span>
          </div>

          <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900">
            Hệ thống Quản lý & Xếp Thời Khóa Biểu THCS
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
            Tự động xếp lịch thông minh: Giảm tối đa ngày học cả ngày cho học sinh, giảm tiết trống của giáo viên, tuân thủ chặt chẽ chu kỳ tuần chẵn/lẻ, phòng bộ môn và các tiết cố định theo chuẩn GDPT 2018.
          </p>

          <div className="pt-1 flex flex-wrap gap-2">
            <button
              onClick={onOpenAutoScheduler}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold text-[11px] rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>BẮT ĐẦU XẾP TKB TỰ ĐỘNG</span>
            </button>

            <button
              onClick={() => onNavigate('class_timetable')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/70 hover:bg-white text-slate-700 font-semibold text-[11px] rounded-lg border border-blue-200 transition-colors cursor-pointer"
            >
              <span>Xem & Kéo thả TKB</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => onNavigate('master_timetable')}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/70 hover:bg-white text-slate-700 font-semibold text-[11px] rounded-lg border border-blue-200 transition-colors cursor-pointer"
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              <span>Xem TKB toàn trường</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={handleClearTimetable}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/50 hover:bg-rose-50 text-rose-700 font-semibold text-[11px] rounded-lg border border-rose-200 transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Làm sạch thời khóa biểu</span>
            </button>

          </div>
        </div>
      </div>

      {clearMessage && <div role="status" className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-900">{clearMessage}</div>}

      {/* Main KPI Stats Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-6">
        {/* KPI 1 */}
        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tổng số Lớp học</p>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">{classes.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Khối 6, 7, 8, 9</p>
          </div>
          <div className="hidden sm:flex w-12 h-12 rounded-xl bg-blue-50 text-blue-600 items-center justify-center">
            <GraduationCap className="w-6 h-6" />
          </div>
        </div>

        {/* KPI 2 */}
        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tổng Giáo viên</p>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">{teachers.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Tất cả tổ bộ môn</p>
          </div>
          <div className="hidden sm:flex w-12 h-12 rounded-xl bg-indigo-50 text-indigo-600 items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        {/* KPI 3 */}
        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Phòng & Bộ môn</p>
            <p className="text-2xl sm:text-3xl font-black text-slate-900 mt-1">{rooms.length}</p>
            <p className="text-xs text-slate-500 mt-0.5">Phòng máy, Sân, Lab</p>
          </div>
          <div className="hidden sm:flex w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 items-center justify-center">
            <DoorOpen className="w-6 h-6" />
          </div>
        </div>

        {/* KPI 4 */}
        <div className="bg-white p-3 sm:p-5 rounded-xl border border-slate-200 shadow-2xs flex items-center justify-between gap-2">
          <div>
            <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">Tỷ lệ tiết đã xếp</p>
            <p className="text-2xl sm:text-3xl font-black text-blue-600 mt-1">{completionPercentage}%</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {totalScheduled}/{totalRequiredPeriods} tiết
            </p>
            {displayedVersion && !displayedVersion.is_active && (
              <p className="text-[10px] font-bold text-amber-700 mt-1">Bản nháp — chưa đạt kiểm định</p>
            )}
          </div>
          <div className="hidden sm:flex w-12 h-12 rounded-xl bg-amber-50 text-amber-600 items-center justify-center">
            <CalendarCheck className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Quick Access: Quy tắc chéo môn đi kèm & Tin học tuần chẵn/lẻ */}
      <div className="bg-gradient-to-r from-indigo-50 via-teal-50 to-blue-50 border border-indigo-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-xs sm:text-sm text-slate-900">
              Quy tắc Chéo môn đi kèm & Tin học học tuần Chẵn / Lẻ theo khối
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Tin học 2 tiết cách tuần (K6,9 lẻ; K7,8 chẵn) • GDTC 2 tiết mọi tuần; khi có Tin, hai môn liền nhau và đổi thứ tự giữa các lớp.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => onNavigate('fixed_periods')}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-xs transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <span>Thiết lập Chéo môn & Tin chẵn/lẻ</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Scheduler Metrics & Quality Indicators (Step 28 in brief) */}
      {activeVersion && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-slate-900">
                  Chỉ số Chất lượng Thời Khóa Biểu Hiện Tại ({activeVersion.version_code})
                </h2>
                <span className="px-2 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-800 rounded-full">
                  Đang hoạt động
                </span>
              </div>
              <p className="text-xs text-slate-500">{activeVersion.version_name}</p>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">Điểm tối ưu:</span>
              <span className="px-2.5 py-1 rounded-lg text-sm font-black bg-blue-600 text-white shadow-2xs">
                {activeVersion.score}/100
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pt-2">
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-medium text-slate-500">Ngày học cả ngày TB/Lớp</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {activeVersion.metrics.average_full_days_per_class} ngày/tuần
              </p>
              <p className="text-[11px] text-emerald-600 font-medium mt-0.5">✓ Đã gom môn chiều tối ưu</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-medium text-slate-500">Tiết trống giáo viên</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {activeVersion.metrics.total_teacher_window_gaps} tiết
              </p>
              <p className="text-[11px] text-blue-600 font-medium mt-0.5">✓ Tối thiểu hóa thời gian chờ</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-medium text-slate-500">Tiết rời / đơn lẻ</p>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {activeVersion.metrics.total_isolated_periods} tiết
              </p>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">Hạn chế giáo viên lên 1 tiết</p>
            </div>

            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
              <p className="text-xs font-medium text-slate-500">Số xung đột (Hard conflicts)</p>
              <p
                className={`text-xl font-bold mt-1 ${
                  activeVersion.metrics.total_conflicts === 0 ? 'text-emerald-600' : 'text-red-600'
                }`}
              >
                {activeVersion.metrics.total_conflicts} xung đột
              </p>
              <p className="text-[11px] text-slate-500 font-medium mt-0.5">
                {activeVersion.metrics.total_conflicts === 0 ? '✓ Tuyệt đối không trùng lịch' : 'Cần xử lý'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Flight Health Check Summary */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">Kiểm tra Tính sẵn sàng của Dữ liệu (Pre-flight Check)</h2>
            {errorCount > 0 ? (
              <span className="px-2 py-0.5 text-xs font-bold bg-red-100 text-red-700 rounded-full">
                {errorCount} lỗi nghiêm trọng
              </span>
            ) : warningCount > 0 ? (
              <span className="px-2 py-0.5 text-xs font-bold bg-amber-100 text-amber-700 rounded-full">
                {warningCount} cảnh báo
              </span>
            ) : (
              <span className="px-2 py-0.5 text-xs font-bold bg-emerald-100 text-emerald-700 rounded-full">
                Dữ liệu hoàn hảo
              </span>
            )}
          </div>
          <button
            onClick={() => onNavigate('diagnostics')}
            className="text-xs font-semibold text-blue-600 hover:text-blue-800"
          >
            Xem toàn bộ chẩn đoán →
          </button>
        </div>

        <div className="space-y-2">
          {diagnostics.slice(0, 4).map((item, idx) => (
            <div
              key={`diag-${item.id}-${idx}`}
              className={`p-3.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
                item.level === 'ERROR'
                  ? 'bg-red-50/50 border-red-200 text-red-900'
                  : item.level === 'WARNING'
                  ? 'bg-amber-50/50 border-amber-200 text-amber-900'
                  : 'bg-emerald-50/50 border-emerald-200 text-emerald-900'
              }`}
            >
              <div className="flex items-start gap-3 flex-1 min-w-0">
                {item.level === 'ERROR' ? (
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                ) : item.level === 'WARNING' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div className="min-w-0">
                  <p className="font-bold truncate">{item.title}</p>
                  <p className="text-slate-600 mt-0.5 line-clamp-1">{item.description}</p>
                </div>
              </div>

              {item.level !== 'VALID' && (
                <button
                  onClick={() => {
                    const cat = item.category?.toLowerCase() || '';
                    if (cat.includes('lớp') || cat.includes('quỹ thời gian')) {
                      onNavigate('classes');
                    } else if (cat.includes('giáo viên') || cat.includes('giờ rảnh') || cat.includes('nghỉ')) {
                      onNavigate('teacher_availability', item);
                    } else if (cat.includes('phòng')) {
                      onNavigate('rooms');
                    } else if (cat.includes('phân công') || cat.includes('môn học')) {
                      onNavigate('assignments');
                    } else if (cat.includes('tiết cố định') || cat.includes('chéo')) {
                      onNavigate('fixed_periods');
                    } else if (cat.includes('xung đột') || cat.includes('tkb')) {
                      onNavigate('master_timetable');
                    } else {
                      onNavigate('diagnostics');
                    }
                  }}
                  className={`px-2.5 py-1 rounded-md font-bold text-white text-[11px] shrink-0 cursor-pointer shadow-2xs hover:scale-105 transition-all flex items-center gap-1 ${
                    item.level === 'ERROR'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  <span>⚡ Sửa ngay</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
