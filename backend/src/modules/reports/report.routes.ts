import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { requirePermission } from '../../middleware/auth.js';
import { ok } from '../../utils/http.js';
import { queryString } from '../../utils/text.js';
import { Batch } from '../batches/batch.model.js';
import { Course } from '../catalogue/catalogue.models.js';
import { istDay, Lesson, LessonProgress, TestAttempt } from '../lessons/lesson.routes.js';
import { PaymentOrder } from '../payments/payment.model.js';
import { User } from '../users/user.model.js';

export const adminReportRoutes = Router();

const DAY = 86_400_000;

adminReportRoutes.get('/', requirePermission('reports.view'), async (req, res) => {
  const days = Math.min(365, Math.max(7, Number.parseInt(queryString(req.query.days), 10) || 30));
  const courseId = queryString(req.query.course);
  const since = new Date(Date.now() - days * DAY);

  const studentWhere: Record<string, unknown> = { role: 'student', archivedAt: null };
  if (courseId && isValidObjectId(courseId)) studentWhere.courses = courseId;

  const [students, courses, batches, teachers, lessons, progress, attempts, payments] = await Promise.all([
    User.find(studentWhere).select('name currentClass courses createdAt isActive'),
    Course.find().select('title slug isPublished'),
    Batch.find(courseId && isValidObjectId(courseId) ? { course: courseId } : {}).select('name course students capacity status'),
    User.find({ role: { $in: ['teacher', 'faculty'] }, archivedAt: null }).select('name assignedCourses'),
    Lesson.find(courseId && isValidObjectId(courseId) ? { course: courseId } : {}).select('course kind teacher teacherId startsAt durationMinutes questions marksCorrect'),
    LessonProgress.find({ lastPlayedAt: { $gte: since } }).select('user lesson course attendedLive completedAt lastPlayedAt'),
    TestAttempt.find({ submittedAt: { $gte: since } }).select('user lesson score submittedAt'),
    PaymentOrder.find({ createdAt: { $gte: since } }).select('course amount status paidAt createdAt'),
  ]);

  const dayKeys = Array.from({ length: Math.min(days, 90) }, (_, i) => istDay(new Date(Date.now() - (Math.min(days, 90) - 1 - i) * DAY)));
  const regMap = new Map<string, number>();
  const revMap = new Map<string, number>();
  for (const s of students) {
    const created = s.get('createdAt') as Date;
    if (created >= since) regMap.set(istDay(created), (regMap.get(istDay(created)) ?? 0) + 1);
  }
  for (const p of payments) {
    if (p.status === 'paid') {
      const k = istDay(p.paidAt ?? p.get('createdAt'));
      revMap.set(k, (revMap.get(k) ?? 0) + p.amount);
    }
  }

  const coursePerformance = courses.map((c) => {
    const enrolled = students.filter((s) => (s.courses ?? []).some((id: any) => String(id) === String(c._id))).length;
    const cLessons = lessons.filter((l) => String(l.course) === String(c._id));
    const cTests = cLessons.filter((l) => l.kind === 'test');
    const cTestIds = new Set(cTests.map((t) => String(t._id)));
    const cAttempts = attempts.filter((a) => cTestIds.has(String(a.lesson)));
    const percents = cAttempts.map((a) => {
      const t = cTests.find((x) => String(x._id) === String(a.lesson));
      const total = t ? t.questions.length * t.marksCorrect : 0;
      return total ? (a.score / total) * 100 : 0;
    });
    const revenue = payments.filter((p) => p.status === 'paid' && String(p.course) === String(c._id)).reduce((s, p) => s + p.amount, 0);
    return {
      id: String(c._id),
      title: c.title,
      enrolled,
      recordedCount: cLessons.filter((l) => l.kind === 'recorded').length,
      liveCount: cLessons.filter((l) => l.kind === 'live').length,
      testCount: cTests.length,
      completions: progress.filter((p) => String(p.course) === String(c._id) && p.completedAt).length,
      avgTestPercent: percents.length ? Math.round((percents.reduce((n, x) => n + x, 0) / percents.length) * 10) / 10 : null,
      revenue,
    };
  });

  const teacherActivity = teachers.map((t) => {
    const mine = lessons.filter((l) => String(l.teacherId) === String(t._id) || l.teacher === t.name);
    return {
      id: String(t._id),
      name: t.name,
      coursesCount: (t.assignedCourses ?? []).length,
      liveClasses: mine.filter((l) => l.kind === 'live').length,
      recordedLectures: mine.filter((l) => l.kind === 'recorded').length,
      testsCreated: mine.filter((l) => l.kind === 'test').length,
    };
  });

  ok(res, {
    rangeDays: days,
    summary: {
      totalStudents: students.length,
      newRegistrations: students.filter((s) => s.get('createdAt') >= since).length,
      totalEnrollments: students.reduce((n, s) => n + (s.courses?.length ?? 0), 0),
      activeBatches: batches.filter((b) => b.status === 'active').length,
      liveAttendanceCount: progress.filter((p) => p.attendedLive).length,
      lectureCompletions: progress.filter((p) => p.completedAt && !p.attendedLive).length,
      testSubmissions: attempts.length,
      totalRevenue: payments.filter((p) => p.status === 'paid').reduce((s, p) => s + p.amount, 0),
      paidOrders: payments.filter((p) => p.status === 'paid').length,
      pendingOrders: payments.filter((p) => p.status === 'pending').length,
    },
    timeline: dayKeys.map((date) => ({ date, registrations: regMap.get(date) ?? 0, revenue: revMap.get(date) ?? 0 })),
    coursePerformance,
    teacherActivity,
    batchSummary: batches.map((b) => ({ id: String(b._id), name: b.name, status: b.status, students: b.students.length, capacity: b.capacity })),
  });
});

adminReportRoutes.get('/export', requirePermission('reports.view'), async (_req, res) => {
  const courses = await Course.find().select('title slug isPublished');
  const students = await User.find({ role: 'student', archivedAt: null }).select('courses');
  const payments = await PaymentOrder.find({ status: 'paid' }).select('course amount');
  const cell = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const head = ['Course', 'Published', 'Enrolled Students', 'Revenue (INR)'];
  const rows = courses.map((c) => [
    c.title,
    c.isPublished ? 'Yes' : 'No',
    students.filter((s) => (s.courses ?? []).some((id: any) => String(id) === String(c._id))).length,
    payments.filter((p) => String(p.course) === String(c._id)).reduce((s, p) => s + p.amount, 0),
  ]);
  const csv = '\uFEFF' + [head, ...rows].map((r) => r.map(cell).join(',')).join('\r\n');
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="udvexa-report.csv"' });
  res.send(csv);
});
