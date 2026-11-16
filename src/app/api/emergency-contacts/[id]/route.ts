import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { emergencyContactSchema, formatZodError } from '@/lib/validations';

interface RouteContext {
  params: Promise<{ id: string }> | { id: string };
}

export async function PUT(req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await Promise.resolve(context.params);

  const body = await req.json().catch(() => null);
  if (!body) {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Invalid request body' }, { status: 400 });
  }

  const parseResult = emergencyContactSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { name, phone, relation } = parseResult.data;

  try {
    // Atomically scoped by both contact ID and authenticated warriorId
    const { count } = await prisma.emergencyContact.updateMany({
      where: {
        id,
        warriorId: session.userId,
      },
      data: {
        name,
        phone,
        relation,
      },
    });

    if (count === 0) {
      // Returns consistent 404 for missing contacts and contacts owned by another warrior
      return NextResponse.json(
        { code: 'NOT_FOUND', message: 'Emergency contact not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      id,
      warriorId: session.userId,
      name,
      phone,
      relation,
    });
  } catch {
    return NextResponse.json(
      { code: 'INTERNAL_ERROR', message: 'Unable to update emergency contact due to a server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const { id } = await Promise.resolve(context.params);

  try {
    // Atomically scoped by both contact ID and authenticated warriorId
    const { count } = await prisma.emergencyContact.deleteMany({
      where: {
        id,
        warriorId: session.userId,
      },
    });

    if (count === 0) {
      // Returns consistent 404 for missing contacts and contacts owned by another warrior
      return NextResponse.json(
        { code: 'NOT_FOUND', message: 'Emergency contact not found' },
        { status: 404 }
      );
    }

    return NextResponse.json({ success: true, message: 'Emergency contact deleted' }, { status: 200 });
  } catch {
    return NextResponse.json(
      { code: 'INTERNAL_ERROR', message: 'Unable to delete emergency contact due to a server error' },
      { status: 500 }
    );
  }
}
