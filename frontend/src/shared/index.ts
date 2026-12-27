/**
 * Shared contract between the API, the website and (later) the React Native app.
 * Nothing in here may import from React, Express or Mongoose.
 */
import { z } from 'zod';

/* ---------- Enumerations ---------- */

export const ROLES = [
  'student',
  'faculty',
  'admin',
  'super_admin',
  'academic_manager',
  'teacher',
  'content_manager',
  'support_staff',
  'finance_manager',
] as const;
export type Role = (typeof ROLES)[number];

export const STAFF_ROLES = [
  'super_admin',
  'admin',
  'academic_manager',
  'teacher',
  'content_manager',
  'support_staff',
  'finance_manager',
  'faculty',
] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];

export const PERMISSIONS = [
  'dashboard.view',
  'students.view',
  'students.manage',
  'courses.view',
  'courses.manage',
  'batches.view',
  'batches.manage',
  'classes.view',
  'classes.manage',
  'lectures.view',
  'lectures.manage',
  'materials.view',
  'materials.manage',
  'tests.view',
  'tests.manage',
  'results.view',
  'results.manage',
  'teachers.view',
  'teachers.manage',
  'staff.view',
  'staff.manage',
  'scholarships.view',
  'scholarships.manage',
  'payments.view',
  'payments.manage',
  'notifications.manage',
  'support.view',
  'support.manage',
  'reports.view',
  'settings.view',
  'settings.manage',
  'audit.view',
  'content.manage',
] as const;
export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_LABELS: Record<Role, string> = {
  student: 'Student',
  faculty: 'Faculty',
  admin: 'Admin',
  super_admin: 'Super Admin',
  academic_manager: 'Academic Manager',
  teacher: 'Teacher',
  content_manager: 'Content Manager',
  support_staff: 'Support Staff',
  finance_manager: 'Finance Manager',
};

export const ROLE_PERMISSIONS: Record<Role, readonly Permission[]> = {
  student: [],
  super_admin: PERMISSIONS,
  admin: PERMISSIONS,
  academic_manager: [
    'dashboard.view', 'students.view', 'courses.view', 'courses.manage', 'batches.view', 'batches.manage',
    'classes.view', 'classes.manage', 'lectures.view', 'lectures.manage', 'materials.view', 'materials.manage',
    'tests.view', 'tests.manage', 'results.view', 'results.manage', 'teachers.view', 'reports.view', 'notifications.manage',
  ],
  teacher: [
    'dashboard.view', 'students.view', 'courses.view', 'batches.view', 'classes.view', 'classes.manage',
    'lectures.view', 'lectures.manage', 'materials.view', 'materials.manage', 'tests.view', 'tests.manage', 'results.view',
  ],
  content_manager: [
    'dashboard.view', 'courses.view', 'lectures.view', 'lectures.manage', 'materials.view', 'materials.manage',
    'scholarships.view', 'scholarships.manage', 'content.manage',
  ],
  support_staff: [
    'dashboard.view', 'students.view', 'scholarships.view', 'support.view', 'support.manage', 'notifications.manage',
  ],
  finance_manager: [
    'dashboard.view', 'students.view', 'payments.view', 'payments.manage', 'reports.view',
  ],
  faculty: ['content.manage'],
};

export function resolvePermissions(role: Role, customPermissions?: readonly string[]): Permission[] {
  if (role === 'super_admin' || role === 'admin') return [...PERMISSIONS];
  const base = new Set<Permission>(ROLE_PERMISSIONS[role] ?? []);
  for (const p of customPermissions ?? []) {
    if ((PERMISSIONS as readonly string[]).includes(p)) base.add(p as Permission);
  }
  return [...base];
}

export const LEARNING_MODES = ['Online', 'Classroom', 'Hybrid'] as const;
export const CURRENT_CLASSES = [
  'Class 5', 'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Class 11', 'Class 12', 'Class 12 passed',
] as const;
export const ENQUIRY_STATUSES = ['new', 'contacted', 'enrolled', 'closed'] as const;
export const ENQUIRY_TYPES = ['enquiry', 'demo', 'contact', 'enrol', 'usat', 'callback'] as const;
export const ARTWORKS = [
  'projectile', 'calculus', 'benzene', 'cell', 'dna', 'ecg', 'solar', 'circuit', 'prism', 'pythagoras', 'lens',
] as const;
export type Artwork = (typeof ARTWORKS)[number];

/* ---------- Field helpers ---------- */

const text = (label: string, max: number, min = 1) =>
  z.string({ error: `Enter ${label}` }).trim()
    .min(min, min > 1 ? `Enter ${label} (at least ${min} characters)` : `Enter ${label}`)
    .max(max, `Keep this under ${max} characters`);
