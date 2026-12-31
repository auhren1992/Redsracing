/**
 * Admin editor for tracks.html.
 * Saves config/track_guides. The public page reads that doc and updates live.
 */
(function () {
  'use strict';

  let tracks = [];

  function db() {
    return window.firebase && window.firebase.firestore ? window.firebase.firestore() : null;
  }

  function field(label, value, onInput, wide) {
    const wrap = document.createElement('label');
    wrap.className = 'block text-sm text-slate-300';
    wrap.textContent = label;
    const input = document.createElement(wide ? 'textarea' : 'input');
    input.className = 'modern-input w-full p-2 mt-1 text-white';
    input.value = value == null ? '' : String(value);
    if (wide) input.rows = 3;
    input.addEventListener('input', () => onInput(input.value));
    wrap.appendChild(input);
    return wrap;
  }

  function blankTrack() {
    return { id: 'track-' + Date.now(), name: '', city: '', state: '', mapQuery: '', aliases: [], tips: '' };
  }

  function render(mount) {
    const list = mount.querySelector('#tg-list');
    list.replaceChildren();
    tracks.forEach((track, index) => {
      const card = document.createElement('div');
      card.className = 'admin-card rounded-xl p-4 space-y-3';
      const grid = document.createElement('div');
      grid.className = 'grid grid-cols-1 md:grid-cols-2 gap-3';
      grid.appendChild(field('Track name', track.name, (v) => { track.name = v; }));
      grid.appendChild(field('City', track.city, (v) => { track.city = v; }));
      grid.appendChild(field('State', track.state, (v) => { track.state = v; }));
      grid.appendChild(field('Map search', track.mapQuery, (v) => { track.mapQuery = v; }));
      grid.appendChild(field('Also listed as, separated by commas', (track.aliases || []).join(', '), (v) => {
        track.aliases = v.split(',').map((item) => item.trim()).filter(Boolean);
      }));
      card.appendChild(grid);
      card.appendChild(field('Fan tips', track.tips, (v) => { track.tips = v; }, true));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'text-sm text-red-300';
      remove.textContent = 'Remove track';
      remove.addEventListener('click', () => {
        tracks.splice(index, 1);
        render(mount);
      });
      card.appendChild(remove);
      list.appendChild(card);
    });
  }

  function pageValue(id) {
    const el = document.getElementById(id);
    return el ? String(el.value || '').trim() : '';
  }

  function setPage(id, value) {
    const el = document.getElementById(id);
    if (el) el.value = value || '';
  }

  function publishedTracks(snap) {
    if (!snap.exists) return null;
    const live = snap.data();
    if (!live || !Array.isArray(live.tracks) || !live.tracks.length) return null;
    return live;
  }

  async function fileTracks() {
    const res = await fetch('data/tracks.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Could not load the current track list');
    return res.json();
  }

  function fillPage(live) {
    setPage('tg-eyebrow', live && live.eyebrow ? live.eyebrow : 'Race night');
    setPage('tg-title', live && live.title ? live.title : 'Track Guides');
    setPage('tg-lede', live && live.lede ? live.lede : 'Maps, fan tips, and the finishes Jon and Jonny have recorded at each track.');
  }

  async function load(mount) {
    const status = document.getElementById('tg-status');
    try {
      const live = publishedTracks(await db().doc('config/track_guides').get());
      tracks = live ? live.tracks : await fileTracks();
      fillPage(live);
      render(mount);
      if (status) status.textContent = live ? 'Showing the published track guides.' : 'Showing the current track guides. Save to publish edits.';
    } catch (err) {
      console.error('[track-guides-admin] load failed', err);
      if (status) status.textContent = 'Track guides could not be loaded.';
    }
  }

  async function save() {
    const status = document.getElementById('tg-status');
    const ready = tracks.filter((track) => track && String(track.name || '').trim());
    if (!ready.length) {
      if (status) status.textContent = 'Add at least one track before saving.';
      return;
    }
    ready.forEach((track) => {
      if (!track.id) track.id = String(track.name).toLowerCase().replace(/[^a-z0-9]+/g, '-');
      if (!track.mapQuery) track.mapQuery = [track.name, track.city, track.state].filter(Boolean).join(' ');
      if (!Array.isArray(track.aliases) || !track.aliases.length) track.aliases = [track.name];
    });
    try {
      await db().doc('config/track_guides').set({
        eyebrow: pageValue('tg-eyebrow'),
        title: pageValue('tg-title'),
        lede: pageValue('tg-lede'),
        tracks: ready,
        updatedAt: new Date().toISOString(),
      });
      tracks = ready;
      if (status) status.textContent = 'Saved. The track guides page updates on its own.';
    } catch (err) {
      console.error('[track-guides-admin] save failed', err);
      if (status) status.textContent = 'Save failed. Check that you are signed in as an admin.';
    }
  }

  function build(section) {
    section.innerHTML = '<div class="admin-card rounded-xl p-6 space-y-4">'
      + '<h2 class="text-2xl font-bold text-white">Track guides</h2>'
      + '<p class="text-slate-400 text-sm">Edit the page text, maps, and fan tips. Saving updates tracks.html without a code change.</p>'
      + '<label class="block text-sm text-slate-300">Eyebrow<input id="tg-eyebrow" class="modern-input w-full p-2 mt-1 text-white"></label>'
      + '<label class="block text-sm text-slate-300">Title<input id="tg-title" class="modern-input w-full p-2 mt-1 text-white"></label>'
      + '<label class="block text-sm text-slate-300">Intro<textarea id="tg-lede" rows="2" class="modern-input w-full p-2 mt-1 text-white"></textarea></label>'
      + '<div id="tg-list" class="space-y-4"></div>'
      + '<div class="flex flex-wrap gap-3">'
      + '<button type="button" id="tg-add" class="modern-btn text-white px-4 py-2 rounded-lg">Add track</button>'
      + '<button type="button" id="tg-save" class="success-btn px-4 py-2 rounded-lg font-semibold">Save track guides</button>'
      + '<span id="tg-status" class="text-sm text-slate-400"></span>'
      + '</div></div>';
    section.querySelector('#tg-add').addEventListener('click', () => {
      tracks.push(blankTrack());
      render(section);
    });
    section.querySelector('#tg-save').addEventListener('click', save);
  }

  function init() {
    const section = document.getElementById('tracks-admin-section');
    if (!section || section.dataset.ready === '1' || !db()) return;
    section.dataset.ready = '1';
    build(section);
    load(section);
  }

  window.RRTrackGuidesAdmin = { reload: init };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
