import { describe, expect, it, afterAll } from 'vitest';
import { randomUUID } from 'node:crypto';
import { createOrReturnAccount } from '@/lib/auth/register';
import { prisma, pgPool } from '@/lib/db';

// Integration test against the real local PostgreSQL pool. Verifies the two
// contract points of idempotent account creation that unit mocks cannot:
//   1. The shared pg pool is capped at 10 connections per server instance.
//   2. N concurrent identical registration requests produce exactly one row
//      and N successful, consistent responses (the race is won by the DB's
//      unique index, not by a check-then-create window).
describe('createOrReturnAccount (real PostgreSQL pool)', () => {
  const email = `race-${randomUUID()}@test.local`;

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email } });
    await pgPool.end();
  });

  it('caps the connection pool at 10 per instance', () => {
    expect(pgPool.options.max).toBe(10);
  });

  it('creates exactly one account under 10 concurrent identical requests', async () => {
    const input = {
      email,
      password: 'password123',
      name: 'Race Test',
      role: 'WARRIOR' as const,
      dateOfBirth: '2000-01-01',
    };

    const results = await Promise.all(Array.from({ length: 10 }, () => createOrReturnAccount(input)));

    const fresh = results.filter((r) => !r.alreadyExisted);
    const duplicates = results.filter((r) => r.alreadyExisted);

    expect(fresh).toHaveLength(1);
    expect(duplicates).toHaveLength(9);
    expect(fresh[0].user).toBeDefined();
    expect(typeof fresh[0].user?.id).toBe('string');
    expect(duplicates.every((d) => d.user === null)).toBe(true);

    const rowCount = await prisma.user.count({ where: { email } });
    expect(rowCount).toBe(1);
  }, 30_000);
});
