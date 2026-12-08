"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const path_1 = __importDefault(require("path"));
const pglite_1 = require("@electric-sql/pglite");
const pglite_socket_1 = require("@electric-sql/pglite-socket");
process.on('uncaughtException', (err) => {
    if (err.code === 'ECONNRESET' || err.code === 'EPIPE') {
        return;
    }
    console.error('[RecoverIQ Local PostgreSQL] Uncaught error:', err);
});
async function startLocalPostgres() {
    const dataDir = path_1.default.resolve(process.cwd(), '.pgdata');
    const db = new pglite_1.PGlite(dataDir);
    await db.waitReady;
    try {
        await db.exec('CREATE DATABASE recoveriq;');
    }
    catch {
        // Already exists
    }
    const server = new pglite_socket_1.PGLiteSocketServer({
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
//# sourceMappingURL=localPostgres.js.map