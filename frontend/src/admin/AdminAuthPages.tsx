import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Eye, EyeOff, LockKeyhole, Moon, ShieldCheck, Sun } from 'lucide-react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import type { z } from 'zod';
import { adminLoginSchema, forgotPasswordSchema, resetPasswordSchema, STAFF_ROLES } from '@/shared';
import { Logo } from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useSeo } from '@/seo/useSeo';
import { authService } from '@/services/auth';
import { showServerErrors } from '@/utils/forms';
import { useAdminTheme } from './ui';
import './admin.css';

function AdminAuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  const [theme, setTheme] = useAdminTheme();
  return (
    <div className="udx-admin relative grid min-h-dvh place-items-center overflow-hidden px-4 py-12" data-theme={theme}>
      <div className="pointer-events-none absolute -top-32 left-1/2 size-[32rem] -translate-x-1/2 rounded-full bg-[#B84BE0]/12 blur-3xl" aria-hidden />
      <div className="a-card relative w-full max-w-[27rem] p-7 sm:p-9">
        <div className="mb-7 flex items-center justify-between gap-3">
          <Link to="/" aria-label="Udvexa Home"><Logo white={theme === 'dark'} className="h-8" /></Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="a-btn-ghost grid size-8 place-items-center rounded-lg"
            >
              {theme === 'dark' ? <Sun className="size-3.5 text-[#fbbf24]" aria-hidden /> : <Moon className="size-3.5 text-[#7C3AED]" aria-hidden />}
            </button>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#B84BE0]/35 bg-[#B84BE0]/15 px-3 py-1 text-xs font-semibold text-[#e879f9]">
              <ShieldCheck className="size-3.5" aria-hidden />
              Staff Portal
            </span>
          </div>
        </div>
        <h1 className="!text-2xl font-bold tracking-tight">{title}</h1>
        <p className="mt-1.5 text-sm" style={{ color: 'var(--a-muted)' }}>{subtitle}</p>
        <div className="mt-6">{children}</div>
        {footer && <div className="mt-6 border-t pt-5 text-sm" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>{footer}</div>}
      </div>
    </div>
  );
}

