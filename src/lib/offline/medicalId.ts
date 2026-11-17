import { getDB, CachedEmergencyContact, CachedMedicalIdRecord } from './db';

export type { CachedEmergencyContact, CachedMedicalIdRecord };

export interface MedicalIdDataInput {
  warriorId: string;
  name?: string | null;
  bloodType?: string | null;
  allergies?: string | null;
  baselineHb?: number | null;
  physicianName?: string | null;
  physicianPhone?: string | null;
  emergencyContacts?: CachedEmergencyContact[];
}

export const MEDICAL_ID_SCHEMA_VERSION = 1;
export const OPT_IN_KEY_PREFIX = 'sc_offline_medical_id_opt_in_';

/**
 * Checks whether the current device is opted in to storing a supplementary
 * offline copy of the specified warrior's Emergency Medical ID.
 * Storage is OFF by default.
 */
export function isOfflineMedicalIdOptedIn(warriorId: string): boolean {
  if (typeof window === 'undefined' || !warriorId) return false;
  try {
    return localStorage.getItem(`${OPT_IN_KEY_PREFIX}${warriorId}`) === 'true';
  } catch {
    return false;
  }
}

/**
 * Sets the device-local opt-in consent state for a warrior.
 * Returns true if the state was saved, false if localStorage was unavailable.
 */
export function setOfflineMedicalIdOptIn(warriorId: string, enabled: boolean): boolean {
  if (typeof window === 'undefined' || !warriorId) return false;
  try {
    if (enabled) {
      localStorage.setItem(`${OPT_IN_KEY_PREFIX}${warriorId}`, 'true');
    } else {
      localStorage.removeItem(`${OPT_IN_KEY_PREFIX}${warriorId}`);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Retrieves the cached Medical ID record for the specified warrior.
 * Guards strictly against cross-user exposure: returns null if not opted in,
 * if record is absent, or if warriorId does not match the cached record.
 */
export async function getLocalMedicalId(warriorId: string): Promise<CachedMedicalIdRecord | null> {
  if (!warriorId) return null;

  // Never return cached data if user is not opted in on this device
  if (!isOfflineMedicalIdOptedIn(warriorId)) {
    return null;
  }

  try {
    const db = await getDB();
    if (!db) return null;

    const data = await db.get('medicalId', warriorId);
    if (!data) return null;

    // Strict account-isolation guard
    if (data.warriorId !== warriorId) {
      return null;
    }

    return data;
  } catch {
    return null;
  }
}

/**
 * Caches a supplementary copy of the Medical ID in IndexedDB.
 * Fails safely and immediately without touching IndexedDB if the warrior has not opted in.
 * Does NOT enqueue to syncQueue (offline Medical ID is a read-only cache).
 */
export async function saveLocalMedicalId(
  data: MedicalIdDataInput
): Promise<{ success: boolean; error?: string }> {
  if (!data.warriorId) {
    return { success: false, error: 'Missing warriorId' };
  }

  // Never cache Medical ID information before opt-in
  if (!isOfflineMedicalIdOptedIn(data.warriorId)) {
    return { success: false, error: 'Offline storage not opted in' };
  }

  try {
    const db = await getDB();
    if (!db) {
      return { success: false, error: 'Database unavailable' };
    }

    const record: CachedMedicalIdRecord = {
      warriorId: data.warriorId,
      name: data.name || null,
      bloodType: data.bloodType || null,
      allergies: data.allergies?.trim() || 'Not provided',
      baselineHb: data.baselineHb != null ? data.baselineHb : null,
      physicianName: data.physicianName || null,
      physicianPhone: data.physicianPhone || null,
      emergencyContacts: Array.isArray(data.emergencyContacts) ? data.emergencyContacts : [],
      cachedAt: Date.now(),
      schemaVersion: MEDICAL_ID_SCHEMA_VERSION,
    };

    await db.put('medicalId', record);
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Storage operation failed';
    return { success: false, error: message };
  }
}

/**
 * Safely removes cached Medical ID information and opt-in state.
 * If warriorId is provided, deletes that warrior's record and opt-in consent.
 * If warriorId is omitted (e.g. general sign out), purges the medicalId store and opt-in keys.
 * Crucially, does NOT touch unrelated syncQueue health logs or other offline stores.
 */
export async function clearLocalMedicalId(
  warriorId?: string
): Promise<{ success: boolean; error?: string }> {
  let localStorageSuccess = true;
  let idbSuccess = true;
  let errorMsg = '';

  // 1. Immediately revoke opt-in consent so NO new cache writes can occur
  try {
    if (warriorId) {
      const ok = setOfflineMedicalIdOptIn(warriorId, false);
      if (!ok) {
        localStorageSuccess = false;
        errorMsg = 'Could not update local consent setting';
      }
    } else if (typeof window !== 'undefined') {
      try {
        const keysToRemove: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(OPT_IN_KEY_PREFIX)) {
            keysToRemove.push(key);
          }
        }
        for (const key of keysToRemove) {
          localStorage.removeItem(key);
        }
      } catch (err) {
        localStorageSuccess = false;
        errorMsg = err instanceof Error ? err.message : 'Could not clear local consent settings';
      }
    }
  } catch (err) {
    localStorageSuccess = false;
    errorMsg = err instanceof Error ? err.message : 'Failed to clear local consent';
  }

  // 2. Clear IndexedDB record(s)
  try {
    const db = await getDB();
    if (db) {
      if (warriorId) {
        await db.delete('medicalId', warriorId);
      } else {
        await db.clear('medicalId');
      }
    }
  } catch (err) {
    idbSuccess = false;
    const dbError = err instanceof Error ? err.message : 'Failed to delete record from IndexedDB';
    errorMsg = errorMsg ? `${errorMsg}; ${dbError}` : dbError;
  }

  if (!localStorageSuccess || !idbSuccess) {
    return { success: false, error: errorMsg };
  }

  return { success: true };
}
