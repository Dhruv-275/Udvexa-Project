import { Router, type Request } from 'express';
import { isValidObjectId, Schema, model, type Model } from 'mongoose';
import { z } from 'zod';
import { extractYouTubeVideoId, lessonSchema, LIVE_STATUSES, STREAM_PROVIDERS, type LessonPlayback, type TestResult } from '../../shared/index.js';
import { hasPermission, isStaffUser, optionalAuth, requireAuth, requirePermission } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { canAccessLesson, canAccessTest, createScopedMediaToken, hasActiveEnrollment } from '../../services/access-policy.js';
import { getProviderStatuses, validateProviderLink } from '../../services/streaming.js';
import { adminCrud, listResource, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { baseOptions } from '../../utils/model.js';
import { recordAudit } from '../audit/audit.service.js';
import { Course } from '../catalogue/catalogue.models.js';
import { Enrollment } from '../enrollments/enrollment.model.js';
import { User } from '../users/user.model.js';

/** One class of a course: a recorded lecture, a scheduled live session, or a test. */
export const Lesson = model('Lesson', new Schema({
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true, index: true },
  batch: { type: Schema.Types.ObjectId, ref: 'Batch', default: null, index: true },
  kind: { type: String, enum: ['recorded', 'live', 'test'], required: true },
  title: { type: String, required: true },
  subject: { type: String, default: '' },
  chapter: { type: String, default: '' },
  topic: { type: String, default: '' },
  teacher: { type: String, default: '' },
  teacherId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  description: { type: String, default: '' },
  startsAt: { type: Date, default: null },
  endAt: { type: Date, default: null },
  durationMinutes: { type: Number, default: 60 },
  // The video or class link. Never sent in public lists: only through the play route, after the access check.
  videoUrl: { type: String, default: '' },
  recordingUrl: { type: String, default: '' },
  thumbnailUrl: { type: String, default: '' },
  provider: { type: String, enum: STREAM_PROVIDERS, default: 'youtube' },
  status: { type: String, enum: LIVE_STATUSES, default: 'scheduled' },
  chatEnabled: { type: Boolean, default: true },
  slowModeSeconds: { type: Number, default: 0 },
  mutedUsers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  bannedUsers: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
  testType: { type: String, enum: ['mock', 'chapter', 'subject', 'practice', 'full_length', 'pyq'], default: 'chapter' },
  passingMarks: { type: Number, default: 0 },
  difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
  instructions: { type: String, default: '' },
  resultPublished: { type: Boolean, default: true },
  attachments: { type: [{ _id: false, name: String, url: String, kind: String }], default: [] },
  viewsCount: { type: Number, default: 0 },
  isFree: { type: Boolean, default: false },
  isDemo: { type: Boolean, default: false },
  order: { type: Number, default: 0 },
  isPublished: { type: Boolean, default: true },
  // A test's questions. The answers never leave the server until the student submits and results are published.
  questions: {
    type: [{
      _id: false,
      text: String,
      type: { type: String, enum: ['mcq', 'multiple', 'numerical'], default: 'mcq' },
      options: [String],
      answer: Number,
      correctAnswers: { type: [Number], default: [] },
      numericalAnswer: { type: String, default: '' },
      marks: { type: Number, default: undefined },
      negativeMarks: { type: Number, default: undefined },
      difficulty: { type: String, default: 'medium' },
      imageUrl: { type: String, default: '' },
      explanation: { type: String, default: '' },
    }],
    default: [],
  },
  marksCorrect: { type: Number, default: 4 },
  marksWrong: { type: Number, default: 1 },
}, baseOptions)) as unknown as Model<any>;

/** One student's go at a test. Stores a snapshot of questions so later question bank edits do not alter active/submitted attempts. */
export const TestAttempt = model('TestAttempt', new Schema({
  lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  startedAt: { type: Date, required: true },
  submittedAt: { type: Date, default: null },
  answers: { type: [Schema.Types.Mixed], default: [] },
  questionSnapshot: { type: [Schema.Types.Mixed], default: undefined },
  marksCorrectSnapshot: { type: Number, default: undefined },
  marksWrongSnapshot: { type: Number, default: undefined },
  score: { type: Number, default: 0 },
  disputeNote: { type: String, default: '' },
}, baseOptions).index({ lesson: 1, user: 1 }, { unique: true })) as unknown as Model<any>;

/** What a student has watched and attended. */
export const LessonProgress = model('LessonProgress', new Schema({
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true },
  course: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
  firstPlayedAt: { type: Date, required: true },
  lastPlayedAt: { type: Date, required: true },
  completedAt: { type: Date, default: null },
  attendedLive: { type: Boolean, default: false },
  positionSeconds: { type: Number, default: 0 },
  durationSeconds: { type: Number, default: 0 },
  /** India-time dates (2027-04-05) the student opened it, for streaks. */
  days: { type: [String], default: [] },
}, baseOptions).index({ user: 1, lesson: 1 }, { unique: true })) as unknown as Model<any>;

