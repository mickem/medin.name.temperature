import { TempManager } from '../lib/TemperatureManager';
import { makeFakeHomey } from './helpers/FakeHomey';

jest.mock('../lib/TemperatureManager');

const App = require('../app');

describe('App', () => {
  test('creates and boots the temperature manager', async () => {
    const app = new App();
    app.homey = makeFakeHomey();
    await app.onInit();
    const manager = (TempManager as jest.Mock).mock.instances[0];
    expect(TempManager).toBeCalledWith(app.homey);
    expect(manager.onInit).toBeCalled();
    expect(app.get()).toBe(manager);
    await app.onUninit();
    expect(manager.onUninit).toBeCalled();
  });

  test('uninit before init is harmless', async () => {
    await expect(new App().onUninit()).resolves.toBeUndefined();
  });
});
