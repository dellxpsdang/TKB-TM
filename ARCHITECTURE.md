# Kiến trúc hiện tại

> **Phạm vi:** Tài liệu này mô tả mã nguồn hiện có. Firestore là cơ sở dữ liệu vận hành; PostgreSQL, REST API riêng, RBAC theo role phía máy chủ, CP-SAT và Web Worker chưa được triển khai.

## 1. Tổng quan

Ứng dụng là SPA viết bằng React 19 và TypeScript, build bằng Vite. `src/App.tsx` điều phối giao diện, khởi tạo dịch vụ lưu trữ và engine xếp lịch, đồng thời kết nối các màn hình nghiệp vụ.

```text
+--------------------------+
| React UI (src/components)|
+------------+-------------+
             |
+------------v-------------+
| SchedulingEngine         |
| DiagnosticService        |
| Excel import/export      |
+------------+-------------+
             |
+------------v-------------+
| StorageService           |
| in-memory cache          |
+--------------------------+
             |
+------------v-------------+
| Firebase Auth + Firestore|
| primary database         |
+--------------------------+
```

## 2. Các module

- `src/components/`: màn hình quản lý dữ liệu, xem và sửa thời khóa biểu, chẩn đoán, phiên bản và nhập/xuất.
- `src/engine/SchedulingEngine.ts`: tạo lesson units, thử nhiều lượt xếp lịch theo heuristic, kiểm tra xung đột và tính chỉ số.
- `src/engine/GeneticEngine.ts`: engine thuật toán di truyền riêng, có fitness, lai ghép và đột biến.
- `src/engine/DiagnosticService.ts`: kiểm tra dữ liệu trước khi xếp lịch.
- `src/engine/ExcelImportService.ts` và `ExportService.ts`: nhập/xuất Excel.
- `src/db/storage.ts`: CRUD, cache bộ nhớ trong, phiên bản lịch và hàng đợi ghi Firestore.
- `src/firebase/`: đăng nhập Google và đọc/ghi database chính cùng các bản sao JSON trong Firestore.
- `src/types/`: kiểu dữ liệu dùng chung.

## 3. Lưu trữ và bảo mật

Dữ liệu vận hành hiện lấy từ Firestore document `databases/default_school_db`; ứng dụng chỉ giữ bản sao trong bộ nhớ trong lúc chạy. Khi có document, Firestore là nguồn dữ liệu chính. Lần đầu kết nối, ứng dụng nhập dữ liệu `localStorage` cũ (nếu có) lên Firestore rồi xóa bản dữ liệu local sau khi lưu thành công.

Ứng dụng có hai vai trò Admin và Xem/In theo từng tài khoản Google. Lần đăng nhập đầu tạo cả hai với mật khẩu `123456`; mỗi tài khoản có thể đổi mật khẩu. Mật khẩu được băm PBKDF2 và lưu trong hồ sơ Firestore của UID hiện tại. Admin được sửa dữ liệu, xếp lịch, nhập dữ liệu và sao lưu/khôi phục; Xem/In chỉ xem, chẩn đoán, xuất và in. JSON sao lưu không chứa thông tin xác thực.

Firestore được truy cập bằng Firebase Authentication (Google); Firestore Rules giới hạn document theo UID chủ sở hữu. Phân vai Admin/Xem-In vẫn là chốt quyền client trong `StorageService`, chưa được Rules xác thực theo vai trò. Người kiểm soát trình duyệt có thể sửa mã client hoặc trạng thái role.

## 4. Engine xếp lịch

Luồng chính `SchedulingEngine.generateTimetable()` tạo đơn vị bài học, giữ các tiết khóa/cố định và các tiết ngoài phạm vi khi xếp lại một phần, thử nhiều lượt heuristic rồi chọn kết quả theo kiểm tra/chấm điểm. Engine kiểm tra xung đột lớp, giáo viên, phòng, buổi được phép, lịch nghỉ và một số quy tắc riêng của trường. Giới hạn tải giáo viên và buổi lớp bị đóng được xét trong bước đặt lịch.

`GeneticEngine` là một triển khai riêng dùng thuật toán di truyền. Không có CP-SAT, CSP backtracking MRV/LCV, AC-3, Express API, PostgreSQL hay worker trong mã hiện tại. Kết quả được lưu thành phiên bản ngay cả khi còn tiết chưa xếp hoặc còn xung đột; trường `success` và phần chẩn đoán cần được xem trước khi sử dụng.

## 5. Giới hạn đã biết

- Từng lần lưu đang ghi toàn bộ dữ liệu trường thành JSON trong một Firestore document. Firestore giới hạn kích thước document; ứng dụng chặn payload gần 900 KB. Khi dữ liệu tăng, cần chuẩn hóa thành các document/collection riêng.
- Mật khẩu Admin/Xem-In nằm trong hồ sơ Firestore theo UID Google; role vẫn do client kiểm tra và chưa được Rules xác thực phía server.
- Chưa có phục hồi mật khẩu Admin/Xem-In hay phân quyền cloud theo vai trò.
- Kết quả xếp lịch có thể chưa hoàn tất; cần xem các tiết chưa xếp và xung đột thay vì giả định lịch luôn tối ưu.
- Bộ kiểm thử giao diện hiện gọi `resetToDefault()`. Không chạy bộ này trên profile có dữ liệu cần giữ.
