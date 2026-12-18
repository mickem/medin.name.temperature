import { DeviceManager } from '../lib/DeviceManager';
import { get as getLogs } from '../lib/LogManager';
import { makeFakeAppApi } from './helpers/FakeHomey';
import { makeZones } from './helpers/TestHelpers';

function makeDevice(id: string, props: any = {}) {
  return {
    capabilitiesObj: { measure_temperature: { id: 'measure_temperature', value: 20 } },
    iconObj: { id: 'i', url: 'icon' },
    id,
    makeCapabilityInstance: jest.fn(),
    name: `device ${id}`,
    ready: true,
    zone: 'z1',
    ...props,
  };
}

async function setup(devices: { [id: string]: any } = {}) {
  const api = makeFakeAppApi();
  api.zones.getZones.mockResolvedValue({ z1: { id: 'z1', name: 'Kitchen', icon: 'kitchen' } });
  api.devices.getDevices.mockResolvedValue(devices);
  api.devices.getDevice.mockImplementation(async ({ id }) => devices[id]);
  const zones = makeZones();
  const manager = new DeviceManager(api, zones);
  await manager.start();
  return { api, manager, zones };
}

const lastLog = () => getLogs()[getLogs().length - 1].message;

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

describe('capability detection', () => {
  test('uses capabilitiesObj, then the capabilities array', async () => {
    const { zones } = await setup({
      a: makeDevice('a'),
      b: makeDevice('b', { capabilities: ['measure_humidity'], capabilitiesObj: undefined }),
      c: makeDevice('c', { capabilities: ['onoff'], capabilitiesObj: undefined }),
    });
    expect(zones.findDevice('a')).toBeDefined();
    expect(zones.findDevice('b')).toBeDefined();
    expect(zones.findDevice('c')).toBeUndefined();
  });

  test('devices without any capability list are skipped and logged', async () => {
    const { zones } = await setup({ a: makeDevice('a', { capabilitiesObj: undefined }) });
    expect(zones.findDevice('a')).toBeUndefined();
    expect(getLogs().some((l) => l.message === 'Failed to find capabilities list from device a')).toBe(true);
  });
});

describe('live capability updates', () => {
  test('temperature, humidity and battery listeners update the thermometer', async () => {
    const device = makeDevice('a', {
      capabilitiesObj: {
        measure_battery: { id: 'measure_battery', value: 50 },
        measure_humidity: { id: 'measure_humidity', value: 40 },
        measure_temperature: { id: 'measure_temperature', value: 20 },
      },
    });
    const { zones } = await setup({ a: device });
    const listeners = Object.fromEntries(device.makeCapabilityInstance.mock.calls);
    await listeners.measure_temperature(22);
    await listeners.measure_humidity(45);
    await listeners.measure_battery(10);
    const t = zones.findDevice('a');
    expect([t.temp, t.humidity, t.battery]).toEqual([22, 45, 10]);
  });
});

describe('startup scan', () => {
  test('non-sensor devices are skipped, and logged when not ready', async () => {
    const { zones } = await setup({ a: makeDevice('a', { capabilitiesObj: {}, ready: false }) });
    expect(zones.findDevice('a')).toBeUndefined();
    expect(lastLog()).toEqual('Device not ready, skipping: device a');
  });

  test('own virtual thermometers are skipped', async () => {
    const { zones } = await setup({
      a: makeDevice('a', { driverId: 'homey:app:name.medin.temperatures:zone-temperature-cur' }),
      b: makeDevice('b', { driverId: 'homey:app:medin.name.temperatures:zone-temperature-daily' }),
    });
    expect(zones.countDevices()).toEqual(0);
  });

  test('a failing device is logged and the others are still added', async () => {
    const api = makeFakeAppApi();
    api.zones.getZones.mockResolvedValue({});
    api.devices.getDevices.mockResolvedValue({ a: makeDevice('a'), b: makeDevice('b') });
    api.devices.getDevice.mockImplementation(async ({ id }) => {
      if (id === 'a') {
        throw new Error('gone');
      }
      return makeDevice(id);
    });
    const zones = makeZones();
    await new DeviceManager(api, zones).start();
    expect(zones.findDevice('a')).toBeUndefined();
    expect(zones.findDevice('b')).toBeDefined();
    expect(getLogs().some((l) => l.message === 'Failed to add device device a: Error: gone')).toBe(true);
  });

  test('devices without a known zone get zone name "unknown"', async () => {
    const { zones } = await setup({ a: makeDevice('a', { zone: 'zx' }) });
    expect(zones.getZoneById('zx').getName()).toEqual('unknown');
  });
});

