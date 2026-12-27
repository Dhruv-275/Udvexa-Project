import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Copy, FolderTree, PlayCircle, Plus, Trash2 } from 'lucide-react';
import type { CourseWithCategory } from '@/shared';
import { get, getPage, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { CourseClassesManager } from './CourseClassesModal';
import { ResourcePage } from './ResourcePage';
import { resources } from './resources';
import { AdminHeader, Badge, Panel } from './ui';

export function CoursesPage() {
  const [tab, setTab] = useState<'courses' | 'categories' | 'curriculum'>('courses');
  const [curriculumCourseId, setCurriculumCourseId] = useState<string | null>(null);
  const [classesCourse, setClassesCourse] = useState<{ id: string; title?: string } | null>(null);
  const [analyticsCourseId, setAnalyticsCourseId] = useState<string | null>(null);
  const client = useQueryClient();
  const toast = useToast();

  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });

  const dupMut = useMutation({
    mutationFn: (id: string) => send('post', `/admin/courses/${id}/duplicate`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'draft' | 'published' | 'archived' }) => send('patch', `/admin/courses/${id}/status`, { status }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); client.invalidateQueries({ queryKey: ['courses'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {([
          ['courses', 'Courses'],
          ['curriculum', 'Curriculum & Quick Actions'],
          ['categories', 'Course Categories'],
        ] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className="rounded-xl border px-4 py-2 text-xs font-semibold transition-all"
            style={tab === k ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', borderColor: 'transparent', color: '#fff' } : { background: 'var(--a-card)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'courses' && (
        <ResourcePage
          path="courses"
          resource={resources.courses}
          rowActions={(r) => (
            <button
              type="button"
              onClick={() => setClassesCourse({ id: r.id, title: String(r.title ?? '') })}
              className="a-btn-ghost mr-1 inline-flex items-center gap-1 px-2.5 py-1 text-xs"
              title={`Manage classes and tests for ${r.title}`}
            >
              <PlayCircle className="size-3.5" />Classes & Test
            </button>
          )}
        />
      )}
      {tab === 'categories' && <ResourcePage path="categories" resource={resources.categories} />}

      {tab === 'curriculum' && (
        <>
          <AdminHeader title="Course Curriculum, Status & Analytics" subtitle="Build Subjects → Chapters → Topics → Lectures, duplicate courses, manage status, or view analytics." />
          <Panel>
            <Loaded query={coursesQuery} loading={<Skeleton className="h-48 bg-white/5" />}>
              {({ items }) => (
                <div className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((c: any) => (
                    <div key={c.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-semibold">{c.title}</p>
                          <Badge tone={c.status === 'archived' ? 'red' : c.isPublished ? 'green' : 'grey'}>
                            {c.status ?? (c.isPublished ? 'published' : 'draft')}
                          </Badge>
                        </div>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{c.category?.name} · {c.classLevel} · {c.duration}</p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" onClick={() => setClassesCourse(c)}>
                          <PlayCircle className="size-3.5" />Classes & Test
                        </button>
                        <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" onClick={() => setCurriculumCourseId(c.id)}>
                          <FolderTree className="size-3.5" />Curriculum
                        </button>
                        <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" onClick={() => setAnalyticsCourseId(c.id)}>
                          <BarChart3 className="size-3.5" />Analytics
                        </button>
                        <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-1.5 text-xs" onClick={() => dupMut.mutate(c.id)}>
                          <Copy className="size-3.5" />Duplicate
                        </button>
                        <button
                          type="button"
                          className="a-btn-ghost px-3 py-1.5 text-xs"
                          onClick={() => statusMut.mutate({ id: c.id, status: c.isPublished ? 'draft' : 'published' })}
                        >
                          {c.isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                        {c.status !== 'archived' && (
                          <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs text-red-400" onClick={() => statusMut.mutate({ id: c.id, status: 'archived' })}>
                            Archive
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
        </>
      )}

      <Modal wide open={Boolean(classesCourse)} title={`Manage Classes & Tests — ${classesCourse?.title ?? ''}`} onClose={() => setClassesCourse(null)}>
        {classesCourse && <CourseClassesManager course={classesCourse} />}
      </Modal>

      <Modal wide open={Boolean(curriculumCourseId)} title="Course Curriculum Builder" onClose={() => setCurriculumCourseId(null)}>
        {curriculumCourseId && <CurriculumModal courseId={curriculumCourseId} onDone={() => setCurriculumCourseId(null)} />}
      </Modal>

      <Modal open={Boolean(analyticsCourseId)} title="Course Analytics" onClose={() => setAnalyticsCourseId(null)}>
        {analyticsCourseId && <CourseAnalyticsModal courseId={analyticsCourseId} />}
      </Modal>
    </div>
  );
}

function CurriculumModal({ courseId, onDone }: { courseId: string; onDone: () => void }) {
  const query = useQuery({ queryKey: ['admin', 'course-one', courseId], queryFn: () => get<any>(`/admin/courses/${courseId}`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-48 bg-white/5" />}>
      {(course) => <CurriculumEditor course={course} onDone={onDone} />}
    </Loaded>
  );
}

function CurriculumEditor({ course, onDone }: { course: any; onDone: () => void }) {
  const toast = useToast();
  const client = useQueryClient();
  const initial = (course.curriculum?.length ? course.curriculum : (course.syllabus ?? []).map((s: any) => ({
    subject: s.subject,
    teacher: '',
    chapters: (s.topics ?? []).map((t: string) => ({ title: t, topics: [] })),
  }))) as { subject: string; teacher: string; chapters: { title: string; topics: { title: string; lessonIds: string[]; notes: string }[] }[] }[];

  const [subjects, setSubjects] = useState(initial);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      const r = await send('put', `/admin/courses/${course.id}/curriculum`, { curriculum: subjects });
      client.invalidateQueries({ queryKey: ['admin'] });
      client.invalidateQueries({ queryKey: ['courses'] });
      toast(r.message);
      onDone();
    } catch (e) {
      toast(messageOf(e), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'var(--a-muted)' }}>Structure: Course → Subjects → Chapters → Topics. Changes also update the public syllabus cleanly.</p>
      {subjects.map((sub, si) => (
        <div key={si} className="a-card-2 space-y-3 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <input className="a-input flex-1" placeholder="Subject name (e.g. Physics)" value={sub.subject} onChange={(e) => setSubjects((s) => s.map((x, idx) => idx === si ? { ...x, subject: e.target.value } : x))} />
            <input className="a-input w-44" placeholder="Teacher (optional)" value={sub.teacher} onChange={(e) => setSubjects((s) => s.map((x, idx) => idx === si ? { ...x, teacher: e.target.value } : x))} />
            <button type="button" className="p-2 text-red-400" aria-label="Remove subject" onClick={() => setSubjects((s) => s.filter((_, idx) => idx !== si))}><Trash2 className="size-4" /></button>
          </div>
          <div className="space-y-2 pl-4 border-l" style={{ borderColor: 'var(--a-border)' }}>
            {sub.chapters.map((ch, ci) => (
              <div key={ci} className="space-y-2 rounded-xl bg-black/20 p-3">
                <div className="flex items-center gap-2">
                  <input className="a-input flex-1 !min-h-9 text-xs" placeholder="Chapter title" value={ch.title} onChange={(e) => setSubjects((s) => s.map((x, idx) => idx !== si ? x : { ...x, chapters: x.chapters.map((c, j) => j === ci ? { ...c, title: e.target.value } : c) }))} />
                  <button type="button" className="text-xs text-[#c4b5fd]" onClick={() => setSubjects((s) => s.map((x, idx) => idx !== si ? x : { ...x, chapters: x.chapters.map((c, j) => j === ci ? { ...c, topics: [...c.topics, { title: '', lessonIds: [], notes: '' }] } : c) }))}>+ Topic</button>
                  <button type="button" className="p-1 text-red-400" aria-label="Remove chapter" onClick={() => setSubjects((s) => s.map((x, idx) => idx !== si ? x : { ...x, chapters: x.chapters.filter((_, j) => j !== ci) }))}><Trash2 className="size-3.5" /></button>
                </div>
                {ch.topics.map((tp, ti) => (
                  <div key={ti} className="flex items-center gap-2 pl-4">
                    <input className="a-input flex-1 !min-h-8 text-xs" placeholder="Topic title" value={tp.title} onChange={(e) => setSubjects((s) => s.map((x, idx) => idx !== si ? x : { ...x, chapters: x.chapters.map((c, j) => j !== ci ? c : { ...c, topics: c.topics.map((t, k) => k === ti ? { ...t, title: e.target.value } : t) }) }))} />
                    <button type="button" className="p-1 text-red-400" aria-label="Remove topic" onClick={() => setSubjects((s) => s.map((x, idx) => idx !== si ? x : { ...x, chapters: x.chapters.map((c, j) => j !== ci ? c : { ...c, topics: c.topics.filter((_, k) => k !== ti) }) }))}><Trash2 className="size-3" /></button>
                  </div>
                ))}
              </div>
            ))}
            <button type="button" className="text-xs font-semibold text-[#c4b5fd]" onClick={() => setSubjects((s) => s.map((x, idx) => idx === si ? { ...x, chapters: [...x.chapters, { title: '', topics: [] }] } : x))}>+ Add Chapter</button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap justify-between gap-3 pt-2">
        <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs" onClick={() => setSubjects((s) => [...s, { subject: '', teacher: '', chapters: [] }])}><Plus className="size-4" />Add Subject</button>
        <button type="button" className="a-btn-accent px-5 py-2 text-sm" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save Curriculum'}</button>
      </div>
    </div>
  );
}

function CourseAnalyticsModal({ courseId }: { courseId: string }) {
  const query = useQuery({ queryKey: ['admin', 'course-analytics', courseId], queryFn: () => get<any>(`/admin/courses/${courseId}/analytics`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-36 bg-white/5" />}>
      {(a) => (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[
            ['Enrolled Students', a.studentsCount],
            ['Batches', a.batchesCount],
            ['Recorded Lectures', a.recordedCount],
            ['Live Classes', a.liveCount],
            ['Tests', a.testCount],
            ['Avg Test Score', a.averageTestPercent === null ? '–' : `${a.averageTestPercent}%`],
          ].map(([label, val]) => (
            <div key={String(label)} className="a-card-2 p-4">
              <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{val}</p>
            </div>
          ))}
        </div>
      )}
    </Loaded>
  );
}
