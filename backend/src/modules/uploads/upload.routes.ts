import { randomUUID } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import { Schema, model, type Model } from 'mongoose';
import multer from 'multer';
import { z } from 'zod';
import { hasPermission, isStaffUser, optionalAuth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { canAccessLesson, verifyMediaToken } from '../../services/access-policy.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { recordAudit } from '../audit/audit.service.js';
import { Lesson } from '../lessons/lesson.routes.js';
import { User } from '../users/user.model.js';

const UPLOAD_ROOT = process.env.VERCEL
  ? join(tmpdir(), 'udvexa-uploads')
  : fileURLToPath(new URL('../../../.uploads', import.meta.url));
const VIDEO_DIR = join(UPLOAD_ROOT, 'videos');
const ATTACH_DIR = join(UPLOAD_ROOT, 'attachments');

function ensureDir(dir: string) {
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
}

const MAX_VIDEO_BYTES = 500 * 1024 * 1024;
const ALLOWED_VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/webm', 'video/quicktime']);

export const MediaAsset = model('MediaAsset', new Schema({
  assetId: { type: String, required: true, unique: true },
  kind: { type: String, enum: ['video', 'attachment'], required: true },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  totalBytes: { type: Number, required: true },
  uploadedBytes: { type: Number, default: 0 },
  totalChunks: { type: Number, default: 1 },
  receivedChunks: { type: [Number], default: [] },
  status: { type: String, enum: ['uploading', 'processing', 'ready', 'cancelled', 'failed'], default: 'uploading' },
  storagePath: { type: String, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, baseOptions)) as unknown as Model<any>;

const initSchema = z.object({
  fileName: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().min(1).max(100),
  size: z.coerce.number().int().min(1).max(MAX_VIDEO_BYTES, 'Video must be 500 MB or smaller'),
  totalChunks: z.coerce.number().int().min(1).max(500).default(1),
});

export const adminMediaUploadRoutes = Router();

adminMediaUploadRoutes.post('/video/init', requirePermission('lectures.manage'), validate(initSchema), async (req, res) => {
  const { fileName, mimeType, size, totalChunks } = req.body;
  const ext = extname(fileName).toLowerCase();
  if (!ALLOWED_VIDEO_EXTS.has(ext) || !ALLOWED_VIDEO_MIME.has(mimeType)) {
    throw new AppError(400, 'INVALID_FILE_TYPE', 'Choose an MP4, WebM, or MOV video file.');
  }
  const assetId = randomUUID();
  const tempDir = join(VIDEO_DIR, assetId);
  ensureDir(tempDir);
  const finalPath = join(VIDEO_DIR, `${assetId}${ext}`);
  const asset = await MediaAsset.create({
    assetId,
    kind: 'video',
    originalName: fileName,
    mimeType,
    totalBytes: size,
    totalChunks,
    status: 'uploading',
    storagePath: finalPath,
    uploadedBy: req.user!._id,
  });
  created(res, {
    uploadId: asset.assetId,
    url: `/api/v1/media/video/${asset.assetId}`,
    status: asset.status,
  }, 'Upload initialized.');
});

adminMediaUploadRoutes.put(
  '/video/:id/chunk',
  requirePermission('lectures.manage'),
  express.raw({ type: '*/*', limit: '15mb' }),
  async (req, res) => {
    const assetId = String(req.params.id);
    const index = Number.parseInt(String(req.query.index ?? '0'), 10);
    const asset = await MediaAsset.findOne({ assetId, kind: 'video' });
    if (!asset) throw notFound('Upload');
    if (asset.status === 'cancelled') throw new AppError(409, 'UPLOAD_CANCELLED', 'Upload was cancelled.');
    if (!Number.isInteger(index) || index < 0 || index >= asset.totalChunks) {
      throw new AppError(400, 'BAD_CHUNK', 'Invalid chunk index.');
    }
    const buf = Buffer.isBuffer(req.body) ? req.body : Buffer.from(req.body ?? '');
    if (!buf.length) throw new AppError(400, 'EMPTY_CHUNK', 'Chunk payload is empty.');
    if (asset.uploadedBytes + buf.length > MAX_VIDEO_BYTES) {
      throw new AppError(400, 'FILE_TOO_LARGE', 'Video exceeds maximum 500 MB limit.');
    }
    const chunkPath = join(VIDEO_DIR, assetId, `part-${index}`);
    await new Promise<void>((resolve, reject) => {
      const ws = createWriteStream(chunkPath);
      ws.on('error', reject);
      ws.on('finish', resolve);
      ws.end(buf);
    });
    const updated = await MediaAsset.findOneAndUpdate(
      { assetId, receivedChunks: { $ne: index } },
      { $push: { receivedChunks: index }, $inc: { uploadedBytes: buf.length } },
      { new: true },
    ) ?? asset;
    ok(res, {
      uploadId: assetId,
      receivedChunks: updated.receivedChunks.length,
      totalChunks: updated.totalChunks,
      uploadedBytes: updated.uploadedBytes,
    });
  },
);

adminMediaUploadRoutes.post('/video/:id/complete', requirePermission('lectures.manage'), async (req, res) => {
  const assetId = String(req.params.id);
  const asset = await MediaAsset.findOne({ assetId, kind: 'video' });
  if (!asset) throw notFound('Upload');
  if (asset.status === 'cancelled') throw new AppError(409, 'UPLOAD_CANCELLED', 'Upload was cancelled.');
  const chunkDir = join(VIDEO_DIR, assetId);
  for (let i = 0; i < asset.totalChunks; i++) {
    if (!existsSync(join(chunkDir, `part-${i}`))) {
      asset.status = 'failed';
      await asset.save();
      throw new AppError(400, 'INCOMPLETE_UPLOAD', `Missing chunk ${i + 1} of ${asset.totalChunks}.`);
    }
  }
  asset.status = 'processing';
  await asset.save();
  try {
    mkdirSync(dirname(asset.storagePath), { recursive: true });
    const out = createWriteStream(asset.storagePath);
    for (let i = 0; i < asset.totalChunks; i++) {
      await new Promise<void>((resolve, reject) => {
        const rs = createReadStream(join(chunkDir, `part-${i}`));
        rs.on('error', reject);
        rs.on('end', resolve);
        rs.pipe(out, { end: false });
      });
    }
    await new Promise<void>((resolve, reject) => { out.on('error', reject); out.on('finish', resolve); out.end(); });
    rmSync(chunkDir, { recursive: true, force: true });
    asset.status = 'ready';
    asset.uploadedBytes = statSync(asset.storagePath).size;
    await asset.save();
    await recordAudit({
      req, action: 'media.video_upload', resourceType: 'media', resourceId: asset.assetId,
      summary: `Uploaded video "${asset.originalName}" (${Math.round(asset.uploadedBytes / 1024)} KB)`,
    });
    ok(res, { uploadId: asset.assetId, url: `/api/v1/media/video/${asset.assetId}`, status: asset.status, size: asset.uploadedBytes }, 'Video ready.');
  } catch (err) {
    asset.status = 'failed';
    await asset.save();
    throw err;
  }
});

adminMediaUploadRoutes.get('/video/:id/status', requirePermission('lectures.view'), async (req, res) => {
  const asset = await MediaAsset.findOne({ assetId: String(req.params.id), kind: 'video' });
  if (!asset) throw notFound('Upload');
  ok(res, {
    uploadId: asset.assetId,
    status: asset.status,
    uploadedBytes: asset.uploadedBytes,
    totalBytes: asset.totalBytes,
    url: `/api/v1/media/video/${asset.assetId}`,
  });
});

adminMediaUploadRoutes.delete('/video/:id', requirePermission('lectures.manage'), async (req, res) => {
  const assetId = String(req.params.id);
  const asset = await MediaAsset.findOne({ assetId, kind: 'video' });
  if (!asset) throw notFound('Upload');
  asset.status = 'cancelled';
  await asset.save();
  rmSync(join(VIDEO_DIR, assetId), { recursive: true, force: true });
  rmSync(asset.storagePath, { force: true });
  ok(res, null, 'Upload cancelled and removed.');
});

const attachUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
    if (allowed.includes(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'INVALID_FILE_TYPE', 'Choose a PDF, JPG, PNG, or WebP file.'));
  },
}).single('file');

