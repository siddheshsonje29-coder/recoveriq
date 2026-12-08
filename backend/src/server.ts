import http from 'http';
import { createApp } from './app';
import { env } from './config/env';
import { initSocketServer } from './sockets';
import { initBackgroundQueues } from './config/queue';

const app = createApp();
const server = http.createServer(app);

initSocketServer(server);

initBackgroundQueues(async (job) => {
  console.info(`[Embedded Worker] Executed job ${job.type}:`, job.data);
});

server.listen(env.port, env.host, () => {
  console.log(`[RecoverIQ Backend] API & Socket.IO server running on http://${env.host}:${env.port}`);
});
