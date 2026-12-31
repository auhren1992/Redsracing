/**
 * Live site content stored in Firestore config docs.
 * Public pages read these. Admin saves publish immediately.
 * If a doc is missing, callers fall back to the JSON files.
 */

const PROJECT = 'redsracing-a7f8b';
const TIMEOUT_MS = 8000;
const ALLOWED_DOCS = ['track_guides', 'race_results_jon', 'race_results_jonny'];

function decodeScalar(value) {
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('timestampValue' in value) return value.timestampValue;
  if ('nullValue' in value) return null;
  return undefined;
}

function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  const scalar = decodeScalar(value);
  if (scalar !== undefined || 'nullValue' in value) return scalar;
  if ('arrayValue' in value) return (value.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in value) return decodeFields(value.mapValue.fields || {});
  return null;
}

function decodeFields(fields) {
  const out = {};
  Object.keys(fields || {}).forEach((key) => {
    out[key] = decodeValue(fields[key]);
  });
  return out;
}

function liveUrl(docId) {
  if (!ALLOWED_DOCS.includes(docId)) return '';
  return 'https://firestore.googleapis.com/v1/projects/' + PROJECT
    + '/databases/(default)/documents/config/' + docId;
}

export async function readLiveDoc(docId) {
  const url = liveUrl(docId);
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Live content request failed with status ' + res.status);
    const body = await res.json();
    return decodeFields(body.fields || {});
  } catch (err) {
    console.warn('[live-content] using file fallback for config/' + docId, err);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function watchLiveDoc(docId, onData) {
  let stopped = false;
  let last = '';
  const tick = async () => {
    if (stopped) return;
    const data = await readLiveDoc(docId);
    const stamp = data ? JSON.stringify(data) : '';
    if (stamp && stamp !== last) {
      last = stamp;
      onData(data);
    }
  };
  tick();
  const timer = setInterval(tick, 15000);
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
