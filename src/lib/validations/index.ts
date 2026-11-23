import { z } from 'zod';

export function formatZodError(error: z.ZodError) {
  const firstIssue = error.issues[0];
  const fieldPath = firstIssue?.path.map(String).join('.') || 'all';
  return {
    code: 'INVALID_INPUT',
    message: firstIssue?.message || 'Invalid input',
    field: fieldPath,
  };
}

export const registerSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .email('Invalid email address'),
  password: z
    .string()
    .min(1, 'Missing required fields')
    .min(8, 'Password must be at least 8 characters'),
  name: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .refine((val) => val.split(/\s+/).filter(Boolean).length >= 2, {
      message: 'Please enter at least first and last name',
    })
    .refine((val) => !/[^a-zA-Z\s]/.test(val), {
      message: 'Full Name Must Use Only Letters',
    }),
  firstName: z.string().optional(),
  middleName: z.string().optional(),
  lastName: z.string().optional(),
  role: z.enum(['WARRIOR', 'CAREGIVER', 'PROVIDER']),
  dateOfBirth: z
    .string()
    .min(1, 'Missing required fields')
    .refine((val) => !isNaN(Date.parse(val)), {
      message: 'Invalid date format',
    }),
});

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .email('Invalid email address'),
  password: z
    .string()
    .min(1, 'Missing required fields'),
});

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .email('Invalid email address'),
});

export const resetPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .email('Invalid email address'),
  code: z
    .string()
    .trim()
    .min(1, 'Reset code is required'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters'),
});

export const emergencyContactSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Missing required fields'),
  phone: z
    .string()
    .trim()
    .min(1, 'Missing required fields')
    .regex(/^\+?[\d\s\-().]{7,20}$/, 'Invalid phone number format'),
  relation: z
    .string()
    .trim()
    .min(1, 'Missing required fields'),
});

export const medicalIdSchema = z.object({
  bloodType: z.string().nullable().optional(),
  allergies: z
    .string()
    .trim()
    .min(1, 'Allergies field is required'),
  baselineHb: z
    .number()
    .min(1.0, 'Baseline hemoglobin must be between 1.0 and 25.0 g/dL')
    .max(25.0, 'Baseline hemoglobin must be between 1.0 and 25.0 g/dL')
    .nullable()
    .optional(),
  physicianName: z.string().nullable().optional(),
  physicianPhone: z.string().nullable().optional(),
});

export const crisisLogSchema = z.object({
  painScore: z
    .number()
    .int('Pain score must be a whole number')
    .min(1, 'Pain score must be between 1 and 10')
    .max(10, 'Pain score must be between 1 and 10'),
  bodyLocation: z
    .string()
    .trim()
    .min(1, 'Body location is required'),
  trigger: z.string().trim().nullable().optional(),
  medicationTaken: z.boolean().optional(),
  loggedAt: z.string().datetime().optional(),
});

export const symptomLogSchema = z.object({
  symptom: z
    .string()
    .trim()
    .min(1, 'Symptom is required'),
  severity: z
    .number()
    .int('Severity must be a whole number')
    .min(1, 'Severity must be between 1 and 10')
    .max(10, 'Severity must be between 1 and 10'),
  notes: z.string().trim().nullable().optional(),
  loggedAt: z.string().datetime().optional(),
});

export const hydrationLogSchema = z.object({
  amountMl: z
    .number()
    .int('Amount must be a whole number')
    .positive('Amount must be greater than 0'),
  loggedAt: z.string().datetime().optional(),
});

export const aiChatSchema = z.object({
  message: z
    .string()
    .trim()
    .min(1, 'Message is required')
    .max(1000, 'Message is too long'),
});

const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

export const MEDICATION_FREQUENCIES = [
  'DAILY',
  'TWICE_DAILY',
  'THREE_TIMES_DAILY',
  'EVERY_OTHER_DAY',
  'WEEKLY',
  'AS_NEEDED',
] as const;

export type MedicationFrequency = (typeof MEDICATION_FREQUENCIES)[number];