/** Live class chat messages with moderation support. */
export const LiveChatMessage = model('LiveChatMessage', new Schema({
  lesson: { type: Schema.Types.ObjectId, ref: 'Lesson', required: true, index: true },
  user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  userName: { type: String, required: true },
  userRole: { type: String, default: 'student' },
  message: { type: String, required: true },
  isDeleted: { type: Boolean, default: false },
  reportedBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
}, baseOptions)) as unknown as Model<any>;

export const istDay = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
async function track(req: Request, lesson: any, change: { attended?: boolean; completed?: boolean; positionSeconds?: number; durationSeconds?: number }) {
  if (req.user?.role !== 'student') return;
  const now = new Date();
  const doc = await LessonProgress.findOneAndUpdate(
    { user: req.user._id, lesson: lesson._id },
    {
      $setOnInsert: { course: lesson.course, firstPlayedAt: now },
      $set: {
        lastPlayedAt: now,
        ...(change.attended ? { attendedLive: true } : {}),
        ...(change.positionSeconds !== undefined ? { positionSeconds: change.positionSeconds } : {}),
        ...(change.durationSeconds !== undefined ? { durationSeconds: change.durationSeconds } : {}),
      },
      $addToSet: { days: istDay(now) },
    },
    { upsert: true, new: true },
  );
  if ((change.attended || change.completed) && !doc.completedAt) await LessonProgress.updateOne({ _id: doc._id }, { completedAt: now });
}

/** Admins type times in India time. A value with its own offset is kept as it is. */
const toDate = (value: string) => {
  if (!value) return null;
  const date = new Date(/(z|[+-]\d\d:\d\d)$/i.test(value) ? value : `${value.slice(0, 16)}:00+05:30`);
  return Number.isNaN(date.getTime()) ? null : date;
};

async function checkLiveConflicts(data: Record<string, any>, existingId?: unknown) {
  if (data.kind !== 'live' || !data.startsAt || data.status === 'cancelled') return;
  const startMs = data.startsAt.getTime();
  const endMs = data.endAt ? data.endAt.getTime() : startMs + (data.durationMinutes || 60) * 60_000;
  if (endMs <= startMs) {
    throw new AppError(422, 'INVALID_TIME_RANGE', 'End time must be after start time.');
  }

  const candidates = await Lesson.find({
    kind: 'live',
    status: { $ne: 'cancelled' },
    startsAt: { $ne: null },
    ...(existingId ? { _id: { $ne: existingId } } : {}),
  }).select('title startsAt endAt durationMinutes teacher teacherId batch');

  for (const other of candidates) {
    const oStart = other.startsAt.getTime();
    const oEnd = other.endAt ? other.endAt.getTime() : oStart + (other.durationMinutes || 60) * 60_000;
    const overlaps = startMs < oEnd && endMs > oStart;
    if (!overlaps) continue;
    const sameTeacher = Boolean(
      (data.teacherId && other.teacherId && String(data.teacherId) === String(other.teacherId))
      || (data.teacher && other.teacher && data.teacher.trim().toLowerCase() === other.teacher.trim().toLowerCase()),
    );
    if (sameTeacher) {
      throw new AppError(409, 'TEACHER_CONFLICT', `Teacher already has another live class ("${other.title}") scheduled at this time.`);
    }
    if (data.batch && other.batch && String(data.batch) === String(other.batch)) {
      throw new AppError(409, 'BATCH_CONFLICT', `This batch already has another live class ("${other.title}") scheduled at this time.`);
    }
  }
}

const resource: Resource = {
  name: 'Class', model: Lesson, schema: lessonSchema, search: ['title', 'subject', 'chapter', 'topic', 'teacher'],
  filters: ['course', 'batch', 'kind', 'status', 'isPublished'], sort: { kind: 1, startsAt: 1, order: 1, createdAt: 1 },
  populate: { path: 'course', select: 'title slug' },
  beforeSave: async (data, existing) => {
    if (!(await Course.exists({ _id: data.course }))) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Choose a course.', [{ field: 'course', message: 'Choose a course' }]);
    }
    const linkCheck = validateProviderLink(data.provider ?? 'youtube', data.videoUrl);
    if (!linkCheck.ok) {
      throw new AppError(422, 'VALIDATION_ERROR', linkCheck.reason!, [{ field: 'videoUrl', message: linkCheck.reason! }]);
    }
    data.startsAt = data.kind === 'live' && !data.startsAt && data.status === 'live'
      ? (existing?.startsAt ?? new Date())
      : toDate(data.startsAt);
    data.endAt = toDate(data.endAt ?? '');
    if (!data.batch) data.batch = null;
    if (!data.teacherId) data.teacherId = null;
    if (data.kind !== 'test') data.questions = [];
    await checkLiveConflicts(data, existing?._id);
  },
};

const baseLessonCrud = adminCrud(resource);
export const adminLessonRoutes = Router();

adminLessonRoutes.get('/providers', requirePermission('classes.view', 'lectures.view'), (_req, res) => {
  ok(res, getProviderStatuses());
});

