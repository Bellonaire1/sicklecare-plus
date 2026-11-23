import { describe, expect, it } from 'vitest';
import {
  isSupportedFrequency,
  isValidIanaTimezone,
  localTimeToUtc,
  getLocalParts,
  parseTimesOfDay,
  getScheduledOccurrencesForDate,
  getOccurrencesInWindow,
  isDoseExactMatch,
  DEFAULT_TIMEZONE,
} from '@/lib/notifications/scheduler';

describe('Deterministic Reminder Scheduler (Prompt 03AO / 03AP)', () => {
  describe('IANA Timezone Validation (Prompt 03AP Item C)', () => {
    it('validates genuine IANA timezones', () => {
      expect(isValidIanaTimezone('Africa/Lagos')).toBe(true);
      expect(isValidIanaTimezone('Europe/London')).toBe(true);
      expect(isValidIanaTimezone('America/New_York')).toBe(true);
      expect(isValidIanaTimezone('Asia/Tokyo')).toBe(true);
      expect(isValidIanaTimezone('UTC')).toBe(true);
    });

    it('rejects invalid or non-string timezone values', () => {
      expect(isValidIanaTimezone('')).toBe(false);
      expect(isValidIanaTimezone('   ')).toBe(false);
      expect(isValidIanaTimezone('Invalid/City')).toBe(false);
      expect(isValidIanaTimezone(null)).toBe(false);
      expect(isValidIanaTimezone(undefined)).toBe(false);
      expect(isValidIanaTimezone(12345)).toBe(false);
      expect(isValidIanaTimezone({})).toBe(false);
    });

    it('throws or rejects conversion when timezone is unconfirmed or invalid', () => {
      expect(() => localTimeToUtc(2026, 11, 23, 8, 0, 'Invalid/Zone')).toThrow(
        /Invalid or unconfirmed IANA timezone/
      );
      expect(() => getLocalParts(new Date(), 'Invalid/Zone')).toThrow(
        /Invalid or unconfirmed IANA timezone/
      );
      expect(
        getScheduledOccurrencesForDate('08:00', 'DAILY', new Date(), 'Invalid/Zone')
      ).toEqual([]);
    });
  });

  describe('Frequency Support', () => {
    it('accepts DAILY, TWICE_DAILY, and THREE_TIMES_DAILY', () => {
      expect(isSupportedFrequency('DAILY')).toBe(true);
      expect(isSupportedFrequency('TWICE_DAILY')).toBe(true);
      expect(isSupportedFrequency('THREE_TIMES_DAILY')).toBe(true);
    });

    it('excludes EVERY_OTHER_DAY, WEEKLY, and AS_NEEDED until explicit semantics exist', () => {
      expect(isSupportedFrequency('EVERY_OTHER_DAY')).toBe(false);
      expect(isSupportedFrequency('WEEKLY')).toBe(false);
      expect(isSupportedFrequency('AS_NEEDED')).toBe(false);
      expect(isSupportedFrequency('MONTHLY')).toBe(false);
    });
  });

  describe('Timezone & DST Conversions', () => {
    it('accurately converts Africa/Lagos (UTC+1, permanent standard time)', () => {
      // 08:00 in Lagos should always be 07:00 UTC
      const utc = localTimeToUtc(2026, 11, 23, 8, 0, 'Africa/Lagos');
      expect(utc.toISOString()).toBe('2026-11-23T07:00:00.000Z');

      const parts = getLocalParts(utc, 'Africa/Lagos');
      expect(parts.hour).toBe(8);
      expect(parts.minute).toBe(0);
      expect(parts.dateString).toBe('2026-11-23');
    });

    it('accurately converts Europe/London across DST boundaries (GMT vs BST)', () => {
      // Winter (GMT, UTC+0)
      const winterUtc = localTimeToUtc(2026, 1, 15, 8, 0, 'Europe/London');
      expect(winterUtc.toISOString()).toBe('2026-01-15T08:00:00.000Z');

      // Summer (BST, UTC+1)
      const summerUtc = localTimeToUtc(2026, 7, 15, 8, 0, 'Europe/London');
      expect(summerUtc.toISOString()).toBe('2026-07-15T07:00:00.000Z');
    });

    it('accurately converts America/New_York across DST boundaries (EST vs EDT)', () => {
      // Winter (EST, UTC-5)
      const winterUtc = localTimeToUtc(2026, 1, 15, 8, 0, 'America/New_York');
      expect(winterUtc.toISOString()).toBe('2026-01-15T13:00:00.000Z');

      // Summer (EDT, UTC-4)
      const summerUtc = localTimeToUtc(2026, 7, 15, 8, 0, 'America/New_York');
      expect(summerUtc.toISOString()).toBe('2026-07-15T12:00:00.000Z');
    });
  });

  describe('parseTimesOfDay', () => {
    it('parses valid comma-separated times', () => {
      const times = parseTimesOfDay('08:00, 20:30');
      expect(times).toEqual([
        { hour: 8, minute: 0, timeString: '08:00' },
        { hour: 20, minute: 30, timeString: '20:30' },
      ]);
    });

    it('returns empty array on empty or invalid string', () => {
      expect(parseTimesOfDay('')).toEqual([]);
      expect(parseTimesOfDay('invalid, bad')).toEqual([]);
    });
  });

  describe('Scheduled Occurrences & Window Scanning', () => {
    const medDaily = {
      frequency: 'DAILY',
      timesOfDay: '08:00',
    };

    const medTwiceDaily = {
      frequency: 'TWICE_DAILY',
      timesOfDay: '08:00, 20:00',
    };

    it('calculates occurrences for date in user timezone', () => {
      const date = new Date('2026-11-23T12:00:00.000Z');
      const occs = getScheduledOccurrencesForDate(
        medTwiceDaily.timesOfDay,
        medTwiceDaily.frequency,
        date,
        'Africa/Lagos'
      );

      expect(occs.length).toBe(2);
      expect(occs[0].toISOString()).toBe('2026-11-23T07:00:00.000Z'); // 08:00 Lagos
      expect(occs[1].toISOString()).toBe('2026-11-23T19:00:00.000Z'); // 20:00 Lagos
    });

    it('finds occurrences inside a specific dispatch window', () => {
      // Window: 2026-11-23 06:45:00 UTC to 07:15:00 UTC (around 08:00 Lagos dose at 07:00 UTC)
      const windowStart = new Date('2026-11-23T06:45:00.000Z');
      const windowEnd = new Date('2026-11-23T07:15:00.000Z');

      const matches = getOccurrencesInWindow(medDaily, 'Africa/Lagos', windowStart, windowEnd);
      expect(matches.length).toBe(1);
      expect(matches[0].toISOString()).toBe('2026-11-23T07:00:00.000Z');
    });

    it('safely finds occurrences around midnight crossover', () => {
      // A medication scheduled at 23:30 in Lagos (UTC+1) is 22:30 UTC on the previous UTC day
      const medNight = {
        frequency: 'DAILY',
        timesOfDay: '23:30',
      };

      const windowStart = new Date('2026-11-23T22:00:00.000Z');
      const windowEnd = new Date('2026-11-23T23:00:00.000Z');

      const matches = getOccurrencesInWindow(medNight, 'Africa/Lagos', windowStart, windowEnd);
      expect(matches.length).toBe(1);
      expect(matches[0].toISOString()).toBe('2026-11-23T22:30:00.000Z');
    });
  });

  describe('Clinical Suppression Rule (Prompt 03AP Item B & PRD Section 24)', () => {
    const scheduledOccurrence = new Date('2026-11-23T07:00:00.000Z');

    it('returns false for approximate dose matches because Phase 1 has no explicit occurrence link', () => {
      // In Phase 1, MedicationLog has no scheduledOccurrenceUtc link.
      // Loose or 5-min heuristic is disabled to prevent accidental suppression of required doses.
      // Deduplication is owned strictly and atomically by MedicationDeliveryLog.
      const loggedExact = new Date('2026-11-23T07:02:00.000Z');
      expect(isDoseExactMatch(loggedExact, scheduledOccurrence, 5)).toBe(false);

      const loggedEarlier = new Date('2026-11-23T05:30:00.000Z');
      expect(isDoseExactMatch(loggedEarlier, scheduledOccurrence, 5)).toBe(false);
    });
  });
});
