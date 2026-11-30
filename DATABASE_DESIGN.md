# THIẾT KẾ CƠ SỞ DỮ LIỆU (DATABASE DESIGN & ERD)

> **Lưu ý hiện trạng:** Firestore hiện là nguồn dữ liệu chính; dữ liệu được tải khi đăng nhập Google và lưu vào `databases/default_school_db` dưới dạng một JSON document. `localStorage` chỉ được đọc khi cần migration một lần từ phiên bản cũ. Schema quan hệ dưới đây vẫn là thiết kế tham khảo; bảng, khóa ngoại, index và transaction chưa được áp dụng.

## Mô hình dữ liệu đang chạy

`AppDatabase` trong `src/db/storage.ts` gồm `schoolSettings`, `academicWeeks`, `classes`, `teachers`, `subjects`, `rooms`, `teachingAssignments`, `teachingRequirements`, `teacherAvailability`, `classAvailability`, `fixedPeriods`, `crossSessionPairings`, `fixedSubjectRules`, `timetableVersions`, `timetableEntries`, `schedulingConfig`, `userRole` và `informaticsGradeConfigs` (tùy chọn). Các collection này hiện được đóng gói thành một JSON document Firestore, chưa tách thành các document thực thể.

Schema đề xuất bên dưới chưa bao quát đầy đủ các cấu hình ghép môn, quy tắc cố định môn và cấu hình Tin học theo khối trong mô hình chạy. Một số trường trong ERD cũng có thể khác kiểu hoặc khác hành vi so với interface TypeScript; cần migration và ràng buộc dữ liệu thực tế nếu chuyển sang database quan hệ.

## 1. SƠ ĐỒ QUAN HỆ THỰC THỂ (ERD)

```
 [school_settings] 1 ──── ∞ [academic_weeks]
         │
         ├─── 1 ──── ∞ [classes] ──────── 1 ──── ∞ [class_availability]
         │                │                      │
         │                ├────── 1 ──── ∞ [teaching_assignments] ─── 1 ─── 1 [teaching_requirements]
         │                │                      │
         ├─── 1 ──── ∞ [teachers] ─── 1 ──── ∞───┤
         │                │                      │
         │                ├────── 1 ──── ∞ [teacher_availability]
         │                │                      │
         ├─── 1 ──── ∞ [subjects] ─── 1 ──── ∞───┘
         │                │                      │
         ├─── 1 ──── ∞ [rooms]    ─── 1 ──── ∞───┤
         │                                       │
         ├─── 1 ──── ∞ [fixed_periods] ──────────┤
         │                                       │
         ├─── 1 ──── ∞ [timetable_versions] ──── 1 ──── ∞ [timetable_entries]
         │
         └─── 1 ──── ∞ [scheduling_configs]
```

---

## 2. DANH SÁCH BẢNG VÀ CHI TIẾT CÁC TRƯỜNG

### 1. `school_settings`
- `id` (PK, TEXT/UUID)
- `school_name` (TEXT, NOT NULL)
- `school_code` (TEXT, UNIQUE, NOT NULL)
- `school_year` (TEXT, e.g. "2026-2027", NOT NULL)
- `semester` (INTEGER, 1 hoặc 2, NOT NULL)
- `morning_periods` (INTEGER, DEFAULT 5, CHECK 1-5)
- `afternoon_periods` (INTEGER, DEFAULT 4, CHECK 0-4)
- `school_days` (JSON/ARRAY, e.g. ["MON", "TUE", "WED", "THU", "FRI"])
- `minimum_afternoon_periods` (INTEGER, DEFAULT 2, CHECK 0-4)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

### 2. `academic_weeks`
- `id` (PK, TEXT/UUID)
- `school_year` (TEXT, NOT NULL)
- `semester` (INTEGER, NOT NULL)
- `week_number` (INTEGER, NOT NULL, 1..40)
- `start_date` (DATE, NOT NULL)
- `end_date` (DATE, NOT NULL)
- `week_pattern` (TEXT, 'ODD' | 'EVEN', NOT NULL)
- `active` (BOOLEAN, DEFAULT true)

### 3. `classes`
- `id` (PK, TEXT/UUID)
- `class_code` (TEXT, UNIQUE, NOT NULL e.g. "6A1", "9B2")
- `class_name` (TEXT, NOT NULL)
- `grade` (INTEGER, NOT NULL, CHECK 6-9)
- `default_session` (TEXT, 'MORNING' | 'AFTERNOON', DEFAULT 'MORNING')
- `homeroom_teacher_id` (TEXT, FK -> teachers.id, NULLABLE)
- `fixed_room_id` (TEXT, FK -> rooms.id, NULLABLE)
- `active` (BOOLEAN, DEFAULT true)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

