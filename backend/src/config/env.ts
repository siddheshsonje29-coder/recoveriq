import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '../.env') });
dotenv.config();

function parseAllowedOrigins(frontendUrl: string, rawAllowed?: string): string[] {
  const origins = new Set<string>();
  if (frontendUrl) origins.add(frontendUrl.replace(/\/+$/, ''));
  if (rawAllowed) {
    rawAllowed
      .split(',')
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
      .forEach((origin) => origins.add(origin));
  }
  return Array.from(origins);
}

const frontendUrl = (process.env.FRONTEND_URL || 'http://localhost:5180').replace(/\/+$/, '');
const redisUrl = (process.env.REDIS_URL || '').trim();
const redisDisabled = process.env.REDIS_ENABLED === 'false';

export const env = {
  port: Number(process.env.PORT || 4010),
  host: process.env.HOST || '0.0.0.0',
  nodeEnv: process.env.NODE_ENV || 'development',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/recoveriq?sslmode=disable&pgbouncer=true&connection_limit=1',
  directUrl:
    process.env.DIRECT_URL ||
    process.env.DATABASE_URL ||
    'postgresql://postgres:postgres@127.0.0.1:5432/recoveriq?sslmode=disable&pgbouncer=true&connection_limit=1',
  redisUrl,
  redisEnabled: !redisDisabled && Boolean(redisUrl),
  workerMode: process.env.WORKER_MODE || 'embedded',
  frontendUrl,
  allowedOrigins: parseAllowedOrigins(frontendUrl, process.env.ALLOWED_ORIGINS),
  aiServiceUrl: (process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000').replace(/\/+$/, ''),
  jwtAccessSecret:
    process.env.JWT_SECRET ||
    process.env.JWT_ACCESS_SECRET ||
    'recoveriq_dev_access_secret_change_in_prod_32chars',
  jwtRefreshSecret:
    process.env.JWT_REFRESH_SECRET || 'recoveriq_dev_refresh_secret_change_in_prod_32chars',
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
