import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { classifyDelinquency } from '../services/dpdService';

const router = Router();
router.use(authenticate);

router.get('/', async (req: AuthenticatedRequest, res, next) => {
  try {
    const where: Record<string, unknown> = {
      organizationId: req.user!.organizationId,
      deletedAt: null,
    };
    if (req.user!.role === 'FIELD_AGENT') {
      where.recoveryCases = { some: { assignedAgentId: req.user!.userId } };
    }

    const loans = await prisma.loanAccount.findMany({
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
        classification: classifyDelinquency(l.dpd, l.missedEmiCount),
      })),
    });
  } catch (err) {
    return next(err);
  }
});

router.post('/', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        customerId: z.string().uuid(),
        loanAccountNumber: z.string().min(4),
        loanType: z.string(),
        principalAmount: z.number().positive(),
        outstandingAmount: z.number().nonnegative(),
        emiAmount: z.number().positive(),
        dueDate: z.string(),
        dpd: z.number().int().nonnegative().default(0),
        missedEmiCount: z.number().int().nonnegative().default(0),
      })
      .parse(req.body);

    const existing = await prisma.loanAccount.findUnique({ where: { loanAccountNumber: body.loanAccountNumber } });
    if (existing) throw new AppError('Loan account number already exists', 409);

    const loan = await prisma.loanAccount.create({
      data: {
        organizationId: req.user!.organizationId,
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
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', async (req: AuthenticatedRequest, res, next) => {
  try {
    const loan = await prisma.loanAccount.findUnique({
      where: { id: String(req.params.id) },
      include: {
        customer: true,
        installments: { orderBy: { installmentNo: 'asc' } },
        payments: { orderBy: { initiatedAt: 'desc' } },
        recoveryCases: true,
      },
    });
    if (!loan || loan.organizationId !== req.user!.organizationId) {
      throw new AppError('Loan account not found', 404);
    }
    return res.json({
      loan: {
        ...loan,
        principalAmount: Number(loan.principalAmount),
        outstandingAmount: Number(loan.outstandingAmount),
        overdueAmount: Number(loan.overdueAmount),
        emiAmount: Number(loan.emiAmount),
        classification: classifyDelinquency(loan.dpd, loan.missedEmiCount),
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
