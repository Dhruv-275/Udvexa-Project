import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  Activity, AlertTriangle, BookOpen, CalendarDays, ClipboardList, Clock, GraduationCap, Inbox,
  IndianRupee, Layers, PlayCircle, Radio, TrendingUp, UserCheck, Users,
} from 'lucide-react';
import { ENQUIRY_STATUSES, type AdminOverview } from '@/shared';
import { get } from '@/api/client';
import { TrophyArt } from '@/components/dashboard/Art';
import { ChartCard, DataTable as ChartTable, SERIES, StackedColumns } from '@/components/dashboard/Charts';
import { Loaded, Skeleton } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { Bar, Card, Empty, greeting, longDate, plural, Ring, shortDate, timeOf } from '@/pages/dashboard/parts';
import { rupees } from '@/utils/format';
import { statusLabel, statusTone } from './EnquiriesPage';
import { Badge } from './ui';

type ExtendedOverview = Omit<AdminOverview, 'daily'> & {
  platformKpis?: {
    totalStudents: number; activeStudents: number; totalCourses: number; activeBatches: number;
    totalTeachers: number; liveClassesToday: number; totalRecordedLectures: number; upcomingTests: number;
    totalRevenue: number; pendingEnquiries: number;
  };
  pendingTasks?: { newEnquiries: number; openTickets: number; pendingScholarships: number; studentsNeedingAttention: number };
  recentRegistrations?: { id: string; name: string; email: string; rollNumber: string; currentClass: string; coursesCount: number; createdAt: string }[];
  upcomingClasses?: { id: string; title: string; course: string; teacher: string; startsAt: string; durationMinutes: number; status: string }[];
  recentActivities?: { id: string; actorName: string; action: string; summary: string; createdAt: string }[];
  daily: (AdminOverview['daily'][number] & { revenue?: number })[];
};

const dash = (v: number | null, suffix = '%') => (v === null ? '–' : `${v}${suffix}`);

function StatCard({ label, value, sub, icon: Icon, to, tone = '#B84BE0' }: {
  label: string; value: ReactNode; sub: ReactNode; icon: any; to: string; tone?: string;
}) {
  return (
    <Link to={to} className="a-card flex flex-col justify-between p-4 transition-transform duration-150 hover:-translate-y-0.5 hover:border-[#B84BE0]/40">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--a-muted)' }}>{label}</span>
        <span className="grid size-8 place-items-center rounded-lg" style={{ background: 'var(--a-card-2)', color: tone }}>
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <p className="mt-2.5 text-2xl font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-xs" style={{ color: 'var(--a-muted)' }}>{sub}</p>
    </Link>
  );
}

