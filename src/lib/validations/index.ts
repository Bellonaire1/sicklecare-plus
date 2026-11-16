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
