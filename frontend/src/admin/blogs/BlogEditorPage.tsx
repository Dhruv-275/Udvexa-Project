import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive, ArrowLeft, Calendar, CheckCircle2, ChevronDown, Clock, Eye, FolderPlus,
  Globe, ImagePlus, Loader2, Save, Send, ShieldAlert, Star, Trash2, X,
} from 'lucide-react';
import {
  calculateReadingTime, normalizeBlogSlug, normalizeBlogTags,
  type Blog, type BlogCategory, type BlogMediaItem, type BlogStatus,
} from '@/shared';
import { get, http, messageOf, send } from '@/api/client';
import { Modal } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { useAuth } from '@/context/AuthContext';
import { useToast } from '@/context/ToastContext';
import { formatDate } from '@/utils/format';
import { Badge, ConfirmDialog, Panel } from '../ui';
import { BlogCategoryManagerModal } from './BlogCategoryModal';
import { BlogRichEditor } from './BlogRichEditor';

function toLocalDateTimeInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function BlogEditorPage() {
  const { id } = useParams();
  const isNew = !id || id === 'create';
  const navigate = useNavigate();
  const client = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();

  const [postId, setPostId] = useState<string | null>(isNew ? null : id);
  const [version, setVersion] = useState<number>(1);
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [excerpt, setExcerpt] = useState('');
  const [body, setBody] = useState('');
  const [author, setAuthor] = useState(user?.name || 'Udvexa Team');
  const [category, setCategory] = useState<string>('');
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [image, setImage] = useState('');
  const [imageAlt, setImageAlt] = useState('');
  const [imageCaption, setImageCaption] = useState('');
  const [status, setStatus] = useState<BlogStatus>('draft');
  const [isFeatured, setIsFeatured] = useState(false);
  const [scheduledFor, setScheduledFor] = useState('');
  const [publishedAt, setPublishedAt] = useState<string | null>(null);
  const [metaTitle, setMetaTitle] = useState('');
  const [metaDescription, setMetaDescription] = useState('');
  const [canonicalUrl, setCanonicalUrl] = useState('');
  const [ogTitle, setOgTitle] = useState('');
  const [ogDescription, setOgDescription] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [noIndex, setNoIndex] = useState(false);

  const [dirty, setDirty] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [autosaveNote, setAutosaveNote] = useState('');
  const [uploadPct, setUploadPct] = useState<number | null>(null);
  const [draggingImg, setDraggingImg] = useState(false);
  const [mediaModalOpen, setMediaModalOpen] = useState(false);
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [seoAdvancedOpen, setSeoAdvancedOpen] = useState(false);
  const [trashConfirmOpen, setTrashConfirmOpen] = useState(false);

  const featuredFileRef = useRef<HTMLInputElement>(null);

  const postQuery = useQuery({
    queryKey: ['admin', 'blogs', 'detail', postId],
    queryFn: () => get<Blog>(`/admin/blogs/${postId}`),
    enabled: Boolean(postId) && !isNew,
  });

  const categoriesQuery = useQuery({
    queryKey: ['admin', 'blog-categories'],
    queryFn: () => get<BlogCategory[]>('/admin/blogs/categories'),
  });

  const mediaQuery = useQuery({
    queryKey: ['admin', 'blog-media'],
    queryFn: () => get<BlogMediaItem[]>('/admin/blogs/media'),
    enabled: mediaModalOpen,
  });

  const hydrateFromPost = (p: Blog) => {
    setPostId(p.id);
    setVersion(p.version ?? 1);
    setTitle(p.title);
    setSlug(p.slug);
    setSlugEdited(true);
    setExcerpt(p.excerpt ?? '');
    setBody(p.renderedHtml || p.body || '');
    setAuthor(p.author || 'Udvexa Team');
    const catId = p.category && typeof p.category === 'object' ? p.category.id : (p.category ?? '');
    setCategory(catId);
    setTags(p.tags ?? []);
    setImage(p.image ?? '');
    setImageAlt(p.imageAlt ?? '');
    setImageCaption(p.imageCaption ?? '');
    setStatus(p.status ?? (p.isPublished ? 'published' : 'draft'));
    setIsFeatured(Boolean(p.isFeatured));
    setScheduledFor(toLocalDateTimeInput(p.scheduledFor));
    setPublishedAt(p.publishedAt);
    setMetaTitle(p.metaTitle ?? '');
    setMetaDescription(p.metaDescription ?? '');
    setCanonicalUrl(p.canonicalUrl ?? '');
    setOgTitle(p.ogTitle ?? '');
    setOgDescription(p.ogDescription ?? '');
    setOgImage(p.ogImage ?? '');
    setNoIndex(Boolean(p.noIndex));
    setDirty(false);
  };

  useEffect(() => {
    if (postQuery.data) hydrateFromPost(postQuery.data);
  }, [postQuery.data]);

  // Warn before closing/reloading tab with unsaved changes
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (!dirty) return;
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [dirty]);

  // Slug availability check
  const slugCheckQuery = useQuery({
    queryKey: ['admin', 'blogs', 'check-slug', slug, postId],
    queryFn: () => get<{ available: boolean; normalized: string; reserved: boolean; suggestion: string }>(
      '/admin/blogs/check-slug',
      { slug: slug || title, excludeId: postId || undefined },
    ),
    enabled: Boolean((slug || title).trim()),
    staleTime: 2000,
  });

  const buildPayload = (targetStatus: BlogStatus, includeVersion = true) => ({
    title: title.trim(),
    slug: slug.trim() ? normalizeBlogSlug(slug) : '',
    excerpt: excerpt.trim(),
    body,
    contentFormat: 'html' as const,
    author: author.trim() || 'Udvexa Team',
    category: category || null,
    tags: normalizeBlogTags(tags),
    image: image.trim(),
    imageAlt: imageAlt.trim(),
    imageCaption: imageCaption.trim(),
    status: targetStatus,
    isPublished: targetStatus === 'published',
    isFeatured,
    scheduledFor: targetStatus === 'scheduled' && scheduledFor ? new Date(scheduledFor).toISOString() : null,
    publishedAt,
    metaTitle: metaTitle.trim(),
    metaDescription: metaDescription.trim(),
    canonicalUrl: canonicalUrl.trim(),
    ogTitle: ogTitle.trim(),
    ogDescription: ogDescription.trim(),
    ogImage: ogImage.trim(),
    noIndex,
    ...(includeVersion && postId ? { expectedVersion: version } : {}),
  });

  const parseServerErrors = (err: unknown) => {
    const details = (err as any)?.response?.data?.error?.details as { field: string; message: string }[] | undefined;
    if (Array.isArray(details) && details.length > 0) {
      const next: Record<string, string> = {};
      for (const d of details) next[d.field] = d.message;
      setFieldErrors(next);
    }
    toast(messageOf(err), 'error');
  };

  const saveMutation = useMutation({
    mutationFn: async (opts: { targetStatus: BlogStatus; silent?: boolean }) => {
      const payload = buildPayload(opts.targetStatus);
      return postId
        ? send<Blog>('put', `/admin/blogs/${postId}`, payload)
        : send<Blog>('post', '/admin/blogs', payload);
    },
    onSuccess: (res, vars) => {
      setFieldErrors({});
      const saved = res.data;
      setVersion(saved.version ?? version + 1);
      setStatus(saved.status);
      setSlug(saved.slug);
      setPublishedAt(saved.publishedAt);
      setDirty(false);
      client.invalidateQueries({ queryKey: ['admin', 'blogs'] });
      client.invalidateQueries({ queryKey: ['blogs'] });

      if (!postId) {
        setPostId(saved.id);
        navigate(`/admin/blogs/${saved.id}/edit`, { replace: true });
      }
      if (vars.silent) {
        setAutosaveNote(`Draft autosaved at ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`);
      } else {
        setAutosaveNote('');
        toast(res.message);
      }
    },
    onError: (err, vars) => {
      if (vars.silent) {
        setAutosaveNote('Autosave paused (conflict or validation error)');
      } else {
        parseServerErrors(err);
      }
    },
  });

  // Safe autosave only for existing or started drafts when title exists & user isn't currently submitting
  useEffect(() => {
    if (!dirty || status !== 'draft' || !title.trim() || saveMutation.isPending) return;
    const timer = setTimeout(() => {
      saveMutation.mutate({ targetStatus: 'draft', silent: true });
    }, 15_000);
    return () => clearTimeout(timer);
  }, [dirty, status, title, slug, excerpt, body, metaTitle, metaDescription, image, imageAlt, tags, category, isFeatured]);

  const handleFeaturedUpload = async (file: File) => {
    const form = new FormData();
    form.append('image', file);
    setUploadPct(10);
    try {
      const res = await http.post('/admin/blogs/media/upload', form, {
        timeout: 60_000,
        onUploadProgress: (ev) => {
          if (ev.total) setUploadPct(Math.round((ev.loaded / ev.total) * 100));
        },
      });
      const media = res.data.data as BlogMediaItem;
      setImage(media.url);
      if (!imageAlt.trim()) setImageAlt(file.name.replace(/\.[^.]+$/, ''));
      setDirty(true);
      setFieldErrors((prev) => ({ ...prev, image: '' }));
      client.invalidateQueries({ queryKey: ['admin', 'blog-media'] });
      toast('Featured image uploaded.');
    } catch (e) {
      toast(messageOf(e), 'error');
    } finally {
      setUploadPct(null);
    }
  };

  const openPreview = async () => {
    let targetId = postId;
    if (!targetId || dirty) {
      if (!title.trim()) {
        toast('Enter a blog title before previewing.', 'error');
        return;
      }
      try {
        const res = await saveMutation.mutateAsync({ targetStatus: status === 'published' ? 'published' : 'draft', silent: true });
        targetId = res.data.id;
      } catch (e) {
        parseServerErrors(e);
        return;
      }
    }
    try {
      const res = await send<{ url: string }>('post', `/admin/blogs/${targetId}/preview-token`);
      window.open(res.data.url, '_blank', 'noopener,noreferrer');
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  const addTag = () => {
    const next = tagDraft.split(',').map((t) => t.trim()).filter(Boolean);
    if (!next.length) return;
    setTags(normalizeBlogTags([...tags, ...next]));
    setTagDraft('');
    setDirty(true);
  };

  const softDelete = async () => {
    if (!postId) return;
    try {
      const res = await send('delete', `/admin/blogs/${postId}`);
      toast(res.message);
      client.invalidateQueries({ queryKey: ['admin', 'blogs'] });
      client.invalidateQueries({ queryKey: ['blogs'] });
      navigate('/admin/blogs');
    } catch (e) {
      toast(messageOf(e), 'error');
    }
  };

  if (!isNew && postQuery.isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-14 bg-white/5" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
          <Skeleton className="h-[540px] bg-white/5" />
          <Skeleton className="h-[540px] bg-white/5" />
        </div>
      </div>
    );
  }

  const effectiveSlug = normalizeBlogSlug(slug || title) || 'your-blog-slug';
  const effectiveMetaTitle = metaTitle || title || 'Blog Post Title';
  const effectiveMetaDesc = metaDescription || excerpt || 'Write a concise 140–160 character description to preview how this article looks on search engines.';
  const readingMins = calculateReadingTime(body);
  const slugStatus = slugCheckQuery.data;

  return (
    <div className="space-y-5 pb-14">
      {/* Top Action Bar */}
      <div
        className="sticky top-16 z-20 -mx-4 flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 backdrop-blur-md sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        style={{ background: 'var(--a-bg)', borderColor: 'var(--a-border)' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/admin/blogs" className="a-btn-ghost inline-flex items-center gap-1.5 px-3 py-2 text-xs">
            <ArrowLeft className="size-3.5" />All Blogs
          </Link>
          <Badge tone={status === 'published' ? 'green' : status === 'scheduled' ? 'amber' : status === 'archived' ? 'purple' : 'grey'}>
            {status[0].toUpperCase() + status.slice(1)}
          </Badge>
          {dirty ? (
            <span className="text-xs font-medium text-amber-300">Unsaved changes</span>
          ) : autosaveNote ? (
            <span className="text-xs" style={{ color: 'var(--a-muted)' }}>{autosaveNote}</span>
          ) : postId ? (
            <span className="text-xs" style={{ color: 'var(--a-muted)' }}>Saved · v{version}</span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => void openPreview()} disabled={saveMutation.isPending} className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs">
            <Eye className="size-3.5" />Preview
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate({ targetStatus: 'draft' })}
            disabled={saveMutation.isPending}
            className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium"
          >
            {saveMutation.isPending ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save Draft
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate({ targetStatus: 'scheduled' })}
            disabled={saveMutation.isPending || !scheduledFor}
            title={!scheduledFor ? 'Pick a schedule date & time in Publishing settings' : 'Schedule article'}
            className="a-btn-ghost inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium disabled:opacity-45"
          >
            <Calendar className="size-3.5" />Schedule
          </button>
          <button
            type="button"
            onClick={() => saveMutation.mutate({ targetStatus: 'published' })}
            disabled={saveMutation.isPending}
            className="a-btn-accent inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold"
          >
            <Send className="size-3.5" />
            {status === 'published' ? 'Update Published' : 'Publish'}
          </button>
        </div>
      </div>

      {/* Main Two-Column CMS Layout */}
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_370px] lg:items-start">
        {/* Left: Content Workspace */}
        <div className="min-w-0 space-y-5">
          <Panel className="p-5 sm:p-6">
            <div className="space-y-4">
              <div>
                <label htmlFor="blog-title" className="mb-1.5 block text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>
                  Blog Title (Primary H1 on public page) *
                </label>
                <input
                  id="blog-title"
                  value={title}
                  onChange={(e) => {
                    const v = e.target.value;
                    setTitle(v);
                    if (!slugEdited) setSlug(normalizeBlogSlug(v));
                    setDirty(true);
                    setFieldErrors((p) => ({ ...p, title: '' }));
                  }}
                  placeholder="Enter a clear, compelling blog title…"
                  className="a-input !text-xl !font-bold"
                />
                {fieldErrors.title && <p className="mt-1 text-xs text-red-400">{fieldErrors.title}</p>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>
                    Article Content *
                  </label>
                  <span className="text-xs" style={{ color: 'var(--a-muted)' }}>~{readingMins} min read</span>
                </div>
                <BlogRichEditor
                  value={body}
                  onChange={(html) => {
                    setBody(html);
                    setDirty(true);
                    setFieldErrors((p) => ({ ...p, body: '' }));
                  }}
                />
                {fieldErrors.body && <p className="mt-1.5 text-xs text-red-400">{fieldErrors.body}</p>}
              </div>

              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="blog-excerpt" className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>
                    Excerpt (Card summary)
                  </label>
                  <span className="text-xs tabular-nums" style={{ color: 'var(--a-muted)' }}>{excerpt.length} / 450</span>
                </div>
                <textarea
                  id="blog-excerpt"
                  rows={3}
                  value={excerpt}
                  onChange={(e) => { setExcerpt(e.target.value); setDirty(true); }}
                  placeholder="Short summary displayed on the public blog grid and featured cards…"
                  className="a-input text-sm"
                />
              </div>
            </div>
          </Panel>
        </div>

        {/* Right: Structured Settings Sidebar */}
        <div className="space-y-4">
          {/* 1. Publishing */}
          <Panel className="p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="!text-sm font-semibold uppercase tracking-wider">1. Publishing</h2>
              <Clock className="size-4" style={{ color: 'var(--a-muted)' }} />
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span style={{ color: 'var(--a-muted)' }}>Status</span>
                <select
                  aria-label="Blog status"
                  value={status}
                  onChange={(e) => { setStatus(e.target.value as BlogStatus); setDirty(true); }}
                  className="a-input !min-h-8 !w-auto text-xs"
                >
                  <option value="draft">Draft</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="published">Published</option>
                  <option value="archived">Archived</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block font-medium" style={{ color: 'var(--a-muted)' }}>
                  Schedule Publish Date ({Intl.DateTimeFormat().resolvedOptions().timeZone})
                </label>
                <input
                  type="datetime-local"
                  value={scheduledFor}
                  onChange={(e) => { setScheduledFor(e.target.value); setDirty(true); setFieldErrors((p) => ({ ...p, scheduledFor: '' })); }}
                  className="a-input !min-h-9 text-xs"
                />
                {fieldErrors.scheduledFor && <p className="mt-1 text-xs text-red-400">{fieldErrors.scheduledFor}</p>}
              </div>

              <label className="flex cursor-pointer items-center justify-between rounded-xl border px-3 py-2.5" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}>
                <span className="inline-flex items-center gap-2 font-medium">
                  <Star className={`size-4 ${isFeatured ? 'fill-amber-400 text-amber-400' : ''}`} />
                  Featured Article on Blog Hero
                </span>
                <input type="checkbox" checked={isFeatured} onChange={(e) => { setIsFeatured(e.target.checked); setDirty(true); }} />
              </label>

              {publishedAt && (
                <p style={{ color: 'var(--a-muted)' }}>Published: {formatDate(publishedAt)}</p>
              )}

              {postId && (
                <div className="flex flex-wrap gap-2 border-t pt-3" style={{ borderColor: 'var(--a-border)' }}>
                  <button
                    type="button"
                    onClick={() => saveMutation.mutate({ targetStatus: 'archived' })}
                    disabled={saveMutation.isPending}
                    className="a-btn-ghost inline-flex flex-1 items-center justify-center gap-1.5 py-2 text-xs"
                  >
                    <Archive className="size-3.5" />Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrashConfirmOpen(true)}
                    className="a-btn-ghost inline-flex flex-1 items-center justify-center gap-1.5 py-2 text-xs text-red-400"
                  >
                    <Trash2 className="size-3.5" />Trash
                  </button>
                </div>
              )}
            </div>
          </Panel>

          {/* 2. Featured Image */}
          <Panel className="p-5 space-y-3">
            <h2 className="!text-sm font-semibold uppercase tracking-wider">2. Featured Image *</h2>

            <div
              onDragOver={(e) => { e.preventDefault(); setDraggingImg(true); }}
              onDragLeave={() => setDraggingImg(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDraggingImg(false);
                const f = e.dataTransfer.files?.[0];
                if (f) void handleFeaturedUpload(f);
              }}
              className={`rounded-xl border border-dashed p-3 text-center transition-colors ${draggingImg ? 'border-[#B84BE0] bg-[#B84BE0]/10' : ''}`}
              style={{ borderColor: draggingImg ? '#B84BE0' : 'var(--a-border-strong)', background: 'var(--a-card-2)' }}
            >
              {image ? (
                <div className="space-y-2.5">
                  <img src={image} alt={imageAlt || 'Featured preview'} className="aspect-[16/9] w-full rounded-lg object-cover" />
                  <div className="flex flex-wrap justify-center gap-2">
                    <button type="button" onClick={() => featuredFileRef.current?.click()} className="a-btn-ghost px-3 py-1.5 text-xs">Replace</button>
                    <button type="button" onClick={() => setMediaModalOpen(true)} className="a-btn-ghost px-3 py-1.5 text-xs">Media Library</button>
                    <button type="button" onClick={() => { setImage(''); setDirty(true); }} className="a-btn-ghost px-3 py-1.5 text-xs text-red-400">Remove</button>
                  </div>
                </div>
              ) : (
                <div className="py-4 space-y-2">
                  <ImagePlus className="mx-auto size-7" style={{ color: 'var(--a-muted)' }} />
                  <p className="text-xs" style={{ color: 'var(--a-muted)' }}>Drag & drop JPG, PNG, WebP or AVIF (max 5 MB)</p>
                  <div className="flex justify-center gap-2">
                    <button type="button" onClick={() => featuredFileRef.current?.click()} className="a-btn-accent px-3 py-1.5 text-xs font-semibold">Upload Image</button>
                    <button type="button" onClick={() => setMediaModalOpen(true)} className="a-btn-ghost px-3 py-1.5 text-xs">Library</button>
                  </div>
                </div>
              )}
              <input ref={featuredFileRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" hidden onChange={(e) => { if (e.target.files?.[0]) void handleFeaturedUpload(e.target.files[0]); e.target.value = ''; }} />
              {uploadPct !== null && (
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div className="h-full bg-[#B84BE0] transition-all" style={{ width: `${uploadPct}%` }} />
                </div>
              )}
            </div>
            {fieldErrors.image && <p className="text-xs text-red-400">{fieldErrors.image}</p>}

            <div>
              <label className="mb-1 block text-xs font-medium">Featured Image Alt Text *</label>
              <input
                value={imageAlt}
                onChange={(e) => { setImageAlt(e.target.value); setDirty(true); setFieldErrors((p) => ({ ...p, imageAlt: '' })); }}
                placeholder="Describe image for screen readers & SEO"
                className="a-input !min-h-9 text-xs"
              />
              {fieldErrors.imageAlt && <p className="mt-1 text-xs text-red-400">{fieldErrors.imageAlt}</p>}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Caption (optional)</label>
              <input
                value={imageCaption}
                onChange={(e) => { setImageCaption(e.target.value); setDirty(true); }}
                placeholder="Shown beneath the hero photo"
                className="a-input !min-h-9 text-xs"
              />
            </div>
          </Panel>

          {/* 3. URL & Slug */}
          <Panel className="p-5 space-y-3">
            <h2 className="!text-sm font-semibold uppercase tracking-wider">3. URL and Slug *</h2>
            <div>
              <input
                aria-label="Blog URL slug"
                value={slug}
                onChange={(e) => { setSlug(e.target.value); setSlugEdited(true); setDirty(true); setFieldErrors((p) => ({ ...p, slug: '' })); }}
                onBlur={() => setSlug(normalizeBlogSlug(slug || title))}
                placeholder="seo-friendly-url-slug"
                className="a-input !min-h-9 text-xs font-mono"
              />
              <p className="mt-1.5 truncate text-[11px]" style={{ color: 'var(--a-muted)' }}>
                Public URL: <span className="font-semibold">/blog/{effectiveSlug}</span>
              </p>
              {slugStatus && (
                <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                  {slugStatus.reserved ? (
                    <span className="inline-flex items-center gap-1 text-red-400"><ShieldAlert className="size-3.5" />Reserved route name</span>
                  ) : slugStatus.available ? (
                    <span className="inline-flex items-center gap-1 text-emerald-300"><CheckCircle2 className="size-3.5" />Slug available</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      Already used.
                      {slugStatus.suggestion && (
                        <button type="button" onClick={() => { setSlug(slugStatus.suggestion); setSlugEdited(true); setDirty(true); }} className="underline">
                          Use {slugStatus.suggestion}
                        </button>
                      )}
                    </span>
                  )}
                </div>
              )}
              {status === 'published' && (
                <p className="mt-1 text-[11px]" style={{ color: 'var(--a-muted)' }}>
                  Editing a published slug keeps previous URLs working via redirect.
                </p>
              )}
              {fieldErrors.slug && <p className="mt-1 text-xs text-red-400">{fieldErrors.slug}</p>}
            </div>
          </Panel>

          {/* 4. SEO Settings + Live Google Preview */}
          <Panel className="p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="!text-sm font-semibold uppercase tracking-wider">4. SEO Settings *</h2>
              <Globe className="size-4" style={{ color: 'var(--a-muted)' }} />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label className="font-medium">Meta Title *</label>
                <span className={`tabular-nums ${metaTitle.length >= 45 && metaTitle.length <= 65 ? 'text-emerald-300' : ''}`} style={{ color: metaTitle.length >= 45 && metaTitle.length <= 65 ? undefined : 'var(--a-muted)' }}>
                  {metaTitle.length} chars (rec. 50–60)
                </span>
              </div>
              <div className="flex gap-1.5">
                <input
                  value={metaTitle}
                  onChange={(e) => { setMetaTitle(e.target.value); setDirty(true); setFieldErrors((p) => ({ ...p, metaTitle: '' })); }}
                  placeholder="SEO page title"
                  className="a-input !min-h-9 text-xs"
                />
                {!metaTitle && title && (
                  <button type="button" onClick={() => { setMetaTitle(title); setDirty(true); }} className="a-btn-ghost shrink-0 px-2.5 text-[11px]">Use title</button>
                )}
              </div>
              {fieldErrors.metaTitle && <p className="mt-1 text-xs text-red-400">{fieldErrors.metaTitle}</p>}
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <label className="font-medium">Meta Description *</label>
                <span className={`tabular-nums ${metaDescription.length >= 130 && metaDescription.length <= 165 ? 'text-emerald-300' : ''}`} style={{ color: metaDescription.length >= 130 && metaDescription.length <= 165 ? undefined : 'var(--a-muted)' }}>
                  {metaDescription.length} chars (rec. 140–160)
                </span>
              </div>
              <textarea
                rows={3}
                value={metaDescription}
                onChange={(e) => { setMetaDescription(e.target.value); setDirty(true); setFieldErrors((p) => ({ ...p, metaDescription: '' })); }}
                placeholder="Compelling summary shown in search results"
                className="a-input text-xs"
              />
              {!metaDescription && excerpt && (
                <button type="button" onClick={() => { setMetaDescription(excerpt.slice(0, 160)); setDirty(true); }} className="mt-1 text-[11px] text-[#c4b5fd] underline">
                  Fill from excerpt
                </button>
              )}
              {fieldErrors.metaDescription && <p className="mt-1 text-xs text-red-400">{fieldErrors.metaDescription}</p>}
            </div>

            {/* Live Google SERP Preview */}
            <div className="rounded-xl border p-3.5" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}>
              <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider" style={{ color: 'var(--a-muted)' }}>Google Search Preview</p>
              <p className="truncate text-[11px]" style={{ color: 'var(--a-muted)' }}>https://www.udvexa.com › blog › {effectiveSlug}</p>
              <p className="mt-0.5 line-clamp-1 text-sm font-semibold text-[#8ab4f8]">{effectiveMetaTitle}</p>
              <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed" style={{ color: 'var(--a-muted)' }}>{effectiveMetaDesc}</p>
            </div>

            <button
              type="button"
              onClick={() => setSeoAdvancedOpen(!seoAdvancedOpen)}
              className="flex w-full items-center justify-between text-xs font-medium"
              style={{ color: 'var(--a-muted)' }}
            >
              <span>Advanced SEO & Social Cards</span>
              <ChevronDown className={`size-4 transition-transform ${seoAdvancedOpen ? 'rotate-180' : ''}`} />
            </button>

            {seoAdvancedOpen && (
              <div className="space-y-2.5 border-t pt-3 text-xs" style={{ borderColor: 'var(--a-border)' }}>
                <div>
                  <label className="mb-1 block font-medium">Canonical URL</label>
                  <input value={canonicalUrl} onChange={(e) => { setCanonicalUrl(e.target.value); setDirty(true); }} placeholder={`https://www.udvexa.com/blog/${effectiveSlug}`} className="a-input !min-h-8 text-xs" />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Open Graph / Social Title</label>
                  <input value={ogTitle} onChange={(e) => { setOgTitle(e.target.value); setDirty(true); }} placeholder="Defaults to Meta Title" className="a-input !min-h-8 text-xs" />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Open Graph / Social Description</label>
                  <textarea rows={2} value={ogDescription} onChange={(e) => { setOgDescription(e.target.value); setDirty(true); }} placeholder="Defaults to Meta Description" className="a-input text-xs" />
                </div>
                <div>
                  <label className="mb-1 block font-medium">Open Graph Image URL</label>
                  <input value={ogImage} onChange={(e) => { setOgImage(e.target.value); setDirty(true); }} placeholder="Defaults to Featured Image" className="a-input !min-h-8 text-xs" />
                </div>
                <label className="flex cursor-pointer items-center justify-between pt-1">
                  <span>Exclude from search indexing (noindex)</span>
                  <input type="checkbox" checked={noIndex} onChange={(e) => { setNoIndex(e.target.checked); setDirty(true); }} />
                </label>
              </div>
            )}
          </Panel>

          {/* 5. Category & Tags */}
          <Panel className="p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="!text-sm font-semibold uppercase tracking-wider">5. Category & Tags</h2>
              <button type="button" onClick={() => setCatModalOpen(true)} className="inline-flex items-center gap-1 text-xs text-[#c4b5fd] hover:underline">
                <FolderPlus className="size-3.5" />Manage
              </button>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Category</label>
              <select value={category} onChange={(e) => { setCategory(e.target.value); setDirty(true); }} className="a-input !min-h-9 text-xs">
                <option value="">Uncategorized</option>
                {(categoriesQuery.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium">Tags</label>
              <div className="flex gap-1.5">
                <input
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }}
                  placeholder="Add tag & press Enter"
                  className="a-input !min-h-9 text-xs"
                />
                <button type="button" onClick={addTag} className="a-btn-ghost px-3 text-xs">Add</button>
              </div>
              {tags.length > 0 && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <span key={t} className="inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs" style={{ background: 'var(--a-card-2)', borderColor: 'var(--a-border)' }}>
                      {t}
                      <button type="button" aria-label={`Remove tag ${t}`} onClick={() => { setTags(tags.filter((x) => x !== t)); setDirty(true); }}>
                        <X className="size-3 hover:text-red-400" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          {/* 6. Author & Details */}
          <Panel className="p-5 space-y-3">
            <h2 className="!text-sm font-semibold uppercase tracking-wider">6. Author & Details</h2>
            <div>
              <label className="mb-1 block text-xs font-medium">Author Name</label>
              <input value={author} onChange={(e) => { setAuthor(e.target.value); setDirty(true); }} className="a-input !min-h-9 text-xs" />
            </div>
          </Panel>
        </div>
      </div>

      {/* Media Library Picker Modal */}
      <Modal open={mediaModalOpen} onClose={() => setMediaModalOpen(false)} title="Choose Featured Image" wide>
        {(mediaQuery.data ?? []).length === 0 ? (
          <p className="text-sm" style={{ color: 'var(--a-muted)' }}>No uploaded blog images yet. Upload an image first.</p>
        ) : (
          <div className="grid max-h-96 grid-cols-3 gap-3 overflow-y-auto sm:grid-cols-4">
            {(mediaQuery.data ?? []).map((m) => (
              <button
                key={m.assetId}
                type="button"
                onClick={() => {
                  setImage(m.url);
                  if (!imageAlt.trim()) setImageAlt(m.originalName.replace(/\.[^.]+$/, ''));
                  setDirty(true);
                  setMediaModalOpen(false);
                }}
                className="overflow-hidden rounded-xl border text-left transition-colors hover:border-[#B84BE0]"
                style={{ borderColor: 'var(--a-border)' }}
              >
                <img src={m.url} alt={m.originalName} className="aspect-video w-full object-cover" />
                <p className="truncate p-2 text-[11px]" style={{ color: 'var(--a-muted)' }}>{m.originalName}</p>
              </button>
            ))}
          </div>
        )}
      </Modal>

      <BlogCategoryManagerModal open={catModalOpen} onClose={() => setCatModalOpen(false)} />

      <ConfirmDialog
        open={trashConfirmOpen}
        onClose={() => setTrashConfirmOpen(false)}
        onConfirm={() => void softDelete()}
        title="Move blog post to Trash?"
        confirmLabel="Move to Trash"
        text="This unpublishes the article and moves it to Trash. You can restore it anytime."
      />
    </div>
  );
}
