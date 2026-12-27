import { Schema, model, type Model, type Types } from 'mongoose';
import { baseOptions } from '../../utils/model.js';

export interface AuditLogFields {
  actor: Types.ObjectId | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  metadata: Record<string, unknown>;
  ip: string;
  userAgent: string;
}

const schema = new Schema({
  actor: { type: Schema.Types.ObjectId, ref: 'User', default: null, index: true },
  actorName: { type: String, default: 'System' },
  actorEmail: { type: String, default: '' },
  actorRole: { type: String, default: '' },
  action: { type: String, required: true, index: true },
  resourceType: { type: String, required: true, index: true },
  resourceId: { type: String, default: '', index: true },
  summary: { type: String, required: true },
  metadata: { type: Schema.Types.Mixed, default: {} },
  ip: { type: String, default: '' },
  userAgent: { type: String, default: '' },
}, baseOptions);

schema.index({ createdAt: -1 });
schema.index({ resourceType: 1, action: 1, createdAt: -1 });

export const AuditLog = model('AuditLog', schema) as unknown as Model<AuditLogFields>;
