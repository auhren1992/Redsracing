/**
 * Applies Website Settings saved in config/site to public pages.
 * Admin writes this document from Website Settings. Blank values keep the page text.
 */
(function () {
  'use strict';

  var SITE_URL = 'https://firestore.googleapis.com/v1/projects/redsracing-a7f8b/databases/(default)/documents/config/site';

  function textOf(value) {
    if (value == null) return '';
    return String(value).trim();
  }

  function fieldValue(field) {
    if (!field || typeof field !== 'object') return '';
    if (typeof field.stringValue === 'string') return field.stringValue;
    if (field.integerValue != null) return String(field.integerValue);
    if (typeof field.doubleValue === 'number') return String(field.doubleValue);
    if (typeof field.booleanValue === 'boolean') return field.booleanValue;
    if (field.mapValue && field.mapValue.fields) return flattenMap(field.mapValue.fields);
    return '';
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
    var facebook = textOf(data.facebook);
    var tiktok = tiktokUrl(data.tiktok);
    document.querySelectorAll('a[href*="facebook.com"]').forEach(function (link) {
      if (facebook.indexOf('http') === 0) link.href = facebook;
    });
    document.querySelectorAll('a[href*="tiktok.com"]').forEach(function (link) {
      if (tiktok) link.href = tiktok;
    });
  }

  function applyCopyright(year) {
    var next = textOf(year);
    if (!/^\d{4}$/.test(next)) return;
    var yearEl = document.getElementById('year');
    if (yearEl) yearEl.textContent = next;
    document.querySelectorAll('[data-rr-copyright]').forEach(function (el) {
      el.textContent = next;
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

  function applyUpcomingSeason(season) {
    var saved = textOf(season);
    if (!/^\d{4}$/.test(saved) || Number(saved) <= new Date().getFullYear()) return;
    var race = document.querySelector('.race-info');
    if (!race || !/SEASON COMPLETE/i.test(race.textContent || '')) return;
    race.innerHTML = '<i class="fas fa-flag-checkered"></i> ' + saved + ' SEASON';
  }

  function applyHomepage(data) {
    var content = data.content || {};
    var homepage = data.homepage || {};
    setText(document.querySelector('.main-title'), content.heroTitle);
    setText(document.querySelector('.subtitle'), content.heroSubtitle);
    var badge = seasonBadge(content.season);
    if (badge) {
      window.RRSiteSettings = window.RRSiteSettings || {};
      window.RRSiteSettings.seasonLabel = badge;
      window.RRSiteSettings.season = textOf(content.season);
      setText(document.getElementById('season-badge-label'), badge);
      applyUpcomingSeason(content.season);
    }
    var strip = document.getElementById('home-site-stats');
    if (!strip) return;
    var shown = false;
    shown = showStat('home-stat-years', homepage.years) || shown;
    shown = showStat('home-stat-wins', homepage.wins) || shown;
    shown = showStat('home-stat-numbers', homepage.numbers) || shown;
    shown = showStat('home-stat-users', homepage.users) || shown;
    strip.hidden = !shown;
    strip.style.display = shown ? 'grid' : 'none';
  }

  function applyTeam(data) {
    var content = data.content || {};
    var meta = data.rosterMeta || {};
    var season = textOf(content.season);
    var label = document.getElementById('team-season-label');
    if (label && season) label.textContent = 'American Super Cup • ' + season;
    var strip = document.getElementById('team-roster-stats');
    if (!strip) return;
    var shown = false;
    shown = showStat('team-stat-drivers', meta.drivers) || shown;
    shown = showStat('team-stat-experience', meta.experience) || shown;
    shown = showStat('team-stat-legacy', meta.legacy) || shown;
    shown = showStat('team-stat-spirit', meta.spirit) || shown;
    strip.hidden = !shown;
    strip.style.display = shown ? 'grid' : 'none';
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

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', loadSite);
  } else {
    loadSite();
  }
})();
