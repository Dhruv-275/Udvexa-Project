import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Activity, KeyRound, Plus, Shield } from 'lucide-react';
import { PERMISSIONS, resolvePermissions, ROLE_LABELS, STAFF_ROLES, type Batch, type CourseWithCategory, type Permission, type StaffRole } from '@/shared';
import { get, getPage, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { formatDate } from '@/utils/format';
import { AdminHeader, Badge, Panel, SearchBox } from './ui';

export function TeachersPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [assigning, setAssigning] = useState<any | null>(null);
  const [creating, setCreating] = useState(false);

  const query = useQuery({ queryKey: ['admin', 'teachers', q], queryFn: () => get<any[]>('/admin/teachers', { q: q || undefined }) });
  const coursesQuery = useQuery({ queryKey: ['admin', 'courses', 'options'], queryFn: () => getPage<CourseWithCategory>('/admin/courses', { limit: 100 }) });
  const batchesQuery = useQuery({ queryKey: ['admin', 'batches', 'options'], queryFn: () => getPage<Batch>('/admin/batches', { limit: 100 }) });

  const toggleStatus = useMutation({
    mutationFn: (t: any) => send('put', `/admin/staff/${t.id}`, {
      name: t.name, role: t.role, isActive: !t.isActive, currentClass: t.currentClass ?? '',
      courses: t.courses ?? [], batches: (t.batches ?? []).map((b: any) => b.id ?? b._id ?? b),
      assignedCourses: (t.assignedCourses ?? []).map((c: any) => c.id ?? c._id ?? c),
      subjects: t.subjects ?? [], qualification: t.qualification ?? '', experience: t.experience ?? '', specialization: t.specialization ?? '',
    }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Teachers" subtitle="Manage teaching faculty, specializations, course & batch assignments, and teaching activity.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" />Add Teacher
        </button>
      </AdminHeader>

      <Panel>
        <div className="border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={setQ} label="Search teachers by name, email, qualification..." />
        </div>
        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {(items) => !items.length ? (
            <div className="p-6"><Notice title="No teachers yet">Create a teacher account to assign courses, batches, live classes, and tests.</Notice></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3.5">Teacher</th>
                    <th className="px-5 py-3.5">Qualification & Subjects</th>
                    <th className="px-5 py-3.5">Assigned Courses</th>
                    <th className="px-5 py-3.5">Teaching Activity</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((t) => (
                    <tr key={t.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold">{t.name}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{t.email} · {t.mobile}</p>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-xs font-medium">{[t.qualification, t.experience].filter(Boolean).join(' · ') || t.specialization || '–'}</p>
                        <div className="mt-1 flex flex-wrap gap-1">{(t.subjects ?? []).map((s: string) => <Badge key={s} tone="grey">{s}</Badge>)}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <div className="flex flex-wrap gap-1">
                          {(t.assignedCourses ?? []).map((c: any) => <Badge key={c.id ?? c} tone="purple">{c.title ?? c}</Badge>)}
                          {!t.assignedCourses?.length && <span className="text-xs" style={{ color: 'var(--a-muted)' }}>None</span>}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>
                        {t.liveClassesCount} live · {t.lecturesCount} lectures · {t.testsCount} tests
                      </td>
                      <td className="px-5 py-3.5"><Badge tone={t.isActive ? 'green' : 'grey'}>{t.isActive ? 'Active' : 'Inactive'}</Badge></td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1">
                        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => setAssigning(t)}>Assign</button>
                        <button type="button" className="a-btn-ghost px-3 py-1.5 text-xs" onClick={() => toggleStatus.mutate(t)}>{t.isActive ? 'Deactivate' : 'Activate'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>

      <Modal wide open={creating} title="Add Teacher" onClose={() => setCreating(false)}>
        <CreateStaffForm fixedRole="teacher" onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setCreating(false); }} />
      </Modal>

      <Modal wide open={Boolean(assigning)} title={`Assign Courses & Batches: ${assigning?.name ?? ''}`} onClose={() => setAssigning(null)}>
        {assigning && (
          <TeacherAssignModal
            teacher={assigning}
            courses={coursesQuery.data?.items ?? []}
            batches={batchesQuery.data?.items ?? []}
            onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setAssigning(null); }}
          />
        )}
      </Modal>
    </div>
  );
}

function TeacherAssignModal({ teacher, courses, batches, onDone }: { teacher: any; courses: CourseWithCategory[]; batches: Batch[]; onDone: () => void }) {
  const toast = useToast();
  const [assignedCourses, setAssignedCourses] = useState<string[]>((teacher.assignedCourses ?? []).map((c: any) => c.id ?? c._id ?? c));
  const [batchIds, setBatchIds] = useState<string[]>((teacher.batches ?? []).map((b: any) => b.id ?? b._id ?? b));
  const [subjects, setSubjects] = useState((teacher.subjects ?? []).join(', '));
  const [qualification, setQualification] = useState(teacher.qualification ?? '');
  const [experience, setExperience] = useState(teacher.experience ?? '');
  const [specialization, setSpecialization] = useState(teacher.specialization ?? '');
  const [busy, setBusy] = useState(false);

  const toggle = (list: string[], setList: (v: string[]) => void, id: string) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('put', `/admin/teachers/${teacher.id}/assignments`, {
        assignedCourses,
        batches: batchIds,
        subjects: subjects.split(',').map((s: string) => s.trim()).filter(Boolean),
        qualification,
        experience,
        specialization,
      });
      toast(r.message);
      onDone();
    } catch (error) {
      toast(messageOf(error), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <div><label className="mb-1 block text-xs font-medium">Qualification</label><input className="a-input" placeholder="M.Sc, B.Tech IIT..." value={qualification} onChange={(e) => setQualification(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Experience</label><input className="a-input" placeholder="8+ years" value={experience} onChange={(e) => setExperience(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Specialization</label><input className="a-input" placeholder="Mechanics, Organic..." value={specialization} onChange={(e) => setSpecialization(e.target.value)} /></div>
      </div>
      <div><label className="mb-1 block text-xs font-medium">Subjects (comma-separated)</label><input className="a-input" placeholder="Physics, Chemistry" value={subjects} onChange={(e) => setSubjects(e.target.value)} /></div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="mb-1.5 text-xs font-medium">Assigned Courses</p>
          <div className="a-card-2 max-h-40 space-y-1.5 overflow-y-auto p-3">
            {courses.map((c) => (
              <label key={c.id} className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={assignedCourses.includes(c.id)} onChange={() => toggle(assignedCourses, setAssignedCourses, c.id)} />
                <span>{c.title}</span>
              </label>
            ))}
          </div>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-medium">Assigned Batches</p>
          <div className="a-card-2 max-h-40 space-y-1.5 overflow-y-auto p-3">
            {batches.map((b) => (
              <label key={b.id} className="flex cursor-pointer items-center gap-2 text-xs">
                <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={batchIds.includes(b.id)} onChange={() => toggle(batchIds, setBatchIds, b.id)} />
                <span>{b.name}</span>
              </label>
            ))}
          </div>
        </div>
      </div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Save Assignments'}</button></div>
    </form>
  );
}

export function StaffPage() {
  const client = useQueryClient();
  const toast = useToast();
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [creating, setCreating] = useState(false);
  const [permTarget, setPermTarget] = useState<any | null>(null);
  const [resetTarget, setResetTarget] = useState<any | null>(null);
  const [activityTarget, setActivityTarget] = useState<any | null>(null);

  const query = useQuery({
    queryKey: ['admin', 'staff', { q, role: roleFilter }],
    queryFn: () => getPage<any>('/admin/staff', { q: q || undefined, role: roleFilter || undefined, limit: 50 }),
  });

  const toggleActive = useMutation({
    mutationFn: (u: any) => send('put', `/admin/staff/${u.id}`, {
      name: u.name, role: u.role, isActive: !u.isActive, currentClass: '', courses: u.courses ?? [],
      batches: u.batches ?? [], assignedCourses: (u.assignedCourses ?? []).map((c: any) => c.id ?? c),
      permissions: u.permissions ?? [],
    }),
    onSuccess: (r) => { client.invalidateQueries({ queryKey: ['admin'] }); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  return (
    <div className="space-y-5">
      <AdminHeader title="Staff Management" subtitle="Create staff accounts, assign roles, configure granular permissions, and inspect activity.">
        <button type="button" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm" onClick={() => setCreating(true)}>
          <Plus className="size-4" />Add Staff Member
        </button>
      </AdminHeader>

      <Panel>
        <div className="flex flex-wrap gap-3 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={setQ} label="Search staff by name or email" />
          <select aria-label="Filter role" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value)} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Role: all</option>
            {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
          </select>
        </div>

        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3].map((i) => <Skeleton key={i} className="h-12 bg-white/5" />)}</div>}>
          {({ items }) => (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                    <th className="px-5 py-3.5">Staff Member</th>
                    <th className="px-5 py-3.5">Role</th>
                    <th className="px-5 py-3.5">Permissions</th>
                    <th className="px-5 py-3.5">Last Login</th>
                    <th className="px-5 py-3.5">Status</th>
                    <th className="px-5 py-3.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                  {items.map((u: any) => (
                    <tr key={u.id} className="hover:bg-white/[0.03]">
                      <td className="px-5 py-3.5">
                        <p className="font-semibold">{u.name}</p>
                        <p className="text-xs" style={{ color: 'var(--a-muted)' }}>{u.email} · {u.mobile}</p>
                      </td>
                      <td className="px-5 py-3.5"><Badge tone="purple">{ROLE_LABELS[u.role as StaffRole] ?? u.role}</Badge></td>
                      <td className="px-5 py-3.5 text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{u.effectivePermissions?.length ?? 0} granted</td>
                      <td className="px-5 py-3.5 text-xs" style={{ color: 'var(--a-muted)' }}>{u.lastLoginAt ? formatDate(u.lastLoginAt) : 'Never'}</td>
                      <td className="px-5 py-3.5"><Badge tone={u.isActive ? 'green' : 'red'}>{u.isActive ? 'Active' : 'Suspended'}</Badge></td>
                      <td className="px-5 py-3.5 text-right whitespace-nowrap space-x-1">
                        <button type="button" title="Permissions" onClick={() => setPermTarget(u)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Shield className="size-4" /></button>
                        <button type="button" title="Activity log" onClick={() => setActivityTarget(u)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Activity className="size-4" /></button>
                        <button type="button" title="Reset password" onClick={() => setResetTarget(u)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><KeyRound className="size-4" /></button>
                        <button type="button" className="a-btn-ghost px-2.5 py-1 text-xs" onClick={() => toggleActive.mutate(u)}>{u.isActive ? 'Suspend' : 'Activate'}</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Loaded>
      </Panel>

      <Modal wide open={creating} title="Create Staff Account" onClose={() => setCreating(false)}>
        <CreateStaffForm onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setCreating(false); }} />
      </Modal>

      <Modal wide open={Boolean(permTarget)} title={`Role & Permissions: ${permTarget?.name ?? ''}`} onClose={() => setPermTarget(null)}>
        {permTarget && <PermissionsModal user={permTarget} onDone={() => { client.invalidateQueries({ queryKey: ['admin'] }); setPermTarget(null); }} />}
      </Modal>

      <Modal open={Boolean(resetTarget)} title={`Reset Password: ${resetTarget?.name ?? ''}`} onClose={() => setResetTarget(null)}>
        {resetTarget && <StaffResetPassModal user={resetTarget} onDone={() => setResetTarget(null)} />}
      </Modal>

      <Modal wide open={Boolean(activityTarget)} title={`Activity: ${activityTarget?.name ?? ''}`} onClose={() => setActivityTarget(null)}>
        {activityTarget && <StaffActivityModal userId={activityTarget.id} />}
      </Modal>
    </div>
  );
}

function CreateStaffForm({ fixedRole, onDone }: { fixedRole?: StaffRole; onDone: () => void }) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRole>(fixedRole ?? 'academic_manager');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr('');
    setBusy(true);
    try {
      const r = await send('post', '/admin/staff', { name, email, mobile, password, role });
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
      {err && <p className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-2 text-xs text-red-300">{err}</p>}
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label className="mb-1 block text-xs font-medium">Name</label><input required className="a-input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Email</label><input required type="email" className="a-input" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Mobile (10 digits)</label><input required className="a-input" value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>
        <div><label className="mb-1 block text-xs font-medium">Password</label><input required type="password" className="a-input" placeholder="Min 8 chars, letter + number" value={password} onChange={(e) => setPassword(e.target.value)} /></div>
        {!fixedRole && (
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium">Staff Role</label>
            <select className="a-input" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
              {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
          </div>
        )}
      </div>
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-5 py-2 text-sm" disabled={busy}>{busy ? 'Creating...' : 'Create Account'}</button></div>
    </form>
  );
}

function PermissionsModal({ user, onDone }: { user: any; onDone: () => void }) {
  const toast = useToast();
  const [role, setRole] = useState<StaffRole>(user.role);
  const [custom, setCustom] = useState<Permission[]>(user.permissions ?? []);
  const [busy, setBusy] = useState(false);

  const effective = resolvePermissions(role, custom);
  const toggle = (p: Permission) => setCustom((prev) => (prev.includes(p) ? prev.filter((x) => x !== p) : [...prev, p]));

  const save = async () => {
    setBusy(true);
    try {
      const r = await send('patch', `/admin/staff/${user.id}/permissions`, { role, permissions: custom });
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
      <div>
        <label className="mb-1 block text-xs font-medium">Role</label>
        <select className="a-input" value={role} onChange={(e) => setRole(e.target.value as StaffRole)}>
          {STAFF_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
        </select>
      </div>
      <div>
        <p className="mb-2 text-xs font-medium">Effective & Custom Permissions ({effective.length} active)</p>
        <div className="a-card-2 grid max-h-64 gap-2 overflow-y-auto p-3 sm:grid-cols-2">
          {PERMISSIONS.map((p) => {
            const fromRole = effective.includes(p) && !custom.includes(p);
            return (
              <label key={p} className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
                <span className="flex items-center gap-2">
                  <input type="checkbox" className="size-4 accent-[#B84BE0]" checked={effective.includes(p)} disabled={fromRole} onChange={() => toggle(p)} />
                  <span>{p}</span>
                </span>
                {fromRole && <span className="text-[10px] text-[#c4b5fd]">role</span>}
              </label>
            );
          })}
        </div>
      </div>
      <div className="flex justify-end"><button type="button" className="a-btn-accent px-5 py-2 text-sm" disabled={busy} onClick={save}>{busy ? 'Saving...' : 'Save Permissions'}</button></div>
    </div>
  );
}

function StaffResetPassModal({ user, onDone }: { user: any; onDone: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await send('post', `/admin/staff/${user.id}/reset-password`, { password });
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
      <input type="password" required className="a-input" placeholder="New password (min 8 chars, letter + number)" value={password} onChange={(e) => setPassword(e.target.value)} />
      <div className="flex justify-end"><button type="submit" className="a-btn-accent px-4 py-2 text-sm" disabled={busy}>{busy ? 'Saving...' : 'Reset Password'}</button></div>
    </form>
  );
}

function StaffActivityModal({ userId }: { userId: string }) {
  const query = useQuery({ queryKey: ['admin', 'staff-activity', userId], queryFn: () => get<any[]>(`/admin/staff/${userId}/activity`) });
  return (
    <Loaded query={query} loading={<Skeleton className="h-40 bg-white/5" />}>
      {(logs) => !logs.length ? <Notice title="No recorded activity">Actions performed by this staff member appear here.</Notice> : (
        <ul className="max-h-72 divide-y overflow-y-auto" style={{ borderColor: 'var(--a-border)' }}>
          {logs.map((l) => (
            <li key={l.id} className="py-2.5 text-xs">
              <p className="font-semibold">{l.summary}</p>
              <p style={{ color: 'var(--a-muted)' }}>{l.action} · {formatDate(l.createdAt)}</p>
            </li>
          ))}
        </ul>
      )}
    </Loaded>
  );
}
