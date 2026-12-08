import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { RoleKey } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { authenticate, AuthenticatedRequest, requireRoles } from '../middleware/auth';
import { AppError } from '../utils/errors';
import { recordAuditLog } from '../services/auditService';

const router = Router();
router.use(authenticate);

router.get('/', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const users = await prisma.user.findMany({
      where: { organizationId: req.user!.organizationId, deletedAt: null },
      include: { role: true, branch: true, agentProfile: true },
      orderBy: { createdAt: 'desc' },
    });

    return res.json({
      users: users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        role: u.role.key,
        roleName: u.role.name,
        branch: u.branch,
        isActive: u.isActive,
        lastLoginAt: u.lastLoginAt,
        agentProfile: u.agentProfile,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  fullName: z.string().min(2),
  phone: z.string().optional(),
  role: z.nativeEnum(RoleKey),
  branchId: z.string().uuid().optional(),
  managerId: z.string().uuid().optional(),
});

router.post('/', requireRoles('EXECUTIVE_ADMIN'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = createUserSchema.parse(req.body);
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) throw new AppError('User with this email already exists', 409, 'DUPLICATE_EMAIL');

    const role = await prisma.role.findUnique({ where: { key: body.role } });
    if (!role) throw new AppError('Invalid role', 400);

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await prisma.user.create({
      data: {
        organizationId: req.user!.organizationId,
        roleId: role.id,
        branchId: body.branchId || null,
        managerId: body.managerId || null,
        email: body.email.toLowerCase(),
        passwordHash,
        fullName: body.fullName,
        phone: body.phone || null,
      },
      include: { role: true },
    });

    if (body.role === 'FIELD_AGENT') {
      await prisma.agentProfile.create({
        data: {
          userId: user.id,
          agentCode: `AGT-${Date.now().toString().slice(-5)}`,
          assignedPinCodes: ['400001'],
        },
      });
    }

    const updated = user;
    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_CREATED',
      entityType: 'User',
      entityId: user.id,
      metadata: { email: user.email, role: body.role },
    });

    return res.status(201).json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role.key,
        isActive: user.isActive,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.patch('/:id', requireRoles('EXECUTIVE_ADMIN'), async (req: AuthenticatedRequest, res, next) => {
  try {
    const body = z
      .object({
        fullName: z.string().min(2).optional(),
        phone: z.string().optional(),
        isActive: z.boolean().optional(),
        role: z.nativeEnum(RoleKey).optional(),
      })
      .parse(req.body);

    let roleId: string | undefined;
    if (body.role) {
      const r = await prisma.role.findUnique({ where: { key: body.role } });
      if (!r) throw new AppError('Role not found', 404);
      roleId = r.id;
    }

    const user = await prisma.user.update({
      where: { id: String(req.params.id) },
      data: {
        ...(body.fullName ? { fullName: body.fullName } : {}),
        ...(body.phone !== undefined ? { phone: body.phone } : {}),
        ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
        ...(roleId ? { roleId } : {}),
      },
      include: { role: true },
    });

    const updated = user;
    await recordAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.userId,
      actorEmail: req.user!.email,
      actorRole: req.user!.role,
      action: 'USER_UPDATED',
      entityType: 'User',
      entityId: updated.id,
      metadata: body,
    });

    return res.json({
      user: {
        id: updated.id,
        email: updated.email,
        fullName: updated.fullName,
        role: updated.role.key,
        isActive: updated.isActive,
      },
    });
  } catch (err) {
    return next(err);
  }
});

router.get('/:id', requireRoles('EXECUTIVE_ADMIN', 'LEVEL1_MANAGER', 'LEVEL2_MANAGER'), async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: String(req.params.id) },
      include: { role: true, branch: true, agentProfile: true },
    });
    if (!user) throw new AppError('User not found', 404);
    return res.json({
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        phone: user.phone,
        role: user.role.key,
        isActive: user.isActive,
        branch: user.branch,
        agentProfile: user.agentProfile,
      },
    });
  } catch (err) {
    return next(err);
  }
});

export default router;
