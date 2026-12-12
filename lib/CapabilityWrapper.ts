import type Homey from 'homey';
import { debug, error } from './LogManager';

export class CapabilityWrapper {
  private device: Homey.Device;
  private name: string;
  private lastValue: string | number | undefined;

  constructor(device: Homey.Device, name: string) {
    this.device = device;
    this.name = name;
  }

  public async set(value: string | number | undefined) {
    try {
      if (value === undefined) {
        return;
      }
      if (this.lastValue === undefined || this.lastValue !== value) {
        this.lastValue = value;
        debug(`Updating ${this.name} to ${value}`);
        await this.device.setCapabilityValue(this.name, value);
      }
    } catch (err) {
      error(`Failed to update ${this.name}: ${err}`);
    }
  }
}
