import { getDB } from './db';

export interface MedicalIdData {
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
}

export async function getLocalMedicalId(warriorId: string): Promise<MedicalIdData | null> {
  const db = await getDB();
  if (!db) return null;
  const data = await db.get('medicalId', warriorId);
  return data || null;
}

export async function saveLocalMedicalId(data: MedicalIdData) {
  const db = await getDB();
  if (!db) return;
  await db.put('medicalId', {
    ...data,
    updatedAt: Date.now(),
    synced: false,
  });

  await db.put('syncQueue', {
    id: `medical_id_${Date.now()}`,
    type: 'MEDICAL_ID',
    payload: data,
    timestamp: Date.now(),
  });
}
