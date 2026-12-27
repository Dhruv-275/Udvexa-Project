# Udvexa LMS Architecture

Udvexa LMS is organized as a modular monolith with three logically separated React interfaces (`PublicLayout`, `AdminShell`, and `StudentLayout`) backed by a shared Express REST API and MongoDB database.

## 1. Three-Portal Logical Separation

| Workspace | Base Routes | Layout Shell | Guard / Auth Portal | Purpose |
|---|---|---|---|---|
| **Public Website** | `/`, `/courses`, `/courses/:category`, `/courses/:category/:slug`, `/usat`, `/blog/*`, `/about`, `/results`, `/contact` | `PublicLayout` | Public + optional enrolled state | Course discovery, marketing pages, scholarship info, enquiries |
| **Admin Portal** | `/admin/*` (`/admin/login`, `/admin`, `/admin/students`, `/admin/enrollments`, `/admin/courses`, `/admin/batches`, `/admin/live-classes`, `/admin/lectures`, `/admin/materials`, `/admin/tests`, `/admin/results`, `/admin/teachers`, `/admin/staff`, `/admin/scholarships`, `/admin/payments`, `/admin/notifications`, `/admin/support`, `/admin/reports`, `/admin/settings`, `/admin/audit-logs`) | `AdminShell` | `RequireStaff` (`STAFF_ROLES`) + `/api/v1/admin/auth/*` | Full platform administration, enrollment control, content publishing, RBAC |
| **Student Portal** | `/student/*` (`/student/login`, `/student/register`, `/student/dashboard`, `/student/courses`, `/student/courses/:slug`, `/student/live-classes`, `/student/materials`, `/student/tests`, `/student/progress`, `/student/achievements`, `/student/leaderboard`, `/student/notifications`, `/student/support`, `/student/profile`) and backward-compatible `/dashboard/*` | `DashboardPage` (`udx-dash`) | `RequireAuth roles={['student']}` + `/api/v1/student/auth/*` | Enrolled classroom playback, live chat, multi-type tests, study materials, progress & support |

## 2. Authentication & Session Model

- **Shared Authentication Core (`backend/src/modules/auth/auth.service.ts`)**: Single password hashing, lockout (`maxAttempts` / `lockoutMinutes`), JWT access token (15m), and rotating refresh-token `Session` collection (`udvexa_refresh` HttpOnly SameSite cookie scoped to `/api/v1`).
- **Portal Isolation (`AuthPortal = 'admin' | 'student'`)**:
  - `POST /api/v1/student/auth/login` and `POST /api/v1/auth/login` enforce `portal === 'student'` and reject all `STAFF_ROLES` with `403`.
  - `POST /api/v1/admin/auth/login` enforces `portal === 'admin'` and rejects `student` accounts with `403`.
  - `POST /api/v1/student/auth/refresh` and `POST /api/v1/admin/auth/refresh` pass `expectedPortal` into `auth.refresh(token, expectedPortal)`.
  - Cookie CSRF protection (`verifyCsrfOrigin`) validates `Origin`/`Referer` in production when missing or mismatched.
- **Session Coexistence**: One active `udvexa_refresh` cookie exists per browser profile (logging into a second account rotates/replaces the browser's refresh cookie; independent accounts should use separate browser profiles or sessions). Frontend `AuthContext` clears stale `['admin']`, `['me']`, `['student']`, `['lessons']`, and `['play']` query caches on logout and login switches.

## 3. Centralized Enrollment & Content Access Policy

- **Authoritative Source of Truth (`backend/src/modules/enrollments/enrollment.model.ts`)**:
  - Compound index and unique partial active index `{ student: 1, course: 1 }` (`status: 'active'`).
  - Tracks `source` (`admin`, `payment`, `scholarship`, `migration`, `other`), `status` (`active`, `completed`, `revoked`, `expired`), `batch`, `startsAt`, `expiresAt`, `revokedAt`, and notes.
  - Legacy `User.courses` and `Batch.students` arrays remain synchronized for backward compatibility via `enrollStudent`, `revokeEnrollment`, `syncStudentAccessAfterBatchRemoval`, and `syncStudentEnrollmentsFromArrays`.
  - Idempotent migration CLI: `npm run migrate:enrollments` (`--dry-run` default, `--apply` to persist).
- **Central Access Policy (`backend/src/services/access-policy.ts`)**:
  - `canAccessCourse(user, course)` — allows staff, active enrollments, or public open courses (`visibility !== 'private'`). Private courses are hidden from public listing unless enrolled or staff.
  - `canAccessLesson(user, lesson)` — requires published lesson (unless staff) and either `lesson.isFree` OR active enrollment OR batch membership (if lesson is scoped to a batch).
  - `canAccessTest(user, lesson)` — explicitly blocks non-students (staff cannot attempt tests) and enforces active course/batch enrollment unless explicitly `isFree`.
  - `canAccessStudyMaterial(user, material)` — course-linked `StudyMaterial` requires active course enrollment (or batch match); unlinked global public materials follow `isPublished`.
- **Signed Scoped Media Playback (`createScopedMediaToken` / `verifyMediaToken`)**:
  - Browser `<video>` tags cannot send `Authorization: Bearer` headers directly. `/courses/:slug/lessons/:id/play` issues a short-lived HMAC-SHA256 `?token=...` query credential bound to `userId + assetId + exp`.
  - `/api/v1/media/video/:id` accepts Bearer JWT or valid signed media token, then verifies `canAccessLesson` before serving `206 Partial Content` byte ranges.
  - `/api/v1/media/attachment/:id` enforces `canAccessLesson` lookup via `Lesson.attachments` (preventing unauthenticated/unenrolled attachment IDOR).
