/**
 * @jest-environment jsdom
 */
import * as fs from 'fs';
import * as path from 'path';

const en = require('../locales/en.json');
const html = fs.readFileSync(path.join(__dirname, '../settings/index.html'), 'utf8');

const zone = (id: string, name: string, extra: any = {}) => ({
  humidity: { active: false },
  icon: 'kitchen',
  id,
  name,
  temperature: {
    active: true,
    currentAvg: 21.25,
    currentMax: 22,
    currentMin: 20,
    periodAvg: 20.5,
    periodMax: 23,
    periodMin: 19,
  },
  ...extra,
});

const humidity = {
  active: true,
  currentAvg: 45,
  currentMax: 50,
  currentMin: 40,
  periodAvg: 44,
  periodMax: 55,
  periodMin: 35,
};

function defaultData(): any {
  return {
    '/devices': [
      {
        battery: 55,
        humidity: 40,
        icon: '/icon.svg',
        id: 'd1',
        name: 'Thermo',
        temperature: 21.26,
        zone: 'z1',
        zoneName: 'Kitchen',
      },
      {
        battery: '?',
        humidity: 60,
        icon: undefined,
        id: 'd2',
        name: 'Hygro',
        temperature: '?',
        zone: 'z2',
        zoneName: 'Bath',
      },
      { battery: 5, humidity: '?', icon: '', id: 'd3', name: 'Old', temperature: '?', zone: 'z1', zoneName: undefined },
    ],
    '/logs': [{ date: '2026-01-01', level: 'error', message: '<b>boom</b>' }],
    '/zones': [
      zone('z1', 'Kitchen <b>'),
      zone('z2', 'Bath', { humidity, icon: 'unknown', temperature: { active: false } }),
      zone('z3', 'Office', { icon: undefined }),
    ],
  };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

async function load(options: { stored?: any; data?: any; translate?: (key: string) => any; failApi?: boolean } = {}) {
  document.documentElement.innerHTML = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/g, '');
  const stored = options.stored === undefined ? { settings: { dailyReset: '2:00' } } : options.stored;
  const data = options.data || defaultData();
  const homey = {
    __: jest.fn(
      options.translate || ((key: string) => key.split('.').reduce((o, p) => (o ? o[p] : undefined), en) || key),
    ),
    alert: jest.fn(),
    api: jest.fn((method, url, body, cb) => (options.failApi ? cb(new Error('offline')) : cb(null, data[url]))),
    confirm: jest.fn(),
    get: jest.fn((cb) => cb(null, stored)),
    ready: jest.fn(),
    set: jest.fn((key, value, cb) => cb(null)),
  };
  (window as any).Homey = homey;
  jest.isolateModules(() => require('../settings/settings.js'));
  (window as any).onHomeyReady();
  await flush();
  return homey;
}

const $ = (sel: string) => document.querySelector(sel) as HTMLElement;
const text = (sel: string) => $(sel).textContent.replace(/\s+/g, ' ').trim();
async function click(sel: string) {
  $(sel).click();
  await flush();
}
async function change(id: string, value: string) {
  const input = document.getElementById(id) as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('change'));
  await flush();
  return input;
}

beforeAll(() => jest.spyOn(console, 'error').mockImplementation(() => undefined));

describe('loading', () => {
  test('translates the page, renders and tells Homey it is ready', async () => {
    const homey = await load();
    expect(homey.ready).toBeCalled();
    expect($('#app').hidden).toBe(false);
    expect($('#loading').hidden).toBe(true);
    expect(text('[data-tab=zones]')).toEqual('Zones');
    expect(text('label[for=minTemperature]')).toEqual('Minimum Temperature');
    expect($('[data-tab=zones]').classList.contains('active')).toBe(true);
    expect($('#tab-devices').hidden).toBe(true);
  });

  test('uses English fallbacks for untranslated keys, and the key as a last resort', async () => {
    await load({ translate: (key) => (key === 'settings.tabs.zones' ? undefined : key) });
    expect(text('#refresh')).toEqual('Refresh');
    expect(text('[data-tab=zones]')).toEqual('settings.tabs.zones');
  });

  test('works with nothing stored and empty API results', async () => {
    const homey = await load({ data: {}, stored: null });
    expect(homey.ready).toBeCalled();
    expect($('#zone-list').children).toHaveLength(0);
    expect((document.getElementById('minTemperature') as HTMLInputElement).value).toEqual('18');
  });

  test('reports load failures', async () => {
    const homey = await load({ failApi: true });
    expect(homey.ready).toBeCalled();
    expect(homey.alert).toBeCalledWith('Failed to load configuration: Error: offline');
  });
});

