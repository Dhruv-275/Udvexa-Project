import { Course } from '../modules/catalogue/catalogue.models.js';
import { autoEnrollExistingStudentsForCourse } from '../modules/enrollments/enrollment.service.js';
import { Lesson } from '../modules/lessons/lesson.routes.js';

export const FREE_CLASS_11_SLUG = 'jee-class-11';

export const sampleClass11Lessons = (courseId: unknown, now = new Date()) => [
  {
    course: courseId,
    kind: 'live' as const,
    status: 'live' as const,
    title: 'Class 1 – Introduction',
    subject: 'Orientation',
    chapter: 'Course Roadmap',
    teacher: 'Udvexa Mentor',
    description: 'Course orientation, Class 11 study roadmap, and how to use weekly live classes and practice tests.',
    provider: 'youtube' as const,
    videoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    startsAt: new Date(now.getTime() - 10 * 60_000),
    durationMinutes: 60,
    order: 1,
    isFree: true,
    isDemo: false,
    isPublished: true,
  },
  {
    course: courseId,
    kind: 'recorded' as const,
    status: 'completed' as const,
    title: 'Class 2 – Mathematics',
    subject: 'Mathematics',
    chapter: 'Sets, relations and functions',
    teacher: 'Udvexa Maths Faculty',
    description: 'Introduction to sets, subsets, intervals, and foundational JEE Class 11 problem solving.',
    provider: 'youtube' as const,
    videoUrl: 'https://www.youtube.com/watch?v=M7lc1UVf-VE',
    startsAt: null,
    durationMinutes: 45,
    order: 2,
    isFree: false,
    isDemo: false,
    isPublished: true,
  },
  {
    course: courseId,
    kind: 'recorded' as const,
    status: 'completed' as const,
    title: 'Class 3 – Physics',
    subject: 'Physics',
    chapter: 'Units and measurements',
    teacher: 'Udvexa Physics Faculty',
    description: 'Physical quantities, SI units, dimensional analysis, and error measurement for Class 11 Physics.',
    provider: 'youtube' as const,
    videoUrl: 'https://www.youtube.com/watch?v=b1t41Q3xRM8',
    startsAt: null,
    durationMinutes: 50,
    order: 3,
    isFree: false,
    isDemo: false,
    isPublished: true,
  },
  {
    course: courseId,
    kind: 'recorded' as const,
    status: 'completed' as const,
    title: 'Class 4 – Chemistry',
    subject: 'Chemistry',
    chapter: 'Mole concept and stoichiometry',
    teacher: 'Udvexa Chemistry Faculty',
    description: 'Atomic mass, Avogadro number, mole calculations, and stoichiometry numerical examples.',
    provider: 'youtube' as const,
    videoUrl: 'https://www.youtube.com/watch?v=FSyAehMdpyI',
    startsAt: null,
    durationMinutes: 45,
    order: 4,
    isFree: false,
    isDemo: false,
    isPublished: true,
  },
  {
    course: courseId,
    kind: 'live' as const,
    status: 'live' as const,
    title: 'Class 5 – Revision',
    subject: 'Revision',
    chapter: 'Doubt Solving & Recap',
    teacher: 'Udvexa Academic Team',
    description: 'Live interactive revision and doubt clearing across Mathematics, Physics, and Chemistry.',
    provider: 'youtube' as const,
    videoUrl: 'https://www.youtube.com/watch?v=jfKfPfyJRdk',
    startsAt: new Date(now.getTime() - 5 * 60_000),
    durationMinutes: 60,
    order: 5,
    isFree: true,
    isDemo: false,
    isPublished: true,
  },
  {
    course: courseId,
    kind: 'test' as const,
    status: 'scheduled' as const,
    title: 'Class 11 Practice Test',
    subject: 'PCM Practice',
    chapter: 'Diagnostic Quiz',
    teacher: 'Udvexa Academic Team',
    description: '10-minute Class 11 practice quiz covering Mathematics, Physics, and Chemistry.',
    provider: 'custom' as const,
    videoUrl: '',
    startsAt: new Date(now.getTime() - 3_600_000),
    durationMinutes: 10,
    marksCorrect: 4,
    marksWrong: 1,
    resultPublished: true,
    order: 6,
    isFree: false,
    isDemo: false,
    isPublished: true,
    questions: [
      {
        text: 'What is the SI unit of force?',
        type: 'mcq' as const,
        options: ['Joule', 'Newton', 'Watt', 'Pascal'],
        answer: 1,
        explanation: 'Force is measured in Newton (N), equal to 1 kg·m/s².',
      },
      {
        text: 'If set A = {1, 2, 3}, how many subsets does A have?',
        type: 'mcq' as const,
        options: ['3', '6', '8', '9'],
        answer: 2,
        explanation: 'A set with n elements has 2ⁿ subsets, so 2³ = 8.',
      },
      {
        text: 'How many particles are present in 1 mole of a substance (Avogadro number)?',
        type: 'mcq' as const,
        options: ['6.022 × 10²³', '6.022 × 10²²', '3.011 × 10²³', '1.602 × 10⁻¹⁹'],
        answer: 0,
        explanation: 'One mole of any substance contains approximately 6.022 × 10²³ elementary entities.',
      },
      {
        text: 'What is the dimensional formula of velocity?',
        type: 'mcq' as const,
        options: ['[M¹ L¹ T⁻²]', '[M⁰ L¹ T⁻¹]', '[M⁰ L¹ T⁻²]', '[M¹ L² T⁻²]'],
        answer: 1,
        explanation: 'Velocity = displacement / time, which has dimension L / T = [M⁰ L¹ T⁻¹].',
      },
      {
        text: 'What is the molar mass of water (H₂O)?',
        type: 'mcq' as const,
        options: ['16 g/mol', '17 g/mol', '18 g/mol', '20 g/mol'],
        answer: 2,
        explanation: 'H₂O = (2 × 1) + 16 = 18 g/mol.',
      },
    ],
  },
];

export async function setupFreeClass11ForTesting(): Promise<void> {
  const course = await Course.findOne({ slug: FREE_CLASS_11_SLUG });
  if (!course) return;

  await Course.updateOne(
    { _id: course._id },
    {
      $set: {
        isFree: true,
        'pricing.price': 0,
        'pricing.registrationFee': 0,
        'pricing.isDemo': false,
        'pricing.note': 'Temporarily FREE for testing complete Class 11 student learning access.',
      },
    },
  );

  // Hide old empty demo placeholders so only the 5 structured classes + 1 test appear cleanly.
  await Lesson.updateMany(
    { course: course._id, isDemo: true, videoUrl: '', kind: { $ne: 'test' } },
    { $set: { isPublished: false } },
  );

  const items = sampleClass11Lessons(course._id);
  for (const item of items) {
    const exists = await Lesson.exists({ course: course._id, title: item.title });
    if (!exists) {
      await Lesson.create(item);
    }
  }

  await autoEnrollExistingStudentsForCourse(course._id);
}
