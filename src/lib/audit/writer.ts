import { prisma } from '@/lib/db';

export interface AuditLogEntryParams {
  actorUserId: string;
  targetUserId: string;
  resourceType: string;
  resourceId: string;
  action: string;
}

/**
  Writes an entry to the AuditLog model whenever a user accesses or modifies another user's health data.
  Per PRD Section 44 and AGENTS.md Section 3 & 4, every cross-user data access path MUST write an AuditLog entry.
 */
export async function logCrossUserAccess({
  actorUserId,
  targetUserId,
  resourceType,
  resourceId,
  action,
}: AuditLogEntryParams): Promise<void> {
  // If an actor is accessing their own data, audit logging for cross-user access is not required
  if (actorUserId === targetUserId) {
    return;
  }

  try {
    await prisma.auditLog.create({
      data: {
        actorUserId,
        targetUserId,
        resourceType,
        resourceId,
        action,
      },
    });
  } catch (error) {
    // Log audit failure but do not throw unhandled exception to prevent crashing main thread
    console.error('[AuditLog] Failed to record cross-user access event:', error);
  }
}
