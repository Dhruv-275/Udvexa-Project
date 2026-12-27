import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Types } from 'mongoose';
import { env } from '../config/env.js';
import { hasPermission, isStaffUser } from '../middleware/auth.js';
import { Batch } from '../modules/batches/batch.model.js';
import { Enrollment } from '../modules/enrollments/enrollment.model.js';
import type { UserDoc } from '../modules/users/user.model.js';

const STREAM_TTL_SECONDS = 2 * 60 * 60;

/** Checks whether a student holds an active, non-expired enrollment in a course (with safe legacy fallback). */
export async function hasActiveEnrollment(user: Pick<UserDoc, '_id' | 'role' | 'courses' | 'isActive' | 'archivedAt'>, courseId: unknown): Promise<boolean> {
  if (!user.isActive || user.archivedAt) return false;
  if (user.role !== 'student') return false;

  const now = new Date();
  const enrollment = await Enrollment.findOne({ student: user._id, course: courseId as Types.ObjectId })
    .sort({ createdAt: -1 })
    .select('status startsAt expiresAt batch');

  if (enrollment) {
    if (enrollment.status !== 'active' && enrollment.status !== 'completed') return false;
    if (enrollment.startsAt && enrollment.startsAt > now) return false;
    if (enrollment.expiresAt && enrollment.expiresAt <= now) return false;
    if (enrollment.batch) {
      const b = await Batch.findById(enrollment.batch).select('status');
      if (b && (b.status === 'archived')) return false;
    }
    return true;
  }

  // Safe fallback for pre-migration accounts that have not yet run enrollment backfill.
  return (user.courses ?? []).some((c) => String(c) === String(courseId));
}

export async function canAccessCourse(
  user: UserDoc | undefined,
  course: { _id: unknown; isPublished?: boolean; status?: string; visibility?: string },
): Promise<boolean> {
  if (user && isStaffUser(user)) {
    return hasPermission(user, 'courses.view', 'courses.manage', 'classes.view', 'lectures.view');
  }
  const published = course.isPublished !== false && course.status !== 'draft' && course.status !== 'archived';
  if (!published) return false;
  if (course.visibility === 'private') {
    if (!user) return false;
    return hasActiveEnrollment(user, course._id);
  }
  return true;
}

export async function canAccessLesson(
  user: UserDoc | undefined,
  lesson: { isFree?: boolean; isPublished?: boolean; course: unknown },
  course?: { _id: unknown; isPublished?: boolean; status?: string },
): Promise<boolean> {
  if (user && isStaffUser(user)) {
    return hasPermission(user, 'classes.view', 'lectures.view', 'tests.view', 'courses.view');
  }
  if (lesson.isPublished === false) return false;
  if (course && (course.isPublished === false || course.status === 'draft' || course.status === 'archived')) return false;
  if (lesson.isFree) return true;
  if (!user) return false;
  return hasActiveEnrollment(user, lesson.course);
}

export async function canAccessTest(
  user: UserDoc | undefined,
  test: { isFree?: boolean; isPublished?: boolean; course: unknown },
): Promise<boolean> {
  if (!user || user.role !== 'student') return false;
  if (test.isPublished === false) return false;
  if (test.isFree) return true;
  return hasActiveEnrollment(user, test.course);
}

export async function canAccessStudyMaterial(
  user: UserDoc | undefined,
  material: { isPublished?: boolean; archivedAt?: Date | null; course?: unknown; batch?: unknown },
): Promise<boolean> {
  if (user && isStaffUser(user)) {
    return hasPermission(user, 'materials.view', 'materials.manage');
  }
  if (!material.isPublished || material.archivedAt) return false;
  if (!material.course) return true;
  if (!user) return false;
  const enrolled = await hasActiveEnrollment(user, material.course);
  if (!enrolled) return false;
  if (material.batch) {
    const inBatch = (user.batches ?? []).some((b) => String(b) === String(material.batch));
    const batchDoc = await Batch.exists({ _id: material.batch, students: user._id });
    return inBatch || Boolean(batchDoc);
  }
  return true;
}

/** Short-lived HMAC playback token bound to one media asset and one user so native <video> Range requests stay protected. */
export function createScopedMediaToken(assetId: string, userId: string, ttlSeconds = STREAM_TTL_SECONDS): string {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const payload = `${assetId}.${userId}.${exp}`;
  const sig = createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('base64url');
  return `${userId}.${exp}.${sig}`;
}

export function verifyMediaToken(assetId: string, token: string): { userId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [userId, expStr, sig] = parts;
  const exp = Number.parseInt(expStr, 10);
  if (!userId || !expStr || !sig || Number.isNaN(exp) || exp < Math.floor(Date.now() / 1000)) return null;
  const payload = `${assetId}.${userId}.${exp}`;
  const expected = createHmac('sha256', env.JWT_ACCESS_SECRET).update(payload).digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  return { userId };
}
