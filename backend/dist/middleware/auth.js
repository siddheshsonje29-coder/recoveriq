"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.authenticate = authenticate;
exports.requireRoles = requireRoles;
const jwt_1 = require("../utils/jwt");
const errors_1 = require("../utils/errors");
function authenticate(req, _res, next) {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return next(new errors_1.AppError('Authentication required', 401, 'UNAUTHORIZED'));
    }
    const token = authHeader.slice(7).trim();
    try {
        req.user = (0, jwt_1.verifyAccessToken)(token);
        return next();
    }
    catch {
        return next(new errors_1.AppError('Invalid or expired access token', 401, 'TOKEN_INVALID'));
    }
}
function requireRoles(...allowedRoles) {
    return (req, _res, next) => {
        if (!req.user) {
            return next(new errors_1.AppError('Authentication required', 401, 'UNAUTHORIZED'));
        }
        if (!allowedRoles.includes(req.user.role)) {
            return next(new errors_1.AppError(`Access denied for role ${req.user.role}. Required: ${allowedRoles.join(', ')}`, 403, 'FORBIDDEN'));
        }
        return next();
    };
}
//# sourceMappingURL=auth.js.map