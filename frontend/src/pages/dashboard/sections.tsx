import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import {
  ArrowRight, Award, BookOpen, CalendarCheck, CalendarDays, CheckCircle2, ChevronDown, CircleDashed, ClipboardList, Clock,
  Crown, Flame, GraduationCap, Info, Mail, Minus, Percent, Phone, PlayCircle, Plus, Radio, Rocket, ShieldCheck, Sparkles,
  Target, TrendingDown, TrendingUp, Trophy, User as UserIcon, XCircle,
} from 'lucide-react';
import { CURRENT_CLASSES, changePasswordSchema, updateProfileSchema, type DashLeader, type DashTest, type StudentDashboard } from '@/shared';
import { http, messageOf } from '@/api/client';
import { LEVEL_ORDER, LevelEmblem, Medal, TIER_LABEL, TrophyArt } from '@/components/dashboard/Art';
import { ChartCard, DataTable, Legend, PercentBars, SERIES, StackedColumns, TrendChart } from '@/components/dashboard/Charts';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { useCourses } from '@/hooks/queries';
import { authService } from '@/services/auth';
import { contentService } from '@/services/content';
import { coursePath, formatDate } from '@/utils/format';
import { showServerErrors } from '@/utils/forms';
import { Bar, badgeIcon, Card, dayKey, dayName, Empty, greeting, Heatmap, longDate, plural, Ring, ScheduleRow, shortDate } from './parts';

type D = { d: StudentDashboard };
const LEVEL_XP = [0, 200, 600, 1500, 3000];

const Pill = ({ children, accent = false }: { children: ReactNode; accent?: boolean }) => (
  <span
    className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap"
    style={accent
      ? { background: 'rgba(184, 75, 224, 0.16)', color: '#e879f9', border: '1px solid rgba(184, 75, 224, 0.32)' }
      : { background: 'var(--d-card-2)', color: 'var(--d-text)', border: '1px solid var(--d-border)' }}
  >
    {children}
  </span>
);

function Heading({ title, note, children }: { title: string; note?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="!text-[1.75rem] sm:!text-[2rem] tracking-tight">{title}</h1>
        {note && <p className="mt-1 max-w-[64ch] text-sm sm:text-[0.9375rem]" style={{ color: 'var(--d-muted)' }}>{note}</p>}
      </div>
      {children}
    </div>
  );
}

/* =====================================================================
 * Promotional Banners (Real Udvexa USAT & Courses data only)
 * ===================================================================== */
