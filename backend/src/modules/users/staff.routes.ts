import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { adminCreateUserSchema, adminResetPasswordSchema, adminUpdateUserSchema, PERMISSIONS, STAFF_ROLES } from '../../shared/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { AuditLog } from '../audit/audit.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { hashPassword, setPassword } from '../auth/auth.service.js';
import { Session } from '../auth/session.model.js';
import { Batch } from '../batches/batch.model.js';
import { Lesson } from '../lessons/lesson.routes.js';
import { User } from './user.model.js';

export const adminStaffRoutes = Router();
export const adminTeacherRoutes = Router();

function assertRoleHierarchy(actorRole: string, targetRole: string, existingTargetRole?: string) {
  if (actorRole === 'super_admin') return;
  if (targetRole === 'super_admin' || existingTargetRole === 'super_admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only a Super Admin can create or modify Super Admin accounts.');
  }
  if (actorRole !== 'admin' && (targetRole === 'admin' || existingTargetRole === 'admin')) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin or Super Admin can manage Admin accounts.');
  }
}

const staffOnlySchema = adminCreateUserSchema.refine(
  (d) => (STAFF_ROLES as readonly string[]).includes(d.role),
  { path: ['role'], message: 'Choose a staff or teacher role' },
);
const staffUpdateSchema = adminUpdateUserSchema.refine(
  (d) => (STAFF_ROLES as readonly string[]).includes(d.role),
  { path: ['role'], message: 'Choose a staff or teacher role' },
);
const permissionsUpdateSchema = z.object({
  role: z.enum(STAFF_ROLES).optional(),
  permissions: z.array(z.enum(PERMISSIONS)),
});

