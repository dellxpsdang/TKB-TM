import * as XLSX from 'xlsx-js-style';
import { Teacher, ClassItem, Subject, Room, TeachingAssignment } from '../types';
import { StorageService } from '../db/storage';

export interface ImportPreviewResult {
  type: 'TEACHERS' | 'CLASSES' | 'SUBJECTS' | 'ROOMS' | 'ASSIGNMENTS';
  validRows: any[];
  invalidRows: { row: number; data: any; errors: string[] }[];
  totalCount: number;
  message?: string;
}

export class ExcelImportService {
  public static async parseExcelFile(file: File, type: ImportPreviewResult['type'], storage: StorageService): Promise<ImportPreviewResult> {
    const data = await file.arrayBuffer();
    const workbook = XLSX.read(data, { type: 'array' });
    const matrixSheetName = type === 'ASSIGNMENTS'
      ? workbook.SheetNames.find((name) => name === 'Bo_Tri_Lop')
      : undefined;
    let firstSheetName = matrixSheetName || workbook.SheetNames[0];
    let worksheet = workbook.Sheets[firstSheetName];
    if (matrixSheetName) {
      const matrix: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
      const headers = matrix[0] || [];
      const hasMatrixEntries = matrix.slice(1).some((row) =>
        row.slice(2).some((value: any) => String(value ?? '').trim() !== '')
      );
      if (!hasMatrixEntries) {
        // The downloadable workbook also keeps the original row-based PCCM sheet.
        // Use it when the matrix is blank so filling either supported sheet works.
        const rowSheetName = workbook.SheetNames.find((name) => name === 'Phan_Cong_Chuyen_Mon');
        if (rowSheetName) {
          firstSheetName = rowSheetName;
          worksheet = workbook.Sheets[firstSheetName];
        } else {
          return {
            type,
            validRows: [],
            invalidRows: [],
            totalCount: 0,
            message: 'Sheet "Bo_Tri_Lop" đang trống. Hãy nhập mã theo dạng MÃ_MÔN/MÃ_GV vào các ô tương ứng với lớp rồi import lại.',
          };
        }
      } else {
      const grouped = new Map<string, { classCode: string; subjectCode: string; teacherCode: string; periods: number; firstRow: number }>();
      const invalidRows: { row: number; data: any; errors: string[] }[] = [];
      const db = storage.getDB();
      matrix.slice(1).forEach((row, rowIndex) => {
        headers.slice(2).forEach((header: any, classIndex: number) => {
          const value = String(row[classIndex + 2] ?? '').trim();
          if (!value) return;
          const match = value.match(/^\s*([\w-]+)\s*[\/|]\s*([\w-]+)\s*$/);
          if (!match) {
            invalidRows.push({ row: rowIndex + 2, data: { lop: header, noiDung: value }, errors: ['Ô phải có dạng MÃ_MÔN/MÃ_GV (VD: TOAN/GV01)'] });
            return;
          }
          const classCode = String(header ?? '').trim();
          const subjectCode = match[1].toUpperCase();
          const teacherCode = match[2];
          const foundClass = db.classes.find((c) => c.class_code.toLowerCase() === classCode.toLowerCase());
          const foundTeacher = db.teachers.find((t) => t.teacher_code.toLowerCase() === teacherCode.toLowerCase());
          const foundSub = db.subjects.find((s) => s.subject_code.toLowerCase() === subjectCode.toLowerCase());
          const errors = [!foundClass && `Không tìm thấy lớp "${classCode}"`, !foundTeacher && `Không tìm thấy GV "${teacherCode}"`, !foundSub && `Không tìm thấy môn "${subjectCode}"`].filter(Boolean) as string[];
          if (errors.length) {
            invalidRows.push({ row: rowIndex + 2, data: { lop: classCode, noiDung: value }, errors });
            return;
          }
          const key = `${foundClass!.id}|${foundSub!.id}|${foundTeacher!.id}`;
          const existing = grouped.get(key);
          if (existing) existing.periods += 1;
          else grouped.set(key, { classCode, subjectCode: foundSub!.subject_code, teacherCode, periods: 1, firstRow: rowIndex + 2 });
        });
      });
      const validRows: TeachingAssignment[] = Array.from(grouped.values()).map(({ classCode, subjectCode, teacherCode, periods }) => {
        const cls = db.classes.find((c) => c.class_code.toLowerCase() === classCode.toLowerCase())!;
        const sub = db.subjects.find((s) => s.subject_code.toLowerCase() === subjectCode.toLowerCase())!;
        const teacher = db.teachers.find((t) => t.teacher_code.toLowerCase() === teacherCode.toLowerCase())!;
        return { id: `asg-${cls.id}-${sub.subject_code.toLowerCase()}`, class_id: cls.id, teacher_id: teacher.id, subject_id: sub.id, periods_per_week: periods, active: true };
      });
      return { type, validRows, invalidRows, totalCount: matrix.slice(1).length };
      }
    }
    const rawJson: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

    const db = storage.getDB();
    const validRows: any[] = [];
    const invalidRows: { row: number; data: any; errors: string[] }[] = [];

    rawJson.forEach((row, index) => {
      const rowNum = index + 2; // header is row 1
      const errors: string[] = [];

      if (type === 'TEACHERS') {
        const code = String(row['Mã GV'] || row['teacher_code'] || row['Mã'] || '').trim();
        const name = String(row['Họ và tên'] || row['full_name'] || row['Tên GV'] || '').trim();
        const dept = String(row['Tổ chuyên môn'] || row['department'] || row['Tổ'] || 'Toán - Tin').trim();
        const maxDay = Number(row['Tiết tối đa/ngày'] || row['max_periods_per_day'] || 6);
        const maxWeek = Number(row['Tiết tối đa/tuần'] || row['max_periods_per_week'] || 20);

        if (!code) errors.push('Mã giáo viên không được để trống');
        if (!name) errors.push('Họ và tên giáo viên không được để trống');

        if (errors.length === 0) {
          const teacherObj: Teacher = {
            id: `gv-${code.toLowerCase().replace(/\s+/g, '')}`,
            teacher_code: code,
            full_name: name,
            department: dept,
            max_periods_per_day: maxDay,
            max_periods_per_week: maxWeek,
            allow_day_off: true,
            active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          validRows.push(teacherObj);
        } else {
          invalidRows.push({ row: rowNum, data: row, errors });
        }
      } else if (type === 'CLASSES') {
        const code = String(row['Mã lớp'] || row['class_code'] || row['Lớp'] || '').trim();
        const name = String(row['Tên lớp'] || row['class_name'] || `Lớp ${code}`).trim();
        const grade = Number(row['Khối'] || row['grade'] || code.charAt(0) || 6);

        if (!code) errors.push('Mã lớp không được để trống');
        if (grade < 6 || grade > 9) errors.push('Khối lớp phải từ 6 đến 9');

        if (errors.length === 0) {
          const classObj: ClassItem = {
            id: `class-${code.toLowerCase()}`,
            class_code: code,
            class_name: name,
            grade,
            default_session: 'MORNING',
            active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          validRows.push(classObj);
        } else {
          invalidRows.push({ row: rowNum, data: row, errors });
        }
      } else if (type === 'SUBJECTS') {
        const code = String(row['Mã môn'] || row['subject_code'] || '').trim().toUpperCase();
        const name = String(row['Tên môn'] || row['subject_name'] || '').trim();
        const dept = String(row['Tổ bộ môn'] || row['department'] || 'Chung').trim();

        if (!code) errors.push('Mã môn không được để trống');
        if (!name) errors.push('Tên môn không được để trống');

        if (errors.length === 0) {
          const subObj: Subject = {
            id: `sub-${code.toLowerCase()}`,
            subject_code: code,
            subject_name: name,
            department: dept,
            allowed_session: 'BOTH',
            preferred_session: 'NONE',
            allow_double_period: false,
            max_periods_per_session: 2,
            requires_room: false,
            color: '#3B82F6',
            active: true,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          validRows.push(subObj);
        } else {
          invalidRows.push({ row: rowNum, data: row, errors });
        }
      } else if (type === 'ASSIGNMENTS') {
        const classCode = String(row['Mã lớp'] || row['class_code'] || '').trim();
        const teacherCode = String(row['Mã GV'] || row['teacher_code'] || '').trim();
        const subCode = String(row['Mã môn'] || row['subject_code'] || '').trim().toUpperCase();
        const periods = Number(row['Số tiết'] || row['periods_per_week'] || 0);

        const foundClass = db.classes.find((c) => c.class_code.toLowerCase() === classCode.toLowerCase());
        const foundTeacher = db.teachers.find((t) => t.teacher_code.toLowerCase() === teacherCode.toLowerCase());
        const foundSub = db.subjects.find((s) => s.subject_code.toLowerCase() === subCode.toLowerCase());

        if (!foundClass) errors.push(`Không tìm thấy lớp có mã "${classCode}"`);
        if (!foundTeacher) errors.push(`Không tìm thấy GV có mã "${teacherCode}"`);
        if (!foundSub) errors.push(`Không tìm thấy môn có mã "${subCode}"`);
        if (periods <= 0) errors.push('Số tiết phải lớn hơn 0');

        if (errors.length === 0 && foundClass && foundTeacher && foundSub) {
          const asgObj: TeachingAssignment = {
            id: `asg-${foundClass.id}-${foundSub.subject_code.toLowerCase()}`,
            class_id: foundClass.id,
            teacher_id: foundTeacher.id,
            subject_id: foundSub.id,
            periods_per_week: periods,
            active: true,
          };
          validRows.push(asgObj);
        } else {
          invalidRows.push({ row: rowNum, data: row, errors });
        }
      }
    });

    return {
      type,
      validRows,
      invalidRows,
      totalCount: rawJson.length,
    };
  }

  public static applyImport(result: ImportPreviewResult, storage: StorageService) {
    if (result.type === 'TEACHERS') {
      result.validRows.forEach((t: Teacher) => storage.saveTeacher(t));
    } else if (result.type === 'CLASSES') {
      result.validRows.forEach((c: ClassItem) => storage.saveClass(c));
    } else if (result.type === 'SUBJECTS') {
      result.validRows.forEach((s: Subject) => storage.saveSubject(s));
    } else if (result.type === 'ASSIGNMENTS') {
      result.validRows.forEach((a: TeachingAssignment) => storage.saveAssignment(a));
    }
  }

  /**
   * Tạo và tải file Excel mẫu thêm Giáo viên chuẩn Bộ GD&ĐT
   */
  public static downloadTeacherTemplate() {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Dữ liệu mẫu Giáo viên
    const teacherData = [
      ['Mã GV', 'Họ và tên', 'Tổ chuyên môn', 'Tiết tối đa/ngày', 'Tiết tối đa/tuần', 'Ghi chú'],
      ['GV01', 'Nguyễn Văn An', 'Toán - Tin', 6, 18, 'Giáo viên Toán'],
      ['GV02', 'Trần Thị Bình', 'Ngữ văn', 6, 18, 'Giáo viên Ngữ văn'],
      ['GV03', 'Lê Hoàng Cường', 'Ngoại ngữ', 6, 16, 'Giáo viên Tiếng Anh'],
      ['GV04', 'Phạm Thị Dung', 'Khoa học tự nhiên', 6, 18, 'Giáo viên KHTN'],
      ['GV05', 'Hoàng Minh Đức', 'Toán - Tin', 6, 15, 'Giáo viên Tin học (Chéo buổi PM_TIN)'],
      ['GV06', 'Vũ Thị Hạnh', 'Giáo dục thể chất', 6, 16, 'Giáo viên GDTC (Chéo buổi SAN_GDTC)'],
      ['GV07', 'Đặng Văn Giang', 'Lịch sử - Địa lí', 6, 16, 'Giáo viên Lịch sử & Địa lí'],
      ['GV08', 'Ngô Thị Mai', 'Nghệ thuật', 5, 14, 'Giáo viên Âm nhạc & Mĩ thuật'],
      ['GV09', 'Bùi Văn Hùng', 'Giáo dục công dân', 5, 14, 'Giáo viên GDCD'],
      ['GV10', 'Dương Thị Lan', 'Công nghệ', 6, 15, 'Giáo viên Công nghệ'],
    ];

    const wsTeachers = XLSX.utils.aoa_to_sheet(teacherData);
    // Set column widths
    wsTeachers['!cols'] = [
      { wch: 12 }, // Mã GV
      { wch: 25 }, // Họ và tên
      { wch: 22 }, // Tổ chuyên môn
      { wch: 18 }, // Tiết tối đa/ngày
      { wch: 18 }, // Tiết tối đa/tuần
      { wch: 35 }, // Ghi chú
    ];
    XLSX.utils.book_append_sheet(wb, wsTeachers, 'Danh_Sach_Giao_Vien');

    // Sheet 2: Hướng dẫn
    const instructions = [
      ['HƯỚNG DẪN NHẬP DỮ LIỆU GIÁO VIÊN VÀO HỆ THỐNG XẾP THỜI KHÓA BIỂU'],
      [''],
      ['1. Cột "Mã GV" (Bắt buộc): Mã giáo viên định danh duy nhất (VD: GV01, GV02, TOAN01, TIN01...).'],
      ['2. Cột "Họ và tên" (Bắt buộc): Họ và tên đầy đủ của giáo viên (VD: Nguyễn Văn An).'],
      ['3. Cột "Tổ chuyên môn": Toán - Tin, Ngữ văn, Ngoại ngữ, Khoa học tự nhiên, Lịch sử - Địa lí, GDTC - Nghệ thuật...'],
      ['4. Cột "Tiết tối đa/ngày": Số tiết dạy tối đa cho phép trong 1 ngày (Mặc định: 6 tiết).'],
      ['5. Cột "Tiết tối đa/tuần": Định mức số tiết dạy tối đa trong 1 tuần (Mặc định: 18 - 20 tiết).'],
      ['6. Lưu ý quan trọng:'],
      ['   - Giữ nguyên tiêu đề dòng 1 của Sheet "Danh_Sach_Giao_Vien".'],
      ['   - Bạn có thể xóa các dòng mẫu và nhập danh sách giáo viên thực tế của trường mình.'],
      ['   - Sau khi điền xong, lưu file và bấm "Import Excel" trong mục Quản lý giáo viên.'],
    ];
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    wsInstructions['!cols'] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInstructions, 'Huong_Dan_Nhap_Lieu');

    XLSX.writeFile(wb, 'Mau_Nhap_Giao_Vien_TKB.xlsx');
  }

  /**
   * Tạo và tải file Excel mẫu thêm Lớp học chuẩn THCS (Khối 6-9)
   */
  public static downloadClassTemplate() {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Dữ liệu mẫu Lớp học
    const classData = [
      ['Mã lớp', 'Tên lớp', 'Khối', 'Sĩ số', 'Ghi chú'],
      ['6A1', 'Lớp 6A1', 6, 42, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['6A2', 'Lớp 6A2', 6, 40, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['7A1', 'Lớp 7A1', 7, 43, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['7A2', 'Lớp 7A2', 7, 41, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['8A1', 'Lớp 8A1', 8, 39, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['8A2', 'Lớp 8A2', 8, 38, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['9A1', 'Lớp 9A1', 9, 44, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
      ['9A2', 'Lớp 9A2', 9, 42, 'Học sáng chính khóa, chiều chéo buổi Tin/GDTC'],
    ];

    const wsClasses = XLSX.utils.aoa_to_sheet(classData);
    wsClasses['!cols'] = [
      { wch: 12 }, // Mã lớp
      { wch: 18 }, // Tên lớp
      { wch: 10 }, // Khối
      { wch: 12 }, // Sĩ số
      { wch: 45 }, // Ghi chú
    ];
    XLSX.utils.book_append_sheet(wb, wsClasses, 'Danh_Sach_Lop_Hoc');

    // Sheet 2: Hướng dẫn
    const instructions = [
      ['HƯỚNG DẪN NHẬP DỮ LIỆU LỚP HỌC VÀO HỆ THỐNG XẾP THỜI KHÓA BIỂU'],
      [''],
      ['1. Cột "Mã lớp" (Bắt buộc): Mã lớp định danh duy nhất (VD: 6A1, 6A2, 7A1, 8A1, 9A1...).'],
      ['2. Cột "Tên lớp" (Bắt buộc): Tên hiển thị của lớp (VD: Lớp 6A1, Lớp 7A2).'],
      ['3. Cột "Khối" (Bắt buộc): Số nguyên từ 6 đến 9 (6, 7, 8, hoặc 9).'],
      ['4. Cột "Sĩ số": Số lượng học sinh trong lớp (Mặc định: 40 - 45).'],
      ['5. Lưu ý quan trọng:'],
      ['   - Giữ nguyên tiêu đề dòng 1 của Sheet "Danh_Sach_Lop_Hoc".'],
      ['   - Sau khi nhập xong, lưu file và bấm "Import Excel" trong mục Quản lý lớp học.'],
      ['   - Hệ thống sẽ tự động liên kết phân công và định mức phân phối chương trình GDPT 2018.'],
    ];
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    wsInstructions['!cols'] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInstructions, 'Huong_Dan_Nhap_Lieu');

    XLSX.writeFile(wb, 'Mau_Nhap_Lop_Hoc_TKB.xlsx');
  }

  /**
   * Tạo và tải file Excel mẫu thêm Môn học chuẩn Bộ GD&ĐT
   */
  public static downloadSubjectTemplate() {
    const wb = XLSX.utils.book_new();

    // Sheet 1: Dữ liệu mẫu Môn học
    const subjectData = [
      ['Mã môn', 'Tên môn', 'Tổ bộ môn', 'Buổi học (MORNING/AFTERNOON/BOTH)', 'Ghi chú'],
      ['TOAN', 'Toán học', 'Toán - Tin', 'MORNING', 'Môn văn hóa chính khóa sáng'],
      ['VAN', 'Ngữ văn', 'Ngữ văn', 'MORNING', 'Môn văn hóa chính khóa sáng'],
      ['ANH', 'Tiếng Anh', 'Ngoại ngữ', 'MORNING', 'Môn văn hóa chính khóa sáng'],
      ['KHTN', 'Khoa học tự nhiên', 'Khoa học tự nhiên', 'MORNING', 'Lý, Hóa, Sinh'],
      ['LSDL', 'Lịch sử & Địa lí', 'Lịch sử - Địa lí', 'MORNING', 'Sử, Địa'],
      ['GDCD', 'Giáo dục công dân', 'Giáo dục công dân', 'MORNING', 'Môn học chính khóa'],
      ['TIN', 'Tin học', 'Toán - Tin', 'AFTERNOON', 'Học tại phòng máy tính PM_TIN'],
      ['GDTC', 'Giáo dục thể chất', 'Giáo dục thể chất', 'AFTERNOON', 'Học tại sân thể dục'],
      ['HDTN', 'Hoạt động trải nghiệm', 'Toán - Tin', 'AFTERNOON', 'Hoạt động hướng nghiệp'],
      ['CN', 'Công nghệ', 'Khoa học tự nhiên', 'BOTH', 'Linh hoạt sáng hoặc chiều'],
      ['AN', 'Âm nhạc', 'Nghệ thuật', 'BOTH', 'Nghệ thuật'],
      ['MT', 'Mĩ thuật', 'Nghệ thuật', 'BOTH', 'Nghệ thuật'],
    ];

    const wsSubjects = XLSX.utils.aoa_to_sheet(subjectData);
    wsSubjects['!cols'] = [
      { wch: 12 },
      { wch: 25 },
      { wch: 22 },
      { wch: 30 },
      { wch: 35 },
    ];
    XLSX.utils.book_append_sheet(wb, wsSubjects, 'Danh_Sach_Mon_Hoc');

    // Sheet 2: Hướng dẫn
    const instructions = [
      ['HƯỚNG DẪN NHẬP DỮ LIỆU MÔN HỌC VÀO HỆ THỐNG XẾP THỜI KHÓA BIỂU'],
      [''],
      ['1. Cột "Mã môn" (Bắt buộc): Mã định danh môn (VD: TOAN, VAN, ANH, TIN, GDTC...).'],
      ['2. Cột "Tên môn" (Bắt buộc): Tên đầy đủ của môn học (VD: Toán học, Tin học...).'],
      ['3. Cột "Tổ bộ môn": Tổ chuyên môn quản lý (Toán - Tin, Ngữ văn, Ngoại ngữ...).'],
      ['4. Cột "Buổi học": MORNING (Sáng), AFTERNOON (Chiều/Chéo buổi), BOTH (Cả hai buổi).'],
      ['5. Lưu ý: Không đổi tên cột ở dòng 1 của Sheet Danh_Sach_Mon_Hoc.'],
    ];
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    wsInstructions['!cols'] = [{ wch: 80 }];
    XLSX.utils.book_append_sheet(wb, wsInstructions, 'Huong_Dan_Nhap_Lieu');

    XLSX.writeFile(wb, 'Mau_Nhap_Mon_Hoc_TKB.xlsx');
  }

  /**
   * Tạo và tải file Excel Mẫu Phân Công Chuyên Môn (PCCM) chuẩn Bộ GD&ĐT
   * Kèm theo các sheet tra cứu mã lớp, mã giáo viên, mã môn học và số tiết chuẩn PPCT
   */
  public static downloadAssignmentTemplate(storage?: StorageService) {
    const wb = XLSX.utils.book_new();
    const db = storage ? storage.getDB() : null;

    const classes = db?.classes || [
      { id: 'c1', class_code: '6A1', class_name: 'Lớp 6A1', grade: 6 },
      { id: 'c2', class_code: '7A1', class_name: 'Lớp 7A1', grade: 7 },
      { id: 'c3', class_code: '8A1', class_name: 'Lớp 8A1', grade: 8 },
      { id: 'c4', class_code: '9A1', class_name: 'Lớp 9A1', grade: 9 },
    ];

    const teachers = db?.teachers || [
      { id: 't1', teacher_code: 'GV01', full_name: 'Nguyễn Văn Toán', department: 'Toán - Tin' },
      { id: 't2', teacher_code: 'GV02', full_name: 'Trần Thị Văn', department: 'Ngữ văn' },
      { id: 't3', teacher_code: 'GV03', full_name: 'Lê Hoàng Anh', department: 'Ngoại ngữ' },
      { id: 't4', teacher_code: 'GV04', full_name: 'Phạm Khoa Học', department: 'Khoa học tự nhiên' },
      { id: 't5', teacher_code: 'GV05', full_name: 'Vũ Thị Sử Địa', department: 'Lịch sử - Địa lí' },
      { id: 't6', teacher_code: 'GV06', full_name: 'Đặng Tin Học', department: 'Toán - Tin' },
    ];

    const subjects = db?.subjects || [
      { id: 's1', subject_code: 'TOAN', subject_name: 'Toán học', default_periods_per_week: 4, allowed_session: 'MORNING' },
      { id: 's2', subject_code: 'VAN', subject_name: 'Ngữ văn', default_periods_per_week: 4, allowed_session: 'MORNING' },
      { id: 's3', subject_code: 'ANH', subject_name: 'Tiếng Anh', default_periods_per_week: 3, allowed_session: 'MORNING' },
      { id: 's4', subject_code: 'KHTN', subject_name: 'Khoa học tự nhiên', default_periods_per_week: 4, allowed_session: 'MORNING' },
      { id: 's5', subject_code: 'LSDL', subject_name: 'Lịch sử & Địa lí', default_periods_per_week: 3, allowed_session: 'MORNING' },
      { id: 's6', subject_code: 'TIN', subject_name: 'Tin học', default_periods_per_week: 2, allowed_session: 'AFTERNOON' },
    ];

    // Ma trận xếp theo thứ/tiết, mỗi cột là một lớp. Ô nhập theo dạng MÃ_MÔN/MÃ_GV.
    const matrixRows: any[][] = [['Thứ', 'Tiết', ...classes.map((c) => c.class_code)]];
    ['Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6'].forEach((day) => {
      for (let period = 1; period <= 9; period += 1) {
        matrixRows.push([day, period, ...classes.map(() => '')]);
      }
    });
    const wsMatrix = XLSX.utils.aoa_to_sheet(matrixRows);
    wsMatrix['!cols'] = [{ wch: 14 }, { wch: 8 }, ...classes.map(() => ({ wch: 16 }))];
    wsMatrix['!freeze'] = { xSplit: 2, ySplit: 1 };
    XLSX.utils.book_append_sheet(wb, wsMatrix, 'Bo_Tri_Lop');

    // Sheet 2: Danh mục mã Lớp học để tra cứu
    const classRows: any[][] = [['Mã lớp', 'Tên lớp', 'Khối', 'Sĩ số']];
    classes.forEach((c) => {
      classRows.push([c.class_code, c.class_name, `Khối ${c.grade}`, (c as any).student_count || 40]);
    });
    const wsClasses = XLSX.utils.aoa_to_sheet(classRows);
    wsClasses['!cols'] = [{ wch: 12 }, { wch: 18 }, { wch: 12 }, { wch: 10 }];
    XLSX.utils.book_append_sheet(wb, wsClasses, 'Danh_Muc_Lop_Hoc');

    // Sheet 3: Danh mục mã Giáo viên để tra cứu
    const teacherRows: any[][] = [['Mã GV', 'Họ và tên', 'Tổ chuyên môn', 'Định mức tuần']];
    teachers.forEach((t) => {
      teacherRows.push([t.teacher_code, t.full_name, t.department, `${(t as any).max_periods_per_week || 20} tiết`]);
    });
    const wsTeachers = XLSX.utils.aoa_to_sheet(teacherRows);
    wsTeachers['!cols'] = [{ wch: 12 }, { wch: 25 }, { wch: 22 }, { wch: 15 }];
    XLSX.utils.book_append_sheet(wb, wsTeachers, 'Danh_Muc_Giao_Vien');

    // Sheet 4: Danh mục Môn học & Số tiết chuẩn PPCT
    const subjectRows: any[][] = [['Mã môn', 'Tên môn học', 'Tổ bộ môn', 'Tiết K6', 'Tiết K7', 'Tiết K8', 'Tiết K9', 'Buổi học']];
    subjects.forEach((s) => {
      const p = (s as any).periods_per_grade || {};
      const def = s.default_periods_per_week || 2;
      subjectRows.push([
        s.subject_code,
        s.subject_name,
        (s as any).department || '',
        p[6] ?? def,
        p[7] ?? def,
        p[8] ?? def,
        p[9] ?? def,
        s.allowed_session === 'MORNING' ? 'Sáng' : s.allowed_session === 'AFTERNOON' ? 'Chiều' : 'Cả hai',
      ]);
    });
    const wsSubjects = XLSX.utils.aoa_to_sheet(subjectRows);
    wsSubjects['!cols'] = [{ wch: 12 }, { wch: 24 }, { wch: 22 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 12 }];
    XLSX.utils.book_append_sheet(wb, wsSubjects, 'Danh_Muc_Mon_Hoc_PPCT');

    // Sheet 5: PCCM dạng từng dòng, tương thích với luồng import truyền thống.
    const assignmentRows: any[][] = [
      ['Mã lớp', 'Mã GV', 'Mã môn', 'Số tiết'],
      ['', '', '', ''],
    ];
    const wsAssignments = XLSX.utils.aoa_to_sheet(assignmentRows);
    wsAssignments['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 16 }, { wch: 12 }];
    wsAssignments['!freeze'] = { xSplit: 0, ySplit: 1 };
    XLSX.utils.book_append_sheet(wb, wsAssignments, 'Phan_Cong_Chuyen_Mon');

    // Sheet 6: Hướng dẫn nhập liệu
    const instructions = [
      ['HƯỚNG DẪN NHẬP DỮ LIỆU PHÂN CÔNG CHUYÊN MÔN (PCCM)'],
      [''],
      ['Có thể nhập theo MỘT trong hai cách dưới đây rồi import file. Nếu cả hai sheet đều có dữ liệu, hệ thống ưu tiên sheet "Bo_Tri_Lop".'],
      ['CÁCH 1 — MA TRẬN (sheet "Bo_Tri_Lop"): Hàng là thứ/tiết, cột là mã lớp. Nhập mỗi ô theo dạng MÃ_MÔN/MÃ_GV (VD: TOAN/GV01); mỗi ô tính là 1 tiết/tuần. Hệ thống cộng số ô theo lớp-môn-giáo viên.'],
      ['Giữ nguyên hai cột đầu "Thứ", "Tiết"; thay mã lớp trên hàng tiêu đề bằng mã lớp có trong hệ thống.'],
      ['CÁCH 2 — TỪNG DÒNG (sheet "Phan_Cong_Chuyen_Mon"): Mỗi dòng gồm Mã lớp, Mã GV, Mã môn, Số tiết. Ví dụ: 6A1 | GV01 | TOAN | 4.'],
      ['Mã lớp, mã giáo viên và mã môn phải tồn tại trong hệ thống; xem các sheet danh mục để tra cứu. Số tiết phải là số lớn hơn 0.'],
      ['Không sửa tên sheet hoặc tên cột. Lưu file và chọn Import Excel tại mục Phân công chuyên môn.'],
    ];
    const wsInstructions = XLSX.utils.aoa_to_sheet(instructions);
    wsInstructions['!cols'] = [{ wch: 85 }];
    XLSX.utils.book_append_sheet(wb, wsInstructions, 'Huong_Dan_Nhap_Lieu');

    XLSX.writeFile(wb, 'Mau_Phan_Cong_Chuyen_Mon_Ma_Tran_TKB.xlsx');
  }

  /**
   * Tải template theo loại
   */
  public static downloadTemplateByType(type: ImportPreviewResult['type'], storage?: StorageService) {
    if (type === 'TEACHERS') {
      this.downloadTeacherTemplate();
    } else if (type === 'CLASSES') {
      this.downloadClassTemplate();
    } else if (type === 'SUBJECTS') {
      this.downloadSubjectTemplate();
    } else if (type === 'ASSIGNMENTS') {
      this.downloadAssignmentTemplate(storage);
    } else {
      // General fallback
      this.downloadTeacherTemplate();
    }
  }
}
