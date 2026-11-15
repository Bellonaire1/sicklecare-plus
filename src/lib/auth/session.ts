import { SignJWT, jwtVerify } from 'jose';
import { cookies } from 'next/headers';

export interface SessionPayload {
  userId: string;
  role: string;
  expires: number;
}

const secretKey = process.env.SESSION_SECRET || 'sickle-care-plus-dev-secret-key-12345';
const key = new TextEncoder().encode(secretKey);

export async function encrypt(payload: SessionPayload) {
  return await new SignJWT(payload as unknown as Record<string, unknown>)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('24h')
    .sign(key);
}

export async function decrypt(input: string): Promise<SessionPayload | null> {
  try {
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
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
  });
}

export async function getSession(): Promise<SessionPayload | null> {
  const session = (await cookies()).get('session')?.value;
  if (!session) return null;
  return await decrypt(session);
}

export async function clearSession() {
  (await cookies()).set('session', '', { expires: new Date(0) });
}
