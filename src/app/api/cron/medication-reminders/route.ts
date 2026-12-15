import { NextResponse } from 'next/server';
import crypto from 'node:crypto';
import { getCronSecret } from '@/lib/notifications/vapid';
import { runMedicationReminderDispatch } from '@/lib/notifications/dispatch';

function safeCompareSecret(provided: string, expected: string): boolean {
  if (!provided || !expected) return false;
  const providedBuf = Buffer.from(provided);
  const expectedBuf = Buffer.from(expected);
  if (providedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(providedBuf, expectedBuf);
}

function isAuthorizedCron(req: Request): boolean {
  const cronSecret = getCronSecret();
  if (!cronSecret || cronSecret.trim().length === 0) {
    return false;
  }

  const authHeader = req.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (safeCompareSecret(token, cronSecret)) {
      return true;
    }
  }

  const headerSecret = req.headers.get('x-cron-secret');
  if (headerSecret && safeCompareSecret(headerSecret.trim(), cronSecret)) {
    return true;
  }

  return false;
}

export async function POST(req: Request) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json(
      { code: 'UNAUTHORIZED', message: 'Unauthorized cron invocation' },
      { status: 401 }
    );
  }

  try {
    const summary = await runMedicationReminderDispatch();
    // Aggregate operational telemetry only: no patient identifiers, medications,
    // subscription endpoints, message contents, or scheduler credentials.
    console.info('medication_reminder_dispatch', JSON.stringify({
      status: summary.success ? 'ok' : 'partial',
      dryRun: summary.dryRun,
      scannedWarriors: summary.scannedWarriors,
      occurrencesFound: summary.occurrencesFound,
      dispatched: summary.dispatched,
      failed: summary.failed,
      suppressed: summary.suppressed,
    }));
    return NextResponse.json(summary);
  } catch (_err: unknown) {
    console.error('medication_reminder_dispatch', JSON.stringify({ status: 'error' }));
    return NextResponse.json(
      { code: 'INTERNAL_ERROR', message: 'Internal reminder dispatch error' },
      { status: 500 }
    );
  }
}

// GET is explicitly rejected: background dispatch causes database mutations and must be invoked via POST
export async function GET() {
  return NextResponse.json(
    { code: 'METHOD_NOT_ALLOWED', message: 'Medication reminder cron trigger requires POST' },
    { status: 405, headers: { Allow: 'POST' } }
  );
}
