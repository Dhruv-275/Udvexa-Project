import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { adminResetPasswordSchema, CURRENT_CLASSES, optionalMobileSchema } from '../../shared/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { hashPassword, setPassword } from '../auth/auth.service.js';
import { Session } from '../auth/session.model.js';
import { Batch } from '../batches/batch.model.js';
import { Enrollment } from '../enrollments/enrollment.model.js';
import { enrollStudent, syncStudentEnrollmentsFromArrays } from '../enrollments/enrollment.service.js';
import { Lesson, LessonProgress, TestAttempt } from '../lessons/lesson.routes.js';
import { PaymentOrder } from '../payments/payment.model.js';
import { User } from './user.model.js';

export const adminStudentRoutes = Router();

const studentCreateSchema = z.object({
  name: z.string().trim().min(2, 'Enter a name').max(80),
  email: z.string().trim().toLowerCase().max(160).pipe(z.email('Enter a valid email address')),
  mobile: z.string().transform((v) => v.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
    .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number')),
  password: z.string().min(8).max(72).regex(/[A-Za-z]/).regex(/\d/).optional(),
  currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')).default(''),
  rollNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9-]*$/).optional().default(''),
  courses: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(50).optional().default([]),
  batches: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(30).optional().default([]),
  isActive: z.boolean().optional().default(true),
});

const studentUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(160).pipe(z.email('Enter a valid email address')).optional(),
  mobile: optionalMobileSchema.optional(),
  currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')).default(''),
  rollNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9-]*$/).optional().default(''),
  courses: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(50).default([]),
  batches: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(30).default([]),
  isActive: z.boolean(),
});

