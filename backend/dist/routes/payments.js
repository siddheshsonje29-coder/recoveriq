"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const crypto_1 = __importDefault(require("crypto"));
const express_1 = require("express");
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const env_1 = require("../config/env");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const sockets_1 = require("../sockets");
const router = (0, express_1.Router)();
// Signed webhook endpoint (before authenticate middleware so Razorpay webhook can post directly)
router.post('/webhook', async (req, res, next) => {
    try {
        const signature = req.headers['x-razorpay-signature'];
        const rawBody = JSON.stringify(req.body);
        const expected = crypto_1.default
            .createHmac('sha256', env_1.env.razorpayWebhookSecret)
            .update(rawBody)
            .digest('hex');
        if (!signature || signature !== expected) {
            throw new errors_1.AppError('Invalid payment webhook signature', 401, 'INVALID_WEBHOOK_SIGNATURE');
        }
        const { gatewayOrderId, gatewayPaymentId, status } = req.body;
        if (!gatewayOrderId)
            throw new errors_1.AppError('Missing gatewayOrderId', 400);
        const payment = await prisma_1.prisma.payment.findFirst({ where: { gatewayOrderId } });
        if (!payment)
            throw new errors_1.AppError('Payment order not found', 404);
        if (payment.status === 'SUCCESSFUL') {
            return res.json({ status: 'ALREADY_VERIFIED_IDEMPOTENT' });
        }
        if (status === 'captured') {
            await settleVerifiedPayment(payment.id, gatewayPaymentId || `pay_wh_${Date.now()}`, signature, null);
        }
        return res.json({ received: true });
    }
    catch (err) {
        return next(err);
    }
});
router.use(auth_1.authenticate);
async function settleVerifiedPayment(paymentId, gatewayPaymentId, gatewaySignature, verifierUserId) {
    return prisma_1.prisma.$transaction(async (tx) => {
        const payment = await tx.payment.findUnique({
            where: { id: paymentId },
            include: { loanAccount: true, recoveryCase: true },
        });
        if (!payment)
            throw new errors_1.AppError('Payment record not found', 404);
        // Idempotency guard inside DB transaction
        if (payment.status === 'SUCCESSFUL') {
            return { payment, alreadyVerified: true };
        }
        const receiptNumber = payment.receiptNumber || `RCPT-RIQ-${Date.now().toString().slice(-7)}`;
        const updatedPayment = await tx.payment.update({
            where: { id: payment.id },
            data: {
                status: client_1.PaymentStatus.SUCCESSFUL,
                gatewayPaymentId,
                gatewaySignature,
                receiptNumber,
                verifiedById: verifierUserId,
                verifiedAt: new Date(),
            },
        });
        const payDecimal = new client_1.Prisma.Decimal(payment.amount.toString());
        const currentOutstanding = new client_1.Prisma.Decimal(payment.loanAccount.outstandingAmount.toString());
        const currentOverdue = new client_1.Prisma.Decimal(payment.loanAccount.overdueAmount.toString());
        const newOutstanding = client_1.Prisma.Decimal.max(new client_1.Prisma.Decimal(0), currentOutstanding.sub(payDecimal));
        const newOverdue = client_1.Prisma.Decimal.max(new client_1.Prisma.Decimal(0), currentOverdue.sub(payDecimal));
        const isFullyCleared = newOverdue.equals(0);
        await tx.loanAccount.update({
            where: { id: payment.loanAccountId },
            data: {
                outstandingAmount: newOutstanding,
                overdueAmount: newOverdue,
                lastPaymentDate: new Date(),
                dpd: isFullyCleared ? 0 : payment.loanAccount.dpd,
                missedEmiCount: isFullyCleared ? 0 : Math.max(0, payment.loanAccount.missedEmiCount - 1),
                contractualStatus: isFullyCleared ? 'CURRENT' : payment.loanAccount.contractualStatus,
            },
        });
        // Fulfill active Promises-to-Pay only after verified payment
        await tx.promiseToPay.updateMany({
            where: {
                loanAccountId: payment.loanAccountId,
                status: { in: ['ACTIVE', 'PENDING_CONFIRMATION'] },
            },
            data: {
                status: 'FULFILLED',
                customerConfirmed: true,
                verifiedPaymentId: payment.id,
            },
        });
        if (payment.caseId) {
            await tx.recoveryCase.update({
                where: { id: payment.caseId },
                data: {
                    status: isFullyCleared ? 'CASE_RESOLVED' : 'PAYMENT_VERIFIED',
                    ...(isFullyCleared
                        ? { closedAt: new Date(), closureReason: `Verified test payment (${receiptNumber})` }
                        : {}),
                },
            });
        }
        return { payment: updatedPayment, alreadyVerified: false, newOutstanding: Number(newOutstanding), newOverdue: Number(newOverdue) };
    });
}
router.get('/', async (req, res, next) => {
    try {
        const where = {
            customer: { organizationId: req.user.organizationId },
        };
        if (req.user.role === 'FIELD_AGENT') {
            where.recoveryCase = { assignedAgentId: req.user.userId };
        }
        const payments = await prisma_1.prisma.payment.findMany({
            where,
            include: {
                customer: { select: { id: true, fullName: true, externalCustomerId: true, phone: true } },
                loanAccount: { select: { id: true, loanAccountNumber: true, outstandingAmount: true, overdueAmount: true } },
                recoveryCase: { select: { id: true, caseNumber: true, status: true } },
            },
            orderBy: { initiatedAt: 'desc' },
            take: 100,
        });
        return res.json({
            payments: payments.map((p) => ({
                ...p,
                amount: Number(p.amount),
                loanAccount: {
                    ...p.loanAccount,
                    outstandingAmount: Number(p.loanAccount.outstandingAmount),
                    overdueAmount: Number(p.loanAccount.overdueAmount),
                },
            })),
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/create-order', async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            customerId: zod_1.z.string().uuid(),
            loanAccountId: zod_1.z.string().uuid(),
            caseId: zod_1.z.string().uuid().optional(),
            amount: zod_1.z.number().positive(),
            paymentMethod: zod_1.z.nativeEnum(client_1.PaymentMethod).default('RAZORPAY_TEST'),
            idempotencyKey: zod_1.z.string().optional(),
        })
            .parse(req.body);
        const idemKey = body.idempotencyKey || `idem-${body.loanAccountId}-${Date.now()}`;
        const existingIdem = await prisma_1.prisma.payment.findUnique({ where: { idempotencyKey: idemKey } });
        if (existingIdem) {
            return res.json({ payment: { ...existingIdem, amount: Number(existingIdem.amount) }, deduplicated: true });
        }
        const loan = await prisma_1.prisma.loanAccount.findUnique({ where: { id: body.loanAccountId } });
        if (!loan || loan.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Loan account not found', 404);
        }
        const gatewayOrderId = `order_test_${crypto_1.default.randomBytes(6).toString('hex')}`;
        const txnRef = `TXN-RIQ-${Date.now().toString().slice(-7)}`;
        // Deterministic demo signature token so test-mode UI can complete signed verification
        const demoSecret = env_1.env.razorpayKeySecret || env_1.env.razorpayWebhookSecret;
        const simulatedGatewayPaymentId = `pay_test_${crypto_1.default.randomBytes(6).toString('hex')}`;
        const expectedTestSignature = crypto_1.default
            .createHmac('sha256', demoSecret)
            .update(`${gatewayOrderId}|${simulatedGatewayPaymentId}`)
            .digest('hex');
        const payment = await prisma_1.prisma.payment.create({
            data: {
                customerId: body.customerId,
                loanAccountId: body.loanAccountId,
                caseId: body.caseId || null,
                transactionReference: txnRef,
                idempotencyKey: idemKey,
                amount: body.amount,
                paymentMethod: body.paymentMethod,
                status: 'INITIATED',
                isTestPayment: true,
                gatewayOrderId,
            },
        });
        if (body.caseId) {
            await prisma_1.prisma.recoveryCase.update({
                where: { id: body.caseId },
                data: { status: 'PAYMENT_INITIATED' },
            });
        }
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'PAYMENT_ORDER_INITIATED',
            entityType: 'Payment',
            entityId: payment.id,
            metadata: { amount: body.amount, gatewayOrderId, isTestPayment: true },
        });
        (0, sockets_1.emitScopedEvent)('payment.initiated', {
            organizationId: req.user.organizationId,
            payload: { paymentId: payment.id, amount: body.amount, gatewayOrderId, isTestPayment: true },
        });
        return res.status(201).json({
            payment: { ...payment, amount: Number(payment.amount) },
            checkout: {
                mode: env_1.env.razorpayKeyId ? 'RAZORPAY_TEST_API' : 'RAZORPAY_TEST_SIMULATION',
                keyId: env_1.env.razorpayKeyId || 'rzp_test_recoveriq_demo',
                gatewayOrderId,
                amountPaise: Math.round(body.amount * 100),
                currency: 'INR',
                testVerificationBundle: {
                    gatewayPaymentId: simulatedGatewayPaymentId,
                    gatewaySignature: expectedTestSignature,
                },
                paymentLinkUrl: `${env_1.env.frontendUrl}/pay/test/${gatewayOrderId}`,
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/verify', async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            paymentId: zod_1.z.string().uuid(),
            gatewayOrderId: zod_1.z.string().min(4),
            gatewayPaymentId: zod_1.z.string().min(4),
            gatewaySignature: zod_1.z.string().min(8),
            simulateFailure: zod_1.z.boolean().optional(),
        })
            .parse(req.body);
        const existing = await prisma_1.prisma.payment.findUnique({
            where: { id: body.paymentId },
            include: { recoveryCase: true },
        });
        if (!existing)
            throw new errors_1.AppError('Payment not found', 404);
        if (body.simulateFailure) {
            const failed = await prisma_1.prisma.payment.update({
                where: { id: existing.id },
                data: { status: 'FAILED', failureReason: 'Simulated gateway test failure' },
            });
            (0, sockets_1.emitScopedEvent)('payment.failed', {
                organizationId: req.user.organizationId,
                assignedAgentId: existing.recoveryCase?.assignedAgentId,
                payload: { paymentId: failed.id, amount: Number(failed.amount) },
            });
            return res.status(400).json({ error: 'Test payment marked FAILED as requested', payment: failed });
        }
        if (existing.gatewayOrderId !== body.gatewayOrderId) {
            throw new errors_1.AppError('Order ID mismatch; payment verification rejected', 400, 'ORDER_MISMATCH');
        }
        const secret = env_1.env.razorpayKeySecret || env_1.env.razorpayWebhookSecret;
        const expectedSignature = crypto_1.default
            .createHmac('sha256', secret)
            .update(`${body.gatewayOrderId}|${body.gatewayPaymentId}`)
            .digest('hex');
        if (body.gatewaySignature !== expectedSignature) {
            await (0, auditService_1.recordAuditLog)({
                organizationId: req.user.organizationId,
                actorId: req.user.userId,
                actorEmail: req.user.email,
                actorRole: req.user.role,
                action: 'PAYMENT_SIGNATURE_REJECTED',
                entityType: 'Payment',
                entityId: existing.id,
                metadata: { gatewayOrderId: body.gatewayOrderId },
            });
            throw new errors_1.AppError('Payment signature verification failed. Balance not modified.', 400, 'INVALID_SIGNATURE');
        }
        const result = await settleVerifiedPayment(existing.id, body.gatewayPaymentId, body.gatewaySignature, req.user.userId);
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'PAYMENT_VERIFIED',
            entityType: 'Payment',
            entityId: existing.id,
            metadata: {
                amount: Number(existing.amount),
                gatewayPaymentId: body.gatewayPaymentId,
                receiptNumber: result.payment.receiptNumber,
                isTestPayment: true,
            },
        });
        (0, sockets_1.emitScopedEvent)('payment.verified', {
            organizationId: req.user.organizationId,
            assignedAgentId: existing.recoveryCase?.assignedAgentId,
            assignedManagerId: existing.recoveryCase?.assignedManagerId,
            payload: {
                paymentId: result.payment.id,
                amount: Number(result.payment.amount),
                receiptNumber: result.payment.receiptNumber,
                caseId: existing.caseId,
            },
        });
        return res.json({
            verified: true,
            isTestPayment: true,
            alreadyVerified: result.alreadyVerified,
            payment: { ...result.payment, amount: Number(result.payment.amount) },
            newOutstanding: result.newOutstanding,
            newOverdue: result.newOverdue,
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/:id/reconcile', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z.object({ referenceNote: zod_1.z.string().min(4) }).parse(req.body);
        const existing = await prisma_1.prisma.payment.findUnique({ where: { id: String(req.params.id) } });
        if (!existing)
            throw new errors_1.AppError('Payment not found', 404);
        const result = await settleVerifiedPayment(existing.id, `manual_recon_${Date.now()}`, `manual_by_${req.user.userId}`, req.user.userId);
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'PAYMENT_MANUALLY_RECONCILED',
            entityType: 'Payment',
            entityId: existing.id,
            metadata: { referenceNote: body.referenceNote },
        });
        return res.json({ verified: true, payment: { ...result.payment, amount: Number(result.payment.amount) } });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id/receipt', async (req, res, next) => {
    try {
        const payment = await prisma_1.prisma.payment.findUnique({
            where: { id: String(req.params.id) },
            include: {
                customer: true,
                loanAccount: true,
                verifiedBy: { select: { fullName: true } },
            },
        });
        if (!payment || payment.customer.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Payment not found', 404);
        }
        return res.json({
            receipt: {
                receiptNumber: payment.receiptNumber || `PENDING-${payment.transactionReference}`,
                transactionReference: payment.transactionReference,
                status: payment.status,
                isTestPayment: payment.isTestPayment,
                amount: Number(payment.amount),
                paymentMethod: payment.paymentMethod,
                gatewayOrderId: payment.gatewayOrderId,
                gatewayPaymentId: payment.gatewayPaymentId,
                verifiedAt: payment.verifiedAt,
                verifiedBy: payment.verifiedBy?.fullName || 'Verified Gateway Webhook',
                customerName: payment.customer.fullName,
                customerId: payment.customer.externalCustomerId,
                loanAccountNumber: payment.loanAccount.loanAccountNumber,
                remainingOutstanding: Number(payment.loanAccount.outstandingAmount),
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=payments.js.map