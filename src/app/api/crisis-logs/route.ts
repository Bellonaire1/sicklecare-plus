import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { crisisLogSchema, formatZodError } from '@/lib/validations';
import { canonicalDate, isUniqueConstraintError, nullableText, sameDate } from '@/lib/healthLogIdempotency';

/**
 * CrisisLog.severity is a derived field — it must always be computed from
 * painScore at write time and never accepted from a client.
 */
function deriveSeverity(painScore: number): string {
  if (painScore >= 7) return 'SEVERE';
  if (painScore >= 4) return 'MODERATE';
  return 'MILD';
}

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const logs = await prisma.crisisLog.findMany({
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
  const parseResult = crisisLogSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { clientLogId, painScore, bodyLocation, trigger, medicationTaken, loggedAt } = parseResult.data;
  if (clientLogId && !loggedAt) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'loggedAt is required when clientLogId is provided', field: 'loggedAt' }, { status: 400 });
  }
  const loggedDate = canonicalDate(loggedAt);
  if (loggedAt && !loggedDate) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Invalid date format for loggedAt', field: 'loggedAt' }, { status: 400 });
  }
  const normalizedTrigger = nullableText(trigger);
  const normalizedMedicationTaken = medicationTaken ?? false;

  if (clientLogId) {
    const existing = await prisma.crisisLog.findFirst({ where: { warriorId: session.userId, clientLogId } });
    if (existing) {
      if (existing.painScore !== painScore || existing.bodyLocation !== bodyLocation || existing.trigger !== normalizedTrigger || existing.medicationTaken !== normalizedMedicationTaken || !loggedDate || !sameDate(existing.loggedAt, loggedDate)) {
        return NextResponse.json({ code: 'ID_CONFLICT', message: 'Event ID collision with conflicting crisis payload' }, { status: 409 });
      }
      return NextResponse.json(existing, { status: 200 });
    }
  }

  // Append-only: a crisis log is created and never updated or overwritten.
  try {
    const log = await prisma.crisisLog.create({
      data: {
        warriorId: session.userId,
        ...(clientLogId ? { clientLogId } : {}),
        severity: deriveSeverity(painScore),
        painScore,
        bodyLocation,
        trigger: normalizedTrigger,
        medicationTaken: normalizedMedicationTaken,
        loggedAt: loggedDate ?? new Date(),
      },
    });
    return NextResponse.json(log, { status: 201 });
  } catch (error: unknown) {
    if (clientLogId && isUniqueConstraintError(error)) {
      const existing = await prisma.crisisLog.findFirst({ where: { warriorId: session.userId, clientLogId } });
      if (existing && existing.painScore === painScore && existing.bodyLocation === bodyLocation && existing.trigger === normalizedTrigger && existing.medicationTaken === normalizedMedicationTaken && loggedDate && sameDate(existing.loggedAt, loggedDate)) {
        return NextResponse.json(existing, { status: 200 });
      }
      return NextResponse.json({ code: 'ID_CONFLICT', message: 'Event ID collision occurred during concurrent request' }, { status: 409 });
    }
    throw error;
  }
}