adminLessonRoutes.get('/', requirePermission('classes.view', 'lectures.view', 'tests.view', 'results.view'), (req, res) => {
  const base: Record<string, unknown> = {};
  if (req.user!.role === 'teacher' && !hasPermission(req.user, 'courses.manage')) {
    const allowedCourses = req.user!.assignedCourses ?? [];
    base.$or = [{ teacherId: req.user!._id }, { course: { $in: allowedCourses } }];
  }
  return listResource(resource, req, res, base);
});

adminLessonRoutes.get('/:id/results', requirePermission('results.view', 'tests.view'), async (req, res) => {
  const id = String(req.params.id);
  const test = isValidObjectId(id) ? await Lesson.findOne({ _id: id, kind: 'test' }).populate({ path: 'course', select: 'title' }) : null;
  if (!test) throw notFound('Test');
  const attempts = await TestAttempt.find({ lesson: test._id }).populate({ path: 'user', select: 'name email rollNumber currentClass' });
  const done = attempts.filter((a) => a.submittedAt && a.user);
  const total = testTotalMarks(test);
  const rows = done.map((a) => {
    const r = resultOf(test, a);
    return {
      attemptId: String(a._id),
      name: a.user.name, rollNumber: a.user.rollNumber ?? '', className: a.user.currentClass, email: a.user.email,
      score: r.score, total: r.total, percent: r.total ? Math.round((r.score / r.total) * 1000) / 10 : 0,
      correct: r.correct, wrong: r.wrong, skipped: r.skipped,
      minutes: Math.max(1, Math.round((a.submittedAt.getTime() - a.startedAt.getTime()) / 60_000)),
      submittedAt: a.submittedAt.toISOString(),
      disputeNote: a.disputeNote ?? '',
    };
  }).sort((a, b) => b.score - a.score || a.minutes - b.minutes);
  const ranked = rows.map((r) => ({ rank: 1 + rows.filter((x) => x.score > r.score).length, ...r }));
  ok(res, {
    test: {
      id: test.id, title: test.title, course: test.course?.title ?? '',
      startsAt: test.startsAt?.toISOString() ?? null, questions: test.questions.length, total,
      resultPublished: test.resultPublished ?? true,
    },
    average: rows.length ? Math.round((rows.reduce((n, r) => n + r.percent, 0) / rows.length) * 10) / 10 : null,
    rows: ranked,
    inProgress: attempts.length - done.length,
  });
});

adminLessonRoutes.patch('/:id/publish-results', requirePermission('results.manage'), validate(z.object({ resultPublished: z.boolean() })), async (req, res) => {
  const test = isValidObjectId(String(req.params.id)) ? await Lesson.findOne({ _id: String(req.params.id), kind: 'test' }) : null;
  if (!test) throw notFound('Test');
  test.resultPublished = req.body.resultPublished;
  await test.save();
  await recordAudit({
    req, action: req.body.resultPublished ? 'results.publish' : 'results.unpublish',
    resourceType: 'test', resourceId: test.id,
    summary: `${req.body.resultPublished ? 'Published' : 'Unpublished'} results for "${test.title}"`,
  });
  ok(res, { resultPublished: test.resultPublished }, test.resultPublished ? 'Results published to students.' : 'Results hidden from students.');
});

adminLessonRoutes.post('/:id/recalculate', requirePermission('results.manage'), async (req, res) => {
  const test = isValidObjectId(String(req.params.id)) ? await Lesson.findOne({ _id: String(req.params.id), kind: 'test' }) : null;
  if (!test) throw notFound('Test');
  const attempts = await TestAttempt.find({ lesson: test._id, submittedAt: { $ne: null } });
  for (const a of attempts) {
    a.score = computeScore(test.questions, a.answers, test.marksCorrect, test.marksWrong);
    await a.save();
  }
  await recordAudit({
    req, action: 'results.recalculate', resourceType: 'test', resourceId: test.id,
    summary: `Recalculated ${attempts.length} submission(s) for "${test.title}"`,
  });
  ok(res, { recalculated: attempts.length }, `Recalculated ${attempts.length} result(s).`);
});

adminLessonRoutes.patch('/:id/status', requirePermission('classes.manage'), validate(z.object({ status: z.enum(LIVE_STATUSES) })), async (req, res) => {
  const lesson = isValidObjectId(String(req.params.id)) ? await Lesson.findOne({ _id: String(req.params.id), kind: 'live' }) : null;
  if (!lesson) throw notFound('Live class');
  lesson.status = req.body.status;
  await lesson.save();
  await recordAudit({
    req, action: `live_class.${req.body.status}`, resourceType: 'lesson', resourceId: lesson.id,
    summary: `Changed live class "${lesson.title}" status to ${req.body.status}`,
  });
  ok(res, lesson, `Live class marked ${req.body.status}.`);
});

adminLessonRoutes.get('/:id/attendance', requirePermission('classes.view'), async (req, res) => {
  const lesson = isValidObjectId(String(req.params.id)) ? await Lesson.findById(String(req.params.id)) : null;
  if (!lesson) throw notFound('Class');
  const [students, progress] = await Promise.all([
    User.find({ role: 'student', courses: lesson.course, isActive: true, archivedAt: null }).select('name email rollNumber currentClass'),
    LessonProgress.find({ lesson: lesson._id }),
  ]);
  const byUser = new Map(progress.map((p) => [String(p.user), p]));
  ok(res, students.map((s) => {
    const p = byUser.get(String(s._id));
    return {
      studentId: String(s._id),
      name: s.name,
      email: s.email,
      rollNumber: s.rollNumber ?? '',
      currentClass: s.currentClass,
      attended: Boolean(p?.attendedLive),
      completed: Boolean(p?.completedAt),
      lastPlayedAt: p?.lastPlayedAt ?? null,
    };
  }));
});

