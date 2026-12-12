import Homey from 'homey';
import { ITemperatureManager } from './interfaces/ITemperatureManager';
import { log } from './LogManager';

/**
 * Shared pairing logic for the virtual zone thermometers: one device per Homey zone.
 */
export abstract class ZoneDriver extends Homey.Driver {
  /** Appended to the zone name to form the suggested device name, e.g. "current". */
  protected abstract nameSuffix: string;

  public async onInit() {
    log(`Initializing driver ${this.id}`);
  }

  public async onPairListDevices() {
    const manager = (this.homey.app as any).get() as ITemperatureManager;
    return Object.values(manager.getZones()).map((z) => ({
      data: { id: z.getId() },
      name: `${z.getName()} ${this.nameSuffix}`,
    }));
  }
}
