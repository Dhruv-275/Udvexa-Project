import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync, mkdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isValidObjectId } from 'mongoose';
import { v2 as cloudinary } from 'cloudinary';
import { env } from '../../config/env.js';
import {
  isReservedBlogSlug,
  normalizeBlogSlug,
  type BlogStatus,
} from '../../shared/index.js';
import { AppError } from '../../utils/http.js';
import { Blog, BlogMedia } from './blog.model.js';

const BLOG_UPLOAD_DIR = process.env.VERCEL
  ? join(tmpdir(), 'udvexa-uploads', 'blog-images')
  : join(process.cwd(), '.uploads', 'blog-images');

function ensureBlogUploadDir() {
  if (!existsSync(BLOG_UPLOAD_DIR)) mkdirSync(BLOG_UPLOAD_DIR, { recursive: true });
}

const cloudinaryConfigured = Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET);
if (cloudinaryConfigured) {
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
}

/* ---------- Lightweight versioned public cache ---------- */
let cacheVersion = 1;
const publicCache = new Map<string, { version: number; value: unknown }>();

export function getBlogCacheVersion(): number {
  return cacheVersion;
}

export function bumpBlogCacheVersion(): void {
  cacheVersion += 1;
  publicCache.clear();
}

export function getCachedBlogResponse<T>(key: string): T | null {
  const entry = publicCache.get(key);
  if (!entry || entry.version !== cacheVersion) return null;
  return entry.value as T;
}

export function setCachedBlogResponse(key: string, value: unknown): void {
  if (publicCache.size > 200) publicCache.clear();
  publicCache.set(key, { version: cacheVersion, value });
}

/* ---------- Slug availability & conflict protection ---------- */
export async function ensureUniqueBlogSlug(
  rawInput: string,
  titleFallback: string,
  excludeId?: string,
  strictManualSlug = false,
): Promise<string> {
  const candidateSource = rawInput.trim() || titleFallback.trim();
  let base = normalizeBlogSlug(candidateSource);
  if (!base) base = 'article';

  if (isReservedBlogSlug(base)) {
    if (strictManualSlug && rawInput.trim()) {
      throw new AppError(422, 'RESERVED_SLUG', `The slug "${base}" is reserved and cannot be used.`, [{ field: 'slug', message: `"${base}" is a reserved route` }]);
    }
    base = `${base}-post`;
  }

  let slug = base;
  let counter = 2;
  const excludeQuery = excludeId && isValidObjectId(excludeId) ? { _id: { $ne: excludeId } } : {};

  while (true) {
    const conflict = await Blog.findOne({ ...excludeQuery, slug }).select('_id');
    if (!conflict) {
      if (strictManualSlug && rawInput.trim() && slug !== base) {
        throw new AppError(409, 'SLUG_EXISTS', `The slug "${base}" is already in use.`, [{ field: 'slug', message: 'This slug is already in use' }]);
      }
      return slug;
    }
    if (strictManualSlug && rawInput.trim()) {
      throw new AppError(409, 'SLUG_EXISTS', `The slug "${base}" is already in use.`, [{ field: 'slug', message: 'This slug is already in use' }]);
    }
    slug = `${base.slice(0, 92)}-${counter++}`;
  }
}

