import { isValidObjectId, type Types } from 'mongoose';
import type { EnrollmentSource, EnrollmentStatus } from '../../shared/index.js';
import { AppError, notFound } from '../../utils/http.js';
import { Batch } from '../batches/batch.model.js';
import { Course } from '../catalogue/catalogue.models.js';
import { User } from '../users/user.model.js';
import { Enrollment } from './enrollment.model.js';

export interface EnrollInput {
  studentId: string | Types.ObjectId;
  courseId: string | Types.ObjectId;
  batchId?: string | Types.ObjectId | null;
  source?: EnrollmentSource;
  status?: EnrollmentStatus;
  grantedBy?: string | Types.ObjectId | null;
  paymentOrderId?: string | Types.ObjectId | null;
  startsAt?: Date | null;
  expiresAt?: Date | null;
  notes?: string;
  metadata?: Record<string, unknown>;
}

export async function enrollStudent(input: EnrollInput) {
  const sId = String(input.studentId);
  const cId = String(input.courseId);
  const bId = input.batchId && isValidObjectId(String(input.batchId)) ? String(input.batchId) : null;

  const [student, course] = await Promise.all([
    User.findOne({ _id: sId, role: 'student', archivedAt: null }).select('_id isActive name'),
    Course.findById(cId).select('_id title'),
  ]);
  if (!student) throw notFound('Student');
  if (!student.isActive) throw new AppError(400, 'STUDENT_INACTIVE', 'Cannot enroll an inactive student.');
  if (!course) throw notFound('Course');

  if (bId) {
    const batch = await Batch.findById(bId);
    if (!batch) throw notFound('Batch');
    if (String(batch.course) !== cId) {
      throw new AppError(422, 'BATCH_COURSE_MISMATCH', 'Selected batch does not belong to this course.');
    }
    if (batch.status === 'archived' || batch.status === 'completed') {
      throw new AppError(400, 'BATCH_INACTIVE', 'Cannot enroll students into an inactive or archived batch.');
    }
    const alreadyInBatch = batch.students.some((s) => String(s) === sId);
    if (!alreadyInBatch && batch.students.length >= batch.capacity) {
      throw new AppError(409, 'BATCH_FULL', `Batch "${batch.name}" is at full capacity (${batch.capacity}).`);
    }
    if (!alreadyInBatch) {
      await Batch.updateOne({ _id: batch._id }, { $addToSet: { students: student._id } });
    }
    await User.updateOne({ _id: student._id }, { $addToSet: { batches: batch._id } });
  }

  const desiredStatus = input.status ?? 'active';
  let enrollment = await Enrollment.findOne({ student: student._id, course: course._id, status: 'active' });
  if (!enrollment && desiredStatus === 'active') {
    enrollment = await Enrollment.create({
      student: student._id,
      course: course._id,
      batch: bId,
      status: 'active',
      source: input.source ?? 'admin',
      enrolledAt: new Date(),
      startsAt: input.startsAt ?? null,
      expiresAt: input.expiresAt ?? null,
      grantedBy: input.grantedBy ?? null,
      paymentOrder: input.paymentOrderId ?? null,
      notes: input.notes ?? '',
      metadata: input.metadata ?? {},
    });
  } else if (enrollment) {
    if (bId) enrollment.batch = bId as any;
    if (input.expiresAt !== undefined) enrollment.expiresAt = input.expiresAt;
    if (input.notes) enrollment.notes = input.notes;
    if (input.paymentOrderId) enrollment.paymentOrder = input.paymentOrderId as any;
    if (desiredStatus !== 'active') {
      enrollment.status = desiredStatus;
      if (desiredStatus === 'completed') enrollment.completedAt = new Date();
      if (desiredStatus === 'revoked') enrollment.revokedAt = new Date();
    }
    await enrollment.save();
  } else {
    enrollment = await Enrollment.create({
      student: student._id,
      course: course._id,
      batch: bId,
      status: desiredStatus,
      source: input.source ?? 'admin',
      enrolledAt: new Date(),
      startsAt: input.startsAt ?? null,
      expiresAt: input.expiresAt ?? null,
      completedAt: desiredStatus === 'completed' ? new Date() : null,
      revokedAt: desiredStatus === 'revoked' ? new Date() : null,
      grantedBy: input.grantedBy ?? null,
      paymentOrder: input.paymentOrderId ?? null,
      notes: input.notes ?? '',
      metadata: input.metadata ?? {},
    });
  }

  if (desiredStatus === 'active' || desiredStatus === 'completed') {
    await User.updateOne({ _id: student._id }, { $addToSet: { courses: course._id } });
  } else {
    await User.updateOne({ _id: student._id }, { $pull: { courses: course._id } });
  }
  return enrollment;
}

