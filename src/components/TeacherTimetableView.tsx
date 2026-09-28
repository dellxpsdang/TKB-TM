import React, { useState } from 'react';
import {
  UserSquare2,
  Printer,
  Calendar,
  Layers,
  Award,
  AlertCircle,
  FileSpreadsheet,
  Clock,
  CalendarDays,
  Smartphone,
  Sun,
  Moon,
} from 'lucide-react';
import {
  TimetableEntry,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
  Teacher,
  ClassItem,
  Subject,
  Room,
} from '../types';
import { StorageService } from '../db/storage';
import { ExportService } from '../engine/ExportService';

interface TeacherTimetableViewProps {
  storage: StorageService;
}

export const TeacherTimetableView: React.FC<TeacherTimetableViewProps> = ({ storage }) => {
  const [db, setDb] = useState(() => storage.getDB());

  React.useEffect(() => {
    const unsub = storage.subscribe(() => {
      setDb({ ...storage.getDB() });
    });
    return () => unsub();
  }, [storage]);

  const teachers = db.teachers || [];
  const classes = db.classes || [];
  const subjects = db.subjects || [];
  const rooms = db.rooms || [];
  const settings = db.schoolSettings;
  const teacherAvail = db.teacherAvailability || [];
  const academicWeeks = db.academicWeeks || [];

  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(teachers[0]?.id || '');
  const [selectedWeekNumber, setSelectedWeekNumber] = useState<number>(1);
  const [activeMobileDay, setActiveMobileDay] = useState<'ALL' | DayOfWeek>('ALL');
  const [sessionFilter, setSessionFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON'>('ALL');

  const selectedTeacher = teachers.find((t) => t.id === selectedTeacherId);

  // Active version for week
  const currentWeek = academicWeeks.find((w) => w.week_number === selectedWeekNumber) || academicWeeks[0];
  const activeVersion = storage.getActiveVersionForWeek(selectedWeekNumber);
  const allEntries = storage.getTimetableEntries(activeVersion?.id);

  const teacherEntries = allEntries.filter((e) => {
    if (e.teacher_id !== selectedTeacherId) return false;
    if (sessionFilter !== 'ALL' && e.session !== sessionFilter) return false;

    // Filter by week cycle (Tin học or cycle-based subjects)
    if (currentWeek?.week_pattern === 'EVEN') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'EVEN';
    }
    if (currentWeek?.week_pattern === 'ODD') {
      return e.academic_week_pattern === 'EVERY' || e.academic_week_pattern === 'ODD';
    }

    return true;
  });

  // Stats calculation
  const totalPeriods = teacherEntries.length;
  const morningPeriods = allEntries.filter((e) => e.teacher_id === selectedTeacherId && e.session === 'MORNING').length;
  const afternoonPeriods = allEntries.filter((e) => e.teacher_id === selectedTeacherId && e.session === 'AFTERNOON').length;

  const teachingDays = new Set(teacherEntries.map((e) => e.day_of_week)).size;
  const offDays = settings.school_days.length - teachingDays;

  // Calculate gaps
  let windowGaps = 0;
  DAYS_OF_WEEK.forEach((day) => {
    (['MORNING', 'AFTERNOON'] as const).forEach((session) => {
      const periods = teacherEntries
        .filter((e) => e.day_of_week === day && e.session === session)
        .map((e) => e.period)
        .sort((a, b) => a - b);
      if (periods.length > 1) {
        for (let i = 0; i < periods.length - 1; i++) {
          const gap = periods[i + 1] - periods[i] - 1;
          if (gap > 0) windowGaps += gap;
        }
      }
    });
  });

  const isDayOff = (day: DayOfWeek): boolean => {
    return teacherAvail.some(
      (ta) =>
        ta.teacher_id === selectedTeacherId &&
        ta.day_of_week === day &&
        ta.session === 'ALL_DAY' &&
        ta.availability === 'UNAVAILABLE'
    );
  };

  const handleExportTeacherExcel = () => {
    ExportService.exportFullSchoolExcel(storage, {
      teacherId: selectedTeacherId,
      sessionMode:
        sessionFilter === 'MORNING'
          ? 'MAIN_ONLY'
          : sessionFilter === 'AFTERNOON'
          ? 'CROSS_ONLY'
          : 'ALL',
      includeTeacherName: true,
      includeWeekPattern: true,
      includeRoomInfo: true,
    });
  };

  const displayedDays = activeMobileDay === 'ALL' ? DAYS_OF_WEEK : [activeMobileDay];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Week Selector Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 text-white rounded-2xl p-4 shadow-sm border border-indigo-900/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center border border-indigo-400/30 shrink-0">
              <CalendarDays className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-sm">LỊCH DẠY TUẦN {selectedWeekNumber}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  currentWeek?.week_pattern === 'EVEN' ? 'bg-indigo-500 text-white' : 'bg-purple-500 text-white'
                }`}>
                  {currentWeek?.week_pattern === 'EVEN' ? 'Tuần Chẵn (EVEN)' : 'Tuần Lẻ (ODD)'}
                </span>
                <span className="text-xs text-indigo-200">
                  ({currentWeek?.start_date} ➔ {currentWeek?.end_date})
                </span>
              </div>
              <p className="text-[11px] text-slate-300 mt-0.5">
                Phiên bản áp dụng: <strong className="text-white">{activeVersion?.version_name || 'TKB Mặc định'}</strong> ({activeVersion?.version_code})
                {activeVersion?.apply_from_week && ` • Áp dụng Tuần ${activeVersion.apply_from_week} - ${activeVersion.apply_to_week}`}
              </p>
            </div>
          </div>
        </div>

        {/* Week Selector Carousel Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 scrollbar-thin">
          {academicWeeks.map((w) => {
            const isSelected = w.week_number === selectedWeekNumber;
            return (
              <button
                key={w.id}
                onClick={() => setSelectedWeekNumber(w.week_number)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all shrink-0 cursor-pointer flex flex-col items-center ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-md ring-2 ring-blue-300 font-black'
                    : 'bg-white/10 hover:bg-white/20 text-slate-200 border border-white/10'
                }`}
              >
                <span>Tuần {w.week_number}</span>
                <span className="text-[9px] opacity-80">
                  {w.week_pattern === 'EVEN' ? 'Chẵn' : 'Lẻ'}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Selector & Actions */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-3.5 sm:p-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 sm:gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center font-bold shrink-0">
            <UserSquare2 className="w-6 h-6" />
          </div>
          <div className="min-w-0 flex-1 sm:w-64">
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
              Chọn Giáo viên:
            </label>
            <select
              value={selectedTeacherId}
              onChange={(e) => setSelectedTeacherId(e.target.value)}
              className="w-full bg-slate-50 border border-slate-300 text-slate-900 font-bold text-sm rounded-lg px-3 py-1.5 focus:ring-2 focus:ring-blue-500 cursor-pointer truncate"
            >
              {teachers.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.full_name} ({t.department} - {t.teacher_code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-0.5">
              Lọc Buổi học:
            </label>
            <div className="flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
              <button
                onClick={() => setSessionFilter('ALL')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  sessionFilter === 'ALL'
                    ? 'bg-white text-emerald-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Cả ngày
              </button>
              <button
                onClick={() => setSessionFilter('MORNING')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  sessionFilter === 'MORNING'
                    ? 'bg-white text-amber-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                ☀️ Sáng
              </button>
              <button
                onClick={() => setSessionFilter('AFTERNOON')}
                className={`px-2.5 py-1 text-xs font-bold rounded-md transition-all cursor-pointer ${
                  sessionFilter === 'AFTERNOON'
                    ? 'bg-white text-purple-700 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                🌙 Chiều
              </button>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 justify-end">
          <button
            onClick={handleExportTeacherExcel}
            title="Xuất Excel riêng giáo viên này"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            <span>Xuất Excel GV</span>
          </button>

          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            <Printer className="w-4 h-4" />
            <span>In TKB GV</span>
          </button>
        </div>
      </div>

      {/* Teacher Stats Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tổng tiết dạy</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black text-slate-900">{totalPeriods}</span>
            <span className="text-xs text-slate-400">/ {selectedTeacher?.max_periods_per_week || 19} tiết</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Sáng: <strong className="text-blue-600">{morningPeriods}</strong> • Chiều: <strong className="text-amber-600">{afternoonPeriods}</strong>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Số ngày có tiết</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className="text-xl sm:text-2xl font-black text-blue-600">{teachingDays}</span>
            <span className="text-xs text-slate-400">/ {settings.school_days.length} ngày</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Ngày trống lịch: <strong className="text-emerald-600">{offDays} ngày</strong>
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tiết trống (Lủng)</div>
          <div className="mt-1 flex items-baseline gap-1.5">
            <span className={`text-xl sm:text-2xl font-black ${windowGaps === 0 ? 'text-emerald-600' : 'text-amber-600'}`}>
              {windowGaps}
            </span>
            <span className="text-xs text-slate-400">tiết</span>
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {windowGaps === 0 ? '✨ Liền mạch tối ưu' : 'Hạn chế tối đa tiết cách quãng'}
          </div>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Tổ chuyên môn</div>
          <div className="mt-1 text-sm sm:text-base font-bold text-slate-800 truncate">
            {selectedTeacher?.department}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            Mã: <strong className="text-slate-700">{selectedTeacher?.teacher_code}</strong>
          </div>
        </div>
      </div>

      {/* Mobile Day Selector Tabs */}
      <div className="bg-white rounded-xl border border-slate-200 p-2 shadow-2xs">
        <div className="flex items-center justify-between mb-1.5 px-1">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Smartphone className="w-3.5 h-3.5 text-blue-600 sm:hidden" />
            Lọc hiển thị theo Ngày:
          </span>
          <span className="text-[11px] text-slate-400">
            {activeMobileDay === 'ALL' ? 'Toàn bộ tuần' : DAY_NAMES[activeMobileDay]}
          </span>
        </div>
        <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
          <button
            onClick={() => setActiveMobileDay('ALL')}
            className={`px-2 py-1.5 text-xs font-bold rounded-lg text-center transition-all cursor-pointer ${
              activeMobileDay === 'ALL'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            Tất cả (T2-T6)
          </button>
          {DAYS_OF_WEEK.map((day) => (
            <button
              key={day}
              onClick={() => setActiveMobileDay(day)}
              className={`px-2 py-1.5 text-xs font-bold rounded-lg text-center transition-all cursor-pointer ${
                activeMobileDay === day
                  ? 'bg-blue-600 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {DAY_NAMES[day]}
            </button>
          ))}
        </div>
      </div>

      {/* Main Timetable Table for Teacher */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-3.5 sm:p-5 border-b border-slate-200 bg-slate-50/50 flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              GIÁO VIÊN: {selectedTeacher?.full_name.toUpperCase()} ({selectedTeacher?.teacher_code}) {sessionFilter === 'MORNING' ? '(BUỔI SÁNG)' : sessionFilter === 'AFTERNOON' ? '(BUỔI CHIỀU)' : ''}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tổ chuyên môn: {selectedTeacher?.department} • Định mức: {selectedTeacher?.max_periods_per_week} tiết/tuần
            </p>
          </div>
        </div>

        <div className="overflow-x-auto scrollbar-thin">
          <table className="w-full border-collapse text-xs min-w-[580px] sm:min-w-[700px]">
            <thead>
              <tr className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200">
                <th className="p-2 sm:p-3 w-12 sm:w-16 text-center border-r border-slate-200">Buổi</th>
                <th className="p-2 sm:p-3 w-12 sm:w-16 text-center border-r border-slate-200">Tiết</th>
                {displayedDays.map((day) => (
                  <th key={day} className="p-2 sm:p-3 text-center border-r border-slate-200 last:border-r-0">
                    <span className="text-xs sm:text-sm font-extrabold text-slate-900">{DAY_NAMES[day]}</span>
                    {isDayOff(day) && (
                      <span className="block text-[10px] font-bold text-red-600 mt-0.5">(Đăng ký nghỉ)</span>
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* MORNING */}
              {(sessionFilter === 'ALL' || sessionFilter === 'MORNING') &&
                Array.from({ length: settings.morning_periods }, (_, pIdx) => {
                  const periodNum = pIdx + 1;
                  return (
                    <tr key={`tch-m-${periodNum}`} className="border-b border-slate-200 hover:bg-slate-50/50">
                      {pIdx === 0 && (
                        <td
                          rowSpan={settings.morning_periods}
                          className="p-2 sm:p-3 text-center font-extrabold text-blue-700 bg-blue-50/40 border-r border-slate-200 select-none"
                        >
                          <span className="uppercase tracking-widest text-[10px] sm:text-[11px]">SÁNG</span>
                        </td>
                      )}
                      <td className="p-1.5 sm:p-2 text-center font-bold text-slate-600 bg-slate-50/60 border-r border-slate-200">
                        T{periodNum}
                      </td>
                      {displayedDays.map((day) => {
                        const entry = teacherEntries.find(
                          (e) => e.day_of_week === day && e.session === 'MORNING' && e.period === periodNum
                        );
                        const cls = entry ? classes.find((c) => c.id === entry.class_id) : null;
                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const rm = entry && entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;

                        const isFlag = day === 'MON' && periodNum === 1;
                        const isHome = day === 'FRI' && periodNum === 5;
                        const displaySubName = isFlag ? '🚩 Chào cờ' : isHome ? '👥 SHL' : sub?.subject_name;

                        return (
                          <td
                            key={`tch-slot-m-${day}-${periodNum}`}
                            className={`p-1 sm:p-1.5 h-16 sm:h-18 border-r border-slate-200 last:border-r-0 align-top ${
                              isDayOff(day) ? 'bg-red-50/20' : ''
                            }`}
                          >
                            {entry ? (
                              <div
                                className="h-full w-full p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between shadow-2xs"
                                style={{
                                  backgroundColor: isFlag ? '#FEF2F2' : isHome ? '#EEF2FF' : sub ? `${sub.color}15` : '#F1F5F9',
                                  borderColor: isFlag ? '#FCA5A5' : isHome ? '#C7D2FE' : sub ? `${sub.color}40` : '#CBD5E1',
                                }}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-extrabold text-xs text-slate-900">
                                    {cls?.class_code}
                                  </span>
                                  <span
                                    className="text-[11px] font-bold"
                                    style={{ color: isFlag ? '#DC2626' : isHome ? '#4F46E5' : sub?.color || '#334155' }}
                                  >
                                    {displaySubName}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                                  <span>{rm?.room_name || 'Lớp học'}</span>
                                  {entry.academic_week_pattern !== 'EVERY' && (
                                    <span className="font-bold text-indigo-700">
                                      Tuần {entry.academic_week_pattern === 'EVEN' ? 'Chẵn' : 'Lẻ'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="h-full w-full rounded-lg flex items-center justify-center text-[10px] text-slate-300">
                                -
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}

              {/* AFTERNOON */}
              {(sessionFilter === 'ALL' || sessionFilter === 'AFTERNOON') &&
                Array.from({ length: settings.afternoon_periods }, (_, pIdx) => {
                  const periodNum = pIdx + 1;
                  return (
                    <tr key={`tch-a-${periodNum}`} className="border-b border-slate-200 hover:bg-slate-50/50">
                      {pIdx === 0 && (
                        <td
                          rowSpan={settings.afternoon_periods}
                          className="p-2 sm:p-3 text-center font-extrabold text-amber-700 bg-amber-50/40 border-r border-slate-200 select-none"
                        >
                          <span className="uppercase tracking-widest text-[10px] sm:text-[11px]">CHIỀU</span>
                        </td>
                      )}
                      <td className="p-1.5 sm:p-2 text-center font-bold text-slate-600 bg-slate-50/60 border-r border-slate-200">
                        T{periodNum}
                      </td>
                      {displayedDays.map((day) => {
                        const entry = teacherEntries.find(
                          (e) => e.day_of_week === day && e.session === 'AFTERNOON' && e.period === periodNum
                        );
                        const cls = entry ? classes.find((c) => c.id === entry.class_id) : null;
                        const sub = entry ? subjects.find((s) => s.id === entry.subject_id) : null;
                        const rm = entry && entry.room_id ? rooms.find((r) => r.id === entry.room_id) : null;

                        return (
                          <td
                            key={`tch-slot-a-${day}-${periodNum}`}
                            className={`p-1 sm:p-1.5 h-16 sm:h-18 border-r border-slate-200 last:border-r-0 align-top ${
                              isDayOff(day) ? 'bg-red-50/20' : ''
                            }`}
                          >
                            {entry ? (
                              <div
                                className="h-full w-full p-1.5 sm:p-2 rounded-xl border flex flex-col justify-between shadow-2xs"
                                style={{
                                  backgroundColor: sub ? `${sub.color}15` : '#F1F5F9',
                                  borderColor: sub ? `${sub.color}40` : '#CBD5E1',
                                }}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="font-extrabold text-xs text-slate-900">
                                    {cls?.class_code}
                                  </span>
                                  <span
                                    className="text-[11px] font-bold"
                                    style={{ color: sub?.color || '#334155' }}
                                  >
                                    {sub?.subject_name}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-[10px] text-slate-500 mt-1">
                                  <span>{rm?.room_name || 'Lớp học'}</span>
                                  {entry.academic_week_pattern !== 'EVERY' && (
                                    <span className="font-bold text-indigo-700">
                                      Tuần {entry.academic_week_pattern === 'EVEN' ? 'Chẵn' : 'Lẻ'}
                                    </span>
                                  )}
                                </div>
                              </div>
                            ) : (
                              <div className="h-full w-full rounded-lg flex items-center justify-center text-[10px] text-slate-300">
                                -
                              </div>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