describe('zones tab', () => {
  test('lists zones with escaped names, icons and values', async () => {
    await load();
    const items = document.querySelectorAll('#zone-list > li');
    expect(items).toHaveLength(3);
    expect(items[0].innerHTML).toContain('Kitchen &lt;b&gt;');
    expect(items[0].textContent).toContain('21.3°C');
    expect((items[0].querySelector('.zone-icon') as HTMLImageElement).getAttribute('src')).toEqual('kitchen.svg');
    expect((items[1].querySelector('.zone-icon') as HTMLImageElement).getAttribute('src')).toEqual('default.svg');
    expect((items[2].querySelector('.zone-icon') as HTMLImageElement).getAttribute('src')).toEqual('default.svg');
    expect(items[1].textContent).toContain('45.0%');
    expect(items[1].textContent).not.toContain('°C');
  });

  test('zone icons that fail to load fall back to the default icon', async () => {
    await load();
    const img = $('#zone-list .zone-icon') as HTMLImageElement;
    img.dispatchEvent(new Event('error'));
    expect(img.getAttribute('src')).toEqual('default.svg');
    img.dispatchEvent(new Event('error')); // default.svg failing too must not loop
    expect(img.getAttribute('src')).toEqual('default.svg');
    const other = $('.icon-large') as HTMLImageElement;
    other.dispatchEvent(new Event('error'));
    expect(other.getAttribute('src')).toEqual('/icon.svg');
  });

  test('details show min/max and the devices in the zone', async () => {
    await load();
    await click('[data-zone-details=z1]');
    const details = text('#zone-list > li:nth-child(1) .details');
    expect(details).toContain('Current minimum temp.20.0°C');
    expect(details).toContain('Daily maximum temp.23.0°C');
    expect(details).toContain('Thermo21.3°C');
    expect(details).toContain('Old-');
    await click('[data-zone-details=z2]');
    expect(text('#zone-list > li:nth-child(2) .details')).toContain('Daily minimum humidity35%');
    await click('a[data-zone-details=z1]');
    expect($('#zone-list > li:nth-child(1) .details')).toBeNull();
  });

  test('configure toggles the mode selector and closes details', async () => {
    await load();
    await click('[data-zone-details=z1]');
    await click('[data-zone-conf=z1]');
    expect($('#zone-list > li:nth-child(1) .details')).toBeNull();
    expect(text('[data-zone-mode=z1].active')).toEqual('✓ Monitored');
    await click('[data-zone-conf=z1]');
    expect($('[data-zone-mode=z1]')).toBeNull();
  });

  test('changing the zone mode updates both lists', async () => {
    const homey = await load();
    await click('[data-zone-conf=z1]');
    await click('[data-zone-mode=z1][data-value=disabled]');
    expect(homey.set).toBeCalledWith('zonesIgnored', ['z1'], expect.any(Function));
    expect(homey.set).toBeCalledWith('zonesNotMonitored', ['z1'], expect.any(Function));
    expect(text('[data-zone-mode=z1].active')).toEqual('✓ Disabled');
    expect($('#zone-list > li:nth-child(1)').textContent).not.toContain('°C');

    await click('[data-zone-mode=z1][data-value=enabled]');
    expect(homey.set).toHaveBeenLastCalledWith('zonesIgnored', [], expect.any(Function));
    expect(text('[data-zone-mode=z1].active')).toEqual('✓ Enabled');

    homey.set.mockClear();
    await click('[data-zone-mode=z1][data-value=enabled]'); // no change: nothing saved
    expect(homey.set).not.toBeCalled();

    await click('[data-zone-mode=z1][data-value=monitored]');
    expect(homey.set).toBeCalledWith('zonesNotMonitored', [], expect.any(Function));
    expect(text('[data-zone-mode=z1].active')).toEqual('✓ Monitored');
  });

  test('stored modes are shown', async () => {
    await load({ stored: { zonesIgnored: ['z2'], zonesNotMonitored: ['z1', 'z2'] } });
    await click('[data-zone-conf=z1]');
    await click('[data-zone-conf=z2]');
    expect(text('[data-zone-mode=z1].active')).toEqual('✓ Enabled');
    expect(text('[data-zone-mode=z2].active')).toEqual('✓ Disabled');
  });

  test('clicks outside interactive elements do nothing', async () => {
    const homey = await load();
    await click('#zone-list');
    expect(homey.set).not.toBeCalled();
  });
});

describe('devices tab', () => {
  test('lists devices with values and battery level', async () => {
    await load();
    await click('[data-tab=devices]');
    expect($('#tab-devices').hidden).toBe(false);
    expect($('[data-tab=devices]').classList.contains('active')).toBe(true);
    const items = document.querySelectorAll('#device-list > li');
    expect(items[0].textContent.replace(/\s+/g, ' ')).toContain('Thermo21.3°C');
    expect(items[0].textContent).toContain('40%');
    expect(items[0].querySelector('.battery').className).toContain('charge-60');
    expect(items[1].textContent).toContain('60%');
    expect(items[1].querySelector('.battery').className).toContain('charge-100');
    expect(items[1].querySelector('.battery').textContent).toEqual('-');
    expect(items[2].querySelector('.battery').className).toContain('charge-0');
    expect(items[2].querySelector('img')).toBeNull();
  });

  test.each([
    [15, 'charge-20'],
    [35, 'charge-40'],
    [80, 'charge-80'],
    [95, 'charge-100'],
  ])('battery %i%% is shown as %s', async (battery, cls) => {
    const data = defaultData();
    data['/devices'][0].battery = battery;
    await load({ data });
    expect($('#device-list .battery').className).toContain(cls);
  });

  test('a device with only a temperature shows no second value', async () => {
    const data = defaultData();
    data['/devices'] = [{ ...data['/devices'][0], humidity: '?' }];
    await load({ data });
    expect(document.querySelectorAll('#device-list small b')[1].textContent).toEqual('');
  });

  test('values that are not known yet are shown as "-"', async () => {
    const data = defaultData();
    data['/zones'][0].temperature.periodAvg = undefined;
    await load({ data });
    expect(text('#zone-list > li:nth-child(1) small')).toContain('( -)');
  });

  test('disabling and enabling a device', async () => {
    const homey = await load();
    await click('[data-device-mode=d1][data-value=disabled]');
    expect(homey.set).toBeCalledWith('devicesIgnored', ['d1'], expect.any(Function));
    expect(text('[data-device-mode=d1].active')).toEqual('✓ Disabled');
    expect($('#device-list > li').textContent).not.toContain('°C');
    await click('[data-device-mode=d1][data-value=enabled]');
    expect(homey.set).toHaveBeenLastCalledWith('devicesIgnored', [], expect.any(Function));
  });
});

