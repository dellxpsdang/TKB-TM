# QUY TẮC RÀNG BUỘC VÀ THUẬT TOÁN XẾP THỜI KHÓA BIỂU (SCHEDULING RULES)

> **Lưu ý hiện trạng:** Danh sách dưới đây là đặc tả mong muốn. Mã hiện thực một phần các quy tắc trong `SchedulingEngine` và có một engine di truyền riêng; không có solver CP-SAT, MRV/LCV, AC-3 hay đảm bảo tối ưu toàn cục. Không coi danh sách này là bằng chứng tất cả quy tắc đã được bảo đảm. Hãy kiểm tra kết quả, tiết chưa xếp và xung đột trước khi áp dụng.

## Đối chiếu với luồng xếp lịch hiện tại

| Quy tắc | Hiện trạng trong mã |
| :--- | :--- |
| Trùng giáo viên/lớp | Luồng xếp chính loại vị trí xung đột; bộ phát hiện xung đột kiểm tra lại. Công suất và việc nhiều lớp dùng cùng phòng cùng lúc không phải ràng buộc xếp lịch. |
| Giáo viên nghỉ, lớp không học buổi đó | Được xét khi đặt lịch; lớp không khả dụng cũng bị báo trong kiểm tra lịch và bị chặn khi di chuyển tiết. |
| Định mức giáo viên ngày/tuần | Được xét khi đặt lịch trong `SchedulingEngine`; bộ kiểm tra lịch và thao tác di chuyển cũng phát hiện/chặn vượt tải. |
| Giới hạn số tiết/buổi của môn | Được xét khi đặt lịch, khi kiểm tra toàn lịch và khi di chuyển tiết; Tin học/GDTC có giới hạn đặc thù tối thiểu 2, HĐTN tối thiểu 3 theo cách engine tạo tiết nhóm. |
| Tuần chẵn/lẻ | Xung đột giữa ODD và EVEN được xem là không chồng lịch; `EVERY` chồng với cả hai. Mã môn/định mức tiết không còn tự tạo ngoại lệ xung đột. |
| Tin học & GDTC | Tin học học 2 tiết liền theo chu kỳ tuần của khối; GDTC học 2 tiết `EVERY`. Khi ghép buổi chiều, Tin học xếp trước ở tiết 1-2 và GDTC ở tiết 3-4; tuần nghỉ Tin học vẫn giữ nguyên GDTC tiết 3-4. |
| Số tiết phân công | Engine tạo đủ lesson units theo định mức; phần chưa xếp được trả về trong kết quả. `success` chỉ đúng khi không còn tiết chưa xếp và không có xung đột. |
| Tiết đôi, tiết cố định, định mức ngày theo khối | Luồng tạo lịch nhóm các tiết đôi, giữ tiết khóa/cố định và kiểm tra đủ 5 tiết/ngày cho khối 8; khối 6, 7, 9 đủ 5 tiết thứ Hai, Ba, Năm và 4 tiết thứ Tư, Sáu. |
| Ràng buộc mềm và tối ưu toàn cục | Không được bảo đảm tối ưu toàn cục; kết quả được chọn qua số lượt heuristic cấu hình. |

Các mục trong đặc tả chưa được thể hiện đầy đủ bằng kiểm tra mã gồm: buổi làm việc riêng của giáo viên như một thuộc tính độc lập, chu kỳ `CUSTOM`, kiểm tra số tiết đúng định mức như một lỗi xung đột (thay vì danh sách tiết chưa xếp), và việc giữ cặp tiết đôi khi người dùng sửa từng tiết. Những mục này cần xác nhận theo nghiệp vụ trước khi bổ sung.

Phần kiểm tra tĩnh và kéo thả vẫn cần được xác nhận bằng bộ kiểm thử cô lập trước khi xem là đạt yêu cầu phát hành.

