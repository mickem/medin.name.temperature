import { Catch } from '../lib/utils';

class Subject {
  @Catch()
  public async ok() {
    return 42;
  }
  @Catch()
  public async fails() {
    throw new Error('boom');
  }
}

test('passes through results', async () => {
  expect(await new Subject().ok()).toEqual(42);
});

test('logs and rethrows rejections', async () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  await expect(new Subject().fails()).rejects.toThrow('boom');
  expect(spy).toBeCalledWith('A fault occurred in fails:', expect.any(Error));
  spy.mockRestore();
});
