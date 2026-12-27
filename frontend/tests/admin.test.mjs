import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const root = path.resolve(import.meta.dirname, '..');

test('Admin Panel pages, routing, and RBAC permission gates are wired cleanly', () => {
  const adminApp = fs.readFileSync(path.join(root, 'src/admin/AdminApp.tsx'), 'utf8');
  const appRoutes = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');

  assert.match(appRoutes, /path="admin\/\*"/);
  assert.match(adminApp, /path="login"/);
  assert.match(adminApp, /path="forgot-password"/);
  assert.match(adminApp, /path="reset-password"/);

  const requiredModules = [
    'students', 'enrollments', 'courses', 'batches', 'live-classes', 'lectures',
    'materials', 'tests', 'results', 'teachers', 'staff',
    'scholarships', 'payments', 'notifications', 'support',
    'reports', 'settings', 'audit-logs',
  ];
  for (const mod of requiredModules) {
    assert.ok(adminApp.includes(`path="${mod}"`), `Admin route path="${mod}" should exist in AdminApp.tsx`);
  }

  const shared = fs.readFileSync(path.join(root, 'src/shared/index.ts'), 'utf8');
  for (const role of ['super_admin', 'admin', 'academic_manager', 'teacher', 'content_manager', 'support_staff', 'finance_manager']) {
    assert.ok(shared.includes(`'${role}'`), `Role ${role} must exist in frontend/src/shared/index.ts`);
  }
});

test('Student portal routes, learning views, and multi-type test runner are separated and wired', () => {
  const appRoutes = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const studentDash = fs.readFileSync(path.join(root, 'src/pages/DashboardPage.tsx'), 'utf8');
  const learning = fs.readFileSync(path.join(root, 'src/pages/dashboard/StudentLearning.tsx'), 'utf8');
  const testRunner = fs.readFileSync(path.join(root, 'src/components/course/TestRunner.tsx'), 'utf8');

  for (const route of ['path="student/*"', 'path="student/login"', 'path="student/register"', 'path="dashboard/*"']) {
    assert.ok(appRoutes.includes(route), `Route ${route} should be configured in App.tsx`);
  }
  for (const subRoute of ['path="courses"', 'path="courses/:slug"', 'path="live-classes"', 'path="materials"', 'path="notifications"', 'path="support"']) {
    assert.ok(studentDash.includes(subRoute), `Student portal route ${subRoute} should exist in DashboardPage.tsx`);
  }
  assert.match(learning, /MyCoursesView/);
  assert.match(learning, /CourseWorkspaceView/);
  assert.match(testRunner, /multiple/);
  assert.match(testRunner, /numerical/);
  assert.match(testRunner, /pendingPublication/);
});

test('Admin Panel supports persisted dark and light themes matching Student Dashboard', () => {
  const adminApp = fs.readFileSync(path.join(root, 'src/admin/AdminApp.tsx'), 'utf8');
  const adminCss = fs.readFileSync(path.join(root, 'src/admin/admin.css'), 'utf8');
  const adminUi = fs.readFileSync(path.join(root, 'src/admin/ui.tsx'), 'utf8');

  assert.match(adminUi, /udx-admin-theme/);
  assert.match(adminApp, /data-theme=\{theme\}/);
  assert.match(adminApp, /Switch to light theme/);
  assert.match(adminCss, /\.udx-admin\[data-theme='light'\]/);
});

test('Blog CMS UI, Tiptap rich text editor, SEO & public blog experience are wired', () => {
  const adminApp = fs.readFileSync(path.join(root, 'src/admin/AdminApp.tsx'), 'utf8');
  const appRoutes = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const richEditor = fs.readFileSync(path.join(root, 'src/admin/blogs/BlogRichEditor.tsx'), 'utf8');
  const blogEditor = fs.readFileSync(path.join(root, 'src/admin/blogs/BlogEditorPage.tsx'), 'utf8');
  const blogPages = fs.readFileSync(path.join(root, 'src/pages/BlogPages.tsx'), 'utf8');

  assert.ok(adminApp.includes('path="blogs"'));
  assert.ok(adminApp.includes('path="blogs/create"'));
  assert.ok(adminApp.includes('path="blogs/:id/edit"'));
  assert.ok(appRoutes.includes('path="blog/preview/:token"'));

  for (const feature of ['Heading', 'Underline', 'TextAlign', 'Table', 'Youtube', 'LinkInsertModal', 'ImageInsertModal']) {
    assert.ok(richEditor.includes(feature), `Rich editor should include ${feature}`);
  }
  assert.match(blogEditor, /Google Search Preview/);
  assert.match(blogEditor, /beforeunload/);
  assert.match(blogPages, /DOMPurify\.sanitize/);
  assert.match(blogPages, /BlogPosting/);
  assert.match(blogPages, /TableOfContents/);
});

test('Public pages remain preserved and separate from Admin UI redesign', () => {
  const infoPages = fs.readFileSync(path.join(root, 'src/pages/InfoPages.tsx'), 'utf8');
  const studentDash = fs.readFileSync(path.join(root, 'src/pages/DashboardPage.tsx'), 'utf8');
  assert.match(infoPages, /HomePage|AboutPage|ContactPage/);
  assert.match(studentDash, /DashboardPage/);
});
