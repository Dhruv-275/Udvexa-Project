import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

process.env.NODE_ENV = 'test';
process.env.ADMIN_EMAIL = 'admin@example.test';
process.env.ADMIN_PASSWORD = 'test-admin-password-1';
process.env.CLOUDINARY_API_KEY = '';

const { default: mongoose } = await import('mongoose');
const { createApp } = await import('../src/app.js');
const { seedDatabase } = await import('../src/seed/seed.js');
const {
  calculateReadingTime,
  isReservedBlogSlug,
  normalizeBlogSlug,
  normalizeBlogTags,
  validateSafeLinkUrl,
} = await import('../src/shared/index.js');
const { processBlogBodyForRender, sanitizeBlogHtml } = await import('../src/modules/blogs/blog.sanitize.js');
const {
  detectImageFormat,
  publishDueScheduledBlogs,
  validatePublishReadiness,
} = await import('../src/modules/blogs/blog.service.js');
const { Blog } = await import('../src/modules/blogs/blog.model.js');

let server: Server;
let base = '';
let rootUrl = '';
let adminToken = '';

const PNG_1X1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
  'base64',
);

async function call(
  method: string,
  path: string,
  opts: { body?: unknown; token?: string; headers?: Record<string, string> } = {},
) {
  const isForm = typeof FormData !== 'undefined' && opts.body instanceof FormData;
  const res = await fetch(base + path, {
    method,
    headers: {
      ...(!isForm && opts.body !== undefined && { 'content-type': 'application/json' }),
      ...(opts.token && { authorization: `Bearer ${opts.token}` }),
      ...opts.headers,
    },
    body: opts.body === undefined ? undefined : isForm ? (opts.body as FormData) : JSON.stringify(opts.body),
  });
  const text = await res.text();
  let json: any = null;
  try { json = JSON.parse(text); } catch { /* xml or binary */ }
  return { status: res.status, json, text, headers: res.headers };
}

before(async () => {
  await mongoose.connect('mongodb://127.0.0.1:27018/udvexa_test_blog', { serverSelectionTimeoutMS: 5000 });
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.syncIndexes()));
  await seedDatabase();
  server = createApp().listen(0);
  const port = (server.address() as AddressInfo).port;
  rootUrl = `http://127.0.0.1:${port}`;
  base = `${rootUrl}/api/v1`;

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

test('Unit: slug normalization, reserved routes, tags, reading time, safe links & magic-byte image checks', () => {
  assert.equal(
    normalizeBlogSlug('How to Build a Successful Online Business in 2026!'),
    'how-to-build-a-successful-online-business-in-2026',
  );
  assert.equal(normalizeBlogSlug('Café Study — Physics & Maths'), 'cafe-study-physics-maths');
  assert.equal(isReservedBlogSlug('admin'), true);
  assert.equal(isReservedBlogSlug('new'), true);
  assert.equal(isReservedBlogSlug('jee-strategy'), false);

  assert.deepEqual(normalizeBlogTags([' JEE ', 'jee', 'NEET', '', 'NEET']), ['JEE', 'NEET']);
  assert.equal(calculateReadingTime('<p>' + 'word '.repeat(450) + '</p>'), 3);

  assert.equal(validateSafeLinkUrl('/blog/keep-an-error-book', true), true);
  assert.equal(validateSafeLinkUrl('https://www.udvexa.com', false), true);
  assert.equal(validateSafeLinkUrl('javascript:alert(1)', true), false);
  assert.equal(validateSafeLinkUrl('data:text/html,<script>alert(1)</script>', true), false);

  assert.equal(detectImageFormat(PNG_1X1)?.mime, 'image/png');
  assert.equal(detectImageFormat(Buffer.from('<html>not an image</html>')), null);
});