describe('settings tab', () => {
  test('shows and saves temperature bounds', async () => {
    const homey = await load({ stored: { settings: { minTemperature: 10, maxTemperature: 25, dailyReset: '3:00' } } });
    expect((document.getElementById('maxTemperature') as HTMLInputElement).value).toEqual('25');
    await change('minTemperature', '12');
    await change('maxTemperature', '24');
    expect(homey.set).toHaveBeenLastCalledWith(
      'settings',
      expect.objectContaining({ maxTemperature: 24, minTemperature: 12 }),
      expect.any(Function),
    );
  });

  test.each([
    ['2', '2:00'],
    ['230', '2:30'],
    ['2:30pm', '14:30'],
    ['12:30pm', '12:30'],
    ['14.45', '14:45'],
    ['2599', '0:00'],
    ['never', 'never'],
    ['', ''],
  ])('daily reset "%s" is saved as "%s"', async (input, expected) => {
    const homey = await load();
    const el = await change('dailyReset', input);
    expect(el.value).toEqual(expected);
    expect(homey.set).toHaveBeenLastCalledWith(
      'settings',
      expect.objectContaining({ dailyReset: expected }),
      expect.any(Function),
    );
  });

  test('logs can be shown and are escaped', async () => {
    await load();
    expect($('#logs').hidden).toBe(true);
    await click('#toggleLogs');
    expect($('#logs').hidden).toBe(false);
    expect($('#logs').innerHTML).toContain('&lt;b&gt;boom&lt;/b&gt;');
    expect($('#logs p').className).toEqual('log-error');
  });

  test('refresh reloads everything', async () => {
    const homey = await load();
    homey.api.mockClear();
    await click('#refresh');
    expect(homey.api).toBeCalledTimes(3);
  });

  test('reset asks first and only resets when confirmed', async () => {
    const homey = await load({ stored: { devicesIgnored: ['d1'], settings: { minTemperature: 5 } } });
    homey.confirm.mockImplementationOnce((msg, icon, cb) => cb(null, false));
    await click('#resetAll');
    expect(homey.set).not.toBeCalled();

    homey.confirm.mockImplementationOnce((msg, icon, cb) => cb(new Error('closed')));
    await click('#resetAll');
    expect(homey.set).not.toBeCalled();

    homey.confirm.mockImplementationOnce((msg, icon, cb) => cb(null, true));
    await click('#resetAll');
    expect(homey.confirm).toBeCalledWith(
      'Reset all configuration and restoe defaults',
      'warning',
      expect.any(Function),
    );
    expect(homey.set).toBeCalledWith('devicesIgnored', [], expect.any(Function));
    expect(homey.set).toBeCalledWith('settings', expect.objectContaining({ minTemperature: 18 }), expect.any(Function));
    expect((document.getElementById('minTemperature') as HTMLInputElement).value).toEqual('18');
  });
});

describe('hints', () => {
  test('hints are shown until dismissed, and can be shown again', async () => {
    const homey = await load();
    expect(text('[data-hints=zoneHints] h3')).toEqual('Hints: Zones');
    expect(document.querySelectorAll('[data-hints=zoneHints] p')).toHaveLength(6);
    await click('[data-hide-hints=zoneHints]');
    expect($('[data-hints=zoneHints]').hidden).toBe(true);
    expect(homey.set).toBeCalledWith('settings', expect.objectContaining({ zoneHints: false }), expect.any(Function));
    await click('#showHints');
    expect($('[data-hints=zoneHints]').hidden).toBe(false);
  });
});

describe('errors when saving', () => {
  test('are shown to the user', async () => {
    const homey = await load();
    homey.set.mockImplementation((key, value, cb) => cb(new Error('read only')));
    await change('minTemperature', '1');
    expect(homey.alert).toBeCalledWith('read only');
    homey.set.mockImplementation((key, value, cb) => cb('plain failure'));
    await change('minTemperature', '2');
    expect(homey.alert).toBeCalledWith('plain failure');
  });
});
