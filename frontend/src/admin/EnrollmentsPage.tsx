import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Plus, RefreshCw, ShieldAlert } from 'lucide-react';
import { ENROLLMENT_SOURCES, ENROLLMENT_STATUSES, type CourseWithCategory } from '@/shared';
import { getPage, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { formatDate } from '@/utils/format';
import { AdminHeader, Badge, ConfirmDialog, Pager, Panel, SearchBox } from './ui';

export function EnrollmentsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<any | null>(null);
  const [migrationPreview, setMigrationPreview] = useState<{ created: number; updated: number; totalLegacyPairs: number; applied?: boolean } | null>(null);

  const [studentId, setStudentId] = useState('');
  const [courseId, setCourseId] = useState('');
  const [batchId, setBatchId] = useState('');
  const [notes, setNotes] = useState('');

  const query = useQuery({
    queryKey: ['admin', 'enrollments', { q, page, status, source }],
    queryFn: () => getPage<any>('/admin/enrollments', {
      q: q || undefined, page, status: status || undefined, source: source || undefined,
    }),
  });
  const studentsQuery = useQuery({ queryKey: ['admin', 'students', 'options'], queryFn: () => getPage<any>('/admin/students', { limit: 100 }) });
  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const batchesQuery = useQuery({ queryKey: ['admin', 'batches', 'options'], queryFn: () => getPage<any>('/admin/batches', { limit: 100 }) });

  const create = useMutation({
    mutationFn: () => send('post', '/admin/enrollments', {
      student: studentId,
      course: courseId,
      batch: batchId || undefined,
      source: 'admin',
      notes: notes || undefined,
    }),
    onSuccess: (r) => {
      client.invalidateQueries({ queryKey: ['admin'] });
      toast(r.message);
      setCreating(false);
      setStudentId(''); setCourseId(''); setBatchId(''); setNotes('');
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => send('patch', `/admin/enrollments/${id}/revoke`, { reason: 'Revoked by administrator' }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); setRevoking(null); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const restore = useMutation({
    mutationFn: (id: string) => send('patch', `/admin/enrollments/${id}`, { status: 'active' }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const migrate = useMutation({
    mutationFn: (dryRun: boolean) => send<{ created: number; updated: number; totalLegacyPairs: number }>('post', '/admin/enrollments/migrate', { dryRun }),
    onSuccess: (r, dryRun) => {
      setMigrationPreview({ ...r.data, applied: !dryRun });
      if (!dryRun) {
        client.invalidateQueries({ queryKey: ['admin'] });
        toast(r.message);
      }
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const batches = (batchesQuery.data?.items ?? []).filter((b: any) => !courseId || String(b.course?.id ?? b.course?._id ?? b.course) === courseId);

  return (
    <div className="space-y-5">
      <AdminHeader title="Enrollments" subtitle="Control active, revoked, and batch-linked student course access.">
        <button type="button" onClick={() => migrate.mutate(true)} disabled={migrate.isPending} className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-sm">
          <RefreshCw className="size-4" aria-hidden />Sync Legacy Enrollments
        </button>
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden />Enroll Student
        </button>
      </AdminHeader>

      {migrationPreview && (
        <Panel>
          <div className="flex flex-wrap items-center justify-between gap-4 p-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-[#B84BE0]" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold">
                  {migrationPreview.applied ? 'Legacy enrollment sync applied' : 'Legacy enrollment dry-run preview'}
                </p>
                <p style={{ color: 'var(--a-muted)' }}>
                  Found {migrationPreview.totalLegacyPairs} legacy course/batch links — {migrationPreview.created} new records, {migrationPreview.updated} updated.
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              {!migrationPreview.applied && (migrationPreview.created > 0 || migrationPreview.updated > 0) && (
                <button type="button" onClick={() => migrate.mutate(false)} disabled={migrate.isPending} className="a-btn-accent px-3 py-1.5 text-xs">
                  Apply Sync Now
                </button>
              )}
              <button type="button" onClick={() => setMigrationPreview(null)} className="a-btn-ghost px-3 py-1.5 text-xs">Dismiss</button>
            </div>
          </div>
        </Panel>
      )}

      <Panel>
        <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search student name, email, or roll number" />
          <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Status: all</option>
            {ENROLLMENT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <select aria-label="Filter source" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Source: all</option>
            {ENROLLMENT_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>

        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items, meta }) => items.length === 0 ? (
            <div className="p-6"><Notice title="No enrollments match">Enroll a student into a course or run the legacy sync preview above.</Notice></div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                      <th className="px-5 py-3.5">Student</th>
                      <th className="px-5 py-3.5">Course</th>
                      <th className="px-5 py-3.5">Batch</th>
                      <th className="px-5 py-3.5">Source</th>
                      <th className="px-5 py-3.5">Status</th>
                      <th className="px-5 py-3.5">Enrolled</th>
                      <th className="px-5 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {items.map((e: any) => (
                      <tr key={e.id} className="hover:bg-white/[0.03]">
                        <td className="px-5 py-3.5">
                          <span className="block font-semibold">{e.student?.name ?? 'Unknown student'}</span>
                          <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{e.student?.rollNumber ? `${e.student.rollNumber} · ` : ''}{e.student?.email}</span>
                        </td>
                        <td className="px-5 py-3.5 font-medium">{e.course?.title ?? '–'}</td>
                        <td className="px-5 py-3.5 text-xs" style={{ color: 'var(--a-muted)' }}>{e.batch?.name ?? 'Direct'}</td>
                        <td className="px-5 py-3.5"><Badge tone="purple">{e.source}</Badge></td>
                        <td className="px-5 py-3.5"><Badge tone={e.status === 'active' ? 'green' : e.status === 'revoked' ? 'red' : 'grey'}>{e.status}</Badge></td>
                        <td className="px-5 py-3.5 text-xs whitespace-nowrap" style={{ color: 'var(--a-muted)' }}>{e.enrolledAt ? formatDate(e.enrolledAt) : '–'}</td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {e.status === 'active' ? (
                            <button type="button" title="Revoke access" onClick={() => setRevoking(e)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-white/10">
                              <Ban className="size-3.5" />Revoke
                            </button>
                          ) : (
                            <button type="button" title="Restore access" onClick={() => restore.mutate(e.id)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-400 hover:bg-white/10">
                              <CheckCircle2 className="size-3.5" />Activate
                            </button>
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

      <Modal open={creating} onClose={() => setCreating(false)} title="Enroll student in course" wide>
        <form className="space-y-4" onSubmit={(ev) => { ev.preventDefault(); create.mutate(); }}>
          <div>
            <label className="mb-1 block text-sm font-medium">Student</label>
            <select required value={studentId} onChange={(e) => setStudentId(e.target.value)} className="a-input text-sm">
              <option value="">Select student…</option>
              {(studentsQuery.data?.items ?? []).map((s: any) => (
                <option key={s.id} value={s.id}>{s.name} ({s.rollNumber ?? s.email})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Course</label>
            <select required value={courseId} onChange={(e) => { setCourseId(e.target.value); setBatchId(''); }} className="a-input text-sm">
              <option value="">Select course…</option>
              {(coursesQuery.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>{c.title}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Batch (optional)</label>
            <select value={batchId} onChange={(e) => setBatchId(e.target.value)} className="a-input text-sm">
              <option value="">Direct enrollment (no batch)</option>
              {batches.map((b: any) => (
                <option key={b.id} value={b.id}>{b.name} ({b.academicSession})</option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Notes (optional)</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Scholarship or fee receipt note…" className="a-input text-sm" />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreating(false)} className="a-btn-ghost px-4 py-2 text-sm">Cancel</button>
            <button type="submit" disabled={create.isPending || !studentId || !courseId} className="a-btn-accent px-4 py-2 text-sm">
              {create.isPending ? 'Enrolling…' : 'Confirm Enrollment'}
            </button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(revoking)}
        onClose={() => setRevoking(null)}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
        busy={revoke.isPending}
        title="Revoke student course access?"
        confirmLabel="Revoke Access"
        text={`Revoking enrollment for ${revoking?.student?.name ?? 'this student'} immediately blocks access to paid lectures, live classes, study materials, and tests for ${revoking?.course?.title ?? 'this course'}.`}
      />
    </div>
  );
}
