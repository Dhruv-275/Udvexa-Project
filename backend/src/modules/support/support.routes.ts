import { Router } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import { supportTicketCreateSchema, supportTicketUpdateSchema, TICKET_STATUSES } from '../../shared/index.js';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';

export const SupportTicket = model('SupportTicket', new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  subject: { type: String, required: true },
  category: { type: String, enum: ['academic', 'technical', 'billing', 'batch', 'general'], default: 'general' },
  priority: { type: String, enum: ['low', 'medium', 'high'], default: 'medium' },
  status: { type: String, enum: TICKET_STATUSES, default: 'open', index: true },
  assignedTo: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  messages: {
    type: [{
      _id: false,
      sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      senderName: String,
      senderRole: String,
      message: String,
      createdAt: { type: Date, default: Date.now },
    }],
    default: [],
  },
  internalNotes: {
    type: [{
      _id: false,
      author: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      authorName: String,
      note: String,
      createdAt: { type: Date, default: Date.now },
    }],
    default: [],
  },
  resolvedAt: { type: Date, default: null },
  resolutionMinutes: { type: Number, default: null },
}, baseOptions)) as unknown as Model<any>;

export const adminSupportRoutes = Router();

adminSupportRoutes.get('/', requirePermission('support.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const where: Record<string, unknown> = {};
  const status = queryString(req.query.status);
  const category = queryString(req.query.category);
  const q = queryString(req.query.q);
  if (status) where.status = status;
  if (category) where.category = category;
  if (q) where.subject = new RegExp(escapeRegex(q), 'i');

  const [items, total] = await Promise.all([
    SupportTicket.find(where)
      .populate({ path: 'student', select: 'name email mobile rollNumber currentClass' })
      .populate({ path: 'assignedTo', select: 'name role' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    SupportTicket.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminSupportRoutes.patch('/:id', requirePermission('support.manage'), validate(supportTicketUpdateSchema), async (req, res) => {
  const ticket = isValidObjectId(String(req.params.id)) ? await SupportTicket.findById(String(req.params.id)) : null;
  if (!ticket) throw notFound('Support ticket');
  if (req.body.status) {
    ticket.status = req.body.status;
    if ((req.body.status === 'resolved' || req.body.status === 'closed') && !ticket.resolvedAt) {
      ticket.resolvedAt = new Date();
      ticket.resolutionMinutes = Math.max(1, Math.round((ticket.resolvedAt.getTime() - ticket.get('createdAt').getTime()) / 60_000));
    }
  }
  if (req.body.assignedTo !== undefined) {
    ticket.assignedTo = req.body.assignedTo && isValidObjectId(req.body.assignedTo) ? req.body.assignedTo : null;
  }
  if (req.body.priority) ticket.priority = req.body.priority;
  if (req.body.reply) {
    ticket.messages.push({
      sender: req.user!._id,
      senderName: req.user!.name,
      senderRole: req.user!.role,
      message: req.body.reply,
      createdAt: new Date(),
    });
  }
  if (req.body.internalNote) {
    ticket.internalNotes.push({
      author: req.user!._id,
      authorName: req.user!.name,
      note: req.body.internalNote,
      createdAt: new Date(),
    });
  }
  await ticket.save();
  await recordAudit({
    req, action: 'support.update', resourceType: 'support_ticket', resourceId: String(ticket._id),
    summary: `Updated ticket "${ticket.subject}" (${ticket.status})`,
  });
  const populated = await SupportTicket.findById(ticket._id)
    .populate({ path: 'student', select: 'name email mobile rollNumber' })
    .populate({ path: 'assignedTo', select: 'name role' });
  ok(res, populated, 'Support ticket updated.');
});

/* ---------- Student Support Tickets ---------- */
export const mySupportRoutes = Router();
mySupportRoutes.get('/', requireAuth, async (req, res) => {
  ok(res, await SupportTicket.find({ student: req.user!._id }).select('-internalNotes').sort({ createdAt: -1 }));
});
mySupportRoutes.post('/', requireAuth, validate(supportTicketCreateSchema), async (req, res) => {
  const ticket = await SupportTicket.create({
    student: req.user!._id,
    subject: req.body.subject,
    category: req.body.category,
    priority: req.body.priority,
    messages: [{ sender: req.user!._id, senderName: req.user!.name, senderRole: req.user!.role, message: req.body.message }],
  });
  created(res, ticket, 'Support query submitted.');
});
