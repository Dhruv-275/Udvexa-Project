import { useEffect, useState } from 'react';
import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Award, BarChart3, Bell, BookOpen, Calendar, CalendarDays, ChevronRight, ExternalLink, FileText,
  LayoutDashboard, LifeBuoy, LogOut, Mail, Menu, Moon, PanelLeftClose, PanelLeftOpen, Phone, Radio,
  Settings, Sun, TrendingUp, Trophy, X, type LucideIcon,
} from 'lucide-react';
import type { DashBadge, StudentDashboard } from '@/shared';
import { get, messageOf } from '@/api/client';
import { Logo, LogoIcon } from '@/components/Logo';
import { Confetti, Medal, TIER_LABEL } from '@/components/dashboard/Art';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useSeo } from '@/seo/useSeo';
import { badgeIcon, initials, longDate, Ring } from './dashboard/parts';
import { Achievements, Leaderboard, Overview, ProfileSettings, Progress, Schedule, Tests } from './dashboard/sections';
import {
  CourseWorkspaceView, MyCoursesView, StudentLiveClassesView, StudentMaterialsView,
  StudentNotificationsView, StudentSupportView,
} from './dashboard/StudentLearning';
import './dashboard/dashboard.css';

function buildNav(base: string): { to: string; label: string; crumb: string; icon: LucideIcon; end?: boolean }[] {
  return [
    { to: base, label: 'Dashboard', crumb: 'Overview', icon: LayoutDashboard, end: true },
    { to: `${base}/courses`, label: 'My Courses', crumb: 'My Courses', icon: BookOpen },
    { to: `${base}/live-classes`, label: 'Live Classes', crumb: 'Live Classes', icon: Radio },
    { to: `${base}/materials`, label: 'Study Materials', crumb: 'Study Materials', icon: FileText },
    { to: `${base}/schedule`, label: 'Schedule', crumb: 'Schedule', icon: CalendarDays },
    { to: `${base}/tests`, label: 'Tests and Analysis', crumb: 'Tests and Analysis', icon: BarChart3 },
    { to: `${base}/progress`, label: 'Progress', crumb: 'Progress', icon: TrendingUp },
    { to: `${base}/achievements`, label: 'Achievements', crumb: 'Achievements', icon: Award },
    { to: `${base}/leaderboard`, label: 'Leaderboard', crumb: 'Leaderboard', icon: Trophy },
    { to: `${base}/notifications`, label: 'Notifications', crumb: 'Notifications', icon: Bell },
    { to: `${base}/support`, label: 'Support', crumb: 'Support', icon: LifeBuoy },
    { to: `${base}/profile`, label: 'Profile and Password', crumb: 'Profile and Password', icon: Settings },
  ];
}

function usePersisted<T>(key: string, initial: T) {
  const [val, setVal] = useState<T>(() => {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? initial : (JSON.parse(raw) as T);
    } catch { return initial; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage may be off */ }
  }, [key, val]);
  return [val, setVal] as const;
}

/** Shows a badge the student earned since their last visit on this device. */
function Celebration({ d }: { d: StudentDashboard }) {
  const key = `udx-badges-seen:${d.profile.rollNumber}`;
  const [fresh, setFresh] = useState<DashBadge[]>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null) return [];
      const seen = new Set<string>(JSON.parse(raw));
      return d.badges.filter((b) => b.earned && !seen.has(b.id));
    } catch { return []; }
  });
  useEffect(() => {
    try { localStorage.setItem(key, JSON.stringify(d.badges.filter((b) => b.earned).map((b) => b.id))); } catch { /* storage may be off */ }
  }, [d.badges, key]);
  if (!fresh.length) return null;
  const b = fresh[fresh.length - 1];
  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="celebrate-title"
      onKeyDown={(e) => e.key === 'Escape' && setFresh([])}
    >
      <div className="d-card rise relative w-full max-w-sm overflow-hidden px-6 pt-8 pb-6 text-center shadow-2xl">
        <Confetti />
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-44"
          style={{ background: 'radial-gradient(circle at 50% 0%, rgba(184, 75, 224, 0.28), transparent 70%)' }}
          aria-hidden
        />
        <div className="relative mx-auto w-fit"><Medal tier={b.tier} icon={badgeIcon(b.id)} size={124} /></div>
        <p className="relative mt-3 text-xs font-semibold tracking-wide uppercase text-[#e879f9]">{TIER_LABEL[b.tier]} badge earned</p>
        <h2 id="celebrate-title" className="relative mt-1 !text-2xl">{b.title}</h2>
        <p className="relative mt-1 text-sm" style={{ color: 'var(--d-muted)' }}>{b.description}</p>
        {fresh.length > 1 && <p className="relative mt-2 text-xs" style={{ color: 'var(--d-muted)' }}>And {fresh.length - 1} more since your last visit.</p>}
        <div className="relative mt-6 grid gap-2">
          <button type="button" autoFocus className="d-btn-accent py-2.5 text-sm" onClick={() => setFresh([])}>Keep going</button>
          <Link to="/dashboard/achievements" className="d-btn-ghost py-2.5 text-sm" onClick={() => setFresh([])}>See all badges</Link>
        </div>
      </div>
    </div>
  );
}

