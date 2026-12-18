import { IJobManagerListener, JobManager, msUntilNext, parseDailyReset } from '../lib/JobManager';
import { makeFakeHomey } from './helpers/FakeHomey';

describe('parseDailyReset', () => {
  test('parses times', () => {
    expect(parseDailyReset('02:00')).toEqual({ hour: 2, minute: 0 });
    expect(parseDailyReset('7:22')).toEqual({ hour: 7, minute: 22 });
    expect(parseDailyReset('23')).toEqual({ hour: 23, minute: 0 });
  });
  test('rejects never and garbage', () => {
    expect(parseDailyReset('never')).toBeUndefined();
    expect(parseDailyReset(undefined)).toBeUndefined();
    expect(parseDailyReset('25:00')).toBeUndefined();
  });
});

describe('msUntilNext', () => {
  test('later today', () => {
    expect(msUntilNext(7, 22, 'UTC', new Date('2020-01-01T07:00:00Z'))).toEqual(22 * 60 * 1000);
  });
  test('tomorrow when time has passed', () => {
    expect(msUntilNext(2, 0, 'UTC', new Date('2020-01-01T03:00:00Z'))).toEqual(23 * 3600 * 1000);
  });
  test('exactly now schedules tomorrow', () => {
    expect(msUntilNext(2, 0, 'UTC', new Date('2020-01-01T02:00:00Z'))).toEqual(24 * 3600 * 1000);
  });
  test('respects time zone', () => {
    // 01:00 UTC is 02:00 in Stockholm (winter), so 03:00 local is one hour away.
    expect(msUntilNext(3, 0, 'Europe/Stockholm', new Date('2020-01-01T01:00:00Z'))).toEqual(3600 * 1000);
  });
});

describe('JobManager', () => {
  const listener: IJobManagerListener = { onResetMaxMin: jest.fn() };
  const homey = makeFakeHomey();
  const jm = new JobManager(homey, listener);

  test('does not schedule when never', async () => {
    await jm.onSettingsUpdated('never');
    expect(homey.setTimeout).not.toBeCalled();
  });
  test('schedules on settings update', async () => {
    await jm.onSettingsUpdated('7:22');
    expect(homey.setTimeout).toBeCalledTimes(1);
  });
  test('same setting does not reschedule', async () => {
    await jm.onSettingsUpdated('7:22');
    expect(homey.setTimeout).toBeCalledTimes(1);
  });
  test('firing resets and reschedules', () => {
    const [cb] = (homey.setTimeout as jest.Mock).mock.calls[0];
    cb();
    expect(listener.onResetMaxMin).toBeCalled();
    expect(homey.setTimeout).toBeCalledTimes(2);
  });
  test('a missing setting counts as never', async () => {
    await jm.onSettingsUpdated('7:22');
    (homey.clearTimeout as jest.Mock).mockClear();
    await jm.onSettingsUpdated(undefined);
    expect(homey.clearTimeout).toBeCalled();
    await jm.onSettingsUpdated('7:22');
  });
  test('disabling clears the timer', async () => {
    await jm.onSettingsUpdated('never');
    expect(homey.clearTimeout).toBeCalled();
  });
});
