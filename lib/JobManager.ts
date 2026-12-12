import type { HomeyInstance } from './HomeyTypes';
import { debug, log } from './LogManager';

const DAY_SECONDS = 24 * 60 * 60;

export interface IJobManagerListener {
  onResetMaxMin(): void;
}

/**
 * Milliseconds from `now` until the next time the wall clock in `timeZone` shows hour:minute.
 */
export function msUntilNext(hour: number, minute: number, timeZone: string, now: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    hour: 'numeric',
    hourCycle: 'h23',
    minute: 'numeric',
    second: 'numeric',
    timeZone,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const nowSeconds = get('hour') * 3600 + get('minute') * 60 + get('second');
  let diff = hour * 3600 + minute * 60 - nowSeconds;
  if (diff <= 0) {
    diff += DAY_SECONDS;
  }
  return diff * 1000 - now.getMilliseconds();
}

/**
 * Parses "HH:MM" (or "H:MM"). Returns undefined for "never" or anything unparsable.
 */
export function parseDailyReset(value: string | undefined): { hour: number; minute: number } | undefined {
  const match = /^\s*(\d{1,2})(?::(\d{1,2}))?\s*$/.exec(value || '');
  if (!match) {
    return undefined;
  }
  const hour = Number(match[1]);
  const minute = Number(match[2] ?? 0);
  if (hour > 23 || minute > 59) {
    return undefined;
  }
  return { hour, minute };
}

/**
 * Runs the daily reset of max/min values at the configured local time.
 * (SDK3 has no cron manager, so this uses a self-rescheduling timer.)
 */
export class JobManager {
  private dailyReset: string;
  private timer: NodeJS.Timeout | undefined;
  private homey: HomeyInstance;
  private listener: IJobManagerListener;

  constructor(homey: HomeyInstance, listener: IJobManagerListener) {
    this.homey = homey;
    this.dailyReset = 'never';
    this.timer = undefined;
    this.listener = listener;
  }

  public async onSettingsUpdated(dailyReset: string | undefined) {
    const value = dailyReset || 'never';
    if (this.dailyReset !== value) {
      this.dailyReset = value;
      this.start();
    }
  }

  public start() {
    this.stop();
    const time = parseDailyReset(this.dailyReset);
    if (!time) {
      log('Resetting of max/min temperatures is disabled');
      return;
    }
    const delay = msUntilNext(time.hour, time.minute, this.homey.clock.getTimezone());
    debug(`Next max/min reset at ${this.dailyReset} (in ${Math.round(delay / 60000)} minutes)`);
    this.timer = this.homey.setTimeout(() => {
      this.timer = undefined;
      try {
        this.listener.onResetMaxMin();
      } finally {
        this.start();
      }
    }, delay);
  }

  public stop() {
    if (this.timer) {
      this.homey.clearTimeout(this.timer);
      this.timer = undefined;
    }
  }
}
