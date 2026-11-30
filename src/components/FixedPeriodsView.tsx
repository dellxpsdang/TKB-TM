import React, { useState } from 'react';
import {
  Lock,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Flag,
  Users2,
  Calendar,
  Layers,
  Sparkles,
  Zap,
  Info,
  Sliders,
  RotateCcw,
  Check,
  Award,
  Link as LinkIcon,
  ToggleLeft,
  ToggleRight,
  Sun,
  Moon,
  ShieldCheck,
  Monitor,
  Laptop,
  GraduationCap,
  AlertTriangle,
} from 'lucide-react';
import {
  FixedPeriod,
  FixedPeriodType,
  DayOfWeek,
  SessionType,
  DAYS_OF_WEEK,
  DAY_NAMES,
  CrossSessionPairing,
  FixedSubjectSessionRule,
  GradeInformaticsConfig,
  GradeInformaticsPatternMode,
} from '../types';
import { StorageService } from '../db/storage';

interface FixedPeriodsViewProps {
  storage: StorageService;
}

export const FixedPeriodsView: React.FC<FixedPeriodsViewProps> = ({ storage }) => {
  const db = storage.getDB();
  const fixedPeriods = db.fixedPeriods || [];
  const crossSessionPairings = db.crossSessionPairings || [];
  const fixedSubjectRules = db.fixedSubjectRules || [];
  const classes = db.classes || [];
  const teachers = db.teachers || [];
  const subjects = db.subjects || [];
  const rooms = db.rooms || [];
  const requirements = db.teachingRequirements || [];
  const assignments = db.teachingAssignments || [];

  const [activeTab, setActiveTab] = useState<
    'CROSS_PAIRINGS' | 'INFORMATICS_BIWEEKLY' | 'FIXED_SUBJECTS' | 'TRADITIONAL_FIXED'
  >('CROSS_PAIRINGS');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // State for Informatics Biweekly / Grade pattern
  const [informaticsConfigs, setInformaticsConfigs] = useState<Record<number, GradeInformaticsConfig>>(() =>
    storage.getInformaticsGradeConfigs()
  );

  // Modal State for FixedSubjectSessionRule (Tab 1)
  const [isFixedSubModalOpen, setIsFixedSubModalOpen] = useState(false);
  const [editingFixedSub, setEditingFixedSub] = useState<FixedSubjectSessionRule | null>(null);
  const [subRuleName, setSubRuleName] = useState('');
  const [subRuleSubjectId, setSubRuleSubjectId] = useState('sub-hdtn');
  const [subRuleDay, setSubRuleDay] = useState<DayOfWeek>('MON');
  const [subRuleSession, setSubRuleSession] = useState<SessionType>('AFTERNOON');
  const [subRuleStartPeriod, setSubRuleStartPeriod] = useState<number>(1);
  const [subRulePeriodsCount, setSubRulePeriodsCount] = useState<number>(3);
  const [subRuleScope, setSubRuleScope] = useState<'ALL_SCHOOL' | 'GRADE' | 'CLASS'>('ALL_SCHOOL');
  const [subRuleTargetGrades, setSubRuleTargetGrades] = useState<number[]>([6, 7, 8, 9]);
  const [subRuleTargetClassIds, setSubRuleTargetClassIds] = useState<string[]>([]);
  const [subRuleNotes, setSubRuleNotes] = useState('');

  // Modal State for CrossSessionPairing (Tab 2)
  const [isPairingModalOpen, setIsPairingModalOpen] = useState(false);
  const [editingPairing, setEditingPairing] = useState<CrossSessionPairing | null>(null);
  const [pairingName, setPairingName] = useState('');
  const [pairingSubjectIds, setPairingSubjectIds] = useState<string[]>(['sub-tin', 'sub-gdtc']);
  const [pairingGrades, setPairingGrades] = useState<number[]>([6, 7, 8, 9]);
  const [pairingConsecutive, setPairingConsecutive] = useState(true);
  const [pairingNotes, setPairingNotes] = useState('');

  // Modal State for Traditional FixedPeriod (Tab 3)
  const [isTradModalOpen, setIsTradModalOpen] = useState(false);
  const [tradDay, setTradDay] = useState<DayOfWeek>('MON');
  const [tradSession, setTradSession] = useState<SessionType>('MORNING');
  const [tradPeriod, setTradPeriod] = useState<number>(1);
  const [tradType, setTradType] = useState<FixedPeriodType>('FLAG_CEREMONY');
  const [tradClassId, setTradClassId] = useState<string>('');
  const [tradNotes, setTradNotes] = useState<string>('');

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  // --- Handlers for Tab 1: Fixed Subject Session Rules ---
  const openAddFixedSubModal = () => {
    setEditingFixedSub(null);
    setSubRuleName('Cố định HĐTN vào Chiều Thứ 2 Toàn trường');
    setSubRuleSubjectId(subjects.find((s) => s.subject_code === 'HDTN')?.id || subjects[0]?.id || 'sub-hdtn');
    setSubRuleDay('MON');
    setSubRuleSession('AFTERNOON');
    setSubRuleStartPeriod(1);
    setSubRulePeriodsCount(3);
    setSubRuleScope('ALL_SCHOOL');
    setSubRuleTargetGrades([6, 7, 8, 9]);
    setSubRuleTargetClassIds([]);
    setSubRuleNotes('Toàn bộ các lớp học HĐTN vào Chiều Thứ 2 tiết 1-3.');
    setIsFixedSubModalOpen(true);
  };

  const openEditFixedSubModal = (rule: FixedSubjectSessionRule) => {
    setEditingFixedSub(rule);
    setSubRuleName(rule.name);
    setSubRuleSubjectId(rule.subject_id);
    setSubRuleDay(rule.day_of_week);
    setSubRuleSession(rule.session);
    setSubRuleStartPeriod(rule.start_period);
    setSubRulePeriodsCount(rule.periods_count);
    setSubRuleScope(rule.target_scope);
    setSubRuleTargetGrades(rule.target_grades || [6, 7, 8, 9]);
    setSubRuleTargetClassIds(rule.target_class_ids || []);
    setSubRuleNotes(rule.notes || '');
    setIsFixedSubModalOpen(true);
  };

  const handleSaveFixedSub = (e: React.FormEvent) => {
    e.preventDefault();
    if (subRuleScope === 'CLASS' && subRuleTargetClassIds.length === 0) {
      showToast('Hãy chọn ít nhất một lớp áp dụng.');
      return;
    }
    const item: FixedSubjectSessionRule = {
      id: editingFixedSub ? editingFixedSub.id : `rule-fixed-sub-${Date.now()}`,
      name: subRuleName,
      subject_id: subRuleSubjectId,
      day_of_week: subRuleDay,
      session: subRuleSession,
      start_period: Number(subRuleStartPeriod),
      periods_count: Number(subRulePeriodsCount),
      target_scope: subRuleScope,
      target_grades: subRuleScope === 'GRADE' ? subRuleTargetGrades : [6, 7, 8, 9],
      target_class_ids: subRuleScope === 'CLASS' ? subRuleTargetClassIds : [],
      active: true,
      notes: subRuleNotes,
    };
    storage.saveFixedSubjectRule(item);
    setIsFixedSubModalOpen(false);
    showToast(`Đã lưu quy tắc cố định môn học "${item.name}" thành công!`);
  };

  const handleDeleteFixedSub = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa quy tắc cố định môn học này?')) {
      storage.deleteFixedSubjectRule(id);
      showToast('Đã xóa quy tắc cố định.');
    }
  };

  // --- Handlers for Tab 2: Cross Session Pairings ---
  const openAddPairingModal = () => {
    setEditingPairing(null);
    setPairingName('Tin học & Thể dục đi chung chéo buổi');
    const tinSub = subjects.find((s) => s.subject_code === 'TIN');
    const gdtcSub = subjects.find((s) => s.subject_code === 'GDTC');
    setPairingSubjectIds([tinSub?.id || 'sub-tin', gdtcSub?.id || 'sub-gdtc']);
    setPairingGrades([6, 7, 8, 9]);
    setPairingConsecutive(true);
    setPairingNotes('Tin học 2 tiết luân phiên tuần chẵn/lẻ; GDTC 2 tiết mọi tuần. Khi có Tin, hai môn xếp liền nhau trong cùng buổi chiều, thứ tự linh hoạt và có thể đổi giữa các lớp. Tuần nghỉ Tin vẫn giữ nguyên lịch GDTC.');
    setIsPairingModalOpen(true);
  };

  const openEditPairingModal = (pairing: CrossSessionPairing) => {
    setEditingPairing(pairing);
    setPairingName(pairing.name);
    setPairingSubjectIds(pairing.subject_ids);
    setPairingGrades(pairing.target_grades || [6, 7, 8, 9]);
    setPairingConsecutive(pairing.consecutive);
    setPairingNotes(pairing.notes || '');
    setIsPairingModalOpen(true);
  };

  const handleSavePairing = (e: React.FormEvent) => {
    e.preventDefault();
    if (pairingSubjectIds.length < 2) {
      alert('Vui lòng chọn ít nhất 2 môn học để ghép cặp!');
      return;
    }

    const item: CrossSessionPairing = {
      id: editingPairing ? editingPairing.id : `pairing-${Date.now()}`,
      name: pairingName,
      subject_ids: pairingSubjectIds,
      target_grades: pairingGrades,
      priority_order: 1,
      consecutive: pairingConsecutive,
      active: true,
      notes: pairingNotes,
    };
    storage.saveCrossSessionPairing(item);
    setIsPairingModalOpen(false);
    showToast(`Đã lưu cặp môn chéo buổi "${item.name}" thành công!`);
  };

  const handleDeletePairing = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa cặp môn chéo buổi này?')) {
      storage.deleteCrossSessionPairing(id);
      showToast('Đã xóa cấu hình ghép cặp.');
    }
  };

  // --- Handlers for Tab: Informatics Biweekly (Tin học tuần chẵn / lẻ) ---
  const handleSaveInformaticsForGrade = (grade: number, config: Partial<GradeInformaticsConfig>) => {
    const res = storage.applyInformaticsGradePattern(grade, config);
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(`✅ Đã áp dụng cấu hình môn Tin học cho Khối ${grade} (${res.updatedCount} lớp đã cập nhật chu kỳ).`);
  };

  const handleApplyOptimizedWholeSchool = () => {
    const res = storage.applyOptimizedInformaticsWholeSchool();
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(
      `⚡ Đã áp dụng phân bổ chuẩn toàn trường: Khối 6 & 9 (Tuần lẻ 2 tiết) • Khối 7 & 8 (Tuần chẵn 2 tiết) cho ${res.updatedCount} lớp.`
    );
  };

  const handleApplyAlternatingAll = () => {
    let count = 0;
    [6, 7, 8, 9].forEach((g) => {
      const res = storage.applyInformaticsGradePattern(g, {
        mode: 'ALTERNATING_CLASSES',
        periods_per_cycle: 2,
        allowed_session: 'AFTERNOON',
      });
      count += res.updatedCount;
    });
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(`⚡ Đã thiết lập xoay tua lớp chẵn/lẻ cho tất cả các khối (${count} lớp).`);
  };

  const handleResetEveryWeek = () => {
    let count = 0;
    [6, 7, 8, 9].forEach((g) => {
      const res = storage.applyInformaticsGradePattern(g, {
        mode: 'EVERY_WEEK',
        periods_per_cycle: 1,
        allowed_session: 'AFTERNOON',
      });
      count += res.updatedCount;
    });
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(`Đã thiết lập học hàng tuần (1 tiết/tuần) cho tất cả các khối (${count} lớp).`);
  };

  const handleConfigChange = (grade: number, updates: Partial<GradeInformaticsConfig>) => {
    setInformaticsConfigs((prev) => ({
      ...prev,
      [grade]: {
        ...(prev[grade] || { grade, mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' }),
        ...updates,
      },
    }));
  };

  const handleAutoAssignTinTeacherForGrade = (grade: number) => {
    const tinSub = subjects.find(
      (s) =>
        s.id === 'sub-tin' ||
        s.subject_code?.toUpperCase() === 'TIN' ||
        s.subject_name?.toLowerCase().includes('tin học') ||
        s.subject_name?.toLowerCase() === 'tin'
    );
    if (!tinSub) {
      showToast('Không tìm thấy môn Tin học trong hệ thống!');
      return;
    }

    const tinTeacher =
      teachers.find(
        (t) =>
          t.department?.toLowerCase().includes('tin') ||
          t.department?.toLowerCase().includes('toán') ||
          t.full_name?.toLowerCase().includes('cường')
      ) || teachers[0];

    if (!tinTeacher) {
      showToast('Không tìm thấy giáo viên nào để phân công!');
      return;
    }

    const gradeClasses = classes.filter((c) => c.grade === grade);
    let assignedCount = 0;
    const currentAssignments = storage.getTeachingAssignments();

    gradeClasses.forEach((cls) => {
      const existing = currentAssignments.find(
        (a) => a.class_id === cls.id && a.subject_id === tinSub.id
      );
      if (!existing) {
        storage.saveAssignment({
          id: `asg-${cls.id}-${tinSub.id}`,
          class_id: cls.id,
          teacher_id: tinTeacher.id,
          subject_id: tinSub.id,
          periods_per_week: 2,
          notes: `Phân công Tin học Khối ${grade}`,
          active: true,
        });
        assignedCount++;
      }
    });

    // Reapply config
    const cfg = informaticsConfigs[grade] || { grade, mode: 'EVEN_WEEK', periods_per_cycle: 2, allowed_session: 'AFTERNOON' };
    storage.applyInformaticsGradePattern(grade, cfg);
    setInformaticsConfigs({ ...storage.getInformaticsGradeConfigs() });
    showToast(`✅ Đã phân công Thầy/Cô ${tinTeacher.full_name} dạy Tin học cho ${assignedCount} lớp Khối ${grade}!`);
  };

  const handleQuickAddPairingTemplate = (type: 'TIN_GDTC' | 'CONG_NGHE_NGHE_THUAT' | 'HDTN_GDCD') => {
    if (type === 'TIN_GDTC') {
      const tin = subjects.find((s) => s.subject_code === 'TIN')?.id || 'sub-tin';
      const gdtc = subjects.find((s) => s.subject_code === 'GDTC')?.id || 'sub-gdtc';
      const exists = crossSessionPairings.some((p) => p.subject_ids.includes(tin) && p.subject_ids.includes(gdtc));
      if (exists) {
        showToast('Cặp môn Tin học & Thể dục đã có trong danh sách!');
        return;
      }
      storage.saveCrossSessionPairing({
        id: `pairing-tin-gdtc-${Date.now()}`,
        name: 'Tin học & Thể dục đi chung chéo buổi',
        subject_ids: [tin, gdtc],
        target_grades: [6, 7, 8, 9],
        priority_order: 1,
        consecutive: true,
        active: true,
        notes: 'Tin học 2 tiết theo tuần chẵn/lẻ; GDTC 2 tiết mọi tuần. Khi có Tin, hai môn xếp liền nhau trong cùng buổi chiều, thứ tự linh hoạt; tuần nghỉ Tin vẫn giữ lịch GDTC.',
      });
      showToast('Đã thêm thành công cặp môn Tin học & Thể dục!');
    } else if (type === 'CONG_NGHE_NGHE_THUAT') {
      const cn = subjects.find((s) => s.subject_code === 'CONG_NGHE')?.id || 'sub-cong-nghe';
      const nt = subjects.find((s) => s.subject_code === 'AN' || s.subject_code === 'MT' || s.subject_code === 'NGHE_THUAT')?.id || 'sub-nghe-thuat';
      const exists = crossSessionPairings.some((p) => p.subject_ids.includes(cn) && p.subject_ids.includes(nt));
      if (exists) {
        showToast('Cặp môn Công nghệ & Nghệ thuật đã có trong danh sách!');
        return;
      }
      storage.saveCrossSessionPairing({
        id: `pairing-cn-nt-${Date.now()}`,
        name: 'Công nghệ & Nghệ thuật đi chung chéo buổi',
        subject_ids: [cn, nt],
        target_grades: [6, 7, 8, 9],
        priority_order: 2,
        consecutive: true,
        active: true,
        notes: 'Ghép cặp môn năng khiếu và thực hành vào cùng 1 buổi chiều.',
      });
      showToast('Đã thêm thành công cặp môn Công nghệ & Nghệ thuật!');
    } else if (type === 'HDTN_GDCD') {
      const hdtn = subjects.find((s) => s.subject_code === 'HDTN')?.id || 'sub-hdtn';
      const gdcd = subjects.find((s) => s.subject_code === 'GDCD')?.id || 'sub-gdcd';
      storage.saveCrossSessionPairing({
        id: `pairing-hdtn-gdcd-${Date.now()}`,
        name: 'HĐTN & Giáo dục công dân đi chung chéo buổi',
        subject_ids: [hdtn, gdcd],
        target_grades: [6, 7, 8, 9],
        priority_order: 3,
        consecutive: true,
        active: true,
        notes: 'Gom các hoạt động giáo dục tập thể vào buổi chiều.',
      });
      showToast('Đã thêm thành công cặp môn HĐTN & GDCD!');
    }
  };

  // --- Handlers for Tab 3: Traditional Fixed Periods ---
  const handleSaveTrad = (e: React.FormEvent) => {
    e.preventDefault();
    const newItem: FixedPeriod = {
      id: `fix-${Date.now()}`,
      day_of_week: tradDay,
      session: tradSession,
      period: tradPeriod,
      type: tradType,
      class_id: tradClassId || undefined,
      locked: true,
      notes: tradNotes || (tradType === 'FLAG_CEREMONY' ? 'Chào cờ đầu tuần' : 'Sinh hoạt lớp cuối tuần'),
    };
    storage.saveFixedPeriod(newItem);
    setIsTradModalOpen(false);
    showToast('Đã thêm tiết cố định thành công!');
  };

  const handleDeleteTrad = (id: string) => {
    if (confirm('Bạn có chắc chắn muốn xóa tiết cố định này?')) {
      storage.deleteFixedPeriod(id);
      showToast('Đã xóa tiết cố định.');
    }
  };

  const toggleGradeSelection = (g: number, currentList: number[], setFn: (v: number[]) => void) => {
    if (currentList.includes(g)) {
      setFn(currentList.filter((x) => x !== g));
    } else {
      setFn([...currentList, g].sort());
    }
  };

  const toggleSubjectInPairing = (sId: string) => {
    if (pairingSubjectIds.includes(sId)) {
      setPairingSubjectIds(pairingSubjectIds.filter((x) => x !== sId));
    } else {
      setPairingSubjectIds([...pairingSubjectIds, sId]);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Educational Banner */}
      <div className="bg-gradient-to-r from-indigo-950 via-purple-950 to-slate-900 text-white rounded-2xl p-4 sm:p-5 shadow-sm border border-indigo-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-500/20 flex items-center justify-center border border-indigo-400/30 shrink-0">
              <ShieldCheck className="w-5 h-5 text-indigo-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-indigo-400/20 text-indigo-300 border border-indigo-300/30">
                  Tối Ưu Sư Phạm & Phòng Bộ Môn
                </span>
                <h2 className="text-base sm:text-lg font-black tracking-tight">
                  QUY TẮC CHÉO MÔN ĐI KÈM & TIN HỌC TUẦN CHẴN / LẺ
                </h2>
              </div>
              <p className="text-xs text-indigo-100/90 mt-1 leading-relaxed">
                💡 <strong>1. Chéo môn đi kèm:</strong> Tin học luân phiên tuần; GDTC học hằng tuần. Khi có Tin, hai môn xếp liền nhau và được đổi thứ tự giữa các lớp.<br className="hidden sm:inline" />
                💡 <strong>2. Tin học tuần chẵn/lẻ:</strong> Cho phép thiết lập học 2 tiết/tuần chẵn hoặc lẻ cho từng khối (K6, K7, K8, K9), giải phóng 50% phòng máy và cho phép xoay tua tối ưu.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-2 rounded-xl border border-slate-200 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-1 rounded-lg border border-slate-200">
          <button
            onClick={() => setActiveTab('CROSS_PAIRINGS')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'CROSS_PAIRINGS'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <LinkIcon className="w-4 h-4" />
            <span>1. QUY TẮC CHÉO MÔN ĐI KÈM</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 text-white">
              {crossSessionPairings.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('INFORMATICS_BIWEEKLY')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'INFORMATICS_BIWEEKLY'
                ? 'bg-teal-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Monitor className="w-4 h-4" />
            <span>2. TIN HỌC TUẦN CHẴN / LẺ THEO KHỐI</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 text-white">
              4 Khối (K6-K9)
            </span>
          </button>

          <button
            onClick={() => setActiveTab('FIXED_SUBJECTS')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'FIXED_SUBJECTS'
                ? 'bg-amber-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>3. CỐ ĐỊNH MÔN CHÉO BUỔI (HĐTN...)</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 text-white">
              {fixedSubjectRules.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('TRADITIONAL_FIXED')}
            className={`flex items-center gap-2 px-3.5 py-2 text-xs font-black rounded-md transition-all cursor-pointer ${
              activeTab === 'TRADITIONAL_FIXED'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Lock className="w-4 h-4" />
            <span>4. CHÀO CỜ & SINH HOẠT LỚP</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-white/20 text-white">
              {fixedPeriods.length}
            </span>
          </button>
        </div>

        <div>
          {activeTab === 'CROSS_PAIRINGS' && (
            <button
              onClick={openAddPairingModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>+ Thêm Cặp Môn Đi Kèm</span>
            </button>
          )}

          {activeTab === 'INFORMATICS_BIWEEKLY' && (
            <button
              onClick={handleApplyOptimizedWholeSchool}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-teal-600 hover:bg-teal-700 rounded-lg shadow-sm transition-colors cursor-pointer"
              title="Khối 6&9 Lẻ, Khối 7&8 Chẵn"
            >
              <Zap className="w-4 h-4" />
              <span>⚡ Áp Dụng Chuẩn Toàn Trường (K6,9 Lẻ - K7,8 Chẵn)</span>
            </button>
          )}

          {activeTab === 'FIXED_SUBJECTS' && (
            <button
              onClick={openAddFixedSubModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm Cố Định Môn Học</span>
            </button>
          )}

          {activeTab === 'TRADITIONAL_FIXED' && (
            <button
              onClick={() => {
                setTradDay('MON');
                setTradSession('MORNING');
                setTradPeriod(1);
                setTradType('FLAG_CEREMONY');
                setTradClassId('');
                setTradNotes('');
                setIsTradModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm Tiết Cố Định</span>
            </button>
          )}
        </div>
      </div>

      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 flex items-center gap-2.5 text-emerald-900 text-xs font-semibold shadow-xs animate-in fade-in">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* TAB 1: CỐ ĐỊNH MÔN CHÉO BUỔI (HĐTN CHIỀU THỨ 2 TOÀN TRƯỜNG / THEO KHỐI) */}
      {activeTab === 'FIXED_SUBJECTS' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {fixedSubjectRules.map((rule) => {
              const sub = subjects.find((s) => s.id === rule.subject_id);
              return (
                <div
                  key={rule.id}
                  className={`bg-white rounded-2xl border p-5 shadow-2xs transition-all flex flex-col justify-between ${
                    rule.active ? 'border-amber-300 ring-1 ring-amber-100' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="w-4 h-4 rounded-full shadow-2xs shrink-0"
                          style={{ backgroundColor: sub?.color || '#F59E0B' }}
                        />
                        <div>
                          <h3 className="font-extrabold text-sm text-slate-900">{rule.name}</h3>
                          <span className="text-[11px] font-bold text-slate-500">
                            Môn: {sub?.subject_name} ({sub?.subject_code})
                          </span>
                        </div>
                      </div>

                      <button
                        onClick={() => storage.toggleFixedSubjectRule(rule.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black cursor-pointer transition-all ${
                          rule.active
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {rule.active ? <ToggleRight className="w-4 h-4 text-emerald-700" /> : <ToggleLeft className="w-4 h-4" />}
                        <span>{rule.active ? 'ĐANG BẬT' : 'ĐÃ TẮT'}</span>
                      </button>
                    </div>

                    {/* Details Box */}
                    <div className="mt-4 grid grid-cols-2 gap-2.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <span className="text-slate-500 font-semibold block text-[10px] uppercase">Thời gian cố định:</span>
                        <strong className="text-amber-800 font-black text-xs">
                          {DAY_NAMES[rule.day_of_week]} • {rule.session === 'MORNING' ? '☀️ Buổi Sáng' : '🌙 Buổi Chiều'}
                        </strong>
                      </div>
                      <div>
                        <span className="text-slate-500 font-semibold block text-[10px] uppercase">Khung tiết:</span>
                        <strong className="text-blue-700 font-black text-xs">
                          Tiết {rule.start_period} ➔ Tiết {rule.start_period + rule.periods_count - 1} ({rule.periods_count} tiết)
                        </strong>
                      </div>
                      <div className="col-span-2 pt-1 border-t border-slate-200 flex items-center justify-between">
                        <div>
                          <span className="text-slate-500 font-semibold text-[10px] uppercase mr-1.5">Phạm vi:</span>
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800">
                            {rule.target_scope === 'ALL_SCHOOL'
                              ? 'Toàn trường (Tất cả các lớp)'
                              : rule.target_scope === 'GRADE'
                              ? `Các khối: ${rule.target_grades?.join(', ')}`
                              : `Lớp: ${(rule.target_class_ids || []).map((id) => classes.find((item) => item.id === id)?.class_code || id).join(', ') || 'Chưa chọn lớp'}`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {rule.notes && (
                      <p className="text-xs text-slate-600 mt-2.5 italic">
                        📝 {rule.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-amber-700 flex items-center gap-1">
                      <Lock className="w-3.5 h-3.5" />
                      <span>Thuật toán khóa cứng 100% khi xếp tự động</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditFixedSubModal(rule)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Chỉnh sửa quy tắc"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteFixedSub(rule.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title="Xóa quy tắc"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {fixedSubjectRules.length === 0 && (
            <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300 p-6">
              <Calendar className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">Chưa có quy tắc cố định môn học chéo buổi nào</p>
              <p className="text-xs text-slate-500 mt-1">
                Nhấn "Thêm Cố Định Môn Học" để thiết lập môn HĐTN hoặc môn chuyên đề học cố định vào một buổi trong tuần.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 1: QUY TẮC CHÉO MÔN ĐI KÈM */}
      {activeTab === 'CROSS_PAIRINGS' && (
        <div className="space-y-4">
          <div className="bg-indigo-50/80 border border-indigo-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Info className="w-5 h-5 text-indigo-700 shrink-0 mt-0.5" />
              <div className="text-xs text-indigo-950 space-y-1">
                <p className="font-bold text-indigo-900">
                  ✨ Lợi ích sư phạm của Quy tắc Ghép cặp môn chéo buổi đi chung:
                </p>
                <p>
                  - Học sinh không phải đến trường 2 - 3 buổi chéo rải rác chỉ để học 1-2 tiết lẻ.
                </p>
                <p>
                  - Khi có Tin: xếp Tin và GDTC liền nhau trong cùng buổi chiều; các lớp có thể đổi thứ tự hai môn. Tuần nghỉ Tin vẫn giữ nguyên lịch GDTC.
                </p>
              </div>
            </div>

            {/* Quick Template Buttons */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => handleQuickAddPairingTemplate('TIN_GDTC')}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-[11px] shadow-xs cursor-pointer flex items-center gap-1 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Mẫu Tin học & Thể dục</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddPairingTemplate('CONG_NGHE_NGHE_THUAT')}
                className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] shadow-xs cursor-pointer flex items-center gap-1 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Mẫu Công nghệ & Nghệ thuật</span>
              </button>
              <button
                type="button"
                onClick={() => handleQuickAddPairingTemplate('HDTN_GDCD')}
                className="px-3 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-800 text-white font-bold text-[11px] shadow-xs cursor-pointer flex items-center gap-1 transition-all"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>+ Mẫu HĐTN & GDCD</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {crossSessionPairings.map((pairing) => {
              const pairedSubs = subjects.filter((s) => pairing.subject_ids.includes(s.id));
              return (
                <div
                  key={pairing.id}
                  className={`bg-white rounded-2xl border p-5 shadow-2xs transition-all flex flex-col justify-between ${
                    pairing.active ? 'border-indigo-300 ring-1 ring-indigo-100' : 'border-slate-200 opacity-60'
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                          <LinkIcon className="w-4 h-4 text-indigo-600" />
                          <span>{pairing.name}</span>
                        </h3>
                        <span className="text-[11px] font-bold text-slate-500">
                          {pairedSubs.length} môn học trong cặp đi trùng
                        </span>
                      </div>

                      <button
                        onClick={() => storage.toggleCrossSessionPairing(pairing.id)}
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-black cursor-pointer transition-all ${
                          pairing.active
                            ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-200'
                            : 'bg-slate-200 text-slate-600 hover:bg-slate-300'
                        }`}
                      >
                        {pairing.active ? <ToggleRight className="w-4 h-4 text-emerald-700" /> : <ToggleLeft className="w-4 h-4" />}
                        <span>{pairing.active ? 'ĐANG BẬT' : 'ĐÃ TẮT'}</span>
                      </button>
                    </div>

                    {/* Subject Badges */}
                    <div className="mt-3 flex flex-wrap gap-2">
                      {pairedSubs.map((s, idx) => (
                        <div
                          key={s.id}
                          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 bg-slate-50 shadow-2xs"
                        >
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                          <span className="font-black text-xs text-slate-800">{s.subject_name}</span>
                          <span className="text-[10px] text-slate-500">({s.subject_code})</span>
                          {idx < pairedSubs.length - 1 && (
                            <span className="text-xs font-black text-indigo-600 ml-1">+</span>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Details Box */}
                    <div className="mt-3.5 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-semibold text-[11px]">Khối áp dụng:</span>
                        <strong className="text-indigo-800 font-black">
                          {pairing.target_grades?.length
                            ? `Khối ${pairing.target_grades.join(', ')}`
                            : 'Toàn bộ các khối'}
                        </strong>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-slate-500 font-semibold text-[11px]">Xếp liên tiếp trong buổi:</span>
                        <span className="px-2 py-0.5 rounded text-[10px] font-black bg-emerald-100 text-emerald-800">
                          {pairing.consecutive ? '✓ Có (hai môn liền nhau; thứ tự linh hoạt)' : 'Linh hoạt'}
                        </span>
                      </div>
                    </div>

                    {pairing.notes && (
                      <p className="text-xs text-slate-600 mt-2.5 italic">
                        📝 {pairing.notes}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] font-bold text-indigo-700 flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                      <span>Thuật toán tự động gom vào cùng 1 buổi chéo</span>
                    </span>

                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => openEditPairingModal(pairing)}
                        className="p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        title="Chỉnh sửa cặp môn"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeletePairing(pairing.id)}
                        className="p-1.5 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                        title="Xóa cặp môn"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {crossSessionPairings.length === 0 && (
            <div className="text-center py-10 bg-white rounded-2xl border border-dashed border-slate-300 p-6">
              <LinkIcon className="w-10 h-10 text-slate-400 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-700">Chưa có quy tắc ghép cặp môn chéo buổi nào</p>
              <p className="text-xs text-slate-500 mt-1">
                Nhấn vào các mẫu nhanh phía trên để tạo cặp Tin học & Thể dục hoặc Công nghệ & Nghệ thuật.
              </p>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: THIẾT LẬP MÔN TIN HỌC THEO TUẦN CHẴN / LẺ CHO TỪNG KHỐI */}
      {activeTab === 'INFORMATICS_BIWEEKLY' && (
        <div className="space-y-6">
          {/* Top Pedagogical Banner */}
          <div className="bg-gradient-to-br from-teal-900 via-slate-900 to-indigo-950 text-white rounded-2xl p-5 border border-teal-700/40 shadow-sm">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-start gap-3.5">
                <div className="w-12 h-12 rounded-xl bg-teal-500/20 flex items-center justify-center border border-teal-400/30 shrink-0">
                  <Monitor className="w-6 h-6 text-teal-300" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-teal-400/20 text-teal-300 border border-teal-300/30">
                      Chu kỳ học 2 tiết / tuần chẵn hoặc tuần lẻ
                    </span>
                    <span className="text-xs font-semibold text-teal-200">
                      Môn Tin học (PPCT: 1 tiết/tuần)
                    </span>
                  </div>
                  <h3 className="text-lg font-black tracking-tight mt-0.5">
                    THIẾT LẬP HỌC THEO TUẦN CHẴN VÀ LẺ CHO MÔN TIN HỌC TỪNG KHỐI
                  </h3>
                  <p className="text-xs text-teal-100/90 mt-1.5 leading-relaxed">
                    💡 <strong>Tại sao học 2 tiết cách tuần?</strong> Môn Tin học có định mức 1 tiết/tuần; học sinh học 2 tiết liền vào tuần được phân công và nghỉ tuần xen kẽ. Khối 6, 9 học tuần lẻ; khối 7, 8 học tuần chẵn, giúp phòng máy phục vụ luân phiên các khối.
                  </p>
                </div>
              </div>
            </div>

            {/* Quick Actions Bar */}
            <div className="mt-4 pt-4 border-t border-teal-800/60 flex flex-wrap items-center justify-between gap-3">
              <div className="text-xs font-bold text-teal-200 flex items-center gap-1.5">
                <Zap className="w-4 h-4 text-amber-300" />
                <span>Thao tác nhanh 1 chạm cho toàn trường:</span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleApplyOptimizedWholeSchool}
                  className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-600 hover:from-teal-600 hover:to-emerald-700 text-white font-black text-xs shadow-md shadow-teal-500/20 cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <Sparkles className="w-4 h-4 text-amber-200" />
                  <span>⚡ Phân Bổ Chuẩn: K6,9 (Tuần Lẻ) • K7,8 (Tuần Chẵn)</span>
                </button>

                <button
                  type="button"
                  onClick={handleApplyAlternatingAll}
                  className="px-3.5 py-2 rounded-xl bg-indigo-700 hover:bg-indigo-800 text-white font-bold text-xs shadow-sm cursor-pointer transition-all flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>🔄 Xoay Tua So Le Lớp (Lớp 1 Lẻ, Lớp 2 Chẵn...)</span>
                </button>

                <button
                  type="button"
                  onClick={handleResetEveryWeek}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold text-xs border border-slate-700 cursor-pointer transition-all flex items-center gap-1"
                >
                  <Calendar className="w-3.5 h-3.5" />
                  <span>📅 Đặt Lại Hàng Tuần (1 tiết/tuần)</span>
                </button>
              </div>
            </div>
          </div>

          {/* 4 GRADE CARDS GRID (K6, K7, K8, K9) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {[6, 7, 8, 9].map((grade) => {
              const currentCfg: GradeInformaticsConfig = informaticsConfigs[grade] || {
                grade,
                mode: grade % 2 === 0 ? 'EVEN_WEEK' : 'ODD_WEEK',
                periods_per_cycle: 2,
                allowed_session: 'AFTERNOON',
              };

              const gradeClasses = classes.filter((c) => c.grade === grade);
              const tinSub = subjects.find(
                (s) =>
                  s.id === 'sub-tin' ||
                  s.subject_code?.toUpperCase() === 'TIN' ||
                  s.subject_name?.toLowerCase().includes('tin')
              );

              // Check how many classes have Tin assignments
              const gradeAssignments = assignments.filter(
                (a) =>
                  gradeClasses.some((c) => c.id === a.class_id) &&
                  a.subject_id === tinSub?.id
              );
              const missingAsgCount = gradeClasses.length - gradeAssignments.length;

              // Find PM rooms
              const pmRooms = rooms.filter(
                (r) =>
                  r.room_type === 'PM_TIN' ||
                  r.room_code?.includes('PM') ||
                  r.room_name?.toLowerCase().includes('tin')
              );

              return (
                <div
                  key={grade}
                  className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 hover:border-teal-300 transition-all flex flex-col justify-between"
                >
                  <div className="space-y-4">
                    {/* Grade Card Header */}
                    <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                      <div className="flex items-center gap-3">
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center font-black text-white ${
                            grade === 6
                              ? 'bg-blue-600'
                              : grade === 7
                              ? 'bg-teal-600'
                              : grade === 8
                              ? 'bg-indigo-600'
                              : 'bg-purple-600'
                          }`}
                        >
                          K{grade}
                        </div>
                        <div>
                          <h4 className="font-black text-base text-slate-900">
                            Cấu Hình Môn Tin Học Khối {grade}
                          </h4>
                          <span className="text-xs text-slate-500 font-medium">
                            {gradeClasses.length} lớp học • {gradeClasses.map((c) => c.class_code).join(', ') || 'Chưa có lớp'}
                          </span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span
                          className={`px-2.5 py-1 rounded-full text-[11px] font-black uppercase tracking-wider ${
                            currentCfg.mode === 'EVEN_WEEK'
                              ? 'bg-emerald-100 text-emerald-800'
                              : currentCfg.mode === 'ODD_WEEK'
                              ? 'bg-blue-100 text-blue-800'
                              : currentCfg.mode === 'ALTERNATING_CLASSES'
                              ? 'bg-purple-100 text-purple-800'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {currentCfg.mode === 'EVEN_WEEK'
                            ? '🟢 Tuần Chẵn'
                            : currentCfg.mode === 'ODD_WEEK'
                            ? '🔵 Tuần Lẻ'
                            : currentCfg.mode === 'ALTERNATING_CLASSES'
                            ? '🟣 So Le Các Lớp'
                            : '⚪ Hàng Tuần'}
                        </span>
                      </div>
                    </div>

                    {/* Mode Setting Pills */}
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                        1. Chế độ chu kỳ tuần học môn Tin học Khối {grade}:
                      </label>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => handleConfigChange(grade, { mode: 'EVEN_WEEK', periods_per_cycle: 2 })}
                          className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            currentCfg.mode === 'EVEN_WEEK'
                              ? 'bg-emerald-50 border-emerald-500 text-emerald-900 ring-2 ring-emerald-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span>🟢 Tuần Chẵn (2 tiết)</span>
                            {currentCfg.mode === 'EVEN_WEEK' && <Check className="w-4 h-4 text-emerald-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500 font-normal block mt-0.5">
                            Tuần chẵn học 2 tiết, tuần lẻ nghỉ môn Tin
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleConfigChange(grade, { mode: 'ODD_WEEK', periods_per_cycle: 2 })}
                          className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            currentCfg.mode === 'ODD_WEEK'
                              ? 'bg-blue-50 border-blue-500 text-blue-900 ring-2 ring-blue-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span>🔵 Tuần Lẻ (2 tiết)</span>
                            {currentCfg.mode === 'ODD_WEEK' && <Check className="w-4 h-4 text-blue-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500 font-normal block mt-0.5">
                            Tuần lẻ học 2 tiết, tuần chẵn nghỉ môn Tin
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleConfigChange(grade, { mode: 'ALTERNATING_CLASSES', periods_per_cycle: 2 })}
                          className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            currentCfg.mode === 'ALTERNATING_CLASSES'
                              ? 'bg-purple-50 border-purple-500 text-purple-900 ring-2 ring-purple-200'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span>🟣 So Le Lớp (2 tiết)</span>
                            {currentCfg.mode === 'ALTERNATING_CLASSES' && <Check className="w-4 h-4 text-purple-600" />}
                          </div>
                          <span className="text-[10px] text-slate-500 font-normal block mt-0.5">
                            Lớp 1 học tuần Lẻ, Lớp 2 học tuần Chẵn...
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleConfigChange(grade, { mode: 'EVERY_WEEK', periods_per_cycle: 1 })}
                          className={`p-2.5 rounded-xl border text-xs font-bold text-left transition-all cursor-pointer ${
                            currentCfg.mode === 'EVERY_WEEK'
                              ? 'bg-slate-100 border-slate-500 text-slate-900 ring-2 ring-slate-300'
                              : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span>⚪ Hàng Tuần (1 tiết)</span>
                            {currentCfg.mode === 'EVERY_WEEK' && <Check className="w-4 h-4 text-slate-700" />}
                          </div>
                          <span className="text-[10px] text-slate-500 font-normal block mt-0.5">
                            Học đều đặn mỗi tuần 1 tiết
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Secondary parameters: Session, Periods, Room */}
                    <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs">
                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                          Buổi học môn Tin học:
                        </label>
                        <select
                          value={currentCfg.allowed_session || 'AFTERNOON'}
                          onChange={(e) => handleConfigChange(grade, { allowed_session: e.target.value as any })}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-bold text-slate-800"
                        >
                          <option value="AFTERNOON">🌙 Buổi Chiều (Chéo buổi phòng máy)</option>
                          <option value="MORNING">☀️ Buổi Sáng (Chính khóa)</option>
                          <option value="BOTH">🔄 Linh hoạt cả hai buổi</option>
                        </select>
                      </div>

                      <div>
                        <label className="text-[10px] font-bold uppercase text-slate-500 block mb-1">
                          Phòng máy tính thực hành:
                        </label>
                        <select
                          value={currentCfg.room_id || pmRooms[0]?.id || ''}
                          onChange={(e) => handleConfigChange(grade, { room_id: e.target.value })}
                          className="w-full bg-white border border-slate-300 rounded-lg p-1.5 text-xs font-bold text-slate-800"
                        >
                          {pmRooms.map((r) => (
                            <option key={r.id} value={r.id}>
                              🖥️ {r.room_name} ({r.room_code})
                            </option>
                          ))}
                          {pmRooms.length === 0 && (
                            <option value="">Phòng máy mặc định (PM_TIN)</option>
                          )}
                        </select>
                      </div>
                    </div>

                    {/* Missing assignments alert if any */}
                    {missingAsgCount > 0 && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-3 flex items-center justify-between gap-2 text-xs text-amber-900">
                        <div className="flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                          <span>Có <strong>{missingAsgCount} lớp</strong> trong khối chưa được phân công giáo viên dạy Tin học.</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAutoAssignTinTeacherForGrade(grade)}
                          className="px-2.5 py-1 bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px] rounded-lg shrink-0 cursor-pointer shadow-xs"
                        >
                          + Gán GV Tin ngay
                        </button>
                      </div>
                    )}

                    {/* Class List Table */}
                    <div className="border border-slate-200 rounded-xl overflow-hidden text-xs">
                      <div className="bg-slate-100/80 px-3 py-2 border-b border-slate-200 font-bold text-slate-700 flex items-center justify-between text-[11px]">
                        <span>Danh sách lớp Khối {grade} ({gradeClasses.length} lớp)</span>
                        <span>Chu kỳ áp dụng</span>
                      </div>
                      <div className="divide-y divide-slate-100 max-h-36 overflow-y-auto">
                        {gradeClasses.map((cls, idx) => {
                          const asg = assignments.find(
                            (a) => a.class_id === cls.id && a.subject_id === tinSub?.id
                          );
                          const req = asg ? requirements.find((r) => r.assignment_id === asg.id) : null;
                          const tch = asg ? teachers.find((t) => t.id === asg.teacher_id) : null;
                          const currentPattern = req?.week_pattern || (currentCfg.mode === 'ALTERNATING_CLASSES' ? (idx % 2 === 0 ? 'ODD_WEEK' : 'EVEN_WEEK') : currentCfg.mode);

                          return (
                            <div key={cls.id} className="px-3 py-1.5 flex items-center justify-between hover:bg-slate-50">
                              <div className="flex items-center gap-2">
                                <span className="font-extrabold text-slate-900 w-12">{cls.class_code}</span>
                                <span className="text-[11px] text-slate-500">
                                  {tch ? `GV: ${tch.full_name}` : <span className="text-amber-600 font-bold">Chưa gán GV</span>}
                                </span>
                              </div>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  currentPattern === 'EVEN_WEEK'
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : currentPattern === 'ODD_WEEK'
                                    ? 'bg-blue-100 text-blue-800'
                                    : 'bg-slate-100 text-slate-700'
                                }`}
                              >
                                {currentPattern === 'EVEN_WEEK'
                                  ? 'Tuần Chẵn (2 tiết)'
                                  : currentPattern === 'ODD_WEEK'
                                  ? 'Tuần Lẻ (2 tiết)'
                                  : 'Hàng tuần (1 tiết)'}
                              </span>
                            </div>
                          );
                        })}
                        {gradeClasses.length === 0 && (
                          <div className="p-3 text-center text-slate-400 italic">Chưa có lớp nào thuộc Khối {grade}</div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Save button for this grade */}
                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">
                      Định mức: <strong>{currentCfg.periods_per_cycle || 2} tiết / chu kỳ</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => handleSaveInformaticsForGrade(grade, currentCfg)}
                      className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white font-black text-xs shadow-sm hover:shadow-md transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Lưu & Cập Nhật Khối {grade}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: TRADITIONAL FIXED PERIODS (CHÀO CỜ & SINH HOẠT LỚP) */}
      {activeTab === 'TRADITIONAL_FIXED' && (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100/80 text-slate-700 font-bold border-b border-slate-200 uppercase text-[11px]">
                  <tr>
                    <th className="p-3.5">Loại Tiết Cố Định</th>
                    <th className="p-3.5">Thời Gian (Thứ & Tiết)</th>
                    <th className="p-3.5">Buổi</th>
                    <th className="p-3.5">Áp Dụng Cho</th>
                    <th className="p-3.5 text-center">Trạng Thái Khóa</th>
                    <th className="p-3.5">Ghi Chú</th>
                    <th className="p-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 font-medium">
                  {fixedPeriods.map((fp) => {
                    const targetCls = fp.class_id ? classes.find((c) => c.id === fp.class_id) : null;
                    return (
                      <tr key={fp.id} className="hover:bg-slate-50 transition-colors">
                        <td className="p-3.5 font-bold text-slate-900">
                          <div className="flex items-center gap-2">
                            {fp.type === 'FLAG_CEREMONY' ? (
                              <div className="w-7 h-7 rounded-lg bg-red-100 text-red-600 flex items-center justify-center">
                                <Flag className="w-4 h-4" />
                              </div>
                            ) : (
                              <div className="w-7 h-7 rounded-lg bg-blue-100 text-blue-600 flex items-center justify-center">
                                <Users2 className="w-4 h-4" />
                              </div>
                            )}
                            <div>
                              <p className="font-bold">
                                {fp.type === 'FLAG_CEREMONY'
                                  ? 'CHÀO CỜ ĐẦU TUẦN'
                                  : fp.type === 'HOMEROOM'
                                  ? 'SINH HOẠT LỚP'
                                  : 'SỰ KIỆN / TIẾT CỐ ĐỊNH'}
                              </p>
                              <span className="text-[10px] text-slate-500">{fp.type}</span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3.5 font-extrabold text-blue-600 text-sm">
                          {DAY_NAMES[fp.day_of_week]} - Tiết {fp.period}
                        </td>
                        <td className="p-3.5">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                            {fp.session === 'MORNING' ? 'Buổi Sáng' : 'Buổi Chiều'}
                          </span>
                        </td>
                        <td className="p-3.5">
                          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800">
                            {targetCls ? targetCls.class_code : 'Toàn trường (Tất cả lớp)'}
                          </span>
                        </td>
                        <td className="p-3.5 text-center">
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800">
                            <Lock className="w-3 h-3" />
                            <span>Khóa cứng (Bảo toàn 100%)</span>
                          </span>
                        </td>
                        <td className="p-3.5 text-slate-500">{fp.notes || '-'}</td>
                        <td className="p-3.5 text-right">
                          <button
                            onClick={() => handleDeleteTrad(fp.id)}
                            className="p-1 text-slate-400 hover:text-red-600 rounded-md hover:bg-slate-100 cursor-pointer"
                            title="Xóa"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 1: ADD / EDIT FIXED SUBJECT SESSION RULE */}
      {isFixedSubModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Calendar className="w-5 h-5 text-amber-600" />
              <span>{editingFixedSub ? 'CHỈNH SỬA CỐ ĐỊNH MÔN HỌC' : 'THÊM MỚI CỐ ĐỊNH MÔN HỌC'}</span>
            </h3>

            <form onSubmit={handleSaveFixedSub} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên quy tắc (*):</label>
                <input
                  type="text"
                  required
                  value={subRuleName}
                  onChange={(e) => setSubRuleName(e.target.value)}
                  placeholder="VD: Cố định HĐTN vào Chiều Thứ 2 Toàn trường..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Chọn Môn học (*):</label>
                <select
                  value={subRuleSubjectId}
                  onChange={(e) => setSubRuleSubjectId(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.subject_name} ({s.subject_code}) - Tổ {s.department}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Thứ trong tuần:</label>
                  <select
                    value={subRuleDay}
                    onChange={(e) => setSubRuleDay(e.target.value as DayOfWeek)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Buổi học:</label>
                  <select
                    value={subRuleSession}
                    onChange={(e) => setSubRuleSession(e.target.value as SessionType)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value="AFTERNOON">🌙 Buổi Chiều</option>
                    <option value="MORNING">☀️ Buổi Sáng</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tiết bắt đầu:</label>
                  <select
                    value={subRuleStartPeriod}
                    onChange={(e) => setSubRuleStartPeriod(parseInt(e.target.value) || 1)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value={1}>Tiết 1</option>
                    <option value={2}>Tiết 2</option>
                    <option value={3}>Tiết 3</option>
                    <option value={4}>Tiết 4</option>
                    <option value={5}>Tiết 5</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">Số tiết cố định:</label>
                  <select
                    value={subRulePeriodsCount}
                    onChange={(e) => setSubRulePeriodsCount(parseInt(e.target.value) || 1)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-black text-amber-700"
                  >
                    <option value={1}>1 tiết</option>
                    <option value={2}>2 tiết (tiết đôi)</option>
                    <option value={3}>3 tiết (trọn buổi)</option>
                    <option value={4}>4 tiết</option>
                  </select>
                </div>
              </div>

              {/* Scope Selection */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200">
                <label className="block font-bold text-slate-800 mb-1.5">Phạm vi áp dụng:</label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-2">
                  <button
                    type="button"
                    onClick={() => setSubRuleScope('ALL_SCHOOL')}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      subRuleScope === 'ALL_SCHOOL'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Toàn trường ({classes.length} lớp)
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubRuleScope('GRADE')}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      subRuleScope === 'GRADE'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Theo từng khối
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubRuleScope('CLASS')}
                    className={`p-2 rounded-lg border text-center font-bold transition-all cursor-pointer ${
                      subRuleScope === 'CLASS'
                        ? 'bg-amber-600 text-white border-amber-600 shadow-2xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    Theo từng lớp
                  </button>
                </div>

                {subRuleScope === 'GRADE' && (
                  <div className="pt-2 border-t border-slate-200 flex items-center gap-2 justify-center">
                    {[6, 7, 8, 9].map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => toggleGradeSelection(g, subRuleTargetGrades, setSubRuleTargetGrades)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                          subRuleTargetGrades.includes(g)
                            ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                            : 'bg-white text-slate-600 border-slate-300'
                        }`}
                      >
                        Khối {g}
                      </button>
                    ))}
                  </div>
                )}
                {subRuleScope === 'CLASS' && (
                  <div className="pt-2 border-t border-slate-200">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-slate-600">Chọn các lớp áp dụng HĐTN cố định:</span>
                      <button type="button" onClick={() => setSubRuleTargetClassIds(classes.filter((item) => item.active).map((item) => item.id))} className="text-[11px] font-bold text-blue-700 hover:underline">Chọn tất cả</button>
                    </div>
                    <div className="grid max-h-40 grid-cols-2 gap-1.5 overflow-y-auto sm:grid-cols-3">
                      {classes.filter((item) => item.active).map((classItem) => {
                        const selected = subRuleTargetClassIds.includes(classItem.id);
                        return <label key={classItem.id} className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs font-semibold ${selected ? 'border-blue-300 bg-blue-50 text-blue-800' : 'border-slate-200 bg-white text-slate-700'}`}>
                          <input type="checkbox" checked={selected} onChange={() => setSubRuleTargetClassIds((current) => current.includes(classItem.id) ? current.filter((id) => id !== classItem.id) : [...current, classItem.id])} className="accent-blue-600" />
                          {classItem.class_code}
                        </label>;
                      })}
                    </div>
                    <p className="mt-2 text-[10px] text-slate-500">Đã chọn {subRuleTargetClassIds.length} lớp. HĐTN sẽ được khóa đúng buổi/tiết đã đặt cho từng lớp này.</p>
                  </div>
                )}
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú:</label>
                <input
                  type="text"
                  value={subRuleNotes}
                  onChange={(e) => setSubRuleNotes(e.target.value)}
                  placeholder="VD: Cố định đồng loạt theo chỉ đạo nhà trường..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsFixedSubModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-lg shadow-sm cursor-pointer"
                >
                  Lưu Quy Tắc Cố Định
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD / EDIT CROSS SESSION PAIRING */}
      {isPairingModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <LinkIcon className="w-5 h-5 text-indigo-600" />
              <span>{editingPairing ? 'CHỈNH SỬA CẶP MÔN ĐI TRÙNG' : 'THÊM MỚI CẶP MÔN CHÉO BUỔI ĐI TRÙNG'}</span>
            </h3>

            <form onSubmit={handleSavePairing} className="space-y-4 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Tên cặp môn ghép (*):</label>
                <input
                  type="text"
                  required
                  value={pairingName}
                  onChange={(e) => setPairingName(e.target.value)}
                  placeholder="VD: Tin học & Thể dục đi chung chéo buổi..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1.5">
                  Chọn các Môn học phải đi chung một buổi chéo (*):
                </label>
                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2.5 bg-slate-50">
                  {subjects.map((s) => {
                    const isSelected = pairingSubjectIds.includes(s.id);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => toggleSubjectInPairing(s.id)}
                        className={`flex items-center gap-2 p-2 rounded-lg border text-left transition-all cursor-pointer ${
                          isSelected
                            ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                      >
                        <span
                          className="w-3 h-3 rounded-full shrink-0"
                          style={{ backgroundColor: s.color }}
                        />
                        <div className="truncate">
                          <strong className="block truncate text-xs">{s.subject_name}</strong>
                          <span className={`text-[10px] ${isSelected ? 'text-indigo-200' : 'text-slate-400'}`}>
                            {s.subject_code}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-slate-500 mt-1">
                  Đã chọn {pairingSubjectIds.length} môn học (Ví dụ: Tin học + Giáo dục thể chất).
                </p>
              </div>

              {/* Grades selection */}
              <div>
                <label className="block font-bold text-slate-700 mb-1.5">Khối lớp áp dụng:</label>
                <div className="flex items-center gap-2">
                  {[6, 7, 8, 9].map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => toggleGradeSelection(g, pairingGrades, setPairingGrades)}
                      className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all cursor-pointer ${
                        pairingGrades.includes(g)
                          ? 'bg-indigo-600 text-white border-indigo-600 shadow-2xs'
                          : 'bg-white text-slate-600 border-slate-300'
                      }`}
                    >
                      Khối {g}
                    </button>
                  ))}
                </div>
              </div>

              <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pairingConsecutive}
                  onChange={(e) => setPairingConsecutive(e.target.checked)}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <span className="font-bold text-slate-800">Xếp liên tiếp trong buổi</span>
                  <span className="block text-[11px] text-slate-500">
                    Tin học học 2 tiết luân phiên; GDTC học 2 tiết hằng tuần. Khi có Tin, hai môn xếp liền nhau theo thứ tự linh hoạt; tuần nghỉ Tin vẫn giữ lịch GDTC.
                  </span>
                </div>
              </label>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú:</label>
                <input
                  type="text"
                  value={pairingNotes}
                  onChange={(e) => setPairingNotes(e.target.value)}
                  placeholder="VD: Hạn chế học sinh đi lại nhiều buổi chéo..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsPairingModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-sm cursor-pointer"
                >
                  Lưu Cặp Môn Đi Trùng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: ADD TRADITIONAL FIXED PERIOD */}
      {isTradModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95">
            <h3 className="text-base font-bold text-slate-900 mb-4 flex items-center gap-2">
              <Lock className="w-5 h-5 text-blue-600" />
              <span>THÊM TIẾT CỐ ĐỊNH TRUYỀN THỐNG</span>
            </h3>

            <form onSubmit={handleSaveTrad} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-bold text-slate-700 mb-1">Loại tiết cố định:</label>
                <select
                  value={tradType}
                  onChange={(e) => setTradType(e.target.value as FixedPeriodType)}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                >
                  <option value="FLAG_CEREMONY">🚩 Chào cờ đầu tuần</option>
                  <option value="HOMEROOM">👥 Sinh hoạt lớp cuối tuần</option>
                  <option value="SPECIAL_EVENT">⭐ Sự kiện đặc biệt</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Thứ:</label>
                  <select
                    value={tradDay}
                    onChange={(e) => setTradDay(e.target.value as DayOfWeek)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    {DAYS_OF_WEEK.map((d) => (
                      <option key={d} value={d}>
                        {DAY_NAMES[d]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Buổi:</label>
                  <select
                    value={tradSession}
                    onChange={(e) => setTradSession(e.target.value as SessionType)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value="MORNING">☀️ Buổi Sáng</option>
                    <option value="AFTERNOON">🌙 Buổi Chiều</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Tiết:</label>
                  <select
                    value={tradPeriod}
                    onChange={(e) => setTradPeriod(parseInt(e.target.value) || 1)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-bold"
                  >
                    <option value={1}>Tiết 1</option>
                    <option value={2}>Tiết 2</option>
                    <option value={3}>Tiết 3</option>
                    <option value={4}>Tiết 4</option>
                    <option value={5}>Tiết 5</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">Lớp áp dụng:</label>
                  <select
                    value={tradClassId}
                    onChange={(e) => setTradClassId(e.target.value)}
                    className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2 font-medium"
                  >
                    <option value="">Toàn trường (Tất cả)</option>
                    {classes.map((c) => (
                      <option key={c.id} value={c.id}>
                        Lớp {c.class_code}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">Ghi chú:</label>
                <input
                  type="text"
                  value={tradNotes}
                  onChange={(e) => setTradNotes(e.target.value)}
                  placeholder="VD: Chào cờ toàn trường..."
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg p-2"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-4 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsTradModalOpen(false)}
                  className="px-4 py-2 font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg shadow-sm cursor-pointer"
                >
                  Lưu Tiết Cố Định
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
