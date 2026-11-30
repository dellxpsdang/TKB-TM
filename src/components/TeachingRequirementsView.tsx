import React, { useState, useMemo } from 'react';
import {
  ListOrdered,
  Edit2,
  Search,
  CheckCircle,
  HelpCircle,
  GraduationCap,
  Sun,
  Moon,
  Repeat,
  Sparkles,
  Sliders,
  Filter,
  CheckCircle2,
  Calendar,
  Layers,
  BookOpen,
  Users,
} from 'lucide-react';
import { TeachingRequirement, WeekPattern, AllowedSession, PreferredSession } from '../types';
import { StorageService } from '../db/storage';

interface TeachingRequirementsViewProps {
  storage: StorageService;
}

export const TeachingRequirementsView: React.FC<TeachingRequirementsViewProps> = ({ storage }) => {
  const db = storage.getDB();
  const assignments = db.teachingAssignments || [];
  const requirements = db.teachingRequirements || [];
  const classes = db.classes || [];
  const teachers = db.teachers || [];
  const subjects = db.subjects || [];
  const rooms = db.rooms || [];

  // Grade filter state: 'ALL' or 6, 7, 8, 9
  const [selectedGrade, setSelectedGrade] = useState<'ALL' | number>('ALL');
  // Sub-filter: Class within grade
  const [selectedClassId, setSelectedClassId] = useState<string>('ALL');
  // Session filter: ALL, MORNING, AFTERNOON, BOTH
  const [sessionFilter, setSessionFilter] = useState<'ALL' | 'MORNING' | 'AFTERNOON' | 'BOTH'>('ALL');
  // Week pattern filter: ALL, EVERY_WEEK, EVEN_WEEK, ODD_WEEK
  const [patternFilter, setPatternFilter] = useState<'ALL' | 'EVERY_WEEK' | 'EVEN_WEEK' | 'ODD_WEEK'>('ALL');
  // Search
  const [searchTerm, setSearchTerm] = useState('');
  // Quick notification
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modal State
  const [editingReq, setEditingReq] = useState<TeachingRequirement | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [periodsPerCycle, setPeriodsPerCycle] = useState<number>(4);
  const [weekPattern, setWeekPattern] = useState<WeekPattern>('EVERY_WEEK');
  const [allowDouble, setAllowDouble] = useState<boolean>(false);
  const [allowedSession, setAllowedSession] = useState<AllowedSession>('BOTH');
  const [preferredSession, setPreferredSession] = useState<PreferredSession>('NONE');
  const [roomId, setRoomId] = useState<string>('');
  const [notes, setNotes] = useState<string>('');

  const GRADES = [6, 7, 8, 9];

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  // Grade stats
  const gradeStats = useMemo(() => {
    const stats: Record<number, { classCount: number; reqCount: number; totalPeriods: number; morningCount: number; afternoonCount: number; biweeklyCount: number }> = {
      6: { classCount: 0, reqCount: 0, totalPeriods: 0, morningCount: 0, afternoonCount: 0, biweeklyCount: 0 },
      7: { classCount: 0, reqCount: 0, totalPeriods: 0, morningCount: 0, afternoonCount: 0, biweeklyCount: 0 },
      8: { classCount: 0, reqCount: 0, totalPeriods: 0, morningCount: 0, afternoonCount: 0, biweeklyCount: 0 },
      9: { classCount: 0, reqCount: 0, totalPeriods: 0, morningCount: 0, afternoonCount: 0, biweeklyCount: 0 },
    };

    GRADES.forEach((g) => {
      const gClasses = classes.filter((c) => c.grade === g);
      stats[g].classCount = gClasses.length;
      const classIdSet = new Set(gClasses.map((c) => c.id));

      const gAssignments = assignments.filter((a) => classIdSet.has(a.class_id));
      const asgIdSet = new Set(gAssignments.map((a) => a.id));

      const gReqs = requirements.filter((r) => asgIdSet.has(r.assignment_id));
      stats[g].reqCount = gReqs.length;
      stats[g].totalPeriods = gReqs.reduce((sum, r) => sum + r.periods_per_cycle, 0);
      stats[g].morningCount = gReqs.filter((r) => r.allowed_session === 'MORNING').length;
      stats[g].afternoonCount = gReqs.filter((r) => r.allowed_session === 'AFTERNOON').length;
      stats[g].biweeklyCount = gReqs.filter((r) => r.week_pattern !== 'EVERY_WEEK').length;
    });

    return stats;
  }, [classes, assignments, requirements]);

  // Classes available for sub-filter
  const availableClassesForGrade = useMemo(() => {
    if (selectedGrade === 'ALL') return classes;
    return classes.filter((c) => c.grade === selectedGrade);
  }, [classes, selectedGrade]);

  // Filtered Requirements
  const filteredRequirements = useMemo(() => {
    return requirements.filter((r) => {
      const asg = assignments.find((a) => a.id === r.assignment_id);
      if (!asg) return false;
      const cls = classes.find((c) => c.id === asg.class_id);
      if (!cls) return false;
      const tch = teachers.find((t) => t.id === asg.teacher_id);
      const sub = subjects.find((s) => s.id === asg.subject_id);

      // Filter by Grade
      if (selectedGrade !== 'ALL' && cls.grade !== selectedGrade) return false;

      // Filter by Class
      if (selectedClassId !== 'ALL' && cls.id !== selectedClassId) return false;

      // Filter by Session
      if (sessionFilter !== 'ALL' && r.allowed_session !== sessionFilter) return false;

      // Filter by Week Pattern
      if (patternFilter !== 'ALL' && r.week_pattern !== patternFilter) return false;

      // Filter by Search term
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase();
        const match =
          cls.class_code.toLowerCase().includes(query) ||
          cls.class_name.toLowerCase().includes(query) ||
          (tch?.full_name || '').toLowerCase().includes(query) ||
          (sub?.subject_name || '').toLowerCase().includes(query) ||
          (sub?.subject_code || '').toLowerCase().includes(query) ||
          (r.notes || '').toLowerCase().includes(query);
        if (!match) return false;
      }

      return true;
    });
  }, [requirements, assignments, classes, teachers, subjects, selectedGrade, selectedClassId, sessionFilter, patternFilter, searchTerm]);

  // Group requirements by grade for sectioned view
  const groupedRequirementsByGrade = useMemo(() => {
    const groups: { grade: number; items: typeof filteredRequirements }[] = [];
    const gradesToShow = selectedGrade === 'ALL' ? GRADES : [selectedGrade];

    gradesToShow.forEach((g) => {
      const items = filteredRequirements.filter((r) => {
        const asg = assignments.find((a) => a.id === r.assignment_id);
        const cls = asg ? classes.find((c) => c.id === asg.class_id) : null;
        return cls && cls.grade === g;
      });

      if (items.length > 0 || selectedGrade !== 'ALL') {
        groups.push({ grade: g, items });
      }
    });

    return groups;
  }, [filteredRequirements, selectedGrade, assignments, classes]);

  const openEditModal = (r: TeachingRequirement) => {
    setEditingReq(r);
    setPeriodsPerCycle(r.periods_per_cycle);
    setWeekPattern(r.week_pattern);
    setAllowDouble(r.allow_double_period);
    setAllowedSession(r.allowed_session);
    setPreferredSession(r.preferred_session);
    setRoomId(r.room_id || '');
    setNotes(r.notes || '');
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingReq) return;

    const asg = assignments.find((a) => a.id === editingReq.assignment_id);
    if (!asg) return;

    storage.saveAssignment(asg, {
      id: editingReq.id,
      periods_per_cycle: periodsPerCycle,
      week_pattern: weekPattern,
      allow_double_period: allowDouble,
      allowed_session: allowedSession,
      preferred_session: preferredSession,
      room_id: roomId || undefined,
      notes,
    });

    setIsModalOpen(false);
    showToast('Đã lưu cập nhật yêu cầu xếp TKB!');
  };

  const handleQuickSessionToggle = (r: TeachingRequirement, targetSession: AllowedSession) => {
    const asg = assignments.find((a) => a.id === r.assignment_id);
    if (!asg) return;

    storage.saveAssignment(asg, {
      ...r,
      allowed_session: targetSession,
      preferred_session: targetSession === 'BOTH' ? 'NONE' : targetSession,
    });

    const sub = subjects.find((s) => s.id === asg.subject_id);
    const cls = classes.find((c) => c.id === asg.class_id);
    const sessionLabel =
      targetSession === 'MORNING'
        ? '☀️ Buổi SÁNG (Chính khóa)'
        : targetSession === 'AFTERNOON'
        ? '🌙 Buổi CHIỀU (Chéo buổi)'
        : '🔄 CẢ HAI BUỔI (Linh hoạt)';

    showToast(`Đã chuyển môn ${sub?.subject_name} (${cls?.class_code}) sang ${sessionLabel}`);
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Educational Header Banner */}
      <div className="bg-gradient-to-r from-indigo-50 via-blue-50 to-slate-50 text-slate-800 rounded-2xl p-4 sm:p-5 shadow-sm border border-indigo-100">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center border border-indigo-200 shrink-0">
              <ListOrdered className="w-5 h-5 text-indigo-700" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-white/80 text-indigo-700 border border-indigo-200">
                  Phân Khối & Ràng Buộc
                </span>
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  YÊU CẦU XẾP TKB THEO TỪNG KHỐI LỚP (GRADE-PARTITIONED REQUIREMENTS)
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                💡 Dễ dàng quản lý và phân loại theo <strong>Khối 6, Khối 7, Khối 8, Khối 9</strong>. Thiết lập ràng buộc <strong>Buổi chính khóa (Sáng)</strong>, <strong>Buổi chéo (Chiều)</strong>, <strong>Chu kỳ Tuần chẵn/lẻ (Tin học)</strong>, và <strong>Phòng chuyên dụng</strong>.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* GRADE TABS NAVIGATION */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-3 space-y-3">
        {/* Main Grade Tabs */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => {
              setSelectedGrade('ALL');
              setSelectedClassId('ALL');
            }}
            className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
              selectedGrade === 'ALL'
                ? 'bg-indigo-600 text-white shadow-sm ring-2 ring-indigo-300'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>TẤT CẢ KHỐI (6, 7, 8, 9)</span>
            <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${selectedGrade === 'ALL' ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
              {requirements.length} môn
            </span>
          </button>

          {GRADES.map((grade) => {
            const st = gradeStats[grade];
            const isSelected = selectedGrade === grade;
            return (
              <button
                key={grade}
                onClick={() => {
                  setSelectedGrade(grade);
                  setSelectedClassId('ALL');
                }}
                className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-blue-600 text-white shadow-sm ring-2 ring-blue-300'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                <span>🎓 KHỐI {grade}</span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${isSelected ? 'bg-white/20 text-white' : 'bg-slate-200 text-slate-700'}`}>
                  {st.classCount} lớp • {st.reqCount} môn
                </span>
              </button>
            );
          })}
        </div>

        {/* Sub-bar: Filter by Class within Grade + Session + Pattern + Search */}
        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2.5 text-xs">
          {/* Class selector pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-slate-500 font-bold text-[11px] uppercase mr-1">Lớp:</span>
            <button
              onClick={() => setSelectedClassId('ALL')}
              className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                selectedClassId === 'ALL'
                  ? 'bg-slate-800 text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
              }`}
            >
              Tất cả lớp {selectedGrade !== 'ALL' ? `Khối ${selectedGrade}` : ''}
            </button>

            {availableClassesForGrade.map((cls) => (
              <button
                key={cls.id}
                onClick={() => setSelectedClassId(cls.id)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                  selectedClassId === cls.id
                    ? 'bg-blue-600 text-white shadow-2xs'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 border border-slate-200'
                }`}
              >
                Lớp {cls.class_code}
              </button>
            ))}
          </div>

          {/* Session Filters */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200">
            <span className="text-slate-500 font-bold text-[10px] uppercase px-1">Buổi:</span>
            <button
              onClick={() => setSessionFilter('ALL')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                sessionFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Tất cả
            </button>
            <button
              onClick={() => setSessionFilter('MORNING')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                sessionFilter === 'MORNING' ? 'bg-amber-100 text-amber-900 font-black shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Sun className="w-3 h-3 text-amber-600" />
              <span>Sáng</span>
            </button>
            <button
              onClick={() => setSessionFilter('AFTERNOON')}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                sessionFilter === 'AFTERNOON' ? 'bg-indigo-100 text-indigo-900 font-black shadow-2xs' : 'text-slate-600'
              }`}
            >
              <Moon className="w-3 h-3 text-indigo-600" />
              <span>Chiều</span>
            </button>
            <button
              onClick={() => setSessionFilter('BOTH')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                sessionFilter === 'BOTH' ? 'bg-slate-200 text-slate-900 font-black' : 'text-slate-600'
              }`}
            >
              Cả hai
            </button>
          </div>

          {/* Week Pattern filter */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-50 p-1 rounded-xl border border-slate-200">
            <span className="text-slate-500 font-bold text-[10px] uppercase px-1">Chu kỳ:</span>
            <button
              onClick={() => setPatternFilter('ALL')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                patternFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
              }`}
            >
              Tất cả
            </button>
            <button
              onClick={() => setPatternFilter('EVERY_WEEK')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                patternFilter === 'EVERY_WEEK' ? 'bg-blue-100 text-blue-900 font-black' : 'text-slate-600'
              }`}
            >
              Mỗi tuần
            </button>
            <button
              onClick={() => setPatternFilter('EVEN_WEEK')}
              className={`px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer transition-all ${
                patternFilter === 'EVEN_WEEK' ? 'bg-indigo-100 text-indigo-900 font-black' : 'text-slate-600'
              }`}
            >
              Tuần Chẵn
            </button>
          </div>

          {/* Search Box */}
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
            <input
              type="text"
              placeholder="Tìm môn, GV, lớp..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            />
          </div>
        </div>
      </div>

      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* GRADE-PARTITIONED CARDS / SECTIONS */}
      <div className="space-y-6">
        {groupedRequirementsByGrade.map((group) => {
          const st = gradeStats[group.grade];
          return (
            <div
              key={group.grade}
              className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden"
            >
              {/* Grade Section Header */}
              <div className="p-4 bg-gradient-to-r from-slate-50 to-indigo-50 text-slate-800 border-b border-indigo-100 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-blue-100 border border-blue-200 flex items-center justify-center font-black text-sm text-blue-800">
                    K{group.grade}
                  </div>
                  <div>
                    <h3 className="font-black text-sm tracking-tight flex items-center gap-2">
                      <span>KHỐI {group.grade}</span>
                      <span className="text-xs text-blue-700 font-semibold">
                        ({st.classCount} lớp • {group.items.length} yêu cầu phân công)
                      </span>
                    </h3>
                    <p className="text-[11px] text-slate-600">
                      Định mức: {st.totalPeriods / (st.classCount || 1)} tiết/lớp/tuần • ☀️ Sáng: {st.morningCount} môn • 🌙 Chiều: {st.afternoonCount} môn • 🔄 Cách tuần: {st.biweeklyCount} môn
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-xs">
                  <span className="px-2.5 py-1 rounded-lg bg-white/80 text-slate-700 font-bold border border-slate-200">
                    Hiển thị {group.items.length} môn
                  </span>
                </div>
              </div>

              {/* Table */}
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100/90 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px]">
                    <tr>
                      <th className="p-3.5">Lớp</th>
                      <th className="p-3.5">Môn Học</th>
                      <th className="p-3.5">Giáo Viên</th>
                      <th className="p-3.5 text-center">Tiết / Chu kỳ</th>
                      <th className="p-3.5 text-center">Chu kỳ tuần</th>
                      <th className="p-3.5 text-center">Tiết đôi</th>
                      <th className="p-3.5 text-center">Buổi học quy định</th>
                      <th className="p-3.5">Phòng chuyên dụng</th>
                      <th className="p-3.5 text-right">Thao tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 font-medium">
                    {group.items.map((r) => {
                      const asg = assignments.find((a) => a.id === r.assignment_id);
                      const cls = asg ? classes.find((c) => c.id === asg.class_id) : null;
                      const tch = asg ? teachers.find((t) => t.id === asg.teacher_id) : null;
                      const sub = asg ? subjects.find((s) => s.id === asg.subject_id) : null;
                      const rm = r.room_id ? rooms.find((room) => room.id === r.room_id) : null;

                      return (
                        <tr key={r.id} className="hover:bg-slate-50 transition-colors">
                          <td className="p-3.5 font-extrabold text-blue-600 text-sm">
                            <span className="px-2.5 py-1 rounded-md bg-blue-50 border border-blue-200">
                              {cls?.class_code}
                            </span>
                          </td>
                          <td className="p-3.5 font-bold text-slate-900">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-3 h-3 rounded-full shrink-0"
                                style={{ backgroundColor: sub?.color || '#3B82F6' }}
                              />
                              <div>
                                <span className="font-extrabold">{sub?.subject_name}</span>
                                <span className="text-[10px] text-slate-400 block font-normal">
                                  {sub?.subject_code} • {sub?.department}
                                </span>
                              </div>
                            </div>
                          </td>
                          <td className="p-3.5 text-slate-700 font-semibold">{tch?.full_name}</td>
                          <td className="p-3.5 text-center font-extrabold text-slate-900 text-sm">
                            {r.periods_per_cycle} tiết
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={`px-2.5 py-1 rounded-full text-[10px] font-black ${
                                r.week_pattern === 'EVERY_WEEK'
                                  ? 'bg-blue-100 text-blue-800'
                                  : r.week_pattern === 'EVEN_WEEK'
                                  ? 'bg-indigo-100 text-indigo-800'
                                  : 'bg-purple-100 text-purple-800'
                              }`}
                            >
                              {r.week_pattern === 'EVERY_WEEK'
                                ? 'Mỗi tuần'
                                : r.week_pattern === 'EVEN_WEEK'
                                ? 'Tuần Chẵn (2 tiết)'
                                : 'Tuần Lẻ (2 tiết)'}
                            </span>
                          </td>
                          <td className="p-3.5 text-center">
                            <span
                              className={`px-2.5 py-0.5 rounded text-[10px] font-bold ${
                                r.allow_double_period ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'
                              }`}
                            >
                              {r.allow_double_period ? '✓ Tiết đôi' : 'Tiết đơn'}
                            </span>
                          </td>
                          <td className="p-3.5 text-center">
                            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                              <button
                                onClick={() => handleQuickSessionToggle(r, 'MORNING')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                  r.allowed_session === 'MORNING'
                                    ? 'bg-amber-500 text-white shadow-2xs'
                                    : 'text-slate-600 hover:bg-slate-200'
                                }`}
                                title="Khóa học Sáng (Chính khóa)"
                              >
                                Sáng
                              </button>
                              <button
                                onClick={() => handleQuickSessionToggle(r, 'AFTERNOON')}
                                className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                  r.allowed_session === 'AFTERNOON'
                                    ? 'bg-indigo-600 text-white shadow-2xs'
                                    : 'text-slate-600 hover:bg-slate-200'
                                }`}
                                title="Học Chiều (Chéo buổi)"
                              >
                                Chiều
                              </button>
                              <button
                                onClick={() => handleQuickSessionToggle(r, 'BOTH')}
                                className={`px-1.5 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                                  r.allowed_session === 'BOTH'
                                    ? 'bg-slate-700 text-white shadow-2xs'
                                    : 'text-slate-600 hover:bg-slate-200'
                                }`}
                                title="Cả hai buổi linh hoạt"
                              >
                                Cả hai
                              </button>
                            </div>
                          </td>
                          <td className="p-3.5 text-slate-600">
                            {rm ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                🏛️ {rm.room_name}
                              </span>
                            ) : sub?.requires_room ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-600">
                                Phòng {sub.room_type_required}
                              </span>
                            ) : (
                              <span className="text-slate-400 italic">Phòng học cố định của lớp</span>
                            )}
                          </td>
                          <td className="p-3.5 text-right">
                            <button
                              onClick={() => openEditModal(r)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 border border-slate-200 transition-colors cursor-pointer"
                              title="Chỉnh sửa chi tiết"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                              <span className="font-bold text-[11px]">Sửa</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}

                    {group.items.length === 0 && (
                      <tr>
                        <td colSpan={9} className="p-6 text-center text-slate-500 font-medium">
                          Không tìm thấy yêu cầu môn học nào phù hợp với bộ lọc trong Khối {group.grade}.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })}
      </div>

      {/* Edit Modal */}
      {isModalOpen && editingReq && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Sliders className="w-5 h-5 text-indigo-600" />
              <span>CẬP NHẬT YÊU CẦU XẾP TIẾT</span>
            </h3>
            <form onSubmit={handleSave} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Số tiết / Chu kỳ:</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={periodsPerCycle}
                    onChange={(e) => setPeriodsPerCycle(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold focus:ring-2 focus:ring-indigo-500"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Chu kỳ tuần:</label>
                  <select
                    value={weekPattern}
                    onChange={(e) => setWeekPattern(e.target.value as WeekPattern)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value="EVERY_WEEK">Mỗi tuần (Hàng tuần)</option>
                    <option value="EVEN_WEEK">Tuần Chẵn (EVEN_WEEK - 2 tiết)</option>
                    <option value="ODD_WEEK">Tuần Lẻ (ODD_WEEK - 2 tiết)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Buổi học được phép:</label>
                <select
                  value={allowedSession}
                  onChange={(e) => setAllowedSession(e.target.value as AllowedSession)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                >
                  <option value="MORNING">☀️ Chỉ Buổi Sáng (Chính khóa)</option>
                  <option value="AFTERNOON">🌙 Chỉ Buổi Chiều (Chéo buổi)</option>
                  <option value="BOTH">🔄 Cả Sáng & Chiều (Linh hoạt)</option>
                </select>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Phòng học chỉ định (nếu có):</label>
                <select
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                >
                  <option value="">-- Tự động chọn theo môn --</option>
                  {rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.room_name} ({r.room_code})
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-1">
                <label className="flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowDouble}
                    onChange={(e) => setAllowDouble(e.target.checked)}
                    className="rounded text-indigo-600 focus:ring-indigo-500 w-4 h-4"
                  />
                  <span>Ưu tiên xếp 2 tiết liền nhau (Tiết đôi)</span>
                </label>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú yêu cầu:</label>
                <input
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ghi chú yêu cầu đặc biệt..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-3.5 py-1.5 rounded-lg text-slate-600 hover:bg-slate-100 font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-sm cursor-pointer"
                >
                  Lưu Yêu Cầu
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
