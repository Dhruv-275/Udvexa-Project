import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'test-admin-password-1';
process.env.SMTP_HOST = '';
process.env.CLOUDINARY_API_KEY = '';

const { default: mongoose } = await import('mongoose');
const { createApp } = await import('../src/app.js');
const { seedDatabase } = await import('../src/seed/seed.js');
const { setupFreeClass11ForTesting } = await import('../src/seed/freeClass11.js');
const { Enrollment } = await import('../src/modules/enrollments/enrollment.model.js');
const { User } = await import('../src/modules/users/user.model.js');

let server: Server;
let base = '';
let adminToken = '';

async function call(method: string, path: string, opts: { body?: unknown; token?: string } = {}) {
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(opts.body !== undefined && { 'content-type': 'application/json' }),
      ...(opts.token && { authorization: `Bearer ${opts.token}` }),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return { status: res.status, json: (await res.json()) as any };
}

before(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27018/udvexa_test_class11', { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seedDatabase();
  await setupFreeClass11ForTesting();

  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  const login = await call('POST', '/admin/auth/login', {
    body: { email: 'admin@example.test', password: 'test-admin-password-1' },
  });
  assert.equal(login.status, 200);
  adminToken = login.json.data.accessToken;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

test('Class 11 free course setup, auto-enroll, duplicate safety, YouTube live/recorded playback, inactive hiding, and practice test flow', async () => {
  // 1. Class 11 is FREE while paid courses stay paid
  const freeCourse = (await call('GET', '/courses/jee-class-11')).json.data;
  const paidCourse = (await call('GET', '/courses/jee-class-12')).json.data;
  assert.equal(freeCourse.isFree, true);
  assert.equal(freeCourse.pricing.price, 0);
  assert.equal(paidCourse.isFree ?? false, false);
  assert.ok(paidCourse.pricing.price > 0);

  // 2. New student registration auto-enrolls Class 11 without payment
  const reg = await call('POST', '/student/auth/register', {
    body: {
      name: 'Arjun Mehta',
      email: 'arjun11@test.local',
      mobile: '9876501122',
      currentClass: 'Class 11',
      password: 'Password123',
    },
  });
  assert.equal(reg.status, 201);
  const newToken = reg.json.data.accessToken;
  const newId = reg.json.data.user.id;

  const myCourses = (await call('GET', '/my/courses', { token: newToken })).json.data;
  assert.equal(myCourses.some((c: any) => c.course.slug === 'jee-class-11'), true);
  assert.equal(myCourses.some((c: any) => c.course.slug === 'jee-class-12'), false);

  // Dashboard also reflects unlocked Class 11 course
  const dash = (await call('GET', '/my/dashboard', { token: newToken })).json.data;
  assert.equal(dash.courses.list.some((c: any) => c.course.slug === 'jee-class-11'), true);

  // 3. Clicking free enroll prevents duplicates and blocks paid courses
  const dupFree = await call('POST', '/student/enrollments/free', {
    token: newToken,
    body: { slug: 'jee-class-11' },
  });
  assert.equal(dupFree.status, 200);
  assert.equal(dupFree.json.data.alreadyEnrolled, true);
  assert.equal(await Enrollment.countDocuments({ student: newId, course: freeCourse.id, status: 'active' }), 1);

  const tryPaid = await call('POST', '/student/enrollments/free', {
    token: newToken,
    body: { slug: 'jee-class-12' },
  });
  assert.equal(tryPaid.status, 403);
  assert.equal(tryPaid.json.error.code, 'PAYMENT_REQUIRED');

  // 4. Existing student login (created directly without enrollment) auto-unlocks Class 11
  const createExisting = await call('POST', '/admin/users', {
    token: adminToken,
    body: {
      name: 'Existing Student',
      email: 'existing11@test.local',
      mobile: '9876503344',
      password: 'Password123',
      role: 'student',
      currentClass: 'Class 12',
    },
  });
  assert.equal(createExisting.status, 201);
  const existingUserId = createExisting.json.data.id;
  await Enrollment.deleteMany({ student: existingUserId });
  await User.updateOne({ _id: existingUserId }, { $set: { courses: [] } });

  const existingLogin = await call('POST', '/student/auth/login', {
    body: { identifier: 'existing11@test.local', password: 'Password123' },
  });
  assert.equal(existingLogin.status, 200);
  const existingToken = existingLogin.json.data.accessToken;
  const existingCourses = (await call('GET', '/my/courses', { token: existingToken })).json.data;
  assert.equal(existingCourses.some((c: any) => c.course.slug === 'jee-class-11'), true);

  // 5. All 5 classes appear in order + 1 practice test; paid course lessons stay blocked
  const lessonData = (await call('GET', '/courses/jee-class-11/lessons', { token: newToken })).json.data;
  assert.equal(lessonData.enrolled, true);
  const classes = lessonData.lessons.filter((l: any) => l.kind !== 'test');
  const tests = lessonData.lessons.filter((l: any) => l.kind === 'test');
  assert.equal(classes.length, 5);
  assert.deepEqual(
    classes.map((c: any) => c.title),
    ['Class 1 – Introduction', 'Class 2 – Mathematics', 'Class 3 – Physics', 'Class 4 – Chemistry', 'Class 5 – Revision'],
  );
  assert.equal(classes[0].kind, 'live');
  assert.equal(classes[0].status, 'live');
  assert.equal(classes[1].kind, 'recorded');
  assert.equal(tests.length, 1);
  assert.equal(tests[0].title, 'Class 11 Practice Test');
  assert.equal(tests[0].questionCount, 5);
  assert.equal(tests[0].durationMinutes, 10);

  // Play both LIVE and RECORDED YouTube classes
  const playLive = await call('GET', `/courses/jee-class-11/lessons/${classes[0].id}/play`, { token: newToken });
  assert.equal(playLive.status, 200);
  assert.equal(playLive.json.data.type, 'iframe');
  assert.match(playLive.json.data.src, /^https:\/\/www\.youtube-nocookie\.com\/embed\//);

  const playRec = await call('GET', `/courses/jee-class-11/lessons/${classes[2].id}/play`, { token: newToken });
  assert.equal(playRec.status, 200);
  assert.equal(playRec.json.data.type, 'iframe');

  // Paid course lessons still deny access to non-enrolled student
  const paidLessons = (await call('GET', '/courses/jee-class-12/lessons', { token: newToken })).json.data;
  assert.equal(paidLessons.enrolled, false);
  const lockedPaid = paidLessons.lessons.find((l: any) => !l.isFree);
  if (lockedPaid) {
    // Only if it has videoUrl; admin adds one to test 403 enforcement
  }
  const addPaidLesson = await call('POST', '/admin/lessons', {
    token: adminToken,
    body: { course: paidCourse.id, kind: 'recorded', title: 'Paid Only Lecture', provider: 'youtube', videoUrl: 'https://youtu.be/M7lc1UVf-VE', isPublished: true },
  });
  assert.equal(addPaidLesson.status, 201);
  assert.equal((await call('GET', `/courses/jee-class-12/lessons/${addPaidLesson.json.data.id}/play`, { token: newToken })).status, 403);

  // 6. Admin rejects invalid YouTube URL, updates a class to new youtu.be URL, and disables another class
  const badYt = await call('POST', '/admin/lessons', {
    token: adminToken,
    body: { course: freeCourse.id, kind: 'recorded', title: 'Bad YT', provider: 'youtube', videoUrl: 'https://youtube.com/notvalid' },
  });
  assert.equal(badYt.status, 422);

  const editClass = await call('PUT', `/admin/lessons/${classes[1].id}`, {
    token: adminToken,
    body: {
      course: freeCourse.id,
      kind: 'live',
      status: 'live',
      title: 'Class 2 – Mathematics (Updated Live)',
      description: 'Updated via Admin Panel',
      provider: 'youtube',
      videoUrl: 'https://youtu.be/aqz-KE-bpKQ',
      order: 2,
      durationMinutes: 45,
      isPublished: true,
    },
  });
  assert.equal(editClass.status, 200);
  const playUpdated = await call('GET', `/courses/jee-class-11/lessons/${classes[1].id}/play`, { token: newToken });
  assert.equal(playUpdated.status, 200);
  assert.equal(playUpdated.json.data.src, 'https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ?rel=0&modestbranding=1');

  // Disable Class 4 and verify hidden from students
  const disableClass4 = await call('PUT', `/admin/lessons/${classes[3].id}`, {
    token: adminToken,
    body: {
      course: freeCourse.id,
      kind: 'recorded',
      status: 'completed',
      title: classes[3].title,
      provider: 'youtube',
      videoUrl: 'https://www.youtube.com/watch?v=FSyAehMdpyI',
      order: 4,
      isPublished: false,
    },
  });
  assert.equal(disableClass4.status, 200);
  const afterDisable = (await call('GET', '/courses/jee-class-11/lessons', { token: newToken })).json.data;
  assert.equal(afterDisable.lessons.some((l: any) => l.id === classes[3].id), false);
  assert.equal((await call('GET', `/courses/jee-class-11/lessons/${classes[3].id}/play`, { token: newToken })).status, 404);

  // 7. Practice test attempt & submission (answers: 1, 2, 0, 1, 2 -> all 5 right => 20/20!)
  const testId = tests[0].id;
  const startRes = await call('POST', `/courses/jee-class-11/lessons/${testId}/test/start`, { token: newToken });
  assert.equal(startRes.status, 200);
  assert.equal(startRes.json.data.status, 'open');
  assert.equal(startRes.json.data.questions.length, 5);

  const submitRes = await call('POST', `/courses/jee-class-11/lessons/${testId}/test/submit`, {
    token: newToken,
    body: { answers: [1, 2, 0, 1, 0] }, // 4 right (+16), 1 wrong (-1) = 15
  });
  assert.equal(submitRes.status, 200);
  assert.equal(submitRes.json.data.status, 'submitted');
  assert.deepEqual(
    [submitRes.json.data.result.score, submitRes.json.data.result.total, submitRes.json.data.result.correct, submitRes.json.data.result.wrong],
    [15, 20, 4, 1],
  );
});
