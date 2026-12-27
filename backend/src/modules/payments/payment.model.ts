import { Schema, model, type Model, type Types } from 'mongoose';
import { PAYMENT_STATUSES } from '../../shared/index.js';
import { baseOptions } from '../../utils/model.js';

export interface PaymentOrderFields {
  student: Types.ObjectId;
  course: Types.ObjectId;
  batch: Types.ObjectId | null;
  amount: number;
  currency: string;
  status: (typeof PAYMENT_STATUSES)[number];
  provider: 'manual' | 'razorpay' | 'cash' | 'bank_transfer' | 'upi';
  orderId: string;
  paymentId: string;
  invoiceNumber: string;
  referenceId: string;
  notes: string;
  refundAmount: number;
  refundReason: string;
  refundedAt: Date | null;
  paidAt: Date | null;
  recordedBy: Types.ObjectId | null;
}

const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', default: null },
  amount: { type: Number, required: true, min: 0 },
  currency: { type: String, default: 'INR' },
  status: { type: String, enum: PAYMENT_STATUSES, default: 'pending', index: true },
  provider: { type: String, enum: ['manual', 'razorpay', 'cash', 'bank_transfer', 'upi'], default: 'manual' },
  orderId: { type: String, required: true, unique: true },
  paymentId: { type: String, default: '' },
  invoiceNumber: { type: String, required: true, unique: true },
  referenceId: { type: String, default: '' },
  notes: { type: String, default: '' },
  refundAmount: { type: Number, default: 0 },
  refundReason: { type: String, default: '' },
  refundedAt: { type: Date, default: null },
  paidAt: { type: Date, default: null },
  recordedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, baseOptions);

schema.index({ student: 1, status: 1, createdAt: -1 });
schema.index({ paymentId: 1 }, { unique: true, partialFilterExpression: { paymentId: { $gt: '' } } });

export const PaymentOrder = model('PaymentOrder', schema) as unknown as Model<PaymentOrderFields>;
