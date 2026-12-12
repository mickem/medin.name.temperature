import { disableLog } from '../lib/LogManager';
import { makeZones } from './helpers/TestHelpers';

disableLog();

describe('Zones.updateDevices', () => {
  test('applies changed lists to every zone and skips unchanged ones', async () => {
    const zones = makeZones();
    const z1 = zones.addZone('z1', 'One', 'kitchen');
    const z2 = zones.addZone('z2', 'Two', 'kitchen');
    const ignored = jest.spyOn(z1, 'setIgnored');
    const notMonitored = jest.spyOn(z2, 'setNotMonitored');
    const devices = jest.spyOn(z1, 'setDevicesIgnored');

    const lists = { devices: ['d1'], ignored: ['z1'], notMonitored: ['z2'] };
    await zones.updateDevices(lists.ignored, lists.notMonitored, lists.devices);
    expect(ignored).toBeCalledWith(true);
    expect(notMonitored).toBeCalledWith(true);
    expect(devices).toBeCalledWith(['d1']);

    ignored.mockClear();
    notMonitored.mockClear();
    devices.mockClear();
    await zones.updateDevices(lists.ignored, lists.notMonitored, lists.devices);
    expect(ignored).not.toBeCalled();
    expect(notMonitored).not.toBeCalled();
    expect(devices).not.toBeCalled();
  });

  test('a zone first seen through a device gets its icon later', () => {
    const zones = makeZones();
    zones.addZone('z1', 'One', 'unknown');
    expect(zones.addZone('z1', 'One', 'kitchen').icon).toEqual('kitchen');
    expect(zones.addZone('z1', 'One', 'bed').icon).toEqual('kitchen');
  });

  test('the daily reset resets every zone', () => {
    const zones = makeZones();
    const zone = zones.addZone('z1', 'One', 'kitchen');
    const reset = jest.spyOn(zone, 'resetMaxMin');
    zones.resetMaxMin();
    expect(reset).toBeCalled();
  });
});
