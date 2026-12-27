import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import type { z } from 'zod';
import { CURRENT_CLASSES, STAFF_ROLES, forgotPasswordSchema, loginSchema, registerSchema, resetPasswordSchema, type User } from '@/shared';
import { FormError, SelectField, TextField } from '@/components/ui/Fields';
import { PageSpinner } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useSeo } from '@/seo/useSeo';
import { authService } from '@/services/auth';
import { showServerErrors } from '@/utils/forms';

function AuthShell({ title, text, children, footer }: { title: string; text?: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="wrap py-14 lg:py-20">
      <div className="mx-auto max-w-[27rem]">
        <h1 className="text-[2.5rem]">{title}</h1>
        {text && <p className="mt-3 text-lg text-muted">{text}</p>}
        <div className="mt-8">{children}</div>
        {footer && <p className="mt-8 border-t border-line pt-6">{footer}</p>}
      </div>
    </div>
  );
}

const isStaffRole = (role: string) => (STAFF_ROLES as readonly string[]).includes(role);
const homeFor = (user: User) => (user.role === 'student' ? '/student/dashboard' : '/admin');
function useReturnPath() {
  const from = (useLocation().state as { from?: string } | null)?.from;
  return (user: User) => {
    if (!from) return homeFor(user);
    if (user.role === 'student' && from.startsWith('/admin')) return '/student/dashboard';
    if (isStaffRole(user.role) && (from.startsWith('/student') || from.startsWith('/dashboard'))) return '/admin';
    return from;
  };
}

