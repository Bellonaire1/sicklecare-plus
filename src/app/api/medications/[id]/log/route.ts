import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import { medicationLogSchema, formatZodError } from '@/lib/validations';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_req: Request, context: RouteContext) {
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

  const logs = await prisma.medicationLog.findMany({
    where: { medicationId: id },
    orderBy: { loggedAt: 'desc' },
    take: 100,
  });

  return NextResponse.json(logs);
}

export async function POST(req: Request, context: RouteContext) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Only warrior accounts can log medication doses at this time' }, { status: 403 });
  }

  const { id } = await context.params;
  const medication = await prisma.medication.findUnique({ where: { id } });

  if (!medication) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'Medication not found' }, { status: 404 });
  }

  if (medication.warriorId !== session.userId) {
    return NextResponse.json({ code: 'FORBIDDEN', message: 'Forbidden' }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ code: 'INVALID_INPUT', message: 'Malformed JSON payload' }, { status: 400 });
  }

  const parseResult = medicationLogSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { status, loggedAt, clientLogId } = parseResult.data;

  // Security & Integrity: clientLogId requires an explicit, valid loggedAt timestamp
  if (clientLogId && !loggedAt) {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'loggedAt is required when clientLogId is provided', field: 'loggedAt' },
      { status: 400 },
    );
  }

  let incomingEpochMs: number | null = null;
  if (loggedAt !== undefined) {
    incomingEpochMs = new Date(loggedAt).getTime();
    if (isNaN(incomingEpochMs)) {
      return NextResponse.json(
        { code: 'INVALID_INPUT', message: 'Invalid date format for loggedAt', field: 'loggedAt' },
        { status: 400 },
      );
    }
  }

  // Idempotency: verify existing clientLogId if supplied
  if (clientLogId) {
    const existing = await prisma.medicationLog.findUnique({
      where: { id: clientLogId },
      include: {
        medication: {
          select: { id: true, warriorId: true },
        },
      },
    });

    if (existing) {
      // Security Check 1: Must belong to this exact medication and the authenticated warrior
      if (
        existing.medicationId !== id ||
        existing.medication.warriorId !== session.userId
      ) {
        // ID collision with an unowned or cross-account record.
        // Fail safe without disclosing metadata from the colliding record.
        return NextResponse.json(
          { code: 'ID_CONFLICT', message: 'Event ID collision with an existing resource' },
          { status: 409 },
        );
      }

      // Security Check 2: Payload integrity check. If status changed, reject as ID conflict.
      if (existing.status !== status) {
        return NextResponse.json(
          { code: 'ID_CONFLICT', message: 'Event ID collision with conflicting payload status' },
          { status: 409 },
        );
      }

      // Security Check 3: Timestamp integrity check. Reusing ID with different timestamp is rejected.
      // Requires exact equality of normalized epoch milliseconds.
      if (incomingEpochMs === null) {
        return NextResponse.json(
          { code: 'INVALID_INPUT', message: 'loggedAt is required when clientLogId is provided', field: 'loggedAt' },
          { status: 400 },
        );
      }
      const existingTime = new Date(existing.loggedAt).getTime();
      if (existingTime !== incomingEpochMs) {
        return NextResponse.json(
          { code: 'ID_CONFLICT', message: 'Event ID collision with conflicting timestamp' },
          { status: 409 },
        );
      }

      // Exact matching idempotent duplicate: return existing log safely
      return NextResponse.json(
        {
          id: existing.id,
          medicationId: existing.medicationId,
          status: existing.status,
          needsReview: existing.needsReview,
          loggedAt: existing.loggedAt,
        },
        { status: 200 },
      );
    }
  }

  const targetLoggedAt = incomingEpochMs !== null ? new Date(incomingEpochMs) : new Date();

  // 15-Minute Divergent Dose Status Check (PRD Section 24)
  // Check if an existing log for this medication was recorded within +/- 15 minutes.
  const fifteenMinutesMs = 15 * 60 * 1000;
  const windowStart = new Date(targetLoggedAt.getTime() - fifteenMinutesMs);
  const windowEnd = new Date(targetLoggedAt.getTime() + fifteenMinutesMs);

  const existingLogsInWindow = await prisma.medicationLog.findMany({
    where: {
      medicationId: id,
      loggedAt: {
        gte: windowStart,
        lte: windowEnd,
      },
    },
  });

  // Flag conflict ONLY if there is a divergent dose status (e.g. TAKEN vs. SKIPPED)
  // within the 15-minute window. Identical statuses (e.g. TAKEN and TAKEN) are not contradictory.
  const conflictingLogsInWindow = existingLogsInWindow.filter(
    (l) => l.status !== status && (!clientLogId || l.id !== clientLogId),
  );
  const shouldFlagReview = conflictingLogsInWindow.length > 0;

  if (shouldFlagReview) {
    // Retain all entries (append-only) and flag prior in-window conflicting records for review
    await prisma.medicationLog.updateMany({
      where: {
        id: { in: conflictingLogsInWindow.map((l) => l.id) },
      },
      data: { needsReview: true },
    });
  }

  // Append-only: create new MedicationLog row using clientLogId as primary key if supplied
  try {
    const log = await prisma.medicationLog.create({
      data: {
        ...(clientLogId ? { id: clientLogId } : {}),
        medicationId: id,
        status,
        needsReview: shouldFlagReview,
        loggedAt: targetLoggedAt,
      },
    });

    return NextResponse.json(log, { status: 201 });
  } catch (err: unknown) {
    // Concurrency handling: catch unique constraint error (P2002) on primary key id
    if (
      err &&
      typeof err === 'object' &&
      'code' in err &&
      err.code === 'P2002' &&
      clientLogId
    ) {
      const winningRecord = await prisma.medicationLog.findUnique({
        where: { id: clientLogId },
        include: {
          medication: {
            select: { id: true, warriorId: true },
          },
        },
      });

      if (winningRecord) {
        const matchesMed = winningRecord.medicationId === id;
        const matchesOwner = winningRecord.medication.warriorId === session.userId;
        const matchesStatus = winningRecord.status === status;
        const matchesTime =
          incomingEpochMs !== null &&
          new Date(winningRecord.loggedAt).getTime() === incomingEpochMs;

        if (matchesMed && matchesOwner && matchesStatus && matchesTime) {
          return NextResponse.json(
            {
              id: winningRecord.id,
              medicationId: winningRecord.medicationId,
              status: winningRecord.status,
              needsReview: winningRecord.needsReview,
              loggedAt: winningRecord.loggedAt,
            },
            { status: 200 },
          );
        }

        return NextResponse.json(
          { code: 'ID_CONFLICT', message: 'Event ID collision occurred during concurrent request' },
          { status: 409 },
        );
      }
    }
    throw err;
  }
}
