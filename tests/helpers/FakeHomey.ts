/**
 * Minimal stand-ins for the parts of the Homey SDK3 instance (`this.homey`) and the
 * homey-api app API that the app uses, for unit tests.
 */
export class FakeCard {
  public name: string;
  public handler: any;
  public trigger = jest.fn();
  constructor(id: string) {
    this.name = `$$${id}`;
  }
  public registerRunListener(handler: any) {
    this.handler = handler;
    return this;
  }
}

export function makeFakeHomey() {
  const cards: { [id: string]: FakeCard } = {};
  const getCard = (id: string) => {
    if (id === 'throw') {
      throw new Error('This is a simulated homey');
    }
    cards[id] = cards[id] || new FakeCard(id);
    return cards[id];
  };
  const store: { [key: string]: any } = {};
  const settingsListeners: Array<(key: string) => void> = [];
  return {
    cards,
    flow: {
      getActionCard: jest.fn(getCard),
      getTriggerCard: jest.fn(getCard),
    },
    settings: {
      get: (key: string) => store[key],
      on: (event: string, cb: (key: string) => void) => settingsListeners.push(cb),
      set: (key: string, value: any) => {
        store[key] = value;
        settingsListeners.forEach((cb) => cb(key));
      },
    },
    clock: { getTimezone: () => 'UTC' },
    setTimeout: jest.fn((cb: () => void, ms: number) => ({ cb, ms }) as any),
    clearTimeout: jest.fn(),
  } as any;
}

export function makeFakeAppApi() {
  const handlers: { [event: string]: (value: any) => Promise<void> } = {};
  const manager = (name: string) => ({
    connect: jest.fn(async () => undefined),
    fire: async (event: string, value: any) => {
      await handlers[event](value);
    },
    on: (event: string, fun: (value: any) => Promise<void>) => {
      handlers[event] = fun;
    },
  });
  return {
    devices: { ...manager('devices'), getDevice: jest.fn(), getDevices: jest.fn() },
    zones: { ...manager('zones'), getZones: jest.fn() },
  } as any;
}
