import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Eye, MessageSquare, Plus, RefreshCw, Trash2, UploadCloud, Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { DIFFICULTIES, QUESTION_TYPES, type CourseWithCategory } from '@/shared';
import { API_URL, get, getPage, http, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { fileSize } from '@/utils/format';
import { ResourcePage } from './ResourcePage';
import { resources } from './resources';
import { AdminHeader, Badge, Panel, SearchBox } from './ui';

const when = (d: string | null) => (d ? new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(d)) : '–');

/* =====================================================================
 * Live Classes Management (Schedule, Reschedule, Cancel, Start/End, Providers, Attendance, Chat Moderation)
 * ===================================================================== */
export function LiveClassesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [courseFilter, setCourseFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [attendanceLesson, setAttendanceLesson] = useState<any | null>(null);
  const [chatLesson, setChatLesson] = useState<any | null>(null);

  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const providersQuery = useQuery({ queryKey: ['admin', 'stream-providers'], queryFn: () => get<any[]>('/admin/lessons/providers') });
  const query = useQuery({
    queryKey: ['admin', 'live-classes', { course: courseFilter, status: statusFilter }],
    queryFn: () => getPage<any>('/admin/lessons', { kind: 'live', course: courseFilter || undefined, status: statusFilter || undefined, limit: 100 }),
  });

  const statusMut = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) => send('patch', `/admin/lessons/${id}/status`, { status }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-6">
      <AdminHeader title="Live Classes" subtitle="Schedule sessions with conflict detection, manage live status, track attendance, and moderate live chat." />

      {/* Streaming Providers Readiness */}
      {providersQuery.data && (
        <div className="a-card p-4">
          <p className="mb-2.5 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>Streaming Provider Integrations</p>
          <div className="flex flex-wrap gap-2">
            {providersQuery.data.map((p) => (
              <span key={p.provider} title={p.note} className="a-card-2 inline-flex items-center gap-2 px-3 py-1.5 text-xs">
                <span className={`size-2 rounded-full ${p.configured ? 'bg-emerald-400' : 'bg-amber-400'}`} />
                <span className="font-medium">{p.label}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Quick Live Lifecycle + Attendance + Chat */}
      <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <select aria-label="Filter course" value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Course: all</option>
            {(coursesQuery.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Status: all</option>
            {['scheduled', 'live', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items }) => !items.length ? (
            <div className="p-6"><Notice title="No live classes scheduled">Use the Classes & Tests manager below to schedule a live class.</Notice></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3">Class</th>
                    <th className="px-5 py-3">Course</th>
                    <th className="px-5 py-3">When (IST)</th>
                    <th className="px-5 py-3">Provider</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Controls</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((l: any) => (
                    <tr key={l.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3">
                        <p className="font-semibold">{l.title}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{[l.subject, l.teacher].filter(Boolean).join(' · ') || 'No teacher assigned'}</p>
                      </td>
                      <td className="px-5 py-3 text-xs">{l.course?.title ?? '–'}</td>
                      <td className="px-5 py-3 whitespace-nowrap text-xs tabular-nums">{when(l.startsAt)} ({l.durationMinutes}m)</td>
                      <td className="px-5 py-3 text-xs uppercase">{l.provider ?? 'youtube'}</td>
                      <td className="px-5 py-3">
                        <Badge tone={l.status === 'live' ? 'red' : l.status === 'completed' ? 'green' : l.status === 'cancelled' ? 'grey' : 'purple'}>
                          {l.status ?? 'scheduled'}
                        </Badge>
                      </td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                        {l.status !== 'live' && l.status !== 'cancelled' && (
                          <button type="button" className="a-btn-accent px-2.5 py-1 text-xs" onClick={() => statusMut.mutate({ id: l.id, status: 'live' })}>Start Live</button>
                        )}
                        {l.status === 'live' && (
                          <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs" onClick={() => statusMut.mutate({ id: l.id, status: 'completed' })}>End Class</button>
                        )}
                        {l.status === 'scheduled' && (
                          <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs text-red-400" onClick={() => statusMut.mutate({ id: l.id, status: 'cancelled' })}>Cancel</button>
                        )}
                        <button type="button" title="Attendance" onClick={() => setAttendanceLesson(l)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Users className="size-4" /></button>
                        <button type="button" title="Live chat moderation" onClick={() => setChatLesson(l)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><MessageSquare className="size-4" /></button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>

      {/* Full Create/Edit Class Builder */}
      <ResourcePage
        path="lessons"
        resource={{
          ...resources.lessons,
          title: 'Schedule & Edit Classes',
          filters: [
            { key: 'course', label: 'Course', options: (coursesQuery.data?.items ?? []).map((c) => ({ value: c.id, label: c.title })) },
            ...(resources.lessons.filters ?? []),
          ],
        }}
      />

      <Modal wide open={Boolean(attendanceLesson)} title={`Attendance: ${attendanceLesson?.title ?? ''}`} onClose={() => setAttendanceLesson(null)}>
        {attendanceLesson && <AttendanceModal lessonId={attendanceLesson.id} />}
      </Modal>

      <Modal wide open={Boolean(chatLesson)} title={`Live Chat Moderation: ${chatLesson?.title ?? ''}`} onClose={() => setChatLesson(null)}>
        {chatLesson && <ChatModerationModal lessonId={chatLesson.id} />}
      </Modal>
    </div>
  );
}

function AttendanceModal({ lessonId }: { lessonId: string }) {
  const query = useQuery({ queryKey: ['admin', 'lesson-attendance', lessonId], queryFn: () => get<any[]>(`/admin/lessons/${lessonId}/attendance`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-44 bg-white/5" />}>
      {(rows) => !rows.length ? <Notice title="No enrolled students in this course" /> : (
        <div className="max-h-80 overflow-y-auto">
          <table className="w-full text-left text-xs">
            <thead><tr className="border-b" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}><th className="py-2">Student</th><th className="py-2">Roll No.</th><th className="py-2">Status</th></tr></thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
              {rows.map((r) => (
                <tr key={r.studentId}>
                  <td className="py-2 font-medium">{r.name}</td>
                  <td className="py-2 tabular-nums">{r.rollNumber}</td>
                  <td className="py-2"><Badge tone={r.attended ? 'green' : 'grey'}>{r.attended ? 'Attended' : 'Absent'}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Loaded>
  );
}

function ChatModerationModal({ lessonId }: { lessonId: string }) {
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: ['admin', 'lesson-chat', lessonId], queryFn: () => get<any>(`/admin/lessons/${lessonId}/chat`) });

  const settingsMut = useMutation({
    mutationFn: (body: { chatEnabled?: boolean; slowModeSeconds?: number }) => send('patch', `/admin/lessons/${lessonId}/chat/settings`, body),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'lesson-chat', lessonId] }); toast(r.message); },
  });
  const delMsg = useMutation({
    mutationFn: (msgId: string) => send('delete', `/admin/lessons/${lessonId}/chat/${msgId}`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'lesson-chat', lessonId] }); toast(r.message); },
  });
  const modUser = useMutation({
    mutationFn: (body: { userId: string; action: 'mute' | 'ban' }) => send('post', `/admin/lessons/${lessonId}/chat/moderate-user`, body),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'lesson-chat', lessonId] }); toast(r.message); },
  });

  return (
    <Loaded query={query} loading={<Skeleton className="h-44 bg-white/5" />}>
      {({ settings, messages }) => (
        <div className="space-y-4">
          <div className="a-card-2 flex flex-wrap items-center justify-between gap-3 p-3.5 text-xs">
            <label className="flex cursor-pointer items-center gap-2 font-semibold">
              <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={settings.chatEnabled} onChange={(e) => settingsMut.mutate({ chatEnabled: e.target.checked })} />
              Live Chat Enabled
            </label>
            <div className="flex items-center gap-2">
              <span>Slow mode (sec):</span>
              <select className="a-input !min-h-8 !w-auto text-xs" value={settings.slowModeSeconds} onChange={(e) => settingsMut.mutate({ slowModeSeconds: Number(e.target.value) })}>
                {[0, 5, 15, 30, 60].map((s) => <option key={s} value={s}>{s === 0 ? 'Off' : `${s}s`}</option>)}
              </select>
            </div>
          </div>
          {!messages.length ? <Notice title="No chat messages in this session" /> : (
            <ul className="max-h-72 space-y-2 overflow-y-auto">
              {messages.map((m: any) => (
                <li key={m.id} className={`a-card-2 flex items-center justify-between gap-3 p-3 text-xs ${m.isDeleted ? 'opacity-45' : ''}`}>
                  <div className="min-w-0">
                    <p className="font-semibold">{m.userName} {m.reportedBy?.length > 0 && <Badge tone="red">Reported ({m.reportedBy.length})</Badge>}</p>
                    <p style={{ color: 'var(--a-muted)' }}>{m.isDeleted ? '[Deleted by moderator]' : m.message}</p>
                  </div>
                  {!m.isDeleted && (
                    <div className="flex shrink-0 gap-1">
                      <button type="button" className="a-btn-ghost px-2 py-1" onClick={() => modUser.mutate({ userId: m.user, action: 'mute' })}>Mute</button>
                      <button type="button" className="a-btn-ghost px-2 py-1 text-amber-300" onClick={() => modUser.mutate({ userId: m.user, action: 'ban' })}>Ban</button>
                      <button type="button" className="a-btn-ghost px-2 py-1 text-red-400" onClick={() => delMsg.mutate(m.id)}>Delete</button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Loaded>
  );
}

/* =====================================================================
 * Recorded Lectures & Multipart Resumable Video Uploader
 * ===================================================================== */
export function LecturesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [courseFilter, setCourseFilter] = useState('');
  const [uploaderOpen, setUploaderOpen] = useState(false);

  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const query = useQuery({
    queryKey: ['admin', 'recorded-lectures', courseFilter],
    queryFn: () => getPage<any>('/admin/lessons', { kind: 'recorded', course: courseFilter || undefined, limit: 100 }),
  });

  const togglePublish = useMutation({
    mutationFn: (l: any) => send('put', `/admin/lessons/${l.id}`, { ...l, course: l.course?.id ?? l.course, isPublished: !l.isPublished }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-6">
      <AdminHeader title="Recorded Lectures & Video Manager" subtitle="Upload videos with resumable chunks, attach notes/PDFs, reorder sequences, and control publishing.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setUploaderOpen(true)}>
          <UploadCloud className="size-4" />Upload Video Lecture
        </button>
      </AdminHeader>

      <Panel>
        <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <select aria-label="Filter course" value={courseFilter} onChange={(e) => setCourseFilter(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Course: all</option>
            {(coursesQuery.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
        </div>
        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items }) => !items.length ? (
            <div className="p-6"><Notice title="No recorded lectures yet">Upload a video lecture or add a lecture URL.</Notice></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3">#</th>
                    <th className="px-5 py-3">Lecture</th>
                    <th className="px-5 py-3">Course</th>
                    <th className="px-5 py-3">Duration / Views</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((l: any) => (
                    <tr key={l.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3 tabular-nums text-xs">{l.order}</td>
                      <td className="px-5 py-3">
                        <p className="font-semibold">{l.title}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{[l.subject, l.chapter, l.topic].filter(Boolean).join(' › ') || 'General'}</p>
                      </td>
                      <td className="px-5 py-3 text-xs">{l.course?.title ?? '–'}</td>
                      <td className="px-5 py-3 text-xs tabular-nums">{l.durationMinutes} min · {l.viewsCount ?? 0} views</td>
                      <td className="px-5 py-3"><Badge tone={l.isPublished ? 'green' : 'grey'}>{l.isPublished ? 'Published' : 'Hidden'}</Badge></td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                        <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs" onClick={() => togglePublish.mutate(l)}>
                          {l.isPublished ? 'Unpublish' : 'Publish'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>

      <Modal wide open={uploaderOpen} title="Upload & Publish Recorded Lecture" onClose={() => setUploaderOpen(false)}>
        <VideoLectureUploaderModal
          courses={coursesQuery.data?.items ?? []}
          onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setUploaderOpen(false); }}
        />
      </Modal>
    </div>
  );
}

function VideoLectureUploaderModal({ courses, onDone }: { courses: CourseWithCategory[]; onDone: () => void }) {
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  const [course, setCourse] = useState(courses[0]?.id ?? '');
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [teacher, setTeacher] = useState('');
  const [durationMinutes, setDurationMinutes] = useState(45);
  const [order, setOrder] = useState(1);
  const [description, setDescription] = useState('');
  const [isFree, setIsFree] = useState(false);
  const [isPublished, setIsPublished] = useState(true);

  const [file, setFile] = useState<File | null>(null);
  const [uploadId, setUploadId] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'ready' | 'error' | 'cancelled'>('idle');
  const [err, setErr] = useState('');

  const CHUNK_SIZE = 2 * 1024 * 1024;

  const startUpload = async () => {
    if (!file) return;
    setErr('');
    setStatus('uploading');
    const totalChunks = Math.max(1, Math.ceil(file.size / CHUNK_SIZE));
    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      let uid = uploadId;
      let url = videoUrl;
      if (!uid) {
        const init = await http.post<any>('/admin/uploads/media/video/init', {
          fileName: file.name, mimeType: file.type, size: file.size, totalChunks,
        }, { signal: ctrl.signal });
        uid = init.data.data.uploadId;
        url = init.data.data.url;
        setUploadId(uid);
        setVideoUrl(url);
      }

      for (let i = 0; i < totalChunks; i++) {
        if (ctrl.signal.aborted) throw new Error('Cancelled');
        const slice = file.slice(i * CHUNK_SIZE, Math.min(file.size, (i + 1) * CHUNK_SIZE));
        await http.put(`/admin/uploads/media/video/${uid}/chunk?index=${i}`, slice, {
          headers: { 'Content-Type': 'application/octet-stream' },
          signal: ctrl.signal,
          timeout: 120_000,
        });
        setProgress(Math.round(((i + 1) / totalChunks) * 100));
      }

      setStatus('processing');
      await http.post(`/admin/uploads/media/video/${uid}/complete`);
      setStatus('ready');
      toast('Video uploaded and ready.');
    } catch (e: any) {
      if (e?.name === 'CanceledError' || e?.message === 'Cancelled') {
        setStatus('cancelled');
      } else {
        setStatus('error');
        setErr(messageOf(e));
      }
    }
  };

  const cancelUpload = async () => {
    abortRef.current?.abort();
    if (uploadId) await send('delete', `/admin/uploads/media/video/${uploadId}`).catch(() => {});
    setStatus('cancelled');
    setUploadId('');
    setVideoUrl('');
    setProgress(0);
  };

  const saveLecture = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl) { setErr('Upload a video or paste a valid https:// video URL first.'); return; }
    try {
      const r = await send('post', '/admin/lessons', {
        course, kind: 'recorded', title, subject, chapter, topic, teacher, description,
        durationMinutes: Number(durationMinutes), order: Number(order),
        videoUrl, provider: videoUrl.startsWith('/api/v1/media/') ? 'local_video' : 'youtube',
        isFree, isPublished,
      });
      toast(r.message);
      onDone();
    } catch (error) {
      setErr(messageOf(error));
    }
  };

  return (
    <form onSubmit={saveLecture} className="space-y-4">
      {err && <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs font-medium">Course</label><select required className="a-input" value={course} onChange={(e) => setCourse(e.target.value)}>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Lecture Title</label><input required className="a-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Subject</label><input className="a-input" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Chapter</label><input className="a-input" value={chapter} onChange={(e) => setChapter(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Topic</label><input className="a-input" value={topic} onChange={(e) => setTopic(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Teacher</label><input className="a-input" value={teacher} onChange={(e) => setTeacher(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Duration (minutes)</label><input type="number" min={1} className="a-input" value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} /></div>
        <div><label className="mb-1 block text-xs font-medium">Sequence Order</label><input type="number" min={0} className="a-input" value={order} onChange={(e) => setOrder(Number(e.target.value))} /></div>
      </div>

      <div>
        <label className="mb-1 block text-xs font-medium">Description</label>
        <textarea rows={2} className="a-input" placeholder="Short overview or key concepts covered..." value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>

      {/* Resumable Chunked Video Uploader */}
      <div className="a-card-2 space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-sm font-semibold">Video File (MP4 / WebM / MOV up to 500 MB)</p>
            <p className="text-xs" style={{ color: 'var(--a-muted)' }}>Multipart chunked upload with progress, cancel, retry, and enrollment-gated streaming.</p>
          </div>
          <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => fileRef.current?.click()}>Choose File</button>
          <input ref={fileRef} type="file" accept="video/mp4,video/webm,video/quicktime" hidden onChange={(e) => { setFile(e.target.files?.[0] ?? null); setStatus('idle'); setProgress(0); }} />
        </div>

        {file && (
          <div className="space-y-2 rounded-xl bg-black/25 p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="truncate font-medium">{file.name} ({fileSize(file.size)})</span>
              <Badge tone={status === 'ready' ? 'green' : status === 'error' ? 'red' : 'purple'}>{status}</Badge>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full transition-all" style={{ width: `${progress}%`, background: 'linear-gradient(90deg, #B84BE0, #8B5CF6)' }} />
            </div>
            <div className="flex flex-wrap gap-2">
              {(status === 'idle' || status === 'error' || status === 'cancelled') && (
                <button type="button" className="a-btn-accent px-3 py-1" onClick={startUpload}>{status === 'error' ? 'Retry Upload' : 'Start Upload'}</button>
              )}
              {(status === 'uploading' || status === 'processing') && (
                <button type="button" className="a-btn-ghost px-3 py-1 text-red-400" onClick={cancelUpload}>Cancel Upload</button>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="mb-1 block text-xs font-medium">Or paste external HTTPS video link (YouTube / Vimeo / Drive / MP4)</label>
          <input className="a-input text-xs" placeholder="https://..." value={videoUrl} onChange={(e) => setVideoUrl(e.target.value)} />
        </div>
      </div>

      <div className="flex flex-wrap gap-5 text-sm">
        <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={isPublished} onChange={(e) => setIsPublished(e.target.checked)} />Publish immediately</label>
        <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={isFree} onChange={(e) => setIsFree(e.target.checked)} />Free demo lecture</label>
      </div>

      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm">Save Lecture</button></div>
    </form>
  );
}

/* =====================================================================
 * Study Materials Management
 * ===================================================================== */
export function MaterialsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploadTarget, setUploadTarget] = useState<any | null>(null);
  const [editing, setEditing] = useState<any | 'new' | null>(null);

  const query = useQuery({ queryKey: ['admin', 'materials'], queryFn: () => getPage<any>('/admin/study-materials', { limit: 100 }) });
  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });

  const uploadFile = async (id: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    try {
      const r = await http.post<any>(`/admin/study-materials/${id}/file`, fd, { timeout: 120_000 });
      client.invalidateQueries({ queryKey: ['admin', 'materials'] });
      toast(r.data.message);
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  const delMut = useMutation({
    mutationFn: (id: string) => send('delete', `/admin/study-materials/${id}`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'materials'] }); toast(r.message); },
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Study Materials" subtitle="Upload PDFs, worksheets, assignments, and images organized by course, subject, and chapter.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setEditing('new')}>
          <Plus className="size-4" />Add Material
        </button>
      </AdminHeader>

      <input ref={fileRef} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" hidden onChange={(e) => {
        if (e.target.files?.[0] && uploadTarget) uploadFile(uploadTarget.id, e.target.files[0]);
        e.target.value = '';
      }} />

      <Panel>
        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items }) => !items.length ? (
            <div className="p-6"><Notice title="No study materials yet">Create a study material entry and attach its PDF or document.</Notice></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3">Material</th>
                    <th className="px-5 py-3">Category / Course</th>
                    <th className="px-5 py-3">File</th>
                    <th className="px-5 py-3">Downloads</th>
                    <th className="px-5 py-3">Status</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((m: any) => (
                    <tr key={m.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3">
                        <p className="font-semibold">{m.title}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{[m.subject, m.chapter, m.classLevel].filter(Boolean).join(' · ') || m.fileType}</p>
                      </td>
                      <td className="px-5 py-3 text-xs">{m.category}{m.course?.title ? ` · ${m.course.title}` : ''}</td>
                      <td className="px-5 py-3 text-xs">{m.file ? `${m.file.name} (${fileSize(m.file.size)})` : <Badge tone="amber">No file</Badge>}</td>
                      <td className="px-5 py-3 text-xs tabular-nums">{m.downloadCount ?? 0}</td>
                      <td className="px-5 py-3"><Badge tone={m.isPublished ? 'green' : 'grey'}>{m.isPublished ? 'Published' : 'Hidden'}</Badge></td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                        <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs" onClick={() => { setUploadTarget(m); fileRef.current?.click(); }}>
                          {m.file ? 'Replace File' : 'Upload File'}
                        </button>
                        {m.file && (
                          <a href={`${API_URL}/study-materials/${m.id}/file`} target="_blank" rel="noopener" className="a-btn-ghost inline-flex px-2.5 py-1 text-xs">Open</a>
                        )}
                        <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs text-red-400" onClick={() => delMut.mutate(m.id)}>Delete</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>

      <Modal wide open={Boolean(editing)} title="Add Study Material" onClose={() => setEditing(null)}>
        {editing && <MaterialCreateModal courses={coursesQuery.data?.items ?? []} onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'materials'] }); setEditing(null); }} />}
      </Modal>
    </div>
  );
}

function MaterialCreateModal({ courses, onDone }: { courses: CourseWithCategory[]; onDone: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('neet');
  const [course, setCourse] = useState('');
  const [subject, setSubject] = useState('');
  const [chapter, setChapter] = useState('');
  const [fileType, setFileType] = useState('pdf');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('post', '/admin/study-materials', { title, category, course, subject, chapter, fileType, description, isPublished: true });
      toast(r.message);
      onDone();
    } catch (err) {
      toast(messageOf(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs font-medium">Title</label><input required className="a-input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Category</label><select className="a-input" value={category} onChange={(e) => setCategory(e.target.value)}>{['jee-main', 'jee-advanced', 'neet', 'ncert-solutions', 'cbse', 'icse', 'olympiad'].map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Course (optional)</label><select className="a-input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">None</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Type</label><select className="a-input" value={fileType} onChange={(e) => setFileType(e.target.value)}>{['pdf', 'worksheet', 'assignment', 'practice', 'image', 'document'].map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Subject</label><input className="a-input" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Chapter</label><input className="a-input" value={chapter} onChange={(e) => setChapter(e.target.value)} /></div>
      </div>
      <div><label className="mb-1 block text-xs font-medium">Description</label><textarea rows={2} className="a-input" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Create Material'}</button></div>
    </form>
  );
}

/* =====================================================================
 * Tests & Exams + Question Bank
 * ===================================================================== */
export function TestsPage() {
  const [tab, setTab] = useState<'tests' | 'bank'>('tests');
  const [q, setQ] = useState('');
  const [addingQ, setAddingQ] = useState(false);
  const [importingQ, setImportingQ] = useState(false);
  const client = useQueryClient();
  const toast = useToast();

  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const bankQuery = useQuery({ queryKey: ['admin', 'question-bank', q], queryFn: () => getPage<any>('/admin/question-bank', { q: q || undefined, limit: 100 }), enabled: tab === 'bank' });

  const delQ = useMutation({
    mutationFn: (id: string) => send('delete', `/admin/question-bank/${id}`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'question-bank'] }); toast(r.message); },
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {([['tests', 'Tests & Exams'], ['bank', 'Question Bank']] as const).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className="rounded-xl border px-4 py-2 text-xs font-semibold"
            style={tab === k ? { background: 'linear-gradient(135deg, #B84BE0, #8B5CF6)', borderColor: 'transparent', color: '#fff' } : { background: 'var(--a-card)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'tests' && (
        <ResourcePage
          path="lessons"
          resource={{
            ...resources.lessons,
            title: 'Tests & Exams',
            defaults: { ...resources.lessons.defaults, kind: 'test', startsAt: new Date(Date.now() + 86_400_000).toISOString().slice(0, 16) },
            filters: [
              { key: 'course', label: 'Course', options: (coursesQuery.data?.items ?? []).map((c) => ({ value: c.id, label: c.title })) },
              ...(resources.lessons.filters ?? []),
            ],
          }}
        />
      )}

      {tab === 'bank' && (
        <>
          <AdminHeader title="Reusable Question Bank" subtitle="Store MCQs, multiple-correct, and numerical questions with difficulty and explanations.">
            <div className="flex gap-2">
              <button type="button" className="a-btn-ghost px-3.5 py-2 text-xs" onClick={() => setImportingQ(true)}>Bulk Import (JSON)</button>
              <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setAddingQ(true)}>
                <Plus className="size-4" />Add Question
              </button>
            </div>
          </AdminHeader>
          <Panel>
            <div className="border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
              <SearchBox value={q} onChange={setQ} label="Search question text, subject, chapter..." />
            </div>
            <Loaded query={bankQuery} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
              {({ items }) => !items.length ? (
                <div className="p-6"><Notice title="Question bank is empty">Add reusable questions or bulk import them in JSON format.</Notice></div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((item: any) => (
                    <div key={item.id} className="flex items-start justify-between gap-4 p-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone="purple">{item.type}</Badge>
                          <Badge tone={item.difficulty === 'hard' ? 'red' : item.difficulty === 'easy' ? 'green' : 'amber'}>{item.difficulty}</Badge>
                          <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{[item.subject, item.chapter].filter(Boolean).join(' · ')}</span>
                        </div>
                        <p className="mt-1.5 text-sm font-medium">{item.text}</p>
                        <p className="mt-1 text-xs" style={{ color: 'var(--a-muted)' }}>Marks: +{item.marks} / -{item.negativeMarks}</p>
                      </div>
                      <button type="button" onClick={() => delQ.mutate(item.id)} className="p-2 text-red-400 hover:bg-white/5 rounded-lg"><Trash2 className="size-4" /></button>
                    </div>
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
          <Modal wide open={addingQ} title="Add Question to Bank" onClose={() => setAddingQ(false)}>
            <AddQuestionModal onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'question-bank'] }); setAddingQ(false); }} />
          </Modal>
          <Modal wide open={importingQ} title="Bulk Import Questions (JSON)" onClose={() => setImportingQ(false)}>
            <BulkQuestionImportModal onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'question-bank'] }); setImportingQ(false); }} />
          </Modal>
        </>
      )}
    </div>
  );
}

function AddQuestionModal({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [subject, setSubject] = useState('Physics');
  const [chapter, setChapter] = useState('');
  const [type, setType] = useState<(typeof QUESTION_TYPES)[number]>('mcq');
  const [difficulty, setDifficulty] = useState<(typeof DIFFICULTIES)[number]>('medium');
  const [text, setText] = useState('');
  const [options, setOptions] = useState(['', '', '', '']);
  const [answer, setAnswer] = useState(0);
  const [numericalAnswer, setNumericalAnswer] = useState('');
  const [marks, setMarks] = useState(4);
  const [negativeMarks, setNegativeMarks] = useState(1);
  const [explanation, setExplanation] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await send('post', '/admin/question-bank', {
        subject, chapter, type, difficulty, text,
        options: type === 'numerical' ? [] : options.filter(Boolean),
        answer, correctAnswers: type === 'multiple' ? [answer] : [], numericalAnswer,
        marks: Number(marks), negativeMarks: Number(negativeMarks), explanation,
      });
      toast(r.message);
      onDone();
    } catch (err) {
      toast(messageOf(err), 'error');
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <div><label className="mb-1 block text-xs">Subject</label><input required className="a-input" value={subject} onChange={(e) => setSubject(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs">Chapter</label><input className="a-input" value={chapter} onChange={(e) => setChapter(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs">Type</label><select className="a-input" value={type} onChange={(e) => setType(e.target.value as any)}>{QUESTION_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
        <div><label className="mb-1 block text-xs">Difficulty</label><select className="a-input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as any)}>{DIFFICULTIES.map((d) => <option key={d} value={d}>{d}</option>)}</select></div>
      </div>
      <div><label className="mb-1 block text-xs">Question</label><textarea required rows={3} className="a-input" value={text} onChange={(e) => setText(e.target.value)} /></div>
      {type === 'numerical' ? (
        <div><label className="mb-1 block text-xs">Correct Numerical Answer</label><input required className="a-input" value={numericalAnswer} onChange={(e) => setNumericalAnswer(e.target.value)} /></div>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {options.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <input type="radio" name="q-ans" checked={answer === i} onChange={() => setAnswer(i)} className="size-4 accent-[#B84BE0]" />
              <input required className="a-input" placeholder={`Option ${i + 1}`} value={o} onChange={(e) => setOptions((prev) => prev.map((v, j) => j === i ? e.target.value : v))} />
            </div>
          ))}
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs">Marks</label><input type="number" min={0} className="a-input" value={marks} onChange={(e) => setMarks(Number(e.target.value))} /></div>
        <div><label className="mb-1 block text-xs">Negative Marks</label><input type="number" min={0} className="a-input" value={negativeMarks} onChange={(e) => setNegativeMarks(Number(e.target.value))} /></div>
      </div>
      <div><label className="mb-1 block text-xs">Explanation</label><textarea rows={2} className="a-input" value={explanation} onChange={(e) => setExplanation(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm">Save Question</button></div>
    </form>
  );
}

function BulkQuestionImportModal({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [jsonText, setJsonText] = useState(JSON.stringify([
    { subject: 'Physics', chapter: 'Kinematics', type: 'mcq', difficulty: 'medium', text: 'SI unit of acceleration?', options: ['m/s', 'm/s^2', 'N', 'J'], answer: 1, marks: 4, negativeMarks: 1, explanation: 'Rate of change of velocity.' },
  ], null, 2));

  const submit = async () => {
    try {
      const questions = JSON.parse(jsonText);
      const r = await send('post', '/admin/question-bank/import', { questions });
      toast(r.message);
      onDone();
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };
  return (
    <div className="space-y-4">
      <textarea rows={10} className="a-input font-mono text-xs" value={jsonText} onChange={(e) => setJsonText(e.target.value)} />
      <div className="flex justify-end"><button type="button" className="a-btn-accent px-5 py-2 text-sm" onClick={submit}>Import Questions</button></div>
    </div>
  );
}

/* =====================================================================
 * Results Management (Publish/Unpublish, Recalculate, View Reports)
 * ===================================================================== */
export function ResultsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const query = useQuery({ queryKey: ['admin', 'tests-for-results'], queryFn: () => getPage<any>('/admin/lessons', { kind: 'test', limit: 100 }) });

  const togglePub = useMutation({
    mutationFn: ({ id, resultPublished }: { id: string; resultPublished: boolean }) => send('patch', `/admin/lessons/${id}/publish-results`, { resultPublished }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const recalc = useMutation({
    mutationFn: (id: string) => send('post', `/admin/lessons/${id}/recalculate`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Results & Performance" subtitle="Publish/hide results to the Student Dashboard, recalculate scores, and export reports." />
      <Panel>
        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items }) => !items.length ? (
            <div className="p-6"><Notice title="No tests created yet">Create tests in Tests & Exams to manage results here.</Notice></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3">Test</th>
                    <th className="px-5 py-3">Course</th>
                    <th className="px-5 py-3">Questions</th>
                    <th className="px-5 py-3">Result Visibility</th>
                    <th className="px-5 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((t: any) => (
                    <tr key={t.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3"><p className="font-semibold">{t.title}</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{when(t.startsAt)}</p></td>
                      <td className="px-5 py-3 text-xs">{t.course?.title ?? '–'}</td>
                      <td className="px-5 py-3 text-xs tabular-nums">{t.questions?.length ?? 0} Qs</td>
                      <td className="px-5 py-3"><Badge tone={t.resultPublished !== false ? 'green' : 'amber'}>{t.resultPublished !== false ? 'Published' : 'Hidden'}</Badge></td>
                      <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => togglePub.mutate({ id: t.id, resultPublished: t.resultPublished === false })}>
                          {t.resultPublished !== false ? 'Hide from Students' : 'Publish Results'}
                        </button>
                        <button type="button" className="a-btn-ghost inline-flex items-center gap-1 px-3 py-1.5 text-xs" onClick={() => recalc.mutate(t.id)}>
                          <RefreshCw className="size-3.5" />Recalculate
                        </button>
                        <Link to={`/admin/lessons/${t.id}/results`} className="a-btn-accent inline-flex items-center gap-1 px-3 py-1.5 text-xs">
                          <Eye className="size-3.5" />Report
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>
    </div>
  );
}
