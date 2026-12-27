import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { Request } from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { z } from 'zod';
import { STAFF_ROLES, type registerSchema } from '../../shared/index.js';
import { env } from '../../config/env.js';
import { sendEmail } from '../../services/email.js';
import { AppError } from '../../utils/http.js';
import { recordAudit } from '../audit/audit.service.js';
import { autoEnrollFreeCourses } from '../enrollments/enrollment.service.js';
import { User, type UserDoc } from '../users/user.model.js';
import { Session } from './session.model.js';

const ROUNDS = env.NODE_ENV === 'test' ? 4 : 12;
const REUSE_GRACE_MS = 30_000;
const RESET_TTL_MINUTES = 30;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_MINUTES = 15;

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const randomToken = () => randomBytes(48).toString('base64url');
// Compared against when no account matches, so response time does not reveal which emails exist.
const decoyHash = bcrypt.hashSync('decoy', ROUNDS);

export const hashPassword = (password: string) => bcrypt.hash(password, ROUNDS);

export interface Tokens { accessToken: string; refreshToken: string; rememberMe?: boolean }

async function issueTokens(user: UserDoc, family: string = randomUUID(), rememberMe = true): Promise<Tokens> {
  const refreshToken = randomToken();
  const ttlDays = rememberMe ? env.REFRESH_TTL_DAYS : 1;
  await Session.create({
    user: user._id, family, tokenHash: sha256(refreshToken),
    expiresAt: new Date(Date.now() + ttlDays * 86_400_000),
  });
  const accessToken = jwt.sign({ role: user.role }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256', issuer: 'udvexa', subject: user.id, expiresIn: env.JWT_ACCESS_TTL_MINUTES * 60,
  });
  return { accessToken, refreshToken, rememberMe };
}

export async function register(input: z.output<typeof registerSchema>) {
  const { password, ...rest } = input;
  const clash = await User.findOne({ $or: [{ email: rest.email }, { mobile: rest.mobile }] });
  if (clash) {
    const field = clash.email === rest.email ? 'email' : 'mobile';
    const message = `An account with this ${field === 'email' ? 'email' : 'mobile number'} already exists. Log in instead.`;
    throw new AppError(409, 'ACCOUNT_EXISTS', message, [{ field, message }]);
  }
  const user = await User.create({ ...rest, role: 'student', passwordHash: await hashPassword(password), lastLoginAt: new Date() });
  await autoEnrollFreeCourses(user._id).catch((err) => console.error('Free course auto-enroll error:', err));
  const refreshed = (await User.findById(user._id)) ?? user;
  return { user: refreshed, ...(await issueTokens(refreshed)) };
}

export type AuthPortal = 'admin' | 'student';

