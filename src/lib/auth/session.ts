import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';
import { shouldUseSecureCookies } from '@/lib/auth/cookies';

export interface SessionPayload {
  userId: string;
  role: string;
  expires: number;
}

export const DEV_FALLBACK_SESSION_SECRET = 'sickle-care-plus-dev-secret-key-12345';

/**
 * Resolves the JWT signing key. Enforces a valid, unique secret in production
 * and prevents accidental use of the hardcoded development fallback.
 */
export function getSessionSecret(): Uint8Array {
  const secret = process.env.SESSION_SECRET?.trim();
  if (process.env.NODE_ENV === 'production') {
    if (!secret || secret === DEV_FALLBACK_SESSION_SECRET) {
      throw new Error(
        'SESSION_SECRET environment variable is missing or insecure. A unique, cryptographically strong secret is required in production.'
      );
    }
    return new TextEncoder().encode(secret);
  }
  return new TextEncoder().encode(secret || DEV_FALLBACK_SESSION_SECRET);
}

export async function encrypt(payload: SessionPayload) {
  const key = getSessionSecret();
  return await new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(key);
}

export async function decrypt(input: string): Promise<SessionPayload | null> {
  try {
    const key = getSessionSecret();
    const { payload } = await jwtVerify(input, key, {
      algorithms: ['HS256'],
    });
    return payload as unknown as SessionPayload;
  } catch {
    return null;
  }
}

export async function setSession(userId: string, role: string) {
  const expires = Date.now() + 24 * 60 * 60 * 1000;
  const session = await encrypt({ userId, role, expires });

  (await cookies()).set('session', session, {
    expires: new Date(expires),
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: 'lax',
    path: '/',
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const session = (await cookies()).get('session')?.value;
  if (!session) return null;
  return await decrypt(session);
}

export async function clearSession() {
  (await cookies()).set('session', '', {
    expires: new Date(0),
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: 'lax',
    path: '/',
  });
}
