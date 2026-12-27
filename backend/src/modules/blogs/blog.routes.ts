import { createReadStream } from 'node:fs';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import {
  BLOG_STATUSES,
  blogCategorySchema,
  blogSchema,
  normalizeBlogSlug,
  normalizeBlogTags,
} from '../../shared/index.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Course } from '../catalogue/catalogue.models.js';
import { Blog, BlogCategory, BlogMedia } from './blog.model.js';
import { processBlogBodyForRender, sanitizeBlogHtml } from './blog.sanitize.js';
import {
  buildBlogSitemapXml,
  bumpBlogCacheVersion,
  createBlogPreviewToken,
  deleteBlogMediaSafely,
  ensureUniqueBlogSlug,
  getBlogCacheVersion,
  getCachedBlogResponse,
  publishDueScheduledBlogs,
  resolveSafeBlogMediaPath,
  setCachedBlogResponse,
  storeBlogImage,
  validatePublishReadiness,
  verifyBlogPreviewToken,
} from './blog.service.js';

export const blogPublicRoutes = Router();
export const blogMediaPublicRoutes = Router();
export const adminBlogRoutes = Router();

const PUBLIC_WHERE = { status: 'published', isPublished: true, deletedAt: null };

function formatPublicPost(doc: any, extras: Record<string, unknown> = {}) {
  const obj = typeof doc.toJSON === 'function' ? doc.toJSON() : { ...doc };
  const processed = processBlogBodyForRender(obj.body ?? '', obj.contentFormat ?? 'html');
  return {
    ...obj,
    renderedHtml: processed.html,
    toc: processed.toc,
    readingTimeMinutes: obj.readingTimeMinutes || processed.readingTimeMinutes,
    ...extras,
  };
}

