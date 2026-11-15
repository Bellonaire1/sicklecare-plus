import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import { createOrReturnAccount } from '@/lib/auth/register';

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
  },
  pgPool: {},
}));

vi.mock('bcryptjs', () => ({
  default: {
    hash: vi.fn().mockResolvedValue('hashed-password'),
  },
}));

import { prisma } from '@/lib/db';

const createMock = prisma.user.create as unknown as ReturnType<typeof vi.fn>;
const findUniqueMock = prisma.user.findUnique as unknown as ReturnType<typeof vi.fn>;

function p2002Error(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed on email', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });
}

const validInput = {
  email: 'Race@Test.local',
  password: 'password123',
  name: 'Race Test',
  middleName: null,
  role: 'WARRIOR' as const,
  dateOfBirth: '2000-01-01',
};

const createdRow = {
  id: 'user_1',
  email: 'race@test.local',
  name: 'Race Test',
  role: 'WARRIOR',
  emailVerified: false,
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createOrReturnAccount', () => {
  it('creates a new account, normalizes the email, and reports a fresh creation', async () => {
    createMock.mockResolvedValue(createdRow);

    const result = await createOrReturnAccount(validInput);

    expect(createMock).toHaveBeenCalledTimes(1);
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ email: 'race@test.local' }),
      })
    );
    expect(findUniqueMock).not.toHaveBeenCalled();
    expect(result.alreadyExisted).toBe(false);
    expect(result.verificationCode).toMatch(/^\d{6}$/);
    expect(result.user).toEqual(createdRow);
  });

  it('resolves a concurrent/retried duplicate to the existing account (P2002)', async () => {
    createMock.mockRejectedValue(p2002Error());
    findUniqueMock.mockResolvedValue({ ...createdRow, emailVerified: true });

    const result = await createOrReturnAccount(validInput);

    expect(findUniqueMock).toHaveBeenCalledWith({ where: { email: 'race@test.local' } });
    expect(result.alreadyExisted).toBe(true);
    expect(result.verificationCode).toBeNull();
    expect(result.user).toMatchObject({ id: 'user_1', email: 'race@test.local', emailVerified: true });
  });

  it('rethrows the original error when a P2002 collision has no matching row', async () => {
    const error = p2002Error();
    createMock.mockRejectedValue(error);
    findUniqueMock.mockResolvedValue(null);

    await expect(createOrReturnAccount(validInput)).rejects.toBe(error);
  });

  it('rethrows non-unique-constraint database errors untouched', async () => {
    const dbError = new Error('connection reset');
    createMock.mockRejectedValue(dbError);

    await expect(createOrReturnAccount(validInput)).rejects.toBe(dbError);
    expect(findUniqueMock).not.toHaveBeenCalled();
  });
});
