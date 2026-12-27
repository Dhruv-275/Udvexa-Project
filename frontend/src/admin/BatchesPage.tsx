import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Pencil, Plus, Trash2 } from 'lucide-react';
import { BATCH_STATUSES, type CourseWithCategory } from '@/shared';
import { get, getPage, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { AdminHeader, Badge, ConfirmDialog, Pager, Panel, SearchBox } from './ui';

export function BatchesPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<any | 'new' | null>(null);
  const [perfId, setPerfId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<any | null>(null);

  const query = useQuery({
    queryKey: ['admin', 'batches', { q, page, status }],
    queryFn: () => getPage<any>('/admin/batches', { q: q || undefined, page, status: status || undefined }),
  });
  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const teachersQuery = useQuery({ queryKey: ['admin', 'teachers'], queryFn: () => get<any[]>('/admin/teachers') });
  const studentsQuery = useQuery({ queryKey: ['admin', 'students', 'options'], queryFn: () => getPage<any>('/admin/students', { limit: 100 }) });

  const remove = useMutation({
    mutationFn: (id: string) => send('delete', `/admin/batches/${id}`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); setDeleting(null); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Batches" subtitle="Manage cohorts, schedules, capacity limits, teachers, and student assignments.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setEditing('new')}>
          <Plus className="size-4" aria-hidden />Create Batch
        </button>
      </AdminHeader>

      <Panel>
        <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search batch name or session" />
          <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Status: all</option>
            {BATCH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items, meta }) => items.length === 0 ? (
            <div className="p-6"><Notice title="No batches yet">Create a batch to organize students, teachers, and weekly schedules.</Notice></div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                      <th className="px-5 py-3.5">Batch</th>
                      <th className="px-5 py-3.5">Course</th>
                      <th className="px-5 py-3.5">Session & Dates</th>
                      <th className="px-5 py-3.5">Capacity</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {items.map((b: any) => (
                      <tr key={b.id} className="hover:bg-white/[0.03]">
                        <td className="px-5 py-3.5 font-semibold">{b.name}</td>
                        <td className="px-5 py-3.5">{b.course?.title ?? '–'}</td>
                        <td className="px-5 py-3.5 text-xs" style={{ color: 'var(--a-muted)' }}>{b.academicSession} · {b.startDate}{b.endDate ? ` → ${b.endDate}` : ''}</td>
                        <td className="px-5 py-3.5 tabular-nums">{b.students?.length ?? 0} / {b.capacity}</td>
                        <td className="px-5 py-3.5"><Badge tone={b.status === 'active' ? 'green' : b.status === 'upcoming' ? 'purple' : 'grey'}>{b.status}</Badge></td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          <button type="button" title="Performance" onClick={() => setPerfId(b.id)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><BarChart3 className="size-4" /></button>
                          <button type="button" title="Edit batch" onClick={() => setEditing(b)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Pencil className="size-4" /></button>
                          <button type="button" title="Delete batch" onClick={() => setDeleting(b)} className="inline-grid size-8 place-items-center rounded-lg text-red-400 hover:bg-white/10"><Trash2 className="size-4" /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pager meta={meta} onPage={setPage} />
            </>
          )}
        </Loaded>
      </Panel>

      <Modal wide open={Boolean(editing)} title={editing === 'new' ? 'Create Batch' : `Edit Batch: ${editing?.name ?? ''}`} onClose={() => setEditing(null)}>
        {editing && (
          <BatchFormModal
            batch={editing === 'new' ? null : editing}
            courses={coursesQuery.data?.items ?? []}
            teachers={teachersQuery.data ?? []}
            students={studentsQuery.data?.items ?? []}
            onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setEditing(null); }}
          />
        )}
      </Modal>

      <Modal open={Boolean(perfId)} title="Batch Performance" onClose={() => setPerfId(null)}>
        {perfId && <BatchPerfModal id={perfId} />}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Delete batch "${deleting?.name ?? ''}"?`}
        text="Students and courses themselves are not deleted, only the batch grouping."
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => deleting && remove.mutate(deleting.id)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function BatchFormModal({ batch, courses, teachers, students, onDone }: {
  batch: any | null; courses: CourseWithCategory[]; teachers: any[]; students: any[]; onDone: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(batch?.name ?? '');
  const [course, setCourse] = useState(batch?.course?.id ?? batch?.course?._id ?? batch?.course ?? '');
  const [academicSession, setAcademicSession] = useState(batch?.academicSession ?? '2026-27');
  const [startDate, setStartDate] = useState(batch?.startDate ?? new Date().toISOString().slice(0, 10));
  const [endDate, setEndDate] = useState(batch?.endDate ?? '');
  const [capacity, setCapacity] = useState(batch?.capacity ?? 100);
  const [status, setStatus] = useState(batch?.status ?? 'active');
  const [teacherIds, setTeacherIds] = useState<string[]>((batch?.teachers ?? []).map((t: any) => t.id ?? t._id ?? t));
  const [studentIds, setStudentIds] = useState<string[]>((batch?.students ?? []).map((s: any) => s.id ?? s._id ?? s));
  const [schedule, setSchedule] = useState<{ day: string; startTime: string; endTime: string; subject: string; teacher: string }[]>(batch?.schedule ?? []);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const payload = { name, course, academicSession, startDate, endDate, capacity: Number(capacity), status, teachers: teacherIds, students: studentIds, schedule, notes: '' };
      const res = batch ? await send('put', `/admin/batches/${batch.id}`, payload) : await send('post', '/admin/batches', payload);
      toast(res.message);
      onDone();
    } catch (error) {
      setErr(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {err && <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs font-medium">Batch Name</label><input required className="a-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Course</label><select required className="a-input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">Choose course</option>{courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Academic Session</label><input required className="a-input" value={academicSession} onChange={(e) => setAcademicSession(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Capacity</label><input type="number" min={1} className="a-input" value={capacity} onChange={(e) => setCapacity(Number(e.target.value))} /></div>
        <div><label className="mb-1 block text-xs font-medium">Start Date</label><input type="date" required className="a-input" value={startDate} onChange={(e) => setStartDate(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">End Date</label><input type="date" className="a-input" value={endDate} onChange={(e) => setEndDate(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Status</label><select className="a-input" value={status} onChange={(e) => setStatus(e.target.value)}>{BATCH_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-medium">Teachers ({teacherIds.length})</p>
          <div className="a-card-2 max-h-36 space-y-1.5 overflow-y-auto p-3">
            {teachers.map((t) => (
              <label key={t.id} className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={teacherIds.includes(t.id)} onChange={() => toggle(teacherIds, setTeacherIds, t.id)} />
                <span>{t.name}</span>
              </label>
            ))}
            {!teachers.length && <span className="text-xs" style={{ color: 'var(--a-muted)' }}>No teachers created yet.</span>}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium">Students ({studentIds.length}/{capacity})</p>
          <div className="a-card-2 max-h-36 space-y-1.5 overflow-y-auto p-3">
            {students.map((s) => (
              <label key={s.id} className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={studentIds.includes(s.id)} onChange={() => toggle(studentIds, setStudentIds, s.id)} />
                <span>{s.name} ({s.rollNumber || s.email})</span>
              </label>
            ))}
          </div>
        </div>
      </div>

      <div className="a-card-2 p-3 space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold">Weekly Schedule Slots</p>
          <button type="button" className="text-xs font-semibold text-[#c4b5fd]" onClick={() => setSchedule((s) => [...s, { day: 'Mon / Wed / Fri', startTime: '16:00', endTime: '17:30', subject: '', teacher: '' }])}>+ Add Slot</button>
        </div>
        {schedule.map((slot, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <input className="a-input !min-h-8 text-xs" placeholder="Days" value={slot.day} onChange={(e) => setSchedule((s) => s.map((x, idx) => idx === i ? { ...x, day: e.target.value } : x))} />
            <input className="a-input !min-h-8 text-xs" placeholder="Start" value={slot.startTime} onChange={(e) => setSchedule((s) => s.map((x, idx) => idx === i ? { ...x, startTime: e.target.value } : x))} />
            <input className="a-input !min-h-8 text-xs" placeholder="End" value={slot.endTime} onChange={(e) => setSchedule((s) => s.map((x, idx) => idx === i ? { ...x, endTime: e.target.value } : x))} />
            <input className="a-input !min-h-8 text-xs" placeholder="Subject" value={slot.subject} onChange={(e) => setSchedule((s) => s.map((x, idx) => idx === i ? { ...x, subject: e.target.value } : x))} />
            <button type="button" className="text-xs text-red-400 text-left sm:text-right" onClick={() => setSchedule((s) => s.filter((_, idx) => idx !== i))}>Remove</button>
          </div>
        ))}
      </div>

      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : batch ? 'Save Batch' : 'Create Batch'}</button></div>
    </form>
  );
}

function BatchPerfModal({ id }: { id: string }) {
  const query = useQuery({ queryKey: ['admin', 'batch-perf', id], queryFn: () => get<any>(`/admin/batches/${id}/performance`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-32 bg-white/5" />}>
      {(p) => (
        <div className="grid grid-cols-2 gap-3">
          <div className="a-card-2 p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Enrollment</p><p className="mt-1 text-2xl font-bold">{p.studentsCount}/{p.capacity}</p></div>
          <div className="a-card-2 p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Tests Submitted</p><p className="mt-1 text-2xl font-bold">{p.testsSubmitted}</p></div>
          <div className="a-card-2 p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Average Score</p><p className="mt-1 text-2xl font-bold">{p.averageScorePercent === null ? '–' : `${p.averageScorePercent}%`}</p></div>
          <div className="a-card-2 p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Live Attendance</p><p className="mt-1 text-2xl font-bold">{p.attendancePercent === null ? '–' : `${p.attendancePercent}%`}</p></div>
        </div>
      )}
    </Loaded>
  );
}