function PromoBanners({ d }: D) {
  const usatQuery = useQuery({ queryKey: ['site', 'usat'], queryFn: contentService.usat });
  const coursesQuery = useCourses();
  const usat = usatQuery.data;
  const enrolledCourse = d.courses.list[0];
  const featuredCourse = coursesQuery.data?.find((c) => c.isPopular) ?? coursesQuery.data?.[0];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {/* Card 1: USAT Scholarship or Courses Explorer */}
      <div
        className="relative flex flex-col justify-between overflow-hidden rounded-[18px] border p-5 sm:p-6"
        style={{
          background: 'linear-gradient(135deg, rgba(184, 75, 224, 0.20) 0%, rgba(139, 92, 246, 0.14) 48%, var(--d-card) 100%)',
          borderColor: 'rgba(184, 75, 224, 0.32)',
          boxShadow: 'var(--d-shadow)',
        }}
      >
        <div className="pointer-events-none absolute -top-12 -right-10 size-40 rounded-full bg-[#B84BE0]/20 blur-2xl" aria-hidden />
        <div className="relative flex items-start justify-between gap-4">
          <div className="min-w-0">
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase"
              style={{ background: 'rgba(184, 75, 224, 0.22)', color: '#f0abfc', border: '1px solid rgba(184, 75, 224, 0.35)' }}
            >
              <Sparkles className="size-3" aria-hidden />
              {usat?.isOpen ? 'Admissions & Scholarship' : 'Udvexa Scholarship'}
            </span>
            <h2 className="mt-2.5 !text-lg sm:!text-xl font-bold leading-snug">
              {usat ? usat.name : 'Udvexa Scholarship Admission Test'}
            </h2>
            <p className="mt-1.5 line-clamp-2 text-sm" style={{ color: 'var(--d-muted)' }}>
              {usat?.tagline || 'Check eligibility, exam dates, and scholarship slabs for JEE, NEET, and Foundation batches.'}
            </p>
            {usat?.maxScholarship && (
              <p className="mt-2 text-xs font-semibold text-[#e879f9]">
                Up to {usat.maxScholarship} scholarship · {usat.eligibility}
              </p>
            )}
          </div>
          <div
            className="hidden size-14 shrink-0 place-items-center rounded-2xl border sm:grid"
            style={{ background: 'rgba(184, 75, 224, 0.16)', borderColor: 'rgba(184, 75, 224, 0.32)' }}
            aria-hidden
          >
            <GraduationCap className="size-7 text-[#e879f9]" />
          </div>
        </div>
        <div className="relative mt-4 flex flex-wrap items-center gap-3">
          <Link to="/usat" className="d-btn-accent inline-flex items-center gap-2 px-4 py-2 text-sm">
            Explore USAT <ArrowRight className="size-4" aria-hidden />
          </Link>
          <Link to="/courses" className="text-xs font-semibold transition-colors hover:underline" style={{ color: 'var(--d-muted)' }}>
            Browse all courses
          </Link>
        </div>
      </div>

      {/* Card 2: Continue Enrolled Course OR Featured Udvexa Course */}
      <div
        className="relative flex flex-col justify-between overflow-hidden rounded-[18px] border p-5 sm:p-6"
        style={{
          background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.18) 0%, rgba(59, 130, 246, 0.10) 50%, var(--d-card) 100%)',
          borderColor: 'rgba(139, 92, 246, 0.30)',
          boxShadow: 'var(--d-shadow)',
        }}
      >
        <div className="pointer-events-none absolute -right-10 -bottom-12 size-40 rounded-full bg-[#8B5CF6]/20 blur-2xl" aria-hidden />
        {d.lectures.continue ? (
          <>
            <div className="relative flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase"
                  style={{ background: 'rgba(139, 92, 246, 0.22)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)' }}
                >
                  <PlayCircle className="size-3" aria-hidden />
                  Resume Learning
                </span>
                <h2 className="mt-2.5 truncate !text-lg sm:!text-xl font-bold">{d.lectures.continue.title}</h2>
                <p className="mt-1 truncate text-sm" style={{ color: 'var(--d-muted)' }}>
                  {[d.lectures.continue.course.title, d.lectures.continue.subject].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div
                className="hidden size-14 shrink-0 place-items-center rounded-2xl border sm:grid"
                style={{ background: 'rgba(139, 92, 246, 0.16)', borderColor: 'rgba(139, 92, 246, 0.32)' }}
                aria-hidden
              >
                <BookOpen className="size-7 text-[#c4b5fd]" />
              </div>
            </div>
            <div className="relative mt-4 flex flex-wrap items-center gap-3">
              <Link to={`${coursePath(d.lectures.continue.course)}#syllabus`} className="d-btn-accent inline-flex items-center gap-2 px-4 py-2 text-sm">
                Continue Lecture <ArrowRight className="size-4" aria-hidden />
              </Link>
              <Link to="/dashboard/progress" className="text-xs font-semibold transition-colors hover:underline" style={{ color: 'var(--d-muted)' }}>
                View course progress
              </Link>
            </div>
          </>
        ) : enrolledCourse ? (
          <>
            <div className="relative flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase"
                  style={{ background: 'rgba(139, 92, 246, 0.22)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)' }}
                >
                  <GraduationCap className="size-3" aria-hidden />
                  Your Active Course
                </span>
                <h2 className="mt-2.5 truncate !text-lg sm:!text-xl font-bold">{enrolledCourse.course.title}</h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--d-muted)' }}>
                  {enrolledCourse.done} of {enrolledCourse.total} items completed ({enrolledCourse.percent}%)
                </p>
              </div>
              <Ring value={enrolledCourse.percent} size={56} stroke={5} color="#8B5CF6" label="Course completion">
                <span className="text-xs font-bold">{enrolledCourse.percent}%</span>
              </Ring>
            </div>
            <div className="relative mt-4 flex flex-wrap items-center gap-3">
              <Link to={`${coursePath(enrolledCourse.course)}#classes`} className="d-btn-accent inline-flex items-center gap-2 px-4 py-2 text-sm">
                Open Course <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="relative flex items-start justify-between gap-4">
              <div className="min-w-0">
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide uppercase"
                  style={{ background: 'rgba(139, 92, 246, 0.22)', color: '#c4b5fd', border: '1px solid rgba(139, 92, 246, 0.35)' }}
                >
                  <Rocket className="size-3" aria-hidden />
                  {featuredCourse?.classLevel || 'Udvexa Programs'}
                </span>
                <h2 className="mt-2.5 truncate !text-lg sm:!text-xl font-bold">
                  {featuredCourse?.title || 'Structured JEE, NEET & Foundation Batches'}
                </h2>
                <p className="mt-1 line-clamp-2 text-sm" style={{ color: 'var(--d-muted)' }}>
                  {featuredCourse?.summary || 'Live classes, recorded lectures, study materials, and regular test series.'}
                </p>
              </div>
              <div
                className="hidden size-14 shrink-0 place-items-center rounded-2xl border sm:grid"
                style={{ background: 'rgba(139, 92, 246, 0.16)', borderColor: 'rgba(139, 92, 246, 0.32)' }}
                aria-hidden
              >
                <BookOpen className="size-7 text-[#c4b5fd]" />
              </div>
            </div>
            <div className="relative mt-4 flex flex-wrap items-center gap-3">
              <Link to={featuredCourse ? coursePath(featuredCourse) : '/courses'} className="d-btn-accent inline-flex items-center gap-2 px-4 py-2 text-sm">
                Explore Course <ArrowRight className="size-4" aria-hidden />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* =====================================================================
 * Student Overview Cards (Overall Rank, Starter Level, XP Progress, Class Rank, Avg Percentile, Trophies)
 * ===================================================================== */
function OverviewCards({ d }: D) {
  const { rank, level, trophies } = d;
  const toNext = level.to ? Math.round(((level.xp - level.from) / (level.to - level.from)) * 100) : 100;
  const trophyTier = rank.overall && rank.overall.rank <= 3 ? (['gold', 'silver', 'bronze'] as const)[rank.overall.rank - 1] : 'gold';
  const totalTrophies = trophies.gold + trophies.silver + trophies.bronze;

  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {/* 1. Overall Rank */}
      <div
        className="d-card relative overflow-hidden p-5 transition-transform duration-200 hover:-translate-y-0.5"
        style={{ background: 'radial-gradient(120% 140% at 0% 0%, rgba(184, 75, 224, 0.18) 0%, var(--d-card) 62%)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Overall Rank</p>
            {rank.overall ? (
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums">
                #{rank.overall.rank}
                <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--d-muted)' }}>of {rank.overall.of}</span>
              </p>
            ) : (
              <p className="mt-2 text-2xl font-bold">Unranked</p>
            )}
            <p className="mt-1.5 text-xs" style={{ color: 'var(--d-muted)' }}>
              {rank.overall ? `Top ${rank.topPercent}% · ${rank.points} test pts` : 'Submit a test to join rankings'}
            </p>
          </div>
          <div className="shrink-0 rounded-2xl p-2" style={{ background: 'rgba(184, 75, 224, 0.12)' }}>
            <TrophyArt size={46} tier={trophyTier} />
          </div>
        </div>
      </div>

      {/* 2. Starter / Current Level */}
      <Link
        to="/dashboard/achievements"
        className="d-card group relative overflow-hidden p-5 transition-all duration-200 hover:-translate-y-0.5"
        style={{ borderColor: 'var(--d-border)' }}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Current Level</p>
            <p className="mt-2 truncate text-2xl font-bold">{level.name} Level</p>
            <p className="mt-1.5 text-xs font-medium text-[#c4b5fd] group-hover:underline">
              {level.next ? `Next: ${level.next}` : 'Highest level achieved'} →
            </p>
          </div>
          <div className="shrink-0">
            <LevelEmblem level={level.name} size={56} />
          </div>
        </div>
      </Link>

      {/* 3. XP Progress */}
      <div className="d-card flex flex-col justify-between p-5 transition-transform duration-200 hover:-translate-y-0.5">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>XP Progress</p>
          <span
            className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
            style={{ background: 'rgba(184, 75, 224, 0.15)', color: '#e879f9' }}
          >
            {toNext}%
          </span>
        </div>
        <div className="mt-2 flex items-baseline justify-between gap-2">
          <p className="text-2xl font-bold tabular-nums">{level.xp} <span className="text-sm font-medium" style={{ color: 'var(--d-muted)' }}>XP</span></p>
          {level.to && <span className="text-xs tabular-nums" style={{ color: 'var(--d-muted)' }}>Target {level.to} XP</span>}
        </div>
        <div className="mt-3">
          <Bar value={toNext} className="h-2" />
          <p className="mt-1.5 text-xs" style={{ color: 'var(--d-muted)' }}>
            {level.next ? `${level.to! - level.xp} XP needed for ${level.next}` : 'Maximum XP tier reached'}
          </p>
        </div>
      </div>

      {/* 4. Class Rank */}
      <div className="d-card p-5 transition-transform duration-200 hover:-translate-y-0.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Class Rank</p>
            <p className="mt-2 text-2xl font-bold tabular-nums">
              {rank.class ? `#${rank.class.rank}` : '–'}
              {rank.class && <span className="ml-1.5 text-sm font-medium" style={{ color: 'var(--d-muted)' }}>of {rank.class.of}</span>}
            </p>
            <p className="mt-1.5 truncate text-xs" style={{ color: 'var(--d-muted)' }}>
              {rank.class?.name || d.profile.currentClass || 'Set class in profile'}
            </p>
          </div>
          <span
            className="grid size-10 shrink-0 place-items-center rounded-xl border"
            style={{ background: 'rgba(139, 92, 246, 0.14)', borderColor: 'rgba(139, 92, 246, 0.30)', color: '#c4b5fd' }}
          >
            <Crown className="size-5" aria-hidden />
          </span>
        </div>
      </div>

      {/* 5. Average Percentile */}
      <div className="d-card p-5 transition-transform duration-200 hover:-translate-y-0.5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Average Percentile</p>
            <p className="mt-2 text-2xl font-bold tabular-nums">{d.tests.percentile ?? '–'}</p>
            <p className="mt-1.5 text-xs" style={{ color: 'var(--d-muted)' }}>
              {d.tests.taken ? `Across ${plural(d.tests.taken, 'test')}` : 'No tests submitted yet'}
            </p>
          </div>
          <span
            className="grid size-10 shrink-0 place-items-center rounded-xl border"
            style={{ background: 'rgba(184, 75, 224, 0.14)', borderColor: 'rgba(184, 75, 224, 0.30)', color: '#e879f9' }}
          >
            <Percent className="size-5" aria-hidden />
          </span>
        </div>
      </div>

      {/* 6. Trophies */}
      <Link
        to="/dashboard/achievements"
        className="d-card p-5 transition-transform duration-200 hover:-translate-y-0.5"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Trophies</p>
            <p className="mt-2 text-2xl font-bold tabular-nums">{totalTrophies}</p>
            <p className="mt-1.5 text-xs tabular-nums" style={{ color: 'var(--d-muted)' }}>
              Gold {trophies.gold} · Silver {trophies.silver} · Bronze {trophies.bronze}
            </p>
          </div>
          <span
            className="grid size-10 shrink-0 place-items-center rounded-xl border"
            style={{ background: 'rgba(245, 158, 11, 0.14)', borderColor: 'rgba(245, 158, 11, 0.32)', color: '#fbbf24' }}
          >
            <Trophy className="size-5" aria-hidden />
          </span>
        </div>
      </Link>
    </div>
  );
}

/* =====================================================================
 * Performance Statistics (Bottom 4 Stat Cards)
 * ===================================================================== */
function PerformanceStats({ d }: D) {
  const items = [
    {
      label: 'Test Average',
      value: d.tests.average === null ? '–' : `${d.tests.average}%`,
      sub: d.tests.taken ? `${plural(d.tests.taken, 'test')} · best ${d.tests.best}%` : 'No tests yet',
      bar: d.tests.average ?? 0,
      color: 'linear-gradient(90deg, #B84BE0 0%, #8B5CF6 100%)',
      icon: Target,
      tone: '#e879f9',
    },
    {
      label: 'Lectures Done',
      value: `${d.lectures.completed}/${d.lectures.total}`,
      sub: `${d.lectures.remaining} remaining`,
      bar: d.lectures.total ? (d.lectures.completed / d.lectures.total) * 100 : 0,
      color: 'linear-gradient(90deg, #8B5CF6 0%, #6366f1 100%)',
      icon: PlayCircle,
      tone: '#c4b5fd',
    },
    {
      label: 'Attendance',
      value: d.attendance.percent === null ? '–' : `${d.attendance.percent}%`,
      sub: d.attendance.held ? `${d.attendance.attended} of ${d.attendance.held} live classes` : 'No classes held yet',
      bar: d.attendance.percent ?? 0,
      color: 'linear-gradient(90deg, #22c55e 0%, #10b981 100%)',
      icon: CalendarCheck,
      tone: '#4ade80',
    },
    {
      label: 'Course Progress',
      value: d.courses.percent === null ? '–' : `${d.courses.percent}%`,
      sub: plural(d.courses.total, 'course'),
      bar: d.courses.percent ?? 0,
      color: 'linear-gradient(90deg, #B84BE0 0%, #ec4899 100%)',
      icon: GraduationCap,
      tone: '#f472b6',
    },
  ];

  return (
    <section aria-label="Performance statistics">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="!text-[1.0625rem] !font-semibold">Performance Statistics</h2>
        <Link to="/dashboard/progress" className="text-xs font-semibold text-[#c4b5fd] hover:underline">
          Detailed analytics →
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {items.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="d-card flex flex-col justify-between p-5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium" style={{ color: 'var(--d-muted)' }}>{k.label}</p>
                <span
                  className="grid size-8 place-items-center rounded-lg"
                  style={{ background: 'var(--d-card-2)', color: k.tone }}
                >
                  <Icon className="size-4" aria-hidden />
                </span>
              </div>
              <p className="mt-2.5 text-[1.75rem] leading-tight font-bold tabular-nums">{k.value}</p>
              <Bar value={k.bar} color={k.color} className="mt-3 h-2" />
              <p className="mt-2 text-xs" style={{ color: 'var(--d-muted)' }}>{k.sub}</p>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* =====================================================================
 * Right Sidebar Widgets (Weekly Goal, Weekly Progress, Learning Activity, Leaderboard & Ranking)
 * ===================================================================== */
function RightWidgets({ d }: D) {
  const client = useQueryClient();
  const [target, setTarget] = useState(d.goal.target);
  const saveGoal = useMutation({
    mutationFn: (goal: number) => http.put('/my/goal', { goal }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me', 'dashboard'] }),
  });

  const [boardTab, setBoardTab] = useState<'overall' | 'week' | 'class'>('overall');
  const boards = { overall: d.leaderboard, week: d.weekLeaderboard, class: d.classLeaderboard };
  const boardRows = boards[boardTab];
  const me = boardRows.find((r) => r.isYou);

  const goalDone = d.goal.done >= d.goal.target;
  const goalPct = d.goal.target ? Math.round((d.goal.done / d.goal.target) * 100) : 0;
  const latestWeek = d.activity.weeks[d.activity.weeks.length - 1];
  const last7Days = d.activity.days.slice(-7);
  const nextBadge = d.badges.filter((b) => !b.earned).sort((a, b) => b.value / b.target - a.value / a.target)[0];

  return (
    <aside aria-label="Dashboard widgets" className="grid gap-5 md:grid-cols-2 xl:grid-cols-1 xl:self-start">
      {/* 1. Weekly Goal + Weekly Progress */}
      <Card
        title="Weekly Goal"
        note={goalDone ? 'Target reached this week' : `${d.goal.target - d.goal.done} more to hit target`}
        action={
          <Link to="/dashboard/progress" className="text-xs font-semibold text-[#c4b5fd] hover:underline">
            Progress →
          </Link>
        }
      >
        <div className="flex items-center gap-4">
          <Ring
            value={goalPct}
            size={84}
            stroke={8}
            color={goalDone ? '#22c55e' : '#B84BE0'}
            label="Weekly goal"
          >
            <div>
              <span className="block text-lg font-bold tabular-nums">{d.goal.done}/{d.goal.target}</span>
              <span className="block text-[10px]" style={{ color: 'var(--d-muted)' }}>{goalPct}%</span>
            </div>
          </Ring>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-medium" style={{ color: 'var(--d-muted)' }}>Adjust weekly target</p>
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Lower weekly goal"
                className="d-btn-ghost grid size-8 place-items-center !rounded-lg"
                onClick={() => setTarget(Math.max(1, target - 1))}
              >
                <Minus className="size-3.5" aria-hidden />
              </button>
              <span className="w-8 text-center text-base font-bold tabular-nums">{target}</span>
              <button
                type="button"
                aria-label="Raise weekly goal"
                className="d-btn-ghost grid size-8 place-items-center !rounded-lg"
                onClick={() => setTarget(Math.min(50, target + 1))}
              >
                <Plus className="size-3.5" aria-hidden />
              </button>
              {target !== d.goal.target && (
                <button
                  type="button"
                  className="d-btn-accent ml-1 px-2.5 py-1.5 text-xs"
                  disabled={saveGoal.isPending}
                  onClick={() => saveGoal.mutate(target)}
                >
                  {saveGoal.isPending ? '...' : 'Save'}
                </button>
              )}
            </div>
            {saveGoal.isError && <p className="mt-1 text-xs text-red-400">{messageOf(saveGoal.error)}</p>}
          </div>
        </div>

        {/* Weekly Progress Breakdown */}
        <div className="mt-5 grid grid-cols-3 gap-2 border-t pt-4 text-center" style={{ borderColor: 'var(--d-border)' }}>
          <div className="d-card-2 px-2 py-2.5">
            <p className="text-base font-bold tabular-nums">{latestWeek?.lectures ?? 0}</p>
            <p className="text-[11px]" style={{ color: 'var(--d-muted)' }}>Lectures</p>
          </div>
          <div className="d-card-2 px-2 py-2.5">
            <p className="text-base font-bold tabular-nums">{latestWeek?.classes ?? 0}</p>
            <p className="text-[11px]" style={{ color: 'var(--d-muted)' }}>Live classes</p>
          </div>
          <div className="d-card-2 px-2 py-2.5">
            <p className="text-base font-bold tabular-nums">{latestWeek?.tests ?? 0}</p>
            <p className="text-[11px]" style={{ color: 'var(--d-muted)' }}>Tests</p>
          </div>
        </div>
      </Card>

      {/* 2. Learning Activity & Next Milestone */}
      <Card
        title="Learning Activity"
        note={`${plural(d.activity.streak, 'day')} streak · best ${plural(d.activity.best, 'day')}`}
        action={
          <span
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
            style={d.activity.activeToday
              ? { background: 'rgba(249, 115, 22, 0.16)', color: '#fb923c' }
              : { background: 'var(--d-card-2)', color: 'var(--d-muted)' }}
          >
            <Flame className="size-3.5" aria-hidden />
            {d.activity.activeToday ? 'Active today' : 'Pending today'}
          </span>
        }
      >
        <div className="grid grid-cols-7 gap-1.5 text-center">
          {last7Days.map((day) => {
            const dt = new Date(`${day.date}T12:00:00+05:30`);
            const active = day.count > 0;
            return (
              <div key={day.date} className="flex flex-col items-center gap-1.5">
                <span className="text-[10px] font-medium" style={{ color: 'var(--d-muted)' }}>{dayName(dt).slice(0, 2)}</span>
                <span
                  title={`${shortDate(dt)}: ${plural(day.count, 'activity', 'activities')}`}
                  className="grid size-8 place-items-center rounded-xl border text-xs font-bold tabular-nums"
                  style={active
                    ? { background: 'linear-gradient(135deg, rgba(184,75,224,0.32), rgba(139,92,246,0.28))', borderColor: 'rgba(184,75,224,0.55)', color: '#ffffff' }
                    : { background: 'var(--d-card-2)', borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}
                >
                  {day.count}
                </span>
              </div>
            );
          })}
        </div>

        {nextBadge && (
          <Link
            to="/dashboard/achievements"
            className="d-card-2 mt-4 flex items-center gap-3 p-3 transition-colors hover:border-[#B84BE0]/40"
          >
            <Medal tier={nextBadge.tier} icon={badgeIcon(nextBadge.id)} locked size={38} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold">Next badge: {nextBadge.title}</p>
              <p className="truncate text-[11px]" style={{ color: 'var(--d-muted)' }}>{nextBadge.description}</p>
              {nextBadge.target > 1 && (
                <Bar value={(nextBadge.value / nextBadge.target) * 100} className="mt-1.5 h-1.5" />
              )}
            </div>
          </Link>
        )}
      </Card>

      {/* 3. Leaderboard & Student Ranking Widget */}
      <Card
        title="Leaderboard"
        note="Student ranking by test points"
        action={
          <Link to="/dashboard/leaderboard" className="text-xs font-semibold text-[#c4b5fd] hover:underline">
            Full board →
          </Link>
        }
        className="md:col-span-2 xl:col-span-1"
      >
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl p-1" style={{ background: 'var(--d-card-2)' }} role="group" aria-label="Leaderboard scope">
          {([['overall', 'Overall'], ['week', 'This week'], ['class', 'Class']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={boardTab === k}
              onClick={() => setBoardTab(k)}
              className="rounded-lg px-2 py-1.5 text-xs font-semibold transition-all"
              style={boardTab === k
                ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', color: '#ffffff' }
                : { color: 'var(--d-muted)' }}
            >
              {label}
            </button>
          ))}
        </div>

        {boardRows.length === 0 ? (
          <Empty icon={Trophy} title="No rankings yet">
            {boardTab === 'week' ? 'No tests submitted in the last 7 days.' : 'Submit a test to enter the rankings.'}
          </Empty>
        ) : (
          <div className="space-y-2">
            {boardRows.slice(0, 5).map((r, idx) => (
              <div
                key={`${r.name}-${idx}`}
                className="flex items-center gap-3 rounded-xl border px-3 py-2.5"
                style={r.isYou
                  ? { background: 'rgba(184, 75, 224, 0.14)', borderColor: 'rgba(184, 75, 224, 0.42)' }
                  : { background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}
              >
                <span className="grid size-7 shrink-0 place-items-center rounded-lg text-xs font-bold tabular-nums"
                  style={r.rank === 1
                    ? { background: 'rgba(234, 179, 8, 0.2)', color: '#facc15' }
                    : r.rank === 2
                      ? { background: 'rgba(148, 163, 184, 0.2)', color: '#e2e8f0' }
                      : r.rank === 3
                        ? { background: 'rgba(217, 119, 6, 0.2)', color: '#fb923c' }
                        : { background: 'rgba(255,255,255,0.06)', color: 'var(--d-muted)' }}
                >
                  #{r.rank}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">
                    {r.name}{r.isYou && <span className="ml-1.5 text-xs text-[#e879f9]">(You)</span>}
                  </p>
                  <p className="truncate text-[11px]" style={{ color: 'var(--d-muted)' }}>
                    {r.className || 'Student'} · {plural(r.tests, 'test')}
                  </p>
                </div>
                <span className="text-sm font-bold tabular-nums text-[#e879f9]">{r.points}</span>
              </div>
            ))}

            {me && me.rank > 5 && (
              <div
                className="mt-2 flex items-center justify-between rounded-xl border px-3 py-2 text-xs font-semibold"
                style={{ background: 'rgba(184, 75, 224, 0.12)', borderColor: 'rgba(184, 75, 224, 0.35)' }}
              >
                <span>Your ranking: #{me.rank}</span>
                <span className="tabular-nums text-[#e879f9]">{me.points} pts</span>
              </div>
            )}
          </div>
        )}
      </Card>
    </aside>
  );
}

/* =====================================================================
 * Overview
 * ===================================================================== */
function Compare({ t }: { t: DashTest }) {
  const rows = [
    { label: 'You', v: t.score, you: true, color: 'linear-gradient(90deg, #B84BE0, #8B5CF6)' },
    { label: 'Average', v: t.average, color: '#64748b' },
    { label: 'Topper', v: t.topper, color: '#22c55e' },
  ];
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} className="grid grid-cols-[4.5rem_1fr_4rem] items-center gap-3 text-sm">
          <span className={r.you ? 'font-semibold' : ''} style={{ color: r.you ? 'var(--d-text)' : 'var(--d-muted)' }}>{r.label}</span>
          <Bar value={(Math.max(0, r.v) / t.total) * 100} color={r.color} className="h-2.5" />
          <span className="text-right font-semibold tabular-nums">
            {r.v}<span className="font-normal" style={{ color: 'var(--d-muted)' }}>/{t.total}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

export function Overview({ d }: D) {
  const today = dayKey(new Date());
  const todays = d.schedule.filter((s) => dayKey(s.startsAt) === today);
  const next = d.schedule.find((s) => (s.state === 'upcoming' || s.state === 'live') && dayKey(s.startsAt) !== today);
  const latest = d.tests.recent[0];
  const earned = d.badges.filter((b) => b.earned);
  const first = d.profile.name.split(' ')[0];
  const classes = todays.filter((s) => s.kind === 'live').length;
  const tests = todays.filter((s) => s.kind === 'test').length;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_330px]">
      {/* Center Main Dashboard Area */}
      <div className="min-w-0 space-y-6">
        {/* Personalized Greeting Banner */}
        <section className="d-card relative overflow-hidden p-5 sm:p-6">
          <div
            className="pointer-events-none absolute -top-16 right-0 size-56 rounded-full bg-[#B84BE0]/12 blur-3xl"
            aria-hidden
          />
          <div className="relative flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {d.profile.currentClass && <Pill accent>{d.profile.currentClass}</Pill>}
                {d.profile.rollNumber && <Pill>Roll {d.profile.rollNumber}</Pill>}
                {d.activity.streak > 1 && (
                  <Pill>
                    <Flame className="size-3.5 text-[#fb923c]" aria-hidden />
                    {d.activity.streak}-day streak
                  </Pill>
                )}
              </div>
              <h1 className="mt-2.5 !text-[1.75rem] sm:!text-[2.25rem] tracking-tight">
                {greeting()}, {first}
              </h1>
              <p className="mt-1 text-sm sm:text-[0.9375rem]" style={{ color: 'var(--d-muted)' }}>
                {classes + tests
                  ? `You have ${[classes && plural(classes, 'live class', 'live classes'), tests && plural(tests, 'test')].filter(Boolean).join(' and ')} scheduled today. Stay consistent and give it your best.`
                  : 'Nothing scheduled today — a great day to revise a chapter, finish a lecture, or attempt a pending test.'}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Link to="/dashboard/schedule" className="d-btn-ghost px-3.5 py-2 text-xs sm:text-sm">
                Full Schedule
              </Link>
              <Link to="/dashboard/tests" className="d-btn-accent px-3.5 py-2 text-xs sm:text-sm">
                Tests & Analysis
              </Link>
            </div>
          </div>
        </section>

        {/* Promotional Banners using Real Udvexa Content */}
        <PromoBanners d={d} />

        {/* Student Overview Cards */}
        <OverviewCards d={d} />

        {/* Today's Schedule */}
        <Card
          title="Today's Schedule"
          note={todays.length ? `${plural(todays.length, 'session')} on your timetable today` : longDate(new Date())}
          action={
            <Link to="/dashboard/schedule" className="text-xs font-semibold text-[#c4b5fd] hover:underline">
              Full Schedule →
            </Link>
          }
        >
          {todays.length ? (
            <ul className="-my-3 divide-y" style={{ borderColor: 'var(--d-border)' }}>
              {todays.map((s) => <ScheduleRow key={s.id} item={s} compact />)}
            </ul>
          ) : (
            <Empty
              icon={CalendarDays}
              title="No classes or tests scheduled today"
              action={<Link to="/dashboard/schedule" className="d-btn-ghost inline-flex items-center gap-2 px-4 py-2 text-xs">View upcoming schedule <ArrowRight className="size-3.5" /></Link>}
            >
              {next
                ? `Up next: ${next.title} on ${shortDate(next.startsAt)}.`
                : 'New live classes and tests will appear here once scheduled by your teachers.'}
            </Empty>
          )}
        </Card>

        {/* Continue Learning & Latest Test */}
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Pick up where you left off">
            <div className="space-y-3">
              {d.lectures.continue && (
                <Link
                  to={`${coursePath(d.lectures.continue.course)}#syllabus`}
                  className="d-card-2 flex items-center gap-3.5 p-3.5 transition-colors hover:border-[#B84BE0]/50"
                >
                  <span
                    className="grid size-11 shrink-0 place-items-center rounded-xl text-white"
                    style={{ background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)' }}
                  >
                    <PlayCircle className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs" style={{ color: 'var(--d-muted)' }}>Continue lecture</span>
                    <span className="block truncate font-semibold">{d.lectures.continue.title}</span>
                    <span className="block truncate text-xs" style={{ color: 'var(--d-muted)' }}>{d.lectures.continue.course.title}</span>
                  </span>
                  <ArrowRight className="size-4 shrink-0" style={{ color: 'var(--d-muted)' }} aria-hidden />
                </Link>
              )}
              {d.tests.pending.slice(0, 3).map((t) => (
                <Link
                  key={t.id}
                  to={`${coursePath(t.course)}#classes`}
                  className="d-card-2 flex items-center gap-3.5 p-3.5 transition-colors hover:border-[#22c55e]/50"
                >
                  <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-[#22c55e]/15 text-[#4ade80]">
                    <ClipboardList className="size-5" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs" style={{ color: 'var(--d-muted)' }}>Test waiting for you</span>
                    <span className="block truncate font-semibold">{t.title}</span>
                    <span className="text-xs" style={{ color: 'var(--d-muted)' }}>{t.questions} questions · {t.durationMinutes} min</span>
                  </span>
                  <span className="rounded-lg bg-[#16a34a] px-3 py-1.5 text-xs font-semibold text-white">Start</span>
                </Link>
              ))}
              {!d.lectures.continue && !d.tests.pending.length && (
                <Empty icon={Sparkles} title="You are all caught up">
                  No unfinished lectures or pending tests right now. Open a course to explore more.
                </Empty>
              )}
            </div>
          </Card>

          <Card
            title="Latest Test"
            action={latest && <Link to="/dashboard/tests" className="text-xs font-semibold text-[#c4b5fd] hover:underline">Full analysis →</Link>}
          >
            {latest ? (
              <>
                <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{latest.title}</p>
                    <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{[latest.subject, shortDate(latest.date)].filter(Boolean).join(' · ')}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <Pill accent>Rank {latest.rank}/{latest.of}</Pill>
                    <Pill>{latest.percentile} %ile</Pill>
                  </div>
                </div>
                <Compare t={latest} />
              </>
            ) : (
              <Empty icon={ClipboardList} title="No tests taken yet">
                Once you submit a test in your course, your score breakdown and comparison appear here.
              </Empty>
            )}
          </Card>
        </div>

        {/* Performance Statistics (Bottom 4 Cards) */}
        <PerformanceStats d={d} />

        {/* Study Heatmap & Recent Achievements */}
        <div className="grid gap-6 lg:grid-cols-[1.35fr_1fr]">
          <Card
            title="Study Activity"
            note={`${plural(d.activity.streak, 'day')} in a row now · best ${plural(d.activity.best, 'day')}`}
            action={<Flame className={`size-5 ${d.activity.activeToday ? 'text-[#fb923c]' : 'text-zinc-600'}`} aria-label={d.activity.activeToday ? 'Studied today' : 'Not studied today yet'} />}
          >
            <Heatmap days={d.activity.days} />
          </Card>

          <Card
            title="Recent Badges"
            note={`${earned.length} of ${d.badges.length} badges earned`}
            action={<Link to="/dashboard/achievements" className="text-xs font-semibold text-[#c4b5fd] hover:underline">See all →</Link>}
          >
            {earned.length ? (
              <ul className="grid grid-cols-3 gap-3">
                {earned.slice(-3).reverse().map((b) => (
                  <li key={b.id} className="d-card-2 flex flex-col items-center p-3 text-center">
                    <Medal tier={b.tier} icon={badgeIcon(b.id)} size={56} />
                    <p className="mt-2 text-xs leading-tight font-semibold">{b.title}</p>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty icon={Award} title="No badges yet">
                Your first badge is just one lecture or one test away.
              </Empty>
            )}
          </Card>
        </div>
      </div>

      {/* Right Sidebar Widgets */}
      <RightWidgets d={d} />
    </div>
  );
}

/* =====================================================================
 * Schedule
 * ===================================================================== */
export function Schedule({ d }: D) {
  const [kind, setKind] = useState<'all' | 'live' | 'test'>('all');
  const [past, setPast] = useState(false);
  const today = dayKey(new Date());
  const tomorrow = dayKey(new Date(Date.now() + 86_400_000));
  const items = d.schedule.filter((s) => (kind === 'all' || s.kind === kind) && (past || dayKey(s.startsAt) >= today));
  const groups = [...new Map(items.map((s) => [dayKey(s.startsAt), [] as typeof items])).entries()];
  for (const s of items) groups.find(([k]) => k === dayKey(s.startsAt))![1].push(s);
  const hidden = d.schedule.filter((s) => dayKey(s.startsAt) < today && (kind === 'all' || s.kind === kind)).length;

  return (
    <div className="space-y-6">
      <Heading title="Schedule" note="Live classes and tests from your courses, for the next two weeks. Times are India time." />
      <div className="flex flex-wrap items-center gap-2">
        {([['all', 'Everything'], ['live', 'Live classes'], ['test', 'Tests']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className="rounded-full border px-4 py-1.5 text-sm font-medium transition-all"
            style={kind === k
              ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', borderColor: 'transparent', color: '#ffffff' }
              : { background: 'var(--d-card)', borderColor: 'var(--d-border)', color: 'var(--d-muted)' }}
          >
            {label}
          </button>
        ))}
        {hidden > 0 && (
          <button type="button" className="ml-auto text-sm font-semibold text-[#c4b5fd] hover:underline" onClick={() => setPast(!past)}>
            {past ? 'Hide the last 7 days' : `Show the last 7 days (${hidden})`}
          </button>
        )}
      </div>

      {groups.length === 0 ? (
        <Card><Empty icon={CalendarDays} title="Nothing scheduled">Your teachers add live classes and tests here. Check back soon.</Empty></Card>
      ) : (
        <Card pad={false}>
          {groups.map(([key, list], i) => (
            <div key={key} className={i ? 'border-t' : ''} style={{ borderColor: 'var(--d-border)' }}>
              <h2
                className="flex items-baseline justify-between px-5 py-3 !text-sm !font-semibold sm:px-6"
                style={{ background: 'var(--d-card-2)' }}
              >
                <span>
                  {key === today ? 'Today' : key === tomorrow ? 'Tomorrow' : longDate(`${key}T12:00:00+05:30`)}
                  {(key === today || key === tomorrow) && (
                    <span className="ml-2 font-normal" style={{ color: 'var(--d-muted)' }}>{longDate(`${key}T12:00:00+05:30`)}</span>
                  )}
                </span>
                <span className="text-xs font-normal" style={{ color: 'var(--d-muted)' }}>{plural(list.length, 'item')}</span>
              </h2>
              <ul className="divide-y px-5 sm:px-6" style={{ borderColor: 'var(--d-border)' }}>
                {list.map((s) => <ScheduleRow key={s.id} item={s} />)}
              </ul>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}

/* =====================================================================
 * Tests and analysis
 * ===================================================================== */
function TestRow({ t }: { t: DashTest }) {
  const [open, setOpen] = useState(false);
  const accuracy = t.correct + t.wrong ? Math.round((t.correct / (t.correct + t.wrong)) * 100) : 0;
  const medal = t.of >= 3 && t.rank <= 3 ? (['gold', 'silver', 'bronze'] as const)[t.rank - 1] : null;
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 text-left transition-colors hover:bg-white/[0.03] sm:flex-nowrap sm:px-6"
      >
        <span className="min-w-0 flex-1 basis-52">
          <span className="block font-semibold">{t.title}</span>
          <span className="text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>{[t.subject, t.chapter, shortDate(t.date)].filter(Boolean).join(' · ')}</span>
        </span>
        <span className="flex items-center gap-1.5 text-sm font-semibold">
          {medal && <TrophyArt size={20} tier={medal} />}Rank {t.rank}/{t.of}
        </span>
        <span className="w-20 text-right">
          <strong className="text-lg tabular-nums">{t.score}</strong>
          <span style={{ color: 'var(--d-muted)' }}>/{t.total}</span>
        </span>
        <span className={`w-16 text-right text-sm font-semibold tabular-nums ${t.percent >= 75 ? 'text-[#4ade80]' : t.percent >= 50 ? 'text-[#c4b5fd]' : 'text-[#fbbf24]'}`}>
          {t.percent}%
        </span>
        <ChevronDown className={`size-5 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} style={{ color: 'var(--d-muted)' }} aria-hidden />
      </button>
      {open && (
        <div
          className="grid gap-6 border-t px-5 py-5 sm:px-6 md:grid-cols-[1.2fr_1fr]"
          style={{ borderColor: 'var(--d-border)', background: 'var(--d-card-2)' }}
        >
          <div>
            <p className="mb-3 text-sm font-semibold">How you compare</p>
            <Compare t={t} />
            <p className="mt-4 mb-2 text-sm font-semibold">Your answers</p>
            <div className="flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={`${t.correct} right, ${t.wrong} wrong, ${t.skipped} not answered`}>
              {[[t.correct, '#22c55e'], [t.wrong, '#ef4444'], [t.skipped, '#64748b']].filter(([n]) => Number(n) > 0).map(([n, c]) => (
                <span key={String(c)} style={{ flexGrow: Number(n), background: String(c) }} />
              ))}
            </div>
            <div className="mt-2">
              <Legend series={[{ name: `Right (${t.correct})`, color: '#22c55e' }, { name: `Wrong (${t.wrong})`, color: '#ef4444' }, { name: `Not answered (${t.skipped})`, color: '#64748b' }]} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4 self-start">
            <Ring value={accuracy} size={88} color="#B84BE0" label="Accuracy">
              <span><span className="block text-lg font-bold">{accuracy}%</span><span className="text-[11px]" style={{ color: 'var(--d-muted)' }}>accuracy</span></span>
            </Ring>
            <Ring value={t.percentile} size={88} color="#f59e0b" label="Percentile">
              <span><span className="block text-lg font-bold">{t.percentile}</span><span className="text-[11px]" style={{ color: 'var(--d-muted)' }}>percentile</span></span>
            </Ring>
            <div className="col-span-2">
              <p className="flex justify-between text-sm">
                <span className="font-semibold">Time used</span>
                <span style={{ color: 'var(--d-muted)' }}>{t.minutes} of {t.limit} min</span>
              </p>
              <Bar value={(t.minutes / t.limit) * 100} color="#8B5CF6" className="mt-1.5 h-2" />
            </div>
            {t.course && (
              <Link to={`${coursePath(t.course)}#classes`} className="d-btn-ghost col-span-2 inline-flex items-center justify-center py-2 text-sm">
                Review answers and explanations
              </Link>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function Tests({ d }: D) {
  const t = d.tests;
  const points = [...t.recent].reverse().map((r) => ({ value: r.percent, title: r.title, date: shortDate(r.date), detail: `${r.score}/${r.total}, rank ${r.rank} of ${r.of}` }));
  const strong = t.chapters.filter((c) => c.accuracy >= 75).reverse();
  const weak = t.chapters.filter((c) => c.accuracy < 60);
  const change = t.improvement?.change ?? 0;

  return (
    <div className="space-y-6">
      <Heading title="Tests and Analysis" note="Every test you have taken, compared with everyone who took it." />
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {([
          ['Tests taken', t.taken],
          ['Average', t.average === null ? '–' : `${t.average}%`],
          ['Best', t.best === null ? '–' : `${t.best}%`],
          ['Avg percentile', t.percentile ?? '–'],
          ['Trend', t.improvement ? (
            <span className={`inline-flex items-center gap-1 ${change >= 0 ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>
              {change >= 0 ? <TrendingUp className="size-5" aria-hidden /> : <TrendingDown className="size-5" aria-hidden />}
              {change >= 0 ? '+' : ''}{change}
            </span>
          ) : '–'],
        ] as const).map(([k, v], i) => (
          <div key={k} className={`d-card p-4 ${i === 4 ? 'col-span-2 sm:col-span-1' : ''}`}>
            <p className="text-xs font-medium" style={{ color: 'var(--d-muted)' }}>{k}</p>
            <p className="mt-1.5 text-2xl font-bold tabular-nums">{v}</p>
          </div>
        ))}
      </section>

      {t.pending.length > 0 && (
        <Card title="Waiting for you" note="Open tests from your courses that you have not taken yet.">
          <ul className="grid gap-3 sm:grid-cols-2">
            {t.pending.map((p) => (
              <li key={p.id}>
                <Link to={`${coursePath(p.course)}#classes`} className="d-card-2 flex items-center gap-3 p-3.5 transition-colors hover:border-[#22c55e]/50">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#22c55e]/15 text-[#4ade80]"><ClipboardList className="size-5" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{p.title}</span>
                    <span className="text-xs" style={{ color: 'var(--d-muted)' }}>{p.questions} questions · {p.durationMinutes} min · opened {shortDate(p.startsAt)}</span>
                  </span>
                  <ArrowRight className="size-4" style={{ color: 'var(--d-muted)' }} aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {t.taken === 0 ? (
        <Card><Empty icon={ClipboardList} title="No tests taken yet">When you submit a test, its score, rank, percentile and answers appear here.</Empty></Card>
      ) : (
        <>
          <ChartCard
            title="Score trend"
            note="Your percentage in each test, against your average."
            table={<DataTable head={['Test', 'Date', 'Score', 'Percent', 'Rank']} rows={t.recent.map((r) => [r.title, shortDate(r.date), `${r.score}/${r.total}`, `${r.percent}%`, `${r.rank} of ${r.of}`])} />}
          >
            <TrendChart points={points} average={t.average} label={`Test scores over time. Average ${t.average}%.`} />
          </ChartCard>
          <Card title="All tests" note="Open a test to see how you compare." pad={false}>
            <ul className="divide-y border-t" style={{ borderColor: 'var(--d-border)' }}>{t.recent.map((r) => <TestRow key={r.id} t={r} />)}</ul>
          </Card>
          <div className="grid gap-6 lg:grid-cols-2">
            <ChartCard
              title="Accuracy by subject"
              note="Right answers out of those you attempted."
              table={<DataTable head={['Subject', 'Right', 'Attempted', 'Accuracy']} rows={t.subjects.map((s) => [s.subject, s.correct, s.attempted, `${s.accuracy}%`])} />}
            >
              <PercentBars rows={t.subjects.map((s) => ({ label: s.subject, value: s.accuracy, detail: `${s.correct} of ${s.attempted} right` }))} />
            </ChartCard>
            <Card title="Chapters" note="From tests set on a single chapter.">
              {t.chapters.length === 0 ? (
                <p className="text-sm" style={{ color: 'var(--d-muted)' }}>Chapter tests will show your strong chapters and the ones to revise.</p>
              ) : (
                <div className="grid gap-5 sm:grid-cols-2">
                  <ChapterList title="Strong" icon={CheckCircle2} tone="text-[#4ade80]" items={strong} empty="Score 75% or more in a chapter test to see it here." />
                  <ChapterList title="Revise next" icon={Target} tone="text-[#fbbf24]" items={weak} empty="No weak chapters right now." />
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}

function ChapterList({ title, icon: Icon, tone, items, empty }: { title: string; icon: typeof Target; tone: string; items: StudentDashboard['tests']['chapters']; empty: string }) {
  return (
    <div>
      <p className={`mb-2 flex items-center gap-1.5 text-sm font-semibold ${tone}`}><Icon className="size-4" aria-hidden />{title}</p>
      {items.length ? (
        <ul className="space-y-2">
          {items.slice(0, 5).map((c) => (
            <li key={c.subject + c.chapter} className="flex justify-between gap-3 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{c.chapter}</span>
                <span className="text-xs" style={{ color: 'var(--d-muted)' }}>{c.subject}</span>
              </span>
              <span className="font-semibold tabular-nums">{c.accuracy}%</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm" style={{ color: 'var(--d-muted)' }}>{empty}</p>
      )}
    </div>
  );
}

/* =====================================================================
 * Progress
 * ===================================================================== */
function Goal({ d }: D) {
  const client = useQueryClient();
  const [target, setTarget] = useState(d.goal.target);
  const save = useMutation({ mutationFn: (goal: number) => http.put('/my/goal', { goal }), onSuccess: () => client.invalidateQueries({ queryKey: ['me', 'dashboard'] }) });
  const done = d.goal.done >= d.goal.target;

  return (
    <Card title="Weekly goal" note="Lectures finished, live classes attended and tests taken, Monday to Sunday.">
      <div className="flex flex-wrap items-center gap-6">
        <Ring value={(d.goal.done / d.goal.target) * 100} size={112} stroke={10} color={done ? '#22c55e' : '#B84BE0'} label="This week's goal">
          <span>
            <span className="block text-2xl font-bold tabular-nums">{d.goal.done}<span className="text-base font-medium" style={{ color: 'var(--d-muted)' }}>/{d.goal.target}</span></span>
            <span className="text-xs" style={{ color: 'var(--d-muted)' }}>this week</span>
          </span>
        </Ring>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{done ? 'Goal met this week. Keep the rhythm going.' : `${d.goal.target - d.goal.done} more to reach your goal.`}</p>
          <div className="mt-3 flex items-center gap-2">
            <span className="text-sm" style={{ color: 'var(--d-muted)' }}>Goal</span>
            <button type="button" aria-label="Lower the goal" className="d-btn-ghost grid size-8 place-items-center !rounded-lg" onClick={() => setTarget(Math.max(1, target - 1))}><Minus className="size-4" aria-hidden /></button>
            <span className="w-8 text-center text-lg font-bold tabular-nums" aria-live="polite">{target}</span>
            <button type="button" aria-label="Raise the goal" className="d-btn-ghost grid size-8 place-items-center !rounded-lg" onClick={() => setTarget(Math.min(50, target + 1))}><Plus className="size-4" aria-hidden /></button>
            {target !== d.goal.target && (
              <button type="button" className="d-btn-accent px-3 py-1.5 text-xs" disabled={save.isPending} onClick={() => save.mutate(target)}>
                {save.isPending ? 'Saving' : 'Save'}
              </button>
            )}
          </div>
          {save.isError && <p className="mt-1 text-sm text-red-400">{messageOf(save.error)}</p>}
        </div>
      </div>
    </Card>
  );
}

export function Progress({ d }: D) {
  const l = d.lectures, a = d.attendance;
  const series = [{ name: 'Lectures and classes', color: SERIES.blue }, { name: 'Tests', color: SERIES.amber }];
  const weeks = d.activity.weeks.map((w) => ({ label: shortDate(w.start), title: `Week of ${shortDate(w.start)}`, values: [w.lectures + w.classes, w.tests] }));
  const parts = [
    { name: 'Completed', n: l.completed, color: '#B84BE0' },
    { name: 'Started', n: l.played - l.completed, color: '#8B5CF6' },
    { name: 'Not started', n: l.total - l.played, color: 'var(--d-track)' },
  ];

  return (
    <div className="space-y-6">
      <Heading title="Progress" note="Your courses, lectures, attendance and weekly rhythm." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Goal d={d} />
        <Card title="Lectures" note="Recorded lectures and class recordings in your courses.">
          <dl className="grid grid-cols-4 gap-3">
            {([['Total', l.total], ['Played', l.played], ['Completed', l.completed], ['Remaining', l.remaining]] as const).map(([k, v]) => (
              <div key={k} className="d-card-2 p-3 text-center">
                <dt className="text-xs" style={{ color: 'var(--d-muted)' }}>{k}</dt>
                <dd className="mt-1 text-xl font-bold tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
          {l.total > 0 && (
            <>
              <div className="mt-4 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.n} ${p.name.toLowerCase()}`).join(', ')}>
                {parts.filter((p) => p.n > 0).map((p) => <span key={p.name} style={{ flexGrow: p.n, background: p.color }} />)}
              </div>
              <div className="mt-2.5"><Legend series={parts.map((p) => ({ name: `${p.name} (${p.n})`, color: p.color }))} /></div>
            </>
          )}
          <p className="mt-4 flex gap-2 text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>
            <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
            A lecture counts as completed when you mark it done in the player, or watch a video file to the end.
          </p>
        </Card>
      </div>

      <Card title="Courses" note="Lectures finished, live classes attended and tests taken, out of everything so far.">
        {d.courses.total === 0 ? (
          <Empty icon={GraduationCap} title="No courses yet">When you join a course, our team adds it to your account.</Empty>
        ) : (
          <ul className="divide-y" style={{ borderColor: 'var(--d-border)' }}>
            {d.courses.list.map((c) => (
              <li key={c.course.id} className="grid gap-3 py-4 first:pt-0 last:pb-0 sm:grid-cols-[1fr_14rem_auto] sm:items-center">
                <div className="min-w-0">
                  <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{c.course.category?.name}</p>
                  <p className="font-semibold">{c.course.title}</p>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>
                    <Radio className="size-3.5 text-[#f87171]" aria-hidden />
                    {c.nextLive ? `Next live class ${shortDate(c.nextLive)}` : 'No live class scheduled'}
                  </p>
                </div>
                <div>
                  <p className="mb-1 flex justify-between text-xs sm:text-sm">
                    <span style={{ color: 'var(--d-muted)' }}>{c.done} of {c.total} done</span>
                    <strong className="tabular-nums">{c.percent}%</strong>
                  </p>
                  <Bar value={c.percent} />
                </div>
                <Link to={`${coursePath(c.course)}#classes`} className="d-btn-ghost px-3.5 py-2 text-center text-xs sm:text-sm">Open</Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_1.3fr]">
        <Card title="Attendance" note="Live classes held since you joined.">
          <div className="flex items-center gap-5">
            <Ring value={a.percent ?? 0} size={96} stroke={9} color="#22c55e" label="Attendance">
              <span className="text-xl font-bold tabular-nums">{a.percent === null ? '–' : `${a.percent}%`}</span>
            </Ring>
            <p className="text-sm" style={{ color: 'var(--d-muted)' }}>
              {a.held ? <>You attended <strong style={{ color: 'var(--d-text)' }}>{a.attended}</strong> of <strong style={{ color: 'var(--d-text)' }}>{a.held}</strong> live classes. Missed one? Its recording counts as a lecture.</> : 'No live classes have been held yet.'}
            </p>
          </div>
          {a.classes.length > 0 && (
            <ul className="mt-5 max-h-72 divide-y overflow-y-auto" style={{ borderColor: 'var(--d-border)' }}>
              {a.classes.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-2.5">
                  {c.attended ? <CheckCircle2 className="size-5 shrink-0 text-[#4ade80]" aria-label="Attended" /> : <XCircle className="size-5 shrink-0 text-[#fbbf24]" aria-label="Missed" />}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{c.title}</span>
                    <span className="text-xs" style={{ color: 'var(--d-muted)' }}>{shortDate(c.startsAt)} · {c.course.title}</span>
                  </span>
                  {!c.attended && c.hasRecording && <Link to={`${coursePath(c.course)}#classes`} className="shrink-0 text-xs font-semibold text-[#c4b5fd] hover:underline">Recording</Link>}
                </li>
              ))}
            </ul>
          )}
        </Card>

        <ChartCard
          title="Weekly activity"
          note="What you finished each week, for the last 8 weeks."
          table={<DataTable head={['Week of', 'Lectures', 'Live classes', 'Tests']} rows={d.activity.weeks.map((w) => [shortDate(w.start), w.lectures, w.classes, w.tests])} />}
        >
          {weeks.some((w) => w.values[0] + w.values[1] > 0) ? (
            <>
              <StackedColumns data={weeks} series={series} label="Lectures, classes and tests finished per week" />
              <div className="mt-3"><Legend series={series} /></div>
            </>
          ) : (
            <Empty icon={CircleDashed} title="Nothing finished yet">Finish a lecture, join a live class or take a test, and your week fills in.</Empty>
          )}
        </ChartCard>
      </div>
    </div>
  );
}

/* =====================================================================
 * Achievements
 * ===================================================================== */
export function Achievements({ d }: D) {
  const { level } = d;
  const at = LEVEL_ORDER.indexOf(level.name);
  const toNext = level.to ? Math.round(((level.xp - level.from) / (level.to - level.from)) * 100) : 100;
  const groups = ['Learning', 'Tests', 'Consistency'] as const;
  const earned = d.badges.filter((b) => b.earned).length;

  return (
    <div className="space-y-6">
      <section
        className="d-card relative overflow-hidden p-6 sm:p-8"
        style={{ background: 'radial-gradient(90% 120% at 100% 0%, rgba(184, 75, 224, 0.24) 0%, rgba(139, 92, 246, 0.10) 45%, var(--d-card) 100%)' }}
      >
        <div className="pointer-events-none absolute -bottom-20 -left-10 size-72 rounded-full bg-[#B84BE0]/15 blur-3xl" aria-hidden />
        <div className="relative flex flex-wrap items-center gap-6 sm:gap-8">
          <LevelEmblem level={level.name} size={140} />
          <div className="min-w-0 flex-1 basis-64">
            <p className="text-xs font-semibold tracking-wide uppercase" style={{ color: 'var(--d-muted)' }}>Your level</p>
            <h1 className="mt-1 !text-[2rem] sm:!text-[2.25rem]">{level.name}</h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--d-muted)' }}>
              {level.xp} XP earned{level.next ? ` · ${level.to! - level.xp} XP to ${level.next}` : ' · the highest level'}
            </p>
            <Bar value={toNext} className="mt-3 h-2 max-w-md" />
            <ol className="mt-5 flex max-w-lg items-center" aria-label="Levels">
              {LEVEL_ORDER.map((name, i) => (
                <li key={name} className="flex flex-1 items-center last:flex-none">
                  <span className="grid justify-items-center gap-1" title={`${name}: ${LEVEL_XP[i]} XP`}>
                    <span
                      className={`grid size-7 place-items-center rounded-full text-xs font-bold ${
                        i === at ? 'ring-2 ring-[#B84BE0] ring-offset-2 ring-offset-[#1C1921]' : ''
                      }`}
                      style={i <= at
                        ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', color: '#ffffff' }
                        : { background: 'var(--d-card-2)', color: 'var(--d-muted)' }}
                    >
                      {i + 1}
                    </span>
                    <span className="text-[11px]" style={{ color: i === at ? 'var(--d-text)' : 'var(--d-muted)', fontWeight: i === at ? 600 : 400 }}>
                      {name}
                    </span>
                  </span>
                  {i < LEVEL_ORDER.length - 1 && (
                    <span className="mx-1 mb-4 h-0.5 flex-1" style={{ background: i < at ? '#B84BE0' : 'var(--d-border-strong)' }} aria-hidden />
                  )}
                </li>
              ))}
            </ol>
          </div>
        </div>
        <p className="relative mt-5 text-xs" style={{ color: 'var(--d-muted)' }}>
          XP: 10 for each lecture finished, 15 for each live class attended, 20 for each test plus its score.
        </p>
      </section>

      <Card title="Trophy cabinet" note="For finishing first, second or third in a test taken by 3 or more students.">
        <ul className="grid grid-cols-3 gap-3 text-center">
          {([['gold', 'First place', d.trophies.gold], ['silver', 'Second place', d.trophies.silver], ['bronze', 'Third place', d.trophies.bronze]] as const).map(([tier, label, n]) => (
            <li key={tier} className="d-card-2 px-2 py-5">
              <TrophyArt size={68} tier={tier} className={`mx-auto ${n ? '' : 'opacity-30 grayscale'}`} />
              <p className="mt-2 text-2xl font-bold tabular-nums">{n}</p>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>{label}</p>
            </li>
          ))}
        </ul>
      </Card>

      <div className="flex items-baseline justify-between">
        <h2 className="!text-xl">Badges</h2>
        <p className="text-sm" style={{ color: 'var(--d-muted)' }}>{earned} of {d.badges.length} earned</p>
      </div>
      {groups.map((g) => (
        <Card key={g} title={g}>
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            {d.badges.filter((b) => b.group === g).map((b) => (
              <li
                key={b.id}
                className="flex flex-col items-center rounded-2xl border px-3 py-4 text-center"
                style={b.earned
                  ? { background: 'linear-gradient(180deg, rgba(184, 75, 224, 0.12) 0%, var(--d-card-2) 100%)', borderColor: 'rgba(184, 75, 224, 0.35)' }
                  : { background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}
              >
                <Medal tier={b.tier} icon={badgeIcon(b.id)} locked={!b.earned} size={68} />
                <p className="mt-2 text-sm font-semibold leading-tight" style={{ color: b.earned ? 'var(--d-text)' : 'var(--d-muted)' }}>{b.title}</p>
                <p className="mt-0.5 text-[11px] font-medium tracking-wide" style={{ color: 'var(--d-muted)' }}>{TIER_LABEL[b.tier]}</p>
                <p className="mt-1.5 text-xs" style={{ color: 'var(--d-muted)' }}>{b.description}</p>
                {!b.earned && b.target > 1 && (
                  <div className="mt-2 w-full">
                    <Bar value={(b.value / b.target) * 100} className="h-1.5" />
                    <p className="mt-1 text-xs tabular-nums" style={{ color: 'var(--d-muted)' }}>{b.value}/{b.target}</p>
                  </div>
                )}
                {b.earned && (
                  <p className="mt-2 flex items-center gap-1 text-xs font-semibold text-[#4ade80]">
                    <CheckCircle2 className="size-3.5" aria-hidden />Earned
                  </p>
                )}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

/* =====================================================================
 * Leaderboard
 * ===================================================================== */
function Podium({ rows }: { rows: DashLeader[] }) {
  const top = rows.filter((r) => r.rank <= 3).slice(0, 3);
  if (!top.length) return null;
  const order = [top[1], top[0], top[2]];
  const lift = ['pt-8', 'pt-0', 'pt-12'];
  const tiers = ['silver', 'gold', 'bronze'] as const;
  const heights = ['h-16', 'h-24', 'h-12'];
  const bgs = [
    'linear-gradient(180deg, #94a3b8, #64748b)',
    'linear-gradient(180deg, #B84BE0, #8B5CF6)',
    'linear-gradient(180deg, #c98a55, #8c5427)',
  ];
  return (
    <div className="grid grid-cols-3 items-end gap-3 sm:gap-6">
      {order.map((r, i) => (
        <div key={i} className={`text-center ${lift[i]}`}>
          {r && (
            <>
              <TrophyArt size={i === 1 ? 88 : 66} tier={tiers[i]} className="mx-auto drop-shadow-[0_6px_12px_rgba(0,0,0,0.4)]" />
              <p className="mt-2 truncate text-sm sm:text-base font-semibold" style={{ color: r.isYou ? '#e879f9' : 'var(--d-text)' }}>
                {r.isYou ? `${r.name} (you)` : r.name}
              </p>
              <p className="text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>{r.points} points</p>
              <div className={`mt-2 grid place-items-center rounded-t-xl text-2xl font-bold text-white ${heights[i]}`} style={{ background: bgs[i] }}>
                {r.rank}
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

export function Leaderboard({ d }: D) {
  const boards = { overall: d.leaderboard, class: d.classLeaderboard, week: d.weekLeaderboard };
  const [board, setBoard] = useState<keyof typeof boards>('overall');
  const rows = boards[board];
  const me = rows.find((r) => r.isYou);

  return (
    <div className="space-y-6">
      <Heading title="Leaderboard" note="Ranked by total test score. Other students appear by first name and initial only.">
        <div className="flex rounded-xl p-1" style={{ background: 'var(--d-card)', border: '1px solid var(--d-border)' }} role="group" aria-label="Leaderboard">
          {([['overall', 'Overall'], ['class', d.profile.currentClass || 'My class'], ['week', 'This week']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={board === k}
              onClick={() => setBoard(k)}
              className="rounded-lg px-3.5 py-1.5 text-sm font-medium transition-all"
              style={board === k
                ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', color: '#ffffff' }
                : { color: 'var(--d-muted)' }}
            >
              {label}
            </button>
          ))}
        </div>
      </Heading>

      {rows.length === 0 ? (
        <Card>
          <Empty icon={Trophy} title="No rankings yet">
            {board === 'week' ? 'No tests were submitted in the last 7 days.' : 'The board fills in as students submit tests.'}
          </Empty>
        </Card>
      ) : (
        <>
          <Card>
            <Podium rows={rows} />
            {me && (
              <p
                className="mt-5 rounded-xl border px-4 py-3 text-center text-sm"
                style={{ background: 'rgba(184, 75, 224, 0.14)', borderColor: 'rgba(184, 75, 224, 0.35)' }}
              >
                You are <strong>#{me.rank}</strong> with <strong>{me.points}</strong> points from {plural(me.tests, 'test')}.
              </p>
            )}
          </Card>

          <Card pad={false}>
            <table className="w-full text-left">
              <thead className="text-xs uppercase tracking-wide" style={{ color: 'var(--d-muted)' }}>
                <tr>
                  <th scope="col" className="w-16 px-5 py-3.5 font-medium sm:px-6">Rank</th>
                  <th scope="col" className="py-3.5 font-medium">Student</th>
                  <th scope="col" className="hidden py-3.5 font-medium sm:table-cell">Tests</th>
                  <th scope="col" className="px-5 py-3.5 text-right font-medium sm:px-6">Points</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr
                    key={i}
                    className="border-t"
                    style={{ borderColor: 'var(--d-border)', background: r.isYou ? 'rgba(184, 75, 224, 0.10)' : undefined }}
                  >
                    <td className="px-5 py-3 font-bold tabular-nums sm:px-6">
                      {r.rank <= 3 ? (
                        <span className="inline-flex items-center gap-1.5">
                          <TrophyArt size={18} tier={(['gold', 'silver', 'bronze'] as const)[r.rank - 1]} />
                          {r.rank}
                        </span>
                      ) : r.rank}
                    </td>
                    <td className="py-3">
                      <span className="font-medium">
                        {r.name}
                        {r.isYou && (
                          <span className="ml-2 rounded-full px-2 py-0.5 text-[11px] font-semibold text-white" style={{ background: '#B84BE0' }}>
                            You
                          </span>
                        )}
                      </span>
                      <span className="block text-xs" style={{ color: 'var(--d-muted)' }}>{r.className}</span>
                    </td>
                    <td className="hidden py-3 tabular-nums sm:table-cell" style={{ color: 'var(--d-muted)' }}>{r.tests}</td>
                    <td className="px-5 py-3 text-right font-semibold tabular-nums sm:px-6">{r.points}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
          <p className="flex items-center gap-2 text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>
            <Clock className="size-4" aria-hidden />
            Points are the sum of your test scores. Ties share a rank.
          </p>
        </>
      )}
    </div>
  );
}

/* =====================================================================
 * Profile and Password (keeps full profile/password/enquiries integration inside Dashboard)
 * ===================================================================== */
const statusText = { new: 'Received', contacted: 'We have contacted you', enrolled: 'Enrolled', closed: 'Closed' };

export function ProfileSettings({ d }: D) {
  const { user, setUser, begin } = useAuth();
  const toast = useToast();
  const client = useQueryClient();

  type ProfileIn = z.input<typeof updateProfileSchema>;
  const profileForm = useForm<ProfileIn>({
    resolver: zodResolver(updateProfileSchema),
    defaultValues: { name: user?.name ?? d.profile.name, currentClass: (user?.currentClass ?? d.profile.currentClass) as ProfileIn['currentClass'] },
  });

  const passwordForm = useForm<z.input<typeof changePasswordSchema>>({
    resolver: zodResolver(changePasswordSchema),
  });

  const enquiries = useQuery({ queryKey: ['me', 'enquiries'], queryFn: authService.myEnquiries });

  return (
    <div className="space-y-6">
      <Heading title="Profile and Password" note="Manage your student details, password, and course enquiries." />

      <div className="grid gap-6 lg:grid-cols-[1.15fr_1fr]">
        <div className="space-y-6">
          {/* Student Details Summary */}
          <Card title="Student Information">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="d-card-2 p-3.5">
                <dt className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--d-muted)' }}><UserIcon className="size-3.5" aria-hidden />Full Name</dt>
                <dd className="mt-1 font-semibold">{d.profile.name}</dd>
              </div>
              <div className="d-card-2 p-3.5">
                <dt className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--d-muted)' }}><GraduationCap className="size-3.5" aria-hidden />Class & Roll No.</dt>
                <dd className="mt-1 font-semibold tabular-nums">{[d.profile.currentClass, d.profile.rollNumber && `Roll ${d.profile.rollNumber}`].filter(Boolean).join(' · ') || '–'}</dd>
              </div>
              <div className="d-card-2 p-3.5">
                <dt className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--d-muted)' }}><Mail className="size-3.5" aria-hidden />Email</dt>
                <dd className="mt-1 truncate text-sm font-medium">{d.profile.email}</dd>
              </div>
              <div className="d-card-2 p-3.5">
                <dt className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--d-muted)' }}><Phone className="size-3.5" aria-hidden />Phone</dt>
                <dd className="mt-1 text-sm font-medium tabular-nums">{d.profile.mobile}</dd>
              </div>
            </dl>
          </Card>

          {/* Edit Profile */}
          <Card title="Edit Profile">
            <form
              noValidate
              className="space-y-4"
              onSubmit={profileForm.handleSubmit(async (data) => {
                try {
                  const res = await authService.updateProfile(data);
                  setUser(res.data);
                  client.invalidateQueries({ queryKey: ['me', 'dashboard'] });
                  toast('Profile saved.');
                } catch (e) {
                  showServerErrors(e, profileForm.setError);
                }
              })}
            >
              {profileForm.formState.errors.root?.message && (
                <p className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-400">
                  {profileForm.formState.errors.root.message}
                </p>
              )}
              <div>
                <label htmlFor="dash-name" className="mb-1.5 block text-sm font-medium">Full name</label>
                <input id="dash-name" className="d-input" {...profileForm.register('name')} />
                {profileForm.formState.errors.name?.message && <p className="mt-1 text-xs text-red-400">{profileForm.formState.errors.name.message}</p>}
              </div>
              <div>
                <label htmlFor="dash-class" className="mb-1.5 block text-sm font-medium">Current class</label>
                <select id="dash-class" className="d-input" {...profileForm.register('currentClass')}>
                  <option value="">Not set</option>
                  {CURRENT_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                {profileForm.formState.errors.currentClass?.message && <p className="mt-1 text-xs text-red-400">{profileForm.formState.errors.currentClass.message}</p>}
              </div>
              <button type="submit" className="d-btn-accent px-5 py-2.5 text-sm" disabled={profileForm.formState.isSubmitting}>
                {profileForm.formState.isSubmitting ? 'Saving...' : 'Save profile'}
              </button>
            </form>
          </Card>
        </div>

        <div className="space-y-6">
          {/* Change Password */}
          <Card title="Change Password" action={<ShieldCheck className="size-5 text-[#c4b5fd]" aria-hidden />}>
            <form
              noValidate
              className="space-y-4"
              onSubmit={passwordForm.handleSubmit(async (data) => {
                try {
                  begin((await authService.changePassword(data)).data);
                  passwordForm.reset();
                  toast('Password changed.');
                } catch (e) {
                  showServerErrors(e, passwordForm.setError);
                }
              })}
            >
              <div>
                <label htmlFor="dash-cur-pass" className="mb-1.5 block text-sm font-medium">Current password</label>
                <input id="dash-cur-pass" type="password" autoComplete="current-password" className="d-input" {...passwordForm.register('currentPassword')} />
                {passwordForm.formState.errors.currentPassword?.message && <p className="mt-1 text-xs text-red-400">{passwordForm.formState.errors.currentPassword.message}</p>}
              </div>
              <div>
                <label htmlFor="dash-new-pass" className="mb-1.5 block text-sm font-medium">New password</label>
                <input id="dash-new-pass" type="password" autoComplete="new-password" className="d-input" {...passwordForm.register('newPassword')} />
                <p className="mt-1 text-xs" style={{ color: 'var(--d-muted)' }}>At least 8 characters, with a letter and a number.</p>
                {passwordForm.formState.errors.newPassword?.message && <p className="mt-1 text-xs text-red-400">{passwordForm.formState.errors.newPassword.message}</p>}
              </div>
              <button type="submit" className="d-btn-ghost px-5 py-2.5 text-sm" disabled={passwordForm.formState.isSubmitting}>
                {passwordForm.formState.isSubmitting ? 'Updating...' : 'Change password'}
              </button>
            </form>
          </Card>

          {/* Enquiries */}
          <Card title="Your Enquiries">
            {enquiries.isPending ? (
              <div className="h-24 animate-pulse rounded-xl bg-white/5" />
            ) : enquiries.isError ? (
              <p className="text-sm text-red-400">{messageOf(enquiries.error)}</p>
            ) : !enquiries.data?.length ? (
              <Empty icon={Mail} title="No enquiries yet">
                Course enquiries you submit appear here with their current status.
              </Empty>
            ) : (
              <ul className="divide-y" style={{ borderColor: 'var(--d-border)' }}>
                {enquiries.data.map((e) => (
                  <li key={e.id} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{e.interestedCourse}</p>
                      <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{formatDate(e.createdAt)}</p>
                    </div>
                    <Pill accent>{statusText[e.status]}</Pill>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
