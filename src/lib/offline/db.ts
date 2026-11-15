import { openDB, DBSchema, IDBPDatabase } from 'idb';

interface SickleCareDB extends DBSchema {
  medicalId: {
    key: string;
    value: {
      warriorId: string;
      bloodType?: string;
      allergies: string;
      baselineHb?: number;
      physicianName?: string;
      physicianPhone?: string;
      emergencyContacts: Array<{
        name: string;
        phone: string;
        relation: string;
      }>;
      updatedAt: number;
      synced: boolean;
    };
  };
  syncQueue: {
    key: string;
    value: {
      id: string;
      type: 'MEDICAL_ID' | 'CRISIS_LOG' | 'SYMPTOM_LOG' | 'HYDRATION_LOG' | 'MEDICATION_LOG';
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
        db.createObjectStore('medicalId', { keyPath: 'warriorId' });
        db.createObjectStore('syncQueue', { keyPath: 'id' });
      },
    });
  }
  return dbPromise;
}
