import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { symptomLogSchema, formatZodError } from '@/lib/validations';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const logs = await prisma.symptomLog.findMany({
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
  const parseResult = symptomLogSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { symptom, severity, notes, loggedAt } = parseResult.data;

  // Append-only: a symptom log is created and never updated or overwritten.
  const log = await prisma.symptomLog.create({
    data: {
      warriorId: session.userId,
      symptom,
      severity,
      notes: notes || null,
      loggedAt: loggedAt ? new Date(loggedAt) : new Date(),
    },
  });

  return NextResponse.json(log, { status: 201 });
}
