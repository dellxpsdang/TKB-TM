import React from 'react';
import {
  Calendar,
  FileSpreadsheet,
  Sparkles,
  Menu,
  Cloud,
  KeyRound,
  Database,
  LogOut,
} from 'lucide-react';
import { UserRole } from '../types';
import { StorageService } from '../db/storage';

interface NavbarProps {
  currentRole: UserRole;
  onOpenAutoScheduler: () => void;
  onOpenExport: () => void;
  onOpenFirebase: () => void;
  onOpenBackup: () => void;
  onOpenAccount: () => void;
  onLogout: () => void;
  onToggleMobileMenu: () => void;
  storage: StorageService;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentRole,
  onOpenAutoScheduler,
  onOpenExport,
  onOpenFirebase,
  onOpenBackup,
  onOpenAccount,
  onLogout,
  onToggleMobileMenu,
  storage,
}) => {
  const school = storage.getSchoolSettings();

  return (
    <header className="bg-white border-b border-slate-200 sticky top-0 z-30 shadow-xs">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-14 sm:h-16 gap-1.5 sm:gap-2">
          {/* Left: Mobile hamburger + Logo & School info */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            {/* Hamburger Button for Mobile */}
            <button
              onClick={onToggleMobileMenu}
              className="lg:hidden p-2 -ml-1 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              aria-label="Mở danh mục menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
              <Calendar className="w-4 h-4 sm:w-5 h-5" />
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 sm:gap-2">
                <span className="font-extrabold text-slate-900 tracking-tight text-sm sm:text-base truncate">
                  {school.school_name}
                </span>
                <span className="shrink-0 inline-flex items-center px-1.5 py-0.2 rounded text-[10px] sm:text-xs font-semibold bg-blue-50 text-blue-700 border border-blue-200">
                  THCS
                </span>
              </div>
              <p className="text-[11px] text-slate-500 hidden sm:block truncate">
                Năm học {school.school_year} • Học kỳ {school.semester} • GDPT 2018
              </p>
            </div>
          </div>

          {/* Right: Actions and signed-in account */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {/* Export Modal trigger button */}
            <button
              onClick={onOpenExport}
              title="Tùy chọn Xuất Excel / In ấn theo buổi học (Sáng / Chiều / Môn khác)"
              aria-label="Xuất thời khóa biểu"
              className="inline-flex items-center gap-1 px-2 sm:px-3 py-2 sm:py-1.5 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="hidden md:inline">Xuất TKB (Sáng/Chiều)</span>
              <span className="hidden sm:inline md:hidden">Xuất TKB</span>
            </button>

            {currentRole === 'ADMIN' && <>
              <button onClick={onOpenBackup} title="Sao lưu hoặc khôi phục dữ liệu" aria-label="Sao lưu hoặc khôi phục dữ liệu" className="inline-flex items-center gap-1 px-2 py-2 sm:py-1.5 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg">
                <Database className="h-4 w-4" /><span className="hidden lg:inline">Sao lưu</span>
              </button>
              <button onClick={onOpenFirebase} title="Đồng bộ và lưu trữ Firebase" aria-label="Đồng bộ và lưu trữ Firebase" className="inline-flex items-center gap-1 px-2 py-2 sm:py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg">
                <Cloud className="h-4 w-4" /><span className="hidden lg:inline">Đám mây</span>
              </button>
            </>}

            {/* Auto Schedule CTA */}
            {currentRole !== 'VIEWER' && (
              <button
                onClick={onOpenAutoScheduler}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-lg shadow-sm shadow-blue-500/30 transition-all cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                <span>Xếp TKB</span>
              </button>
            )}

            <span className="hidden sm:inline text-xs font-bold text-slate-700">{currentRole === 'ADMIN' ? 'Admin' : 'Xem/In'}</span>
            <button onClick={onOpenAccount} title="Đổi mật khẩu" aria-label="Đổi mật khẩu" className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"><KeyRound className="h-4 w-4" /></button>
            <button onClick={onLogout} title="Đăng xuất" aria-label="Đăng xuất" className="rounded-lg border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"><LogOut className="h-4 w-4" /></button>
          </div>
        </div>
      </div>
    </header>
  );
};
