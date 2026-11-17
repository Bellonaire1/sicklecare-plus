import { openDB, DBSchema, IDBPDatabase } from 'idb';

export interface CachedEmergencyContact {
  id?: string;
  name: string;
  phone: string;
  relation: string;
}

export interface CachedMedicalIdRecord {
  warriorId: string;
  name?: string | null;
  bloodType?: string | null;
  allergies: string;
  baselineHb?: number | null;
  physicianName?: string | null;
  physicianPhone?: string | null;
  emergencyContacts: CachedEmergencyContact[];
  cachedAt: number;
  schemaVersion: number;
}

interface SickleCareDB extends DBSchema {
  medicalId: {
    key: string;
    value: CachedMedicalIdRecord;
  };
  syncQueue: {
    key: string;
    value: {
      id: string;
      type: 'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG' | 'MEDICATION_LOG';
      ownerId?: string;
      payload: any;
      timestamp: number;
    };
  };
}

let dbPromise: Promise<IDBPDatabase<SickleCareDB>> | null = null;

export function getDB() {
  if (!dbPromise && typeof window !== 'undefined') {
    dbPromise = openDB<SickleCareDB>('sickle-care-plus-db', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('medicalId')) {
          db.createObjectStore('medicalId', { keyPath: 'warriorId' });
        }
        if (!db.objectStoreNames.contains('syncQueue')) {
          db.createObjectStore('syncQueue', { keyPath: 'id' });
        }
      },
    });
  }
  return dbPromise;
}

export function resetDBPromiseForTests() {
  dbPromise = null;
}
