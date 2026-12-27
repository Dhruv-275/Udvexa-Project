import { Router } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import { z } from 'zod';
import { DIFFICULTIES, QUESTION_TYPES, questionBankSchema } from '../../shared/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { adminCrud, listResource, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { recordAudit } from '../audit/audit.service.js';

export const QuestionBank = model('QuestionBank', new Schema({
  subject: { type: String, required: true, index: true },
  chapter: { type: String, default: '', index: true },
  topic: { type: String, default: '' },
  type: { type: String, enum: QUESTION_TYPES, default: 'mcq' },
  difficulty: { type: String, enum: DIFFICULTIES, default: 'medium', index: true },
  text: { type: String, required: true },
  imageUrl: { type: String, default: '' },
  options: { type: [String], default: [] },
  answer: { type: Number, default: 0 },
  correctAnswers: { type: [Number], default: [] },
  numericalAnswer: { type: String, default: '' },
  marks: { type: Number, default: 4 },
  negativeMarks: { type: Number, default: 1 },
  explanation: { type: String, default: '' },
  tags: { type: [String], default: [] },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, baseOptions)) as unknown as Model<any>;

const resource: Resource = {
  name: 'Question', model: QuestionBank, schema: questionBankSchema,
  search: ['text', 'subject', 'chapter', 'topic', 'tags'],
  filters: ['subject', 'difficulty', 'type'],
  sort: { createdAt: -1 },
  beforeSave: (data) => {
    if (data.type === 'mcq' && (!data.options?.length || data.answer >= data.options.length)) {
      throw new AppError(422, 'VALIDATION_ERROR', 'MCQ questions need options and a valid correct answer.');
    }
    if (data.type === 'multiple' && (!data.options?.length || !data.correctAnswers?.length)) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Multiple-correct questions need options and at least one correct answer.');
    }
    if (data.type === 'numerical' && !data.numericalAnswer) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Numerical questions need a correct numerical answer.');
    }
  },
};

export const adminQuestionBankRoutes = Router();
adminQuestionBankRoutes.use((req, res, next) => {
  if (req.method === 'GET') return requirePermission('tests.view')(req, res, next);
  return requirePermission('tests.manage')(req, res, next);
});

adminQuestionBankRoutes.post('/import', validate(z.object({ questions: z.array(questionBankSchema).min(1).max(300) })), async (req, res) => {
  const inserted = await QuestionBank.insertMany(
    req.body.questions.map((q: any) => ({ ...q, createdBy: req.user!._id })),
  );
  await recordAudit({
    req, action: 'question_bank.import', resourceType: 'question_bank',
    summary: `Imported ${inserted.length} question(s) into Question Bank`,
  });
  created(res, { imported: inserted.length, items: inserted }, `Imported ${inserted.length} question(s).`);
});

adminQuestionBankRoutes.get('/:id', async (req, res) => {
  const doc = isValidObjectId(String(req.params.id)) ? await QuestionBank.findById(String(req.params.id)) : null;
  if (!doc) throw notFound('Question');
  ok(res, doc);
});

adminQuestionBankRoutes.use('/', (req, res, next) => {
  if (req.method === 'GET') return listResource(resource, req, res);
  return next();
});
adminQuestionBankRoutes.use(adminCrud(resource));
