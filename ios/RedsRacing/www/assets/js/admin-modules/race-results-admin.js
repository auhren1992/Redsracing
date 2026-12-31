/**
 * Admin editor for jon-results.html and jonny-results.html.
 * Saves config/race_results_jon and config/race_results_jonny.
 * Those pages read the docs and refresh on their own.
 */
(function () {
  'use strict';

  const DRIVERS = [
    ['jon', 'Jon #8'],
    ['jonny', 'Jonny #88'],
  ];
  let driver = 'jon';
  let data = null;
  let seasonIndex = 0;
  let eventIndex = 0;

  function db() {
    return window.firebase && window.firebase.firestore ? window.firebase.firestore() : null;
  }

  function status(text) {
    const el = document.getElementById('rr-admin-status');
    if (el) el.textContent = text;
  }

  function input(label, value, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'block text-xs text-slate-300';
    wrap.textContent = label;
    const field = document.createElement('input');
    field.className = 'modern-input w-full p-2 mt-1 text-white';
    field.value = value == null ? '' : String(value);
    field.addEventListener('input', () => onInput(field.value));
    wrap.appendChild(field);
    return wrap;
  }

  function season() {
    return data && data.seasons[seasonIndex];
  }

  function event() {
    const current = season();
    return current && current.events[eventIndex];
  }

  function blankSession() {
    return { type: 'Feature', position: '', field: '', bestLap: '', bestLapNumber: '', laps: '', gap: '', totalTime: '' };
  }

  function blankEvent() {
    return { id: 'event-' + Date.now(), date: '', name: '', track: '', location: '', sessions: [blankSession()] };
  }

  function renderSessions(mount, current) {
    const box = mount.querySelector('#rr-sessions');
    box.replaceChildren();
    current.sessions.forEach((session, index) => {
      const row = document.createElement('div');
      row.className = 'grid grid-cols-2 md:grid-cols-4 gap-2 admin-card rounded-lg p-3';
      row.appendChild(input('Session', session.type, (v) => { session.type = v; }));
      row.appendChild(input('Position', session.position, (v) => { session.position = v; }));
      row.appendChild(input('Field', session.field, (v) => { session.field = v; }));
      row.appendChild(input('Best lap', session.bestLap, (v) => { session.bestLap = v; }));
      row.appendChild(input('Lap number', session.bestLapNumber, (v) => { session.bestLapNumber = v; }));
      row.appendChild(input('Laps', session.laps, (v) => { session.laps = v; }));
      row.appendChild(input('Gap', session.gap, (v) => { session.gap = v; }));
      row.appendChild(input('Race time', session.totalTime, (v) => { session.totalTime = v; }));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-xs text-red-300 text-left';
      remove.textContent = 'Remove session';
      remove.addEventListener('click', () => {
        current.sessions.splice(index, 1);
        render(mount);
      });
      row.appendChild(remove);
      box.appendChild(row);
    });
  }

  function render(mount) {
    if (!data) return;
    const seasonSelect = mount.querySelector('#rr-season');
    const eventSelect = mount.querySelector('#rr-event');
    seasonSelect.replaceChildren();
    data.seasons.forEach((item, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = item.year;
      seasonSelect.appendChild(option);
    });
    seasonSelect.value = String(seasonIndex);
    const currentSeason = season();
    eventSelect.replaceChildren();
    (currentSeason ? currentSeason.events : []).forEach((item, index) => {
      const option = document.createElement('option');
      option.value = String(index);
      option.textContent = (item.date || 'No date') + ' · ' + (item.name || 'Weekend');
      eventSelect.appendChild(option);
    });
    eventSelect.value = String(eventIndex);
    const current = event();
    const form = mount.querySelector('#rr-event-form');
    form.replaceChildren();
    if (!current) return;
    form.appendChild(input('Date', current.date, (v) => { current.date = v; }));
    form.appendChild(input('Event name', current.name, (v) => { current.name = v; }));
    form.appendChild(input('Track', current.track, (v) => { current.track = v; }));
    form.appendChild(input('Location', current.location, (v) => { current.location = v; }));
    renderSessions(mount, current);
  }

  function defaultLede() {
    if (driver === 'jonny') return "Finishing positions, lap times, and race times from Jonny's rookie season.";
    return 'Finishing positions, lap times, and race times for every weekend.';
  }

  function publishedResults(snap) {
    if (!snap.exists) return null;
    const saved = snap.data();
    if (!saved || !Array.isArray(saved.seasons) || !saved.seasons.length) return null;
    return saved;
  }

  async function fileResults() {
    const res = await fetch('data/results/' + driver + '.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load the current results file');
    return res.json();
  }

  function fillEditor(mount) {
    if (!Array.isArray(data.seasons)) data.seasons = [];
    seasonIndex = 0;
    eventIndex = 0;
    mount.querySelector('#rr-page-title').value = data.pageTitle || 'Race Results';
    mount.querySelector('#rr-page-lede').value = data.pageLede || defaultLede();
    mount.querySelector('#rr-series').value = data.series || '';
    render(mount);
  }

  async function loadDriver(mount) {
    status('Loading results…');
    try {
      const saved = publishedResults(await db().doc('config/race_results_' + driver).get());
      data = saved || await fileResults();
      status(saved ? 'Showing the published results.' : 'Showing the current results. Save to publish edits.');
      fillEditor(mount);
    } catch (err) {
      console.error('[race-results-admin] load failed', err);
      status('Results could not be loaded.');
    }
  }

  function numberOrText(value) {
    const raw = String(value == null ? '' : value).trim();
    if (!raw) return '';
    return /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw;
  }

  function cleanSession(session) {
    return {
      type: String(session.type || '').trim(),
      position: numberOrText(session.position),
      field: numberOrText(session.field),
      bestLap: numberOrText(session.bestLap),
      bestLapNumber: numberOrText(session.bestLapNumber),
      laps: numberOrText(session.laps),
      gap: numberOrText(session.gap),
      totalTime: String(session.totalTime || '').trim(),
    };
  }

  async function save(mount) {
    if (!data || !data.seasons.length) {
      status('Add a season before saving.');
      return;
    }
    data.pageTitle = mount.querySelector('#rr-page-title').value.trim();
    data.pageLede = mount.querySelector('#rr-page-lede').value.trim();
    data.series = mount.querySelector('#rr-series').value.trim();
    data.lastUpdated = new Date().toISOString().slice(0, 10);
    data.seasons.forEach((item) => {
      item.year = Number(item.year) || item.year;
      item.events = (item.events || []).map((entry) => ({
        id: entry.id || (entry.date + '-' + entry.name),
        date: entry.date,
        name: entry.name,
        track: entry.track,
        location: entry.location,
        sessions: (entry.sessions || []).map(cleanSession).filter((session) => session.type),
      }));
    });
    try {
      await db().doc('config/race_results_' + driver).set(data);
      status('Saved. The race results page and track guides update on their own.');
    } catch (err) {
      console.error('[race-results-admin] save failed', err);
      status('Save failed. Check that you are signed in as an admin.');
    }
  }

  function build(mount) {
    mount.innerHTML = '<div class="admin-card rounded-xl p-6 space-y-4">'
      + '<h2 class="text-2xl font-bold text-white">Published race results</h2>'
      + '<p class="text-slate-400 text-sm">Edit every weekend and session. Saving updates the results pages and the track guide stats.</p>'
      + '<div class="flex flex-wrap gap-2" id="rr-drivers"></div>'
      + '<label class="block text-sm text-slate-300">Page title<input id="rr-page-title" class="modern-input w-full p-2 mt-1 text-white" placeholder="Race Results"></label>'
      + '<label class="block text-sm text-slate-300">Page intro<input id="rr-page-lede" class="modern-input w-full p-2 mt-1 text-white"></label>'
      + '<label class="block text-sm text-slate-300">Series<input id="rr-series" class="modern-input w-full p-2 mt-1 text-white"></label>'
      + '<div class="grid grid-cols-1 md:grid-cols-2 gap-3">'
      + '<label class="block text-sm text-slate-300">Season<select id="rr-season" class="modern-input w-full p-2 mt-1 text-white"></select></label>'
      + '<label class="block text-sm text-slate-300">Weekend<select id="rr-event" class="modern-input w-full p-2 mt-1 text-white"></select></label>'
      + '</div>'
      + '<div id="rr-event-form" class="grid grid-cols-1 md:grid-cols-2 gap-3"></div>'
      + '<div id="rr-sessions" class="space-y-3"></div>'
      + '<div class="flex flex-wrap gap-3">'
      + '<button type="button" id="rr-add-season" class="modern-btn text-white px-4 py-2 rounded-lg">Add season</button>'
      + '<button type="button" id="rr-add-event" class="modern-btn text-white px-4 py-2 rounded-lg">Add weekend</button>'
      + '<button type="button" id="rr-add-session" class="modern-btn text-white px-4 py-2 rounded-lg">Add session</button>'
      + '<button type="button" id="rr-remove-event" class="modern-btn text-white px-4 py-2 rounded-lg">Remove weekend</button>'
      + '<button type="button" id="rr-save" class="success-btn px-4 py-2 rounded-lg font-semibold">Save results</button>'
      + '<span id="rr-admin-status" class="text-sm text-slate-400"></span>'
      + '</div></div>';
    const drivers = mount.querySelector('#rr-drivers');
    DRIVERS.forEach(([id, label]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modern-btn text-white px-4 py-2 rounded-lg';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        driver = id;
        loadDriver(mount);
      });
      drivers.appendChild(btn);
    });
    mount.querySelector('#rr-season').addEventListener('change', (e) => {
      seasonIndex = Number(e.target.value) || 0;
      eventIndex = 0;
      render(mount);
    });
    mount.querySelector('#rr-event').addEventListener('change', (e) => {
      eventIndex = Number(e.target.value) || 0;
      render(mount);
    });
    mount.querySelector('#rr-add-season').addEventListener('click', () => {
      const year = String(new Date().getFullYear());
      data.seasons.unshift({ year, events: [] });
      seasonIndex = 0;
      eventIndex = 0;
      render(mount);
    });
    mount.querySelector('#rr-add-event').addEventListener('click', () => {
      const current = season();
      if (!current) return;
      current.events.unshift(blankEvent());
      eventIndex = 0;
      render(mount);
    });
    mount.querySelector('#rr-add-session').addEventListener('click', () => {
      const current = event();
      if (!current) return;
      current.sessions.push(blankSession());
      render(mount);
    });
    mount.querySelector('#rr-remove-event').addEventListener('click', () => {
      const current = season();
      if (!current) return;
      current.events.splice(eventIndex, 1);
      eventIndex = 0;
      render(mount);
    });
    mount.querySelector('#rr-save').addEventListener('click', () => save(mount));
  }

  function init() {
    const section = document.getElementById('race-section');
    if (!section || !db()) return;
    let mount = document.getElementById('race-results-admin');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'race-results-admin';
      section.insertBefore(mount, section.firstChild);
      build(mount);
    }
    loadDriver(mount);
  }

  window.RRRaceResultsAdmin = { reload: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
