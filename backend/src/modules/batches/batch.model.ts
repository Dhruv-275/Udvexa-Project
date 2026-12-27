import { Schema, model, type Model, type Types } from 'mongoose';
import { BATCH_STATUSES } from '../../shared/index.js';
import { baseOptions } from '../../utils/model.js';

export interface BatchFields {
  name: string;
  course: Types.ObjectId;
  academicSession: string;
  startDate: string;
  endDate: string;
  capacity: number;
  teachers: Types.ObjectId[];
  students: Types.ObjectId[];
  schedule: { day: string; startTime: string; endTime: string; subject: string; teacher: string }[];
  status: (typeof BATCH_STATUSES)[number];
  notes: string;
}

const schema = new Schema({
  name: { type: String, required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  academicSession: { type: String, default: '2026-27' },
  startDate: { type: String, required: true },
  endDate: { type: String, default: '' },
  capacity: { type: Number, default: 100 },
  teachers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  students: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  schedule: {
    type: [{ _id: false, day: String, startTime: String, endTime: String, subject: String, teacher: String }],
    default: [],
  },
  status: { type: String, enum: BATCH_STATUSES, default: 'active', index: true },
  notes: { type: String, default: '' },
}, baseOptions);

schema.index({ course: 1, name: 1 }, { unique: true });

export const Batch = model('Batch', schema) as unknown as Model<BatchFields>;
