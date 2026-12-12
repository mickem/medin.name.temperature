/* global Homey */
'use strict';

(function () {
  const defaultSettings = {
    dailyReset: '02:00',
    deviceHints: true,
    maxTemperature: 22,
    minTemperature: 18,
    settingsHints: true,
    zoneHints: true,
  };

  // English fallbacks for keys that are missing in some translations.
  const fallbacks = {
    'settings.settings.refresh.button': 'Refresh',
    'settings.settings.refresh.label': 'Refresh the settings view',
    'settings.settings.resetAll.button': 'Reset defaults',
    'settings.settings.resetAll.label': 'Reset all configuration and restore defaults',
    'settings.settings.showHints.button': 'Show all hints',
    'settings.settings.showHints.label': 'Show all hint dialogs in the settings app',
  };

  const state = {
    devices: [],
    devicesIgnored: [],
    logs: [],
    settings: { ...defaultSettings },
    zones: [],
    zonesIgnored: [],
    zonesNotMonitored: [],
  };

  // Which zone rows have their "configure" or "details" section open.
  const open = { conf: new Set(), details: new Set() };

  const $ = (id) => document.getElementById(id);

  function t(key) {
    const result = Homey.__(key);
    if (!result || result === key) {
      return fallbacks[key] || key;
    }
    return result;
  }

  function esc(value) {
    return String(value === undefined || value === null ? '' : value).replace(
      /[&<>"']/g,
      (c) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&#39;',
        })[c],
    );
  }

  const round1 = (v) => Math.round(v * 10) / 10;
  const fmt = (v, digits) => (typeof v === 'number' ? v.toFixed(digits === undefined ? 1 : digits) : '-');

  // ---- Homey settings/api helpers -------------------------------------------------------

  function promisify(fn) {
    return (...args) =>
      new Promise((resolve, reject) => fn(...args, (err, result) => (err ? reject(err) : resolve(result))));
  }
  const homeyGet = (...args) => promisify(Homey.get.bind(Homey))(...args);
  const homeySet = (...args) => promisify(Homey.set.bind(Homey))(...args);
  const homeyApi = (...args) => promisify(Homey.api.bind(Homey))(...args);

  async function saveSettings(changes) {
    const settings = { ...state.settings, ...changes };
    await homeySet('settings', settings);
    state.settings = settings;
  }

  async function addToList(name, value) {
    if (!state[name].includes(value)) {
      state[name] = [...state[name], value];
      await homeySet(name, state[name]);
    }
  }

  async function removeFromList(name, value) {
    if (state[name].includes(value)) {
      state[name] = state[name].filter((v) => v !== value);
      await homeySet(name, state[name]);
    }
  }

  async function reload() {
    const [all, zones, devices, logs] = await Promise.all([
      homeyGet(),
      homeyApi('GET', '/zones', null),
      homeyApi('GET', '/devices', null),
      homeyApi('GET', '/logs', null),
    ]);
    const stored = all || {};
    state.settings = { ...defaultSettings, ...(stored.settings || {}) };
    state.zonesIgnored = stored.zonesIgnored || [];
    state.zonesNotMonitored = stored.zonesNotMonitored || [];
    state.devicesIgnored = stored.devicesIgnored || [];
    state.zones = zones || [];
    state.devices = devices || [];
    state.logs = logs || [];
    render();
  }

  async function resetSettings() {
    state.settings = { ...defaultSettings };
    state.devicesIgnored = [];
    state.zonesIgnored = [];
    state.zonesNotMonitored = [];
    await Promise.all([
      homeySet('settings', state.settings),
      homeySet('zonesNotMonitored', []),
      homeySet('devicesIgnored', []),
      homeySet('zonesIgnored', []),
    ]);
    render();
  }

  /**
   * Normalises user input like "2", "230", "2:30pm" or "14.30" to "H:MM". Anything else (e.g. "never") is kept.
   */
  function parseTime(value) {
    const text = String(value || '').trim();
    const num = text.replace(/[^0-9]/g, '');
    let hour;
    let minute;
    if (num.length === 4) {
      hour = parseInt(num.slice(0, 2), 10);
      minute = parseInt(num.slice(2), 10);
    } else if (num.length === 3) {
      hour = parseInt(num.slice(0, 1), 10);
      minute = parseInt(num.slice(1), 10);
    } else if (num.length === 1 || num.length === 2) {
      hour = parseInt(num, 10);
      minute = 0;
    } else {
      return text;
    }
    if (/p/i.test(text) && hour > 0 && hour < 12) {
      hour += 12;
    }
    if (hour < 0 || hour >= 24) {
      hour = 0;
    }
    if (minute < 0 || minute > 59) {
      minute = 0;
    }
    return `${hour}:${minute < 10 ? '0' : ''}${minute}`;
  }

  // ---- Rendering -----------------------------------------------------------------------

  function renderHints() {
    document.querySelectorAll('.hints').forEach((el) => {
      const key = el.dataset.hints;
      const scope = el.dataset.scope;
      if (!state.settings[key]) {
        el.hidden = true;
        el.innerHTML = '';
        return;
      }
      let html = `<h3>${t(`${scope}.title`)}</h3>`;
      for (let i = 1; i <= Number(el.dataset.count); i++) {
        html += `<p>${t(`${scope}.hint${i}`)}</p>`;
      }
      html += `<button class="homey-button-primary-small" data-hide-hints="${key}">${t(`${scope}.button`)}</button>`;
      el.innerHTML = html;
      el.hidden = false;
    });
  }

  function zoneMode(zone) {
    if (state.zonesIgnored.includes(zone.id)) return 'disabled';
    if (state.zonesNotMonitored.includes(zone.id)) return 'enabled';
    return 'monitored';
  }

  function toggleGroup(kind, id, options, active) {
    return `<div class="toggle-group">${options
      .map(
        (o) =>
          // Not a <button>: Homey's stylesheet restyles buttons and hid the active state.
          `<span role="button" tabindex="0" aria-pressed="${o.value === active}" class="toggle${o.value === active ? ' active' : ''}" data-${kind}="${esc(id)}" data-value="${o.value}">${o.value === active ? '&#10003; ' : ''}${o.label}</span>`,
      )
      .join('')}</div>`;
  }

  function detailRow(label, value) {
    return `<div class="row"><span>${label}</span><small>${value}</small></div>`;
  }

  function renderZones() {
    const unit = t('settings.zones.unit');
    $('zone-list').innerHTML = state.zones
      .map((zone) => {
        const mode = zoneMode(zone);
        const disabled = mode === 'disabled';
        const temp = zone.temperature;
        const hum = zone.humidity;
        const icon = zone.icon && zone.icon !== 'unknown' ? `${zone.icon}.svg` : 'default.svg';
        let html = `<li class="item">
          <div class="row">
            <strong class="name clickable" data-zone-details="${esc(zone.id)}"><img class="icon zone-icon" src="${esc(icon)}" />${esc(zone.name)}</strong>
            ${
              !disabled && temp.active
                ? `<small><b>${fmt(temp.currentAvg)}${unit}</b> (<img class="tiny-icon" src="calendar-day-solid.svg" /> ${fmt(temp.periodAvg)})</small>`
                : ''
            }
          </div>
          <div class="row">
            <span><a data-zone-conf="${esc(zone.id)}">Configure</a>, <a data-zone-details="${esc(zone.id)}">Details</a></span>
            ${
              !disabled && hum.active
                ? `<small><b>${fmt(hum.currentAvg)}%</b> (<img class="tiny-icon" src="calendar-day-solid.svg" /> ${fmt(hum.periodAvg)})</small>`
                : ''
            }
          </div>`;
        if (open.conf.has(zone.id)) {
          html += `<div class="row">Zone mode: ${toggleGroup(
            'zone-mode',
            zone.id,
            [
              { label: t('settings.zones.toggles.monitored'), value: 'monitored' },
              { label: t('settings.zones.toggles.enabled'), value: 'enabled' },
              { label: t('settings.zones.toggles.disabled'), value: 'disabled' },
            ],
            mode,
          )}</div>`;
        }
        if (open.details.has(zone.id)) {
          html += '<div class="details">';
          if (temp.active) {
            html += detailRow('Current minimum temp.', `${fmt(temp.currentMin)}&deg;C`);
            html += detailRow('Current maximum temp.', `${fmt(temp.currentMax)}&deg;C`);
            html += detailRow('Daily minimum temp.', `${fmt(temp.periodMin)}&deg;C`);
            html += detailRow('Daily maximum temp.', `${fmt(temp.periodMax)}&deg;C`);
          }
          if (hum.active) {
            html += detailRow('Current minimum humidity', `${fmt(hum.currentMin, 0)}%`);
            html += detailRow('Current maximum humidity', `${fmt(hum.currentMax, 0)}%`);
            html += detailRow('Daily minimum humidity', `${fmt(hum.periodMin, 0)}%`);
            html += detailRow('Daily maximum humidity', `${fmt(hum.periodMax, 0)}%`);
          }
          state.devices
            .filter((d) => d.zone === zone.id)
            .forEach((d) => {
              html += detailRow(
                `${d.icon ? `<img class="icon" src="${esc(d.icon)}" />` : ''}${esc(d.name)}`,
                typeof d.temperature === 'number' ? `${round1(d.temperature)}&deg;C` : '-',
              );
            });
          html += '</div>';
        }
        return `${html}</li>`;
      })
      .join('');
  }

  function batteryClass(level) {
    if (typeof level !== 'number') return 'charge-100';
    const s = level / 100;
    if (s < 0.1) return 'charge-0';
    if (s < 0.3) return 'charge-20';
    if (s < 0.5) return 'charge-40';
    if (s < 0.7) return 'charge-60';
    if (s < 0.9) return 'charge-80';
    return 'charge-100';
  }

  function renderDevices() {
    $('device-list').innerHTML = state.devices
      .map((device) => {
        const disabled = state.devicesIgnored.includes(device.id);
        const hasTemp = typeof device.temperature === 'number';
        const hasHum = typeof device.humidity === 'number';
        let first = '';
        let second = '';
        if (hasTemp) {
          first = `${round1(device.temperature)}&deg;C`;
          second = hasHum ? `${round1(device.humidity)}%` : '';
        } else if (hasHum) {
          first = `${round1(device.humidity)}%`;
        }
        return `<li class="item device">
          <div class="device-icon">
            ${device.icon ? `<img class="icon-large" src="${esc(device.icon)}" />` : ''}
            <span class="battery ${batteryClass(device.battery)}">${typeof device.battery === 'number' ? device.battery : '-'}</span>
          </div>
          <div class="device-body">
            <div class="row"><strong class="name">${esc(device.name)}</strong>${disabled ? '' : `<small><b>${first}</b></small>`}</div>
            <div class="row"><span>${esc(device.zoneName)}</span>${disabled ? '' : `<small><b>${second}</b></small>`}</div>
            ${toggleGroup(
              'device-mode',
              device.id,
              [
                { label: t('settings.devices.toggles.enabled'), value: 'enabled' },
                { label: t('settings.devices.toggles.disabled'), value: 'disabled' },
              ],
              disabled ? 'disabled' : 'enabled',
            )}
          </div>
        </li>`;
      })
      .join('');
  }

  function renderSettings() {
    $('minTemperature').value = state.settings.minTemperature;
    $('maxTemperature').value = state.settings.maxTemperature;
    $('dailyReset').value = state.settings.dailyReset;
    $('logs').innerHTML = state.logs
      .map((l) => `<p class="log-${esc(l.level)}">${esc(l.date)}: ${esc(l.message)}</p>`)
      .join('');
  }

  function render() {
    renderHints();
    renderZones();
    renderDevices();
    renderSettings();
  }

  function showTab(name) {
    document.querySelectorAll('.tab').forEach((el) => el.classList.toggle('active', el.dataset.tab === name));
    document.querySelectorAll('.tab-panel').forEach((el) => {
      el.hidden = el.id !== `tab-${name}`;
    });
  }

  // ---- Events --------------------------------------------------------------------------

  function guard(fn) {
    return async (...args) => {
      try {
        await fn(...args);
      } catch (err) {
        console.error(err);
        Homey.alert(String(err && err.message ? err.message : err));
      }
    };
  }

  function bindEvents() {
    // Homey has more zone icons than this app ships; fall back to the default icon for unknown ones.
    // (Error events do not bubble, so listen in the capture phase.)
    document.addEventListener(
      'error',
      (event) => {
        const img = event.target;
        if (img && img.classList && img.classList.contains('zone-icon') && !img.src.endsWith('/default.svg')) {
          img.src = 'default.svg';
        }
      },
      true,
    );

    document.querySelectorAll('.tab').forEach((el) => el.addEventListener('click', () => showTab(el.dataset.tab)));

    document.body.addEventListener(
      'click',
      guard(async (event) => {
        const target = event.target.closest(
          '[data-hide-hints],[data-zone-conf],[data-zone-details],[data-zone-mode],[data-device-mode]',
        );
        if (!target) return;
        const d = target.dataset;
        if (d.hideHints) {
          await saveSettings({ [d.hideHints]: false });
          renderHints();
        } else if (d.zoneConf) {
          open.details.delete(d.zoneConf);
          open.conf.has(d.zoneConf) ? open.conf.delete(d.zoneConf) : open.conf.add(d.zoneConf);
          renderZones();
        } else if (d.zoneDetails) {
          open.conf.delete(d.zoneDetails);
          open.details.has(d.zoneDetails) ? open.details.delete(d.zoneDetails) : open.details.add(d.zoneDetails);
          renderZones();
        } else if (d.zoneMode) {
          const id = d.zoneMode;
          if (d.value === 'monitored') {
            await removeFromList('zonesNotMonitored', id);
            await removeFromList('zonesIgnored', id);
          } else if (d.value === 'enabled') {
            await addToList('zonesNotMonitored', id);
            await removeFromList('zonesIgnored', id);
          } else {
            await addToList('zonesIgnored', id);
            await addToList('zonesNotMonitored', id);
          }
          renderZones();
        } else if (d.deviceMode) {
          if (d.value === 'disabled') {
            await addToList('devicesIgnored', d.deviceMode);
          } else {
            await removeFromList('devicesIgnored', d.deviceMode);
          }
          renderDevices();
        }
      }),
    );

    $('minTemperature').addEventListener(
      'change',
      guard(async (e) => saveSettings({ minTemperature: Number(e.target.value) })),
    );
    $('maxTemperature').addEventListener(
      'change',
      guard(async (e) => saveSettings({ maxTemperature: Number(e.target.value) })),
    );
    $('dailyReset').addEventListener(
      'change',
      guard(async (e) => {
        const value = parseTime(e.target.value);
        e.target.value = value;
        await saveSettings({ dailyReset: value });
      }),
    );
    $('toggleLogs').addEventListener('click', () => {
      $('logs').hidden = !$('logs').hidden;
    });
    $('showHints').addEventListener(
      'click',
      guard(async () => {
        await saveSettings({ deviceHints: true, settingsHints: true, zoneHints: true });
        renderHints();
      }),
    );
    $('refresh').addEventListener('click', guard(reload));
    $('resetAll').addEventListener(
      'click',
      guard(async () => {
        Homey.confirm(
          t('settings.settings.resetAll.label'),
          'warning',
          guard(async (err, yes) => {
            if (!err && yes) await resetSettings();
          }),
        );
      }),
    );
  }

  // Called by Homey once homey.js has loaded.
  window.onHomeyReady = function onHomeyReady() {
    $('loading').textContent = t('settings.loading');
    document.querySelectorAll('[data-i18n]').forEach((el) => {
      el.innerHTML = t(el.dataset.i18n);
    });
    document.querySelectorAll('.tab').forEach((el) => {
      el.innerHTML = t(`settings.tabs.${el.dataset.tab}`);
    });
    bindEvents();
    reload()
      .then(() => {
        $('loading').hidden = true;
        $('app').hidden = false;
        showTab('zones');
        Homey.ready();
      })
      .catch((err) => {
        Homey.ready();
        Homey.alert(`Failed to load configuration: ${err}`);
      });
  };
})();
