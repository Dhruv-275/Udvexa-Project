import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../src/app';
import { connectDatabase } from '../src/config/db';
import { publishDueScheduledBlogs } from '../src/modules/blogs/blog.service';

const app = createApp();
let lastBlogSweepAt = 0;

/**
 * Vercel Serverless Function entrypoint.
 * Reuses cached Mongoose connections across warm invocations and never runs automatic seed scripts or background intervals.
 */
export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await connectDatabase();

  const now = Date.now();
  if (now - lastBlogSweepAt > 60_000) {
    lastBlogSweepAt = now;
    publishDueScheduledBlogs().catch((err) => console.error('Scheduled blog sweep error:', err));
  }

  return app(req as any, res as any);
}