/* ---------- Live Chat Moderation (Admin/Teacher) ---------- */
adminLessonRoutes.get('/:id/chat', requirePermission('classes.view'), async (req, res) => {
  const lesson = isValidObjectId(String(req.params.id)) ? await Lesson.findById(String(req.params.id)).select('chatEnabled slowModeSeconds mutedUsers bannedUsers') : null;
  if (!lesson) throw notFound('Class');
  const messages = await LiveChatMessage.find({ lesson: lesson._id }).sort({ createdAt: -1 }).limit(100);
  ok(res, { settings: lesson, messages: messages.reverse() });
});

adminLessonRoutes.patch('/:id/chat/settings', requirePermission('classes.manage'), validate(z.object({
  chatEnabled: z.boolean().optional(),
  slowModeSeconds: z.coerce.number().int().min(0).max(120).optional(),
})), async (req, res) => {
  const lesson = isValidObjectId(String(req.params.id)) ? await Lesson.findById(String(req.params.id)) : null;
  if (!lesson) throw notFound('Class');
  if (req.body.chatEnabled !== undefined) lesson.chatEnabled = req.body.chatEnabled;
  if (req.body.slowModeSeconds !== undefined) lesson.slowModeSeconds = req.body.slowModeSeconds;
  await lesson.save();
  ok(res, { chatEnabled: lesson.chatEnabled, slowModeSeconds: lesson.slowModeSeconds }, 'Chat settings updated.');
});

adminLessonRoutes.delete('/:id/chat/:msgId', requirePermission('classes.manage'), async (req, res) => {
  const msg = isValidObjectId(String(req.params.msgId)) ? await LiveChatMessage.findByIdAndUpdate(String(req.params.msgId), { isDeleted: true }, { new: true }) : null;
  if (!msg) throw notFound('Message');
  ok(res, msg, 'Message removed.');
});

adminLessonRoutes.post('/:id/chat/moderate-user', requirePermission('classes.manage'), validate(z.object({
  userId: z.string().regex(/^[a-f\d]{24}$/i),
  action: z.enum(['mute', 'unmute', 'ban', 'unban']),
})), async (req, res) => {
  const lesson = isValidObjectId(String(req.params.id)) ? await Lesson.findById(String(req.params.id)) : null;
  if (!lesson) throw notFound('Class');
  const { userId, action } = req.body;
  if (action === 'mute') await Lesson.updateOne({ _id: lesson._id }, { $addToSet: { mutedUsers: userId } });
  if (action === 'unmute') await Lesson.updateOne({ _id: lesson._id }, { $pull: { mutedUsers: userId } });
  if (action === 'ban') await Lesson.updateOne({ _id: lesson._id }, { $addToSet: { bannedUsers: userId } });
  if (action === 'unban') await Lesson.updateOne({ _id: lesson._id }, { $pull: { bannedUsers: userId } });
  ok(res, null, `User ${action}d.`);
});

adminLessonRoutes.use((req, res, next) => {
  if (req.method === 'GET') return requirePermission('classes.view', 'lectures.view', 'tests.view', 'results.view')(req, res, next);
  return requirePermission('classes.manage', 'lectures.manage', 'tests.manage')(req, res, next);
});
adminLessonRoutes.use(baseLessonCrud);

/** Turns a YouTube, Vimeo or Google Drive link into its player, a video file into a video, and anything else (Zoom, Meet) into a link. */
export function playbackOf(url: string, userId?: string): Omit<LessonPlayback, 'title'> {
  const localMedia = url.match(/^\/api\/v1\/media\/video\/([a-z0-9-]+)$/i);
  if (localMedia) {
    const src = userId ? `${url}?token=${encodeURIComponent(createScopedMediaToken(localMedia[1], userId))}` : url;
    return { type: 'video', src };
  }
  let u: URL;
  try { u = new URL(url); } catch { return { type: 'link', src: url }; }
  const youtube = extractYouTubeVideoId(url);
  if (youtube) return { type: 'iframe', src: `https://www.youtube-nocookie.com/embed/${youtube}?rel=0&modestbranding=1` };
  const host = u.hostname.replace(/^(www|m)\./, '');
  const vimeo = host === 'vimeo.com' ? u.pathname.match(/^\/(\d+)(?:\/(\w+))?/) : null;
  if (vimeo) return { type: 'iframe', src: `https://player.vimeo.com/video/${vimeo[1]}${vimeo[2] ? `?h=${vimeo[2]}` : ''}` };
  if (host === 'player.vimeo.com') return { type: 'iframe', src: u.href };
  const drive = host === 'drive.google.com' ? u.pathname.match(/^\/file\/d\/([\w-]+)/) : null;
  if (drive) return { type: 'iframe', src: `https://drive.google.com/file/d/${drive[1]}/preview` };
  if (/\.(mp4|webm|mov)$/i.test(u.pathname)) return { type: 'video', src: u.href };
  return { type: 'link', src: u.href };
}