test('Unit: HTML sanitization strips XSS/unsafe embeds and generates unique duplicate-safe TOC IDs', () => {
  const dirty = `
    <script>alert(1)</script>
    <h2>Basics</h2>
    <p onclick="evil()">Read <a href="javascript:alert(2)">bad link</a> and <a href="https://example.com" target="_blank" rel="nofollow">good link</a>.</p>
    <h2>Basics</h2>
    <iframe src="https://evil.test/embed"></iframe>
    <iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>
    <img src="javascript:alert(3)" alt="bad" />
  `;
  const clean = sanitizeBlogHtml(dirty, 'html');
  assert.equal(clean.includes('<script'), false);
  assert.equal(clean.includes('onclick'), false);
  assert.equal(clean.includes('javascript:'), false);
  assert.equal(clean.includes('evil.test'), false);
  assert.equal(clean.includes('youtube-nocookie.com'), true);
  assert.match(clean, /rel="nofollow noopener noreferrer"|rel="noopener noreferrer nofollow"/);

  const rendered = processBlogBodyForRender(clean, 'html');
  assert.equal(rendered.toc.length, 2);
  assert.equal(rendered.toc[0].id, 'basics');
  assert.equal(rendered.toc[1].id, 'basics-2');

  assert.throws(() => validatePublishReadiness({ title: 'Only Title', status: 'published' }), /VALIDATION_ERROR|required/i);
});

test('Integration: Blog CMS auth, category CRUD, image upload & reference guard, draft protection & preview', async () => {
  // Unauthenticated and non-content roles blocked from admin blog routes
  assert.equal((await call('GET', '/admin/blogs')).status, 401);
  const stuReg = await call('POST', '/student/auth/register', {
    body: { name: 'Blog Tester', email: 'blogstu@test.local', mobile: '9899900011', currentClass: 'Class 12', password: 'password123' },
  });
  assert.equal((await call('GET', '/admin/blogs', { token: stuReg.json.data.accessToken })).status, 403);

  // Category creation & uniqueness
  const catRes = await call('POST', '/admin/blogs/categories', {
    token: adminToken,
    body: { name: 'Study Strategy', slug: 'study-strategy', description: 'Exam strategy posts', order: 1 },
  });
  assert.equal(catRes.status, 201);
  const catId = catRes.json.data.id;
  assert.equal((await call('POST', '/admin/blogs/categories', {
    token: adminToken,
    body: { name: 'Study Strategy', slug: 'study-strategy' },
  })).status, 409);

  // Corrupted image upload rejected (fake PNG header)
  const badForm = new FormData();
  badForm.append('image', new Blob(['not-a-png-file'], { type: 'image/png' }), 'fake.png');
  const badUp = await call('POST', '/admin/blogs/media/upload', { token: adminToken, body: badForm });
  assert.equal(badUp.status, 400);

  // Valid PNG image upload works & serves with nosniff
  const goodForm = new FormData();
  goodForm.append('image', new Blob([PNG_1X1], { type: 'image/png' }), 'hero-thumb.png');
  const upRes = await call('POST', '/admin/blogs/media/upload', { token: adminToken, body: goodForm });
  assert.equal(upRes.status, 201);
  const imgUrl: string = upRes.json.data.url;
  const imgAssetId: string = upRes.json.data.assetId;
  const imgFetch = await fetch(`${rootUrl}${imgUrl}`);
  assert.equal(imgFetch.status, 200);
  assert.equal(imgFetch.headers.get('x-content-type-options'), 'nosniff');

  // Create incomplete draft (allowed) -> cannot publish until SEO & featured alt text exist
  const draftRes = await call('POST', '/admin/blogs', {
    token: adminToken,
    body: {
      title: 'How to Revise Physics Formulas',
      slug: '',
      body: '<h2>Core Method</h2><p>Practice daily with <a href="/courses">Udvexa courses</a>.</p><h3>Weekly Review</h3><p>Check notes.</p>',
      status: 'draft',
      category: catId,
      tags: ['Physics', 'physics', 'Revision'],
      image: imgUrl,
    },
  });
  assert.equal(draftRes.status, 201);
  const blogId = draftRes.json.data.id;
  assert.equal(draftRes.json.data.slug, 'how-to-revise-physics-formulas');
  assert.deepEqual(draftRes.json.data.tags, ['Physics', 'Revision']);

  // Cannot delete image referenced by an active blog
  assert.equal((await call('DELETE', `/admin/blogs/media/${imgAssetId}`, { token: adminToken })).status, 409);

  // Publishing incomplete draft fails with validation details
  assert.equal((await call('POST', `/admin/blogs/${blogId}/publish`, { token: adminToken })).status, 422);

  // Draft is strictly hidden from public listing, public detail, and sitemap
  const pubListDraft = await call('GET', '/blogs?limit=50');
  assert.equal(pubListDraft.json.data.some((b: any) => b.id === blogId), false);
  assert.equal((await call('GET', `/blogs/${draftRes.json.data.slug}`)).status, 404);
  const sitemapBefore = await (await fetch(`${rootUrl}/sitemap.xml`)).text();
  assert.equal(sitemapBefore.includes(draftRes.json.data.slug), false);

  // Signed Preview token accesses draft with X-Robots-Tag noindex; invalid token rejected
  assert.equal((await call('GET', '/blogs/preview/bad.token')).status, 401);
  const previewTok = (await call('POST', `/admin/blogs/${blogId}/preview-token`, { token: adminToken })).json.data.token;
  const previewRes = await call('GET', `/blogs/preview/${previewTok}`);
  assert.equal(previewRes.status, 200);
  assert.match(previewRes.headers.get('x-robots-tag') ?? '', /noindex/);
  assert.equal(previewRes.json.data.toc.length, 2);
});

