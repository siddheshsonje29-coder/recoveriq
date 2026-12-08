"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const client_1 = require("@prisma/client");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const errors_1 = require("../utils/errors");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const users = await prisma_1.prisma.user.findMany({
            where: { organizationId: req.user.organizationId, deletedAt: null },
            include: { role: true, branch: true, agentProfile: true },
            orderBy: { createdAt: 'desc' },
        });
        return res.json({
            users: users.map((u) => ({
                id: u.id,
                email: u.email,
                fullName: u.fullName,
                phone: u.phone,
                role: u.role.key,
                roleName: u.role.name,
                branch: u.branch,
                isActive: u.isActive,
                lastLoginAt: u.lastLoginAt,
                agentProfile: u.agentProfile,
                createdAt: u.createdAt,
            })),
        });
    }
    catch (err) {
        return next(err);
    }
});
const createUserSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(8),
    fullName: zod_1.z.string().min(2),
    phone: zod_1.z.string().optional(),
    role: zod_1.z.nativeEnum(client_1.RoleKey),
    branchId: zod_1.z.string().uuid().optional(),
    managerId: zod_1.z.string().uuid().optional(),
});
router.post('/', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN'), async (req, res, next) => {
    try {
        const body = createUserSchema.parse(req.body);
        const existing = await prisma_1.prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
        if (existing)
            throw new errors_1.AppError('User with this email already exists', 409, 'DUPLICATE_EMAIL');
        const role = await prisma_1.prisma.role.findUnique({ where: { key: body.role } });
        if (!role)
            throw new errors_1.AppError('Invalid role', 400);
        const passwordHash = await bcryptjs_1.default.hash(body.password, 10);
        const user = await prisma_1.prisma.user.create({
            data: {
                organizationId: req.user.organizationId,
                roleId: role.id,
                branchId: body.branchId || null,
                managerId: body.managerId || null,
                email: body.email.toLowerCase(),
                passwordHash,
                fullName: body.fullName,
                phone: body.phone || null,
            },
            include: { role: true },
        });
        if (body.role === 'FIELD_AGENT') {
            await prisma_1.prisma.agentProfile.create({
                data: {
                    userId: user.id,
                    agentCode: `AGT-${Date.now().toString().slice(-5)}`,
                    assignedPinCodes: ['400001'],
                },
            });
        }
        const updated = user;
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'USER_CREATED',
            entityType: 'User',
            entityId: user.id,
            metadata: { email: user.email, role: body.role },
        });
        return res.status(201).json({
            user: {
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                role: user.role.key,
                isActive: user.isActive,
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN'), async (req, res, next) => {
    try {
        const body = zod_1.z
            .object({
            fullName: zod_1.z.string().min(2).optional(),
            phone: zod_1.z.string().optional(),
            isActive: zod_1.z.boolean().optional(),
            role: zod_1.z.nativeEnum(client_1.RoleKey).optional(),
        })
            .parse(req.body);
        let roleId;
        if (body.role) {
            const r = await prisma_1.prisma.role.findUnique({ where: { key: body.role } });
            if (!r)
                throw new errors_1.AppError('Role not found', 404);
            roleId = r.id;
        }
        const user = await prisma_1.prisma.user.update({
            where: { id: String(req.params.id) },
            data: {
                ...(body.fullName ? { fullName: body.fullName } : {}),
                ...(body.phone !== undefined ? { phone: body.phone } : {}),
                ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
                ...(roleId ? { roleId } : {}),
            },
            include: { role: true },
        });
        const updated = user;
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'USER_UPDATED',
            entityType: 'User',
            entityId: updated.id,
            metadata: body,
        });
        return res.json({
            user: {
                id: updated.id,
                email: updated.email,
                fullName: updated.fullName,
                role: updated.role.key,
                isActive: updated.isActive,
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: String(req.params.id) },
            include: { role: true, branch: true, agentProfile: true },
        });
        if (!user)
            throw new errors_1.AppError('User not found', 404);
        return res.json({
            user: {
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                phone: user.phone,
                role: user.role.key,
                isActive: user.isActive,
                branch: user.branch,
                agentProfile: user.agentProfile,
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=users.js.map