import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { z } from 'zod';
import { categorySchema, courseSchema, COURSE_STATUSES, curriculumSubjectSchema } from '../../shared/index.js';
import { hasPermission, optionalAuth, requirePermission } from '../../middleware/auth.js';
import { canAccessCourse } from '../../services/access-policy.js';
import { validate } from '../../middleware/validate.js';
import { adminCrud, listResource, type Resource } from '../../utils/crud.js';
import { AppError, created, notFound, ok } from '../../utils/http.js';
import { queryString, slugify } from '../../utils/text.js';
import { recordAudit } from '../audit/audit.service.js';
import { Batch } from '../batches/batch.model.js';
import { Enrollment } from '../enrollments/enrollment.model.js';
import { Lesson, LessonProgress, TestAttempt } from '../lessons/lesson.routes.js';
import { User } from '../users/user.model.js';
import { adminBrochureRoutes, Brochure, brochureRoutes } from './brochure.js';
import { Course, CourseCategory } from './catalogue.models.js';

const categories: Resource = {
  name: 'Category', model: CourseCategory, schema: categorySchema, search: ['name', 'tagline'], filters: ['isPublished'], slugFrom: 'name',
  beforeDelete: async (doc) => {
    if (await Course.exists({ category: doc._id })) {
      throw new AppError(409, 'CATEGORY_IN_USE', 'Move or delete the courses in this category first.');
    }
  },
};
const courses: Resource = {
  name: 'Course', model: Course, schema: courseSchema, search: ['title', 'summary', 'classLevel', 'targetExam'],
  filters: ['category', 'isPublished', 'isPopular', 'status'], slugFrom: 'title',
  populate: { path: 'category', select: 'name slug' },
  omitFromLists: ['syllabus', 'curriculum', 'classes', 'practice', 'support', 'schedule', 'batches', 'faqs'],
  beforeDelete: async (doc) => {
    const [enrolledUser, activeEnrollment] = await Promise.all([
      User.exists({ courses: doc._id }),
      Enrollment.exists({ course: doc._id, status: { $in: ['active', 'completed'] } }),
    ]);
    if (enrolledUser || activeEnrollment) {
      throw new AppError(409, 'COURSE_HAS_STUDENTS', 'This course has enrolled students. Archive or unpublish it instead.');
    }
    await Brochure.deleteOne({ course: doc._id });
  },
  beforeSave: async (data, existing) => {
    if (!(await CourseCategory.exists({ _id: data.category }))) {
      throw new AppError(422, 'VALIDATION_ERROR', 'Choose a category.', [{ field: 'category', message: 'Choose a category' }]);
    }
    if (data.status) data.isPublished = data.status === 'published';
    else data.status = data.isPublished ? 'published' : 'draft';
    if (data.isPublished && (!existing || !existing.isPublished) && !existing?.publishedAt && !data.publishedAt) {
      data.publishedAt = new Date();
    }
  },
};

export const categoryRoutes = Router();
categoryRoutes.get('/', async (_req, res) => ok(res, await CourseCategory.find({ isPublished: true }).sort({ order: 1 })));
categoryRoutes.get('/:slug', async (req, res) => {
  const doc = await CourseCategory.findOne({ slug: String(req.params.slug), isPublished: true });
  if (!doc) throw notFound('Category');
  ok(res, doc);
});

export const courseRoutes = Router();
courseRoutes.get('/', optionalAuth, async (req, res) => {
  const base: Record<string, unknown> = { isPublished: true, status: { $nin: ['draft', 'archived'] }, visibility: { $ne: 'private' } };
  const slug = queryString(req.query.category);
  if (slug) base.category = (await CourseCategory.findOne({ slug }))?._id ?? null;
  await listResource(courses, req, res, base);
});
courseRoutes.get('/:slug', optionalAuth, async (req, res) => {
  const doc = await Course.findOne({ slug: String(req.params.slug) }).populate(courses.populate!);
  if (!doc || !(await canAccessCourse(req.user, doc))) throw notFound('Course');
  ok(res, doc);
});

export const adminCategoryRoutes = adminCrud(categories);

const baseCourseRouter = adminCrud(courses);
export const adminCourseRoutes = Router();

adminCourseRoutes.get('/', requirePermission('courses.view'), (req, res) => {
  const base: Record<string, unknown> = {};
  if (req.user!.role === 'teacher' && !hasPermission(req.user, 'courses.manage')) {
    base.$or = [{ teachers: req.user!._id }, { _id: { $in: req.user!.assignedCourses ?? [] } }];
  }
  return listResource(courses, req, res, base);
});