const canWatch = async (req: Request, courseId: unknown) => {
  const user = req.user;
  if (!user) return false;
  if (isStaffUser(user)) return hasPermission(user, 'classes.view', 'lectures.view', 'courses.view');
  return hasActiveEnrollment(user, courseId);
};

const PUBLIC = '-videoUrl -recordingUrl -questions -isPublished -__v';
const shape = (doc: any, attempt?: any, progress?: any, enrolled = false) => {
  const { videoUrl, recordingUrl, questions, attachments, ...rest } = doc.toJSON();
  return {
    ...rest,
    attachments: enrolled || doc.isFree ? (attachments ?? []) : [],
    hasVideo: Boolean(videoUrl), hasRecording: Boolean(recordingUrl), questionCount: questions?.length ?? 0,
    myProgress: progress ? { completed: Boolean(progress.completedAt), attended: Boolean(progress.attendedLive), positionSeconds: progress.positionSeconds ?? 0 } : null,
    myAttempt: attempt ? { submitted: Boolean(attempt.submittedAt), score: attempt.score, total: testTotalMarks(doc) } : null,
  };
};

export const courseLessonRoutes = Router();
courseLessonRoutes.get('/:slug/lessons', optionalAuth, async (req, res) => {
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id');
  if (!course) throw notFound('Course');
  const enrolled = await canWatch(req, course._id);
  const lessons = await Lesson.find({ course: course._id, isPublished: true }).select('-isPublished -__v').sort({ order: 1, startsAt: 1, createdAt: 1 });
  const tests = lessons.filter((l) => l.kind === 'test').map((l) => l._id);
  const attempts = req.user && tests.length ? await TestAttempt.find({ user: req.user._id, lesson: { $in: tests } }) : [];
  const progress = req.user ? await LessonProgress.find({ user: req.user._id, course: course._id }) : [];
  const find = (list: any[], l: any) => list.find((a) => String(a.lesson) === String(l._id));
  ok(res, { enrolled, loggedIn: Boolean(req.user), lessons: lessons.map((l) => shape(l, find(attempts, l), find(progress, l), enrolled)) });
});

const EARLY_MINUTES = 15;
courseLessonRoutes.get('/:slug/lessons/:id/play', optionalAuth, async (req, res) => {
  const id = String(req.params.id);
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id isPublished status');
  const lesson = course && isValidObjectId(id) ? await Lesson.findOne({ _id: id, course: course._id, isPublished: true }) : null;
  if (!lesson) throw notFound('Class');
  if (lesson.kind === 'live' && lesson.status === 'cancelled') {
    throw new AppError(410, 'CLASS_CANCELLED', 'This live class was cancelled.');
  }
  const live = lesson.kind === 'live' && (lesson.startsAt || lesson.status === 'live');
  const ended = lesson.kind === 'live'
    && lesson.status !== 'live'
    && (lesson.status === 'completed' || Boolean(lesson.startsAt && Date.now() > lesson.startsAt.getTime() + (lesson.durationMinutes + 30) * 60_000));
  const url: string = ended ? lesson.recordingUrl : lesson.videoUrl;
  if (!url) throw new AppError(404, 'NO_VIDEO', ended ? 'The recording of this class will be added soon.' : live ? 'The link for this class has not been added yet.' : 'This lecture will be added soon.');
  if (!(await canAccessLesson(req.user, lesson, course!))) {
    if (!req.user) throw new AppError(401, 'UNAUTHENTICATED', 'Log in to watch this class.');
    throw new AppError(403, 'NOT_ENROLLED', 'This class is for students enrolled in the course.');
  }
  if (live && !ended && lesson.status !== 'live' && lesson.startsAt && (!req.user || req.user.role === 'student') && Date.now() < lesson.startsAt.getTime() - EARLY_MINUTES * 60_000) {
    throw new AppError(403, 'NOT_STARTED', `The class link opens ${EARLY_MINUTES} minutes before the class starts.`);
  }
  await track(req, lesson, { attended: Boolean(live && !ended) });
  await Lesson.updateOne({ _id: lesson._id }, { $inc: { viewsCount: 1 } });
  const prog = req.user ? await LessonProgress.findOne({ user: req.user._id, lesson: lesson._id }).select('positionSeconds') : null;
  res.set('Cache-Control', 'private, no-store');
  ok(res, { title: lesson.title, ...playbackOf(url, req.user?.id), positionSeconds: prog?.positionSeconds ?? 0 });
});

