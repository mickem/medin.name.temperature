import * as appJson from '../.homeycompose/app.json';
import { makeDeviceEx, makeZone } from './helpers/TestHelpers';

// tslint:disable-next-line: no-var-requires
const api = require('../api');
import { Thermometer } from '../lib/Thermometer';
import { Zone } from '../lib/Zone';

const makeTherm = (id, name, zoneId, zoneName, temp, battery = 80) =>
  new Thermometer(
    { getId: () => zoneId, getName: () => zoneName } as Zone,
    makeDeviceEx(id, name, zoneId, zoneName, temp, battery),
    false,
  );

async function mkZoneWithDevice(id: string, name: string, temp: number) {
  const zone = makeZone(id, name);
  await zone.addDevice(makeDeviceEx('a', 'a', 'zb', 'zb', temp));
  return zone;
}
describe('Test API', () => {
  const instance = {
    getDevices: jest.fn().mockReturnValue([]),
    getLogs: jest.fn().mockImplementation(() => []),
    getZones: jest.fn().mockImplementation(() => ({})),
  };
  const homey = { app: { get: () => instance } };
  const endpoint = (name: string) => ({
    ...appJson.api[name],
    fn: () => api[name]({ homey }),
  });
  describe('GET /devices', () => {
    const curApi = endpoint('getDevices');
    test('Ensure API exists', () => {
      expect(curApi.method).toEqual('GET');
      expect(curApi.path).toEqual('/devices');
      expect(typeof curApi.fn).toEqual('function');
    });
    test('APi should return empty list if there are no devices', async () => {
      const data = await curApi.fn();
      expect(data).toEqual([]);
    });
    test('APi should formatted thermometer data', async () => {
      instance.getDevices = jest.fn().mockReturnValue([makeTherm('ID', 'NAME', 'zone', 'zoneName', 22)]);

      const data = await curApi.fn();
      expect(data).toEqual([
        {
          battery: 80,
          humidity: '?',
          icon: 'n/a',
          id: 'ID',
          name: 'NAME',
          temperature: 22,
          zone: 'zone',
          zoneName: 'zoneName',
        },
      ]);
    });
    test('APi should handle multiple thermometers', async () => {
      instance.getDevices = jest
        .fn()
        .mockReturnValue([
          makeTherm('a', 'NAME', 'zone', 'zoneName', 11),
          makeTherm('b', 'NAME', 'zone', 'zoneName', 22),
          makeTherm('c', 'NAME', 'zone', 'zoneName', 33),
        ]);

      const data = await curApi.fn();
      expect(data.map((d) => ({ id: d.id, temperature: d.temperature }))).toEqual([
        {
          id: 'a',
          temperature: 11,
        },
        {
          id: 'b',
          temperature: 22,
        },
        {
          id: 'c',
          temperature: 33,
        },
      ]);
    });
    test('APi should sort devices by zoneName and name', async () => {
      instance.getDevices = jest
        .fn()
        .mockReturnValue([
          makeTherm('a', 'a', 'zb', 'zb', 33),
          makeTherm('b', 'b', 'zb', 'zb', 44),
          makeTherm('d', 'd', 'za', 'za', 22),
          makeTherm('c', 'c', 'za', 'za', 11),
        ]);

      const data = await curApi.fn();
      expect(data.map((d) => `${d.zoneName}: ${d.name}`)).toEqual(['za: c', 'za: d', 'zb: a', 'zb: b']);
    });
  });

  describe('GET /devices value formatting', () => {
    const curApi = endpoint('getDevices');
    test('zero readings are shown as numbers and missing ones as "?"', async () => {
      const t = makeTherm('a', 'a', 'z', 'z', 0);
      t.humidity = 45;
      t.battery = undefined;
      const noTemp = makeTherm('b', 'b', 'z', 'z', undefined);
      noTemp.temp = undefined;
      instance.getDevices = jest.fn().mockReturnValue([t, noTemp]);
      const [data, other] = await curApi.fn();
      expect([data.temperature, data.humidity, data.battery]).toEqual([0, 45, '?']);
      expect(other.temperature).toEqual('?');
    });
  });

  describe('GET /zones', () => {
    const curApi = endpoint('getZones');
    test('Ensure API exists', () => {
      expect(curApi.method).toEqual('GET');
      expect(curApi.path).toEqual('/zones');
      expect(typeof curApi.fn).toEqual('function');
    });
    test('APi should return empty list if there are no zones', async () => {
      const data = await curApi.fn();
      expect(data).toEqual([]);
    });
    test('API should return formatted zone data', async () => {
      const zones = {
        a: await mkZoneWithDevice('1234', 'demo zone', 33),
      };
      instance.getZones = jest.fn().mockImplementation(() => zones);

      const data = await curApi.fn();
      expect(data).toEqual([
        {
          humidity: {
            active: false,
            currentAvg: undefined,
            currentMax: undefined,
            currentMin: undefined,
            periodAvg: undefined,
            periodMax: undefined,
            periodMin: undefined,
          },
          icon: 'unknown',
          id: '1234',
          name: 'demo zone',
          temperature: {
            active: true,
            currentAvg: 33,
            currentMax: 33,
            currentMin: 33,
            periodAvg: 33,
            periodMax: 33,
            periodMin: 33,
          },
        },
      ]);
    });
    test('APi should handle multiple thermometers', async () => {
      const zones = {
        a: await mkZoneWithDevice('za', 'zone a', 11),
        b: await mkZoneWithDevice('zb', 'zone b', 22),
        c: await mkZoneWithDevice('zc', 'zone c', 33),
      };
      instance.getZones = jest.fn().mockImplementation(() => zones);

      const data = await curApi.fn();
      expect(data.map((d) => ({ id: d.id, currentAvg: d.temperature.currentAvg }))).toEqual([
        {
          currentAvg: 11,
          id: 'za',
        },
        {
          currentAvg: 22,
          id: 'zb',
        },
        {
          currentAvg: 33,
          id: 'zc',
        },
      ]);
    });
    test('APi should only return zones with thermometers', async () => {
      const zones = {
        a: await mkZoneWithDevice('za', 'zone a', 11),
        b: await mkZoneWithDevice('zb', 'zone b', 22),
        c: await mkZoneWithDevice('zc', 'zone c', 33),
        d: makeZone('empty', 'empty'),
      };
      instance.getZones = jest.fn().mockImplementation(() => zones);

      const data = await curApi.fn();
      expect(data.map((d) => d.id)).toEqual(['za', 'zb', 'zc']);
    });
    test('APi should sort devices by zoneName', async () => {
      const zones = {
        a: await mkZoneWithDevice('za', 'zone c', 11),
        b: await mkZoneWithDevice('zb', 'zone b', 22),
        c: await mkZoneWithDevice('zc', 'zone a', 33),
      };
      instance.getZones = jest.fn().mockImplementation(() => zones);

      const data = await curApi.fn();
      expect(data.map((d) => d.name)).toEqual(['zone a', 'zone b', 'zone c']);
    });
  });

  describe('GET /logs', () => {
    const curApi = endpoint('getLogs');
    test('Ensure API exists', () => {
      expect(curApi.method).toEqual('GET');
      expect(curApi.path).toEqual('/logs');
      expect(typeof curApi.fn).toEqual('function');
    });
    test('API should return empty list if there are no logs', async () => {
      const data = await curApi.fn();
      expect(data).toEqual([]);
    });
    test('API should return formatted log data', async () => {
      const date = new Date();
      instance.getLogs = jest.fn().mockImplementation(() => [{ date, level: 'error', message: 'Hello World' }]);

      const data = await curApi.fn();
      expect(data).toEqual([
        {
          date: date.toISOString(),
          level: 'error',
          message: 'Hello World',
        },
      ]);
    });
    test('API should handle multiple messages', async () => {
      const date = new Date();
      instance.getLogs = jest.fn().mockImplementation(() => [
        { date, level: 'error', message: 'Hello World 1' },
        { date, level: 'error', message: 'Hello World 2' },
        { date, level: 'error', message: 'Hello World 3' },
        { date, level: 'error', message: 'Hello World 4' },
      ]);

      const data = await curApi.fn();
      expect(data).toHaveLength(4);
    });
  });
});
