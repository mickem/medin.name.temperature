import Homey from 'homey';
import { CapabilityWrapper } from './CapabilityWrapper';
import { ITemperatureManager } from './interfaces/ITemperatureManager';
import { error, log } from './LogManager';
import { Zone } from './Zone';

export interface IZoneValues {
  max: number | undefined;
  min: number | undefined;
  temp: number | undefined;
}

/**
 * A virtual thermometer that mirrors values of a Homey zone.
 */
export abstract class ZoneDevice extends Homey.Device {
  private max: CapabilityWrapper;
  private min: CapabilityWrapper;
  private cur: CapabilityWrapper;
  private unsubscribe: (() => void) | undefined;

  public async onInit() {
    const id: string = this.getData().id || 'none';
    log(`Adding device for ${id}`);
    this.max = new CapabilityWrapper(this, 'measure_temperature.max');
    this.min = new CapabilityWrapper(this, 'measure_temperature.min');
    this.cur = new CapabilityWrapper(this, 'measure_temperature');

    const manager = (this.homey.app as any).get() as ITemperatureManager;
    this.unsubscribe = manager.subscribeToZone(id, async () => {
      try {
        const zone = manager.getZones()[id];
        if (!zone) {
          error(`No zone found for ${id}`);
          return;
        }
        const values = await this.getValues(zone);
        await this.max.set(values.max);
        await this.min.set(values.min);
        await this.cur.set(values.temp);
      } catch (err) {
        error(`Failed to update device for zone ${id}: ${err}`);
      }
    });
  }

  public async onDeleted() {
    this.unsubscribe?.();
  }

  public async onUninit() {
    this.unsubscribe?.();
  }

  protected abstract getValues(zone: Zone): Promise<IZoneValues>;
}
