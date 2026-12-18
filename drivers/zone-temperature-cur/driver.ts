import { ZoneDriver } from '../../lib/ZoneDriver';

/** Virtual thermometer for current zone values. */
class ZoneCurrentTemperatureDriver extends ZoneDriver {
  protected nameSuffix = 'current';
}

module.exports = ZoneCurrentTemperatureDriver;
