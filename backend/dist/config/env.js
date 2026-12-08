"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.env = void 0;
const dotenv_1 = __importDefault(require("dotenv"));
const path_1 = __importDefault(require("path"));
dotenv_1.default.config({ path: path_1.default.resolve(process.cwd(), '../.env') });
dotenv_1.default.config();
exports.env = {
    port: Number(process.env.PORT || 4000),
    nodeEnv: process.env.NODE_ENV || 'development',
    databaseUrl: process.env.DATABASE_URL ||
        'postgresql://postgres:postgres@127.0.0.1:5432/recoveriq?sslmode=disable',
    redisUrl: process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    redisEnabled: process.env.REDIS_ENABLED === 'true',
    frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
    aiServiceUrl: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET || 'recoveriq_dev_access_secret_change_in_prod_32chars',
    jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || 'recoveriq_dev_refresh_secret_change_in_prod_32chars',
    jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '2h',
    jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
    razorpayKeyId: process.env.RAZORPAY_KEY_ID || '',
    razorpayKeySecret: process.env.RAZORPAY_KEY_SECRET || '',
    razorpayWebhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET || 'recoveriq_dev_webhook_secret',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || 'RecoverIQ Operations <noreply@recoveriq.local>',
};
//# sourceMappingURL=env.js.map