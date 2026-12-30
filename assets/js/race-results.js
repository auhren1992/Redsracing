/**
 * Shared race results view for jon-results.html and jonny-results.html,
 * plus the compact "latest result" panel on jon.html.
 */
import {
  loadResults,
  summarizeSeason,
  headlineSession,
  sessionsOf,
  eventBestLap,
  formatTime,
  formatSpeed,
  formatDate,
  ordinal,
} from './race-results-data.js?v=20261230';

const DASH = '—';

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

function button(className, label) {
  const node = el('button', className, label);
  node.type = 'button';
  return node;
}

function tier(position) {
  if (!position) return 'none';
  if (position <= 3) return 'p' + position;
  return position <= 5 ? 'top5' : 'field';
}

function placeText(session) {
  return session.position ? 'P' + session.position : session.status || DASH;
}

function placeChip(session) {
  return el('span', 'res-chip res-tier-' + tier(session.position), placeText(session));
}

function placeBlock(session) {
  const block = el('div', 'res-place res-tier-' + tier(session.position));
  const value = el('span', 'res-place__value');
  if (session.position) {
    add(value, el('small', '', 'P'), document.createTextNode(String(session.position)));
  } else {
    value.classList.add('res-place__value--text');
    value.textContent = session.status || DASH;
  }
  const caption = session.kind === 'feature' ? 'Finish' : session.type;
  return add(block, value, el('span', 'res-place__label', caption));
}

function metric(label, value) {
  return add(el('div', 'res-metric'), el('span', 'res-metric__label', label), el('span', 'res-metric__value', value));
}

function placeMetric(label, sessions) {
  const out = el('span', 'res-metric__value res-metric__value--chips');
  if (!sessions.length) out.textContent = DASH;
  sessions.forEach((session) => out.appendChild(placeChip(session)));
  return add(el('div', 'res-metric'), el('span', 'res-metric__label', label), out);
}

/* ---------- Season summary ---------- */

function stat(label, value, note) {
  return add(
    el('div', 'res-stat'),
    el('dt', 'res-stat__label', label),
    el('dd', 'res-stat__value', value),
    note ? el('dd', 'res-stat__note', note) : null,
  );
}

function plural(count, one, many) {
  return count + ' ' + (count === 1 ? one : many);
}

function championshipStat(champ) {
  if (!champ) return null;
  if (!champ.position) return stat('Points', champ.points, 'Championship');
  return stat('Championship', ordinal(champ.position), champ.points ? champ.points + ' points' : '');
}

function renderSummary(season) {
  const sum = summarizeSeason(season);
  const grid = el('dl', 'res-summary');
  return add(
    grid,
    championshipStat(season.championship),
    stat('Events', sum.events),
    stat('Feature wins', sum.wins, plural(sum.heatWins, 'heat win', 'heat wins')),
    stat('Podiums', sum.podiums, plural(sum.top5, 'top-5 finish', 'top-5 finishes')),
    stat('Best finish', sum.best ? ordinal(sum.best) : DASH),
    stat('Avg. finish', sum.average ? sum.average.toFixed(1) : DASH),
    stat('Fastest lap', formatTime(sum.fastest.time), sum.fastest.track),
  );
}

/* ---------- Tables ---------- */

function table(className, columns, rows) {
  const head = el('tr');
  columns.forEach((col) => {
    const th = el('th', col.cls, col.label);
    th.scope = 'col';
    head.appendChild(th);
  });
  const body = el('tbody');
  rows.forEach((row) => {
    const tr = el('tr', row.cls);
    columns.forEach((col) => {
      const td = el('td', col.cls);
      td.dataset.label = col.label;
      const content = col.cell(row.item);
      if (content === DASH) td.classList.add('is-empty');
      td.append(content);
      tr.appendChild(td);
    });
    body.appendChild(tr);
  });
  return add(el('table', className), add(el('thead'), head), body);
}

function optional(sessions, key, col) {
  return sessions.some((s) => s[key] != null) ? [col] : [];
}

function sessionName(session) {
  const wrap = el('span', 'res-session');
  return add(wrap, el('span', 'res-session__name', session.type), session.note ? el('span', 'res-session__note', session.note) : null);
}

