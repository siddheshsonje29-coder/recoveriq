import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError } from '../utils/errors';
import { generateRefreshToken, hashToken, signAccessToken } from '../utils/jwt';
import { authenticate, AuthenticatedRequest } from '../middleware/auth';
import { recordAuditLog } from '../services/auditService';

const router = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  rememberMe: z.boolean().optional(),
});

router.post('/login', async (req, res, next) => {
  try {
    const body = loginSchema.parse(req.body);
    const user = await prisma.user.findUnique({
      where: { email: body.email.toLowerCase().trim() },
      include: { role: true, organization: true, branch: true, agentProfile: true },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const valid = await bcrypt.compare(body.password, user.passwordHash);
    if (!valid) {
      await recordAuditLog({
        organizationId: user.organizationId,
        actorId: user.id,
        actorEmail: user.email,
        actorRole: user.role.key,
        action: 'AUTH_LOGIN_FAILED',
        entityType: 'User',
        entityId: user.id,
        ipAddress: req.ip,
      });
      throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
    }

    const accessToken = signAccessToken({
      userId: user.id,
      email: user.email,
      role: user.role.key,
      organizationId: user.organizationId,
      fullName: user.fullName,
    });

    const { raw: refreshToken, hash: tokenHash } = generateRefreshToken();
    const expiresInDays = body.rememberMe ? 30 : 7;
    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash,
        expiresAt: new Date(Date.now() + expiresInDays * 24 * 60 * 60 * 1000),
      },
    });

    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    await recordAuditLog({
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
  } catch (err) {
    return next(err);
  }
});

router.post('/refresh', async (req, res, next) => {
  try {
    const { refreshToken } = z.object({ refreshToken: z.string().min(10) }).parse(req.body);
    const tokenHash = hashToken(refreshToken);

    const record = await prisma.refreshToken.findUnique({
      where: { tokenHash },
      include: { user: { include: { role: true } } },
    });

    if (!record || record.revokedAt || record.expiresAt < new Date() || !record.user.isActive) {
      throw new AppError('Invalid or expired refresh token', 401, 'REFRESH_INVALID');
    }

    const accessToken = signAccessToken({
      userId: record.user.id,
      email: record.user.email,
      role: record.user.role.key,
      organizationId: record.user.organizationId,
      fullName: record.user.fullName,
    });

    return res.json({ accessToken });
  } catch (err) {
    return next(err);
  }
});

router.post('/logout', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const { refreshToken } = req.body || {};
    if (typeof refreshToken === 'string' && refreshToken.length > 0) {
      await prisma.refreshToken.updateMany({
        where: { tokenHash: hashToken(refreshToken) },
        data: { revokedAt: new Date() },
      });
    }
    if (req.user) {
      await recordAuditLog({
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
  } catch (err) {
    return next(err);
  }
});

router.get('/me', authenticate, async (req: AuthenticatedRequest, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user!.userId },
      include: { role: true, organization: true, branch: true, agentProfile: true },
    });
    if (!user) throw new AppError('User not found', 404);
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
  } catch (err) {
    return next(err);
  }
});

router.post('/forgot-password', async (req, res, next) => {
  try {
    const { email } = z.object({ email: z.string().email() }).parse(req.body);
    return res.json({
      message: `If an account exists for ${email}, password reset instructions have been queued (demo simulation mode).`,
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