## 1. RÀNG BUỘC CỨNG MỤC TIÊU (ĐẶC TẢ)
1. **Không trùng giáo viên (Teacher Non-Overlap)**: Tại bất kỳ thời điểm nào $(week\_pattern, day, session, period)$, một giáo viên chỉ có thể dạy tối đa 1 lớp.
2. **Không trùng lớp (Class Non-Overlap)**: Tại bất kỳ thời điểm nào, một lớp chỉ có thể học tối đa 1 môn/tiết (trừ khi là hoạt động ghép được định nghĩa trước).
3. **Phòng học không giới hạn công suất lịch (Room Capacity)**: Nhiều lớp có thể được phân vào cùng một phòng tại cùng thời điểm. Môn yêu cầu phòng vẫn cần chọn phòng đúng loại, nhưng lịch không bị chặn hoặc đánh lỗi vì phòng được dùng đồng thời.
4. **Không xếp vào thời gian giáo viên nghỉ (Teacher Availability)**: Nếu giáo viên đăng ký `UNAVAILABLE` hoặc `OFF` tại $(day, session)$, không được xếp bất kỳ tiết nào cho giáo viên đó trong buổi đó.
5. **Không xếp giáo viên ngoài buổi cho phép**: Tuân thủ buổi làm việc của giáo viên bán cơ hữu hoặc thỉnh giảng.
6. **Không xếp lớp ngoài thời gian cho phép (Class Availability)**: Nếu lớp không mở buổi chiều vào thứ X (ví dụ thứ 6 chiều không học), không được xếp tiết vào buổi đó.
7. **Tuân thủ đúng và đủ số tiết phân công (Assignment Period Quota)**: Tổng số tiết xếp cho mỗi cặp $(Lớp, Môn, Giáo\_viên)$ trong chu kỳ phải chính xác bằng $periods\_per\_cycle$.
8. **Không vượt quá số tiết tối đa của giáo viên (Teacher Capacity)**: Không quá $max\_periods\_per\_day$ (thường là 6 tiết) và $max\_periods\_per\_week$ (thường là 22 tiết).
9. **Không vượt quá số tiết tối đa trên buổi học**: Sáng tối đa 5 tiết, Chiều tối đa 4 tiết.
10. **Không quá 2 tiết cùng môn trong một buổi (Max 2 Periods per Subject/Session)**: Không được xếp 3 hoặc 4 tiết cùng một môn (ví dụ Toán) trong cùng một buổi sáng hoặc chiều.
11. **Bảo vệ tiết cố định & tiết khóa (Locked & Fixed Periods Preservation)**: Tiết Chào cờ (T2 tiết 1), các tiết cố định khác và tất cả các tiết đã có cờ `locked = true` phải được giữ nguyên vị trí; không xếp Sinh hoạt lớp (SHL) cố định.
12. **Số tiết sáng theo khối**: Lớp khối 8 học đủ 5 tiết mỗi ngày từ thứ Hai đến thứ Sáu. Các khối 6, 7, 9 học đủ 5 tiết vào thứ Hai, thứ Ba, thứ Năm và 4 tiết vào thứ Tư, thứ Sáu.
12. **Tuân thủ quy tắc tuần chẵn/lẻ (Odd/Even Week Pattern)**: Môn áp dụng chu kỳ ODD_WEEK / EVEN_WEEK chỉ xuất hiện ở đúng tuần chẵn/lẻ tương ứng; nếu học 2 tiết/chu kỳ thì xếp liền nhau thành tiết đôi trong tuần đó.
13. **Tuân thủ ràng buộc buổi học của môn (Subject Allowed Session)**:
    - Nếu `allowed_session == MORNING`: Chỉ được xếp vào buổi Sáng.
    - Nếu `allowed_session == AFTERNOON`: Chỉ được xếp vào buổi Chiều.
    - Nếu `allowed_session == BOTH`: Có thể xếp Sáng hoặc Chiều.
14. **Ràng buộc tiết đôi liên tiếp (Atomic Double Period)**: Khi xếp tiết đôi cho một môn, 2 tiết phải nằm liên tiếp nhau trong cùng một buổi (VD: Tiết 1-2, 2-3, 3-4, 4-5 sáng hoặc 1-2, 2-3, 3-4 chiều; không được ngắt quãng qua giờ ra chơi dài hoặc sang buổi khác).

---

## 2. RÀNG BUỘC MỀM MỤC TIÊU (ĐẶC TẢ)

Hàm mục tiêu cần tối thiểu hóa:
$$\text{Cost} = \sum_{k} w_k \times \text{Violations}_k$$

| Tiêu chí mềm đề xuất | Ý nghĩa | Trọng số đặc tả ($w_k$) |
| :--- | :--- | :---: |
| **1. Giảm số ngày học cả ngày** | Học sinh THCS ưu tiên chỉ học sáng. Gom các môn học chiều (Tin, GDTC, HĐTN) vào ít ngày nhất có thể (VD: chỉ học chiều T3 và T5 thay vì rải đều T2, T3, T4, T5). | **100** |
| **2. Giảm tiết trống giáo viên (Window/Gaps)** | Hạn chế tình trạng giáo viên dạy Tiết 1 rồi trống Tiết 2, 3 rồi mới dạy Tiết 4. | **90** |
| **3. Giảm tiết rời / đơn lẻ** | Tránh trường hợp giáo viên chỉ đến trường dạy đúng 1 tiết trong cả buổi sáng/chiều rồi về. | **80** |
| **4. Phân bố môn học đều trong tuần** | Môn 3-4 tiết (Toán, Văn, Anh) không nên dồn 2 ngày liên tiếp rồi bỏ trống cả tuần; nên cách quãng hợp lý (VD: T2, T4, T6). | **70** |
| **5. Hạn chế quá tải liên tục cho giáo viên** | Giáo viên không nên dạy quá 4 tiết liên tiếp không nghỉ. | **60** |
| **6. Ưu tiên buổi học mong muốn (Preferred Session)** | Môn có `preferred_session` (ví dụ Toán thích sáng) được ưu tiên xếp đúng buổi. | **50** |
| **7. Ưu tiên tiết đôi cho môn nhiều tiết** | Môn $\ge 4$ tiết/tuần ưu tiên có 1 cặp tiết đôi để giáo viên dạy liền bài/thực hành. | **40** |
| **8. Đáp ứng số tiết chiều tối thiểu (`minimum_afternoon_periods`)** | Nếu 1 ngày lớp có học chiều, nên có ít nhất từ 2-4 tiết chiều (theo cấu hình), tránh đi học chiều chỉ để học 1 tiết. | **85** |