adminMediaUploadRoutes.post(
  '/attachment',
  requirePermission('materials.manage', 'lectures.manage'),
  (req, res, next) => {
    attachUpload(req, res, (err: any) => next(err?.code === 'LIMIT_FILE_SIZE' ? new AppError(400, 'UPLOAD_ERROR', 'File must be smaller than 20 MB.') : err));
  },
  async (req, res) => {
    if (!req.file) throw new AppError(400, 'UPLOAD_ERROR', 'Choose a file to upload.');
    if (req.file.mimetype === 'application/pdf' && req.file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
      throw new AppError(400, 'UPLOAD_ERROR', 'Invalid PDF file.');
    }
    const assetId = randomUUID();
    const ext = extname(req.file.originalname).toLowerCase() || '.bin';
    ensureDir(ATTACH_DIR);
    const path = join(ATTACH_DIR, `${assetId}${ext}`);
    await new Promise<void>((resolve, reject) => {
      const ws = createWriteStream(path);
      ws.on('error', reject);
      ws.on('finish', resolve);
      ws.end(req.file!.buffer);
    });
    const asset = await MediaAsset.create({
      assetId,
      kind: 'attachment',
      originalName: req.file.originalname.slice(0, 160),
      mimeType: req.file.mimetype,
      totalBytes: req.file.size,
      uploadedBytes: req.file.size,
      status: 'ready',
      storagePath: path,
      uploadedBy: req.user!._id,
    });
    created(res, {
      id: asset.assetId,
      name: asset.originalName,
      size: asset.totalBytes,
      url: `/api/v1/media/attachment/${asset.assetId}`,
    }, 'Attachment uploaded.');
  },
);

