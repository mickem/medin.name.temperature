import { IZoneValues, ZoneDevice } from '../../lib/ZoneDevice';
import { Zone } from '../../lib/Zone';

class ZoneDailyTemperatureDevice extends ZoneDevice {
  protected async getValues(zone: Zone): Promise<IZoneValues> {
    return {
      max: zone.periodTemp.maxValue,
      min: zone.periodTemp.minValue,
      temp: await zone.getDailyAvg(),
    };
  }
}

module.exports = ZoneDailyTemperatureDevice;
