import { Queue } from 'bullmq';

function getRedisConnectionOptions() {
  const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
  const parsed = new URL(redisUrl);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 6379),
    password: parsed.password || undefined,
    maxRetriesPerRequest: null,
  };
}

const globalForQueues = globalThis as unknown as {
  bulkImportQueue: Queue | undefined;
  pdfBatchQueue: Queue | undefined;
};

export const bulkImportQueue =
  globalForQueues.bulkImportQueue ??
  new Queue('bulk-student-import', {
    connection: getRedisConnectionOptions(),
  });

export const pdfBatchQueue =
  globalForQueues.pdfBatchQueue ??
  new Queue('batch-marksheet-pdf', {
    connection: getRedisConnectionOptions(),
  });

if (process.env.NODE_ENV !== 'production') {
  globalForQueues.bulkImportQueue = bulkImportQueue;
  globalForQueues.pdfBatchQueue = pdfBatchQueue;
}
