/**
 * Applies Website Settings saved in config/site to public pages.
 * Admin writes this document from Website Settings. Blank values keep the page text.
 */
(function () {
  'use strict';

  var SITE_URL = 'https://firestore.googleapis.com/v1/projects/redsracing-a7f8b/databases/(default)/documents/config/site';
  var appliedCopyright = '';
  var appliedSeason = '';
  var appliedSocial = null;
  var socialWatching = false;

  function textOf(value) {
    if (value == null) return '';
    return String(value).trim();
  }

  function scalarValue(field) {
    if (typeof field.stringValue === 'string') return field.stringValue;
    if (field.integerValue != null) return String(field.integerValue);
    if (typeof field.doubleValue === 'number') return String(field.doubleValue);
    if (typeof field.booleanValue === 'boolean') return field.booleanValue;
    return '';
  }

  function fieldValue(field) {
    if (!field || typeof field !== 'object') return '';
    if (field.mapValue && field.mapValue.fields) return flattenMap(field.mapValue.fields);
    return scalarValue(field);
  }

  function flattenMap(fields) {
    var out = {};
    Object.keys(fields || {}).forEach(function (key) {
      out[key] = fieldValue(fields[key]);
    });
    return out;
  }

  function setText(el, value) {
    var next = textOf(value);
    if (!el || !next) return;
    el.textContent = next;
  }

  function seasonBadge(season) {
    var raw = textOf(season);
    if (!raw) return '';
    if (/^\d{4}$/.test(raw)) return raw + ' SEASON';
    return raw;
  }

  function tiktokUrl(handle) {
    var raw = textOf(handle).replace(/^@/, '');
    if (!raw) return '';
    return 'https://www.tiktok.com/@' + raw;
  }

  function applySocial(social) {
    var data = social || {};
    appliedSocial = data;
    var facebook = textOf(data.facebook);
    var tiktok = tiktokUrl(data.tiktok);
    document.querySelectorAll('a[href*="facebook.com"]').forEach(function (link) {
      if (facebook.indexOf('http') === 0) link.href = facebook;
    });
    document.querySelectorAll('a[href*="tiktok.com"]').forEach(function (link) {
      if (tiktok) link.href = tiktok;
    });
    watchSocial();
  }

  function watchSocial() {
    if (socialWatching || !document.body || typeof MutationObserver !== 'function') return;
    socialWatching = true;
    var timer = 0;
    var observer = new MutationObserver(function () {
      if (!appliedSocial || timer) return;
      timer = setTimeout(function () {
        timer = 0;
        applySocial(appliedSocial);
      }, 50);
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  function paintCopyrightLeaf(el, year) {
    if (!el || el.children.length) return;
    var text = el.textContent || '';
    if (!/(©|copyright)/i.test(text)) return;
    var next = text.replace(/\b(?:19|20)\d{2}\b/, year);
    if (next !== text) el.textContent = next;
  }

  function applyCopyright(year) {
    var next = textOf(year);
    if (!/^\d{4}$/.test(next)) return;
    appliedCopyright = next;
    var yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = next;
    document.querySelectorAll('[data-rr-copyright]').forEach(function (el) {
      el.textContent = next;
    });
    document.querySelectorAll('p, div, span, footer, small, li').forEach(function (el) {
      paintCopyrightLeaf(el, next);
    });
  }

  function showStat(id, value) {
    var el = document.getElementById(id);
    if (!el) return false;
    var next = textOf(value);
    if (!next) return false;
    el.textContent = next;
    return true;
  }

  function showStrip(strip, ids, values) {
    if (!strip) return;
    var shown = false;
    ids.forEach(function (id, index) {
      shown = showStat(id, values[index]) || shown;
    });
    strip.hidden = !shown;
    strip.style.display = shown ? 'grid' : 'none';
  }

  function setRaceSeason(race, saved) {
    var icon = document.createElement('i');
    icon.className = 'fas fa-flag-checkered';
    race.replaceChildren(icon, document.createTextNode(' ' + saved + ' SEASON'));
  }

  function applyUpcomingSeason(season) {
    var saved = textOf(season);
    if (!/^\d{4}$/.test(saved) || Number(saved) <= new Date().getFullYear()) return;
    var race = document.querySelector('.race-info');
    if (!race || !/SEASON COMPLETE/i.test(race.textContent || '')) return;
    setRaceSeason(race, saved);
  }

  function applyHomepageTitle(season) {
    var saved = textOf(season);
    if (!/^\d{4}$/.test(saved)) return;
    if (!document.getElementById('season-badge-label')) return;
    var title = document.title || '';
    if (!/\b(?:19|20)\d{2}\b/.test(title)) return;
    document.title = title.replace(/\b(?:19|20)\d{2}\b/, saved);
  }

  function applyHomepageSeason(season) {
    var badge = seasonBadge(season);
    if (!badge) return;
    appliedSeason = textOf(season);
    window.RRSiteSettings = window.RRSiteSettings || {};
    window.RRSiteSettings.seasonLabel = badge;
    window.RRSiteSettings.season = appliedSeason;
    setText(document.getElementById('season-badge-label'), badge);
    applyHomepageTitle(appliedSeason);
    applyUpcomingSeason(season);
  }

  function applyHomepage(data) {
    var content = data.content || {};
    var homepage = data.homepage || {};
    setText(document.querySelector('.main-title'), content.heroTitle);
    setText(document.querySelector('.subtitle'), content.heroSubtitle);
    applyHomepageSeason(content.season);
    showStrip(
      document.getElementById('home-site-stats'),
      ['home-stat-years', 'home-stat-wins', 'home-stat-numbers', 'home-stat-users'],
      [homepage.years, homepage.wins, homepage.numbers, homepage.users]
    );
  }

  function applyTeamSeason(season) {
    var label = document.getElementById('team-season-label');
    if (label && season) label.textContent = 'American Super Cup • ' + season;
  }

  function applyTeam(data) {
    var content = data.content || {};
    var meta = data.rosterMeta || {};
    applyTeamSeason(textOf(content.season));
    showStrip(
      document.getElementById('team-roster-stats'),
      ['team-stat-drivers', 'team-stat-experience', 'team-stat-legacy', 'team-stat-spirit'],
      [meta.drivers, meta.experience, meta.legacy, meta.spirit]
    );
  }

  function applyGallery(data) {
    var gallery = data.gallery || {};
    var pairs = [
      ['action-count', gallery.action],
      ['victory-count', gallery.victory],
      ['pit-count', gallery.pit],
      ['champions-count', gallery.championships]
    ];
    pairs.forEach(function (pair) {
      var count = Number(pair[1]);
      if (!Number.isFinite(count) || count <= 0) return;
      var el = document.getElementById(pair[0]);
      if (el) el.textContent = String(count);
    });
  }

  function applySite(data) {
    var site = data || {};
    applyHomepage(site);
    applyTeam(site);
    applyGallery(site);
    applySocial(site.social);
    applyCopyright(site.content && site.content.copyright);
  }

  function loadSite() {
    fetch(SITE_URL, { credentials: 'omit', cache: 'no-store' })
      .then(function (res) { return res && res.ok ? res.json() : null; })
      .then(function (json) {
        if (!json || !json.fields) return;
        applySite(flattenMap(json.fields));
      })
      .catch(function (err) {
        console.warn('[site-settings] config/site unavailable', err);
      });
  }

  window.RRSiteSettings = window.RRSiteSettings || {};
  window.RRSiteSettings.apply = applySite;
  window.RRSiteSettings.reloadGallery = function () {
    fetch(SITE_URL, { credentials: 'omit', cache: 'no-store' })
      .then(function (res) { return res && res.ok ? res.json() : null; })
      .then(function (json) {
        if (!json || !json.fields) return;
        applyGallery(flattenMap(json.fields));
      })
      .catch(function (err) {
        console.warn('[site-settings] gallery stats unavailable', err);
      });
  };

  function reapplyLateSettings() {
    if (appliedSeason) applyHomepageSeason(appliedSeason);
    if (appliedCopyright) applyCopyright(appliedCopyright);
    if (appliedSocial) applySocial(appliedSocial);
  }

  window.addEventListener('load', reapplyLateSettings);
  setTimeout(reapplyLateSettings, 2000);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadSite);
  } else {
    loadSite();
  }
})();