courseLessonRoutes.post('/:slug/lessons/:id/progress', requireAuth, validate(z.object({
  positionSeconds: z.coerce.number().min(0).max(86400),
  durationSeconds: z.coerce.number().min(0).max(86400).optional(),
})), async (req, res) => {
  const id = String(req.params.id);
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id isPublished status');
  const lesson = course && isValidObjectId(id) ? await Lesson.findOne({ _id: id, course: course._id, isPublished: true, kind: { $ne: 'test' } }) : null;
  if (!lesson) throw notFound('Class');
  if (!(await canAccessLesson(req.user, lesson, course!))) throw new AppError(403, 'NOT_ENROLLED', 'This class is for students enrolled in the course.');
  const completed = Boolean(req.body.durationSeconds && req.body.positionSeconds >= req.body.durationSeconds * 0.9);
  await track(req, lesson, { positionSeconds: req.body.positionSeconds, durationSeconds: req.body.durationSeconds, completed });
  ok(res, { saved: true, completed });
});

/** The student marks a lecture or a class recording as finished. */
courseLessonRoutes.post('/:slug/lessons/:id/complete', requireAuth, async (req, res) => {
  const id = String(req.params.id);
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id isPublished status');
  const lesson = course && isValidObjectId(id) ? await Lesson.findOne({ _id: id, course: course._id, isPublished: true, kind: { $ne: 'test' } }) : null;
  if (!lesson) throw notFound('Class');
  if (!(await canAccessLesson(req.user, lesson, course!))) throw new AppError(403, 'NOT_ENROLLED', 'This class is for students enrolled in the course.');
  await track(req, lesson, { completed: true });
  ok(res, { completed: req.user!.role === 'student' }, 'Marked as completed.');
});

/* ---------- Live Chat (Student / Enrolled) ---------- */
courseLessonRoutes.get('/:slug/lessons/:id/chat', requireAuth, async (req, res) => {
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id isPublished status');
  const lesson = course && isValidObjectId(String(req.params.id)) ? await Lesson.findOne({ _id: String(req.params.id), course: course._id, isPublished: true }) : null;
  if (!lesson) throw notFound('Class');
  if (!(await canAccessLesson(req.user, lesson, course!))) throw new AppError(403, 'NOT_ENROLLED', 'Not enrolled.');
  const messages = await LiveChatMessage.find({ lesson: lesson._id, isDeleted: false }).sort({ createdAt: -1 }).limit(80);
  ok(res, { chatEnabled: lesson.chatEnabled, slowModeSeconds: lesson.slowModeSeconds, messages: messages.reverse() });
});

courseLessonRoutes.post('/:slug/lessons/:id/chat', requireAuth, validate(z.object({ message: z.string().trim().min(1).max(500) })), async (req, res) => {
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id isPublished status');
  const lesson = course && isValidObjectId(String(req.params.id)) ? await Lesson.findOne({ _id: String(req.params.id), course: course._id, isPublished: true }) : null;
  if (!lesson) throw notFound('Class');
  if (!(await canAccessLesson(req.user, lesson, course!))) throw new AppError(403, 'NOT_ENROLLED', 'Not enrolled.');
  if (!lesson.chatEnabled) throw new AppError(403, 'CHAT_DISABLED', 'Live chat is disabled for this session.');
  if ((lesson.bannedUsers ?? []).some((u: any) => String(u) === req.user!.id)) throw new AppError(403, 'CHAT_BANNED', 'You are banned from chat in this session.');
  if ((lesson.mutedUsers ?? []).some((u: any) => String(u) === req.user!.id)) throw new AppError(403, 'CHAT_MUTED', 'You are muted in this chat.');
  if (lesson.slowModeSeconds > 0 && req.user!.role === 'student') {
    const last = await LiveChatMessage.findOne({ lesson: lesson._id, user: req.user!._id }).sort({ createdAt: -1 });
    if (last && Date.now() - last.get('createdAt').getTime() < lesson.slowModeSeconds * 1000) {
      throw new AppError(429, 'SLOW_MODE', `Slow mode is active. Wait ${lesson.slowModeSeconds} seconds between messages.`);
    }
  }
  const msg = await LiveChatMessage.create({ lesson: lesson._id, user: req.user!._id, userName: req.user!.name, userRole: req.user!.role, message: req.body.message });
  created(res, msg, 'Message sent.');
});

courseLessonRoutes.post('/:slug/lessons/:id/chat/:msgId/report', requireAuth, async (req, res) => {
  const msg = isValidObjectId(String(req.params.msgId))
    ? await LiveChatMessage.findByIdAndUpdate(String(req.params.msgId), { $addToSet: { reportedBy: req.user!._id } }, { new: true })
    : null;
  if (!msg) throw notFound('Message');
  ok(res, null, 'Message reported to moderators.');
});

