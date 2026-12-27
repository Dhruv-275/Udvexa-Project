# Udvexa API

Base address: `/api/v1`. Every endpoint, with its exact request body, is listed at `/api/docs` (machine-readable at `/api/openapi.json`). This page covers what applies to all of them.

## Responses

```json
{ "success": true, "message": "OK", "data": {}, "meta": { "page": 1, "limit": 20, "total": 11, "totalPages": 1 } }
```

`meta` appears on lists. Errors look like this:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "Some details need correcting.", "details": [{ "field": "mobile", "message": "Enter a 10-digit Indian mobile number" }] } }
```

| Status | Meaning |
| --- | --- |
| 400 | The request cannot be carried out |
| 401 | Not logged in, or the session has ended |
| 403 | Logged in, but without permission |
| 404 | Not found, or not published |
| 409 | Conflicts with something that exists |
| 422 | Validation failed. See `details`. |
| 429 | Too many requests |
| 503 | A service such as image uploads is not set up |

## Lists

All lists accept `page`, `limit` (up to 100) and `q` (search). `/courses` also accepts `category` (a slug) and `isPopular`.

## Authentication

1. `POST /auth/register` or `POST /auth/login` returns an `accessToken`, valid for 15 minutes.
2. Send it as `Authorization: Bearer <accessToken>`.
3. On a 401, call `POST /auth/refresh` for a new one.

The refresh token lasts 30 days and is replaced each time it is used. Reusing an old one ends the session.

| | Website | Mobile app |
| --- | --- | --- |
| Header | none | `X-Client: mobile` |
| Refresh token arrives in | httpOnly cookie | `data.refreshToken` |
| Send it back in | cookie, automatically | body, as `refreshToken` |

## Roles & Permissions (RBAC)

| Role | Access Scope |
| --- | --- |
| `student` | Student Dashboard, enrolled courses, tests, notifications inbox (`/my/notifications`), and support tickets (`/my/support`) |
| `super_admin` / `admin` | Full platform access across all `/admin/*` endpoints, system settings, staff permissions, and audit logs |
| `academic_manager` | Courses, curriculum, batches, live classes, recorded lectures, study materials, tests, results, teachers, reports, notifications |
| `teacher` | Assigned courses/batches, classes, recorded lectures, study materials, tests, question bank, results, reports |
| `content_manager` | Courses, recorded lectures, study materials, scholarships, and public CMS content (blogs, faculty, testimonials, achievements, FAQs) |
| `support_staff` | Student directory (view), scholarships (view), support tickets & enquiries, notifications |
| `finance_manager` | Student directory (view), payments, refunds, orders, and analytics reports |
| `faculty` | Legacy role scoped to public blog/content management |

## Admin Authentication

1. `POST /admin/auth/login` (`{ email, password, rememberMe }`) authenticates only staff roles and returns `403` for students. Failed attempts increment `failedLoginAttempts` and temporarily lock the account (`423`) after 5 failed attempts for 15 minutes.
2. `POST /admin/auth/forgot-password` and `POST /admin/auth/reset-password` handle staff password recovery.
3. Cookie-based `POST /auth/refresh` and `POST /auth/logout` enforce CSRF Origin/Referer checks for browser requests.

## Public & Student Endpoints

| Method and path | Returns / Action |
| --- | --- |
| `GET /categories`, `GET /categories/:slug` | Course categories |
| `GET /courses`, `GET /courses/:slug`, `GET /courses/:slug/lessons` | Published courses and syllabus items |
| `POST /courses/:slug/lessons/:id/progress`, `.../chat`, `.../test/start`, `.../test/submit` | Student playback resume progress, live chat, and exam attempts |
| `GET /media/video/:id`, `GET /media/attachment/:id` | Enrollment-gated HTTP `206` Range video streaming and attachments |
| `GET /scholarships`, `POST /scholarships/:id/apply` | Published scholarship programs and application submission |
| `GET /my/dashboard`, `GET /my/notifications`, `PATCH /my/notifications/:id/read` | Student dashboard and notification inbox |
| `GET /my/support`, `POST /my/support` | Student support tickets |
| `POST /payments/webhook/razorpay` | HMAC-SHA256 verified Razorpay webhook (`x-razorpay-signature`) |
| `GET /blogs`, `/faculty`, `/testimonials`, `/achievements`, `/faqs`, `/site`, `POST /enquiries`, `GET /health` | Public content, enquiries, and health |

## Admin Endpoints (`/api/v1/admin/*`)

Protected by `requireAuth`, `requireStaff`, and `requirePermission(...)`:

| Module | Endpoints |
| --- | --- |
| Overview & Stats | `GET /admin/overview?range=7d\|30d\|90d`, `GET /admin/stats` |
| Students | `GET/POST /admin/students`, `GET /admin/students/export`, `POST /admin/students/import`, `POST /admin/students/bulk`, `GET /admin/students/:id/profile`, `PUT /admin/students/:id`, `POST /admin/students/:id/reset-password`, `POST /admin/students/:id/restore`, `DELETE /admin/students/:id` |
| Staff & Teachers | `GET/POST /admin/staff`, `PUT /admin/staff/:id`, `PATCH /admin/staff/:id/permissions`, `POST /admin/staff/:id/reset-password`, `GET /admin/staff/:id/activity`, `GET /admin/teachers`, `PUT /admin/teachers/:id/assignments` |
| Courses | `GET/POST/PUT/DELETE /admin/courses`, `GET /admin/courses/:id/analytics`, `POST /admin/courses/:id/duplicate`, `PATCH /admin/courses/:id/status`, `PUT /admin/courses/:id/curriculum`, `POST/DELETE /admin/courses/:id/brochure` |
| Batches | `GET/POST/PUT/DELETE /admin/batches`, `GET /admin/batches/:id`, `POST /admin/batches/:id/students`, `DELETE /admin/batches/:id/students/:studentId`, `GET /admin/batches/:id/performance` |
| Classes, Lectures & Tests | `GET/POST/PUT/DELETE /admin/lessons`, `GET /admin/lessons/providers`, `PATCH /admin/lessons/:id/status`, `GET /admin/lessons/:id/attendance`, `GET/PATCH/DELETE /admin/lessons/:id/chat*`, `GET /admin/lessons/:id/results`, `PATCH /admin/lessons/:id/publish-results`, `POST /admin/lessons/:id/recalculate` |
| Media & Uploads | `POST /admin/uploads/media/video/init`, `PUT /admin/uploads/media/video/:id/chunk`, `POST /admin/uploads/media/video/:id/complete`, `DELETE /admin/uploads/media/video/:id`, `POST /admin/uploads/media/attachment`, `POST /admin/uploads` |
| Question Bank & Materials | `GET/POST/PUT/DELETE /admin/question-bank`, `POST /admin/question-bank/import`, `GET/POST/PUT/DELETE /admin/study-materials`, `POST/DELETE /admin/study-materials/:id/file` |
| Scholarships & Payments | `GET/POST/PUT/DELETE /admin/scholarships`, `GET/POST /admin/scholarships/applications`, `PATCH /admin/scholarships/applications/:id`, `GET/POST /admin/payments`, `POST /admin/payments/:id/refund` |
| Operations & Governance | `GET/POST /admin/notifications`, `POST /admin/notifications/:id/retry`, `GET/PATCH /admin/support`, `GET /admin/reports`, `GET /admin/reports/export`, `GET /admin/audit-logs`, `GET/PUT /admin/settings` |
| Legacy CMS & Enquiries | `categories`, `blogs`, `faculty`, `testimonials`, `achievements`, `faqs`, `enquiries`, `forms`, `site` |