/* ---------- Public Media Serving for Local Blog Images ---------- */
blogMediaPublicRoutes.get('/blog-image/:assetId', (req, res) => {
  const assetId = String(req.params.assetId);
  const filePath = resolveSafeBlogMediaPath(assetId);
  if (!filePath) throw notFound('Image');
  const ext = assetId.split('.').pop()?.toLowerCase();
  const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'avif' ? 'image/avif' : 'image/jpeg';
  res.set({
    'Content-Type': mime,
    'Cache-Control': 'public, max-age=31536000, immutable',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(filePath).pipe(res);
});

/* ---------- Public Blog Routes ---------- */
blogPublicRoutes.get('/sitemap.xml', async (_req, res) => {
  const xml = await buildBlogSitemapXml();
  res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
  res.send(xml);
});

blogPublicRoutes.get('/categories', async (_req, res) => {
  const key = 'pub:categories';
  const cached = getCachedBlogResponse<any[]>(key);
  if (cached) return ok(res, cached);

  const [cats, counts] = await Promise.all([
    BlogCategory.find().sort({ order: 1, name: 1 }),
    Blog.aggregate([
      { $match: { ...PUBLIC_WHERE, category: { $ne: null } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ]);
  const map = new Map(counts.map((c: any) => [String(c._id), c.count as number]));
  const items = cats.map((c: any) => ({ ...c.toJSON(), postCount: map.get(String(c._id)) ?? 0 }));
  setCachedBlogResponse(key, items);
  ok(res, items);
});

blogPublicRoutes.get('/meta', async (_req, res) => {
  const key = 'pub:meta';
  const cached = getCachedBlogResponse<any>(key);
  if (cached) return ok(res, cached);

  const [cats, counts, tagAgg, featured] = await Promise.all([
    BlogCategory.find().sort({ order: 1, name: 1 }),
    Blog.aggregate([
      { $match: { ...PUBLIC_WHERE, category: { $ne: null } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
    Blog.aggregate([
      { $match: PUBLIC_WHERE },
      { $unwind: '$tags' },
      { $group: { _id: '$tags', count: { $sum: 1 } } },
      { $sort: { count: -1, _id: 1 } },
      { $limit: 30 },
    ]),
    Blog.findOne({ ...PUBLIC_WHERE, isFeatured: true })
      .populate({ path: 'category', select: 'name slug' })
      .sort({ publishedAt: -1 }),
  ]);

  const catCounts = new Map(counts.map((c: any) => [String(c._id), c.count as number]));
  const categories = cats.map((c: any) => ({ ...c.toJSON(), postCount: catCounts.get(String(c._id)) ?? 0 }));
  const tags = tagAgg.map((t: any) => ({ tag: t._id as string, count: t.count as number }));
  const payload = {
    categories,
    tags,
    featured: featured ? featured.toJSON() : null,
  };
  setCachedBlogResponse(key, payload);
  ok(res, payload);
});

blogPublicRoutes.get('/preview/:token', async (req, res) => {
  const verified = verifyBlogPreviewToken(String(req.params.token));
  if (!verified) throw new AppError(401, 'INVALID_PREVIEW_TOKEN', 'This preview link has expired or is invalid.');
  const post = await Blog.findOne({ _id: verified.blogId, deletedAt: null }).populate({ path: 'category', select: 'name slug' });
  if (!post) throw notFound('Article');
  res.set('Cache-Control', 'private, no-store');
  res.set('X-Robots-Tag', 'noindex, nofollow');
  const enriched = formatPublicPost(post, { preview: true });
  ok(res, {
    ...enriched,
    related: [],
    previous: null,
    next: null,
  });
});

blogPublicRoutes.get('/', async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 9));
  const q = queryString(req.query.q);
  const category = queryString(req.query.category);
  const tag = queryString(req.query.tag);
  const sortKey = queryString(req.query.sort) || 'newest';
  const featured = queryString(req.query.featured);

  const cacheKey = `pub:list:${getBlogCacheVersion()}:${page}:${limit}:${q}:${category}:${tag}:${sortKey}:${featured}`;
  const cached = getCachedBlogResponse<{ items: any[]; meta: any }>(cacheKey);
  if (cached) {
    return ok(res, cached.items, 'OK', cached.meta);
  }

  const where: Record<string, unknown> = { ...PUBLIC_WHERE };
  if (featured === 'true') where.isFeatured = true;
  if (category) {
    if (isValidObjectId(category)) {
      where.category = category;
    } else {
      const cat = await BlogCategory.findOne({ slug: category.toLowerCase() }).select('_id');
      if (!cat) {
        return ok(res, [], 'OK', { page, limit, total: 0, totalPages: 1 });
      }
      where.category = cat._id;
    }
  }
  if (tag) where.tags = new RegExp(`^${escapeRegex(tag)}$`, 'i');
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ title: rx }, { excerpt: rx }, { body: rx }, { tags: rx }, { author: rx }];
  }

  const sort: Record<string, 1 | -1> = sortKey === 'oldest'
    ? { publishedAt: 1, createdAt: 1 }
    : sortKey === 'title'
      ? { title: 1 }
      : { publishedAt: -1, createdAt: -1 };

  const [items, total] = await Promise.all([
    Blog.find(where)
      .select('-redirectSlugs -deletedAt -archivedAt')
      .populate({ path: 'category', select: 'name slug' })
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit),
    Blog.countDocuments(where),
  ]);

  const meta = { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  setCachedBlogResponse(cacheKey, { items, meta });
  ok(res, items, 'OK', meta);
});

blogPublicRoutes.get('/:slug', async (req, res) => {
  const slug = String(req.params.slug).toLowerCase();
  const cacheKey = `pub:detail:${getBlogCacheVersion()}:${slug}`;
  const cached = getCachedBlogResponse<any>(cacheKey);
  if (cached) return ok(res, cached);

  let redirectedFrom: string | undefined;
  let post = await Blog.findOne({ ...PUBLIC_WHERE, slug }).populate({ path: 'category', select: 'name slug' });
  if (!post) {
    post = await Blog.findOne({ ...PUBLIC_WHERE, redirectSlugs: slug }).populate({ path: 'category', select: 'name slug' });
    if (post) redirectedFrom = slug;
  }
  if (!post) throw notFound('Article');

  const relatedOr: Record<string, unknown>[] = [];
  if (post.category?._id ?? post.category) relatedOr.push({ category: post.category?._id ?? post.category });
  if (Array.isArray(post.tags) && post.tags.length > 0) relatedOr.push({ tags: { $in: post.tags } });

  const [related, previous, next] = await Promise.all([
    relatedOr.length
      ? Blog.find({ ...PUBLIC_WHERE, _id: { $ne: post._id }, $or: relatedOr })
        .select('title slug excerpt image imageAlt author publishedAt readingTimeMinutes category tags')
        .populate({ path: 'category', select: 'name slug' })
        .sort({ publishedAt: -1 })
        .limit(3)
      : Promise.resolve([]),
    post.publishedAt
      ? Blog.findOne({ ...PUBLIC_WHERE, _id: { $ne: post._id }, publishedAt: { $lt: post.publishedAt } })
        .select('title slug')
        .sort({ publishedAt: -1 })
      : Promise.resolve(null),
    post.publishedAt
      ? Blog.findOne({ ...PUBLIC_WHERE, _id: { $ne: post._id }, publishedAt: { $gt: post.publishedAt } })
        .select('title slug')
        .sort({ publishedAt: 1 })
      : Promise.resolve(null),
  ]);

  const enriched = formatPublicPost(post, {
    related,
    previous: previous ? { id: previous.id, title: previous.title, slug: previous.slug } : null,
    next: next ? { id: next.id, title: next.title, slug: next.slug } : null,
    ...(redirectedFrom ? { redirectedFrom } : {}),
  });
  setCachedBlogResponse(cacheKey, enriched);
  ok(res, enriched);
});

/* ---------- Admin Blog Management Routes (content.manage) ---------- */
const blogImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'INVALID_FILE_TYPE', 'Choose a JPG, PNG, WebP, or AVIF image.'));
  },
}).single('image');

