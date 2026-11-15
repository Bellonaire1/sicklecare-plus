import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { crisisLogSchema, formatZodError } from '@/lib/validations';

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

  const { painScore, bodyLocation, trigger, medicationTaken, loggedAt } = parseResult.data;

  // Append-only: a crisis log is created and never updated or overwritten.
  const log = await prisma.crisisLog.create({
    data: {
      warriorId: session.userId,
      severity: deriveSeverity(painScore),
      painScore,
      bodyLocation,
      trigger: trigger || null,
      medicationTaken: medicationTaken ?? false,
      loggedAt: loggedAt ? new Date(loggedAt) : new Date(),
    },
  });

  return NextResponse.json(log, { status: 201 });
}
