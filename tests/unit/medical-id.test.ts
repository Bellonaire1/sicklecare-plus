import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GET, POST } from '@/app/api/medical-id/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    medicalId: {
      findUnique: vi.fn(),
      upsert: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

describe('GET /api/medical-id (contract & ownership unit tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated GET requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('returns 404 if the session user cannot be found in the database', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'stale-user-999',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });
    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce(null);
    vi.mocked(prisma.medicalId.findUnique).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('NOT_FOUND');
  });

  it('returns complete Medical ID with emergency contacts and warrior name when both exist', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-101',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: 'warrior-101',
      name: 'Zainab Bello',
      emergencyContacts: [
        {
          id: 'contact-1',
          name: 'Ibrahim Bello',
          phone: '+234 801 111 2222',
          relation: 'Father',
        },
      ],
    } as any);

    vi.mocked(prisma.medicalId.findUnique).mockResolvedValueOnce({
      id: 'med-501',
      warriorId: 'warrior-101',
      bloodType: 'O+',
      allergies: 'Penicillin, Ibuprofen',
      baselineHb: 7.8,
      physicianName: 'Dr. Okon',
      physicianPhone: '+234 802 333 4444',
    } as any);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.id).toBe('med-501');
    expect(data.warriorId).toBe('warrior-101');
    expect(data.name).toBe('Zainab Bello');
    expect(data.bloodType).toBe('O+');
    expect(data.allergies).toBe('Penicillin, Ibuprofen');
    expect(data.baselineHb).toBe(7.8);
    expect(data.physicianName).toBe('Dr. Okon');
    expect(data.physicianPhone).toBe('+234 802 333 4444');

    // Both top-level and legacy warrior nested paths must be populated
    expect(data.emergencyContacts).toEqual([
      {
        id: 'contact-1',
        name: 'Ibrahim Bello',
        phone: '+234 801 111 2222',
        relation: 'Father',
      },
    ]);
    expect(data.warrior.emergencyContacts).toEqual(data.emergencyContacts);
    expect(data.warrior.name).toBe('Zainab Bello');

    // Security check: sensitive profile fields must NOT be exposed
    expect(data.email).toBeUndefined();
    expect(data.passwordHash).toBeUndefined();
    expect(data.verificationCode).toBeUndefined();
    expect(data.role).toBeUndefined();
  });

  it('returns emergency contacts even when MedicalId has not been created yet', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-102',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: 'warrior-102',
      name: 'Chidi Anozie',
      emergencyContacts: [
        {
          id: 'contact-2',
          name: 'Ada Anozie',
          phone: '+234 803 555 6666',
          relation: 'Mother',
        },
      ],
    } as any);

    // MedicalId record does not exist
    vi.mocked(prisma.medicalId.findUnique).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.id).toBeNull();
    expect(data.warriorId).toBe('warrior-102');
    expect(data.name).toBe('Chidi Anozie');
    expect(data.bloodType).toBeNull();
    expect(data.allergies).toBeNull();
    expect(data.baselineHb).toBeNull();
    expect(data.physicianName).toBeNull();
    expect(data.physicianPhone).toBeNull();

    // Emergency contacts must STILL be present
    expect(data.emergencyContacts).toEqual([
      {
        id: 'contact-2',
        name: 'Ada Anozie',
        phone: '+234 803 555 6666',
        relation: 'Mother',
      },
    ]);
    expect(data.warrior.emergencyContacts).toEqual(data.emergencyContacts);
    expect(data.warrior.name).toBe('Chidi Anozie');
  });

  it('returns empty emergency contacts and null fields when neither MedicalId nor contacts exist', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-103',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: 'warrior-103',
      name: 'Ngozi Eze',
      emergencyContacts: [],
    } as any);

    vi.mocked(prisma.medicalId.findUnique).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();

    expect(data.id).toBeNull();
    expect(data.warriorId).toBe('warrior-103');
    expect(data.name).toBe('Ngozi Eze');
    expect(data.bloodType).toBeNull();
    expect(data.allergies).toBeNull();
    expect(data.emergencyContacts).toEqual([]);
    expect(data.warrior.emergencyContacts).toEqual([]);
  });

  it('enforces strict ownership and prevents cross-user data leakage', async () => {
    const authenticatedUserId = 'warrior-auth-777';
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: authenticatedUserId,
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.user.findUnique).mockResolvedValueOnce({
      id: authenticatedUserId,
      name: 'Authenticated Warrior',
      emergencyContacts: [],
    } as any);
    vi.mocked(prisma.medicalId.findUnique).mockResolvedValueOnce(null);

    await GET();

    // Must query only authenticated session.userId
    expect(prisma.user.findUnique).toHaveBeenCalledWith({
      where: { id: authenticatedUserId },
      select: {
        id: true,
        name: true,
        emergencyContacts: {
          select: {
            id: true,
            name: true,
            phone: true,
            relation: true,
          },
        },
      },
    });

    expect(prisma.medicalId.findUnique).toHaveBeenCalledWith({
      where: { warriorId: authenticatedUserId },
    });
  });
});

describe('POST /api/medical-id (compatibility unit tests)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated POST requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const req = new Request('http://localhost:3000/api/medical-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        allergies: 'None',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('rejects invalid POST bodies with 400 when required allergies are missing', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-101',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/medical-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bloodType: 'O+',
        // allergies missing
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('rejects POST with 400 when baselineHb is below 1.0 g/dL', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-101',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/medical-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        allergies: 'None known',
        baselineHb: 0.5, // below 1.0
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('rejects POST with 400 when baselineHb is above 25.0 g/dL', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-101',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/medical-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        allergies: 'None known',
        baselineHb: 28.0, // above 25.0
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('upserts and returns MedicalId on valid authenticated POST', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-101',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const mockUpserted = {
      id: 'med-upserted-1',
      warriorId: 'warrior-101',
      bloodType: 'O+',
      allergies: 'No known drug allergies',
      baselineHb: 8.5,
      physicianName: 'Dr. Danladi',
      physicianPhone: '+234 809 999 8888',
    };
    vi.mocked(prisma.medicalId.upsert).mockResolvedValueOnce(mockUpserted as any);

    const req = new Request('http://localhost:3000/api/medical-id', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        bloodType: 'O+',
        allergies: 'No known drug allergies',
        baselineHb: 8.5,
        physicianName: 'Dr. Danladi',
        physicianPhone: '+234 809 999 8888',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.id).toBe('med-upserted-1');
    expect(data.allergies).toBe('No known drug allergies');
    expect(prisma.medicalId.upsert).toHaveBeenCalledWith({
      where: { warriorId: 'warrior-101' },
      update: {
        bloodType: 'O+',
        allergies: 'No known drug allergies',
        baselineHb: 8.5,
        physicianName: 'Dr. Danladi',
        physicianPhone: '+234 809 999 8888',
      },
      create: {
        warriorId: 'warrior-101',
        bloodType: 'O+',
        allergies: 'No known drug allergies',
        baselineHb: 8.5,
        physicianName: 'Dr. Danladi',
        physicianPhone: '+234 809 999 8888',
      },
    });
  });
});