/* ---------- Tests: supports MCQ, multiple-correct, numerical, snapshots, and gated result publication ---------- */
const GRACE = 2 * 60_000;
const findTest = async (req: Request) => {
  if (!req.user || req.user.role !== 'student') {
    throw new AppError(403, 'FORBIDDEN', 'Only enrolled students can attempt tests.');
  }
  const id = String(req.params.id);
  const course = await Course.findOne({ slug: String(req.params.slug), isPublished: true, status: { $nin: ['draft', 'archived'] } }).select('_id');
  const test = course && isValidObjectId(id) ? await Lesson.findOne({ _id: id, course: course._id, kind: 'test', isPublished: true }) : null;
  if (!test) throw notFound('Test');
  if (!(await canAccessTest(req.user, test))) {
    throw new AppError(403, 'NOT_ENROLLED', 'You must be enrolled in this course to attempt this test.');
  }
  return test;
};
const cleanAnswers = (value: unknown, questions: any[]) => Array.from({ length: questions.length }, (_, i) => {
  const a = Array.isArray(value) ? value[i] : null;
  const qType = questions[i]?.type ?? 'mcq';
  if (qType === 'numerical') return typeof a === 'string' && a.trim() ? a.trim().slice(0, 60) : typeof a === 'number' ? String(a) : null;
  if (qType === 'multiple') return Array.isArray(a) ? a.filter((x) => Number.isInteger(x) && x >= 0 && x <= 5) : null;
  return Number.isInteger(a) && a >= 0 && a <= 5 ? a : null;
});
const endsAt = (test: any, attempt: any) => attempt.startedAt.getTime() + test.durationMinutes * 60_000;

export function isQuestionCorrect(q: any, ans: unknown): boolean {
  const type = q.type ?? 'mcq';
  if (type === 'numerical') {
    return typeof ans === 'string' && String(q.numericalAnswer ?? '').trim().toLowerCase() === ans.trim().toLowerCase();
  }
  if (type === 'multiple') {
    const expected = [...(q.correctAnswers ?? [])].sort().join(',');
    const got = Array.isArray(ans) ? [...new Set(ans)].sort().join(',') : '';
    return Boolean(expected) && expected === got;
  }
  return ans === q.answer;
}

export function testTotalMarks(test: any) {
  const qs = test.questions ?? [];
  return qs.reduce((sum: number, q: any) => sum + (q.marks ?? test.marksCorrect ?? 4), 0);
}

export function computeScore(questions: any[], answers: any[], defaultCorrect = 4, defaultWrong = 1) {
  let score = 0;
  questions.forEach((q: any, i: number) => {
    const a = answers[i];
    if (a === null || a === undefined || (Array.isArray(a) && a.length === 0)) return;
    const pos = q.marks ?? defaultCorrect;
    const neg = q.negativeMarks ?? defaultWrong;
    score += isQuestionCorrect(q, a) ? pos : -neg;
  });
  return score;
}

async function finish(test: any, attempt: any) {
  const qs = attempt.questionSnapshot?.length ? attempt.questionSnapshot : test.questions;
  const mc = attempt.marksCorrectSnapshot ?? test.marksCorrect;
  const mw = attempt.marksWrongSnapshot ?? test.marksWrong;
  attempt.score = computeScore(qs, attempt.answers, mc, mw);
  attempt.submittedAt = new Date();
  await attempt.save();
}

function resultOf(test: any, attempt: any): TestResult {
  const sourceQs = attempt.questionSnapshot?.length ? attempt.questionSnapshot : test.questions;
  const mc = attempt.marksCorrectSnapshot ?? test.marksCorrect;
  const mw = attempt.marksWrongSnapshot ?? test.marksWrong;
  const yours = (i: number) => attempt.answers[i] ?? null;
  const qs = sourceQs.map((q: any, i: number) => ({
    text: q.text,
    type: q.type ?? 'mcq',
    options: q.options ?? [],
    answer: q.answer ?? 0,
    correctAnswers: q.correctAnswers ?? [],
    numericalAnswer: q.numericalAnswer ?? '',
    imageUrl: q.imageUrl ?? '',
    explanation: q.explanation ?? '',
    yours: yours(i),
  }));
  const correct = sourceQs.filter((q: any, i: number) => isQuestionCorrect(q, yours(i))).length;
  const skipped = sourceQs.filter((_: any, i: number) => {
    const a = yours(i);
    return a === null || a === undefined || (Array.isArray(a) && a.length === 0);
  }).length;
  const total = sourceQs.reduce((sum: number, q: any) => sum + (q.marks ?? mc), 0);
  return {
    title: test.title, score: attempt.score, total, correct, wrong: qs.length - correct - skipped, skipped,
    marksCorrect: mc, marksWrong: mw, submittedAt: attempt.submittedAt.toISOString(), questions: qs,
  };
}

function visibleResultFor(test: any, attempt: any, req: Request) {
  const baseResult = resultOf(test, attempt);
  const activeQs = attempt.questionSnapshot?.length ? attempt.questionSnapshot : test.questions;
  if (req.user?.role === 'student' && test.resultPublished === false) {
    return { ...baseResult, questions: [], score: 0, correct: 0, wrong: 0, skipped: activeQs.length, pendingPublication: true };
  }
  return baseResult;
}

