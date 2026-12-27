import type { Request } from 'express';
import { Router } from 'express';
import { requirePermission } from '../../middleware/auth.js';
import { ok } from '../../utils/http.js';
import { escapeRegex, queryString } from '../../utils/text.js';
import { AuditLog } from './audit.model.js';

export interface AuditInput {
  req?: Request;
  actor?: { _id?: unknown; id?: string; name?: string; email?: string; role?: string } | null;
  action: string;
  resourceType: string;
  resourceId?: string;
  summary: string;
  metadata?: Record<string, unknown>;
}

export async function recordAudit(input: AuditInput) {
  try {
    const actor = input.actor ?? input.req?.user ?? null;
    const ip = input.req ? (input.req.ip || input.req.socket?.remoteAddress || '') : '';
    const userAgent = input.req ? String(input.req.get('user-agent') ?? '').slice(0, 240) : '';
    await AuditLog.create({
      actor: (actor?._id as any) ?? null,
      actorName: actor?.name ?? 'System',
      actorEmail: actor?.email ?? '',
      actorRole: actor?.role ?? '',
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? '',
      summary: input.summary,
      metadata: input.metadata ?? {},
      ip,
      userAgent,
    });
  } catch (err) {
    console.error('Audit log error:', err);
  }
}

export const auditRoutes = Router();

auditRoutes.get('/', requirePermission('audit.view'), async (req, res) => {
  const page = Math.max(1, Number.parseInt(queryString(req.query.page), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(queryString(req.query.limit), 10) || 25));
  const where: Record<string, unknown> = {};
  const action = queryString(req.query.action);
  const resourceType = queryString(req.query.resourceType);
  const actor = queryString(req.query.actor);
  const q = queryString(req.query.q);
  if (action) where.action = action;
  if (resourceType) where.resourceType = resourceType;
  if (actor) where.actor = actor;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    where.$or = [{ summary: rx }, { actorName: rx }, { actorEmail: rx }, { action: rx }, { resourceType: rx }];
  }
  const [items, total] = await Promise.all([
    AuditLog.find(where).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    AuditLog.countDocuments(where),
  ]);
  ok(res, items, 'OK', { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
});
