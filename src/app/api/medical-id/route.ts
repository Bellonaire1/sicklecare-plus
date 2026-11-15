import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

import { medicalIdSchema, formatZodError } from '@/lib/validations';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const medicalId = await prisma.medicalId.findUnique({
    where: { warriorId: session.userId },
    include: { warrior: { select: { emergencyContacts: true } } },
  });

  return NextResponse.json(medicalId ?? { warriorId: session.userId });
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const body = await req.json();
  const parseResult = medicalIdSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { bloodType, allergies, baselineHb, physicianName, physicianPhone } = parseResult.data;

  const medicalId = await prisma.medicalId.upsert({
    where: { warriorId: session.userId },
    update: {
      bloodType: bloodType || null,
      allergies,
      baselineHb: baselineHb ?? null,
      physicianName: physicianName || null,
      physicianPhone: physicianPhone || null,
    },
    create: {
      warriorId: session.userId,
      bloodType: bloodType || null,
      allergies,
      baselineHb: baselineHb ?? null,
      physicianName: physicianName || null,
      physicianPhone: physicianPhone || null,
    },
  });

  return NextResponse.json(medicalId);
}
