import { CapabilityWrapper } from '../lib/CapabilityWrapper';
import { makeZone } from './helpers/TestHelpers';

// Driver and device modules use `module.exports = Class`.
const CurrentDriver = require('../drivers/zone-temperature-cur/driver');
const CurrentDevice = require('../drivers/zone-temperature-cur/device');
const DailyDriver = require('../drivers/zone-temperature-daily/driver');
const DailyDevice = require('../drivers/zone-temperature-daily/device');

async function makeZoneWithTemps() {
  const zone = makeZone('z1', 'Kitchen');
  await zone.addDevice({
    capabilitiesObj: { measure_temperature: { id: 'measure_temperature', value: 20 } },
    iconObj: { id: 'i', url: 'icon' },
    id: 'd1',
    name: 'Thermometer',
    zone: 'z1',
  } as any);
  return zone;
}

function makeHomeyWithManager(zones: any) {
  const listeners: { [id: string]: () => Promise<void> } = {};
  const unsubscribe = jest.fn();
  const manager = {
    getZones: () => zones,
    subscribeToZone: jest.fn((id: string, cb: () => Promise<void>) => {
      listeners[id] = cb;
      return unsubscribe;
    }),
  };
  return { homey: { app: { get: () => manager } }, listeners, manager, unsubscribe };
}

describe('drivers', () => {
  test.each([
    [CurrentDriver, 'Kitchen current'],
    [DailyDriver, 'Kitchen daily average'],
  ])('lists one device per zone when pairing', async (Driver, name) => {
    const zone = await makeZoneWithTemps();
    const driver = new Driver();
    driver.homey = makeHomeyWithManager({ z1: zone }).homey;
    await driver.onInit();
    expect(await driver.onPairListDevices()).toEqual([{ data: { id: 'z1' }, name }]);
  });
});

describe('devices', () => {
  async function initDevice(Device, zones, data: any = { id: 'z1' }) {
    const ctx = makeHomeyWithManager(zones);
    const device = new Device();
    device.homey = ctx.homey;
    device.data = data;
    await device.onInit();
    return { ...ctx, device };
  }

  test('current device mirrors current zone values', async () => {
    const zone = await makeZoneWithTemps();
    const { device, listeners } = await initDevice(CurrentDevice, { z1: zone });
    await listeners.z1();
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature', 20);
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature.max', 20);
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature.min', 20);
  });

  test('daily device mirrors daily values', async () => {
    const zone = await makeZoneWithTemps();
    const { device, listeners } = await initDevice(DailyDevice, { z1: zone });
    await listeners.z1();
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature', 20);
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature.max', 20);
    expect(device.setCapabilityValue).toBeCalledWith('measure_temperature.min', 20);
  });

  test('a missing zone is logged and nothing is set', async () => {
    const { device, listeners } = await initDevice(CurrentDevice, {}, {});
    await listeners.none();
    expect(device.setCapabilityValue).not.toBeCalled();
  });

  test('errors while updating are caught', async () => {
    const zone = await makeZoneWithTemps();
    const { device, listeners } = await initDevice(DailyDevice, { z1: zone });
    jest.spyOn(zone, 'getDailyAvg').mockRejectedValue(new Error('boom'));
    await expect(listeners.z1()).resolves.toBeUndefined();
    expect(device.setCapabilityValue).not.toBeCalled();
  });

  test('unsubscribes when deleted or uninitialised', async () => {
    const { device, unsubscribe } = await initDevice(CurrentDevice, {});
    await device.onDeleted();
    await device.onUninit();
    expect(unsubscribe).toBeCalledTimes(2);
  });

  test('unsubscribing before init is harmless', async () => {
    const device = new CurrentDevice();
    await expect(device.onDeleted()).resolves.toBeUndefined();
    await expect(device.onUninit()).resolves.toBeUndefined();
  });
});

describe('CapabilityWrapper', () => {
  const makeDevice = () => ({ setCapabilityValue: jest.fn(async () => undefined) }) as any;

  test('only writes changed, defined values', async () => {
    const device = makeDevice();
    const cap = new CapabilityWrapper(device, 'measure_temperature');
    await cap.set(undefined);
    await cap.set(20);
    await cap.set(20);
    await cap.set(21);
    expect(device.setCapabilityValue.mock.calls).toEqual([
      ['measure_temperature', 20],
      ['measure_temperature', 21],
    ]);
  });

  test('errors are caught', async () => {
    const device = makeDevice();
    device.setCapabilityValue.mockRejectedValue(new Error('gone'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(new CapabilityWrapper(device, 'x').set(1)).resolves.toBeUndefined();
    expect(spy).toBeCalledWith('Failed to update x: Error: gone');
    spy.mockRestore();
  });
});