describe('waiting for devices to become ready', () => {
  afterEach(() => jest.useRealTimers());

  test('a device that becomes ready is added', async () => {
    jest.useFakeTimers();
    const { api, zones } = await setup();
    let calls = 0;
    api.devices.getDevice.mockImplementation(async () => makeDevice('a', { ready: ++calls > 2 }));
    const done = api.devices.fire('device.create', makeDevice('a', { ready: false }));
    await jest.advanceTimersByTimeAsync(5000);
    await done;
    expect(zones.findDevice('a')).toBeDefined();
  });

  test('a device that never becomes ready is given up on', async () => {
    jest.useFakeTimers();
    const { api, zones } = await setup();
    api.devices.getDevice.mockImplementation(async () => makeDevice('a', { ready: false }));
    const done = api.devices.fire('device.create', makeDevice('a', { ready: false }));
    await jest.advanceTimersByTimeAsync(20000);
    await done;
    expect(zones.findDevice('a')).toBeUndefined();
    expect(lastLog()).toEqual('Device not ready: a');
  });
});

describe('event handlers log errors instead of throwing', () => {
  test.each([
    ['devices', 'device.create', 'getDevice', 'Failed to handle device.create: Error: boom'],
    ['devices', 'device.update', 'findDevice', 'Failed to handle device.update: Error: boom'],
    ['devices', 'device.delete', 'removeDeviceById', 'Failed to handle device.delete: Error: boom'],
    ['zones', 'zone.create', 'addZone', 'Failed to handle zone.create: Error: boom'],
    ['zones', 'zone.update', 'getZoneById', 'Failed to handle zone update of Kitchen: Error: boom'],
    ['zones', 'zone.delete', 'removeZone', 'Failed to handle delete of zone z1: Error: boom'],
  ])('%s %s', async (manager, event, failing, message) => {
    const { api, zones } = await setup();
    const target = failing === 'getDevice' ? api.devices : zones;
    jest.spyOn(target, failing as any).mockImplementation(() => {
      throw new Error('boom');
    });
    const payload = manager === 'zones' ? { id: 'z1', name: 'Kitchen', icon: 'x' } : makeDevice('a');
    await expect(api[manager].fire(event, payload)).resolves.toBeUndefined();
    expect(lastLog()).toEqual(message);
  });
});

describe('updates', () => {
  test('updates for unknown devices are ignored', async () => {
    const { api, zones } = await setup();
    const move = jest.spyOn(zones, 'moveDevice');
    await api.devices.fire('device.update', makeDevice('nope'));
    expect(move).not.toBeCalled();
  });

  test('an unchanged device is left alone', async () => {
    const device = makeDevice('a');
    const { api, zones } = await setup({ a: device });
    const move = jest.spyOn(zones, 'moveDevice');
    const rename = jest.spyOn(zones.findDevice('a'), 'setName');
    await api.devices.fire('device.update', device);
    expect(move).not.toBeCalled();
    expect(rename).not.toBeCalled();
  });

  test('zone updates without a name change, or for unknown zones, are ignored', async () => {
    const { api, zones } = await setup();
    const zone = zones.getZoneById('z1');
    const rename = jest.spyOn(zone, 'setName');
    await api.zones.fire('zone.update', { id: 'z1', name: 'Kitchen', icon: 'kitchen' });
    await api.zones.fire('zone.update', { id: 'zx', name: 'Other', icon: 'kitchen' });
    expect(rename).not.toBeCalled();
  });
});
