import { NextResponse } from 'next/server';
import { getSession, clearSession } from '@/lib/auth/session';
import { cookies } from 'next/headers';
import { verifyCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';

export async function POST(req: Request) {
  const csrfToken = req.headers.get('x-csrf-token');
  const csrfCookie = (await cookies()).get(CSRF_COOKIE)?.value ?? null;
  if (!verifyCsrfToken(csrfToken, csrfCookie)) {
    return NextResponse.json(
      { code: 'CSRF_FAILED', message: 'Invalid or missing security token. Please refresh and try again.', field: 'csrf' },
      { status: 403 },
    );
  }

  const session = await getSession();
  if (session) {
    await clearSession();
  }
  return NextResponse.json({ message: 'Signed out' });
}