adminBlogRoutes.get('/summary', async (_req, res) => {
  const [counts, deleted] = await Promise.all([
    Blog.aggregate([
      { $match: { deletedAt: null } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]),
    Blog.countDocuments({ deletedAt: { $ne: null } }),
  ]);
  const byStatus = new Map(counts.map((c: any) => [String(c._id), c.count as number]));
  const published = byStatus.get('published') ?? 0;
  const draft = byStatus.get('draft') ?? 0;
  const scheduled = byStatus.get('scheduled') ?? 0;
  const archived = byStatus.get('archived') ?? 0;
  ok(res, {
    total: published + draft + scheduled + archived,
    published,
    draft,
    scheduled,
    archived,
    deleted,
  });
});

adminBlogRoutes.get('/check-slug', async (req, res) => {
  const raw = queryString(req.query.slug) || queryString(req.query.title);
  const excludeId = queryString(req.query.excludeId);
  const normalized = normalizeBlogSlug(raw);
  if (!normalized) {
    return ok(res, { available: false, normalized: '', reserved: false, suggestion: '' });
  }
  const reserved = ['admin', 'login', 'register', 'new', 'create', 'edit', 'preview', 'category', 'categories', 'tag', 'tags', 'search', 'page', 'sitemap', 'rss', 'feed', 'api', 'media'].includes(normalized);
  const excludeQuery = excludeId && isValidObjectId(excludeId) ? { _id: { $ne: excludeId } } : {};
  const existing = await Blog.findOne({ ...excludeQuery, slug: normalized }).select('_id');
  const available = !reserved && !existing;
  const suggestion = available ? normalized : await ensureUniqueBlogSlug(normalized, normalized, excludeId, false);
  ok(res, { available, normalized, reserved, suggestion });
});

adminBlogRoutes.get('/internal-targets', async (req, res) => {
  const q = queryString(req.query.q);
  const rx = q ? new RegExp(escapeRegex(q), 'i') : null;
  const [blogs, courses] = await Promise.all([
    Blog.find({ ...PUBLIC_WHERE, ...(rx ? { $or: [{ title: rx }, { slug: rx }] } : {}) })
      .select('title slug')
      .sort({ publishedAt: -1 })
      .limit(20),
    Course.find({ isPublished: true, ...(rx ? { $or: [{ title: rx }, { slug: rx }] } : {}) })
      .populate({ path: 'category', select: 'slug' })
      .select('title slug category')
      .sort({ order: 1 })
      .limit(20),
  ]);
  const staticPages = [
    { label: 'Home', url: '/', kind: 'Page' },
    { label: 'All Courses', url: '/courses', kind: 'Page' },
    { label: 'USAT Scholarship', url: '/usat', kind: 'Page' },
    { label: 'About Udvexa', url: '/about', kind: 'Page' },
    { label: 'Results & Achievements', url: '/results', kind: 'Page' },
    { label: 'Our Faculty', url: '/faculty', kind: 'Page' },
    { label: 'Blog Index', url: '/blog', kind: 'Page' },
    { label: 'Contact Us', url: '/contact', kind: 'Page' },
  ].filter((p) => !rx || rx.test(p.label) || rx.test(p.url));

  ok(res, [
    ...staticPages,
    ...blogs.map((b: any) => ({ label: b.title, url: `/blog/${b.slug}`, kind: 'Blog' })),
    ...courses.map((c: any) => ({ label: c.title, url: `/courses/${c.category?.slug ?? 'all'}/${c.slug}`, kind: 'Course' })),
  ]);
});

/* ---------- Blog Categories ---------- */
adminBlogRoutes.get('/categories', async (_req, res) => {
  const [cats, counts] = await Promise.all([
    BlogCategory.find().sort({ order: 1, name: 1 }),
    Blog.aggregate([
      { $match: { deletedAt: null, category: { $ne: null } } },
      { $group: { _id: '$category', count: { $sum: 1 } } },
    ]),
  ]);
  const map = new Map(counts.map((c: any) => [String(c._id), c.count as number]));
  ok(res, cats.map((c: any) => ({ ...c.toJSON(), postCount: map.get(String(c._id)) ?? 0 })));
});

adminBlogRoutes.post('/categories', validate(blogCategorySchema), async (req, res) => {
  const name = req.body.name.trim();
  const baseSlug = normalizeBlogSlug(req.body.slug || name) || 'category';
  const dup = await BlogCategory.findOne({ $or: [{ slug: baseSlug }, { name: new RegExp(`^${escapeRegex(name)}$`, 'i') }] });
  if (dup) throw new AppError(409, 'DUPLICATE', 'A blog category with that name or slug already exists.');
  const cat = await BlogCategory.create({ ...req.body, name, slug: baseSlug });
  bumpBlogCacheVersion();
  created(res, cat, 'Category created.');
});

adminBlogRoutes.put('/categories/:id', validate(blogCategorySchema), async (req, res) => {
  const id = String(req.params.id);
  const cat = isValidObjectId(id) ? await BlogCategory.findById(id) : null;
  if (!cat) throw notFound('Category');
  const name = req.body.name.trim();
  const baseSlug = normalizeBlogSlug(req.body.slug || name) || cat.slug;
  const dup = await BlogCategory.findOne({ _id: { $ne: cat._id }, $or: [{ slug: baseSlug }, { name: new RegExp(`^${escapeRegex(name)}$`, 'i') }] });
  if (dup) throw new AppError(409, 'DUPLICATE', 'Another category already uses that name or slug.');
  cat.set({ ...req.body, name, slug: baseSlug });
  await cat.save();
  bumpBlogCacheVersion();
  ok(res, cat, 'Category saved.');
});

adminBlogRoutes.delete('/categories/:id', async (req, res) => {
  const id = String(req.params.id);
  const cat = isValidObjectId(id) ? await BlogCategory.findById(id) : null;
  if (!cat) throw notFound('Category');
  await Blog.updateMany({ category: cat._id }, { $set: { category: null } });
  await cat.deleteOne();
  bumpBlogCacheVersion();
  ok(res, null, 'Category deleted.');
});

/* ---------- Blog Media Library & Upload ---------- */
adminBlogRoutes.get('/media', async (_req, res) => {
  const items = await BlogMedia.find().sort({ createdAt: -1 }).limit(80);
  ok(res, items);
});

adminBlogRoutes.post(
  '/media/upload',
  (req, res, next) => {
    blogImageUpload(req, res, (err: any) =>
      next(err?.code === 'LIMIT_FILE_SIZE' ? new AppError(400, 'UPLOAD_ERROR', 'Choose an image smaller than 5 MB.') : err),
    );
  },
  async (req, res) => {
    if (!req.file) throw new AppError(400, 'UPLOAD_ERROR', 'Choose an image to upload.');
    const media = await storeBlogImage(req.file, req.user!.id);
    await recordAudit({
      req, action: 'blog.media_upload', resourceType: 'blog_media', resourceId: media.assetId,
      summary: `Uploaded blog image "${media.originalName}"`,
    });
    created(res, media, 'Image uploaded.');
  },
);

adminBlogRoutes.delete('/media/:assetId', async (req, res) => {
  await deleteBlogMediaSafely(String(req.params.assetId));
  ok(res, null, 'Image removed.');
});

adminBlogRoutes.post('/publish-scheduled', async (_req, res) => {
  const published = await publishDueScheduledBlogs();
  ok(res, { published }, `Published ${published} scheduled blog(s).`);
});

/* ---------- Admin Blog CRUD & Workflow ---------- */
adminBlogRoutes.get('/', async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const q = queryString(req.query.q);
  const status = queryString(req.query.status);
  const category = queryString(req.query.category);
  const dateFrom = queryString(req.query.dateFrom);
  const dateTo = queryString(req.query.dateTo);
  const sortKey = queryString(req.query.sort) || 'newest';

  const where: Record<string, unknown> = {};
  if (status === 'trash') {
    where.deletedAt = { $ne: null };
  } else {
    where.deletedAt = null;
    if (status && (BLOG_STATUSES as readonly string[]).includes(status)) where.status = status;
  }

  if (category && isValidObjectId(category)) where.category = category;
  if (dateFrom || dateTo) {
    const dateRange: Record<string, Date> = {};
    if (dateFrom) {
      const d = new Date(dateFrom);
      if (!Number.isNaN(d.getTime())) dateRange.$gte = d;
    }
    if (dateTo) {
      const d = new Date(dateTo);
      if (!Number.isNaN(d.getTime())) {
        d.setHours(23, 59, 59, 999);
        dateRange.$lte = d;
      }
    }
    if (Object.keys(dateRange).length > 0) where.publishedAt = dateRange;
  }
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ title: rx }, { slug: rx }, { author: rx }, { tags: rx }];
  }

  const sort: Record<string, 1 | -1> = sortKey === 'oldest'
    ? { createdAt: 1 }
    : sortKey === 'title'
      ? { title: 1 }
      : sortKey === 'updated'
        ? { updatedAt: -1 }
        : { updatedAt: -1, createdAt: -1 };

  const [items, total] = await Promise.all([
    Blog.find(where)
      .select('-body')
      .populate({ path: 'category', select: 'name slug' })
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(limit),
    Blog.countDocuments(where),
  ]);

  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminBlogRoutes.get('/:id', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id).populate({ path: 'category', select: 'name slug' }) : null;
  if (!doc) throw notFound('Blog post');
  ok(res, formatPublicPost(doc));
});

