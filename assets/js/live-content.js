/**
 * Live site content stored in Firestore config docs.
 * Public pages read these. Admin saves publish immediately.
 * If a doc is missing, callers fall back to the JSON files.
 */

const PROJECT = 'redsracing-a7f8b';
const TIMEOUT_MS = 8000;

function decodeValue(value) {
  if (!value || typeof value !== 'object') return null;
  if ('stringValue' in value) return value.stringValue;
  if ('integerValue' in value) return Number(value.integerValue);
  if ('doubleValue' in value) return Number(value.doubleValue);
  if ('booleanValue' in value) return Boolean(value.booleanValue);
  if ('nullValue' in value) return null;
  if ('timestampValue' in value) return value.timestampValue;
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

export async function readLiveDoc(docId) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  const url = 'https://firestore.googleapis.com/v1/projects/' + PROJECT
    + '/databases/(default)/documents/config/' + encodeURIComponent(docId);
  try {
    const res = await fetch(url, { signal: controller.signal, cache: 'no-cache' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Live content request failed with status ' + res.status);
    const body = await res.json();
    return decodeFields(body.fields || {});
  } catch (err) {
    console.error('[live-content] could not read config/' + docId, err);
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
