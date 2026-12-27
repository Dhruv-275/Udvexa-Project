import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { batchSchema } from '../../shared/index.js';
import { hasPermission, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Course } from '../catalogue/catalogue.models.js';
import { enrollStudent, syncStudentAccessAfterBatchRemoval } from '../enrollments/enrollment.service.js';
import { Lesson, LessonProgress, TestAttempt } from '../lessons/lesson.routes.js';
import { User } from '../users/user.model.js';
import { Batch } from './batch.model.js';

export const adminBatchRoutes = Router();

const load = async (id: string) => {
  const doc = isValidObjectId(id)
    ? await Batch.findById(id)
        .populate({ path: 'course', select: 'title slug classLevel' })
        .populate({ path: 'teachers', select: 'name email qualification specialization' })
        .populate({ path: 'students', select: 'name email mobile rollNumber currentClass isActive' })
    : null;
  if (!doc) throw notFound('Batch');
  return doc;
};

adminBatchRoutes.get('/', requirePermission('batches.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const where: Record<string, unknown> = {};
  const course = queryString(req.query.course);
  const status = queryString(req.query.status);
  const q = queryString(req.query.q);
  if (course && isValidObjectId(course)) where.course = course;
  if (status) where.status = status;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ name: rx }, { academicSession: rx }];
  }
  // Teachers without full batch management only see batches they are assigned to.
  if (req.user!.role === 'teacher' && !hasPermission(req.user, 'batches.manage')) {
    where.teachers = req.user!._id;
  }

  const [items, total] = await Promise.all([
    Batch.find(where)
      .populate({ path: 'course', select: 'title slug classLevel' })
      .populate({ path: 'teachers', select: 'name email' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Batch.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminBatchRoutes.get('/:id', requirePermission('batches.view'), async (req, res) => {
  const doc = await load(String(req.params.id));
  if (req.user!.role === 'teacher' && !hasPermission(req.user, 'batches.manage')) {
    const assigned = (doc.teachers ?? []).some((t: any) => String(t._id ?? t) === req.user!.id);
    if (!assigned) throw new AppError(403, 'FORBIDDEN', 'You can only view batches assigned to you.');
  }
  ok(res, doc);
});

adminBatchRoutes.post('/', requirePermission('batches.manage'), validate(batchSchema), async (req, res) => {
  const data = req.body;
  if (!(await Course.exists({ _id: data.course }))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Choose a valid course.', [{ field: 'course', message: 'Choose a valid course' }]);
  }
  if (data.students.length > data.capacity) {
    throw new AppError(422, 'BATCH_FULL', `Students (${data.students.length}) exceed batch capacity (${data.capacity}).`);
  }
  const batch = await Batch.create(data);
  if (data.students.length) {
    for (const sId of data.students) {
      await enrollStudent({ studentId: sId, courseId: batch.course, batchId: batch._id, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
    }
  }
  if (data.teachers.length) {
    await User.updateMany(
      { _id: { $in: data.teachers } },
      { $addToSet: { batches: batch._id, assignedCourses: batch.course } },
    );
  }
  await recordAudit({
    req, action: 'batch.create', resourceType: 'batch', resourceId: String(batch._id),
    summary: `Created batch "${batch.name}"`, metadata: { course: data.course, capacity: data.capacity },
  });
  created(res, await load(String(batch._id)), 'Batch created.');
});

adminBatchRoutes.put('/:id', requirePermission('batches.manage'), validate(batchSchema), async (req, res) => {
  const existing = await Batch.findById(String(req.params.id));
  if (!existing) throw notFound('Batch');
  const data = req.body;
  if (!(await Course.exists({ _id: data.course }))) {
    throw new AppError(422, 'VALIDATION_ERROR', 'Choose a valid course.', [{ field: 'course', message: 'Choose a valid course' }]);
  }
  if (data.students.length > data.capacity) {
    throw new AppError(422, 'BATCH_FULL', `Cannot assign ${data.students.length} students when capacity is ${data.capacity}.`);
  }

  const oldStudents = existing.students.map((s) => String(s));
  const newStudents = data.students as string[];
  const addedStudents = newStudents.filter((id) => !oldStudents.includes(id));
  const removedStudents = oldStudents.filter((id) => !newStudents.includes(id));

  if (addedStudents.length && (data.status === 'archived' || data.status === 'completed')) {
    throw new AppError(400, 'BATCH_INACTIVE', 'Cannot add students to an inactive or archived batch.');
  }

  existing.set(data);
  await existing.save();

  if (addedStudents.length) {
    for (const sId of addedStudents) {
      await enrollStudent({ studentId: sId, courseId: existing.course, batchId: existing._id, source: 'admin', grantedBy: req.user!._id }).catch(() => {});
    }
  }
  if (removedStudents.length) {
    await User.updateMany(
      { _id: { $in: removedStudents } },
      { $pull: { batches: existing._id } },
    );
    for (const sId of removedStudents) {
      await syncStudentAccessAfterBatchRemoval(sId, existing, req.user!._id);
    }
  }
  if (data.teachers.length) {
    await User.updateMany(
      { _id: { $in: data.teachers } },
      { $addToSet: { batches: existing._id, assignedCourses: existing.course } },
    );
  }

  await recordAudit({
    req, action: 'batch.update', resourceType: 'batch', resourceId: String(existing._id),
    summary: `Updated batch "${existing.name}"`,
  });
  ok(res, await load(String(existing._id)), 'Batch saved.');
});

const batchStudentSchema = z.object({
  studentId: z.string().regex(/^[a-f\d]{24}$/i, 'Choose a valid student'),
});

adminBatchRoutes.post('/:id/students', requirePermission('batches.manage'), validate(batchStudentSchema), async (req, res) => {
  const batch = await Batch.findById(String(req.params.id));
  if (!batch) throw notFound('Batch');
  if (batch.status === 'archived' || batch.status === 'completed') {
    throw new AppError(400, 'BATCH_INACTIVE', 'Cannot enroll students into an inactive or archived batch.');
  }
  const { studentId } = req.body;
  const student = await User.findOne({ _id: studentId, role: 'student', archivedAt: null });
  if (!student) throw notFound('Student');
  if (!student.isActive) throw new AppError(400, 'STUDENT_INACTIVE', 'Cannot enroll an inactive student.');

  const already = batch.students.some((s) => String(s) === studentId);
  if (!already && batch.students.length >= batch.capacity) {
    throw new AppError(409, 'BATCH_FULL', `Batch "${batch.name}" is at full capacity (${batch.capacity}).`);
  }
  await enrollStudent({
    studentId: student._id,
    courseId: batch.course,
    batchId: batch._id,
    source: 'admin',
    grantedBy: req.user!._id,
  });
  await recordAudit({
    req, action: 'batch.enroll_student', resourceType: 'batch', resourceId: String(batch._id),
    summary: `Enrolled ${student.name} into batch "${batch.name}"`,
  });
  ok(res, await load(String(batch._id)), 'Student added to batch.');
});

adminBatchRoutes.delete('/:id/students/:studentId', requirePermission('batches.manage'), async (req, res) => {
  const batch = await Batch.findById(String(req.params.id));
  if (!batch) throw notFound('Batch');
  const studentId = String(req.params.studentId);
  batch.students = batch.students.filter((s) => String(s) !== studentId) as any;
  await batch.save();
  await User.updateOne({ _id: studentId }, { $pull: { batches: batch._id } });
  await syncStudentAccessAfterBatchRemoval(studentId, batch, req.user!._id);
  await recordAudit({
    req, action: 'batch.remove_student', resourceType: 'batch', resourceId: String(batch._id),
    summary: `Removed student ${studentId} from batch "${batch.name}"`,
  });
  ok(res, await load(String(batch._id)), 'Student removed from batch.');
});

adminBatchRoutes.get('/:id/performance', requirePermission('batches.view'), async (req, res) => {
  const batch = await load(String(req.params.id));
  const studentIds = batch.students.map((s: any) => s._id ?? s);
  const courseId = (batch.course as any)?._id ?? batch.course;
  const lessons = await Lesson.find({ course: courseId, isPublished: true }).select('kind title startsAt durationMinutes questions marksCorrect');
  const testIds = lessons.filter((l) => l.kind === 'test').map((l) => l._id);
  const liveIds = lessons.filter((l) => l.kind === 'live' && l.startsAt && l.startsAt.getTime() < Date.now()).map((l) => l._id);

  const [attempts, attended] = await Promise.all([
    testIds.length && studentIds.length ? TestAttempt.find({ lesson: { $in: testIds }, user: { $in: studentIds }, submittedAt: { $ne: null } }) : [],
    liveIds.length && studentIds.length ? LessonProgress.countDocuments({ lesson: { $in: liveIds }, user: { $in: studentIds }, attendedLive: true }) : 0,
  ]);
  const testMap = new Map(lessons.map((l) => [String(l._id), l]));
  const percents = attempts.map((a) => {
    const t = testMap.get(String(a.lesson));
    const total = t ? t.questions.length * t.marksCorrect : 0;
    return total ? (a.score / total) * 100 : 0;
  });
  const avgScore = percents.length ? Math.round((percents.reduce((n, x) => n + x, 0) / percents.length) * 10) / 10 : null;
  const expectedAttendance = liveIds.length * studentIds.length;
  const attendanceRate = expectedAttendance ? Math.round((attended / expectedAttendance) * 100) : null;

  ok(res, {
    batchId: String(batch._id),
    studentsCount: studentIds.length,
    capacity: batch.capacity,
    testsSubmitted: attempts.length,
    averageScorePercent: avgScore,
    attendancePercent: attendanceRate,
  });
});

adminBatchRoutes.delete('/:id', requirePermission('batches.manage'), async (req, res) => {
  const batch = await Batch.findById(String(req.params.id));
  if (!batch) throw notFound('Batch');
  const affectedStudents = [...batch.students];
  await User.updateMany({ batches: batch._id }, { $pull: { batches: batch._id } });
  await batch.deleteOne();
  for (const sId of affectedStudents) {
    await syncStudentAccessAfterBatchRemoval(sId, batch, req.user!._id);
  }
  await recordAudit({
    req, action: 'batch.delete', resourceType: 'batch', resourceId: String(batch._id),
    summary: `Deleted batch "${batch.name}"`,
  });
  ok(res, null, 'Batch deleted.');
});