function SidebarProfile({ d, collapsed }: { d: StudentDashboard; collapsed: boolean }) {
  const { logout } = useAuth();
  const toast = useToast();
  const p = d.profile;
  const xpPct = d.level.to ? ((d.level.xp - d.level.from) / (d.level.to - d.level.from)) * 100 : 100;

  return (
    <div className="border-t pt-4" style={{ borderColor: 'var(--d-border)' }}>
      <div
        className={`rounded-2xl border ${collapsed ? 'p-2' : 'p-3.5'}`}
        style={{ background: 'var(--d-card)', borderColor: 'var(--d-border)' }}
      >
        <div className={`flex items-center ${collapsed ? 'justify-center' : 'gap-3'}`}>
          <Ring value={xpPct} size={collapsed ? 42 : 48} stroke={3.5} color="#B84BE0" label={`${d.level.name} level progress`}>
            <span
              className="grid size-[34px] place-items-center rounded-full text-xs font-bold text-white"
              style={{ background: 'linear-gradient(135deg, #B84BE0 0%, #8B5CF6 100%)' }}
            >
              {initials(p.name)}
            </span>
          </Ring>
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{p.name}</p>
              <p className="truncate text-xs" style={{ color: 'var(--d-muted)' }}>
                {[p.currentClass, d.level.name].filter(Boolean).join(' · ')}
              </p>
            </div>
          )}
        </div>

        {!collapsed && (
          <dl className="mt-3 space-y-1.5 border-t pt-3 text-xs" style={{ borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}>
            <div className="flex justify-between gap-2">
              <dt>Roll no.</dt>
              <dd className="font-semibold tabular-nums" style={{ color: 'var(--d-text)' }}>{p.rollNumber || '–'}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Mail className="size-3.5 shrink-0" aria-hidden />
              <dd className="truncate" title={p.email}>{p.email}</dd>
            </div>
            <div className="flex items-center gap-2">
              <Phone className="size-3.5 shrink-0" aria-hidden />
              <dd className="tabular-nums">{p.mobile}</dd>
            </div>
          </dl>
        )}
      </div>

      <div className={`mt-2.5 flex ${collapsed ? 'flex-col items-center gap-1.5' : 'items-center gap-2'}`}>
        <Link
          to="/"
          title="Back to Udvexa website"
          className={`d-btn-ghost inline-flex items-center justify-center gap-1.5 py-2 text-xs ${collapsed ? 'size-10' : 'flex-1 px-3'}`}
        >
          <ExternalLink className="size-3.5 shrink-0" aria-hidden />
          {!collapsed && <span>Website</span>}
        </Link>
        <button
          type="button"
          title="Log out"
          onClick={() => logout().catch((e) => toast(messageOf(e), 'error'))}
          className={`d-btn-ghost inline-flex items-center justify-center gap-1.5 py-2 text-xs hover:!border-red-500/40 hover:text-red-400 ${collapsed ? 'size-10' : 'px-3'}`}
        >
          <LogOut className="size-3.5 shrink-0" aria-hidden />
          {!collapsed && <span>Log out</span>}
        </button>
      </div>
    </div>
  );
}

