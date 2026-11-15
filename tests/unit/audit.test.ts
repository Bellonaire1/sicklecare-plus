import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logCrossUserAccess } from '@/lib/audit/writer';
import { prisma } from '@/lib/db';

vi.mock('@/lib/db', () => ({
  prisma: {
    auditLog: {
      create: vi.fn(),
    },
  },
}));

describe('Audit Log Writer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('skips writing to auditLog when actor is accessing their own data', async () => {
    await logCrossUserAccess({
      actorUserId: 'user-1',
      targetUserId: 'user-1',
      resourceType: 'CrisisLog',
      resourceId: 'log-100',
      action: 'READ',
    });

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('writes to auditLog when actor accesses another user data', async () => {
    vi.mocked(prisma.auditLog.create).mockResolvedValueOnce({
      id: 'audit-1',
      actorUserId: 'caregiver-1',
      targetUserId: 'warrior-1',
      resourceType: 'CrisisLog',
      resourceId: 'log-100',
      action: 'READ',
      timestamp: new Date(),
    } as any);

    await logCrossUserAccess({
      actorUserId: 'caregiver-1',
      targetUserId: 'warrior-1',
      resourceType: 'CrisisLog',
      resourceId: 'log-100',
      action: 'READ',
    });

    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(prisma.auditLog.create).toHaveBeenCalledWith({
      data: {
        actorUserId: 'caregiver-1',
        targetUserId: 'warrior-1',
        resourceType: 'CrisisLog',
        resourceId: 'log-100',
        action: 'READ',
      },
    });
  });

  it('handles database error gracefully without throwing exception', async () => {
    vi.mocked(prisma.auditLog.create).mockRejectedValueOnce(new Error('Database error'));

    await expect(
      logCrossUserAccess({
        actorUserId: 'caregiver-1',
        targetUserId: 'warrior-1',
        resourceType: 'CrisisLog',
        resourceId: 'log-100',
        action: 'READ',
      })
    ).resolves.not.toThrow();
  });
});
