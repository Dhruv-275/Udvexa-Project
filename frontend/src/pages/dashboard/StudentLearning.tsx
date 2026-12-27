import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Bell, BookOpen, CheckCheck, ClipboardList, Download, ExternalLink, FileText,
  LifeBuoy, Lock, PlayCircle, Radio, Send, Sparkles,
} from 'lucide-react';
import type { CourseLessons, Lesson, StudentDashboard, StudyMaterial } from '@/shared';
import { http, messageOf } from '@/api/client';
import { ClassPlayer, liveWhen, minutes } from '@/components/course/Classes';
import { TestRunner } from '@/components/course/TestRunner';
import { Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { useFreeEnrollment } from '@/hooks/useFreeEnrollment';
import { contentService, type StudentCourseSummary } from '@/services/content';
import { Card, Empty, Ring, shortDate } from './parts';

async function openProtectedMaterial(m: StudyMaterial) {
  const res = await http.get<Blob>(`/study-materials/${m.id}/file`, { responseType: 'blob' });
  const blobUrl = URL.createObjectURL(res.data);
  window.open(blobUrl, '_blank', 'noopener,noreferrer');
  setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
}

export function MyCoursesView({ base }: { base: string }) {
  const coursesQuery = useQuery({
    queryKey: ['student', 'my-courses'],
    queryFn: contentService.myCourses,
  });
  const enrollmentsQuery = useQuery({
    queryKey: ['student', 'enrollments'],
    queryFn: contentService.myEnrollments,
  });

  const enrollmentsByCourse = useMemo(() => {
    const map = new Map<string, any>();
    for (const e of enrollmentsQuery.data ?? []) {
      const cid = typeof e.course === 'string' ? e.course : (e.course?.id ?? (e.course as { _id?: string } | undefined)?._id);
      if (cid) map.set(String(cid), e);
    }
    return map;
  }, [enrollmentsQuery.data]);

  if (coursesQuery.isPending) {
    return (
      <div className="grid gap-5 md:grid-cols-2">
        {[1, 2].map((i) => <Skeleton key={i} className="h-52 rounded-2xl bg-white/[0.06]" />)}
      </div>
    );
  }

  const list = coursesQuery.data ?? [];

  return (
    <div className="space-y-6">
      <Card
        title="My Enrolled Courses"
        note="Open any assigned course to watch recorded lectures, join live classes, attempt tests, and download study material."
        action={<Link to="/courses" className="d-btn-ghost px-3.5 py-2 text-xs">Explore Catalog</Link>}
      >
        {list.length === 0 ? (
          <Empty
            icon={BookOpen}
            title="No active course enrollments yet"
            action={<Link to="/courses" className="d-btn-accent px-4 py-2 text-sm">Browse Courses</Link>}
          >
            Once an administrator enrolls you into a course or batch, it will appear right here in your learning portal.
          </Empty>
        ) : (
          <div className="grid gap-5 md:grid-cols-2">
            {list.map((item: StudentCourseSummary) => {
              const enr = enrollmentsByCourse.get(item.course.id);
              const pct = item.progressPercent ?? 0;
              return (
                <div
                  key={item.course.id}
                  className="flex flex-col justify-between rounded-2xl border p-5 transition-colors hover:border-[#B84BE0]/40"
                  style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}
                >
                  <div>
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="d-pill">{item.course.classLevel}</span>
                          {enr?.source && <span className="d-pill capitalize">{enr.source}</span>}
                          {enr?.batch?.name && <span className="d-pill">{enr.batch.name}</span>}
                        </div>
                        <h3 className="mt-2.5 text-lg font-bold tracking-tight" style={{ color: 'var(--d-text)' }}>
                          {item.course.title}
                        </h3>
                        <p className="mt-1 line-clamp-2 text-sm" style={{ color: 'var(--d-muted)' }}>
                          {item.course.summary}
                        </p>
                      </div>
                      <Ring value={pct} size={64} stroke={6} label={`${item.course.title} progress`}>
                        <span className="text-xs font-bold tabular-nums">{pct}%</span>
                      </Ring>
                    </div>

                    <div className="mt-4 flex flex-wrap gap-3 text-xs" style={{ color: 'var(--d-muted)' }}>
                      <span>{item.recorded} lectures</span>
                      {item.totalCount !== undefined && (
                        <span>· {item.completedCount ?? 0}/{item.totalCount} completed</span>
                      )}
                      {item.nextLive?.startsAt && (
                        <span className="text-[#c084fc]">· Next live {liveWhen(item.nextLive.startsAt)}</span>
                      )}
                    </div>
                  </div>

                  <div className="mt-5 flex flex-wrap gap-2.5 border-t pt-4" style={{ borderColor: 'var(--d-border)' }}>
                    <Link to={`${base}/courses/${item.course.slug}`} className="d-btn-accent flex-1 px-4 py-2.5 text-center text-sm">
                      Open Classroom
                    </Link>
                    <Link to={`/courses/${item.course.category?.slug ?? 'all'}/${item.course.slug}`} className="d-btn-ghost px-3.5 py-2.5 text-xs">
                      Syllabus Overview
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

export function CourseWorkspaceView({ base }: { base: string }) {
  const { slug = '' } = useParams();
  const toast = useToast();
  const { enrollFree, busyId } = useFreeEnrollment();
  const [tab, setTab] = useState<'all' | 'lectures' | 'live' | 'tests' | 'materials'>('all');
  const [activeLesson, setActiveLesson] = useState<Lesson | null>(null);

  const courseQuery = useQuery({
    queryKey: ['course', slug],
    queryFn: () => contentService.course(slug),
    enabled: Boolean(slug),
  });
  const lessonsQuery = useQuery<CourseLessons>({
    queryKey: ['lessons', slug, 'portal'],
    queryFn: () => contentService.lessons(slug),
    enabled: Boolean(slug),
  });
  const materialsQuery = useQuery({
    queryKey: ['student', 'study-materials'],
    queryFn: contentService.studyMaterials,
  });

  if (courseQuery.isPending || lessonsQuery.isPending) {
    return <Skeleton className="h-80 rounded-2xl bg-white/[0.06]" />;
  }
  if (courseQuery.isError || !courseQuery.data) {
    return (
      <Card title="Course unavailable">
        <p className="text-sm" style={{ color: 'var(--d-muted)' }}>
          {messageOf(courseQuery.error) || 'This course could not be found or is restricted.'}
        </p>
        <Link to={`${base}/courses`} className="d-btn-accent mt-4 inline-flex px-4 py-2 text-sm">Back to My Courses</Link>
      </Card>
    );
  }

  const course = courseQuery.data;
  const lessons = lessonsQuery.data?.lessons ?? [];
  const enrolled = lessonsQuery.data?.enrolled ?? false;

  if (!enrolled) {
    return (
      <Card title={course.title} note={course.isFree ? 'Free course access' : 'Enrollment required'}>
        <Empty
          icon={Lock}
          title={course.isFree ? 'Unlock this free course' : 'You are not actively enrolled in this course'}
          action={course.isFree ? (
            <button
              type="button"
              disabled={busyId === course.id}
              onClick={() => void enrollFree(course)}
              className="d-btn-accent px-4 py-2 text-sm"
            >
              {busyId === course.id ? 'Unlocking…' : 'Unlock Free Course'}
            </button>
          ) : (
            <Link to={`${base}/courses`} className="d-btn-accent px-4 py-2 text-sm">View Enrolled Courses</Link>
          )}
        >
          {course.isFree
            ? 'This Class 11 course is free for students. Click below to unlock all classes and the practice test immediately.'
            : 'Access to classroom lectures, tests, and study materials requires an active enrollment assigned by an administrator.'}
        </Empty>
      </Card>
    );
  }

  const allClasses = [...lessons]
    .filter((l) => l.kind !== 'test')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const recorded = allClasses.filter((l) => l.kind === 'recorded');
  const live = allClasses.filter((l) => l.kind === 'live');
  const tests = [...lessons].filter((l) => l.kind === 'test').sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const materials = (materialsQuery.data ?? []).filter((m) => String(m.course) === String(course.id));
  const completedCount = allClasses.filter((l) => l.myProgress?.completed).length;

  const list = tab === 'all' ? allClasses : tab === 'lectures' ? recorded : tab === 'live' ? live : tab === 'tests' ? tests : [];

  return (
    <div className="space-y-6">
      <Card
        title={course.title}
        note={`${course.classLevel} · ${allClasses.length} classes (${live.length} live, ${recorded.length} recorded) · ${tests.length} test${tests.length === 1 ? '' : 's'}`}
        action={<Link to={`${base}/courses`} className="d-btn-ghost px-3 py-1.5 text-xs">All My Courses</Link>}
      >
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
          <div className="text-sm">
            <p className="font-semibold" style={{ color: 'var(--d-text)' }}>
              {completedCount} of {allClasses.length} classes completed
            </p>
            <p style={{ color: 'var(--d-muted)' }}>
              Watch live or recorded YouTube classes in order and attempt the practice test.
            </p>
          </div>
          {allClasses[0] && (
            <button type="button" onClick={() => setActiveLesson(allClasses.find((r) => !r.myProgress?.completed) ?? allClasses[0])} className="d-btn-accent px-4 py-2 text-sm">
              <PlayCircle className="size-4" aria-hidden />Continue Learning
            </button>
          )}
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {([
            ['all', `All Classes (${allClasses.length})`],
            ['lectures', `Recorded (${recorded.length})`],
            ['live', `Live (${live.length})`],
            ['tests', `Tests (${tests.length})`],
            ['materials', `Study Materials (${materials.length})`],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`rounded-xl px-4 py-2 text-xs font-semibold transition-colors ${tab === key ? 'bg-[#B84BE0] text-white' : 'd-btn-ghost'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'materials' ? (
          materials.length === 0 ? (
            <div className="mt-5"><Empty icon={FileText} title="No study materials uploaded yet">Notes, DPPs, and assignments published for this course will appear here.</Empty></div>
          ) : (
            <ul className="mt-5 space-y-2.5">
              {materials.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
                  <div className="min-w-0">
                    <p className="font-semibold" style={{ color: 'var(--d-text)' }}>{m.title}</p>
                    <p className="text-xs" style={{ color: 'var(--d-muted)' }}>
                      {[m.subject, m.chapter, (m.fileType ?? 'pdf').toUpperCase()].filter(Boolean).join(' · ')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openProtectedMaterial(m).catch((e) => toast(messageOf(e), 'error'))}
                    className="d-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
                  >
                    <Download className="size-3.5" />Open File
                  </button>
                </li>
              ))}
            </ul>
          )
        ) : list.length === 0 ? (
          <div className="mt-5"><Empty icon={Sparkles} title={`No ${tab === 'all' ? 'classes' : tab} published yet`}>Active classes and tests added from the Admin Panel appear here automatically.</Empty></div>
        ) : (
          <ul className="mt-5 space-y-2.5">
            {list.map((l, idx) => {
              const isLiveNow = l.kind === 'live' && l.status === 'live';
              const isScheduledLive = l.kind === 'live' && !isLiveNow;
              return (
                <li key={l.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5" style={{ background: 'var(--d-card-2)', borderColor: isLiveNow ? 'rgba(239, 68, 68, 0.45)' : 'var(--d-border)' }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {l.kind !== 'test' && (
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-[11px] font-bold tabular-nums" style={{ color: 'var(--d-text)' }}>
                          #{l.order || idx + 1}
                        </span>
                      )}
                      {l.kind === 'live' ? (
                        isLiveNow ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 px-2.5 py-0.5 text-[11px] font-bold text-red-300">
                            <span className="size-1.5 animate-pulse rounded-full bg-red-400" aria-hidden />
                            LIVE
                          </span>
                        ) : (
                          <span className="rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-bold text-amber-300">
                            LIVE · {(l.status ?? 'scheduled').toUpperCase()}
                          </span>
                        )
                      ) : l.kind === 'recorded' ? (
                        <span className="rounded-full bg-sky-500/20 px-2.5 py-0.5 text-[11px] font-bold text-sky-300">
                          RECORDED
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
                          PRACTICE TEST
                        </span>
                      )}
                      {l.subject && <span className="d-pill">{l.subject}</span>}
                      {l.myProgress?.completed && <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">Completed</span>}
                      {l.myAttempt?.submitted && <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[11px] font-semibold text-purple-300">Score {l.myAttempt.score}/{l.myAttempt.total}</span>}
                    </div>
                    <p className="mt-1.5 font-semibold" style={{ color: 'var(--d-text)' }}>{l.title}</p>
                    {l.description && <p className="mt-0.5 text-xs" style={{ color: 'var(--d-muted)' }}>{l.description}</p>}
                    <p className="mt-1 text-xs" style={{ color: 'var(--d-muted)' }}>
                      {l.kind === 'live'
                        ? [isLiveNow ? 'Streaming live now' : l.startsAt ? liveWhen(l.startsAt) : 'Scheduled', minutes(l.durationMinutes)].join(' · ')
                        : l.kind === 'test'
                          ? `${l.questionCount} questions · ${minutes(l.durationMinutes)}`
                          : minutes(l.durationMinutes)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveLesson(l)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold ${isLiveNow ? 'bg-red-600 text-white hover:bg-red-500' : 'd-btn-accent'}`}
                  >
                    {l.kind === 'test' ? <ClipboardList className="size-3.5" /> : l.kind === 'live' ? <Radio className="size-3.5" /> : <PlayCircle className="size-3.5" />}
                    {l.kind === 'test' ? (l.myAttempt?.submitted ? 'View Result' : 'Start Test') : isLiveNow ? 'Join Live Class' : isScheduledLive ? 'Open Class' : 'Watch Video'}
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {tab === 'all' && tests.length > 0 && (
          <div className="mt-6 border-t pt-5" style={{ borderColor: 'var(--d-border)' }}>
            <h3 className="mb-3 text-sm font-bold tracking-wider uppercase" style={{ color: 'var(--d-muted)' }}>
              Course Practice Test
            </h3>
            <ul className="space-y-2.5">
              {tests.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3.5" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">TEST</span>
                      {t.subject && <span className="d-pill">{t.subject}</span>}
                      {t.myAttempt?.submitted && (
                        <span className="rounded-full bg-purple-500/20 px-2 py-0.5 text-[11px] font-semibold text-purple-300">
                          Score {t.myAttempt.score}/{t.myAttempt.total}
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 font-semibold" style={{ color: 'var(--d-text)' }}>{t.title}</p>
                    {t.description && <p className="mt-0.5 text-xs" style={{ color: 'var(--d-muted)' }}>{t.description}</p>}
                    <p className="mt-1 text-xs" style={{ color: 'var(--d-muted)' }}>
                      {t.questionCount} questions · {minutes(t.durationMinutes)}
                    </p>
                  </div>
                  <button type="button" onClick={() => setActiveLesson(t)} className="d-btn-accent inline-flex items-center gap-1.5 px-3.5 py-2 text-xs">
                    <ClipboardList className="size-3.5" />
                    {t.myAttempt?.submitted ? 'View Result' : 'Start Test'}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>

      <ClassPlayer slug={course.slug} courseTitle={course.title} lesson={activeLesson?.kind === 'test' ? null : activeLesson} onClose={() => setActiveLesson(null)} />
      <TestRunner slug={course.slug} lesson={activeLesson?.kind === 'test' ? activeLesson : null} onClose={() => setActiveLesson(null)} />
    </div>
  );
}

export function StudentLiveClassesView({ d, base }: { d: StudentDashboard; base: string }) {
  const coursesQuery = useQuery({ queryKey: ['student', 'my-courses'], queryFn: contentService.myCourses });
  const liveItems = d.schedule.filter((s) => s.kind === 'live');
  return (
    <div className="space-y-6">
      <Card title="Upcoming & Recent Live Classes" note="Interactive sessions for your enrolled courses and batches.">
        {liveItems.length === 0 && (coursesQuery.data ?? []).every((c) => !c.nextLive) ? (
          <Empty icon={Radio} title="No live classes scheduled right now" action={<Link to={`${base}/courses`} className="d-btn-accent px-4 py-2 text-sm">Browse My Courses</Link>}>
            Live sessions scheduled for your enrolled courses appear here automatically.
          </Empty>
        ) : (
          <ul className="space-y-3">
            {liveItems.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
                <div>
                  <span className="d-pill">{item.course.title}</span>
                  <p className="mt-1 font-semibold" style={{ color: 'var(--d-text)' }}>{item.title}</p>
                  <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{item.subject} · {liveWhen(item.startsAt)}</p>
                </div>
                <Link to={`${base}/courses/${item.course.slug}`} className="d-btn-accent px-3.5 py-2 text-xs">
                  Enter Classroom
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function StudentMaterialsView() {
  const toast = useToast();
  const [search, setSearch] = useState('');
  const query = useQuery({ queryKey: ['student', 'study-materials'], queryFn: contentService.studyMaterials });
  const items = (query.data ?? []).filter((m) =>
    !search.trim() || `${m.title} ${m.subject} ${m.chapter}`.toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <Card title="Study Materials" note="Notes, worksheets, and assignments available for your enrolled courses.">
      <div className="mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search notes by title, subject, or chapter…"
          className="w-full max-w-sm rounded-xl border px-3.5 py-2 text-sm outline-none"
          style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)', color: 'var(--d-text)' }}
        />
      </div>
      {query.isPending ? (
        <Skeleton className="h-44 rounded-2xl bg-white/[0.06]" />
      ) : items.length === 0 ? (
        <Empty icon={FileText} title="No study materials available">Published PDFs and assignments for your courses will appear here.</Empty>
      ) : (
        <ul className="space-y-2.5">
          {items.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
              <div>
                <p className="font-semibold" style={{ color: 'var(--d-text)' }}>{m.title}</p>
                <p className="text-xs" style={{ color: 'var(--d-muted)' }}>{[m.subject, m.chapter, (m.fileType ?? 'pdf').toUpperCase()].filter(Boolean).join(' · ')}</p>
              </div>
              <button
                type="button"
                onClick={() => openProtectedMaterial(m).catch((e) => toast(messageOf(e), 'error'))}
                className="d-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs"
              >
                <Download className="size-3.5" />Open File
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function StudentNotificationsView() {
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['student', 'notifications'], queryFn: contentService.notifications });
  const markRead = useMutation({
    mutationFn: (id: string) => contentService.markNotificationRead(id),
    onSuccess: () => client.invalidateQueries({ queryKey: ['student', 'notifications'] }),
  });

  return (
    <Card title="Notifications" note="Course updates, class announcements, test publications, and account alerts.">
      {query.isPending ? (
        <Skeleton className="h-44 rounded-2xl bg-white/[0.06]" />
      ) : (query.data ?? []).length === 0 ? (
        <Empty icon={Bell} title="You are all caught up">Announcements from instructors and administrators will appear here.</Empty>
      ) : (
        <ul className="space-y-2.5">
          {(query.data ?? []).map((n) => (
            <li
              key={n.id}
              className="flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3.5"
              style={{ background: n.read ? 'var(--d-card-2)' : 'rgba(184, 75, 224, 0.1)', borderColor: 'var(--d-border)' }}
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="d-pill capitalize">{n.type}</span>
                  <span className="text-xs" style={{ color: 'var(--d-muted)' }}>{shortDate(n.createdAt)}</span>
                  {!n.read && <span className="size-2 rounded-full bg-[#B84BE0]" />}
                </div>
                <p className="mt-1 font-semibold" style={{ color: 'var(--d-text)' }}>{n.title}</p>
                <p className="mt-0.5 text-sm" style={{ color: 'var(--d-muted)' }}>{n.message}</p>
                {n.actionUrl && (
                  <Link to={n.actionUrl} className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[#c084fc] hover:underline">
                    Open link<ExternalLink className="size-3" />
                  </Link>
                )}
              </div>
              {!n.read && (
                <button type="button" onClick={() => markRead.mutate(n.id)} className="d-btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs">
                  <CheckCheck className="size-3.5" />Mark read
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function StudentSupportView() {
  const client = useQueryClient();
  const toast = useToast();
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('academic');
  const [message, setMessage] = useState('');

  const query = useQuery({ queryKey: ['student', 'tickets'], queryFn: contentService.tickets });
  const create = useMutation({
    mutationFn: () => contentService.createTicket({ subject, category, message }),
    onSuccess: () => {
      toast('Support ticket submitted.');
      setSubject(''); setMessage('');
      client.invalidateQueries({ queryKey: ['student', 'tickets'] });
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1.15fr]">
      <Card title="Ask Support or Doubt Helpdesk" note="Send a query directly to Udvexa student support.">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--d-muted)' }}>Topic / Subject</label>
            <input
              required
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Issue opening lecture video"
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
              style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)', color: 'var(--d-text)' }}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--d-muted)' }}>Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
              style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)', color: 'var(--d-text)' }}
            >
              <option value="academic">Academic / Classes</option>
              <option value="technical">Technical / Video / Tests</option>
              <option value="billing">Enrollments & Payments</option>
              <option value="general">General Enquiry</option>
            </select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium" style={{ color: 'var(--d-muted)' }}>Message</label>
            <textarea
              required
              rows={4}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Describe your question clearly…"
              className="w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none"
              style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)', color: 'var(--d-text)' }}
            />
          </div>
          <button type="submit" disabled={create.isPending || !subject.trim() || !message.trim()} className="d-btn-accent inline-flex w-full items-center justify-center gap-1.5 px-4 py-2.5 text-sm">
            <Send className="size-4" aria-hidden />{create.isPending ? 'Sending…' : 'Submit Ticket'}
          </button>
        </form>
      </Card>

      <Card title="My Support Tickets" note="Track status and replies from our team.">
        {query.isPending ? (
          <Skeleton className="h-44 rounded-2xl bg-white/[0.06]" />
        ) : (query.data ?? []).length === 0 ? (
          <Empty icon={LifeBuoy} title="No support tickets yet">Questions you raise with student support appear here with status updates.</Empty>
        ) : (
          <ul className="space-y-3">
            {(query.data ?? []).map((t) => (
              <li key={t.id} className="rounded-xl border p-4" style={{ background: 'var(--d-card-2)', borderColor: 'var(--d-border)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold" style={{ color: 'var(--d-text)' }}>{t.subject}</p>
                  <span className="d-pill capitalize">{t.status.replace('_', ' ')}</span>
                </div>
                <p className="mt-1 text-xs" style={{ color: 'var(--d-muted)' }}>{t.category} · Updated {shortDate(t.updatedAt)}</p>
                {t.messages.length > 0 && (
                  <div className="mt-3 space-y-2 border-t pt-2.5 text-xs" style={{ borderColor: 'var(--d-border)' }}>
                    {t.messages.map((m, idx) => (
                      <div key={idx}>
                        <span className="font-semibold text-[#c084fc]">{m.senderName}: </span>
                        <span style={{ color: 'var(--d-muted)' }}>{m.body}</span>
                      </div>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
