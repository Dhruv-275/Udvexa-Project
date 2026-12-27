import { Router, type Request, type Response } from 'express';
import { adminLoginSchema, changePasswordSchema, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, updateProfileSchema } from '../../shared/index.js';
import { env, isProduction } from '../../config/env.js';
import { requireAuth, requireStaff, requireStudent, verifyCsrfOrigin } from '../../middleware/auth.js';
import { accountLimiter, authLimiter } from '../../middleware/rateLimit.js';
import { validate } from '../../middleware/validate.js';
import { AppError, ok } from '../../utils/http.js';
import { Enquiry } from '../enquiries/enquiry.model.js';
import { pageOf, recordFormQuietly } from '../forms/form.service.js';
import type { UserDoc } from '../users/user.model.js';
import * as auth from './auth.service.js';

/**
 * Browsers keep the refresh token in an httpOnly cookie scoped to /api/v1
 * so /auth, /student/auth, and /admin/auth share the single-session rotation cookie cleanly.
 * Mobile apps send "X-Client: mobile" and keep refreshToken in device storage.
 */
const COOKIE = 'udvexa_refresh';
const useCrossSiteCookie = env.COOKIE_SAME_SITE
  ? env.COOKIE_SAME_SITE === 'none'
  : (isProduction && env.WEB_ORIGINS.some((o) => o.startsWith('https://')));
const cookieSameSite = env.COOKIE_SAME_SITE ?? (useCrossSiteCookie ? 'none' : 'lax');
const cookieSecure = cookieSameSite === 'none' ? true : isProduction;
const cookieOptions = { httpOnly: true, secure: cookieSecure, sameSite: cookieSameSite, path: '/api/v1' } as const;
const legacyCookieOptions = { httpOnly: true, secure: cookieSecure, sameSite: cookieSameSite, path: '/api/v1/auth' } as const;
const isMobile = (req: Request) => req.get('x-client') === 'mobile';
const refreshTokenFrom = (req: Request): string => {
  const value = isMobile(req) ? req.body?.refreshToken : req.cookies?.[COOKIE];
  return typeof value === 'string' ? value : '';
};

function sendSession(req: Request, res: Response, s: { user: UserDoc } & auth.Tokens, message: string, status = 200) {
  const data: Record<string, unknown> = { user: s.user, accessToken: s.accessToken };
  if (isMobile(req)) data.refreshToken = s.refreshToken;
  else {
    res.clearCookie(COOKIE, legacyCookieOptions);
    const opts = s.rememberMe === false
      ? cookieOptions
      : { ...cookieOptions, maxAge: env.REFRESH_TTL_DAYS * 86_400_000 };
    res.cookie(COOKIE, s.refreshToken, opts);
  }
  ok(res, data, message, undefined, status);
}

function buildStudentAuthRouter(strictRefreshPortal = false) {
  const router = Router();
  router.post('/register', authLimiter, validate(registerSchema), async (req, res) => {
    const session = await auth.register(req.body);
    // Shown on the admin "Forms filled" page. The password is never copied.
    const { name, email, mobile, currentClass } = req.body;
    recordFormQuietly({ form: 'student-sign-up', title: 'Student sign-up', page: pageOf(req), user: session.user._id, fields: { Name: name, Email: email, Mobile: mobile, Class: currentClass } });
    sendSession(req, res, session, 'Your account is ready.', 201);
  });
  router.post('/login', authLimiter, accountLimiter, validate(loginSchema), async (req, res) => {
    sendSession(req, res, await auth.login(req.body.identifier, req.body.password, { portal: 'student', rememberMe: req.body.rememberMe, req }), 'Logged in.');
  });
  router.post('/refresh', verifyCsrfOrigin, async (req, res) => {
    const token = refreshTokenFrom(req);
    if (!token) throw new AppError(401, 'NO_SESSION', 'Log in to continue.');
    sendSession(req, res, await auth.refresh(token, strictRefreshPortal ? 'student' : undefined), 'Session renewed.');
  });
  router.post('/logout', verifyCsrfOrigin, async (req, res) => {
    await auth.logout(refreshTokenFrom(req));
    res.clearCookie(COOKIE, cookieOptions);
    res.clearCookie(COOKIE, legacyCookieOptions);
    ok(res, null, 'Logged out.');
  });
  router.post('/forgot-password', authLimiter, accountLimiter, validate(forgotPasswordSchema), (req, res) => {
    auth.requestPasswordReset(req.body.email, false).catch(console.error);
    ok(res, null, 'If that email has an account, a reset link is on its way.');
  });
  router.post('/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res) => {
    await auth.resetPassword(req.body.token, req.body.password);
    ok(res, null, 'Your password has been changed. Log in with the new one.');
  });

  router.get('/me', strictRefreshPortal ? requireAuth : requireAuth, ...(strictRefreshPortal ? [requireStudent] : []), (req, res) => ok(res, req.user));
  router.patch('/me', requireAuth, validate(updateProfileSchema), async (req, res) => {
    req.user!.set(req.body);
    await req.user!.save();
    ok(res, req.user, 'Profile saved.');
  });
  router.post('/change-password', authLimiter, requireAuth, validate(changePasswordSchema), async (req, res) => {
    sendSession(req, res, await auth.changePassword(req.user!.id, req.body.currentPassword, req.body.newPassword), 'Password changed.');
  });
  router.get('/me/enquiries', requireAuth, async (req, res) => {
    ok(res, await Enquiry.find({ user: req.user!._id }).select('-notes -user').sort({ createdAt: -1 }).limit(50));
  });
  return router;
}

export const authRoutes = buildStudentAuthRouter(false);
export const studentAuthRoutes = buildStudentAuthRouter(true);

/* ---------- Dedicated Admin / Staff Auth Routes ---------- */
export const adminAuthRoutes = Router();
adminAuthRoutes.post('/login', authLimiter, accountLimiter, validate(adminLoginSchema), async (req, res) => {
  sendSession(
    req,
    res,
    await auth.login(req.body.email, req.body.password, { portal: 'admin', rememberMe: req.body.rememberMe, req }),
    'Welcome back.',
  );
});
adminAuthRoutes.post('/refresh', verifyCsrfOrigin, async (req, res) => {
  const token = refreshTokenFrom(req);
  if (!token) throw new AppError(401, 'NO_SESSION', 'Log in to continue.');
  sendSession(req, res, await auth.refresh(token, 'admin'), 'Session renewed.');
});
adminAuthRoutes.post('/logout', verifyCsrfOrigin, async (req, res) => {
  await auth.logout(refreshTokenFrom(req));
  res.clearCookie(COOKIE, cookieOptions);
  res.clearCookie(COOKIE, legacyCookieOptions);
  ok(res, null, 'Logged out.');
});
adminAuthRoutes.get('/me', requireAuth, requireStaff, (req, res) => ok(res, req.user));
adminAuthRoutes.post('/forgot-password', authLimiter, accountLimiter, validate(forgotPasswordSchema), (req, res) => {
  auth.requestPasswordReset(req.body.email, true).catch(console.error);
  ok(res, null, 'If that staff email has an account, a reset link is on its way.');
});
adminAuthRoutes.post('/reset-password', authLimiter, validate(resetPasswordSchema), async (req, res) => {
  await auth.resetPassword(req.body.token, req.body.password);
  ok(res, null, 'Your password has been changed. Sign in with the new one.');
});