async function prepareBlogPayload(rawBody: any, req: any, existing: any | null) {
  const b = { ...rawBody };
  const format: 'html' | 'markdown' = b.contentFormat === 'markdown' ? 'markdown' : 'html';
  const sanitized = sanitizeBlogHtml(b.body ?? '', format);
  const processed = processBlogBodyForRender(sanitized, 'html');
  const tags = normalizeBlogTags(b.tags ?? []);

  let status = b.status ?? (b.isPublished ? 'published' : existing?.status ?? 'draft');
  if (b.isPublished && status === 'draft') status = 'published';
  const isPublished = status === 'published';

  const manualSlug = typeof b.slug === 'string' && b.slug.trim() && (!existing || b.slug.trim() !== existing.slug);
  const slug = await ensureUniqueBlogSlug(b.slug ?? '', b.title ?? '', existing?.id, Boolean(manualSlug));

  let categoryId: string | null = null;
  if (b.category && isValidObjectId(b.category)) {
    const exists = await BlogCategory.exists({ _id: b.category });
    if (!exists) throw new AppError(422, 'VALIDATION_ERROR', 'Choose a valid blog category.', [{ field: 'category', message: 'Invalid category' }]);
    categoryId = b.category;
  }

  let scheduledFor: Date | null = b.scheduledFor ? new Date(b.scheduledFor) : null;
  if (scheduledFor && Number.isNaN(scheduledFor.getTime())) scheduledFor = null;

  let publishedAt: Date | null = existing?.publishedAt ?? null;
  if (status === 'published') {
    publishedAt = b.publishedAt ? new Date(b.publishedAt) : (existing?.publishedAt ?? new Date());
    scheduledFor = null;
  } else if (status !== 'scheduled') {
    scheduledFor = null;
  }

  const nextData: Record<string, any> = {
    title: b.title.trim(),
    slug,
    excerpt: (b.excerpt ?? '').trim(),
    body: sanitized,
    contentFormat: 'html',
    author: (b.author ?? '').trim() || existing?.author || req.user?.name || 'Udvexa Team',
    authorId: existing?.authorId ?? req.user?._id ?? null,
    category: categoryId,
    tags,
    image: (b.image ?? '').trim(),
    imageAlt: (b.imageAlt ?? '').trim(),
    imageCaption: (b.imageCaption ?? '').trim(),
    status,
    isPublished,
    isFeatured: Boolean(b.isFeatured),
    publishedAt,
    scheduledFor,
    archivedAt: status === 'archived' ? (existing?.archivedAt ?? new Date()) : null,
    metaTitle: (b.metaTitle ?? '').trim(),
    metaDescription: (b.metaDescription ?? '').trim(),
    canonicalUrl: (b.canonicalUrl ?? '').trim(),
    ogTitle: (b.ogTitle ?? '').trim(),
    ogDescription: (b.ogDescription ?? '').trim(),
    ogImage: (b.ogImage ?? '').trim(),
    noIndex: Boolean(b.noIndex),
    readingTimeMinutes: processed.readingTimeMinutes,
  };

  if (status === 'published' || status === 'scheduled') {
    validatePublishReadiness({ ...nextData, scheduledFor });
  }

  // Preserve old public slug for redirect if a published post's slug changes
  if (existing && (existing.status === 'published' || existing.isPublished) && existing.slug !== slug) {
    const prevRedirects = Array.isArray(existing.redirectSlugs) ? existing.redirectSlugs : [];
    nextData.redirectSlugs = [...new Set([...prevRedirects, existing.slug].filter((s) => s && s !== slug))];
  } else if (existing?.redirectSlugs) {
    nextData.redirectSlugs = existing.redirectSlugs.filter((s: string) => s !== slug);
  }

  return nextData;
}

