import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { adminCreateUserSchema, adminResetPasswordSchema, adminUpdateUserSchema } from '../../shared/index.js';
import { validate } from '../../middleware/validate.js';
import { listResource, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { recordAudit } from '../audit/audit.service.js';
import { hashPassword, setPassword } from '../auth/auth.service.js';
import { Session } from '../auth/session.model.js';
import { User } from './user.model.js';

const resource: Resource = {
  name: 'User', model: User as any, schema: adminUpdateUserSchema,
  search: ['name', 'email', 'mobile', 'rollNumber'], filters: ['role', 'isActive'], sort: { createdAt: -1 },
};

export const adminUserRoutes = Router();

const load = async (id: string) => {
  const user = isValidObjectId(id) ? await User.findById(id) : null;
  if (!user) throw notFound('User');
  return user;
};

function assertRoleHierarchy(actorRole: string, targetRole: string, existingRole?: string) {
  if (actorRole === 'super_admin') return;
  if (targetRole === 'super_admin' || existingRole === 'super_admin') {
    throw new AppError(403, 'FORBIDDEN', 'Only a Super Admin can manage Super Admin accounts.');
  }
  if (actorRole !== 'admin' && (targetRole === 'admin' || existingRole === 'admin')) {
    throw new AppError(403, 'FORBIDDEN', 'Only an Admin or Super Admin can manage Admin accounts.');
  }
}

adminUserRoutes.get('/', (req, res) => listResource(resource, req, res));
adminUserRoutes.get('/:id', async (req, res) => ok(res, await load(String(req.params.id))));

adminUserRoutes.post('/', validate(adminCreateUserSchema), async (req, res) => {
  const { password, ...rest } = req.body;
  assertRoleHierarchy(req.user!.role, rest.role);
  const user = await User.create({ ...rest, passwordHash: await hashPassword(password) });
  await recordAudit({
    req, action: 'user.create', resourceType: 'user', resourceId: user.id,
    summary: `Created ${user.role} account for ${user.name} (${user.email})`,
  });
  created(res, user, 'User added.');
});

adminUserRoutes.put('/:id', validate(adminUpdateUserSchema), async (req, res) => {
  const user = await load(String(req.params.id));
  assertRoleHierarchy(req.user!.role, req.body.role, user.role);
  if (user.id === req.user!.id && (!['admin', 'super_admin'].includes(req.body.role) || !req.body.isActive)) {
    throw new AppError(400, 'OWN_ACCOUNT', 'You cannot remove your own admin access.');
  }
  const { rollNumber, ...rest } = req.body;
  user.set(rest);
  if (rollNumber) user.rollNumber = rollNumber.toUpperCase();
  await user.save();
  if (!user.isActive) await Session.deleteMany({ user: user._id });
  await recordAudit({
    req, action: 'user.update', resourceType: 'user', resourceId: user.id,
    summary: `Updated user ${user.name} (${user.role})`,
  });
  ok(res, user, 'User saved.');
});

adminUserRoutes.post('/:id/reset-password', validate(adminResetPasswordSchema), async (req, res) => {
  const user = await load(String(req.params.id));
  assertRoleHierarchy(req.user!.role, user.role, user.role);
  await setPassword(user, req.body.password);
  await recordAudit({
    req, action: 'user.reset_password', resourceType: 'user', resourceId: user.id,
    summary: `Reset password for ${user.name} (${user.email})`,
  });
  ok(res, null, 'Password reset.');
});

adminUserRoutes.delete('/:id', async (req, res) => {
  const user = await load(String(req.params.id));
  assertRoleHierarchy(req.user!.role, user.role, user.role);
  if (user.id === req.user!.id) throw new AppError(400, 'OWN_ACCOUNT', 'You cannot delete your own account.');
  await Session.deleteMany({ user: user._id });
  await user.deleteOne();
  await recordAudit({
    req, action: 'user.delete', resourceType: 'user', resourceId: user.id,
    summary: `Deleted user ${user.name} (${user.email})`,
  });
  ok(res, null, 'User deleted.');
});