function sessionColumns(sessions) {
  return [
    { label: 'Place', cls: 'res-c-place', cell: placeChip },
    { label: 'Session', cls: 'res-c-name', cell: sessionName },
    ...optional(sessions, 'start', { label: 'Start', cls: 'res-num', cell: (s) => (s.start ? 'P' + s.start : DASH) }),
    { label: 'Best lap', cls: 'res-num res-strong', cell: (s) => formatTime(s.bestLap) },
    ...optional(sessions, 'speed', { label: 'MPH', cls: 'res-num', cell: (s) => formatSpeed(s.speed) }),
    ...optional(sessions, 'laps', { label: 'Laps', cls: 'res-num', cell: (s) => (s.laps ? String(s.laps) : DASH) }),
    ...optional(sessions, 'totalTime', { label: 'Race time', cls: 'res-num', cell: (s) => formatTime(s.totalTime) }),
  ];
}

function gapCell(lap, best, spread) {
  if (lap.time === best) return el('span', 'res-fastest', 'Fastest');
  const gap = lap.time - best;
  const bar = el('span', 'res-gap__bar');
  bar.style.width = Math.max(4, Math.min(100, (gap / spread) * 100)) + '%';
  return add(el('span', 'res-gap'), el('span', 'res-gap__value', '+' + gap.toFixed(3)), add(el('span', 'res-gap__track'), bar));
}

function lapTable(session) {
  const laps = session.lapTimes;
  const times = laps.map((lap) => lap.time);
  const best = Math.min(...times);
  const spread = Math.max(Math.max(...times) - best, 0.001);
  const columns = [
    { label: 'Lap', cls: 'res-c-lap', cell: (lap) => String(lap.lap) },
    ...optional(laps, 'position', { label: 'Pos', cls: 'res-num', cell: (lap) => (lap.position ? 'P' + lap.position : DASH) }),
    { label: 'Lap time', cls: 'res-num res-strong', cell: (lap) => formatTime(lap.time) },
    { label: 'Gap to best', cls: 'res-c-gap', cell: (lap) => gapCell(lap, best, spread) },
    ...optional(laps, 'speed', { label: 'MPH', cls: 'res-num res-hide-sm', cell: (lap) => formatSpeed(lap.speed) }),
  ];
  return table('res-table res-table--laps', columns, laps.map((lap) => ({ item: lap, cls: lap.time === best ? 'is-best' : '' })));
}

function lapSection(sessions) {
  const timed = sessions.filter((s) => s.lapTimes.length > 1);
  if (!timed.length) return null;
  const wrap = el('div', 'res-laps');
  const picker = el('div', 'res-seg res-seg--sm');
  const slot = el('div', 'res-laps__body');
  const select = (session, btn) => {
    Array.from(picker.children).forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    slot.replaceChildren(lapTable(session));
  };
  timed.forEach((session) => {
    const btn = button('res-seg__btn', session.type);
    btn.addEventListener('click', () => select(session, btn));
    picker.appendChild(btn);
  });
  select(timed[timed.length - 1], picker.lastElementChild);
  return add(wrap, add(el('div', 'res-laps__head'), el('h4', 'res-subhead', 'Lap times'), picker), slot);
}

/* ---------- Event card ---------- */

function eventTitle(event, tag) {
  const where = [event.track === event.name ? '' : event.track, event.location].filter(Boolean).join(' · ');
  return add(
    el('div', 'res-event__title'),
    el('span', 'res-event__date', formatDate(event.date)),
    el(tag || 'h3', 'res-event__name', event.name),
    where ? el('span', 'res-event__where', where) : null,
  );
}

function eventMetrics(event, main) {
  return add(
    el('div', 'res-metrics'),
    placeMetric('Qualifying', sessionsOf(event, 'qualifying')),
    placeMetric('Heat', sessionsOf(event, 'heat')),
    metric('Best lap', formatTime(eventBestLap(event))),
    metric('Race time', formatTime(main.totalTime)),
  );
}

function setOpen(card, toggle, panel, open) {
  card.classList.toggle('is-open', open);
  toggle.setAttribute('aria-expanded', String(open));
  panel.hidden = !open;
}

function renderEvent(event, index, open) {
  const main = headlineSession(event);
  const card = el('article', 'res-event');
  const panel = el('div', 'res-event__detail');
  panel.id = 'res-detail-' + index;

  const toggle = button('res-toggle', '');
  toggle.setAttribute('aria-controls', panel.id);
  toggle.setAttribute('aria-label', 'Session details for ' + event.name);
  toggle.appendChild(el('span', 'res-toggle__icon'));

  const head = add(el('div', 'res-event__head'), placeBlock(main), eventTitle(event), eventMetrics(event, main), toggle);
  head.addEventListener('click', () => setOpen(card, toggle, panel, panel.hidden));

  const rows = event.sessions.map((s) => ({ item: s, cls: s === main ? 'is-main' : '' }));
  add(panel, table('res-table res-table--sessions', sessionColumns(event.sessions), rows), lapSection(event.sessions));
  setOpen(card, toggle, panel, open);
  return add(card, head, panel);
}

