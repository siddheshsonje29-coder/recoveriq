import { io, Socket } from 'socket.io-client';
import { useAuthStore } from '../store/authStore';

let socket: Socket | null = null;

function resolveSocketUrl(): string {
  const explicit = (import.meta.env.VITE_SOCKET_URL || '').trim();
  if (explicit) return explicit.replace(/\/+$/, '');
  const apiUrl = (import.meta.env.VITE_API_URL || '').trim();
  if (apiUrl) return apiUrl.replace(/\/+$/, '').replace(/\/api$/, '');
  return '';
}

export function connectSocket(onEvent: (event: string, payload: Record<string, unknown>) => void) {
  const token = useAuthStore.getState().accessToken;
  if (!token) return null;

  if (socket && socket.connected) return socket;

  const url = resolveSocketUrl();
  socket = io(url, {
    auth: { token },
    transports: ['websocket', 'polling'],
  });

  const events = [
    'case.created',
    'case.assigned',
    'case.updated',
    'payment.initiated',
    'payment.verified',
    'payment.failed',
    'promise.created',
    'promise.broken',
    'visit.started',
    'visit.completed',
    'escalation.created',
    'compliance.alert',
    'agent.status.updated',
  ];

  events.forEach((ev) => {
    socket?.on(ev, (payload) => onEvent(ev, payload || {}));
  });

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
  }
}
