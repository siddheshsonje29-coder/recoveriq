import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import { env } from './config/env';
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

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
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

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'recoveriq-backend',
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