export function AdminLoginPage() {
  useSeo({ title: 'Admin Sign In | Udvexa', noindex: true });
  const { user, checking, begin } = useAuth();
  const location = useLocation();
  const [showPass, setShowPass] = useState(false);
  const from = (location.state as { from?: string } | null)?.from;

  const form = useForm<z.input<typeof adminLoginSchema>>({
    resolver: zodResolver(adminLoginSchema),
    defaultValues: { email: '', password: '', rememberMe: false },
  });

  if (checking) {
    return (
      <div className="udx-admin grid min-h-dvh place-items-center">
        <div className="size-9 animate-spin rounded-full border-[3px] border-white/15 border-t-[#B84BE0]" />
      </div>
    );
  }

  if (user && (STAFF_ROLES as readonly string[]).includes(user.role)) {
    const target = from && from.startsWith('/admin') && from !== '/admin/login' ? from : '/admin';
    return <Navigate to={target} replace />;
  }

  const isStudentSession = Boolean(user && !(STAFF_ROLES as readonly string[]).includes(user.role));
  const { errors, isSubmitting } = form.formState;

  return (
    <AdminAuthShell
      title="Administrator Sign In"
      subtitle="Authorized Udvexa administrators, teachers, and staff only."
      footer={(
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Link to="/" className="link">← Return to public website</Link>
          {isStudentSession && <Link to="/dashboard" className="link">Back to Student Dashboard</Link>}
        </div>
      )}
    >
      {isStudentSession && user && (
        <div className="mb-4 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2.5 text-xs text-amber-200">
          You are currently signed in as student <strong>{user.name}</strong> ({user.email}). Student accounts cannot access the Admin Panel — sign in with an Admin or Staff account below to switch sessions.
        </div>
      )}
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(async (data) => {
          try {
            begin((await authService.adminLogin(data)).data);
          } catch (e) {
            showServerErrors(e, form.setError);
          }
        })}
      >
        {errors.root?.message && (
          <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
            {errors.root.message}
          </p>
        )}

        <div>
          <label htmlFor="admin-email" className="mb-1.5 block text-sm font-medium">Staff Email Address</label>
          <input
            id="admin-email"
            type="email"
            autoComplete="email"
            placeholder="admin@udvexa.com"
            className="a-input"
            {...form.register('email')}
          />
          {errors.email?.message && <p className="mt-1 text-xs text-red-400">{errors.email.message}</p>}
        </div>

        <div>
          <label htmlFor="admin-pass" className="mb-1.5 block text-sm font-medium">Password</label>
          <div className="relative">
            <input
              id="admin-pass"
              type={showPass ? 'text' : 'password'}
              autoComplete="current-password"
              placeholder="Enter your password"
              className="a-input !pr-11"
              {...form.register('password')}
            />
            <button
              type="button"
              onClick={() => setShowPass(!showPass)}
              aria-label={showPass ? 'Hide password' : 'Show password'}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1.5 text-[#A5A0AE] hover:text-white"
            >
              {showPass ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
            </button>
          </div>
          {errors.password?.message && <p className="mt-1 text-xs text-red-400">{errors.password.message}</p>}
        </div>

        <div className="flex items-center justify-between gap-3 pt-1">
          <label className="flex cursor-pointer items-center gap-2 text-sm" style={{ color: 'var(--a-muted)' }}>
            <input type="checkbox" className="size-4 accent-[#B84BE0]" {...form.register('rememberMe')} />
            Remember me
          </label>
          <Link to="/admin/forgot-password" className="text-sm font-medium text-[#c4b5fd] hover:underline">
            Forgot password?
          </Link>
        </div>

        <button type="submit" className="a-btn-accent mt-2 flex w-full items-center justify-center gap-2 py-2.5 text-sm" disabled={isSubmitting}>
          <LockKeyhole className="size-4" aria-hidden />
          {isSubmitting ? 'Signing in...' : 'Sign in to Admin Panel'}
        </button>
      </form>
    </AdminAuthShell>
  );
}

export function AdminForgotPasswordPage() {
  useSeo({ title: 'Admin Password Reset | Udvexa', noindex: true });
  const [sent, setSent] = useState('');
  const form = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) });

  if (sent) {
    return (
      <AdminAuthShell
        title="Check your staff inbox"
        subtitle={`If ${sent} belongs to an active staff account, a password reset link is on its way (valid for 30 minutes).`}
        footer={<Link to="/admin/login" className="link">← Back to Admin Sign In</Link>}
      >
        {null}
      </AdminAuthShell>
    );
  }

  return (
    <AdminAuthShell
      title="Reset Staff Password"
      subtitle="Enter your staff email address to receive a secure password reset link."
      footer={<Link to="/admin/login" className="link">← Back to Admin Sign In</Link>}
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(async ({ email }) => {
          try {
            await authService.adminForgotPassword(email);
            setSent(email);
          } catch (e) {
            showServerErrors(e, form.setError);
          }
        })}
      >
        <div>
          <label htmlFor="admin-forgot-email" className="mb-1.5 block text-sm font-medium">Staff Email</label>
          <input id="admin-forgot-email" type="email" className="a-input" {...form.register('email')} />
          {form.formState.errors.email?.message && <p className="mt-1 text-xs text-red-400">{form.formState.errors.email.message}</p>}
        </div>
        <button type="submit" className="a-btn-accent w-full py-2.5 text-sm" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Sending...' : 'Send reset link'}
        </button>
      </form>
    </AdminAuthShell>
  );
}

export function AdminResetPasswordPage() {
  useSeo({ title: 'Choose New Password | Udvexa Admin', noindex: true });
  const { hash } = useLocation();
  const toast = useToast();
  const [done, setDone] = useState(false);
  const token = hash.replace(/^#/, '');
  const form = useForm<z.input<typeof resetPasswordSchema>>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { token },
  });

  if (done) {
    return (
      <AdminAuthShell
        title="Password updated"
        subtitle="Your staff password has been updated. All previous sessions have been signed out."
        footer={<Link to="/admin/login" className="link">Sign in with your new password →</Link>}
      >
        {null}
      </AdminAuthShell>
    );
  }

  return (
    <AdminAuthShell
      title="Choose a New Password"
      subtitle="Use at least 8 characters with both letters and numbers."
      footer={<Link to="/admin/login" className="link">← Back to Admin Sign In</Link>}
    >
      <form
        noValidate
        className="space-y-4"
        onSubmit={form.handleSubmit(async (data) => {
          try {
            await authService.adminResetPassword(data);
            toast('Password updated.');
            setDone(true);
          } catch (e) {
            showServerErrors(e, form.setError);
          }
        })}
      >
        {form.formState.errors.root?.message && (
          <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-3.5 py-2.5 text-sm text-red-300">
            {form.formState.errors.root.message}
          </p>
        )}
        <input type="hidden" {...form.register('token')} />
        <div>
          <label htmlFor="admin-new-pass" className="mb-1.5 block text-sm font-medium">New password</label>
          <input id="admin-new-pass" type="password" autoComplete="new-password" className="a-input" {...form.register('password')} />
          {form.formState.errors.password?.message && <p className="mt-1 text-xs text-red-400">{form.formState.errors.password.message}</p>}
        </div>
        <button type="submit" className="a-btn-accent w-full py-2.5 text-sm" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting ? 'Updating...' : 'Save new password'}
        </button>
      </form>
    </AdminAuthShell>
  );
}
