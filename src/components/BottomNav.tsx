import React from 'react';
import {
  LayoutDashboard,
  TableProperties,
  UserSquare2,
  Sparkles,
  Menu,
  AlertTriangle,
} from 'lucide-react';
import { NavTab } from './Sidebar';
import { UserRole } from '../types';

interface BottomNavProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  onOpenMobileMenu: () => void;
  onOpenAutoScheduler: () => void;
  currentRole: UserRole;
  conflictCount: number;
  diagnosticErrorCount: number;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  onTabChange,
  onOpenMobileMenu,
  onOpenAutoScheduler,
  currentRole,
  conflictCount,
  diagnosticErrorCount,
}) => {
  const hasBadge = diagnosticErrorCount > 0 || conflictCount > 0;

  return (
    <nav aria-label="Điều hướng nhanh" className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-blue-100 shadow-lg px-1.5 pt-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] grid ${currentRole === 'VIEWER' ? 'grid-cols-4' : 'grid-cols-5'} items-end`}>
      {/* Dashboard */}
      <button
        onClick={() => onTabChange(currentRole === 'VIEWER' ? 'master_timetable' : 'dashboard')}
        className={`min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg transition-colors ${
          (activeTab === 'dashboard' || (currentRole === 'VIEWER' && activeTab === 'master_timetable'))
            ? 'text-blue-600 font-bold'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        {currentRole === 'VIEWER' ? <TableProperties className="w-5 h-5 mb-0.5" /> : <LayoutDashboard className="w-5 h-5 mb-0.5" />}
        <span className="text-[10px] leading-none">{currentRole === 'VIEWER' ? 'Toàn trường' : 'Tổng quan'}</span>
      </button>

      {/* Class Timetable */}
      <button
        onClick={() => onTabChange('class_timetable')}
        className={`min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg transition-colors ${
          activeTab === 'class_timetable'
            ? 'text-blue-600 font-bold'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        <TableProperties className="w-5 h-5 mb-0.5" />
        <span className="text-[10px] leading-none">TKB Lớp</span>
      </button>

      {/* Auto Scheduler Center Button */}
      {currentRole !== 'VIEWER' && (
        <button
          onClick={onOpenAutoScheduler}
          className="flex flex-col items-center justify-center -mt-3 p-2.5 rounded-full bg-gradient-to-tr from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/30 active:scale-95 transition-transform"
          title="Xếp TKB Tự động"
        >
          <Sparkles className="w-5 h-5 animate-pulse" />
        </button>
      )}

      {/* Teacher Timetable */}
      <button
        onClick={() => onTabChange('teacher_timetable')}
        className={`min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg transition-colors ${
          activeTab === 'teacher_timetable'
            ? 'text-blue-600 font-bold'
            : 'text-slate-500 hover:text-slate-800'
        }`}
      >
        <UserSquare2 className="w-5 h-5 mb-0.5" />
        <span className="text-[10px] leading-none">TKB GV</span>
      </button>

      {/* Menu / More Drawer */}
      <button
        onClick={onOpenMobileMenu}
        className="min-w-0 flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-slate-500 hover:text-slate-800 transition-colors relative"
      >
        <Menu className="w-5 h-5 mb-0.5" />
        <span className="text-[10px] leading-none">Menu</span>
        {hasBadge && (
          <span className="absolute top-0.5 right-2 w-2.5 h-2.5 bg-red-500 rounded-full ring-2 ring-white"></span>
        )}
      </button>
    </nav>
  );
};
