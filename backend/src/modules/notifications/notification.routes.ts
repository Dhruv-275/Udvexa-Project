import { Router } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import { notificationSchema } from '../../shared/index.js';
import { requireAuth, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { sendEmail } from '../../services/email.js';
import { created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Batch } from '../batches/batch.model.js';
import { User } from '../users/user.model.js';

export const Notification = model('Notification', new Schema({
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: { type: String, default: 'announcement' },
  audience: { type: String, enum: ['all_students', 'course', 'batch', 'user'], default: 'all_students' },
  course: { type: Schema.Types.ObjectId, ref: 'Course', default: null },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', default: null },
  user: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  channels: { type: [String], default: ['in_app'] },
  scheduledFor: { type: Date, default: null },
  actionUrl: { type: String, default: '' },
  status: { type: String, enum: ['scheduled', 'sent', 'partial', 'failed'], default: 'sent' },
  sentCount: { type: Number, default: 0 },
  failedCount: { type: Number, default: 0 },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, baseOptions)) as unknown as Model<any>;

export const NotificationDelivery = model('NotificationDelivery', new Schema({
  notification: { type: Schema.Types.ObjectId, ref: 'Notification', required: true, index: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  channel: { type: String, enum: ['in_app', 'email', 'sms'], required: true },
  status: { type: String, enum: ['sent', 'failed', 'pending'], default: 'sent' },
  readAt: { type: Date, default: null },
  error: { type: String, default: '' },
}, baseOptions).index({ notification: 1, user: 1, channel: 1 }, { unique: true })) as unknown as Model<any>;

async function resolveRecipients(n: any) {
  if (n.audience === 'user' && n.user) return User.find({ _id: n.user, isActive: true, archivedAt: null }).select('name email mobile');
  if (n.audience === 'batch' && n.batch) {
    const b = await Batch.findById(n.batch).select('students');
    return User.find({ _id: { $in: b?.students ?? [] }, isActive: true, archivedAt: null }).select('name email mobile');
  }
  if (n.audience === 'course' && n.course) {
    return User.find({ role: 'student', courses: n.course, isActive: true, archivedAt: null }).select('name email mobile');
  }
  return User.find({ role: 'student', isActive: true, archivedAt: null }).select('name email mobile');
}

async function dispatch(n: any) {
  const recipients = await resolveRecipients(n);
  let sent = 0, failed = 0;
  for (const r of recipients) {
    for (const ch of n.channels as ('in_app' | 'email' | 'sms')[]) {
      const existing = await NotificationDelivery.findOne({ notification: n._id, user: r._id, channel: ch });
      if (existing && existing.status === 'sent') continue;
      if (ch === 'in_app') {
        await NotificationDelivery.updateOne(
          { notification: n._id, user: r._id, channel: 'in_app' },
          { status: 'sent', error: '' },
          { upsert: true },
        );
        sent++;
      } else if (ch === 'email') {
        try {
          await sendEmail({ to: r.email, subject: n.title, text: `${n.message}${n.actionUrl ? `\n\nOpen: ${n.actionUrl}` : ''}` });
          await NotificationDelivery.updateOne(
            { notification: n._id, user: r._id, channel: 'email' },
            { status: 'sent', error: '' },
            { upsert: true },
          );
          sent++;
        } catch (err: any) {
          await NotificationDelivery.updateOne(
            { notification: n._id, user: r._id, channel: 'email' },
            { status: 'failed', error: String(err?.message ?? 'Email send failed') },
            { upsert: true },
          );
          failed++;
        }
      } else if (ch === 'sms') {
        const smsConfigured = Boolean(process.env.SMS_API_KEY);
        await NotificationDelivery.updateOne(
          { notification: n._id, user: r._id, channel: 'sms' },
          { status: smsConfigured ? 'sent' : 'failed', error: smsConfigured ? '' : 'SMS gateway not configured in backend/.env' },
          { upsert: true },
        );
        if (smsConfigured) sent++; else failed++;
      }
    }
  }
  n.sentCount = sent;
  n.failedCount = failed;
  n.status = failed === 0 ? 'sent' : sent > 0 ? 'partial' : 'failed';
  await n.save();
}

export const adminNotificationRoutes = Router();

adminNotificationRoutes.get('/', requirePermission('notifications.manage'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const [items, total] = await Promise.all([
    Notification.find().populate({ path: 'course', select: 'title' }).populate({ path: 'batch', select: 'name' }).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Notification.countDocuments(),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminNotificationRoutes.post('/', requirePermission('notifications.manage'), validate(notificationSchema), async (req, res) => {
  const data = req.body;
  const scheduledDate = data.scheduledFor ? new Date(data.scheduledFor) : null;
  const isFuture = Boolean(scheduledDate && !Number.isNaN(scheduledDate.getTime()) && scheduledDate.getTime() > Date.now() + 60_000);
  const notification = await Notification.create({
    title: data.title,
    message: data.message,
    type: data.type,
    audience: data.audience,
    course: data.course && isValidObjectId(data.course) ? data.course : null,
    batch: data.batch && isValidObjectId(data.batch) ? data.batch : null,
    user: data.user && isValidObjectId(data.user) ? data.user : null,
    channels: data.channels,
    scheduledFor: scheduledDate && !Number.isNaN(scheduledDate.getTime()) ? scheduledDate : null,
    actionUrl: data.actionUrl,
    status: isFuture ? 'scheduled' : 'sent',
    createdBy: req.user!._id,
  });

  if (!isFuture) await dispatch(notification);
  await recordAudit({
    req, action: 'notification.create', resourceType: 'notification', resourceId: String(notification._id),
    summary: `${isFuture ? 'Scheduled' : 'Sent'} notification "${notification.title}" (${notification.audience})`,
  });
  created(res, notification, isFuture ? 'Notification scheduled.' : 'Notification sent.');
});

adminNotificationRoutes.post('/:id/retry', requirePermission('notifications.manage'), async (req, res) => {
  const notification = isValidObjectId(String(req.params.id)) ? await Notification.findById(String(req.params.id)) : null;
  if (!notification) throw notFound('Notification');
  await dispatch(notification);
  ok(res, notification, 'Notification delivery retried.');
});

/* ---------- Student In-App Notifications ---------- */
export const myNotificationRoutes = Router();
myNotificationRoutes.get('/', requireAuth, async (req, res) => {
  const deliveries = await NotificationDelivery.find({ user: req.user!._id, channel: 'in_app', status: 'sent' })
    .populate('notification')
    .sort({ createdAt: -1 })
    .limit(40);
  ok(res, deliveries.filter((d) => d.notification).map((d) => ({
    id: String(d._id),
    notificationId: String(d.notification._id),
    title: d.notification.title,
    message: d.notification.message,
    type: d.notification.type,
    actionUrl: d.notification.actionUrl,
    readAt: d.readAt,
    createdAt: d.createdAt,
  })));
});
myNotificationRoutes.patch('/:id/read', requireAuth, async (req, res) => {
  const d = isValidObjectId(String(req.params.id))
    ? await NotificationDelivery.findOneAndUpdate({ _id: String(req.params.id), user: req.user!._id }, { readAt: new Date() }, { new: true })
    : null;
  if (!d) throw notFound('Notification');
  ok(res, d);
});
