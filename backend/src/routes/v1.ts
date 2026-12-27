import { Router } from 'express';
import mongoose from 'mongoose';
import { requireAuth, requirePermission, requireStaff } from '../middleware/auth';
import { adminAuthRoutes, authRoutes, studentAuthRoutes } from '../modules/auth/auth.routes';
import { auditRoutes } from '../modules/audit/audit.service';
import { adminBatchRoutes } from '../modules/batches/batch.routes';
import { adminBlogRoutes, blogMediaPublicRoutes, blogPublicRoutes } from '../modules/blogs/blog.routes';
import { adminCategoryRoutes, adminCourseRoutes, categoryRoutes, courseRoutes } from '../modules/catalogue/catalogue.routes';
import { adminContent, contentRoutes } from '../modules/content/content.routes';
import { adminOverviewRoutes } from '../modules/dashboard/admin-overview.routes';
import { dashboardRoutes } from '../modules/dashboard/dashboard.routes';
import { adminEnquiryRoutes, enquiryRoutes } from '../modules/enquiries/enquiry.routes';
import { adminEnrollmentRoutes, studentEnrollmentRoutes } from '../modules/enrollments/enrollment.routes';
import { adminQuestionBankRoutes } from '../modules/exams/question-bank.routes';
import { adminFormRoutes, formRoutes } from '../modules/forms/form.routes';
import { adminLessonRoutes, courseLessonRoutes, myRoutes } from '../modules/lessons/lesson.routes';
import { adminNotificationRoutes, myNotificationRoutes } from '../modules/notifications/notification.routes';
import { adminPaymentRoutes, paymentWebhookRoutes } from '../modules/payments/payment.routes';
import { adminReportRoutes } from '../modules/reports/report.routes';
import { adminScholarshipRoutes, scholarshipPublicRoutes } from '../modules/scholarships/scholarship.routes';
import { adminSettingsRoutes } from '../modules/site/settings.routes';
import { adminSiteRoutes, adminStatsRoutes, adminUploadRoutes, siteRoutes } from '../modules/site/site.routes';
import { adminStudyRoutes, studyRoutes } from '../modules/study/study.routes';
import { adminSupportRoutes, mySupportRoutes } from '../modules/support/support.routes';
import { adminMediaUploadRoutes, mediaRoutes } from '../modules/uploads/upload.routes';
import { adminStaffRoutes, adminTeacherRoutes } from '../modules/users/staff.routes';
import { adminStudentRoutes } from '../modules/users/students.routes';
import { adminUserRoutes } from '../modules/users/user.routes';
import { ok } from '../utils/http';

export const v1 = Router();

v1.get('/health', (_req, res) => {
  const database = mongoose.connection.readyState === 1;
  ok(res, { database }, database ? 'Healthy' : 'Database unavailable', undefined, database ? 200 : 503);
});

// Public & Student Routes
v1.use('/auth', authRoutes);
v1.use('/student/auth', studentAuthRoutes);
v1.use('/admin/auth', adminAuthRoutes);
v1.use('/categories', categoryRoutes);
v1.use('/courses', courseLessonRoutes, courseRoutes);
v1.use('/my', myRoutes, dashboardRoutes);
v1.use('/my/notifications', myNotificationRoutes);
v1.use('/my/support', mySupportRoutes);
v1.use('/my/enrollments', studentEnrollmentRoutes);
// Clean portal-namespaced student API aliases (reusing the same controllers & guards)
v1.use('/student', myRoutes, dashboardRoutes);
v1.use('/student/notifications', myNotificationRoutes);
v1.use('/student/support', mySupportRoutes);
v1.use('/student/enrollments', studentEnrollmentRoutes);
v1.use('/enquiries', enquiryRoutes);
v1.use('/forms', formRoutes);
v1.use('/site', siteRoutes);
v1.use('/study-materials', studyRoutes);
v1.use('/scholarships', scholarshipPublicRoutes);
v1.use('/blogs', blogPublicRoutes);
v1.use('/media', blogMediaPublicRoutes, mediaRoutes);
v1.use('/payments/webhook', paymentWebhookRoutes);

// Admin & Staff Routes (RBAC permission-gated per module)
const admin = Router();
admin.use(requireAuth, requireStaff);

admin.use('/overview', adminOverviewRoutes);
admin.use('/stats', requirePermission('dashboard.view'), adminStatsRoutes);

// Content & Media
admin.use('/blogs', requirePermission('content.manage'), adminBlogRoutes);
admin.use('/uploads/media', adminMediaUploadRoutes);
admin.use('/uploads', requirePermission('content.manage', 'courses.manage', 'teachers.manage', 'scholarships.manage'), adminUploadRoutes);

// Academic & LMS Modules
admin.use('/students', adminStudentRoutes);
admin.use('/enrollments', adminEnrollmentRoutes);
admin.use('/staff', adminStaffRoutes);
admin.use('/teachers', adminTeacherRoutes);
admin.use('/batches', adminBatchRoutes);
admin.use('/categories', requirePermission('courses.view', 'courses.manage'), adminCategoryRoutes);
admin.use('/courses', adminCourseRoutes);
admin.use('/lessons', adminLessonRoutes);
admin.use('/question-bank', adminQuestionBankRoutes);
admin.use('/study-materials', adminStudyRoutes);

// Operations, Support & Governance
admin.use('/scholarships', adminScholarshipRoutes);
admin.use('/payments', adminPaymentRoutes);
admin.use('/notifications', adminNotificationRoutes);
admin.use('/support', adminSupportRoutes);
admin.use('/enquiries', requirePermission('support.view', 'support.manage'), adminEnquiryRoutes);
admin.use('/forms', requirePermission('support.view', 'support.manage'), adminFormRoutes);
admin.use('/reports', adminReportRoutes);
admin.use('/audit-logs', auditRoutes);
admin.use('/settings', adminSettingsRoutes);

// Legacy CMS & Users compatibility routes (strictly restricted to staff.manage)
admin.use('/users', requirePermission('staff.manage'), adminUserRoutes);
admin.use('/faculty', requirePermission('content.manage'), adminContent.faculty);
admin.use('/testimonials', requirePermission('content.manage'), adminContent.testimonials);
admin.use('/achievements', requirePermission('content.manage'), adminContent.achievements);
admin.use('/faqs', requirePermission('content.manage'), adminContent.faqs);
admin.use('/site', requirePermission('content.manage', 'scholarships.manage'), adminSiteRoutes);

v1.use('/admin', admin);
v1.use(contentRoutes);
