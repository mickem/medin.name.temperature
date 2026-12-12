import { IZoneValues, ZoneDevice } from '../../lib/ZoneDevice';
import { Zone } from '../../lib/Zone';

class ZoneCurrentTemperatureDevice extends ZoneDevice {
  protected async getValues(zone: Zone): Promise<IZoneValues> {
    return {
      max: zone.currentTemp.max,
      min: zone.currentTemp.min,
      temp: zone.currentTemp.average,
    };
  }
}

module.exports = ZoneCurrentTemperatureDevice;