function DashboardLoading() {
  return (
    <div className="grid min-h-screen lg:grid-cols-[260px_minmax(0,1fr)]">
      <div className="hidden border-r p-5 lg:block" style={{ background: 'var(--d-sidebar)', borderColor: 'var(--d-border)' }}>
        <div className="h-9 w-32 animate-pulse rounded-xl bg-white/10" />
        <div className="mt-8 space-y-2.5">
          {Array.from({ length: 7 }, (_, i) => <div key={i} className="h-10 animate-pulse rounded-xl bg-white/[0.06]" />)}
        </div>
      </div>
      <div className="space-y-6 p-5 sm:p-7">
        <div className="h-12 animate-pulse rounded-2xl bg-white/[0.06]" />
        <div className="h-32 animate-pulse rounded-2xl bg-white/[0.06]" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/[0.06]" />)}
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  useSeo({ title: 'My dashboard | Udvexa', noindex: true });
  const { pathname } = useLocation();
  const base = pathname.startsWith('/student') ? '/student' : '/dashboard';
  const nav = buildNav(base);
  const [theme, setTheme] = usePersisted<'dark' | 'light'>('udx-dash-theme', 'dark');
  const [collapsed, setCollapsed] = usePersisted<boolean>('udx-dash-collapsed', false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const query = useQuery({
    queryKey: ['me', 'dashboard'],
    queryFn: () => get<StudentDashboard>('/my/dashboard'),
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    setDrawerOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDrawerOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const activeNav = nav.find((n) => (n.end ? pathname === n.to || pathname === `${base}/dashboard` : pathname.startsWith(n.to))) ?? nav[0];

  const d = query.data;

  return (
    <div className="udx-dash" data-theme={theme}>
      {d !== undefined ? (
          <div className="flex min-h-screen">
            {/* Mobile Drawer Backdrop */}
            {drawerOpen && (
              <div
                className="fixed inset-0 z-40 bg-black/65 backdrop-blur-xs lg:hidden"
                onClick={() => setDrawerOpen(false)}
                aria-hidden
              />
            )}

            {/* Left Fixed / Collapsible Sidebar */}
            <aside
              aria-label="Student Dashboard Sidebar"
              className={`fixed inset-y-0 left-0 z-50 flex flex-col border-r transition-[width,transform] duration-200 lg:sticky lg:top-0 lg:h-screen lg:translate-x-0 ${
                drawerOpen ? 'translate-x-0' : '-translate-x-full'
              } ${collapsed ? 'w-[260px] lg:w-[82px]' : 'w-[260px]'}`}
              style={{ background: 'var(--d-sidebar)', borderColor: 'var(--d-border)' }}
            >
              {/* Brand Header */}
              <div className={`flex h-16 items-center border-b px-4 ${collapsed ? 'justify-between lg:justify-center' : 'justify-between'}`} style={{ borderColor: 'var(--d-border)' }}>
                <Link to={base} className="flex items-center gap-2.5 overflow-hidden" aria-label="Udvexa Dashboard">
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
                  title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                  className="hidden size-8 place-items-center rounded-lg border transition-colors hover:border-[#B84BE0]/50 lg:grid"
                  style={{ borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}
                >
                  {collapsed ? <PanelLeftOpen className="size-4" aria-hidden /> : <PanelLeftClose className="size-4" aria-hidden />}
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="grid size-8 place-items-center rounded-lg border lg:hidden"
                  style={{ borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              {/* Navigation Links */}
              <nav aria-label="Dashboard" className="flex-1 overflow-y-auto px-3 py-4">
                <ul className="space-y-1.5">
                  {nav.map(({ to, label, icon: Icon, end }) => (
                    <li key={to}>
                      <NavLink
                        to={to}
                        end={end}
                        title={collapsed ? label : undefined}
                        className={({ isActive }) =>
                          `group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-150 ${
                            collapsed ? 'lg:justify-center lg:px-0' : ''
                          } ${isActive ? 'text-white shadow-sm' : 'hover:bg-white/[0.04]'}`
                        }
                        style={({ isActive }) =>
                          isActive
                            ? {
                                background: 'linear-gradient(135deg, rgba(184, 75, 224, 0.24) 0%, rgba(139, 92, 246, 0.18) 100%)',
                                border: '1px solid rgba(184, 75, 224, 0.45)',
                                color: theme === 'dark' ? '#FFFFFF' : '#6D28D9',
                              }
                            : {
                                border: '1px solid transparent',
                                color: 'var(--d-muted)',
                              }
                        }
                      >
                        {({ isActive }) => (
                          <>
                            <Icon
                              className={`size-[18px] shrink-0 transition-transform duration-150 group-hover:scale-105 ${
                                isActive ? 'text-[#B84BE0]' : ''
                              }`}
                              aria-hidden
                            />
                            <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
                          </>
                        )}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </nav>

              {/* Bottom Student Profile */}
              <div className="px-3 pb-4">
                <SidebarProfile d={d} collapsed={collapsed} />
              </div>
            </aside>

            {/* Right Main Workspace */}
            <div className="flex min-w-0 flex-1 flex-col">
              {/* Top Utility Bar */}
              <header
                className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b px-4 backdrop-blur-md sm:px-6 lg:px-8"
                style={{
                  background: theme === 'dark' ? 'rgba(17, 16, 20, 0.86)' : 'rgba(246, 245, 250, 0.88)',
                  borderColor: 'var(--d-border)',
                }}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setDrawerOpen(true)}
                    aria-label="Open navigation menu"
                    className="d-btn-ghost grid size-9 shrink-0 place-items-center !rounded-xl lg:hidden"
                  >
                    <Menu className="size-4" aria-hidden />
                  </button>

                  {/* Breadcrumbs */}
                  <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-xs sm:text-sm">
                    <Link to="/" className="hidden font-medium transition-colors hover:text-[#B84BE0] sm:inline" style={{ color: 'var(--d-muted)' }}>
                      Udvexa
                    </Link>
                    <ChevronRight className="hidden size-3.5 shrink-0 sm:inline" style={{ color: 'var(--d-muted)' }} aria-hidden />
                    <Link to={base} className="font-medium transition-colors hover:text-[#B84BE0]" style={{ color: 'var(--d-muted)' }}>
                      Student Portal
                    </Link>
                    <ChevronRight className="size-3.5 shrink-0" style={{ color: 'var(--d-muted)' }} aria-hidden />
                    <span className="truncate font-semibold">{activeNav.crumb}</span>
                  </nav>
                </div>

                {/* Current Date & Theme Toggle */}
                <div className="flex shrink-0 items-center gap-2.5">
                  <span
                    className="hidden items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium md:inline-flex"
                    style={{ background: 'var(--d-card)', borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}
                  >
                    <Calendar className="size-3.5 text-[#B84BE0]" aria-hidden />
                    {longDate(new Date())}
                  </span>

                  <button
                    type="button"
                    onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                    aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                    title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
                    className="d-btn-ghost inline-flex h-9 items-center gap-2 px-3 text-xs"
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

              {/* Main Content */}
              <main id="main" tabIndex={-1} className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8 lg:py-7">
                <Routes>
                  <Route index element={<Overview d={d} />} />
                  <Route path="dashboard" element={<Overview d={d} />} />
                  <Route path="courses" element={<MyCoursesView base={base} />} />
                  <Route path="courses/:slug" element={<CourseWorkspaceView base={base} />} />
                  <Route path="courses/:slug/learn" element={<CourseWorkspaceView base={base} />} />
                  <Route path="live-classes" element={<StudentLiveClassesView d={d} base={base} />} />
                  <Route path="materials" element={<StudentMaterialsView />} />
                  <Route path="study-materials" element={<StudentMaterialsView />} />
                  <Route path="schedule" element={<Schedule d={d} />} />
                  <Route path="tests" element={<Tests d={d} />} />
                  <Route path="tests/:testId" element={<Tests d={d} />} />
                  <Route path="results" element={<Tests d={d} />} />
                  <Route path="results/:attemptId" element={<Tests d={d} />} />
                  <Route path="progress" element={<Progress d={d} />} />
                  <Route path="achievements" element={<Achievements d={d} />} />
                  <Route path="leaderboard" element={<Leaderboard d={d} />} />
                  <Route path="notifications" element={<StudentNotificationsView />} />
                  <Route path="support" element={<StudentSupportView />} />
                  <Route path="profile" element={<ProfileSettings d={d} />} />
                  <Route path="settings" element={<ProfileSettings d={d} />} />
                  <Route path="*" element={<Navigate to={base} replace />} />
                </Routes>
              </main>
            </div>

            <Celebration d={d} />
          </div>
      ) : query.isError ? (
        <div className="grid min-h-screen place-items-center p-6">
          <div className="d-card max-w-md p-6 text-center">
            <p className="text-lg font-semibold">This could not be loaded</p>
            <p className="mt-1.5 text-sm" style={{ color: 'var(--d-muted)' }}>{messageOf(query.error)}</p>
            <button type="button" className="d-btn-accent mt-5 px-5 py-2.5 text-sm" onClick={() => query.refetch()}>Try again</button>
          </div>
        </div>
      ) : (
        <DashboardLoading />
      )}
    </div>
  );
}
