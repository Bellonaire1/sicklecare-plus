import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth/session';
import { prisma } from '@/lib/db';

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ code: 'UNAUTHENTICATED', message: 'Not authenticated' }, { status: 401 });
  }

  const userId = session.userId;

  const [user, medicalId, emergencyContacts, crisisLogs, symptomLogs, hydrationLogs, medications, appointments, labResults, medicalRecords, sosEvents] =
    await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          name: true,
          middleName: true,
          role: true,
          isMinor: true,
          emailVerified: true,
          dateOfBirth: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.medicalId.findUnique({ where: { warriorId: userId } }),
      prisma.emergencyContact.findMany({ where: { warriorId: userId }, orderBy: { id: 'asc' } }),
      prisma.crisisLog.findMany({ where: { warriorId: userId }, orderBy: { loggedAt: 'desc' } }),
      prisma.symptomLog.findMany({ where: { warriorId: userId }, orderBy: { loggedAt: 'desc' } }),
      prisma.hydrationLog.findMany({ where: { warriorId: userId }, orderBy: { loggedAt: 'desc' } }),
      prisma.medication.findMany({
        where: { warriorId: userId },
        include: { logs: { orderBy: { loggedAt: 'desc' } } },
        orderBy: { createdAt: 'desc' },
      }),
      prisma.appointment.findMany({ where: { warriorId: userId }, orderBy: { scheduledAt: 'desc' } }),
      prisma.labResult.findMany({ where: { warriorId: userId }, orderBy: { recordedAt: 'desc' } }),
      prisma.medicalRecord.findMany({ where: { warriorId: userId }, orderBy: { createdAt: 'desc' } }),
      prisma.sOSEvent.findMany({ where: { warriorId: userId }, orderBy: { triggeredAt: 'desc' } }),
    ]);

  if (!user) {
    return NextResponse.json({ code: 'NOT_FOUND', message: 'User not found' }, { status: 404 });
  }

  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    user,
    medicalId,
    emergencyContacts,
    crisisLogs,
    symptomLogs,
    hydrationLogs,
    medications,
    appointments,
    labResults,
    medicalRecords,
    sosEvents,
  });
}
