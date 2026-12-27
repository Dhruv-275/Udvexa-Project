import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  CheckCircle2, ClipboardList, ExternalLink, Pencil, PlayCircle, Plus,
  Radio, Trash2, Video, XCircle,
} from 'lucide-react';
import { extractYouTubeVideoId } from '@/shared';
import { getPage, messageOf, send } from '@/api/client';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { Badge } from './ui';

interface EditableQuestion {
  text: string;
  options: string[];
  answer: number;
  explanation: string;
}

const isChannelLiveYouTube = (url: string) => {
  try {
    const u = new URL(url.trim());
    const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
    return host === 'youtube.com' && /^\/(?:@[^/]+|channel\/[^/]+|c\/[^/]+)\/live\/?$/i.test(u.pathname);
  } catch {
    return false;
  }
};

function isValidClassUrl(url: string): { ok: boolean; note: string } {
  const trimmed = url.trim();
  if (!trimmed) return { ok: false, note: 'Enter a YouTube link.' };
  const ytId = extractYouTubeVideoId(trimmed);
  if (ytId) return { ok: true, note: `Valid YouTube ID: ${ytId}` };
  if (isChannelLiveYouTube(trimmed)) return { ok: true, note: 'Valid YouTube channel live link' };
  try {
    const u = new URL(trimmed);
    const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
    if (host.includes('youtube') || host === 'youtu.be') {
      return { ok: false, note: 'Use a valid YouTube link (watch?v=..., youtu.be/..., or /live/...)' };
    }
    if (u.protocol === 'https:') return { ok: true, note: `External HTTPS link (${host})` };
    return { ok: false, note: 'Link must start with https://' };
  } catch {
    return { ok: false, note: 'Enter a valid https:// YouTube URL' };
  }
}

