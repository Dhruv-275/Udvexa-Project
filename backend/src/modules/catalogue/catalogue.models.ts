import { Schema, model, type Model } from 'mongoose';
import { ARTWORKS, CLASS_KINDS, COURSE_BADGES, COURSE_STATUSES, COURSE_VISIBILITIES, ENROLLMENT_TYPES, LEARNING_MODES, PRACTICE_KINDS } from '../../shared/index.js';
import { baseOptions } from '../../utils/model.js';

const categorySchema = new Schema({
  name: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  tagline: { type: String, required: true },
  description: { type: String, required: true },
  highlights: [String],
  image: { type: String, default: '' },
  artwork: { type: String, enum: ARTWORKS, default: 'projectile' },
  order: { type: Number, default: 0 },
  isPublished: { type: Boolean, default: true },
}, baseOptions);

const text = { type: String, default: '' };
const flag = (value: boolean) => ({ type: Boolean, default: value });
const amount = { type: Number, default: 0 };
const part = (fields: Record<string, unknown>) => new Schema(fields as any, { _id: false });

const curriculumTopic = part({ title: text, lessonIds: [String], notes: text });
const curriculumChapter = part({ title: text, topics: [curriculumTopic] });
const curriculumSubject = part({ subject: text, teacher: text, chapters: [curriculumChapter] });

const courseSchema = new Schema({
  title: { type: String, required: true },
  slug: { type: String, required: true, unique: true },
  category: { type: Schema.Types.ObjectId, ref: 'CourseCategory', required: true },
  classLevel: { type: String, required: true },
  summary: { type: String, required: true },
  description: { type: String, required: true },
  duration: { type: String, required: true },
  targetStudents: { type: String, required: true },
  modes: [{ type: String, enum: LEARNING_MODES }],
  subjects: [String],
  objectives: [String],
  outcomes: [String],
  features: [String],
  studyMaterial: { type: String, default: '' },
  testSeries: { type: String, default: '' },
  pricing: {
    type: part({ originalPrice: amount, price: amount, registrationFee: amount, isDemo: flag(true), note: text, plans: [part({ name: text, amount, unit: text, detail: text })] }),
    default: () => ({}),
  },
  syllabus: [part({ subject: text, focus: text, topics: [String] })],
  curriculum: { type: [curriculumSubject], default: [] },
  classes: [part({ kind: { type: String, enum: CLASS_KINDS, default: 'live' }, title: text, text, isAvailable: flag(true) })],
  practice: [part({ kind: { type: String, enum: PRACTICE_KINDS, default: 'material' }, title: text, text })],
  support: [part({ title: text, text })],
  schedule: [part({ day: text, time: text, detail: text })],
  batches: [part({ name: text, starts: text, days: text, timing: text, mode: text })],
  targetLabel: text,
  badge: { type: String, enum: COURSE_BADGES, default: '' },
  startMonth: text,
  endMonth: text,
  scheduleSummary: text,
  scheduleIsDemo: flag(false),
  /** Set by the brochure routes. The file itself is in the Brochure collection. */
  brochure: { type: part({ name: text, size: amount, updatedAt: Date }), default: null },
  faqs: [part({ question: text, answer: text })],
  image: { type: String, default: '' },
  bannerImage: { type: String, default: '' },
  targetExam: { type: String, default: '' },
  academicSession: { type: String, default: '' },
  enrollmentStartsAt: { type: String, default: '' },
  enrollmentEndsAt: { type: String, default: '' },
  status: { type: String, enum: COURSE_STATUSES, default: 'published', index: true },
  visibility: { type: String, enum: COURSE_VISIBILITIES, default: 'public', index: true },
  enrollmentType: { type: String, enum: ENROLLMENT_TYPES, default: 'open' },
  publishedAt: { type: Date, default: null },
  createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  updatedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  teachers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  artwork: { type: String, enum: ARTWORKS, default: 'projectile' },
  order: { type: Number, default: 0 },
  isPopular: { type: Boolean, default: false },
  isFree: { type: Boolean, default: false, index: true },
  isPublished: { type: Boolean, default: true },
}, baseOptions);
courseSchema.index({ isPublished: 1, category: 1, order: 1 });

export const CourseCategory = model('CourseCategory', categorySchema) as unknown as Model<any>;
export const Course = model('Course', courseSchema) as unknown as Model<any>;
