import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { enrollmentCreateSchema, enrollmentUpdateSchema } from '../../shared/index.js';
import { requireAuth, requirePermission, requireRole, requireStudent } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Batch } from '../batches/batch.model.js';
import { Course } from '../catalogue/catalogue.models.js';
import { User } from '../users/user.model.js';
import { Enrollment } from './enrollment.model.js';
import { enrollStudent, migrateLegacyEnrollments, revokeEnrollment } from './enrollment.service.js';

export const adminEnrollmentRoutes = Router();
export const studentEnrollmentRoutes = Router();

const populateEnrollment = [
  { path: 'student', select: 'name email mobile rollNumber currentClass isActive' },
  { path: 'course', select: 'title slug classLevel' },
  { path: 'batch', select: 'name status academicSession' },
];

adminEnrollmentRoutes.get('/', requirePermission('students.view', 'courses.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 25));
  const where: Record<string, unknown> = {};
  const student = queryString(req.query.student);
  const course = queryString(req.query.course);
  const batch = queryString(req.query.batch);
  const status = queryString(req.query.status);
  const source = queryString(req.query.source);
  if (student && isValidObjectId(student)) where.student = student;
  if (course && isValidObjectId(course)) where.course = course;
  if (batch && isValidObjectId(batch)) where.batch = batch;
  if (status) where.status = status;
  if (source) where.source = source;

  const [items, total] = await Promise.all([
    Enrollment.find(where).populate(populateEnrollment).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Enrollment.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminEnrollmentRoutes.post('/', requirePermission('students.manage', 'courses.manage'), validate(enrollmentCreateSchema), async (req, res) => {
  const b = req.body;
  const doc = await enrollStudent({
    studentId: b.student,
    courseId: b.course,
    batchId: b.batch ?? null,
    status: b.status,
    source: b.source,
    startsAt: b.startsAt ? new Date(b.startsAt) : null,
    expiresAt: b.expiresAt ? new Date(b.expiresAt) : null,
    notes: b.notes,
    grantedBy: req.user!._id,
  });
  await recordAudit({
    req, action: 'enrollment.create', resourceType: 'enrollment', resourceId: doc.id,
    summary: `Enrolled student ${b.student} in course ${b.course}`,
  });
  const populated = await Enrollment.findById(doc._id).populate(populateEnrollment);
  created(res, populated, 'Enrollment saved.');
});

adminEnrollmentRoutes.patch('/:id', requirePermission('students.manage', 'courses.manage'), validate(enrollmentUpdateSchema), async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Enrollment.findById(id) : null;
  if (!doc) throw notFound('Enrollment');

  if (req.body.status === 'revoked') {
    const revoked = await revokeEnrollment({ enrollmentId: doc.id, revokedBy: req.user!._id, reason: req.body.notes });
    await recordAudit({
      req, action: 'enrollment.revoke', resourceType: 'enrollment', resourceId: doc.id,
      summary: `Revoked enrollment ${doc.id}`,
    });
    return ok(res, await Enrollment.findById(revoked._id).populate(populateEnrollment), 'Enrollment revoked.');
  }

  if (req.body.batch !== undefined) {
    if (req.body.batch && isValidObjectId(req.body.batch)) {
      const batch = await Batch.findById(req.body.batch);
      if (!batch || String(batch.course) !== String(doc.course)) {
        throw new AppError(422, 'BATCH_COURSE_MISMATCH', 'Batch does not belong to this course.');
      }
      if (batch.status === 'archived' || batch.status === 'completed') {
        throw new AppError(400, 'BATCH_INACTIVE', 'Cannot assign to an inactive batch.');
      }
      if (!batch.students.some((s) => String(s) === String(doc.student)) && batch.students.length >= batch.capacity) {
        throw new AppError(409, 'BATCH_FULL', `Batch "${batch.name}" is full.`);
      }
      await Batch.updateOne({ _id: batch._id }, { $addToSet: { students: doc.student } });
      await User.updateOne({ _id: doc.student }, { $addToSet: { batches: batch._id } });
      doc.batch = batch._id;
    } else {
      doc.batch = null;
    }
  }
  if (req.body.expiresAt !== undefined) doc.expiresAt = req.body.expiresAt ? new Date(req.body.expiresAt) : null;
  if (req.body.notes !== undefined) doc.notes = req.body.notes;
  if (req.body.status) {
    doc.status = req.body.status;
    if (req.body.status === 'active') {
      doc.revokedAt = null;
      await User.updateOne({ _id: doc.student }, { $addToSet: { courses: doc.course } });
    } else if (req.body.status === 'completed') {
      doc.completedAt = new Date();
      await User.updateOne({ _id: doc.student }, { $addToSet: { courses: doc.course } });
    } else if (req.body.status === 'expired') {
      await User.updateOne({ _id: doc.student }, { $pull: { courses: doc.course } });
    }
  }
  await doc.save();
  await recordAudit({
    req, action: 'enrollment.update', resourceType: 'enrollment', resourceId: doc.id,
    summary: `Updated enrollment ${doc.id} (${doc.status})`,
  });
  ok(res, await Enrollment.findById(doc._id).populate(populateEnrollment), 'Enrollment updated.');
});

const revokeMiddlewares = [
  requirePermission('students.manage', 'courses.manage'),
  validate(z.object({ reason: z.string().trim().max(500).optional() })),
] as const;

const handleRevoke = async (req: any, res: any) => {
  const id = String(req.params.id);
  if (!isValidObjectId(id)) throw notFound('Enrollment');
  const revoked = await revokeEnrollment({ enrollmentId: id, revokedBy: req.user!._id, reason: req.body.reason });
  await recordAudit({
    req, action: 'enrollment.revoke', resourceType: 'enrollment', resourceId: id,
    summary: `Revoked enrollment ${id}`,
  });
  ok(res, await Enrollment.findById(revoked._id).populate(populateEnrollment), 'Enrollment revoked.');
};

adminEnrollmentRoutes.post('/:id/revoke', ...revokeMiddlewares, handleRevoke);
adminEnrollmentRoutes.patch('/:id/revoke', ...revokeMiddlewares, handleRevoke);

adminEnrollmentRoutes.post('/migrate', requireRole('super_admin', 'admin'), validate(z.object({ dryRun: z.boolean().default(true) })), async (req, res) => {
  const report = await migrateLegacyEnrollments({ dryRun: req.body.dryRun });
  if (!req.body.dryRun) {
    await recordAudit({
      req, action: 'enrollment.migrate', resourceType: 'enrollment',
      summary: `Migrated ${report.created} legacy course enrollment(s)`,
      metadata: report,
    });
  }
  ok(res, report, req.body.dryRun ? 'Enrollment migration dry-run complete.' : 'Enrollment migration complete.');
});

studentEnrollmentRoutes.use(requireAuth, requireStudent);

studentEnrollmentRoutes.get('/', async (req, res) => {
  const items = await Enrollment.find({ student: req.user!._id })
    .populate({ path: 'course', select: 'title slug summary image artwork classLevel category', populate: { path: 'category', select: 'name slug' } })
    .populate({ path: 'batch', select: 'name academicSession status startDate endDate' })
    .sort({ enrolledAt: -1 });
  ok(res, items);
});

studentEnrollmentRoutes.post('/free', validate(z.object({
  courseId: z.string().trim().optional(),
  slug: z.string().trim().optional(),
}).refine((b) => Boolean(b.courseId || b.slug), 'Specify courseId or slug')), async (req, res) => {
  const { courseId, slug } = req.body;
  const course = courseId && isValidObjectId(courseId)
    ? await Course.findById(courseId)
    : slug
      ? await Course.findOne({ slug })
      : null;
  if (!course || course.isPublished === false || course.status === 'draft' || course.status === 'archived') {
    throw notFound('Course');
  }
  if (!course.isFree) {
    throw new AppError(403, 'PAYMENT_REQUIRED', 'This is a paid course. Complete payment or contact admissions to enroll.');
  }
  if (course.enrollmentType === 'restricted') {
    throw new AppError(403, 'ENROLLMENT_RESTRICTED', 'Enrollment for this course is managed by an administrator.');
  }

  const already = await Enrollment.findOne({ student: req.user!._id, course: course._id, status: { $in: ['active', 'completed'] } });
  const enrollment = already ?? await enrollStudent({
    studentId: req.user!._id,
    courseId: course._id,
    source: 'free',
    notes: 'Enrolled directly in free course',
  });

  ok(res, { enrolled: true, alreadyEnrolled: Boolean(already), enrollment, course: { id: course.id, slug: course.slug, title: course.title } },
    already ? 'You are already enrolled in this course.' : `Unlocked ${course.title} successfully!`);
});
