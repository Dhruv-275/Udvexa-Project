import mongoose from 'mongoose';
import { createApp } from './app.js';
import { connectDatabase } from './config/db.js';
import { env } from './config/env.js';
import { startBlogScheduler, stopBlogScheduler } from './modules/blogs/blog.service.js';
import { CourseCategory } from './modules/catalogue/catalogue.models.js';
import { syncEnquiryForms } from './modules/forms/form.service.js';
import { seedDatabase, upgradeDatabase } from './seed/seed.js';

await connectDatabase();
// A fresh development database fills itself. In production, run the seed on purpose: npm run start:seed
if (env.NODE_ENV === 'development') await ((await CourseCategory.exists({})) ? upgradeDatabase() : seedDatabase());
// Enquiries made before the "Forms filled" page existed are copied into it once.
await syncEnquiryForms().catch((error) => console.error('Could not copy old enquiries to Forms filled:', error));
startBlogScheduler();

const server = createApp().listen(env.PORT, () => {
  console.log(`API ready: http://localhost:${env.PORT}/api/v1   Docs: http://localhost:${env.PORT}/api/docs`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    stopBlogScheduler();
    server.close(async () => { await mongoose.disconnect(); process.exit(0); });
    setTimeout(() => process.exit(0), 5000).unref();
  });
}
