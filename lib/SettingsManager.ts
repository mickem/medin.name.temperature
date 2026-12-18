import { IZonesState } from './Zones';

import type { HomeyInstance } from './HomeyTypes';
import { log } from './LogManager';

export interface ISettings {
  minTemperature?: number;
  maxTemperature?: number;
  minHumidity?: number;
  maxHumidity?: number;
  dailyReset?: string;
}
export interface IDeviceConfig {
  devicesIgnored: string[];
  zonesIgnored: string[];
  zonesNotMonitored: string[];
}
export const defaultSettings: ISettings = {
  dailyReset: '02:00',
  maxTemperature: 22,
  minTemperature: 18,
};
const defaultDeviceConfig: IDeviceConfig = {
  devicesIgnored: [],
  zonesIgnored: [],
  zonesNotMonitored: [],
};

export interface IAppState {
  zones: IZonesState;
}

interface ISettingsListener {
  onSettingsUpdated(settings: ISettings): Promise<void>;
  onDeviceConfigUpdated(config: IDeviceConfig): Promise<void>;
  onAppState(state: IAppState);
}

export class SettingsManager {
  private settings: ISettings;
  private deviceConfig: IDeviceConfig;
  private listener: ISettingsListener;
  private store: HomeyInstance['settings'];

  constructor(homey: HomeyInstance, listener: ISettingsListener) {
    this.store = homey.settings;
    this.listener = listener;
    this.settings = {
      ...defaultSettings,
    };
    this.deviceConfig = {
      ...defaultDeviceConfig,
    };
  }

  public async start() {
    this.settings = {
      ...defaultSettings,
      ...(this.store.get('settings') || (defaultSettings as ISettings)),
    };
    await this.listener.onSettingsUpdated(this.settings);
    this.deviceConfig.zonesIgnored = this.store.get('zonesIgnored') || [];
    this.deviceConfig.zonesNotMonitored = this.store.get('zonesNotMonitored') || [];
    this.deviceConfig.devicesIgnored = this.store.get('devicesIgnored') || [];
    await this.listener.onDeviceConfigUpdated(this.deviceConfig);
    this.subscribe();

    const state = this.store.get('state') as IAppState;
    if (state) {
      log(`Restoring state: `);
      await this.listener.onAppState(state);
    }
  }

  public setState(state: IAppState) {
    this.store.set('state', state);
  }

  public setSettings(settings: ISettings) {
    this.store.set('settings', { ...this.settings, ...settings });
  }

  public addZoneMonitored(zoneId: string) {
    this.deviceConfig.zonesNotMonitored = this.removeFromList(
      this.deviceConfig.zonesNotMonitored,
      'zonesNotMonitored',
      zoneId,
    );
    this.deviceConfig.zonesIgnored = this.removeFromList(this.deviceConfig.zonesIgnored, 'zonesIgnored', zoneId);
  }
  public addZoneEnabled(zoneId: string) {
    this.deviceConfig.zonesNotMonitored = this.addToList(
      this.deviceConfig.zonesNotMonitored,
      'zonesNotMonitored',
      zoneId,
    );
    this.deviceConfig.zonesIgnored = this.removeFromList(this.deviceConfig.zonesIgnored, 'zonesIgnored', zoneId);
  }
  public addZoneDisabled(zoneId: string) {
    this.deviceConfig.zonesIgnored = this.addToList(this.deviceConfig.zonesIgnored, 'zonesIgnored', zoneId);
    this.deviceConfig.zonesNotMonitored = this.addToList(
      this.deviceConfig.zonesNotMonitored,
      'zonesNotMonitored',
      zoneId,
    );
  }

  private subscribe() {
    this.store.on('set', async (variable: string) => {
      try {
        if (variable === 'settings') {
          const settings = this.store.get('settings') as ISettings;
          log(`Allowed temperature span: ${settings.minTemperature} - ${settings.maxTemperature}`);
          log(`Reset max/min running at: ${settings.dailyReset}`);
          this.settings = { ...settings };
          await this.listener.onSettingsUpdated(this.settings);
        } else if (variable === 'zonesIgnored') {
          this.deviceConfig.zonesIgnored = this.store.get('zonesIgnored') || ([] as string[]);
          await this.listener.onDeviceConfigUpdated(this.deviceConfig);
        } else if (variable === 'zonesNotMonitored') {
          this.deviceConfig.zonesNotMonitored = this.store.get('zonesNotMonitored') || ([] as string[]);
          await this.listener.onDeviceConfigUpdated(this.deviceConfig);
        } else if (variable === 'devicesIgnored') {
          this.deviceConfig.devicesIgnored = this.store.get('devicesIgnored') || ([] as string[]);
          await this.listener.onDeviceConfigUpdated(this.deviceConfig);
        }
      } catch (error) {
        console.error(`Failed to update settings: ${error}`);
      }
    });
  }

  // Always store a new array: listeners detect changes by reference.
  private removeFromList(list: string[], name: string, value: string): string[] {
    if (!list.includes(value)) {
      return list;
    }
    const updated = list.filter((v) => v !== value);
    this.store.set(name, updated);
    return updated;
  }
  private addToList(list: string[], name: string, value: string): string[] {
    if (list.includes(value)) {
      return list;
    }
    const updated = [...list, value];
    this.store.set(name, updated);
    return updated;
  }
}
