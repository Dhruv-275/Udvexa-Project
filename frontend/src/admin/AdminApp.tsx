import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import {
  Activity, Award, BarChart3, Bell, BookOpen, Calendar, ChevronRight, ClipboardList, CreditCard,
  ExternalLink, FileText, GraduationCap, Layers, LayoutDashboard, LogOut, Menu, Moon,
  MessageSquare, Newspaper, PanelLeftClose, PanelLeftOpen, PlayCircle, Radio, Settings, Shield, Sun, Trophy, UserCheck, Users, X,
  type LucideIcon,
} from 'lucide-react';
import { Link, Navigate, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { resolvePermissions, ROLE_LABELS, STAFF_ROLES, type Permission } from '@/shared';
import { messageOf } from '@/api/client';
import { Logo, LogoIcon } from '@/components/Logo';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { longDate } from '@/pages/dashboard/parts';
import { useSeo } from '@/seo/useSeo';
import { LecturesPage, LiveClassesPage, MaterialsPage, ResultsPage, TestsPage } from './AcademicPages';
import { AdminForgotPasswordPage, AdminLoginPage, AdminResetPasswordPage } from './AdminAuthPages';
import { BatchesPage } from './BatchesPage';
import { CoursesPage } from './CoursesPage';
import { DashboardPage } from './DashboardPage';
import { EnquiriesPage } from './EnquiriesPage';
import { EnrollmentsPage } from './EnrollmentsPage';
import { FormsPage, useFormSummary } from './FormsPage';
import { AuditLogsPage, NotificationsPage, PaymentsPage, ReportsPage, ScholarshipsPage, SettingsPage, SupportPage } from './OperationsPages';
import { StaffPage, TeachersPage } from './PeoplePage';
import { ResourcePage } from './ResourcePage';
import { SiteContentPage } from './SiteContentPage';
import { StudentsPage } from './StudentsPage';
import { TestResultsPage } from './TestResultsPage';
import { UsatAdminPage } from './UsatAdminPage';
import { resources } from './resources';
import { useAdminTheme } from './ui';
import './admin.css';

const BlogListPage = lazy(() => import('./blogs/BlogListPage').then((m) => ({ default: m.BlogListPage })));
const BlogEditorPage = lazy(() => import('./blogs/BlogEditorPage').then((m) => ({ default: m.BlogEditorPage })));

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  perm?: Permission;
  end?: boolean;
}

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', icon: LayoutDashboard, perm: 'dashboard.view', end: true },
  { to: '/admin/students', label: 'Students', icon: Users, perm: 'students.view' },
  { to: '/admin/enrollments', label: 'Enrollments', icon: UserCheck, perm: 'students.view' },
  { to: '/admin/courses', label: 'Courses', icon: BookOpen, perm: 'courses.view' },
  { to: '/admin/batches', label: 'Batches', icon: Layers, perm: 'batches.view' },
  { to: '/admin/live-classes', label: 'Live Classes', icon: Radio, perm: 'classes.view' },
  { to: '/admin/lectures', label: 'Recorded Lectures', icon: PlayCircle, perm: 'lectures.view' },
  { to: '/admin/materials', label: 'Study Materials', icon: FileText, perm: 'materials.view' },
  { to: '/admin/tests', label: 'Tests & Exams', icon: ClipboardList, perm: 'tests.view' },
  { to: '/admin/results', label: 'Results', icon: Trophy, perm: 'results.view' },
  { to: '/admin/teachers', label: 'Teachers', icon: GraduationCap, perm: 'teachers.view' },
  { to: '/admin/staff', label: 'Staff Management', icon: Shield, perm: 'staff.view' },
  { to: '/admin/scholarships', label: 'Scholarships', icon: Award, perm: 'scholarships.view' },
  { to: '/admin/blogs', label: 'Blogs', icon: Newspaper, perm: 'content.manage' },
  { to: '/admin/payments', label: 'Payments & Subscriptions', icon: CreditCard, perm: 'payments.view' },
  { to: '/admin/notifications', label: 'Notifications', icon: Bell, perm: 'notifications.manage' },
  { to: '/admin/support', label: 'Support & Queries', icon: MessageSquare, perm: 'support.view' },
  { to: '/admin/reports', label: 'Reports & Analytics', icon: BarChart3, perm: 'reports.view' },
  { to: '/admin/settings', label: 'Settings', icon: Settings, perm: 'settings.view' },
  { to: '/admin/audit-logs', label: 'Activity Logs', icon: Activity, perm: 'audit.view' },
];

