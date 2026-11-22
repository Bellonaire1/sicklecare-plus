import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { medicationUpdateSchema, formatZodError } from '@/lib/validations';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await context.params;
  const medication = await prisma.medication.findUnique({
    where: { id },
    include: {
      logs: {
        orderBy: { loggedAt: 'desc' },
        take: 50,
      },
    },
  });

  if (!medication) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'Medication not found' }, { status: 404 });
  }

  if (medication.warriorId !== session.userId) {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Forbidden' }, { status: 403 });
  }

  return NextResponse.json(medication);
}

export async function PATCH(req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await context.params;
  const medication = await prisma.medication.findUnique({ where: { id } });

  if (!medication) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'Medication not found' }, { status: 404 });
  }

  if (medication.warriorId !== session.userId) {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Forbidden' }, { status: 403 });
  }

  if (medication.deletedAt) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Cannot modify an archived medication' }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Malformed JSON payload' }, { status: 400 });
  }

  const parseResult = medicationUpdateSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const dataToUpdate: {
    name?: string;
    dosage?: string;
    frequency?: string;
    timesOfDay?: string;
  } = {};

  if (parseResult.data.name !== undefined) dataToUpdate.name = parseResult.data.name;
  if (parseResult.data.dosage !== undefined) dataToUpdate.dosage = parseResult.data.dosage;
  if (parseResult.data.frequency !== undefined) dataToUpdate.frequency = parseResult.data.frequency;
  if (parseResult.data.timesOfDay !== undefined) dataToUpdate.timesOfDay = parseResult.data.timesOfDay;

  const updated = await prisma.medication.update({
    where: { id },
    data: dataToUpdate,
    include: {
      logs: {
        orderBy: { loggedAt: 'desc' },
        take: 20,
      },
    },
  });

  return NextResponse.json(updated);
}

export async function PUT(req: Request, context: RouteContext) {
  return PATCH(req, context);
}

export async function DELETE(_req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await context.params;
  const medication = await prisma.medication.findUnique({ where: { id } });

  if (!medication) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'Medication not found' }, { status: 404 });
  }

  if (medication.warriorId !== session.userId) {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Forbidden' }, { status: 403 });
  }

  // Soft-delete: sets deletedAt timestamp rather than destroying historical MedicationLog rows.
  // Preserves full adherence audit history per PRD Section 24 and AGENTS.md Section 2.
  await prisma.medication.update({
    where: { id },
    data: { deletedAt: new Date() },
  });

  return NextResponse.json({ message: 'Medication archived successfully' });
}