const bulkSchema = z.object({
  ids: z.array(z.string().regex(/^[a-f\d]{24}$/i)).min(1).max(200),
  action: z.enum(['activate', 'deactivate', 'archive', 'assign_course', 'assign_batch']),
  courseId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  batchId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

const importRowSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(160).pipe(z.email()),
  mobile: z.string().transform((v) => v.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
    .pipe(z.string().regex(/^[6-9]\d{9}$/)),
  currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')).optional().default(''),
  rollNumber: z.string().trim().max(20).optional().default(''),
  courseId: z.string().regex(/^[a-f\d]{24}$/i).optional(),
});

const importSchema = z.object({
  rows: z.array(z.record(z.string(), z.unknown())).min(1).max(500),
});

async function validateDuplicateStudent(fields: { email?: string; mobile?: string; rollNumber?: string }, excludeId?: unknown) {
  const or: Record<string, unknown>[] = [];
  if (fields.email) or.push({ email: fields.email });
  if (fields.mobile) or.push({ mobile: fields.mobile });
  if (fields.rollNumber) or.push({ rollNumber: fields.rollNumber.toUpperCase() });
  if (!or.length) return;
  const query: Record<string, unknown> = { $or: or };
  if (excludeId) query._id = { $ne: excludeId };
  const clash = await User.findOne(query);
  if (!clash) return;
  if (fields.email && clash.email === fields.email) {
    throw new AppError(409, 'DUPLICATE_EMAIL', 'A user with this email already exists.', [{ field: 'email', message: 'Already in use' }]);
  }
  if (fields.mobile && clash.mobile === fields.mobile) {
    throw new AppError(409, 'DUPLICATE_MOBILE', 'A user with this phone number already exists.', [{ field: 'mobile', message: 'Already in use' }]);
  }
  throw new AppError(409, 'DUPLICATE_ROLL_NUMBER', 'That roll number is already assigned.', [{ field: 'rollNumber', message: 'Already in use' }]);
}

adminStudentRoutes.get('/', requirePermission('students.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const where: Record<string, unknown> = { role: 'student' };

  const archived = queryString(req.query.archived);
  where.archivedAt = archived === 'true' ? { $ne: null } : null;

  const isActive = queryString(req.query.isActive);
  if (isActive === 'true' || isActive === 'false') where.isActive = isActive === 'true';

  const course = queryString(req.query.course);
  if (course && isValidObjectId(course)) where.courses = course;

  const batch = queryString(req.query.batch);
  if (batch && isValidObjectId(batch)) where.batches = batch;

  const currentClass = queryString(req.query.currentClass);
  if (currentClass) where.currentClass = currentClass;

  // Teachers without full student management only see students in their assigned courses/batches.
  if (req.user!.role === 'teacher' && !req.user!.permissions?.includes('students.manage')) {
    const teacherBatches = await Batch.find({ teachers: req.user!._id }).select('_id course');
    const cIds = [...new Set([...(req.user!.assignedCourses ?? []).map(String), ...teacherBatches.map((b) => String(b.course))])];
    const bIds = teacherBatches.map((b) => b._id);
    where.$and = [{ $or: [{ courses: { $in: cIds } }, { batches: { $in: bIds } }] }];
  }

  const q = queryString(req.query.q);
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    const searchClause = [{ name: rx }, { email: rx }, { mobile: rx }, { rollNumber: rx }];
    if (Array.isArray(where.$and)) (where.$and as any[]).push({ $or: searchClause });
    else where.$or = searchClause;
  }

  const sortField = queryString(req.query.sort) === 'name' ? 'name' : 'createdAt';
  const sortDir = queryString(req.query.dir) === 'asc' ? 1 : -1;

  const [students, total] = await Promise.all([
    User.find(where)
      .populate({ path: 'courses', select: 'title slug' })
      .populate({ path: 'batches', select: 'name status' })
      .sort({ [sortField]: sortDir })
      .skip((page - 1) * limit)
      .limit(limit),
    User.countDocuments(where),
  ]);

  const studentIds = students.map((s) => s._id);
  const payments = studentIds.length
    ? await PaymentOrder.find({ student: { $in: studentIds } }).sort({ createdAt: -1 }).select('student status amount')
    : [];

  const paymentFilter = queryString(req.query.paymentStatus);
  const rows = students.map((s) => {
    const p = payments.find((x) => String(x.student) === String(s._id));
    return {
      ...s.toJSON(),
      paymentStatus: p?.status ?? 'none',
    };
  }).filter((r) => !paymentFilter || r.paymentStatus === paymentFilter);

  ok(res, rows, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminStudentRoutes.get('/export', requirePermission('students.view'), async (_req, res) => {
  const students = await User.find({ role: 'student', archivedAt: null })
    .populate({ path: 'courses', select: 'title' })
    .populate({ path: 'batches', select: 'name' })
    .sort({ createdAt: -1 })
    .limit(5000);
  const cell = (v: unknown) => {
    const s = String(v ?? '');
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return `"${safe.replace(/"/g, '""')}"`;
  };
  const head = ['Roll Number', 'Name', 'Email', 'Phone', 'Class', 'Courses', 'Batches', 'Status', 'Joined'];
  const lines = students.map((s: any) => [
    s.rollNumber ?? '',
    s.name,
    s.email,
    s.mobile,
    s.currentClass,
    (s.courses ?? []).map((c: any) => c.title).join('; '),
    (s.batches ?? []).map((b: any) => b.name).join('; '),
    s.isActive ? 'Active' : 'Inactive',
    s.createdAt ? new Date(s.createdAt).toISOString().slice(0, 10) : '',
  ]);
  const csv = '\uFEFF' + [head, ...lines].map((r) => r.map(cell).join(',')).join('\r\n');
  res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="udvexa-students.csv"' });
  res.send(csv);
});

adminStudentRoutes.get('/:id/profile', requirePermission('students.view'), async (req, res) => {
  const id = String(req.params.id);
  const student = isValidObjectId(id)
    ? await User.findOne({ _id: id, role: 'student' })
        .populate({ path: 'courses', select: 'title slug classLevel' })
        .populate({ path: 'batches', select: 'name academicSession status startDate endDate' })
    : null;
  if (!student) throw notFound('Student');

  const courseIds = (student.courses ?? []).map((c: any) => c._id ?? c);
  const [payments, attempts, progress, lessons, enrollments] = await Promise.all([
    PaymentOrder.find({ student: student._id }).populate({ path: 'course', select: 'title' }).sort({ createdAt: -1 }),
    TestAttempt.find({ user: student._id, submittedAt: { $ne: null } }).populate({ path: 'lesson', select: 'title subject questions marksCorrect' }).sort({ submittedAt: -1 }),
    LessonProgress.find({ user: student._id }),
    courseIds.length ? Lesson.find({ course: { $in: courseIds }, isPublished: true }).select('kind title startsAt') : [],
    Enrollment.find({ student: student._id }).populate({ path: 'course', select: 'title slug' }).populate({ path: 'batch', select: 'name' }).sort({ enrolledAt: -1 }),
  ]);

  const testScores = attempts.map((a: any) => {
    const t = a.lesson;
    const total = t ? (t.questions?.length ?? 0) * (t.marksCorrect ?? 4) : 0;
    return {
      id: String(a._id),
      title: t?.title ?? 'Test',
      subject: t?.subject ?? '',
      score: a.score,
      total,
      percent: total ? Math.round((a.score / total) * 1000) / 10 : 0,
      submittedAt: a.submittedAt,
    };
  });

  const liveHeld = lessons.filter((l) => l.kind === 'live' && l.startsAt && l.startsAt.getTime() < Date.now()).length;
  const attendedCount = progress.filter((p) => p.attendedLive).length;
  const completedLectures = progress.filter((p) => p.completedAt && !p.attendedLive).length;
  const totalLectures = lessons.filter((l) => l.kind === 'recorded').length;

  ok(res, {
    student,
    enrollments,
    payments,
    tests: testScores,
    attendance: { held: liveHeld, attended: attendedCount, percent: liveHeld ? Math.round((attendedCount / liveHeld) * 100) : null },
    progress: { completedLectures, totalLectures, percent: totalLectures ? Math.round((completedLectures / totalLectures) * 100) : null },
    certificates: (student.courses ?? []).filter((c: any) => c.title).map((c: any) => ({
      course: c.title,
      eligible: totalLectures > 0 && completedLectures >= totalLectures,
      status: totalLectures > 0 && completedLectures >= totalLectures ? 'Eligible' : 'In Progress',
    })),
  });
});

adminStudentRoutes.post('/', requirePermission('students.manage'), validate(studentCreateSchema), async (req, res) => {
  const { password, rollNumber, ...rest } = req.body;
  await validateDuplicateStudent({ email: rest.email, mobile: rest.mobile, rollNumber });
  const rawPass = password || `Udx${randomBytes(6).toString('hex')}7`;
  const student = await User.create({
    ...rest,
    ...(rollNumber ? { rollNumber: rollNumber.toUpperCase() } : {}),
    role: 'student',
    passwordHash: await hashPassword(rawPass),
  });
  if (rest.batches?.length) {
    await Batch.updateMany({ _id: { $in: rest.batches }, status: { $in: ['active', 'upcoming'] } }, { $addToSet: { students: student._id } });
  }
  for (const cId of rest.courses ?? []) {
    await enrollStudent({ studentId: student._id, courseId: cId, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
  }
  await recordAudit({
    req, action: 'student.create', resourceType: 'student', resourceId: student.id,
    summary: `Added student ${student.name} (${student.rollNumber ?? student.email})`,
  });
  created(res, student, 'Student added.');
});

adminStudentRoutes.put('/:id', requirePermission('students.manage'), validate(studentUpdateSchema), async (req, res) => {
  const student = isValidObjectId(String(req.params.id)) ? await User.findOne({ _id: String(req.params.id), role: 'student' }) : null;
  if (!student) throw notFound('Student');
  const { rollNumber, ...rest } = req.body;
  await validateDuplicateStudent({ email: rest.email, mobile: rest.mobile || undefined, rollNumber }, student._id);
  const oldBatches = (student.batches ?? []).map(String);
  const newBatches = (rest.batches ?? []) as string[];
  const addedBatches = newBatches.filter((b) => !oldBatches.includes(b));
  const removedBatches = oldBatches.filter((b) => !newBatches.includes(b));

  student.set(rest);
  if (rollNumber) student.rollNumber = rollNumber.toUpperCase();
  await student.save();
  await syncStudentEnrollmentsFromArrays(student._id, rest.courses ?? [], req.user!._id);

  if (addedBatches.length) {
    await Batch.updateMany({ _id: { $in: addedBatches }, status: { $in: ['active', 'upcoming'] } }, { $addToSet: { students: student._id } });
  }
  if (removedBatches.length) {
    await Batch.updateMany({ _id: { $in: removedBatches } }, { $pull: { students: student._id } });
  }
  if (!student.isActive) await Session.deleteMany({ user: student._id });

  await recordAudit({
    req, action: 'student.update', resourceType: 'student', resourceId: student.id,
    summary: `Updated student ${student.name}`,
  });
  ok(res, student, 'Student saved.');
});

adminStudentRoutes.post('/:id/reset-password', requirePermission('students.manage'), validate(adminResetPasswordSchema), async (req, res) => {
  const student = isValidObjectId(String(req.params.id)) ? await User.findOne({ _id: String(req.params.id), role: 'student' }) : null;
  if (!student) throw notFound('Student');
  await setPassword(student, req.body.password);
  await recordAudit({
    req, action: 'student.reset_password', resourceType: 'student', resourceId: student.id,
    summary: `Reset password for student ${student.name}`,
  });
  ok(res, null, 'Student password updated.');
});

adminStudentRoutes.post('/bulk', requirePermission('students.manage'), validate(bulkSchema), async (req, res) => {
  const { ids, action, courseId, batchId } = req.body;
  if (action === 'activate') await User.updateMany({ _id: { $in: ids }, role: 'student' }, { isActive: true, archivedAt: null });
  else if (action === 'deactivate') {
    await User.updateMany({ _id: { $in: ids }, role: 'student' }, { isActive: false });
    await Session.deleteMany({ user: { $in: ids } });
  } else if (action === 'archive') {
    await User.updateMany({ _id: { $in: ids }, role: 'student' }, { isActive: false, archivedAt: new Date() });
    await Session.deleteMany({ user: { $in: ids } });
  } else if (action === 'assign_course' && courseId) {
    for (const sId of ids) {
      await enrollStudent({ studentId: sId, courseId, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
    }
  } else if (action === 'assign_batch' && batchId) {
    const batch = await Batch.findById(batchId);
    if (!batch) throw notFound('Batch');
    if (batch.status === 'archived' || batch.status === 'completed') throw new AppError(400, 'BATCH_INACTIVE', 'Cannot assign students to an inactive batch.');
    const existing = new Set(batch.students.map(String));
    const toAdd = ids.filter((id: string) => !existing.has(id));
    if (existing.size + toAdd.length > batch.capacity) {
      throw new AppError(409, 'BATCH_FULL', `Batch "${batch.name}" only has ${batch.capacity - existing.size} seats remaining.`);
    }
    for (const sId of ids) {
      await enrollStudent({ studentId: sId, courseId: batch.course, batchId: batch._id, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
    }
  }
  await recordAudit({
    req, action: `student.bulk_${action}`, resourceType: 'student',
    summary: `Bulk ${action} on ${ids.length} student(s)`, metadata: { ids, courseId, batchId },
  });
  ok(res, { updated: ids.length }, 'Bulk action completed.');
});

adminStudentRoutes.post('/import', requirePermission('students.manage'), validate(importSchema), async (req, res) => {
  const results = { imported: 0, skipped: [] as { row: number; email: string; reason: string }[] };
  for (let i = 0; i < req.body.rows.length; i++) {
    const raw = req.body.rows[i];
    const parsed = importRowSchema.safeParse(raw);
    if (!parsed.success) {
      results.skipped.push({
        row: i + 1,
        email: String(raw?.email ?? ''),
        reason: parsed.error.issues[0]?.message ?? 'Invalid record',
      });
      continue;
    }
    const row = parsed.data;
    try {
      await validateDuplicateStudent({ email: row.email, mobile: row.mobile, rollNumber: row.rollNumber });
      const createdStudent = await User.create({
        name: row.name,
        email: row.email,
        mobile: row.mobile,
        currentClass: row.currentClass ?? '',
        ...(row.rollNumber ? { rollNumber: row.rollNumber.toUpperCase() } : {}),
        courses: row.courseId ? [row.courseId] : [],
        role: 'student',
        passwordHash: await hashPassword(`Udx${randomBytes(6).toString('hex')}7`),
      });
      if (row.courseId) {
        await enrollStudent({ studentId: createdStudent._id, courseId: row.courseId, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
      }
      results.imported++;
    } catch (err: any) {
      results.skipped.push({ row: i + 1, email: row.email, reason: err?.message ?? 'Invalid record' });
    }
  }
  await recordAudit({
    req, action: 'student.import', resourceType: 'student',
    summary: `Imported ${results.imported} student(s), skipped ${results.skipped.length}`,
  });
  ok(res, results, `Imported ${results.imported} student(s).`);
});

adminStudentRoutes.post('/:id/restore', requirePermission('students.manage'), async (req, res) => {
  const student = isValidObjectId(String(req.params.id)) ? await User.findOne({ _id: String(req.params.id), role: 'student' }) : null;
  if (!student) throw notFound('Student');
  student.archivedAt = null;
  student.isActive = true;
  await student.save();
  await recordAudit({
    req, action: 'student.restore', resourceType: 'student', resourceId: student.id,
    summary: `Restored archived student ${student.name}`,
  });
  ok(res, student, 'Student restored.');
});

adminStudentRoutes.delete('/:id', requirePermission('students.manage'), async (req, res) => {
  const student = isValidObjectId(String(req.params.id)) ? await User.findOne({ _id: String(req.params.id), role: 'student' }) : null;
  if (!student) throw notFound('Student');
  const [hasTests, hasProgress, hasPayments] = await Promise.all([
    TestAttempt.exists({ user: student._id }),
    LessonProgress.exists({ user: student._id }),
    PaymentOrder.exists({ student: student._id }),
  ]);
  await Session.deleteMany({ user: student._id });
  if (hasTests || hasProgress || hasPayments) {
    // Academic and payment records are preserved via soft archive.
    student.isActive = false;
    student.archivedAt = new Date();
    await student.save();
    await recordAudit({
      req, action: 'student.archive', resourceType: 'student', resourceId: student.id,
      summary: `Archived student ${student.name} (academic/payment records preserved)`,
    });
    return ok(res, { archived: true }, 'Student archived to preserve academic and payment records.');
  }
  await Batch.updateMany({ students: student._id }, { $pull: { students: student._id } });
  await student.deleteOne();
  await recordAudit({
    req, action: 'student.delete', resourceType: 'student', resourceId: student.id,
    summary: `Deleted student ${student.name}`,
  });
  ok(res, { archived: false }, 'Student deleted.');
});
