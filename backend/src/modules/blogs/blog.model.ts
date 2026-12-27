import { Schema, model, type Model } from 'mongoose';
import { BLOG_STATUSES } from '../../shared/index.js';
import { baseOptions } from '../../utils/model.js';

const blogCategorySchema = new Schema({
  name: { type: String, required: true, trim: true, unique: true },
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
  description: { type: String, default: '' },
  order: { type: Number, default: 0 },
}, baseOptions);
blogCategorySchema.index({ order: 1, name: 1 });

export const BlogCategory = model('BlogCategory', blogCategorySchema) as unknown as Model<any>;

const blogSchema = new Schema({
  title: { type: String, required: true, trim: true },
  slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
  redirectSlugs: { type: [String], default: [], index: true },
  excerpt: { type: String, default: '' },
  body: { type: String, default: '' },
  contentFormat: { type: String, enum: ['html', 'markdown'], default: 'html' },
  author: { type: String, default: 'Udvexa Team' },
  authorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  category: { type: Schema.Types.ObjectId, ref: 'BlogCategory', default: null, index: true },
  tags: { type: [String], default: [], index: true },
  image: { type: String, default: '' },
  imageAlt: { type: String, default: '' },
  imageCaption: { type: String, default: '' },
  status: { type: String, enum: BLOG_STATUSES, default: 'draft', index: true },
  isPublished: { type: Boolean, default: false, index: true },
  isFeatured: { type: Boolean, default: false, index: true },
  publishedAt: { type: Date, default: null, index: true },
  scheduledFor: { type: Date, default: null, index: true },
  archivedAt: { type: Date, default: null },
  deletedAt: { type: Date, default: null, index: true },
  metaTitle: { type: String, default: '' },
  metaDescription: { type: String, default: '' },
  canonicalUrl: { type: String, default: '' },
  ogTitle: { type: String, default: '' },
  ogDescription: { type: String, default: '' },
  ogImage: { type: String, default: '' },
  noIndex: { type: Boolean, default: false },
  readingTimeMinutes: { type: Number, default: 1 },
  version: { type: Number, default: 1 },
}, baseOptions);

blogSchema.index({ status: 1, deletedAt: 1, publishedAt: -1 });
blogSchema.index({ isPublished: 1, publishedAt: -1 });
blogSchema.index({ title: 'text', excerpt: 'text', body: 'text', tags: 'text', author: 'text' });

blogSchema.pre('validate', function syncLegacyStatus(this: any) {
  if (this.isNew && this.isPublished && this.status === 'draft') {
    this.status = 'published';
  }
});

export const Blog = model('Blog', blogSchema) as unknown as Model<any>;

const blogMediaSchema = new Schema({
  assetId: { type: String, required: true, unique: true },
  url: { type: String, required: true },
  storageType: { type: String, enum: ['cloudinary', 'local'], required: true },
  localPath: { type: String, default: '' },
  originalName: { type: String, required: true },
  mimeType: { type: String, required: true },
  size: { type: Number, required: true },
  uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
}, baseOptions);
blogMediaSchema.index({ createdAt: -1 });

export const BlogMedia = model('BlogMedia', blogMediaSchema) as unknown as Model<any>;
