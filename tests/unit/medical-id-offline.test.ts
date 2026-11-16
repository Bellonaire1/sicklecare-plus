import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import 'fake-indexeddb/auto';
import { getDB, resetDBPromiseForTests } from '@/lib/offline/db';
import {
  isOfflineMedicalIdOptedIn,
  setOfflineMedicalIdOptIn,
  saveLocalMedicalId,
  getLocalMedicalId,
  clearLocalMedicalId,
  OPT_IN_KEY_PREFIX,
  MEDICAL_ID_SCHEMA_VERSION,
} from '@/lib/offline/medicalId';

describe('Privacy-First Medical ID Offline Storage Foundation', () => {
  beforeEach(async () => {
    localStorage.clear();
    resetDBPromiseForTests();
    const db = await getDB();
    if (db) {
      await db.clear('medicalId');
      await db.clear('syncQueue');
    }
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('Device-Local Opt-In Consent Controls', () => {
    it('is OFF by default for any warrior', () => {
      expect(isOfflineMedicalIdOptedIn('warrior-123')).toBe(false);
      expect(isOfflineMedicalIdOptedIn('')).toBe(false);
    });

    it('enables and disables opt-in correctly in localStorage', () => {
      expect(setOfflineMedicalIdOptIn('warrior-123', true)).toBe(true);
      expect(isOfflineMedicalIdOptedIn('warrior-123')).toBe(true);
      expect(localStorage.getItem(`${OPT_IN_KEY_PREFIX}warrior-123`)).toBe('true');

      expect(setOfflineMedicalIdOptIn('warrior-123', false)).toBe(true);
      expect(isOfflineMedicalIdOptedIn('warrior-123')).toBe(false);
      expect(localStorage.getItem(`${OPT_IN_KEY_PREFIX}warrior-123`)).toBeNull();
    });

    it('handles localStorage errors gracefully without throwing', () => {
      vi.spyOn(Storage.prototype, 'getItem').mockImplementationOnce(() => {
        throw new Error('Access denied in private browsing');
      });
      expect(isOfflineMedicalIdOptedIn('warrior-123')).toBe(false);

      vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
        throw new Error('QuotaExceeded');
      });
      expect(setOfflineMedicalIdOptIn('warrior-123', true)).toBe(false);
    });
  });

  describe('Never Cache Before Opt-In', () => {
    it('refuses to save Medical ID if warrior is not opted in', async () => {
      const res = await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'O+',
        allergies: 'Penicillin',
        baselineHb: 8.5,
        emergencyContacts: [],
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('Offline storage not opted in');

      const db = await getDB();
      const cached = await db?.get('medicalId', 'warrior-1');
      expect(cached).toBeUndefined();
    });

    it('refuses to retrieve Medical ID if warrior is not opted in', async () => {
      // Force write to DB directly
      const db = await getDB();
      await db?.put('medicalId', {
        warriorId: 'warrior-1',
        allergies: 'None',
        emergencyContacts: [],
        cachedAt: Date.now(),
        schemaVersion: 1,
      });

      // Since user is not opted in, getLocalMedicalId must return null
      expect(isOfflineMedicalIdOptedIn('warrior-1')).toBe(false);
      const retrieved = await getLocalMedicalId('warrior-1');
      expect(retrieved).toBeNull();
    });
  });

  describe('Successful Caching & Schema Metadata', () => {
    it('saves and retrieves complete Medical ID record with metadata when opted in', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);

      const before = Date.now();
      const saveRes = await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'B+',
        allergies: 'Aspirin',
        baselineHb: 7.8,
        physicianName: 'Dr. Bello',
        physicianPhone: '+2348011223344',
        emergencyContacts: [
          { id: 'c1', name: 'Zainab Bello', phone: '+2348099887766', relation: 'Sister' },
        ],
      });
      const after = Date.now();

      expect(saveRes.success).toBe(true);

      const cached = await getLocalMedicalId('warrior-1');
      expect(cached).not.toBeNull();
      expect(cached?.warriorId).toBe('warrior-1');
      expect(cached?.bloodType).toBe('B+');
      expect(cached?.allergies).toBe('Aspirin');
      expect(cached?.baselineHb).toBe(7.8);
      expect(cached?.physicianName).toBe('Dr. Bello');
      expect(cached?.physicianPhone).toBe('+2348011223344');
      expect(cached?.emergencyContacts).toEqual([
        { id: 'c1', name: 'Zainab Bello', phone: '+2348099887766', relation: 'Sister' },
      ]);
      expect(cached?.schemaVersion).toBe(MEDICAL_ID_SCHEMA_VERSION);
      expect(cached?.cachedAt).toBeGreaterThanOrEqual(before);
      expect(cached?.cachedAt).toBeLessThanOrEqual(after);
    });

    it('sanitizes missing allergies and emergency contacts safely', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);

      await saveLocalMedicalId({
        warriorId: 'warrior-1',
      });

      const cached = await getLocalMedicalId('warrior-1');
      expect(cached?.allergies).toBe('Not provided');
      expect(cached?.emergencyContacts).toEqual([]);
      expect(cached?.bloodType).toBeNull();
      expect(cached?.baselineHb).toBeNull();
    });

    it('does NOT push to syncQueue', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);

      await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'O+',
        allergies: 'None',
      });

      const db = await getDB();
      const queueItems = await db?.getAll('syncQueue');
      expect(queueItems).toHaveLength(0);
    });
  });

  describe('Account Switching & Cache Isolation', () => {
    it('prevents cross-user data leakage when multiple accounts use the same device', async () => {
      // Warrior 1 opts in and caches
      setOfflineMedicalIdOptIn('warrior-1', true);
      await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'O+',
        allergies: 'Severe Penicillin',
      });

      // Warrior 2 queries: not opted in -> returns null
      expect(await getLocalMedicalId('warrior-2')).toBeNull();

      // Even if Warrior 2 opts in on this device: returns null because Warrior 2 has no record
      setOfflineMedicalIdOptIn('warrior-2', true);
      expect(await getLocalMedicalId('warrior-2')).toBeNull();

      // Warrior 1 data is still intact for warrior-1
      const w1 = await getLocalMedicalId('warrior-1');
      expect(w1?.allergies).toBe('Severe Penicillin');
    });
  });

  describe('Disabling Offline Storage', () => {
    it('immediately purges cached Medical ID and opt-in consent', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);
      await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'A+',
        allergies: 'None',
      });

      expect(await getLocalMedicalId('warrior-1')).not.toBeNull();

      // Clear for warrior-1
      const clearRes = await clearLocalMedicalId('warrior-1');
      expect(clearRes.success).toBe(true);

      // Verify opt-in was removed
      expect(isOfflineMedicalIdOptedIn('warrior-1')).toBe(false);

      // Verify DB record was deleted
      const db = await getDB();
      const dbRecord = await db?.get('medicalId', 'warrior-1');
      expect(dbRecord).toBeUndefined();
    });
  });

  describe('Logout & Deletion Clearing Lifecycle', () => {
    it('clears all cached medical IDs and consent flags without touching unrelated syncQueue logs', async () => {
      // Setup Warrior 1 and Warrior 2 cache
      setOfflineMedicalIdOptIn('warrior-1', true);
      await saveLocalMedicalId({ warriorId: 'warrior-1', bloodType: 'O+' });

      setOfflineMedicalIdOptIn('warrior-2', true);
      await saveLocalMedicalId({ warriorId: 'warrior-2', bloodType: 'A-' });

      // Add an unrelated crisis log to syncQueue
      const db = await getDB();
      await db?.put('syncQueue', {
        id: 'crisis_123',
        type: 'CRISIS_LOG',
        payload: { painScore: 8 },
        timestamp: Date.now(),
      });

      // Perform general logout clearing (no warriorId specified)
      const clearRes = await clearLocalMedicalId();
      expect(clearRes.success).toBe(true);

      // Both warriors' caches and consent flags must be cleared
      expect(isOfflineMedicalIdOptedIn('warrior-1')).toBe(false);
      expect(isOfflineMedicalIdOptedIn('warrior-2')).toBe(false);
      const remainingMedicalIds = await db?.getAll('medicalId');
      expect(remainingMedicalIds).toHaveLength(0);

      // Unrelated syncQueue must remain intact!
      const remainingSync = await db?.getAll('syncQueue');
      expect(remainingSync).toHaveLength(1);
      expect(remainingSync?.[0].id).toBe('crisis_123');
    });

    it('reports failure if database delete fails and does not claim silent success', async () => {
      const db = await getDB();
      if (db) {
        vi.spyOn(db, 'delete').mockRejectedValueOnce(new Error('IndexedDB transaction failed'));
      }

      const res = await clearLocalMedicalId('warrior-1');
      expect(res.success).toBe(false);
      expect(res.error).toBe('IndexedDB transaction failed');
    });
  });

  describe('Storage Failure & Quota Resilience', () => {
    it('handles IndexedDB put failure gracefully without breaking', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);

      const db = await getDB();
      if (db) {
        vi.spyOn(db, 'put').mockRejectedValueOnce(new Error('QuotaExceededError'));
      }

      const res = await saveLocalMedicalId({
        warriorId: 'warrior-1',
        bloodType: 'O+',
      });

      expect(res.success).toBe(false);
      expect(res.error).toBe('QuotaExceededError');
    });

    it('handles get failure gracefully by returning null', async () => {
      setOfflineMedicalIdOptIn('warrior-1', true);

      const db = await getDB();
      if (db) {
        vi.spyOn(db, 'get').mockRejectedValueOnce(new Error('Corrupted record'));
      }

      const res = await getLocalMedicalId('warrior-1');
      expect(res).toBeNull();
    });
  });
});
