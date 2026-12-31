/**
 * Admin editor for jon.html and jonny.html.
 * Writes config/site.driverPages. The public pages (and both apps) read that doc.
 */
(function () {
  'use strict';

  const FIELDS = [
    ['name', 'Name', false],
    ['tagline', 'Tagline', false],
    ['number', 'Racing number', false],
    ['stat1Label', 'Stat 1 label', false],
    ['stat1Note', 'Stat 1 caption', false],
    ['stat2', 'Stat 2 value', false],
    ['stat2Label', 'Stat 2 label', false],
    ['stat2Note', 'Stat 2 caption', false],
    ['stat3', 'Stat 3 value', false],
    ['stat3Label', 'Stat 3 label', false],
    ['stat3Note', 'Stat 3 caption', false],
    ['role', 'Photo title', false],
    ['roleSub', 'Photo subtitle', false],
    ['chip1', 'Badge 1', false],
    ['chip2', 'Badge 2', false],
    ['story', 'Story. Separate paragraphs with a blank line.', true],
    ['timeline', 'Timeline. One line each: year | title | detail', true]
  ];

  function db() {
    if (!window.firebase || !window.firebase.firestore) return null;
    return window.firebase.firestore();
  }

  function inputValue(id) {
    const el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  function setInput(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value == null ? '' : String(value);
  }

  function makeField(prefix, spec) {
    const wrap = document.createElement('label');
    wrap.className = 'block text-sm text-slate-300';
    const title = document.createElement('span');
    title.className = 'block mb-1 font-medium';
    title.textContent = spec[1];
    const control = document.createElement(spec[2] ? 'textarea' : 'input');
    control.id = prefix + spec[0];
    control.className = 'modern-input w-full p-3 text-white';
    if (spec[2]) control.rows = 4;
    else control.type = 'text';
    wrap.appendChild(title);
    wrap.appendChild(control);
    return wrap;
  }

  function driverColumn(key, heading) {
    const col = document.createElement('div');
    col.className = 'space-y-3';
    const title = document.createElement('h4');
    title.className = 'text-lg font-semibold text-white border-b border-slate-600 pb-2';
    title.textContent = heading;
    col.appendChild(title);
    FIELDS.forEach((spec) => col.appendChild(makeField('dp-' + key + '-', spec)));
    return col;
  }

  function readDriver(key) {
    const out = {};
    FIELDS.forEach((spec) => {
      out[spec[0]] = inputValue('dp-' + key + '-' + spec[0]);
    });
    return out;
  }

  function fillDriver(key, data) {
    const src = data || {};
    FIELDS.forEach((spec) => setInput('dp-' + key + '-' + spec[0], src[spec[0]] || ''));
  }

  function status(message, ok) {
    const el = document.getElementById('dp-status');
    if (!el) return;
    el.textContent = message;
    el.className = ok ? 'text-sm text-green-400' : 'text-sm text-red-400';
  }

  let loadTries = 0;

  function seasonFrom(data) {
    const pages = data.driverPages || {};
    const content = data.content || {};
    return pages.season || content.season || '';
  }

  function applyLoaded(data) {
    const pages = data.driverPages || {};
    setInput('dp-season', seasonFrom(data));
    fillDriver('jon', pages.jon);
    fillDriver('jonny', pages.jonny);
    status('Loaded. Blank fields keep the text already on the page.', true);
  }

  function retryLoad() {
    loadTries += 1;
    if (loadTries < 20) setTimeout(loadPages, 400);
  }

  async function loadPages() {
    const store = db();
    if (!store) {
      retryLoad();
      return;
    }
    try {
      const snap = await store.doc('config/site').get();
      const data = snap.exists ? snap.data() || {} : {};
      applyLoaded(data);
    } catch (err) {
      console.error('[driver-pages] load failed', err);
      status('Could not load driver pages.', false);
    }
  }

  async function savePages() {
    const store = db();
    if (!store) {
      status('Firebase is not ready yet.', false);
      return;
    }
    const season = inputValue('dp-season');
    const payload = {
      season: season,
      jon: readDriver('jon'),
      jonny: readDriver('jonny')
    };
    try {
      await store.doc('config/site').set({ driverPages: payload }, { merge: true });
      const seasonInput = document.getElementById('racing-season');
      if (seasonInput) seasonInput.value = season;
      status('Saved. The website and both apps use this on the next visit.', true);
      if (typeof window.showToast === 'function') window.showToast('Driver pages saved');
    } catch (err) {
      console.error('[driver-pages] save failed', err);
      status('Save failed. Team-member or admin access is required.', false);
      if (typeof window.showToast === 'function') window.showToast('Failed to save driver pages', 'error');
    }
  }

  function buildEditor(mount) {
    const intro = document.createElement('p');
    intro.className = 'text-slate-400 text-sm mb-4';
    intro.textContent = 'Edit Jon (jon.html) and Jonny (jonny.html) here. Leave a box blank to keep what is already on the page. Leave the season blank to use the current calendar year, including after New Year. Both phone apps load these same pages.';
    const seasonLabel = document.createElement('label');
    seasonLabel.className = 'block text-sm text-slate-300 mb-4 max-w-xl';
    const seasonTitle = document.createElement('span');
    seasonTitle.className = 'block mb-1 font-medium';
    seasonTitle.textContent = 'Active racing season';
    const seasonInput = document.createElement('input');
    seasonInput.id = 'dp-season';
    seasonInput.type = 'text';
    seasonInput.className = 'modern-input w-full p-3 text-white';
    seasonInput.placeholder = '2026, or a full label. Blank uses this year.';
    seasonLabel.appendChild(seasonTitle);
    seasonLabel.appendChild(seasonInput);
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-1 lg:grid-cols-2 gap-8';
    grid.appendChild(driverColumn('jon', 'Jon Kirsch — jon.html'));
    grid.appendChild(driverColumn('jonny', 'Jonny Kirsch — jonny.html'));
    const row = document.createElement('div');
    row.className = 'mt-6 flex items-center gap-4';
    const button = document.createElement('button');
    button.type = 'button';
    button.id = 'dp-save-btn';
    button.className = 'success-btn px-6 py-3 rounded-lg font-semibold';
    button.textContent = 'Publish driver pages';
    const note = document.createElement('span');
    note.id = 'dp-status';
    note.className = 'text-sm text-slate-400';
    row.appendChild(button);
    row.appendChild(note);
    mount.appendChild(intro);
    mount.appendChild(seasonLabel);
    mount.appendChild(grid);
    mount.appendChild(row);
    button.addEventListener('click', savePages);
  }

  function init() {
    const mount = document.getElementById('driver-page-editor');
    if (!mount || mount.dataset.ready === '1') return;
    mount.dataset.ready = '1';
    const heading = document.createElement('h3');
    heading.className = 'text-xl font-bold text-white mb-2';
    heading.textContent = 'Driver pages';
    mount.appendChild(heading);
    buildEditor(mount);
    loadPages();
  }

  window.RRDriverPages = { reload: loadPages };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
