import {
  DiagnosticItem,
  DayOfWeek,
  DAYS_OF_WEEK,
  DAY_NAMES,
} from '../types';
import { StorageService } from '../db/storage';

export class DiagnosticService {
  public static runPreFlightCheck(storage: StorageService): DiagnosticItem[] {
    const items: DiagnosticItem[] = [];
    const db = storage.getDB();
    const settings = db.schoolSettings;
    const classes = db.classes.filter((c) => c.active);
    const teachers = db.teachers.filter((t) => t.active);
    const subjects = db.subjects.filter((s) => s.active);
    const rooms = db.rooms.filter((r) => r.active);
    const assignments = db.teachingAssignments.filter((a) => a.active);
    const requirements = db.teachingRequirements;
    const teacherAvail = db.teacherAvailability;
    const fixedPeriods = db.fixedPeriods;
    const activeVersion = db.timetableVersions.find((version) => version.is_active) || db.timetableVersions[0];
    const activeEntries = activeVersion
      ? db.timetableEntries.filter((entry) => entry.version_id === activeVersion.id)
      : [];

    // 1. Kiểm tra lớp học
    if (classes.length === 0) {
      items.push({
        id: 'err-no-classes',
        level: 'ERROR',
        category: 'Lớp học',
        title: 'Chưa có lớp học nào',
        description: 'Hệ thống cần ít nhất 1 lớp học để tiến hành xếp thời khóa biểu.',
        suggestedAction: 'Thêm lớp học tại màn hình Quản lý Lớp học.',
      });
    }

    // 2. Kiểm tra giáo viên
    if (teachers.length === 0) {
      items.push({
        id: 'err-no-teachers',
        level: 'ERROR',
        category: 'Giáo viên',
        title: 'Chưa có giáo viên nào',
        description: 'Hệ thống cần danh sách giáo viên để phân công giảng dạy.',
        suggestedAction: 'Thêm giáo viên tại màn hình Quản lý Giáo viên.',
      });
    }

    // 3. Kiểm tra phân công chuyên môn và tổng tải của lớp
    const maxSlotsPerWeek = settings.school_days.length * (settings.morning_periods + settings.afternoon_periods);

    classes.forEach((cls) => {
      const clsAssignments = assignments.filter((a) => a.class_id === cls.id);
      if (clsAssignments.length === 0) {
        items.push({
          id: `err-cls-no-asg-${cls.id}`,
          level: 'ERROR',
          category: 'Phân công chuyên môn',
          title: `Lớp ${cls.class_code} chưa được phân công môn nào`,
          description: `Lớp ${cls.class_name} không có phân công chuyên môn nào trong học kỳ này.`,
          affectedEntity: { type: 'CLASS', id: cls.id, name: cls.class_code },
          suggestedAction: 'Thêm phân công chuyên môn cho lớp này.',
        });
      } else {
        const totalPeriods = clsAssignments.reduce((sum, a) => sum + a.periods_per_week, 0);
        // Fixed periods for class
        const classFixedCount = fixedPeriods.filter((f) => !f.class_id || f.class_id === cls.id).length;
        const totalWithFixed = totalPeriods + classFixedCount;

        if (totalWithFixed > maxSlotsPerWeek) {
          items.push({
            id: `err-cls-overload-${cls.id}`,
            level: 'ERROR',
            category: 'Quỹ thời gian lớp',
            title: `Lớp ${cls.class_code} vượt quá quỹ tiết tuần (${totalWithFixed}/${maxSlotsPerWeek} tiết)`,
            description: `Tổng số tiết phân công (${totalPeriods}) cộng tiết cố định (${classFixedCount}) vượt quá tổng tiết tối đa trong tuần (${maxSlotsPerWeek} tiết).`,
            affectedEntity: { type: 'CLASS', id: cls.id, name: cls.class_code },
            suggestedAction: 'Giảm số tiết phân công hoặc điều chỉnh số tiết/ngày trong cấu hình trường.',
          });
        } else if (totalPeriods < 20) {
          items.push({
            id: `warn-cls-low-${cls.id}`,
            level: 'WARNING',
            category: 'Phân công chuyên môn',
            title: `Lớp ${cls.class_code} có tổng tiết phân công thấp (${totalPeriods} tiết/tuần)`,
            description: 'Thông thường chương trình THCS có từ 28-30 tiết/tuần.',
            affectedEntity: { type: 'CLASS', id: cls.id, name: cls.class_code },
          });
        }
      }
    });

    // 4. Kiểm tra tải của từng giáo viên và lịch rảnh
    teachers.forEach((tch) => {
      const tchAssignments = assignments.filter((a) => a.teacher_id === tch.id);
      const cycleLoads = { ODD: 0, EVEN: 0 };
      tchAssignments.forEach((assignment) => {
        const requirement = requirements.find((item) => item.assignment_id === assignment.id);
        const classItem = classes.find((item) => item.id === assignment.class_id);
        const subject = subjects.find((item) => item.id === assignment.subject_id);
        const periods = requirement?.periods_per_cycle ?? assignment.periods_per_week;
        let pattern = requirement?.week_pattern ?? 'EVERY_WEEK';
        // Match SchedulingEngine: TIN for grades 6/9 is odd-week and grades 7/8 even-week
        // when the requirement has not explicitly selected a cycle.
        if (pattern === 'EVERY_WEEK' && (subject?.subject_code?.toUpperCase() === 'TIN' || subject?.subject_name.toLowerCase().includes('tin'))) {
          pattern = classItem?.grade === 6 || classItem?.grade === 9 ? 'ODD_WEEK' : 'EVEN_WEEK';
        }
        if (pattern !== 'EVEN_WEEK') cycleLoads.ODD += periods;
        if (pattern !== 'ODD_WEEK') cycleLoads.EVEN += periods;
      });
      const totalTeachingPeriods = Math.max(cycleLoads.ODD, cycleLoads.EVEN);
      const overloadedCycles = (['ODD', 'EVEN'] as const).filter((cycle) => cycleLoads[cycle] > tch.max_periods_per_week);

      // Check max periods per week
      if (overloadedCycles.length > 0) {
        const cycleDescription = overloadedCycles.map((cycle) => `tuần ${cycle === 'ODD' ? 'lẻ' : 'chẵn'} ${cycleLoads[cycle]}/${tch.max_periods_per_week}`).join(', ');
        items.push({
          id: `err-tch-overload-${tch.id}`,
          level: 'ERROR',
          category: 'Giáo viên',
          title: `Giáo viên ${tch.full_name} bị quá tải (${cycleDescription} tiết)`,
          description: `Tải phân công theo chu kỳ: tuần lẻ ${cycleLoads.ODD} tiết, tuần chẵn ${cycleLoads.EVEN} tiết; giới hạn ${tch.max_periods_per_week} tiết/tuần.`,
          affectedEntity: { type: 'TEACHER', id: tch.id, name: tch.full_name },
          suggestedAction: 'Chuyển bớt lớp cho giáo viên khác hoặc tăng hạn mức tiết của giáo viên.',
        });
      }

      // Check teacher availability slots vs assigned periods
      const unavailableDaysOrSessions = teacherAvail.filter(
        (ta) => ta.teacher_id === tch.id && ta.availability === 'UNAVAILABLE'
      );
      let availableMorningSlots = settings.school_days.length * settings.morning_periods;
      let availableAfternoonSlots = settings.school_days.length * settings.afternoon_periods;

      unavailableDaysOrSessions.forEach((ta) => {
        if (ta.session === 'ALL_DAY') {
          availableMorningSlots -= settings.morning_periods;
          availableAfternoonSlots -= settings.afternoon_periods;
        } else if (ta.session === 'MORNING') {
          availableMorningSlots -= settings.morning_periods;
        } else if (ta.session === 'AFTERNOON') {
          availableAfternoonSlots -= settings.afternoon_periods;
        }
      });

      const totalAvailableSlots = availableMorningSlots + availableAfternoonSlots;
      const unavailableCycles = (['ODD', 'EVEN'] as const).filter((cycle) => cycleLoads[cycle] > totalAvailableSlots);
      if (unavailableCycles.length > 0) {
        items.push({
          id: `err-tch-no-time-${tch.id}`,
          level: 'ERROR',
          category: 'Lịch giáo viên',
          title: `Giáo viên ${tch.full_name} không đủ thời gian rảnh để dạy`,
          description: `Tải tuần lẻ/chẵn lần lượt là ${cycleLoads.ODD}/${cycleLoads.EVEN} tiết; mỗi chu kỳ có ${totalAvailableSlots} slot sau khi trừ các buổi báo bận.`,
          affectedEntity: { type: 'TEACHER', id: tch.id, name: tch.full_name },
          suggestedAction: 'Mở thêm buổi dạy cho giáo viên tại mục Lịch giáo viên.',
        });
      }

      // Check if teacher has at least 1 day off per week
      const hasAllDayOff = unavailableDaysOrSessions.some((ta) => ta.session === 'ALL_DAY');
      const teacherEntries = activeEntries.filter((entry) => entry.teacher_id === tch.id);
      const fixedFreeDays = settings.school_days.filter((day) =>
        (['ODD', 'EVEN'] as const).every((week) => !teacherEntries.some((entry) =>
          entry.day_of_week === day &&
          (entry.academic_week_pattern === 'EVERY' || entry.academic_week_pattern === week)
        ))
      );
      const hasSchedule = teacherEntries.length > 0;
      if (!hasAllDayOff && totalTeachingPeriods > 0 && totalTeachingPeriods <= 20 && settings.school_days.length >= 5 && (!hasSchedule || fixedFreeDays.length > 0)) {
        items.push({
          id: `warn-tch-no-dayoff-${tch.id}`,
          level: 'WARNING',
          category: 'Ngày nghỉ giáo viên',
          title: `Giáo viên ${tch.full_name} chưa có ngày nghỉ trong tuần (tối đa ${totalTeachingPeriods} tiết/tuần)`,
          description: hasSchedule
            ? `Có thể chọn ngày nghỉ cố định ${fixedFreeDays.map((day) => DAY_NAMES[day]).join(', ')} vì các ngày này đang trống ở cả tuần lẻ và tuần chẵn.`
            : `Chưa có TKB áp dụng để đối chiếu ngày trống. Tải tuần lẻ/chẵn là ${cycleLoads.ODD}/${cycleLoads.EVEN} tiết; con số tải không tự động bảo đảm có thể nghỉ một ngày cố định.`,
          affectedEntity: { type: 'TEACHER', id: tch.id, name: tch.full_name },
          suggestedAction: hasSchedule
            ? 'Mở lịch nghỉ của đúng giáo viên để cân nhắc một trong các ngày trống.'
            : 'Mở lịch nghỉ của đúng giáo viên để kiểm tra; không áp dụng nghỉ cố định nếu lịch chẵn/lẻ cần giáo viên dạy cả tuần.',
        });
      }
    });

    // 5. Kiểm tra phòng bộ môn
    subjects.forEach((subj) => {
      if (subj.requires_room && subj.room_type_required) {
        const matchingRooms = rooms.filter((r) => r.room_type === subj.room_type_required);
        if (matchingRooms.length === 0) {
          items.push({
            id: `err-subj-no-room-${subj.id}`,
            level: 'ERROR',
            category: 'Phòng học',
            title: `Môn ${subj.subject_name} yêu cầu phòng loại "${subj.room_type_required}" nhưng trường chưa có`,
            description: `Không thể xếp lịch cho môn ${subj.subject_name} nếu không có ít nhất 1 phòng thuộc loại này.`,
            affectedEntity: { type: 'SUBJECT', id: subj.id, name: subj.subject_name },
            suggestedAction: 'Thêm phòng chuyên dụng trong Quản lý Phòng học.',
          });
        }
      }
    });

    // 6. Kiểm tra tính hợp lệ của phân công chuyên môn
    assignments.forEach((asg) => {
      const cls = classes.find((c) => c.id === asg.class_id);
      const tch = teachers.find((t) => t.id === asg.teacher_id);
      const sub = subjects.find((s) => s.id === asg.subject_id);

      if (!cls || !tch || !sub) {
        items.push({
          id: `err-asg-broken-${asg.id}`,
          level: 'ERROR',
          category: 'Phân công chuyên môn',
          title: 'Phân công chuyên môn thiếu liên kết (Dangling Assignment)',
          description: 'Một bản ghi phân công chứa ID lớp, giáo viên hoặc môn không còn tồn tại.',
          suggestedAction: 'Xóa hoặc cập nhật lại phân công này.',
        });
      }
    });

    // 7. Kiểm tra tiết cố định
    fixedPeriods.forEach((fp) => {
      if (fp.period > (fp.session === 'MORNING' ? settings.morning_periods : settings.afternoon_periods)) {
        items.push({
          id: `err-fp-out-of-bounds-${fp.id}`,
          level: 'ERROR',
          category: 'Tiết cố định',
          title: `Tiết cố định "${fp.type}" vượt quá số tiết của buổi`,
          description: `Tiết ${fp.period} buổi ${fp.session === 'MORNING' ? 'Sáng' : 'Chiều'} không tồn tại.`,
          suggestedAction: 'Chỉnh sửa lại tiết cố định.',
        });
      }
    });

    // Nếu không có lỗi nghiêm trọng
    if (!items.some((i) => i.level === 'ERROR')) {
      items.push({
        id: 'valid-all-clear',
        level: 'VALID',
        category: 'Tổng quan',
        title: 'Dữ liệu sẵn sàng để tự động xếp Thời khóa biểu!',
        description: 'Các ràng buộc tiên quyết về lớp, giáo viên, phòng học và thời gian đều hợp lệ.',
      });
    }

    return items;
  }
}
