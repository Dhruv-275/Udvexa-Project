import type { ApiSuccess, TestAnswerValue, TestSession, Achievement, Blog, BlogCategory, Category, CourseLessons, CourseWithCategory, Enrollment, Faculty, Faq, Lesson, LessonPlayback, SiteContent, StudyMaterial, Testimonial, Usat } from '@/shared';
import { get, getPage, http, send } from '@/api/client';

const all = async <T>(url: string, params?: Record<string, unknown>) => (await getPage<T>(url, { limit: 100, ...params })).items;

export interface StudentCourseSummary {
  course: CourseWithCategory;
  nextLive: Lesson | null;
  recorded: number;
  completedCount?: number;
  totalCount?: number;
  progressPercent?: number;
}

export interface LessonChatMessage {
  id: string;
  userId: string;
  userName: string;
  userRole: string;
  message: string;
  pinned?: boolean;
  createdAt: string;
}

export interface StudentNotificationItem {
  _id: string;
  id: string;
  title: string;
  message: string;
  type: string;
  actionUrl?: string;
  read: boolean;
  createdAt: string;
}

export interface StudentTicketItem {
  _id: string;
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  messages: { senderRole: string; senderName: string; body: string; sentAt: string }[];
  createdAt: string;
  updatedAt: string;
}

export const contentService = {
  site: () => get<SiteContent>('/site'),
  usat: () => get<Usat>('/site/usat'),
  categories: () => get<Category[]>('/categories'),
  courses: () => all<CourseWithCategory>('/courses'),
  course: (slug: string) => get<CourseWithCategory>(`/courses/${slug}`),
  lessons: (slug: string) => get<CourseLessons>(`/courses/${slug}/lessons`),
  play: (slug: string, id: string) => get<LessonPlayback>(`/courses/${slug}/lessons/${id}/play`),
  saveProgress: async (slug: string, id: string, positionSeconds: number, durationSeconds?: number) => {
    await http.put(`/courses/${slug}/lessons/${id}/progress`, { positionSeconds, durationSeconds });
  },
  complete: async (slug: string, id: string) => { await http.post(`/courses/${slug}/lessons/${id}/complete`); },
  lessonChat: async (slug: string, id: string) => (await http.get<ApiSuccess<{ messages: LessonChatMessage[]; chatDisabled?: boolean }>>(`/courses/${slug}/lessons/${id}/chat`)).data.data,
  sendLessonChat: async (slug: string, id: string, message: string) => {
    await http.post(`/courses/${slug}/lessons/${id}/chat`, { message });
  },
  startTest: async (slug: string, id: string) => (await http.post<ApiSuccess<TestSession>>(`/courses/${slug}/lessons/${id}/test/start`)).data.data,
  saveAnswers: async (slug: string, id: string, answers: TestAnswerValue[]) => { await http.put(`/courses/${slug}/lessons/${id}/test/answers`, { answers }); },
  submitTest: async (slug: string, id: string, answers: TestAnswerValue[]) => (await http.post<ApiSuccess<TestSession>>(`/courses/${slug}/lessons/${id}/test/submit`, { answers })).data.data,
  myCourses: () => get<StudentCourseSummary[]>('/my/courses'),
  myEnrollments: () => get<Enrollment[]>('/my/enrollments'),
  enrollFree: (body: { courseId?: string; slug?: string }) =>
    send<{ enrolled: boolean; alreadyEnrolled?: boolean; course: { id: string; slug: string; title: string } }>('post', '/student/enrollments/free', body),
  studyMaterials: () => all<StudyMaterial>('/study-materials'),
  notifications: () => get<StudentNotificationItem[]>('/my/notifications'),
  markNotificationRead: async (id: string) => { await http.patch(`/my/notifications/${id}/read`); },
  tickets: () => get<StudentTicketItem[]>('/my/support'),
  createTicket: async (body: { subject: string; category?: string; message: string }) =>
    (await http.post<ApiSuccess<StudentTicketItem>>('/my/support', body)).data.data,
  faculty: () => all<Faculty>('/faculty'),
  testimonials: () => all<Testimonial>('/testimonials'),
  achievements: () => all<Achievement>('/achievements'),
  faqs: () => all<Faq>('/faqs'),
  blogs: (params: number | { page?: number; limit?: number; q?: string; category?: string; tag?: string; sort?: string } = 1) => {
    const query = typeof params === 'number' ? { page: params, limit: 9 } : { limit: 9, ...params };
    return getPage<Blog>('/blogs', query);
  },
  blogMeta: () => get<{ categories: BlogCategory[]; tags: { tag: string; count: number }[]; featured: Blog | null }>('/blogs/meta'),
  blog: (slug: string) => get<Blog & { related?: Blog[]; previous?: { id: string; title: string; slug: string } | null; next?: { id: string; title: string; slug: string } | null; redirectedFrom?: string }>(`/blogs/${slug}`),
  blogPreview: (token: string) => get<Blog & { preview?: boolean }>(`/blogs/preview/${token}`),
};
