import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';

/**
 * Connection pooling for the PostgreSQL database.
 *
 * One pg.Pool of `max` connections is created per server instance. The pool is
 * handed to Prisma via the PrismaPg driver adapter so every query in this
 * process (including account creation) shares the same bounded pool instead of
 * opening an unbounded number of connections. In serverless environments each
 * instance owns its own pool, so the cap is per instance by design.
 */
function createPool(): Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set');
  }

  return new Pool({
    connectionString,
    max: 10,
    // Managed Postgres providers (Neon, Supabase, Vercel Postgres, RDS) require
    // TLS from the client. Certificate verification is strictly enforced
    // to prevent MITM attacks against patient health data.
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: true } : undefined,
  });
}

const globalForPrisma = global as unknown as { prisma: PrismaClient; pgPool: Pool };

export const pgPool: Pool = globalForPrisma.pgPool || createPool();

export const prisma: PrismaClient = globalForPrisma.prisma || new PrismaClient({ adapter: new PrismaPg(pgPool) });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
  globalForPrisma.pgPool = pgPool;
}