adminBlogRoutes.post('/', validate(blogSchema), async (req, res) => {
  const payload = await prepareBlogPayload(req.body, req, null);
  const doc = await Blog.create({ ...payload, version: 1 });
  bumpBlogCacheVersion();
  await recordAudit({
    req, action: 'blog.create', resourceType: 'blog', resourceId: doc.id,
    summary: `Created blog "${doc.title}" (${doc.status})`,
  });
  const populated = await Blog.findById(doc._id).populate({ path: 'category', select: 'name slug' });
  created(res, formatPublicPost(populated), 'Blog post created.');
});

const updateBlogHandler = async (req: any, res: any) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');

  if (req.body.expectedVersion !== undefined && doc.version !== req.body.expectedVersion) {
    throw new AppError(409, 'STALE_VERSION', 'A newer version of this post was saved elsewhere. Refresh before saving.');
  }

  const payload = await prepareBlogPayload(req.body, req, doc);
  doc.set({ ...payload, version: (doc.version ?? 1) + 1 });
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({
    req, action: 'blog.update', resourceType: 'blog', resourceId: doc.id,
    summary: `Updated blog "${doc.title}" (${doc.status})`,
  });
  const populated = await Blog.findById(doc._id).populate({ path: 'category', select: 'name slug' });
  ok(res, formatPublicPost(populated), 'Blog post saved.');
};

