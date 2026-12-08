import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const agents = await prisma.user.findMany({
      where: {
        organizationId: req.user!.organizationId,
        deletedAt: null,
        role: { key: 'FIELD_AGENT' },
      },
      include: {
        agentProfile: { include: { region: true } },
        branch: true,
        manager: { select: { id: true, fullName: true } },
        assignedCases: {
          include: {
            payments: { where: { status: 'SUCCESSFUL' } },
            promises: true,
            fieldVisits: true,
          },
        },
      },
    });

    const formatted = agents.map((a) => {
      const casesCount = a.assignedCases.length;
      const completedVisits = a.assignedCases.reduce(
        (acc, c) => acc + c.fieldVisits.filter((v) => v.status === 'CHECKED_OUT').length,
        0
      );
      const verifiedPayments = a.assignedCases.reduce((acc, c) => acc + c.payments.length, 0);
      const recoveredAmount = a.assignedCases.reduce(
        (acc, c) => acc + c.payments.reduce((s, p) => s + Number(p.amount), 0),
        0
      );
      const totalPromises = a.assignedCases.reduce((acc, c) => acc + c.promises.length, 0);
      const fulfilledPromises = a.assignedCases.reduce(
        (acc, c) => acc + c.promises.filter((p) => p.status === 'FULFILLED').length,
        0
      );
      const ptpRate = totalPromises > 0 ? Math.round((fulfilledPromises / totalPromises) * 100) : 0;

      return {
        id: a.id,
        agentCode: a.agentProfile?.agentCode || 'AGT',
        fullName: a.fullName,
        email: a.email,
        phone: a.phone,
        isActive: a.isActive,
        isAvailable: a.agentProfile?.isAvailable ?? true,
        manager: a.manager,
        branch: a.branch,
        region: a.agentProfile?.region || null,
        assignedPinCodes: a.agentProfile?.assignedPinCodes || [],
        maxCaseCapacity: a.agentProfile?.maxCaseCapacity ?? 25,
        currentWorkload: casesCount,
        completedVisits,
        verifiedPayments,
        recoveredAmount,
        ptpFulfillmentRate: ptpRate,
        interactionQuality: Number(a.agentProfile?.interactionQuality ?? 92),
        complianceIncidents: a.agentProfile?.complianceIncidents ?? 0,
      };
    });

    formatted.sort((a, b) => b.recoveredAmount - a.recoveredAmount);
    return res.json({ agents: formatted });
  } catch (err) {
    console.error('[Agents:Performance] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.post('/', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        fullName: z.string().min(2),
        email: z.string().email(),
        phone: z.string().min(10),
        password: z.string().min(8).default('RecoverIQ@2026'),
        assignedPinCodes: z.array(z.string()).min(1),
        maxCaseCapacity: z.number().int().min(5).max(100).default(25),
      })
      .parse(req.body);

    const dup = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (dup) throw new AppError('Agent email already exists', 409);

    const role = await prisma.role.findUnique({ where: { key: 'FIELD_AGENT' } });
    if (!role) throw new AppError('FIELD_AGENT role not configured', 500);

    const passwordHash = await bcrypt.hash(body.password, 10);
    const created = await prisma.user.create({
      data: {
        organizationId: req.user!.organizationId,
        roleId: role.id,
        managerId: req.user!.userId,
        email: body.email.toLowerCase(),
        passwordHash,
        fullName: body.fullName,
        phone: body.phone,
        agentProfile: {
          create: {
            agentCode: `AGT-${Date.now().toString().slice(-4)}`,
            assignedPinCodes: body.assignedPinCodes,
            maxCaseCapacity: body.maxCaseCapacity,
          },
        },
      },
      include: { agentProfile: true },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'AGENT_CREATED',
      entityType: 'User',
      entityId: created.id,
      metadata: { fullName: created.fullName, pins: body.assignedPinCodes },
    });

    return res.status(201).json({ agent: created });
  } catch (err) {
    console.error('[Agents:Performance] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.patch('/:id', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        isActive: z.boolean().optional(),
        isAvailable: z.boolean().optional(),
        assignedPinCodes: z.array(z.string()).optional(),
        maxCaseCapacity: z.number().int().optional(),
      })
      .parse(req.body);

    if (body.isActive !== undefined) {
      await prisma.user.update({ where: { id: String(req.params.id) }, data: { isActive: body.isActive } });
    }
    const profile = await prisma.agentProfile.update({
      where: { userId: String(req.params.id) },
      data: {
        ...(body.isAvailable !== undefined ? { isAvailable: body.isAvailable } : {}),
        ...(body.assignedPinCodes ? { assignedPinCodes: body.assignedPinCodes } : {}),
        ...(body.maxCaseCapacity !== undefined ? { maxCaseCapacity: body.maxCaseCapacity } : {}),
      },
    });

    return res.json({ profile });
  } catch (err) {
    console.error('[Agents:Performance] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.get('/:id/performance', async (req: AuthenticatedRequest, res, next) => {
  try {
    const agentId = req.params.id === 'me' ? req.user!.userId : String(req.params.id);
    if (req.user!.role === 'FIELD_AGENT' && agentId !== req.user!.userId) {
      throw new AppError('Agents may only view their own performance metrics', 403);
    }

    const cases = await prisma.recoveryCase.findMany({
      where: {
        assignedAgentId: agentId,
        organizationId: req.user!.organizationId,
        deletedAt: null,
      },
    });
    const visits = await prisma.fieldVisit.findMany({
      where: { agentId, recoveryCase: { organizationId: req.user!.organizationId } },
      orderBy: { createdAt: 'desc' },
    });
    const promises = await prisma.promiseToPay.findMany({
      where: { recordedById: agentId, customer: { organizationId: req.user!.organizationId } },
    });
    const payments = await prisma.payment.findMany({
      where: {
        recoveryCase: { assignedAgentId: agentId, organizationId: req.user!.organizationId },
        status: 'SUCCESSFUL',
      },
    });
    const profile = await prisma.agentProfile.findUnique({ where: { userId: agentId } });

    const recoveredAmount = payments.reduce((sum, p) => sum + Number(p.amount), 0);
    const fulfilledPromises = promises.filter((p) => p.status === 'FULFILLED').length;

    return res.json({
      performance: {
        casesAssigned: cases.length,
        resolvedCases: cases.filter((c) => c.status === 'CASE_RESOLVED').length,
        visitsCompleted: visits.filter((v) => v.status === 'CHECKED_OUT').length,
        pendingVisits: visits.filter((v) => v.status === 'SCHEDULED' || v.status === 'CHECKED_IN').length,
        verifiedPaymentsCount: payments.length,
        recoveredAmount,
        promisesRecorded: promises.length,
        promiseFulfillmentRate: promises.length > 0 ? Math.round((fulfilledPromises / promises.length) * 100) : 0,
        interactionQuality: Number(profile?.interactionQuality ?? 94),
        complianceIncidents: profile?.complianceIncidents ?? 0,
      },
      recentVisits: visits.slice(0, 10),
    });
  } catch (err) {
    console.error('[Agents:Performance] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

export default router;
