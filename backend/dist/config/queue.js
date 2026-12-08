"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.initBackgroundQueues = initBackgroundQueues;
exports.enqueueJob = enqueueJob;
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const env_1 = require("./env");
let connection = null;
let recoveryQueue = null;
const inMemoryHandlers = [];
function initBackgroundQueues(handler) {
    inMemoryHandlers.push(handler);
    if (!env_1.env.redisEnabled) {
        console.info('[Queue] REDIS_ENABLED is false; using in-process async job fallback.');
        return;
    }
    try {
        connection = new ioredis_1.default(env_1.env.redisUrl, { maxRetriesPerRequest: null });
        recoveryQueue = new bullmq_1.Queue('recoveriq-operations', { connection });
        new bullmq_1.Worker('recoveriq-operations', async (job) => {
            await handler(job.data);
        }, { connection });
        console.info('[Queue] BullMQ worker connected to Redis.');
    }
    catch (err) {
        console.warn('[Queue] Redis unavailable; using in-process async fallback:', err);
    }
}
async function enqueueJob(payload) {
    if (recoveryQueue) {
        await recoveryQueue.add(payload.type, payload, {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
        });
        return { queued: true, mode: 'bullmq-redis' };
    }
    // Safe non-blocking local fallback
    setImmediate(async () => {
        for (const handler of inMemoryHandlers) {
            try {
                await handler(payload);
            }
            catch (err) {
                console.error('[Queue fallback] Job failed:', err);
            }
        }
    });
    return { queued: true, mode: 'in-process-fallback' };
}
//# sourceMappingURL=queue.js.map