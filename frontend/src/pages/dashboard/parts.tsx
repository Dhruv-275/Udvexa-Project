import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import {
  Award, BookOpen, CalendarCheck, CheckCircle2, ClipboardCheck, ClipboardList, Crown, Flag, Flame, GraduationCap,
  Medal as MedalIcon, PlayCircle, Radio, Rocket, Star, Target, TrendingUp, Zap, type LucideIcon,
} from 'lucide-react';
import type { DashScheduleItem } from '@/shared';
import { coursePath } from '@/utils/format';

/* ---------- Formatting, always in India time ---------- */
const IST = { timeZone: 'Asia/Kolkata' } as const;
const f = (o: Intl.DateTimeFormatOptions) => (d: string | Date) => new Intl.DateTimeFormat('en-IN', { ...IST, ...o }).format(new Date(d));
export const shortDate = f({ day: 'numeric', month: 'short' });
export const longDate = f({ weekday: 'long', day: 'numeric', month: 'long' });
export const dayName = f({ weekday: 'short' });
export const timeOf = (d: string) => f({ hour: 'numeric', minute: '2-digit' })(d).toLowerCase();
export const dayKey = (d: string | Date) => new Intl.DateTimeFormat('en-CA', IST).format(new Date(d));
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
export const greeting = () => {
  const h = Number(f({ hour: 'numeric', hour12: false })(new Date()));
  return h < 12 ? 'Good Morning' : h < 17 ? 'Good Afternoon' : 'Good Evening';
};

export const BADGE_ICONS: Record<string, LucideIcon> = {
  'first-lecture': PlayCircle, marathon: BookOpen, scholar: Rocket, course: GraduationCap, 'first-test': ClipboardCheck, regular: ClipboardList,
  sharp: Target, podium: MedalIcon, perfect: Star, topper: Crown, streak: Flame, streak30: Zap, present: CalendarCheck, rising: TrendingUp, goal: Flag,
};
export const badgeIcon = (id: string) => BADGE_ICONS[id] ?? Award;

