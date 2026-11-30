import React, { useState, useMemo } from 'react';
import {
  FileSpreadsheet,
  Printer,
  X,
  Sun,
  Moon,
  Layers,
  CheckSquare,
  Square,
  Sparkles,
  Filter,
  CheckCircle2,
  GraduationCap,
  Calendar,
  Building2,
  FileText,
  Sliders,
  Check,
  Split,
  Eye,
} from 'lucide-react';
import { StorageService } from '../db/storage';
import { ExportService, ExportOptions, ExportSessionMode } from '../engine/ExportService';

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: StorageService;
}

export const ExportModal: React.FC<ExportModalProps> = ({ isOpen, onClose, storage }) => {
  const db = storage.getDB();
  const classes = db.classes.filter((c) => c.active);
  const teachers = db.teachers.filter((t) => t.active);
  const subjects = db.subjects.filter((s) => s.active);
  const settings = db.schoolSettings;
  const entries = storage.getTimetableEntries();

  // 1. Session export mode
  const [sessionMode, setSessionMode] = useState<ExportSessionMode>('SPLIT_SHEETS');

  // 2. Grade filter
  const [gradeFilter, setGradeFilter] = useState<'ALL' | number>('ALL');

  // 3. Target scope
  const [targetScope, setTargetScope] = useState<'SCHOOL' | 'CLASS' | 'TEACHER'>('SCHOOL');
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');
  const [selectedTeacherId, setSelectedTeacherId] = useState<string>(teachers[0]?.id || '');

  // 4. Display options
  const [includeTeacherName, setIncludeTeacherName] = useState<boolean>(true);
  const [includeWeekPattern, setIncludeWeekPattern] = useState<boolean>(true);
  const [includeRoomInfo, setIncludeRoomInfo] = useState<boolean>(true);

  // 5. Subject filters
  const [selectedSubjectIds, setSelectedSubjectIds] = useState<string[]>([]);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  // Identify cross-session subjects (Tin học, GDTC, HĐTN...)
  const crossSessionSubjects = useMemo(() => {
    return subjects.filter(
      (s) =>
        s.allowed_session === 'AFTERNOON' ||
        s.subject_code === 'TIN' ||
        s.subject_code === 'GDTC' ||
        s.subject_code === 'HDTN' ||
        s.subject_name.toLowerCase().includes('tin') ||
        s.subject_name.toLowerCase().includes('thể dục') ||
        s.subject_name.toLowerCase().includes('trải nghiệm')
    );
  }, [subjects]);

  const toggleSubject = (subId: string) => {
    if (selectedSubjectIds.includes(subId)) {
      setSelectedSubjectIds(selectedSubjectIds.filter((id) => id !== subId));
    } else {
      setSelectedSubjectIds([...selectedSubjectIds, subId]);
    }
  };

  const selectAllSubjects = () => {
    setSelectedSubjectIds(subjects.map((s) => s.id));
  };

  const selectCrossOnlySubjects = () => {
    setSelectedSubjectIds(crossSessionSubjects.map((s) => s.id));
  };

  const clearAllSubjects = () => {
    setSelectedSubjectIds([]);
  };

  // Classes filtered by grade for dropdown
  const filteredClasses = useMemo(() => {
    if (gradeFilter === 'ALL') return classes;
    return classes.filter((c) => c.grade === Number(gradeFilter));
  }, [classes, gradeFilter]);

  // Live statistics preview
  const previewStats = useMemo(() => {
    const targetClasses = targetScope === 'CLASS'
      ? classes.filter((c) => c.id === selectedClassId)
      : gradeFilter === 'ALL'
      ? classes
      : classes.filter((c) => c.grade === Number(gradeFilter));

    const targetClassIdSet = new Set(targetClasses.map((c) => c.id));
    const targetEntries = entries.filter((e) => targetClassIdSet.has(e.class_id));

    const morningCount = targetEntries.filter((e) => e.session === 'MORNING').length;
    const afternoonCount = targetEntries.filter((e) => e.session === 'AFTERNOON').length;
    const biweeklyCount = targetEntries.filter((e) => e.academic_week_pattern !== 'EVERY').length;

    return {
      classCount: targetClasses.length,
      totalEntries: targetEntries.length,
      morningCount,
      afternoonCount,
      biweeklyCount,
    };
  }, [classes, targetScope, selectedClassId, gradeFilter, entries]);

  const handleExportExcel = () => {
    setIsExporting(true);
    setExportSuccess(false);

    setTimeout(() => {
      const options: ExportOptions = {
        sessionMode,
        gradeFilter,
        classId: targetScope === 'CLASS' ? selectedClassId : undefined,
        teacherId: targetScope === 'TEACHER' ? selectedTeacherId : undefined,
        selectedSubjectIds: selectedSubjectIds.length > 0 ? selectedSubjectIds : undefined,
        includeTeacherName,
        includeWeekPattern,
        includeRoomInfo,
      };

      const sessionFilter = sessionMode === 'MAIN_ONLY' ? 'MORNING' : sessionMode === 'CROSS_ONLY' ? 'AFTERNOON' : 'ALL';
      if (targetScope === 'TEACHER') {
        ExportService.exportMasterByTeacherColumns(storage, {
          weekNumber: 1,
          teacherIds: [selectedTeacherId],
          sessionFilter,
          sessionMode,
          selectedSubjectIds: selectedSubjectIds.length ? selectedSubjectIds : undefined,
          includeWeekPattern,
        });
      } else {
        ExportService.exportMasterByClassColumns(storage, {
          weekNumber: 1,
          sessionMode,
          classId: targetScope === 'CLASS' ? selectedClassId : undefined,
          gradeFilter,
          selectedSubjectIds: selectedSubjectIds.length ? selectedSubjectIds : undefined,
          includeTeacherName,
          includeWeekPattern,
          sessionFilter,
        });
      }
      setIsExporting(false);
      setExportSuccess(true);
      setTimeout(() => setExportSuccess(false), 3500);
    }, 300);
  };

  const handlePrint = () => {
    const targetClasses = targetScope === 'CLASS'
      ? classes.filter((cls) => cls.id === selectedClassId)
      : gradeFilter === 'ALL'
      ? classes
      : classes.filter((cls) => cls.grade === Number(gradeFilter));
    const teacher = teachers.find((item) => item.id === selectedTeacherId);
    const printClasses = targetScope === 'TEACHER' && teacher
      ? targetClasses.filter((cls) => db.teachingAssignments.some((assignment) =>
        assignment.active && assignment.class_id === cls.id && assignment.teacher_id === teacher.id))
      : targetClasses;
    const sessions = sessionMode === 'MAIN_ONLY'
      ? ['MORNING' as const]
      : sessionMode === 'CROSS_ONLY'
      ? ['AFTERNOON' as const]
      : ['MORNING' as const, 'AFTERNOON' as const];
    const printEntries = entries.filter((entry) =>
      (!selectedSubjectIds.length || selectedSubjectIds.includes(entry.subject_id)) &&
      sessions.includes(entry.session) &&
      (entry.academic_week_pattern === 'EVERY' || entry.academic_week_pattern === 'ODD') &&
      (targetScope !== 'TEACHER' || entry.teacher_id === selectedTeacherId));
    const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    })[char] || char);
    const patternLabel = (pattern: string) => pattern === 'ODD' ? ' (lẻ)' : pattern === 'EVEN' ? ' (chẵn)' : '';
    const dayNames: Record<string, string> = { MON: 'Thứ 2', TUE: 'Thứ 3', WED: 'Thứ 4', THU: 'Thứ 5', FRI: 'Thứ 6' };
    const sectionHtml = sessions.map((session, sessionIndex) => {
      const isMorning = session === 'MORNING';
      const periodCount = isMorning ? settings.morning_periods : settings.afternoon_periods;
      const headings = targetScope === 'TEACHER'
        ? [`GV: ${teacher?.full_name || ''}`]
        : printClasses.map((cls) => `${cls.class_code}`);
      const rows = ['MON', 'TUE', 'WED', 'THU', 'FRI'].flatMap((day) =>
        Array.from({ length: periodCount }, (_, index) => {
          const period = index + 1;
          const cells = headings.map((_, columnIndex) => {
            const cls = targetScope === 'TEACHER'
              ? printClasses.find((item) => printEntries.some((entry) => entry.class_id === item.id && entry.teacher_id === selectedTeacherId && entry.day_of_week === day && entry.session === session && entry.period === period))
              : printClasses[columnIndex];
            const entry = printEntries.find((item) => item.day_of_week === day && item.session === session && item.period === period &&
              (targetScope === 'TEACHER' ? item.teacher_id === selectedTeacherId && item.class_id === cls?.id : item.class_id === cls?.id));
            if (!entry) return targetScope === 'TEACHER' ? '<td></td>' : '<td></td><td></td>';
            const subject = subjects.find((item) => item.id === entry.subject_id)?.subject_name || '';
            const entryTeacher = teachers.find((item) => item.id === entry.teacher_id)?.full_name || '';
            const className = classes.find((item) => item.id === entry.class_id)?.class_code || '';
            const roomName = db.rooms.find((item) => item.id === entry.room_id)?.room_name || '';
            const details = targetScope === 'TEACHER'
              ? `${className} · ${subject}`
              : `${subject}${includeTeacherName ? ` - ${entryTeacher}` : ''}${includeRoomInfo && roomName ? ` - ${roomName}` : ''}`;
            return targetScope === 'TEACHER'
              ? `<td>${escapeHtml(details)}${includeWeekPattern ? escapeHtml(patternLabel(entry.academic_week_pattern)) : ''}</td>`
              : `<td>${escapeHtml(subject)}${includeWeekPattern ? escapeHtml(patternLabel(entry.academic_week_pattern)) : ''}</td><td>${includeTeacherName ? escapeHtml(entryTeacher) : ''}</td>`;
          }).join('');
          return `<tr>${index === 0 ? `<th rowspan="${periodCount}">${dayNames[day]}</th>` : ''}<th>${period}</th>${cells}</tr>`;
        }),
      ).join('');
      const title = isMorning ? 'BUỔI SÁNG' : 'BUỔI CHIỀU';
      const pageBreak = sessionMode === 'SPLIT_SHEETS' && sessionIndex > 0 ? ' page-break' : '';
      const topHeader = headings.map((heading) => targetScope === 'TEACHER' ? `<th rowspan="2">${escapeHtml(heading)}</th>` : `<th colspan="2">Lớp ${escapeHtml(heading)}</th>`).join('');
      const subHeader = targetScope === 'TEACHER' ? '' : headings.map(() => '<th>Môn</th><th>GV</th>').join('');
      return `<section class="${pageBreak}"><h2>${title}</h2><table><thead><tr><th rowspan="2">Thứ</th><th rowspan="2">Tiết</th>${topHeader}</tr><tr>${subHeader}</tr></thead><tbody>${rows}</tbody></table></section>`;
    }).join('');
    const popup = window.open('', '_blank');
    if (!popup) return;
    popup.document.open();
    popup.document.write(`<!doctype html><html lang="vi"><head><meta charset="utf-8"><title>Thời khóa biểu - ${escapeHtml(settings.school_name)}</title><style>
      @page{size:A3 landscape;margin:7mm}body{font:8px Arial,sans-serif;color:#111}h1{text-align:center;font-size:16px;margin:0 0 4px}p{text-align:center;margin:0 0 8px}.page-break{break-before:page}h2{font-size:12px;background:#e2e8f0;padding:4px;text-align:center;margin:4px 0}table{border-collapse:collapse;width:100%;table-layout:fixed}th,td{border:1px solid #475569;padding:2px;text-align:center;overflow-wrap:anywhere}thead th{background:#cbd5e1}tbody th{background:#f1f5f9;width:32px}thead th:nth-child(1){width:38px}thead th:nth-child(2){width:22px}
    </style></head><body><h1>PHÂN HIỆU ${escapeHtml(settings.school_name.toUpperCase())}</h1><p>THỜI KHÓA BIỂU NĂM HỌC ${escapeHtml(settings.school_year)} - HỌC KỲ ${settings.semester}${gradeFilter !== 'ALL' ? ` · Khối ${gradeFilter}` : ''}</p>${sectionHtml}<script>window.onload=()=>{window.focus();window.print();window.onafterprint=()=>window.close()}</script></body></html>`);
    popup.document.close();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-200 bg-gradient-to-r from-emerald-800 via-teal-900 to-slate-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/20 flex items-center justify-center border border-emerald-400/30 shrink-0">
              <FileSpreadsheet className="w-5 h-5 text-emerald-200" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight flex items-center gap-2">
                <span>CẤU HÌNH XUẤT THỜI KHÓA BIỂU</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-emerald-400/20 text-emerald-300 border border-emerald-300/30">
                  Chính khóa & Chéo buổi
                </span>
              </h2>
              <p className="text-xs text-emerald-200/90 mt-0.5">
                Xuất file Excel chuẩn Bộ GD&ĐT • Tách riêng Chính khóa (Sáng) & Chéo buổi (Chiều / Phụ)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-emerald-200 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-6 space-y-5 overflow-y-auto flex-1 text-xs">
          {/* 1. CHỌN CHẾ ĐỘ XUẤT BUỔI HỌC (CHÍNH KHÓA & CHÉO BUỔI) */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-black uppercase tracking-wider text-slate-800 flex items-center gap-1.5">
                <Sun className="w-4 h-4 text-amber-500" />
                <span>1. Cấu hình Buổi học (Chính khóa & Chéo buổi phụ):</span>
              </label>
              <span className="text-[11px] text-slate-500 font-medium">Bấm chọn 1 trong 4 chế độ</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {/* Option 1: ALL */}
              <button
                type="button"
                onClick={() => setSessionMode('ALL')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  sessionMode === 'ALL'
                    ? 'bg-emerald-50/90 border-emerald-600 text-emerald-950 ring-2 ring-emerald-500/30 shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs flex items-center gap-1.5 text-emerald-900">
                    <Layers className="w-4 h-4 text-emerald-600" />
                    <span>Cả hai buổi (Chính + Chéo phụ)</span>
                  </div>
                  {sessionMode === 'ALL' && <Check className="w-4 h-4 text-emerald-600 font-bold" />}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Xuất toàn bộ các tiết học trong tuần (Sáng và Chiều gộp chung trên cùng bảng lớp).
                </p>
              </button>

              {/* Option 2: SPLIT_SHEETS */}
              <button
                type="button"
                onClick={() => setSessionMode('SPLIT_SHEETS')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  sessionMode === 'SPLIT_SHEETS'
                    ? 'bg-teal-50/90 border-teal-600 text-teal-950 ring-2 ring-teal-500/30 shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs flex items-center gap-1.5 text-teal-900">
                    <Split className="w-4 h-4 text-teal-600" />
                    <span>Tách riêng 2 Sheet (Chính & Chéo)</span>
                  </div>
                  {sessionMode === 'SPLIT_SHEETS' && <Check className="w-4 h-4 text-teal-600 font-bold" />}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Một file Excel gồm 2 sheet riêng: thời khóa biểu buổi Sáng và thời khóa biểu buổi Chiều.
                </p>
              </button>

              {/* Option 3: MAIN_ONLY */}
              <button
                type="button"
                onClick={() => setSessionMode('MAIN_ONLY')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  sessionMode === 'MAIN_ONLY'
                    ? 'bg-blue-50/90 border-blue-600 text-blue-950 ring-2 ring-blue-500/30 shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs flex items-center gap-1.5 text-blue-900">
                    <Sun className="w-4 h-4 text-amber-500" />
                    <span>Chỉ xuất Buổi CHÍNH KHÓA (Sáng)</span>
                  </div>
                  {sessionMode === 'MAIN_ONLY' && <Check className="w-4 h-4 text-blue-600 font-bold" />}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Chỉ xuất các môn văn hóa học sáng (Toán, Văn, Anh, KHTN...). Thích hợp in phát cho học sinh.
                </p>
              </button>

              {/* Option 4: CROSS_ONLY */}
              <button
                type="button"
                onClick={() => setSessionMode('CROSS_ONLY')}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  sessionMode === 'CROSS_ONLY'
                    ? 'bg-purple-50/90 border-purple-600 text-purple-950 ring-2 ring-purple-500/30 shadow-xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="font-black text-xs flex items-center gap-1.5 text-purple-900">
                    <Moon className="w-4 h-4 text-purple-600" />
                    <span>Chỉ xuất CHÉO BUỔI (Chiều / Phụ)</span>
                  </div>
                  {sessionMode === 'CROSS_ONLY' && <Check className="w-4 h-4 text-purple-600 font-bold" />}
                </div>
                <p className="text-[11px] text-slate-500 mt-1 leading-normal">
                  Chỉ xuất môn học chiều (Tin phòng máy, GDTC sân bãi, HĐTN...). Dành cho GV bộ môn & thiết bị.
                </p>
              </button>
            </div>
          </div>

          {/* 2. LỌC THEO KHỐI LỚP (GRADE FILTER) */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2">
            <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-indigo-600" />
              <span>2. Phân Khối lớp xuất:</span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setGradeFilter('ALL')}
                className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-all ${
                  gradeFilter === 'ALL'
                    ? 'bg-indigo-600 text-white shadow-2xs ring-2 ring-indigo-300'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                }`}
              >
                Tất cả các khối (6, 7, 8, 9)
              </button>
              {[6, 7, 8, 9].map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => setGradeFilter(g)}
                  className={`px-3 py-1.5 rounded-lg font-bold text-xs cursor-pointer transition-all ${
                    gradeFilter === g
                      ? 'bg-blue-600 text-white shadow-2xs ring-2 ring-blue-300'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Khối {g}
                </button>
              ))}
            </div>
          </div>

          {/* 3. PHẠM VI XUẤT */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2">
              3. Phạm vi đối tượng xuất:
            </label>
            <div className="grid grid-cols-3 gap-2 mb-2.5">
              <button
                type="button"
                onClick={() => setTargetScope('SCHOOL')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs cursor-pointer transition-all ${
                  targetScope === 'SCHOOL'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Toàn trường
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('CLASS')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs cursor-pointer transition-all ${
                  targetScope === 'CLASS'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Theo từng Lớp
              </button>
              <button
                type="button"
                onClick={() => setTargetScope('TEACHER')}
                className={`p-2.5 rounded-xl border text-center font-bold text-xs cursor-pointer transition-all ${
                  targetScope === 'TEACHER'
                    ? 'bg-slate-900 text-white border-slate-900 shadow-2xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Theo Giáo viên
              </button>
            </div>

            {targetScope === 'CLASS' && (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Chọn Lớp cần xuất:</label>
                <select
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg p-2 font-semibold text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  {filteredClasses.map((c) => (
                    <option key={c.id} value={c.id}>
                      Lớp {c.class_code} - {c.class_name} (Khối {c.grade})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {targetScope === 'TEACHER' && (
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="block text-[11px] font-bold text-slate-600 mb-1">Chọn Giáo viên cần xuất:</label>
                <select
                  value={selectedTeacherId}
                  onChange={(e) => setSelectedTeacherId(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg p-2 font-semibold text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  {teachers.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.full_name} ({t.department})
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 4. TÙY CHỌN HIỂN THỊ CHI TIẾT TRONG Ô TIẾT HỌC */}
          <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200">
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-700 mb-2 flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-slate-600" />
              <span>4. Tùy chọn thông tin trong ô tiết học:</span>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <label className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeTeacherName}
                  onChange={(e) => setIncludeTeacherName(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                />
                <span className="font-semibold text-slate-700">Kèm tên Giáo viên</span>
              </label>

              <label className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeWeekPattern}
                  onChange={(e) => setIncludeWeekPattern(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                />
                <span className="font-semibold text-slate-700">Kèm [Tuần Chẵn/Lẻ]</span>
              </label>

              <label className="flex items-center gap-2 p-2 rounded-lg bg-white border border-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeRoomInfo}
                  onChange={(e) => setIncludeRoomInfo(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500 w-4 h-4"
                />
                <span className="font-semibold text-slate-700">Kèm Phòng học / Sân</span>
              </label>
            </div>
          </div>

          {/* 5. TÙY CHỌN MÔN HỌC XUẤT */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                <Filter className="w-4 h-4 text-emerald-600" />
                <span>5. Lọc Môn học xuất (Tùy chọn):</span>
              </label>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={selectCrossOnlySubjects}
                  className="text-purple-700 hover:underline font-bold cursor-pointer bg-purple-50 px-2 py-0.5 rounded border border-purple-200"
                >
                  ⚡ Chỉ môn chéo buổi (Tin, GDTC, HĐTN)
                </button>
                <button
                  type="button"
                  onClick={selectAllSubjects}
                  className="text-blue-600 hover:underline font-semibold cursor-pointer"
                >
                  Chọn tất cả
                </button>
                <span className="text-slate-300">|</span>
                <button
                  type="button"
                  onClick={clearAllSubjects}
                  className="text-slate-500 hover:underline font-semibold cursor-pointer"
                >
                  Bỏ chọn
                </button>
              </div>
            </div>

            <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 max-h-36 overflow-y-auto grid grid-cols-2 sm:grid-cols-3 gap-2">
              {subjects.map((s) => {
                const isChecked = selectedSubjectIds.includes(s.id);
                const isCross = crossSessionSubjects.some((cs) => cs.id === s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => toggleSubject(s.id)}
                    className={`flex items-center gap-2 p-1.5 rounded-lg border text-left transition-colors cursor-pointer ${
                      isChecked
                        ? 'bg-emerald-50 border-emerald-500 text-emerald-900 font-bold'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {isChecked ? (
                      <CheckSquare className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0" />
                    )}
                    <span className="truncate text-[11px]">
                      {s.subject_name} {isCross ? '🌙' : ''}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick summary before export */}
          <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-blue-950 font-medium">
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-blue-600 shrink-0" />
              <span>
                Thống kê phạm vi xuất: <strong>{previewStats.classCount} lớp</strong> • ☀️ Chính khóa: <strong>{previewStats.morningCount} tiết</strong> • 🌙 Chéo buổi: <strong>{previewStats.afternoonCount} tiết</strong> • 🔄 Cách tuần: <strong>{previewStats.biweeklyCount} tiết</strong>
              </span>
            </div>
            <span className="px-2 py-0.5 rounded text-[10px] font-black bg-blue-200/60 text-blue-900">
              {sessionMode === 'SPLIT_SHEETS'
                ? 'Tách 2 Sheet'
                : sessionMode === 'MAIN_ONLY'
                ? 'Chỉ Chính Khóa'
                : sessionMode === 'CROSS_ONLY'
                ? 'Chỉ Chéo Buổi'
                : 'Cả Hai Buổi'}
            </span>
          </div>

          {exportSuccess && (
            <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3 flex items-center gap-2 text-emerald-900 font-semibold animate-in fade-in">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
              <span>Đã xuất thành công file Excel thời khóa biểu theo cấu hình!</span>
            </div>
          )}
        </div>

        {/* Footer actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-white border border-slate-300 rounded-xl hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Đóng
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-slate-200 hover:bg-slate-300 rounded-xl transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>In trang này</span>
            </button>

            <button
              onClick={handleExportExcel}
              disabled={isExporting}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-bold text-white bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-800 rounded-xl shadow-md shadow-emerald-600/30 transition-all cursor-pointer disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>{isExporting ? 'Đang tạo Excel...' : 'Tải File Excel (.xlsx)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
