import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('medication reminder scheduler configuration', () => {
  const config = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));
  const schedule = config.schedules['medication-reminder-dry-run'];

  it('uses Vercel Schedules at the Hobby-safe cadence and jitter', () => {
    expect(schedule.schedule).toBe('*/15 * * * *');
    expect(schedule.timezone).toBe('UTC');
    expect(schedule.jitter).toBe(15);
  });

  it('invokes the existing secret-protected POST handler', () => {
    expect(schedule.path).toBe('/api/cron/medication-reminders');
    expect(schedule.requestMethod).toBe('POST');
  });

  it('does not register duplicate legacy cron jobs', () => {
    expect(config.crons).toBeUndefined();
  });
});
