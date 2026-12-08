"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppError = void 0;
exports.errorHandler = errorHandler;
const zod_1 = require("zod");
class AppError extends Error {
    statusCode;
    code;
    details;
    constructor(message, statusCode = 400, code, details) {
        super(message);
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
    }
}
exports.AppError = AppError;
function errorHandler(err, _req, res, _next) {
    if (err instanceof zod_1.ZodError) {
        return res.status(400).json({
            error: 'Validation failed',
            code: 'VALIDATION_ERROR',
            details: err.errors.map((e) => ({ path: e.path.join('.'), message: e.message })),
        });
    }
    if (err instanceof AppError) {
        return res.status(err.statusCode).json({
            error: err.message,
            code: err.code || 'APP_ERROR',
            details: err.details,
        });
    }
    console.error('Unhandled backend error:', err);
    return res.status(500).json({
        error: 'Internal server error',
        code: 'INTERNAL_SERVER_ERROR',
    });
}
//# sourceMappingURL=errors.js.map