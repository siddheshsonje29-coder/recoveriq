"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const aiClient_1 = require("../services/aiClient");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.post('/assess', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const { customerId, caseId } = zod_1.z.object({ customerId: zod_1.z.string().uuid(), caseId: zod_1.z.string().uuid().optional() }).parse(req.body);
        const customer = await prisma_1.prisma.customer.findUnique({
            where: { id: customerId },
            include: {
                loanAccounts: { take: 1, orderBy: { createdAt: 'desc' } },
                promises: true,
            },
        });
        if (!customer || customer.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Customer not found', 404);
        }
        const loan = customer.loanAccounts[0];
        if (!loan)
            throw new errors_1.AppError('No loan account found for customer', 404);
        const brokenCount = customer.promises.filter((p) => p.status === 'BROKEN').length;
        const result = await (0, aiClient_1.callRiskAssessment)({
            customer_id: customer.id,
            loan_account_id: loan.id,
            dpd: loan.dpd,
            missed_emi_count: loan.missedEmiCount,
            outstanding_amount: Number(loan.outstandingAmount),
            emi_amount: Number(loan.emiAmount),
            repayment_history_score: Number(loan.repaymentHistoryScore),
            broken_promises_count: brokenCount,
            total_promises_count: customer.promises.length,
            loan_type: loan.loanType,
            dispute_flag: customer.disputeFlag,
            hardship_flag: customer.hardshipFlag,
        });
        const saved = await prisma_1.prisma.riskAssessment.create({
            data: {
                customerId: customer.id,
                caseId: caseId || null,
                riskScore: result.risk_score,
                riskCategory: result.risk_category,
                repaymentProbability: result.repayment_probability,
                factors: result.factors,
                explanation: result.explanation,
                recommendedAction: result.recommended_action,
                modelVersion: result.model_version,
                isBaselineRuleModel: result.is_baseline_rule_model,
            },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'RISK_ASSESSED',
            entityType: 'RiskAssessment',
            entityId: saved.id,
            metadata: { customerId: customer.id, riskScore: saved.riskScore, riskCategory: saved.riskCategory },
        });
        return res.json({ assessment: saved, aiResponse: result });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/bulk-assess', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const customers = await prisma_1.prisma.customer.findMany({
            where: { organizationId: req.user.organizationId, deletedAt: null },
            include: { loanAccounts: { take: 1 }, promises: true, recoveryCases: { take: 1 } },
            take: 50,
        });
        const assessed = [];
        for (const c of customers) {
            const loan = c.loanAccounts[0];
            if (!loan)
                continue;
            const result = await (0, aiClient_1.callRiskAssessment)({
                customer_id: c.id,
                loan_account_id: loan.id,
                dpd: loan.dpd,
                missed_emi_count: loan.missedEmiCount,
                outstanding_amount: Number(loan.outstandingAmount),
                emi_amount: Number(loan.emiAmount),
                repayment_history_score: Number(loan.repaymentHistoryScore),
                broken_promises_count: c.promises.filter((p) => p.status === 'BROKEN').length,
                total_promises_count: c.promises.length,
                loan_type: loan.loanType,
                dispute_flag: c.disputeFlag,
                hardship_flag: c.hardshipFlag,
            });
            const saved = await prisma_1.prisma.riskAssessment.create({
                data: {
                    customerId: c.id,
                    caseId: c.recoveryCases[0]?.id || null,
                    riskScore: result.risk_score,
                    riskCategory: result.risk_category,
                    repaymentProbability: result.repayment_probability,
                    factors: result.factors,
                    explanation: result.explanation,
                    recommendedAction: result.recommended_action,
                    modelVersion: result.model_version,
                    isBaselineRuleModel: true,
                },
            });
            assessed.push(saved);
        }
        return res.json({ count: assessed.length, assessments: assessed });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/models/overview', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const [models, overrides] = await Promise.all([
            prisma_1.prisma.modelVersion.findMany({
                include: { evaluations: { orderBy: { evaluatedAt: 'desc' }, take: 5 } },
                orderBy: { deployedAt: 'desc' },
            }),
            prisma_1.prisma.riskAssessment.findMany({
                where: { humanOverrideCategory: { not: null } },
                include: {
                    customer: { select: { fullName: true, externalCustomerId: true } },
                    reviewedBy: { select: { fullName: true } },
                },
                orderBy: { reviewedAt: 'desc' },
                take: 25,
            }),
        ]);
        return res.json({ models, overrides });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/models/:id/activate', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN'), async (req, res, next) => {
    try {
        const target = await prisma_1.prisma.modelVersion.findUnique({ where: { id: String(req.params.id) } });
        if (!target)
            throw new errors_1.AppError('Model version not found', 404);
        await prisma_1.prisma.$transaction([
            prisma_1.prisma.modelVersion.updateMany({ where: { modelName: target.modelName }, data: { isActive: false } }),
            prisma_1.prisma.modelVersion.update({ where: { id: target.id }, data: { isActive: true } }),
        ]);
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'MODEL_VERSION_ACTIVATED',
            entityType: 'ModelVersion',
            entityId: target.id,
            metadata: { modelName: target.modelName, version: target.version },
        });
        return res.json({ message: `Activated ${target.modelName} v${target.version}` });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/:assessmentId/override', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            humanOverrideCategory: zod_1.z.nativeEnum(client_1.RiskCategory),
            overrideReason: zod_1.z.string().min(5),
        })
            .parse(req.body);
        const updated = await prisma_1.prisma.riskAssessment.update({
            where: { id: String(req.params.assessmentId) },
            data: {
                humanOverrideCategory: body.humanOverrideCategory,
                overrideReason: body.overrideReason,
                reviewedById: req.user.userId,
                reviewedAt: new Date(),
            },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'RISK_HUMAN_OVERRIDE',
            entityType: 'RiskAssessment',
            entityId: updated.id,
            metadata: body,
        });
        return res.json({ assessment: updated });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:customerId', async (req, res, next) => {
    try {
        const assessments = await prisma_1.prisma.riskAssessment.findMany({
            where: { customerId: String(req.params.customerId) },
            include: { reviewedBy: { select: { fullName: true } } },
            orderBy: { assessedAt: 'desc' },
        });
        return res.json({ assessments });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=risk.js.map