/* ---------- Page ---------- */

function message(title, body, action) {
  return add(el('div', 'res-message'), el('h2', 'res-message__title', title), el('p', 'res-message__body', body), action);
}

function sourceLine(data) {
  if (!data.source) return null;
  const line = el('p', 'res-source', 'Timing from ');
  const link = el('a', '', data.source);
  link.href = 'https://speedhive.mylaps.com';
  link.target = '_blank';
  link.rel = 'noopener';
  line.appendChild(link);
  if (data.lastUpdated) line.append(' · Updated ' + formatDate(data.lastUpdated));
  line.append(' · Lap times in seconds');
  return line;
}

function renderSeason(season, data) {
  if (!season.events.length) {
    return message(season.year + ' results are coming soon', 'Finishes, lap times and race times will appear here once they are posted.');
  }
  const events = el('div', 'res-events');
  season.events.forEach((event, i) => events.appendChild(renderEvent(event, i, i === 0)));
  const head = add(
    el('div', 'res-listhead'),
    el('h2', 'drv-h2', season.year + ' race weekends'),
    el('p', 'drv-muted', 'Newest first. Select a race for session details.'),
  );
  return add(el('div'), renderSummary(season), head, events, sourceLine(data));
}

function pickSeason(seasons) {
  const wanted = new URLSearchParams(window.location.search).get('season');
  return seasons.find((s) => s.year === wanted) || seasons.find((s) => s.events.length) || seasons[0];
}

function renderPage(root, data) {
  if (!data.seasons.length) {
    root.replaceChildren(message('Results are coming soon', 'Finishes, lap times and race times will appear here once they are posted.'));
    return;
  }
  const bar = el('div', 'res-toolbar');
  const picker = el('div', 'res-seg');
  picker.setAttribute('role', 'group');
  picker.setAttribute('aria-label', 'Season');
  const slot = el('div');

  const show = (season) => {
    Array.from(picker.children).forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.season === season.year)));
    slot.replaceChildren(renderSeason(season, data));
  };
  data.seasons.forEach((season) => {
    const btn = button('res-seg__btn', season.year);
    btn.dataset.season = season.year;
    btn.addEventListener('click', () => {
      show(season);
      const url = new URL(window.location.href);
      url.searchParams.set('season', season.year);
      window.history.replaceState(null, '', url);
    });
    picker.appendChild(btn);
  });

  add(bar, add(el('div', 'res-toolbar__group'), el('span', 'res-toolbar__label', 'Season'), picker), el('span', 'drv-muted', data.series));
  show(pickSeason(data.seasons));
  root.replaceChildren(bar, slot);
}

/* ---------- Latest result teaser ---------- */

function renderTeaser(root, data) {
  const season = data.seasons.find((s) => s.events.length);
  if (!season) return;
  const event = season.events[0];
  const main = headlineSession(event);
  const sum = summarizeSeason(season);
  const latest = add(el('div', 'res-event res-event--teaser'), add(el('div', 'res-event__head'), placeBlock(main), eventTitle(event), eventMetrics(event, main)));
  const facts = add(
    el('dl', 'res-summary res-summary--compact'),
    stat(season.year + ' events', sum.events),
    stat('Podiums', sum.podiums),
    stat('Best finish', sum.best ? ordinal(sum.best) : DASH),
    stat('Fastest lap', formatTime(sum.fastest.time)),
  );
  root.replaceChildren(latest, facts);
}

async function mount(root, render, onError) {
  try {
    render(root, await loadResults(root.dataset.driver));
  } catch (err) {
    console.error('[race-results] could not load results for ' + root.dataset.driver, err);
    onError(err);
  } finally {
    root.removeAttribute('aria-busy');
  }
}

function startPage(root) {
  root.setAttribute('aria-busy', 'true');
  root.replaceChildren(el('p', 'res-loading', 'Loading race results…'));
  mount(root, renderPage, () => {
    const retry = button('drv-btn drv-btn--ghost', 'Try again');
    retry.addEventListener('click', () => startPage(root));
    root.replaceChildren(message('Results could not be loaded', 'Check your connection and try again.', retry));
  });
}

const page = document.getElementById('race-results-page');
if (page) startPage(page);
const teaser = document.getElementById('race-results-teaser');
if (teaser) mount(teaser, renderTeaser, () => teaser.replaceChildren());
