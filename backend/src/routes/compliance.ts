import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/audit-logs', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const action = String(req.query.action || '').trim();
    const entityType = String(req.query.entityType || '').trim();
    const logs = await prisma.auditLog.findMany({
      where: {
        organizationId: req.user!.organizationId,
        ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
        ...(entityType ? { entityType: { equals: entityType, mode: 'insensitive' } } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
    return res.json({ logs });
  } catch (err) {
    return next(err);
  }
});

router.get('/violations', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const violations = await prisma.complianceViolation.findMany({
      where: { policy: { organizationId: req.user!.organizationId } },
      include: {
        policy: true,
        user: { select: { fullName: true, email: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return res.json({ violations });
  } catch (err) {
    return next(err);
  }
});

router.patch('/violations/:id/resolve', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const updated = await prisma.complianceViolation.update({
      where: { id: String(req.params.id) },
      data: { resolved: true },
    });
    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COMPLIANCE_VIOLATION_RESOLVED',
      entityType: 'ComplianceViolation',
      entityId: updated.id,
    });
    return res.json({ violation: updated });
  } catch (err) {
    return next(err);
  }
});

router.get('/policies', async (req: AuthenticatedRequest, res, next) => {
  try {
    const policies = await prisma.compliancePolicy.findMany({
      where: { organizationId: req.user!.organizationId },
      orderBy: { code: 'asc' },
    });
    return res.json({ policies });
  } catch (err) {
    return next(err);
  }
});

router.patch('/policies/:id', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        isEnabled: z.boolean().optional(),
        config: z.record(z.unknown()).optional(),
      })
      .parse(req.body);

    const updated = await prisma.compliancePolicy.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
        ...(body.config ? { config: body.config as Prisma.InputJsonValue } : {}),
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COMPLIANCE_POLICY_UPDATED',
      entityType: 'CompliancePolicy',
      entityId: updated.id,
      metadata: body,
    });

    return res.json({ policy: updated });
  } catch (err) {
    return next(err);
  }
});

export default router;
