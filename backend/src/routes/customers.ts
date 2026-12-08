import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';
import { callRiskAssessment } from '../services/aiClient';
import { computeRoutingDecision } from '../services/routingEngine';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page || 1));
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
    const search = String(req.query.search || '').trim();
    const riskCategory = String(req.query.riskCategory || '').trim();
    const city = String(req.query.city || '').trim();
    const status = String(req.query.status || '').trim();

    const where: Prisma.CustomerWhereInput = {
      organizationId: req.user!.organizationId,
      deletedAt: null,
    };

    // Field Agents can only view customers on their assigned cases
    if (req.user!.role === 'FIELD_AGENT') {
      where.recoveryCases = { some: { assignedAgentId: req.user!.userId } };
    }

    if (search) {
      where.OR = [
        { fullName: { contains: search, mode: 'insensitive' } },
        { externalCustomerId: { contains: search, mode: 'insensitive' } },
        { phone: { contains: search, mode: 'insensitive' } },
        { city: { contains: search, mode: 'insensitive' } },
        { loanAccounts: { some: { loanAccountNumber: { contains: search, mode: 'insensitive' } } } },
      ];
    }

    if (city) {
      where.city = { equals: city, mode: 'insensitive' };
    }

    if (riskCategory) {
      where.riskAssessments = { some: { riskCategory: riskCategory as never } };
    }

    if (status) {
      where.recoveryCases = { some: { status: status as never } };
    }

    const total = await prisma.customer.count({ where });
    const customers = await prisma.customer.findMany({
      where,
      skip: (page - 1) * pageSize,
      take: pageSize,
      orderBy: { createdAt: 'desc' },
      include: {
        loanAccounts: { take: 1, orderBy: { createdAt: 'desc' } },
        riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } },
        recoveryCases: {
          take: 1,
          orderBy: { createdAt: 'desc' },
          include: { assignedAgent: { select: { id: true, fullName: true } } },
        },
        communications: { take: 1, orderBy: { createdAt: 'desc' } },
      },
    });

    return res.json({
      total,
      page,
      pageSize,
      customers: customers.map((c) => {
        const loan = c.loanAccounts[0];
        const risk = c.riskAssessments[0];
        const recCase = c.recoveryCases[0];
        const lastComm = c.communications[0];
        return {
          id: c.id,
          externalCustomerId: c.externalCustomerId,
          fullName: c.fullName,
          phone: c.phone,
          email: c.email,
          city: c.city,
          state: c.state,
          pinCode: c.pinCode,
          preferredLanguage: c.preferredLanguage,
          disputeFlag: c.disputeFlag,
          hardshipFlag: c.hardshipFlag,
          loanAccountNumber: loan?.loanAccountNumber || null,
          loanType: loan?.loanType || null,
          outstandingAmount: loan ? Number(loan.outstandingAmount) : 0,
          overdueAmount: loan ? Number(loan.overdueAmount) : 0,
          dpd: loan?.dpd ?? 0,
          riskScore: risk?.riskScore ?? null,
          riskCategory: risk?.riskCategory ?? null,
          caseId: recCase?.id ?? null,
          caseNumber: recCase?.caseNumber ?? null,
          recoveryStatus: recCase?.status ?? null,
          assignedAgent: recCase?.assignedAgent ?? null,
          lastInteractionAt: lastComm?.createdAt ?? recCase?.updatedAt ?? c.updatedAt,
        };
      }),
    });
  } catch (err) {
    console.error('[Customers:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

const createCustomerSchema = z.object({
  externalCustomerId: z.string().min(3),
  fullName: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email().optional().or(z.literal('')),
  address: z.string().min(3),
  pinCode: z.string().min(5),
  city: z.string().min(2),
  state: z.string().min(2),
  preferredLanguage: z.enum(['en', 'hi', 'mr']).default('en'),
  loanAccountNumber: z.string().min(4),
  loanType: z.string().min(2),
  principalAmount: z.number().positive(),
  outstandingAmount: z.number().nonnegative(),
  emiAmount: z.number().positive(),
  dueDate: z.string(),
  missedEmiCount: z.number().int().nonnegative().default(1),
  dpd: z.number().int().nonnegative().default(0),
});

router.post('/', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createCustomerSchema.parse(req.body);

    const dupCust = await prisma.customer.findUnique({
      where: {
        organizationId_externalCustomerId: {
          organizationId: req.user!.organizationId,
          externalCustomerId: body.externalCustomerId,
        },
      },
    });
    if (dupCust) throw new AppError('Duplicate Customer ID already exists; manual overwrite is blocked.', 409, 'DUPLICATE_CUSTOMER');

    const dupLoan = await prisma.loanAccount.findUnique({
      where: { loanAccountNumber: body.loanAccountNumber },
    });
    if (dupLoan) throw new AppError('Duplicate Loan Account Number already exists.', 409, 'DUPLICATE_LOAN');

    const customer = await prisma.customer.create({
      data: {
        organizationId: req.user!.organizationId,
        externalCustomerId: body.externalCustomerId,
        fullName: body.fullName,
        phone: body.phone,
        email: body.email || null,
        address: body.address,
        pinCode: body.pinCode,
        city: body.city,
        state: body.state,
        preferredLanguage: body.preferredLanguage,
      },
    });

    const overdueAmount = body.dpd > 0 ? Math.min(body.outstandingAmount, body.emiAmount * Math.max(1, body.missedEmiCount)) : 0;
    const loan = await prisma.loanAccount.create({
      data: {
        organizationId: req.user!.organizationId,
        customerId: customer.id,
        loanAccountNumber: body.loanAccountNumber,
        loanType: body.loanType,
        principalAmount: body.principalAmount,
        outstandingAmount: body.outstandingAmount,
        overdueAmount,
        emiAmount: body.emiAmount,
        dueDate: new Date(body.dueDate),
        missedEmiCount: body.missedEmiCount,
        dpd: body.dpd,
      },
    });

    const risk = await callRiskAssessment({
      customer_id: customer.id,
      loan_account_id: loan.id,
      dpd: body.dpd,
      missed_emi_count: body.missedEmiCount,
      outstanding_amount: body.outstandingAmount,
      emi_amount: body.emiAmount,
      repayment_history_score: 70,
      broken_promises_count: 0,
      total_promises_count: 0,
      loan_type: body.loanType,
      dispute_flag: false,
      hardship_flag: false,
    });

    const routing = computeRoutingDecision({
      riskCategory: risk.risk_category,
      dpd: body.dpd,
      preferredLanguage: body.preferredLanguage,
      disputeFlag: false,
      hardshipFlag: false,
      optOutDigital: false,
      hasActivePromise: false,
      brokenPromisesCount: 0,
    });

    const recoveryCase = await prisma.recoveryCase.create({
      data: {
        organizationId: req.user!.organizationId,
        customerId: customer.id,
        loanAccountId: loan.id,
        caseNumber: `CASE-RIQ-${Date.now().toString().slice(-6)}`,
        status: 'RECOVERY_CHANNEL_SELECTED',
        priority: routing.priority,
        assignedManagerId: req.user!.userId,
        selectedChannel: routing.selectedChannel,
        nextAction: routing.nextAction,
        nextFollowUpAt: new Date(Date.now() + routing.scheduledFollowUpDays * 86400000),
      },
    });

    await prisma.riskAssessment.create({
      data: {
        customerId: customer.id,
        caseId: recoveryCase.id,
        riskScore: risk.risk_score,
        riskCategory: risk.risk_category,
        repaymentProbability: risk.repayment_probability,
        factors: risk.factors,
        explanation: risk.explanation,
        recommendedAction: risk.recommended_action,
        modelVersion: risk.model_version,
        isBaselineRuleModel: true,
      },
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_LOAN_CREATED',
      entityType: 'Customer',
      entityId: customer.id,
      metadata: { loanAccountNumber: loan.loanAccountNumber, caseNumber: recoveryCase.caseNumber },
    });

    return res.status(201).json({ customer, loan, recoveryCase, risk });
  } catch (err) {
    console.error('[Customers:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const customer = await prisma.customer.findUnique({
      where: { id: String(req.params.id) },
      include: {
        loanAccounts: { include: { installments: { orderBy: { installmentNo: 'asc' } } } },
        payments: { orderBy: { initiatedAt: 'desc' } },
        recoveryCases: {
          include: {
            assignedAgent: { select: { id: true, fullName: true, email: true } },
            assignedManager: { select: { id: true, fullName: true } },
            recommendations: { orderBy: { createdAt: 'desc' } },
            fieldVisits: { orderBy: { createdAt: 'desc' } },
            escalations: { orderBy: { createdAt: 'desc' } },
          },
          orderBy: { createdAt: 'desc' },
        },
        communications: { orderBy: { createdAt: 'desc' } },
        promises: { orderBy: { createdAt: 'desc' } },
        notes: { include: { author: { select: { fullName: true } } }, orderBy: { createdAt: 'desc' } },
        riskAssessments: { orderBy: { assessedAt: 'desc' } },
        voiceCalls: { include: { transcripts: true, sentiments: true }, orderBy: { createdAt: 'desc' } },
        consentRecords: true,
      },
    });

    if (!customer || customer.organizationId !== req.user!.organizationId) {
      throw new AppError('Customer not found', 404);
    }

    if (req.user!.role === 'FIELD_AGENT') {
      const assigned = customer.recoveryCases.some((c) => c.assignedAgentId === req.user!.userId);
      if (!assigned) throw new AppError('Access denied: customer not assigned to you', 403);
    }

    const caseIds = customer.recoveryCases.map((c) => c.id);
    const auditLogs = await prisma.auditLog.findMany({
      where: {
        organizationId: req.user!.organizationId,
        OR: [{ entityId: customer.id }, { entityId: { in: caseIds } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return res.json({ customer, auditLogs });
  } catch (err) {
    console.error('[Customers:List] Query failed:', {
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
        preferredLanguage: z.enum(['en', 'hi', 'mr']).optional(),
        disputeFlag: z.boolean().optional(),
        hardshipFlag: z.boolean().optional(),
        optOutDigital: z.boolean().optional(),
        phone: z.string().optional(),
        address: z.string().optional(),
      })
      .parse(req.body);

    const updated = await prisma.customer.update({
      where: { id: String(req.params.id) },
      data: body,
    });

    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'CUSTOMER_UPDATED',
      entityType: 'Customer',
      entityId: updated.id,
      metadata: body,
    });

    return res.json({ customer: updated });
  } catch (err) {
    console.error('[Customers:List] Query failed:', {
      organizationId: req.user?.organizationId,
      role: req.user?.role,
      message: err instanceof Error ? err.message : 'Unknown error',
    });
    return next(err);
  }
});

export default router;
