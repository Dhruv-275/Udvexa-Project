import { Router } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import multer from 'multer';
import { STUDY_CATEGORIES, studyMaterialSchema } from '../../shared/index.js';
import { isStaffUser, optionalAuth, requirePermission } from '../../middleware/auth.js';
import { canAccessStudyMaterial } from '../../services/access-policy.js';
import { adminCrud, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { slugify } from '../../utils/text.js';
import { listResource } from '../../utils/crud.js';
import { recordAudit } from '../audit/audit.service.js';
import { Enrollment } from '../enrollments/enrollment.model.js';

const slugs = STUDY_CATEGORIES.map((c) => c.slug);

export const StudyMaterial = model('StudyMaterial', new Schema({
  title: { type: String, required: true },
  category: { type: String, enum: slugs, required: true, index: true },
  subject: { type: String, default: '' },
  classLevel: { type: String, default: '' },
  description: { type: String, default: '' },
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null, index: true },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', default: null },
  chapter: { type: String, default: '' },
  fileType: { type: String, enum: ['pdf', 'worksheet', 'assignment', 'practice', 'image', 'document'], default: 'pdf' },
  downloadCount: { type: Number, default: 0 },
  archivedAt: { type: Date, default: null },
  order: { type: Number, default: 0 },
  isPublished: { type: Boolean, default: true },
  /** Set by the file routes. The file itself is in StudyFile, so lists stay small. */
  file: { type: new Schema({ name: String, size: Number, mimeType: String, updatedAt: Date }, { _id: false }), default: null },
}, baseOptions)) as unknown as Model<any>;

/** Files are stored in MongoDB and only read when someone opens or downloads one. */
const StudyFile = model('StudyFile', new Schema({
  material: { type: Schema.Types.ObjectId, ref: 'StudyMaterial', required: true, unique: true },
  data: { type: Buffer, required: true },
  mimeType: { type: String, default: 'application/pdf' },
}, { timestamps: true })) as unknown as Model<any>;

const resource: Resource = {
  name: 'Study material', model: StudyMaterial, schema: studyMaterialSchema, search: ['title', 'subject', 'classLevel', 'chapter'],
  filters: ['category', 'course', 'batch', 'fileType', 'isPublished'], sort: { order: 1, createdAt: -1 },
  populate: { path: 'course', select: 'title slug' },
  beforeSave: (data) => {
    if (!data.course) data.course = null;
    if (!data.batch) data.batch = null;
  },
  beforeDelete: async (doc) => { await StudyFile.deleteOne({ material: doc._id }); },
};

export const studyRoutes = Router();
studyRoutes.get('/', optionalAuth, async (req, res) => {
  if (isStaffUser(req.user)) return listResource(resource, req, res, { isPublished: true, archivedAt: null });
  let courseIds: unknown[] = [];
  if (req.user) {
    const active = await Enrollment.find({ student: req.user._id, status: { $in: ['active', 'completed'] } }).select('course');
    const revoked = new Set((await Enrollment.find({ student: req.user._id, status: { $in: ['revoked', 'expired'] } }).select('course')).map((e) => String(e.course)));
    courseIds = [...new Set([...active.map((e) => String(e.course)), ...(req.user.courses ?? []).map(String).filter((c) => !revoked.has(c))])];
  }
  return listResource(resource, req, res, {
    isPublished: true,
    archivedAt: null,
    $or: [{ course: null }, ...(courseIds.length ? [{ course: { $in: courseIds } }] : [])],
  });
});
// The file opens in the browser by default; ?download=1 saves it instead.
studyRoutes.get('/:id/file', optionalAuth, async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await StudyMaterial.findOne({ _id: id, isPublished: true, archivedAt: null }) : null;
  const file = doc && await StudyFile.findOne({ material: doc._id });
  if (!file) throw notFound('PDF');
  if (!(await canAccessStudyMaterial(req.user, doc))) {
    if (!req.user) throw new AppError(401, 'UNAUTHENTICATED', 'Log in to access this course study material.');
    throw new AppError(403, 'NOT_ENROLLED', 'This study material is restricted to enrolled students.');
  }
  const mime = file.mimeType || doc.file?.mimeType || 'application/pdf';
  const ext = mime === 'image/png' ? 'png' : mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'pdf';
  const name = `udvexa-${doc.category}-${slugify(doc.title) || 'material'}.${ext}`;
  await StudyMaterial.updateOne({ _id: doc._id }, { $inc: { downloadCount: 1 } });
  res.set({
    'Content-Type': mime,
    'Content-Disposition': `${req.query.download ? 'attachment' : 'inline'}; filename="${name}"`,
    'Cache-Control': doc.course ? 'private, no-store' : 'public, max-age=86400',
    'X-Content-Type-Options': 'nosniff',
  });
  res.send(file.data);
});

const MAX_MB = 20;
const ALLOWED_MIME = new Set(['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype)) cb(null, true);
    else cb(new AppError(400, 'UPLOAD_ERROR', 'Choose a PDF, JPG, PNG, or WebP file.'));
  },
}).single('file');

export const adminStudyRoutes = Router();
adminStudyRoutes.use((req, res, next) => {
  if (req.method === 'GET') return requirePermission('materials.view')(req, res, next);
  return requirePermission('materials.manage')(req, res, next);
});

adminStudyRoutes.post('/:id/file', (req, res, next) => {
  upload(req, res, (error: any) => next(error?.code === 'LIMIT_FILE_SIZE' ? new AppError(400, 'UPLOAD_ERROR', `Choose a file smaller than ${MAX_MB} MB.`) : error));
}, async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await StudyMaterial.findById(id) : null;
  if (!doc) throw notFound('Study material');
  if (!req.file) throw new AppError(400, 'UPLOAD_ERROR', 'Choose a file to upload.');
  if (req.file.mimetype === 'application/pdf' && req.file.buffer.subarray(0, 5).toString('latin1') !== '%PDF-') {
    throw new AppError(400, 'UPLOAD_ERROR', 'Choose a PDF file.');
  }
  await StudyFile.updateOne({ material: doc._id }, { data: req.file.buffer, mimeType: req.file.mimetype }, { upsert: true });
  doc.file = { name: req.file.originalname.slice(0, 160), size: req.file.size, mimeType: req.file.mimetype, updatedAt: new Date() };
  await doc.save();
  await recordAudit({
    req, action: 'material.upload', resourceType: 'study_material', resourceId: doc.id,
    summary: `Uploaded file "${doc.file.name}" for study material "${doc.title}"`,
  });
  created(res, doc.file, 'File uploaded.');
});
adminStudyRoutes.delete('/:id/file', async (req, res) => {
  const id = String(req.params.id);
  const doc = isValidObjectId(id) ? await StudyMaterial.findById(id) : null;
  if (!doc) throw notFound('Study material');
  await StudyFile.deleteOne({ material: doc._id });
  doc.file = null;
  await doc.save();
  ok(res, null, 'File removed.');
});
adminStudyRoutes.use(adminCrud(resource));
