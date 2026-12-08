"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const express_1 = require("express");
const zod_1 = require("zod");
const prisma_1 = require("../config/prisma");
const auth_1 = require("../middleware/auth");
const auditService_1 = require("../services/auditService");
const router = (0, express_1.Router)();
router.use(auth_1.authenticate);
router.get('/audit-logs', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const action = String(req.query.action || '').trim();
        const entityType = String(req.query.entityType || '').trim();
        const logs = await prisma_1.prisma.auditLog.findMany({
            where: {
                organizationId: req.user.organizationId,
                ...(action ? { action: { contains: action, mode: 'insensitive' } } : {}),
                ...(entityType ? { entityType: { equals: entityType, mode: 'insensitive' } } : {}),
            },
            orderBy: { createdAt: 'desc' },
            take: 150,
        });
        return res.json({ logs });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/violations', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
    try {
        const violations = await prisma_1.prisma.complianceViolation.findMany({
            where: { policy: { organizationId: req.user.organizationId } },
            include: {
                policy: true,
                user: { select: { fullName: true, email: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
        return res.json({ violations });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/violations/:id/resolve', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req, res, next) => {
    try {
        const updated = await prisma_1.prisma.complianceViolation.update({
            where: { id: String(req.params.id) },
            data: { resolved: true },
        });
        await (0, auditService_1.recordAuditLog)({
            organizationId: req.user.organizationId,
            actorId: req.user.userId,
            actorEmail: req.user.email,
            actorRole: req.user.role,
            action: 'COMPLIANCE_VIOLATION_RESOLVED',
            entityType: 'ComplianceViolation',
            entityId: updated.id,
        });
        return res.json({ violation: updated });
    }
    catch (err) {
        return next(err);
    }
});
router.get('/policies', async (req, res, next) => {
    try {
        const policies = await prisma_1.prisma.compliancePolicy.findMany({
            where: { organizationId: req.user.organizationId },
            orderBy: { code: 'asc' },
        });
        return res.json({ policies });
    }
    catch (err) {
        return next(err);
    }
});
router.patch('/policies/:id', (0, auth_1.requireRoles)('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER'), async (req, res, next) => {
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
            action: 'COMPLIANCE_POLICY_UPDATED',
            entityType: 'CompliancePolicy',
            entityId: updated.id,
            metadata: body,
        });
        return res.json({ policy: updated });
    }
    catch (err) {
        return next(err);
    }
});
exports.default = router;
//# sourceMappingURL=compliance.js.map