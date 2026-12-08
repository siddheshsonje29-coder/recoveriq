import { Router } from 'express';
import { CommunicationChannel } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { evaluateCompliancePolicies } from '../services/policyEngine';
import { dispatchCommunication } from '../services/communicationService';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/templates', async (req: AuthenticatedRequest, res, next) => {
  try {
    const templates = await prisma.communicationTemplate.findMany({
      where: { organizationId: req.user!.organizationId, isActive: true },
      orderBy: [{ language: 'asc' }, { channel: 'asc' }],
    });
    return res.json({ templates });
  } catch (err) {
    return next(err);
  }
});

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const where: Record<string, unknown> = {
      customer: { organizationId: req.user!.organizationId },
    };
    if (req.user!.role === 'FIELD_AGENT') {
      where.recoveryCase = { assignedAgentId: req.user!.userId };
    }

    const communications = await prisma.communication.findMany({
      where,
      include: {
        customer: { select: { id: true, fullName: true, phone: true, email: true, preferredLanguage: true } },
        recoveryCase: { select: { id: true, caseNumber: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return res.json({ communications });
  } catch (err) {
    return next(err);
  }
});

router.post('/send', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        customerId: z.string().uuid(),
        caseId: z.string().uuid().optional(),
        channel: z.nativeEnum(CommunicationChannel),
        language: z.enum(['en', 'hi', 'mr']).default('en'),
        subject: z.string().optional(),
        messageBody: z.string().min(5),
        templateId: z.string().uuid().optional(),
        bypassQuietHoursDemo: z.boolean().optional(),
      })
      .parse(req.body);

    const customer = await prisma.customer.findUnique({ where: { id: body.customerId } });
    if (!customer || customer.organizationId !== req.user!.organizationId) {
      throw new AppError('Customer not found', 404);
    }

    // Check compliance policy engine before sending
    const policy = await evaluateCompliancePolicies({
      organizationId: req.user!.organizationId,
      userId: req.user!.userId,
      customerId: customer.id,
      caseId: body.caseId,
      action: 'SEND_COMMUNICATION',
      channel: body.channel,
      userRole: req.user!.role,
      currentHourLocal: body.bypassQuietHoursDemo ? 11 : undefined,
    });

    if (!policy.allowed) {
      await prisma.communication.create({
        data: {
          customerId: customer.id,
          caseId: body.caseId || null,
          channel: body.channel,
          language: body.language,
          recipient: body.channel === 'EMAIL' ? customer.email || customer.phone : customer.phone,
          subject: body.subject || null,
          messageBody: body.messageBody,
          status: 'BLOCKED_BY_POLICY',
          isSimulated: true,
          policyCheckNotes: policy.reason,
        },
      });
      throw new AppError(policy.reason || 'Communication blocked by compliance policy', 403, policy.policyCode);
    }

    const recipient = body.channel === 'EMAIL' ? customer.email || customer.phone : customer.phone;
    const dispatch = await dispatchCommunication({
      channel: body.channel,
      recipient,
      subject: body.subject,
      body: body.messageBody,
    });

    const comm = await prisma.communication.create({
      data: {
        customerId: customer.id,
        caseId: body.caseId || null,
        templateId: body.templateId || null,
        channel: body.channel,
        language: body.language,
        recipient,
        subject: body.subject || null,
        messageBody: body.messageBody,
        status: dispatch.status,
        providerReference: dispatch.providerReference,
        isSimulated: dispatch.isSimulated,
        sentAt: new Date(),
        policyCheckNotes: 'Passed compliance checks',
      },
    });

    if (body.caseId) {
      await prisma.recoveryCase.update({
        where: { id: body.caseId },
        data: { status: 'BORROWER_CONTACTED' },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'COMMUNICATION_DISPATCHED',
      entityType: 'Communication',
      entityId: comm.id,
      metadata: { channel: body.channel, isSimulated: dispatch.isSimulated, provider: dispatch.provider },
    });

    return res.status(201).json({ communication: comm, dispatch });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const comm = await prisma.communication.findUnique({
      where: { id: String(req.params.id) },
      include: { customer: true, recoveryCase: true },
    });
    if (!comm || comm.customer.organizationId !== req.user!.organizationId) {
      throw new AppError('Communication record not found', 404);
    }
    return res.json({ communication: comm });
  } catch (err) {
    return next(err);
  }
});

export default router;
