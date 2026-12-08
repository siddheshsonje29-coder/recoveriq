"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const dpdService_1 = require("../services/dpdService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', async (req, res, next) => {
    try {
        const where = {
            organizationId: req.user.organizationId,
            deletedAt: null,
        };
        if (req.user.role === 'FIELD_AGENT') {
            where.recoveryCases = { some: { assignedAgentId: req.user.userId } };
        }
        const loans = await prisma_1.prisma.loanAccount.findMany({
            where,
            include: { customer: { select: { id: true, fullName: true, externalCustomerId: true, city: true, state: true } } },
            orderBy: { dpd: 'desc' },
            take: 100,
        });
        return res.json({
            loans: loans.map((l) => ({
                ...l,
                principalAmount: Number(l.principalAmount),
                outstandingAmount: Number(l.outstandingAmount),
                overdueAmount: Number(l.overdueAmount),
                emiAmount: Number(l.emiAmount),
                classification: (0, dpdService_1.classifyDelinquency)(l.dpd, l.missedEmiCount),
            })),
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            customerId: zod_1.z.string().uuid(),
            loanAccountNumber: zod_1.z.string().min(4),
            loanType: zod_1.z.string(),
            principalAmount: zod_1.z.number().positive(),
            outstandingAmount: zod_1.z.number().nonnegative(),
            emiAmount: zod_1.z.number().positive(),
            dueDate: zod_1.z.string(),
            dpd: zod_1.z.number().int().nonnegative().default(0),
            missedEmiCount: zod_1.z.number().int().nonnegative().default(0),
        })
            .parse(req.body);
        const existing = await prisma_1.prisma.loanAccount.findUnique({ where: { loanAccountNumber: body.loanAccountNumber } });
        if (existing)
            throw new errors_1.AppError('Loan account number already exists', 409);
        const loan = await prisma_1.prisma.loanAccount.create({
            data: {
                organizationId: req.user.organizationId,
                customerId: body.customerId,
                loanAccountNumber: body.loanAccountNumber,
                loanType: body.loanType,
                principalAmount: body.principalAmount,
                outstandingAmount: body.outstandingAmount,
                overdueAmount: body.dpd > 0 ? Math.min(body.outstandingAmount, body.emiAmount) : 0,
                emiAmount: body.emiAmount,
                dueDate: new Date(body.dueDate),
                dpd: body.dpd,
                missedEmiCount: body.missedEmiCount,
            },
        });
        return res.status(201).json({ loan });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id', async (req, res, next) => {
    try {
        const loan = await prisma_1.prisma.loanAccount.findUnique({
            where: { id: String(req.params.id) },
            include: {
                customer: true,
                installments: { orderBy: { installmentNo: 'asc' } },
                payments: { orderBy: { initiatedAt: 'desc' } },
                recoveryCases: true,
            },
        });
        if (!loan || loan.organizationId !== req.user.organizationId) {
            throw new errors_1.AppError('Loan account not found', 404);
        }
        return res.json({
            loan: {
                ...loan,
                principalAmount: Number(loan.principalAmount),
                outstandingAmount: Number(loan.outstandingAmount),
                overdueAmount: Number(loan.overdueAmount),
                emiAmount: Number(loan.emiAmount),
                classification: (0, dpdService_1.classifyDelinquency)(loan.dpd, loan.missedEmiCount),
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=loans.js.map