/* ---------- Publish / Schedule validation ---------- */
export function validatePublishReadiness(data: {
  title?: string;
  slug?: string;
  metaTitle?: string;
  metaDescription?: string;
  body?: string;
  image?: string;
  imageAlt?: string;
  status?: BlogStatus;
  scheduledFor?: Date | string | null;
}): void {
  const details: { field: string; message: string }[] = [];
  const plainBody = (data.body ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  if (!data.title?.trim()) details.push({ field: 'title', message: 'Blog title is required before publishing' });
  if (!data.slug?.trim()) details.push({ field: 'slug', message: 'Slug is required before publishing' });
  if (data.slug && isReservedBlogSlug(data.slug)) details.push({ field: 'slug', message: `"${data.slug}" is a reserved route` });
  if (!data.metaTitle?.trim()) details.push({ field: 'metaTitle', message: 'Meta title is required before publishing' });
  if (!data.metaDescription?.trim()) details.push({ field: 'metaDescription', message: 'Meta description is required before publishing' });
  if (!plainBody) details.push({ field: 'body', message: 'Blog content is required before publishing' });
  if (!data.image?.trim()) details.push({ field: 'image', message: 'Featured image is required before publishing' });
  if (!data.imageAlt?.trim()) details.push({ field: 'imageAlt', message: 'Featured image alt text is required before publishing' });

  if (data.status === 'scheduled') {
    const dt = data.scheduledFor ? new Date(data.scheduledFor) : null;
    if (!dt || Number.isNaN(dt.getTime())) {
      details.push({ field: 'scheduledFor', message: 'Choose a valid future publication date and time' });
    } else if (dt.getTime() <= Date.now()) {
      details.push({ field: 'scheduledFor', message: 'Scheduled publication time must be in the future' });
    }
  }

  if (details.length > 0) {
    throw new AppError(422, 'VALIDATION_ERROR', details[0].message, details);
  }
}

/* ---------- Signed preview tokens ---------- */
function signPreviewPayload(b64: string): string {
  return createHmac('sha256', `${env.JWT_ACCESS_SECRET}:blog-preview`).update(b64).digest('base64url');
}

export function createBlogPreviewToken(blogId: string, userId: string, ttlSeconds = 7200): string {
  const payload = JSON.stringify({ blogId, userId, exp: Math.floor(Date.now() / 1000) + ttlSeconds });
  const b64 = Buffer.from(payload, 'utf8').toString('base64url');
  return `${b64}.${signPreviewPayload(b64)}`;
}

export function verifyBlogPreviewToken(token: string): { blogId: string; userId: string } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [b64, sig] = parts;
  const expected = signPreviewPayload(b64);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const data = JSON.parse(Buffer.from(b64, 'base64url').toString('utf8')) as { blogId?: string; userId?: string; exp?: number };
    if (!data.blogId || !data.userId || !data.exp || data.exp < Math.floor(Date.now() / 1000)) return null;
    return { blogId: data.blogId, userId: data.userId };
  } catch {
    return null;
  }
}

/* ---------- Image magic-byte verification & storage ---------- */
const ALLOWED_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/avif': '.avif',
};

export function detectImageFormat(buf: Buffer): { mime: string; ext: string } | null {
  if (!buf || buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 && buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return { mime: 'image/png', ext: '.png' };
  }
  // WebP: RIFF....WEBP
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp' };
  }
  // AVIF: ....ftypavif or ....ftypavis / mif1
  const ftyp = buf.subarray(4, 12).toString('ascii');
  if (ftyp === 'ftypavif' || ftyp === 'ftypavis') {
    return { mime: 'image/avif', ext: '.avif' };
  }
  return null;
}

export async function storeBlogImage(file: Express.Multer.File, userId: string): Promise<any> {
  if (!ALLOWED_IMAGE_MIMES[file.mimetype]) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Choose a JPG, PNG, WebP, or AVIF image.');
  }
  const detected = detectImageFormat(file.buffer);
  if (!detected) {
    throw new AppError(400, 'CORRUPTED_IMAGE', 'The uploaded file does not appear to be a valid JPG, PNG, WebP, or AVIF image.');
  }

  const assetId = `${randomUUID()}${detected.ext}`;
  const safeName = file.originalname.replace(/[^\w.\-\s]/g, '').slice(0, 140) || `image${detected.ext}`;

  if (cloudinaryConfigured && detected.mime !== 'image/avif') {
    const url = await new Promise<string>((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        {
          folder: 'udvexa/blogs',
          resource_type: 'image',
          allowed_formats: ['jpg', 'png', 'webp', 'avif'],
          transformation: { width: 1600, crop: 'limit', quality: 'auto' },
        },
        (err, result) => {
          if (result?.secure_url) return resolve(result.secure_url);
          console.error('Cloudinary blog upload failed:', err);
          reject(new AppError(502, 'UPLOAD_ERROR', 'Could not store the image right now.'));
        },
      ).end(file.buffer);
    });
    return BlogMedia.create({
      assetId,
      url,
      storageType: 'cloudinary',
      originalName: safeName,
      mimeType: detected.mime,
      size: file.size,
      uploadedBy: isValidObjectId(userId) ? userId : null,
    });
  }

  ensureBlogUploadDir();
  const localPath = join(BLOG_UPLOAD_DIR, assetId);
  writeFileSync(localPath, file.buffer);
  const url = `/api/v1/media/blog-image/${assetId}`;

  return BlogMedia.create({
    assetId,
    url,
    storageType: 'local',
    localPath,
    originalName: safeName,
    mimeType: detected.mime,
    size: file.size,
    uploadedBy: isValidObjectId(userId) ? userId : null,
  });
}

