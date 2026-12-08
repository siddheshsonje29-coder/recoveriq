"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const routingEngine_1 = require("../services/routingEngine");
const policyEngine_1 = require("../services/policyEngine");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.post('/decide', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const { caseId } = zod_1.z.object({ caseId: zod_1.z.string().uuid() }).parse(req.body);
        const recCase = await prisma_1.prisma.recoveryCase.findUnique({
            where: { id: caseId },
            include: {
                customer: true,
                loanAccount: true,
                riskAssessments: { take: 1, orderBy: { assessedAt: 'desc' } },
                promises: true,
            },
        });
        if (!recCase || recCase.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Case not found', 404);
        }
        const latestRisk = recCase.riskAssessments[0]?.riskCategory || 'MEDIUM';
        const decision = (0, routingEngine_1.computeRoutingDecision)({
            riskCategory: latestRisk,
            dpd: recCase.loanAccount.dpd,
            preferredLanguage: recCase.customer.preferredLanguage,
            disputeFlag: recCase.customer.disputeFlag,
            hardshipFlag: recCase.customer.hardshipFlag,
            optOutDigital: recCase.customer.optOutDigital,
            hasActivePromise: recCase.promises.some((p) => p.status === 'ACTIVE'),
            brokenPromisesCount: recCase.promises.filter((p) => p.status === 'BROKEN').length,
        });
        const policyCheck = await (0, policyEngine_1.evaluateCompliancePolicies)({
            organizationId: req.user.organizationId,
            userId: req.user.userId,
            customerId: recCase.customerId,
            caseId: recCase.id,
            action: decision.selectedChannel === 'IN_PERSON' ? 'FIELD_VISIT' : 'SEND_COMMUNICATION',
            channel: decision.selectedChannel,
            userRole: req.user.role,
        });
        const followUpDate = new Date(Date.now() + decision.scheduledFollowUpDays * 86400000);
        const saved = await prisma_1.prisma.recoveryRecommendation.create({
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
        await prisma_1.prisma.recoveryCase.update({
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
    }
    catch (err) {
        return next(err);
    }
});
router.get('/rules', async (req, res, next) => {
    try {
        const policies = await prisma_1.prisma.compliancePolicy.findMany({
            where: { organizationId: req.user.organizationId },
            orderBy: { code: 'asc' },
        });
        const routingMatrix = [
            { riskCategory: 'LOW', channels: ['SMS', 'EMAIL', 'WHATSAPP'], description: 'Polite digital payment reminders and secure payment links.' },
            { riskCategory: 'MEDIUM', channels: ['WHATSAPP', 'AI_VOICE'], description: 'Digital reminder + AI voice assistance & PTP capture.' },
            { riskCategory: 'HIGH', channels: ['IN_PERSON', 'AI_VOICE'], description: 'Human recovery agent follow-up, manager review & permitted field visit.' },
            { riskCategory: 'CRITICAL', channels: ['IN_PERSON'], description: 'Priority manager review & specialized authorized recovery team.' },
        ];
        return res.json({ policies, routingMatrix });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/rules/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            isEnabled: zod_1.z.boolean().optional(),
            config: zod_1.z.record(zod_1.z.unknown()).optional(),
        })
            .parse(req.body);
        const updated = await prisma_1.prisma.compliancePolicy.update({
            where: { id: String(req.params.id) },
            data: {
                ...(body.isEnabled !== undefined ? { isEnabled: body.isEnabled } : {}),
                ...(body.config ? { config: body.config } : {}),
            },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'ROUTING_POLICY_UPDATED',
            entityType: 'CompliancePolicy',
            entityId: updated.id,
            metadata: body,
        });
        return res.json({ rule: updated });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=routing.js.map