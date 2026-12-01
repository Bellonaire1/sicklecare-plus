import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDB } from '@/lib/offline/db';
import { savePendingHealthLog } from '@/lib/offline/healthLogs';

vi.mock('@/lib/offline/db', () => ({ getDB: vi.fn() }));

const mockedGetDB = vi.mocked(getDB);

const newPayload = () => ({ amountMl: 250, loggedAt: '2026-12-01T18:00:00.000Z' });

describe('Offline health-log writes fail closed when storage is unavailable', () => {
  beforeEach(() => {
    mockedGetDB.mockReset();
    vi.stubGlobal('crypto', { randomUUID: () => 'f0000000-0000-4000-a000-000000000001' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('rejects instead of reporting a saved entry when IndexedDB cannot open', async () => {
    mockedGetDB.mockResolvedValue(undefined as never);

    await expect(savePendingHealthLog('HYDRATION_LOG', newPayload(), 'warrior-test'))
      .rejects.toThrow('Offline health log storage is unavailable');
  });

  it('propagates IndexedDB write failures instead of claiming success', async () => {
    const put = vi.fn().mockRejectedValue(new Error('IndexedDB transaction failed'));
    mockedGetDB.mockResolvedValue({ put } as never);

    await expect(savePendingHealthLog('HYDRATION_LOG', newPayload(), 'warrior-test'))
      .rejects.toThrow('IndexedDB transaction failed');
    expect(put).toHaveBeenCalledOnce();
    expect(put).toHaveBeenCalledWith('syncQueue', expect.objectContaining({
      type: 'HYDRATION_LOG',
      ownerId: 'warrior-test',
    }));
  });

  it('resolves only after IndexedDB confirms the write', async () => {
    let completeWrite: (() => void) | undefined;
    const writePending = new Promise<void>((resolve) => {
      completeWrite = resolve;
    });
    const put = vi.fn().mockReturnValue(writePending);
    mockedGetDB.mockResolvedValue({ put } as never);

    let reportedSaved = false;
    const attempt = savePendingHealthLog('HYDRATION_LOG', newPayload(), 'warrior-test')
      .then((entry) => {
        reportedSaved = true;
        return entry;
      });

    // Wait for the async getDB() continuation and the mocked put() call.
    for (let step = 0; step < 5 && put.mock.calls.length === 0; step += 1) {
      await Promise.resolve();
    }
    expect(put).toHaveBeenCalledOnce();
    expect(reportedSaved).toBe(false);
    completeWrite?.();

    const entry = await attempt;
    expect(reportedSaved).toBe(true);
    expect(entry.ownerId).toBe('warrior-test');
    expect(entry.type).toBe('HYDRATION_LOG');
  });
});
