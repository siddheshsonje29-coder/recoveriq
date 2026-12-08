"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.initSocketServer = initSocketServer;
exports.emitScopedEvent = emitScopedEvent;
const socket_io_1 = require("socket.io");
const jwt_1 = require("../utils/jwt");
const app_1 = require("../app");
let io = null;
function initSocketServer(httpServer) {
    io = new socket_io_1.Server(httpServer, {
        cors: {
            origin(origin, callback) {
                if ((0, app_1.isOriginAllowed)(origin)) {
                    return callback(null, true);
                }
                return callback(new Error(`Socket CORS blocked for origin: ${origin}`));
            },
            credentials: true,
        },
    });
    io.use((socket, next) => {
        const token = socket.handshake.auth?.token || socket.handshake.headers.authorization?.replace('Bearer ', '');
        if (!token) {
            return next(new Error('Authentication required for real-time connection'));
        }
        try {
            const payload = (0, jwt_1.verifyAccessToken)(token);
            socket.data.user = payload;
            return next();
        }
        catch {
            return next(new Error('Invalid socket token'));
        }
    });
    io.on('connection', (socket) => {
        const user = socket.data.user;
        if (!user)
            return;
        socket.join(`org:${user.organizationId}`);
        socket.join(`role:${user.role}`);
        socket.join(`user:${user.userId}`);
        if (user.role === 'EXECUTIVE_ADMIN' || user.role === 'LEVEL1_MANAGER' || user.role === 'LEVEL2_MANAGER') {
            socket.join(`managers:${user.organizationId}`);
        }
    });
    return io;
}
function emitScopedEvent(event, options) {
    if (!io)
        return;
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
//# sourceMappingURL=index.js.map