"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', async (req, res, next) => {
    try {
        const agents = await prisma_1.prisma.user.findMany({
            where: {
                organizationId: req.user.organizationId,
                deletedAt: null,
                role: { key: 'FIELD_AGENT' },
            },
            include: {
                agentProfile: { include: { region: true } },
                branch: true,
                manager: { select: { id: true, fullName: true } },
                assignedCases: {
                    include: {
                        payments: { where: { status: 'SUCCESSFUL' } },
                        promises: true,
                        fieldVisits: true,
                    },
                },
            },
        });
        const formatted = agents.map((a) => {
            const casesCount = a.assignedCases.length;
            const completedVisits = a.assignedCases.reduce((acc, c) => acc + c.fieldVisits.filter((v) => v.status === 'CHECKED_OUT').length, 0);
            const verifiedPayments = a.assignedCases.reduce((acc, c) => acc + c.payments.length, 0);
            const recoveredAmount = a.assignedCases.reduce((acc, c) => acc + c.payments.reduce((s, p) => s + Number(p.amount), 0), 0);
            const totalPromises = a.assignedCases.reduce((acc, c) => acc + c.promises.length, 0);
            const fulfilledPromises = a.assignedCases.reduce((acc, c) => acc + c.promises.filter((p) => p.status === 'FULFILLED').length, 0);
            const ptpRate = totalPromises > 0 ? Math.round((fulfilledPromises / totalPromises) * 100) : 0;
            return {
                id: a.id,
                agentCode: a.agentProfile?.agentCode || 'AGT',
                fullName: a.fullName,
                email: a.email,
                phone: a.phone,
                isActive: a.isActive,
                isAvailable: a.agentProfile?.isAvailable ?? true,
                manager: a.manager,
                branch: a.branch,
                region: a.agentProfile?.region || null,
                assignedPinCodes: a.agentProfile?.assignedPinCodes || [],
                maxCaseCapacity: a.agentProfile?.maxCaseCapacity ?? 25,
                currentWorkload: casesCount,
                completedVisits,
                verifiedPayments,
                recoveredAmount,
                ptpFulfillmentRate: ptpRate,
                interactionQuality: Number(a.agentProfile?.interactionQuality ?? 92),
                complianceIncidents: a.agentProfile?.complianceIncidents ?? 0,
            };
        });
        formatted.sort((a, b) => b.recoveredAmount - a.recoveredAmount);
        return res.json({ agents: formatted });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            fullName: zod_1.z.string().min(2),
            email: zod_1.z.string().email(),
            phone: zod_1.z.string().min(10),
            password: zod_1.z.string().min(8).default('RecoverIQ@2026'),
            assignedPinCodes: zod_1.z.array(zod_1.z.string()).min(1),
            maxCaseCapacity: zod_1.z.number().int().min(5).max(100).default(25),
        })
            .parse(req.body);
        const dup = await prisma_1.prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
        if (dup)
            throw new errors_1.AppError('Agent email already exists', 409);
        const role = await prisma_1.prisma.role.findUnique({ where: { key: 'FIELD_AGENT' } });
        if (!role)
            throw new errors_1.AppError('FIELD_AGENT role not configured', 500);
        const passwordHash = await bcryptjs_1.default.hash(body.password, 10);
        const created = await prisma_1.prisma.user.create({
            data: {
                organizationId: req.user.organizationId,
                roleId: role.id,
                managerId: req.user.userId,
                email: body.email.toLowerCase(),
                passwordHash,
                fullName: body.fullName,
                phone: body.phone,
                agentProfile: {
                    create: {
                        agentCode: `AGT-${Date.now().toString().slice(-4)}`,
                        assignedPinCodes: body.assignedPinCodes,
                        maxCaseCapacity: body.maxCaseCapacity,
                    },
                },
            },
            include: { agentProfile: true },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'AGENT_CREATED',
            entityType: 'User',
            entityId: created.id,
            metadata: { fullName: created.fullName, pins: body.assignedPinCodes },
        });
        return res.status(201).json({ agent: created });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            isActive: zod_1.z.boolean().optional(),
            isAvailable: zod_1.z.boolean().optional(),
            assignedPinCodes: zod_1.z.array(zod_1.z.string()).optional(),
            maxCaseCapacity: zod_1.z.number().int().optional(),
        })
            .parse(req.body);
        if (body.isActive !== undefined) {
            await prisma_1.prisma.user.update({ where: { id: String(req.params.id) }, data: { isActive: body.isActive } });
        }
        const profile = await prisma_1.prisma.agentProfile.update({
            where: { userId: String(req.params.id) },
            data: {
                ...(body.isAvailable !== undefined ? { isAvailable: body.isAvailable } : {}),
                ...(body.assignedPinCodes ? { assignedPinCodes: body.assignedPinCodes } : {}),
                ...(body.maxCaseCapacity !== undefined ? { maxCaseCapacity: body.maxCaseCapacity } : {}),
            },
        });
        return res.json({ profile });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id/performance', async (req, res, next) => {
    try {
        const agentId = req.params.id === 'me' ? req.user.userId : String(req.params.id);
        if (req.user.role === 'FIELD_AGENT' && agentId !== req.user.userId) {
            throw new errors_1.AppError('Agents may only view their own performance metrics', 403);
        }
        const [cases, visits, promises, payments, profile] = await Promise.all([
            prisma_1.prisma.recoveryCase.findMany({ where: { assignedAgentId: agentId } }),
            prisma_1.prisma.fieldVisit.findMany({ where: { agentId }, orderBy: { createdAt: 'desc' } }),
            prisma_1.prisma.promiseToPay.findMany({ where: { recordedById: agentId } }),
            prisma_1.prisma.payment.findMany({
                where: { recoveryCase: { assignedAgentId: agentId }, status: 'SUCCESSFUL' },
            }),
            prisma_1.prisma.agentProfile.findUnique({ where: { userId: agentId } }),
        ]);
        const recoveredAmount = payments.reduce((sum, p) => sum + Number(p.amount), 0);
        const fulfilledPromises = promises.filter((p) => p.status === 'FULFILLED').length;
        return res.json({
            performance: {
                casesAssigned: cases.length,
                resolvedCases: cases.filter((c) => c.status === 'CASE_RESOLVED').length,
                visitsCompleted: visits.filter((v) => v.status === 'CHECKED_OUT').length,
                pendingVisits: visits.filter((v) => v.status === 'SCHEDULED' || v.status === 'CHECKED_IN').length,
                verifiedPaymentsCount: payments.length,
                recoveredAmount,
                promisesRecorded: promises.length,
                promiseFulfillmentRate: promises.length > 0 ? Math.round((fulfilledPromises / promises.length) * 100) : 0,
                interactionQuality: Number(profile?.interactionQuality ?? 94),
                complianceIncidents: profile?.complianceIncidents ?? 0,
            },
            recentVisits: visits.slice(0, 10),
        });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=agents.js.map