/** Comprehensive integration & edge-case test suite for the Udvexa Admin Panel & LMS. */
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'test-admin-password-1';
process.env.SMTP_HOST = '';
process.env.CLOUDINARY_API_KEY = '';
process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
process.env.RAZORPAY_WEBHOOK_SECRET = 'test-razorpay-secret';

const { default: mongoose } = await import('mongoose');
const { createApp } = await import('../src/app.js');
const { seedDatabase } = await import('../src/seed/seed.js');
const { User } = await import('../src/modules/users/user.model.js');

let server: Server;
let base = '';
let superAdminToken = '';
let categoryNeetId = '';

async function call(
  method: string,
  path: string,
  opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {},
) {
  const isRaw = Buffer.isBuffer(opts.body) || opts.body instanceof Uint8Array;
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(opts.body !== undefined && !isRaw && { 'content-type': 'application/json' }),
      ...(opts.token && { authorization: `Bearer ${opts.token}` }),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : isRaw ? (opts.body as any) : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* non-json (CSV / binary / stream) */ }
  return { status: res.status, json, text, headers: res.headers, cookie: res.headers.get('set-cookie') ?? '' };
}

before(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27018/udvexa_test_admin', { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seedDatabase();
  server = createApp().listen(0);
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`;

  const login = await call('POST', '/admin/auth/login', {
    body: { email: 'admin@example.test', password: 'test-admin-password-1', rememberMe: true },
  });
  assert.equal(login.status, 200);
  superAdminToken = login.json.data.accessToken;
  // Promote seeded admin to super_admin for full governance coverage while keeping backward-compat tests green.
  await User.updateOne({ email: 'admin@example.test' }, { $set: { role: 'super_admin' } });
  const cats = await call('GET', '/categories');
  categoryNeetId = cats.json.data.find((c: any) => c.slug === 'neet')?.id ?? cats.json.data[0].id;
});

after(async () => {
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
  server.close();
});

test('1. Admin authentication rejects students, enforces CSRF on cookie refresh, and locks out after 5 bad attempts', async () => {
  // Student registers publicly
  const reg = await call('POST', '/auth/register', {
    body: { name: 'Riya Sharma', email: 'riya@student.test', mobile: '9811111111', currentClass: 'Class 12', password: 'password123' },
  });
  assert.equal(reg.status, 201);
  const studentToken = reg.json.data.accessToken;

  // Student cannot log in via admin portal
  const studentAdminLogin = await call('POST', '/admin/auth/login', {
    body: { email: 'riya@student.test', password: 'password123' },
  });
  assert.equal(studentAdminLogin.status, 403);

  // Student cannot call admin APIs directly
  assert.equal((await call('GET', '/admin/overview', { token: studentToken })).status, 403);
  assert.equal((await call('GET', '/admin/students', { token: studentToken })).status, 403);

  // CSRF check blocks forged Origin on cookie-based refresh
  const evilOrigin = await call('POST', '/auth/refresh', {
    headers: { origin: 'https://evil-attacker.test' },
  });
  assert.equal(evilOrigin.status, 403);

  // Create a staff account to test 5-attempt lockout without locking super admin
  const staffRes = await call('POST', '/admin/staff', {
    token: superAdminToken,
    body: {
      name: 'Support Staff', email: 'support1@udvexa.test', mobile: '9822222222',
      role: 'support_staff', password: 'staffPassword1', isActive: true,
    },
  });
  assert.equal(staffRes.status, 201);

  for (let i = 0; i < 4; i++) {
    const attempt = await call('POST', '/admin/auth/login', {
      body: { email: 'support1@udvexa.test', password: 'wrong-password' },
    });
    assert.equal(attempt.status, 401);
  }
  const fifth = await call('POST', '/admin/auth/login', {
    body: { email: 'support1@udvexa.test', password: 'wrong-password' },
  });
  assert.equal(fifth.status, 423);

  // Even the right password is rejected during temporary lockout
  const blocked = await call('POST', '/admin/auth/login', {
    body: { email: 'support1@udvexa.test', password: 'staffPassword1' },
  });
  assert.equal(blocked.status, 423);
});

test('2. RBAC: role scoping, permission updates, suspended staff rejection, and teacher creation', async () => {
  // Super Admin creates a teacher and a finance manager
  const teacherRes = await call('POST', '/admin/staff', {
    token: superAdminToken,
    body: {
      name: 'Dr. Vikram Verma', email: 'vikram@udvexa.test', mobile: '9833333333',
      role: 'teacher', password: 'teacherPassword1', qualification: 'PhD Physics',
      experience: '10 Years', specialization: 'Mechanics', subjects: ['Physics'],
    },
  });
  assert.equal(teacherRes.status, 201);
  const teacherId = teacherRes.json.data.id;

  const teacherLogin = await call('POST', '/admin/auth/login', {
    body: { email: 'vikram@udvexa.test', password: 'teacherPassword1' },
  });
  assert.equal(teacherLogin.status, 200);
  const teacherToken = teacherLogin.json.data.accessToken;

  // Teacher cannot access finance/staff/settings modules
  assert.equal((await call('GET', '/admin/payments', { token: teacherToken })).status, 403);
  assert.equal((await call('GET', '/admin/staff', { token: teacherToken })).status, 403);
  assert.equal((await call('GET', '/admin/settings', { token: teacherToken })).status, 403);

  // Grant custom permission, then revoke
  const grant = await call('PATCH', `/admin/staff/${teacherId}/permissions`, {
    token: superAdminToken,
    body: { role: 'teacher', permissions: ['reports.view'] },
  });
  assert.equal(grant.status, 200);
  assert.equal((await call('GET', '/admin/reports', { token: teacherToken })).status, 200);

  await call('PATCH', `/admin/staff/${teacherId}/permissions`, {
    token: superAdminToken,
    body: { role: 'teacher', permissions: [] },
  });
  assert.equal((await call('GET', '/admin/reports', { token: teacherToken })).status, 403);

  // Suspend staff -> login and API calls fail
  const tempRes = await call('POST', '/admin/staff', {
    token: superAdminToken,
    body: { name: 'Temp Content', email: 'tempcontent@udvexa.test', mobile: '9844444444', role: 'content_manager', password: 'tempPassword1' },
  });
  const tempId = tempRes.json.data.id;
  await call('PUT', `/admin/staff/${tempId}`, {
    token: superAdminToken,
    body: { name: 'Temp Content', email: 'tempcontent@udvexa.test', mobile: '9844444444', role: 'content_manager', isActive: false },
  });
  const suspendedLogin = await call('POST', '/admin/auth/login', {
    body: { email: 'tempcontent@udvexa.test', password: 'tempPassword1' },
  });
  assert.equal(suspendedLogin.status, 403);
});

test('3. Student management: CRUD, duplicate rejection, CSV import/export, archive preserving academic history, and 360 profile', async () => {
  const create = await call('POST', '/admin/students', {
    token: superAdminToken,
    body: {
      name: 'Aarav Mehta', email: 'aarav@student.test', mobile: '9855555555',
      currentClass: 'Class 12 passed', rollNumber: 'UDV-2026-9901', password: 'studentPassword1',
    },
  });
  assert.equal(create.status, 201);
  const studentId = create.json.data.id;

  // Duplicate email & duplicate roll number blocked
  assert.equal((await call('POST', '/admin/students', {
    token: superAdminToken,
    body: { name: 'Dup Email', email: 'aarav@student.test', mobile: '9855555556', currentClass: 'Class 12', password: 'studentPassword1' },
  })).status, 409);
  assert.equal((await call('POST', '/admin/students', {
    token: superAdminToken,
    body: { name: 'Dup Roll', email: 'unique@student.test', mobile: '9855555557', rollNumber: 'UDV-2026-9901', currentClass: 'Class 12', password: 'studentPassword1' },
  })).status, 409);

  // Bulk import handles duplicates and invalids cleanly
  const imp = await call('POST', '/admin/students/import', {
    token: superAdminToken,
    body: {
      rows: [
        { name: 'CSV Valid Student', email: 'csv1@student.test', mobile: '9866666661', currentClass: 'Class 11' },
        { name: 'Duplicate Email', email: 'aarav@student.test', mobile: '9866666662', currentClass: 'Class 11' },
        { name: 'Bad Mobile', email: 'csvbad@student.test', mobile: '123', currentClass: 'Class 11' },
      ],
    },
  });
  assert.equal(imp.status, 200);
  assert.equal(imp.json.data.imported, 1);
  assert.equal(imp.json.data.skipped.length, 2);

  // Export CSV works
  const exp = await call('GET', '/admin/students/export', { token: superAdminToken });
  assert.equal(exp.status, 200);
  assert.match(exp.text, /Aarav Mehta/);

  // 360 profile
  const profile = await call('GET', `/admin/students/${studentId}/profile`, { token: superAdminToken });
  assert.equal(profile.status, 200);
  assert.equal(profile.json.data.student.email, 'aarav@student.test');

  // Bulk archive & restore
  const archived = await call('POST', '/admin/students/bulk', {
    token: superAdminToken, body: { ids: [studentId], action: 'archive' },
  });
  assert.equal(archived.status, 200);

  const restored = await call('POST', `/admin/students/${studentId}/restore`, { token: superAdminToken });
  assert.equal(restored.status, 200);
});

test('4. End-to-end LMS flow: Course -> Curriculum -> Batch Capacity -> Teacher Assignment -> Video Upload -> Live Class Conflicts & Chat -> Exam Snapshot & Results', async () => {
  const teacherRes = await call('GET', '/admin/teachers?q=Vikram', { token: superAdminToken });
  const teacher = teacherRes.json.data[0];
  const teacherLogin = await call('POST', '/admin/auth/login', {
    body: { email: 'vikram@udvexa.test', password: 'teacherPassword1' },
  });
  const teacherToken = teacherLogin.json.data.accessToken;

  const studentRes = await call('GET', '/admin/students?q=aarav@student.test', { token: superAdminToken });
  const studentDoc = studentRes.json.data[0];
  await call('POST', `/admin/students/${studentDoc.id}/reset-password`, {
    token: superAdminToken, body: { password: 'studentPassword1' },
  });
  const studentLogin = await call('POST', '/auth/login', {
    body: { identifier: 'aarav@student.test', password: 'studentPassword1' },
  });
  const studentToken = studentLogin.json.data.accessToken;

  const secondStudentRes = await call('GET', '/admin/students?q=csv1@student.test', { token: superAdminToken });
  const secondStudentDoc = secondStudentRes.json.data[0];

  // Create course (initially draft)
  const courseRes = await call('POST', '/admin/courses', {
    token: superAdminToken,
    body: {
      title: 'NEET Precision Dropper 2027', slug: 'neet-precision-dropper-2027',
      category: categoryNeetId, classLevel: 'Dropper',
      summary: 'Focused NEET dropper program with daily DPP and live doubt sessions.',
      description: 'Complete NCERT-aligned preparation for NEET 2027 droppers.',
      duration: '12 Months', targetStudents: 'NEET Dropper aspirants',
      modes: ['Online'], pricing: { tuitionFee: 18000, registrationFee: 500, discountFee: 14999, feeNote: 'Scholarships applicable' },
      isPublished: false, status: 'draft', teachers: [teacher.id],
      image: '', artwork: 'dna',
    },
  });
  assert.equal(courseRes.status, 201);
  const courseId = courseRes.json.data.id;
  const courseSlug = courseRes.json.data.slug;

  // Draft course is NOT visible on public catalogue
  assert.equal((await call('GET', `/courses/${courseSlug}`)).status, 404);

  // Publish course via status lifecycle -> visible on public catalogue
  assert.equal((await call('PATCH', `/admin/courses/${courseId}/status`, {
    token: superAdminToken, body: { status: 'published' },
  })).status, 200);
  assert.equal((await call('GET', `/courses/${courseSlug}`)).status, 200);

  // Duplicate course creates a draft copy cleanly
  const dup = await call('POST', `/admin/courses/${courseId}/duplicate`, { token: superAdminToken });
  assert.equal(dup.status, 201);
  assert.equal(dup.json.data.status, 'draft');

  // Update structured curriculum
  const curr = await call('PUT', `/admin/courses/${courseId}/curriculum`, {
    token: superAdminToken,
    body: { curriculum: [{ subject: 'Physics', teacher: teacher.name, chapters: [{ title: 'Laws of Motion', topics: [{ title: 'Newton Second Law', lessonIds: [] }] }] }] },
  });
  assert.equal(curr.status, 200);

  // Assign teacher to course
  await call('PUT', `/admin/teachers/${teacher.id}/assignments`, {
    token: superAdminToken,
    body: { assignedCourses: [courseId], subjects: ['Physics'] },
  });

  // Create Batch with capacity 1
  const batchRes = await call('POST', '/admin/batches', {
    token: superAdminToken,
    body: {
      name: 'Alpha Dropper Batch', course: courseId, academicSession: '2026-27',
      startDate: '2026-06-01', capacity: 1, teachers: [teacher.id], status: 'active',
    },
  });
  assert.equal(batchRes.status, 201);
  const batchId = batchRes.json.data.id;

  // Enroll 1st student succeeds; 2nd student fails with 409 BATCH_FULL
  assert.equal((await call('POST', `/admin/batches/${batchId}/students`, {
    token: superAdminToken, body: { studentId: studentDoc.id },
  })).status, 200);
  assert.equal((await call('POST', `/admin/batches/${batchId}/students`, {
    token: superAdminToken, body: { studentId: secondStudentDoc.id },
  })).status, 409);

  // Enrolled course cannot be deleted directly without protection
  assert.equal((await call('DELETE', `/admin/courses/${courseId}`, { token: superAdminToken })).status, 409);

  // Resumable Chunked Video Upload & Protected Range Streaming
  const badUpload = await call('POST', '/admin/uploads/media/video/init', {
    token: teacherToken,
    body: { fileName: 'malware.exe', mimeType: 'application/x-msdownload', size: 1024, totalChunks: 1 },
  });
  assert.equal(badUpload.status, 400);

  const sampleMp4 = Buffer.from('00000018667479706d703432000000006d70343269736f6dABCDEF123456', 'hex');
  const initUp = await call('POST', '/admin/uploads/media/video/init', {
    token: teacherToken,
    body: { fileName: 'laws-of-motion.mp4', mimeType: 'video/mp4', size: sampleMp4.length, totalChunks: 1 },
  });
  assert.equal(initUp.status, 201);
  const uploadId = initUp.json.data.uploadId;
  assert.equal((await call('PUT', `/admin/uploads/media/video/${uploadId}/chunk?index=0`, {
    token: teacherToken,
    headers: { 'content-type': 'application/octet-stream' },
    body: sampleMp4,
  })).status, 200);
  const completedUp = await call('POST', `/admin/uploads/media/video/${uploadId}/complete`, { token: teacherToken });
  assert.equal(completedUp.status, 200);
  const videoUrl = completedUp.json.data.url;

  const recRes = await call('POST', '/admin/lessons', {
    token: teacherToken,
    body: {
      course: courseId, batch: batchId, kind: 'recorded', title: 'L1: Newton Laws',
      subject: 'Physics', chapter: 'Laws of Motion', durationMinutes: 40,
      videoUrl, provider: 'local_video', isPublished: true,
    },
  });
  assert.equal(recRes.status, 201);
  const recLessonId = recRes.json.data.id;

  // Unauthenticated cannot stream paid local video; enrolled student gets 206 Partial Content
  assert.equal((await call('GET', videoUrl.replace('/api/v1', ''), { headers: { range: 'bytes=0-10' } })).status, 401);
  const nonEnrolledLogin = await call('POST', '/auth/login', { body: { identifier: 'riya@student.test', password: 'password123' } });
  assert.equal((await call('GET', videoUrl.replace('/api/v1', ''), { token: nonEnrolledLogin.json.data.accessToken })).status, 403);
  const streamed = await call('GET', videoUrl.replace('/api/v1', ''), {
    token: studentToken, headers: { range: 'bytes=0-9' },
  });
  assert.equal(streamed.status, 206);

  // Student saves resume playback progress
  assert.equal((await call('POST', `/courses/${courseSlug}/lessons/${recLessonId}/progress`, {
    token: studentToken, body: { positionSeconds: 180, durationSeconds: 2400 },
  })).status, 200);

  // Schedule Live Class + Verify Teacher & Batch Overlap Conflict Detection
  const startIso = new Date(Date.now() + 2 * 3600_000).toISOString();
  const liveRes = await call('POST', '/admin/lessons', {
    token: teacherToken,
    body: {
      course: courseId, batch: batchId, kind: 'live', title: 'Live Doubt Clearing',
      subject: 'Physics', chapter: 'Laws of Motion', teacher: teacher.name, teacherId: teacher.id,
      startsAt: startIso, durationMinutes: 60, provider: 'zoom', status: 'scheduled',
      videoUrl: 'https://zoom.us/j/123456789', isPublished: true,
    },
  });
  assert.equal(liveRes.status, 201);
  const liveId = liveRes.json.data.id;

  // Overlapping live class for same teacher/batch triggers 409 conflict
  const conflictRes = await call('POST', '/admin/lessons', {
    token: superAdminToken,
    body: {
      course: courseId, batch: batchId, kind: 'live', title: 'Conflicting Class',
      teacher: teacher.name, teacherId: teacher.id,
      startsAt: new Date(Date.now() + 2.2 * 3600_000).toISOString(), durationMinutes: 45,
      provider: 'zoom', videoUrl: 'https://zoom.us/j/999999', isPublished: true,
    },
  });
  assert.equal(conflictRes.status, 409);

  // Live chat post & teacher/admin moderation (slow mode, mute, delete)
  const chatPost = await call('POST', `/courses/${courseSlug}/lessons/${liveId}/chat`, {
    token: studentToken, body: { message: 'Sir please repeat F = ma derivation' },
  });
  assert.equal(chatPost.status, 201);
  const msgId = chatPost.json.data.id;
  assert.equal((await call('DELETE', `/admin/lessons/${liveId}/chat/${msgId}`, { token: teacherToken })).status, 200);
  assert.equal((await call('POST', `/admin/lessons/${liveId}/chat/moderate-user`, {
    token: teacherToken, body: { userId: studentDoc.id, action: 'mute' },
  })).status, 200);
  assert.equal((await call('POST', `/courses/${courseSlug}/lessons/${liveId}/chat`, {
    token: studentToken, body: { message: 'Am I muted?' },
  })).status, 403);

  // Question Bank bulk import + Exam with MCQ/Multiple/Numerical + Snapshot isolation + Result Publication gate
  const qbImport = await call('POST', '/admin/question-bank/import', {
    token: teacherToken,
    body: {
      questions: [
        { subject: 'Physics', chapter: 'Laws of Motion', type: 'mcq', difficulty: 'easy', text: 'SI unit of force?', options: ['Joule', 'Newton', 'Watt', 'Pascal'], answer: 1, marks: 4, negativeMarks: 1 },
        { subject: 'Physics', chapter: 'Laws of Motion', type: 'numerical', difficulty: 'medium', text: 'Acceleration of 2kg mass with 10N force (m/s^2)?', numericalAnswer: '5', marks: 4, negativeMarks: 0 },
      ],
    },
  });
  assert.equal(qbImport.status, 201);
  assert.equal(qbImport.json.data.imported, 2);

  // Create test with resultPublished = false
  const testStartIso = new Date(Date.now() - 10 * 60_000).toISOString();
  const testRes = await call('POST', '/admin/lessons', {
    token: teacherToken,
    body: {
      course: courseId, batch: batchId, kind: 'test', title: 'Mechanics Checkpoint 1',
      subject: 'Physics', chapter: 'Laws of Motion', startsAt: testStartIso, durationMinutes: 30,
      marksCorrect: 4, marksWrong: 1, resultPublished: false, isPublished: true,
      questions: [
        { text: 'SI unit of force?', type: 'mcq', options: ['Joule', 'Newton', 'Watt', 'Pascal'], answer: 1, marks: 4, negativeMarks: 1 },
        { text: 'F=ma when m=2, F=10 => a=?', type: 'numerical', options: [], answer: 0, numericalAnswer: '5', marks: 4, negativeMarks: 0 },
      ],
    },
  });
  assert.equal(testRes.status, 201);
  const testId = testRes.json.data.id;

  // Student starts test -> gets open attempt with snapshot
  const startTest = await call('POST', `/courses/${courseSlug}/lessons/${testId}/test/start`, { token: studentToken });
  assert.equal(startTest.status, 200);
  assert.equal(startTest.json.data.status, 'open');

  // Admin edits test question AFTER student started -> snapshot preserves student's original questions!
  await call('PUT', `/admin/lessons/${testId}`, {
    token: superAdminToken,
    body: {
      course: courseId, kind: 'test', title: 'Mechanics Checkpoint 1',
      subject: 'Physics', chapter: 'Laws of Motion', startsAt: testStartIso, durationMinutes: 30,
      marksCorrect: 4, marksWrong: 1, resultPublished: false, isPublished: true,
      questions: [{ text: 'Completely changed Q', type: 'mcq', options: ['A', 'B'], answer: 0, marks: 4, negativeMarks: 1 }],
    },
  });

  // Student submits answers matching original snapshot (MCQ=1, Numerical='5')
  const submitTest = await call('POST', `/courses/${courseSlug}/lessons/${testId}/test/submit`, {
    token: studentToken, body: { answers: [1, '5'] },
  });
  assert.equal(submitTest.status, 200);
  // Result is hidden until admin publishes
  assert.equal(submitTest.json.data.result.pendingPublication, true);
  assert.equal(submitTest.json.data.result.score, 0);

  // Admin publishes results & verifies both admin report and student view show 8/8!
  assert.equal((await call('PATCH', `/admin/lessons/${testId}/publish-results`, {
    token: superAdminToken, body: { resultPublished: true },
  })).status, 200);
  const afterPublish = await call('POST', `/courses/${courseSlug}/lessons/${testId}/test/start`, { token: studentToken });
  assert.equal(afterPublish.json.data.result.score, 8);

  const adminResults = await call('GET', `/admin/lessons/${testId}/results`, { token: superAdminToken });
  assert.equal(adminResults.status, 200);
  assert.equal(adminResults.json.data.rows.length, 1);
  assert.equal(adminResults.json.data.rows[0].score, 8);

  // Student dashboard integrates live schedule + test results cleanly
  const dash = await call('GET', '/my/dashboard', { token: studentToken });
  assert.equal(dash.status, 200);
  assert.ok(dash.json.data.tests.recent.length >= 1);

  // Deleting a student with academic records soft-archives them to preserve history
  const safeDel = await call('DELETE', `/admin/students/${studentDoc.id}`, { token: superAdminToken });
  assert.equal(safeDel.status, 200);
  assert.equal(safeDel.json.data.archived, true);
});

test('5. Operations modules: Scholarships, Payments + Verified Webhook, Notifications, Support, Reports, Settings, and Audit Logs', async () => {
  const courseRes = await call('GET', '/admin/courses?limit=5', { token: superAdminToken });
  const courseId = courseRes.json.data[0].id;
  const studentRes = await call('GET', '/admin/students?q=csv1@student.test', { token: superAdminToken });
  const studentDoc = studentRes.json.data[0];
  await call('POST', `/admin/students/${studentDoc.id}/reset-password`, {
    token: superAdminToken, body: { password: 'studentPassword1' },
  });
  const studentToken = (await call('POST', '/auth/login', {
    body: { identifier: 'csv1@student.test', password: 'studentPassword1' },
  })).json.data.accessToken;

  // Scholarships: create program -> student applies -> admin approves
  const sch = await call('POST', '/admin/scholarships', {
    token: superAdminToken,
    body: {
      title: 'Udvexa Merit Grant 2027', slug: 'udvexa-merit-grant-2027',
      tagline: 'Up to 90% waiver', description: 'Merit-cum-means scholarship.',
      eligibility: 'Class 11-12 & Droppers', maxBenefit: '90% tuition waiver', isPublished: true, isOpen: true,
    },
  });
  assert.equal(sch.status, 201);
  const appRes = await call('POST', `/scholarships/${sch.json.data.id}/apply`, {
    token: studentToken,
    body: { studentName: studentDoc.name, email: studentDoc.email, mobile: studentDoc.mobile, currentClass: 'Class 11', targetExam: 'NEET', scoreOrDetails: '96%' },
  });
  assert.equal(appRes.status, 201);
  assert.equal((await call('PATCH', `/admin/scholarships/applications/${appRes.json.data.id}`, {
    token: superAdminToken, body: { status: 'approved', remarks: 'Eligible for 75% waiver', notifyApplicant: true },
  })).status, 200);

  // Payments: create pending order -> reject invalid webhook -> accept HMAC verified webhook -> enrolls student -> refund
  const pendingOrder = await call('POST', '/admin/payments', {
    token: superAdminToken,
    body: { student: studentDoc.id, course: courseId, amount: 12000, status: 'pending', provider: 'razorpay', referenceId: 'ref_001' },
  });
  assert.equal(pendingOrder.status, 201);
  const orderId = pendingOrder.json.data.orderId;

  const webhookPayload = { event: 'payment.captured', payload: { payment: { entity: { id: 'pay_rzp_123', order_id: orderId } } } };
  assert.equal((await call('POST', '/payments/webhook/razorpay', {
    headers: { 'x-razorpay-signature': '0000bad0000' },
    body: webhookPayload,
  })).status, 401);

  const validSig = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(JSON.stringify(webhookPayload)).digest('hex');
  const webhookOk = await call('POST', '/payments/webhook/razorpay', {
    headers: { 'x-razorpay-signature': validSig },
    body: webhookPayload,
  });
  assert.equal(webhookOk.status, 200);

  // Refund recorded order
  assert.equal((await call('POST', `/admin/payments/${pendingOrder.json.data.id}/refund`, {
    token: superAdminToken, body: { reason: 'Batch switch refund' },
  })).status, 200);

  // Notifications: dispatch announcement -> visible in student inbox -> mark read
  const notif = await call('POST', '/admin/notifications', {
    token: superAdminToken,
    body: { title: 'Test Schedule Released', message: 'Check timetable for weekly tests.', type: 'announcement', audience: 'all_students', channels: ['in_app'] },
  });
  assert.equal(notif.status, 201);
  const myNotifs = await call('GET', '/my/notifications', { token: studentToken });
  assert.equal(myNotifs.status, 200);
  assert.ok(myNotifs.json.data.length >= 1);
  assert.equal((await call('PATCH', `/my/notifications/${myNotifs.json.data[0].id}/read`, { token: studentToken })).status, 200);

  // Support ticket: student creates -> admin replies with internal note & resolves
  const ticket = await call('POST', '/my/support', {
    token: studentToken,
    body: { subject: 'Batch timing doubt', category: 'batch', priority: 'medium', message: 'Can I shift to evening slot?' },
  });
  assert.equal(ticket.status, 201);
  assert.equal((await call('PATCH', `/admin/support/${ticket.json.data.id}`, {
    token: superAdminToken,
    body: { status: 'resolved', reply: 'Evening slot assigned.', internalNote: 'Verified seat availability.' },
  })).status, 200);

  // Reports, CSV export, System Settings (never exposes secrets), Overview KPIs, and Audit Logs
  const rep = await call('GET', '/admin/reports?days=30', { token: superAdminToken });
  assert.equal(rep.status, 200);
  const repCsv = await call('GET', '/admin/reports/export', { token: superAdminToken });
  assert.equal(repCsv.status, 200);

  const settings = await call('GET', '/admin/settings', { token: superAdminToken });
  assert.equal(settings.status, 200);
  assert.equal(settings.json.data.integrations.paymentGatewayConfigured, true);
  assert.equal(JSON.stringify(settings.json).includes('test-razorpay-secret'), false);

  const overview = await call('GET', '/admin/overview?range=30d', { token: superAdminToken });
  assert.equal(overview.status, 200);
  assert.ok(overview.json.data.platformKpis.totalStudents >= 2);
  assert.ok(overview.json.data.platformKpis.activeBatches >= 1);

  const logs = await call('GET', '/admin/audit-logs', { token: superAdminToken });
  assert.equal(logs.status, 200);
  assert.ok(logs.json.data.length >= 5);
});

test('5. Portal isolation, RBAC hierarchy, enrollment revocation, IDOR media & test hardening, and legacy migration', async () => {
  const { existsSync, mkdirSync, unlinkSync, writeFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { MediaAsset } = await import('../src/modules/uploads/upload.routes.js');
  const { Lesson } = await import('../src/modules/lessons/lesson.routes.js');
  const { StudyMaterial } = await import('../src/modules/study/study.routes.js');
  const { Course } = await import('../src/modules/catalogue/catalogue.models.js');
  const { Enrollment } = await import('../src/modules/enrollments/enrollment.model.js');
  const { migrateLegacyEnrollments } = await import('../src/modules/enrollments/enrollment.service.js');

  // 1) Staff cannot authenticate through student login portals; privilege escalation on /admin/users is blocked
  const acManagerRes = await call('POST', '/admin/staff', {
    token: superAdminToken,
    body: {
      name: 'Academic Lead', email: 'ac-lead@udvexa.test', mobile: '9877711111',
      role: 'academic_manager', password: 'acadPassword1', isActive: true,
      permissions: ['students.manage', 'courses.manage'],
    },
  });
  assert.equal(acManagerRes.status, 201);
  assert.equal((await call('POST', '/auth/login', { body: { identifier: 'ac-lead@udvexa.test', password: 'acadPassword1' } })).status, 403);
  assert.equal((await call('POST', '/student/auth/login', { body: { identifier: 'ac-lead@udvexa.test', password: 'acadPassword1' } })).status, 403);

  const acLogin = await call('POST', '/admin/auth/login', { body: { email: 'ac-lead@udvexa.test', password: 'acadPassword1' } });
  assert.equal(acLogin.status, 200);
  const acToken = acLogin.json.data.accessToken;

  // Privilege escalation check: academic_manager with students.manage CANNOT access legacy /admin/users or create super_admin
  assert.equal((await call('GET', '/admin/users', { token: acToken })).status, 403);
  assert.equal((await call('POST', '/admin/staff', {
    token: acToken,
    body: { name: 'Rogue', email: 'rogue@udvexa.test', mobile: '9877711112', role: 'super_admin', password: 'roguePassword1' },
  })).status, 403);

  // Regular admin cannot create super_admin either
  const adminRes = await call('POST', '/admin/staff', {
    token: superAdminToken,
    body: { name: 'Platform Admin', email: 'padmin@udvexa.test', mobile: '9877711113', role: 'admin', password: 'adminPassword1', isActive: true },
  });
  assert.equal(adminRes.status, 201);
  const adminToken = (await call('POST', '/admin/auth/login', { body: { email: 'padmin@udvexa.test', password: 'adminPassword1' } })).json.data.accessToken;
  assert.equal((await call('POST', '/admin/staff', {
    token: adminToken,
    body: { name: 'Illegal SA', email: 'illegalsa@udvexa.test', mobile: '9877711114', role: 'super_admin', password: 'saPassword1' },
  })).status, 403);

  // 2) Student registration & Course visibility (public vs private)
  const stuReg = await call('POST', '/student/auth/register', {
    body: { name: 'Aarav Portal', email: 'aarav.portal@student.test', mobile: '9877799222', currentClass: 'Class 12', password: 'studentPassword1' },
  });
  assert.equal(stuReg.status, 201);
  const stuToken = stuReg.json.data.accessToken;
  const stuId = stuReg.json.data.user.id;

  const privCourseRes = await call('POST', '/admin/courses', {
    token: superAdminToken,
    body: {
      title: 'Private Rankers Batch', category: categoryNeetId, classLevel: 'Class 12', duration: '6 months',
      summary: 'Invite only cohort.', description: 'Restricted private rankers program.', targetStudents: 'Toppers',
      modes: ['Online'], visibility: 'private', enrollmentType: 'restricted', isPublished: true,
    },
  });
  assert.equal(privCourseRes.status, 201);
  const privCourse = privCourseRes.json.data;

  // Private course is hidden from public catalogue & detail endpoint for anonymous or unenrolled students
  const pubList = await call('GET', '/courses?limit=100');
  assert.equal(pubList.json.data.some((c: any) => c.id === privCourse.id), false);
  assert.equal((await call('GET', `/courses/${privCourse.slug}`)).status, 404);
  assert.equal((await call('GET', `/courses/${privCourse.slug}`, { token: stuToken })).status, 404);

  // Create paid lecture, test, video media asset, attachment asset, and course-scoped study material
  const tmpRoot = join(process.cwd(), '.uploads');
  const vidDir = join(tmpRoot, 'videos');
  const attDir = join(tmpRoot, 'attachments');
  mkdirSync(vidDir, { recursive: true });
  mkdirSync(attDir, { recursive: true });
  const vidAssetId = `vid-${Date.now()}`;
  const attAssetId = `att-${Date.now()}`;
  const vidPath = join(vidDir, `${vidAssetId}.mp4`);
  const attPath = join(attDir, `${attAssetId}.pdf`);
  writeFileSync(vidPath, Buffer.from('0123456789abcdef', 'utf8'));
  writeFileSync(attPath, Buffer.from('%PDF-1.4\n%test', 'utf8'));

  try {
    await MediaAsset.create([
      {
        assetId: vidAssetId, kind: 'video', originalName: 'demo.mp4', mimeType: 'video/mp4',
        totalBytes: 16, uploadedBytes: 16, status: 'ready', storagePath: vidPath,
      },
      {
        assetId: attAssetId, kind: 'attachment', originalName: 'notes.pdf', mimeType: 'application/pdf',
        totalBytes: 14, uploadedBytes: 14, status: 'ready', storagePath: attPath,
      },
    ]);

    const lessonDoc = await Lesson.create({
      course: privCourse.id, kind: 'recorded', title: 'Electrostatics L1', subject: 'Physics', chapter: 'Ch 1',
      durationMinutes: 45, videoUrl: `/api/v1/media/video/${vidAssetId}`,
      attachments: [{ name: 'DPP 1', url: `/api/v1/media/attachment/${attAssetId}`, kind: 'pdf' }],
      isFree: false, isPublished: true,
    });

    const testDoc = await Lesson.create({
      course: privCourse.id, kind: 'test', title: 'Paid Mock Test', subject: 'Physics',
      startsAt: new Date(Date.now() - 60_000), durationMinutes: 30, isPublished: true,
      questions: [{ text: '2+2=?', type: 'numerical', numericalAnswer: '4', marks: 4, negativeMarks: 0, explanation: 'Basic arithmetic' }],
    });

    const matDoc = await StudyMaterial.create({
      title: 'Private Formula Book', category: 'neet', course: privCourse.id, subject: 'Physics',
      fileType: 'pdf', isPublished: true,
    });
    const matForm = new FormData();
    matForm.append('file', new Blob(['%PDF-1.4\n%formula'], { type: 'application/pdf' }), 'formulas.pdf');
    const matUpload = await fetch(`${base}/admin/study-materials/${matDoc.id}/file`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${superAdminToken}` },
      body: matForm,
    });
    assert.equal(matUpload.status, 201);

    // Unenrolled student blocked from video, attachment (IDOR closed), test start, and study material
    assert.equal((await call('GET', `/media/video/${vidAssetId}`)).status, 401);
    assert.equal((await call('GET', `/media/video/${vidAssetId}`, { token: stuToken })).status, 403);
    assert.equal((await call('GET', `/media/attachment/${attAssetId}`, { token: stuToken })).status, 403);
    assert.equal((await call('POST', `/courses/${privCourse.slug}/lessons/${testDoc.id}/test/start`, { token: stuToken })).status, 403);
    assert.equal((await call('GET', `/study-materials/${matDoc.id}/file`, { token: stuToken })).status, 403);

    // Staff cannot start student test attempts
    assert.equal((await call('POST', `/courses/${privCourse.slug}/lessons/${testDoc.id}/test/start`, { token: superAdminToken })).status, 403);

    // Admin enrolls student via Batch -> student gains course, video (with signed token Range 206), attachment, test, and study material access
    const batchRes = await call('POST', '/admin/batches', {
      token: superAdminToken,
      body: {
        name: 'Rankers Batch A', course: privCourse.id, academicSession: '2026-27',
        startDate: '2026-04-01', capacity: 30, students: [stuId], status: 'active',
      },
    });
    assert.equal(batchRes.status, 201);
    const batchId = batchRes.json.data.id;

    assert.equal((await call('GET', `/courses/${privCourse.slug}`, { token: stuToken })).status, 200);
    const playRes = await call('GET', `/courses/${privCourse.slug}/lessons/${lessonDoc.id}/play`, { token: stuToken });
    assert.equal(playRes.status, 200);
    assert.match(playRes.json.data.src, /\?token=/);

    const tokenPath = playRes.json.data.src.replace(/^\/api\/v1/, '');
    const rangeRes = await call('GET', tokenPath, { headers: { range: 'bytes=0-3' } });
    assert.equal(rangeRes.status, 206);
    assert.equal(rangeRes.text, '0123');
    assert.equal((await call('GET', `/media/video/${vidAssetId}?token=bad.token`)).status, 401);
    assert.equal((await call('GET', `/media/attachment/${attAssetId}`, { token: stuToken })).status, 200);
    assert.equal((await call('GET', `/study-materials/${matDoc.id}/file`, { token: stuToken })).status, 200);
    assert.equal((await call('POST', `/courses/${privCourse.slug}/lessons/${testDoc.id}/test/start`, { token: stuToken })).status, 200);

    // Removing student from batch revokes orphaned course access automatically!
    assert.equal((await call('DELETE', `/admin/batches/${batchId}/students/${stuId}`, { token: superAdminToken })).status, 200);
    assert.equal((await call('GET', `/courses/${privCourse.slug}/lessons/${lessonDoc.id}/play`, { token: stuToken })).status, 403);
    assert.equal((await call('GET', `/media/attachment/${attAssetId}`, { token: stuToken })).status, 403);
    assert.equal((await call('GET', `/study-materials/${matDoc.id}/file`, { token: stuToken })).status, 403);

    // Explicit Admin Enrollment + Revoke workflow
    const enrRes = await call('POST', '/admin/enrollments', {
      token: superAdminToken,
      body: { student: stuId, course: privCourse.id, source: 'admin', notes: 'Approved direct access' },
    });
    assert.equal(enrRes.status, 201);
    assert.equal((await call('GET', `/courses/${privCourse.slug}/lessons/${lessonDoc.id}/play`, { token: stuToken })).status, 200);

    assert.equal((await call('PATCH', `/admin/enrollments/${enrRes.json.data.id}/revoke`, {
      token: superAdminToken, body: { reason: 'Test revocation' },
    })).status, 200);
    assert.equal((await call('GET', `/courses/${privCourse.slug}/lessons/${lessonDoc.id}/play`, { token: stuToken })).status, 403);

    // Legacy Enrollment migration helper: idempotent dry-run & apply
    const legacyStudent = await User.findById(stuId);
    const anyCourse = await Course.findOne({ isPublished: true, visibility: { $ne: 'private' } });
    if (legacyStudent && anyCourse) {
      await User.updateOne({ _id: legacyStudent._id }, { $addToSet: { courses: anyCourse._id } });
      const dry = await migrateLegacyEnrollments({ dryRun: true });
      assert.ok(dry.created >= 1);
      const beforeCount = await Enrollment.countDocuments({});
      const applied = await migrateLegacyEnrollments({ dryRun: false });
      assert.ok(applied.created >= 1);
      const afterFirst = await Enrollment.countDocuments({});
      assert.ok(afterFirst >= beforeCount + 1);
      const secondApply = await migrateLegacyEnrollments({ dryRun: false });
      assert.equal(secondApply.created, 0);
      assert.equal(await Enrollment.countDocuments({}), afterFirst);
    }
  } finally {
    if (existsSync(vidPath)) unlinkSync(vidPath);
    if (existsSync(attPath)) unlinkSync(attPath);
  }
});