function Hero({ d, name, range, setRange }: { d: ExtendedOverview; name: string; range: string; setRange: (r: string) => void }) {
  const k = d.kpis;
  const live = d.today.filter((t) => t.kind === 'live').length;
  const tests = d.today.filter((t) => t.kind === 'test').length;

  return (
    <section
      className="a-card relative overflow-hidden p-6 sm:p-7"
      style={{ background: 'radial-gradient(120% 140% at 0% 0%, rgba(184, 75, 224, 0.22) 0%, rgba(139, 92, 246, 0.08) 45%, var(--a-card) 100%)' }}
    >
      <div className="pointer-events-none absolute -top-20 -right-12 size-64 rounded-full bg-[#B84BE0]/15 blur-3xl" aria-hidden />
      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#e879f9]">{longDate(new Date())}</p>
          <h1 className="mt-1 !text-[1.85rem] sm:!text-[2.25rem] font-bold">{greeting()}, {name}</h1>
          <p className="mt-1 max-w-xl text-sm" style={{ color: 'var(--a-muted)' }}>
            {live + tests ? `Today: ${[live && plural(live, 'live class', 'live classes'), tests && plural(tests, 'test')].filter(Boolean).join(' and ')}.` : 'No live classes or tests scheduled today.'}
            {k.newEnquiries > 0 && ` ${plural(k.newEnquiries, 'pending enquiry', 'pending enquiries')} awaiting follow-up.`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border p-1" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }} role="group" aria-label="Reporting window">
            {([['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days']] as const).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setRange(val)}
                className="rounded-lg px-3 py-1 text-xs font-semibold transition-all"
                style={range === val ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', color: '#fff' } : { color: 'var(--a-muted)' }}
              >
                {label}
              </button>
            ))}
          </div>
          <Link to="/admin/live-classes" className="a-btn-accent inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm">
            <CalendarDays className="size-4" aria-hidden />Schedule Class
          </Link>
        </div>
      </div>

      <dl className="relative mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
        {([
          ['Active Students', k.students, `${k.enrolled} enrolled in courses`],
          ['Weekly Active', k.active7d, k.enrolled ? `${Math.round((k.active7d / Math.max(1, k.enrolled)) * 100)}% of enrolled` : 'No enrolments yet'],
          ['30-Day Attendance', dash(k.attendance30d), 'Live classes attended'],
          ['Average Test Score', dash(k.avgScore30d), `${plural(k.tests30d, 'test')} submitted`],
        ] as const).map(([label, v, sub]) => (
          <div key={label} className="a-card-2 px-4 py-3.5">
            <dt className="text-xs" style={{ color: 'var(--a-muted)' }}>{label}</dt>
            <dd className="mt-0.5 text-2xl font-bold tabular-nums">{v}</dd>
            <dd className="text-xs" style={{ color: 'var(--a-muted)' }}>{sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function PlatformKpis({ d }: { d: ExtendedOverview }) {
  const p = d.platformKpis;
  if (!p) return null;
  return (
    <section aria-label="Platform overview metrics" className="grid grid-cols-2 gap-3.5 sm:grid-cols-3 lg:grid-cols-5">
      <StatCard label="Total Students" value={p.totalStudents} sub="All student accounts" icon={Users} to="/admin/students" tone="#e879f9" />
      <StatCard label="Active Students" value={p.activeStudents} sub="Currently enabled" icon={UserCheck} to="/admin/students" tone="#4ade80" />
      <StatCard label="Total Courses" value={p.totalCourses} sub="Active catalogue" icon={BookOpen} to="/admin/courses" tone="#c4b5fd" />
      <StatCard label="Active Batches" value={p.activeBatches} sub="Running cohorts" icon={Layers} to="/admin/batches" tone="#38bdf8" />
      <StatCard label="Total Teachers" value={p.totalTeachers} sub="Teaching faculty" icon={GraduationCap} to="/admin/teachers" tone="#fbbf24" />
      <StatCard label="Live Today" value={p.liveClassesToday} sub="Scheduled live classes" icon={Radio} to="/admin/live-classes" tone="#f87171" />
      <StatCard label="Recorded Lectures" value={p.totalRecordedLectures} sub="Published videos" icon={PlayCircle} to="/admin/lectures" tone="#a78bfa" />
      <StatCard label="Upcoming Tests" value={p.upcomingTests} sub="Scheduled exams" icon={ClipboardList} to="/admin/tests" tone="#34d399" />
      <StatCard label="Total Revenue" value={rupees(p.totalRevenue)} sub="Verified paid orders" icon={IndianRupee} to="/admin/payments" tone="#f472b6" />
      <StatCard label="Pending Enquiries" value={p.pendingEnquiries} sub="Awaiting response" icon={Inbox} to="/admin/support" tone="#fb923c" />
    </section>
  );
}

export function DashboardPage() {
  const { user } = useAuth();
  const [range, setRange] = useState('30d');
  const query = useQuery({
    queryKey: ['admin', 'overview', range],
    queryFn: () => get<ExtendedOverview>('/admin/overview', { range }),
    refetchOnWindowFocus: true,
  });

  return (
    <Loaded query={query} loading={<div className="space-y-6"><Skeleton className="h-56 rounded-2xl bg-white/5" /><Skeleton className="h-32 rounded-2xl bg-white/5" /><Skeleton className="h-72 rounded-2xl bg-white/5" /></div>}>
      {(d) => {
        const label = (date: string) => shortDate(`${date}T12:00:00+05:30`);
        const activeSeries = d.daily.map((x) => ({ label: label(x.date), title: label(x.date), values: [x.activeStudents] }));
        const signupSeries = d.daily.map((x) => ({ label: label(x.date), title: label(x.date), values: [x.signups] }));
        const revenueSeries = d.daily.map((x) => ({ label: label(x.date), title: label(x.date), values: [x.revenue ?? 0] }));
        const hasAny = (rows: { values: number[] }[]) => rows.some((r) => r.values[0] > 0);
        const totalEnq = d.enquiries.byStatus.reduce((n, s) => n + s.count, 0);
        const maxEnq = Math.max(1, ...d.enquiries.byCourse.map((c) => c.count));
        const tiers = ['gold', 'silver', 'bronze'] as const;

        return (
          <div className="space-y-6">
            <Hero d={d} name={user!.name.split(' ')[0]} range={range} setRange={setRange} />

            <PlatformKpis d={d} />

            {/* Pending Tasks + Upcoming Live Classes */}
            <div className="grid gap-6 xl:grid-cols-[1fr_1.4fr]">
              <Card title="Pending Administrative Tasks" note="Items requiring staff attention">
                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: 'New Enquiries', count: d.pendingTasks?.newEnquiries ?? d.kpis.newEnquiries, to: '/admin/support' },
                    { label: 'Open Support Tickets', count: d.pendingTasks?.openTickets ?? 0, to: '/admin/support' },
                    { label: 'Scholarship Reviews', count: d.pendingTasks?.pendingScholarships ?? 0, to: '/admin/scholarships' },
                    { label: 'Students Needing Call', count: d.pendingTasks?.studentsNeedingAttention ?? d.attention.length, to: '/admin/students' },
                  ].map((item) => (
                    <Link key={item.label} to={item.to} className="a-card-2 p-4 transition-colors hover:border-[#B84BE0]/45">
                      <p className="text-2xl font-bold tabular-nums text-[#e879f9]">{item.count}</p>
                      <p className="mt-1 text-xs font-medium" style={{ color: 'var(--a-muted)' }}>{item.label}</p>
                    </Link>
                  ))}
                </div>
              </Card>

              <Card title="Upcoming Live Classes" note="Next scheduled live sessions across courses" action={<Link to="/admin/live-classes" className="link text-xs">Manage all →</Link>}>
                {!d.upcomingClasses?.length ? (
                  <Empty icon={CalendarDays} title="No upcoming live classes">Schedule a live class from Live Classes.</Empty>
                ) : (
                  <ul className="-my-2 divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {d.upcomingClasses.map((c) => (
                      <li key={c.id} className="flex items-center justify-between gap-4 py-3">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{c.title}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--a-muted)' }}>{c.course}{c.teacher ? ` · ${c.teacher}` : ''}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-xs font-semibold tabular-nums">{shortDate(c.startsAt)} · {timeOf(c.startsAt)}</p>
                          <Badge tone={c.status === 'live' ? 'red' : 'purple'}>{c.status}</Badge>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* Analytics Charts */}
            <div className="grid gap-6 xl:grid-cols-3">
              <ChartCard
                title="Student Activity"
                note={`Daily active students (${range})`}
                table={<ChartTable head={['Day', 'Active', 'Sign-ups']} rows={[...d.daily].reverse().map((x) => [label(x.date), x.activeStudents, x.signups])} />}
              >
                {hasAny(activeSeries) ? <StackedColumns data={activeSeries} series={[{ name: 'Active students', color: SERIES.blue }]} label="Active students" /> : <Empty icon={Users} title="No activity yet">Student engagement will appear here.</Empty>}
              </ChartCard>

              <ChartCard
                title="Student Registrations"
                note={`New sign-ups (${range})`}
                table={<ChartTable head={['Day', 'Registrations']} rows={[...d.daily].reverse().map((x) => [label(x.date), x.signups])} />}
              >
                {hasAny(signupSeries) ? <StackedColumns data={signupSeries} series={[{ name: 'Registrations', color: SERIES.violet }]} label="Registrations" /> : <Empty icon={TrendingUp} title="No sign-ups in period">New student registrations appear here.</Empty>}
              </ChartCard>

              <ChartCard
                title="Revenue Analytics"
                note={`Paid orders (${range})`}
                table={<ChartTable head={['Day', 'Revenue (₹)']} rows={[...d.daily].reverse().map((x) => [label(x.date), x.revenue ?? 0])} />}
              >
                {hasAny(revenueSeries) ? <StackedColumns data={revenueSeries} series={[{ name: 'Revenue (₹)', color: '#22c55e' }]} label="Revenue" /> : <Empty icon={IndianRupee} title="No payments in period">Paid course orders appear here.</Empty>}
              </ChartCard>
            </div>

            {/* Recent Test Submissions & Today */}
            <div className="grid gap-6 xl:grid-cols-[1.4fr_1fr]">
              <Card title="Recent Test Submissions" note="Scores, average, and toppers" pad={false}>
                {d.recentTests.length === 0 ? (
                  <div className="p-5"><Empty icon={ClipboardList} title="No tests opened yet">Published tests appear here once they start.</Empty></div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[38rem] text-left text-sm">
                      <thead className="border-y text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                        <tr><th className="px-5 py-3">Test</th><th className="py-3">Taken</th><th className="py-3">Avg</th><th className="py-3">Topper</th><th className="px-5 py-3 text-right">Results</th></tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                        {d.recentTests.map((t) => (
                          <tr key={t.id}>
                            <td className="px-5 py-3"><p className="font-semibold">{t.title}</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{t.course} · {shortDate(t.startsAt)}</p></td>
                            <td className="py-3 tabular-nums"><strong>{t.takers}</strong>/{t.enrolled}<Bar value={t.enrolled ? (t.takers / t.enrolled) * 100 : 0} className="mt-1 h-1.5 w-20" /></td>
                            <td className="py-3 font-semibold tabular-nums">{dash(t.average)}</td>
                            <td className="py-3">{t.topper ? <><p className="font-medium">{t.topper.name}</p><p className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{t.topper.score}/{t.topper.total}</p></> : '–'}</td>
                            <td className="px-5 py-3 text-right"><Link to={`/admin/lessons/${t.id}/results`} className="a-btn-ghost px-3 py-1.5 text-xs">View</Link></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card title="Recent Activity Logs" note="Latest staff & security events" action={<Link to="/admin/audit-logs" className="link text-xs">All logs →</Link>}>
                {!d.recentActivities?.length ? (
                  <Empty icon={Activity} title="No audit events yet">Staff and security actions are logged automatically.</Empty>
                ) : (
                  <ul className="-my-2 divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {d.recentActivities.map((a) => (
                      <li key={a.id} className="py-2.5">
                        <p className="text-sm font-medium">{a.summary}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{a.actorName} · {shortDate(a.createdAt)} · {timeOf(a.createdAt)}</p>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* Recent Registrations, Top Students & Attention */}
            <div className="grid gap-6 xl:grid-cols-3">
              <Card title="Recent Registrations" action={<Link to="/admin/students" className="link text-xs">All students →</Link>}>
                {!d.recentRegistrations?.length ? (
                  <Empty icon={Users} title="No students yet">Students appear here as they join.</Empty>
                ) : (
                  <ul className="-my-2 divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {d.recentRegistrations.map((s) => (
                      <li key={s.id} className="flex items-center justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold">{s.name}</p>
                          <p className="truncate text-xs" style={{ color: 'var(--a-muted)' }}>{[s.rollNumber, s.currentClass].filter(Boolean).join(' · ')}</p>
                        </div>
                        <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{shortDate(s.createdAt)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Top Performing Students" note="By total test score">
                {d.topStudents.length === 0 ? (
                  <Empty icon={Users} title="No rankings yet">Updates as students submit tests.</Empty>
                ) : (
                  <ol className="-my-2 divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {d.topStudents.slice(0, 6).map((s, i) => (
                      <li key={s.id} className="flex items-center gap-3 py-2.5">
                        <span className="grid w-6 shrink-0 place-items-center text-xs font-bold">{i < 3 ? <TrophyArt size={20} tier={tiers[i]} /> : i + 1}</span>
                        <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{s.name}</span><span className="text-xs" style={{ color: 'var(--a-muted)' }}>{[s.rollNumber, s.className].filter(Boolean).join(' · ')}</span></span>
                        <span className="text-right text-xs font-semibold tabular-nums">{s.points} pts<br /><span style={{ color: 'var(--a-muted)' }}>{s.average}% avg</span></span>
                      </li>
                    ))}
                  </ol>
                )}
              </Card>

              <Card title="Attention Required" note="Inactive, low score or low attendance">
                {d.attention.length === 0 ? (
                  <Empty icon={Users} title="All students on track">No enrolled student is flagged right now.</Empty>
                ) : (
                  <ul className="-my-2 divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {d.attention.slice(0, 5).map((s) => (
                      <li key={s.id} className="flex items-center gap-3 py-2.5">
                        <AlertTriangle className="size-4 shrink-0 text-amber-400" aria-hidden />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-medium">{s.name} <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{s.rollNumber}</span></p>
                          <p className="text-xs text-amber-300">{s.reason === 'inactive' ? 'No activity 7+ days' : s.reason === 'low-score' ? 'Average below 40%' : 'Low attendance'}</p>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* Popular Courses & Enquiry Pipeline */}
            <div className="grid gap-6 xl:grid-cols-[1.3fr_1fr]">
              <Card title="Popular Courses & Performance" pad={false}>
                {d.courses.length === 0 ? (
                  <div className="p-5"><Empty icon={BookOpen} title="No published courses">Publish a course to view metrics.</Empty></div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[34rem] text-left text-sm">
                      <thead className="border-y text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                        <tr><th className="px-5 py-3">Course</th><th className="py-3 text-right">Students</th><th className="py-3 text-right">Held 30d</th><th className="py-3 pl-5">Attendance</th><th className="px-5 py-3 text-right">Avg Score</th></tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                        {d.courses.slice(0, 8).map((c) => (
                          <tr key={c.id}>
                            <td className="px-5 py-3 font-medium">{c.title}</td>
                            <td className="py-3 text-right font-semibold tabular-nums">{c.enrolled}</td>
                            <td className="py-3 text-right tabular-nums">{c.held30d}</td>
                            <td className="py-3 pl-5">{c.attendance === null ? '–' : <span className="flex items-center gap-2"><Bar value={c.attendance} color="#22c55e" className="h-1.5 w-16" /><span className="text-xs tabular-nums">{c.attendance}%</span></span>}</td>
                            <td className="px-5 py-3 text-right font-semibold tabular-nums">{dash(c.avgScore)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>

              <Card title="Enquiry Pipeline" note={`${d.kpis.enquiries30d} in period · ${d.kpis.enrolledFromEnquiries30d} enrolled`}>
                <div className="flex items-center gap-5">
                  <Ring value={d.kpis.enquiries30d ? (d.kpis.enrolledFromEnquiries30d / d.kpis.enquiries30d) * 100 : 0} size={80} stroke={8} color="#22c55e" label="Enquiry conversion">
                    <span className="text-base font-bold">{d.kpis.enquiries30d ? `${Math.round((d.kpis.enrolledFromEnquiries30d / d.kpis.enquiries30d) * 100)}%` : '–'}</span>
                  </Ring>
                  <dl className="grid flex-1 grid-cols-2 gap-2">
                    {ENQUIRY_STATUSES.map((st) => (
                      <div key={st} className="flex items-center justify-between gap-2">
                        <dt><Badge tone={statusTone[st]}>{statusLabel(st)}</Badge></dt>
                        <dd className="text-sm font-semibold tabular-nums">{d.enquiries.byStatus.find((b) => b.label === st)?.count ?? 0}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
                {totalEnq > 0 && (
                  <ul className="mt-5 space-y-2.5">
                    {d.enquiries.byCourse.map((c) => (
                      <li key={c.label}>
                        <p className="flex justify-between text-xs"><span className="truncate">{c.label}</span><span className="font-semibold tabular-nums">{c.count}</span></p>
                        <Bar value={(c.count / maxEnq) * 100} className="mt-1 h-1.5" />
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--a-muted)' }}>
              <Clock className="size-3.5" aria-hidden />All figures are aggregated live from the Udvexa database.
            </p>
          </div>
        );
      }}
    </Loaded>
  );
}