export async function revokeEnrollment(opts: {
  enrollmentId?: string;
  studentId?: string;
  courseId?: string;
  revokedBy?: string | Types.ObjectId | null;
  reason?: string;
}) {
  const doc = opts.enrollmentId
    ? await Enrollment.findById(opts.enrollmentId)
    : await Enrollment.findOne({ student: opts.studentId, course: opts.courseId, status: { $in: ['active', 'completed'] } });

  if (doc) {
    doc.status = 'revoked';
    doc.revokedAt = new Date();
    doc.revokedBy = (opts.revokedBy as any) ?? null;
    if (opts.reason) doc.notes = opts.reason;
    await doc.save();

    await User.updateOne(
      { _id: doc.student },
      { $pull: { courses: doc.course, ...(doc.batch ? { batches: doc.batch } : {}) } },
    );
    if (doc.batch) {
      await Batch.updateOne({ _id: doc.batch }, { $pull: { students: doc.student } });
    }
    return doc;
  }

  if (opts.studentId && opts.courseId) {
    await User.updateOne({ _id: opts.studentId }, { $pull: { courses: opts.courseId } });
    return await Enrollment.create({
      student: opts.studentId as any,
      course: opts.courseId as any,
      status: 'revoked',
      source: 'admin',
      revokedAt: new Date(),
      revokedBy: (opts.revokedBy as any) ?? null,
      notes: opts.reason ?? 'Revoked',
    });
  }
  throw notFound('Enrollment');
}

/** Called when a student is removed from a batch so course access does not remain orphaned. */
export async function syncStudentAccessAfterBatchRemoval(studentId: string | Types.ObjectId, batch: { _id: Types.ObjectId; course: Types.ObjectId }, revokedBy?: string | Types.ObjectId | null) {
  const otherBatch = await Batch.exists({
    _id: { $ne: batch._id },
    course: batch.course,
    students: studentId,
    status: { $in: ['active', 'upcoming'] },
  });
  if (otherBatch) {
    await Enrollment.updateMany(
      { student: studentId, course: batch.course, batch: batch._id, status: 'active' },
      { batch: null },
    );
    return;
  }

  // If the active enrollment was created for this batch (or admin/payment), check whether it's batch-bound or standalone.
  const active = await Enrollment.findOne({ student: studentId, course: batch.course, status: 'active' });
  if (active && active.batch && String(active.batch) === String(batch._id)) {
    active.status = 'revoked';
    active.revokedAt = new Date();
    active.revokedBy = (revokedBy as any) ?? null;
    await active.save();
    await User.updateOne({ _id: studentId }, { $pull: { courses: batch.course } });
  } else if (!active) {
    // Legacy user without Enrollment record whose access came from this batch: revoke User.courses too.
    await User.updateOne({ _id: studentId }, { $pull: { courses: batch.course } });
  }
}

export async function syncStudentEnrollmentsFromArrays(
  studentId: string | Types.ObjectId,
  desiredCourseIds: string[],
  grantedBy?: string | Types.ObjectId | null,
) {
  const existingActive = await Enrollment.find({ student: studentId, status: 'active' });
  const existingIds = new Set(existingActive.map((e) => String(e.course)));
  const desiredSet = new Set(desiredCourseIds.map(String));

  for (const cId of desiredSet) {
    if (!existingIds.has(cId)) {
      await enrollStudent({ studentId, courseId: cId, source: 'admin', grantedBy });
    }
  }
  for (const e of existingActive) {
    if (!desiredSet.has(String(e.course))) {
      await revokeEnrollment({ enrollmentId: String(e._id), revokedBy: grantedBy, reason: 'Removed from student course assignments' });
    }
  }
}

