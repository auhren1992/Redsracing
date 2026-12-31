/**
 * Data layer for the driver race results pages.
 * One file per driver in /data/results/<driver>.json. Season totals are
 * calculated from the listed events so they always match the table.
 */

const FETCH_TIMEOUT_MS = 10000;
const DASH = '—';

function text(value) {
  return value == null ? '' : String(value).trim();
}

function list(value) {
  return Array.isArray(value) ? value.filter((item) => item && typeof item === 'object') : [];
}

function positive(value) {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Accepts 17.391, "17.391", "17.391s" or "1:02.500" and returns seconds. */
export function parseTime(value) {
  const raw = text(value).replace(/s$/i, '');
  if (!raw) return null;
  const parts = raw.split(':');
  if (parts.length === 1) return positive(raw);
  const [minutes, seconds] = parts.slice(-2).map(Number);
  return positive(minutes * 60 + seconds);
}

export function formatTime(value) {
  const total = parseTime(value);
  if (total == null) return DASH;
  const millis = Math.round(total * 1000);
  const minutes = Math.floor(millis / 60000);
  const seconds = ((millis % 60000) / 1000).toFixed(3);
  return minutes ? minutes + ':' + seconds.padStart(6, '0') : seconds;
}

/** Gap to the leader: seconds as a number, or text such as "2 laps". */
export function formatGap(gap) {
  if (gap == null) return DASH;
  return typeof gap === 'number' ? '+' + formatTime(gap) : '+' + gap;
}

function parseGap(value) {
  const raw = text(value);
  if (/lap/i.test(raw)) return raw;
  return parseTime(raw);
}

export function formatSpeed(value) {
  return value == null ? DASH : value.toFixed(1);
}

export function formatDate(iso, opts) {
  const date = new Date(text(iso) + 'T12:00:00');
  if (Number.isNaN(date.getTime())) return text(iso);
  return date.toLocaleDateString('en-US', opts || { month: 'short', day: 'numeric', year: 'numeric' });
}

export function ordinal(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return n + 'th';
  return n + ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th');
}

const KINDS = [
  ['qualifying', /qual|time trial/i],
  ['practice', /practice|warm/i],
  ['heat', /heat/i],
  ['feature', /feature|main|final/i],
];

function kindOf(type) {
  const hit = KINDS.find(([, pattern]) => pattern.test(type));
  return hit ? hit[0] : 'other';
}

function normalizeLap(lap, index) {
  return {
    lap: positive(lap.lap) || index + 1,
    position: positive(lap.position),
    time: parseTime(lap.time),
    speed: positive(lap.speed),
  };
}

function fastest(values) {
  const known = values.filter((v) => v != null);
  return known.length ? Math.min(...known) : null;
}

function normalizeSession(raw) {
  const type = text(raw.type) || 'Session';
  const lapTimes = list(raw.lapTimes).map(normalizeLap).filter((lap) => lap.time != null);
  const status = text(raw.status).toUpperCase();
  const position = positive(raw.position);
  return {
    type,
    kind: kindOf(type),
    position: position || positive(raw.status),
    status: positive(status) ? '' : status,
    field: positive(raw.field),
    gap: parseGap(raw.gap),
    bestLapNumber: positive(raw.bestLapNumber),
    start: positive(raw.start),
    bestLap: parseTime(raw.bestLap) || fastest(lapTimes.map((lap) => lap.time)),
    speed: positive(raw.speed),
    totalTime: parseTime(raw.totalTime),
    laps: positive(raw.laps),
    note: text(raw.note),
    lapTimes,
  };
}

function hasResult(session) {
  return Boolean(session.position || session.status || session.bestLap || session.totalTime);
}

function normalizeEvent(raw, index) {
  const date = text(raw.date);
  const track = text(raw.track);
  const sessions = list(raw.sessions).map(normalizeSession).filter(hasResult);
  return {
    id: text(raw.id) || date + '-' + index,
    date,
    name: text(raw.name) || track || 'Race event',
    track,
    location: text(raw.location),
    note: text(raw.note),
    sessions,
  };
}

function normalizeChampionship(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const position = positive(raw.position);
  const points = positive(raw.points);
  return position || points ? { position, points } : null;
}

function normalizeSeason(raw) {
  const events = list(raw.events).map(normalizeEvent).filter((event) => event.sessions.length);
  events.sort((a, b) => b.date.localeCompare(a.date));
  return { year: text(raw.year), championship: normalizeChampionship(raw.championship), events };
}

export function normalizeResults(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const seasons = list(data.seasons).map(normalizeSeason).filter((season) => season.year);
  seasons.sort((a, b) => b.year.localeCompare(a.year));
  return {
    series: text(data.series),
    source: text(data.source),
    lastUpdated: text(data.lastUpdated),
    pageTitle: text(data.pageTitle),
    pageLede: text(data.pageLede),
    seasons,
  };
}

async function loadResultsFile(driver) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch('/data/results/' + encodeURIComponent(driver) + '.json', {
      cache: 'no-cache',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('Results request failed with status ' + res.status);
    return normalizeResults(await res.json());
  } finally {
    clearTimeout(timer);
  }
}

export function watchResults(driver, onData) {
  return import('./live-content.js?v=20261231d').then(({ watchLiveDoc }) => watchLiveDoc('race_results_' + driver, (live) => {
    if (live && Array.isArray(live.seasons) && live.seasons.length) onData(normalizeResults(live));
  }));
}

export async function loadResults(driver) {
  const { readLiveDoc } = await import('./live-content.js?v=20261231d');
  const live = await readLiveDoc('race_results_' + driver);
  if (live && Array.isArray(live.seasons) && live.seasons.length) return normalizeResults(live);
  return loadResultsFile(driver);
}

export function sessionsOf(event, kind) {
  return event.sessions.filter((session) => session.kind === kind);
}

/** The headline result for an event: the best feature, else the last race. */
export function headlineSession(event) {
  const features = sessionsOf(event, 'feature');
  if (features.length) return features.reduce((best, s) => ((s.position || Infinity) < (best.position || Infinity) ? s : best));
  const races = event.sessions.filter((s) => s.kind !== 'practice' && s.kind !== 'qualifying');
  const pool = races.length ? races : event.sessions;
  return pool[pool.length - 1];
}

export function eventBestLap(event) {
  return fastest(event.sessions.map((session) => session.bestLap));
}

function countWhere(items, test) {
  return items.filter(test).length;
}

function seasonBestLap(events) {
  let best = { time: null, track: '' };
  events.forEach((event) => {
    const time = eventBestLap(event);
    if (time != null && (best.time == null || time < best.time)) best = { time, track: event.track };
  });
  return best;
}

export function summarizeSeason(season) {
  const all = season.events.flatMap((event) => event.sessions);
  const finishes = all.filter((s) => s.kind === 'feature' && s.position).map((s) => s.position);
  const total = finishes.reduce((sum, pos) => sum + pos, 0);
  return {
    events: season.events.length,
    wins: countWhere(finishes, (pos) => pos === 1),
    podiums: countWhere(finishes, (pos) => pos <= 3),
    top5: countWhere(finishes, (pos) => pos <= 5),
    poles: countWhere(all, (s) => s.kind === 'qualifying' && s.position === 1),
    heatWins: countWhere(all, (s) => s.kind === 'heat' && s.position === 1),
    best: finishes.length ? Math.min(...finishes) : null,
    average: finishes.length ? total / finishes.length : null,
    fastest: seasonBestLap(season.events),
  };
}