adminCourseRoutes.get('/:id/analytics', requirePermission('courses.view'), async (req, res) => {
  const id = String(req.params.id);
  const course = isValidObjectId(id) ? await Course.findById(id) : null;
  if (!course) throw notFound('Course');
  const [studentsCount, batchesCount, lessons, progress, attempts] = await Promise.all([
    User.countDocuments({ role: 'student', courses: course._id, isActive: true, archivedAt: null }),
    Batch.countDocuments({ course: course._id }),
    Lesson.find({ course: course._id }).select('kind questions marksCorrect'),
    LessonProgress.find({ course: course._id }).select('completedAt attendedLive'),
    TestAttempt.find({ submittedAt: { $ne: null } }).populate({ path: 'lesson', match: { course: course._id }, select: 'questions marksCorrect' }),
  ]);
  const validAttempts = attempts.filter((a: any) => a.lesson);
  const percents = validAttempts.map((a: any) => {
    const total = (a.lesson.questions?.length ?? 0) * (a.lesson.marksCorrect ?? 4);
    return total ? (a.score / total) * 100 : 0;
  });
  ok(res, {
    courseId: String(course._id),
    studentsCount,
    batchesCount,
    recordedCount: lessons.filter((l) => l.kind === 'recorded').length,
    liveCount: lessons.filter((l) => l.kind === 'live').length,
    testCount: lessons.filter((l) => l.kind === 'test').length,
    completionsCount: progress.filter((p) => p.completedAt).length,
    averageTestPercent: percents.length ? Math.round((percents.reduce((n, x) => n + x, 0) / percents.length) * 10) / 10 : null,
  });
});

adminCourseRoutes.post('/:id/duplicate', requirePermission('courses.manage'), async (req, res) => {
  const id = String(req.params.id);
  const existing = isValidObjectId(id) ? await Course.findById(id).lean() : null;
  if (!existing) throw notFound('Course');
  const { _id, createdAt, updatedAt, brochure, ...rest } = existing as any;
  const baseSlug = slugify(`${existing.slug}-copy`);
  let candidate = baseSlug;
  let n = 1;
  while (await Course.exists({ slug: candidate })) {
    n += 1;
    candidate = `${baseSlug}-${n}`;
  }
  const copy = await Course.create({
    ...rest,
    title: `${existing.title} (Copy)`,
    slug: candidate,
    isPublished: false,
    status: 'draft',
    brochure: null,
  });
  await recordAudit({
    req, action: 'course.duplicate', resourceType: 'course', resourceId: String(copy._id),
    summary: `Duplicated course "${existing.title}" as "${copy.title}"`,
  });
  created(res, copy, 'Course duplicated.');
});

adminCourseRoutes.patch('/:id/status', requirePermission('courses.manage'), validate(z.object({ status: z.enum(COURSE_STATUSES) })), async (req, res) => {
  const id = String(req.params.id);
  const course = isValidObjectId(id) ? await Course.findById(id) : null;
  if (!course) throw notFound('Course');
  course.status = req.body.status;
  course.isPublished = req.body.status === 'published';
  if (course.isPublished && !course.publishedAt) course.publishedAt = new Date();
  await course.save();
  await recordAudit({
    req, action: `course.${req.body.status}`, resourceType: 'course', resourceId: String(course._id),
    summary: `Set course "${course.title}" status to ${req.body.status}`,
  });
  ok(res, course, `Course ${req.body.status}.`);
});

adminCourseRoutes.put('/:id/curriculum', requirePermission('courses.manage'), validate(z.object({ curriculum: z.array(curriculumSubjectSchema).max(20) })), async (req, res) => {
  const id = String(req.params.id);
  const course = isValidObjectId(id) ? await Course.findById(id) : null;
  if (!course) throw notFound('Course');
  course.curriculum = req.body.curriculum;
  course.subjects = req.body.curriculum.map((s: any) => s.subject);
  course.syllabus = req.body.curriculum.map((s: any) => ({
    subject: s.subject,
    focus: s.teacher ? `Faculty: ${s.teacher}` : '',
    topics: (s.chapters ?? []).map((c: any) => c.title),
  }));
  await course.save();
  await recordAudit({
    req, action: 'course.curriculum_update', resourceType: 'course', resourceId: String(course._id),
    summary: `Updated curriculum for course "${course.title}"`,
  });
  ok(res, course, 'Curriculum saved.');
});

adminCourseRoutes.use((req, res, next) => {
  if (req.method === 'GET') return requirePermission('courses.view')(req, res, next);
  return requirePermission('courses.manage')(req, res, next);
});
adminCourseRoutes.use(baseCourseRouter);
adminCourseRoutes.use(adminBrochureRoutes);
courseRoutes.use(brochureRoutes);