test('Integration: Publish, Slug Redirect, Concurrency, Schedule, Search/Filter, Soft Delete & Restore', async () => {
  // Check slug availability & reserved slug rejection
  const chkReserved = await call('GET', '/admin/blogs/check-slug?slug=admin', { token: adminToken });
  assert.equal(chkReserved.json.data.reserved, true);
  assert.equal(chkReserved.json.data.available, false);

  const imgUpForm = new FormData();
  imgUpForm.append('image', new Blob([PNG_1X1], { type: 'image/png' }), 'post2.png');
  const imgUrl = (await call('POST', '/admin/blogs/media/upload', { token: adminToken, body: imgUpForm })).json.data.url;

  const listDraft = await call('GET', '/admin/blogs?status=draft&limit=5', { token: adminToken });
  const existingDraft = listDraft.json.data[0];

  // Stale expectedVersion blocked (409)
  assert.equal((await call('PUT', `/admin/blogs/${existingDraft.id}`, {
    token: adminToken,
    body: {
      title: existingDraft.title,
      slug: existingDraft.slug,
      body: '<p>Updated</p>',
      expectedVersion: 999,
    },
  })).status, 409);

  // Complete required SEO fields + alt text and publish
  const pubRes = await call('PUT', `/admin/blogs/${existingDraft.id}`, {
    token: adminToken,
    body: {
      title: existingDraft.title,
      slug: existingDraft.slug,
      excerpt: 'Quick guide to revising formulas effectively.',
      body: '<h2>Formula Sheets</h2><p>Read <a href="https://ncert.nic.in" target="_blank">NCERT</a> and <a href="/usat">USAT</a>.</p><h2>Timed Drills</h2><p>Solve 20 questions daily.</p>',
      category: existingDraft.category?.id ?? existingDraft.category ?? null,
      image: imgUrl,
      imageAlt: 'Student revising physics formulas',
      metaTitle: 'How to Revise Physics Formulas Fast | Udvexa',
      metaDescription: 'Learn the 3-step active recall formula revision system used by top JEE and NEET rankers at Udvexa.',
      status: 'published',
      isPublished: true,
      isFeatured: true,
      tags: ['Physics', 'JEE'],
      expectedVersion: existingDraft.version,
    },
  });
  assert.equal(pubRes.status, 200);
  const oldSlug = pubRes.json.data.slug;

  // Appears in public listing, category/search filters, detail & sitemap
  const searchRes = await call('GET', '/blogs?q=Formulas&category=study-strategy');
  assert.equal(searchRes.status, 200);
  assert.equal(searchRes.json.data.length, 1);

  const sitemapAfter = await (await fetch(`${rootUrl}/sitemap.xml`)).text();
  assert.equal(sitemapAfter.includes(`/blog/${oldSlug}`), true);

  // Rename published slug -> old URL redirects via redirectedFrom cleanly!
  const renamed = await call('PUT', `/admin/blogs/${existingDraft.id}`, {
    token: adminToken,
    body: {
      title: pubRes.json.data.title,
      slug: 'how-to-revise-physics-formulas-2027',
      excerpt: pubRes.json.data.excerpt,
      body: pubRes.json.data.body,
      image: imgUrl,
      imageAlt: pubRes.json.data.imageAlt,
      metaTitle: pubRes.json.data.metaTitle,
      metaDescription: pubRes.json.data.metaDescription,
      status: 'published',
      isPublished: true,
    },
  });
  assert.equal(renamed.status, 200);
  const viaOldSlug = await call('GET', `/blogs/${oldSlug}`);
  assert.equal(viaOldSlug.status, 200);
  assert.equal(viaOldSlug.json.data.slug, 'how-to-revise-physics-formulas-2027');
  assert.equal(viaOldSlug.json.data.redirectedFrom, oldSlug);

  // Duplicate conflict on existing slug rejected cleanly
  assert.equal((await call('POST', '/admin/blogs', {
    token: adminToken,
    body: { title: 'Duplicate Test', slug: 'how-to-revise-physics-formulas-2027' },
  })).status, 409);

  // Scheduled workflow: create future scheduled post -> blocked early -> triggers on due -> becomes published
  const futureDate = new Date(Date.now() + 3600_000).toISOString();
  const schedRes = await call('POST', '/admin/blogs', {
    token: adminToken,
    body: {
      title: 'Scheduled NEET Checklist',
      slug: 'scheduled-neet-checklist',
      body: '<p>Checklist before exam morning.</p>',
      excerpt: 'Pre-exam checklist',
      image: imgUrl,
      imageAlt: 'NEET exam checklist',
      metaTitle: 'NEET Exam Morning Checklist | Udvexa',
      metaDescription: 'Everything to verify the night before your NEET exam.',
      status: 'scheduled',
      scheduledFor: futureDate,
    },
  });
  assert.equal(schedRes.status, 201);
  assert.equal((await call('GET', '/blogs/scheduled-neet-checklist')).status, 404);

  // Fast-forward scheduledFor in DB and run scheduler sweep
  await Blog.updateOne({ _id: schedRes.json.data.id }, { $set: { scheduledFor: new Date(Date.now() - 5000) } });
  const swept = await publishDueScheduledBlogs();
  assert.equal(swept, 1);
  assert.equal((await call('GET', '/blogs/scheduled-neet-checklist')).status, 200);
  assert.equal(await publishDueScheduledBlogs(), 0, 'scheduler sweep is idempotent');

  // Soft delete -> disappears publicly -> restore as draft -> permanent delete works only from trash
  assert.equal((await call('DELETE', `/admin/blogs/${schedRes.json.data.id}`, { token: adminToken })).status, 200);
  assert.equal((await call('GET', '/blogs/scheduled-neet-checklist')).status, 404);
  assert.equal((await call('POST', `/admin/blogs/${schedRes.json.data.id}/restore`, { token: adminToken })).status, 200);
  // Publish with noIndex: true -> accessible directly, excluded from sitemap.xml
  assert.equal((await call('PUT', `/admin/blogs/${schedRes.json.data.id}`, {
    token: adminToken,
    body: {
      title: 'NoIndex Exam Note',
      slug: 'noindex-exam-note',
      excerpt: 'Internal note',
      body: '<p>Excluded from sitemap.</p>',
      image: imgUrl,
      imageAlt: 'Note',
      metaTitle: 'NoIndex Note',
      metaDescription: 'Not for search index',
      noIndex: true,
      status: 'published',
      isPublished: true,
    },
  })).status, 200);
  const sitemapWithNoIndex = await (await fetch(`${rootUrl}/sitemap.xml`)).text();
  assert.equal(sitemapWithNoIndex.includes('noindex-exam-note'), false);

  // Cannot permanently delete if not trashed
  assert.equal((await call('DELETE', `/admin/blogs/${schedRes.json.data.id}?permanent=1`, { token: adminToken })).status, 400);
  // Move to trash then delete permanently
  assert.equal((await call('DELETE', `/admin/blogs/${schedRes.json.data.id}`, { token: adminToken })).status, 200);
  assert.equal((await call('DELETE', `/admin/blogs/${schedRes.json.data.id}?permanent=1`, { token: adminToken })).status, 200);

  // Summary endpoint reports accurate live totals
  const summary = await call('GET', '/admin/blogs/summary', { token: adminToken });
  assert.equal(summary.status, 200);
  assert.ok(summary.json.data.published >= 1);
});