Các trọng số trên là giá trị thiết kế. Luồng chính hiện dùng một phần cấu hình trọng số (ngày học cả ngày, buổi ưu tiên, tiết đôi, phân bố môn và tiết trống giáo viên); không phải mọi tiêu chí/trọng số trong bảng đều được áp dụng. `minimum_afternoon_periods`, giảm tiết đơn lẻ và giới hạn tiết liên tục cần được xem là chưa được bảo đảm.

---

## 3. LUỒNG THUẬT TOÁN ĐANG CÓ

`SchedulingEngine.generateTimetable()` giữ các tiết đã khóa/cố định và các tiết ngoài phạm vi khi xếp lại một phần, chuyển phân công thành lesson units, xếp lần lượt theo mức ưu tiên heuristic, kiểm tra các slot khả dụng và thử lại qua một số lượt. Engine tính điểm để chọn lịch, chạy kiểm tra xung đột, rồi trả danh sách tiết chưa xếp và trạng thái thành công. Đây không phải solver tối ưu toàn cục; không bảo đảm tìm được lịch khả thi dù lịch đó tồn tại.

`GeneticEngine` là một engine riêng: tạo quần thể lịch, chấm fitness, lai ghép và đột biến. Không nên gộp mô tả hai luồng thành một solver.

## 4. THUẬT TOÁN ĐỀ XUẤT (CHƯA TRIỂN KHAI)

Các phần dưới đây là hướng thiết kế tương lai, không mô tả thuật toán đang chạy.

### Giai đoạn 1: Tiền xử lý & Kiểm tra dữ liệu (Pre-flight Sanitization)
1. Khóa tất cả các tiết cố định (trừ Sinh hoạt lớp) và các tiết do người dùng chủ động khóa (`locked == true`); không tạo tiết SHL.
2. Tính toán ma trận khả dụng $(Teachers \times Slots)$, $(Classes \times Slots)$, $(Rooms \times Slots)$.
3. Phát hiện lỗi nghiêm trọng (Infeasible Problem) sớm: Quá tải giáo viên, Thiếu phòng máy, Tổng tiết vượt quá 45 slot.

### Giai đoạn 2: Khởi tạo biến & Gom nhóm tiết học (Atomic Lesson Clustering)
1. Chuyển đổi Teaching Assignments thành danh sách **Lesson Units**:
   - Tiết đơn (Single Period - 1 tiết)
   - Tiết đôi (Double Period - 2 tiết liên tiếp)
   - Tiết chẵn/lẻ (Odd/Even Period)
2. Gom nhóm các bài học buổi chiều theo lớp để đáp ứng mục tiêu giảm số ngày học cả ngày và thỏa mãn `minimum_afternoon_periods`.

### Giai đoạn 3: Xếp lịch với Thuật toán CSP + Heuristic Search
1. **MRV (Most Constrained First)**: Chọn bài học có ít vị trí hợp lệ nhất (ví dụ: Môn cần phòng Tin PM01 + Giáo viên có ít lịch rảnh + Yêu cầu buổi chiều).
2. **LCV (Least Constraining Value)**: Thử đặt vào slot ít gây xung đột cho các bài học còn lại nhất.
3. **Forward Checking**: Khi gán slot cho giáo viên $T$, lớp $C$, phòng $R$, lập tức loại bỏ slot đó khỏi domain của các biến liên quan.
4. **Backtracking with Timeout & Conflict Root-Cause Tracing**: Nếu gặp ngõ cụt, quay lui có hướng. Nếu hết thời gian hoặc không thể đặt, ghi nhận chính xác bài học và nguyên nhân (ví dụ: "Thiếu slot phòng máy PM01 cho lớp 7A2 vào các buổi chiều giáo viên rảnh").

### Giai đoạn 4: Tối ưu hóa cục bộ (Soft Constraint Optimization via Local Search)
- Thực hiện các phép hoán đổi hợp lệ (Feasible Swaps) giữa các tiết cùng lớp hoặc cùng giáo viên để:
  - Giảm số ngày học cả ngày.
  - Xóa bỏ các tiết trống (gaps) của giáo viên.
  - Phân bổ đều các môn Toán, Văn, Ngoại ngữ.

### Giai đoạn 5: Xếp lại một phần (Partial Rescheduling)
- Cho phép xếp lại riêng Khối 6, Lớp 7A1, hoặc Giáo viên Trần Thị B.
- Giữ nguyên $100\%$ các tiết của các lớp/giáo viên khác hoặc các tiết đang bị khóa.
