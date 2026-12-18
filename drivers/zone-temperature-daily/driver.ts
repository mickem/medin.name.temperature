import { ZoneDriver } from '../../lib/ZoneDriver';

/** Virtual thermometer for daily zone averages. */
class ZoneDailyTemperatureDriver extends ZoneDriver {
  protected nameSuffix = 'daily average';
}

module.exports = ZoneDailyTemperatureDriver;
