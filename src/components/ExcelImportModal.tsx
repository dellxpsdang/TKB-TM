import React, { useEffect, useState } from 'react';
import {
  Upload,
  FileSpreadsheet,
  CheckCircle2,
  AlertTriangle,
  X,
  Check,
  Download,
} from 'lucide-react';
import { ExcelImportService, ImportPreviewResult } from '../engine/ExcelImportService';
import { StorageService } from '../db/storage';

interface ExcelImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  importType: ImportPreviewResult['type'];
  storage: StorageService;
  onSuccess: () => void;
}

export const ExcelImportModal: React.FC<ExcelImportModalProps> = ({
  isOpen,
  onClose,
  importType,
  storage,
  onSuccess,
}) => {
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [preview, setPreview] = useState<ImportPreviewResult | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setPreview(null);
      setSaveError(null);
      setIsSaving(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const typeLabels: Record<ImportPreviewResult['type'], string> = {
    TEACHERS: 'Danh sách Giáo viên',
    CLASSES: 'Danh sách Lớp học',
    SUBJECTS: 'Danh sách Môn học',
    ROOMS: 'Danh sách Phòng học',
    ASSIGNMENTS: 'Phân công Chuyên môn',
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsLoading(true);
    setSaveError(null);
    try {
      const result = await ExcelImportService.parseExcelFile(file, importType, storage);
      setPreview(result);
    } catch (err) {
      console.error(err);
      alert('Không thể đọc file Excel. Vui lòng kiểm tra định dạng!');
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!preview || preview.validRows.length === 0) return;
    setIsSaving(true);
    setSaveError(null);
    try {
      ExcelImportService.applyImport(preview, storage);
      await storage.waitForPendingWrites();
      const persistenceError = storage.getPersistenceError();
      if (persistenceError) {
        setSaveError(`Đã đọc được dữ liệu nhưng chưa đồng bộ lên cơ sở dữ liệu: ${persistenceError}`);
        return;
      }
      onSuccess();
      onClose();
    } catch (err) {
      setSaveError(`Không thể lưu dữ liệu import: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
        {/* Header */}
        <div className="p-5 border-b border-blue-100 bg-gradient-to-r from-blue-50 to-sky-50 text-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
            <h2 className="text-base font-bold">IMPORT EXCEL: {typeLabels[importType].toUpperCase()}</h2>
          </div>
          <button onClick={onClose} className="p-1 rounded text-slate-400 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-4 overflow-y-auto flex-1 text-xs">
          {/* Download Template Banner */}
          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 text-emerald-950">
            <div>
              <p className="font-bold text-xs flex items-center gap-1.5 text-emerald-900">
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                <span>Bạn chưa có file mẫu chuẩn để nhập liệu?</span>
              </p>
              <p className="text-[11px] text-emerald-800 mt-0.5">
                Tải file Excel mẫu với cấu trúc chuẩn và dữ liệu mẫu hướng dẫn chi tiết.
              </p>
            </div>
            <button
              type="button"
              onClick={() => ExcelImportService.downloadTemplateByType(importType, storage)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Tải file Excel mẫu (.xlsx)</span>
            </button>
          </div>

          {/* File Upload Drop Area */}
          <div className="p-6 border-2 border-dashed border-slate-300 rounded-xl text-center hover:bg-slate-50 transition-colors">
            <Upload className="w-8 h-8 text-slate-400 mx-auto mb-2" />
            <p className="font-bold text-slate-800 text-sm">Chọn file Excel (.xlsx / .xls)</p>
            <p className="text-slate-500 mt-1">Hệ thống sẽ đọc dữ liệu, kiểm tra tính hợp lệ và hiển thị bản xem trước.</p>
            <input
              type="file"
              accept=".xlsx, .xls, .csv"
              onChange={handleFileUpload}
              className="mt-3 block mx-auto text-xs text-slate-600 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700 hover:file:bg-blue-100 cursor-pointer"
            />
          </div>

          {/* Preview Panel */}
          {preview && (
            <div className="space-y-3 pt-2">
              {preview.message && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900">
                  <p className="font-semibold">{preview.message}</p>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900 text-sm">Kết quả kiểm tra dữ liệu file:</span>
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold">
                    ✓ {preview.validRows.length} dòng hợp lệ
                  </span>
                  {preview.invalidRows.length > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-red-100 text-red-800 font-bold">
                      ✕ {preview.invalidRows.length} dòng lỗi
                    </span>
                  )}
                </div>
              </div>

              {/* Invalid Rows alert */}
              {preview.invalidRows.length > 0 && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-xl space-y-1 text-red-900">
                  <p className="font-bold flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                    <span>Các dòng có lỗi không thể import:</span>
                  </p>
                  <ul className="list-disc list-inside space-y-0.5 text-[11px] text-slate-700">
                    {preview.invalidRows.slice(0, 5).map((inv, idx) => (
                      <li key={idx}>
                        Dòng {inv.row}: {inv.errors.join(', ')}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Valid rows preview table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden max-h-48 overflow-y-auto">
                <table className="w-full text-left">
                  <thead className="bg-slate-100 text-slate-700 font-bold border-b border-slate-200">
                    <tr>
                      <th className="p-2">#</th>
                      <th className="p-2">Thông tin hợp lệ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {preview.validRows.slice(0, 10).map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50">
                        <td className="p-2 text-slate-400">{idx + 1}</td>
                        <td className="p-2 font-mono text-[11px]">{JSON.stringify(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {saveError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900">
              <p className="font-bold flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-red-600" />
                Chưa đồng bộ dữ liệu
              </p>
              <p className="mt-1 text-[11px]">{saveError}</p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <button onClick={onClose} className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900">
            Hủy
          </button>
          <button
            onClick={handleConfirmImport}
            disabled={!preview || preview.validRows.length === 0 || isSaving}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>{isSaving ? 'Đang đồng bộ...' : `Xác nhận Import (${preview ? preview.validRows.length : 0} mục)`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
