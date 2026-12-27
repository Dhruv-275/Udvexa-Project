import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { paymentCreateSchema, paymentRefundSchema } from '../../shared/index.js';
import { requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Course } from '../catalogue/catalogue.models.js';
import { enrollStudent, revokeEnrollment } from '../enrollments/enrollment.service.js';
import { User } from '../users/user.model.js';
import { PaymentOrder } from './payment.model.js';

export const adminPaymentRoutes = Router();
export const paymentWebhookRoutes = Router();

const makeOrderId = () => `ORD-${Date.now().toString(36).toUpperCase()}-${randomBytes(3).toString('hex').toUpperCase()}`;
const makeInvoice = () => `INV-${new Date().getFullYear()}-${randomBytes(4).toString('hex').toUpperCase()}`;

adminPaymentRoutes.get('/', requirePermission('payments.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 20));
  const where: Record<string, unknown> = {};
  const status = queryString(req.query.status);
  const provider = queryString(req.query.provider);
  const course = queryString(req.query.course);
  const q = queryString(req.query.q);
  if (status) where.status = status;
  if (provider) where.provider = provider;
  if (course && isValidObjectId(course)) where.course = course;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ orderId: rx }, { invoiceNumber: rx }, { paymentId: rx }, { referenceId: rx }];
  }

  const [items, total, summaryAgg] = await Promise.all([
    PaymentOrder.find(where)
      .populate({ path: 'student', select: 'name email mobile rollNumber' })
      .populate({ path: 'course', select: 'title slug' })
      .populate({ path: 'batch', select: 'name' })
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    PaymentOrder.countDocuments(where),
    PaymentOrder.aggregate([{ $group: { _id: '$status', totalAmount: { $sum: '$amount' }, count: { $sum: 1 }, refunded: { $sum: '$refundAmount' } } }]),
  ]);

  const paid = summaryAgg.find((s) => s._id === 'paid');
  const pending = summaryAgg.find((s) => s._id === 'pending');
  const refunded = summaryAgg.find((s) => s._id === 'refunded');

  ok(res, {
    items,
    summary: {
      totalRevenue: (paid?.totalAmount ?? 0),
      pendingAmount: (pending?.totalAmount ?? 0),
      refundedAmount: (refunded?.refundAmount ?? 0) + (paid?.refunded ?? 0),
      paidCount: paid?.count ?? 0,
      pendingCount: pending?.count ?? 0,
      failedCount: summaryAgg.find((s) => s._id === 'failed')?.count ?? 0,
    },
  }, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});

adminPaymentRoutes.post('/', requirePermission('payments.manage'), validate(paymentCreateSchema), async (req, res) => {
  const { student: studentId, course: courseId, batch: batchId, amount, status, provider, referenceId, notes } = req.body;
  const [student, course] = await Promise.all([
    User.findOne({ _id: studentId, role: 'student' }),
    Course.findById(courseId),
  ]);
  if (!student) throw notFound('Student');
  if (!course) throw notFound('Course');

  if (referenceId && (await PaymentOrder.exists({ paymentId: referenceId }))) {
    throw new AppError(409, 'DUPLICATE_TRANSACTION', 'A payment with this reference ID already exists.');
  }

  const order = await PaymentOrder.create({
    student: student._id,
    course: course._id,
    batch: batchId && isValidObjectId(batchId) ? batchId : null,
    amount,
    status,
    provider,
    orderId: makeOrderId(),
    paymentId: referenceId || '',
    invoiceNumber: makeInvoice(),
    referenceId,
    notes,
    paidAt: status === 'paid' ? new Date() : null,
    recordedBy: req.user!._id,
  });

  if (status === 'paid') {
    await enrollStudent({
      studentId: student._id,
      courseId: course._id,
      batchId: order.batch,
      source: 'payment',
      paymentOrderId: order._id,
      grantedBy: req.user!._id,
    });
  }

  await recordAudit({
    req, action: 'payment.create', resourceType: 'payment', resourceId: String(order._id),
    summary: `Recorded ${status} payment of ₹${amount} for ${student.name} (${course.title})`,
  });
  created(res, order, 'Payment recorded.');
});

adminPaymentRoutes.post('/:id/refund', requirePermission('payments.manage'), validate(paymentRefundSchema), async (req, res) => {
  const order = isValidObjectId(String(req.params.id)) ? await PaymentOrder.findById(String(req.params.id)) : null;
  if (!order) throw notFound('Payment');
  if (order.status !== 'paid') throw new AppError(400, 'INVALID_REFUND', 'Only paid orders can be refunded.');
  const refundAmt = req.body.amount ?? order.amount;
  if (refundAmt > order.amount) throw new AppError(422, 'INVALID_REFUND', 'Refund cannot exceed paid amount.');

  order.status = 'refunded';
  order.refundAmount = refundAmt;
  order.refundReason = req.body.reason;
  order.refundedAt = new Date();
  await order.save();

  if (refundAmt >= order.amount) {
    await revokeEnrollment({
      studentId: String(order.student),
      courseId: String(order.course),
      revokedBy: req.user!._id,
      reason: `Payment refunded (${order.orderId}): ${req.body.reason}`,
    }).catch(() => {});
  }

  await recordAudit({
    req, action: 'payment.refund', resourceType: 'payment', resourceId: String(order._id),
    summary: `Refunded ₹${refundAmt} for order ${order.orderId}: ${req.body.reason}`,
  });
  ok(res, order, 'Refund recorded.');
});

/** Verified backend webhook handler for payment gateways (e.g., Razorpay). Never trusts unverified client requests. */
paymentWebhookRoutes.post('/razorpay', async (req, res) => {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) throw new AppError(503, 'GATEWAY_NOT_CONFIGURED', 'Payment gateway webhook secret is not configured.');
  const signature = String(req.get('x-razorpay-signature') ?? '');
  const rawBody = JSON.stringify(req.body ?? {});
  const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
  if (!signature || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    throw new AppError(401, 'INVALID_SIGNATURE', 'Webhook signature verification failed.');
  }
  const event = String(req.body?.event ?? '');
  const payment = req.body?.payload?.payment?.entity;
  if (event === 'payment.captured' && payment?.order_id) {
    const order = await PaymentOrder.findOne({ orderId: payment.order_id });
    if (order && order.status !== 'paid') {
      order.status = 'paid';
      order.paymentId = String(payment.id ?? '');
      order.paidAt = new Date();
      await order.save();
      await enrollStudent({
        studentId: order.student,
        courseId: order.course,
        batchId: order.batch,
        source: 'payment',
        paymentOrderId: order._id,
      }).catch(() => {});
    }
  }
  ok(res, { received: true });
});
