/**
 * Jon and Jonny profile pages.
 * Reads config/site (admin Driver Pages + roster + racing season).
 * Android and iOS load these same hosted pages, so one save updates both apps.
 */

function textOf(value) {
  return value == null ? '' : String(value).trim();
}

function setText(el, value) {
  const next = textOf(value);
  if (!el || !next) return;
  el.textContent = next;
}

export function formatNumber(value) {
  const raw = textOf(value);
  if (!raw) return '';
  return raw.charAt(0) === '#' ? raw : '#' + raw;
}

export function seasonLabel(saved, year) {
  const text = textOf(saved);
  const current = Number(year);
  if (!text) return 'Active Racing Season ' + current;
  if (!/^\d{4}$/.test(text)) return text;
  const savedYear = Number(text);
  const shown = savedYear < current ? current : savedYear;
  return 'Active Racing Season ' + shown;
}

function fillIfBlank(out, key, value) {
  if (textOf(out[key]) || !textOf(value)) return;
  out[key] = value;
}

function jonRosterStats(out, base) {
  if (!textOf(out.stat2) && Number(base.years) > 0) out.stat2 = String(base.years);
  if (!textOf(out.stat3) && Number(base.podiums) > 0) out.stat3 = String(base.podiums);
}

function rosterFallback(page, roster, kind) {
  const out = Object.assign({}, page || {});
  const base = roster || {};
  fillIfBlank(out, 'number', base.number);
  fillIfBlank(out, 'tagline', base.bio);
  if (kind === 'jon') jonRosterStats(out, base);
  return out;
}

function applyFields(root, driver) {
  setText(root.querySelector('[data-rr-field="name"]'), driver.name);
  setText(root.querySelector('[data-rr-field="tagline"]'), driver.tagline);
  const number = formatNumber(driver.number);
  setText(root.querySelector('[data-rr-field="number"]'), number);
  setText(root.querySelector('[data-rr-field="number-badge"]'), number);
  setText(root.querySelector('[data-rr-field="stat1-label"]'), driver.stat1Label);
  setText(root.querySelector('[data-rr-field="stat1-note"]'), driver.stat1Note);
  setText(root.querySelector('[data-rr-field="stat2"]'), driver.stat2);
  setText(root.querySelector('[data-rr-field="stat2-label"]'), driver.stat2Label);
  setText(root.querySelector('[data-rr-field="stat2-note"]'), driver.stat2Note);
  setText(root.querySelector('[data-rr-field="stat3"]'), driver.stat3);
  setText(root.querySelector('[data-rr-field="stat3-label"]'), driver.stat3Label);
  setText(root.querySelector('[data-rr-field="stat3-note"]'), driver.stat3Note);
  setText(root.querySelector('[data-rr-field="role"]'), driver.role);
  setText(root.querySelector('[data-rr-field="role-sub"]'), driver.roleSub);
  setText(root.querySelector('[data-rr-field="chip1"]'), driver.chip1);
  setText(root.querySelector('[data-rr-field="chip2"]'), driver.chip2);
}

function applyStory(root, story) {
  const parts = textOf(story).split(/\n\s*\n/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return;
  const nodes = root.querySelectorAll('[data-rr-field="story"]');
  Array.from(nodes).forEach((node, index) => {
    if (!parts[index]) node.remove();
    else node.textContent = parts[index];
  });
}

function parseTimelineLine(line) {
  const bits = String(line).split('|').map((bit) => bit.trim());
  if (bits.length < 2) return null;
  return { year: bits[0], title: bits[1], body: bits.slice(2).join(' | ') };
}

function applyTimeline(root, timeline) {
  const host = root.querySelector('[data-rr-timeline]');
  const raw = textOf(timeline);
  if (!host || !raw) return;
  const sample = host.querySelector('[data-rr-timeline-item]');
  if (!sample) return;
  const items = raw.split('\n').map(parseTimelineLine).filter(Boolean);
  if (!items.length) return;
  const nodes = items.map((item) => {
    const node = sample.cloneNode(true);
    setText(node.querySelector('[data-rr-field="tl-year"]'), item.year);
    setText(node.querySelector('[data-rr-field="tl-title"]'), item.title);
    setText(node.querySelector('[data-rr-field="tl-body"]'), item.body);
    return node;
  });
  host.replaceChildren(...nodes);
}

export function applyDriverPage(root, site, year) {
  if (!root || !root.getAttribute) return;
  const key = root.getAttribute('data-rr-driver');
  if (!key) return;
  const data = site || {};
  const pages = data.driverPages || {};
  const season = textOf(pages.season) || textOf(data.content && data.content.season);
  setText(root.querySelector('[data-rr-field="season-label"]'), seasonLabel(season, year));
  const driver = rosterFallback(pages[key], data[key], key);
  applyFields(root, driver);
  applyStory(root, driver.story);
  applyTimeline(root, driver.timeline);
}

function paintCalendarSeason() {
  const el = document.querySelector('[data-rr-field="season-label"]');
  if (!el) return;
  el.textContent = seasonLabel('', new Date().getFullYear());
}

async function loadDriverPage() {
  const year = new Date().getFullYear();
  paintCalendarSeason();
  const root = document.body;
  if (!root || !root.getAttribute('data-rr-driver')) return;
  try {
    const core = await import('./firebase-core.js');
    const firestore = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore.js');
    const snap = await firestore.getDoc(firestore.doc(core.getFirebaseDb(), 'config', 'site'));
    if (!snap.exists()) return;
    applyDriverPage(root, snap.data() || {}, year);
  } catch (err) {
    console.warn('[driver-page] config/site unavailable', err);
  }
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadDriverPage);
  } else {
    loadDriverPage();
  }
}
