import { ActionManager } from '../lib/ActionManager';
import { makeFakeHomey } from './helpers/FakeHomey';

interface IFoo {
  Foo(args: any);
  Bar(args: any);
}

describe('can register cards', () => {
  test('can create cars', () => {
    const homey = makeFakeHomey();
    const ac = new ActionManager<IFoo>(homey, {
      Bar: (args) => {},
      Foo: (args) => {},
    });
    expect(Object.keys(homey.cards)).toHaveLength(2);
    expect(homey.cards).toHaveProperty('Foo');
    expect(homey.cards.Foo).toHaveProperty('name');
    expect(homey.cards.Foo.name).toEqual('$$Foo');
    expect(homey.cards).toHaveProperty('Bar');
    expect(homey.cards.Bar).toHaveProperty('name');
    expect(homey.cards.Bar.name).toEqual('$$Bar');
  });
  test('errors in Homey API are handled nicely', () => {
    const homey = makeFakeHomey();
    const ac = new ActionManager<IFoo>(homey, {
      Bar: (args) => {},
      Foo: (args) => {},
      throw: (args) => {},
    } as any);
    expect(Object.keys(homey.cards)).toHaveLength(2);
    expect(homey.cards).toHaveProperty('Foo');
    expect(homey.cards.Foo).toHaveProperty('name');
    expect(homey.cards.Foo.name).toEqual('$$Foo');
    expect(homey.cards).toHaveProperty('Bar');
    expect(homey.cards.Bar).toHaveProperty('name');
    expect(homey.cards.Bar.name).toEqual('$$Bar');
  });
});

describe('can trigger cards', () => {
  const handler = {
    Bar: jest.fn().mockReturnValue(false),
    Foo: jest.fn().mockReturnValue(true),
  };
  const homey = makeFakeHomey();
  const ac = new ActionManager<IFoo>(homey, handler);
  test('can create cards', () => {
    expect(Object.keys(homey.cards)).toHaveLength(2);
    expect(homey.cards).toHaveProperty('Foo');
    expect(homey.cards.Foo).toHaveProperty('handler');
    expect(homey.cards.Foo.handler).toBeDefined();
    expect(homey.cards).toHaveProperty('Bar');
    expect(homey.cards.Bar).toHaveProperty('name');
    expect(homey.cards.Bar.handler).toBeDefined();
  });

  test('can fire triggers', async () => {
    expect(await homey.cards.Foo.handler()).toEqual(true);
    expect(handler.Foo).toBeCalled();
    expect(await homey.cards.Bar.handler()).toEqual(false);
    expect(handler.Bar).toBeCalled();
  });
});
