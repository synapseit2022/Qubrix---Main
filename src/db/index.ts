import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

function isTransientSqlConnectionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string };
  const msg = String(e.message || '');
  const code = String(e.code || '');
  return (
    code === 'ECONNRESET' ||
    code === 'ECONNREFUSED' ||
    code === 'ECONNABORTED' ||
    code === 'ENOENT' ||
    code === 'EPIPE' ||
    code === 'ETIMEDOUT' ||
    code === '57P01' || // admin_shutdown
    code === '57P02' || // crash_shutdown
    code === '57P03' || // cannot_connect_now
    code === '08001' || // sqlclient_unable_to_establish_sqlconnection
    code === '08003' || // connection_does_not_exist
    code === '08004' || // sqlserver_rejected_establishment_of_sqlconnection
    code === '08006' || // connection_failure
    /Connection terminated unexpectedly|Connection terminated|Client has encountered a connection error|timeout exceeded when trying to connect|ECONNRESET|ECONNREFUSED|ENOENT|socket hang up/i.test(
      msg
    )
  );
}

export const createPool = () => {
  if (!global._postgresPool) {
    const newPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 10000,
      connectionTimeoutMillis: 25000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10000,
      maxLifetimeSeconds: 1800,
    });

    newPool.on('error', (err) => {
      const msg = err instanceof Error ? err.message : String(err);
      if (isTransientSqlConnectionError(err)) {
        // pg-pool already purges the dead idle client; warn cleanly without dumping err.client internals
        console.warn(`[SQL Pool] Idle client disconnected (${msg}); pool purged stale socket.`);
      } else {
        console.error(`[SQL Pool] Unexpected idle client error: ${msg}`);
      }
    });

    const rawQuery = newPool.query.bind(newPool) as (...args: unknown[]) => unknown;
    (newPool as unknown as { query: (...args: unknown[]) => unknown }).query = (
      ...args: unknown[]
    ) => {
      const hasCallback = args.some((arg) => typeof arg === 'function');
      if (hasCallback) {
        return rawQuery(...args);
      }
      const retryDelaysMs = [500, 1000, 1500];
      const runWithRetry = async (attempt = 0): Promise<unknown> => {
        try {
          return await (rawQuery(...args) as Promise<unknown>);
        } catch (err: unknown) {
          if (attempt < retryDelaysMs.length && isTransientSqlConnectionError(err)) {
            await new Promise((r) => setTimeout(r, retryDelaysMs[attempt]));
            return runWithRetry(attempt + 1);
          }
          throw err;
        }
      };
      return runWithRetry();
    };

    global._postgresPool = newPool;
  }
  return global._postgresPool;
};

export const pool = createPool();
export const db = drizzle(pool, { schema });

