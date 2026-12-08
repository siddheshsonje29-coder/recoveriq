import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';
import { emitScopedEvent } from '../sockets';
import { evaluateCompliancePolicies } from '../services/policyEngine';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const where: Record<string, unknown> = {
      recoveryCase: { organizationId: req.user!.organizationId },
    };
    if (req.user!.role === 'FIELD_AGENT') {
      where.agentId = req.user!.userId;
    }

    const visits = await prisma.fieldVisit.findMany({
      where,
      include: {
        agent: { select: { id: true, fullName: true } },
        recoveryCase: {
          include: {
            customer: { select: { id: true, fullName: true, address: true, city: true, pinCode: true, phone: true } },
            loanAccount: { select: { loanAccountNumber: true, outstandingAmount: true, overdueAmount: true, dpd: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 60,
    });

    return res.json({ visits });
  } catch (err) {
    return next(err);
  }
});

router.post('/check-in', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        caseId: z.string().uuid(),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        accuracyM: z.number().nonnegative().default(15),
        offlineClientEventId: z.string().optional(),
      })
      .parse(req.body);

    const recCase = await prisma.recoveryCase.findUnique({ where: { id: body.caseId } });
    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }

    // Policy check before field visit
    const policy = await evaluateCompliancePolicies({
      organizationId: req.user!.organizationId,
      userId: req.user!.userId,
      customerId: recCase.customerId,
      caseId: recCase.id,
      action: 'FIELD_VISIT',
      userRole: req.user!.role,
    });
    if (!policy.allowed) {
      throw new AppError(policy.reason || 'Field visit blocked by policy', 403, policy.policyCode);
    }

    if (body.offlineClientEventId) {
      const existing = await prisma.fieldVisit.findUnique({
        where: { offlineClientEventId: body.offlineClientEventId },
      });
      if (existing) {
        return res.json({ visit: existing, deduplicated: true });
      }
    }

    const visit = await prisma.fieldVisit.create({
      data: {
        caseId: recCase.id,
        agentId: req.user!.userId,
        status: 'CHECKED_IN',
        checkInLat: body.latitude,
        checkInLng: body.longitude,
        checkInAccuracyM: body.accuracyM,
        checkInAt: new Date(),
        locationVerified: body.accuracyM <= 250,
        offlineClientEventId: body.offlineClientEventId || null,
        syncedAt: new Date(),
      },
    });

    await prisma.recoveryCase.update({
      where: { id: recCase.id },
      data: { status: 'BORROWER_CONTACTED' },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'VISIT_GPS_CHECKIN',
      entityType: 'FieldVisit',
      entityId: visit.id,
      metadata: { lat: body.latitude, lng: body.longitude, accuracyM: body.accuracyM },
    });

    emitScopedEvent('visit.started', {
      organizationId: req.user!.organizationId,
      assignedAgentId: req.user!.userId,
      assignedManagerId: recCase.assignedManagerId,
      payload: { visitId: visit.id, caseId: recCase.id, caseNumber: recCase.caseNumber, agentName: req.user!.fullName },
    });

    return res.status(201).json({ visit });
  } catch (err) {
    return next(err);
  }
});

router.post('/check-out', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        visitId: z.string().uuid(),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        outcome: z.string().min(2),
        notes: z.string().optional(),
      })
      .parse(req.body);

    const existing = await prisma.fieldVisit.findUnique({
      where: { id: body.visitId },
      include: { recoveryCase: true },
    });
    if (!existing) throw new AppError('Visit not found', 404);
    if (req.user!.role === 'FIELD_AGENT' && existing.agentId !== req.user!.userId) {
      throw new AppError('Access denied', 403);
    }

    const updated = await prisma.fieldVisit.update({
      where: { id: existing.id },
      data: {
        status: 'CHECKED_OUT',
        checkOutLat: body.latitude,
        checkOutLng: body.longitude,
        checkOutAt: new Date(),
        outcome: body.outcome,
        notes: body.notes || existing.notes,
      },
    });

    if (body.notes) {
      await prisma.borrowerNote.create({
        data: {
          customerId: existing.recoveryCase.customerId,
          caseId: existing.caseId,
          authorId: req.user!.userId,
          noteText: body.notes,
          source: 'FIELD_VISIT',
        },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'VISIT_GPS_CHECKOUT',
      entityType: 'FieldVisit',
      entityId: updated.id,
      metadata: { outcome: body.outcome },
    });

    emitScopedEvent('visit.completed', {
      organizationId: req.user!.organizationId,
      assignedAgentId: existing.agentId,
      assignedManagerId: existing.recoveryCase.assignedManagerId,
      payload: { visitId: updated.id, caseId: existing.caseId, outcome: body.outcome },
    });

    return res.json({ visit: updated });
  } catch (err) {
    return next(err);
  }
});

