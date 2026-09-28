import {
  SchoolSettings,
  AcademicWeek,
  ClassItem,
  Teacher,
  Subject,
  Room,
  TeachingAssignment,
  TeachingRequirement,
  TeacherAvailability,
  ClassAvailability,
  FixedPeriod,
  SchedulingConfig,
} from '../types';

export const initialSchoolSettings: SchoolSettings = {
  id: 'school-1',
  school_name: 'Trường THCS Chu Văn An',
  school_code: 'THCS_CVA',
  school_year: '2026-2027',
  semester: 1,
  morning_periods: 5,
  afternoon_periods: 4,
  school_days: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
  minimum_afternoon_periods: 2,
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

export const initialAcademicWeeks: AcademicWeek[] = Array.from({ length: 18 }, (_, i) => {
  const weekNum = i + 1;
  const isOdd = weekNum % 2 !== 0;
  const startDate = new Date(2026, 8, 7 + i * 7); // Sept 7, 2026
  const endDate = new Date(2026, 8, 11 + i * 7);
  return {
    id: `week-${weekNum}`,
    school_year: '2026-2027',
    semester: 1,
    week_number: weekNum,
    start_date: startDate.toISOString().split('T')[0],
    end_date: endDate.toISOString().split('T')[0],
    week_pattern: isOdd ? 'ODD' : 'EVEN',
    active: true,
  };
});

export const initialSubjects: Subject[] = [
  {
    id: 'sub-toan',
    subject_code: 'TOAN',
    subject_name: 'Toán học',
    department: 'Toán - Tin',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: true,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#2563EB', // Blue
    periods_per_grade: { 6: 4, 7: 4, 8: 4, 9: 4 },
    default_periods_per_week: 4,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-van',
    subject_code: 'VAN',
    subject_name: 'Ngữ văn',
    department: 'Ngữ văn',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: true,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#DC2626', // Red
    periods_per_grade: { 6: 4, 7: 4, 8: 4, 9: 4 },
    default_periods_per_week: 4,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-ta',
    subject_code: 'TA',
    subject_name: 'Tiếng Anh',
    department: 'Ngoại ngữ',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#059669', // Emerald
    periods_per_grade: { 6: 3, 7: 3, 8: 3, 9: 3 },
    default_periods_per_week: 3,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-khtn',
    subject_code: 'KHTN',
    subject_name: 'Khoa học tự nhiên',
    department: 'KHTN',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: true,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#D97706', // Amber
    periods_per_grade: { 6: 4, 7: 4, 8: 4, 9: 4 },
    default_periods_per_week: 4,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-lsdl',
    subject_code: 'LS_DL',
    subject_name: 'Lịch sử & Địa lí',
    department: 'Lịch sử - Địa lí',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#7C3AED', // Purple
    periods_per_grade: { 6: 3, 7: 3, 8: 3, 9: 3 },
    default_periods_per_week: 3,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-tin',
    subject_code: 'TIN',
    subject_name: 'Tin học',
    department: 'Toán - Tin',
    allowed_session: 'AFTERNOON',
    preferred_session: 'AFTERNOON',
    allow_double_period: true,
    max_periods_per_session: 2,
    requires_room: true,
    room_type_required: 'PM_TIN',
    color: '#0891B2', // Cyan
    periods_per_grade: { 6: 1, 7: 1, 8: 1, 9: 1 },
    default_periods_per_week: 1,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-gdtc',
    subject_code: 'GDTC',
    subject_name: 'Giáo dục thể chất',
    department: 'GDTC - Nghệ thuật',
    allowed_session: 'AFTERNOON',
    preferred_session: 'AFTERNOON',
    allow_double_period: true,
    max_periods_per_session: 2,
    requires_room: true,
    room_type_required: 'SAN_GDTC',
    color: '#EA580C', // Orange
    periods_per_grade: { 6: 2, 7: 2, 8: 2, 9: 2 },
    default_periods_per_week: 2,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-gdcd',
    subject_code: 'GDCD',
    subject_name: 'Giáo dục công dân',
    department: 'GDCD - HĐTN',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 1,
    requires_room: false,
    color: '#4F46E5', // Indigo
    periods_per_grade: { 6: 1, 7: 1, 8: 1, 9: 1 },
    default_periods_per_week: 1,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-chao-co',
    subject_code: 'CHAO_CO',
    subject_name: 'Chào cờ',
    department: 'GDCD - HĐTN',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 1,
    requires_room: false,
    color: '#DC2626', // Red
    periods_per_grade: { 6: 1, 7: 1, 8: 1, 9: 1 },
    default_periods_per_week: 1,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-shl',
    subject_code: 'SHL',
    subject_name: 'Sinh hoạt lớp (SHL)',
    department: 'GDCD - HĐTN',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 1,
    requires_room: false,
    color: '#4F46E5', // Indigo
    periods_per_grade: { 6: 1, 7: 1, 8: 1, 9: 1 },
    default_periods_per_week: 1,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-hdtn',
    subject_code: 'HDTN',
    subject_name: 'HĐTN, hướng nghiệp',
    department: 'GDCD - HĐTN',
    allowed_session: 'BOTH',
    preferred_session: 'AFTERNOON',
    allow_double_period: false,
    max_periods_per_session: 2,
    requires_room: false,
    color: '#DB2777', // Pink
    periods_per_grade: { 6: 3, 7: 3, 8: 3, 9: 3 },
    default_periods_per_week: 3,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-cn',
    subject_code: 'CONG_NGHE',
    subject_name: 'Công nghệ',
    department: 'KHTN',
    allowed_session: 'MORNING',
    preferred_session: 'MORNING',
    allow_double_period: false,
    max_periods_per_session: 1,
    requires_room: false,
    color: '#65A30D', // Lime
    periods_per_grade: { 6: 1, 7: 1, 8: 1, 9: 1 },
    default_periods_per_week: 1,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: 'sub-nghe-thuat',
    subject_code: 'NGHE_THUAT',
    subject_name: 'Nghệ thuật (Âm nhạc/Mĩ thuật)',
    department: 'GDTC - Nghệ thuật',
    allowed_session: 'BOTH',
    preferred_session: 'NONE',
    allow_double_period: false,
    max_periods_per_session: 1,
    requires_room: false,
    color: '#9333EA', // Violet
    periods_per_grade: { 6: 2, 7: 2, 8: 2, 9: 2 },
    default_periods_per_week: 2,
    active: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

export const initialRooms: Room[] = [
  { id: 'room-ph01', room_code: 'PH01', room_name: 'Phòng học 6A1 (P.101)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph02', room_code: 'PH02', room_name: 'Phòng học 6A2 (P.102)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph03', room_code: 'PH03', room_name: 'Phòng học 6A3 (P.103)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph04', room_code: 'PH04', room_name: 'Phòng học 6A4 (P.104)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph05', room_code: 'PH05', room_name: 'Phòng học 7A1 (P.201)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph06', room_code: 'PH06', room_name: 'Phòng học 7A2 (P.202)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph07', room_code: 'PH07', room_name: 'Phòng học 7A3 (P.203)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph08', room_code: 'PH08', room_name: 'Phòng học 7A4 (P.204)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph09', room_code: 'PH09', room_name: 'Phòng học 8A1 (P.301)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph10', room_code: 'PH10', room_name: 'Phòng học 8A2 (P.302)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph11', room_code: 'PH11', room_name: 'Phòng học 8A3 (P.303)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph12', room_code: 'PH12', room_name: 'Phòng học 8A4 (P.304)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph13', room_code: 'PH13', room_name: 'Phòng học 9A1 (P.401)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph14', room_code: 'PH14', room_name: 'Phòng học 9A2 (P.402)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph15', room_code: 'PH15', room_name: 'Phòng học 9A3 (P.403)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ph16', room_code: 'PH16', room_name: 'Phòng học 9A4 (P.404)', room_type: 'STANDARD', capacity: 45, is_specialized: false, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-pm01', room_code: 'PM01', room_name: 'Phòng máy tính Tin học 1', room_type: 'PM_TIN', capacity: 45, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-pm02', room_code: 'PM02', room_name: 'Phòng máy tính Tin học 2', room_type: 'PM_TIN', capacity: 45, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-san-01', room_code: 'SAN_GDTC', room_name: 'Sân tập Thể dục Thể thao 1', room_type: 'SAN_GDTC', capacity: 100, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-san-02', room_code: 'SAN_GDTC_2', room_name: 'Sân tập Thể dục Thể thao 2 (Khu B)', room_type: 'SAN_GDTC', capacity: 100, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-lab01', room_code: 'LAB01', room_name: 'Phòng thí nghiệm KHTN 1', room_type: 'LAB_KHTN', capacity: 45, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-lab02', room_code: 'LAB02', room_name: 'Phòng thí nghiệm KHTN 2', room_type: 'LAB_KHTN', capacity: 45, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'room-ht', room_code: 'HOITRUONG', room_name: 'Hội trường đa năng', room_type: 'HOITRUONG', capacity: 200, is_specialized: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
];

export const initialClasses: ClassItem[] = [
  // Khối 6
  { id: 'class-6a1', class_code: '6A1', class_name: 'Lớp 6A1', grade: 6, default_session: 'MORNING', homeroom_teacher_id: 'gv-01', fixed_room_id: 'room-ph01', student_count: 42, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-6a2', class_code: '6A2', class_name: 'Lớp 6A2', grade: 6, default_session: 'MORNING', homeroom_teacher_id: 'gv-02', fixed_room_id: 'room-ph02', student_count: 40, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-6a3', class_code: '6A3', class_name: 'Lớp 6A3', grade: 6, default_session: 'MORNING', homeroom_teacher_id: 'gv-07', fixed_room_id: 'room-ph03', student_count: 41, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-6a4', class_code: '6A4', class_name: 'Lớp 6A4', grade: 6, default_session: 'MORNING', homeroom_teacher_id: 'gv-11', fixed_room_id: 'room-ph04', student_count: 39, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  // Khối 7
  { id: 'class-7a1', class_code: '7A1', class_name: 'Lớp 7A1', grade: 7, default_session: 'MORNING', homeroom_teacher_id: 'gv-03', fixed_room_id: 'room-ph05', student_count: 44, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-7a2', class_code: '7A2', class_name: 'Lớp 7A2', grade: 7, default_session: 'MORNING', homeroom_teacher_id: 'gv-08', fixed_room_id: 'room-ph06', student_count: 43, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-7a3', class_code: '7A3', class_name: 'Lớp 7A3', grade: 7, default_session: 'MORNING', homeroom_teacher_id: 'gv-12', fixed_room_id: 'room-ph07', student_count: 42, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-7a4', class_code: '7A4', class_name: 'Lớp 7A4', grade: 7, default_session: 'MORNING', homeroom_teacher_id: 'gv-15', fixed_room_id: 'room-ph08', student_count: 40, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  // Khối 8
  { id: 'class-8a1', class_code: '8A1', class_name: 'Lớp 8A1', grade: 8, default_session: 'MORNING', homeroom_teacher_id: 'gv-04', fixed_room_id: 'room-ph09', student_count: 41, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-8a2', class_code: '8A2', class_name: 'Lớp 8A2', grade: 8, default_session: 'MORNING', homeroom_teacher_id: 'gv-09', fixed_room_id: 'room-ph10', student_count: 39, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-8a3', class_code: '8A3', class_name: 'Lớp 8A3', grade: 8, default_session: 'MORNING', homeroom_teacher_id: 'gv-16', fixed_room_id: 'room-ph11', student_count: 43, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-8a4', class_code: '8A4', class_name: 'Lớp 8A4', grade: 8, default_session: 'MORNING', homeroom_teacher_id: 'gv-20', fixed_room_id: 'room-ph12', student_count: 40, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  // Khối 9
  { id: 'class-9a1', class_code: '9A1', class_name: 'Lớp 9A1', grade: 9, default_session: 'MORNING', homeroom_teacher_id: 'gv-10', fixed_room_id: 'room-ph13', student_count: 45, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-9a2', class_code: '9A2', class_name: 'Lớp 9A2', grade: 9, default_session: 'MORNING', homeroom_teacher_id: 'gv-17', fixed_room_id: 'room-ph14', student_count: 43, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-9a3', class_code: '9A3', class_name: 'Lớp 9A3', grade: 9, default_session: 'MORNING', homeroom_teacher_id: 'gv-21', fixed_room_id: 'room-ph15', student_count: 42, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'class-9a4', class_code: '9A4', class_name: 'Lớp 9A4', grade: 9, default_session: 'MORNING', homeroom_teacher_id: 'gv-24', fixed_room_id: 'room-ph16', student_count: 44, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
];

export const initialTeachers: Teacher[] = [
  // Tổ Toán - Tin (6 GV) - Định mức 18-20 tiết/tuần
  { id: 'gv-01', teacher_code: 'GV01', full_name: 'Nguyễn Văn An', department: 'Toán - Tin', main_subject_id: 'sub-toan', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-02', teacher_code: 'GV02', full_name: 'Lê Thị Bình', department: 'Toán - Tin', main_subject_id: 'sub-toan', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-03', teacher_code: 'GV03', full_name: 'Đỗ Quốc Bảo', department: 'Toán - Tin', main_subject_id: 'sub-toan', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-04', teacher_code: 'GV04', full_name: 'Nguyễn Thị Mai', department: 'Toán - Tin', main_subject_id: 'sub-toan', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-05', teacher_code: 'GV05', full_name: 'Trần Quốc Cường', department: 'Toán - Tin', main_subject_id: 'sub-tin', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-06', teacher_code: 'GV06', full_name: 'Hoàng Minh Đức', department: 'Toán - Tin', main_subject_id: 'sub-tin', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Ngữ văn (4 GV) - Định mức 19-20 tiết/tuần
  { id: 'gv-07', teacher_code: 'GV07', full_name: 'Phạm Thu Hà', department: 'Ngữ văn', main_subject_id: 'sub-van', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-08', teacher_code: 'GV08', full_name: 'Đặng Mai Lan', department: 'Ngữ văn', main_subject_id: 'sub-van', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-09', teacher_code: 'GV09', full_name: 'Vũ Thị Nga', department: 'Ngữ văn', main_subject_id: 'sub-van', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-10', teacher_code: 'GV10', full_name: 'Nguyễn Hoàng Yến', department: 'Ngữ văn', main_subject_id: 'sub-van', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Ngoại ngữ (4 GV) - Định mức 18-19 tiết/tuần
  { id: 'gv-11', teacher_code: 'GV11', full_name: 'Bùi Thanh Tâm', department: 'Ngoại ngữ', main_subject_id: 'sub-ta', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-12', teacher_code: 'GV12', full_name: 'Hoàng Kim Ngân', department: 'Ngoại ngữ', main_subject_id: 'sub-ta', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-13', teacher_code: 'GV13', full_name: 'Trần Thu Thủy', department: 'Ngoại ngữ', main_subject_id: 'sub-ta', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-14', teacher_code: 'GV14', full_name: 'Lê Văn Đạt', department: 'Ngoại ngữ', main_subject_id: 'sub-ta', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Khoa học tự nhiên (5 GV) - Định mức 18-20 tiết/tuần
  { id: 'gv-15', teacher_code: 'GV15', full_name: 'Đặng Minh Đức', department: 'KHTN', main_subject_id: 'sub-khtn', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-16', teacher_code: 'GV16', full_name: 'Vũ Mai Hương', department: 'KHTN', main_subject_id: 'sub-khtn', max_periods_per_day: 6, max_periods_per_week: 20, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-17', teacher_code: 'GV17', full_name: 'Phạm Tiến Đạt', department: 'KHTN', main_subject_id: 'sub-khtn', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-18', teacher_code: 'GV18', full_name: 'Lê Thanh Tùng', department: 'KHTN', main_subject_id: 'sub-khtn', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-19', teacher_code: 'GV19', full_name: 'Nguyễn Thị Thảo', department: 'KHTN', main_subject_id: 'sub-khtn', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Lịch sử - Địa lí (4 GV) - Định mức 18-19 tiết/tuần
  { id: 'gv-20', teacher_code: 'GV20', full_name: 'Hoàng Văn Hải', department: 'Lịch sử - Địa lí', main_subject_id: 'sub-lsdl', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-21', teacher_code: 'GV21', full_name: 'Nguyễn Thị Phương', department: 'Lịch sử - Địa lí', main_subject_id: 'sub-lsdl', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-22', teacher_code: 'GV22', full_name: 'Trần Minh Tuấn', department: 'Lịch sử - Địa lí', main_subject_id: 'sub-lsdl', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-23', teacher_code: 'GV23', full_name: 'Đỗ Thị Hồng', department: 'Lịch sử - Địa lí', main_subject_id: 'sub-lsdl', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Giáo dục thể chất (3 GV) - Định mức 18 tiết/tuần
  { id: 'gv-24', teacher_code: 'GV24', full_name: 'Ngô Quang Minh', department: 'GDTC - Nghệ thuật', main_subject_id: 'sub-gdtc', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-25', teacher_code: 'GV25', full_name: 'Phan Văn Tuấn', department: 'GDTC - Nghệ thuật', main_subject_id: 'sub-gdtc', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-26', teacher_code: 'GV26', full_name: 'Đặng Đình Trọng', department: 'GDTC - Nghệ thuật', main_subject_id: 'sub-gdtc', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Nghệ thuật (Âm nhạc / Mĩ thuật) (2 GV) - Định mức 18 tiết/tuần
  { id: 'gv-27', teacher_code: 'GV27', full_name: 'Nguyễn Lan Anh', department: 'GDTC - Nghệ thuật', main_subject_id: 'sub-nghe-thuat', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-28', teacher_code: 'GV28', full_name: 'Bùi Thùy Linh', department: 'GDTC - Nghệ thuật', main_subject_id: 'sub-nghe-thuat', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ GDCD - HĐTN (2 GV) - Định mức 18-19 tiết/tuần
  { id: 'gv-29', teacher_code: 'GV29', full_name: 'Đỗ Thị Yến', department: 'GDCD - HĐTN', main_subject_id: 'sub-gdcd', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-30', teacher_code: 'GV30', full_name: 'Phạm Văn Hưng', department: 'GDCD - HĐTN', main_subject_id: 'sub-hdtn', max_periods_per_day: 6, max_periods_per_week: 19, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },

  // Tổ Công nghệ (2 GV) - Định mức 18 tiết/tuần
  { id: 'gv-31', teacher_code: 'GV31', full_name: 'Trịnh Tuấn Kiệt', department: 'KHTN', main_subject_id: 'sub-cn', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
  { id: 'gv-32', teacher_code: 'GV32', full_name: 'Lê Thị Kim Oanh', department: 'KHTN', main_subject_id: 'sub-cn', max_periods_per_day: 6, max_periods_per_week: 18, allow_day_off: true, active: true, created_at: new Date().toISOString(), updated_at: new Date().toISOString() },
];

export const initialTeacherAvailability: TeacherAvailability[] = [
  // Nghỉ ngày chuyên môn trong tuần (mỗi GV có 1 ngày nghỉ trọn vẹn)
  { id: 'ta-01-wed', teacher_id: 'gv-01', day_of_week: 'WED', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-02-fri', teacher_id: 'gv-02', day_of_week: 'FRI', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-03-tue', teacher_id: 'gv-03', day_of_week: 'TUE', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-04-thu', teacher_id: 'gv-04', day_of_week: 'THU', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-07-wed', teacher_id: 'gv-07', day_of_week: 'WED', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-08-thu', teacher_id: 'gv-08', day_of_week: 'THU', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-09-tue', teacher_id: 'gv-09', day_of_week: 'TUE', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-10-fri', teacher_id: 'gv-10', day_of_week: 'FRI', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-11-tue', teacher_id: 'gv-11', day_of_week: 'TUE', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-12-thu', teacher_id: 'gv-12', day_of_week: 'THU', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-13-wed', teacher_id: 'gv-13', day_of_week: 'WED', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-14-fri', teacher_id: 'gv-14', day_of_week: 'FRI', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-15-wed', teacher_id: 'gv-15', day_of_week: 'WED', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-16-fri', teacher_id: 'gv-16', day_of_week: 'FRI', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-17-tue', teacher_id: 'gv-17', day_of_week: 'TUE', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-18-thu', teacher_id: 'gv-18', day_of_week: 'THU', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-19-mon', teacher_id: 'gv-19', day_of_week: 'MON', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-20-wed', teacher_id: 'gv-20', day_of_week: 'WED', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-21-fri', teacher_id: 'gv-21', day_of_week: 'FRI', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-22-tue', teacher_id: 'gv-22', day_of_week: 'TUE', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
  { id: 'ta-23-thu', teacher_id: 'gv-23', day_of_week: 'THU', session: 'ALL_DAY', availability: 'UNAVAILABLE' },
];

export const initialClassAvailability: ClassAvailability[] = initialClasses.flatMap((c) =>
  (['MON', 'TUE', 'WED', 'THU', 'FRI'] as const).flatMap((day) => [
    { id: `ca-${c.id}-${day}-m`, class_id: c.id, day_of_week: day, session: 'MORNING' as const, available: true },
    { id: `ca-${c.id}-${day}-a`, class_id: c.id, day_of_week: day, session: 'AFTERNOON' as const, available: true },
  ])
);

export const initialFixedPeriods: FixedPeriod[] = [
  // Tiết 1 Thứ 2: Chào cờ toàn trường (Khóa cứng)
  {
    id: 'fix-flag-ceremony',
    day_of_week: 'MON',
    session: 'MORNING',
    period: 1,
    subject_id: 'sub-chao-co',
    type: 'FLAG_CEREMONY',
    locked: true,
    notes: 'Chào cờ đầu tuần toàn trường',
  },
  // Tiết 5 Thứ 6: Sinh hoạt lớp (Khóa cứng)
  {
    id: 'fix-homeroom',
    day_of_week: 'FRI',
    session: 'MORNING',
    period: 5,
    subject_id: 'sub-shl',
    type: 'HOMEROOM',
    locked: true,
    notes: 'Sinh hoạt lớp cuối tuần',
  },
];

// Helper to generate full curriculum assignments for all 16 classes with 32 teachers
export function generateInitialAssignments(): {
  assignments: TeachingAssignment[];
  requirements: TeachingRequirement[];
} {
  const assignments: TeachingAssignment[] = [];
  const requirements: TeachingRequirement[] = [];

  const classConfigs: {
    classId: string;
    toanTeacher: string;
    vanTeacher: string;
    taTeacher: string;
    khtnTeacher: string;
    lsdlTeacher: string;
    tinTeacher: string;
    gdtcTeacher: string;
    gdcdTeacher: string;
    cnTeacher: string;
    ntTeacher: string;
    hdtnTeacher: string;
  }[] = [
    // Khối 6 (4 lớp)
    { classId: 'class-6a1', toanTeacher: 'gv-01', vanTeacher: 'gv-07', taTeacher: 'gv-11', khtnTeacher: 'gv-15', lsdlTeacher: 'gv-20', tinTeacher: 'gv-05', gdtcTeacher: 'gv-24', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-01' },
    { classId: 'class-6a2', toanTeacher: 'gv-01', vanTeacher: 'gv-07', taTeacher: 'gv-11', khtnTeacher: 'gv-15', lsdlTeacher: 'gv-20', tinTeacher: 'gv-05', gdtcTeacher: 'gv-24', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-02' },
    { classId: 'class-6a3', toanTeacher: 'gv-01', vanTeacher: 'gv-07', taTeacher: 'gv-11', khtnTeacher: 'gv-15', lsdlTeacher: 'gv-20', tinTeacher: 'gv-05', gdtcTeacher: 'gv-24', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-07' },
    { classId: 'class-6a4', toanTeacher: 'gv-01', vanTeacher: 'gv-07', taTeacher: 'gv-11', khtnTeacher: 'gv-15', lsdlTeacher: 'gv-20', tinTeacher: 'gv-05', gdtcTeacher: 'gv-24', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-11' },

    // Khối 7 (4 lớp)
    { classId: 'class-7a1', toanTeacher: 'gv-02', vanTeacher: 'gv-08', taTeacher: 'gv-12', khtnTeacher: 'gv-16', lsdlTeacher: 'gv-21', tinTeacher: 'gv-05', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-03' },
    { classId: 'class-7a2', toanTeacher: 'gv-02', vanTeacher: 'gv-08', taTeacher: 'gv-12', khtnTeacher: 'gv-16', lsdlTeacher: 'gv-21', tinTeacher: 'gv-05', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-08' },
    { classId: 'class-7a3', toanTeacher: 'gv-02', vanTeacher: 'gv-08', taTeacher: 'gv-12', khtnTeacher: 'gv-16', lsdlTeacher: 'gv-21', tinTeacher: 'gv-05', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-12' },
    { classId: 'class-7a4', toanTeacher: 'gv-02', vanTeacher: 'gv-08', taTeacher: 'gv-12', khtnTeacher: 'gv-16', lsdlTeacher: 'gv-21', tinTeacher: 'gv-05', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-29', cnTeacher: 'gv-31', ntTeacher: 'gv-27', hdtnTeacher: 'gv-15' },

    // Khối 8 (4 lớp)
    { classId: 'class-8a1', toanTeacher: 'gv-03', vanTeacher: 'gv-09', taTeacher: 'gv-13', khtnTeacher: 'gv-17', lsdlTeacher: 'gv-22', tinTeacher: 'gv-06', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-04' },
    { classId: 'class-8a2', toanTeacher: 'gv-03', vanTeacher: 'gv-09', taTeacher: 'gv-13', khtnTeacher: 'gv-17', lsdlTeacher: 'gv-22', tinTeacher: 'gv-06', gdtcTeacher: 'gv-25', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-09' },
    { classId: 'class-8a3', toanTeacher: 'gv-03', vanTeacher: 'gv-09', taTeacher: 'gv-13', khtnTeacher: 'gv-17', lsdlTeacher: 'gv-22', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-16' },
    { classId: 'class-8a4', toanTeacher: 'gv-03', vanTeacher: 'gv-09', taTeacher: 'gv-13', khtnTeacher: 'gv-18', lsdlTeacher: 'gv-22', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-20' },

    // Khối 9 (4 lớp)
    { classId: 'class-9a1', toanTeacher: 'gv-04', vanTeacher: 'gv-10', taTeacher: 'gv-14', khtnTeacher: 'gv-18', lsdlTeacher: 'gv-23', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-10' },
    { classId: 'class-9a2', toanTeacher: 'gv-04', vanTeacher: 'gv-10', taTeacher: 'gv-14', khtnTeacher: 'gv-18', lsdlTeacher: 'gv-23', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-17' },
    { classId: 'class-9a3', toanTeacher: 'gv-04', vanTeacher: 'gv-10', taTeacher: 'gv-14', khtnTeacher: 'gv-19', lsdlTeacher: 'gv-23', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-21' },
    { classId: 'class-9a4', toanTeacher: 'gv-04', vanTeacher: 'gv-10', taTeacher: 'gv-14', khtnTeacher: 'gv-19', lsdlTeacher: 'gv-23', tinTeacher: 'gv-06', gdtcTeacher: 'gv-26', gdcdTeacher: 'gv-30', cnTeacher: 'gv-32', ntTeacher: 'gv-28', hdtnTeacher: 'gv-24' },
  ];

  classConfigs.forEach((cfg) => {
    // 1. Toán: 4 tiết/tuần (Buổi sáng)
    const aToanId = `asg-${cfg.classId}-toan`;
    assignments.push({ id: aToanId, teacher_id: cfg.toanTeacher, class_id: cfg.classId, subject_id: 'sub-toan', periods_per_week: 4, active: true });
    requirements.push({ id: `req-${aToanId}`, assignment_id: aToanId, periods_per_cycle: 4, week_pattern: 'EVERY_WEEK', allow_double_period: true, max_periods_per_session: 2, allowed_session: 'MORNING', preferred_session: 'MORNING' });

    // 2. Ngữ văn: 4 tiết/tuần (Buổi sáng)
    const aVanId = `asg-${cfg.classId}-van`;
    assignments.push({ id: aVanId, teacher_id: cfg.vanTeacher, class_id: cfg.classId, subject_id: 'sub-van', periods_per_week: 4, active: true });
    requirements.push({ id: `req-${aVanId}`, assignment_id: aVanId, periods_per_cycle: 4, week_pattern: 'EVERY_WEEK', allow_double_period: true, max_periods_per_session: 2, allowed_session: 'MORNING', preferred_session: 'MORNING' });

    // 3. Tiếng Anh: 3 tiết/tuần
    const aTaId = `asg-${cfg.classId}-ta`;
    assignments.push({ id: aTaId, teacher_id: cfg.taTeacher, class_id: cfg.classId, subject_id: 'sub-ta', periods_per_week: 3, active: true });
    requirements.push({ id: `req-${aTaId}`, assignment_id: aTaId, periods_per_cycle: 3, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 2, allowed_session: 'MORNING', preferred_session: 'MORNING' });

    // 4. KHTN: 4 tiết/tuần
    const aKhtnId = `asg-${cfg.classId}-khtn`;
    assignments.push({ id: aKhtnId, teacher_id: cfg.khtnTeacher, class_id: cfg.classId, subject_id: 'sub-khtn', periods_per_week: 4, active: true });
    requirements.push({ id: `req-${aKhtnId}`, assignment_id: aKhtnId, periods_per_cycle: 4, week_pattern: 'EVERY_WEEK', allow_double_period: true, max_periods_per_session: 2, allowed_session: 'BOTH', preferred_session: 'MORNING' });

    // 5. Lịch sử & Địa lí: 3 tiết/tuần
    const aLsdlId = `asg-${cfg.classId}-lsdl`;
    assignments.push({ id: aLsdlId, teacher_id: cfg.lsdlTeacher, class_id: cfg.classId, subject_id: 'sub-lsdl', periods_per_week: 3, active: true });
    requirements.push({ id: `req-${aLsdlId}`, assignment_id: aLsdlId, periods_per_cycle: 3, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 2, allowed_session: 'BOTH', preferred_session: 'NONE' });

    // 6. Tin học: 1 tiết/tuần
    const aTinId = `asg-${cfg.classId}-tin`;
    assignments.push({ id: aTinId, teacher_id: cfg.tinTeacher, class_id: cfg.classId, subject_id: 'sub-tin', periods_per_week: 1, notes: 'Tin học phòng máy PM01/PM02', active: true });
    requirements.push({ id: `req-${aTinId}`, assignment_id: aTinId, periods_per_cycle: 1, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 1, allowed_session: 'AFTERNOON', preferred_session: 'AFTERNOON' });

    // 7. GDTC: 2 tiết/tuần
    const aGdtcId = `asg-${cfg.classId}-gdtc`;
    assignments.push({ id: aGdtcId, teacher_id: cfg.gdtcTeacher, class_id: cfg.classId, subject_id: 'sub-gdtc', periods_per_week: 2, notes: 'Sân tập GDTC buổi chiều', active: true });
    requirements.push({ id: `req-${aGdtcId}`, assignment_id: aGdtcId, periods_per_cycle: 2, week_pattern: 'EVERY_WEEK', allow_double_period: true, max_periods_per_session: 2, allowed_session: 'AFTERNOON', preferred_session: 'AFTERNOON' });

    // 8. GDCD: 1 tiết/tuần
    const aGdcdId = `asg-${cfg.classId}-gdcd`;
    assignments.push({ id: aGdcdId, teacher_id: cfg.gdcdTeacher, class_id: cfg.classId, subject_id: 'sub-gdcd', periods_per_week: 1, active: true });
    requirements.push({ id: `req-${aGdcdId}`, assignment_id: aGdcdId, periods_per_cycle: 1, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 1, allowed_session: 'BOTH', preferred_session: 'NONE' });

    // 9. Công nghệ: 1 tiết/tuần
    const aCnId = `asg-${cfg.classId}-cn`;
    assignments.push({ id: aCnId, teacher_id: cfg.cnTeacher, class_id: cfg.classId, subject_id: 'sub-cn', periods_per_week: 1, active: true });
    requirements.push({ id: `req-${aCnId}`, assignment_id: aCnId, periods_per_cycle: 1, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 1, allowed_session: 'BOTH', preferred_session: 'NONE' });

    // 10. Nghệ thuật: 2 tiết/tuần
    const aNtId = `asg-${cfg.classId}-nt`;
    assignments.push({ id: aNtId, teacher_id: cfg.ntTeacher, class_id: cfg.classId, subject_id: 'sub-nghe-thuat', periods_per_week: 2, active: true });
    requirements.push({ id: `req-${aNtId}`, assignment_id: aNtId, periods_per_cycle: 2, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 1, allowed_session: 'BOTH', preferred_session: 'NONE' });

    // 11. HĐTN chuyên đề: 1 tiết/tuần
    const aHdtnId = `asg-${cfg.classId}-hdtn`;
    assignments.push({ id: aHdtnId, teacher_id: cfg.hdtnTeacher, class_id: cfg.classId, subject_id: 'sub-hdtn', periods_per_week: 1, notes: 'HĐTN chuyên đề & trải nghiệm', active: true });
    requirements.push({ id: `req-${aHdtnId}`, assignment_id: aHdtnId, periods_per_cycle: 1, week_pattern: 'EVERY_WEEK', allow_double_period: false, max_periods_per_session: 1, allowed_session: 'AFTERNOON', preferred_session: 'AFTERNOON' });
  });

  return { assignments, requirements };
}

export const initialSchedulingConfig: SchedulingConfig = {
  id: 'config-default',
  name: 'Cấu hình chuẩn THCS',
  weight_reduce_full_day: 100,
  weight_reduce_teacher_gaps: 90,
  weight_reduce_isolated_periods: 80,
  weight_distribute_evenly: 70,
  weight_max_consecutive_periods: 60,
  weight_prefer_session: 50,
  weight_prefer_double_period: 40,
  minimum_afternoon_periods: 2,
  max_iterations: 50000,
  timeout_ms: 15000,
  four_period_morning_days: ['TUE', 'THU'],
  enforce_uniform_four_period_days: true,
};

export const initialCrossSessionPairings: import('../types').CrossSessionPairing[] = [
  {
    id: 'pairing-tin-gdtc',
    name: 'Môn Tin học & Môn Giáo dục thể chất đi chung chéo buổi',
    subject_ids: ['sub-tin', 'sub-gdtc'],
    target_grades: [6, 7, 8, 9],
    priority_order: 1,
    consecutive: true,
    active: true,
    notes: 'Ghép Tin học và Thể dục vào cùng một buổi chéo để học sinh chỉ cần đi học 1 buổi chéo duy nhất (tiết 1,2 Tin học, tiết 3,4 Thể dục hoặc ngược lại), hạn chế tối đa việc đi lại chéo buổi nhiều lần.',
  },
  {
    id: 'pairing-cn-nt',
    name: 'Môn Công nghệ & Môn Nghệ thuật (Âm nhạc/Mỹ thuật) đi chung chéo buổi',
    subject_ids: ['sub-cong-nghe', 'sub-nghe-thuat'],
    target_grades: [6, 7, 8, 9],
    priority_order: 2,
    consecutive: true,
    active: false,
    notes: 'Tùy chọn ghép môn Công nghệ và Nghệ thuật vào cùng buổi chéo khi cần tập trung các môn năng khiếu/thực hành.',
  },
];

export const initialFixedSubjectRules: import('../types').FixedSubjectSessionRule[] = [
  {
    id: 'rule-fixed-hdtn-mon-afternoon',
    name: 'Môn Hoạt động trải nghiệm (HĐTN) cố định Chiều Thứ 2 Toàn trường',
    subject_id: 'sub-hdtn',
    day_of_week: 'MON',
    session: 'AFTERNOON',
    start_period: 1,
    periods_count: 3,
    target_scope: 'ALL_SCHOOL',
    target_grades: [6, 7, 8, 9],
    active: true,
    notes: 'Toàn bộ các lớp trong trường học HĐTN vào Chiều Thứ 2 (Tiết 1, 2, 3), đảm bảo đồng loạt sinh hoạt tập thể và hoạt động trải nghiệm theo quy định Bộ GD&ĐT.',
  },
];