### 4. `teachers`
- `id` (PK, TEXT/UUID)
- `teacher_code` (TEXT, UNIQUE, NOT NULL e.g. "GV01")
- `full_name` (TEXT, NOT NULL)
- `email` (TEXT, NULLABLE)
- `phone` (TEXT, NULLABLE)
- `department` (TEXT, NOT NULL, e.g. "Toán - Tin", "KHTN", "Ngữ văn")
- `main_subject_id` (TEXT, FK -> subjects.id, NULLABLE)
- `max_periods_per_day` (INTEGER, DEFAULT 6)
- `max_periods_per_week` (INTEGER, DEFAULT 22)
- `allow_day_off` (BOOLEAN, DEFAULT true)
- `active` (BOOLEAN, DEFAULT true)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

### 5. `subjects`
- `id` (PK, TEXT/UUID)
- `subject_code` (TEXT, UNIQUE, NOT NULL e.g. "TOAN", "VAN", "TIN")
- `subject_name` (TEXT, NOT NULL)
- `department` (TEXT, NOT NULL)
- `allowed_session` (TEXT, 'MORNING' | 'AFTERNOON' | 'BOTH', DEFAULT 'BOTH')
- `preferred_session` (TEXT, 'MORNING' | 'AFTERNOON' | 'NONE', DEFAULT 'NONE')
- `allow_double_period` (BOOLEAN, DEFAULT false)
- `max_periods_per_session` (INTEGER, DEFAULT 2, CHECK 1-4)
- `requires_room` (BOOLEAN, DEFAULT false)
- `room_type_required` (TEXT, NULLABLE, e.g. "PM_TIN", "SAN_GDTC", "LAB_KHTN")
- `color` (TEXT, DEFAULT '#3B82F6')
- `active` (BOOLEAN, DEFAULT true)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

### 6. `rooms`
- `id` (PK, TEXT/UUID)
- `room_code` (TEXT, UNIQUE, NOT NULL e.g. "PH01", "PM01", "SAN01")
- `room_name` (TEXT, NOT NULL)
- `room_type` (TEXT, 'STANDARD' | 'PM_TIN' | 'SAN_GDTC' | 'LAB_KHTN' | 'HOITRUONG', NOT NULL)
- `capacity` (INTEGER, DEFAULT 45)
- `is_specialized` (BOOLEAN, DEFAULT false)
- `active` (BOOLEAN, DEFAULT true)
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)

### 7. `teaching_assignments`
- `id` (PK, TEXT/UUID)
- `teacher_id` (TEXT, FK -> teachers.id, NOT NULL)
- `class_id` (TEXT, FK -> classes.id, NOT NULL)
- `subject_id` (TEXT, FK -> subjects.id, NOT NULL)
- `periods_per_week` (INTEGER, NOT NULL, CHECK > 0)
- `notes` (TEXT, NULLABLE)
- `active` (BOOLEAN, DEFAULT true)
- CONSTRAINT: UNIQUE(class_id, subject_id)

### 8. `teaching_requirements`
- `id` (PK, TEXT/UUID)
- `assignment_id` (TEXT, FK -> teaching_assignments.id, UNIQUE, NOT NULL)
- `periods_per_cycle` (INTEGER, NOT NULL)
- `week_pattern` (TEXT, 'EVERY_WEEK' | 'ODD_WEEK' | 'EVEN_WEEK' | 'CUSTOM', DEFAULT 'EVERY_WEEK')
- `allow_double_period` (BOOLEAN, DEFAULT false)
- `max_periods_per_session` (INTEGER, DEFAULT 2)
- `allowed_session` (TEXT, 'MORNING' | 'AFTERNOON' | 'BOTH', DEFAULT 'BOTH')
- `preferred_session` (TEXT, 'MORNING' | 'AFTERNOON' | 'NONE', DEFAULT 'NONE')
- `room_id` (TEXT, FK -> rooms.id, NULLABLE)
- `notes` (TEXT, NULLABLE)

