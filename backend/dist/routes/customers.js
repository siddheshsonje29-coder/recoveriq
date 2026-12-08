"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const aiClient_1 = require("../services/aiClient");
const routingEngine_1 = require("../services/routingEngine");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', async (req, res, next) => {
    try {
        const page = Math.max(1, Number(req.query.page || 1));
        const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize || 20)));
        const search = String(req.query.search || '').trim();
        const riskCategory = String(req.query.riskCategory || '').trim();
        const city = String(req.query.city || '').trim();
        const status = String(req.query.status || '').trim();
        const where = {
            organizationId: req.user.organizationId,
            deletedAt: null,
        };
        // Field Agents can only view customers on their assigned cases
        if (req.user.role === 'FIELD_AGENT') {
            where.recoveryCases = { some: { assignedAgentId: req.user.userId } };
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
            where.riskAssessments = { some: { riskCategory: riskCategory } };
        }
        if (status) {
            where.recoveryCases = { some: { status: status } };
        }
        const [total, customers] = await Promise.all([
            prisma_1.prisma.customer.count({ where }),
            prisma_1.prisma.customer.findMany({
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
            }),
        ]);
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
    }
    catch (err) {
        return next(err);
    }
});
const createCustomerSchema = zod_1.z.object({
    externalCustomerId: zod_1.z.string().min(3),
    fullName: zod_1.z.string().min(2),
    phone: zod_1.z.string().min(8),
    email: zod_1.z.string().email().optional().or(zod_1.z.literal('')),
    address: zod_1.z.string().min(3),
    pinCode: zod_1.z.string().min(5),
    city: zod_1.z.string().min(2),
    state: zod_1.z.string().min(2),
    preferredLanguage: zod_1.z.enum(['en', 'hi', 'mr']).default('en'),
    loanAccountNumber: zod_1.z.string().min(4),
    loanType: zod_1.z.string().min(2),
    principalAmount: zod_1.z.number().positive(),
    outstandingAmount: zod_1.z.number().nonnegative(),
    emiAmount: zod_1.z.number().positive(),
    dueDate: zod_1.z.string(),
    missedEmiCount: zod_1.z.number().int().nonnegative().default(1),
    dpd: zod_1.z.number().int().nonnegative().default(0),
});
router.post('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = createCustomerSchema.parse(req.body);
        const dupCust = await prisma_1.prisma.customer.findUnique({
            where: {
                organizationId_externalCustomerId: {
                    organizationId: req.user.organizationId,
                    externalCustomerId: body.externalCustomerId,
                },
            },
        });
        if (dupCust)
            throw new errors_1.AppError('Duplicate Customer ID already exists; manual overwrite is blocked.', 409, 'DUPLICATE_CUSTOMER');
        const dupLoan = await prisma_1.prisma.loanAccount.findUnique({
            where: { loanAccountNumber: body.loanAccountNumber },
        });
        if (dupLoan)
            throw new errors_1.AppError('Duplicate Loan Account Number already exists.', 409, 'DUPLICATE_LOAN');
        const customer = await prisma_1.prisma.customer.create({
            data: {
                organizationId: req.user.organizationId,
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
        const loan = await prisma_1.prisma.loanAccount.create({
            data: {
                organizationId: req.user.organizationId,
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
        const risk = await (0, aiClient_1.callRiskAssessment)({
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
        const routing = (0, routingEngine_1.computeRoutingDecision)({
            riskCategory: risk.risk_category,
            dpd: body.dpd,
            preferredLanguage: body.preferredLanguage,
            disputeFlag: false,
            hardshipFlag: false,
            optOutDigital: false,
            hasActivePromise: false,
            brokenPromisesCount: 0,
        });
        const recoveryCase = await prisma_1.prisma.recoveryCase.create({
            data: {
                organizationId: req.user.organizationId,
                customerId: customer.id,
                loanAccountId: loan.id,
                caseNumber: `CASE-RIQ-${Date.now().toString().slice(-6)}`,
                status: 'RECOVERY_CHANNEL_SELECTED',
                priority: routing.priority,
                assignedManagerId: req.user.userId,
                selectedChannel: routing.selectedChannel,
                nextAction: routing.nextAction,
                nextFollowUpAt: new Date(Date.now() + routing.scheduledFollowUpDays * 86400000),
            },
        });
        await prisma_1.prisma.riskAssessment.create({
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
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'CUSTOMER_LOAN_CREATED',
            entityType: 'Customer',
            entityId: customer.id,
            metadata: { loanAccountNumber: loan.loanAccountNumber, caseNumber: recoveryCase.caseNumber },
        });
        return res.status(201).json({ customer, loan, recoveryCase, risk });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id', async (req, res, next) => {
    try {
        const customer = await prisma_1.prisma.customer.findUnique({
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
        if (!customer || customer.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Customer not found', 404);
        }
        if (req.user.role === 'FIELD_AGENT') {
            const assigned = customer.recoveryCases.some((c) => c.assignedAgentId === req.user.userId);
            if (!assigned)
                throw new errors_1.AppError('Access denied: customer not assigned to you', 403);
        }
        const caseIds = customer.recoveryCases.map((c) => c.id);
        const auditLogs = await prisma_1.prisma.auditLog.findMany({
            where: {
                organizationId: req.user.organizationId,
                OR: [{ entityId: customer.id }, { entityId: { in: caseIds } }],
            },
            orderBy: { createdAt: 'desc' },
            take: 50,
        });
        return res.json({ customer, auditLogs });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            preferredLanguage: zod_1.z.enum(['en', 'hi', 'mr']).optional(),
            disputeFlag: zod_1.z.boolean().optional(),
            hardshipFlag: zod_1.z.boolean().optional(),
            optOutDigital: zod_1.z.boolean().optional(),
            phone: zod_1.z.string().optional(),
            address: zod_1.z.string().optional(),
        })
            .parse(req.body);
        const updated = await prisma_1.prisma.customer.update({
            where: { id: String(req.params.id) },
            data: body,
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'CUSTOMER_UPDATED',
            entityType: 'Customer',
            entityId: updated.id,
            metadata: body,
        });
        return res.json({ customer: updated });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=customers.js.map