// @vitest-environment node
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { POST as registerHandler } from '@/app/api/auth/register/route';
import { POST as loginHandler } from '@/app/api/auth/login/route';
import { GET as meHandler } from '@/app/api/auth/me/route';
import { prisma } from '@/lib/db';
import { sendWelcomeEmail, sendVerificationEmail } from '@/lib/notifications/email';
import { createCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';
import { decrypt } from '@/lib/auth/session';

// In-memory cookie store simulating Next.js cookies()
interface CookieEntry {
  name: string;
  value: string;
  options?: Record<string, unknown>;
}

const cookieJar = new Map<string, CookieEntry>();

vi.mock('next/headers', () => ({
  cookies: vi.fn().mockImplementation(async () => ({
    get: (name: string) => cookieJar.get(name) || undefined,
    set: (name: string, value: string, options?: Record<string, unknown>) => {
      cookieJar.set(name, { name, value, options });
    },
    delete: (name: string) => {
      cookieJar.delete(name);
    },
  })),
}));

vi.mock('@/lib/db', () => ({
  prisma: {
    user: {
      create: vi.fn(),
      findUnique: vi.fn(),
    },
  },
  pgPool: {},
}));

const createMock = prisma.user.create as unknown as ReturnType<typeof vi.fn>;
const findUniqueMock = prisma.user.findUnique as unknown as ReturnType<typeof vi.fn>;

vi.mock('@/lib/notifications/email', () => ({
  sendWelcomeEmail: vi.fn().mockResolvedValue(true),
  sendVerificationEmail: vi.fn().mockResolvedValue(true),
}));

function p2002Error(): Prisma.PrismaClientKnownRequestError {
  return new Prisma.PrismaClientKnownRequestError('Unique constraint failed on the fields: (`email`)', {
    code: 'P2002',
    clientVersion: '5.22.0',
  });
}

function makeRegisterRequest(
  body: Record<string, unknown>,
  csrfToken?: string,
  csrfCookie?: string
): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (csrfToken) {
    headers.set('x-csrf-token', csrfToken);
  }
  if (csrfCookie) {
    cookieJar.set(CSRF_COOKIE, { name: CSRF_COOKIE, value: csrfCookie });
  }
  return new Request('http://localhost:3000/api/auth/register', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

function makeLoginRequest(
  body: Record<string, unknown>,
  csrfToken?: string,
  csrfCookie?: string
): Request {
  const headers = new Headers({ 'Content-Type': 'application/json' });
  if (csrfToken) {
    headers.set('x-csrf-token', csrfToken);
  }
  if (csrfCookie) {
    cookieJar.set(CSRF_COOKIE, { name: CSRF_COOKIE, value: csrfCookie });
  }
  return new Request('http://localhost:3000/api/auth/login', {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
}

describe('Registration Security Gate & Duplicate Account Contract (Route Level)', () => {
  let validCsrf: { token: string; cookieValue: string };

  beforeEach(() => {
    vi.clearAllMocks();
    cookieJar.clear();
    const { token } = createCsrfToken();
    validCsrf = { token, cookieValue: token };
  });

  const validRegistrationPayload = {
    email: 'newuser@example.com',
    password: 'Password123#',
    name: 'New Warrior',
    role: 'WARRIOR',
    dateOfBirth: '2000-01-01',
  };

  it('1. New account registration creates one user and returns 201', async () => {
    createMock.mockResolvedValueOnce({
      id: 'usr_new_1',
      email: 'newuser@example.com',
      name: 'New Warrior',
      role: 'WARRIOR',
      emailVerified: false,
    });

    const req = makeRegisterRequest(validRegistrationPayload, validCsrf.token, validCsrf.cookieValue);
    const res = await registerHandler(req);

    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.id).toBe('usr_new_1');
    expect(data.email).toBe('newuser@example.com');
    expect(data.role).toBe('WARRIOR');
    expect(createMock).toHaveBeenCalledTimes(1);
  });

  it('2. A valid new registration creates an authenticated session cookie', async () => {
    createMock.mockResolvedValueOnce({
      id: 'usr_new_2',
      email: 'newuser@example.com',
      name: 'New Warrior',
      role: 'WARRIOR',
      emailVerified: false,
    });

    const req = makeRegisterRequest(validRegistrationPayload, validCsrf.token, validCsrf.cookieValue);
    const res = await registerHandler(req);

    expect(res.status).toBe(201);
    const sessionCookie = cookieJar.get('session');
    expect(sessionCookie).toBeDefined();
    expect(sessionCookie?.value).toBeDefined();

    const decrypted = await decrypt(sessionCookie!.value);
    expect(decrypted?.userId).toBe('usr_new_2');
    expect(decrypted?.role).toBe('WARRIOR');
  });

  it('reports account creation separately when verification email delivery fails', async () => {
    createMock.mockResolvedValueOnce({
      id: 'usr_mail_failed',
      email: 'newuser@example.com',
      name: 'New Warrior',
      role: 'WARRIOR',
      emailVerified: false,
    });
    (sendVerificationEmail as unknown as ReturnType<typeof vi.fn>).mockResolvedValueOnce(false);

    const res = await registerHandler(makeRegisterRequest(validRegistrationPayload, validCsrf.token, validCsrf.cookieValue));
    const data = await res.json();

    expect(res.status).toBe(201);
    expect(data.accountCreated).toBe(true);
    expect(data.verificationEmailSent).toBe(false);
    expect(data.message).toContain('Account created');
    expect(cookieJar.get('session')).toBeDefined();
  });

  it('3. Existing email + incorrect password: NO session and returns 409 Conflict', async () => {
    // Collision on unique email
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      {
        ...validRegistrationPayload,
        email: 'victim@example.com',
        password: 'AttackerWrongPassword123!',
      },
      validCsrf.token,
      validCsrf.cookieValue
    );

    const res = await registerHandler(req);

    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('ACCOUNT_EXISTS');
    expect(data.field).toBe('email');

    // CRITICAL: NO session cookie set!
    expect(cookieJar.get('session')).toBeUndefined();
  });

  it('4. Existing email + correct password: NO session through registration; user must log in normally', async () => {
    // Even if password happens to match, registration must NEVER establish a session for an existing account
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      {
        ...validRegistrationPayload,
        email: 'victim@example.com',
        password: 'VictimCorrectPassword123!',
      },
      validCsrf.token,
      validCsrf.cookieValue
    );

    const res = await registerHandler(req);

    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('ACCOUNT_EXISTS');

    // NO session established through registration
    expect(cookieJar.get('session')).toBeUndefined();
  });

  it('5. Existing email + different requested role: rejected at validation before DB write', async () => {
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      {
        ...validRegistrationPayload,
        email: 'victim@example.com',
        role: 'PROVIDER', // Attempt role elevation
      },
      validCsrf.token,
      validCsrf.cookieValue
    );

    const res = await registerHandler(req);

    // With public registration restricted to WARRIOR, attempting to register as PROVIDER
    // is safely rejected immediately by schema validation with 400 (preventing any DB write or elevation)
    expect(res.status).toBe(400);
    expect(cookieJar.get('session')).toBeUndefined();
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  it('6. Duplicate registration does not disclose existing identity, role, or profile data', async () => {
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      {
        ...validRegistrationPayload,
        email: 'privatepatient@hospital.org',
      },
      validCsrf.token,
      validCsrf.cookieValue
    );

    const res = await registerHandler(req);
    const data = await res.json();

    // Must NOT contain existing account identifiers or metadata
    expect(data.id).toBeUndefined();
    expect(data.name).toBeUndefined();
    expect(data.role).toBeUndefined();
    expect(data.emailVerified).toBeUndefined();
    expect(data.passwordHash).toBeUndefined();

    // Safe error message only
    expect(data.code).toBe('ACCOUNT_EXISTS');
    expect(data.message).toContain('Please sign in or reset your password');
  });

  it('7. Duplicate registration sends no new welcome or verification email', async () => {
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      {
        ...validRegistrationPayload,
        email: 'victim@example.com',
      },
      validCsrf.token,
      validCsrf.cookieValue
    );

    await registerHandler(req);

    expect(sendWelcomeEmail).not.toHaveBeenCalled();
    expect(sendVerificationEmail).not.toHaveBeenCalled();
  });

  it('8. Multiple concurrent registration requests result in exactly one account creation and session', async () => {
    let callCount = 0;
    (prisma.user.create as unknown as ReturnType<typeof vi.fn>).mockImplementation(async () => {
      callCount += 1;
      if (callCount === 1) {
        return {
          id: 'usr_winner',
          email: 'concurrent@example.com',
          name: 'Concurrent User',
          role: 'WARRIOR',
          emailVerified: false,
        } as unknown;
      }
      throw p2002Error();
    });

    // 5 concurrent requests
    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        registerHandler(
          makeRegisterRequest(
            { ...validRegistrationPayload, email: 'concurrent@example.com' },
            validCsrf.token,
            validCsrf.cookieValue
          )
        )
      )
    );

    const successful = responses.filter((r) => r.status === 201);
    const conflicts = responses.filter((r) => r.status === 409);

    expect(successful).toHaveLength(1);
    expect(conflicts).toHaveLength(4);

    // Exactly 1 session cookie was established
    expect(cookieJar.get('session')).toBeDefined();
    const decrypted = await decrypt(cookieJar.get('session')!.value);
    expect(decrypted?.userId).toBe('usr_winner');
  });

  it('9. Failed or duplicate registration cannot access /api/auth/me as target account', async () => {
    createMock.mockRejectedValueOnce(p2002Error());

    const req = makeRegisterRequest(
      { ...validRegistrationPayload, email: 'victim@example.com' },
      validCsrf.token,
      validCsrf.cookieValue
    );

    const registerRes = await registerHandler(req);
    expect(registerRes.status).toBe(409);

    // Now call /api/auth/me: must return 401 UNAUTHENTICATED
    const meRes = await meHandler();
    expect(meRes.status).toBe(401);
    const meData = await meRes.json();
    expect(meData.code).toBe('UNAUTHENTICATED');
  });

  it('10. Normal login still checks password and establishes a session only for valid credentials', async () => {
    const passwordHash = await bcrypt.hash('CorrectPassword123#', 10);
    const mockUser = {
      id: 'usr_login_1',
      email: 'existing@example.com',
      passwordHash,
      name: 'Existing User',
      role: 'WARRIOR',
    };

    findUniqueMock.mockResolvedValue(mockUser);

    // Attempt with WRONG password
    const badLoginReq = makeLoginRequest(
      { email: 'existing@example.com', password: 'WrongPassword' },
      validCsrf.token,
      validCsrf.cookieValue
    );
    const badLoginRes = await loginHandler(badLoginReq);
    expect(badLoginRes.status).toBe(401);
    expect(cookieJar.get('session')).toBeUndefined();

    // Attempt with CORRECT password
    const goodLoginReq = makeLoginRequest(
      { email: 'existing@example.com', password: 'CorrectPassword123#' },
      validCsrf.token,
      validCsrf.cookieValue
    );
    const goodLoginRes = await loginHandler(goodLoginReq);
    expect(goodLoginRes.status).toBe(200);

    const sessionCookie = cookieJar.get('session');
    expect(sessionCookie).toBeDefined();
    const decrypted = await decrypt(sessionCookie!.value);
    expect(decrypted?.userId).toBe('usr_login_1');
  });

  it('11. Existing CSRF security is preserved (missing or invalid token rejected with 403)', async () => {
    // Missing CSRF token
    const noCsrfReq = makeRegisterRequest(validRegistrationPayload);
    const noCsrfRes = await registerHandler(noCsrfReq);
    expect(noCsrfRes.status).toBe(403);
    const noCsrfData = await noCsrfRes.json();
    expect(noCsrfData.code).toBe('CSRF_FAILED');
    expect(prisma.user.create).not.toHaveBeenCalled();

    // Invalid CSRF token
    const badCsrfReq = makeRegisterRequest(validRegistrationPayload, 'invalid-token', validCsrf.cookieValue);
    const badCsrfRes = await registerHandler(badCsrfReq);
    expect(badCsrfRes.status).toBe(403);
    expect(prisma.user.create).not.toHaveBeenCalled();
  });

  describe('Prompt 03BF — Public Registration Role and Age Restrictions', () => {
    it('12. Rejects public registration for CAREGIVER role with 400', async () => {
      const caregiverReq = makeRegisterRequest(
        { ...validRegistrationPayload, role: 'CAREGIVER' },
        validCsrf.token,
        validCsrf.cookieValue
      );
      const res = await registerHandler(caregiverReq);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('role');
      expect(data.message).toContain('restricted to Warriors');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('13. Rejects public registration for PROVIDER role with 400', async () => {
      const providerReq = makeRegisterRequest(
        { ...validRegistrationPayload, role: 'PROVIDER' },
        validCsrf.token,
        validCsrf.cookieValue
      );
      const res = await registerHandler(providerReq);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('role');
      expect(data.message).toContain('restricted to Warriors');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('14. Rejects under-18 public registration with 400', async () => {
      const today = new Date();
      const minorDob = new Date(today.getFullYear() - 16, today.getMonth(), today.getDate())
        .toISOString()
        .split('T')[0];

      const minorReq = makeRegisterRequest(
        { ...validRegistrationPayload, dateOfBirth: minorDob },
        validCsrf.token,
        validCsrf.cookieValue
      );
      const res = await registerHandler(minorReq);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('dateOfBirth');
      expect(data.message).toContain('restricted to participants aged 18 and older');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });

    it('15. Rejects future dateOfBirth with 400', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 30).toISOString().split('T')[0];
      const futureReq = makeRegisterRequest(
        { ...validRegistrationPayload, dateOfBirth: futureDate },
        validCsrf.token,
        validCsrf.cookieValue
      );
      const res = await registerHandler(futureReq);
      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.code).toBe('INVALID_INPUT');
      expect(data.field).toBe('dateOfBirth');
      expect(data.message).toContain('cannot be in the future');
      expect(prisma.user.create).not.toHaveBeenCalled();
    });
  });
});
