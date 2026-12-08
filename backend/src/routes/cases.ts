import { Router } from 'express';
import { CaseStatus, PriorityLevel, Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';
import { emitScopedEvent } from '../sockets';
import { evaluateCompliancePolicies } from '../services/policyEngine';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const status = String(req.query.status || '').trim();
    const priority = String(req.query.priority || '').trim();
    const riskCategory = String(req.query.riskCategory || '').trim();
    const assignedAgentId = String(req.query.assignedAgentId || '').trim();
    const search = String(req.query.search || '').trim();
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 25)));

    const where: Prisma.RecoveryCaseWhereInput = {
      organizationId: req.user!.organizationId,
      deletedAt: null,
    };

    // Strict backend RBAC: Field agents only see cases assigned to them
    if (req.user!.role === 'FIELD_AGENT') {
      where.assignedAgentId = req.user!.userId;
    } else if (assignedAgentId) {
      where.assignedAgentId = assignedAgentId;
    }

    if (status) where.status = status as CaseStatus;
    if (priority) where.priority = priority as PriorityLevel;
    if (riskCategory) {
      where.riskAssessments = { some: { riskCategory: riskCategory as never } };
    }
    if (search) {
      where.OR = [
        { caseNumber: { contains: search, mode: 'insensitive' } },
        { customer: { fullName: { contains: search, mode: 'insensitive' } } },
        { loanAccount: { loanAccountNumber: { contains: search, mode: 'insensitive' } } },
      ];
    }

    const total = await prisma.recoveryCase.count({ where });
    const cases = await prisma.recoveryCase.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: [{ updatedAt: 'desc' }],
      include: {
        customer: true,
        loanAccount: true,
        assignedAgent: { select: { id: true, fullName: true, email: true, phone: true } },
        assignedManager: { select: { id: true, fullName: true } },
        riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } },
        fieldVisits: { take: 1, orderBy: { createdAt: 'desc' } },
        promises: { take: 1, orderBy: { createdAt: 'desc' } },
      },
    });

    return res.json({
      total,
      page,
      pageSize,
      cases: cases.map((c) => ({
        ...c,
        loanAccount: {
          ...c.loanAccount,
          principalAmount: Number(c.loanAccount.principalAmount),
          outstandingAmount: Number(c.loanAccount.outstandingAmount),
          overdueAmount: Number(c.loanAccount.overdueAmount),
          emiAmount: Number(c.loanAccount.emiAmount),
        },
        latestRisk: c.riskAssessments[0] || null,
        latestVisit: c.fieldVisits[0] || null,
        latestPromise: c.promises[0] || null,
      })),
    });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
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
        customerId: z.string().uuid(),
        loanAccountId: z.string().uuid(),
        priority: z.nativeEnum(PriorityLevel).default('MEDIUM'),
        nextAction: z.string().optional(),
      })
      .parse(req.body);

    const recCase = await prisma.recoveryCase.create({
      data: {
        organizationId: req.user!.organizationId,
        customerId: body.customerId,
        loanAccountId: body.loanAccountId,
        caseNumber: `CASE-RIQ-${Date.now().toString().slice(-6)}`,
        status: 'NEW_CASE',
        priority: body.priority,
        assignedManagerId: req.user!.userId,
        nextAction: body.nextAction || 'Initial review and risk scoring pending.',
      },
      include: { customer: true, loanAccount: true },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_CREATED',
      entityType: 'RecoveryCase',
      entityId: recCase.id,
      metadata: { caseNumber: recCase.caseNumber },
    });

    emitScopedEvent('case.created', {
      organizationId: req.user!.organizationId,
      payload: { caseId: recCase.id, caseNumber: recCase.caseNumber, customerName: recCase.customer.fullName },
    });

    return res.status(201).json({ recoveryCase: recCase });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const recCase = await prisma.recoveryCase.findUnique({
      where: { id: String(req.params.id) },
      include: {
        customer: { include: { consentRecords: true } },
        loanAccount: { include: { installments: { orderBy: { installmentNo: 'asc' } } } },
        assignedAgent: { select: { id: true, fullName: true, email: true, phone: true } },
        assignedManager: { select: { id: true, fullName: true, email: true } },
        assignments: { include: { agent: { select: { fullName: true } } }, orderBy: { assignedAt: 'desc' } },
        riskAssessments: { orderBy: { assessedAt: 'desc' } },
        recommendations: { orderBy: { createdAt: 'desc' } },
        communications: { orderBy: { createdAt: 'desc' } },
        promises: { orderBy: { createdAt: 'desc' } },
        fieldVisits: { include: { agent: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' } },
        notes: { include: { author: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' } },
        voiceCalls: { include: { transcripts: true, sentiments: true }, orderBy: { createdAt: 'desc' } },
        payments: { orderBy: { initiatedAt: 'desc' } },
        escalations: {
          include: { raisedBy: { select: { fullName: true } }, reviewedBy: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' },
        },
      },
    });

    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }
    if (req.user!.role === 'FIELD_AGENT' && recCase.assignedAgentId !== req.user!.userId) {
      throw new AppError('Access denied: case is not assigned to you', 403);
    }

    return res.json({ recoveryCase: recCase });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.patch('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const existing = await prisma.recoveryCase.findUnique({ where: { id: String(req.params.id) } });
    if (!existing || existing.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }
    if (req.user!.role === 'FIELD_AGENT' && existing.assignedAgentId !== req.user!.userId) {
      throw new AppError('Access denied', 403);
    }

    const body = z
      .object({
        status: z.nativeEnum(CaseStatus).optional(),
        priority: z.nativeEnum(PriorityLevel).optional(),
        nextAction: z.string().optional(),
        closureReason: z.string().optional(),
        noteText: z.string().optional(),
      })
      .parse(req.body);

    const updated = await prisma.recoveryCase.update({
      where: { id: existing.id },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.priority ? { priority: body.priority } : {}),
        ...(body.nextAction ? { nextAction: body.nextAction } : {}),
        ...(body.closureReason ? { closureReason: body.closureReason } : {}),
        ...(body.status === 'CASE_RESOLVED' || body.status === 'CLOSED' ? { closedAt: new Date() } : {}),
      },
    });

    if (body.noteText) {
      await prisma.borrowerNote.create({
        data: {
          customerId: existing.customerId,
          caseId: existing.id,
          authorId: req.user!.userId,
          noteText: body.noteText,
          source: req.user!.role === 'FIELD_AGENT' ? 'FIELD_AGENT' : 'MANAGER',
        },
      });
    }

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_UPDATED',
      entityType: 'RecoveryCase',
      entityId: existing.id,
      metadata: { previousStatus: existing.status, ...body },
    });

    emitScopedEvent('case.updated', {
      organizationId: req.user!.organizationId,
      assignedAgentId: updated.assignedAgentId,
      assignedManagerId: updated.assignedManagerId,
      payload: { caseId: updated.id, caseNumber: updated.caseNumber, status: updated.status },
    });

    return res.json({ recoveryCase: updated });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.post('/:id/assign', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        agentId: z.string().uuid().optional(),
        autoSelectByWorkloadAndPin: z.boolean().optional(),
        reason: z.string().optional(),
      })
      .parse(req.body);

    const recCase = await prisma.recoveryCase.findUnique({
      where: { id: String(req.params.id) },
      include: { customer: true },
    });
    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }

    let targetAgentId = body.agentId;
    if (!targetAgentId || body.autoSelectByWorkloadAndPin) {
      // Workload-aware & PIN-aware allocation
      const candidateAgents = await prisma.user.findMany({
        where: {
          organizationId: req.user!.organizationId,
          isActive: true,
          role: { key: 'FIELD_AGENT' },
          agentProfile: { isAvailable: true },
        },
        include: { agentProfile: true },
      });
      if (candidateAgents.length === 0) throw new AppError('No available field agents found', 400);

      candidateAgents.sort((a, b) => {
        const aPinMatch = a.agentProfile?.assignedPinCodes.includes(recCase.customer.pinCode) ? 0 : 1;
        const bPinMatch = b.agentProfile?.assignedPinCodes.includes(recCase.customer.pinCode) ? 0 : 1;
        if (aPinMatch !== bPinMatch) return aPinMatch - bPinMatch;
        return (a.agentProfile?.currentWorkload ?? 0) - (b.agentProfile?.currentWorkload ?? 0);
      });
      targetAgentId = candidateAgents[0].id;
    }

    const agentUser = await prisma.user.findUnique({
      where: { id: targetAgentId },
      include: { agentProfile: true },
    });
    if (!agentUser) throw new AppError('Agent not found', 404);

    // Prevent duplicate active assignment of the same case
    await prisma.$transaction(async (tx) => {
      if (recCase.assignedAgentId && recCase.assignedAgentId !== targetAgentId) {
        await tx.agentProfile.updateMany({
          where: { userId: recCase.assignedAgentId, currentWorkload: { gt: 0 } },
          data: { currentWorkload: { decrement: 1 } },
        });
      }

      await tx.caseAssignment.updateMany({
        where: { caseId: recCase.id, isActive: true },
        data: { isActive: false, unassignedAt: new Date() },
      });

      await tx.caseAssignment.create({
        data: {
          caseId: recCase.id,
          agentId: targetAgentId!,
          assignedById: req.user!.userId,
          reason: body.reason || 'Workload & PIN-aware manager allocation',
          isActive: true,
        },
      });

      if (recCase.assignedAgentId !== targetAgentId) {
        await tx.agentProfile.updateMany({
          where: { userId: targetAgentId! },
          data: { currentWorkload: { increment: 1 } },
        });
      }

      await tx.recoveryCase.update({
        where: { id: recCase.id },
        data: {
          assignedAgentId: targetAgentId!,
          status: recCase.status === 'NEW_CASE' || recCase.status === 'RECOVERY_CHANNEL_SELECTED' ? 'ACTION_ASSIGNED' : recCase.status,
        },
      });
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_ASSIGNED',
      entityType: 'RecoveryCase',
      entityId: recCase.id,
      metadata: { agentId: targetAgentId, agentName: agentUser.fullName, reason: body.reason },
    });

    emitScopedEvent('case.assigned', {
      organizationId: req.user!.organizationId,
      assignedAgentId: targetAgentId,
      payload: {
        caseId: recCase.id,
        caseNumber: recCase.caseNumber,
        agentId: targetAgentId,
        agentName: agentUser.fullName,
        customerName: recCase.customer.fullName,
      },
    });

    return res.json({ message: `Case assigned to ${agentUser.fullName}`, agentId: targetAgentId, agentName: agentUser.fullName });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.post('/:id/escalate', async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        reason: z.string().min(5),
        severity: z.nativeEnum(PriorityLevel).default('HIGH'),
      })
      .parse(req.body);

    const recCase = await prisma.recoveryCase.findUnique({ where: { id: String(req.params.id) } });
    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }

    const policyCheck = await evaluateCompliancePolicies({
      organizationId: req.user!.organizationId,
      userId: req.user!.userId,
      customerId: recCase.customerId,
      caseId: recCase.id,
      action: 'ESCALATE_CASE',
      userRole: req.user!.role,
    });
    if (!policyCheck.allowed) {
      throw new AppError(policyCheck.reason || 'Blocked by compliance policy', 403, policyCheck.policyCode);
    }

    const escalation = await prisma.escalation.create({
      data: {
        caseId: recCase.id,
        raisedById: req.user!.userId,
        reason: body.reason,
        severity: body.severity,
        status: 'OPEN',
      },
    });

    await prisma.recoveryCase.update({
      where: { id: recCase.id },
      data: { status: 'ESCALATED', priority: body.severity },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CASE_ESCALATED',
      entityType: 'RecoveryCase',
      entityId: recCase.id,
      metadata: { escalationId: escalation.id, reason: body.reason, severity: body.severity },
    });

    emitScopedEvent('escalation.created', {
      organizationId: req.user!.organizationId,
      assignedAgentId: recCase.assignedAgentId,
      payload: { caseId: recCase.id, caseNumber: recCase.caseNumber, escalationId: escalation.id, reason: body.reason },
    });

    return res.status(201).json({ escalation });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.post('/:id/escalations/:escId/review', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        decision: z.enum(['APPROVED', 'REJECTED', 'RESOLVED']),
        resolutionNote: z.string().min(3),
      })
      .parse(req.body);

    const escalation = await prisma.escalation.update({
      where: { id: String(req.params.escId) },
      data: {
        status: body.decision,
        reviewedById: req.user!.userId,
        resolutionNote: body.resolutionNote,
        reviewedAt: new Date(),
      },
    });

    await prisma.recoveryCase.update({
      where: { id: String(req.params.id) },
      data: { status: body.decision === 'RESOLVED' ? 'FOLLOW_UP_REQUIRED' : 'MANAGER_REVIEW' },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'ESCALATION_REVIEWED',
      entityType: 'Escalation',
      entityId: escalation.id,
      metadata: body,
    });

    return res.json({ escalation });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.get('/:id/timeline', async (req: AuthenticatedRequest, res, next) => {
  try {
    const recCase = await prisma.recoveryCase.findUnique({
      where: { id: String(req.params.id) },
      include: {
        riskAssessments: true,
        recommendations: true,
        communications: true,
        promises: true,
        fieldVisits: true,
        notes: { include: { author: { select: { fullName: true } } } },
        voiceCalls: true,
        payments: true,
        escalations: true,
      },
    });
    if (!recCase || recCase.organizationId !== req.user!.organizationId) {
      throw new AppError('Case not found', 404);
    }

    const events: Array<{ timestamp: Date; type: string; title: string; detail: string }> = [
      { timestamp: recCase.createdAt, type: 'CASE', title: 'Case Created', detail: `Case ${recCase.caseNumber} initialized` },
    ];

    for (const r of recCase.riskAssessments) {
      events.push({
        timestamp: r.assessedAt,
        type: 'RISK',
        title: `Risk Assessed: ${r.riskScore}/100 (${r.riskCategory})`,
        detail: r.explanation,
      });
    }
    for (const rec of recCase.recommendations) {
      events.push({
        timestamp: rec.createdAt,
        type: 'ROUTING',
        title: `Channel Selected: ${rec.selectedChannel}`,
        detail: rec.reason,
      });
    }
    for (const c of recCase.communications) {
      events.push({
        timestamp: c.createdAt,
        type: 'COMMUNICATION',
        title: `${c.channel} (${c.status})`,
        detail: c.messageBody,
      });
    }
    for (const v of recCase.voiceCalls) {
      events.push({
        timestamp: v.createdAt,
        type: 'AI_VOICE',
        title: `Simulated AI Voice Call (${v.language.toUpperCase()})`,
        detail: v.summary || 'Voice interaction recorded',
      });
    }
    for (const p of recCase.promises) {
      events.push({
        timestamp: p.createdAt,
        type: 'PROMISE',
        title: `Promise-to-Pay: INR ${Number(p.promisedAmount).toLocaleString('en-IN')} (${p.status})`,
        detail: `Promised date: ${p.promisedDate.toISOString().slice(0, 10)}`,
      });
    }
    for (const fv of recCase.fieldVisits) {
      events.push({
        timestamp: fv.checkInAt || fv.createdAt,
        type: 'VISIT',
        title: `Field Visit (${fv.status})`,
        detail: fv.notes || fv.outcome || 'GPS visit logged',
      });
    }
    for (const n of recCase.notes) {
      events.push({
        timestamp: n.createdAt,
        type: 'NOTE',
        title: `Borrower Note (${n.author?.fullName || n.source})`,
        detail: n.noteText,
      });
    }
    for (const pay of recCase.payments) {
      events.push({
        timestamp: pay.verifiedAt || pay.initiatedAt,
        type: 'PAYMENT',
        title: `Payment INR ${Number(pay.amount).toLocaleString('en-IN')} (${pay.status})`,
        detail: `Ref: ${pay.transactionReference}`,
      });
    }
    for (const esc of recCase.escalations) {
      events.push({
        timestamp: esc.createdAt,
        type: 'ESCALATION',
        title: `Escalation (${esc.status})`,
        detail: esc.reason,
      });
    }

    events.sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime());
    return res.json({ timeline: events });
  } catch (err) {
    console.error('[Cases:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

export default router;
