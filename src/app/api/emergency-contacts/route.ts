import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

import { emergencyContactSchema, formatZodError } from '@/lib/validations';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const contacts = await prisma.emergencyContact.findMany({
    where: { warriorId: session.userId },
    orderBy: { id: 'asc' },
  });

  return NextResponse.json(contacts);
}

export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const body = await req.json();
  const parseResult = emergencyContactSchema.safeParse(body);

  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { name, phone, relation } = parseResult.data;

  const contact = await prisma.emergencyContact.create({
    data: {
      warriorId: session.userId,
      name,
      phone,
      relation,
    },
  });

  return NextResponse.json(contact, { status: 201 });
}
