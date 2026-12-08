"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.recordAuditLog = recordAuditLog;
const prisma_1 = require("../config/prisma");
async function recordAuditLog(input) {
    try {
        return await prisma_1.prisma.auditLog.create({
            data: {
                organizationId: input.organizationId,
                actorId: input.actorId || null,
                actorEmail: input.actorEmail || null,
                actorRole: input.actorRole || null,
                action: input.action,
                entityType: input.entityType,
                entityId: input.entityId || null,
                metadata: (input.metadata || {}),
                ipAddress: input.ipAddress || null,
            },
        });
    }
    catch (err) {
        console.error('Failed to write audit log:', err);
        return null;
    }
}
//# sourceMappingURL=auditService.js.map