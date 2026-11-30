# HỆ THỐNG QUẢN LÝ VÀ XẾP THỜI KHÓA BIỂU TRƯỜNG THCS

Ứng dụng web quản lý dữ liệu trường THCS và hỗ trợ tạo, chỉnh sửa, kiểm tra thời khóa biểu. Các quy tắc GDPT và quy tắc riêng của trường cần được cấu hình, đối chiếu và xác nhận trên kết quả thực tế.

---

## 1. TÍNH NĂNG CHÍNH

- **Tự động xếp TKB**:
  - Luồng xếp tự động chính dùng Python OR-Tools CP-SAT: tìm khung buổi sáng trước, sau đó tối ưu cả tuần; pha tối ưu được phép đổi lại các tiết sáng.
  - Ràng buộc cứng được mô hình hóa để giữ đủ phân công, không trùng lớp/giáo viên, theo buổi, lịch nghỉ và các tiết cố định được hỗ trợ. Phòng đúng loại vẫn được chọn cho môn yêu cầu, nhưng công suất và lịch dùng chung phòng không giới hạn việc xếp. Nếu không có lịch đủ tiết, hệ thống chạy chẩn đoán gần đủ và nêu tiết thiếu cùng gợi ý.
  - Kết quả `OPTIMAL` nghĩa là tối ưu theo mục tiêu mềm đã cấu hình; `FEASIBLE` nghĩa là lịch hợp lệ nhưng chưa chứng minh tối ưu. Nếu đầu vào mâu thuẫn, không thể cam kết lịch đủ 100%.
  - Có một GeneticEngine riêng dùng thuật toán di truyền.
  - Engine xét các quy tắc buổi học, lịch nghỉ, tiết khóa/cố định, phòng, tuần chẵn/lẻ và một số mục tiêu sư phạm; có thể trả về tiết chưa xếp hoặc xung đột để người dùng xem xét.
- **Hỗ trợ một số đặc thù thời khóa biểu THCS**:
  - Có kiểu tuần chẵn/lẻ, tiết đôi và các quy tắc môn học chuyên biệt trong luồng xếp lịch.
  - Có cấu hình phòng, buổi học, tiết cố định và tiết khóa.
  - Phạm vi áp dụng tùy dữ liệu và luồng engine; xem `SCHEDULING_RULES.md` để biết đây là đặc tả, không phải cam kết mọi ràng buộc đã được thực thi.
- **Chỉnh sửa và kiểm tra thời khóa biểu**:
  - Di chuyển tiết trong giao diện và kiểm tra một số quy tắc trước khi áp dụng.
  - Có trang phát hiện xung đột. Bộ kiểm tra bao phủ một phần quy tắc và có ngoại lệ cho một số không gian dùng chung.
- **Xếp lại một phần (Partial Rescheduling)**:
  - Có thể chọn khối, lớp hoặc giáo viên; giữ các tiết đã khóa/cố định và các tiết ngoài phạm vi xếp lại.
- **Quản lý phiên bản TKB**:
  - Lưu phiên bản, so sánh điểm số chất lượng, khôi phục và nhân bản.
- **Bộ kiểm tra trong giao diện**:
  - Có các tình huống kiểm tra quy tắc xếp lịch. Bộ này gọi `resetToDefault()` trước khi chạy, nên chỉ sử dụng trong môi trường dữ liệu thử nghiệm.
- **Import / Export**:
  - Xuất các dạng thời khóa biểu Excel theo chức năng xuất được chọn (toàn trường, giáo viên, môn học/phòng hoặc theo lớp/giáo viên).
  - Import danh sách Giáo viên, Lớp học, Môn học, Phân công chuyên môn từ Excel kèm Preview và kiểm tra lỗi.

---

## 2. HƯỚNG DẪN CÀI ĐẶT & CHẠY LOCAL

### Yêu cầu môi trường
- Node.js tương thích với phiên bản Vite trong `package.json`.
- npm, yarn hoặc Bun.
- Python 3.10+ (dịch vụ CP-SAT riêng).

### Cài đặt dependencies
```bash
npm install
```

### Chạy môi trường Development
Cài OR-Tools vào môi trường Python riêng của dự án một lần:

```bash
npm run solver:install
```

Lệnh phát triển bên dưới tự khởi chạy giao diện Vite và dịch vụ CP-SAT cùng lúc:

```bash
npm run dev
```
Truy cập tại: `http://localhost:3000`

Giữ cửa sổ terminal chạy `npm run dev` mở trong khi dùng ứng dụng. Nếu cần chỉ chạy giao diện để phát triển, dùng `npm run dev:web`; chức năng xếp CP-SAT cần dịch vụ Python đang chạy ở cổng 8010.

### Build Production
```bash
npm run build
```

### Deploy giao diện lên GitHub Pages
Workflow `.github/workflows/deploy-pages.yml` tự build và deploy giao diện khi có commit mới lên nhánh `main`.

1. Trên GitHub, mở **Settings → Pages** của repository và đặt **Source** thành **GitHub Actions**.
2. Mở tab **Actions**, chờ workflow **Deploy to GitHub Pages** chạy xong.
3. Website sẽ có tại `https://dellxpsdang.github.io/TKB-TM/`.

GitHub Pages chỉ host giao diện tĩnh. Đăng nhập Google cần thêm `dellxpsdang.github.io` vào danh sách **Authorized domains** trong Firebase Authentication. Chức năng tự xếp CP-SAT cần dịch vụ Python được host riêng; proxy `/solver` trong Vite chỉ dùng khi phát triển local.

---

## 3. CÁC TÀI LIỆU THIẾT KẾ KÈM THEO
- `ARCHITECTURE.md`: Kiến trúc đang có và các giới hạn đã biết.
- `DATABASE_DESIGN.md`: Schema quan hệ đề xuất; chưa được ứng dụng khởi tạo.
- `SCHEDULING_RULES.md`: Đặc tả ràng buộc và bảng đối chiếu hiện trạng engine.
- `security_spec.md`: Yêu cầu bảo mật/checklist thiết kế; chưa phải báo cáo kiểm thử bảo mật.

> **Hiện trạng triển khai:** Firestore là nguồn dữ liệu chính; ứng dụng tải và lưu dữ liệu sau khi đăng nhập Google. Lần kết nối đầu có thể migration dữ liệu từ `localStorage` cũ. Dữ liệu hiện còn đóng gói trong một document; ERD mô tả schema quan hệ tương lai, chưa được áp dụng. Xem `ARCHITECTURE.md`.

### Tài khoản cục bộ
- Tài khoản **Admin** có quyền quản lý và chỉnh sửa; tài khoản **Xem/In** chỉ xem, xuất và in thời khóa biểu.
- Mật khẩu khởi tạo cho cả hai tài khoản là `123456`. Đăng nhập rồi chọn biểu tượng chìa khóa để đổi mật khẩu.
- Tài khoản Admin/Xem-In gắn với UID Google và mật khẩu được lưu dạng hash trong Firestore. Role hiện chưa được Firestore Rules kiểm tra phía server; xem `ARCHITECTURE.md` và `security_spec.md`.
- Admin có thể tải bản sao lưu JSON và khôi phục dữ liệu từ file trong mục **Sao lưu**.