courseLessonRoutes.post('/:slug/lessons/:id/test/start', requireAuth, async (req, res) => {
  const test = await findTest(req);
  res.set('Cache-Control', 'private, no-store');
  if (test.status === 'cancelled') throw new AppError(410, 'TEST_CANCELLED', 'This test has been cancelled.');
  let attempt = await TestAttempt.findOne({ lesson: test._id, user: req.user!._id });
  if (!attempt) {
    if (req.user!.role === 'student' && test.startsAt && Date.now() < test.startsAt.getTime()) {
      throw new AppError(403, 'NOT_STARTED', 'This test has not started yet. It opens at the time shown.');
    }
    if (req.user!.role === 'student' && test.endAt && Date.now() > test.endAt.getTime()) {
      throw new AppError(403, 'TEST_ENDED', 'The submission window for this test has closed.');
    }
    attempt = await TestAttempt.create({
      lesson: test._id,
      user: req.user!._id,
      startedAt: new Date(),
      answers: cleanAnswers([], test.questions),
      questionSnapshot: test.questions.map((q: any) => q.toObject?.() ?? q),
      marksCorrectSnapshot: test.marksCorrect,
      marksWrongSnapshot: test.marksWrong,
    });
  }
  const activeQs = attempt.questionSnapshot?.length ? attempt.questionSnapshot : test.questions;
  if (!attempt.submittedAt && Date.now() > endsAt(test, attempt) + GRACE) await finish(test, attempt);
  if (attempt.submittedAt) {
    return ok(res, { status: 'submitted', result: visibleResultFor(test, attempt, req) });
  }
  ok(res, {
    status: 'open', title: test.title, durationMinutes: test.durationMinutes, marksCorrect: test.marksCorrect, marksWrong: test.marksWrong,
    secondsLeft: Math.max(0, Math.round((endsAt(test, attempt) - Date.now()) / 1000)),
    questions: activeQs.map((q: any) => ({ text: q.text, options: q.options, type: q.type ?? 'mcq', imageUrl: q.imageUrl ?? '' })),
    answers: cleanAnswers(attempt.answers, activeQs),
  });
});

/** Saves answers as the student goes, and submits them when asked. Answers sent after the time is up are not counted. */
const answerRoute = (submit: boolean) => async (req: Request, res: any) => {
  const test = await findTest(req);
  const attempt = await TestAttempt.findOne({ lesson: test._id, user: req.user!._id });
  if (!attempt) throw new AppError(409, 'NOT_STARTED', 'Start the test first.');
  if (attempt.submittedAt) return ok(res, { status: 'submitted', result: visibleResultFor(test, attempt, req) });
  const activeQs = attempt.questionSnapshot?.length ? attempt.questionSnapshot : test.questions;
  const inTime = Date.now() <= endsAt(test, attempt) + GRACE;
  if (inTime) {
    attempt.answers = cleanAnswers(req.body?.answers, activeQs);
    attempt.markModified('answers');
  }
  if (submit || !inTime) {
    await finish(test, attempt);
    return ok(res, { status: 'submitted', result: visibleResultFor(test, attempt, req) });
  }
  await attempt.save();
  ok(res, { saved: true });
};
courseLessonRoutes.put('/:slug/lessons/:id/test/answers', requireAuth, answerRoute(false));
courseLessonRoutes.post('/:slug/lessons/:id/test/submit', requireAuth, answerRoute(true));

/** The signed-in student's courses, each with its next live class. */
export const myRoutes = Router();
myRoutes.get('/courses', requireAuth, async (req, res) => {
  const activeEnrollments = await Enrollment.find({ student: req.user!._id, status: { $in: ['active', 'completed'] } }).select('course status batch enrolledAt');
  const revokedOrExpired = new Set(
    (await Enrollment.find({ student: req.user!._id, status: { $in: ['revoked', 'expired'] } }).select('course')).map((e) => String(e.course)),
  );
  const enrolledIds = new Set<string>(activeEnrollments.map((e) => String(e.course)));
  for (const c of req.user!.courses ?? []) {
    if (!revokedOrExpired.has(String(c))) enrolledIds.add(String(c));
  }
  const courses = await Course.find({ _id: { $in: [...enrolledIds] }, isPublished: true, status: { $nin: ['draft', 'archived'] } })
    .select('title slug summary image artwork classLevel category duration')
    .populate({ path: 'category', select: 'name slug' });
  const cIds = courses.map((c) => c._id);
  const [upcoming, counts, completedProg] = await Promise.all([
    Lesson.find({ course: { $in: cIds }, kind: 'live', status: { $ne: 'cancelled' }, isPublished: true, startsAt: { $gte: new Date(Date.now() - 3 * 3600_000) } })
      .select(PUBLIC).sort({ startsAt: 1 }),
    Lesson.aggregate([{ $match: { course: { $in: cIds }, kind: { $ne: 'test' }, isPublished: true } }, { $group: { _id: '$course', n: { $sum: 1 } } }]),
    LessonProgress.find({ user: req.user!._id, course: { $in: cIds }, completedAt: { $ne: null } }).select('course'),
  ]);
  ok(res, courses.map((c) => {
    const totalLessons = counts.find((x) => String(x._id) === String(c._id))?.n ?? 0;
    const completedLessons = completedProg.filter((p) => String(p.course) === String(c._id)).length;
    const enroll = activeEnrollments.find((e) => String(e.course) === String(c._id));
    return {
      course: c,
      enrollmentStatus: enroll?.status ?? 'active',
      nextLive: upcoming.find((l) => String(l.course) === String(c._id)) ?? null,
      recorded: totalLessons,
      completedLessons,
      progressPercent: totalLessons ? Math.round((completedLessons / totalLessons) * 100) : 0,
    };
  }));
});
