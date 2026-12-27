import { Router } from 'express';
import { systemSettingsSchema } from '../../shared';
import { env } from '../../config/env';
import { requirePermission } from '../../middleware/auth';
import { validate } from '../../middleware/validate';
import { getProviderStatuses } from '../../services/streaming';
import { ok } from '../../utils/http';
import { recordAudit } from '../audit/audit.service';
import { SiteContent } from './site.model';

const DEFAULT_SETTINGS = systemSettingsSchema.parse({});

export const adminSettingsRoutes = Router();

adminSettingsRoutes.get('/', requirePermission('settings.view'), async (_req, res) => {
  const doc = await SiteContent.findOne({ key: 'system_settings' });
  const settings = { ...DEFAULT_SETTINGS, ...(doc?.content ?? {}) };
  // Never return secrets or raw env keys; only expose safe integration readiness booleans.
  ok(res, {
    settings,
    integrations: {
      emailConfigured: Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS),
      cloudinaryConfigured: Boolean(env.CLOUDINARY_CLOUD_NAME && env.CLOUDINARY_API_KEY && env.CLOUDINARY_API_SECRET),
      smsConfigured: Boolean(process.env.SMS_API_KEY),
      paymentGatewayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_WEBHOOK_SECRET),
      streamingProviders: getProviderStatuses(),
    },
  });
});

adminSettingsRoutes.put('/', requirePermission('settings.manage'), validate(systemSettingsSchema), async (req, res) => {
  await SiteContent.updateOne({ key: 'system_settings' }, { content: req.body }, { upsert: true });
  await recordAudit({
    req, action: 'settings.update', resourceType: 'settings',
    summary: 'Updated platform system settings',
  });
  ok(res, req.body, 'System settings saved.');
});
