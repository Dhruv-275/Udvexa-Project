import { Schema, model, type Model, type Types } from 'mongoose';
import { ENROLLMENT_SOURCES, ENROLLMENT_STATUSES, type EnrollmentSource, type EnrollmentStatus } from '../../shared/index.js';
import { baseOptions } from '../../utils/model.js';

export interface EnrollmentFields {
  student: Types.ObjectId;
  course: Types.ObjectId;
  batch: Types.ObjectId | null;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  enrolledAt: Date;
  startsAt: Date | null;
  expiresAt: Date | null;
  completedAt: Date | null;
  revokedAt: Date | null;
  grantedBy: Types.ObjectId | null;
  revokedBy: Types.ObjectId | null;
  paymentOrder: Types.ObjectId | null;
  notes: string;
  metadata: Record<string, unknown>;
}

const schema = new Schema({
  student: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', default: null },
  status: { type: String, enum: ENROLLMENT_STATUSES, default: 'active', index: true },
  source: { type: String, enum: ENROLLMENT_SOURCES, default: 'admin' },
  enrolledAt: { type: Date, default: Date.now },
  startsAt: { type: Date, default: null },
  expiresAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  revokedAt: { type: Date, default: null },
  grantedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  revokedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  paymentOrder: { type: Schema.Types.ObjectId, ref: 'PaymentOrder', default: null },
  notes: { type: String, default: '' },
  metadata: { type: Schema.Types.Mixed, default: {} },
}, baseOptions);

schema.index({ student: 1, course: 1, status: 1 });
schema.index({ course: 1, status: 1 });
schema.index({ student: 1, status: 1 });
schema.index({ batch: 1, status: 1 });
// Guarantees at most one active enrollment per student+course while preserving historical revoked/completed/expired rows.
schema.index(
  { student: 1, course: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);

export const Enrollment = model('Enrollment', schema) as unknown as Model<EnrollmentFields>;