function UnreadFormsBadge() {
  const summary = useFormSummary();
  const n = summary.data?.reduce((sum, f) => sum + f.unread, 0) ?? 0;
  return n > 0 ? (
    <span className="ml-auto rounded-full bg-[#B84BE0] px-2 py-0.5 text-[11px] font-bold text-white">{n > 99 ? '99+' : n}</span>
  ) : null;
}

function RequireStaff({ children }: { children: ReactNode }) {
  const { user, checking } = useAuth();
  const location = useLocation();
  if (checking) {
    return (
      <div className="udx-admin grid min-h-dvh place-items-center">
        <div className="size-9 animate-spin rounded-full border-[3px] border-white/15 border-t-[#B84BE0]" />
      </div>
    );
  }
  if (!user || !(STAFF_ROLES as readonly string[]).includes(user.role)) {
    return <Navigate to="/admin/login" state={{ from: location.pathname }} replace />;
  }
  return children;
}

function AdminShell() {
  useSeo({ title: 'Admin Panel | Udvexa', noindex: true });
  const { user, logout } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [theme, setTheme] = useAdminTheme();

  useEffect(() => { setDrawerOpen(false); }, [pathname]);

  const perms = new Set(user!.effectivePermissions ?? resolvePermissions(user!.role, user!.permissions));
  const can = (p?: Permission) => !p || perms.has(p);

  const navItems = ADMIN_NAV.filter((n) => can(n.perm));
  // Fallback for legacy faculty accounts with only content.manage permission
  const effectiveNav = navItems.length > 0 ? navItems : [
    { to: '/admin/blogs', label: 'Blog Posts', icon: FileText },
  ];
  const active = effectiveNav.find((n) => (n.end ? pathname === n.to : pathname.startsWith(n.to))) ?? effectiveNav[0];
  const defaultRoute = effectiveNav[0]?.to ?? '/admin/blogs';

  return (
    <div className="udx-admin flex min-h-dvh" data-theme={theme}>
      {drawerOpen && <div className="fixed inset-0 z-40 bg-black/70 lg:hidden" onClick={() => setDrawerOpen(false)} aria-hidden />}

      {/* Fixed Left Sidebar */}
      <aside
        aria-label="Admin Navigation"
        className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r transition-[width,transform] duration-200 lg:sticky lg:top-0 lg:h-dvh lg:translate-x-0 ${
          drawerOpen ? 'translate-x-0' : '-translate-x-full'
        } ${collapsed ? 'w-[264px] lg:w-[78px]' : 'w-[264px]'}`}
        style={{ background: 'var(--a-sidebar)', borderColor: 'var(--a-border)' }}
      >
        <div className={`flex h-16 items-center border-b px-4 ${collapsed ? 'justify-between lg:justify-center' : 'justify-between'}`} style={{ borderColor: 'var(--a-border)' }}>
          <Link to={defaultRoute} className="flex items-center gap-2 overflow-hidden">
            {collapsed ? (
              <>
                <Logo white={theme === 'dark'} className="h-8 lg:hidden" />
                <LogoIcon className="hidden size-8 lg:block" />
              </>
            ) : (
              <Logo white={theme === 'dark'} className="h-8" />
            )}
          </Link>
          <button
            type="button"
            onClick={() => setCollapsed(!collapsed)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden size-8 place-items-center rounded-lg border lg:grid"
            style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close navigation"
            className="grid size-8 place-items-center rounded-lg border lg:hidden"
            style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            <X className="size-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3">
          <ul className="space-y-1">
            {effectiveNav.map(({ to, label, icon: Icon, end }) => (
              <li key={to}>
                <NavLink
                  to={to}
                  end={end}
                  title={collapsed ? label : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2 text-[0.875rem] font-medium transition-all ${collapsed ? 'lg:justify-center lg:px-0' : ''}`}
                  style={({ isActive }) =>
                    isActive
                      ? {
                          background: 'linear-gradient(135deg, rgba(184, 75, 224, 0.24) 0%, rgba(139, 92, 246, 0.18) 100%)',
                          border: '1px solid rgba(184, 75, 224, 0.45)',
                          color: theme === 'dark' ? '#ffffff' : '#6D28D9',
                        }
                      : { border: '1px solid transparent', color: 'var(--a-muted)' }
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={`size-[17px] shrink-0 ${isActive ? 'text-[#B84BE0]' : ''}`} aria-hidden />
                      <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
                      {!collapsed && to === '/admin/support' && <UnreadFormsBadge />}
                    </>
                  )}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        <div className="border-t p-3 space-y-2" style={{ borderColor: 'var(--a-border)' }}>
          {!collapsed && (
            <div className="a-card-2 px-3 py-2.5">
              <p className="truncate text-xs font-semibold">{user!.name}</p>
              <p className="truncate text-[11px] text-[#e879f9]">{ROLE_LABELS[user!.role] ?? user!.role}</p>
            </div>
          )}
          <div className={`flex ${collapsed ? 'flex-col items-center gap-1.5' : 'gap-2'}`}>
            <a href="/" target="_blank" rel="noopener" className={`a-btn-ghost inline-flex items-center justify-center gap-1.5 py-2 text-xs ${collapsed ? 'size-9' : 'flex-1 px-2.5'}`}>
              <ExternalLink className="size-3.5" />{!collapsed && <span>Website</span>}
            </a>
            <button type="button" onClick={() => logout().catch((e) => toast(messageOf(e), 'error'))} className={`a-btn-ghost inline-flex items-center justify-center gap-1.5 py-2 text-xs hover:text-red-400 ${collapsed ? 'size-9' : 'px-2.5'}`}>
              <LogOut className="size-3.5" />{!collapsed && <span>Log out</span>}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header
          className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6 lg:px-8"
          style={{
            background: theme === 'dark' ? 'rgba(17, 16, 20, 0.88)' : 'rgba(246, 245, 250, 0.88)',
            borderColor: 'var(--a-border)',
          }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open menu" className="a-btn-ghost grid size-9 place-items-center lg:hidden">
              <Menu className="size-4" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs sm:text-sm">
              <Link to="/" className="hidden font-medium sm:inline" style={{ color: 'var(--a-muted)' }}>Udvexa</Link>
              <ChevronRight className="hidden size-3.5 sm:inline" style={{ color: 'var(--a-muted)' }} />
              <Link to={defaultRoute} className="font-medium" style={{ color: 'var(--a-muted)' }}>Admin</Link>
              <ChevronRight className="size-3.5" style={{ color: 'var(--a-muted)' }} />
              <span className="truncate font-semibold">{active?.label ?? 'Panel'}</span>
            </nav>
          </div>
          <div className="flex shrink-0 items-center gap-2.5">
            <span className="hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs md:inline-flex" style={{ background: 'var(--a-card)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
              <Calendar className="size-3.5 text-[#B84BE0]" />
              {longDate(new Date())}
            </span>
            <button
              type="button"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="a-btn-ghost inline-flex h-9 items-center gap-2 rounded-xl px-3 text-xs font-medium"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="size-4 text-[#fbbf24]" aria-hidden />
                  <span className="hidden sm:inline">Light</span>
                </>
              ) : (
                <>
                  <Moon className="size-4 text-[#7C3AED]" aria-hidden />
                  <span className="hidden sm:inline">Dark</span>
                </>
              )}
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6 lg:p-8">
          <Suspense fallback={<div className="py-12 text-center text-sm opacity-70">Loading workspace…</div>}>
            <Routes>
            {can('dashboard.view') && <Route index element={<DashboardPage />} />}
            {can('dashboard.view') && <Route path="dashboard" element={<Navigate to="/admin" replace />} />}
            {can('students.view') && <Route path="students" element={<StudentsPage />} />}
            {can('students.view') && <Route path="enrollments" element={<EnrollmentsPage />} />}
            {can('courses.view') && <Route path="courses" element={<CoursesPage />} />}
            {can('batches.view') && <Route path="batches" element={<BatchesPage />} />}
            {can('classes.view') && <Route path="live-classes" element={<LiveClassesPage />} />}
            {can('lectures.view') && <Route path="lectures" element={<LecturesPage />} />}
            {can('lectures.view') && <Route path="videos" element={<Navigate to="/admin/lectures" replace />} />}
            {can('materials.view') && <Route path="materials" element={<MaterialsPage />} />}
            {can('materials.view') && <Route path="study-materials" element={<Navigate to="/admin/materials" replace />} />}
            {can('tests.view') && <Route path="tests" element={<TestsPage />} />}
            {can('results.view') && <Route path="results" element={<ResultsPage />} />}
            {(can('results.view') || can('tests.view')) && <Route path="lessons/:id/results" element={<TestResultsPage />} />}
            {can('teachers.view') && <Route path="teachers" element={<TeachersPage />} />}
            {can('staff.view') && <Route path="staff" element={<StaffPage />} />}
            {can('scholarships.view') && <Route path="scholarships" element={<ScholarshipsPage />} />}
            {can('payments.view') && <Route path="payments" element={<PaymentsPage />} />}
            {can('notifications.manage') && <Route path="notifications" element={<NotificationsPage />} />}
            {can('support.view') && <Route path="support" element={<SupportPage />} />}
            {can('reports.view') && <Route path="reports" element={<ReportsPage />} />}
            {can('settings.view') && <Route path="settings" element={<SettingsPage />} />}
            {can('audit.view') && <Route path="audit-logs" element={<AuditLogsPage />} />}

            {/* Legacy direct admin URLs preserved for backward compatibility */}
            {can('support.view') && <Route path="forms" element={<FormsPage />} />}
            {can('support.view') && <Route path="enquiries" element={<EnquiriesPage />} />}
            {can('content.manage') && <Route path="site" element={<SiteContentPage />} />}
            {can('scholarships.view') && <Route path="usat" element={<UsatAdminPage />} />}
            {can('content.manage') && <Route path="blogs" element={<BlogListPage />} />}
            {can('content.manage') && <Route path="blogs/create" element={<BlogEditorPage />} />}
            {can('content.manage') && <Route path="blogs/:id/edit" element={<BlogEditorPage />} />}
            {can('content.manage') && <Route path="faculty" element={<ResourcePage path="faculty" resource={resources.faculty} />} />}
            {can('content.manage') && <Route path="achievements" element={<ResourcePage path="achievements" resource={resources.achievements} />} />}
            {can('content.manage') && <Route path="testimonials" element={<ResourcePage path="testimonials" resource={resources.testimonials} />} />}
            {can('content.manage') && <Route path="faqs" element={<ResourcePage path="faqs" resource={resources.faqs} />} />}
            {can('staff.view') && <Route path="users" element={<ResourcePage path="users" resource={resources.users} />} />}

            <Route path="*" element={<Navigate to={defaultRoute} replace />} />
            </Routes>
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export function AdminApp() {
  return (
    <Routes>
      <Route path="login" element={<AdminLoginPage />} />
      <Route path="forgot-password" element={<AdminForgotPasswordPage />} />
      <Route path="reset-password" element={<AdminResetPasswordPage />} />
      <Route path="*" element={<RequireStaff><AdminShell /></RequireStaff>} />
    </Routes>
  );
}
