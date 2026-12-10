import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';
import { shouldUseSecureCookies } from '@/lib/auth/cookies';

export async function GET() {
  const { token } = createCsrfToken();
  (await cookies()).set(CSRF_COOKIE, token, {
    httpOnly: true,
    secure: shouldUseSecureCookies(),
    sameSite: 'lax',
    path: '/',
  });
  return NextResponse.json({ csrfToken: token });
}
