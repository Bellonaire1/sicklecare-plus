import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { hydrationLogSchema, formatZodError } from '@/lib/validations';
import { canonicalDate, isUniqueConstraintError, sameDate } from '@/lib/healthLogIdempotency';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const logs = await prisma.hydrationLog.findMany({
    where: { warriorId: session.userId },
    orderBy: { loggedAt: 'desc' },
    take: 50,
  });

  return NextResponse.json(logs);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  if (session.role === 'PROVIDER') {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Provider accounts cannot log health data' }, { status: 403 });
  }

  const body = await req.json();
  const parseResult = hydrationLogSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { clientLogId, amountMl, loggedAt } = parseResult.data;
  if (clientLogId && !loggedAt) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'loggedAt is required when clientLogId is provided', field: 'loggedAt' }, { status: 400 });
  }
  const loggedDate = canonicalDate(loggedAt);
  if (loggedAt && !loggedDate) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Invalid date format for loggedAt', field: 'loggedAt' }, { status: 400 });
  }
  if (clientLogId) {
    const existing = await prisma.hydrationLog.findFirst({ where: { warriorId: session.userId, clientLogId } });
    if (existing) {
      if (existing.amountMl !== amountMl || !loggedDate || !sameDate(existing.loggedAt, loggedDate)) {
        return NextResponse.json({ code: 'ID_CONFLICT', message: 'Event ID collision with conflicting hydration payload' }, { status: 409 });
      }
      return NextResponse.json(existing, { status: 200 });
    }
  }

  // Append-only: a hydration log is created and never updated or overwritten.
  try {
    const log = await prisma.hydrationLog.create({
      data: {
        warriorId: session.userId,
        ...(clientLogId ? { clientLogId } : {}),
        amountMl,
        loggedAt: loggedDate ?? new Date(),
      },
    });
    return NextResponse.json(log, { status: 201 });
  } catch (error: unknown) {
    if (clientLogId && isUniqueConstraintError(error)) {
      const existing = await prisma.hydrationLog.findFirst({ where: { warriorId: session.userId, clientLogId } });
      if (existing && existing.amountMl === amountMl && loggedDate && sameDate(existing.loggedAt, loggedDate)) {
        return NextResponse.json(existing, { status: 200 });
      }
      return NextResponse.json({ code: 'ID_CONFLICT', message: 'Event ID collision occurred during concurrent request' }, { status: 409 });
    }
    throw error;
  }
}
