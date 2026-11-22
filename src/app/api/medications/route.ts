import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { medicationCreateSchema, formatZodError } from '@/lib/validations';

export async function GET(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Only warrior accounts can access medication management at this time' }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const includeArchived = searchParams.get('includeArchived') === 'true';

  const medications = await prisma.medication.findMany({
    where: {
      warriorId: session.userId,
      ...(includeArchived ? {} : { deletedAt: null }),
    },
    include: {
      logs: {
        orderBy: { loggedAt: 'desc' },
        take: 20,
      },
    },
    orderBy: { createdAt: 'desc' },
  });

  return NextResponse.json(medications);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Only warrior accounts can create medication schedules' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Malformed JSON payload' }, { status: 400 });
  }

  const parseResult = medicationCreateSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { name, dosage, frequency, timesOfDay } = parseResult.data;

  // Never suggest, prescribe, calculate or change dosages automatically.
  // Records the exact user-specified prescription text.
  const medication = await prisma.medication.create({
    data: {
      warriorId: session.userId,
      name,
      dosage,
      frequency,
      timesOfDay,
    },
    include: {
      logs: true,
    },
  });

  return NextResponse.json(medication, { status: 201 });
}
