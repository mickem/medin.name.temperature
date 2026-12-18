import type { HomeyInstance } from './lib/HomeyTypes';
import { ITemperatureManager } from './lib/interfaces/ITemperatureManager';
import { Zone } from './lib/Zone';

interface IApiArgs {
  homey: HomeyInstance;
}

function getManager(homey: HomeyInstance): ITemperatureManager {
  return (homey.app as any).get() as ITemperatureManager;
}

module.exports = {
  /** Retrieve all devices with their information (GET /devices) */
  async getDevices({ homey }: IApiArgs) {
    return getManager(homey)
      .getDevices()
      .map((device) => ({
        battery: device.battery ?? '?',
        humidity: device.humidity ?? '?',
        icon: device.icon,
        id: device.id,
        name: device.name,
        temperature: device.temp ?? '?',
        zone: device.getZoneId(),
        zoneName: device.getZone(),
      }))
      .sort((a, b) =>
        a.zoneName === b.zoneName ? a.name.localeCompare(b.name) : a.zoneName.localeCompare(b.zoneName),
      );
  },

  /** Retrieve all zones with their information (GET /zones) */
  async getZones({ homey }: IApiArgs) {
    return Object.values(getManager(homey).getZones())
      .filter((zone) => zone.hasDevice())
      .map((zone: Zone) => ({
        humidity: {
          active: zone.currentHumidity.average !== undefined,
          currentAvg: zone.currentHumidity.average,
          currentMax: zone.currentHumidity.max,
          currentMin: zone.currentHumidity.min,
          periodAvg: zone.periodHumidity.get_delayed(),
          periodMax: zone.periodHumidity.maxValue,
          periodMin: zone.periodHumidity.minValue,
        },
        icon: zone.icon,
        id: zone.getId(),
        name: zone.getName(),
        temperature: {
          active: zone.currentTemp.average !== undefined,
          currentAvg: zone.currentTemp.average,
          currentMax: zone.currentTemp.max,
          currentMin: zone.currentTemp.min,
          periodAvg: zone.periodTemp.get_delayed(),
          periodMax: zone.periodTemp.maxValue,
          periodMin: zone.periodTemp.minValue,
        },
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
  },

  /** Retrieve logs (GET /logs) */
  async getLogs({ homey }: IApiArgs) {
    return getManager(homey)
      .getLogs()
      .map((l) => ({
        date: l.date.toISOString(),
        level: l.level,
        message: l.message,
      }));
  },
};
