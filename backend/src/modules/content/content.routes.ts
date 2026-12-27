import { Router } from 'express';
import { achievementSchema, facultySchema, faqSchema, testimonialSchema } from '../../shared/index.js';
import { adminCrud, listResource, type Resource } from '../../utils/crud.js';
import { Achievement, FAQ, Faculty, Testimonial } from './content.models.js';

const resources: Record<string, Resource> = {
  faculty: { name: 'Faculty profile', model: Faculty, schema: facultySchema, search: ['name', 'subject'], filters: ['isPublished', 'isDemo'] },
  testimonials: { name: 'Testimonial', model: Testimonial, schema: testimonialSchema, search: ['name', 'detail', 'quote'], filters: ['isPublished', 'isDemo'] },
  achievements: { name: 'Result', model: Achievement, schema: achievementSchema, search: ['studentName', 'exam', 'result'], filters: ['isPublished', 'isDemo'] },
  faqs: { name: 'FAQ', model: FAQ, schema: faqSchema, search: ['question', 'answer'], filters: ['group', 'isPublished'] },
};

/** Public: published items only. */
export const contentRoutes = Router();
for (const [path, resource] of Object.entries(resources)) {
  contentRoutes.get(`/${path}`, (req, res) => listResource(resource, req, res, { isPublished: true }));
}

export const adminContent: Record<string, Router> = Object.fromEntries(
  Object.entries(resources).map(([path, resource]) => [path, adminCrud(resource)]),
);