/* ---------- Surfaces ---------- */
export function Card({ title, note, action, children, className = '', pad = true }: {
  title?: ReactNode; note?: ReactNode; action?: ReactNode; children: ReactNode; className?: string; pad?: boolean;
}) {
  return (
    <section className={`d-card min-w-0 ${pad ? 'p-5 sm:p-6' : ''} ${className}`}>
      {(title || action) && (
        <div className={`mb-4 flex flex-wrap items-start justify-between gap-3 ${pad ? '' : 'px-5 pt-5 sm:px-6 sm:pt-6'}`}>
          <div className="min-w-0">
            {title && <h2 className="!text-[1.0625rem] !font-semibold tracking-tight">{title}</h2>}
            {note && <p className="mt-0.5 text-sm" style={{ color: 'var(--d-muted)' }}>{note}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div
      className="rounded-2xl border border-dashed px-5 py-7 text-center"
      style={{ borderColor: 'var(--d-border-strong)', background: 'var(--d-card-2)' }}
    >
      <span
        className="mx-auto grid size-12 place-items-center rounded-2xl border"
        style={{ background: 'rgba(184, 75, 224, 0.14)', borderColor: 'rgba(184, 75, 224, 0.28)', color: 'var(--d-accent)' }}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <p className="mt-3 font-semibold" style={{ color: 'var(--d-text)' }}>{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm" style={{ color: 'var(--d-muted)' }}>{children}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A circular meter. */
export function Ring({ value, size = 76, stroke = 7, color = '#B84BE0', track = 'var(--d-track)', children, label }: {
  value: number; size?: number; stroke?: number; color?: string; track?: string; children?: ReactNode; label: string;
}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, value));
  return (
    <div className="relative grid shrink-0 place-items-center" style={{ width: size, height: size }} role="meter" aria-valuenow={Math.round(v)} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        {v > 0 && (
          <circle
            cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={stroke}
            strokeLinecap="round" strokeDasharray={`${(v / 100) * c} ${c}`}
            style={{ transition: 'stroke-dasharray 0.4s ease' }}
          />
        )}
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}

export function Bar({ value, color = 'linear-gradient(90deg, #B84BE0 0%, #8B5CF6 100%)', track = 'var(--d-track)', className = 'h-2' }: {
  value: number; color?: string; track?: string; className?: string;
}) {
  return (
    <div className={`overflow-hidden rounded-full ${className}`} style={{ background: track }}>
      <div className="h-full rounded-full transition-[width] duration-300" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} />
    </div>
  );
}

/* ---------- Study heatmap: 12 weeks, Monday to Sunday ---------- */
const HEAT = ['var(--d-heat-0)', 'var(--d-heat-1)', 'var(--d-heat-2)', 'var(--d-heat-3)', 'var(--d-heat-4)'];
const heatStep = (n: number) => (n === 0 ? 0 : n === 1 ? 1 : n === 2 ? 2 : n <= 4 ? 3 : 4);
export function Heatmap({ days }: { days: { date: string; count: number }[] }) {
  const weeks = Array.from({ length: Math.ceil(days.length / 7) }, (_, w) => days.slice(w * 7, w * 7 + 7));
  const today = dayKey(new Date());
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <div className="grid shrink-0 grid-rows-7 gap-[4px] pt-5 text-[11px] leading-[14px]" style={{ color: 'var(--d-muted)' }} aria-hidden>
          {['Mon', '', 'Wed', '', 'Fri', '', 'Sun'].map((d, i) => <span key={i}>{d}</span>)}
        </div>
        <div className="flex gap-[4px]" role="grid" aria-label="Days you studied in the last 12 weeks">
          {weeks.map((w, i) => {
            if (!w.length) return null;
            const month = new Date(`${w[0].date}T12:00:00+05:30`);
            const showMonth = (i === 0 && month.getDate() <= 21) || (i > 0 && month.getDate() <= 7);
            return (
              <div key={w[0].date} className="flex flex-col gap-[4px]" role="row">
                <span className="h-[17px] text-[11px] whitespace-nowrap" style={{ color: 'var(--d-muted)' }} aria-hidden>
                  {showMonth ? shortDate(month).split(' ')[1] : ''}
                </span>
                {w.map((d) => {
                  const future = d.date > today;
                  const label = `${shortDate(`${d.date}T12:00:00+05:30`)}: ${future ? 'still to come' : d.count ? plural(d.count, 'activity', 'activities') : 'no activity'}`;
                  return (
                    <span
                      key={d.date}
                      role="gridcell"
                      title={label}
                      aria-label={label}
                      className={`size-[14px] rounded-[4px] ${d.date === today ? 'ring-1 ring-[#B84BE0] ring-offset-1 ring-offset-[#1C1921]' : ''}`}
                      style={{ background: future ? 'transparent' : HEAT[heatStep(d.count)], border: future ? '1px dashed var(--d-border-strong)' : undefined }}
                    />
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex items-center justify-end gap-1.5 text-xs" style={{ color: 'var(--d-muted)' }} aria-hidden>
        Less{HEAT.map((c, i) => <span key={i} className="size-3 rounded-[3px]" style={{ background: c }} />)}More
      </div>
    </div>
  );
}

/* ---------- A class or test in the timetable ---------- */
export function ScheduleRow({ item: s, compact }: { item: DashScheduleItem; compact?: boolean }) {
  const to = `${coursePath(s.course)}#classes`;
  const isTest = s.kind === 'test';
  const status = isTest
    ? s.score !== null
      ? { text: `Scored ${s.score}/${s.total}`, bg: 'rgba(34, 197, 94, 0.14)', fg: '#4ade80' }
      : s.state === 'open'
        ? { text: 'Open now', bg: 'rgba(34, 197, 94, 0.14)', fg: '#4ade80' }
        : { text: 'Upcoming', bg: 'rgba(139, 92, 246, 0.14)', fg: '#c4b5fd' }
    : s.state === 'live'
      ? { text: 'Live now', bg: 'rgba(239, 68, 68, 0.16)', fg: '#f87171' }
      : s.state === 'ended'
        ? s.attended
          ? { text: 'Attended', bg: 'rgba(34, 197, 94, 0.14)', fg: '#4ade80' }
          : { text: 'Missed', bg: 'rgba(245, 158, 11, 0.15)', fg: '#fbbf24' }
        : { text: 'Upcoming', bg: 'rgba(184, 75, 224, 0.14)', fg: '#e879f9' };

  const action = isTest
    ? s.score !== null ? 'View result' : s.state === 'open' ? 'Start test' : null
    : s.state === 'live' ? 'Join now' : s.state === 'ended' && s.hasRecording ? 'Watch recording' : null;

  return (
    <li className="flex flex-wrap items-center gap-3 py-3.5 sm:flex-nowrap sm:gap-4">
      <div className="w-16 shrink-0 text-left sm:text-right">
        <p className="text-sm font-semibold tabular-nums" style={{ color: 'var(--d-text)' }}>{timeOf(s.startsAt)}</p>
        <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{s.durationMinutes} min</p>
      </div>
      <span
        className="hidden h-10 w-1 shrink-0 rounded-full sm:block"
        style={{ background: isTest ? '#22c55e' : s.state === 'live' ? '#ef4444' : 'linear-gradient(180deg, #B84BE0, #8B5CF6)' }}
        aria-hidden
      />
      <div className="min-w-0 flex-1 basis-40">
        <p className="truncate font-semibold" style={{ color: 'var(--d-text)' }}>{s.title}</p>
        <p className="truncate text-xs sm:text-sm" style={{ color: 'var(--d-muted)' }}>
          <span className="inline-flex items-center gap-1">
            {isTest ? <ClipboardList className="size-3.5" aria-hidden /> : <Radio className="size-3.5" aria-hidden />}
            {isTest ? 'Test' : 'Live class'}
          </span>
          {!compact && <> · {s.course.title}</>}{s.teacher && <> · {s.teacher}</>}{s.isFree && <> · Free demo</>}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2.5">
        <span
          className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold"
          style={{ background: status.bg, color: status.fg }}
        >
          {status.text === 'Attended' && <CheckCircle2 className="size-3.5" aria-hidden />}
          {status.text}
        </span>
        {action && (
          <Link
            to={to}
            className={`inline-flex items-center rounded-xl px-3 py-1.5 text-xs font-semibold whitespace-nowrap transition-all ${
              s.state === 'live'
                ? 'bg-[#ef4444] text-white hover:bg-[#dc2626]'
                : action === 'Start test'
                  ? 'bg-[#16a34a] text-white hover:bg-[#15803d]'
                  : 'd-btn-ghost'
            }`}
          >
            {action}
          </Link>
        )}
      </div>
    </li>
  );
}
