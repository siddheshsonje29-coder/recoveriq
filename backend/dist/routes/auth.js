"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const errors_1 = require("../utils/errors");
const jwt_1 = require("../utils/jwt");
const auth_1 = require("../middleware/auth");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
const loginSchema = zod_1.z.object({
    email: zod_1.z.string().email(),
    password: zod_1.z.string().min(6),
    rememberMe: zod_1.z.boolean().optional(),
});
router.post('/login', async (req, res, next) => {
    try {
        const body = loginSchema.parse(req.body);
        const user = await prisma_1.prisma.user.findUnique({
            where: { email: body.email.toLowerCase().trim() },
            include: { role: true, organization: true, branch: true, agentProfile: true },
        });
        if (!user || !user.isActive || user.deletedAt) {
            throw new errors_1.AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
        }
        const valid = await bcryptjs_1.default.compare(body.password, user.passwordHash);
        if (!valid) {
            await (0, auditService_1.recordAuditLog)({
                organizationId: user.organizationId,
                actorId: user.id,
                actorEmail: user.email,
                actorRole: user.role.key,
                action: 'AUTH_LOGIN_FAILED',
                entityType: 'User',
                entityId: user.id,
                ipAddress: req.ip,
            });
            throw new errors_1.AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
        }
        const accessToken = (0, jwt_1.signAccessToken)({
            userId: user.id,
            email: user.email,
            role: user.role.key,
            organizationId: user.organizationId,
            fullName: user.fullName,
        });
        const { raw: refreshToken, hash: tokenHash } = (0, jwt_1.generateRefreshToken)();
        const expiresInDays = body.rememberMe ? 30 : 7;
        await prisma_1.prisma.refreshToken.create({
            data: {
                userId: user.id,
                tokenHash,
                expiresAt: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000),
            },
        });
        await prisma_1.prisma.user.update({
            where: { id: user.id },
            data: { lastLoginAt: new Date() },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: user.organizationId,
            actorId: user.id,
            actorEmail: user.email,
            actorRole: user.role.key,
            action: 'AUTH_LOGIN_SUCCESS',
            entityType: 'User',
            entityId: user.id,
            ipAddress: req.ip,
        });
        return res.json({
            accessToken,
            refreshToken,
            user: {
                id: user.id,
                email: user.email,
                fullName: user.fullName,
                phone: user.phone,
                role: user.role.key,
                roleName: user.role.name,
                organizationId: user.organizationId,
                organizationName: user.organization.name,
                branch: user.branch,
                agentProfile: user.agentProfile,
            },
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/refresh', async (req, res, next) => {
    try {
        const { refreshToken } = zod_1.z.object({ refreshToken: zod_1.z.string().min(10) }).parse(req.body);
        const tokenHash = (0, jwt_1.hashToken)(refreshToken);
        const record = await prisma_1.prisma.refreshToken.findUnique({
            where: { tokenHash },
            include: { user: { include: { role: true } } },
        });
        if (!record || record.revokedAt || record.expiresAt < new Date() || !record.user.isActive) {
            throw new errors_1.AppError('Invalid or expired refresh token', 401, 'REFRESH_INVALID');
        }
        const accessToken = (0, jwt_1.signAccessToken)({
            userId: record.user.id,
            email: record.user.email,
            role: record.user.role.key,
            organizationId: record.user.organizationId,
            fullName: record.user.fullName,
        });
        return res.json({ accessToken });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/logout', auth_1.authenticate, async (req, res, next) => {
    try {
        const { refreshToken } = req.body || {};
        if (typeof refreshToken === 'string' && refreshToken.length > 0) {
            await prisma_1.prisma.refreshToken.updateMany({
                where: { tokenHash: (0, jwt_1.hashToken)(refreshToken) },
                data: { revokedAt: new Date() },
            });
        }
        if (req.user) {
            await (0, auditService_1.recordAuditLog)({
                organizationId: req.user.organizationId,
                actorId: req.user.userId,
                actorEmail: req.user.email,
                actorRole: req.user.role,
                action: 'AUTH_LOGOUT',
                entityType: 'User',
                entityId: req.user.userId,
                ipAddress: req.ip,
            });
        }
        return res.json({ message: 'Logged out successfully' });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/me', auth_1.authenticate, async (req, res, next) => {
    try {
        const user = await prisma_1.prisma.user.findUnique({
            where: { id: req.user.userId },
            include: { role: true, organization: true, branch: true, agentProfile: true },
        });
        if (!user)
            throw new errors_1.AppError('User not found', 404);
        return res.json({
            id: user.id,
            email: user.email,
            fullName: user.fullName,
            phone: user.phone,
            role: user.role.key,
            roleName: user.role.name,
            organizationId: user.organizationId,
            organizationName: user.organization.name,
            branch: user.branch,
            agentProfile: user.agentProfile,
        });
    }
    catch (err) {
        return next(err);
    }
});
router.post('/forgot-password', async (req, res, next) => {
    try {
        const { email } = zod_1.z.object({ email: zod_1.z.string().email() }).parse(req.body);
        return res.json({
            message: `If an account exists for ${email}, password reset instructions have been queued (demo simulation mode).`,
        });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=auth.js.map