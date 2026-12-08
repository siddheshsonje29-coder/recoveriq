import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { computeRoutingDecision } from '../services/routingEngine';
import { evaluateCompliancePolicies } from '../services/policyEngine';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.post('/decide', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const { caseId } = z.object({ caseId: z.string().uuid() }).parse(req.body);
    const recCase = await prisma.recoveryCase.findUnique({
      where: { id: caseId },
      include: {
        customer: true,
        loanAccount: true,
        riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } },
        promises: true,
      },
    });
    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }

    const latestRisk = recCase.riskAssessments[0]?.riskCategory || 'MEDIUM';
    const decision = computeRoutingDecision({
      riskCategory: latestRisk,
      dpd: recCase.loanAccount.dpd,
      preferredLanguage: recCase.customer.preferredLanguage,
      disputeFlag: recCase.customer.disputeFlag,
      hardshipFlag: recCase.customer.hardshipFlag,
      optOutDigital: recCase.customer.optOutDigital,
      hasActivePromise: recCase.promises.some((p) => p.status === 'ACTIVE'),
      brokenPromisesCount: recCase.promises.filter((p) => p.status === 'BROKEN').length,
    });

    const policyCheck = await evaluateCompliancePolicies({
      organizationId: req.user!.organizationId,
      userId: req.user!.userId,
      customerId: recCase.customerId,
      caseId: recCase.id,
      action: decision.selectedChannel === 'IN_PERSON' ? 'FIELD_VISIT' : 'SEND_COMMUNICATION',
      channel: decision.selectedChannel,
      userRole: req.user!.role,
    });

    const followUpDate = new Date(Date.now() + decision.scheduledFollowUpDays * 86400000);

    const saved = await prisma.recoveryRecommendation.create({
      data: {
        caseId: recCase.id,
        selectedChannel: decision.selectedChannel,
        reason: decision.reason,
        nextAction: decision.nextAction,
        priority: decision.priority,
        assignedTeam: decision.assignedTeam,
        scheduledFollowUp: followUpDate,
        policyChecked: true,
        policyBlocked: !policyCheck.allowed,
        policyBlockReason: policyCheck.reason || null,
      },
    });

    await prisma.recoveryCase.update({
      where: { id: recCase.id },
      data: {
        selectedChannel: decision.selectedChannel,
        nextAction: policyCheck.allowed ? decision.nextAction : `Blocked by policy: ${policyCheck.reason}`,
        priority: decision.priority,
        nextFollowUpAt: followUpDate,
        status: !policyCheck.allowed ? 'MANAGER_REVIEW' : 'RECOVERY_CHANNEL_SELECTED',
      },
    });

    return res.json({ recommendation: saved, policyCheck });
  } catch (err) {
    return next(err);
  }
});

router.get('/rules', async (req: AuthenticatedRequest, res, next) => {
  try {
    const policies = await prisma.compliancePolicy.findMany({
      where: { organizationId: req.user!.organizationId },
      orderBy: { code: 'asc' },
    });
    const routingMatrix = [
      { riskCategory: 'LOW', channels: ['SMS', 'EMAIL', 'WHATSAPP'], description: 'Polite digital payment reminders and secure payment links.' },
      { riskCategory: 'MEDIUM', channels: ['WHATSAPP', 'AI_VOICE'], description: 'Digital reminder + AI voice assistance & PTP capture.' },
      { riskCategory: 'HIGH', channels: ['IN_PERSON', 'AI_VOICE'], description: 'Human recovery agent follow-up, manager review & permitted field visit.' },
      { riskCategory: 'CRITICAL', channels: ['IN_PERSON'], description: 'Priority manager review & specialized authorized recovery team.' },
    ];
    return res.json({ policies, routingMatrix });
  } catch (err) {
    return next(err);
  }
});

router.patch('/rules/:id', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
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
      action: 'ROUTING_POLICY_UPDATED',
      entityType: 'CompliancePolicy',
      entityId: updated.id,
      metadata: body,
    });

    return res.json({ rule: updated });
  } catch (err) {
    return next(err);
  }
});

export default router;