export async function login(
  identifier: string,
  password: string,
  opts: { portal?: AuthPortal; staffOnly?: boolean; rememberMe?: boolean; req?: Request } = {},
) {
  const portal: AuthPortal | undefined = opts.portal ?? (opts.staffOnly ? 'admin' : undefined);
  const id = identifier.trim().toLowerCase();
  const phone = id.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
  const user = await User.findOne(id.includes('@') ? { email: id } : { mobile: phone }).select('+passwordHash +failedLoginAttempts +lockUntil');

  if (user?.lockUntil && user.lockUntil.getTime() > Date.now()) {
    const mins = Math.max(1, Math.ceil((user.lockUntil.getTime() - Date.now()) / 60_000));
    if (portal === 'admin') {
      await recordAudit({
        req: opts.req, actor: user, action: 'auth.login_locked', resourceType: 'auth', resourceId: user.id,
        summary: `Blocked login attempt for locked account ${user.email}`,
      });
    }
    throw new AppError(423, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`);
  }

  const matches = await bcrypt.compare(password, user?.passwordHash ?? decoyHash);
  if (!user || !matches) {
    if (user) {
      const nextFails = (user.failedLoginAttempts ?? 0) + 1;
      const locked = nextFails >= MAX_FAILED_ATTEMPTS;
      await User.updateOne(
        { _id: user._id },
        { failedLoginAttempts: nextFails, ...(locked ? { lockUntil: new Date(Date.now() + LOCK_MINUTES * 60_000) } : {}) },
      );
      if (portal === 'admin' || (STAFF_ROLES as readonly string[]).includes(user.role)) {
        await recordAudit({
          req: opts.req, actor: user, action: 'auth.login_failed', resourceType: 'auth', resourceId: user.id,
          summary: `Failed login attempt for ${user.email}${locked ? ' (account temporarily locked)' : ''}`,
          metadata: { attempts: nextFails, locked, portal },
        });
      }
      if (locked) {
        throw new AppError(423, 'ACCOUNT_LOCKED', `Too many failed attempts. Try again in ${LOCK_MINUTES} minutes.`);
      }
    } else if (portal === 'admin') {
      await recordAudit({
        req: opts.req, actor: null, action: 'auth.login_failed', resourceType: 'auth',
        summary: `Failed admin login attempt for unknown email ${id}`,
      });
    }
    throw new AppError(401, 'INVALID_LOGIN', 'That email, mobile number or password is not right.');
  }

  const isStaff = (STAFF_ROLES as readonly string[]).includes(user.role);
  if (portal === 'admin' && !isStaff) {
    await recordAudit({
      req: opts.req, actor: user, action: 'auth.unauthorized_admin_login', resourceType: 'auth', resourceId: user.id,
      summary: `Non-staff account ${user.email} attempted admin login`,
    });
    throw new AppError(403, 'FORBIDDEN', 'Only authorized administrators and staff can sign in here.');
  }
  if (portal === 'student' && isStaff) {
    await recordAudit({
      req: opts.req, actor: user, action: 'auth.staff_on_student_login', resourceType: 'auth', resourceId: user.id,
      summary: `Staff account ${user.email} (${user.role}) rejected on student login portal`,
    });
    throw new AppError(403, 'FORBIDDEN', 'Staff accounts must sign in through the Admin Portal (/admin/login).');
  }

  if (!user.isActive || user.archivedAt) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'This account has been deactivated. Contact Udvexa for help.');
  }

  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  user.lastLoginAt = new Date();
  await user.save();

  if (portal === 'admin') {
    await recordAudit({
      req: opts.req, actor: user, action: 'auth.login', resourceType: 'auth', resourceId: user.id,
      summary: `${user.name} (${user.role}) signed in to the Admin Panel`,
    });
  }
  if (user.role === 'student') {
    await autoEnrollFreeCourses(user._id).catch((err) => console.error('Free course auto-enroll error:', err));
  }
  const latestUser = user.role === 'student' ? ((await User.findById(user._id)) ?? user) : user;
  return { user: latestUser, ...(await issueTokens(latestUser, randomUUID(), opts.rememberMe ?? true)) };
}

export async function refresh(token: string, expectedPortal?: AuthPortal) {
  const expired = new AppError(401, 'SESSION_EXPIRED', 'Your session has ended. Log in again.');
  const tokenHash = sha256(token);
  // Claiming the token and reading it happen in one step, so two simultaneous calls cannot both be "first".
  const claimed = await Session.findOneAndUpdate({ tokenHash, replacedAt: null }, { replacedAt: new Date() });
  const session = claimed ?? (await Session.findOne({ tokenHash }));
  if (!session || session.expiresAt < new Date()) throw expired;
  if (!claimed && session.replacedAt && Date.now() - session.replacedAt.getTime() > REUSE_GRACE_MS) {
    // An old token came back: it was probably copied, so end every session descended from it.
    await Session.deleteMany({ family: session.family });
    throw expired;
  }
  const user = await User.findById(session.user);
  if (!user?.isActive || user.archivedAt) throw expired;
  const isStaff = (STAFF_ROLES as readonly string[]).includes(user.role);
  if (expectedPortal === 'admin' && !isStaff) {
    throw new AppError(403, 'FORBIDDEN', 'Staff access is required.');
  }
  if (expectedPortal === 'student' && isStaff) {
    throw new AppError(403, 'FORBIDDEN', 'Use the Admin Portal session endpoint for staff accounts.');
  }
  return { user, ...(await issueTokens(user, session.family)) };
}

export async function logout(token: string) {
  const session = await Session.findOne({ tokenHash: sha256(token) });
  if (session) await Session.deleteMany({ family: session.family });
}

export async function requestPasswordReset(email: string, adminPortal = false) {
  const user = await User.findOne({ email });
  if (!user?.isActive || user.archivedAt) return;
  const token = randomToken();
  user.resetTokenHash = sha256(token);
  user.resetExpiresAt = new Date(Date.now() + RESET_TTL_MINUTES * 60_000);
  await user.save();
  const isStaff = (STAFF_ROLES as readonly string[]).includes(user.role);
  const path = isStaff || adminPortal ? '/admin/reset-password' : '/student/reset-password';
  await sendEmail({
    to: user.email,
    subject: 'Reset your Udvexa password',
    // The token sits after "#" so it is never sent to a server or written to access logs.
    text: `Hello ${user.name},\n\nUse this link within ${RESET_TTL_MINUTES} minutes to choose a new password:\n${env.WEB_URL}${path}#${token}\n\nIf you did not ask for this, you can ignore this email.\n\nUdvexa`,
  });
}

export async function setPassword(user: UserDoc, password: string) {
  user.passwordHash = await hashPassword(password);
  user.resetTokenHash = undefined;
  user.resetExpiresAt = undefined;
  user.failedLoginAttempts = 0;
  user.lockUntil = null;
  await user.save();
  await Session.deleteMany({ user: user._id });
}

export async function resetPassword(token: string, password: string) {
  const user = await User.findOne({ resetTokenHash: sha256(token), resetExpiresAt: { $gt: new Date() } });
  if (!user) throw new AppError(400, 'RESET_LINK_EXPIRED', 'This reset link has expired or was already used. Request a new one.');
  await setPassword(user, password);
}

export async function changePassword(userId: string, current: string, next: string) {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user || !(await bcrypt.compare(current, user.passwordHash))) {
    const message = 'Your current password is not right.';
    throw new AppError(400, 'WRONG_PASSWORD', message, [{ field: 'currentPassword', message }]);
  }
  await setPassword(user, next);
  return { user, ...(await issueTokens(user)) };
}