export const medicationCreateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Medication name is required')
    .max(100, 'Medication name must be 100 characters or fewer'),
  dosage: z
    .string()
    .trim()
    .min(1, 'Prescribed dosage is required')
    .max(100, 'Dosage must be 100 characters or fewer'),
  frequency: z.enum(MEDICATION_FREQUENCIES, {
    message: 'Invalid medication frequency',
  }),
  timesOfDay: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true; // May be empty for AS_NEEDED
        const parts = val.split(',').map((t) => t.trim()).filter(Boolean);
        return parts.every((t) => TIME_REGEX.test(t));
      },
      { message: 'Times of day must be comma-separated 24-hour times (HH:MM)' },
    ),
});

export const medicationUpdateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Medication name is required')
    .max(100, 'Medication name must be 100 characters or fewer')
    .optional(),
  dosage: z
    .string()
    .trim()
    .min(1, 'Prescribed dosage is required')
    .max(100, 'Dosage must be 100 characters or fewer')
    .optional(),
  frequency: z
    .enum(MEDICATION_FREQUENCIES, {
      message: 'Invalid medication frequency',
    })
    .optional(),
  timesOfDay: z
    .string()
    .trim()
    .refine(
      (val) => {
        if (!val) return true;
        const parts = val.split(',').map((t) => t.trim()).filter(Boolean);
        return parts.every((t) => TIME_REGEX.test(t));
      },
      { message: 'Times of day must be comma-separated 24-hour times (HH:MM)' },
    )
    .optional(),
}).refine(
  (data) => data.name !== undefined || data.dosage !== undefined || data.frequency !== undefined || data.timesOfDay !== undefined,
  { message: 'At least one field must be provided for update' },
);

export const medicationLogSchema = z
  .object({
    status: z.enum(['TAKEN', 'SKIPPED', 'SNOOZED'], {
      message: 'Status must be TAKEN, SKIPPED, or SNOOZED',
    }),
    loggedAt: z.string().datetime({ offset: true }).optional(),
    clientLogId: z.string().trim().optional(),
    scheduledTime: z.string().optional(),
  })
  .refine(
    (data) => !data.clientLogId || (typeof data.loggedAt === 'string' && data.loggedAt.trim().length > 0),
    {
      message: 'loggedAt is required when clientLogId is provided',
      path: ['loggedAt'],
    },
  );

export function isValidPushEndpoint(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.port && parsed.port !== '443') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.corp') ||
      host.endsWith('.lan') ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.')
    ) {
      return false;
    }
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172) {
      const secondOctet = parseInt(match172[1], 10);
      if (secondOctet >= 16 && secondOctet <= 31) return false;
    }
    return true;
  } catch {
    return false;
  }
}

export const pushSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(1, 'Endpoint is required')
    .max(2048, 'Endpoint exceeds maximum URL length')
    .url('Endpoint must be a valid URL')
    .refine(isValidPushEndpoint, {
      message: 'Endpoint must be a secure public HTTPS push gateway URL',
    }),
  keys: z.object({
    p256dh: z
      .string()
      .trim()
      .min(1, 'p256dh key is required')
      .max(256, 'p256dh key exceeds maximum length'),
    auth: z
      .string()
      .trim()
      .min(1, 'auth key is required')
      .max(256, 'auth key exceeds maximum length'),
  }),
  userAgent: z.string().max(500, 'User agent exceeds maximum length').optional(),
});

export const deleteSubscriptionSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .min(1, 'Endpoint is required')
    .max(2048, 'Endpoint exceeds maximum URL length')
    .url('Endpoint must be a valid URL')
    .refine(isValidPushEndpoint, {
      message: 'Endpoint must be a secure public HTTPS push gateway URL',
    }),
});

export const reminderPreferencesSchema = z.object({
  enabled: z.boolean({
    message: 'enabled must be a boolean',
  }),
  timezone: z
    .string()
    .trim()
    .min(1, 'Timezone is required')
    .refine(
      (tz) => {
        try {
          Intl.DateTimeFormat(undefined, { timeZone: tz });
          return true;
        } catch {
          return false;
        }
      },
      { message: 'Invalid IANA timezone' }
    ),
});
