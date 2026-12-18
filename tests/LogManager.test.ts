import { debug, disableLog, enableLog, error, get, log } from '../lib/LogManager';

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

test('records messages with their level', () => {
  log('a');
  error('b');
  debug('c');
  expect(get().map((l) => [l.level, l.message])).toEqual([
    ['ok', 'a'],
    ['error', 'b'],
    ['debug', 'c'],
  ]);
});

test('keeps only the latest 500 messages', () => {
  for (let i = 0; i < 510; i++) {
    log(`m${i}`);
  }
  expect(get()).toHaveLength(500);
  expect(get()[499].message).toEqual('m509');
});

test('can be disabled and enabled', () => {
  disableLog();
  log('hidden');
  expect(get()[get().length - 1].message).not.toEqual('hidden');
  enableLog();
  log('shown');
  expect(get()[get().length - 1].message).toEqual('shown');
});