router.post('/:id/notes', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        noteText: z.string().min(2),
        language: z.enum(['en', 'hi', 'mr']).default('en'),
        offlineClientEventId: z.string().optional(),
      })
      .parse(req.body);

    const visit = await prisma.fieldVisit.findUnique({
      where: { id: String(req.params.id) },
      include: { recoveryCase: true },
    });
    if (!visit) throw new AppError('Visit not found', 404);

    if (body.offlineClientEventId) {
      const dup = await prisma.borrowerNote.findUnique({ where: { offlineClientEventId: body.offlineClientEventId } });
      if (dup) return res.json({ note: dup, deduplicated: true });
    }

    const note = await prisma.borrowerNote.create({
      data: {
        customerId: visit.recoveryCase.customerId,
        caseId: visit.caseId,
        authorId: req.user!.userId,
        language: body.language,
        noteText: body.noteText,
        source: 'FIELD_VISIT',
        offlineClientEventId: body.offlineClientEventId || null,
      },
    });

    await prisma.fieldVisit.update({
      where: { id: visit.id },
      data: { notes: body.noteText },
    });

    return res.status(201).json({ note });
  } catch (err) {
    return next(err);
  }
});

// Offline PWA synchronization endpoint with idempotent deduplication
router.post('/sync', async (req: AuthenticatedRequest, res, next) => {
  try {
    const eventSchema = z.object({
      offlineClientEventId: z.string().min(4),
      type: z.enum(['NOTE', 'PROMISE', 'VISIT_LOG']),
      caseId: z.string().uuid(),
      payload: z.record(z.unknown()),
      capturedAt: z.string(),
    });
    const { events } = z.object({ events: z.array(eventSchema) }).parse(req.body);

    const synced: Array<{ offlineClientEventId: string; status: string }> = [];

    for (const ev of events) {
      const recCase = await prisma.recoveryCase.findUnique({ where: { id: ev.caseId } });
      if (!recCase || recCase.organizationId !== req.user!.organizationId) {
        synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'SKIPPED_INVALID_CASE' });
        continue;
      }

      if (ev.type === 'NOTE') {
        const existing = await prisma.borrowerNote.findUnique({
          where: { offlineClientEventId: ev.offlineClientEventId },
        });
        if (existing) {
          synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'DEDUPLICATED' });
          continue;
        }
        await prisma.borrowerNote.create({
          data: {
            customerId: recCase.customerId,
            caseId: recCase.id,
            authorId: req.user!.userId,
            noteText: String(ev.payload.noteText || 'Offline note'),
            language: String(ev.payload.language || 'en'),
            source: 'OFFLINE_PWA_SYNC',
            offlineClientEventId: ev.offlineClientEventId,
          },
        });
        synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'SYNCED' });
      } else if (ev.type === 'VISIT_LOG') {
        const existing = await prisma.fieldVisit.findUnique({
          where: { offlineClientEventId: ev.offlineClientEventId },
        });
        if (existing) {
          synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'DEDUPLICATED' });
          continue;
        }
        await prisma.fieldVisit.create({
          data: {
            caseId: recCase.id,
            agentId: req.user!.userId,
            status: 'CHECKED_OUT',
            locationVerified: false, // GPS verification is explicitly marked false when captured offline
            outcome: String(ev.payload.outcome || 'Offline visit log synced'),
            notes: String(ev.payload.notes || 'Captured offline; GPS verification unavailable offline'),
            offlineClientEventId: ev.offlineClientEventId,
            syncedAt: new Date(),
          },
        });
        synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'SYNCED' });
      } else if (ev.type === 'PROMISE') {
        await prisma.promiseToPay.create({
          data: {
            customerId: recCase.customerId,
            loanAccountId: recCase.loanAccountId,
            caseId: recCase.id,
            recordedById: req.user!.userId,
            promisedAmount: Number(ev.payload.promisedAmount || 0),
            promisedDate: new Date(String(ev.payload.promisedDate || new Date().toISOString())),
            promiseSource: 'OFFLINE_PWA_SYNC',
            customerConfirmed: false,
            status: 'PENDING_CONFIRMATION',
            followUpDate: new Date(String(ev.payload.promisedDate || new Date().toISOString())),
            notes: String(ev.payload.notes || 'Captured offline via Agent PWA'),
          },
        });
        synced.push({ offlineClientEventId: ev.offlineClientEventId, status: 'SYNCED' });
      }
    }

    return res.json({ syncedCount: synced.length, results: synced });
  } catch (err) {
    return next(err);
  }
});

export default router;
