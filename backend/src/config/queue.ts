import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './env';

export interface BackgroundJobPayload {
  type: 'REMINDER_DISPATCH' | 'RISK_ASSESSMENT' | 'PTP_REMINDER_CHECK';
  data: Record<string, unknown>;
}

let connection: IORedis | null = null;
let recoveryQueue: Queue<BackgroundJobPayload> | null = null;
let recoveryWorker: Worker<BackgroundJobPayload> | null = null;
const inMemoryHandlers: Array<(job: BackgroundJobPayload) => Promise<void>> = [];

export function createRedisConnection(label: string): IORedis {
  const isTls = env.redisUrl.startsWith('rediss://');
  const client = new IORedis(env.redisUrl, {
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

export function initQueueProducer() {
  if (!env.redisEnabled) {
    console.info('[Queue] Redis disabled or REDIS_URL unset; using in-process async job fallback.');
    return;
  }

  try {
    connection = createRedisConnection('producer');
    recoveryQueue = new Queue<BackgroundJobPayload>('recoveriq-operations', { connection });
    console.info('[Queue] BullMQ producer initialized.');
  } catch (err) {
    console.warn('[Queue] Redis producer unavailable; using in-process async fallback:', err);
  }
}

export function initBackgroundQueues(handler: (job: BackgroundJobPayload) => Promise<void>) {
  inMemoryHandlers.push(handler);

  initQueueProducer();

  if (!env.redisEnabled || !connection) {
    return;
  }

  if (env.workerMode === 'separate') {
    console.info('[Queue] WORKER_MODE=separate; skipping embedded BullMQ worker in web process.');
    return;
  }

  startBullMQWorker(handler);
}

export function startBullMQWorker(handler: (job: BackgroundJobPayload) => Promise<void>) {
  if (!env.redisEnabled) {
    console.warn('[Worker] Cannot start BullMQ worker without REDIS_URL.');
    return null;
  }

  const workerConnection = createRedisConnection('worker');
  recoveryWorker = new Worker<BackgroundJobPayload>(
    'recoveriq-operations',
    async (job) => {
      await handler(job.data);
    },
    {
      connection: workerConnection,
      concurrency: 5,
    }
  );

  recoveryWorker.on('completed', (job) => {
    console.info(`[Worker] Completed job ${job.id} (${job.name})`);
  });
  recoveryWorker.on('failed', (job, err) => {
    console.error(`[Worker] Failed job ${job?.id} (${job?.name}):`, err.message);
  });

  console.info('[Worker] BullMQ worker listening on queue "recoveriq-operations".');
  return recoveryWorker;
}

export async function enqueueJob(payload: BackgroundJobPayload) {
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
      } catch (err) {
        console.error('[Queue fallback] Job failed:', err);
      }
    }
  });
  return { queued: true, mode: 'in-process-fallback' };
}

export function getQueueStatus() {
  return {
    redisEnabled: env.redisEnabled,
    workerMode: env.workerMode,
    producerReady: Boolean(recoveryQueue),
    embeddedWorkerActive: Boolean(recoveryWorker),
  };
}
