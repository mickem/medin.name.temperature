/**
 * Stand-in for the `homey` module, which only exists at runtime on a Homey.
 * Mapped in jest.config.js. Tests assign `homey` (see FakeHomey.ts) after construction.
 */
class SimpleClass {
  public homey: any;
  public log = jest.fn();
  public error = jest.fn();
}

class App extends SimpleClass {}

class Driver extends SimpleClass {
  public id = 'test-driver';
}

class Device extends SimpleClass {
  public data: any = {};
  public setCapabilityValue = jest.fn(async (capability: string, value: any) => undefined);
  public getData() {
    return this.data;
  }
}

export default { App, Device, Driver };
