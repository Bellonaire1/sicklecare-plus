// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GET as getMedications, POST as createMedication } from '@/app/api/medications/route';
import {
  GET as getMedicationById,
  PATCH as updateMedication,
  DELETE as archiveMedication,
} from '@/app/api/medications/[id]/route';
import {
  GET as getMedicationLogs,
  POST as logMedicationDose,
} from '@/app/api/medications/[id]/log/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

vi.mock('@/lib/db', () => ({
  prisma: {
    medication: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    medicationLog: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

describe('Medications API Endpoints (PRD Section 24)', () => {
  const warriorSession = {
    userId: 'warrior-alpha',
    role: 'WARRIOR' as const,
    expires: Date.now() + 3600_000,
  };

  const providerSession = {
    userId: 'provider-1',
    role: 'PROVIDER' as const,
    expires: Date.now() + 3600_000,
  };

  const caregiverSession = {
    userId: 'caregiver-1',
    role: 'CAREGIVER' as const,
    expires: Date.now() + 3600_000,
  };

  const sampleMedication = {
    id: 'med-123',
    warriorId: 'warrior-alpha',
    name: 'Hydroxyurea',
    dosage: '500 mg',
    frequency: 'DAILY',
    timesOfDay: '08:00',
    deletedAt: null,
    createdAt: new Date('2026-01-01'),
    logs: [],
  };

  beforeEach(() => {
    vi.resetAllMocks();
  });

  describe('GET /api/medications', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(null);
      const res = await getMedications(new Request('http://localhost/api/medications'));
      expect(res.status).toBe(401);
      const data = await res.json();
      expect(data.code).toBe('UNAUTHENTICATED');
    });

    it('returns 403 for PROVIDER session', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(providerSession);
      const res = await getMedications(new Request('http://localhost/api/medications'));
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('FORBIDDEN');
    });

    it('returns 403 for CAREGIVER session while caregiver-linking workflow is pending', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(caregiverSession);
      const res = await getMedications(new Request('http://localhost/api/medications'));
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('FORBIDDEN');
      expect(data.message).toContain('Only warrior accounts');
    });

    it('returns active medications scoped to authenticated warrior', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(warriorSession);
      vi.mocked(prisma.medication.findMany).mockResolvedValueOnce([sampleMedication as any]);

      const res = await getMedications(new Request('http://localhost/api/medications'));
      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data).toHaveLength(1);
      expect(data[0].name).toBe('Hydroxyurea');

      expect(prisma.medication.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            warriorId: 'warrior-alpha',
            deletedAt: null,
          },
        }),
      );
    });
  });

  describe('POST /api/medications', () => {
    it('returns 401 when unauthenticated', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(null);
      const res = await createMedication(
        new Request('http://localhost/api/medications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Folic Acid', dosage: '5 mg', frequency: 'DAILY', timesOfDay: '09:00' }),
        }),
      );
      expect(res.status).toBe(401);
    });

    it('returns 400 when name or dosage is missing', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(warriorSession);
      const res = await createMedication(
        new Request('http://localhost/api/medications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: '', dosage: '5 mg', frequency: 'DAILY', timesOfDay: '09:00' }),
        }),
      );
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('name');
    });

    it('returns 400 when timesOfDay contains invalid time format', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(warriorSession);
      const res = await createMedication(
        new Request('http://localhost/api/medications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: 'Penicillin VK', dosage: '250 mg', frequency: 'TWICE_DAILY', timesOfDay: '25:99,abc' }),
        }),
      );
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('timesOfDay');
    });

    it('creates medication successfully with validated schedule', async () => {
      vi.mocked(getSession).mockResolvedValueOnce(warriorSession);
      vi.mocked(prisma.medication.create).mockResolvedValueOnce({
        ...sampleMedication,
        name: 'Penicillin VK',
        dosage: '250 mg',
        frequency: 'TWICE_DAILY',
        timesOfDay: '08:00, 20:00',
      } as any);

      const res = await createMedication(
        new Request('http://localhost/api/medications', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: 'Penicillin VK',
            dosage: '250 mg',
            frequency: 'TWICE_DAILY',
            timesOfDay: '08:00, 20:00',
          }),
        }),
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.name).toBe('Penicillin VK');
      expect(prisma.medication.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            warriorId: 'warrior-alpha',
            name: 'Penicillin VK',
            dosage: '250 mg',
            frequency: 'TWICE_DAILY',
            timesOfDay: '08:00, 20:00',
          }),
        }),
      );
    });
  });

  describe('GET /api/medications/[id] & PATCH /api/medications/[id] & DELETE', () => {
    it('returns 404 when medication does not exist', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(null);

      const res = await getMedicationById(
        new Request('http://localhost/api/medications/nonexistent'),
        { params: Promise.resolve({ id: 'nonexistent' }) },
      );
      expect(res.status).toBe(404);
    });

    it('returns 403 when medication belongs to another warrior', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce({
        ...sampleMedication,
        warriorId: 'warrior-beta', // unowned
      } as any);

      const res = await getMedicationById(
        new Request('http://localhost/api/medications/med-123'),
        { params: Promise.resolve({ id: 'med-123' }) },
      );
      expect(res.status).toBe(403);
    });

    it('updates medication schedule and dosage when requested by owner', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medication.update).mockResolvedValueOnce({
        ...sampleMedication,
        dosage: '1000 mg',
        timesOfDay: '08:00, 18:00',
      } as any);

      const res = await updateMedication(
        new Request('http://localhost/api/medications/med-123', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ dosage: '1000 mg', timesOfDay: '08:00, 18:00' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.dosage).toBe('1000 mg');
      expect(prisma.medication.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'med-123' },
          data: { dosage: '1000 mg', timesOfDay: '08:00, 18:00' },
        }),
      );
    });

    it('archives medication using soft-delete (deletedAt) without destroying history', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medication.update).mockResolvedValueOnce({
        ...sampleMedication,
        deletedAt: new Date(),
      } as any);

      const res = await archiveMedication(
        new Request('http://localhost/api/medications/med-123', { method: 'DELETE' }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.message).toContain('archived');
      expect(prisma.medication.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'med-123' },
          data: expect.objectContaining({ deletedAt: expect.any(Date) }),
        }),
      );
    });
  });

  describe('POST /api/medications/[id]/log (Append-only dose logging & 15-min conflict review)', () => {
    it('appends dose log with status TAKEN', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]); // no conflict in 15m window
      vi.mocked(prisma.medicationLog.create).mockResolvedValueOnce({
        id: 'log-1',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(),
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.status).toBe('TAKEN');
      expect(data.needsReview).toBe(false);
      expect(prisma.medicationLog.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            medicationId: 'med-123',
            status: 'TAKEN',
            needsReview: false,
          }),
        }),
      );
    });

    it('returns 403 for CAREGIVER session on dose logging while linking workflow is pending', async () => {
      vi.mocked(getSession).mockResolvedValue(caregiverSession);
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('FORBIDDEN');
    });

    it('returns 403 when Warrior A attempts to log a dose for Warrior B medication using a guessed ID', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce({
        ...sampleMedication,
        warriorId: 'warrior-beta',
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );
      expect(res.status).toBe(403);
      const data = await res.json();
      expect(data.code).toBe('FORBIDDEN');
    });

    it('returns existing log idempotently when clientLogId is retried with identical payload and matching loggedAt', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      const exactTime = '2026-03-01T08:00:00.000Z';
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-1',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(exactTime),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'client-dose-1', loggedAt: exactTime }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.id).toBe('client-dose-1');
      expect(prisma.medicationLog.create).not.toHaveBeenCalled();
    });

    it('returns existing log idempotently when clientLogId is retried with equivalent timezone format (same epoch ms)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      const exactTimeUtc = '2026-03-01T08:00:00.000Z';
      // Same instant represented with +01:00 offset
      const equivalentTimeWithOffset = '2026-03-01T09:00:00.000+01:00';
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-tz',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(exactTimeUtc),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'client-dose-tz', loggedAt: equivalentTimeWithOffset }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.id).toBe('client-dose-tz');
      expect(prisma.medicationLog.create).not.toHaveBeenCalled();
    });

    it('rejects clientLogId replay when loggedAt timestamp has changed by +1ms with 409 ID_CONFLICT', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-1ms',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date('2026-03-01T08:00:00.000Z'),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      // +1ms difference
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'client-dose-1ms', loggedAt: '2026-03-01T08:00:00.001Z' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
      expect(data.message).toContain('timestamp');
    });

    it('rejects clientLogId replay when loggedAt timestamp has changed by +500ms with 409 ID_CONFLICT', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-500ms',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date('2026-03-01T08:00:00.000Z'),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      // +500ms difference
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'client-dose-500ms', loggedAt: '2026-03-01T08:00:00.500Z' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
      expect(data.message).toContain('timestamp');
    });

    it('rejects clientLogId replay when loggedAt timestamp has changed with 409', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-1',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date('2026-03-01T08:00:00.000Z'),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      // Reused ID but loggedAt is 5 days later
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'client-dose-1', loggedAt: '2026-03-06T08:00:00.000Z' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
      expect(data.message).toContain('timestamp');
    });

    it('rejects clientLogId without loggedAt with 400 INVALID_INPUT before duplicate lookup or DB creation', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'some-client-log-id' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(prisma.medicationLog.findUnique).not.toHaveBeenCalled();
      expect(prisma.medicationLog.create).not.toHaveBeenCalled();
    });

    it('rejects clientLogId with invalid/malformed loggedAt string with 400 INVALID_INPUT', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'some-client-log-id', loggedAt: 'not-a-date' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(prisma.medicationLog.findUnique).not.toHaveBeenCalled();
      expect(prisma.medicationLog.create).not.toHaveBeenCalled();
    });

    it('rejects clientLogId collision on another medication or user with 409 without disclosing data', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      const nowIso = new Date().toISOString();
      // Colliding record belongs to warrior-beta
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'stolen-id-1',
        medicationId: 'med-other',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(nowIso),
        medication: { id: 'med-other', warriorId: 'warrior-beta' },
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'stolen-id-1', loggedAt: nowIso }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
      expect(data.id).toBeUndefined(); // Zero disclosure of colliding record
    });

    it('rejects repeated event ID with conflicting/modified payload with 409', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      const nowIso = new Date().toISOString();
      vi.mocked(prisma.medicationLog.findUnique).mockResolvedValueOnce({
        id: 'client-dose-1',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(nowIso),
        medication: { id: 'med-123', warriorId: 'warrior-alpha' },
      } as any);

      // Same ID but status changed to SKIPPED
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'SKIPPED', clientLogId: 'client-dose-1', loggedAt: nowIso }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
    });

    it('handles concurrent duplicate creation race (P2002) safely and returns winner record with 200', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      const nowIso = new Date().toISOString();
      vi.mocked(prisma.medicationLog.findUnique)
        .mockResolvedValueOnce(null) // First check passed
        .mockResolvedValueOnce({
          id: 'concurrent-id-1',
          medicationId: 'med-123',
          status: 'TAKEN',
          needsReview: false,
          loggedAt: new Date(nowIso),
          medication: { id: 'med-123', warriorId: 'warrior-alpha' },
        } as any); // Winning record lookup in P2002 handler

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]);
      const p2002Error = new Error('Unique constraint failed on the fields: (`id`)');
      (p2002Error as any).code = 'P2002';
      vi.mocked(prisma.medicationLog.create).mockRejectedValueOnce(p2002Error);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN', clientLogId: 'concurrent-id-1', loggedAt: nowIso }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.id).toBe('concurrent-id-1');
      expect(data.status).toBe('TAKEN');
    });

    it('rejects P2002 collision with 409 if winning record has a mismatched timestamp', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'concurrent-id-diff-time',
          medicationId: 'med-123',
          status: 'TAKEN',
          needsReview: false,
          loggedAt: new Date('2026-01-01T08:00:00.000Z'),
          medication: { id: 'med-123', warriorId: 'warrior-alpha' },
        } as any);

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]);
      const p2002Error = new Error('Unique constraint failed on the fields: (`id`)');
      (p2002Error as any).code = 'P2002';
      vi.mocked(prisma.medicationLog.create).mockRejectedValueOnce(p2002Error);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'TAKEN',
            clientLogId: 'concurrent-id-diff-time',
            loggedAt: '2026-01-05T08:00:00.000Z', // Different timestamp
          }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
    });

    it('handles concurrent P2002 collision by returning 409 ID_CONFLICT on +1ms timestamp discrepancy', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'concurrent-id-1ms',
          medicationId: 'med-123',
          status: 'TAKEN',
          needsReview: false,
          loggedAt: new Date('2026-03-01T08:00:00.000Z'),
          medication: { id: 'med-123', warriorId: 'warrior-alpha' },
        } as any);

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]);
      const p2002Error = new Error('Unique constraint failed on the fields: (`id`)');
      (p2002Error as any).code = 'P2002';
      vi.mocked(prisma.medicationLog.create).mockRejectedValueOnce(p2002Error);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'TAKEN',
            clientLogId: 'concurrent-id-1ms',
            loggedAt: '2026-03-01T08:00:00.001Z', // +1ms changed timestamp
          }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(409);
      const data = await res.json();
      expect(data.code).toBe('ID_CONFLICT');
    });

    it('handles concurrent P2002 collision idempotently (200) when timestamps match after timezone normalization', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findUnique)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({
          id: 'concurrent-id-norm',
          medicationId: 'med-123',
          status: 'TAKEN',
          needsReview: false,
          loggedAt: new Date('2026-03-01T08:00:00.000Z'),
          medication: { id: 'med-123', warriorId: 'warrior-alpha' },
        } as any);

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]);
      const p2002Error = new Error('Unique constraint failed on the fields: (`id`)');
      (p2002Error as any).code = 'P2002';
      vi.mocked(prisma.medicationLog.create).mockRejectedValueOnce(p2002Error);

      // Equivalent instant in +01:00 offset
      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: 'TAKEN',
            clientLogId: 'concurrent-id-norm',
            loggedAt: '2026-03-01T09:00:00.000+01:00',
          }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.id).toBe('concurrent-id-norm');
    });

    it('rethrows unrelated database error during create and does not mask it', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);
      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([]);
      vi.mocked(prisma.medicationLog.create).mockRejectedValueOnce(new Error('PostgreSQL connection dropped'));

      await expect(
        logMedicationDose(
          new Request('http://localhost/api/medications/med-123/log', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status: 'TAKEN', clientLogId: 'some-id', loggedAt: '2026-03-01T08:00:00.000Z' }),
          }),
          { params: Promise.resolve({ id: 'med-123' }) },
        ),
      ).rejects.toThrow('PostgreSQL connection dropped');
    });

    it('does NOT flag needsReview when identical statuses occur within 15 minutes', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);

      // Prior log was ALSO 'TAKEN'
      const priorTakenLog = {
        id: 'prior-log-same',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(),
      };

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([priorTakenLog as any]);
      vi.mocked(prisma.medicationLog.create).mockResolvedValueOnce({
        id: 'new-log-same',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: false,
        loggedAt: new Date(),
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      // Should NOT be flagged for review since both are TAKEN
      expect(data.needsReview).toBe(false);
      expect(prisma.medicationLog.updateMany).not.toHaveBeenCalled();
    });

    it('flags needsReview: true when divergent statuses occur within 15 minutes (e.g. TAKEN vs SKIPPED)', async () => {
      vi.mocked(getSession).mockResolvedValue(warriorSession);
      vi.mocked(prisma.medication.findUnique).mockResolvedValueOnce(sampleMedication as any);

      const existingLog = {
        id: 'prior-log-1',
        medicationId: 'med-123',
        status: 'SKIPPED',
        needsReview: false,
        loggedAt: new Date(),
      };

      vi.mocked(prisma.medicationLog.findMany).mockResolvedValueOnce([existingLog as any]);
      vi.mocked(prisma.medicationLog.create).mockResolvedValueOnce({
        id: 'new-log-2',
        medicationId: 'med-123',
        status: 'TAKEN',
        needsReview: true,
        loggedAt: new Date(),
      } as any);

      const res = await logMedicationDose(
        new Request('http://localhost/api/medications/med-123/log', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ status: 'TAKEN' }),
        }),
        { params: Promise.resolve({ id: 'med-123' }) },
      );

      expect(res.status).toBe(201);
      const data = await res.json();
      expect(data.needsReview).toBe(true);

      // Prior conflicting log must also be flagged for review
      expect(prisma.medicationLog.updateMany).toHaveBeenCalledWith({
        where: { id: { in: ['prior-log-1'] } },
        data: { needsReview: true },
      });
    });
  });
});