adminBlogRoutes.put('/:id', validate(blogSchema), updateBlogHandler);
adminBlogRoutes.patch('/:id', validate(blogSchema), updateBlogHandler);

adminBlogRoutes.post('/:id/publish', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');

  validatePublishReadiness({
    title: doc.title,
    slug: doc.slug,
    metaTitle: doc.metaTitle,
    metaDescription: doc.metaDescription,
    body: doc.body,
    image: doc.image,
    imageAlt: doc.imageAlt,
    status: 'published',
  });

  doc.status = 'published';
  doc.isPublished = true;
  doc.archivedAt = null;
  doc.scheduledFor = null;
  doc.publishedAt = doc.publishedAt ?? new Date();
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.publish', resourceType: 'blog', resourceId: doc.id, summary: `Published blog "${doc.title}"` });
  ok(res, formatPublicPost(doc), 'Blog post published.');
});

adminBlogRoutes.post('/:id/unpublish', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');
  doc.status = 'draft';
  doc.isPublished = false;
  doc.scheduledFor = null;
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.unpublish', resourceType: 'blog', resourceId: doc.id, summary: `Unpublished blog "${doc.title}"` });
  ok(res, formatPublicPost(doc), 'Moved blog post to drafts.');
});

adminBlogRoutes.post('/:id/schedule', validate(z.object({ scheduledFor: z.string().min(1, 'Choose a future date and time') })), async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');
  const dt = new Date(req.body.scheduledFor);
  validatePublishReadiness({
    title: doc.title,
    slug: doc.slug,
    metaTitle: doc.metaTitle,
    metaDescription: doc.metaDescription,
    body: doc.body,
    image: doc.image,
    imageAlt: doc.imageAlt,
    status: 'scheduled',
    scheduledFor: dt,
  });
  doc.status = 'scheduled';
  doc.isPublished = false;
  doc.archivedAt = null;
  doc.scheduledFor = dt;
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.schedule', resourceType: 'blog', resourceId: doc.id, summary: `Scheduled blog "${doc.title}" for ${dt.toISOString()}` });
  ok(res, formatPublicPost(doc), 'Blog post scheduled.');
});

