"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.createRedisConnection = createRedisConnection;
exports.initQueueProducer = initQueueProducer;
exports.initBackgroundQueues = initBackgroundQueues;
exports.startBullMQWorker = startBullMQWorker;
exports.enqueueJob = enqueueJob;
exports.getQueueStatus = getQueueStatus;
const bullmq_1 = require("bullmq");
const ioredis_1 = __importDefault(require("ioredis"));
const env_1 = require("./env");
let connection = null;
let recoveryQueue = null;
let recoveryWorker = null;
const inMemoryHandlers = [];
function createRedisConnection(label) {
    const isTls = env_1.env.redisUrl.startsWith('rediss://');
    const client = new ioredis_1.default(env_1.env.redisUrl, {
        maxRetriesPerRequest: null,
        enableReadyCheck: false,
        ...(isTls ? { tls: { rejectUnauthorized: false } } : {}),
    });
    client.on('connect', () => {
        console.info(`[Redis:${label}] Connected (${isTls ? 'TLS/Upstash' : 'standard'}).`);
    });
    client.on('error', (err) => {
        console.error(`[Redis:${label}] Connection error:`, err.message);
    });
    return client;
}
function initQueueProducer() {
    if (!env_1.env.redisEnabled) {
        console.info('[Queue] Redis disabled or REDIS_URL unset; using in-process async job fallback.');
        return;
    }
    try {
        connection = createRedisConnection('producer');
        recoveryQueue = new bullmq_1.Queue('recoveriq-operations', { connection });
        console.info('[Queue] BullMQ producer initialized.');
    }
    catch (err) {
        console.warn('[Queue] Redis producer unavailable; using in-process async fallback:', err);
    }
}
function initBackgroundQueues(handler) {
    inMemoryHandlers.push(handler);
    initQueueProducer();
    if (!env_1.env.redisEnabled || !connection) {
        return;
    }
    if (env_1.env.workerMode === 'separate') {
        console.info('[Queue] WORKER_MODE=separate; skipping embedded BullMQ worker in web process.');
        return;
    }
    startBullMQWorker(handler);
}
function startBullMQWorker(handler) {
    if (!env_1.env.redisEnabled) {
        console.warn('[Worker] Cannot start BullMQ worker without REDIS_URL.');
        return null;
    }
    const workerConnection = createRedisConnection('worker');
    recoveryWorker = new bullmq_1.Worker('recoveriq-operations', async (job) => {
        await handler(job.data);
    }, {
        connection: workerConnection,
        concurrency: 5,
    });
    recoveryWorker.on('completed', (job) => {
        console.info(`[Worker] Completed job ${job.id} (${job.name})`);
    });
    recoveryWorker.on('failed', (job, err) => {
        console.error(`[Worker] Failed job ${job?.id} (${job?.name}):`, err.message);
    });
    console.info('[Worker] BullMQ worker listening on queue "recoveriq-operations".');
    return recoveryWorker;
}
async function enqueueJob(payload) {
    if (recoveryQueue) {
        await recoveryQueue.add(payload.type, payload, {
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 100,
            removeOnFail: 200,
        });
        return { queued: true, mode: 'bullmq-redis' };
    }
    // Safe non-blocking local fallback when Redis is not configured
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
function getQueueStatus() {
    return {
        redisEnabled: env_1.env.redisEnabled,
        workerMode: env_1.env.workerMode,
        producerReady: Boolean(recoveryQueue),
        embeddedWorkerActive: Boolean(recoveryWorker),
    };
}
//# sourceMappingURL=queue.js.map