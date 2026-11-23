/**
 * Deterministic Medication Reminder Scheduler
 * Handles timezone conversions, DST transitions, and occurrence calculation
 * using standard IANA timezones and an injectable clock for pure unit testing.
 */

export const DEFAULT_TIMEZONE = 'Africa/Lagos';

export const SUPPORTED_REMINDER_FREQUENCIES = [
  'DAILY',
  'TWICE_DAILY',
  'THREE_TIMES_DAILY',
] as const;

export type SupportedReminderFrequency = (typeof SUPPORTED_REMINDER_FREQUENCIES)[number];

/**
 * Returns true if the string is a valid IANA timezone recognized by the runtime.
 */
export function isValidIanaTimezone(tz: unknown): tz is string {
  if (typeof tz !== 'string' || !tz.trim()) {
    return false;
  }
  try {
    Intl.DateTimeFormat(undefined, { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

/**
 * Returns true if the frequency has deterministic background dispatch support.
 * EVERY_OTHER_DAY, WEEKLY, and AS_NEEDED are intentionally excluded in Phase 1
 * until explicit schedule semantics exist.
 */
export function isSupportedFrequency(freq: string): freq is SupportedReminderFrequency {
  return SUPPORTED_REMINDER_FREQUENCIES.includes(freq as SupportedReminderFrequency);
}

/**
 * Extracts year, month, day, hour, minute, second for a UTC date formatted in a specific timezone.
 */
export function getLocalParts(
  date: Date,
  timeZone: string
): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateString: string;
} {
  if (!isValidIanaTimezone(timeZone)) {
    throw new Error(`Invalid or unconfirmed IANA timezone: ${String(timeZone)}`);
  }

  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timeZone.trim(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes): number => {
    const p = parts.find((part) => part.type === type);
    return p ? parseInt(p.value, 10) : 0;
  };

  const year = get('year');
  const month = get('month');
  const day = get('day');
  const rawHour = get('hour');
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = get('minute');
  const second = get('second');

  const mm = String(month).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const dateString = `${year}-${mm}-${dd}`;

  return { year, month, day, hour, minute, second, dateString };
}

/**
 * Converts a local wall-clock date and time (in specified IANA timezone)
 * to the exact corresponding UTC Date object.
 *
 * DST Transition Policies:
 * 1. Spring-forward policy (gap): If a local time does not exist because clocks
 *    jumped forward (e.g. 02:00 -> 03:00 in America/New_York on 2026-03-08),
 *    the scheduler safely advances forward to the next valid local time (03:00:00).
 *    A dose scheduled at 02:30 will fire as soon as the clock enters the valid hour,
 *    never erroneously stepping backward to 01:30.
 * 2. Fall-back policy (overlap): When clocks fall back (e.g. 02:00 -> 01:00 in
 *    America/New_York on 2026-11-01), the ambiguous hour occurs twice. The scheduler
 *    deterministically resolves to exactly one occurrence (the initial occurrence).
 */
export function localTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  timeZone: string
): Date {
  if (!isValidIanaTimezone(timeZone)) {
    throw new Error(`Invalid or unconfirmed IANA timezone: ${String(timeZone)}`);
  }

  const targetMs = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guessUtc = targetMs;

  let matched = false;
  for (let i = 0; i < 6; i++) {
    const d = new Date(guessUtc);
    const local = getLocalParts(d, timeZone);
    const localMs = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);
    const diff = targetMs - localMs;

    if (diff === 0) {
      matched = true;
      break;
    }
    guessUtc += diff;
  }

  // Exact match found (standard time, DST, or fall-back overlap)
  if (matched) {
    return new Date(guessUtc);
  }

  // SPRING-FORWARD GAP HANDLING:
  // If matched is false, the requested local wall-clock time does not exist
  // because it falls inside a DST spring-forward gap.
  // Find the smallest UTC minute timestamp where localMs >= targetMs,
  // which lands precisely on the next valid local time after the transition.
  let low = guessUtc - 3 * 3600 * 1000;
  let high = guessUtc + 3 * 3600 * 1000;
  let bestUtc = high;

  while (low <= high) {
    const mid = Math.floor((low + high) / (2 * 60 * 1000)) * (60 * 1000);
    const d = new Date(mid);
    const local = getLocalParts(d, timeZone);
    const localMs = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute, local.second);

    if (localMs >= targetMs) {
      bestUtc = mid;
      high = mid - 60 * 1000;
    } else {
      low = mid + 60 * 1000;
    }
  }

  return new Date(bestUtc);
}

