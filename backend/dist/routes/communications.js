"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const policyEngine_1 = require("../services/policyEngine");
const communicationService_1 = require("../services/communicationService");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/templates', async (req, res, next) => {
    try {
        const templates = await prisma_1.prisma.communicationTemplate.findMany({
            where: { organizationId: req.user.organizationId, isActive: true },
            orderBy: [{ language: 'asc' }, { channel: 'asc' }],
        });
        return res.json({ templates });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/', async (req, res, next) => {
    try {
        const where = {
            customer: { organizationId: req.user.organizationId },
        };
        if (req.user.role === 'FIELD_AGENT') {
            where.recoveryCase = { assignedAgentId: req.user.userId };
        }
        const communications = await prisma_1.prisma.communication.findMany({
            where,
            include: {
                customer: { select: { id: true, fullName: true, phone: true, email: true, preferredLanguage: true } },
                recoveryCase: { select: { id: true, caseNumber: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        return res.json({ communications });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/send', async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            customerId: zod_1.z.string().uuid(),
            caseId: zod_1.z.string().uuid().optional(),
            channel: zod_1.z.nativeEnum(client_1.CommunicationChannel),
            language: zod_1.z.enum(['en', 'hi', 'mr']).default('en'),
            subject: zod_1.z.string().optional(),
            messageBody: zod_1.z.string().min(5),
            templateId: zod_1.z.string().uuid().optional(),
            bypassQuietHoursDemo: zod_1.z.boolean().optional(),
        })
            .parse(req.body);
        const customer = await prisma_1.prisma.customer.findUnique({ where: { id: body.customerId } });
        if (!customer || customer.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Customer not found', 404);
        }
        // Check compliance policy engine before sending
        const policy = await (0, policyEngine_1.evaluateCompliancePolicies)({
            organizationId: req.user.organizationId,
            userId: req.user.userId,
            customerId: customer.id,
            caseId: body.caseId,
            action: 'SEND_COMMUNICATION',
            channel: body.channel,
            userRole: req.user.role,
            currentHourLocal: body.bypassQuietHoursDemo ? 11 : undefined,
        });
        if (!policy.allowed) {
            await prisma_1.prisma.communication.create({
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
            throw new errors_1.AppError(policy.reason || 'Communication blocked by compliance policy', 403, policy.policyCode);
        }
        const recipient = body.channel === 'EMAIL' ? customer.email || customer.phone : customer.phone;
        const dispatch = await (0, communicationService_1.dispatchCommunication)({
            channel: body.channel,
            recipient,
            subject: body.subject,
            body: body.messageBody,
        });
        const comm = await prisma_1.prisma.communication.create({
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
            await prisma_1.prisma.recoveryCase.update({
                where: { id: body.caseId },
                data: { status: 'BORROWER_CONTACTED' },
            });
        }
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'COMMUNICATION_DISPATCHED',
            entityType: 'Communication',
            entityId: comm.id,
            metadata: { channel: body.channel, isSimulated: dispatch.isSimulated, provider: dispatch.provider },
        });
        return res.status(201).json({ communication: comm, dispatch });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id', async (req, res, next) => {
    try {
        const comm = await prisma_1.prisma.communication.findUnique({
            where: { id: String(req.params.id) },
            include: { customer: true, recoveryCase: true },
        });
        if (!comm || comm.customer.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Communication record not found', 404);
        }
        return res.json({ communication: comm });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=communications.js.map