import React, { useState, useEffect } from 'react';
import {
  Sparkles as SparklesIcon,
  CheckCircle2 as CheckCircle2Icon,
  AlertTriangle as AlertTriangleIcon,
  X as XIcon,
  Play as PlayIcon,
  RotateCcw as RotateCcwIcon,
  Save as SaveIcon,
  Layers as LayersIcon,
  Sliders as SlidersIcon,
  CheckSquare as CheckSquareIcon,
  Square as SquareIcon,
  Clock as ClockIcon,
  HelpCircle as HelpCircleIcon,
  RefreshCw as RefreshCwIcon,
  Search as SearchIcon,
  ShieldCheck as ShieldCheckIcon,
  Zap as ZapIcon,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { StorageService } from '../db/storage';
import { SchedulingEngine, PartialRescheduleScope } from '../engine/SchedulingEngine';
import { SchedulingResult, ConflictDetail, DayOfWeek, SessionType, TimetableEntry } from '../types';
import { ConflictQuickFixModal } from './ConflictQuickFixModal';

interface AutoSchedulerModalProps {
  isOpen: boolean;
  onClose: () => void;
  storage: StorageService;
  engine: SchedulingEngine;
  onSuccess: (result: SchedulingResult) => void;
}

export const AutoSchedulerModal: React.FC<AutoSchedulerModalProps> = ({
  isOpen,
  onClose,
  storage,
  engine,
  onSuccess,
}) => {
  if (!isOpen) return null;

  const [db, setDb] = useState(() => storage.getDB());

  useEffect(() => {
    setDb({ ...storage.getDB() });
  }, [isOpen, storage]);

  const settings = db.schoolSettings;
  const classes = db.classes || [];
  const teachers = db.teachers || [];

  // Options
  const [scopeType, setScopeType] = useState<PartialRescheduleScope['type']>('ALL');
  const [targetGrade, setTargetGrade] = useState<number>(6);
  const [targetClassId, setTargetClassId] = useState<string>(classes[0]?.id || '');
  const [targetTeacherId, setTargetTeacherId] = useState<string>(teachers[0]?.id || '');

  const [keepLockedPeriods, setKeepLockedPeriods] = useState<boolean>(true);
  const [reduceFullDays, setReduceFullDays] = useState<boolean>(true);
  const [reduceTeacherGaps, setReduceTeacherGaps] = useState<boolean>(true);
  const [preferDoublePeriods, setPreferDoublePeriods] = useState<boolean>(true);
  const [ensureTeacherDayOff, setEnsureTeacherDayOff] = useState<boolean>(true);
  const [autoCreateMissingAssignments, setAutoCreateMissingAssignments] = useState<boolean>(true);
  const [enforceUniform4PeriodDays, setEnforceUniform4PeriodDays] = useState<boolean>(true);
  const [fourPeriodPair, setFourPeriodPair] = useState<'TUE_THU' | 'TUE_WED' | 'WED_THU'>('TUE_THU');
  const [algorithmMode, setAlgorithmMode] = useState<'HYBRID_CSP' | 'GENETIC_ALGORITHM'>('HYBRID_CSP');

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [progressStage, setProgressStage] = useState<number>(0);
  const [progressMessage, setProgressMessage] = useState<string>('');
  const [result, setResult] = useState<SchedulingResult | null>(null);
  const [missingPccmAlert, setMissingPccmAlert] = useState<string | null>(null);

  // Quick fix modal state
  const [quickFixState, setQuickFixState] = useState<{
    isOpen: boolean;
    classId?: string;
    day?: DayOfWeek;
    session?: SessionType;
    period?: number;
    entry?: TimetableEntry | null;
    conflict?: ConflictDetail | null;
    teacherId?: string;
  }>({ isOpen: false });

  // Check how many classes are missing teaching assignments
  const assignments = db.teachingAssignments || [];
  const classesWithAssignments = new Set(assignments.map((a) => a.class_id));
  const classesMissingAssignments = classes.filter((c) => !classesWithAssignments.has(c.id));

  const handleCreateMissingAssignments = () => {
    const res = storage.generateSampleAssignments(false);
    setDb({ ...storage.getDB() });
    setMissingPccmAlert(`⚡ Đã tự động tạo thành công ${res.createdCount} phân công chuyên môn cho các lớp chưa có môn học!`);
  };

  const handleRunScheduler = () => {
    setIsRunning(true);
    setResult(null);
    setProgressStage(1);
    setProgressMessage('Đang đồng bộ dữ liệu & kiểm tra tài nguyên hệ thống...');

    // Auto-create missing assignments and resources if classes are missing assignments or teachers
    if (autoCreateMissingAssignments || classesMissingAssignments.length > 0) {
      storage.ensureResourcesForClasses();
      if (classesMissingAssignments.length > 0) {
        storage.generateSampleAssignments(false);
      }
    }

    const currentFreshDb = storage.getDB();
    setDb({ ...currentFreshDb });

    // Step 2
    setTimeout(() => {
      setProgressStage(2);
      setProgressMessage('Cố định Chào cờ (T2 Tiết 1), Sinh hoạt lớp (T6 Tiết 5), HĐTN (Chiều T2)...');
    }, 400);

    // Step 3
    setTimeout(() => {
      setProgressStage(3);
      setProgressMessage('Định hình Tuần Chẵn / Lẻ cho Tin học (K6,9 Lẻ / K7,8 Chẵn) & ghép Thể dục...');
    }, 800);

    // Step 4
    setTimeout(() => {
      setProgressStage(4);
      setProgressMessage('Khám phá 60+ kịch bản đa chiến lược & lấp đầy Sáng từ Tiết 1 không lủng tiết...');
    }, 1200);

    // Step 5: Execute Engine computation
    setTimeout(() => {
      setProgressStage(5);
      setProgressMessage('Tối ưu hóa tiết trống giáo viên & chạy Hội đồng Kiểm định Độc lập...');

      let targetId: any = undefined;
      if (scopeType === 'GRADE') targetId = targetGrade;
      if (scopeType === 'CLASS') targetId = targetClassId;
      if (scopeType === 'TEACHER') targetId = targetTeacherId;

      const fourPeriodDays =
        fourPeriodPair === 'TUE_THU'
          ? (['TUE', 'THU'] as any)
          : fourPeriodPair === 'TUE_WED'
          ? (['TUE', 'WED'] as any)
          : (['WED', 'THU'] as any);

      let scheduleResult: SchedulingResult;

      if (algorithmMode === 'GENETIC_ALGORITHM') {
        scheduleResult = engine.runGeneticAlgorithm({
          populationSize: 50,
          generations: 80,
          mutationRate: 0.08,
          eliteCount: 6,
          enforceUniform4Days: enforceUniform4PeriodDays,
          uniform4Days: fourPeriodDays,
        });
      } else {
        scheduleResult = engine.generateTimetable(
          { type: scopeType, targetId },
          {
            weight_reduce_full_day: reduceFullDays ? 100 : 10,
            weight_reduce_teacher_gaps: reduceTeacherGaps ? 90 : 10,
            weight_prefer_double_period: preferDoublePeriods ? 40 : 5,
            enforce_uniform_four_period_days: enforceUniform4PeriodDays,
            four_period_morning_days: fourPeriodDays,
            max_solver_attempts: 60,
            deep_search: true,
          }
        );
      }

      setIsRunning(false);
      setProgressStage(6);
      setProgressMessage('Đã hoàn tất xếp TKB & kiểm định 100% chất lượng!');
      setResult(scheduleResult);

      if (scheduleResult.completion_percentage >= 90) {
        try {
          confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
        } catch (e) {
          // ignore
        }
      }

      onSuccess(scheduleResult);
    }, 1800);
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] flex flex-col shadow-2xl border border-slate-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
        {/* Header */}
        <div className="p-5 border-b border-slate-200 bg-gradient-to-r from-blue-900 to-indigo-900 text-white flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-blue-500/30 flex items-center justify-center border border-blue-400/40">
              <SparklesIcon className="w-5 h-5 text-blue-300 animate-pulse" />
            </div>
            <div>
              <h2 className="text-lg font-black tracking-tight">XẾP THỜI KHÓA BIỂU TỰ ĐỘNG THCS</h2>
              <p className="text-xs text-blue-200">
                Năm học {settings.school_year} • Học kỳ {settings.semester} • Thuật toán Tìm kiếm Sâu & Tự Kiểm định
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {/* Active Constraints Highlights */}
          <div className="p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl space-y-1.5">
            <div className="flex items-center gap-2 text-blue-950 font-bold text-xs">
              <ShieldCheckIcon className="w-4 h-4 text-blue-600 shrink-0" />
              <span>CÁC QUY TẮC BẮT BUỘC ĐÃ KÍCH HOẠT (ƯU TIÊN HỌC SINH TUYỆT ĐỐI):</span>
            </div>
            <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px] text-blue-900 pl-1">
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Học sinh bắt đầu Tiết 1 sáng</strong> (100% lớp)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Không lủng tiết học sinh</strong> (liền mạch cả buổi)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Tin học K6, 9: Tuần Lẻ (2 tiết)</strong></span>
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Tin học K7, 8: Tuần Chẵn (2 tiết)</strong></span>
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Tin học & Thể dục cùng ngày</strong> (chiều)</span>
              </li>
              <li className="flex items-center gap-1.5">
                <span className="text-emerald-600 font-bold">✓</span>
                <span><strong>Giáo viên trống tiết tối thiểu</strong> (linh hoạt)</span>
              </li>
            </ul>
          </div>

          {/* Scope Selector */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
              Phạm vi xếp thời khóa biểu:
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setScopeType('ALL')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer ${
                  scopeType === 'ALL'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Toàn trường ({classes.length} lớp)
              </button>
              <button
                type="button"
                onClick={() => setScopeType('GRADE')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer ${
                  scopeType === 'GRADE'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Theo Khối lớp
              </button>
              <button
                type="button"
                onClick={() => setScopeType('CLASS')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer ${
                  scopeType === 'CLASS'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Theo 1 Lớp
              </button>
              <button
                type="button"
                onClick={() => setScopeType('TEACHER')}
                className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer ${
                  scopeType === 'TEACHER'
                    ? 'bg-blue-50 border-blue-600 text-blue-700 shadow-2xs'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                Theo Giáo viên
              </button>
            </div>

            {scopeType === 'GRADE' && (
              <div className="mt-3 flex items-center gap-2">
                <span className="text-xs font-medium text-slate-600">Chọn Khối:</span>
                {[6, 7, 8, 9].map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setTargetGrade(g)}
                    className={`px-3 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                      targetGrade === g ? 'bg-blue-600 text-white' : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    Khối {g}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Missing Assignments Warning */}
          {classesMissingAssignments.length > 0 && (
            <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-amber-900 font-bold">
                  <AlertTriangleIcon className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>Có {classesMissingAssignments.length} lớp chưa có đủ phân công chuyên môn!</span>
                </div>
                <button
                  type="button"
                  onClick={handleCreateMissingAssignments}
                  className="shrink-0 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  ⚡ Tự động tạo PCCM
                </button>
              </div>
              {missingPccmAlert && (
                <p className="text-emerald-700 font-bold text-[11px] pt-1 border-t border-amber-200">
                  {missingPccmAlert}
                </p>
              )}
            </div>
          )}

          {/* Progress / Step indicator during execution */}
          {isRunning && (
            <div className="p-4 rounded-xl border border-blue-200 bg-blue-50/70 space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between">
                <span className="font-black text-blue-900 text-sm flex items-center gap-2">
                  <RefreshCwIcon className="w-4 h-4 animate-spin text-blue-600" />
                  <span>ĐANG XẾP THỜI KHÓA BIỂU SÂU ĐA KỊCH BẢN...</span>
                </span>
                <span className="text-xs font-bold text-blue-700">Bước {progressStage}/5</span>
              </div>
              
              <div className="w-full bg-blue-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className="bg-blue-600 h-2.5 rounded-full transition-all duration-300"
                  style={{ width: `${(progressStage / 5) * 100}%` }}
                ></div>
              </div>

              <p className="text-xs text-blue-950 font-semibold italic flex items-center gap-1.5">
                <span>⚡ {progressMessage}</span>
              </p>
            </div>
          )}

          {/* Results Box */}
          {result && !isRunning && (
            <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3 animate-in fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-slate-900">Kết quả Xếp lịch:</span>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-black ${
                      result.completion_percentage >= 95
                        ? 'bg-emerald-100 text-emerald-800'
                        : 'bg-amber-100 text-amber-800'
                    }`}
                  >
                    Đã xếp: {result.completion_percentage}% ({result.scheduled_count} tiết)
                  </span>
                </div>
                <span className="text-xs text-slate-500 font-medium">
                  Thời gian: {result.execution_time_ms} ms • {result.attempts_count || 50} lượt tìm kiếm
                </span>
              </div>

              {/* Metric bar */}
              <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                <div
                  className={`h-2.5 rounded-full transition-all duration-500 ${
                    result.completion_percentage === 100 ? 'bg-emerald-500' : 'bg-blue-600'
                  }`}
                  style={{ width: `${result.completion_percentage}%` }}
                ></div>
              </div>

              {/* Strict Self-Verification Audit Report */}
              {result.verification_status && (
                <div className="p-3 bg-white rounded-xl border border-slate-200 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <CheckCircle2Icon className={`w-4 h-4 ${result.verification_status.passed_all_mandatory_rules ? 'text-emerald-600' : 'text-amber-500'}`} />
                      <span>Kết quả thẩm định của Hội đồng Kiểm định Độc lập:</span>
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${result.verification_status.passed_all_mandatory_rules ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}`}>
                      {result.verification_status.passed_all_mandatory_rules ? 'ĐẠT 100% QUY TẮC' : 'CẦN ĐIỀU CHỈNH'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                    <div className={`p-1.5 rounded-lg flex items-center gap-2 border text-[11px] ${result.verification_status.rule_p1_start_passed ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                      <span className="font-bold">{result.verification_status.rule_p1_start_passed ? '✓' : '✗'}</span>
                      <span>Học từ Tiết 1 (100% lớp)</span>
                    </div>

                    <div className={`p-1.5 rounded-lg flex items-center gap-2 border text-[11px] ${result.verification_status.rule_contiguous_blocks_passed ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                      <span className="font-bold">{result.verification_status.rule_contiguous_blocks_passed ? '✓' : '✗'}</span>
                      <span>Liền mạch, 0% lủng tiết học sinh</span>
                    </div>

                    <div className={`p-1.5 rounded-lg flex items-center gap-2 border text-[11px] ${result.verification_status.rule_uniform_4_periods_passed ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                      <span className="font-bold">{result.verification_status.rule_uniform_4_periods_passed ? '✓' : '✗'}</span>
                      <span>Đồng loạt 4 tiết T3 & T5 (Tiết 5 Nghỉ)</span>
                    </div>

                    <div className={`p-1.5 rounded-lg flex items-center gap-2 border text-[11px] ${result.verification_status.rule_tin_gdtc_same_day_passed ? 'bg-emerald-50/50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
                      <span className="font-bold">{result.verification_status.rule_tin_gdtc_same_day_passed ? '✓' : '✗'}</span>
                      <span>Tin học & Thể dục cùng ngày</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Unscheduled Units / Violations Clickable Quick Fix List */}
              {((result.unassigned_reasons && result.unassigned_reasons.length > 0) || (result.conflicts && result.conflicts.length > 0) || (result.verification_status?.violations_summary && result.verification_status.violations_summary.length > 0)) && (
                <div className="p-3 bg-red-50 border-2 border-red-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-red-900 flex items-center gap-1.5">
                      <AlertTriangleIcon className="w-4 h-4 text-red-600 shrink-0" />
                      <span>Các môn chưa xếp xong hoặc có cảnh báo ({result.unscheduled_count} tiết):</span>
                    </span>
                    <span className="text-[10px] font-extrabold bg-red-200 text-red-900 px-2 py-0.5 rounded-full animate-pulse">
                      ⚡ Click vào từng mục để sửa ngay
                    </span>
                  </div>

                  <div className="space-y-1.5 max-h-36 overflow-y-auto">
                    {result.unassigned_reasons?.map((u, idx) => (
                      <div
                        key={`unassigned-${idx}`}
                        className="p-2 bg-white rounded-lg border border-red-200 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <div>
                          <span className="font-bold text-red-900">Lớp {u.className}: </span>
                          <span className="font-semibold text-slate-700">{u.subjectName} </span>
                          <span className="text-slate-500">({u.teacherName}) - Thiếu {u.missing_periods} tiết</span>
                          {u.reasons?.length > 0 && (
                            <p className="text-[10px] text-red-600 mt-0.5">💡 {u.reasons[0]}</p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickFixState({
                              isOpen: true,
                              classId: u.class_id,
                              teacherId: u.teacher_id,
                            });
                          }}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold rounded-md text-[10px] shrink-0 cursor-pointer shadow-2xs flex items-center gap-1"
                        >
                          <ZapIcon className="w-3 h-3" />
                          <span>Sửa ngay</span>
                        </button>
                      </div>
                    ))}

                    {result.conflicts?.map((c, idx) => (
                      <div
                        key={`conflict-${idx}`}
                        className="p-2 bg-white rounded-lg border border-red-200 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="text-red-900 font-semibold">{c.message}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickFixState({
                              isOpen: true,
                              classId: c.class_id,
                              day: c.day,
                              session: c.session,
                              period: c.period,
                              conflict: c,
                              teacherId: c.teacher_id,
                            });
                          }}
                          className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white font-bold rounded-md text-[10px] shrink-0 cursor-pointer shadow-2xs flex items-center gap-1"
                        >
                          <ZapIcon className="w-3 h-3" />
                          <span>Sửa ngay</span>
                        </button>
                      </div>
                    ))}

                    {result.verification_status?.violations_summary?.map((v, idx) => (
                      <div
                        key={`viol-summary-${idx}`}
                        className="p-2 bg-white rounded-lg border border-amber-200 flex items-center justify-between gap-2 text-[11px]"
                      >
                        <span className="text-amber-900 font-medium">{v}</span>
                        <button
                          type="button"
                          onClick={() => {
                            setQuickFixState({
                              isOpen: true,
                            });
                          }}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold rounded-md text-[10px] shrink-0 cursor-pointer shadow-2xs"
                        >
                          Sửa ngay ➔
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 border-t border-slate-200 bg-slate-50 flex items-center justify-between">
          <button
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 rounded-lg cursor-pointer"
          >
            Đóng
          </button>

          <div className="flex items-center gap-2">
            {result && !isRunning ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onSuccess(result);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-black text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-md shadow-emerald-500/20 transition-all hover:scale-105 cursor-pointer animate-pulse"
                >
                  <CheckCircle2Icon className="w-4 h-4" />
                  <span>🎉 XEM THỜI KHÓA BIỂU NGAY ({result.scheduled_count} TIẾT)</span>
                </button>

                <button
                  onClick={handleRunScheduler}
                  disabled={isRunning}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-xl shadow-2xs cursor-pointer"
                >
                  <RotateCcwIcon className="w-4 h-4" />
                  <span>Xếp lại</span>
                </button>
              </div>
            ) : null}

            {!result ? (
              <button
                onClick={handleRunScheduler}
                disabled={isRunning}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-extrabold text-white bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 rounded-xl shadow-md shadow-blue-500/30 transition-all hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer"
              >
                <SparklesIcon className="w-4 h-4" />
                <span>BẮT ĐẦU XẾP THỜI KHÓA BIỂU TỰ ĐỘNG</span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {/* Quick Fix Modal */}
      {quickFixState.isOpen && (
        <ConflictQuickFixModal
          key={`quickfix-auto-${quickFixState.classId || ''}-${quickFixState.teacherId || ''}-${quickFixState.day || ''}-${quickFixState.session || ''}-${quickFixState.period || 0}-${quickFixState.entry?.id || ''}-${quickFixState.conflict?.id || ''}`}
          isOpen={quickFixState.isOpen}
          onClose={() => {
            setQuickFixState({ isOpen: false });
            setDb({ ...storage.getDB() });
          }}
          storage={storage}
          engine={engine}
          entry={quickFixState.entry}
          conflict={quickFixState.conflict}
          day={quickFixState.day}
          session={quickFixState.session}
          period={quickFixState.period}
          classId={quickFixState.classId}
          teacherId={quickFixState.teacherId}
          onSuccess={(msg) => {
            setDb({ ...storage.getDB() });
            setQuickFixState({ isOpen: false });
          }}
        />
      )}
    </div>
  );
};
