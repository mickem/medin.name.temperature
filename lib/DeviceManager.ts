import { IDeviceList, IDeviceType } from './interfaces/IDeviceType';
import { IZoneType, IZoneTypeList } from './interfaces/IZoneType';
import { debug, error, log } from './LogManager';

import { Zones } from './Zones';

/** The parts of the homey-api app API (HomeyAPI.createAppAPI) that are used here. */
export interface IHomeyAppAPI {
  devices: any;
  zones: any;
}

const delay = (time) => new Promise((res) => setTimeout(res, time));

const isThermometer = (device: IDeviceType) => {
  if (device.capabilitiesObj) {
    return 'measure_temperature' in device.capabilitiesObj;
  } else if (device.capabilities) {
    return 'measure_temperature' in device.capabilities;
  }
  error(`Failed to find capabilities list from ${device.name}`);
  return false;
};
const isHydrometer = (device: IDeviceType) => {
  if (device.capabilitiesObj) {
    return 'measure_humidity' in device.capabilitiesObj;
  } else if (device.capabilities) {
    return 'measure_humidity' in device.capabilities;
  }
  error(`Failed to find capabilities list from ${device.name}`);
  return false;
};
const hasBattery = (device: IDeviceType) => {
  if (device.capabilitiesObj) {
    return 'measure_battery' in device.capabilitiesObj;
  } else if (device.capabilities) {
    return 'measure_battery' in device.capabilities;
  }
  error(`Failed to find capabilities list from ${device.name}`);
  return false;
};

const isOwnDevice = (device: IDeviceType) => {
  const id = device.driverId || '';
  return id.startsWith('homey:app:name.medin.temperatures:') || id.startsWith('homey:app:medin.name.temperatures:');
};

export class DeviceManager {
  private api: IHomeyAppAPI;
  private zones: Zones;
  private devicesNotReadyAtStart: string[];

  constructor(api: IHomeyAppAPI, zones: Zones) {
    this.api = api;
    this.zones = zones;
    this.devicesNotReadyAtStart = [];
  }

  public async start() {
    // homey-api only delivers realtime events once the managers are connected.
    await Promise.all([this.api.devices.connect(), this.api.zones.connect()]);
    this.setupDeviceSubscription();
    this.setupZoneSubscriptions();
    // Zones first, so devices can be placed in a zone with its proper name.
    await this.scanZones();
    await this.scanDevices();
    return true;
  }

  /**
   * homey-api v3 no longer provides device.zoneName (it is a read-only, deprecated getter),
   * so resolve the name from the known zones instead.
   */
  private getZoneName(zoneId: string): string {
    const zone = this.zones.getZoneById(zoneId);
    return zone ? zone.getName() : 'unknown';
  }

  private setupDeviceSubscription() {
    this.api.devices.on('device.create', async (device: IDeviceType) => await this.onDeviceCreate(device));
    this.api.devices.on('device.update', async (device: IDeviceType) => await this.onDeviceUpdate(device));
    this.api.devices.on('device.delete', async (device: IDeviceType) => await this.onDeviceDelete(device));
  }

  private async onDeviceCreate(device: IDeviceType) {
    try {
      if ((!isThermometer(device) && !isHydrometer(device)) || isOwnDevice(device)) {
        return;
      }
      const readyDevice = await this.waitForDevice(device, 12);
      if (readyDevice) {
        await this.addDevice(readyDevice as IDeviceType);
      } else {
        error(`Device not ready: ${device.id}`);
      }
    } catch (error) {
      console.error(`Failed to handle device.create: ${error}`);
    }
  }
  private async onDeviceUpdate(device: IDeviceType) {
    try {
      if (!isThermometer(device) && !isHydrometer(device)) {
        return;
      }
      const d = this.zones.findDevice(device.id);
      if (!d) {
        return;
      }
      if (d && d.getZoneId() !== device.zone) {
        await this.zones.moveDevice(d, d.getZoneId(), device.zone, this.getZoneName(device.zone));
      }
      if (d.name !== device.name) {
        d.setName(device.name);
      }
    } catch (error) {
      console.error(`Failed to handle device.update: ${error}`, error);
    }
  }
  private async onDeviceDelete(device: IDeviceType) {
    try {
      await this.zones.removeDeviceById(device.id);
    } catch (error) {
      console.error(`Failed to handle device.delete: ${error}`);
    }
  }

