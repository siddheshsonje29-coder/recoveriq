import { Router } from 'express';
import { PromiseStatus } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';
import { emitScopedEvent } from '../sockets';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const status = String(req.query.status || '').trim();
    const where: Record<string, unknown> = {
      customer: { organizationId: req.user!.organizationId },
    };
    if (req.user!.role === 'FIELD_AGENT') {
      where.recoveryCase = { assignedAgentId: req.user!.userId };
    }
    if (status) {
      where.status = status as PromiseStatus;
    }

    const promises = await prisma.promiseToPay.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, phone: true, city: true } },
        loanAccount: { select: { id: true, loanAccountNumber: true, outstandingAmount: true, emiAmount: true } },
        recordedBy: { select: { fullName: true } },
      },
      orderBy: { promisedDate: 'asc' },
      take: 100,
    });

    return res.json({
      promises: promises.map((p) => ({
        ...p,
        promisedAmount: Number(p.promisedAmount),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        customerId: z.string().uuid(),
        loanAccountId: z.string().uuid(),
        caseId: z.string().uuid().optional(),
        promisedAmount: z.number().positive(),
        promisedDate: z.string(),
        promiseSource: z.string().default('AGENT_ENTRY'),
        customerConfirmed: z.boolean().default(false),
        notes: z.string().optional(),
      })
      .parse(req.body);

    const promisedDate = new Date(body.promisedDate);
    const ptp = await prisma.promiseToPay.create({
      data: {
        customerId: body.customerId,
        loanAccountId: body.loanAccountId,
        caseId: body.caseId || null,
        recordedById: req.user!.userId,
        promisedAmount: body.promisedAmount,
        promisedDate,
        promiseSource: body.promiseSource,
        customerConfirmed: body.customerConfirmed,
        status: body.customerConfirmed ? 'ACTIVE' : 'PENDING_CONFIRMATION',
        followUpDate: promisedDate,
        notes: body.notes || null,
      },
    });

    if (body.caseId) {
      await prisma.recoveryCase.update({
        where: { id: body.caseId },
        data: { status: 'PROMISE_OR_FOLLOWUP', nextFollowUpAt: promisedDate },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PROMISE_TO_PAY_CREATED',
      entityType: 'PromiseToPay',
      entityId: ptp.id,
      metadata: { promisedAmount: body.promisedAmount, promisedDate: body.promisedDate },
    });

    emitScopedEvent('promise.created', {
      organizationId: req.user!.organizationId,
      payload: { promiseId: ptp.id, customerId: body.customerId, promisedAmount: body.promisedAmount },
    });

    return res.status(201).json({ promise: { ...ptp, promisedAmount: Number(ptp.promisedAmount) } });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        promisedAmount: z.number().positive().optional(),
        promisedDate: z.string().optional(),
        status: z.enum(['PENDING_CONFIRMATION', 'ACTIVE', 'BROKEN', 'CANCELLED', 'RESCHEDULED']).optional(),
        notes: z.string().optional(),
      })
      .parse(req.body);

    // Crucial business rule: Never mark a promise FULFILLED via manual edit without verified payment
    const updated = await prisma.promiseToPay.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.promisedAmount ? { promisedAmount: body.promisedAmount } : {}),
        ...(body.promisedDate ? { promisedDate: new Date(body.promisedDate), followUpDate: new Date(body.promisedDate) } : {}),
        ...(body.status ? { status: body.status } : {}),
        ...(body.notes !== undefined ? { notes: body.notes } : {}),
      },
    });

    if (body.status === 'BROKEN') {
      emitScopedEvent('promise.broken', {
        organizationId: req.user!.organizationId,
        payload: { promiseId: updated.id, customerId: updated.customerId },
      });
    }

    return res.json({ promise: { ...updated, promisedAmount: Number(updated.promisedAmount) } });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/confirm', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await prisma.promiseToPay.findUnique({ where: { id: String(req.params.id) } });
    if (!existing) throw new AppError('Promise-to-Pay record not found', 404);

    const confirmed = await prisma.promiseToPay.update({
      where: { id: existing.id },
      data: { customerConfirmed: true, status: 'ACTIVE' },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'PROMISE_TO_PAY_CONFIRMED',
      entityType: 'PromiseToPay',
      entityId: confirmed.id,
    });

    return res.json({ promise: { ...confirmed, promisedAmount: Number(confirmed.promisedAmount) } });
  } catch (err) {
    return next(err);
  }
});

export default router;