/* ---------- Protected Media Streaming Routes ---------- */
export const mediaRoutes = Router();

mediaRoutes.get('/video/:id', optionalAuth, async (req, res) => {
  const assetId = String(req.params.id);
  const asset = await MediaAsset.findOne({ assetId, kind: 'video', status: 'ready' });
  if (!asset || !existsSync(asset.storagePath)) throw notFound('Video');

  const url = `/api/v1/media/video/${assetId}`;
  const lesson = await Lesson.findOne({ $or: [{ videoUrl: url }, { recordingUrl: url }] });
  let actingUser = req.user;

  // Browser <video> requests cannot send Bearer headers; accept short-lived user-bound HMAC token instead.
  if (!actingUser && typeof req.query.token === 'string' && req.query.token) {
    const verified = verifyMediaToken(assetId, req.query.token);
    if (!verified) throw new AppError(401, 'INVALID_MEDIA_TOKEN', 'Playback session expired. Refresh and try again.');
    const u = await User.findById(verified.userId);
    if (!u || !u.isActive || u.archivedAt) throw new AppError(401, 'UNAUTHENTICATED', 'Account unavailable.');
    actingUser = u;
  }

  const staff = isStaffUser(actingUser);
  if (!staff) {
    if (!lesson || !lesson.isPublished) throw new AppError(403, 'FORBIDDEN', 'This video is not published.');
    if (!(await canAccessLesson(actingUser, lesson))) {
      if (!actingUser) throw new AppError(401, 'UNAUTHENTICATED', 'Log in to watch this video.');
      throw new AppError(403, 'NOT_ENROLLED', 'This video is available only to enrolled students.');
    }
  }

  const stat = statSync(asset.storagePath);
  const range = req.headers.range;
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (range) {
    const [startStr, endStr] = range.replace(/bytes=/, '').split('-');
    const start = Number.parseInt(startStr, 10);
    const end = endStr ? Math.min(stat.size - 1, Number.parseInt(endStr, 10)) : stat.size - 1;
    if (Number.isNaN(start) || start < 0 || start >= stat.size || end < start) {
      return void res.status(416).set('Content-Range', `bytes */${stat.size}`).end();
    }
    res.status(206).set({
      'Content-Range': `bytes ${start}-${end}/${stat.size}`,
      'Content-Length': String(end - start + 1),
      'Content-Type': asset.mimeType,
    });
    createReadStream(asset.storagePath, { start, end }).pipe(res);
  } else {
    res.status(200).set({ 'Content-Length': String(stat.size), 'Content-Type': asset.mimeType });
    createReadStream(asset.storagePath).pipe(res);
  }
});

mediaRoutes.get('/attachment/:id', requireAuth, async (req, res) => {
  const assetId = String(req.params.id);
  const asset = await MediaAsset.findOne({ assetId, kind: 'attachment', status: 'ready' });
  if (!asset || !existsSync(asset.storagePath)) throw notFound('File');

  if (!hasPermission(req.user, 'courses.view', 'lectures.view', 'materials.view')) {
    const url = `/api/v1/media/attachment/${assetId}`;
    const lesson = await Lesson.findOne({ 'attachments.url': url });
    if (!lesson) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to access this file.');
    }
    if (!(await canAccessLesson(req.user, lesson))) {
      throw new AppError(403, 'NOT_ENROLLED', 'This attachment is available only to enrolled students.');
    }
  }

  res.set({
    'Content-Type': asset.mimeType,
    'Content-Disposition': `inline; filename="${asset.originalName.replace(/"/g, '')}"`,
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  createReadStream(asset.storagePath).pipe(res);
});
