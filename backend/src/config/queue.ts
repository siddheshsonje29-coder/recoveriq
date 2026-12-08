import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './env';

export interface BackgroundJobPayload {
  type: 'REMINDER_DISPATCH' | 'RISK_ASSESSMENT' | 'PTP_REMINDER_CHECK';
  data: Record<string, unknown>;
}

let connection: IORedis | null = null;
let recoveryQueue: Queue<BackgroundJobPayload> | null = null;
const inMemoryHandlers: Array<(job: BackgroundJobPayload) => Promise<void>> = [];

export function initBackgroundQueues(handler: (job: BackgroundJobPayload) => Promise<void>) {
  inMemoryHandlers.push(handler);

  if (!env.redisEnabled) {
    console.info('[Queue] REDIS_ENABLED is false; using in-process async job fallback.');
    return;
  }

  try {
    connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
    recoveryQueue = new Queue<BackgroundJobPayload>('recoveriq-operations', { connection });
    new Worker<BackgroundJobPayload>(
      'recoveriq-operations',
      async (job) => {
        await handler(job.data);
      },
      { connection }
    );
    console.info('[Queue] BullMQ worker connected to Redis.');
  } catch (err) {
    console.warn('[Queue] Redis unavailable; using in-process async fallback:', err);
  }
}

export async function enqueueJob(payload: BackgroundJobPayload) {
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
      } catch (err) {
        console.error('[Queue fallback] Job failed:', err);
      }
    }
  });
  return { queued: true, mode: 'in-process-fallback' };
}