### 9. `teacher_availability`
- `id` (PK, TEXT/UUID)
- `teacher_id` (TEXT, FK -> teachers.id, NOT NULL)
- `day_of_week` (TEXT, 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI', NOT NULL)
- `session` (TEXT, 'MORNING' | 'AFTERNOON' | 'ALL_DAY', NOT NULL)
- `availability` (TEXT, 'AVAILABLE' | 'UNAVAILABLE' | 'PREFERRED_OFF', NOT NULL)
- CONSTRAINT: UNIQUE(teacher_id, day_of_week, session)

### 10. `class_availability`
- `id` (PK, TEXT/UUID)
- `class_id` (TEXT, FK -> classes.id, NOT NULL)
- `day_of_week` (TEXT, 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI', NOT NULL)
- `session` (TEXT, 'MORNING' | 'AFTERNOON', NOT NULL)
- `available` (BOOLEAN, DEFAULT true)
- CONSTRAINT: UNIQUE(class_id, day_of_week, session)

### 11. `fixed_periods`
- `id` (PK, TEXT/UUID)
- `day_of_week` (TEXT, 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI', NOT NULL)
- `session` (TEXT, 'MORNING' | 'AFTERNOON', NOT NULL)
- `period` (INTEGER, NOT NULL, 1..5)
- `class_id` (TEXT, FK -> classes.id, NULLABLE - NULL means ALL classes in school)
- `subject_id` (TEXT, FK -> subjects.id, NULLABLE)
- `teacher_id` (TEXT, FK -> teachers.id, NULLABLE)
- `room_id` (TEXT, FK -> rooms.id, NULLABLE)
- `type` (TEXT, 'FLAG_CEREMONY' | 'HOMEROOM' | 'SPECIAL_EVENT' | 'SUBJECT_FIXED', NOT NULL)
- `locked` (BOOLEAN, DEFAULT true)

### 12. `timetable_versions`
- `id` (PK, TEXT/UUID)
- `version_code` (TEXT, UNIQUE, NOT NULL, e.g. "V1.0", "V1.1-Official")
- `version_name` (TEXT, NOT NULL)
- `school_year` (TEXT, NOT NULL)
- `semester` (INTEGER, NOT NULL)
- `description` (TEXT, NULLABLE)
- `score` (REAL, DEFAULT 0)
- `metrics` (JSON, stats on full-day, teacher gaps, conflicts)
- `is_active` (BOOLEAN, DEFAULT false)
- `created_by` (TEXT, DEFAULT 'Admin')
- `created_at` (TIMESTAMP)

### 13. `timetable_entries`
- `id` (PK, TEXT/UUID)
- `version_id` (TEXT, FK -> timetable_versions.id, NOT NULL)
- `academic_week_pattern` (TEXT, 'EVERY' | 'ODD' | 'EVEN', DEFAULT 'EVERY')
- `class_id` (TEXT, FK -> classes.id, NOT NULL)
- `teacher_id` (TEXT, FK -> teachers.id, NOT NULL)
- `subject_id` (TEXT, FK -> subjects.id, NOT NULL)
- `room_id` (TEXT, FK -> rooms.id, NULLABLE)
- `day_of_week` (TEXT, 'MON' | 'TUE' | 'WED' | 'THU' | 'FRI', NOT NULL)
- `session` (TEXT, 'MORNING' | 'AFTERNOON', NOT NULL)
- `period` (INTEGER, NOT NULL, 1..5)
- `slot_index` (INTEGER, calculated 0..44)
- `is_double_period_part` (INTEGER, 0: Single, 1: First part, 2: Second part)
- `locked` (BOOLEAN, DEFAULT false)
- `source` (TEXT, 'AUTO' | 'MANUAL' | 'FIXED', DEFAULT 'AUTO')
- `created_at` (TIMESTAMP)
- `updated_at` (TIMESTAMP)
- CONSTRAINT: UNIQUE(version_id, academic_week_pattern, class_id, day_of_week, session, period)

### 14. `scheduling_configs`
- `id` (PK, TEXT/UUID)
- `name` (TEXT, NOT NULL)
- `weight_reduce_full_day` (INTEGER, DEFAULT 100)
- `weight_reduce_teacher_gaps` (INTEGER, DEFAULT 90)
- `weight_reduce_isolated_periods` (INTEGER, DEFAULT 80)
- `weight_distribute_evenly` (INTEGER, DEFAULT 70)
- `weight_max_consecutive_periods` (INTEGER, DEFAULT 60)
- `weight_prefer_session` (INTEGER, DEFAULT 50)
- `weight_prefer_double_period` (INTEGER, DEFAULT 40)
- `minimum_afternoon_periods` (INTEGER, DEFAULT 2)
- `max_iterations` (INTEGER, DEFAULT 50000)
- `timeout_ms` (INTEGER, DEFAULT 15000)
