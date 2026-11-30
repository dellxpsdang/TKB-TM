import React, { useRef, useState } from 'react';
import { Download, Upload, Database, AlertTriangle } from 'lucide-react';
import type { StorageService, AppDatabase } from '../db/storage';

interface BackupModalProps {
  storage: StorageService;
  onClose: () => void;
  onRestored: () => void;
}

function isDatabase(value: unknown): value is AppDatabase {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<AppDatabase>;
  return !!candidate.schoolSettings && Array.isArray(candidate.classes) &&
    Array.isArray(candidate.teachers) && Array.isArray(candidate.subjects) &&
    Array.isArray(candidate.timetableEntries);
}

export const BackupModal: React.FC<BackupModalProps> = ({ storage, onClose, onRestored }) => {
  const fileInput = useRef<HTMLInputElement>(null);
  const [backupCandidate, setBackupCandidate] = useState<AppDatabase | null>(null);
  const [fileName, setFileName] = useState('');
  const [message, setMessage] = useState('');

  const handleExport = () => {
    const blob = new Blob([storage.exportFullBackup()], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tkb-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const handleFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setBackupCandidate(null);
    setMessage('');
    if (!file) return;
    setFileName(file.name);
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!isDatabase(parsed)) {
        setMessage('File không đúng định dạng bản sao lưu TKB hoặc thiếu dữ liệu cốt lõi.');
        return;
      }
      setBackupCandidate(parsed);
    } catch {
      setMessage('Không thể đọc file JSON này.');
    }
  };

  const handleRestore = () => {
    if (!backupCandidate) return;
    if (!window.confirm(`Khôi phục bản sao lưu ${fileName}? Dữ liệu hiện tại trong Firestore sẽ được thay thế.`)) return;
    if (!storage.restoreDatabase(backupCandidate)) {
      setMessage('Không thể khôi phục bản sao lưu.');
      return;
    }
    onRestored();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-slate-950/60 p-4">
      <section className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-2xl">
        <div className="mb-5 flex items-center gap-3">
          <div className="rounded-xl bg-blue-50 p-3 text-blue-700"><Database className="h-5 w-5" /></div>
          <div>
            <h2 className="text-lg font-bold text-slate-900">Sao lưu và khôi phục dữ liệu</h2>
            <p className="text-sm text-slate-500">Bản sao gồm cấu hình, dữ liệu trường và các phiên bản thời khóa biểu.</p>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <button onClick={handleExport} className="flex items-center justify-center gap-2 rounded-xl border border-blue-200 bg-blue-50 p-4 text-sm font-semibold text-blue-800 hover:bg-blue-100">
            <Download className="h-4 w-4" /> Tải bản sao lưu JSON
          </button>
          <button onClick={() => fileInput.current?.click()} className="flex items-center justify-center gap-2 rounded-xl border border-slate-300 p-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            <Upload className="h-4 w-4" /> Chọn file để khôi phục
          </button>
          <input ref={fileInput} type="file" accept="application/json,.json" onChange={handleFile} className="hidden" />
        </div>

        {backupCandidate && <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <div className="flex items-start gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div>
            <p className="font-semibold">Sẵn sàng khôi phục: {fileName}</p>
            <p className="mt-1">{backupCandidate.schoolSettings.school_name} · {backupCandidate.schoolSettings.school_year} · {backupCandidate.classes.length} lớp · {backupCandidate.teachers.length} giáo viên · {backupCandidate.timetableVersions?.length || 0} phiên bản.</p>
            <p className="mt-2">Xác nhận sẽ thay thế dữ liệu hiện tại trong Firestore.</p>
          </div></div>
        </div>}
        {message && <p role="status" className="mt-3 text-sm text-red-600">{message}</p>}

        <div className="mt-6 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Đóng</button>
          <button disabled={!backupCandidate} onClick={handleRestore} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50">Khôi phục và thay thế</button>
        </div>
      </section>
    </div>
  );
};
