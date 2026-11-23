import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';
import {
  pushSubscriptionSchema,
  deleteSubscriptionSchema,
  formatZodError,
} from '@/lib/validations';
import {
  encryptSubscriptionKey,
  isSubscriptionEncryptionConfigured,
} from '@/lib/notifications/vapid';

const MAX_PAYLOAD_BYTES = 16384; // 16 KB

function isSameOriginRequest(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true; // Non-browser request or same-origin without Origin header
  const host = req.headers.get('host');
  if (!host) return false;
  try {
    const originUrl = new URL(origin);
    return originUrl.host === host;
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Cross-origin request blocked' },
      { status: 403 }
    );
  }

  const contentLength = req.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds 16KB limit' },
      { status: 413 }
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Not authenticated' },
      { status: 401 }
    );
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Only warrior accounts can register push subscriptions' },
      { status: 403 }
    );
  }

  // Encryption Safety Gate:
  // Subscription keys must never be accepted or stored in plaintext.
  // Missing or invalid encryption configuration rejects registration before any database write.
  if (!isSubscriptionEncryptionConfigured()) {
    return NextResponse.json(
      {
        code: 'CONFIGURATION_ERROR',
        message: 'Push subscription encryption is not configured on the server',
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'Malformed JSON payload' },
      { status: 400 }
    );
  }

  const parseResult = pushSubscriptionSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { endpoint, keys, userAgent } = parseResult.data;

  // Sensitive keys must be encrypted at rest
  const encryptedP256dh = encryptSubscriptionKey(keys.p256dh);
  const encryptedAuth = encryptSubscriptionKey(keys.auth);

  // OWNER-LOCKED SEMANTICS:
  // A different logged-in warrior must NEVER silently claim an existing user's endpoint.
  const existing = await prisma.pushSubscription.findUnique({
    where: { endpoint },
  });

  if (existing) {
    if (existing.userId !== session.userId) {
      // Foreign-owner collision: if the endpoint is still active under another account, reject
      if (!existing.revokedAt) {
        return NextResponse.json(
          {
            code: 'SUBSCRIPTION_CONFLICT',
            message: 'Push endpoint is already registered to another user account. The prior account must unsubscribe first.',
          },
          { status: 409 }
        );
      }
      // Shared device case: previous owner explicitly unsubscribed/revoked.
      // Clean up the stale revoked record of the prior owner before registering the new owner.
      await prisma.pushSubscription.delete({
        where: { id: existing.id },
      });
    } else {
      // Same-owner re-registration: update keys, clear revoked status
      const updated = await prisma.pushSubscription.update({
        where: { id: existing.id },
        data: {
          p256dhKey: encryptedP256dh,
          authKey: encryptedAuth,
          userAgent: userAgent || null,
          revokedAt: null,
        },
      });

      return NextResponse.json({
        success: true,
        id: updated.id,
      });
    }
  }

  // Create new subscription record bound strictly to the current authenticated warrior
  const subscription = await prisma.pushSubscription.create({
    data: {
      userId: session.userId,
      endpoint,
      p256dhKey: encryptedP256dh,
      authKey: encryptedAuth,
      userAgent: userAgent || null,
      revokedAt: null,
    },
  });

  return NextResponse.json({
    success: true,
    id: subscription.id,
  });
}

export async function DELETE(req: Request) {
  if (!isSameOriginRequest(req)) {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Cross-origin request blocked' },
      { status: 403 }
    );
  }

  const contentLength = req.headers.get('content-length');
  if (contentLength && parseInt(contentLength, 10) > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { code: 'PAYLOAD_TOO_LARGE', message: 'Request payload exceeds 16KB limit' },
      { status: 413 }
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { code: 'UNAUTHENTICATED', message: 'Not authenticated' },
      { status: 401 }
    );
  }

  if (session.role !== 'WARRIOR') {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Only warrior accounts can revoke push subscriptions' },
      { status: 403 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { code: 'INVALID_INPUT', message: 'Malformed JSON payload' },
      { status: 400 }
    );
  }

  const parseResult = deleteSubscriptionSchema.safeParse(body);
  if (!parseResult.success) {
    return NextResponse.json(formatZodError(parseResult.error), { status: 400 });
  }

  const { endpoint } = parseResult.data;

  const subscription = await prisma.pushSubscription.findUnique({
    where: { endpoint },
  });

  if (!subscription) {
    return NextResponse.json(
      { code: 'NOT_FOUND', message: 'Subscription not found' },
      { status: 404 }
    );
  }

  if (subscription.userId !== session.userId) {
    return NextResponse.json(
      { code: 'FORBIDDEN', message: 'Cannot revoke subscription owned by another warrior' },
      { status: 403 }
    );
  }

  await prisma.pushSubscription.update({
    where: { id: subscription.id },
    data: { revokedAt: new Date() },
  });

  return NextResponse.json({ success: true });
}
