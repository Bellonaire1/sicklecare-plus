import { NextResponse } from 'next/server';
import { getSession, clearSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const [user, medicalId, emergencyContacts] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.userId },
      select: { id: true, email: true, name: true, role: true, emailVerified: true, dateOfBirth: true, createdAt: true },
    }),
    prisma.medicalId.findUnique({ where: { warriorId: session.userId } }),
    prisma.emergencyContact.findMany({ where: { warriorId: session.userId }, orderBy: { id: 'asc' } }),
  ]);

  if (!user) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({ ...user, medicalId, emergencyContacts });
}

export async function DELETE() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  // Erase account and all data. Order matters: models whose onDelete is
  // Restrict (crisis/symptom/lab/record/SOS/medication logs, audit logs) must
  // be deleted explicitly before the user row, whose Cascade relations
  // (caregiver links, consent grants, contacts, medical id, hydration logs,
  // medications, appointments) are then removed by the delete.
  //
  // NOTE: Legal retention holds (NDPR) may require deferring hard deletion
  // until a defined retention period; no retention policy is configured yet,
  // so this performs full erasure. Revisit once policy is set.
  await prisma.$transaction([
    prisma.medicationLog.deleteMany({ where: { medication: { warriorId: session.userId } } }),
    prisma.auditLog.deleteMany({
      where: { OR: [{ actorUserId: session.userId }, { targetUserId: session.userId }] },
    }),
    prisma.crisisLog.deleteMany({ where: { warriorId: session.userId } }),
    prisma.symptomLog.deleteMany({ where: { warriorId: session.userId } }),
    prisma.labResult.deleteMany({ where: { warriorId: session.userId } }),
    prisma.medicalRecord.deleteMany({ where: { warriorId: session.userId } }),
    prisma.sOSEvent.deleteMany({ where: { warriorId: session.userId } }),
    prisma.user.delete({ where: { id: session.userId } }),
  ]);

  await clearSession();

  return NextResponse.json({ message: 'Account and all associated data have been erased.' });
}
