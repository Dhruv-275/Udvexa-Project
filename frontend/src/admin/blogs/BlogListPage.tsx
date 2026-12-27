import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive, Calendar, CheckCircle2, Clock, Copy, Eye, FileText, FolderKanban,
  Globe, Pencil, Plus, RotateCcw, Send, Sparkles, Star, Trash2,
} from 'lucide-react';
import { BLOG_STATUSES, type Blog, type BlogCategory, type BlogSummaryStats } from '@/shared';
import { get, getPage, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Loaded, Notice, Skeleton } from '@/components/ui/States';
import { useToast } from '@/context/ToastContext';
import { formatDate } from '@/utils/format';
import { AdminHeader, Badge, ConfirmDialog, Pager, Panel, SearchBox, type Tone } from '../ui';
import { BlogCategoryManagerModal } from './BlogCategoryModal';

const STATUS_TONE: Record<string, Tone> = {
  published: 'green',
  draft: 'grey',
  scheduled: 'amber',
  archived: 'purple',
};

export function BlogListPage() {
  const client = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();

  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState('');
  const [category, setCategory] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sort, setSort] = useState('newest');
  const [catModalOpen, setCatModalOpen] = useState(false);

  const [deleting, setDeleting] = useState<Blog | null>(null);
  const [permanentDeleting, setPermanentDeleting] = useState<Blog | null>(null);
  const [scheduling, setScheduling] = useState<Blog | null>(null);
  const [scheduleAt, setScheduleAt] = useState('');

  const summaryQuery = useQuery({
    queryKey: ['admin', 'blogs', 'summary'],
    queryFn: () => get<BlogSummaryStats>('/admin/blogs/summary'),
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'blog-categories'],
    queryFn: () => get<BlogCategory[]>('/admin/blogs/categories'),
  });

  const query = useQuery({
    queryKey: ['admin', 'blogs', { q, page, status, category, dateFrom, dateTo, sort }],
    queryFn: () =>
      getPage<Blog>('/admin/blogs', {
        q: q || undefined,
        page,
        limit: 12,
        status: status || undefined,
        category: category || undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        sort,
      }),
  });

  const refresh = () => {
    client.invalidateQueries({ queryKey: ['admin', 'blogs'] });
    client.invalidateQueries({ queryKey: ['blogs'] });
  };

  const act = useMutation({
    mutationFn: async ({ method = 'post', url, body }: { method?: 'post' | 'delete'; url: string; body?: unknown }) =>
      send(method, url, body),
    onSuccess: (r) => {
      refresh();
      toast(r.message);
      setDeleting(null);
      setPermanentDeleting(null);
      setScheduling(null);
    },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const openPreview = async (id: string) => {
    try {
      const res = await send<{ url: string }>('post', `/admin/blogs/${id}/preview-token`);
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  const publishDue = useMutation({
    mutationFn: () => send<{ published: number }>('post', '/admin/blogs/publish-scheduled'),
    onSuccess: (r) => { refresh(); toast(r.message); },
    onError: (e) => toast(messageOf(e), 'error'),
  });

  const stats = summaryQuery.data;
  const resetFilters = () => {
    setQ(''); setStatus(''); setCategory(''); setDateFrom(''); setDateTo(''); setSort('newest'); setPage(1);
  };

  const hasFilters = Boolean(q || status || category || dateFrom || dateTo || sort !== 'newest');

  return (
    <div className="space-y-5">
      <AdminHeader title="Blog Management" subtitle="Write rich articles, optimize SEO metadata, schedule publications, and manage categories.">
        <div className="flex flex-wrap gap-2">
          {(stats?.scheduled ?? 0) > 0 && (
            <button type="button" onClick={() => publishDue.mutate()} disabled={publishDue.isPending} className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-xs">
              <Send className="size-3.5" aria-hidden />Publish Due Scheduled
            </button>
          )}
          <button type="button" onClick={() => setCatModalOpen(true)} className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-sm">
            <FolderKanban className="size-4" aria-hidden />Categories
          </button>
          <Link to="/admin/blogs/create" className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold">
            <Plus className="size-4" aria-hidden />Create Blog
          </Link>
        </div>
      </AdminHeader>

      {/* Summary KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {([
          { label: 'Total Blogs', value: stats?.total ?? 0, filter: '', icon: FileText, tone: 'text-[#c4b5fd]' },
          { label: 'Published Blogs', value: stats?.published ?? 0, filter: 'published', icon: CheckCircle2, tone: 'text-emerald-300' },
          { label: 'Draft Blogs', value: stats?.draft ?? 0, filter: 'draft', icon: Sparkles, tone: 'text-[#A5A0AE]' },
          { label: 'Scheduled Blogs', value: stats?.scheduled ?? 0, filter: 'scheduled', icon: Clock, tone: 'text-amber-300' },
        ] as const).map(({ label, value, filter, icon: Icon, tone }) => (
          <button
            key={label}
            type="button"
            onClick={() => { setStatus(filter); setPage(1); }}
            className={`a-card flex items-center justify-between p-4 text-left transition-all hover:border-[#B84BE0]/50 ${status === filter ? 'ring-2 ring-[#B84BE0]/50' : ''}`}
          >
            <div>
              <p className="text-xs font-medium" style={{ color: 'var(--a-muted)' }}>{label}</p>
              <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
            </div>
            <span className={`grid size-10 place-items-center rounded-xl bg-white/[0.06] ${tone}`}>
              <Icon className="size-5" aria-hidden />
            </span>
          </button>
        ))}
      </div>

      {/* Filters & Table */}
      <Panel>
        <div className="flex flex-wrap items-center gap-2.5 border-b p-4" style={{ borderColor: 'var(--a-border)' }}>
          <SearchBox value={q} onChange={(v) => { setQ(v); setPage(1); }} label="Search title, slug, or author" />

          <select aria-label="Filter status" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Status: all active</option>
            {BLOG_STATUSES.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
            <option value="trash">Trash ({stats?.deleted ?? 0})</option>
          </select>

          <select aria-label="Filter category" value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="">Category: all</option>
            {(categoriesQuery.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>

          <input type="date" aria-label="Published from" value={dateFrom} onChange={(e) => { setDateFrom(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-xs" title="Published from" />
          <input type="date" aria-label="Published to" value={dateTo} onChange={(e) => { setDateTo(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-xs" title="Published to" />

          <select aria-label="Sort blogs" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} className="a-input !min-h-10 !w-auto text-sm">
            <option value="newest">Sort: Newest</option>
            <option value="oldest">Sort: Oldest</option>
            <option value="title">Sort: Alphabetical</option>
            <option value="updated">Sort: Last Updated</option>
          </select>

          {hasFilters && (
            <button type="button" onClick={resetFilters} className="a-btn-ghost px-3 py-2 text-xs">
              Reset filters
            </button>
          )}
        </div>

        <Loaded query={query} loading={<div className="p-5 space-y-3">{[1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-14 bg-white/5" />)}</div>}>
          {({ items, meta }) => items.length === 0 ? (
            <div className="p-6">
              <Notice title={status === 'trash' ? 'Trash is empty' : 'No blog posts match'}>
                {status === 'trash'
                  ? 'Deleted blog posts appear here and can be restored.'
                  : 'Create your first SEO-ready blog post or reset your filters.'}
              </Notice>
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b text-xs uppercase tracking-wider" style={{ borderColor: 'var(--a-border)', color: 'var(--a-muted)', background: 'var(--a-card-2)' }}>
                      <th className="px-4 py-3.5">Article</th>
                      <th className="px-4 py-3.5">Category</th>
                      <th className="px-4 py-3.5">Author</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Published</th>
                      <th className="px-4 py-3.5">Updated</th>
                      <th className="px-4 py-3.5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--a-border)' }}>
                    {items.map((b) => {
                      const catObj = b.category && typeof b.category === 'object' ? b.category : null;
                      const isTrash = Boolean(b.deletedAt);
                      return (
                        <tr key={b.id} className="transition-colors hover:bg-white/[0.03]">
                          <td className="px-4 py-3.5">
                            <div className="flex items-center gap-3">
                              {b.image ? (
                                <img src={b.image} alt={b.imageAlt || b.title} className="size-11 shrink-0 rounded-lg border object-cover" style={{ borderColor: 'var(--a-border)' }} />
                              ) : (
                                <span className="grid size-11 shrink-0 place-items-center rounded-lg border text-xs" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)', color: 'var(--a-muted)' }}>
                                  <FileText className="size-4" />
                                </span>
                              )}
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <button type="button" onClick={() => navigate(`/admin/blogs/${b.id}/edit`)} className="truncate text-left font-semibold hover:text-[#B84BE0]" style={{ maxWidth: '300px' }}>
                                    {b.title}
                                  </button>
                                  {b.isFeatured && <Star className="size-3.5 shrink-0 fill-amber-400 text-amber-400" aria-label="Featured" />}
                                </div>
                                <p className="truncate text-xs" style={{ color: 'var(--a-muted)', maxWidth: '300px' }}>
                                  /blog/{b.slug} · {b.readingTimeMinutes ?? 1} min read
                                </p>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs">
                            {catObj ? <Badge tone="blue">{catObj.name}</Badge> : <span style={{ color: 'var(--a-muted)' }}>Uncategorized</span>}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs">{b.author}</td>
                          <td className="px-4 py-3.5 whitespace-nowrap">
                            {isTrash ? (
                              <Badge tone="red">Trash</Badge>
                            ) : (
                              <Badge tone={STATUS_TONE[b.status] ?? 'grey'}>{b.status[0].toUpperCase() + b.status.slice(1)}</Badge>
                            )}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs" style={{ color: 'var(--a-muted)' }}>
                            {b.status === 'scheduled' && b.scheduledFor
                              ? `Sched: ${formatDate(b.scheduledFor)}`
                              : b.publishedAt ? formatDate(b.publishedAt) : '—'}
                          </td>
                          <td className="px-4 py-3.5 whitespace-nowrap text-xs" style={{ color: 'var(--a-muted)' }}>
                            {formatDate(b.updatedAt)}
                          </td>
                          <td className="px-4 py-3.5 text-right whitespace-nowrap">
                            {isTrash ? (
                              <div className="inline-flex items-center gap-1">
                                <button type="button" title="Restore as draft" onClick={() => act.mutate({ url: `/admin/blogs/${b.id}/restore` })} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-emerald-300 hover:bg-white/10">
                                  <RotateCcw className="size-3.5" />Restore
                                </button>
                                <button type="button" title="Delete permanently" onClick={() => setPermanentDeleting(b)} className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-400 hover:bg-white/10">
                                  <Trash2 className="size-3.5" />Delete forever
                                </button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-0.5">
                                <button type="button" title="Edit" onClick={() => navigate(`/admin/blogs/${b.id}/edit`)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Pencil className="size-4" /></button>
                                <button type="button" title="Preview" onClick={() => void openPreview(b.id)} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Eye className="size-4" /></button>
                                {b.status === 'published' ? (
                                  <button type="button" title="Move to draft (Unpublish)" onClick={() => act.mutate({ url: `/admin/blogs/${b.id}/unpublish` })} className="inline-grid size-8 place-items-center rounded-lg text-amber-300 hover:bg-white/10"><Globe className="size-4" /></button>
                                ) : (
                                  <button type="button" title="Publish now" onClick={() => act.mutate({ url: `/admin/blogs/${b.id}/publish` })} className="inline-grid size-8 place-items-center rounded-lg text-emerald-300 hover:bg-white/10"><Send className="size-4" /></button>
                                )}
                                <button type="button" title="Schedule" onClick={() => { setScheduling(b); setScheduleAt(''); }} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Calendar className="size-4" /></button>
                                <button type="button" title="Duplicate" onClick={() => act.mutate({ url: `/admin/blogs/${b.id}/duplicate` })} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Copy className="size-4" /></button>
                                {b.status !== 'archived' && (
                                  <button type="button" title="Archive" onClick={() => act.mutate({ url: `/admin/blogs/${b.id}/archive` })} className="inline-grid size-8 place-items-center rounded-lg hover:bg-white/10"><Archive className="size-4" /></button>
                                )}
                                <button type="button" title="Move to Trash" onClick={() => setDeleting(b)} className="inline-grid size-8 place-items-center rounded-lg text-red-400 hover:bg-white/10"><Trash2 className="size-4" /></button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <Pager meta={meta} onPage={setPage} />
            </>
          )}
        </Loaded>
      </Panel>

      <BlogCategoryManagerModal open={catModalOpen} onClose={() => setCatModalOpen(false)} />

      <Modal open={Boolean(scheduling)} onClose={() => setScheduling(null)} title="Schedule Blog Publication">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!scheduling || !scheduleAt) return;
            act.mutate({ url: `/admin/blogs/${scheduling.id}/schedule`, body: { scheduledFor: new Date(scheduleAt).toISOString() } });
          }}
        >
          <p className="text-sm" style={{ color: 'var(--a-muted)' }}>
            Choose when <strong>{scheduling?.title}</strong> should automatically publish. Times use your local timezone ({Intl.DateTimeFormat().resolvedOptions().timeZone}).
          </p>
          <div>
            <label className="mb-1 block text-xs font-medium">Publish Date & Time</label>
            <input required type="datetime-local" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} className="a-input text-sm" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setScheduling(null)} className="a-btn-ghost px-4 py-2 text-xs">Cancel</button>
            <button type="submit" disabled={act.isPending || !scheduleAt} className="a-btn-accent px-4 py-2 text-xs font-semibold">Confirm Schedule</button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleting)}
        onClose={() => setDeleting(null)}
        onConfirm={() => deleting && act.mutate({ method: 'delete', url: `/admin/blogs/${deleting.id}` })}
        busy={act.isPending}
        title="Move blog post to Trash?"
        confirmLabel="Move to Trash"
        text={`"${deleting?.title}" will be unpublished and moved to Trash. You can restore it anytime from the Trash filter.`}
      />

      <ConfirmDialog
        open={Boolean(permanentDeleting)}
        onClose={() => setPermanentDeleting(null)}
        onConfirm={() => permanentDeleting && act.mutate({ method: 'delete', url: `/admin/blogs/${permanentDeleting.id}?permanent=1` })}
        busy={act.isPending}
        title="Permanently delete blog post?"
        confirmLabel="Delete Forever"
        text={`Permanently deleting "${permanentDeleting?.title}" cannot be undone.`}
      />
    </div>
  );
}
