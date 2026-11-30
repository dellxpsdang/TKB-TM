import React from 'react';
import {
  LayoutDashboard,
  Settings,
  CalendarDays,
  GraduationCap,
  Users,
  BookOpen,
  DoorOpen,
  FileCheck2,
  CalendarClock,
  ListOrdered,
  Lock,
  Link2,
  Sparkles,
  TableProperties,
  UserSquare2,
  AlertTriangle,
  History,
  X,
  School,
} from 'lucide-react';
import { UserRole } from '../types';

export type NavTab =
  | 'dashboard'
  | 'settings'
  | 'academic_weeks'
  | 'classes'
  | 'teachers'
  | 'subjects'
  | 'rooms'
  | 'assignments'
  | 'teacher_availability'
  | 'teaching_requirements'
  | 'fixed_periods'
  | 'auto_scheduler'
  | 'master_timetable'
  | 'class_timetable'
  | 'teacher_timetable'
  | 'diagnostics'
  | 'versions';

interface MenuItem {
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  hideForViewer?: boolean;
  highlight?: boolean;
  badge?: number;
  badgeColor?: string;
}

interface MenuSection {
  title: string;
  items: MenuItem[];
}

interface SidebarProps {
  activeTab: NavTab;
  onTabChange: (tab: NavTab) => void;
  currentRole: UserRole;
  conflictCount: number;
  diagnosticErrorCount: number;
  isMobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  currentRole,
  conflictCount,
  diagnosticErrorCount,
  isMobileOpen = false,
  onCloseMobile,
}) => {
  const menuSections: MenuSection[] = [
    {
      title: 'TỔNG QUAN',
      items: [
        { id: 'dashboard' as NavTab, label: 'Bảng điều khiển', icon: LayoutDashboard },
      ],
    },
    {
      title: 'DỮ LIỆU CƠ SỞ',
      items: [
        { id: 'settings' as NavTab, label: '1. Cấu hình trường & Trọng số', icon: Settings, adminOnly: true },
        { id: 'academic_weeks' as NavTab, label: '2. Năm học - Tuần chẵn/lẻ', icon: CalendarDays },
        { id: 'classes' as NavTab, label: '3. Lớp học', icon: GraduationCap },
        { id: 'teachers' as NavTab, label: '4. Giáo viên', icon: Users },
        { id: 'subjects' as NavTab, label: '5. Môn học & Buổi học', icon: BookOpen },
        { id: 'rooms' as NavTab, label: '6. Phòng học & Bộ môn', icon: DoorOpen },
      ],
    },
    {
      title: 'PHÂN CÔNG & RÀNG BUỘC',
      items: [
        { id: 'assignments' as NavTab, label: '7. Phân công chuyên môn', icon: FileCheck2 },
        { id: 'teacher_availability' as NavTab, label: '8. Lịch rảnh giáo viên', icon: CalendarClock },
        { id: 'teaching_requirements' as NavTab, label: '9. Yêu cầu xếp TKB (Phân khối)', icon: ListOrdered },
        { id: 'fixed_periods' as NavTab, label: '10. Chéo môn đi kèm & Tin tuần chẵn/lẻ', icon: Link2 },
      ],
    },
    {
      title: 'XẾP LỊCH & THỜI KHÓA BIỂU',
      items: [
        {
          id: 'auto_scheduler' as NavTab,
          label: '11. Xếp TKB tự động',
          icon: Sparkles,
          highlight: true,
          hideForViewer: true,
        },
        {
          id: 'master_timetable' as NavTab,
          label: '12. TKB Toàn trường (Môn | Tên GV)',
          icon: School,
          highlight: true,
        },
        { id: 'class_timetable' as NavTab, label: '13. TKB Lớp học (Kéo thả/Chạm)', icon: TableProperties },
        { id: 'teacher_timetable' as NavTab, label: '14. TKB Giáo viên & Thống kê', icon: UserSquare2 },
      ],
    },
    {
      title: 'KIỂM THỬ & BÁO CÁO',
      items: [
        {
          id: 'diagnostics' as NavTab,
          label: '15. Kiểm tra lỗi & Chẩn đoán',
          icon: AlertTriangle,
          badge: diagnosticErrorCount > 0 ? diagnosticErrorCount : conflictCount > 0 ? conflictCount : undefined,
          badgeColor: diagnosticErrorCount > 0 ? 'bg-red-500' : 'bg-amber-500',
        },
        { id: 'versions' as NavTab, label: '16. Quản lý & Làm sạch TKB', icon: History },
      ],
    },
  ];

  const handleSelectTab = (tab: NavTab) => {
    onTabChange(tab);
    if (onCloseMobile) {
      onCloseMobile();
    }
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-blue-50 text-slate-700 w-72 sm:w-64 border-r border-blue-100">
      {/* Mobile Header with close button */}
      <div className="lg:hidden p-4 border-b border-blue-100 flex items-center justify-between bg-blue-100/80">
        <div className="flex items-center gap-2">
          <School className="w-5 h-5 text-blue-700" />
          <span className="font-bold text-blue-950 text-sm">Danh mục Chức năng</span>
        </div>
        <button
          onClick={onCloseMobile}
          className="p-1.5 text-blue-700 hover:text-blue-950 rounded-lg hover:bg-blue-200 transition-colors"
          aria-label="Đóng menu"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Nav Items */}
      <div className="flex-1 py-4 px-3 space-y-6 overflow-y-auto">
        {menuSections.map((section, sIdx) => {
          const filteredItems = section.items.filter((item) => {
            if (currentRole === 'VIEWER') {
              return ['master_timetable', 'class_timetable', 'teacher_timetable', 'diagnostics'].includes(item.id);
            }
            if (currentRole === 'TEACHER' && item.adminOnly) return false;
            return true;
          });

          if (filteredItems.length === 0) return null;

          return (
            <div key={sIdx} className="space-y-1">
              <h3 className="px-3 text-[11px] font-bold uppercase tracking-wider text-blue-700">
                {section.title}
              </h3>
              <div className="mt-1 space-y-0.5">
                {filteredItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => handleSelectTab(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 text-xs font-semibold rounded-lg transition-all duration-150 cursor-pointer ${
                        isActive
                          ? item.highlight
                            ? 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-md shadow-blue-500/25'
                            : 'bg-blue-100 text-blue-900 border border-blue-200'
                          : 'text-slate-700 hover:bg-blue-100 hover:text-blue-950'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 truncate">
                        <Icon
                          className={`w-4 h-4 shrink-0 ${
                            isActive
                              ? item.highlight
                                ? 'text-white'
                                : 'text-blue-700'
                              : 'text-blue-500'
                          }`}
                        />
                        <span className="truncate">{item.label}</span>
                      </div>

                      {item.badge !== undefined && (
                        <span
                          className={`px-1.5 py-0.5 text-[10px] font-bold text-white rounded-full ${item.badgeColor || 'bg-red-500'}`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer Info */}
      <div className="p-3 border-t border-blue-100 bg-blue-100/70 text-[11px] text-blue-700">
        <div className="flex items-center justify-between">
          <span>THCS Scheduling v1.0</span>
          <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 min-h-[calc(100vh-4rem)]">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer (with Backdrop) */}
      {isMobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs transition-opacity"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 flex h-full shadow-2xl animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
        </div>
      )}
    </>
  );
};