export async function migrateLegacyEnrollments(opts: { dryRun?: boolean } = {}) {
  const dryRun = opts.dryRun ?? true;
  const report = {
    dryRun,
    studentsScanned: 0,
    batchesScanned: 0,
    validCoursesFound: 0,
    skippedInvalidCourse: 0,
    skippedInvalidStudent: 0,
    alreadyMigrated: 0,
    created: 0,
    errors: [] as string[],
  };

  const [students, courses, batches] = await Promise.all([
    User.find({ role: 'student' }).select('_id courses batches createdAt'),
    Course.find({}).select('_id'),
    Batch.find({}).select('_id course students status'),
  ]);
  const courseSet = new Set(courses.map((c) => String(c._id)));
  const studentSet = new Set(students.map((s) => String(s._id)));

  // Map student+course -> active batch if any
  const batchByPair = new Map<string, string>();
  for (const b of batches) {
    report.batchesScanned++;
    if (!courseSet.has(String(b.course))) continue;
    for (const sid of b.students ?? []) {
      if (!studentSet.has(String(sid))) { report.skippedInvalidStudent++; continue; }
      batchByPair.set(`${sid}:${b.course}`, String(b._id));
    }
  }

  for (const s of students) {
    report.studentsScanned++;
    const candidateCourses = new Set<string>((s.courses ?? []).map(String));
    for (const [pair] of batchByPair) {
      if (pair.startsWith(`${s._id}:`)) candidateCourses.add(pair.split(':')[1]);
    }
    for (const cId of candidateCourses) {
      if (!courseSet.has(cId)) { report.skippedInvalidCourse++; continue; }
      report.validCoursesFound++;
      const exists = await Enrollment.exists({ student: s._id, course: cId });
      if (exists) { report.alreadyMigrated++; continue; }
      if (!dryRun) {
        try {
          await Enrollment.create({
            student: s._id,
            course: cId,
            batch: (batchByPair.get(`${s._id}:${cId}`) as any) ?? null,
            status: 'active',
            source: 'migration',
            enrolledAt: s.get('createdAt') ?? new Date(),
            metadata: { migratedAt: new Date().toISOString() },
          });
          report.created++;
        } catch (err: any) {
          report.errors.push(`${s._id}/${cId}: ${err?.message ?? 'unknown'}`);
        }
      } else {
        report.created++;
      }
    }
  }
  return report;
}

/** Auto-enrolls one active student in all published free courses (duplicate-safe, skips revoked). */
export async function autoEnrollFreeCourses(studentId: string | Types.ObjectId): Promise<number> {
  const freeCourses = await Course.find({
    isFree: true,
    isPublished: true,
    status: { $nin: ['draft', 'archived'] },
    enrollmentType: { $ne: 'restricted' },
  }).select('_id');
  if (!freeCourses.length) return 0;

  let enrolled = 0;
  for (const c of freeCourses) {
    const existing = await Enrollment.exists({
      student: studentId,
      course: c._id,
      status: { $in: ['active', 'completed', 'revoked'] },
    });
    if (existing) continue;
    try {
      await enrollStudent({
        studentId,
        courseId: c._id,
        source: 'free',
        notes: 'Auto-enrolled in free course',
      });
      enrolled += 1;
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }
  return enrolled;
}

/** Backfills all existing active students into one newly freed course. */
export async function autoEnrollExistingStudentsForCourse(courseId: string | Types.ObjectId): Promise<number> {
  const students = await User.find({ role: 'student', isActive: true, archivedAt: null }).select('_id');
  let count = 0;
  for (const s of students) {
    const existing = await Enrollment.exists({
      student: s._id,
      course: courseId,
      status: { $in: ['active', 'completed', 'revoked'] },
    });
    if (existing) continue;
    try {
      await enrollStudent({
        studentId: s._id,
        courseId,
        source: 'free',
        notes: 'Auto-enrolled in free course',
      });
      count += 1;
    } catch (err: any) {
      if (err?.code !== 11000) throw err;
    }
  }
  return count;
}
