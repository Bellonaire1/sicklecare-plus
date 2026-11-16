import { describe, expect, it, vi, beforeEach } from 'vitest';
import { GET, POST } from '@/app/api/emergency-contacts/route';
import { PUT, DELETE } from '@/app/api/emergency-contacts/[id]/route';
import { prisma } from '@/lib/db';
import { getSession } from '@/lib/auth/session';

vi.mock('@/lib/db', () => ({
  prisma: {
    emergencyContact: {
      findMany: vi.fn(),
      create: vi.fn(),
      updateMany: vi.fn(),
      deleteMany: vi.fn(),
    },
  },
}));

vi.mock('@/lib/auth/session', () => ({
  getSession: vi.fn(),
}));

describe('GET /api/emergency-contacts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const res = await GET();
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('returns contacts belonging to the authenticated warrior', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const mockContacts = [
      { id: 'c1', warriorId: 'warrior-1', name: 'Dr. Bello', phone: '+234 801 111 2222', relation: 'Father' },
    ];
    vi.mocked(prisma.emergencyContact.findMany).mockResolvedValueOnce(mockContacts as any);

    const res = await GET();
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual(mockContacts);
    expect(prisma.emergencyContact.findMany).toHaveBeenCalledWith({
      where: { warriorId: 'warrior-1' },
      orderBy: { id: 'asc' },
    });
  });
});

describe('POST /api/emergency-contacts (onboarding and profile creation)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Primary Contact',
        phone: '+234 801 234 5678',
        relation: 'Emergency Contact',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('rejects malformed inputs with 400', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: '',
        phone: 'invalid-phone',
        relation: '',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
  });

  it('creates contact successfully with 201 on valid authenticated input', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const created = {
      id: 'c-created',
      warriorId: 'warrior-1',
      name: 'Primary Contact',
      phone: '+234 801 234 5678',
      relation: 'Mother',
    };
    vi.mocked(prisma.emergencyContact.create).mockResolvedValueOnce(created as any);

    const req = new Request('http://localhost:3000/api/emergency-contacts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Primary Contact',
        phone: '+234 801 234 5678',
        relation: 'Mother',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data).toEqual(created);
    expect(prisma.emergencyContact.create).toHaveBeenCalledWith({
      data: {
        warriorId: 'warrior-1',
        name: 'Primary Contact',
        phone: '+234 801 234 5678',
        relation: 'Mother',
      },
    });
  });
});

describe('PUT /api/emergency-contacts/[id] (atomic ownership enforcement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Name',
        phone: '+234 801 234 5678',
        relation: 'Sister',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('rejects malformed input with 400', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Valid Name',
        phone: 'invalid-phone-xyz',
        relation: 'Sister',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_INPUT');
    expect(prisma.emergencyContact.updateMany).not.toHaveBeenCalled();
  });

  it('returns 404 when contact does not exist or count is 0', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });
    // Atomic updateMany matched 0 rows
    vi.mocked(prisma.emergencyContact.updateMany).mockResolvedValueOnce({ count: 0 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/missing-id', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'New Name',
        phone: '+234 801 234 5678',
        relation: 'Sister',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'missing-id' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('NOT_FOUND');
    expect(prisma.emergencyContact.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'missing-id',
        warriorId: 'warrior-1',
      },
      data: {
        name: 'New Name',
        phone: '+234 801 234 5678',
        relation: 'Sister',
      },
    });
  });

  it('enforces ownership atomically: returns 404 when contact belongs to another warrior', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'attacker-warrior-999',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    // Scoped update query matches 0 rows because warriorId does not match
    vi.mocked(prisma.emergencyContact.updateMany).mockResolvedValueOnce({ count: 0 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/victim-contact-101', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Tampered Name',
        phone: '+234 801 234 5678',
        relation: 'Attacker',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'victim-contact-101' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('NOT_FOUND');
    expect(prisma.emergencyContact.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'victim-contact-101',
        warriorId: 'attacker-warrior-999',
      },
      data: {
        name: 'Tampered Name',
        phone: '+234 801 234 5678',
        relation: 'Attacker',
      },
    });
  });

  it('handles database failure with structured 500 error', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });
    vi.mocked(prisma.emergencyContact.updateMany).mockRejectedValueOnce(new Error('Connection lost'));

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Dr. Bello',
        phone: '+234 801 234 5678',
        relation: 'Father',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.code).toBe('INTERNAL_ERROR');
    expect(data.message).toContain('Unable to update emergency contact');
  });

  it('updates contact successfully on valid owner request', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.emergencyContact.updateMany).mockResolvedValueOnce({ count: 1 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Dr. Olumide Bello',
        phone: '+234 801 999 8888',
        relation: 'Primary Physician & Father',
      }),
    });

    const res = await PUT(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data).toEqual({
      id: 'c1',
      warriorId: 'warrior-1',
      name: 'Dr. Olumide Bello',
      phone: '+234 801 999 8888',
      relation: 'Primary Physician & Father',
    });
    expect(prisma.emergencyContact.updateMany).toHaveBeenCalledWith({
      where: {
        id: 'c1',
        warriorId: 'warrior-1',
      },
      data: {
        name: 'Dr. Olumide Bello',
        phone: '+234 801 999 8888',
        relation: 'Primary Physician & Father',
      },
    });
  });
});

describe('DELETE /api/emergency-contacts/[id] (atomic ownership enforcement)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects unauthenticated requests with 401', async () => {
    vi.mocked(getSession).mockResolvedValueOnce(null);

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'DELETE',
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(401);
    const data = await res.json();
    expect(data.code).toBe('UNAUTHENTICATED');
  });

  it('returns 404 when contact does not exist or count is 0', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });
    vi.mocked(prisma.emergencyContact.deleteMany).mockResolvedValueOnce({ count: 0 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/missing', {
      method: 'DELETE',
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: 'missing' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('NOT_FOUND');
  });

  it('enforces ownership: returns 404 when trying to delete another user contact', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'attacker-warrior-999',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    // Scoped delete query matches 0 rows because warriorId does not match
    vi.mocked(prisma.emergencyContact.deleteMany).mockResolvedValueOnce({ count: 0 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/victim-contact-101', {
      method: 'DELETE',
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: 'victim-contact-101' }) });
    expect(res.status).toBe(404);
    const data = await res.json();
    expect(data.code).toBe('NOT_FOUND');
    expect(prisma.emergencyContact.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'victim-contact-101',
        warriorId: 'attacker-warrior-999',
      },
    });
  });

  it('handles database failure with structured 500 error', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });
    vi.mocked(prisma.emergencyContact.deleteMany).mockRejectedValueOnce(new Error('Pool exhausted'));

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'DELETE',
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(500);
    const data = await res.json();
    expect(data.code).toBe('INTERNAL_ERROR');
    expect(data.message).toContain('Unable to delete emergency contact');
  });

  it('deletes contact successfully on valid owner request', async () => {
    vi.mocked(getSession).mockResolvedValueOnce({
      userId: 'warrior-1',
      role: 'WARRIOR',
      expires: Date.now() + 3600_000,
    });

    vi.mocked(prisma.emergencyContact.deleteMany).mockResolvedValueOnce({ count: 1 });

    const req = new Request('http://localhost:3000/api/emergency-contacts/c1', {
      method: 'DELETE',
    });

    const res = await DELETE(req, { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(prisma.emergencyContact.deleteMany).toHaveBeenCalledWith({
      where: {
        id: 'c1',
        warriorId: 'warrior-1',
      },
    });
  });
});
