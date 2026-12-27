import type { z } from 'zod';
import {
  type Enquiry, type User, type adminLoginSchema, type changePasswordSchema,
  type enquirySchema, type loginSchema, type registerSchema, type resetPasswordSchema,
  type updateProfileSchema,
} from '@/shared';
import { get, send } from '@/api/client';

export interface Session { user: User; accessToken: string }

export const authService = {
  register: (b: z.input<typeof registerSchema>) => send<Session>('post', '/student/auth/register', b),
  login: (b: z.input<typeof loginSchema>) => send<Session>('post', '/student/auth/login', b),
  adminLogin: (b: z.input<typeof adminLoginSchema>) => send<Session>('post', '/admin/auth/login', b),
  logout: () => send('post', '/auth/logout'),
  forgotPassword: (email: string) => send('post', '/student/auth/forgot-password', { email }),
  adminForgotPassword: (email: string) => send('post', '/admin/auth/forgot-password', { email }),
  resetPassword: (b: z.input<typeof resetPasswordSchema>) => send('post', '/student/auth/reset-password', b),
  adminResetPassword: (b: z.input<typeof resetPasswordSchema>) => send('post', '/admin/auth/reset-password', b),
  me: () => get<User>('/auth/me'),
  updateProfile: (b: z.input<typeof updateProfileSchema>) => send<User>('patch', '/auth/me', b),
  changePassword: (b: z.input<typeof changePasswordSchema>) => send<Session>('post', '/auth/change-password', b),
  myEnquiries: () => get<Enquiry[]>('/auth/me/enquiries'),
};

export const enquiryService = {
  create: (b: z.input<typeof enquirySchema>) => send<Enquiry>('post', '/enquiries', b),
};
