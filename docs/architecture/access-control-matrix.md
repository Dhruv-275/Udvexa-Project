# Udvexa LMS Access Control Matrix

Authorization is enforced on every request across four layers:
1. `requireAuth` — Valid short-lived JWT Bearer token + active, non-archived `User` lookup.
2. Portal / Role guard (`requireStaff`, `requireStudent`, `requireRole`) — Isolates Admin APIs from Student APIs.
3. RBAC Permission & Role Hierarchy (`requirePermission`, `assertRoleHierarchy`) — Maps staff roles (`super_admin`, `admin`, `academic_manager`, `teacher`, `content_manager`, `support_staff`, `finance_manager`) + optional additive overrides.
4. Resource & Enrollment Policy (`access-policy.ts`) — Verifies active `Enrollment` / batch scope before returning protected courses, lessons, media, study materials, or tests.

## Role & Permission Matrix

| Capability / Resource | Visitor | Student | Teacher | Content Manager | Academic Manager | Support Staff | Finance Manager | Admin | Super Admin |
|---|---|---|---|---|---|---|---|---|---|
| Public catalogue (`GET /courses`, public `/:slug`) | Yes (public) | Yes (public + own enrolled private) | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Student self-registration (`POST /student/auth/register`) | Yes | No (creates `student` role only) | No | No | No | No | No | No | No |
| Student login (`POST /student/auth/login`, `/auth/login`) | No | Yes | 403 Rejected | 403 Rejected | 403 Rejected | 403 Rejected | 403 Rejected | 403 Rejected | 403 Rejected |
| Admin login (`POST /admin/auth/login`) | No | 403 Rejected | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Student dashboard & classroom (`/my/*`, `/student/*`) | 401 | Yes (own active enrollments only) | 403 | 403 | 403 | 403 | 403 | 403 | 403 |
| Start & submit course test (`.../test/start`, `/test/submit`) | 401 | Yes (enrolled student) | 403 | 403 | 403 | 403 | 403 | 403 | 403 |
| Protected lecture video & attachment (`/media/video/:id`, `/media/attachment/:id`) | 401 / 403 (if free) | Active enrolled student | Staff (`200`) | Staff (`200`) | Staff (`200`) | Staff (`200`) | Staff (`200`) | Yes | Yes |
| Course-scoped study material (`GET /study-materials/:id/file`) | 401 / 403 | Active enrolled student | Staff (`200`) | Staff (`200`) | Staff (`200`) | Staff (`200`) | Staff (`200`) | Yes | Yes |
| Admin Overview (`/admin/overview`) | 401 | 403 | Yes | Yes | Yes | Yes | Yes | Yes | Yes |
| Manage students & enrollments (`/admin/students`, `/admin/enrollments`) | 401 | 403 | View (`students.view`) | 403 | Manage (`students.view/manage`) | View (`students.view`) | 403 | Yes | Yes |
| Manage courses, batches, classes, tests (`/admin/courses`, `/admin/batches`, etc.) | 401 | 403 | Assigned/view (`courses.view`) | Media/Blog | Full (`*.manage`) | 403 | 403 | Yes | Yes |
| Payments & scholarships (`/admin/payments`, `/admin/scholarships`) | 401 | 403 | 403 | 403 | 403 | 403 | Yes | Yes | Yes |
| Staff & role hierarchy (`/admin/staff`, `/admin/users`) | 401 | 403 | 403 | 403 | 403 | 403 | 403 | Cannot edit `super_admin` | Full control |
| System settings & audit logs (`/admin/settings`, `/admin/audit-logs`) | 401 | 403 | 403 | 403 | 403 | 403 | 403 | Yes | Yes |
