import { Server as HttpServer } from 'http';
import { Server as SocketIOServer, Socket } from 'socket.io';
import { verifyAccessToken } from '../utils/jwt';
import { isOriginAllowed } from '../app';

let io: SocketIOServer | null = null;

export type RecoverIQEvent =
  | 'case.created'
  | 'case.assigned'
  | 'case.updated'
  | 'payment.initiated'
  | 'payment.verified'
  | 'payment.failed'
  | 'promise.created'
  | 'promise.broken'
  | 'visit.started'
  | 'visit.completed'
  | 'escalation.created'
  | 'compliance.alert'
  | 'agent.status.updated';

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin(origin, callback) {
        if (isOriginAllowed(origin)) {
          return callback(null, true);
        }
        return callback(new Error(`Socket CORS blocked for origin: ${origin}`));
      },
      credentials: true,
    },
  });

  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
    if (!token) {
      return next(new Error('Authentication required for real-time connection'));
    }
    try {
      const payload = verifyAccessToken(token);
      socket.data.user = payload;
      return next();
    } catch {
      return next(new Error('Invalid socket token'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const user = socket.data.user;
    if (!user) return;

    socket.join(`org:${user.organizationId}`);
    socket.join(`role:${user.role}`);
    socket.join(`user:${user.userId}`);

    if (user.role === 'EXECUTIVE_ADMIN' || user.role === 'LEVEL1_MANAGER' || user.role === 'LEVEL2_MANAGER') {
      socket.join(`managers:${user.organizationId}`);
    }
  });

  return io;
}

export function emitScopedEvent(
  event: RecoverIQEvent,
  options: {
    organizationId: string;
    assignedAgentId?: string | null;
    assignedManagerId?: string | null;
    payload: Record<string, unknown>;
  }
) {
  if (!io) return;

  const { organizationId, assignedAgentId, assignedManagerId, payload } = options;

  // Executives and managers receive authorized portfolio/team updates
  io.to(`managers:${organizationId}`).emit(event, { event, ...payload });

  // Specific agent receives updates only for their assigned work
  if (assignedAgentId) {
    io.to(`user:${assignedAgentId}`).emit(event, { event, ...payload });
  }
  if (assignedManagerId) {
    io.to(`user:${assignedManagerId}`).emit(event, { event, ...payload });
  }
}
