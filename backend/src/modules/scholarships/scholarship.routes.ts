import { Router } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import { z } from 'zod';
import { SCHOLARSHIP_APP_STATUSES, scholarshipAppReviewSchema, scholarshipSchema } from '../../shared/index.js';
import { optionalAuth, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { sendEmail } from '../../services/email.js';
import { adminCrud, listResource, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';

export const Scholarship = model('Scholarship', new Schema({
  title: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  tagline: { type: String, required: true },
  description: { type: String, required: true },
  eligibility: { type: String, required: true },
  maxBenefit: { type: String, default: '' },
  deadline: { type: String, default: '' },
  bannerImage: { type: String, default: '' },
  isPublished: { type: Boolean, default: true },
  isOpen: { type: Boolean, default: true },
}, baseOptions)) as unknown as Model<any>;

export const ScholarshipApplication = model('ScholarshipApplication', new Schema({
  scholarship: { type: Schema.Types.ObjectId, ref: 'Scholarship', default: null, index: true },
  scholarshipTitle: { type: String, default: 'USAT' },
  studentName: { type: String, required: true },
  email: { type: String, required: true, lowercase: true },
  mobile: { type: String, required: true },
  currentClass: { type: String, default: '' },
  targetExam: { type: String, default: '' },
  scoreOrDetails: { type: String, default: '' },
  user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  status: { type: String, enum: SCHOLARSHIP_APP_STATUSES, default: 'submitted', index: true },
  remarks: { type: String, default: '' },
  reviewedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  reviewedAt: { type: Date, default: null },
}, baseOptions)) as unknown as Model<any>;

const applySchema = z.object({
  studentName: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().max(160).pipe(z.email()),
  mobile: z.string().transform((v) => v.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, ''))
    .pipe(z.string().regex(/^[6-9]\d{9}$/)),
  currentClass: z.string().trim().max(40).default(''),
  targetExam: z.string().trim().max(60).default(''),
  scoreOrDetails: z.string().trim().max(1000).default(''),
});

export const scholarshipPublicRoutes = Router();
scholarshipPublicRoutes.get('/', async (_req, res) => {
  ok(res, await Scholarship.find({ isPublished: true }).sort({ createdAt: -1 }));
});
scholarshipPublicRoutes.post('/:id/apply', optionalAuth, validate(applySchema), async (req, res) => {
  const s = isValidObjectId(String(req.params.id)) ? await Scholarship.findOne({ _id: String(req.params.id), isPublished: true }) : null;
  if (!s) throw notFound('Scholarship');
  if (!s.isOpen) throw new AppError(400, 'APPLICATIONS_CLOSED', 'Applications for this scholarship are closed.');
  const app = await ScholarshipApplication.create({
    ...req.body,
    scholarship: s._id,
    scholarshipTitle: s.title,
    user: req.user?._id ?? null,
  });
  created(res, app, 'Scholarship application submitted.');
});

const resource: Resource = {
  name: 'Scholarship', model: Scholarship, schema: scholarshipSchema,
  search: ['title', 'tagline', 'eligibility'], filters: ['isPublished', 'isOpen'], slugFrom: 'title', sort: { createdAt: -1 },
};

export const adminScholarshipRoutes = Router();

adminScholarshipRoutes.get('/applications', requirePermission('scholarships.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const where: Record<string, unknown> = {};
  const status = queryString(req.query.status);
  const scholarship = queryString(req.query.scholarship);
  if (status) where.status = status;
  if (scholarship && isValidObjectId(scholarship)) where.scholarship = scholarship;
  const [items, total] = await Promise.all([
    ScholarshipApplication.find(where)
      .populate({ path: 'scholarship', select: 'title slug' })
      .populate({ path: 'reviewedBy', select: 'name' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    ScholarshipApplication.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminScholarshipRoutes.post('/applications', requirePermission('scholarships.manage'), validate(applySchema.extend({
  scholarship: z.string().regex(/^[a-f\d]{24}$/i).optional(),
  scholarshipTitle: z.string().trim().max(120).optional(),
})), async (req, res) => {
  const app = await ScholarshipApplication.create(req.body);
  created(res, app, 'Application recorded.');
});

adminScholarshipRoutes.patch('/applications/:id', requirePermission('scholarships.manage'), validate(scholarshipAppReviewSchema), async (req, res) => {
  const app = isValidObjectId(String(req.params.id)) ? await ScholarshipApplication.findById(String(req.params.id)) : null;
  if (!app) throw notFound('Scholarship application');
  app.status = req.body.status;
  app.remarks = req.body.remarks ?? '';
  app.reviewedBy = req.user!._id;
  app.reviewedAt = new Date();
  await app.save();

  if (req.body.notifyApplicant && app.email) {
    void sendEmail({
      to: app.email,
      subject: `Udvexa Scholarship Update: ${app.scholarshipTitle}`,
      text: `Hello ${app.studentName},\n\nYour application for ${app.scholarshipTitle} status is now: ${app.status.replace(/_/g, ' ')}.\n${app.remarks ? `\nRemarks: ${app.remarks}\n` : ''}\nRegards,\nUdvexa`,
    });
  }
  await recordAudit({
    req, action: `scholarship.${app.status}`, resourceType: 'scholarship_application', resourceId: String(app._id),
    summary: `Marked ${app.studentName}'s scholarship application as ${app.status}`,
  });
  ok(res, app, 'Application updated.');
});

adminScholarshipRoutes.use((req, res, next) => {
  if (req.method === 'GET') return requirePermission('scholarships.view')(req, res, next);
  return requirePermission('scholarships.manage')(req, res, next);
});
adminScholarshipRoutes.use('/', (req, res, next) => {
  if (req.method === 'GET' && req.path === '/') return listResource(resource, req, res);
  return next();
});
adminScholarshipRoutes.use(adminCrud(resource));
