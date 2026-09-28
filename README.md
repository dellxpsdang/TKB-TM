# HỆ THỐNG QUẢN LÝ VÀ XẾP THỜI KHÓA BIỂU TRƯỜNG THCS

Ứng dụng web chuyên sâu quản lý và tự động xếp thời khóa biểu trường THCS theo chuẩn chương trình GDPT 2018 của Bộ Giáo dục & Đào tạo.

---

## 1. TÍNH NĂNG CHÍNH

- **Tự động xếp TKB thông minh (Constraint Satisfaction Problem - CSP)**:
  - Backtracking có định hướng (MRV + LCV + Forward Checking + Arc Consistency).
  - Tối ưu hóa đa mục tiêu (Objective Function Soft Constraints): Giảm tối đa số ngày học cả ngày, gom môn chiều (Tin học, GDTC, HĐTN), giảm tiết trống giáo viên.
  - Hạn mức tiết chiều tối thiểu (`minimum_afternoon_periods`).
- **Xử lý trọn vẹn đặc thù THCS**:
  - Tuần Chẵn / Lẻ (ODD/EVEN): Môn 1 tiết/tuần dạy 2 tiết liên tiếp vào tuần Chẵn (ví dụ Tin học tại phòng máy).
  - Tiết đôi liên tiếp (Toán, Văn, KHTN $\ge 4$ tiết/tuần).
  - Phòng bộ môn chuyên dụng (Phòng máy PM01/PM02, Sân GDTC, Lab KHTN) với kiểm tra chống trùng 3 chiều (Teacher - Class - Room).
  - Tiết cố định & Khóa cứng (Chào cờ T2 Tiết 1, Sinh hoạt lớp T6 Tiết 5, hoặc khóa chủ động).
- **Chỉnh sửa kéo thả trực quan & Kiểm tra xung đột thời gian thực**:
  - Di chuyển tiết học bằng kéo thả.
  - Báo lỗi chi tiết nguyên nhân nếu vi phạm ràng buộc cứng (Trùng GV, Trùng phòng, Trùng lớp, GV nghỉ, sai buổi quy định).
- **Xếp lại một phần (Partial Rescheduling)**:
  - Cho phép xếp lại riêng Khối, riêng Lớp hoặc riêng Giáo viên mà vẫn bảo toàn 100% các tiết đã khóa.
- **Quản lý phiên bản TKB**:
  - Lưu phiên bản, so sánh điểm số chất lượng, khôi phục và nhân bản.
- **Bộ 12 Test Cases tự động**:
  - Kiểm thử toàn diện 12 ràng buộc cốt lõi theo đúng yêu cầu đề bài.
- **Import / Export**:
  - Xuất Excel 4 Sheet (Toàn trường, Giáo viên, Môn học, Phòng học).
  - Import danh sách Giáo viên, Lớp học, Môn học, Phân công chuyên môn từ Excel kèm Preview và kiểm tra lỗi.

---

## 2. HƯỚNG DẪN CÀI ĐẶT & CHẠY LOCAL

### Yêu cầu môi trường
- Node.js >= 18.0.0
- npm hoặc yarn

### Cài đặt dependencies
```bash
npm install
```

### Chạy môi trường Development
```bash
npm run dev
```
Truy cập tại: `http://localhost:3000`

### Build Production
```bash
npm run build
```

---

## 3. CÁC TÀI LIỆU THIẾT KẾ KÈM THEO
- `ARCHITECTURE.md`: Kiến trúc phân tầng và nguyên lý hoạt động của hệ thống.
- `DATABASE_DESIGN.md`: Sơ đồ ERD, danh sách bảng, khóa chính, khóa ngoại và indexes.
- `SCHEDULING_RULES.md`: 14 Ràng buộc cứng (Hard Constraints) & 9 Ràng buộc mềm (Soft Constraints).
