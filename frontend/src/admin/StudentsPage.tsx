import { useCallback, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive, CheckCircle2, Download, Eye, KeyRound, Pencil, Plus, RotateCcw, Upload, XCircle,
} from 'lucide-react';
import { CURRENT_CLASSES, type Batch, type CourseWithCategory } from '@/shared';
import { API_URL, get, getPage, http, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { formatDate, rupees } from '@/utils/format';
import { AdminHeader, Badge, ConfirmDialog, FilterSelect, Pager, Panel, SearchBox } from './ui';

interface StudentRow {
  id: string;
  name: string;
  email: string;
  mobile: string;
  rollNumber?: string;
  currentClass: string;
  courses: { id: string; title: string }[];
  batches: { id: string; name: string }[];
  isActive: boolean;
  archivedAt?: string | null;
  paymentStatus?: string;
  createdAt: string;
}

export function StudentsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [courseFilter, setCourseFilter] = useState('');
  const [batchFilter, setBatchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [paymentFilter, setPaymentFilter] = useState('');
  const [archivedView, setArchivedView] = useState(false);
  const [sort, setSort] = useState<'createdAt' | 'name'>('createdAt');
  const [selected, setSelected] = useState<string[]>([]);

  const [editing, setEditing] = useState<StudentRow | 'new' | null>(null);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [resetTarget, setResetTarget] = useState<StudentRow | null>(null);
  const [deleting, setDeleting] = useState<StudentRow | null>(null);
  const [importing, setImporting] = useState(false);
  const [bulkCourse, setBulkCourse] = useState('');
  const [bulkBatch, setBulkBatch] = useState('');

  const params = {
    q: q || undefined,
    page,
    course: courseFilter || undefined,
    batch: batchFilter || undefined,
    isActive: statusFilter || undefined,
    paymentStatus: paymentFilter || undefined,
    archived: archivedView ? 'true' : undefined,
    sort,
    dir: sort === 'name' ? 'asc' : 'desc',
  };

  const query = useQuery({
    queryKey: ['admin', 'students', params],
    queryFn: () => getPage<StudentRow>('/admin/students', params),
    placeholderData: keepPreviousData,
  });
  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const batchesQuery = useQuery({ queryKey: ['admin', 'batches', 'options'], queryFn: () => getPage<Batch>('/admin/batches', { limit: 100 }) });

  const refresh = () => client.invalidateQueries({ queryKey: ['admin'] });
  const search = useCallback((v: string) => { setQ(v); setPage(1); }, []);

  const bulkMut = useMutation({
    mutationFn: (body: Record<string, unknown>) => send('post', '/admin/students/bulk', body),
    onSuccess: (r) => { refresh(); setSelected([]); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const archiveMut = useMutation({
    mutationFn: (s: StudentRow) => send('delete', `/admin/students/${s.id}`),
    onSuccess: (r) => { refresh(); toast(r.message); setDeleting(null); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const restoreMut = useMutation({
    mutationFn: (id: string) => send('post', `/admin/students/${id}/restore`),
    onSuccess: (r) => { refresh(); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const courses = coursesQuery.data?.items ?? [];
  const batches = batchesQuery.data?.items ?? [];

  const toggleSelect = (id: string) => setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const exportCsv = async () => {
    try {
      const res = await http.get(`${API_URL}/admin/students/export`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: 'udvexa-students.csv' });
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  return (
    <div className="space-y-5">
      <AdminHeader title="Students" subtitle="Manage student enrollments, batches, passwords, academic profiles, and CSV imports.">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs" onClick={exportCsv}>
            <Download className="size-4" aria-hidden />Export CSV
          </button>
          <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs" onClick={() => setImporting(true)}>
            <Upload className="size-4" aria-hidden />Import CSV
          </button>
          <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setEditing('new')}>
            <Plus className="size-4" aria-hidden />Add student
          </button>
        </div>
      </AdminHeader>

      {selected.length > 0 && (
        <div className="a-card flex flex-wrap items-center gap-2.5 p-3.5" style={{ borderColor: 'rgba(184, 75, 224, 0.45)' }}>
          <span className="text-xs font-semibold text-[#e879f9]">{selected.length} selected</span>
          <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => bulkMut.mutate({ ids: selected, action: 'activate' })}>Activate</button>
          <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => bulkMut.mutate({ ids: selected, action: 'deactivate' })}>Deactivate</button>
          <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => bulkMut.mutate({ ids: selected, action: 'archive' })}>Archive</button>
          <select aria-label="Assign course" value={bulkCourse} onChange={(e) => setBulkCourse(e.target.value)} className="a-input !min-h-8 !w-auto text-xs">
            <option value="">Course...</option>
            {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          {bulkCourse && <button type="button" className="a-btn-accent px-3 py-1.5 text-xs" onClick={() => bulkMut.mutate({ ids: selected, action: 'assign_course', courseId: bulkCourse })}>Assign Course</button>}
          <select aria-label="Assign batch" value={bulkBatch} onChange={(e) => setBulkBatch(e.target.value)} className="a-input !min-h-8 !w-auto text-xs">
            <option value="">Batch...</option>
            {batches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          {bulkBatch && <button type="button" className="a-btn-accent px-3 py-1.5 text-xs" onClick={() => bulkMut.mutate({ ids: selected, action: 'assign_batch', batchId: bulkBatch })}>Assign Batch</button>}
          <button type="button" className="ml-auto text-xs" style={{ color: 'var(--a-muted)' }} onClick={() => setSelected([])}>Clear</button>
        </div>
      )}

      <Panel>
        <div className="flex flex-wrap items-center gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={search} label="Search name, email, phone, roll no." />
          <FilterSelect
            filter={{ key: 'course', label: 'Course', options: courses.map((c) => ({ value: c.id, label: c.title })) }}
            value={courseFilter}
            onChange={(v) => { setCourseFilter(v); setPage(1); }}
          />
          <FilterSelect
            filter={{ key: 'batch', label: 'Batch', options: batches.map((b) => ({ value: b.id, label: b.name })) }}
            value={batchFilter}
            onChange={(v) => { setBatchFilter(v); setPage(1); }}
          />
          <FilterSelect
            filter={{ key: 'status', label: 'Status', options: [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }] }}
            value={statusFilter}
            onChange={(v) => { setStatusFilter(v); setPage(1); }}
          />
          <FilterSelect
            filter={{ key: 'payment', label: 'Payment', options: [{ value: 'paid', label: 'Paid' }, { value: 'pending', label: 'Pending' }, { value: 'none', label: 'Unpaid / None' }] }}
            value={paymentFilter}
            onChange={(v) => { setPaymentFilter(v); setPage(1); }}
          />
          <select aria-label="Sort students" value={sort} onChange={(e) => setSort(e.target.value as any)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="createdAt">Newest first</option>
            <option value="name">Name A–Z</option>
          </select>
          <button
            type="button"
            className={`rounded-xl border px-3 py-2 text-xs font-semibold ${archivedView ? 'border-[#B84BE0] bg-[#B84BE0]/15 text-[#e879f9]' : ''}`}
            style={!archivedView ? { borderColor: 'var(--a-border)', color: 'var(--a-muted)' } : undefined}
            onClick={() => { setArchivedView(!archivedView); setPage(1); }}
          >
            {archivedView ? 'Viewing Archived' : 'Show Archived'}
          </button>
        </div>

        <Loaded query={query} loading={<div className="space-y-3 p-5">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-11 bg-white/5" />)}</div>}>
          {({ items, meta }) => items.length === 0 ? (
            <div className="p-6"><Notice title="No students found">Try adjusting your filters or add a new student.</Notice></div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)', background: 'rgba(255,255,255,0.02)' }}>
                      <th className="w-10 px-4 py-3"><input type="checkbox" aria-label="Select all" checked={items.length > 0 && items.every((i) => selected.includes(i.id))} onChange={(e) => setSelected(e.target.checked ? items.map((i) => i.id) : [])} className="size-4 accent-[#B84BE0]" /></th>
                      <th className="px-4 py-3">Student</th>
                      <th className="px-4 py-3">Contact</th>
                      <th className="px-4 py-3">Courses & Batches</th>
                      <th className="px-4 py-3">Joined</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Payment</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {items.map((s) => (
                      <tr key={s.id} className="hover:bg-white/[0.03]">
                        <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${s.name}`} checked={selected.includes(s.id)} onChange={() => toggleSelect(s.id)} className="size-4 accent-[#B84BE0]" /></td>
                        <td className="px-4 py-3">
                          <button type="button" onClick={() => setProfileId(s.id)} className="text-left font-semibold hover:text-[#e879f9]">{s.name}</button>
                          <p className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{[s.rollNumber, s.currentClass].filter(Boolean).join(' · ') || 'No roll no.'}</p>
                        </td>
                        <td className="px-4 py-3">
                          <p>{s.email}</p>
                          <p className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{s.mobile}</p>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex flex-wrap gap-1">
                            {s.courses?.map((c) => <Badge key={c.id} tone="purple">{c.title}</Badge>)}
                            {s.batches?.map((b) => <Badge key={b.id} tone="blue">{b.name}</Badge>)}
                            {!s.courses?.length && !s.batches?.length && <span className="text-xs" style={{ color: 'var(--a-muted)' }}>Unassigned</span>}
                          </div>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-xs" style={{ color: 'var(--a-muted)' }}>{formatDate(s.createdAt)}</td>
                        <td className="px-4 py-3"><Badge tone={s.archivedAt ? 'red' : s.isActive ? 'green' : 'grey'}>{s.archivedAt ? 'Archived' : s.isActive ? 'Active' : 'Inactive'}</Badge></td>
                        <td className="px-4 py-3"><Badge tone={s.paymentStatus === 'paid' ? 'green' : s.paymentStatus === 'pending' ? 'amber' : 'grey'}>{s.paymentStatus || 'none'}</Badge></td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          <button type="button" title="View 360 profile" onClick={() => setProfileId(s.id)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Eye className="size-4" /></button>
                          <button type="button" title="Edit student" onClick={() => setEditing(s)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Pencil className="size-4" /></button>
                          <button type="button" title="Reset password" onClick={() => setResetTarget(s)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><KeyRound className="size-4" /></button>
                          {s.archivedAt ? (
                            <button type="button" title="Restore student" onClick={() => restoreMut.mutate(s.id)} className="inline-grid size-8 place-items-center rounded-lg text-emerald-400 hover:bg-white/10"><RotateCcw className="size-4" /></button>
                          ) : (
                            <button type="button" title="Archive or remove" onClick={() => setDeleting(s)} className="inline-grid size-8 place-items-center rounded-lg text-red-400 hover:bg-white/10"><Archive className="size-4" /></button>
                          )}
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

      {/* Add / Edit Student Modal */}
      <Modal wide open={Boolean(editing)} title={editing === 'new' ? 'Add Student' : `Edit ${editing ? editing.name : ''}`} onClose={() => setEditing(null)}>
        {editing && <StudentFormModal student={editing === 'new' ? null : editing} courses={courses} batches={batches} onDone={() => { refresh(); setEditing(null); }} />}
      </Modal>

      {/* 360 Student Profile Modal */}
      <Modal wide open={Boolean(profileId)} title="Student 360° Profile" onClose={() => setProfileId(null)}>
        {profileId && <StudentProfileModal studentId={profileId} />}
      </Modal>

      {/* Reset Password Modal */}
      <Modal open={Boolean(resetTarget)} title={`Reset Password: ${resetTarget?.name ?? ''}`} onClose={() => setResetTarget(null)}>
        {resetTarget && <ResetPassModal student={resetTarget} onDone={() => setResetTarget(null)} />}
      </Modal>

      {/* CSV Import Modal */}
      <Modal wide open={importing} title="Import Students (CSV)" onClose={() => setImporting(false)}>
        <CsvImportModal courses={courses} onDone={() => { refresh(); setImporting(false); }} />
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        title={`Archive or delete ${deleting?.name ?? ''}?`}
        text="If this student has tests, progress, or payment records, they will be safely archived so academic records are preserved. Otherwise the account will be removed."
        confirmLabel="Confirm"
        busy={archiveMut.isPending}
        onConfirm={() => deleting && archiveMut.mutate(deleting)}
        onClose={() => setDeleting(null)}
      />
    </div>
  );
}

function StudentFormModal({ student, courses, batches, onDone }: {
  student: StudentRow | null; courses: CourseWithCategory[]; batches: Batch[]; onDone: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState(student?.name ?? '');
  const [email, setEmail] = useState(student?.email ?? '');
  const [mobile, setMobile] = useState(student?.mobile ?? '');
  const [rollNumber, setRollNumber] = useState(student?.rollNumber ?? '');
  const [currentClass, setCurrentClass] = useState(student?.currentClass ?? '');
  const [password, setPassword] = useState('');
  const [courseIds, setCourseIds] = useState<string[]>(student?.courses?.map((c) => c.id) ?? []);
  const [batchIds, setBatchIds] = useState<string[]>(student?.batches?.map((b) => b.id) ?? []);
  const [isActive, setIsActive] = useState(student?.isActive ?? true);
  const [err, setErr] = useState('');
  const [saving, setSaving] = useState(false);

  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name, email, mobile, currentClass, rollNumber, courses: courseIds, batches: batchIds, isActive,
        ...(password ? { password } : {}),
      };
      const res = student
        ? await send('put', `/admin/students/${student.id}`, payload)
        : await send('post', '/admin/students', payload);
      toast(res.message);
      onDone();
    } catch (error) {
      setErr(messageOf(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      {err && <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-sm text-red-300">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs font-medium">Full Name</label><input required className="a-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Email</label><input required type="email" className="a-input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Mobile (10 digits)</label><input required className="a-input" value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Class</label><select className="a-input" value={currentClass} onChange={(e) => setCurrentClass(e.target.value)}><option value="">Not set</option>{CURRENT_CLASSES.map((c) => <option key={c} value={c}>{c}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Roll Number (optional)</label><input className="a-input" placeholder="Auto-generated if blank" value={rollNumber} onChange={(e) => setRollNumber(e.target.value)} /></div>
        {!student && <div><label className="mb-1 block text-xs font-medium">Initial Password (optional)</label><input type="password" className="a-input" placeholder="Auto-generated if blank" value={password} onChange={(e) => setPassword(e.target.value)} /></div>}
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium">Assigned Courses</p>
        <div className="a-card-2 grid max-h-40 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
          {courses.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={courseIds.includes(c.id)} onChange={() => toggle(courseIds, setCourseIds, c.id)} />
              <span>{c.title}</span>
            </label>
          ))}
        </div>
      </div>

      <div>
        <p className="mb-1.5 text-xs font-medium">Assigned Batches</p>
        <div className="a-card-2 grid max-h-36 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
          {batches.map((b) => (
            <label key={b.id} className="flex cursor-pointer items-center gap-2 text-xs">
              <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={batchIds.includes(b.id)} onChange={() => toggle(batchIds, setBatchIds, b.id)} />
              <span>{b.name} ({b.status})</span>
            </label>
          ))}
          {!batches.length && <span className="text-xs" style={{ color: 'var(--a-muted)' }}>No batches created yet.</span>}
        </div>
      </div>

      <label className="flex cursor-pointer items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
        Account is active
      </label>

      <div className="flex justify-end gap-3 border-t pt-4" style={{ borderColor: 'var(--a-border)' }}>
        <button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={saving}>{saving ? 'Saving...' : student ? 'Save Student' : 'Create Student'}</button>
      </div>
    </form>
  );
}

function StudentProfileModal({ studentId }: { studentId: string }) {
  const query = useQuery({ queryKey: ['admin', 'student-profile', studentId], queryFn: () => get<any>(`/admin/students/${studentId}/profile`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-64 bg-white/5" />}>
      {(data) => {
        const s = data.student;
        return (
          <div className="space-y-5 text-sm">
            <div className="a-card-2 grid gap-3 p-4 sm:grid-cols-3">
              <div><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Student</p><p className="font-semibold">{s.name}</p><p className="text-xs text-[#e879f9]">{s.rollNumber}</p></div>
              <div><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Contact</p><p>{s.email}</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{s.mobile}</p></div>
              <div><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Attendance & Progress</p><p>Attendance: {data.attendance.percent ?? '–'}%</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Lectures: {data.progress.completedLectures}/{data.progress.totalLectures}</p></div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="a-card-2 p-4">
                <p className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--a-muted)' }}>Test Performance ({data.tests.length})</p>
                {!data.tests.length ? <p className="text-xs" style={{ color: 'var(--a-muted)' }}>No tests taken yet.</p> : (
                  <ul className="space-y-2">{data.tests.slice(0, 6).map((t: any) => <li key={t.id} className="flex justify-between text-xs"><span>{t.title}</span><strong className="tabular-nums">{t.score}/{t.total} ({t.percent}%)</strong></li>)}</ul>
                )}
              </div>
              <div className="a-card-2 p-4">
                <p className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--a-muted)' }}>Payment History ({data.payments.length})</p>
                {!data.payments.length ? <p className="text-xs" style={{ color: 'var(--a-muted)' }}>No payments recorded.</p> : (
                  <ul className="space-y-2">{data.payments.slice(0, 6).map((p: any) => <li key={p.id} className="flex justify-between text-xs"><span>{p.course?.title} ({p.status})</span><strong className="tabular-nums">{rupees(p.amount)}</strong></li>)}</ul>
                )}
              </div>
            </div>

            {data.certificates?.length > 0 && (
              <div className="a-card-2 p-4">
                <p className="mb-2 text-xs font-semibold uppercase" style={{ color: 'var(--a-muted)' }}>Course Completion / Certificates</p>
                <ul className="space-y-1.5">{data.certificates.map((c: any) => <li key={c.course} className="flex items-center justify-between text-xs"><span>{c.course}</span><Badge tone={c.eligible ? 'green' : 'grey'}>{c.status}</Badge></li>)}</ul>
              </div>
            )}
          </div>
        );
      }}
    </Loaded>
  );
}

function ResetPassModal({ student, onDone }: { student: StudentRow; onDone: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await send('post', `/admin/students/${student.id}/reset-password`, { password });
      toast(r.message);
      onDone();
    } catch (error) {
      setErr(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      {err && <p className="text-xs text-red-400">{err}</p>}
      <div>
        <label className="mb-1 block text-xs font-medium">New Password</label>
        <input type="password" required className="a-input" placeholder="Min 8 chars, letter + number" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-4 py-2 text-sm" disabled={busy}>{busy ? 'Resetting...' : 'Reset Password'}</button></div>
    </form>
  );
}

function CsvImportModal({ courses, onDone }: { courses: CourseWithCategory[]; onDone: () => void }) {
  const toast = useToast();
  const [csv, setCsv] = useState('name,email,mobile,currentClass\nAarav Sharma,aarav@example.com,9876543211,Class 11');
  const [courseId, setCourseId] = useState('');
  const [result, setResult] = useState<{ imported: number; skipped: { row: number; email: string; reason: string }[] } | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const runImport = async () => {
    setErr('');
    const lines = csv.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length < 2) { setErr('Provide a header row and at least one student row.'); return; }
    const headers = lines[0].split(',').map((h) => h.trim().toLowerCase());
    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      const getCol = (k: string) => cols[headers.indexOf(k)] ?? '';
      return {
        name: getCol('name'),
        email: getCol('email'),
        mobile: getCol('mobile') || getCol('phone'),
        currentClass: getCol('currentclass') || getCol('class') || '',
        rollNumber: getCol('rollnumber') || '',
        ...(courseId ? { courseId } : {}),
      };
    });
    setBusy(true);
    try {
      const res = await send<any>('post', '/admin/students/import', { rows });
      setResult(res.data);
      toast(res.message);
      if (res.data.skipped.length === 0) onDone();
    } catch (e) {
      setErr(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-xs" style={{ color: 'var(--a-muted)' }}>Columns supported: <code>name,email,mobile,currentClass,rollNumber</code>. Duplicates and invalid rows are safely skipped and reported.</p>
      {err && <p className="text-xs text-red-400">{err}</p>}
      <div>
        <label className="mb-1 block text-xs font-medium">Auto-enroll imported students in course (optional)</label>
        <select className="a-input" value={courseId} onChange={(e) => setCourseId(e.target.value)}>
          <option value="">None</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
        </select>
      </div>
      <textarea rows={7} className="a-input font-mono text-xs" value={csv} onChange={(e) => setCsv(e.target.value)} />
      {result && (
        <div className="a-card-2 p-3 text-xs space-y-1">
          <p className="flex items-center gap-1.5 text-emerald-400"><CheckCircle2 className="size-4" />Imported: {result.imported}</p>
          {result.skipped.length > 0 && (
            <div className="text-amber-300">
              <p className="flex items-center gap-1.5"><XCircle className="size-4" />Skipped ({result.skipped.length}):</p>
              <ul className="mt-1 list-disc pl-5">{result.skipped.map((s) => <li key={s.row}>Row {s.row} ({s.email}): {s.reason}</li>)}</ul>
            </div>
          )}
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="a-btn-accent px-4 py-2 text-sm" disabled={busy} onClick={runImport}>{busy ? 'Importing...' : 'Import Students'}</button>
      </div>
    </div>
  );
}
