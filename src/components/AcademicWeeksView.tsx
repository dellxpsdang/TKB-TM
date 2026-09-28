import React, { useState, useEffect, useMemo } from 'react';
import {
  CalendarDays,
  Calendar,
  CheckCircle2,
  Clock,
  Plus,
  Layers,
  Sparkles,
  ArrowRight,
  GitBranch,
  Split,
  Edit3,
  Check,
  AlertCircle,
  Bookmark,
  Monitor,
  Zap,
  RotateCcw,
} from 'lucide-react';
import { StorageService } from '../db/storage';
import { AcademicWeek, TimetableVersion, GradeInformaticsConfig, GradeInformaticsPatternMode } from '../types';

interface AcademicWeeksViewProps {
  storage: StorageService;
  onNavigateToTimetable?: () => void;
  onNavigateToAssignments?: () => void;
  onNavigateToFixedPeriods?: () => void;
}

export const AcademicWeeksView: React.FC<AcademicWeeksViewProps> = ({
  storage,
  onNavigateToTimetable,
  onNavigateToAssignments,
  onNavigateToFixedPeriods,
}) => {
  const [db, setDb] = useState(() => storage.getDB());

  useEffect(() => {
    const unsub = storage.subscribe(() => {
      setDb({ ...storage.getDB() });
    });
    return () => unsub();
  }, [storage]);

  const weeks = db.academicWeeks || [];
  const settings = db.schoolSettings;
  const versions = db.timetableVersions || [];

  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const [informaticsConfigs, setInformaticsConfigs] = useState<Record<number, GradeInformaticsConfig>>(() =>
    storage.getInformaticsGradeConfigs()
  );

  const handleApplyGradeMode = (grade: number, mode: GradeInformaticsPatternMode) => {
    const res = storage.applyInformaticsGradePattern(grade, {
      mode,
      periods_per_cycle: mode === 'EVERY_WEEK' ? 1 : 2,
      allowed_session: 'AFTERNOON',
    });
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(
      `Đã cập nhật Khối ${grade}: ${
        mode === 'EVEN_WEEK'
          ? 'Tuần Chẵn (2 tiết)'
          : mode === 'ODD_WEEK'
          ? 'Tuần Lẻ (2 tiết)'
          : mode === 'ALTERNATING_CLASSES'
          ? 'So Le Lớp'
          : 'Hàng Tuần (1 tiết)'
      } (${res.updatedCount} lớp)!`
    );
  };

  const handleApplyOptimizedAll = () => {
    const res = storage.applyOptimizedInformaticsWholeSchool();
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(
      `⚡ Đã áp dụng phân bổ chuẩn toàn trường: Khối 6,8 (Tuần chẵn 2 tiết) • Khối 7,9 (Tuần lẻ 2 tiết) cho ${res.updatedCount} lớp!`
    );
  };

  // Modal: Create New TKB / PCCM Phase for Week Range
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [fromWeek, setFromWeek] = useState<number>(7);
  const [toWeek, setToWeek] = useState<number>(18);
  const [newVersionCode, setNewVersionCode] = useState<string>('TKB_DOT_2');
  const [newVersionName, setNewVersionName] = useState<string>('TKB Đợt 2 (Áp dụng từ Tuần 7 - Thay đổi PCCM)');
  const [sourceVersionId, setSourceVersionId] = useState<string>(versions[0]?.id || '');
  const [phaseDescription, setPhaseDescription] = useState<string>('Thay đổi phân công chuyên môn giáo viên và điều chỉnh lịch học');

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  // Group weeks by their assigned Timetable Version
  const weekGroups = useMemo(() => {
    const map = new Map<string, { version?: TimetableVersion; weeks: AcademicWeek[] }>();

    weeks.forEach((w) => {
      const v = storage.getActiveVersionForWeek(w.week_number);
      const vId = v ? v.id : 'UNASSIGNED';
      if (!map.has(vId)) {
        map.set(vId, { version: v, weeks: [] });
      }
      map.get(vId)!.weeks.push(w);
    });

    return Array.from(map.values());
  }, [weeks, versions, db]);

  // Handle assigning a specific version to a single week
  const handleAssignVersionToWeek = (weekNumber: number, versionId: string) => {
    storage.assignVersionToSingleWeek(weekNumber, versionId);
    const ver = versions.find((v) => v.id === versionId);
    showToast(`Đã gán Tuần ${weekNumber} áp dụng "${ver?.version_name || 'TKB Mặc định'}"!`);
  };

  // Handle creating a new phase
  const handleCreateNewPhase = (e: React.FormEvent) => {
    e.preventDefault();
    if (fromWeek > toWeek) {
      alert('Tuần bắt đầu không được lớn hơn tuần kết thúc!');
      return;
    }

    const createdVersion = storage.cloneVersionForWeekRange(
      sourceVersionId || versions[0]?.id,
      newVersionCode,
      newVersionName,
      fromWeek,
      toWeek,
      phaseDescription
    );

    setIsModalOpen(false);
    showToast(`Đã tạo thành công "${createdVersion.version_name}" áp dụng từ Tuần ${fromWeek} đến Tuần ${toWeek}!`);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-gradient-to-r from-blue-900 via-indigo-900 to-slate-900 text-white rounded-2xl p-5 shadow-sm border border-indigo-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-indigo-500/20 flex items-center justify-center border border-indigo-400/30 shrink-0">
              <CalendarDays className="w-6 h-6 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-400/20 text-indigo-300 border border-indigo-300/30">
                  Chu kỳ năm học & Đợt TKB
                </span>
                <h2 className="text-lg font-black tracking-tight">
                  QUẢN LÝ THỜI KHÓA BIỂU THEO TUẦN & THAY ĐỔI PCCM
                </h2>
              </div>
              <p className="text-xs text-indigo-100/90 mt-1 leading-relaxed">
                Hỗ trợ áp dụng nhiều phiên bản TKB theo từng khoảng tuần thực học trong năm (Ví dụ: <strong>Tuần 1 - 6</strong> áp dụng TKB 1; từ <strong>Tuần 7 - 18</strong> thay đổi phân công chuyên môn hoặc đổi lịch thì áp dụng TKB 2).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => {
                setFromWeek(7);
                setToWeek(18);
                setNewVersionCode(`TKB_DOT_${versions.length + 1}`);
                setNewVersionName(`TKB Đợt ${versions.length + 1} (Từ Tuần 7 - Điều chỉnh PCCM)`);
                setSourceVersionId(versions[0]?.id || '');
                setIsModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white font-bold text-xs shadow-md shadow-emerald-500/20 transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Thêm Đợt TKB Mới (Đổi PCCM)</span>
            </button>
          </div>
        </div>
      </div>

      {/* Toast Alert */}
      {toastMessage && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* CẤU HÌNH MÔN TIN HỌC TUẦN CHẴN / LẺ THEO KHỐI */}
      <div className="bg-white rounded-2xl border border-teal-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-50 text-teal-700 flex items-center justify-center border border-teal-200 shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
                <span>CẤU HÌNH MÔN TIN HỌC TUẦN CHẴN / LẺ THEO TỪNG KHỐI</span>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800">
                  Tối ưu 100% phòng máy
                </span>
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Thiết lập chu kỳ học 2 tiết vào tuần Chẵn hoặc Lẻ cho từng khối (K6, K7, K8, K9) để xoay tua phòng máy.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleApplyOptimizedAll}
              className="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shadow-xs cursor-pointer flex items-center gap-1 transition-all"
            >
              <Zap className="w-3.5 h-3.5 text-amber-200" />
              <span>⚡ Áp dụng chuẩn: K6,8 Chẵn • K7,9 Lẻ</span>
            </button>
            {onNavigateToFixedPeriods && (
              <button
                type="button"
                onClick={onNavigateToFixedPeriods}
                className="px-3 py-1.5 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-xs border border-indigo-200 cursor-pointer flex items-center gap-1 transition-all"
              >
                <span>Xem chi tiết & Chéo môn</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4 Grade Quick Selector Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          {[6, 7, 8, 9].map((g) => {
            const cfg = informaticsConfigs[g] || {
              grade: g,
              mode: g % 2 === 0 ? 'EVEN_WEEK' : 'ODD_WEEK',
              periods_per_cycle: 2,
              allowed_session: 'AFTERNOON',
            };
            return (
              <div
                key={g}
                className="p-3 rounded-xl border border-slate-200 bg-slate-50 space-y-2 hover:border-teal-300 transition-all"
              >
                <div className="flex items-center justify-between">
                  <span className="font-black text-xs text-slate-900">Khối {g}</span>
                  <span
                    className={`px-2 py-0.5 rounded text-[10px] font-black ${
                      cfg.mode === 'EVEN_WEEK'
                        ? 'bg-emerald-100 text-emerald-800'
                        : cfg.mode === 'ODD_WEEK'
                        ? 'bg-blue-100 text-blue-800'
                        : cfg.mode === 'ALTERNATING_CLASSES'
                        ? 'bg-purple-100 text-purple-800'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {cfg.mode === 'EVEN_WEEK'
                      ? 'Tuần Chẵn'
                      : cfg.mode === 'ODD_WEEK'
                      ? 'Tuần Lẻ'
                      : cfg.mode === 'ALTERNATING_CLASSES'
                      ? 'So Le Lớp'
                      : 'Hàng Tuần'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 pt-1 text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleApplyGradeMode(g, 'EVEN_WEEK')}
                    className={`py-1 px-1.5 rounded-lg border font-bold text-center cursor-pointer transition-all ${
                      cfg.mode === 'EVEN_WEEK'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Tuần Chẵn
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyGradeMode(g, 'ODD_WEEK')}
                    className={`py-1 px-1.5 rounded-lg border font-bold text-center cursor-pointer transition-all ${
                      cfg.mode === 'ODD_WEEK'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Tuần Lẻ
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyGradeMode(g, 'ALTERNATING_CLASSES')}
                    className={`py-1 px-1.5 rounded-lg border font-bold text-center cursor-pointer transition-all ${
                      cfg.mode === 'ALTERNATING_CLASSES'
                        ? 'bg-purple-600 text-white border-purple-600 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    So Le Lớp
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyGradeMode(g, 'EVERY_WEEK')}
                    className={`py-1 px-1.5 rounded-lg border font-bold text-center cursor-pointer transition-all ${
                      cfg.mode === 'EVERY_WEEK'
                        ? 'bg-slate-700 text-white border-slate-700 shadow-2xs'
                        : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    Hàng Tuần
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* PHASE SUMMARY CARDS (CÁC ĐỢT ÁP DỤNG TRONG NĂM HỌC) */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-600" />
            <span>CÁC GIAI ĐOẠN / ĐỢT ÁP DỤNG THỜI KHÓA BIỂU ({weekGroups.length} ĐỢT)</span>
          </h3>
          <span className="text-xs text-slate-500 font-medium">Tổng cộng {weeks.length} tuần thực học</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {weekGroups.map((group, idx) => {
            const v = group.version;
            const weekNums = group.weeks.map((w) => w.week_number).sort((a, b) => a - b);
            const minW = weekNums[0];
            const maxW = weekNums[weekNums.length - 1];

            return (
              <div
                key={v?.id || idx}
                className="p-4 rounded-xl border border-slate-200 bg-gradient-to-br from-slate-50 to-indigo-50/30 hover:border-indigo-300 transition-all space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-blue-100 text-blue-800">
                      {v?.version_code || 'TKB MẶC ĐỊNH'}
                    </span>
                    <h4 className="font-extrabold text-xs text-slate-900 mt-1">
                      {v?.version_name || 'Thời khóa biểu chính thức'}
                    </h4>
                  </div>
                  <span className="px-2 py-1 rounded-lg text-xs font-black bg-indigo-600 text-white">
                    {group.weeks.length} tuần
                  </span>
                </div>

                <div className="text-xs text-slate-600 bg-white p-2.5 rounded-lg border border-slate-200 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Khoảng tuần áp dụng:</span>
                    <span className="font-bold text-blue-700">
                      {minW === maxW ? `Tuần ${minW}` : `Tuần ${minW} ➔ Tuần ${maxW}`}
                    </span>
                  </div>
                  {v?.description && (
                    <p className="text-[11px] text-slate-500 italic truncate" title={v.description}>
                      {v.description}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 text-[11px]">
                  <span className="text-slate-500">Môn chu kỳ chẵn:</span>
                  <span className="font-bold text-slate-800">Tin học (2 tiết PM01)</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* DETAILED WEEKS GRID */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-black text-sm text-slate-900 flex items-center gap-2">
              <Calendar className="w-4 h-4 text-indigo-600" />
              <span>DANH SÁCH CHI TIẾT 18 TUẦN THỰC HỌC (CHỌN TKB CHO TỪNG TUẦN)</span>
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Bạn có thể chỉ định hoặc đổi phiên bản TKB cho bất kỳ tuần nào bằng hộp chọn ở từng thẻ tuần.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {weeks.map((w) => {
            const activeVer = storage.getActiveVersionForWeek(w.week_number);
            const isCustomAssigned = Boolean(w.version_id);

            return (
              <div
                key={w.id}
                className={`p-4 rounded-xl border transition-all space-y-3 ${
                  w.week_pattern === 'EVEN'
                    ? 'bg-indigo-50/30 border-indigo-200 hover:border-indigo-300'
                    : 'bg-purple-50/30 border-purple-200 hover:border-purple-300'
                }`}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="font-black text-sm text-slate-900">
                      TUẦN {w.week_number}
                    </span>
                    {isCustomAssigned && (
                      <span className="px-1.5 py-0.5 rounded text-[9px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                        Gán riêng
                      </span>
                    )}
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                      w.week_pattern === 'EVEN'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-purple-600 text-white'
                    }`}
                  >
                    {w.week_pattern === 'EVEN' ? 'Tuần Chẵn (EVEN)' : 'Tuần Lẻ (ODD)'}
                  </span>
                </div>

                <div className="text-xs text-slate-600 space-y-1 bg-white p-2 rounded-lg border border-slate-200/80">
                  <p className="flex justify-between">
                    <span className="text-slate-400">Thời gian:</span>
                    <span className="font-semibold text-slate-700">
                      {w.start_date} ➔ {w.end_date}
                    </span>
                  </p>
                  <p className="flex justify-between items-center">
                    <span className="text-slate-400">Tin học tuần này:</span>
                    <span className="font-bold text-slate-800">
                      {(() => {
                        const gradesStudying = [6, 7, 8, 9].filter((g) => {
                          const cfg = informaticsConfigs[g];
                          if (!cfg) return g % 2 === 0 ? w.week_pattern === 'EVEN' : w.week_pattern === 'ODD';
                          if (cfg.mode === 'EVERY_WEEK') return true;
                          if (cfg.mode === 'EVEN_WEEK') return w.week_pattern === 'EVEN';
                          if (cfg.mode === 'ODD_WEEK') return w.week_pattern === 'ODD';
                          return true;
                        });
                        return gradesStudying.length > 0 ? (
                          <span className="text-teal-700 font-extrabold">
                            Khối {gradesStudying.join(', ')} (2 tiết)
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Nghỉ môn Tin</span>
                        );
                      })()}
                    </span>
                  </p>
                </div>

                {/* Dropdown to assign or switch version for this week */}
                <div className="space-y-1">
                  <label className="block text-[11px] font-bold text-slate-700">
                    Phiên bản TKB áp dụng:
                  </label>
                  <select
                    value={activeVer?.id || ''}
                    onChange={(e) => handleAssignVersionToWeek(w.week_number, e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-semibold text-slate-800 focus:ring-2 focus:ring-indigo-500"
                  >
                    {versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.version_code} - {v.version_name} {v.apply_from_week ? `(Tuần ${v.apply_from_week}-${v.apply_to_week})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* CREATE NEW PHASE MODAL */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <div className="flex items-center gap-3 text-indigo-600 mb-4">
              <div className="w-10 h-10 rounded-xl bg-indigo-100 flex items-center justify-center shrink-0">
                <GitBranch className="w-5 h-5 text-indigo-600" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  THÊM ĐỢT THỜI KHÓA BIỂU MỚI (ĐỔI PCCM)
                </h3>
                <p className="text-xs text-slate-500">
                  Tạo phiên bản TKB mới áp dụng cho một khoảng tuần (VD: từ Tuần 7 đến Tuần 18)
                </p>
              </div>
            </div>

            <form onSubmit={handleCreateNewPhase} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Áp dụng từ Tuần:</label>
                  <input
                    type="number"
                    min={1}
                    max={18}
                    required
                    value={fromWeek}
                    onChange={(e) => setFromWeek(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Đến Tuần:</label>
                  <input
                    type="number"
                    min={fromWeek}
                    max={18}
                    required
                    value={toWeek}
                    onChange={(e) => setToWeek(Number(e.target.value))}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mã phiên bản TKB:</label>
                <input
                  type="text"
                  required
                  value={newVersionCode}
                  onChange={(e) => setNewVersionCode(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên phiên bản:</label>
                <input
                  type="text"
                  required
                  value={newVersionName}
                  onChange={(e) => setNewVersionName(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Sao chép lịch TKB ban đầu từ:</label>
                <select
                  value={sourceVersionId}
                  onChange={(e) => setSourceVersionId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-semibold"
                >
                  {versions.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.version_code} - {v.version_name}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500 mt-1">
                  💡 Lịch học của đợt mới sẽ được sao chép từ phiên bản này để bạn dễ dàng tinh chỉnh hoặc điều chỉnh phân công chuyên môn.
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Mô tả lý do thay đổi:</label>
                <input
                  type="text"
                  value={phaseDescription}
                  onChange={(e) => setPhaseDescription(e.target.value)}
                  placeholder="Ví dụ: Thay giáo viên môn Toán, đổi phân công chuyên môn..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-slate-700 bg-slate-100 hover:bg-slate-200 text-xs font-semibold cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl text-white bg-indigo-600 hover:bg-indigo-700 text-xs font-bold shadow-md shadow-indigo-600/20 cursor-pointer"
                >
                  Tạo Đợt TKB Mới & Áp Dụng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
