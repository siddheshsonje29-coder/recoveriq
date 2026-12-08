import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
import { prisma } from './config/prisma';
import { getQueueStatus } from './config/queue';
import { errorHandler } from './utils/errors';
import authRoutes from './routes/auth';
import userRoutes from './routes/users';
import customerRoutes from './routes/customers';
import loanRoutes from './routes/loans';
import importRoutes from './routes/imports';
import caseRoutes from './routes/cases';
import riskRoutes from './routes/risk';
import routingRoutes from './routes/routing';
import agentRoutes from './routes/agents';
import visitRoutes from './routes/visits';
import promiseRoutes from './routes/promises';
import paymentRoutes from './routes/payments';
import communicationRoutes from './routes/communications';
import voiceRoutes from './routes/voice';
import analyticsRoutes from './routes/analytics';
import complianceRoutes from './routes/compliance';

export function isOriginAllowed(origin?: string): boolean {
  if (!origin) return true; // Server-to-server, curl, or mobile native requests
  const normalized = origin.replace(/\/+$/, '');
  if (env.allowedOrigins.includes('*') || env.allowedOrigins.includes(normalized)) {
    return true;
  }
  if (env.nodeEnv !== 'production' && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalized)) {
    return true;
  }
  return false;
}

export function createApp() {
  const app = express();

  // Required behind Render reverse proxy for accurate client IP & rate limiting
  app.set('trust proxy', 1);

  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(compression());
  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  if (env.nodeEnv !== 'test') {
    app.use(morgan('dev'));
  }

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/api/health', async (_req, res) => {
    let dbHealthy = false;
    try {
      await prisma.$queryRaw`SELECT 1`;
      dbHealthy = true;
    } catch {
      dbHealthy = false;
    }

    const statusCode = dbHealthy ? 200 : 503;
    res.status(statusCode).json({
      status: dbHealthy ? 'ok' : 'degraded',
      service: 'recoveriq-backend',
      database: dbHealthy ? 'connected' : 'disconnected',
      queue: getQueueStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/health/deep', async (_req, res) => {
    let dbHealthy = false;
    let aiHealthy = false;

    try {
      await prisma.$queryRaw`SELECT 1`;
      dbHealthy = true;
    } catch {
      dbHealthy = false;
    }

    try {
      const controller = new AbortController();
      const t = setTimeout(() => controller.abort(), 3000);
      const aiRes = await fetch(`${env.aiServiceUrl}/api/ai/health`, { signal: controller.signal });
      clearTimeout(t);
      aiHealthy = aiRes.ok;
    } catch {
      aiHealthy = false;
    }

    res.status(dbHealthy ? 200 : 503).json({
      status: dbHealthy && aiHealthy ? 'ok' : 'degraded',
      service: 'recoveriq-backend',
      database: dbHealthy ? 'connected' : 'disconnected',
      aiService: aiHealthy ? 'connected' : 'unreachable',
      queue: getQueueStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authLimiter, authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/customers', customerRoutes);
  app.use('/api/loans', loanRoutes);
  app.use('/api/imports', importRoutes);
  app.use('/api/cases', caseRoutes);
  app.use('/api/risk', riskRoutes);
  app.use('/api/routing', routingRoutes);
  app.use('/api/agents', agentRoutes);
  app.use('/api/visits', visitRoutes);
  app.use('/api/promises', promiseRoutes);
  app.use('/api/payments', paymentRoutes);
  app.use('/api/communications', communicationRoutes);
  app.use('/api/voice', voiceRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/compliance', complianceRoutes);

  app.use(errorHandler);
  return app;
}