export function LoginPage() {
  useSeo('/login');
  const { user, checking, begin, logout } = useAuth();
  const returnPath = useReturnPath();
  const location = useLocation();
  const isStudentPortal = location.pathname.startsWith('/student');
  const registerPath = isStudentPortal ? '/student/register' : '/register';
  const forgotPath = isStudentPortal ? '/student/forgot-password' : '/forgot-password';
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.input<typeof loginSchema>>({ resolver: zodResolver(loginSchema) });
  if (checking) return <PageSpinner />;
  if (user && user.role === 'student') return <Navigate to={returnPath(user)} replace />;
  if (user && isStaffRole(user.role)) {
    return (
      <AuthShell
        title="Staff session active"
        text="You are currently signed in with a staff account. Student login is reserved for student accounts only."
      >
        <div className="space-y-3 rounded-2xl border border-line bg-mist p-5">
          <p className="text-sm text-muted">Signed in as <span className="font-semibold text-navy">{user.name}</span> ({user.email})</p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link to="/admin" className="btn btn-primary flex-1 text-center">Open Admin Panel</Link>
            <button type="button" onClick={() => void logout()} className="btn btn-outline flex-1">Sign out</button>
          </div>
        </div>
      </AuthShell>
    );
  }
  return (
    <AuthShell title="Student log in" text="Welcome back to Udvexa." footer={<>New to Udvexa? <Link to={registerPath} state={location.state} className="link">Create an account</Link> · Staff? <Link to="/admin/login" className="link">Admin login</Link></>}>
      <form noValidate className="space-y-5" onSubmit={handleSubmit(async (d) => {
        try { begin((await authService.login(d)).data); } catch (e) { showServerErrors(e, setError); }
      })}>
        <FormError>{errors.root?.message}</FormError>
        <TextField label="Email or mobile number" autoComplete="username" error={errors.identifier?.message} {...register('identifier')} />
        <TextField label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        <Link to={forgotPath} className="link inline-block">Forgot your password?</Link>
        <button className="btn btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? 'Logging in' : 'Log in'}</button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  useSeo('/register');
  const { user, checking, begin } = useAuth();
  const returnPath = useReturnPath();
  const isStudentPortal = useLocation().pathname.startsWith('/student');
  const loginPath = isStudentPortal ? '/student/login' : '/login';
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.input<typeof registerSchema>, unknown, z.output<typeof registerSchema>>({ resolver: zodResolver(registerSchema) });
  if (checking) return <PageSpinner />;
  if (user) return <Navigate to={returnPath(user)} replace />;
  return (
    <AuthShell title="Create student account" text="Follow your courses, classes, tests and progress." footer={<>Already have an account? <Link to={loginPath} className="link">Log in</Link></>}>
      <form noValidate className="space-y-5" onSubmit={handleSubmit(async (d) => {
        try { begin((await authService.register(d)).data); } catch (e) { showServerErrors(e, setError); }
      })}>
        <FormError>{errors.root?.message}</FormError>
        <TextField label="Full name" autoComplete="name" error={errors.name?.message} {...register('name')} />
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextField label="Mobile number" type="tel" autoComplete="tel-national" error={errors.mobile?.message} {...register('mobile')} />
        <SelectField label="Current class" options={CURRENT_CLASSES} placeholder="Choose your class" error={errors.currentClass?.message} {...register('currentClass')} />
        <TextField label="Password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." error={errors.password?.message} {...register('password')} />
        <button className="btn btn-primary w-full" disabled={isSubmitting}>{isSubmitting ? 'Creating account' : 'Create account'}</button>
      </form>
    </AuthShell>
  );
}

export function ForgotPasswordPage() {
  useSeo({ title: 'Reset your password | Udvexa', noindex: true });
  const [sent, setSent] = useState('');
  const isStudentPortal = useLocation().pathname.startsWith('/student');
  const loginPath = isStudentPortal ? '/student/login' : '/login';
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.input<typeof forgotPasswordSchema>>({ resolver: zodResolver(forgotPasswordSchema) });
  if (sent) return <AuthShell title="Check your email" text={`If ${sent} has an Udvexa student account, a reset link is on its way. It works for 30 minutes.`} footer={<Link to={loginPath} className="link">Back to log in</Link>}>{null}</AuthShell>;
  return (
    <AuthShell title="Reset your password" text="Enter your email and we will send you a link." footer={<Link to={loginPath} className="link">Back to log in</Link>}>
      <form noValidate className="space-y-5" onSubmit={handleSubmit(async ({ email }) => {
        try { await authService.forgotPassword(email); setSent(email); } catch (e) { showServerErrors(e, setError); }
      })}>
        <FormError>{errors.root?.message}</FormError>
        <TextField label="Email" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <button className="btn btn-primary w-full" disabled={isSubmitting}>Send reset link</button>
      </form>
    </AuthShell>
  );
}

export function ResetPasswordPage() {
  useSeo({ title: 'Choose a new password | Udvexa', noindex: true });
  const navigate = useNavigate();
  const toast = useToast();
  const location = useLocation();
  const isStudentPortal = location.pathname.startsWith('/student');
  const loginPath = isStudentPortal ? '/student/login' : '/login';
  const forgotPath = isStudentPortal ? '/student/forgot-password' : '/forgot-password';
  const token = location.hash.slice(1);
  const { register, handleSubmit, setError, formState: { errors, isSubmitting } } = useForm<z.input<typeof resetPasswordSchema>>({ resolver: zodResolver(resetPasswordSchema), defaultValues: { token } });
  if (!token) return <AuthShell title="This link is incomplete" text="Open the full link from your email, or request a new one." footer={<Link to={forgotPath} className="link">Request a new link</Link>}>{null}</AuthShell>;
  return (
    <AuthShell title="Choose a new password" footer={<Link to={forgotPath} className="link">Request a new link</Link>}>
      <form noValidate className="space-y-5" onSubmit={handleSubmit(async (d) => {
        try {
          await authService.resetPassword(d);
          toast('Your password has been changed.');
          navigate(loginPath, { replace: true });
        } catch (e) { showServerErrors(e, setError); }
      })}>
        <FormError>{errors.root?.message ?? errors.token?.message}</FormError>
        <TextField label="New password" type="password" autoComplete="new-password" hint="At least 8 characters, with a letter and a number." error={errors.password?.message} {...register('password')} />
        <button className="btn btn-primary w-full" disabled={isSubmitting}>Change password</button>
      </form>
    </AuthShell>
  );
}