const optionalText = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`).default('');
const textList = z.array(z.string().trim().min(1).max(300)).max(40).default([]);
const objectId = (label: string) => z.string().regex(/^[a-f\d]{24}$/i, `Choose ${label}`);
const slug = z.string().trim().toLowerCase().max(120)
  .regex(/^([a-z0-9]+(-[a-z0-9]+)*)?$/, 'Use lowercase letters, numbers and hyphens only').default('');
const link = z.string().trim().max(500)
  .refine((v) => v === '' || /^(\/images\/|https?:\/\/)\S+$/i.test(v), 'Enter a full link starting with https://').default('');
const order = z.coerce.number().int().min(0).max(9999).default(0);

const email = z.string({ error: 'Enter an email address' }).trim().toLowerCase().max(160).pipe(z.email('Enter a valid email address'));
const optionalEmail = z.string().trim().toLowerCase().max(160)
  .refine((v) => v === '' || z.email().safeParse(v).success, 'Enter a valid email address').default('');

const normalisePhone = (v: string) => v.replace(/[\s()-]/g, '').replace(/^(\+?91|0)(?=\d{10}$)/, '');
const mobile = z.string({ error: 'Enter a mobile number' }).transform(normalisePhone)
  .pipe(z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit Indian mobile number'));
const optionalMobile = z.string().transform(normalisePhone)
  .pipe(z.string().regex(/^([6-9]\d{9})?$/, 'Enter a 10-digit Indian mobile number'));

// bcrypt only reads the first 72 bytes, so longer passwords are refused rather than silently cut.
const password = z.string({ error: 'Enter a password' }).min(8, 'Use at least 8 characters').max(72, 'Use at most 72 characters')
  .regex(/[A-Za-z]/, 'Include at least one letter').regex(/\d/, 'Include at least one number');

/* ---------- Auth ---------- */

export const registerSchema = z.object({
  name: text('your name', 80, 2),
  email,
  mobile,
  currentClass: z.enum(CURRENT_CLASSES, { error: 'Choose your class' }),
  password,
});
export const loginSchema = z.object({
  identifier: z.string({ error: 'Enter your email or mobile number' }).trim().min(1, 'Enter your email or mobile number').max(160),
  password: z.string({ error: 'Enter your password' }).min(1, 'Enter your password').max(200),
  rememberMe: z.boolean().optional().default(true),
});
export const adminLoginSchema = z.object({
  email,
  password: z.string({ error: 'Enter your password' }).min(1, 'Enter your password').max(200),
  rememberMe: z.boolean().optional().default(false),
});
export const forgotPasswordSchema = z.object({ email });
export const resetPasswordSchema = z.object({ token: z.string().min(20, 'This reset link is incomplete').max(200), password });
export const changePasswordSchema = z.object({ currentPassword: z.string().min(1, 'Enter your current password').max(200), newPassword: password });
export const updateProfileSchema = z.object({ name: text('your name', 80, 2), currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')) });

/* ---------- Users (admin) ---------- */

export const adminCreateUserSchema = z.object({
  name: text('a name', 80, 2), email, mobile, password,
  role: z.enum(ROLES, { error: 'Choose a role' }),
  currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')).default(''),
  permissions: z.array(z.enum(PERMISSIONS)).optional().default([]),
  courses: z.array(objectId('a course')).max(50).optional().default([]),
  batches: z.array(objectId('a batch')).max(30).optional().default([]),
  assignedCourses: z.array(objectId('a course')).max(50).optional().default([]),
  qualification: optionalText(160),
  experience: optionalText(80),
  specialization: optionalText(120),
  subjects: textList,
  isActive: z.boolean().optional().default(true),
});
export const adminUpdateUserSchema = z.object({
  name: text('a name', 80, 2),
  /** Given automatically to each student. Admins may correct it; left empty, it stays as it is. */
  rollNumber: z.string().trim().max(20).regex(/^[A-Za-z0-9-]*$/, 'Use letters, numbers and dashes').default(''),
  /** Courses whose classes this student can watch. */
  courses: z.array(objectId('a course')).max(50).default([]),
  batches: z.array(objectId('a batch')).max(30).optional().default([]),
  assignedCourses: z.array(objectId('a course')).max(50).optional().default([]),
  role: z.enum(ROLES, { error: 'Choose a role' }),
  permissions: z.array(z.enum(PERMISSIONS)).optional().default([]),
  isActive: z.boolean(),
  currentClass: z.enum(CURRENT_CLASSES).or(z.literal('')).default(''),
  qualification: optionalText(160),
  experience: optionalText(80),
  specialization: optionalText(120),
  subjects: textList,
});
export const adminResetPasswordSchema = z.object({
  password,
});

export const BLOG_STATUSES = ['draft', 'scheduled', 'published', 'archived'] as const;
export type BlogStatus = (typeof BLOG_STATUSES)[number];
export const RESERVED_BLOG_SLUGS = [
  'admin', 'login', 'register', 'new', 'create', 'edit', 'preview',
  'category', 'categories', 'tag', 'tags', 'search', 'page', 'sitemap', 'rss', 'feed', 'api', 'media',
] as const;

export function normalizeBlogSlug(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

export function isReservedBlogSlug(value: string): boolean {
  return (RESERVED_BLOG_SLUGS as readonly string[]).includes(value.trim().toLowerCase());
}

export function normalizeBlogTags(tags: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of tags) {
    const t = raw.trim().slice(0, 50);
    if (!t) continue;
    const key = t.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(t);
    if (out.length >= 25) break;
  }
  return out;
}

export function calculateReadingTime(content: string): number {
  const plain = content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  if (!plain) return 1;
  const words = plain.split(' ').filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 200));
}

export function validateSafeLinkUrl(raw: string, allowRelative = true): boolean {
  const v = raw.trim();
  if (!v) return false;
  if (allowRelative && v.startsWith('/') && !v.startsWith('//')) return !/[\r\n\0]/.test(v);
  try {
    const parsed = new URL(v);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/* ---------- Catalogue ---------- */

export const categorySchema = z.object({
  name: text('a name', 80),
  slug,
  tagline: text('a one-line summary', 200),
  description: text('a description', 3000),
  highlights: textList,
  image: link,
  artwork: z.enum(ARTWORKS).default('projectile'),
  order,
  isPublished: z.boolean().default(true),
});

/* Building blocks of a course page. */
const rows = <T extends z.ZodType>(item: T, max = 20) => z.array(item).max(max, `Keep this to ${max} items`).default([]);
const rupees = z.coerce.number({ error: 'Enter an amount in rupees' }).int('Enter whole rupees').min(0).max(10_000_000).default(0);
const titled = z.object({ title: text('a title', 80), text: text('a description', 400) });
export const CLASS_KINDS = ['live', 'recorded'] as const;
export const PRACTICE_KINDS = ['material', 'test'] as const;
export const COURSE_BADGES = ['', 'Popular', 'Best seller', 'New'] as const;

const pricingSchema = z.object({
  originalPrice: rupees,
  /** 0 means "not announced": the website asks visitors to enquire instead. */
  price: rupees,
  registrationFee: rupees,
  isDemo: z.boolean().default(true),
  note: optionalText(300),
  plans: rows(z.object({ name: text('a plan name', 60), amount: rupees, unit: optionalText(40), detail: optionalText(200) }), 6),
});

export const courseSchema = z.object({
  title: text('a course title', 120),
  slug,
  category: objectId('a category'),
  classLevel: text('the class level', 60),
  summary: text('a short summary', 240),
  description: text('a description', 5000),
  duration: text('the duration', 80),
  targetStudents: text('who the course is for', 400),
  modes: z.array(z.enum(LEARNING_MODES)).min(1, 'Choose at least one learning mode'),
  subjects: textList,
  objectives: textList,
  outcomes: textList,
  features: textList,
  studyMaterial: optionalText(1500),
  testSeries: optionalText(1500),
  pricing: pricingSchema.prefault({}),
  syllabus: rows(z.object({ subject: text('a subject', 60), focus: optionalText(300), topics: z.array(z.string().trim().min(1).max(200)).max(60).default([]) }), 10),
  classes: rows(z.object({ kind: z.enum(CLASS_KINDS).default('live'), title: text('a title', 80), text: text('a description', 400), isAvailable: z.boolean().default(true) })),
  practice: rows(titled.extend({ kind: z.enum(PRACTICE_KINDS).default('material') })),
  support: rows(titled),
  schedule: rows(z.object({ day: text('the days', 60), time: text('the time', 60), detail: optionalText(160) })),
  batches: rows(z.object({ name: text('a batch name', 60), starts: optionalText(60), days: optionalText(60), timing: optionalText(60), mode: z.enum(LEARNING_MODES).default('Online') })),
  /** Shown on the course card. */
  targetLabel: optionalText(40),
  badge: z.enum(COURSE_BADGES).default(''),
  startMonth: optionalText(30),
  endMonth: optionalText(30),
  scheduleSummary: optionalText(60),
  scheduleIsDemo: z.boolean().default(false),
  faqs: rows(z.object({ question: text('a question', 240), answer: text('an answer', 1500) })),
  image: link,
  bannerImage: link.optional(),
  artwork: z.enum(ARTWORKS).default('projectile'),
  order,
  isPopular: z.boolean().default(false),
  isFree: z.boolean().optional().default(false),
  isPublished: z.boolean().default(true),
  targetExam: optionalText(80).optional(),
  academicSession: optionalText(40).optional(),
  enrollmentStartsAt: optionalText(40).optional(),
  enrollmentEndsAt: optionalText(40).optional(),
  status: z.enum(['draft', 'published', 'archived']).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  enrollmentType: z.enum(['open', 'restricted']).optional(),
  teachers: z.array(objectId('a teacher')).max(30).optional().default([]),
  curriculum: z.array(z.object({
    subject: text('a subject', 80),
    teacher: optionalText(80),
    chapters: z.array(z.object({
      title: text('a chapter', 140),
      topics: z.array(z.object({ title: text('a topic', 140), lessonIds: z.array(z.string()).default([]), notes: optionalText(400) })).default([]),
    })).default([]),
  })).max(20).optional().default([]),
});

/* ---------- Content ---------- */

export const facultySchema = z.object({
  name: text('a name', 80),
  subject: text('a subject', 80),
  qualification: optionalText(160),
  experience: optionalText(80),
  bio: optionalText(1500),
  image: link,
  isDemo: z.boolean().default(false),
  order,
  isPublished: z.boolean().default(true),
});
export const testimonialSchema = z.object({
  name: text('a name', 80),
  detail: text('a course or exam', 120),
  quote: text('the testimonial', 800),
  image: link,
  isDemo: z.boolean().default(false),
  order,
  isPublished: z.boolean().default(true),
});
export const achievementSchema = z.object({
  studentName: text('the student name', 80),
  exam: text('the exam', 80),
  result: text('the result', 120),
  year: optionalText(10),
  note: optionalText(300),
  image: link,
  isDemo: z.boolean().default(false),
  order,
  isPublished: z.boolean().default(true),
});
export const faqSchema = z.object({
  question: text('a question', 240),
  answer: text('an answer', 2000),
  group: z.enum(['Admissions', 'JEE', 'NEET', 'Foundation']).default('Admissions'),
  order,
  isPublished: z.boolean().default(true),
});
const blogImageLink = z.string().trim().max(600)
  .refine((v) => v === '' || /^(\/images\/|\/api\/v1\/media\/blog-image\/|https?:\/\/)\S+$/i.test(v), 'Enter a valid image URL or upload an image').default('');
const canonicalLink = z.string().trim().max(600)
  .refine((v) => v === '' || validateSafeLinkUrl(v, true), 'Enter a valid http(s) URL or relative path').default('');

export const blogCategorySchema = z.object({
  name: text('a category name', 60, 2),
  slug,
  description: optionalText(300),
  order,
});

export const blogSchema = z.object({
  title: text('a title', 200, 1),
  slug,
  excerpt: optionalText(450),
  body: z.string().max(200_000, 'Article content is too large').default(''),
  contentFormat: z.enum(['html', 'markdown']).optional().default('html'),
  author: text('an author', 80).default('Udvexa Team'),
  category: z.string().trim().max(40).nullable().optional().default(null),
  tags: textList,
  image: blogImageLink,
  imageAlt: optionalText(240),
  imageCaption: optionalText(300),
  status: z.enum(BLOG_STATUSES).optional().default('draft'),
  isPublished: z.boolean().optional().default(false),
  isFeatured: z.boolean().optional().default(false),
  publishedAt: z.string().trim().max(60).nullable().optional().default(null),
  scheduledFor: z.string().trim().max(60).nullable().optional().default(null),
  metaTitle: optionalText(200),
  metaDescription: optionalText(500),
  canonicalUrl: canonicalLink,
  ogTitle: optionalText(200),
  ogDescription: optionalText(500),
  ogImage: blogImageLink,
  noIndex: z.boolean().optional().default(false),
  expectedVersion: z.coerce.number().int().min(0).optional(),
});

/* ---------- Site content (single document) ---------- */

const pointSchema = z.object({ title: text('a title', 80), text: text('a description', 300) });
export const siteContentSchema = z.object({
  hero: z.object({ heading: text('a heading', 160), text: text('supporting text', 500) }),
  highlights: z.array(pointSchema).max(6),
  whyUdvexa: z.array(pointSchema).max(12),
  approach: z.array(pointSchema).max(7),
  cta: z.object({ heading: text('a heading', 160), text: text('supporting text', 500) }),
  contact: z.object({
    email, altEmail: optionalEmail,
    phone: optionalText(20),
    whatsapp: z.string().transform((v) => v.replace(/\D/g, '')).pipe(z.string().regex(/^(\d{10,15})?$/, 'Enter digits with country code, such as 919876543210')),
    address: optionalText(300),
    hours: optionalText(120),
  }),
  social: z.object({ youtube: link, facebook: link, instagram: link, x: link }),
  pages: z.object({
    about: text('the About page', 20000),
    privacy: text('the Privacy Policy', 40000),
    terms: text('the Terms', 40000),
  }),
});

/* ---------- Scholarship test (USAT), single document ---------- */

export const USAT_GOALS = ['Foundation', 'JEE', 'NEET'] as const;
export const usatSchema = z.object({
  isOpen: z.boolean().default(true),
  /** Marks dates, fees and scholarships as demo values on the website. */
  isDemo: z.boolean().default(true),
  name: text('the test name', 40),
  tagline: text('a short line', 240),
  about: text('a description', 4000),
  eligibility: text('who can take it', 240),
  language: optionalText(60),
  maxScholarship: optionalText(40),
  registrationFee: rupees,
  originalFee: rupees,
  feeNote: optionalText(200),
  highlights: rows(titled, 6),
  testDates: rows(z.object({ date: text('a date', 60), mode: text('how it is taken', 60), lastDate: optionalText(60) }), 12),
  pattern: rows(z.object({ goal: z.enum(USAT_GOALS), classes: text('the classes', 80), subjects: text('the subjects', 120), format: text('the format', 160) }), 6),
  slabs: rows(z.object({ score: text('a score range', 60), scholarship: text('a scholarship', 60) }), 12),
  resultNote: optionalText(500),
  faqs: rows(z.object({ question: text('a question', 240), answer: text('an answer', 2000) }), 20),
});
export type Usat = z.output<typeof usatSchema>;

/* ---------- Enquiries ---------- */

export const enquirySchema = z.object({
  type: z.enum(ENQUIRY_TYPES).default('enquiry'),
  studentName: text('the student’s name', 80, 2),
  parentName: optionalText(80),
  mobile,
  email: optionalEmail,
  currentClass: z.enum(CURRENT_CLASSES, { error: 'Choose a class' }),
  interestedCourse: z.string().trim().min(1, 'Choose a course').max(120),
  preferredMode: z.enum(LEARNING_MODES, { error: 'Choose a learning mode' }),
  message: optionalText(1000),
  /** Honeypot: people never see this field, so any value means a bot. */
  website: z.string().max(200).default(''),
});
/** A short "call me back" request. Stored as an enquiry of type 'callback'. */
export const CALLBACK_INTERESTS = ['JEE (Main and Advanced)', 'NEET', 'Foundation (Class 6 to 10)', 'USAT scholarship test', 'Not sure yet'] as const;
export const CALLBACK_TIMES = ['Morning, 9 am to 12 pm', 'Afternoon, 12 pm to 4 pm', 'Evening, 4 pm to 8 pm'] as const;
export const callbackSchema = z.object({
  studentName: text('the student’s name', 80, 2),
  mobile,
  interestedCourse: z.enum(CALLBACK_INTERESTS, { error: 'Choose a course or exam' }),
  preferredTime: z.union([z.enum(CALLBACK_TIMES), z.literal('')]).default(''),
  website: z.string().max(200).default(''),
});

/* ---------- Forms filled on the website ---------- */

/**
 * Any form on the website can send its answers to POST /forms/:form and they appear in the admin "Forms filled" page.
 * `:form` is a short web-style name such as "contact-us". `fields` maps each question, as the visitor saw it, to the answer.
 */
export const FORM_KEY = /^[a-z0-9]+(?:-[a-z0-9]+){0,5}$/;
export const FORM_LIMITS = { fields: 30, label: 60, value: 2000 } as const;
export const websiteFormSchema = z.object({
  title: text('the form name', 80, 2),
  /** The page the form was filled on, such as /contact. */
  page: z.string().trim().max(200).regex(/^(\/[^\s]*)?$/, 'Give the page as a path such as /contact').default(''),
  fields: z.record(
    z.string().trim().min(1, 'Every question needs a label').max(FORM_LIMITS.label, `Keep labels under ${FORM_LIMITS.label} characters`),
    z.union([z.string(), z.number(), z.boolean()]).transform((v) => String(v).trim()).pipe(z.string().max(FORM_LIMITS.value, `Keep answers under ${FORM_LIMITS.value} characters`)),
  ).refine((f) => Object.keys(f).length >= 1, 'The form is empty')
    .refine((f) => Object.keys(f).length <= FORM_LIMITS.fields, `A form can have at most ${FORM_LIMITS.fields} questions`)
    .refine((f) => Object.values(f).some(Boolean), 'Fill in at least one answer'),
  website: z.string().max(200).default(''),
});
export interface FormField { label: string; value: string }
export interface FormSubmission extends Doc {
  form: string;
  title: string;
  page: string;
  fields: FormField[];
  /** Picked out of the answers, for searching and quick contact. */
  name: string; mobile: string; email: string;
  isRead: boolean;
  /** Set when the same answers are also an enquiry, so they can be followed up on the Enquiries page. */
  enquiry: string | null;
}
export interface FormSummary { form: string; title: string; total: number; unread: number; last: string }
export const formReadSchema = z.object({ isRead: z.boolean() });

/* ---------- Study material ---------- */

export const STUDY_CATEGORIES = [
  { slug: 'jee-main', name: 'JEE Main' },
  { slug: 'jee-advanced', name: 'JEE Advanced' },
  { slug: 'neet', name: 'NEET' },
  { slug: 'ncert-solutions', name: 'NCERT Solutions' },
  { slug: 'cbse', name: 'CBSE' },
  { slug: 'icse', name: 'ICSE' },
  { slug: 'olympiad', name: 'Olympiad' },
] as const;
export const studyMaterialSchema = z.object({
  title: text('a title', 140),
  category: z.enum(STUDY_CATEGORIES.map((c) => c.slug) as [string, ...string[]], { error: 'Choose a category' }),
  subject: optionalText(60),
  classLevel: optionalText(40),
  description: optionalText(300),
  course: z.string().trim().max(40).optional().default(''),
  batch: z.string().trim().max(40).optional().default(''),
  chapter: optionalText(140).optional(),
  fileType: z.enum(['pdf', 'worksheet', 'assignment', 'practice', 'image', 'document']).optional().default('pdf'),
  order: z.coerce.number().int().min(0).max(9999).default(0),
  isPublished: z.boolean().default(true),
});
export type StudyMaterial = z.output<typeof studyMaterialSchema> & Doc & { file: { name: string; size: number; updatedAt: string } | null };

/* ---------- Live and recorded classes ---------- */

export const LESSON_KINDS = ['recorded', 'live', 'test'] as const;
/** One multiple-choice question of a test: four options, one of them right. */
export const questionSchema = z.object({
  text: text('the question', 3000),
  type: z.enum(['mcq', 'multiple', 'numerical']).optional().default('mcq'),
  options: z.array(z.string().trim().min(1).max(600)).min(0).max(6).default([]),
  answer: z.coerce.number({ error: 'Choose the right option' }).int().min(0).max(5).default(0),
  correctAnswers: z.array(z.coerce.number().int().min(0).max(5)).max(6).optional().default([]),
  numericalAnswer: optionalText(60).optional(),
  marks: z.coerce.number().min(0).max(100).optional(),
  negativeMarks: z.coerce.number().min(0).max(100).optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  imageUrl: link.optional(),
  explanation: optionalText(3000),
});
const mediaOrHttps = (v: string) => !v || /^https:\/\/\S+$/.test(v) || /^\/api\/v1\/media\/\S+$/.test(v);
export const lessonSchema = z.object({
  course: objectId('a course'),
  batch: z.string().trim().max(40).optional().default(''),
  kind: z.enum(LESSON_KINDS, { error: 'Choose recorded, live or test' }),
  title: text('a title', 140),
  subject: optionalText(60),
  chapter: optionalText(140),
  topic: optionalText(140).optional(),
  teacher: optionalText(80),
  teacherId: z.string().trim().max(40).optional().default(''),
  description: optionalText(2000).optional(),
  /** India time, as typed in the admin form (2027-04-05T16:00), or a full ISO date. */
  startsAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'Enter a date and time').or(z.literal('')).default(''),
  endAt: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/, 'Enter an end date and time').or(z.literal('')).optional().default(''),
  durationMinutes: z.coerce.number({ error: 'Enter minutes' }).int().min(0).max(600).default(60),
  videoUrl: z.string().trim().max(500).refine(mediaOrHttps, 'Use a valid https:// or media link').default(''),
  /** For a live class: the recording, shown once the class is over. */
  recordingUrl: z.string().trim().max(500).refine(mediaOrHttps, 'Use a valid https:// or media link').default(''),
  thumbnailUrl: link.optional(),
  provider: z.enum(['youtube', 'vimeo', 'drive', 'zoom', 'meet', 'aws_ivs', 'agora', 'local_video', 'custom']).optional().default('youtube'),
  status: z.enum(['scheduled', 'live', 'completed', 'cancelled']).optional().default('scheduled'),
  chatEnabled: z.boolean().optional().default(true),
  slowModeSeconds: z.coerce.number().int().min(0).max(120).optional().default(0),
  testType: z.enum(['mock', 'chapter', 'subject', 'practice', 'full_length', 'pyq']).optional().default('chapter'),
  passingMarks: z.coerce.number().int().min(0).max(10000).optional().default(0),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional().default('medium'),
  instructions: optionalText(3000).optional(),
  resultPublished: z.boolean().optional().default(true),
  attachments: z.array(z.object({ name: text('a file name', 140), url: z.string().trim().min(1).max(500), kind: optionalText(40) })).max(20).optional().default([]),
  isFree: z.boolean().default(false),
  isDemo: z.boolean().default(false),
  order,
  isPublished: z.boolean().default(true),
  /** For a test. */
  questions: z.array(questionSchema).max(200).default([]),
  marksCorrect: z.coerce.number().int().min(1).max(20).default(4),
  marksWrong: z.coerce.number().int().min(0).max(20).default(1),
}).refine((l) => l.kind === 'recorded' || Boolean(l.startsAt) || (l.kind === 'live' && l.status === 'live'), { path: ['startsAt'], message: 'Live classes and tests need a date and time' })
  .refine((l) => l.kind !== 'test' || l.questions.length > 0, { path: ['questions'], message: 'Add at least one question' })
  .refine((l) => l.kind !== 'test' || l.durationMinutes > 0, { path: ['durationMinutes'], message: 'Give the test a time limit' });
export type Question = z.output<typeof questionSchema>;
export type LessonKind = (typeof LESSON_KINDS)[number];
export interface Lesson extends Doc {
  course: string; kind: LessonKind; title: string; subject: string; chapter: string; topic?: string; teacher: string; description?: string;
  startsAt: string | null; durationMinutes: number; status?: 'scheduled' | 'live' | 'completed' | 'cancelled'; provider?: string;
  isFree: boolean; isDemo: boolean; isPublished?: boolean; order: number; hasVideo: boolean; hasRecording: boolean;
  questionCount: number; marksCorrect: number; marksWrong: number;
  /** The signed-in student's progress on a lecture or class. */
  myProgress: { completed: boolean; attended: boolean; positionSeconds?: number } | null;
  /** The signed-in student's attempt at a test. */
  myAttempt: { submitted: boolean; score: number; total: number } | null;
}

export function extractYouTubeVideoId(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (!['https:', 'http:'].includes(u.protocol)) return null;
    const host = u.hostname.replace(/^(www|m)\./, '').toLowerCase();
    if (host === 'youtu.be') {
      return u.pathname.match(/^\/([\w-]{11})/)?.[1] ?? null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const byQuery = u.searchParams.get('v');
      if (byQuery && /^[\w-]{11}$/.test(byQuery)) return byQuery;
      return u.pathname.match(/^\/(?:embed|live|shorts)\/([\w-]{11})/)?.[1] ?? null;
    }
    return null;
  } catch {
    return null;
  }
}
export interface DashCourseRef { id: string; title: string; slug: string; category: { name: string; slug: string } | null }
export interface DashTest {
  id: string; title: string; subject: string; chapter: string; course: DashCourseRef | null; date: string; score: number; total: number; percent: number; rank: number; of: number;
  correct: number; wrong: number; skipped: number; questions: number; average: number; topper: number; percentile: number; minutes: number; limit: number;
}
export type BadgeTier = 'bronze' | 'silver' | 'gold' | 'platinum';
export interface DashBadge { id: string; title: string; description: string; earned: boolean; value: number; target: number; tier: BadgeTier; group: 'Learning' | 'Tests' | 'Consistency' }
export interface DashLeader { rank: number; name: string; className: string; points: number; tests: number; isYou: boolean }
export interface DashUpcoming { id: string; kind: 'live' | 'test'; title: string; startsAt: string; durationMinutes: number; course: DashCourseRef }
export interface DashScheduleItem {
  id: string; kind: 'live' | 'test'; title: string; subject: string; teacher: string; startsAt: string; durationMinutes: number; course: DashCourseRef; isFree: boolean;
  /** Live: upcoming, live or ended. Test: upcoming or open. */
  state: 'upcoming' | 'live' | 'ended' | 'open';
  attended: boolean; hasRecording: boolean; score: number | null; total: number | null;
}
export interface StudentDashboard {
  profile: { name: string; rollNumber: string; email: string; mobile: string; currentClass: string; joinedAt: string };
  rank: { overall: { rank: number; of: number } | null; class: { rank: number; of: number; name: string } | null; points: number; topPercent: number | null };
  level: { xp: number; name: string; next: string | null; from: number; to: number | null };
  tests: {
    taken: number; average: number | null; best: number | null; percentile: number | null; recent: DashTest[];
    subjects: { subject: string; correct: number; attempted: number; accuracy: number }[];
    chapters: { subject: string; chapter: string; correct: number; attempted: number; accuracy: number }[];
    improvement: { recent: number; previous: number; change: number } | null;
    pending: { id: string; title: string; subject: string; startsAt: string; durationMinutes: number; questions: number; course: DashCourseRef }[];
  };
  lectures: { total: number; played: number; completed: number; remaining: number; continue: { id: string; title: string; subject: string; course: DashCourseRef } | null };
  courses: { total: number; completed: number; pending: number; percent: number | null; list: { course: DashCourseRef; total: number; done: number; percent: number; nextLive: string | null }[] };
  attendance: { held: number; attended: number; percent: number | null; classes: { id: string; title: string; startsAt: string; attended: boolean; hasRecording: boolean; course: DashCourseRef }[] };
  activity: { streak: number; best: number; activeToday: boolean; weeks: { start: string; lectures: number; tests: number; classes: number }[]; days: { date: string; count: number }[] };
  goal: { target: number; done: number };
  badges: DashBadge[];
  trophies: { gold: number; silver: number; bronze: number };
  leaderboard: DashLeader[];
  classLeaderboard: DashLeader[];
  weekLeaderboard: DashLeader[];
  weekChampions: DashLeader[];
  upcoming: DashUpcoming[];
  schedule: DashScheduleItem[];
}
export const weeklyGoalSchema = z.object({ goal: z.coerce.number().int().min(1, 'At least 1').max(50, 'At most 50') });
export interface TestResultRow { rank: number; name: string; rollNumber: string; className: string; email: string; score: number; total: number; percent: number; correct: number; wrong: number; skipped: number; minutes: number; submittedAt: string }
/** The admin dashboard. Every figure is counted from the database; nothing is estimated. */
export interface AdminStudentRef { id: string; name: string; rollNumber: string; className: string }
export interface AdminOverview {
  kpis: {
    students: number; newStudents30d: number; enrolled: number; active7d: number;
    newEnquiries: number; enquiries30d: number; enrolledFromEnquiries30d: number;
    tests30d: number; avgScore30d: number | null; attendance30d: number | null; lectures7d: number;
    courses: number; faculty: number; posts: number;
  };
  /** 30 days, oldest first, India time. */
  daily: { date: string; activeStudents: number; enquiries: number; signups: number }[];
  today: { id: string; kind: 'live' | 'test'; title: string; course: string; startsAt: string; durationMinutes: number; teacher: string; state: 'upcoming' | 'live' | 'ended' | 'open'; count: number; enrolled: number }[];
  recentTests: { id: string; title: string; course: string; startsAt: string; takers: number; enrolled: number; average: number | null; topper: (AdminStudentRef & { score: number; total: number }) | null }[];
  topStudents: (AdminStudentRef & { points: number; tests: number; average: number })[];
  attention: (AdminStudentRef & { reason: 'inactive' | 'low-score' | 'absent'; lastActive: string | null; average: number | null; attendance: number | null })[];
  courses: { id: string; title: string; slug: string; enrolled: number; held30d: number; attendance: number | null; avgScore: number | null; upcoming: number }[];
  enquiries: { byStatus: { label: string; count: number }[]; byCourse: { label: string; count: number }[]; recent: Enquiry[] };
}

export interface TestResultsReport { test: { id: string; title: string; course: string; startsAt: string | null; questions: number; total: number }; average: number | null; rows: TestResultRow[]; inProgress: number }

export interface TestResult {
  title: string; score: number; total: number; correct: number; wrong: number; skipped: number; marksCorrect: number; marksWrong: number; submittedAt: string;
  pendingPublication?: boolean;
  questions: {
    text: string; type?: 'mcq' | 'multiple' | 'numerical'; options: string[];
    answer: number; correctAnswers?: number[]; numericalAnswer?: string; imageUrl?: string;
    explanation: string; yours: number | number[] | string | null;
  }[];
}
export type TestAnswerValue = number | number[] | string | null;
/** Starting a test gives the paper (without answers) and the time left, or the result if it was already submitted. */
export type TestSession =
  | { status: 'open'; title: string; durationMinutes: number; marksCorrect: number; marksWrong: number; secondsLeft: number; questions: { text: string; options: string[]; type?: 'mcq' | 'multiple' | 'numerical'; imageUrl?: string }[]; answers: TestAnswerValue[] }
  | { status: 'submitted'; result: TestResult };
export interface CourseLessons { enrolled: boolean; loggedIn: boolean; lessons: Lesson[] }
export interface LessonPlayback { title: string; type: 'iframe' | 'video' | 'link'; src: string; positionSeconds?: number }

export const enquiryUpdateSchema = z.object({
  status: z.enum(ENQUIRY_STATUSES),
  notes: z.string().trim().max(2000),
});

export { optionalMobile as optionalMobileSchema };

/* ---------- Response types ---------- */

interface Doc { id: string; createdAt: string; updatedAt: string }
export type Category = z.output<typeof categorySchema> & Doc;
export type Course<C = string> = Omit<z.output<typeof courseSchema>, 'category'> & Doc & { category: C; brochure: { name: string; size: number; updatedAt: string } | null };
export type CourseWithCategory = Course<Pick<Category, 'id' | 'name' | 'slug'>>;
export type Faculty = z.output<typeof facultySchema> & Doc;
export type Testimonial = z.output<typeof testimonialSchema> & Doc;
export type Achievement = z.output<typeof achievementSchema> & Doc;
export type Faq = z.output<typeof faqSchema> & Doc;
export type BlogCategory = z.output<typeof blogCategorySchema> & Doc & { postCount?: number };
export interface BlogTocItem { id: string; text: string; level: number }
export type Blog = Omit<z.output<typeof blogSchema>, 'category'> & Doc & {
  category: Pick<BlogCategory, 'id' | 'name' | 'slug'> | string | null;
  status: BlogStatus;
  publishedAt: string | null;
  scheduledFor: string | null;
  archivedAt?: string | null;
  deletedAt?: string | null;
  redirectSlugs?: string[];
  readingTimeMinutes?: number;
  version?: number;
  renderedHtml?: string;
  toc?: BlogTocItem[];
};
export interface BlogDetailResponse {
  post: Blog;
  renderedHtml: string;
  toc: BlogTocItem[];
  related: Blog[];
  previous: Pick<Blog, 'id' | 'title' | 'slug'> | null;
  next: Pick<Blog, 'id' | 'title' | 'slug'> | null;
  redirectedFrom?: string;
}
export interface BlogSummaryStats {
  total: number;
  published: number;
  draft: number;
  scheduled: number;
  archived: number;
  deleted: number;
}
export interface BlogMediaItem {
  assetId: string;
  url: string;
  originalName: string;
  mimeType: string;
  size: number;
  createdAt: string;
}
export type SiteContent = z.output<typeof siteContentSchema>;
export type Enquiry = Omit<z.output<typeof enquirySchema>, 'website'> & Doc & z.output<typeof enquiryUpdateSchema>;
export interface User extends Doc {
  name: string; email: string; mobile: string; role: Role; currentClass: string; isActive: boolean; lastLoginAt: string | null; courses: string[]; rollNumber?: string;
  permissions?: Permission[]; effectivePermissions?: Permission[]; batches?: string[]; assignedCourses?: string[];
  qualification?: string; experience?: string; specialization?: string; subjects?: string[]; archivedAt?: string | null;
}

export interface PageMeta { page: number; limit: number; total: number; totalPages: number }
export interface ApiSuccess<T> { success: true; message: string; data: T; meta?: PageMeta }
export interface ApiFailure { success: false; error: { code: string; message: string; details?: { field: string; message: string }[] } }

/* ---------- Extended Admin & LMS Schemas ---------- */

export const SUPPORTED_CATEGORIES = ['NEET', 'JEE', 'NEET Dropper', 'JEE Dropper'] as const;
export const COURSE_STATUSES = ['draft', 'published', 'archived'] as const;
export const COURSE_VISIBILITIES = ['public', 'private'] as const;
export const ENROLLMENT_TYPES = ['open', 'restricted'] as const;
export const ENROLLMENT_STATUSES = ['active', 'completed', 'revoked', 'expired'] as const;
export const ENROLLMENT_SOURCES = ['admin', 'payment', 'scholarship', 'migration', 'free', 'other'] as const;
export const BATCH_STATUSES = ['upcoming', 'active', 'completed', 'archived'] as const;
export const STREAM_PROVIDERS = ['youtube', 'vimeo', 'drive', 'zoom', 'meet', 'aws_ivs', 'agora', 'local_video', 'custom'] as const;
export const LIVE_STATUSES = ['scheduled', 'live', 'completed', 'cancelled'] as const;
export const TEST_TYPES = ['mock', 'chapter', 'subject', 'practice', 'full_length', 'pyq'] as const;
export const DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export const QUESTION_TYPES = ['mcq', 'multiple', 'numerical'] as const;
export const PAYMENT_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;
export const SCHOLARSHIP_APP_STATUSES = ['submitted', 'under_review', 'approved', 'rejected'] as const;
export const TICKET_STATUSES = ['open', 'in_progress', 'waiting_for_student', 'resolved', 'closed'] as const;

export const enrollmentCreateSchema = z.object({
  student: objectId('a student'),
  course: objectId('a course'),
  batch: z.string().trim().max(40).nullable().optional(),
  status: z.enum(ENROLLMENT_STATUSES).default('active'),
  source: z.enum(ENROLLMENT_SOURCES).default('admin'),
  startsAt: z.string().trim().max(40).nullable().optional(),
  expiresAt: z.string().trim().max(40).nullable().optional(),
  notes: optionalText(500),
});
export const enrollmentUpdateSchema = z.object({
  status: z.enum(ENROLLMENT_STATUSES).optional(),
  batch: z.string().trim().max(40).nullable().optional(),
  expiresAt: z.string().trim().max(40).nullable().optional(),
  notes: optionalText(500).optional(),
});
export type EnrollmentStatus = (typeof ENROLLMENT_STATUSES)[number];
export type EnrollmentSource = (typeof ENROLLMENT_SOURCES)[number];
export interface Enrollment extends Doc {
  student: Pick<User, 'id' | 'name' | 'email' | 'mobile' | 'rollNumber' | 'currentClass'> | string;
  course: Pick<CourseWithCategory, 'id' | 'title' | 'slug'> | string;
  batch?: Pick<Batch, 'id' | 'name' | 'status'> | string | null;
  status: EnrollmentStatus;
  source: EnrollmentSource;
  enrolledAt: string;
  startsAt?: string | null;
  expiresAt?: string | null;
  completedAt?: string | null;
  revokedAt?: string | null;
  notes?: string;
}

export const batchSchema = z.object({
  name: text('a batch name', 100, 2),
  course: objectId('a course'),
  academicSession: text('academic session', 40).default('2026-27'),
  startDate: z.string().trim().min(1, 'Choose a start date').max(40),
  endDate: z.string().trim().max(40).default(''),
  capacity: z.coerce.number().int().min(1).max(10000).default(100),
  teachers: z.array(objectId('a teacher')).max(30).default([]),
  students: z.array(objectId('a student')).max(10000).default([]),
  schedule: rows(z.object({ day: text('days', 40), startTime: text('start time', 20), endTime: optionalText(20), subject: optionalText(60), teacher: optionalText(80) }), 21),
  status: z.enum(BATCH_STATUSES).default('active'),
  notes: optionalText(500),
});
export type Batch = z.output<typeof batchSchema> & Doc;

export const curriculumTopicSchema = z.object({ title: text('a topic title', 140), lessonIds: z.array(objectId('a lecture')).max(100).default([]), notes: optionalText(400) });
export const curriculumChapterSchema = z.object({ title: text('a chapter title', 140), topics: z.array(curriculumTopicSchema).max(60).default([]) });
export const curriculumSubjectSchema = z.object({ subject: text('a subject name', 80), teacher: z.string().trim().max(80).default(''), chapters: z.array(curriculumChapterSchema).max(60).default([]) });

export const questionBankSchema = z.object({
  subject: text('a subject', 80),
  chapter: optionalText(140),
  topic: optionalText(140),
  type: z.enum(QUESTION_TYPES).default('mcq'),
  difficulty: z.enum(DIFFICULTIES).default('medium'),
  text: text('the question', 4000),
  imageUrl: link,
  options: z.array(z.string().trim().min(1).max(600)).max(6).default([]),
  answer: z.coerce.number().int().min(0).max(5).default(0),
  correctAnswers: z.array(z.coerce.number().int().min(0).max(5)).max(6).default([]),
  numericalAnswer: z.string().trim().max(60).default(''),
  marks: z.coerce.number().min(0).max(100).default(4),
  negativeMarks: z.coerce.number().min(0).max(100).default(1),
  explanation: optionalText(4000),
  tags: textList,
});
export type QuestionBankItem = z.output<typeof questionBankSchema> & Doc;

export const scholarshipSchema = z.object({
  title: text('a title', 160),
  slug,
  tagline: text('a tagline', 240),
  description: text('a description', 5000),
  eligibility: text('eligibility criteria', 500),
  maxBenefit: optionalText(120),
  deadline: z.string().trim().max(40).default(''),
  bannerImage: link,
  isPublished: z.boolean().default(true),
  isOpen: z.boolean().default(true),
});
export type Scholarship = z.output<typeof scholarshipSchema> & Doc;

export const scholarshipAppReviewSchema = z.object({
  status: z.enum(SCHOLARSHIP_APP_STATUSES),
  remarks: optionalText(1000),
  notifyApplicant: z.boolean().optional().default(true),
});

export const paymentCreateSchema = z.object({
  student: objectId('a student'),
  course: objectId('a course'),
  batch: z.string().trim().max(40).default(''),
  amount: z.coerce.number().int().min(0).max(10_000_000),
  status: z.enum(PAYMENT_STATUSES).default('paid'),
  provider: z.enum(['manual', 'razorpay', 'cash', 'bank_transfer', 'upi']).default('manual'),
  referenceId: optionalText(120),
  notes: optionalText(500),
});
export const paymentRefundSchema = z.object({ reason: text('refund reason', 500), amount: z.coerce.number().int().min(1).max(10_000_000).optional() });

export const notificationSchema = z.object({
  title: text('a title', 140),
  message: text('a message', 2000),
  type: z.enum(['course', 'live_class', 'test', 'result', 'enrollment', 'payment', 'scholarship', 'announcement']).default('announcement'),
  audience: z.enum(['all_students', 'course', 'batch', 'user']).default('all_students'),
  course: z.string().trim().max(40).default(''),
  batch: z.string().trim().max(40).default(''),
  user: z.string().trim().max(40).default(''),
  channels: z.array(z.enum(['in_app', 'email', 'sms'])).min(1).default(['in_app']),
  scheduledFor: z.string().trim().max(40).default(''),
  actionUrl: z.string().trim().max(300).default(''),
});

export const supportTicketCreateSchema = z.object({
  subject: text('a subject', 160, 3),
  category: z.enum(['academic', 'technical', 'billing', 'batch', 'general']).default('general'),
  priority: z.enum(['low', 'medium', 'high']).default('medium'),
  message: text('your message', 3000, 3),
});
export const supportTicketUpdateSchema = z.object({
  status: z.enum(TICKET_STATUSES).optional(),
  assignedTo: z.string().trim().max(40).nullable().optional(),
  priority: z.enum(['low', 'medium', 'high']).optional(),
  internalNote: optionalText(2000),
  reply: optionalText(3000),
});

export const systemSettingsSchema = z.object({
  platformName: text('platform name', 80).default('Udvexa'),
  supportEmail: email.default('info@udvexa.com'),
  supportPhone: optionalText(30),
  academicSession: text('academic session', 40).default('2026-27'),
  maintenanceMode: z.boolean().default(false),
  maintenanceMessage: optionalText(300),
  maxLoginAttempts: z.coerce.number().int().min(3).max(20).default(5),
  lockoutMinutes: z.coerce.number().int().min(1).max(1440).default(15),
  sessionTimeoutMinutes: z.coerce.number().int().min(5).max(1440).default(15),
  defaultStreamProvider: z.enum(STREAM_PROVIDERS).default('youtube'),
  notifyOnEnrollment: z.boolean().default(true),
  notifyOnResultPublish: z.boolean().default(true),
});
export type SystemSettings = z.output<typeof systemSettingsSchema>;