/**
 * Parses timesOfDay string (e.g. "08:00, 20:00") into normalized array of { hour, minute, timeString }.
 */
export function parseTimesOfDay(
  timesOfDay: string
): Array<{ hour: number; minute: number; timeString: string }> {
  if (!timesOfDay || !timesOfDay.trim()) {
    return [];
  }

  return timesOfDay
    .split(',')
    .map((t) => t.trim())
    .filter((t) => /^([01]\d|2[0-3]):([0-5]\d)$/.test(t))
    .map((t) => {
      const [h, m] = t.split(':').map((num) => parseInt(num, 10));
      const hh = String(h).padStart(2, '0');
      const mm = String(m).padStart(2, '0');
      return { hour: h, minute: m, timeString: `${hh}:${mm}` };
    });
}

/**
 * Calculates the exact scheduled UTC occurrences for a medication on a given local date.
 */
export function getScheduledOccurrencesForDate(
  timesOfDay: string,
  frequency: string,
  referenceDate: Date,
  timeZone: string
): Date[] {
  if (!isSupportedFrequency(frequency) || !isValidIanaTimezone(timeZone)) {
    return [];
  }

  const times = parseTimesOfDay(timesOfDay);
  if (times.length === 0) {
    return [];
  }

  const local = getLocalParts(referenceDate, timeZone);

  return times.map((t) =>
    localTimeToUtc(local.year, local.month, local.day, t.hour, t.minute, timeZone)
  );
}

/**
 * Finds all scheduled dose occurrences falling within the [windowStartUtc, windowEndUtc] range.
 * Checks adjacent local days to ensure complete coverage across midnight crossovers.
 */
export function getOccurrencesInWindow(
  medication: { timesOfDay: string; frequency: string },
  timeZone: string,
  windowStartUtc: Date,
  windowEndUtc: Date
): Date[] {
  if (!isSupportedFrequency(medication.frequency) || !isValidIanaTimezone(timeZone)) {
    return [];
  }

  const candidates: Date[] = [];
  const startMs = windowStartUtc.getTime();
  const endMs = windowEndUtc.getTime();

  // Scan 1 day before start to 1 day after end to safely cover all timezone offsets (-12 to +14)
  const oneDayMs = 24 * 60 * 60 * 1000;
  for (let cursor = startMs - oneDayMs; cursor <= endMs + oneDayMs; cursor += oneDayMs) {
    const dayDate = new Date(cursor);
    const dayOccurrences = getScheduledOccurrencesForDate(
      medication.timesOfDay,
      medication.frequency,
      dayDate,
      timeZone
    );

    for (const occ of dayOccurrences) {
      const occMs = occ.getTime();
      if (occMs >= startMs && occMs <= endMs) {
        if (!candidates.some((c) => c.getTime() === occMs)) {
          candidates.push(occ);
        }
      }
    }
  }

  return candidates.sort((a, b) => a.getTime() - b.getTime());
}

/**
 * Approximate dose suppression heuristic: DISABLED per Prompt 03AP.
 *
 * In Phase 1, MedicationLog records only `createdAt` / `takenAt` and does NOT link
 * to a specific scheduledOccurrenceUtc. An ad-hoc or delayed dose logged within minutes
 * of a scheduled dose must not silently suppress the scheduled reminder.
 *
 * Per PRD Section 24 and AGENTS.md, reminders must be sent independently;
 * deduplication is owned strictly and atomically by MedicationDeliveryLog.
 *
 * Medication reminders must be suppressed ONLY when:
 * a. Already dispatched for that exact occurrence (recorded in MedicationDeliveryLog), OR
 * b. The medication is inactive, deleted, or outside active date bounds.
 *
 * This function returns false to prevent erroneous suppression based on approximate timestamps.
 */
export function isDoseExactMatch(
  _loggedAt: Date,
  _scheduledOccurrenceUtc: Date,
  _toleranceMinutes: number = 5
): boolean {
  return false;
}
