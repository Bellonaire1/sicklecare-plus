import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { describe, expect, it } from 'vitest';

const isolatedDatabaseUrl = process.env.TEST_DATABASE_URL;
const runPostgresTests = Boolean(isolatedDatabaseUrl && process.env.TEST_DATABASE_ISOLATED === 'true');

describe.runIf(runPostgresTests)('health-log idempotency on isolated PostgreSQL', () => {
  it('allows one concurrent insert and makes the retry observe the existing row', async () => {
    const pool = new Pool({ connectionString: isolatedDatabaseUrl });
    const table = `m1_idempotency_${randomUUID().replaceAll('-', '')}`;
    try {
      await pool.query(`CREATE TABLE "${table}" ("warriorId" text NOT NULL, "clientLogId" text, "payload" jsonb NOT NULL, UNIQUE ("warriorId", "clientLogId"))`);
      const payload = JSON.stringify({ painScore: 8, loggedAt: '2026-11-26T12:00:00.000Z' });
      const insert = `INSERT INTO "${table}" ("warriorId", "clientLogId", "payload") VALUES ($1, $2, $3::jsonb) ON CONFLICT ("warriorId", "clientLogId") DO NOTHING RETURNING "payload"`;
      const results = await Promise.all([
        pool.query(insert, ['warrior-a', 'crisis_1', payload]),
        pool.query(insert, ['warrior-a', 'crisis_1', payload]),
      ]);

      expect(results.filter((result) => result.rowCount === 1)).toHaveLength(1);
      const retry = await pool.query(`SELECT "payload" FROM "${table}" WHERE "warriorId" = $1 AND "clientLogId" = $2`, ['warrior-a', 'crisis_1']);
      expect(retry.rows[0].payload).toEqual(JSON.parse(payload));
    } finally {
      await pool.query(`DROP TABLE IF EXISTS "${table}"`);
      await pool.end();
    }
  });
});
