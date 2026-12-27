import { Schema, model, type HydratedDocument, type Model, type Types } from 'mongoose';
import { PERMISSIONS, resolvePermissions, ROLES, type Permission, type Role } from '../../shared/index.js';

export interface UserFields {
  name: string; email: string; mobile: string; passwordHash: string; role: Role; currentClass: string;
  isActive: boolean; lastLoginAt: Date | null; courses: Types.ObjectId[]; rollNumber?: string; weeklyGoal?: number;
  resetTokenHash?: string; resetExpiresAt?: Date;
  permissions: Permission[];
  batches: Types.ObjectId[];
  assignedCourses: Types.ObjectId[];
  avatar: string;
  qualification: string;
  experience: string;
  specialization: string;
  subjects: string[];
  archivedAt: Date | null;
  failedLoginAttempts: number;
  lockUntil: Date | null;
}
export type UserDoc = HydratedDocument<UserFields>;

const schema = new Schema({
  name: { type: String, required: true },
  email: { type: String, required: true, unique: true, lowercase: true },
  mobile: { type: String, required: true, unique: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'student', index: true },
  currentClass: { type: String, default: '' },
  isActive: { type: Boolean, default: true, index: true },
  courses: { type: [{ type: Schema.Types.ObjectId, ref: 'Course' }], default: [] },
  batches: { type: [{ type: Schema.Types.ObjectId, ref: 'Batch' }], default: [] },
  assignedCourses: { type: [{ type: Schema.Types.ObjectId, ref: 'Course' }], default: [] },
  permissions: { type: [{ type: String, enum: PERMISSIONS }], default: [] },
  rollNumber: { type: String, unique: true, sparse: true },
  weeklyGoal: { type: Number, default: 5 },
  avatar: { type: String, default: '' },
  qualification: { type: String, default: '' },
  experience: { type: String, default: '' },
  specialization: { type: String, default: '' },
  subjects: { type: [String], default: [] },
  archivedAt: { type: Date, default: null, index: true },
  lastLoginAt: { type: Date, default: null },
  failedLoginAttempts: { type: Number, default: 0, select: false },
  lockUntil: { type: Date, default: null, select: false },
  resetTokenHash: { type: String, select: false },
  resetExpiresAt: { type: Date, select: false },
}, {
  timestamps: true,
  toJSON: {
    // Last line of defence: credentials can never be serialised into a response.
    transform: (_doc: unknown, ret: any) => {
      ret.id = String(ret._id);
      if (ret.role) ret.effectivePermissions = resolvePermissions(ret.role, ret.permissions);
      for (const key of ['_id', '__v', 'passwordHash', 'resetTokenHash', 'resetExpiresAt', 'failedLoginAttempts', 'lockUntil']) delete ret[key];
      return ret;
    },
  },
});

/** Running numbers, for roll numbers. */
const Counter = model('Counter', new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false })) as unknown as Model<{ _id: string; seq: number }>;
/** UDX, the year joined, and a running number: UDX2600042. */
export async function nextRollNumber(date = new Date()) {
  const c = await Counter.findOneAndUpdate({ _id: 'rollNumber' }, { $inc: { seq: 1 } }, { upsert: true, new: true });
  return `UDX${String(date.getFullYear()).slice(2)}${String(c!.seq).padStart(5, '0')}`;
}
schema.pre('save', async function () {
  const doc = this as unknown as UserDoc;
  if (doc.role === 'student' && !doc.rollNumber) doc.rollNumber = await nextRollNumber(doc.get('createdAt') ?? new Date());
});

export const User = model('User', schema) as unknown as Model<UserFields>;