export function CourseClassesManager({ course }: { course: { id: string; title?: string } }) {
  const client = useQueryClient();
  const toast = useToast();
  const [tab, setTab] = useState<'classes' | 'tests'>('classes');
  const [editingClass, setEditingClass] = useState<any | 'new' | null>(null);
  const [editingTest, setEditingTest] = useState<any | 'new' | null>(null);

  const query = useQuery({
    queryKey: ['admin', 'course-lessons', course.id],
    queryFn: () => getPage<any>('/admin/lessons', { course: course.id, limit: 100 }),
  });

  const refresh = () => {
    client.invalidateQueries({ queryKey: ['admin'] });
    client.invalidateQueries({ queryKey: ['lessons'] });
  };

  const toggleActive = useMutation({
    mutationFn: (lesson: any) =>
      send('put', `/admin/lessons/${lesson.id}`, {
        course: course.id,
        kind: lesson.kind,
        title: lesson.title,
        subject: lesson.subject ?? '',
        chapter: lesson.chapter ?? '',
        teacher: lesson.teacher ?? '',
        description: lesson.description ?? '',
        startsAt: lesson.startsAt ?? '',
        durationMinutes: lesson.durationMinutes ?? 45,
        videoUrl: lesson.videoUrl ?? '',
        recordingUrl: lesson.recordingUrl ?? '',
        provider: lesson.provider ?? 'youtube',
        status: lesson.status ?? 'scheduled',
        order: lesson.order ?? 0,
        isFree: Boolean(lesson.isFree),
        isDemo: Boolean(lesson.isDemo),
        isPublished: !lesson.isPublished,
        resultPublished: lesson.resultPublished ?? true,
        questions: lesson.questions ?? [],
        marksCorrect: lesson.marksCorrect ?? 4,
        marksWrong: lesson.marksWrong ?? 1,
      }),
    onSuccess: (r) => { refresh(); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const deleteMut = useMutation({
    mutationFn: (id: string) => send('delete', `/admin/lessons/${id}`),
    onSuccess: (r) => { refresh(); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const lessons = query.data?.items ?? [];
  const classes = useMemo(
    () => lessons.filter((l: any) => l.kind !== 'test').sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0)),
    [lessons],
  );
  const tests = useMemo(
    () => lessons.filter((l: any) => l.kind === 'test').sort((a: any, b: any) => (a.order ?? 0) - (b.order ?? 0)),
    [lessons],
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4" style={{ borderColor: 'var(--a-border)' }}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => { setTab('classes'); setEditingTest(null); }}
            className="rounded-xl border px-3.5 py-1.5 text-xs font-semibold"
            style={tab === 'classes' ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', borderColor: 'transparent', color: '#fff' } : { background: 'var(--a-card-2)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            Classes ({classes.length})
          </button>
          <button
            type="button"
            onClick={() => { setTab('tests'); setEditingClass(null); }}
            className="rounded-xl border px-3.5 py-1.5 text-xs font-semibold"
            style={tab === 'tests' ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', borderColor: 'transparent', color: '#fff' } : { background: 'var(--a-card-2)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            Practice Tests ({tests.length})
          </button>
        </div>

        {tab === 'classes' ? (
          <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs" onClick={() => setEditingClass('new')}>
            <Plus className="size-3.5" />Add Class
          </button>
        ) : (
          <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs" onClick={() => setEditingTest('new')}>
            <Plus className="size-3.5" />Add Practice Test
          </button>
        )}
      </div>

      {editingClass && (
        <ClassForm
          courseId={course.id}
          initial={editingClass === 'new' ? null : editingClass}
          nextOrder={(classes.at(-1)?.order ?? 0) + 1}
          onCancel={() => setEditingClass(null)}
          onSaved={() => { setEditingClass(null); refresh(); }}
        />
      )}

      {editingTest && (
        <TestForm
          courseId={course.id}
          initial={editingTest === 'new' ? null : editingTest}
          nextOrder={(lessons.at(-1)?.order ?? 0) + 1}
          onCancel={() => setEditingTest(null)}
          onSaved={() => { setEditingTest(null); refresh(); }}
        />
      )}

      <Loaded query={query} loading={<div className="space-y-2">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-14 bg-white/5" />)}</div>}>
        {() => tab === 'classes' ? (
          classes.length === 0 ? (
            <Notice title="No classes yet">Click “Add Class” above to add a LIVE or RECORDED YouTube class.</Notice>
          ) : (
            <ul className="space-y-2.5">
              {classes.map((l: any) => {
                const isLive = l.kind === 'live';
                const isLiveNow = isLive && l.status === 'live';
                return (
                  <li key={l.id} className="a-card-2 flex flex-wrap items-center justify-between gap-3 p-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded-md bg-white/10 px-2 py-0.5 text-xs font-bold tabular-nums">#{l.order ?? 0}</span>
                        <Badge tone={isLiveNow ? 'red' : isLive ? 'amber' : 'blue'}>
                          {isLive ? (isLiveNow ? 'LIVE NOW' : `LIVE (${l.status ?? 'scheduled'})`) : 'RECORDED'}
                        </Badge>
                        <Badge tone={l.isPublished ? 'green' : 'grey'}>{l.isPublished ? 'Active' : 'Disabled'}</Badge>
                        {l.subject && <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{l.subject}</span>}
                      </div>
                      <p className="mt-1.5 font-semibold">{l.title}</p>
                      {l.description && <p className="mt-0.5 text-xs" style={{ color: 'var(--a-muted)' }}>{l.description}</p>}
                      <div className="mt-1 flex flex-wrap items-center gap-3 text-xs" style={{ color: 'var(--a-muted)' }}>
                        <span>{l.durationMinutes ?? 45} min</span>
                        {l.videoUrl ? (
                          <a href={l.videoUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#c084fc] hover:underline">
                            <Video className="size-3.5" />{l.videoUrl} <ExternalLink className="size-3" />
                          </a>
                        ) : (
                          <span className="text-amber-300">No YouTube URL added</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleActive.mutate(l)}
                        className="a-btn-ghost px-2.5 py-1.5 text-xs"
                      >
                        {l.isPublished ? 'Disable' : 'Enable'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingClass(l)}
                        className="a-btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs"
                      >
                        <Pencil className="size-3.5" />Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => { if (window.confirm(`Delete "${l.title}"?`)) deleteMut.mutate(l.id); }}
                        className="a-btn-ghost px-2.5 py-1.5 text-xs text-red-400"
                        aria-label={`Delete ${l.title}`}
                      >
                        <Trash2 className="size-3.5" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : tests.length === 0 ? (
          <Notice title="No practice tests yet">Click “Add Practice Test” to create a 5-question MCQ quiz for this course.</Notice>
        ) : (
          <ul className="space-y-2.5">
            {tests.map((t: any) => (
              <li key={t.id} className="a-card-2 flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone="green">TEST</Badge>
                    <Badge tone={t.isPublished ? 'green' : 'grey'}>{t.isPublished ? 'Active' : 'Disabled'}</Badge>
                    <span className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{t.questions?.length ?? 0} questions · {t.durationMinutes} min</span>
                  </div>
                  <p className="mt-1.5 font-semibold">{t.title}</p>
                  {t.description && <p className="mt-0.5 text-xs" style={{ color: 'var(--a-muted)' }}>{t.description}</p>}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                  <Link to={`/admin/lessons/${t.id}/results`} className="a-btn-ghost px-2.5 py-1.5 text-xs">Results</Link>
                  <button type="button" onClick={() => toggleActive.mutate(t)} className="a-btn-ghost px-2.5 py-1.5 text-xs">
                    {t.isPublished ? 'Disable' : 'Enable'}
                  </button>
                  <button type="button" onClick={() => setEditingTest(t)} className="a-btn-ghost inline-flex items-center gap-1 px-2.5 py-1.5 text-xs">
                    <Pencil className="size-3.5" />Edit Test
                  </button>
                  <button
                    type="button"
                    onClick={() => { if (window.confirm(`Delete "${t.title}"?`)) deleteMut.mutate(t.id); }}
                    className="a-btn-ghost px-2.5 py-1.5 text-xs text-red-400"
                    aria-label={`Delete ${t.title}`}
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Loaded>
    </div>
  );
}

function ClassForm({
  courseId, initial, nextOrder, onCancel, onSaved,
}: {
  courseId: string; initial: any | null; nextOrder: number; onCancel: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [subject, setSubject] = useState(initial?.subject ?? '');
  const [order, setOrder] = useState<number>(initial?.order ?? nextOrder);
  const [kind, setKind] = useState<'recorded' | 'live'>(initial?.kind === 'live' ? 'live' : 'recorded');
  const [status, setStatus] = useState<'live' | 'scheduled' | 'completed'>(initial?.status ?? (kind === 'live' ? 'live' : 'completed'));
  const [videoUrl, setVideoUrl] = useState(initial?.videoUrl ?? '');
  const [durationMinutes, setDurationMinutes] = useState<number>(initial?.durationMinutes ?? 45);
  const [isPublished, setIsPublished] = useState<boolean>(initial?.isPublished ?? true);
  const [busy, setBusy] = useState(false);

  const linkCheck = isValidClassUrl(videoUrl);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!linkCheck.ok) {
      toast(linkCheck.note, 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        course: courseId,
        kind,
        title: title.trim(),
        description: description.trim(),
        subject: subject.trim(),
        chapter: initial?.chapter ?? '',
        teacher: initial?.teacher ?? 'Udvexa Faculty',
        order: Number(order) || 1,
        provider: 'youtube' as const,
        status: kind === 'live' ? status : 'completed',
        startsAt: kind === 'live'
          ? (initial?.startsAt || new Date().toISOString().slice(0, 16))
          : '',
        durationMinutes: Number(durationMinutes) || 45,
        videoUrl: videoUrl.trim(),
        recordingUrl: initial?.recordingUrl ?? '',
        isFree: initial?.isFree ?? false,
        isPublished,
      };
      const res = initial
        ? await send('put', `/admin/lessons/${initial.id}`, payload)
        : await send('post', '/admin/lessons', payload);
      toast(res.message);
      onSaved();
    } catch (err) {
      toast(messageOf(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="a-card space-y-4 border border-[#B84BE0]/35 p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-bold">{initial ? `Edit Class: ${initial.title}` : 'Add New YouTube Class'}</p>
        <button type="button" onClick={onCancel} className="text-xs hover:underline" style={{ color: 'var(--a-muted)' }}>Cancel</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="mb-1 block text-xs font-medium">Class Title</label>
          <input required className="a-input" placeholder="e.g. Class 1 – Introduction" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Subject</label>
          <input className="a-input" placeholder="e.g. Physics" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Class Type</label>
          <div className="grid grid-cols-2 gap-2">
            {([['live', 'LIVE Class', Radio], ['recorded', 'RECORDED', PlayCircle]] as const).map(([k, label, Icon]) => (
              <button
                key={k}
                type="button"
                onClick={() => { setKind(k); if (k === 'live') setStatus('live'); }}
                className="flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition-colors"
                style={kind === k ? { background: k === 'live' ? 'rgba(239,68,68,0.2)' : 'rgba(56,189,248,0.2)', borderColor: k === 'live' ? '#ef4444' : '#38bdf8', color: '#fff' } : { background: 'var(--a-card-2)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
              >
                <Icon className="size-3.5" />{label}
              </button>
            ))}
          </div>
        </div>

        {kind === 'live' ? (
          <div>
            <label className="mb-1 block text-xs font-medium">Live Status</label>
            <select className="a-input" value={status} onChange={(e) => setStatus(e.target.value as any)}>
              <option value="live">LIVE Now (Students can join immediately)</option>
              <option value="scheduled">Scheduled (Upcoming)</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        ) : (
          <div>
            <label className="mb-1 block text-xs font-medium">Duration (minutes)</label>
            <input type="number" min={1} max={600} className="a-input" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} />
          </div>
        )}
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium">YouTube Link (Live or Recorded URL)</label>
        <input
          required
          className="a-input"
          placeholder="https://www.youtube.com/watch?v=... or https://www.youtube.com/live/..."
          value={videoUrl}
          onChange={(e) => setVideoUrl(e.target.value)}
        />
        {videoUrl.trim() && (
          <p className={`mt-1 flex items-center gap-1.5 text-xs ${linkCheck.ok ? 'text-emerald-400' : 'text-red-400'}`}>
            {linkCheck.ok ? <CheckCircle2 className="size-3.5" /> : <XCircle className="size-3.5" />}
            {linkCheck.note}
          </p>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Description</label>
          <input className="a-input" placeholder="Short description for students" value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Display Order</label>
          <input type="number" min={0} className="a-input" value={order} onChange={(e) => setOrder(Number(e.target.value))} />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
          Active (visible to students)
        </label>
        <button type="submit" disabled={busy} className="a-btn-accent px-4 py-2 text-xs">
          {busy ? 'Saving…' : initial ? 'Update Class' : 'Save Class'}
        </button>
      </div>
    </form>
  );
}

function TestForm({
  courseId, initial, nextOrder, onCancel, onSaved,
}: {
  courseId: string; initial: any | null; nextOrder: number; onCancel: () => void; onSaved: () => void;
}) {
  const toast = useToast();
  const [title, setTitle] = useState(initial?.title ?? 'Class 11 Practice Test');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [durationMinutes, setDurationMinutes] = useState<number>(initial?.durationMinutes ?? 10);
  const [isPublished, setIsPublished] = useState<boolean>(initial?.isPublished ?? true);
  const [questions, setQuestions] = useState<EditableQuestion[]>(
    initial?.questions?.length
      ? initial.questions.map((q: any) => ({
          text: q.text ?? '',
          options: q.options?.length === 4 ? [...q.options] : [q.options?.[0] ?? '', q.options?.[1] ?? '', q.options?.[2] ?? '', q.options?.[3] ?? ''],
          answer: Number.isInteger(q.answer) ? q.answer : 0,
          explanation: q.explanation ?? '',
        }))
      : [{ text: '', options: ['', '', '', ''], answer: 0, explanation: '' }],
  );
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (questions.some((q) => !q.text.trim() || q.options.some((o) => !o.trim()))) {
      toast('Fill in every question and all four options.', 'error');
      return;
    }
    setBusy(true);
    try {
      const payload = {
        course: courseId,
        kind: 'test' as const,
        title: title.trim(),
        description: description.trim(),
        subject: initial?.subject ?? 'PCM Practice',
        startsAt: initial?.startsAt ?? new Date(Date.now() - 3_600_000).toISOString().slice(0, 16),
        durationMinutes: Number(durationMinutes) || 10,
        marksCorrect: initial?.marksCorrect ?? 4,
        marksWrong: initial?.marksWrong ?? 1,
        resultPublished: true,
        order: initial?.order ?? nextOrder,
        isPublished,
        questions: questions.map((q) => ({
          text: q.text.trim(),
          type: 'mcq' as const,
          options: q.options.map((o) => o.trim()),
          answer: q.answer,
          explanation: q.explanation.trim(),
        })),
      };
      const res = initial
        ? await send('put', `/admin/lessons/${initial.id}`, payload)
        : await send('post', '/admin/lessons', payload);
      toast(res.message);
      onSaved();
    } catch (err) {
      toast(messageOf(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="a-card space-y-4 border border-[#B84BE0]/35 p-4">
      <div className="flex items-center justify-between">
        <p className="inline-flex items-center gap-2 text-sm font-bold"><ClipboardList className="size-4 text-[#B84BE0]" />{initial ? `Edit Test: ${initial.title}` : 'Create Practice Test'}</p>
        <button type="button" onClick={onCancel} className="text-xs hover:underline" style={{ color: 'var(--a-muted)' }}>Cancel</button>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="sm:col-span-2">
          <label className="mb-1 block text-xs font-medium">Test Name</label>
          <input required className="a-input" value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium">Duration (minutes)</label>
          <input required type="number" min={1} max={300} className="a-input" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} />
        </div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium">Description</label>
        <input className="a-input" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>

      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>Questions ({questions.length})</p>
          <button
            type="button"
            onClick={() => setQuestions((q) => [...q, { text: '', options: ['', '', '', ''], answer: 0, explanation: '' }])}
            className="a-btn-ghost px-2.5 py-1 text-xs"
          >
            + Add Question
          </button>
        </div>

        {questions.map((q, qi) => (
          <div key={qi} className="a-card-2 space-y-2.5 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold">Question {qi + 1}</span>
              {questions.length > 1 && (
                <button type="button" onClick={() => setQuestions((prev) => prev.filter((_, idx) => idx !== qi))} className="text-xs text-red-400 hover:underline">
                  Remove
                </button>
              )}
            </div>
            <input
              required
              className="a-input text-xs"
              placeholder="Enter question text"
              value={q.text}
              onChange={(e) => setQuestions((prev) => prev.map((item, idx) => idx === qi ? { ...item, text: e.target.value } : item))}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {q.options.map((opt, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name={`correct-${qi}`}
                    checked={q.answer === oi}
                    onChange={() => setQuestions((prev) => prev.map((item, idx) => idx === qi ? { ...item, answer: oi } : item))}
                    className="size-4 accent-[#B84BE0]"
                    aria-label={`Mark option ${oi + 1} as correct for question ${qi + 1}`}
                  />
                  <input
                    required
                    className="a-input text-xs"
                    placeholder={`Option ${oi + 1}`}
                    value={opt}
                    onChange={(e) => setQuestions((prev) => prev.map((item, idx) => idx === qi ? {
                      ...item,
                      options: item.options.map((o, oIdx) => oIdx === oi ? e.target.value : o),
                    } : item))}
                  />
                </div>
              ))}
            </div>
            <input
              className="a-input text-xs"
              placeholder="Explanation (optional, shown after submission)"
              value={q.explanation}
              onChange={(e) => setQuestions((prev) => prev.map((item, idx) => idx === qi ? { ...item, explanation: e.target.value } : item))}
            />
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="flex cursor-pointer items-center gap-2 text-xs font-medium">
          <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />
          Active (visible to students)
        </label>
        <button type="submit" disabled={busy} className="a-btn-accent px-4 py-2 text-xs">
          {busy ? 'Saving…' : initial ? 'Save Test Changes' : 'Create Test'}
        </button>
      </div>
    </form>
  );
}
