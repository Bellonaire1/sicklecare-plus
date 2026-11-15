import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { createCsrfToken, CSRF_COOKIE } from '@/lib/auth/csrf';

export async function GET() {
  const { token } = createCsrfToken();
  (await cookies()).set(CSRF_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  });
  return NextResponse.json({ csrfToken: token });
}
