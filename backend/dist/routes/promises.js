"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const sockets_1 = require("../sockets");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', async (req, res, next) => {
    try {
        const status = String(req.query.status || '').trim();
        const where = {
            customer: { organizationId: req.user.organizationId },
        };
        if (req.user.role === 'FIELD_AGENT') {
            where.recoveryCase = { assignedAgentId: req.user.userId };
        }
        if (status) {
            where.status = status;
        }
        const promises = await prisma_1.prisma.promiseToPay.findMany({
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
    }
    catch (err) {
        return next(err);
    }
});
router.post('/', async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            customerId: zod_1.z.string().uuid(),
            loanAccountId: zod_1.z.string().uuid(),
            caseId: zod_1.z.string().uuid().optional(),
            promisedAmount: zod_1.z.number().positive(),
            promisedDate: zod_1.z.string(),
            promiseSource: zod_1.z.string().default('AGENT_ENTRY'),
            customerConfirmed: zod_1.z.boolean().default(false),
            notes: zod_1.z.string().optional(),
        })
            .parse(req.body);
        const promisedDate = new Date(body.promisedDate);
        const ptp = await prisma_1.prisma.promiseToPay.create({
            data: {
                customerId: body.customerId,
                loanAccountId: body.loanAccountId,
                caseId: body.caseId || null,
                recordedById: req.user.userId,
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
            await prisma_1.prisma.recoveryCase.update({
                where: { id: body.caseId },
                data: { status: 'PROMISE_OR_FOLLOWUP', nextFollowUpAt: promisedDate },
            });
        }
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'PROMISE_TO_PAY_CREATED',
            entityType: 'PromiseToPay',
            entityId: ptp.id,
            metadata: { promisedAmount: body.promisedAmount, promisedDate: body.promisedDate },
        });
        (0, sockets_1.emitScopedEvent)('promise.created', {
            organizationId: req.user.organizationId,
            payload: { promiseId: ptp.id, customerId: body.customerId, promisedAmount: body.promisedAmount },
        });
        return res.status(201).json({ promise: { ...ptp, promisedAmount: Number(ptp.promisedAmount) } });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/:id', async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            promisedAmount: zod_1.z.number().positive().optional(),
            promisedDate: zod_1.z.string().optional(),
            status: zod_1.z.enum(['PENDING_CONFIRMATION', 'ACTIVE', 'BROKEN', 'CANCELLED', 'RESCHEDULED']).optional(),
            notes: zod_1.z.string().optional(),
        })
            .parse(req.body);
        // Crucial business rule: Never mark a promise FULFILLED via manual edit without verified payment
        const updated = await prisma_1.prisma.promiseToPay.update({
            where: { id: String(req.params.id) },
            data: {
                ...(body.promisedAmount ? { promisedAmount: body.promisedAmount } : {}),
                ...(body.promisedDate ? { promisedDate: new Date(body.promisedDate), followUpDate: new Date(body.promisedDate) } : {}),
                ...(body.status ? { status: body.status } : {}),
                ...(body.notes !== undefined ? { notes: body.notes } : {}),
            },
        });
        if (body.status === 'BROKEN') {
            (0, sockets_1.emitScopedEvent)('promise.broken', {
                organizationId: req.user.organizationId,
                payload: { promiseId: updated.id, customerId: updated.customerId },
            });
        }
        return res.json({ promise: { ...updated, promisedAmount: Number(updated.promisedAmount) } });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/:id/confirm', async (req, res, next) => {
    try {
        const existing = await prisma_1.prisma.promiseToPay.findUnique({ where: { id: String(req.params.id) } });
        if (!existing)
            throw new errors_1.AppError('Promise-to-Pay record not found', 404);
        const confirmed = await prisma_1.prisma.promiseToPay.update({
            where: { id: existing.id },
            data: { customerConfirmed: true, status: 'ACTIVE' },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'PROMISE_TO_PAY_CONFIRMED',
            entityType: 'PromiseToPay',
            entityId: confirmed.id,
        });
        return res.json({ promise: { ...confirmed, promisedAmount: Number(confirmed.promisedAmount) } });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=promises.js.map