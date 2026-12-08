import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

process.on('uncaughtException', (err: NodeJS.ErrnoException) => {
  if (err.code === 'ECONNRESET' || err.code === 'EPIPE') {
    return;
  }
  console.error('[RecoverIQ Local PostgreSQL] Uncaught error:', err);
});

async function startLocalPostgres() {
  const dataDir = path.resolve(process.cwd(), '.pgdata');
  const db = new PGlite(dataDir);
  await db.waitReady;

  try {
    await db.exec('CREATE DATABASE recoveriq;');
  } catch {
    // Already exists
  }

  const server = new PGLiteSocketServer({
    db,
    port: 5432,
    host: '127.0.0.1',
  });

  await server.start();
  console.log(`[RecoverIQ Local PostgreSQL] Listening on 127.0.0.1:5432 (data: ${dataDir})`);

  const shutdown = async () => {
    console.log('\n[RecoverIQ Local PostgreSQL] Shutting down...');
    await server.stop();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startLocalPostgres().catch((err) => {
  console.error('Failed to start local PGlite PostgreSQL server:', err);
  process.exit(1);
});
