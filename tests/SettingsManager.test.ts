import { defaultSettings, SettingsManager } from '../lib/SettingsManager';
import { makeFakeHomey } from './helpers/FakeHomey';

function makeManager(stored: { [key: string]: any } = {}) {
  const homey = makeFakeHomey();
  for (const key of Object.keys(stored)) {
    homey.settings.set(key, stored[key]);
  }
  const listener = {
    onAppState: jest.fn(),
    onDeviceConfigUpdated: jest.fn(async () => undefined),
    onSettingsUpdated: jest.fn(async () => undefined),
  };
  return { homey, listener, manager: new SettingsManager(homey, listener) };
}

const flush = () => new Promise((r) => setImmediate(r));

describe('SettingsManager', () => {
  test('starts with defaults when nothing is stored', async () => {
    const { listener, manager } = makeManager();
    await manager.start();
    expect(listener.onSettingsUpdated).toBeCalledWith(defaultSettings);
    expect(listener.onDeviceConfigUpdated).toBeCalledWith({
      devicesIgnored: [],
      zonesIgnored: [],
      zonesNotMonitored: [],
    });
    expect(listener.onAppState).not.toBeCalled();
  });

  test('loads stored settings, lists and state', async () => {
    const state = { zones: {} };
    const { listener, manager } = makeManager({
      devicesIgnored: ['d1'],
      settings: { minTemperature: 5 },
      state,
      zonesIgnored: ['z1'],
      zonesNotMonitored: ['z2'],
    });
    await manager.start();
    expect(listener.onSettingsUpdated).toBeCalledWith({ ...defaultSettings, minTemperature: 5 });
    expect(listener.onDeviceConfigUpdated).toBeCalledWith({
      devicesIgnored: ['d1'],
      zonesIgnored: ['z1'],
      zonesNotMonitored: ['z2'],
    });
    expect(listener.onAppState).toBeCalledWith(state);
  });

  test('saves state and merged settings', async () => {
    const { homey, manager } = makeManager();
    await manager.start();
    manager.setState({ zones: {} });
    expect(homey.settings.get('state')).toEqual({ zones: {} });
    manager.setSettings({ maxTemperature: 30 });
    expect(homey.settings.get('settings')).toEqual({ ...defaultSettings, maxTemperature: 30 });
  });

  test('zone modes update both lists', async () => {
    const { homey, manager } = makeManager();
    await manager.start();
    manager.addZoneDisabled('z1');
    expect(homey.settings.get('zonesIgnored')).toEqual(['z1']);
    expect(homey.settings.get('zonesNotMonitored')).toEqual(['z1']);
    manager.addZoneDisabled('z1'); // no duplicates
    expect(homey.settings.get('zonesIgnored')).toEqual(['z1']);
    manager.addZoneEnabled('z1');
    expect(homey.settings.get('zonesIgnored')).toEqual([]);
    expect(homey.settings.get('zonesNotMonitored')).toEqual(['z1']);
    manager.addZoneMonitored('z1');
    expect(homey.settings.get('zonesNotMonitored')).toEqual([]);
    manager.addZoneMonitored('z1'); // already monitored: nothing to remove
    expect(homey.settings.get('zonesNotMonitored')).toEqual([]);
  });

  describe('reacts to changes made elsewhere (settings page)', () => {
    test('settings', async () => {
      const { homey, listener, manager } = makeManager();
      await manager.start();
      homey.settings.set('settings', { minTemperature: 1, maxTemperature: 2, dailyReset: '3:00' });
      await flush();
      expect(listener.onSettingsUpdated).toHaveBeenLastCalledWith({
        dailyReset: '3:00',
        maxTemperature: 2,
        minTemperature: 1,
      });
    });

    test.each(['zonesIgnored', 'zonesNotMonitored', 'devicesIgnored'])('%s', async (key) => {
      const { homey, listener, manager } = makeManager();
      await manager.start();
      homey.settings.set(key, ['x']);
      await flush();
      expect(listener.onDeviceConfigUpdated).toHaveBeenLastCalledWith(expect.objectContaining({ [key]: ['x'] }));
      homey.settings.set(key, null);
      await flush();
      expect(listener.onDeviceConfigUpdated).toHaveBeenLastCalledWith(expect.objectContaining({ [key]: [] }));
    });

    test('other keys are ignored', async () => {
      const { homey, listener, manager } = makeManager();
      await manager.start();
      listener.onDeviceConfigUpdated.mockClear();
      listener.onSettingsUpdated.mockClear();
      homey.settings.set('state', {});
      await flush();
      expect(listener.onDeviceConfigUpdated).not.toBeCalled();
      expect(listener.onSettingsUpdated).not.toBeCalled();
    });

    test('errors are logged, not thrown', async () => {
      const { homey, listener, manager } = makeManager();
      await manager.start();
      listener.onSettingsUpdated.mockRejectedValue(new Error('boom'));
      const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
      homey.settings.set('settings', {});
      await flush();
      expect(spy).toBeCalledWith('Failed to update settings: Error: boom');
      spy.mockRestore();
    });
  });
});