adminStaffRoutes.get('/', requirePermission('staff.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 25));
  const where: Record<string, unknown> = { role: { $in: STAFF_ROLES }, archivedAt: null };
  const role = queryString(req.query.role);
  const isActive = queryString(req.query.isActive);
  const q = queryString(req.query.q);
  if (role) where.role = role;
  if (isActive === 'true' || isActive === 'false') where.isActive = isActive === 'true';
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ name: rx }, { email: rx }, { mobile: rx }];
  }
  const [items, total] = await Promise.all([
    User.find(where).populate({ path: 'assignedCourses', select: 'title' }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminStaffRoutes.post('/', requirePermission('staff.manage'), validate(staffOnlySchema), async (req, res) => {
  const { password, ...rest } = req.body;
  assertRoleHierarchy(req.user!.role, rest.role);
  const user = await User.create({ ...rest, passwordHash: await hashPassword(password) });
  await recordAudit({
    req, action: 'staff.create', resourceType: 'staff', resourceId: user.id,
    summary: `Created staff account for ${user.name} (${user.role})`,
  });
  created(res, user, 'Staff account created.');
});

adminStaffRoutes.put('/:id', requirePermission('staff.manage'), validate(staffUpdateSchema), async (req, res) => {
  const user = isValidObjectId(String(req.params.id)) ? await User.findById(String(req.params.id)) : null;
  if (!user) throw notFound('Staff member');
  assertRoleHierarchy(req.user!.role, req.body.role, user.role);
  if (user.id === req.user!.id && (!['admin', 'super_admin'].includes(req.body.role) || !req.body.isActive)) {
    throw new AppError(400, 'OWN_ACCOUNT', 'You cannot remove your own admin access.');
  }
  user.set(req.body);
  await user.save();
  if (!user.isActive) await Session.deleteMany({ user: user._id });
  await recordAudit({
    req, action: 'staff.update', resourceType: 'staff', resourceId: user.id,
    summary: `Updated staff account ${user.name} (${user.role})`,
  });
  ok(res, user, 'Staff member updated.');
});

adminStaffRoutes.patch('/:id/permissions', requirePermission('staff.manage'), validate(permissionsUpdateSchema), async (req, res) => {
  const user = isValidObjectId(String(req.params.id)) ? await User.findById(String(req.params.id)) : null;
  if (!user) throw notFound('Staff member');
  assertRoleHierarchy(req.user!.role, req.body.role ?? user.role, user.role);
  if (user.id === req.user!.id) {
    if (req.body.role && !['admin', 'super_admin'].includes(req.body.role)) {
      throw new AppError(400, 'OWN_ACCOUNT', 'You cannot downgrade your own role.');
    }
    if (req.user!.role !== 'super_admin' && req.user!.role !== 'admin') {
      throw new AppError(403, 'OWN_ACCOUNT', 'You cannot modify your own permissions.');
    }
  }
  if (req.body.role) user.role = req.body.role;
  user.permissions = req.body.permissions;
  await user.save();
  await recordAudit({
    req, action: 'staff.permissions', resourceType: 'staff', resourceId: user.id,
    summary: `Updated role/permissions for ${user.name}`,
    metadata: { role: user.role, permissions: user.permissions },
  });
  ok(res, user, 'Permissions updated.');
});

adminStaffRoutes.post('/:id/reset-password', requirePermission('staff.manage'), validate(adminResetPasswordSchema), async (req, res) => {
  const user = isValidObjectId(String(req.params.id)) ? await User.findById(String(req.params.id)) : null;
  if (!user) throw notFound('Staff member');
  assertRoleHierarchy(req.user!.role, user.role, user.role);
  await setPassword(user, req.body.password);
  await recordAudit({
    req, action: 'staff.reset_password', resourceType: 'staff', resourceId: user.id,
    summary: `Reset password for staff member ${user.name}`,
  });
  ok(res, null, 'Staff password reset.');
});

adminStaffRoutes.get('/:id/activity', requirePermission('staff.view'), async (req, res) => {
  const id = String(req.params.id);
  const logs = isValidObjectId(id) ? await AuditLog.find({ actor: id }).sort({ createdAt: -1 }).limit(50) : [];
  ok(res, logs);
});

/* ---------- Teacher Management ---------- */
adminTeacherRoutes.get('/', requirePermission('teachers.view'), async (req, res) => {
  const q = queryString(req.query.q);
  const where: Record<string, unknown> = { role: { $in: ['teacher', 'faculty'] }, archivedAt: null };
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ name: rx }, { email: rx }, { specialization: rx }, { qualification: rx }];
  }
  const teachers = await User.find(where)
    .populate({ path: 'assignedCourses', select: 'title slug' })
    .populate({ path: 'batches', select: 'name status' })
    .sort({ createdAt: -1 });
  const teacherIds = teachers.map((t) => t._id);
  const [batches, lessons] = await Promise.all([
    Batch.find({ teachers: { $in: teacherIds } }).select('name course teachers'),
    Lesson.find({ $or: [{ teacherId: { $in: teacherIds } }, { teacher: { $in: teachers.map((t) => t.name) } }] }).select('kind teacher teacherId'),
  ]);
  const enriched = teachers.map((t) => {
    const myBatches = batches.filter((b) => b.teachers.some((id) => String(id) === String(t._id)));
    const myLessons = lessons.filter((l) => String(l.teacherId) === String(t._id) || l.teacher === t.name);
    return {
      ...t.toJSON(),
      batchCount: myBatches.length,
      liveClassesCount: myLessons.filter((l) => l.kind === 'live').length,
      lecturesCount: myLessons.filter((l) => l.kind === 'recorded').length,
      testsCount: myLessons.filter((l) => l.kind === 'test').length,
    };
  });
  ok(res, enriched);
});

const teacherAssignSchema = z.object({
  assignedCourses: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(50),
  batches: z.array(z.string().regex(/^[a-f\d]{24}$/i)).max(30).default([]),
  subjects: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  qualification: z.string().trim().max(160).optional(),
  experience: z.string().trim().max(80).optional(),
  specialization: z.string().trim().max(120).optional(),
});

adminTeacherRoutes.put('/:id/assignments', requirePermission('teachers.manage'), validate(teacherAssignSchema), async (req, res) => {
  const teacher = isValidObjectId(String(req.params.id)) ? await User.findOne({ _id: String(req.params.id), role: { $in: ['teacher', 'faculty'] } }) : null;
  if (!teacher) throw notFound('Teacher');
  const oldBatches = (teacher.batches ?? []).map(String);
  const newBatches = req.body.batches as string[];
  teacher.set(req.body);
  await teacher.save();

  const added = newBatches.filter((b) => !oldBatches.includes(b));
  const removed = oldBatches.filter((b) => !newBatches.includes(b));
  if (added.length) await Batch.updateMany({ _id: { $in: added } }, { $addToSet: { teachers: teacher._id } });
  if (removed.length) await Batch.updateMany({ _id: { $in: removed } }, { $pull: { teachers: teacher._id } });

  await recordAudit({
    req, action: 'teacher.assign', resourceType: 'teacher', resourceId: teacher.id,
    summary: `Updated course/batch assignments for ${teacher.name}`,
  });
  ok(res, teacher, 'Teacher assignments saved.');
});
