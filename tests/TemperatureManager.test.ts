import { HomeyAPI } from 'homey-api';
import { TempManager, withPlatformInfo } from '../lib/TemperatureManager';
import { makeFakeAppApi, makeFakeHomey } from './helpers/FakeHomey';
import { makeDeviceEx } from './helpers/TestHelpers';

jest.mock('homey-api', () => ({ HomeyAPI: { createAppAPI: jest.fn() } }));

async function makeStarted(stored: { [key: string]: any } = {}) {
  const homey = makeFakeHomey();
  for (const key of Object.keys(stored)) {
    homey.settings.set(key, stored[key]);
  }
  const api = makeFakeAppApi();
  api.zones.getZones.mockResolvedValue({
    z1: { id: 'z1', name: 'Kitchen', icon: 'kitchen' },
    z2: { id: 'z2', name: 'Hall', icon: 'door' },
  });
  const device = makeDeviceEx('d1', 'Thermometer', 'z1', 'Kitchen', 20);
  api.devices.getDevices.mockResolvedValue({ d1: device });
  api.devices.getDevice.mockImplementation(async () => device);
  (HomeyAPI.createAppAPI as jest.Mock).mockResolvedValue(api);
  const tm = new TempManager(homey);
  return { api, homey, tm };
}

const runAction = (homey, id: string, args: any) => homey.cards[id].handler(args);

describe('withPlatformInfo', () => {
  test('keeps a Homey that already reports its platform', () => {
    const homey = { platform: 'local', platformVersion: 2, version: '12.0.0' };
    expect(withPlatformInfo(homey)).toBe(homey);
  });

  test('fills in platform version 1 for old firmware (Homey Pro Early 2019, v8)', () => {
    const homey = { version: '8.0.8', api: {}, cloud: {} };
    const info = withPlatformInfo(homey);
    expect(info.platform).toBe('local');
    expect(info.platformVersion).toBe(1);
    expect(info.version).toBe('8.0.8');
    expect(info.api).toBe(homey.api);
    expect(info.cloud).toBe(homey.cloud);
  });

  test('fills in platform version 2 for firmware 10 and later', () => {
    expect(withPlatformInfo({ version: '10.1.0' }).platformVersion).toBe(2);
    expect(withPlatformInfo({ platform: 'cloud', version: '12.0.0' }).platform).toBe('cloud');
  });

  test('falls back to version 1 when the firmware version is unknown', () => {
    expect(withPlatformInfo({}).platformVersion).toBe(1);
  });
});

