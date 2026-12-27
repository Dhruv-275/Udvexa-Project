import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Plus, Send } from 'lucide-react';
import {
  PAYMENT_STATUSES, SCHOLARSHIP_APP_STATUSES, STREAM_PROVIDERS, TICKET_STATUSES,
  type Batch, type CourseWithCategory,
} from '@/shared';
import { API_URL, get, getPage, http, messageOf, send } from '@/api/client';
import { ChartCard, DataTable as ChartTable, SERIES, StackedColumns } from '@/components/dashboard/Charts';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { formatDate, rupees } from '@/utils/format';
import { EnquiriesPage } from './EnquiriesPage';
import { FormsPage } from './FormsPage';
import { ResourcePage } from './ResourcePage';
import { SiteContentPage } from './SiteContentPage';
import { UsatAdminPage } from './UsatAdminPage';
import { resources } from './resources';
import { AdminHeader, Badge, Pager, Panel, SearchBox } from './ui';

/* =====================================================================
 * 1. Scholarships Management (Scholarships + USAT + Applications Review)
 * ===================================================================== */
export function ScholarshipsPage() {
  const [tab, setTab] = useState<'apps' | 'programs' | 'usat'>('apps');
  const [reviewing, setReviewing] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);
  const [statusFilter, setStatusFilter] = useState('');
  const client = useQueryClient();
  const toast = useToast();

  const appsQuery = useQuery({
    queryKey: ['admin', 'scholarship-apps', statusFilter],
    queryFn: () => getPage<any>('/admin/scholarships/applications', { status: statusFilter || undefined, limit: 50 }),
    enabled: tab === 'apps',
  });
  const programsQuery = useQuery({
    queryKey: ['admin', 'scholarships-list'],
    queryFn: () => getPage<any>('/admin/scholarships', { limit: 50 }),
    enabled: tab === 'programs',
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {([['apps', 'Scholarship Applications'], ['programs', 'Scholarship Programs'], ['usat', 'USAT Configuration']] as const).map(([k, label]) => (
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

      {tab === 'apps' && (
        <>
          <AdminHeader title="Scholarship Applications" subtitle="Review student applications, approve or reject, add remarks, and notify applicants." />
          <Panel>
            <div className="flex gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
              <select aria-label="Filter status" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
                <option value="">Status: all</option>
                {SCHOLARSHIP_APP_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <Loaded query={appsQuery} loading={<div className="p-5"><Skeleton className="h-40 bg-white/5" /></div>}>
              {({ items }) => !items.length ? (
                <div className="p-6"><Notice title="No scholarship applications yet">Applications submitted by students appear here.</Notice></div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                        <th className="px-5 py-3">Applicant</th>
                        <th className="px-5 py-3">Program</th>
                        <th className="px-5 py-3">Class / Exam</th>
                        <th className="px-5 py-3">Status</th>
                        <th className="px-5 py-3 text-right">Review</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                      {items.map((a: any) => (
                        <tr key={a.id} className="hover:bg-white/[0.03]">
                          <td className="px-5 py-3"><p className="font-semibold">{a.studentName}</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{a.email} · {a.mobile}</p></td>
                          <td className="px-5 py-3 text-xs">{a.scholarship?.title ?? a.scholarshipTitle}</td>
                          <td className="px-5 py-3 text-xs">{[a.currentClass, a.targetExam].filter(Boolean).join(' · ') || '–'}</td>
                          <td className="px-5 py-3"><Badge tone={a.status === 'approved' ? 'green' : a.status === 'rejected' ? 'red' : 'amber'}>{a.status.replace(/_/g, ' ')}</Badge></td>
                          <td className="px-5 py-3 text-right"><button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => setReviewing(a)}>Review</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Loaded>
          </Panel>
          <Modal open={Boolean(reviewing)} title={`Review Application: ${reviewing?.studentName ?? ''}`} onClose={() => setReviewing(null)}>
            {reviewing && <ScholarshipReviewModal app={reviewing} onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'scholarship-apps'] }); setReviewing(null); }} />}
          </Modal>
        </>
      )}

      {tab === 'programs' && (
        <>
          <AdminHeader title="Scholarship Programs" subtitle="Create and publish Udvexa scholarship schemes alongside USAT.">
            <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
              <Plus className="size-4" />Add Scholarship
            </button>
          </AdminHeader>
          <Panel>
            <Loaded query={programsQuery} loading={<div className="p-5"><Skeleton className="h-40 bg-white/5" /></div>}>
              {({ items }) => !items.length ? (
                <div className="p-6"><Notice title="No custom scholarship programs yet">Create a scholarship program or manage USAT in the next tab.</Notice></div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((s: any) => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                      <div>
                        <p className="font-semibold">{s.title}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{s.tagline} {s.deadline ? `· Deadline ${s.deadline}` : ''}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge tone={s.isOpen ? 'green' : 'grey'}>{s.isOpen ? 'Open' : 'Closed'}</Badge>
                        <button type="button" className="a-btn-ghost px-3 py-1 text-xs text-red-400" onClick={() => send('delete', `/admin/scholarships/${s.id}`).then((r) => { client.invalidateQueries({ queryKey: ['admin', 'scholarships-list'] }); toast(r.message); })}>Delete</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
          <Modal wide open={creating} title="Add Scholarship Program" onClose={() => setCreating(false)}>
            <ScholarshipCreateModal onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'scholarships-list'] }); setCreating(false); }} />
          </Modal>
        </>
      )}

      {tab === 'usat' && <UsatAdminPage />}
    </div>
  );
}

function ScholarshipReviewModal({ app, onDone }: { app: any; onDone: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState(app.status);
  const [remarks, setRemarks] = useState(app.remarks ?? '');
  const [notify, setNotify] = useState(true);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('patch', `/admin/scholarships/applications/${app.id}`, { status, remarks, notifyApplicant: notify });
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
      <div className="a-card-2 p-3.5 text-xs space-y-1">
        <p><strong>Details:</strong> {app.scoreOrDetails || 'No additional details provided'}</p>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium">Decision</label>
        <select className="a-input" value={status} onChange={(e) => setStatus(e.target.value)}>
          {SCHOLARSHIP_APP_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
        </select>
      </div>
      <div>
        <label className="mb-1 block text-xs font-medium">Remarks</label>
        <textarea rows={3} className="a-input" value={remarks} onChange={(e) => setRemarks(e.target.value)} />
      </div>
      <label className="flex cursor-pointer items-center gap-2 text-xs">
        <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
        Send status update email to applicant
      </label>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Save Decision'}</button></div>
    </form>
  );
}

function ScholarshipCreateModal({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [eligibility, setEligibility] = useState('');
  const [maxBenefit, setMaxBenefit] = useState('');
  const [deadline, setDeadline] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('post', '/admin/scholarships', { title, tagline, description, eligibility, maxBenefit, deadline, isPublished: true, isOpen: true });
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
        <div><label className="mb-1 block text-xs font-medium">Max Benefit</label><input className="a-input" placeholder="Up to 100% tuition waiver" value={maxBenefit} onChange={(e) => setMaxBenefit(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Eligibility</label><input required className="a-input" value={eligibility} onChange={(e) => setEligibility(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Deadline</label><input type="date" className="a-input" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
      </div>
      <div><label className="mb-1 block text-xs font-medium">Tagline</label><input required className="a-input" value={tagline} onChange={(e) => setTagline(e.target.value)} /></div>
      <div><label className="mb-1 block text-xs font-medium">Description</label><textarea required rows={3} className="a-input" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Creating...' : 'Create Scholarship'}</button></div>
    </form>
  );
}

/* =====================================================================
 * 2. Payments & Subscriptions
 * ===================================================================== */
export function PaymentsPage() {
  const client = useQueryClient();
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const [refundTarget, setRefundTarget] = useState<any | null>(null);
  const [invoiceTarget, setInvoiceTarget] = useState<any | null>(null);

  const query = useQuery({
    queryKey: ['admin', 'payments', { q, status, page }],
    queryFn: () => get<any>('/admin/payments', { q: q || undefined, status: status || undefined, page }),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Payments & Subscriptions" subtitle="Track course enrollments, orders, invoices, refunds, and revenue.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" />Record Payment
        </button>
      </AdminHeader>

      <Loaded query={query} loading={<Skeleton className="h-64 bg-white/5" />}>
        {(data) => {
          const s = data.summary;
          return (
            <>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <div className="a-card p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Total Revenue</p><p className="mt-1 text-2xl font-bold text-emerald-400 tabular-nums">{rupees(s.totalRevenue)}</p></div>
                <div className="a-card p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Paid Orders</p><p className="mt-1 text-2xl font-bold tabular-nums">{s.paidCount}</p></div>
                <div className="a-card p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Pending Amount</p><p className="mt-1 text-2xl font-bold text-amber-300 tabular-nums">{rupees(s.pendingAmount)}</p></div>
                <div className="a-card p-4"><p className="text-xs" style={{ color: 'var(--a-muted)' }}>Refunded</p><p className="mt-1 text-2xl font-bold text-red-400 tabular-nums">{rupees(s.refundedAmount)}</p></div>
              </div>

              <Panel>
                <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
                  <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search order ID, invoice, reference..." />
                  <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
                    <option value="">Status: all</option>
                    {PAYMENT_STATUSES.map((st) => <option key={st} value={st}>{st}</option>)}
                  </select>
                </div>
                {!data.items.length ? (
                  <div className="p-6"><Notice title="No payment orders yet">Record a payment or connect Razorpay webhooks to track transactions.</Notice></div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                          <th className="px-5 py-3">Order / Invoice</th>
                          <th className="px-5 py-3">Student</th>
                          <th className="px-5 py-3">Course / Batch</th>
                          <th className="px-5 py-3">Amount</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                        {data.items.map((o: any) => (
                          <tr key={o.id} className="hover:bg-white/[0.03]">
                            <td className="px-5 py-3"><p className="font-semibold tabular-nums">{o.orderId}</p><p className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{o.invoiceNumber} · {o.provider}</p></td>
                            <td className="px-5 py-3"><p className="font-medium">{o.student?.name ?? '–'}</p><p className="text-xs" style={{ color: 'var(--a-muted)' }}>{o.student?.email}</p></td>
                            <td className="px-5 py-3 text-xs">{o.course?.title ?? '–'}{o.batch?.name ? ` (${o.batch.name})` : ''}</td>
                            <td className="px-5 py-3 font-semibold tabular-nums">{rupees(o.amount)}</td>
                            <td className="px-5 py-3"><Badge tone={o.status === 'paid' ? 'green' : o.status === 'refunded' ? 'red' : o.status === 'failed' ? 'red' : 'amber'}>{o.status}</Badge></td>
                            <td className="px-5 py-3 text-right whitespace-nowrap space-x-1">
                              <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs" onClick={() => setInvoiceTarget(o)}>Invoice</button>
                              {o.status === 'paid' && <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs text-red-400" onClick={() => setRefundTarget(o)}>Refund</button>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Panel>
            </>
          );
        }}
      </Loaded>

      <Modal wide open={creating} title="Record Enrollment Payment" onClose={() => setCreating(false)}>
        <RecordPaymentModal onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setCreating(false); }} />
      </Modal>
      <Modal open={Boolean(refundTarget)} title={`Refund Order: ${refundTarget?.orderId ?? ''}`} onClose={() => setRefundTarget(null)}>
        {refundTarget && <RefundModal order={refundTarget} onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setRefundTarget(null); }} />}
      </Modal>
      <Modal open={Boolean(invoiceTarget)} title={`Invoice: ${invoiceTarget?.invoiceNumber ?? ''}`} onClose={() => setInvoiceTarget(null)}>
        {invoiceTarget && (
          <div className="a-card-2 space-y-2 p-5 text-sm">
            <p className="text-xs uppercase text-[#e879f9]">Udvexa Tax / Fee Receipt</p>
            <p><strong>Invoice No:</strong> {invoiceTarget.invoiceNumber}</p>
            <p><strong>Order ID:</strong> {invoiceTarget.orderId}</p>
            <p><strong>Student:</strong> {invoiceTarget.student?.name} ({invoiceTarget.student?.rollNumber})</p>
            <p><strong>Course:</strong> {invoiceTarget.course?.title}</p>
            <p><strong>Amount:</strong> {rupees(invoiceTarget.amount)} ({invoiceTarget.status.toUpperCase()})</p>
            <p><strong>Date:</strong> {formatDate(invoiceTarget.paidAt ?? invoiceTarget.createdAt)}</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

function RecordPaymentModal({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const studentsQ = useQuery({ queryKey: ['admin', 'students', 'options'], queryFn: () => getPage<any>('/admin/students', { limit: 100 }) });
  const coursesQ = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const batchesQ = useQuery({ queryKey: ['admin', 'batches', 'options'], queryFn: () => getPage<Batch>('/admin/batches', { limit: 100 }) });

  const [student, setStudent] = useState('');
  const [course, setCourse] = useState('');
  const [batch, setBatch] = useState('');
  const [amount, setAmount] = useState(0);
  const [status, setStatus] = useState<'paid' | 'pending'>('paid');
  const [provider, setProvider] = useState<'manual' | 'upi' | 'bank_transfer' | 'cash'>('manual');
  const [referenceId, setReferenceId] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('post', '/admin/payments', { student, course, batch, amount: Number(amount), status, provider, referenceId });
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
        <div><label className="mb-1 block text-xs font-medium">Student</label><select required className="a-input" value={student} onChange={(e) => setStudent(e.target.value)}><option value="">Choose student</option>{(studentsQ.data?.items ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.rollNumber || s.email})</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Course</label><select required className="a-input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">Choose course</option>{(coursesQ.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Batch (optional)</label><select className="a-input" value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">None</option>{(batchesQ.data?.items ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Amount (₹)</label><input required type="number" min={0} className="a-input" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
        <div><label className="mb-1 block text-xs font-medium">Status</label><select className="a-input" value={status} onChange={(e) => setStatus(e.target.value as any)}><option value="paid">Paid (auto-enrolls student)</option><option value="pending">Pending</option></select></div>
        <div><label className="mb-1 block text-xs font-medium">Method</label><select className="a-input" value={provider} onChange={(e) => setProvider(e.target.value as any)}>{['manual', 'upi', 'bank_transfer', 'cash'].map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
      </div>
      <div><label className="mb-1 block text-xs font-medium">Transaction / Reference ID (optional)</label><input className="a-input" value={referenceId} onChange={(e) => setReferenceId(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Recording...' : 'Save Payment'}</button></div>
    </form>
  );
}

function RefundModal({ order, onDone }: { order: any; onDone: () => void }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [amount, setAmount] = useState(order.amount);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const r = await send('post', `/admin/payments/${order.id}/refund`, { reason, amount: Number(amount) });
      toast(r.message);
      onDone();
    } catch (err) {
      toast(messageOf(err), 'error');
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <div><label className="mb-1 block text-xs font-medium">Refund Amount (₹)</label><input required type="number" min={1} max={order.amount} className="a-input" value={amount} onChange={(e) => setAmount(Number(e.target.value))} /></div>
      <div><label className="mb-1 block text-xs font-medium">Reason</label><textarea required rows={3} className="a-input" value={reason} onChange={(e) => setReason(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="rounded-xl bg-red-600 px-4 py-2 text-sm font-semibold text-white">Process Refund</button></div>
    </form>
  );
}

/* =====================================================================
 * 3. Notifications & Communication
 * ===================================================================== */
export function NotificationsPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const query = useQuery({ queryKey: ['admin', 'notifications'], queryFn: () => getPage<any>('/admin/notifications', { limit: 50 }) });
  const retry = useMutation({
    mutationFn: (id: string) => send('post', `/admin/notifications/${id}/retry`),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin', 'notifications'] }); toast(r.message); },
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Notifications & Announcements" subtitle="Send targeted in-app, email, or SMS notifications to courses, batches, or all students.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
          <Send className="size-4" />Send Notification
        </button>
      </AdminHeader>
      <Panel>
        <Loaded query={query} loading={<div className="p-5"><Skeleton className="h-40 bg-white/5" /></div>}>
          {({ items }) => !items.length ? (
            <div className="p-6"><Notice title="No notifications sent yet">Send announcements, live class reminders, or result alerts.</Notice></div>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
              {items.map((n: any) => (
                <div key={n.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-semibold">{n.title}</p>
                      <Badge tone="purple">{n.type}</Badge>
                      <Badge tone={n.status === 'sent' ? 'green' : n.status === 'failed' ? 'red' : 'amber'}>{n.status}</Badge>
                    </div>
                    <p className="mt-1 text-xs" style={{ color: 'var(--a-muted)' }}>{n.message}</p>
                    <p className="mt-1 text-[11px]" style={{ color: 'var(--a-muted)' }}>
                      Audience: {n.audience} · Channels: {(n.channels ?? []).join(', ')} · Sent: {n.sentCount} · Failed: {n.failedCount}
                    </p>
                  </div>
                  {n.failedCount > 0 && (
                    <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => retry.mutate(n.id)}>Retry Failed</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Loaded>
      </Panel>
      <Modal wide open={creating} title="Compose Notification" onClose={() => setCreating(false)}>
        <ComposeNotificationModal onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'notifications'] }); setCreating(false); }} />
      </Modal>
    </div>
  );
}

function ComposeNotificationModal({ onDone }: { onDone: () => void }) {
  const toast = useToast();
  const coursesQ = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const batchesQ = useQuery({ queryKey: ['admin', 'batches', 'options'], queryFn: () => getPage<Batch>('/admin/batches', { limit: 100 }) });
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [type, setType] = useState('announcement');
  const [audience, setAudience] = useState('all_students');
  const [course, setCourse] = useState('');
  const [batch, setBatch] = useState('');
  const [channels, setChannels] = useState<string[]>(['in_app']);
  const [scheduledFor, setScheduledFor] = useState('');
  const [busy, setBusy] = useState(false);

  const toggleCh = (ch: string) => setChannels((prev) => prev.includes(ch) ? prev.filter((c) => c !== ch) : [...prev, ch]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('post', '/admin/notifications', { title, message, type, audience, course, batch, channels, scheduledFor });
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
        <div><label className="mb-1 block text-xs font-medium">Category</label><select className="a-input" value={type} onChange={(e) => setType(e.target.value)}>{['announcement', 'course', 'live_class', 'test', 'result', 'enrollment', 'payment', 'scholarship'].map((t) => <option key={t} value={t}>{t}</option>)}</select></div>
        <div><label className="mb-1 block text-xs font-medium">Audience</label><select className="a-input" value={audience} onChange={(e) => setAudience(e.target.value)}><option value="all_students">All Active Students</option><option value="course">Students in a Course</option><option value="batch">Students in a Batch</option></select></div>
        {audience === 'course' && <div><label className="mb-1 block text-xs font-medium">Course</label><select required className="a-input" value={course} onChange={(e) => setCourse(e.target.value)}><option value="">Select course</option>{(coursesQ.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>}
        {audience === 'batch' && <div><label className="mb-1 block text-xs font-medium">Batch</label><select required className="a-input" value={batch} onChange={(e) => setBatch(e.target.value)}><option value="">Select batch</option>{(batchesQ.data?.items ?? []).map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</select></div>}
        <div><label className="mb-1 block text-xs font-medium">Schedule (optional)</label><input type="datetime-local" className="a-input" value={scheduledFor} onChange={(e) => setScheduledFor(e.target.value)} /></div>
      </div>
      <div><label className="mb-1 block text-xs font-medium">Message</label><textarea required rows={4} className="a-input" value={message} onChange={(e) => setMessage(e.target.value)} /></div>
      <div className="flex flex-wrap gap-4 text-xs">
        {(['in_app', 'email', 'sms'] as const).map((ch) => (
          <label key={ch} className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={channels.includes(ch)} onChange={() => toggleCh(ch)} />{ch.replace('_', '-').toUpperCase()}</label>
        ))}
      </div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy || !channels.length}>{busy ? 'Sending...' : 'Dispatch Notification'}</button></div>
    </form>
  );
}

/* =====================================================================
 * 4. Support & Student Queries (Tickets + Enquiries + Website Forms)
 * ===================================================================== */
export function SupportPage() {
  const [tab, setTab] = useState<'tickets' | 'enquiries' | 'forms'>('tickets');
  const [status, setStatus] = useState('');
  const [openTicket, setOpenTicket] = useState<any | null>(null);
  const client = useQueryClient();

  const ticketsQuery = useQuery({
    queryKey: ['admin', 'support-tickets', status],
    queryFn: () => getPage<any>('/admin/support', { status: status || undefined, limit: 50 }),
    enabled: tab === 'tickets',
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {([['tickets', 'Support Tickets'], ['enquiries', 'Course Enquiries'], ['forms', 'Website Forms Filled']] as const).map(([k, label]) => (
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

      {tab === 'tickets' && (
        <>
          <AdminHeader title="Support Tickets" subtitle="Assign queries to staff, reply to students, add internal notes, and track resolution time." />
          <Panel>
            <div className="border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
              <select aria-label="Filter ticket status" value={status} onChange={(e) => setStatus(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
                <option value="">Status: all</option>
                {TICKET_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
            </div>
            <Loaded query={ticketsQuery} loading={<div className="p-5"><Skeleton className="h-40 bg-white/5" /></div>}>
              {({ items }) => !items.length ? (
                <div className="p-6"><Notice title="No support tickets yet">Student support queries appear here.</Notice></div>
              ) : (
                <div className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((t: any) => (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-4 p-5 hover:bg-white/[0.02]">
                      <div>
                        <p className="font-semibold">{t.subject}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>
                          {t.student?.name ?? 'Student'} · {t.category} · {t.priority} priority {t.assignedTo?.name ? `· Assigned: ${t.assignedTo.name}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <Badge tone={t.status === 'resolved' || t.status === 'closed' ? 'green' : t.status === 'open' ? 'amber' : 'purple'}>{t.status.replace(/_/g, ' ')}</Badge>
                        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => setOpenTicket(t)}>Manage</button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Loaded>
          </Panel>
          <Modal wide open={Boolean(openTicket)} title={openTicket?.subject ?? ''} onClose={() => setOpenTicket(null)}>
            {openTicket && <TicketManageModal ticket={openTicket} onDone={() => { client.invalidateQueries({ queryKey: ['admin', 'support-tickets'] }); setOpenTicket(null); }} />}
          </Modal>
        </>
      )}

      {tab === 'enquiries' && <EnquiriesPage />}
      {tab === 'forms' && <FormsPage />}
    </div>
  );
}

function TicketManageModal({ ticket, onDone }: { ticket: any; onDone: () => void }) {
  const toast = useToast();
  const staffQ = useQuery({ queryKey: ['admin', 'staff-list'], queryFn: () => getPage<any>('/admin/staff', { limit: 100 }) });
  const [status, setStatus] = useState(ticket.status);
  const [assignedTo, setAssignedTo] = useState(ticket.assignedTo?.id ?? ticket.assignedTo?._id ?? '');
  const [reply, setReply] = useState('');
  const [internalNote, setInternalNote] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('patch', `/admin/support/${ticket.id}`, { status, assignedTo: assignedTo || null, reply, internalNote });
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
      <div className="a-card-2 max-h-48 space-y-2 overflow-y-auto p-3.5 text-xs">
        {(ticket.messages ?? []).map((m: any, i: number) => (
          <div key={i} className="rounded-lg bg-black/20 p-2.5">
            <p className="font-semibold text-[#e879f9]">{m.senderName} ({m.senderRole})</p>
            <p className="mt-0.5">{m.message}</p>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs">Status</label><select className="a-input" value={status} onChange={(e) => setStatus(e.target.value)}>{TICKET_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}</select></div>
        <div><label className="mb-1 block text-xs">Assign Staff</label><select className="a-input" value={assignedTo} onChange={(e) => setAssignedTo(e.target.value)}><option value="">Unassigned</option>{(staffQ.data?.items ?? []).map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}</select></div>
      </div>
      <div><label className="mb-1 block text-xs">Reply to Student</label><textarea rows={2} className="a-input" value={reply} onChange={(e) => setReply(e.target.value)} /></div>
      <div><label className="mb-1 block text-xs">Internal Staff Note (hidden from student)</label><textarea rows={2} className="a-input" value={internalNote} onChange={(e) => setInternalNote(e.target.value)} /></div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Update Ticket'}</button></div>
    </form>
  );
}

/* =====================================================================
 * 5. Reports & Analytics
 * ===================================================================== */
export function ReportsPage() {
  const toast = useToast();
  const [days, setDays] = useState(30);
  const [course, setCourse] = useState('');
  const coursesQ = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const query = useQuery({ queryKey: ['admin', 'reports', { days, course }], queryFn: () => get<any>('/admin/reports', { days, course: course || undefined }) });

  const downloadReport = async () => {
    try {
      const res = await http.get(`${API_URL}/admin/reports/export`, { responseType: 'blob' });
      const url = URL.createObjectURL(res.data);
      const a = Object.assign(document.createElement('a'), { href: url, download: 'udvexa-report.csv' });
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) { toast(messageOf(e), 'error'); }
  };

  return (
    <div className="space-y-6">
      <AdminHeader title="Reports & Analytics" subtitle="Registrations, enrollments, attendance, lecture completion, test performance, teacher activity, and revenue.">
        <div className="flex flex-wrap gap-2">
          <select aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))} className="a-input !min-h-10 !w-auto text-sm">
            {[7, 30, 90, 180].map((d) => <option key={d} value={d}>Last {d} days</option>)}
          </select>
          <select aria-label="Course" value={course} onChange={(e) => setCourse(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">All courses</option>
            {(coursesQ.data?.items ?? []).map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}
          </select>
          <button type="button" className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs" onClick={downloadReport}>
            <Download className="size-4" />Export CSV
          </button>
        </div>
      </AdminHeader>

      <Loaded query={query} loading={<Skeleton className="h-64 bg-white/5" />}>
        {(r) => {
          const s = r.summary;
          return (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                {[
                  ['Total Students', s.totalStudents],
                  ['New Registrations', s.newRegistrations],
                  ['Course Enrollments', s.totalEnrollments],
                  ['Active Batches', s.activeBatches],
                  ['Live Attendance Hits', s.liveAttendanceCount],
                  ['Lecture Completions', s.lectureCompletions],
                  ['Test Submissions', s.testSubmissions],
                  ['Revenue', rupees(s.totalRevenue)],
                ].map(([label, val]) => (
                  <div key={String(label)} className="a-card p-4">
                    <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{label}</p>
                    <p className="mt-1 text-2xl font-bold tabular-nums">{val}</p>
                  </div>
                ))}
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <ChartCard title="Registrations Timeline" table={<ChartTable head={['Date', 'Registrations']} rows={[...r.timeline].reverse().map((t: any) => [t.date, t.registrations])} />}>
                  <StackedColumns data={r.timeline.map((t: any) => ({ label: t.date.slice(5), title: t.date, values: [t.registrations] }))} series={[{ name: 'Registrations', color: SERIES.blue }]} label="Registrations" />
                </ChartCard>
                <ChartCard title="Revenue Timeline" table={<ChartTable head={['Date', 'Revenue (₹)']} rows={[...r.timeline].reverse().map((t: any) => [t.date, t.revenue])} />}>
                  <StackedColumns data={r.timeline.map((t: any) => ({ label: t.date.slice(5), title: t.date, values: [t.revenue] }))} series={[{ name: 'Revenue', color: '#22c55e' }]} label="Revenue" />
                </ChartCard>
              </div>

              <Panel>
                <div className="border-b px-5 py-3.5 font-semibold" style={{ borderColor: 'var(--a-border)' }}>Course Performance Breakdown</div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr className="border-b text-xs uppercase" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                        <th className="px-5 py-3">Course</th><th className="px-5 py-3">Enrolled</th><th className="px-5 py-3">Lectures / Live / Tests</th><th className="px-5 py-3">Completions</th><th className="px-5 py-3">Avg Test %</th><th className="px-5 py-3 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                      {r.coursePerformance.map((c: any) => (
                        <tr key={c.id}>
                          <td className="px-5 py-3 font-medium">{c.title}</td>
                          <td className="px-5 py-3 tabular-nums">{c.enrolled}</td>
                          <td className="px-5 py-3 text-xs tabular-nums">{c.recordedCount} / {c.liveCount} / {c.testCount}</td>
                          <td className="px-5 py-3 tabular-nums">{c.completions}</td>
                          <td className="px-5 py-3 tabular-nums">{c.avgTestPercent === null ? '–' : `${c.avgTestPercent}%`}</td>
                          <td className="px-5 py-3 text-right font-semibold tabular-nums">{rupees(c.revenue)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Panel>
            </div>
          );
        }}
      </Loaded>
    </div>
  );
}

/* =====================================================================
 * 6. Activity Logs & Audit Trail
 * ===================================================================== */
export function AuditLogsPage() {
  const [q, setQ] = useState('');
  const [resourceType, setResourceType] = useState('');
  const [page, setPage] = useState(1);

  const query = useQuery({
    queryKey: ['admin', 'audit-logs', { q, resourceType, page }],
    queryFn: () => getPage<any>('/admin/audit-logs', { q: q || undefined, resourceType: resourceType || undefined, page }),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Activity Logs & Audit Trail" subtitle="Immutable security and administrative event history." />
      <Panel>
        <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search actor, summary, action..." />
          <select aria-label="Resource filter" value={resourceType} onChange={(e) => { setResourceType(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">All resources</option>
            {['auth', 'student', 'staff', 'teacher', 'course', 'batch', 'lesson', 'test', 'media', 'payment', 'scholarship_application', 'notification', 'support_ticket', 'settings'].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </div>
        <Loaded query={query} loading={<div className="p-5"><Skeleton className="h-48 bg-white/5" /></div>}>
          {({ items, meta }) => !items.length ? (
            <div className="p-6"><Notice title="No audit logs matching filter" /></div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                      <th className="px-5 py-3">Timestamp</th><th className="px-5 py-3">Actor</th><th className="px-5 py-3">Action</th><th className="px-5 py-3">Summary</th><th className="px-5 py-3">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {items.map((l: any) => (
                      <tr key={l.id} className="hover:bg-white/[0.03]">
                        <td className="px-5 py-3 whitespace-nowrap text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{new Date(l.createdAt).toLocaleString('en-IN')}</td>
                        <td className="px-5 py-3 text-xs"><p className="font-semibold">{l.actorName}</p><p style={{ color: 'var(--a-muted)' }}>{l.actorRole || l.actorEmail}</p></td>
                        <td className="px-5 py-3"><Badge tone="purple">{l.action}</Badge></td>
                        <td className="px-5 py-3 text-xs">{l.summary}</td>
                        <td className="px-5 py-3 text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{l.ip || '–'}</td>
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
    </div>
  );
}

/* =====================================================================
 * 7. System Settings & CMS Content
 * ===================================================================== */
export function SettingsPage() {
  const [tab, setTab] = useState<'system' | 'website' | 'cms'>('system');
  const [cmsKey, setCmsKey] = useState<'faculty' | 'achievements' | 'testimonials' | 'blogs' | 'faqs'>('faculty');
  const query = useQuery({ queryKey: ['admin', 'settings'], queryFn: () => get<any>('/admin/settings'), enabled: tab === 'system' });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {([['system', 'System & Security Settings'], ['website', 'Website Content'], ['cms', 'Public CMS (Faculty / Results / Blogs / FAQs)']] as const).map(([k, label]) => (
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

      {tab === 'system' && (
        <Loaded query={query} loading={<Skeleton className="h-64 bg-white/5" />}>
          {({ settings, integrations }) => <SystemSettingsForm initial={settings} integrations={integrations} />}
        </Loaded>
      )}

      {tab === 'website' && <SiteContentPage />}

      {tab === 'cms' && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {([['faculty', 'Faculty Profiles'], ['achievements', 'Public Results'], ['testimonials', 'Testimonials'], ['blogs', 'Blog Posts'], ['faqs', 'FAQs']] as const).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setCmsKey(k)}
                className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                style={cmsKey === k ? { borderColor: '#B84BE0', background: 'rgba(184,75,224,0.16)', color: '#e879f9' } : { borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}
              >
                {label}
              </button>
            ))}
          </div>
          <ResourcePage key={cmsKey} path={cmsKey} resource={resources[cmsKey]} />
        </div>
      )}
    </div>
  );
}

function SystemSettingsForm({ initial, integrations }: { initial: any; integrations: any }) {
  const toast = useToast();
  const client = useQueryClient();
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('put', '/admin/settings', s);
      client.invalidateQueries({ queryKey: ['admin', 'settings'] });
      toast(r.message);
    } catch (err) {
      toast(messageOf(err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr]">
      <form onSubmit={save} className="a-card space-y-4 p-6">
        <h2 className="text-lg font-semibold">Platform & Security Configuration</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="mb-1 block text-xs">Platform Name</label><input className="a-input" value={s.platformName} onChange={(e) => setS({ ...s, platformName: e.target.value })} /></div>
          <div><label className="mb-1 block text-xs">Academic Session</label><input className="a-input" value={s.academicSession} onChange={(e) => setS({ ...s, academicSession: e.target.value })} /></div>
          <div><label className="mb-1 block text-xs">Support Email</label><input type="email" className="a-input" value={s.supportEmail} onChange={(e) => setS({ ...s, supportEmail: e.target.value })} /></div>
          <div><label className="mb-1 block text-xs">Support Phone</label><input className="a-input" value={s.supportPhone} onChange={(e) => setS({ ...s, supportPhone: e.target.value })} /></div>
          <div><label className="mb-1 block text-xs">Max Failed Logins</label><input type="number" min={3} max={20} className="a-input" value={s.maxLoginAttempts} onChange={(e) => setS({ ...s, maxLoginAttempts: Number(e.target.value) })} /></div>
          <div><label className="mb-1 block text-xs">Lockout Minutes</label><input type="number" min={1} className="a-input" value={s.lockoutMinutes} onChange={(e) => setS({ ...s, lockoutMinutes: Number(e.target.value) })} /></div>
          <div><label className="mb-1 block text-xs">Default Stream Provider</label><select className="a-input" value={s.defaultStreamProvider} onChange={(e) => setS({ ...s, defaultStreamProvider: e.target.value })}>{STREAM_PROVIDERS.map((p) => <option key={p} value={p}>{p}</option>)}</select></div>
        </div>
        <div className="space-y-2 pt-2 text-sm">
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={s.notifyOnEnrollment} onChange={(e) => setS({ ...s, notifyOnEnrollment: e.target.checked })} />Notify students on enrollment</label>
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={s.notifyOnResultPublish} onChange={(e) => setS({ ...s, notifyOnResultPublish: e.target.checked })} />Notify students when results publish</label>
          <label className="flex cursor-pointer items-center gap-2 text-amber-300"><input type="checkbox" className="size-4 accent-[#B84BE0]" checked={s.maintenanceMode} onChange={(e) => setS({ ...s, maintenanceMode: e.target.checked })} />Maintenance Mode</label>
        </div>
        {s.maintenanceMode && <div><label className="mb-1 block text-xs">Maintenance Banner Message</label><input className="a-input" value={s.maintenanceMessage} onChange={(e) => setS({ ...s, maintenanceMessage: e.target.value })} /></div>}
        <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Save Settings'}</button></div>
      </form>

      <div className="a-card space-y-3 p-6">
        <h2 className="text-lg font-semibold">Environment Integrations Status</h2>
        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>Readiness flags derived from backend environment variables (secrets are never exposed to the browser).</p>
        <div className="space-y-2.5 text-sm">
          {[
            ['Email (SMTP)', integrations.emailConfigured],
            ['Image Uploads (Cloudinary)', integrations.cloudinaryConfigured],
            ['SMS Gateway', integrations.smsConfigured],
            ['Payment Gateway Webhook (Razorpay)', integrations.paymentGatewayConfigured],
          ].map(([label, okFlag]) => (
            <div key={String(label)} className="a-card-2 flex items-center justify-between p-3">
              <span>{label}</span>
              <Badge tone={okFlag ? 'green' : 'amber'}>{okFlag ? 'Configured' : 'Not set in .env'}</Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
