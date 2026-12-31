/** Track guides: maps, fan tips, and finishes from the official results files. */
import {
  loadResults,
  headlineSession,
  eventBestLap,
  formatTime,
  formatDate,
  ordinal,
} from './race-results-data.js?v=20261231d';
import { readLiveDoc, watchLiveDoc } from './live-content.js?v=20261231d';
import { watchResults } from './race-results-data.js?v=20261231d';

const DASH = '—';
const DRIVERS = [
  { id: 'jon', label: 'Jon #8', page: 'jon-results.html' },
  { id: 'jonny', label: 'Jonny #88', page: 'jonny-results.html' },
];

function el(tag, className, content) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (content != null) node.textContent = String(content);
  return node;
}

function add(parent, ...children) {
  children.filter(Boolean).forEach((child) => parent.appendChild(child));
  return parent;
}

function namesOf(track) {
  const aliases = Array.isArray(track.aliases) ? track.aliases : [];
  return [track.name].concat(aliases).map((name) => String(name || '').trim().toLowerCase()).filter(Boolean);
}

function eventsAt(results, names) {
  const seasons = results && Array.isArray(results.seasons) ? results.seasons : [];
  return seasons.flatMap((season) => (season.events || []).map((event) => ({ ...event, year: season.year })))
    .filter((event) => names.includes(String(event.track || '').trim().toLowerCase()))
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

function featureFinish(event) {
  const session = headlineSession(event);
  return session && session.kind === 'feature' && session.position ? session : null;
}

function featureEvents(events) {
  return events.filter((event) => featureFinish(event));
}

function summarize(events) {
  const positions = featureEvents(events).map((event) => featureFinish(event).position);
  const laps = events.map((event) => eventBestLap(event)).filter((time) => time != null);
  const total = positions.reduce((sum, pos) => sum + pos, 0);
  return {
    races: events.length,
    best: positions.length ? Math.min(...positions) : null,
    average: positions.length ? total / positions.length : null,
    fastest: laps.length ? Math.min(...laps) : null,
  };
}

function cleanTracks(data) {
  const list = Array.isArray(data) ? data : (data && Array.isArray(data.tracks) ? data.tracks : null);
  if (!list) throw new Error('Track list is not an array');
  return list.filter((track) => track && track.id && track.name);
}

async function fetchTracks() {
  const live = await readLiveDoc('track_guides');
  if (live && Array.isArray(live.tracks) && live.tracks.length) return { page: live, tracks: cleanTracks(live) };
  const res = await fetch('data/tracks.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('Track list request failed with status ' + res.status);
  return { page: null, tracks: cleanTracks(await res.json()) };
}

function applyPageCopy(page) {
  if (!page) return;
  const eyebrow = document.querySelector('#trk .trk-eyebrow');
  const title = document.querySelector('#trk h1');
  const lede = document.querySelector('#trk .trk-lede');
  if (page.eyebrow && eyebrow) eyebrow.textContent = page.eyebrow;
  if (page.title && title) title.textContent = page.title;
  if (page.lede && lede) lede.textContent = page.lede;
}

function stat(label, value) {
  const item = el('div', 'trk-stat');
  add(item, el('dt', null, label), el('dd', null, value));
  return item;
}

function driverBlock(driver, events) {
  const summary = summarize(events);
  const block = el('section', 'trk-driver');
  const head = el('div', 'trk-driver__head');
  add(head, el('h3', null, driver.label), el('a', 'trk-link', 'Full results'));
  head.querySelector('a').href = driver.page;
  const stats = el('dl', 'trk-stats');
  add(
    stats,
    stat('Races', summary.races || DASH),
    stat('Best', summary.best ? ordinal(summary.best) : DASH),
    stat('Avg finish', summary.average ? summary.average.toFixed(1) : DASH),
    stat('Fastest lap', formatTime(summary.fastest)),
  );
  add(block, head, stats);
  if (!events.length) block.appendChild(el('p', 'trk-empty', 'No recorded finishes at this track yet.'));
  else block.appendChild(weekendList(events.slice(0, 3), driver.page));
  return block;
}

function weekendList(events, page) {
  const list = el('ul', 'trk-weekends');
  events.forEach((event) => {
    const session = featureFinish(event);
    const item = el('li');
    const link = el('a', null, event.name || 'Race weekend');
    link.href = page + '?season=' + encodeURIComponent(event.year);
    const finish = session ? ordinal(session.position) : DASH;
    add(item, el('span', 'trk-weekends__date', formatDate(event.date)), link, el('span', 'trk-weekends__pos', finish));
    list.appendChild(item);
  });
  return list;
}

function mapBlock(track) {
  const query = encodeURIComponent(track.mapQuery || (track.name + ' ' + track.city + ' ' + track.state));
  const wrap = el('div', 'trk-map');
  const frame = document.createElement('iframe');
  frame.src = 'https://www.google.com/maps?q=' + query + '&output=embed';
  frame.title = 'Map of ' + track.name;
  frame.loading = 'lazy';
  frame.referrerPolicy = 'no-referrer-when-downgrade';
  const link = el('a', 'trk-link', 'Open in Maps');
  link.href = 'https://www.google.com/maps/search/?api=1&query=' + query;
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  add(wrap, frame, link);
  return wrap;
}

function trackCard(track, resultsByDriver) {
  const names = namesOf(track);
  const card = el('article', 'trk-card');
  card.id = track.id;
  const head = el('header', 'trk-card__head');
  const title = el('div');
  add(title, el('h2', null, track.name), el('p', 'trk-muted', [track.city, track.state].filter(Boolean).join(', ')));
  const dates = new Set();
  DRIVERS.forEach((driver) => {
    featureEvents(eventsAt(resultsByDriver[driver.id], names)).forEach((event) => dates.add(event.date));
  });
  const races = dates.size;
  add(head, title, el('span', 'trk-count', races + (races === 1 ? ' recorded race' : ' recorded races')));
  const body = el('div', 'trk-card__body');
  const side = el('div', 'trk-card__side');
  const tips = el('div', 'trk-tips');
  add(tips, el('h3', null, 'Fan tips'), el('p', null, track.tips || ''));
  add(side, mapBlock(track), tips);
  const perf = el('div', 'trk-perf');
  DRIVERS.forEach((driver) => perf.appendChild(driverBlock(driver, featureEvents(eventsAt(resultsByDriver[driver.id], names)))));
  add(body, side, perf);
  add(card, head, body);
  return card;
}

function jumpList(tracks) {
  const nav = el('nav', 'trk-jump');
  nav.setAttribute('aria-label', 'Tracks');
  tracks.forEach((track) => {
    const link = el('a', null, track.name);
    link.href = '#' + track.id;
    nav.appendChild(link);
  });
  return nav;
}

function showError(root, message) {
  root.replaceChildren(el('p', 'trk-error', message));
}

async function start() {
  const root = document.getElementById('track-guides');
  if (!root) return;
  try {
    const [guide, jon, jonny] = await Promise.all([fetchTracks(), loadResults('jon'), loadResults('jonny')]);
    const paint = (tracks, resultsByDriver, page) => {
      applyPageCopy(page);
      const list = el('div', 'trk-list');
      tracks.forEach((track) => list.appendChild(trackCard(track, resultsByDriver)));
      root.replaceChildren(jumpList(tracks), list);
      const target = document.getElementById(location.hash.slice(1));
      if (target) target.scrollIntoView();
    };
    paint(guide.tracks, { jon, jonny }, guide.page);
    root.removeAttribute('aria-busy');
    const refresh = async () => {
      const [nextGuide, nextJon, nextJonny] = await Promise.all([fetchTracks(), loadResults('jon'), loadResults('jonny')]);
      paint(nextGuide.tracks, { jon: nextJon, jonny: nextJonny }, nextGuide.page);
    };
    watchLiveDoc('track_guides', () => { refresh().catch((err) => console.error('Track guides refresh failed', err)); });
    watchResults('jon', () => { refresh().catch((err) => console.error('Track guides refresh failed', err)); });
    watchResults('jonny', () => { refresh().catch((err) => console.error('Track guides refresh failed', err)); });
  } catch (err) {
    console.error('Track guides failed', err);
    showError(root, 'Track guides could not be loaded. Refresh the page and try again.');
    root.removeAttribute('aria-busy');
  }
}

start();
