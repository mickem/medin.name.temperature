import { HomeyAPI } from 'homey-api';
import { ActionManager } from './ActionManager';
import { IActionHandler } from './Actions';
import { DeviceManager, IHomeyAppAPI } from './DeviceManager';
import type { HomeyInstance } from './HomeyTypes';
import { ITemperatureManager } from './interfaces/ITemperatureManager';
import { JobManager } from './JobManager';
import { error, get as getLogs, ILogMessage, log } from './LogManager';
import { IAppState, IDeviceConfig, ISettings, SettingsManager } from './SettingsManager';
import { Thermometer } from './Thermometer';
import { TriggerManager } from './TriggerManager';
import { ITriggers } from './Triggers';
import { Catch } from './utils';
import { IZoneList, Zones } from './Zones';

/**
 * Older Homey firmware (e.g. v8 on Homey Pro 2016-2019) does not set homey.platform /
 * homey.platformVersion, which homey-api needs to pick the right API client. Fill them in:
 * Homey Pro (2023) and later (firmware 10+) use platform version 2, older Homeys version 1.
 */
export function withPlatformInfo(homey: any): any {
  if (homey.platform && homey.platformVersion) {
    return homey;
  }
  const major = parseInt(String(homey.version || '').split('.')[0], 10);
  const info = Object.create(homey);
  info.platform = homey.platform || 'local';
  info.platformVersion = homey.platformVersion || (major >= 10 ? 2 : 1);
  return info;
}

interface IZoneLisener {
  [key: string]: Array<() => void>;
}
export class TempManager implements ITemperatureManager {
  private homey: HomeyInstance;
  private api: IHomeyAppAPI | undefined;
  private triggers: TriggerManager<ITriggers>;
  private actions: ActionManager<IActionHandler>;
  private zones: Zones;
  private deviceManager: DeviceManager;
  private settingsManager: SettingsManager;
  private jobManager: JobManager;
  private listeners: IZoneLisener;
  private loaded: boolean;

  constructor(homey: HomeyInstance) {
    this.homey = homey;
    this.loaded = false;
    log(`Starting temperature manager`);
    this.api = undefined;
    this.listeners = {};
    this.triggers = new TriggerManager(homey, [
      'TemperatureChanged',
      'TooCold',
      'TooWarm',
      'MinTemperatureChanged',
      'MaxTemperatureChanged',
      'HumidityChanged',
      'TooDry',
      'TooHumid',
      'MinHumidityChanged',
      'MaxHumidityChanged',
    ]);
    this.zones = new Zones(this.triggers.get(), {
      onZoneUpdated: (id: string) => {
        if (this.listeners[id] !== undefined) {
          for (const cb of this.listeners[id]) {
            cb();
          }
        }
        this.settingsManager.setState({
          zones: this.zones.getState(),
        });
      },
    });
    this.actions = new ActionManager(homey, {
      SetTemperatureBounds: (args) => {
        if (args.type === 'min') {
          log(`A flow updated the minimum temperature bound to ${args.temperature}`);
          this.settingsManager.setSettings({ minTemperature: args.temperature });
        } else if (args.type === 'max') {
          log(`A flow updated the maximum temperature bound to ${args.temperature}`);
          this.settingsManager.setSettings({ maxTemperature: args.temperature });
        } else {
          error(`Unknown bound ${args.type}`);
          return false;
        }
        return true;
      },
      SetZoneMode: (args) => {
        const zone = this.zones.findZoneByName(args.zone);
        if (!zone) {
          error(`Failed to find zone for ${args.zone}`);
          return false;
        }
        if (args.mode === 'enabled') {
          log(`A flow enabled ${zone.getId()} as ${zone.getName()}`);
          this.settingsManager.addZoneEnabled(zone.getId());
        } else if (args.mode === 'disabled') {
          log(`A flow disabled ${zone.getId()} as ${zone.getName()}`);
          this.settingsManager.addZoneDisabled(zone.getId());
        } else if (args.mode === 'monitored') {
          log(`A flow set ${zone.getId()} as ${zone.getName()} to monitored`);
          this.settingsManager.addZoneMonitored(zone.getId());
        } else {
          error(`A flow set unkown mode (${args.mode}) for ${args.zone}`);
          return false;
        }
        return true;
      },
    });
    this.settingsManager = new SettingsManager(homey, {
      onAppState: (state: IAppState) => {
        if (state.zones) {
          this.zones.setState(state.zones);
        }
      },
      onDeviceConfigUpdated: async (config: IDeviceConfig) => {
        await this.zones.updateDevices(config.zonesIgnored, config.zonesNotMonitored, config.devicesIgnored);
      },
      onSettingsUpdated: async (settings: ISettings) => {
        this.zones.onUpdateSettings(settings);
        await this.jobManager.onSettingsUpdated(settings.dailyReset);
      },
    });
    this.jobManager = new JobManager(homey, {
      onResetMaxMin: () => {
        log('Reseting all zones max/min temperatures: ' + new Date());
        this.zones.resetMaxMin();
      },
    });
  }

  public getLogs(): ILogMessage[] {
    return getLogs();
  }
  @Catch()
  public async onInit() {
    log(`Booting temperature manager`);
    this.api = await HomeyAPI.createAppAPI({ homey: withPlatformInfo(this.homey) });
    this.deviceManager = new DeviceManager(this.api, this.zones);
    await this.settingsManager.start();

    this.triggers.disable();
    await this.deviceManager.start();
    this.triggers.enable();

    for (const key in this.listeners) {
      for (const cb of this.listeners[key]) {
        cb();
      }
    }

    log(`${this.zones.countDevices()} devices monitored, enabling triggers`);
    this.loaded = true;
  }
  public getTriggers(): ITriggers {
    return this.triggers.get();
  }

  public getZones(): IZoneList {
    return this.zones.getAll();
  }
  /**
   * Calls `callback` whenever the zone is updated. Returns a function that removes the subscription.
   */
  public subscribeToZone(id: string, callback: () => void): () => void {
    if (id in this.listeners) {
      this.listeners[id].push(callback);
    } else {
      this.listeners[id] = [callback];
    }
    if (this.loaded) {
      callback();
    }
    return () => {
      this.listeners[id] = (this.listeners[id] || []).filter((cb) => cb !== callback);
    };
  }

  public onUninit() {
    this.jobManager.stop();
  }

  public getDevices(): Thermometer[] {
    return this.zones.getAllDevices();
  }
}
