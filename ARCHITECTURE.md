# KIẾN TRÚC HỆ THỐNG QUẢN LÝ VÀ XẾP THỜI KHÓA BIỂU TRƯỜNG THCS

## 1. TỔNG QUAN KIẾN TRÚC
Hệ thống được thiết kế theo mô hình phân lớp rõ ràng (Layered Clean Architecture) đảm bảo tính mở rộng, độ tin cậy và khả năng kiểm thử độc lập cho từng module:

```
+-----------------------------------------------------------------------+
|                           PRESENTATION LAYER                          |
|  - React 19 + TypeScript + Tailwind CSS (Responsive Desktop/Tablet/Mobile)|
|  - Realtime Drag-and-Drop Timetable Editor (Interactive Grid)        |
|  - Version Comparison, Audit Logs, Export (Excel, PDF, Printable)     |
|  - Constraint Weight Tuning & Pre-flight Diagnostics Dashboard        |
+-----------------------------------------------------------------------+
                                   | (REST API / Typed Service Invocations)
                                   v
+-----------------------------------------------------------------------+
|                            APPLICATION API                            |
|  - Express / Node.js Router with Request Validation                   |
|  - Role-Based Access Control (Admin, Scheduler, Teacher, Viewer)       |
|  - Import/Export Pipelines (Excel Parser, Schema Validator, Diff)     |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                             SERVICE LAYER                             |
|  - SchoolService (School, Years, Semesters, Weeks)                   |
|  - ResourceService (Teachers, Classes, Subjects, Rooms, Availability)  |
|  - AssignmentService (Teaching Assignments, Requirements)             |
|  - FixedPeriodService (Flag ceremony, Homeroom, Fixed slots)          |
|  - VersionService (Snapshotting, Rollback, Cloning, Diff)             |
|  - DiagnosticService (Pre-scheduling sanity & constraint checks)       |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                       SCHEDULING ENGINE CORE                          |
|  - Constraint Satisfaction Problem (CSP) Solver                       |
|  - Hybrid Multi-Pass Engine (CP-SAT / Backtracking with MRV + LCV)    |
|  - Hard Constraint Pruning (Zero violation guarantee)                 |
|  - Soft Constraint Objective Optimizer (Full-day reduction, gaps)     |
|  - Partial Rescheduling (by Grade, Class, Teacher, keeping Locks)     |
|  - Realtime Conflict Inspector & Smart Swap Suggestion Engine         |
+-----------------------------------------------------------------------+
                                   |
                                   v
+-----------------------------------------------------------------------+
|                           PERSISTENCE LAYER                           |
|  - Normalized Relational Schema (PostgreSQL / Embedded Fast Store)    |
|  - Foreign Keys, Integrity Constraints, Transactional Snapshots       |
|  - Backup & Restore Manager (Full Database JSON/SQL Dump)             |
+-----------------------------------------------------------------------+
```

## 2. NGUYÊN TẮC THIẾT KẾ CỐT LÕI
1. **Separation of Concerns**: SchedulingEngine độc lập hoàn toàn với UI, có thể chạy trong Web Worker / Node worker hoặc backend microservice.
2. **Deterministic & Reproducible**: Kết quả xếp TKB với cùng cấu hình trọng số & seed dữ liệu luôn cho ra kết quả tối ưu và giải thích được nguyên nhân nếu không thể xếp 100%.
3. **Fail-Fast Pre-Flight Check**: Trước khi xếp, chạy Diagnostic Engine để chỉ ra chính xác các nút thắt dữ liệu (Overloaded teacher, Missing room, Shortage of afternoon slots).
4. **Zero AI Slop & Real School Compliance**: Tuân thủ chuẩn số tiết, buổi học sáng/chiều, phòng bộ môn, tiết chào cờ, tiết đôi, chu kỳ tuần chẵn/lẻ theo chương trình GDPT 2018.
