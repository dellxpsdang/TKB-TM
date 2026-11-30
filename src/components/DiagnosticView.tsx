import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  RotateCcw,
  Sparkles,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { DiagnosticItem } from '../types';
import { StorageService } from '../db/storage';
import { DiagnosticService } from '../engine/DiagnosticService';

interface DiagnosticViewProps {
  storage: StorageService;
  onNavigate: (tab: any, item?: DiagnosticItem) => void;
  onOpenAutoScheduler: () => void;
  readOnly?: boolean;
}

export const DiagnosticView: React.FC<DiagnosticViewProps> = ({
  storage,
  onNavigate,
  onOpenAutoScheduler,
  readOnly = false,
}) => {
  const [items, setItems] = useState<DiagnosticItem[]>(() => DiagnosticService.runPreFlightCheck(storage));
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);

  const handleRecheck = () => {
    const updated = DiagnosticService.runPreFlightCheck(storage);
    setItems(updated);
    setLastCheckedAt(new Date());
  };

  const errorItems = items.filter((i) => i.level === 'ERROR');
  const warningItems = items.filter((i) => i.level === 'WARNING');
  const validItems = items.filter((i) => i.level === 'VALID');

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-black text-slate-900 flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-amber-500" />
            <span>KIỂM TRA DỮ LIỆU & CHẨN ĐOÁN TIỀN KHẢ THI (PRE-FLIGHT DIAGNOSTICS)</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Tự động rà soát phát hiện giáo viên quá tải, thiếu phòng học, thiếu giờ rảnh, xung đột trước khi tiến hành xếp TKB
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleRecheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Kiểm tra lại dữ liệu</span>
          </button>
          {lastCheckedAt && (
            <span className="text-[11px] text-slate-500" role="status" aria-live="polite">
              Đã kiểm tra lúc {lastCheckedAt.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          )}

          {!readOnly && errorItems.length === 0 && (
            <button
              onClick={onOpenAutoScheduler}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-extrabold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-lg shadow-sm transition-all hover:scale-105 cursor-pointer"
            >
              <Sparkles className="w-4 h-4 animate-pulse" />
              <span>Xếp TKB Ngay</span>
            </button>
          )}
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-red-100 text-red-600 flex items-center justify-center font-bold text-lg">
            {errorItems.length}
          </div>
          <div>
            <p className="text-xs font-bold text-red-900">🔴 Lỗi Nghiêm Trọng (Errors)</p>
            <p className="text-[11px] text-red-700 mt-0.5">Bắt buộc phải sửa trước khi xếp lịch</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center font-bold text-lg">
            {warningItems.length}
          </div>
          <div>
            <p className="text-xs font-bold text-amber-900">🟡 Cảnh Báo (Warnings)</p>
            <p className="text-[11px] text-amber-700 mt-0.5">Có thể ảnh hưởng chất lượng xếp lịch</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-emerald-100 text-emerald-600 flex items-center justify-center font-bold text-lg">
            {validItems.length}
          </div>
          <div>
            <p className="text-xs font-bold text-emerald-900">🟢 Hợp Lệ (Passed)</p>
            <p className="text-[11px] text-emerald-700 mt-0.5">Dữ liệu sẵn sàng</p>
          </div>
        </div>
      </div>

      {/* Item List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
        <h3 className="text-sm font-bold text-slate-900 uppercase tracking-wider">
          DANH SÁCH CHI TIẾT CÁC HẠNG MỤC KIỂM TRA:
        </h3>

        <div className="space-y-3">
          {items.map((item, idx) => (
            <div
              key={`diag-item-${item.id}-${idx}`}
              className={`p-4 rounded-xl border text-xs flex items-start justify-between gap-4 transition-all ${
                item.level === 'ERROR'
                  ? 'bg-red-50/50 border-red-200 text-red-950'
                  : item.level === 'WARNING'
                  ? 'bg-amber-50/50 border-amber-200 text-amber-950'
                  : 'bg-emerald-50/50 border-emerald-200 text-emerald-950'
              }`}
            >
              <div className="flex items-start gap-3">
                {item.level === 'ERROR' ? (
                  <AlertCircle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                ) : item.level === 'WARNING' ? (
                  <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-sm">{item.title}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        item.level === 'ERROR'
                          ? 'bg-red-100 text-red-800'
                          : item.level === 'WARNING'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {item.category}
                    </span>
                  </div>
                  <p className="text-slate-600 mt-1 leading-relaxed font-medium">{item.description}</p>
                  {item.suggestedAction && (
                    <p className="mt-2 text-blue-700 font-bold flex items-center gap-1">
                      <span>💡 Gợi ý xử lý:</span>
                      <span>{item.suggestedAction}</span>
                    </p>
                  )}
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
                      onNavigate('assignments');
                    }
                  }}
                  className={`px-3 py-1.5 rounded-lg font-bold text-white text-xs shrink-0 cursor-pointer shadow-xs transition-all hover:scale-105 flex items-center gap-1 ${
                    item.level === 'ERROR'
                      ? 'bg-red-600 hover:bg-red-700'
                      : 'bg-amber-600 hover:bg-amber-700'
                  }`}
                >
                  <span>⚡ Sửa ngay</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