describe('TempManager', () => {
  test('boots: scans zones and devices and registers all flow cards', async () => {
    const { homey, tm } = await makeStarted();
    await tm.onInit();
    expect(Object.keys(tm.getZones())).toEqual(['z1', 'z2']);
    expect(tm.getDevices().map((d) => d.name)).toEqual(['Thermometer']);
    expect(Object.keys(tm.getTriggers())).toHaveLength(10);
    expect(homey.flow.getActionCard).toBeCalledWith('SetTemperatureBounds');
    expect(homey.flow.getActionCard).toBeCalledWith('SetZoneMode');
    expect(tm.getLogs().length).toBeGreaterThan(0);
  });

  test('a failing boot is logged and rethrown', async () => {
    const { tm } = await makeStarted();
    (HomeyAPI.createAppAPI as jest.Mock).mockRejectedValue(new Error('no api'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(tm.onInit()).rejects.toThrow('no api');
    spy.mockRestore();
  });

  test('triggers are silent while booting and enabled afterwards', async () => {
    const { homey, tm } = await makeStarted();
    await tm.onInit();
    expect(homey.cards.TemperatureChanged.trigger).not.toBeCalled();
    await tm.getDevices()[0].update_temperature(25);
    expect(homey.cards.TemperatureChanged.trigger).toBeCalledWith({ temperature: 25, zone: 'Kitchen' });
  });

  test('zone updates notify subscribers and persist state', async () => {
    const { homey, tm } = await makeStarted();
    const early = jest.fn();
    tm.subscribeToZone('z1', early);
    tm.subscribeToZone('z1', jest.fn());
    await tm.onInit();
    // Called when the scanned device updates the zone, and once more when loading is done.
    expect(early).toBeCalledTimes(2);

    const late = jest.fn();
    const unsubscribe = tm.subscribeToZone('z1', late);
    expect(late).toBeCalledTimes(1); // called immediately once loaded

    await tm.getDevices()[0].update_temperature(24);
    expect(early).toBeCalledTimes(3);
    expect(late).toBeCalledTimes(2);
    expect(homey.settings.get('state').zones.z1).toBeDefined();

    unsubscribe();
    await tm.getDevices()[0].update_temperature(23);
    expect(late).toBeCalledTimes(2);
    expect(early).toBeCalledTimes(4);
  });

  test('unsubscribing an unknown zone is harmless', async () => {
    const { tm } = await makeStarted();
    const unsubscribe = tm.subscribeToZone('zx', jest.fn());
    (tm as any).listeners = {};
    expect(() => unsubscribe()).not.toThrow();
  });

  test('restores state saved by a previous run', async () => {
    const saved = { value: 0, seconds: 0, lastUpdate: 0, lastValue: 19, lastSensor: 'x', minValue: 17, maxValue: 21 };
    const { tm } = await makeStarted({ state: { zones: { z1: { average: saved } } } });
    await tm.onInit();
    expect(tm.getZones().z1.periodTemp.minValue).toEqual(17);
  });

  test('changed settings update the zone bounds', async () => {
    const { homey, tm } = await makeStarted();
    await tm.onInit();
    homey.settings.set('settings', { minTemperature: 10, maxTemperature: 15, dailyReset: 'never' });
    await new Promise((r) => setImmediate(r));
    await tm.getDevices()[0].update_temperature(16);
    expect(homey.cards.TooWarm.trigger).toBeCalledWith({ temperature: 16, zone: 'Kitchen' });
  });

  test('the daily reset job resets all zones', async () => {
    const { homey, tm } = await makeStarted();
    await tm.onInit();
    const zone = tm.getZones().z1;
    const reset = jest.spyOn(zone, 'resetMaxMin');
    const [callback] = (homey.setTimeout as jest.Mock).mock.calls[0];
    callback();
    expect(reset).toBeCalled();
    tm.onUninit();
    expect(homey.clearTimeout).toBeCalled();
  });

  describe('action SetTemperatureBounds', () => {
    test.each([
      ['min', 'minTemperature'],
      ['max', 'maxTemperature'],
    ])('sets the %s bound', async (type, key) => {
      const { homey, tm } = await makeStarted();
      await tm.onInit();
      expect(await runAction(homey, 'SetTemperatureBounds', { type, temperature: 12 })).toBe(true);
      expect(homey.settings.get('settings')[key]).toEqual(12);
    });
    test('rejects unknown bounds', async () => {
      const { homey, tm } = await makeStarted();
      await tm.onInit();
      expect(await runAction(homey, 'SetTemperatureBounds', { type: 'avg', temperature: 12 })).toBe(false);
    });
  });

  describe('action SetZoneMode', () => {
    test.each([
      ['enabled', ['z1'], undefined],
      ['disabled', ['z1'], ['z1']],
      ['monitored', undefined, undefined],
    ])('sets mode %s', async (mode, notMonitored, ignored) => {
      const { homey, tm } = await makeStarted({ zonesNotMonitored: ['z1'] });
      await tm.onInit();
      expect(await runAction(homey, 'SetZoneMode', { zone: 'Kitchen', mode })).toBe(true);
      expect(homey.settings.get('zonesNotMonitored')).toEqual(notMonitored || []);
      expect(homey.settings.get('zonesIgnored')).toEqual(ignored);
    });
    test('rejects unknown zones', async () => {
      const { homey, tm } = await makeStarted();
      await tm.onInit();
      expect(await runAction(homey, 'SetZoneMode', { zone: 'Garage', mode: 'enabled' })).toBe(false);
    });
    test('rejects unknown modes', async () => {
      const { homey, tm } = await makeStarted();
      await tm.onInit();
      expect(await runAction(homey, 'SetZoneMode', { zone: 'Kitchen', mode: 'sleepy' })).toBe(false);
    });
  });
});
