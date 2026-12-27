import type { Request, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { resolvePermissions, STAFF_ROLES, type Permission, type Role } from '../shared/index.js';
import { env, isProduction } from '../config/env.js';
import { User, type UserDoc } from '../modules/users/user.model.js';
import { AppError } from '../utils/http.js';

declare global {
  namespace Express {
    interface Request { user?: UserDoc }
  }
}

async function readUser(req: Request): Promise<UserDoc | null> {
  const [scheme, token] = (req.headers.authorization ?? '').split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  let id: string | undefined;
  try {
    id = jwt.verify(token, env.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'udvexa' }).sub as string | undefined;
  } catch {
    return null;
  }
  // Loaded every time so a deactivated account, archive, or changed role/permissions takes effect immediately.
  const user = await User.findById(id);
  return user?.isActive && !user.archivedAt ? user : null;
}

export const requireAuth: RequestHandler = async (req, _res, next) => {
  const user = await readUser(req);
  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Log in to continue.');
  req.user = user;
  next();
};

export const optionalAuth: RequestHandler = async (req, _res, next) => {
  req.user = (await readUser(req)) ?? undefined;
  next();
};

export const requireRole = (...roles: Role[]): RequestHandler => (req, _res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    throw new AppError(403, 'FORBIDDEN', 'Your account does not have access to this.');
  }
  next();
};

export const isStaffUser = (user?: Pick<UserDoc, 'role'> | null) =>
  Boolean(user && (STAFF_ROLES as readonly string[]).includes(user.role));

export const hasPermission = (user: Pick<UserDoc, 'role' | 'permissions'> | undefined, ...required: Permission[]) => {
  if (!user || !isStaffUser(user)) return false;
  if (user.role === 'super_admin' || user.role === 'admin') return true;
  const effective = resolvePermissions(user.role, user.permissions);
  return required.some((p) => effective.includes(p));
};

export const requireStaff: RequestHandler = (req, _res, next) => {
  if (!isStaffUser(req.user)) {
    throw new AppError(403, 'FORBIDDEN', 'Staff access is required.');
  }
  next();
};

export const requireStudent: RequestHandler = (req, _res, next) => {
  if (!req.user || req.user.role !== 'student') {
    throw new AppError(403, 'FORBIDDEN', 'Student access is required.');
  }
  next();
};

export const requirePermission = (...permissions: Permission[]): RequestHandler => (req, _res, next) => {
  if (!hasPermission(req.user, ...permissions)) {
    throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action.');
  }
  next();
};

/** Checks Origin/Referer on cookie-authenticated browser requests to prevent CSRF. */
export const verifyCsrfOrigin: RequestHandler = (req, _res, next) => {
  if (req.get('x-client') === 'mobile') return next();
  const origin = req.get('origin');
  const referer = req.get('referer');
  const candidate = origin ?? (referer ? (() => { try { return new URL(referer).origin; } catch { return ''; } })() : '');
  if (isProduction && !candidate) {
    throw new AppError(403, 'CSRF_REJECTED', 'Origin header is required for browser session requests.');
  }
  if (candidate && env.WEB_ORIGINS.length > 0 && !env.WEB_ORIGINS.includes(candidate)) {
    throw new AppError(403, 'CSRF_REJECTED', 'Cross-origin request rejected.');
  }
  next();
};
