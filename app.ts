import Homey from 'homey';
import { TempManager } from './lib/TemperatureManager';

class TemperatureApp extends Homey.App {
  private manager: TempManager;

  public get(): TempManager {
    return this.manager;
  }

  public async onInit() {
    this.manager = new TempManager(this.homey);
    await this.manager.onInit();
  }

  public async onUninit() {
    this.manager?.onUninit();
  }
}

module.exports = TemperatureApp;
