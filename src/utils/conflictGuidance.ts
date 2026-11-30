import { ConflictDetail } from '../types';

export interface ConflictGuidance {
  reason: string;
  suggestion: string;
}

const guidanceByCode: Record<string, ConflictGuidance> = {
  DUPLICATE_ENTRY_ID: {
    reason: 'Có nhiều bản ghi dùng cùng mã tiết nên lịch chứa dữ liệu trùng.',
    suggestion: 'Xóa bản ghi thừa hoặc tạo lại tiết với mã riêng, sau đó kiểm tra lịch lần nữa.',
  },
  PERIOD_OUT_OF_RANGE: {
    reason: 'Số tiết được chọn nằm ngoài số tiết cho phép của buổi học đó.',
    suggestion: 'Chuyển tiết vào một khung hợp lệ trong buổi hoặc đổi sang buổi được phép.',
  },
  CLASS_DAILY_PERIOD_COUNT: {
    reason: 'Lớp chưa có đủ số tiết sáng bắt buộc trong ngày; thường do thiếu phân công hoặc tiết bị dồn sang ngày khác.',
    suggestion: 'Bổ sung/điều chỉnh phân công và chuyển một tiết sáng sang ngày này; kiểm tra lịch nghỉ, tiết khóa và số tiết của giáo viên.',
  },
  SUBJECT_SESSION_VIOLATION: {
    reason: 'Tiết đang nằm ở buổi không khớp với quy định buổi học của môn.',
    suggestion: 'Chuyển tiết sang buổi môn được phép học hoặc sửa cấu hình buổi học nếu quy định hiện tại không đúng.',
  },
  TEACHER_OFF: {
    reason: 'Giáo viên được phân công đã đăng ký nghỉ hoặc không khả dụng vào buổi này.',
    suggestion: 'Chuyển tiết sang buổi giáo viên rảnh, phân công giáo viên đủ chuyên môn khác, hoặc cập nhật lịch nghỉ nếu dữ liệu sai.',
  },
  CLASS_UNAVAILABLE: {
    reason: 'Lớp không học trong buổi được xếp tiết này.',
    suggestion: 'Chuyển tiết sang buổi lớp có học hoặc cập nhật cấu hình khả dụng của lớp nếu thông tin đang sai.',
  },
  TEACHER_CLASH: {
    reason: 'Cùng một giáo viên bị xếp dạy nhiều lớp cùng thời điểm trong các tuần bị chồng lịch.',
    suggestion: 'Chuyển một tiết sang giờ giáo viên rảnh hoặc đổi sang giáo viên khác đủ chuyên môn.',
  },
  CLASS_CLASH: {
    reason: 'Lớp có nhiều hơn một tiết trùng thời điểm trong tuần bị chồng lịch.',
    suggestion: 'Chuyển một trong các tiết sang khung giờ trống của lớp.',
  },
  SUBJECT_SESSION_LIMIT: {
    reason: 'Số tiết của cùng môn trong buổi vượt giới hạn đã cấu hình.',
    suggestion: 'Tách môn sang ngày hoặc buổi khác còn phù hợp, hoặc điều chỉnh giới hạn nếu quy định môn cho phép.',
  },
  TEACHER_DAY_CAPACITY: {
    reason: 'Tổng số tiết giáo viên phải dạy trong ngày vượt định mức tối đa.',
    suggestion: 'Chuyển bớt tiết sang ngày khác hoặc phân công lại; chỉ tăng định mức khi cấu hình hiện tại sai.',
  },
  TEACHER_WEEK_CAPACITY: {
    reason: 'Tổng số tiết giáo viên trong chu kỳ tuần vượt định mức tối đa.',
    suggestion: 'Phân bổ lại tiết hoặc chia phân công cho giáo viên phù hợp khác; xác nhận định mức tuần nếu cần.',
  },
  STUDENT_LATE_START: {
    reason: 'Buổi sáng của lớp có tiết đầu tiên sau Tiết 1 nên học sinh phải chờ đầu buổi.',
    suggestion: 'Chuyển một tiết phù hợp lên Tiết 1 hoặc sắp lại các tiết để lớp bắt đầu từ Tiết 1.',
  },
  CLASS_WINDOW_GAP: {
    reason: 'Có tiết trống nằm giữa hai tiết học của lớp trong cùng buổi.',
    suggestion: 'Chuyển một tiết vào ô trống hoặc dời các tiết để buổi học liền mạch.',
  },
};

export function getConflictGuidance(conflict: Pick<ConflictDetail, 'code' | 'suggestion'>): ConflictGuidance {
  const guidance = guidanceByCode[conflict.code] || {
    reason: 'Lịch hiện tại vi phạm một ràng buộc thời khóa biểu.',
    suggestion: 'Kiểm tra lớp, giáo viên, buổi học và khung giờ liên quan; chuyển tiết hoặc điều chỉnh phân công rồi kiểm tra lại.',
  };
  return { ...guidance, ...(conflict.suggestion ? { suggestion: conflict.suggestion } : {}) };
}

export function getViolationSummaryGuidance(message: string): ConflictGuidance {
  const text = message.toLowerCase();
  if (text.includes('cần đủ') || text.includes('thiếu tiết')) {
    return guidanceByCode.CLASS_DAILY_PERIOD_COUNT;
  }
  if (text.includes('bắt đầu muộn') || text.includes('tiết 1')) {
    return guidanceByCode.STUDENT_LATE_START;
  }
  if (text.includes('trống tiết') || text.includes('liền mạch')) {
    return guidanceByCode.CLASS_WINDOW_GAP;
  }
  if (text.includes('tin') || text.includes('gdtc')) {
    return {
      reason: 'Môn Tin học và GDTC chưa đáp ứng quy tắc chu kỳ hoặc ghép lịch đang áp dụng.',
      suggestion: 'Kiểm tra phân công và yêu cầu tuần chẵn/lẻ; xếp Tin học và GDTC cùng ngày, liền tiết vào buổi chiều.',
    };
  }
  return {
    reason: message,
    suggestion: 'Mở chi tiết xung đột để kiểm tra lớp, giáo viên và khung giờ liên quan, rồi chuyển tiết hoặc điều chỉnh phân công.',
  };
}