  private setupZoneSubscriptions() {
    this.api.zones.on('zone.create', async (zone: IZoneType) => await this.onZoneCreate(zone));
    this.api.zones.on('zone.update', async (zone: IZoneType) => await this.onZoneUpdate(zone));
    this.api.zones.on('zone.delete', async (zone: IZoneType) => await this.onZoneDelete(zone));
  }

  private async onZoneCreate(zone: IZoneType) {
    try {
      this.zones.addZone(zone.id, zone.name, zone.icon);
    } catch (error) {
      console.error(`Failed to handle zone.create: ${error}`);
    }
  }
  private async onZoneUpdate(zone: IZoneType) {
    try {
      const z = this.zones.getZoneById(zone.id);
      if (z && z.getName() !== zone.name) {
        z.setName(zone.name);
      }
    } catch (err) {
      error(`Failed to handle zone update of ${zone.name}: ${err}`);
    }
  }
  private async onZoneDelete(zone: IZoneType) {
    try {
      this.zones.removeZone(zone.id);
    } catch (error) {
      error(`Failed to handle delete of zone ${zone.id}: ${error}`);
    }
  }

  private async scanZones() {
    const allZones = await (this.api.zones.getZones() as any as Promise<IZoneTypeList>);
    for (const id in allZones) {
      this.zones.addZone(id, allZones[id].name, allZones[id].icon);
    }
    return true;
  }
  private async scanDevices() {
    const allDevices = await (this.api.devices.getDevices() as any as Promise<IDeviceList>);
    for (const id in allDevices) {
      if (!isThermometer(allDevices[id]) && !isHydrometer(allDevices[id])) {
        if (!allDevices[id].ready) {
          log(`Device not ready, skipping: ${allDevices[id]}`);
        }
        continue;
      }
      if (isOwnDevice(allDevices[id])) {
        debug(`Ignoring my own thermometer: ${allDevices[id].name}`);
        continue;
      }
      try {
        const device = await this.waitForDevice(allDevices[id], 12);
        if (device) {
          await this.addDevice(device as IDeviceType);
        }
      } catch (err) {
        // One misbehaving device must not stop the app from starting.
        error(`Failed to add device ${allDevices[id].name}: ${err}`);
      }
    }
    return true;
  }

  private async waitForDevice(device: IDeviceType, timeToWait: number): Promise<IDeviceType | boolean> {
    const resultDevice = await (this.api.devices.getDevice({ id: device.id }) as any as Promise<IDeviceType>);
    if (resultDevice.ready) {
      return resultDevice;
    }
    await delay(1000);
    if (timeToWait > 0) {
      return await this.waitForDevice(device, timeToWait - 1);
    } else {
      log(`Found Device, not ready: ${resultDevice.name}`);
      this.devicesNotReadyAtStart.push(resultDevice.name);
      return false;
    }
  }

  private async addDevice(device: IDeviceType) {
    const t = await this.zones.addDevice(device, this.getZoneName(device.zone));
    if (isThermometer(device)) {
      device.makeCapabilityInstance('measure_temperature', async (temperature: any) => {
        await t.update_temperature(temperature);
      });
    }
    if (isHydrometer(device)) {
      device.makeCapabilityInstance('measure_humidity', async (humidity: any) => {
        await t.update_humidity(humidity);
      });
    }
    if (hasBattery(device)) {
      device.makeCapabilityInstance('measure_battery', async (level: any) => {
        await t.update_battery(level);
      });
    }
  }
}
