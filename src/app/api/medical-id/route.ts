import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

import { medicalIdSchema, formatZodError } from '@/lib/validations';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const [user, medicalId] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: {
        id: true,
        name: true,
        emergencyContacts: {
          select: {
            id: true,
            name: true,
            phone: true,
            relation: true,
          },
        },
      },
    }),
    prisma.medicalId.findUnique({
      where: { warriorId: session.userId },
    }),
  ]);

  if (!user) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
  }

  const emergencyContacts = user.emergencyContacts ?? [];

  return NextResponse.json({
    id: medicalId?.id ?? null,
    warriorId: session.userId,
    name: user.name,
    bloodType: medicalId?.bloodType ?? null,
    allergies: medicalId?.allergies ?? null,
    baselineHb: medicalId?.baselineHb ?? null,
    physicianName: medicalId?.physicianName ?? null,
    physicianPhone: medicalId?.physicianPhone ?? null,
    emergencyContacts,
    warrior: {
      name: user.name,
      emergencyContacts,
    },
  });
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
