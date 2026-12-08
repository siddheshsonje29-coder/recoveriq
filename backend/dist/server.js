"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const http_1 = __importDefault(require("http"));
const app_1 = require("./app");
const env_1 = require("./config/env");
const sockets_1 = require("./sockets");
const queue_1 = require("./config/queue");
const app = (0, app_1.createApp)();
const server = http_1.default.createServer(app);
(0, sockets_1.initSocketServer)(server);
(0, queue_1.initBackgroundQueues)(async (job) => {
    console.info(`[Embedded Worker] Executed job ${job.type}:`, job.data);
});
server.listen(env_1.env.port, env_1.env.host, () => {
    console.log(`[RecoverIQ Backend] API & Socket.IO server running on http://${env_1.env.host}:${env_1.env.port}`);
});
//# sourceMappingURL=server.js.map