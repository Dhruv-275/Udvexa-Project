import express from 'express';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { connectDatabase } from './config/db.js';
import { openapi } from './docs/openapi.js';
import { errorHandler, notFoundHandler } from './middleware/error.js';
import { apiLimiter } from './middleware/rateLimit.js';
import { buildBlogSitemapXml, publishDueScheduledBlogs } from './modules/blogs/blog.service.js';
import { v1 } from './routes/v1.js';

let lastVercelBlogSweepAt = 0;

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY);
  app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));
  app.use(cors({
    origin: env.WEB_ORIGINS,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Client'],
  }));
  app.use(compression());
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  if (process.env.VERCEL) {
    app.use(async (_req, _res, next) => {
      try {
        await connectDatabase();
        const now = Date.now();
        if (now - lastVercelBlogSweepAt > 60_000) {
          lastVercelBlogSweepAt = now;
          publishDueScheduledBlogs().catch((err) => console.error('Scheduled blog sweep error:', err));
        }
        next();
      } catch (err) {
        next(err);
      }
    });
  }

  app.get('/sitemap.xml', async (_req, res) => {
    const xml = await buildBlogSitemapXml();
    res.set({ 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=300' });
    res.send(xml);
  });
  app.get('/api/openapi.json', (_req, res) => { res.json(openapi); });
  app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapi as any, { customSiteTitle: 'Udvexa API' }));
  app.use('/api/v1', apiLimiter, v1);

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

const app = createApp();
export default app;