adminBlogRoutes.post('/:id/archive', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');
  doc.status = 'archived';
  doc.isPublished = false;
  doc.scheduledFor = null;
  doc.archivedAt = new Date();
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.archive', resourceType: 'blog', resourceId: doc.id, summary: `Archived blog "${doc.title}"` });
  ok(res, formatPublicPost(doc), 'Blog post archived.');
});

adminBlogRoutes.post('/:id/duplicate', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc || doc.deletedAt) throw notFound('Blog post');
  const title = `${doc.title} (Copy)`.slice(0, 200);
  const slug = await ensureUniqueBlogSlug(`${doc.slug}-copy`, title);
  const copy = await Blog.create({
    title,
    slug,
    excerpt: doc.excerpt,
    body: doc.body,
    contentFormat: doc.contentFormat,
    author: req.user?.name ?? doc.author,
    authorId: req.user?._id ?? doc.authorId,
    category: doc.category,
    tags: doc.tags,
    image: doc.image,
    imageAlt: doc.imageAlt,
    imageCaption: doc.imageCaption,
    status: 'draft',
    isPublished: false,
    isFeatured: false,
    metaTitle: doc.metaTitle,
    metaDescription: doc.metaDescription,
    ogTitle: doc.ogTitle,
    ogDescription: doc.ogDescription,
    ogImage: doc.ogImage,
    noIndex: doc.noIndex,
    readingTimeMinutes: doc.readingTimeMinutes,
    version: 1,
  });
  await recordAudit({ req, action: 'blog.duplicate', resourceType: 'blog', resourceId: copy.id, summary: `Duplicated blog "${doc.title}"` });
  created(res, formatPublicPost(copy), 'Draft copy created.');
});

adminBlogRoutes.delete('/:id', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc) throw notFound('Blog post');
  const permanent = queryString(req.query.permanent) === '1';

  if (permanent) {
    if (!doc.deletedAt) {
      throw new AppError(400, 'NOT_TRASHED', 'Move this blog post to Trash before permanently deleting it.');
    }
    await doc.deleteOne();
    bumpBlogCacheVersion();
    await recordAudit({ req, action: 'blog.delete_permanent', resourceType: 'blog', resourceId: id, summary: `Permanently deleted blog "${doc.title}"` });
    return ok(res, null, 'Blog post permanently deleted.');
  }

  doc.deletedAt = new Date();
  doc.isPublished = false;
  if (doc.status === 'published' || doc.status === 'scheduled') doc.status = 'draft';
  doc.scheduledFor = null;
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.delete', resourceType: 'blog', resourceId: doc.id, summary: `Moved blog "${doc.title}" to trash` });
  ok(res, doc, 'Blog post moved to trash.');
});

adminBlogRoutes.post('/:id/restore', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id) : null;
  if (!doc) throw notFound('Blog post');
  doc.deletedAt = null;
  doc.archivedAt = null;
  doc.status = 'draft';
  doc.isPublished = false;
  doc.version = (doc.version ?? 1) + 1;
  await doc.save();
  bumpBlogCacheVersion();
  await recordAudit({ req, action: 'blog.restore', resourceType: 'blog', resourceId: doc.id, summary: `Restored blog "${doc.title}" to drafts` });
  ok(res, formatPublicPost(doc), 'Blog post restored as draft.');
});

adminBlogRoutes.post('/:id/preview-token', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await Blog.findById(id).select('_id slug') : null;
  if (!doc) throw notFound('Blog post');
  const token = createBlogPreviewToken(doc.id, req.user!.id);
  ok(res, { token, url: `/blog/preview/${token}` });
});
