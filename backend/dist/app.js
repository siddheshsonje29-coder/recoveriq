"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.isOriginAllowed = isOriginAllowed;
exports.createApp = createApp;
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const helmet_1 = __importDefault(require("helmet"));
const compression_1 = __importDefault(require("compression"));
const morgan_1 = __importDefault(require("morgan"));
const express_rate_limit_1 = __importDefault(require("express-rate-limit"));
const env_1 = require("./config/env");
const prisma_1 = require("./config/prisma");
const queue_1 = require("./config/queue");
const errors_1 = require("./utils/errors");
const auth_1 = __importDefault(require("./routes/auth"));
const users_1 = __importDefault(require("./routes/users"));
const customers_1 = __importDefault(require("./routes/customers"));
const loans_1 = __importDefault(require("./routes/loans"));
const imports_1 = __importDefault(require("./routes/imports"));
const cases_1 = __importDefault(require("./routes/cases"));
const risk_1 = __importDefault(require("./routes/risk"));
const routing_1 = __importDefault(require("./routes/routing"));
const agents_1 = __importDefault(require("./routes/agents"));
const visits_1 = __importDefault(require("./routes/visits"));
const promises_1 = __importDefault(require("./routes/promises"));
const payments_1 = __importDefault(require("./routes/payments"));
const communications_1 = __importDefault(require("./routes/communications"));
const voice_1 = __importDefault(require("./routes/voice"));
const analytics_1 = __importDefault(require("./routes/analytics"));
const compliance_1 = __importDefault(require("./routes/compliance"));
function isOriginAllowed(origin) {
    if (!origin)
        return true; // Server-to-server, curl, or mobile native requests
    const normalized = origin.replace(/\/+$/, '');
    if (env_1.env.allowedOrigins.includes('*') || env_1.env.allowedOrigins.includes(normalized)) {
        return true;
    }
    if (env_1.env.nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
        return true;
    }
    return false;
}
function createApp() {
    const app = (0, express_1.default)();
    // Required behind Render reverse proxy for accurate client IP & rate limiting
    app.set('trust proxy', 1);
    app.use((0, helmet_1.default)());
    app.use((0, cors_1.default)({
        origin(origin, callback) {
            if (isOriginAllowed(origin)) {
                return callback(null, true);
            }
            return callback(new Error(`CORS blocked for origin: ${origin}`));
        },
        credentials: true,
    }));
    app.use((0, compression_1.default)());
    app.use(express_1.default.json({ limit: '5mb' }));
    app.use(express_1.default.urlencoded({ extended: true }));
    if (env_1.env.nodeEnv !== 'test') {
        app.use((0, morgan_1.default)('dev'));
    }
    const authLimiter = (0, express_rate_limit_1.default)({
        windowMs: 15 * 60 * 1000,
        max: 120,
        standardHeaders: true,
        legacyHeaders: false,
    });
    app.get('/api/health', async (_req, res) => {
        let dbHealthy = false;
        try {
            await prisma_1.prisma.$queryRaw `SELECT 1`;
            dbHealthy = true;
        }
        catch {
            dbHealthy = false;
        }
        const statusCode = dbHealthy ? 200 : 503;
        res.status(statusCode).json({
            status: dbHealthy ? 'ok' : 'degraded',
            service: 'recoveriq-backend',
            database: dbHealthy ? 'connected' : 'disconnected',
            queue: (0, queue_1.getQueueStatus)(),
            timestamp: new Date().toISOString(),
        });
    });
    app.get('/api/health/deep', async (_req, res) => {
        let dbHealthy = false;
        let aiHealthy = false;
        try {
            await prisma_1.prisma.$queryRaw `SELECT 1`;
            dbHealthy = true;
        }
        catch {
            dbHealthy = false;
        }
        try {
            const controller = new AbortController();
            const t = setTimeout(() => controller.abort(), 3000);
            const aiRes = await fetch(`${env_1.env.aiServiceUrl}/api/ai/health`, { signal: controller.signal });
            clearTimeout(t);
            aiHealthy = aiRes.ok;
        }
        catch {
            aiHealthy = false;
        }
        res.status(dbHealthy ? 200 : 503).json({
            status: dbHealthy && aiHealthy ? 'ok' : 'degraded',
            service: 'recoveriq-backend',
            database: dbHealthy ? 'connected' : 'disconnected',
            aiService: aiHealthy ? 'connected' : 'unreachable',
            queue: (0, queue_1.getQueueStatus)(),
            timestamp: new Date().toISOString(),
        });
    });
    app.use('/api/auth', authLimiter, auth_1.default);
    app.use('/api/users', users_1.default);
    app.use('/api/customers', customers_1.default);
    app.use('/api/loans', loans_1.default);
    app.use('/api/imports', imports_1.default);
    app.use('/api/cases', cases_1.default);
    app.use('/api/risk', risk_1.default);
    app.use('/api/routing', routing_1.default);
    app.use('/api/agents', agents_1.default);
    app.use('/api/visits', visits_1.default);
    app.use('/api/promises', promises_1.default);
    app.use('/api/payments', payments_1.default);
    app.use('/api/communications', communications_1.default);
    app.use('/api/voice', voice_1.default);
    app.use('/api/analytics', analytics_1.default);
    app.use('/api/compliance', compliance_1.default);
    app.use(errors_1.errorHandler);
    return app;
}
//# sourceMappingURL=app.js.map