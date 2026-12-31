import { disableLog } from '../lib/LogManager';
import { Thermometer } from '../lib/Thermometer';
import { Zone } from '../lib/Zone';

disableLog();

function makeTriggers() {
  const names = [
    'TemperatureChanged',
    'TooCold',
    'TooWarm',
    'MinTemperatureChanged',
    'MaxTemperatureChanged',
    'HumidityChanged',
    'TooDry',
    'TooHumid',
    'MinHumidityChanged',
    'MaxHumidityChanged',
  ];
  return Object.fromEntries(names.map((n) => [n, jest.fn(async () => undefined)])) as any;
}

function makeHygrometer(id: string, humidity: number, extra: any = {}) {
  return {
    capabilitiesObj: {
      measure_battery: { id: 'measure_battery', value: 90 },
      measure_humidity: { id: 'measure_humidity', value: humidity },
      ...extra,
    },
    iconObj: { id: 'i', url: 'icon' },
    id,
    name: `sensor ${id}`,
    zone: 'z1',
  } as any;
}

describe('humidity', () => {
  let triggers;
  let listener;
  let zone: Zone;
  beforeEach(() => {
    triggers = makeTriggers();
    listener = { onZoneUpdated: jest.fn() };
    zone = new Zone(triggers, listener, 'z1', 'Bathroom', 'shower', false, false, []);
    zone.onUpdateSettings({ minHumidity: 30, maxHumidity: 60 });
  });

  test('changes fire HumidityChanged and min/max triggers', async () => {
    await zone.addDevice(makeHygrometer('a', 40));
    expect(triggers.HumidityChanged).toBeCalledWith({ humidity: 40, zone: 'Bathroom' });
    expect(triggers.MaxHumidityChanged).toBeCalledWith({ humidity: 40, sensor: 'sensor a', zone: 'Bathroom' });
    expect(triggers.MinHumidityChanged).toBeCalledWith({ humidity: 40, sensor: 'sensor a', zone: 'Bathroom' });
    expect(listener.onZoneUpdated).toBeCalledWith('z1');
    expect(zone.currentHumidity.average).toEqual(40);
  });

  test('too humid and too dry', async () => {
    const t = await zone.addDevice(makeHygrometer('a', 40));
    await t.update_humidity(70);
    expect(triggers.TooHumid).toBeCalledWith({ humidity: 70, zone: 'Bathroom' });
    await t.update_humidity(20);
    expect(triggers.TooDry).toBeCalledWith({ humidity: 20, zone: 'Bathroom' });
  });

  test('a sensor that loses its reading is dropped instead of reporting null', async () => {
    const a = await zone.addDevice(makeHygrometer('a', 40));
    await zone.addDevice(makeHygrometer('b', 60));
    triggers.MinHumidityChanged.mockClear();
    await a.update_humidity(null);
    expect(a.hasHumidity()).toBe(false);
    expect(zone.currentHumidity.min).toEqual(60);
    expect(triggers.MinHumidityChanged).toBeCalledTimes(1);
    expect(triggers.MinHumidityChanged).toBeCalledWith({ humidity: 60, sensor: 'sensor b', zone: 'Bathroom' });
    await a.update_humidity('abc' as any);
    a.update_battery('' as any);
    expect([a.humidity, a.battery]).toEqual([undefined, undefined]);
  });

  test('alerts are not sent for zones that are not monitored', async () => {
    zone.setNotMonitored(true);
    const t = await zone.addDevice(makeHygrometer('a', 40));
    await t.update_humidity(70);
    await t.update_humidity(20);
    expect(triggers.TooHumid).not.toBeCalled();
    expect(triggers.TooDry).not.toBeCalled();
    expect(triggers.HumidityChanged).toBeCalledTimes(3);
  });

  test('min/max triggers name the sensor holding the value', async () => {
    await zone.addDevice(makeHygrometer('a', 40));
    await zone.addDevice(makeHygrometer('b', 50));
    triggers.MinHumidityChanged.mockClear();
    await zone.removeDevice('a');
    expect(triggers.MinHumidityChanged).toBeCalledWith({ humidity: 50, sensor: 'sensor b', zone: 'Bathroom' });
  });

  test('the daily reset also resets humidity', async () => {
    const t = await zone.addDevice(makeHygrometer('a', 40));
    await t.update_humidity(55);
    await t.update_humidity(45);
    expect(zone.periodHumidity.maxValue).toEqual(55);
    zone.resetMaxMin();
    // A new period starts from the latest reading.
    expect(zone.periodHumidity.maxValue).toEqual(45);
    expect(zone.periodHumidity.minValue).toEqual(45);
  });

  test('getters', () => {
    expect(zone.getCurrentAvg()).toBeUndefined();
    expect(zone.periodHumidity).toBeDefined();
  });
});

describe('Thermometer humidity and battery', () => {
  const zone = { onDeviceUpdated: jest.fn(async () => undefined) } as any;

  test('reads initial values, updates humidity and battery', async () => {
    const t = new Thermometer(zone, makeHygrometer('a', 40), false);
    expect([t.temp, t.humidity, t.battery]).toEqual([undefined, 40, 90]);
    expect(t.hasHumidity()).toBe(true);
    expect(await t.update_humidity(40)).toBe(false);
    expect(await t.update_humidity(45)).toBe(true);
    expect(zone.onDeviceUpdated).toBeCalledWith(t);
    t.update_battery(10);
    expect(t.battery).toEqual(10);
  });

  test('ignored sensors report no humidity', () => {
    const t = new Thermometer(zone, makeHygrometer('a', 40), true);
    expect(t.hasHumidity()).toBe(false);
    expect(t.setIgnored(true)).toBe(false);
  });

  test('devices without icon or values', () => {
    const t = new Thermometer(zone, { id: 'x', name: 'x' } as any, false);
    expect([t.icon, t.temp, t.humidity, t.battery]).toEqual([undefined, undefined, undefined, undefined]);
  });
});
