/**
 * Formatter Utilities for Secondary School Timetable
 * Chuẩn hóa định dạng hiển thị Thời khóa biểu THCS theo quy định
 */

/**
 * Format full Vietnamese teacher name to abbreviated short name:
 * e.g., "Phan Thị Ngọc Hoa" -> "N. Hoa"
 *       "Trương Thị Tuyết Mai" -> "T. Mai"
 *       "Nguyễn Văn An" -> "V. An"
 *       "Lê Thị Lan Anh" -> "L. Anh"
 *       "Trần Cường" -> "T. Cường"
 */
export function formatTeacherShortName(fullName?: string): string {
  if (!fullName) return '';
  const trimmed = fullName.trim();
  if (!trimmed) return '';
  const parts = trimmed.split(/\s+/);
  if (parts.length === 1) return parts[0];
  if (parts.length === 2) {
    return `${parts[0].charAt(0).toUpperCase()}. ${parts[1]}`;
  }
  // For 3+ words: use pen-ultimate word's initial + last word
  const penUltimate = parts[parts.length - 2];
  const lastName = parts[parts.length - 1];
  return `${penUltimate.charAt(0).toUpperCase()}. ${lastName}`;
}

/**
 * Format subject name to a compact standard label:
 * e.g., "Khoa học tự nhiên" -> "KHTN"
 *       "Toán học" -> "Toán"
 *       "Ngữ văn" -> "Văn"
 *       "Tiếng Anh" -> "Anh"
 *       "Tin học" -> "Tin"
 *       "Giáo dục thể chất" -> "Thể dục"
 *       "Giáo dục công dân" -> "GDCD"
 *       "HĐTN, hướng nghiệp" -> "HĐTN"
 *       "Lịch sử & Địa lí" -> "Sử - Địa"
 *       "Chào cờ" -> "Chào cờ"
 *       "Sinh hoạt lớp (SHL)" -> "SHL"
 */
export function formatSubjectShortName(subjectName?: string, subjectCode?: string): string {
  if (!subjectName && !subjectCode) return '';
  const nameLower = (subjectName || '').toLowerCase();
  const codeUpper = (subjectCode || '').toUpperCase();

  if (nameLower.includes('chào cờ') || codeUpper === 'CHAO_CO' || codeUpper === 'FLAG_CEREMONY') return 'Chào cờ';
  if (nameLower.includes('sinh hoạt') || codeUpper === 'SHL' || codeUpper === 'HOMEROOM') return 'SHL';
  if (nameLower.includes('toán') || codeUpper === 'TOAN') return 'Toán';
  if (nameLower.includes('văn') || codeUpper === 'VAN') return 'Văn';
  if (nameLower.includes('tiếng anh') || nameLower.includes('ngoại ngữ') || codeUpper === 'TA') return 'Anh';
  if (nameLower.includes('hóa') || codeUpper === 'HOA') return 'Hóa';
  if (nameLower.includes('khoa học tự nhiên') || codeUpper === 'KHTN') return 'KHTN';
  if (nameLower.includes('lịch sử') || nameLower.includes('địa lí') || codeUpper === 'LS_DL') return 'Sử - Địa';
  if (nameLower.includes('tin') || codeUpper === 'TIN') return 'Tin';
  if (nameLower.includes('thể chất') || nameLower.includes('thể dục') || codeUpper === 'GDTC') return 'Thể dục';
  if (nameLower.includes('công dân') || codeUpper === 'GDCD') return 'GDCD';
  if (nameLower.includes('trải nghiệm') || nameLower.includes('hướng nghiệp') || codeUpper === 'HDTN') return 'HĐTN';
  if (nameLower.includes('công nghệ') || codeUpper === 'CONG_NGHE') return 'Công nghệ';
  if (
    nameLower.includes('nghệ thuật') ||
    nameLower.includes('âm nhạc') ||
    nameLower.includes('mỹ thuật') ||
    codeUpper === 'NGHE_THUAT'
  )
    return 'Nghệ thuật';

  return subjectName || subjectCode || '';
}

/**
 * Format a timetable entry cell to standard "Môn | Tên GV"
 * e.g. "Toán | T. Mai"
 *      "Hóa | N. Hoa"
 *      "Chào cờ"
 *      "SHL | N. Hoa"
 */
export function formatEntryCell(
  subjectName?: string,
  subjectCode?: string,
  teacherName?: string,
  isFlagCeremony?: boolean,
  isHomeroom?: boolean
): string {
  const shortSub = formatSubjectShortName(subjectName, subjectCode);
  const shortTch = formatTeacherShortName(teacherName);

  if (isFlagCeremony || shortSub === 'Chào cờ') {
    return 'Chào cờ';
  }
  if (isHomeroom || shortSub === 'SHL') {
    return shortTch ? `SHL | ${shortTch}` : 'SHL';
  }

  if (shortTch) {
    return `${shortSub} | ${shortTch}`;
  }
  return shortSub;
}
