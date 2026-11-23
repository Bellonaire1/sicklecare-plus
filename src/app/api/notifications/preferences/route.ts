import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { reminderPreferencesSchema, formatZodError } from '@/lib/validations';

const MAX_PAYLOAD_BYTES = 16384; // 16 KB

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  const host = req.headers.get('host');
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Not authenticated' },
      { status: 401 }
    );
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Only warrior accounts can access reminder preferences' },
      { status: 403 }
    );
  }

  const preference = await prisma.reminderPreference.findUnique({
    where: { userId: session.userId },
  });

  // Do not silently apply Africa/Lagos to users whose timezone has not been explicitly confirmed
  return NextResponse.json({
    enabled: preference ? preference.enabled : false,
    timezone: preference?.timezone || null,
  });
}

export async function PUT(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Cross-origin request blocked' },
      { status: 403 }
    );
  }

  const contentLength = req.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds 16KB limit' },
      { status: 413 }
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Not authenticated' },
      { status: 401 }
    );
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Only warrior accounts can modify reminder preferences' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'Malformed JSON payload' },
      { status: 400 }
    );
  }

  const parseResult = reminderPreferencesSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { enabled, timezone } = parseResult.data;

  const updated = await prisma.reminderPreference.upsert({
    where: { userId: session.userId },
    create: {
      userId: session.userId,
      enabled,
      timezone,
    },
    update: {
      enabled,
      timezone,
    },
  });

  return NextResponse.json({
    enabled: updated.enabled,
    timezone: updated.timezone,
  });
}