export function resolveSafeBlogMediaPath(assetId: string): string | null {
  if (!/^[a-z0-9-]+\.(jpg|png|webp|avif)$/i.test(assetId)) return null;
  const full = join(BLOG_UPLOAD_DIR, assetId);
  return existsSync(full) ? full : null;
}

export async function isBlogImageReferenced(url: string): Promise<boolean> {
  if (!url) return false;
  const escaped = url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const count = await Blog.countDocuments({
    deletedAt: null,
    $or: [
      { image: url },
      { ogImage: url },
      { body: { $regex: escaped } },
    ],
  });
  return count > 0;
}

export async function deleteBlogMediaSafely(assetId: string): Promise<void> {
  const media = await BlogMedia.findOne({ assetId });
  if (!media) throw new AppError(404, 'NOT_FOUND', 'Image not found.');
  if (await isBlogImageReferenced(media.url)) {
    throw new AppError(409, 'IMAGE_IN_USE', 'This image is still used by one or more blog posts and cannot be deleted.');
  }
  if (media.storageType === 'local' && media.localPath && existsSync(media.localPath)) {
    try { unlinkSync(media.localPath); } catch { /* ignore fs cleanup failures */ }
  }
  await media.deleteOne();
}

/* ---------- Scheduled blog publishing ---------- */
export async function publishDueScheduledBlogs(now = new Date()): Promise<number> {
  const due = await Blog.find({
    status: 'scheduled',
    scheduledFor: { $lte: now },
    deletedAt: null,
  }).select('_id scheduledFor');

  let published = 0;
  for (const candidate of due) {
    const updated = await Blog.findOneAndUpdate(
      { _id: candidate._id, status: 'scheduled', deletedAt: null },
      {
        $set: {
          status: 'published',
          isPublished: true,
          publishedAt: candidate.scheduledFor ?? now,
        },
        $inc: { version: 1 },
      },
      { returnDocument: 'after' },
    );
    if (updated) published += 1;
  }
  if (published > 0) bumpBlogCacheVersion();
  return published;
}

let schedulerTimer: NodeJS.Timeout | null = null;
export function startBlogScheduler() {
  publishDueScheduledBlogs().catch((err) => console.error('Initial scheduled blog sweep error:', err));
  if (schedulerTimer) return;
  schedulerTimer = setInterval(() => {
    publishDueScheduledBlogs().catch((err) => console.error('Scheduled blog sweep error:', err));
  }, 30_000);
  schedulerTimer.unref();
}

export function stopBlogScheduler() {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}

/* ---------- Live XML Sitemap builder ---------- */
export async function buildBlogSitemapXml(siteBaseUrl = env.WEB_URL): Promise<string> {
  const cacheKey = `sitemap:${siteBaseUrl}`;
  const cached = getCachedBlogResponse<string>(cacheKey);
  if (cached) return cached;

  const base = siteBaseUrl.replace(/\/$/, '');
  const posts = await Blog.find({
    status: 'published',
    isPublished: true,
    deletedAt: null,
    noIndex: { $ne: true },
  })
    .select('slug updatedAt publishedAt')
    .sort({ publishedAt: -1 })
    .limit(5000)
    .lean();

  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const staticUrls = ['/', '/about', '/courses', '/usat', '/why-udvexa', '/results', '/faculty', '/contact', '/blog', '/privacy-policy', '/terms'];

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...staticUrls.map((p) => `  <url><loc>${esc(base + p)}</loc></url>`),
    ...posts.map((p: any) => {
      const mod = p.updatedAt || p.publishedAt;
      const lastmod = mod ? `<lastmod>${new Date(mod).toISOString()}</lastmod>` : '';
      return `  <url><loc>${esc(`${base}/blog/${p.slug}`)}</loc>${lastmod}</url>`;
    }),
    '</urlset>',
  ];
  const xml = lines.join('\n') + '\n';
  setCachedBlogResponse(cacheKey, xml);
  return xml;
}
