// Root navigation.js: lightweight nav behavior without external deps
(function () {
  'use strict';

  function proChromeHref() {
    var scripts = document.querySelectorAll('script[src*="navigation.js"]');
    var src = scripts.length ? scripts[scripts.length - 1].getAttribute('src') : '';
    var file = 'styles/pro-chrome.css?v=20261208f';
    if (src.indexOf('assets/js/navigation.js') !== -1) {
      return src.replace('assets/js/navigation.js', file);
    }
    if (src) return src.replace(/navigation\.js(\?.*)?$/, file);
    return file;
  }

  function appendStyle(id, href) {
    if (document.getElementById(id)) return;
    var link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = href;
    document.head.appendChild(link);
  }

  function labelSignIn(el, id) {
    if (!el) return;
    if (!el.id) el.id = id;
    var span = el.querySelector('span');
    if (span) span.textContent = 'Sign in';
    else el.textContent = 'Sign in';
    if (el.dataset.rrSignBound) return;
    el.dataset.rrSignBound = '1';
    el.addEventListener('click', function (event) {
      if (document.body.getAttribute('data-auth') !== 'signed-in') return;
      event.preventDefault();
      window.location.href = 'profile.html';
    });
  }

  function ensureUserProfile(parent) {
    if (!parent || document.getElementById('user-profile')) return;
    var profile = document.createElement('div');
    profile.id = 'user-profile';
    profile.className = 'relative dropdown hidden';
    profile.innerHTML = '<button type="button" class="dropdown-toggle nav-link">Account</button><div class="dropdown-menu modern-dropdown hidden"></div>';
    parent.appendChild(profile);
  }

  function accountMenuItem(tag, attrs, text) {
    var el = document.createElement(tag);
    Object.keys(attrs).forEach(function (key) { el.setAttribute(key, attrs[key]); });
    el.textContent = text;
    return el;
  }

  function unifyAccountMenu() {
    try {
      var profile = document.getElementById('user-profile');
      if (!profile || profile.dataset.rrAccountMenu === '1') return;
      var menu = profile.querySelector('.dropdown-menu');
      if (!menu) return;
      profile.dataset.rrAccountMenu = '1';
      menu.className = 'dropdown-menu modern-dropdown hidden';
      menu.replaceChildren(
        accountMenuItem('a', { href: 'profile.html', class: 'dropdown-item' }, 'My Profile'),
        accountMenuItem('a', { href: 'settings.html', class: 'dropdown-item' }, 'Settings'),
        accountMenuItem('a', { href: 'admin-console.html', class: 'dropdown-item', hidden: '' }, 'Dashboard'),
        accountMenuItem('button', { type: 'button', id: 'user-logout', class: 'dropdown-item' }, 'Sign out')
      );
      var btn = profile.querySelector('.dropdown-toggle');
      if (!btn) return;
      btn.textContent = 'Account';
      btn.classList.add('nav-link');
    } catch (_) {}
  }

  function normalizeSignIn() {
    try {
      labelSignIn(document.querySelector('.home-mobile-bar a.login, header #login-btn'), 'login-btn');
      labelSignIn(document.querySelector('header nav a[href="login.html"]'), 'login-btn');
      var desktop = document.getElementById('login-btn');
      if (desktop && desktop.parentElement) ensureUserProfile(desktop.parentElement);
      var mobile = document.querySelector('#mobile-menu a[href="login.html"]');
      labelSignIn(mobile, 'mobile-login-btn');
      unifyAccountMenu();
    } catch (_) {}
  }

  function mountProChrome() {
    try {
      if (document.body && document.body.classList.contains('admin-console-page')) return;
      var href = proChromeHref();
      appendStyle('rr-pro-chrome', href);
      appendStyle('rr-pro-pages', href.replace('pro-chrome.css', 'pro-pages.css'));
    } catch (_) {}
  }
  mountProChrome();

  function primeAuthMode() {
    try {
      if (!document.body) return;
      var uid = localStorage.getItem('rr_auth_uid');
      document.body.setAttribute('data-auth', uid ? 'signed-in' : 'signed-out');
    } catch (_) {}
  }
  primeAuthMode();
  unifyAccountMenu();

  function stripEmojiText(value) {
    return String(value || '')
      .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2300}-\u{23FF}\u{2190}-\u{21FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function quietNavLabels() {
    try {
      if (window.__RR_NATIVE_APP__ || document.documentElement.classList.contains('rr-native-app')) return;
      if (/RedsRacingApp\//.test(navigator.userAgent || '')) return;
      var nodes = document.querySelectorAll(
        'header .nav-link, header .dropdown-toggle, #mobile-menu .mobile-nav-item, #mobile-menu .mobile-accordion > span'
      );
      nodes.forEach(function (el) {
        el.childNodes.forEach(function (node) {
          if (node.nodeType === 3) node.nodeValue = ' ' + stripEmojiText(node.nodeValue) + ' ';
        });
      });
    } catch (_) {}
  }

  /** Home link after sign-out from role hub pages under fan/, crew/, or racer/. */
  function rrPostLogoutHome() {
    try {
      var p = (window.location.pathname || '').toLowerCase();
      if (p.indexOf('/fan/') !== -1 || p.indexOf('/crew/') !== -1 || p.indexOf('/racer/') !== -1) {
        return '../index.html';
      }
    } catch (_) {}
    return 'index.html';
  }

  // ============================================================
  // Theme (luxury dark / clean light)
  // - Persists in localStorage as 'rr_theme'
  // - Defaults to system preference when unset
  // ============================================================
  (function initTheme() {
    try {
      const root = document.documentElement;
      const key = 'rr_theme';
      const prefKey = 'rr_theme_pref';
      const stored = localStorage.getItem(key);
      const pref = localStorage.getItem(prefKey);
      const systemPrefersLight = window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches;
      let initial;
      if (pref === 'auto') {
        initial = systemPrefersLight ? 'light' : 'dark';
      } else if (stored === 'light' || stored === 'dark') {
        initial = stored;
      } else if (pref === 'light' || pref === 'dark') {
        initial = pref;
      } else {
        initial = systemPrefersLight ? 'light' : 'dark';
      }
      root.dataset.theme = initial;
      root.classList.toggle('dark', initial === 'dark');

      // Expose a tiny API for other scripts/pages if needed
      window.__rrTheme = {
        get: () => root.dataset.theme || 'dark',
        getPref: () => {
          try {
            const p = localStorage.getItem(prefKey);
            if (p === 'auto' || p === 'light' || p === 'dark') return p;
          } catch (_) {}
          return stored === 'light' || stored === 'dark' ? stored : 'auto';
        },
        set: (next) => {
          const t = next === 'light' ? 'light' : 'dark';
          root.dataset.theme = t;
          root.classList.toggle('dark', t === 'dark');
          try { localStorage.setItem(key, t); } catch (_) {}
        },
        setPref: (prefNext) => {
          const p = prefNext === 'light' || prefNext === 'dark' || prefNext === 'auto' ? prefNext : 'auto';
          try { localStorage.setItem(prefKey, p); } catch (_) {}
          if (p === 'auto') {
            const resolved = systemPrefersLight ? 'light' : 'dark';
            window.__rrTheme.set(resolved);
          } else {
            window.__rrTheme.set(p);
          }
        },
        toggle: () => {
          const next = (root.dataset.theme === 'light') ? 'dark' : 'light';
          try { localStorage.setItem(prefKey, next); } catch (_) {}
          window.__rrTheme.set(next);
        }
      };
    } catch (_) {}
  })();

  (function mountThemeToggle() {
    try {
      const mount = () => {
        const authSection = document.getElementById('auth-section');
        if (!authSection) return;
        if (document.getElementById('rr-theme-toggle')) return;

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.id = 'rr-theme-toggle';
        btn.className = 'rr-theme-toggle';
        btn.setAttribute('aria-label', 'Toggle theme');
        btn.title = 'Toggle theme';

        const updateIcon = () => {
          const theme = (document.documentElement.dataset.theme || 'dark');
          btn.innerHTML = theme === 'light'
            ? '<i class="fa-solid fa-moon"></i>'
            : '<i class="fa-solid fa-sun"></i>';
        };
        updateIcon();

        btn.addEventListener('click', (e) => {
          e.preventDefault();
          if (window.__rrTheme && typeof window.__rrTheme.toggle === 'function') window.__rrTheme.toggle();
          updateIcon();
        });

        // Keep it on the far right of the nav auth area
        authSection.appendChild(btn);
      };

      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', mount, { once: true });
      } else {
        mount();
      }
    } catch (_) {}
  })();

  // Site-wide helpers: always load app detector + error tracker once.
  // This keeps native-app UX consistent across ALL pages without adding per-page scripts.
  (function ensureGlobalHelpers() {
    try {
      const scripts = Array.from(document.scripts || []);
      const has = (needle) => scripts.some(s => (s.getAttribute && (s.getAttribute('src') || '')).includes(needle));

      function inject(src) {
        const s = document.createElement('script');
        s.src = src;
        s.defer = true;
        document.head.appendChild(s);
      }

      var path = (window.location.pathname || '').replace(/\\/g, '/');
      var assetRoot = /\/(fan|crew|racer)\//i.test(path) ? '../' : '';

      if (!has('assets/js/mobile-app-detector.js')) inject(assetRoot + 'assets/js/mobile-app-detector.js');
      if (!has('global-error-tracker.js')) inject(assetRoot + 'assets/js/global-error-tracker.js?v=2026092914');
      if (!has('assets/js/user-settings.js')) inject(assetRoot + 'assets/js/user-settings.js?v=20260813s');

      // Mobile browser UX stylesheet (skipped for native app class if detector adds it later)
      try {
        if (!document.querySelector('link[href*="mobile-web.css"]')) {
          const link = document.createElement('link');
          link.rel = 'stylesheet';
          link.href = assetRoot + 'styles/mobile-web.css?v=2026080915';
          document.head.appendChild(link);
        }
      } catch (_) {}
    } catch (_) {}
  })();

  // Ensure a single Firebase app is initialized on every page and use LOCAL persistence
  (async function initAuthPersistence() {
    console.log('[RedsRacing Auth] ===== INIT STARTING =====');
    try {
      // Check if Firebase compat is already loaded (Android/iOS WebView)
      const useCompat = typeof firebase !== 'undefined' && typeof firebase.auth === 'function';
      console.log('[RedsRacing Auth] Using Firebase compat:', useCompat);
      
      let initializeApp, getApps, getAuth, setPersistence, browserLocalPersistence, onAuthStateChanged;
      
      if (useCompat) {
        // Use Firebase compat API
        initializeApp = firebase.initializeApp.bind(firebase);
        getApps = () => firebase.apps;
        getAuth = () => firebase.auth();
        setPersistence = (auth, persistence) => auth.setPersistence(persistence);
        browserLocalPersistence = (firebase.auth && firebase.auth.Auth && firebase.auth.Auth.Persistence && firebase.auth.Auth.Persistence.LOCAL) || 'local';
        onAuthStateChanged = (auth, callback, errorCallback) => auth.onAuthStateChanged(callback, errorCallback);
      } else {
        // Use modular Firebase (web browser)
        const firebaseApp = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-app.js');
        const firebaseAuth = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js');
        initializeApp = firebaseApp.initializeApp;
        getApps = firebaseApp.getApps;
        getAuth = firebaseAuth.getAuth;
        setPersistence = firebaseAuth.setPersistence;
        browserLocalPersistence = firebaseAuth.browserLocalPersistence;
        onAuthStateChanged = firebaseAuth.onAuthStateChanged;
      }
      const cfg = {
        apiKey: 'AIzaSyARFiFCadGKFUc_s6x3qNX8F4jsVawkzVg',
        authDomain: 'redsracing-a7f8b.firebaseapp.com',
        projectId: 'redsracing-a7f8b',
        storageBucket: 'redsracing-a7f8b.firebasestorage.app',
        messagingSenderId: '517034606151',
        appId: '1:517034606151:web:24cae262e1d98832757b62'
      };
      // Use the DEFAULT app (name '[DEFAULT]') to share auth state with firebase-core.js
      // Named apps like 'newsletter-app' have separate auth state and should be ignored
      const existingApps = getApps();
      const defaultApp = existingApps.find(a => a.name === '[DEFAULT]');
      let app;
      if (defaultApp) {
        app = defaultApp;
        console.log('[RedsRacing Auth] Using existing DEFAULT app');
      } else {
        app = initializeApp(cfg);
        console.log('[RedsRacing Auth] Created new DEFAULT app');
      }
      const auth = getAuth(app);
      try { await setPersistence(auth, browserLocalPersistence); } catch (_) {}
      
      // CRITICAL FIX: Wait for auth to initialize before doing anything else
      // Firebase needs time to validate stored tokens with the server
      console.log('[RedsRacing Auth] Waiting for auth to initialize...');
      
      // Single initialization promise that resolves when auth is ready
      await new Promise((resolve) => {
        // Check if already initialized
        if (auth.currentUser !== undefined) {
          console.log('[RedsRacing Auth] Auth already initialized');
          resolve();
          return;
        }
        
        const unsubscribe = onAuthStateChanged(auth, (user) => {
          console.log('[RedsRacing Auth] Initial auth state resolved:', user ? user.email : 'null');
          unsubscribe();
          resolve();
        }, (error) => {
          console.error('[RedsRacing Auth] Auth state change error:', error);
          unsubscribe();
          resolve(); // Resolve anyway to not block
        });
        
        // Timeout after 5 seconds to prevent hanging
        setTimeout(() => {
          console.warn('[RedsRacing Auth] Auth initialization timeout');
          unsubscribe();
          resolve();
        }, 5000);
      });
      console.log('[RedsRacing Auth] Auth initialized, setting up listeners');
      
      // Setup single auth state listener with error handling
      let pendingSignOutTimer = null;
      let authListenerSetup = false;
      
      // Prevent duplicate listener setup
      if (!window.__redsracingAuthListenerActive) {
        window.__redsracingAuthListenerActive = true;
        
        onAuthStateChanged(auth, (user) => {
        // Wait for DOM to be ready before manipulating elements
        function skipWebAuthChrome() {
          const path = (window.location.pathname || '').toLowerCase();
          if (/admin|dashboard|login|signup/.test(path)) return true;
          try {
            if (document.documentElement.classList.contains('rr-native-app')) return true;
            if (window.__RR_NATIVE_APP__) return true;
          } catch (_) {}
          return false;
        }

        function authNode(tag, attrs, text) {
          const node = document.createElement(tag);
          const fields = attrs || {};
          Object.keys(fields).forEach((key) => {
            if (key === 'className') node.className = fields[key];
            else node.setAttribute(key, fields[key]);
          });
          if (text) node.textContent = text;
          return node;
        }

        function menuBarsIcon() {
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          svg.setAttribute('class', 'w-6 h-6');
          svg.setAttribute('viewBox', '0 0 24 24');
          svg.setAttribute('fill', 'none');
          svg.setAttribute('stroke', 'currentColor');
          svg.setAttribute('aria-hidden', 'true');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('stroke-linecap', 'round');
          path.setAttribute('stroke-linejoin', 'round');
          path.setAttribute('stroke-width', '2');
          path.setAttribute('d', 'M4 6h16M4 12h16m-7 6h7');
          svg.appendChild(path);
          return svg;
        }

        function buildMenuButton() {
          const btn = authNode('button', {
            type: 'button',
            id: 'mobile-menu-button',
            className: 'lg:hidden shrink-0 text-white focus:outline-none',
            'aria-label': 'Open menu'
          });
          btn.appendChild(menuBarsIcon());
          return btn;
        }

        function navDrop(label) {
          const wrap = authNode('div', { className: 'relative dropdown' });
          wrap.appendChild(authNode('button', { type: 'button', className: 'dropdown-toggle nav-link' }, label));
          wrap.appendChild(authNode('div', { className: 'dropdown-menu modern-dropdown hidden' }));
          return wrap;
        }

        function buildFallbackAuth() {
          const header = authNode('header', { className: 'rr-fallback-auth sticky top-0 z-50 bg-slate-950/95 border-b border-slate-700' });
          const nav = authNode('nav', { className: 'container mx-auto px-4 py-3 flex items-center gap-3' });
          nav.appendChild(buildMenuButton());
          const brand = authNode('a', { href: 'index.html', className: 'rr-brand font-racing text-2xl uppercase tracking-wide' });
          brand.appendChild(authNode('span', { className: 'title-blue' }, 'Reds'));
          brand.appendChild(authNode('span', { className: 'neon-yellow' }, 'Racing'));
          const section = authNode('div', { id: 'auth-section', className: 'ml-auto flex items-center' });
          section.appendChild(authNode('a', {
            href: 'login.html',
            id: 'login-btn',
            className: 'bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-md font-bold'
          }, 'Sign in'));
          const profile = authNode('div', { id: 'user-profile', className: 'relative dropdown hidden' });
          const toggle = authNode('button', {
            type: 'button',
            className: 'dropdown-toggle flex items-center gap-2 bg-slate-800/70 px-3 py-2 rounded-lg border border-slate-600 text-white'
          });
          toggle.appendChild(authNode('i', { className: 'fas fa-user text-xs', 'aria-hidden': 'true' }));
          toggle.appendChild(authNode('span', { id: 'user-name' }, 'Driver'));
          const menu = authNode('div', { className: 'dropdown-menu modern-dropdown right-0 w-44' });
          menu.appendChild(authNode('a', { href: 'admin-console.html', className: 'dropdown-item' }, 'Dashboard'));
          menu.appendChild(authNode('a', { href: 'settings.html', className: 'dropdown-item' }, 'Settings'));
          menu.appendChild(authNode('a', { href: 'profile.html', className: 'dropdown-item' }, 'My Profile'));
          menu.appendChild(authNode('button', {
            type: 'button',
            id: 'user-logout',
            className: 'dropdown-item w-full text-left'
          }, 'Sign Out'));
          profile.appendChild(toggle);
          profile.appendChild(menu);
          section.appendChild(profile);
          const links = authNode('div', { className: 'hidden lg:flex items-center space-x-6 font-bold ml-auto' });
          links.appendChild(authNode('a', { href: 'index.html', className: 'nav-link' }, 'Home'));
          links.appendChild(navDrop('Drivers'));
          links.appendChild(navDrop('Racing'));
          links.appendChild(navDrop('Community'));
          links.appendChild(section);
          nav.appendChild(brand);
          nav.appendChild(links);
          header.appendChild(nav);
          return header;
        }

        function dropOrphanMenuButton(host) {
          const real = host.querySelector('#mobile-menu-button');
          const orphan = document.querySelector('#mobile-menu-button[data-rr-orphan="1"]');
          if (orphan && real && orphan !== real) orphan.remove();
        }

        function ensureFallbackAuth() {
          if (document.getElementById('user-profile')) return;
          if (skipWebAuthChrome()) return;
          const host = document.getElementById('navigation-placeholder');
          if (!host) return;
          host.replaceChildren(buildFallbackAuth());
          dropOrphanMenuButton(host);
          try { upgradeNavMenus(); } catch (_) {}
          try { quietNavLabels(); } catch (_) {}
        }

        const handleAuth = () => {
        try {
          normalizeSignIn();
          ensureFallbackAuth();
          unifyAccountMenu();
          const loginBtn = document.getElementById('login-btn');
          const userProfile = document.getElementById('user-profile');
          const mobileLoginBtn = document.getElementById('mobile-login-btn');
          const mobileUserProfile = document.getElementById('mobile-user-profile');
          const userNameEl = document.getElementById('user-name');
          const mobileUserNameEl = document.getElementById('mobile-user-name');
          const logoutBtn = document.getElementById('user-logout');
          const mobileLogoutBtn = document.getElementById('mobile-user-logout');
          const authSection = document.getElementById('auth-section');

          const hideLegacyLoginLinks = (hide) => {
            try {
              // Always hide legacy login anchor in nav
              document.querySelectorAll('#login-btn, nav a[href="login.html"]').forEach((a) => {
                a.style.display = 'none';
              });
              // Hide any generic "Login" anchors that might exist without IDs
              document.querySelectorAll('nav a').forEach((a) => {
                const t = (a.textContent || '').trim().toLowerCase();
                if (t === 'login' || t === 'driver login') {
                  a.style.display = 'none';
                }
              });
              const authLink = document.getElementById('auth-link');
              const authLinkMobile = document.getElementById('auth-link-mobile');
              if (authLink) authLink.style.display = 'none';
              if (authLinkMobile) authLinkMobile.style.display = 'none';
            } catch(_) {}
          };

          function mountLoggedOutButton() {
            try {
              if (!authSection) return;
              let btn = document.getElementById('account-toggle-loggedout');
              if (!btn) {
                btn = document.createElement('button');
                btn.id = 'account-toggle-loggedout';
                btn.className = 'dropdown-toggle flex items-center space-x-2 bg-slate-800/50 hover:bg-slate-700/50 px-3 py-2 rounded-lg border border-slate-600/50 hover:border-slate-500/50 transition-colors';
                btn.innerHTML = '<div class="w-7 h-7 bg-gradient-to-br from-blue-500 to-purple-600 rounded-full flex items-center justify-center"><i class="fas fa-user text-white text-xs"></i></div><div class="text-left hidden md:block"><div class="text-sm font-semibold text-white">Login</div><div class="text-xs text-slate-400">Team Member</div></div><i class="fas fa-chevron-down text-slate-400 text-xs"></i>';
                btn.addEventListener('click', (e) => {
                  e.preventDefault();
                  window.location.href = 'login.html';
                });
                // Insert before any existing profile dropdown
                authSection.insertBefore(btn, authSection.firstChild);
              }
            } catch(_) {}
          }

          function unmountLoggedOutButton() {
            try {
              const btn = document.getElementById('account-toggle-loggedout');
              if (btn && btn.parentNode) btn.parentNode.removeChild(btn);
            } catch(_) {}
          }

          const applySignedOutState = () => {
            console.log('[RedsRacing Auth] User signed out');
            document.body.setAttribute('data-auth', 'signed-out');
            localStorage.removeItem('rr_auth_uid');

            // Optional debug toast only (never on mobile menu / production UX)
            try {
              const dbg = new URLSearchParams(window.location.search).has('rr_debug')
                || localStorage.getItem('rr_debug') === '1';
              if (dbg) {
                let debugDiv = document.getElementById('auth-debug-status');
                if (!debugDiv) {
                  debugDiv = document.createElement('div');
                  debugDiv.id = 'auth-debug-status';
                  debugDiv.style.cssText = 'position:fixed;top:80px;right:10px;background:#ef4444;color:#fff;padding:8px 12px;border-radius:8px;z-index:99999;font-size:12px;font-weight:bold;';
                  debugDiv.textContent = '✗ Not logged in';
                  document.body.appendChild(debugDiv);
                  setTimeout(() => { if (debugDiv.parentNode) debugDiv.parentNode.removeChild(debugDiv); }, 5000);
                }
              } else {
                const stale = document.getElementById('auth-debug-status');
                if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
              }
            } catch (_) {}
            
            // CRITICAL: Clear inline !important styles set during sign-in
            // Otherwise they override .hidden class and dropdown stays visible
            if (userProfile) {
              userProfile.classList.add('hidden');
              userProfile.removeAttribute('data-auth-visible');
              // Remove all inline !important styles
              userProfile.style.cssText = '';
              // Force hide with new inline styles
              userProfile.style.display = 'none';
              userProfile.style.visibility = 'hidden';
              userProfile.style.opacity = '0';
              console.log('[RedsRacing Auth] Profile dropdown hidden on sign-out');
            }
            if (mobileUserProfile) {
              mobileUserProfile.classList.add('hidden');
              mobileUserProfile.removeAttribute('data-auth-visible');
              // Remove all inline !important styles
              mobileUserProfile.style.cssText = '';
              mobileUserProfile.style.display = 'none';
              mobileUserProfile.style.visibility = 'hidden';
              mobileUserProfile.style.opacity = '0';
            }
            if (loginBtn) {
              loginBtn.classList.remove('hidden');
              loginBtn.style.display = '';
            }
            if (mobileLoginBtn) {
              mobileLoginBtn.classList.remove('hidden');
              mobileLoginBtn.style.display = '';
            }
            unmountLoggedOutButton();
            hideAdminConsoleLinks();
            try { localStorage.removeItem('rr_user_role'); } catch(_) {}
          };

          if (user) {
            if (pendingSignOutTimer) {
              clearTimeout(pendingSignOutTimer);
              pendingSignOutTimer = null;
            }
            console.log('[RedsRacing Auth] User signed in:', user.email);
            document.body.setAttribute('data-auth', 'signed-in');
            localStorage.setItem('rr_auth_uid', user.uid);
            
            // Optional auth debug toast (opt-in only — overlaps mobile menu tabs otherwise)
            try {
              const dbg = new URLSearchParams(window.location.search).has('rr_debug')
                || localStorage.getItem('rr_debug') === '1';
              if (dbg) {
                let debugDiv = document.getElementById('auth-debug-status');
                if (!debugDiv) {
                  debugDiv = document.createElement('div');
                  debugDiv.id = 'auth-debug-status';
                  debugDiv.style.cssText = 'position:fixed;top:80px;right:10px;background:#22c55e;color:#000;padding:8px 12px;border-radius:8px;z-index:99999;font-size:12px;font-weight:bold;';
                  debugDiv.textContent = '✓ Logged in as ' + (user.email || 'User');
                  document.body.appendChild(debugDiv);
                  setTimeout(() => { if (debugDiv.parentNode) debugDiv.parentNode.removeChild(debugDiv); }, 5000);
                }
              } else {
                const stale = document.getElementById('auth-debug-status');
                if (stale && stale.parentNode) stale.parentNode.removeChild(stale);
              }
            } catch (_) {}
            
            // CSS will handle visibility via body[data-auth="signed-in"] rules
            // Just set attributes and let CSS take over
            unmountLoggedOutButton();
            
            if (userProfile) {
              userProfile.classList.remove('hidden');
              userProfile.setAttribute('data-auth-visible', 'true');
              // Force display with inline styles using setProperty with !important
              userProfile.style.setProperty('display', 'flex', 'important');
              userProfile.style.setProperty('visibility', 'visible', 'important');
              userProfile.style.setProperty('opacity', '1', 'important');
              userProfile.style.setProperty('pointer-events', 'auto', 'important');
              userProfile.style.setProperty('position', 'relative', 'important');
              console.log('[RedsRacing Auth] Profile dropdown enabled with !important styles');
            } else {
              // Only log warning if not on admin/dashboard pages (which have their own nav)
              const isAdminPage = window.location.pathname.includes('admin') || 
                                 window.location.pathname.includes('dashboard') ||
                                 window.location.pathname.includes('login') ||
                                 window.location.pathname.includes('signup');
              if (!isAdminPage && !skipWebAuthChrome()) {
                console.warn('[RedsRacing Auth] #user-profile element not found on:', window.location.pathname);
                console.warn('[RedsRacing Auth] This page may be missing the profile dropdown HTML');
              }
            }
            
            if (mobileUserProfile) {
              mobileUserProfile.classList.remove('hidden');
              mobileUserProfile.setAttribute('data-auth-visible', 'true');
              // Force display with inline styles using setProperty with !important
              mobileUserProfile.style.setProperty('display', 'block', 'important');
              mobileUserProfile.style.setProperty('visibility', 'visible', 'important');
              mobileUserProfile.style.setProperty('opacity', '1', 'important');
              mobileUserProfile.style.setProperty('pointer-events', 'auto', 'important');
            }
            
            if (loginBtn) {
              loginBtn.classList.add('hidden');
              loginBtn.style.display = 'none';
            }
            
            if (mobileLoginBtn) {
              mobileLoginBtn.classList.add('hidden');
              mobileLoginBtn.style.display = 'none';
            }
            
            // Ultra-aggressive retry to ensure visibility
            setTimeout(() => {
              if (userProfile) {
                userProfile.style.setProperty('display', 'flex', 'important');
                userProfile.style.setProperty('visibility', 'visible', 'important');
                userProfile.style.setProperty('opacity', '1', 'important');
                console.log('[RedsRacing Auth] Retry 1: Profile forced visible');
              }
              if (mobileUserProfile) {
                mobileUserProfile.style.setProperty('display', 'block', 'important');
                mobileUserProfile.style.setProperty('visibility', 'visible', 'important');
                mobileUserProfile.style.setProperty('opacity', '1', 'important');
              }
            }, 100);
            setTimeout(() => {
              if (userProfile) {
                userProfile.style.setProperty('display', 'flex', 'important');
                userProfile.style.setProperty('visibility', 'visible', 'important');
                userProfile.style.setProperty('opacity', '1', 'important');
                console.log('[RedsRacing Auth] Retry 2: Profile forced visible');
              }
              if (mobileUserProfile) {
                mobileUserProfile.style.setProperty('display', 'block', 'important');
                mobileUserProfile.style.setProperty('visibility', 'visible', 'important');
                mobileUserProfile.style.setProperty('opacity', '1', 'important');
              }
            }, 500);
            const name = user.displayName || user.email || 'Driver';
            if (userNameEl) userNameEl.textContent = name;
            if (mobileUserNameEl) mobileUserNameEl.textContent = name;
            // Check admin role and show/hide admin-console links accordingly
            checkAdminRole(user);
            async function multiSignOut() {
              try {
                const { safeSignOut } = await import('./assets/js/auth-utils.js');
                await safeSignOut();
                return;
              } catch (_) {}
              // Fallback if auth-utils fails to load
              try {
                localStorage.removeItem('rr_auth_uid');
                localStorage.removeItem('rr_user_name');
                localStorage.removeItem('rr_user_role');
                localStorage.removeItem('rr_guest_ok');
                localStorage.removeItem('redsracing_user');
              } catch (_) {}
              try { if (window.FirebaseAuthBridge) window.FirebaseAuthBridge.clearAllAuth(); } catch (_) {}
              try { window.webkit?.messageHandlers?.redsRacingAuth?.postMessage?.({ action: "clear" }); } catch (_) {}
              try { await auth.signOut(); } catch (_) {}
              try {
                const core = await import('./assets/js/firebase-core.js');
                try { await core.getFirebaseAuth().signOut(); } catch (_) {}
              } catch (_) {}
            }
            if (logoutBtn) {
              logoutBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                await multiSignOut();
                window.location.href = rrPostLogoutHome();
              });
            }
            if (mobileLogoutBtn) {
              mobileLogoutBtn.addEventListener('click', async (e) => {
                e.preventDefault();
                await multiSignOut();
                window.location.href = rrPostLogoutHome();
              });
            }
          } else {
            const hasAuthMarker = !!localStorage.getItem('rr_auth_uid');
            if (hasAuthMarker) {
              if (!pendingSignOutTimer) {
                console.log('[RedsRacing Auth] Auth marker present, delaying sign-out UI.');
                pendingSignOutTimer = setTimeout(() => {
                  if (!auth.currentUser) {
                    applySignedOutState();
                  }
                  pendingSignOutTimer = null;
                }, 3000);
              }
              return;
            }

            applySignedOutState();
          }
        } catch (err) {
          console.error('[RedsRacing Auth] handleAuth error:', err);
        }
      };
        
        // Run immediately if DOM is ready, otherwise wait
        if (document.readyState === 'loading') {
          document.addEventListener('DOMContentLoaded', handleAuth);
        } else {
        handleAuth();
        }
      }, (error) => {
        console.error('[RedsRacing Auth] Auth listener error:', error);
      });
      } // Close the auth listener active check
    } catch (err) {
      console.error('[RedsRacing Auth] ===== INIT FAILED =====', err);
      console.error('[RedsRacing Auth] Error stack:', err.stack);
    }
    console.log('[RedsRacing Auth] ===== INIT COMPLETE =====');
  })();

  // ===== Admin-console link visibility (admin-only) =====
  // Hide all admin-console links on the page (called by default and on sign-out)
  function hideAdminConsoleLinks() {
    // Don't hide links if we're on the admin console page itself
    if (window.location.pathname.includes('admin-console')) return;
    document.querySelectorAll('a[href*="admin-console"]').forEach(function(link) {
      if (link.id === 'login-btn' || link.id === 'mobile-login-btn') return;
      link.setAttribute('hidden', '');
      link.style.display = 'none';
    });
  }

  // Check user role; show admin-console links only for admin/owner (canonical admin)
  async function checkAdminRole(user) {
    if (!user) { hideAdminConsoleLinks(); return; }
    if (window.location.pathname.includes('admin-console')) return;
    try {
      const { resolveAppRoleForUser, isAdminAppRole, APP_ROLE } = await import('./assets/js/roles.js');
      const appRole = await resolveAppRoleForUser(user, { forceTokenRefresh: false });
      try { localStorage.setItem('rr_user_role', appRole); } catch (_) {}
      try {
        if (window._rrApplyRoleTheme) {
          var themeKey = appRole === APP_ROLE.ADMIN ? 'admin' : appRole === APP_ROLE.CREW ? 'crew' : 'fan';
          window._rrApplyRoleTheme(themeKey);
        }
      } catch (_) {}
      if (isAdminAppRole(appRole)) {
        document.querySelectorAll('a[href*="admin-console"]').forEach(function(link) {
          link.removeAttribute('hidden');
          link.style.display = '';
        });
        console.log('[RedsRacing Auth] Admin role confirmed — admin links visible');
      } else {
        hideAdminConsoleLinks();
        console.log('[RedsRacing Auth] Non-admin role — admin links hidden');
      }
    } catch (err) {
      console.warn('[RedsRacing Auth] Admin role check failed:', err);
      hideAdminConsoleLinks();
    }
  }

  var sidebarHoverMenu = null;
  var sidebarCloseTimer = null;

  function closeMenu(menu) {
    if (!menu) return;
    menu.classList.add('hidden');
    menu.setAttribute('aria-hidden', 'true');
    try {
      menu.style.display = 'none';
      menu.style.visibility = 'hidden';
      menu.style.opacity = '0';
    } catch (_) {}
    var toggle = menu.previousElementSibling;
    if (toggle && toggle.setAttribute) toggle.setAttribute('aria-expanded', 'false');
  }

  function closeSiblingMenus(menu) {
    document.querySelectorAll('header .dropdown-menu, header .dropdown-menu-nested').forEach(function (other) {
      if (menu && (other === menu || menu.contains(other) || other.contains(menu))) return;
      closeMenu(other);
    });
  }

  function hideAllDropdowns() {
    sidebarHoverMenu = null;
    document.querySelectorAll('.dropdown-menu, .dropdown-menu-nested, .modern-dropdown').forEach(function (menu) {
      closeMenu(menu);
    });
  }

  function showMenu(menu) {
    if (!menu) return;
    menu.classList.remove('hidden');
    menu.removeAttribute('aria-hidden');
    try {
      menu.style.display = 'block';
      menu.style.visibility = 'visible';
      menu.style.opacity = '1';
    } catch (_) {}
  }

  function toggleMenu(button, menu) {
    if (!menu) return;
    const hidden = menu.classList.contains('hidden');
    hideAllDropdowns();
    if (hidden) showMenu(menu);
    if (button) button.setAttribute('aria-expanded', String(hidden));
  }

  function initDropdowns() {
    // Hide all menus on load
    hideAllDropdowns();

    // Event delegation: toggle dropdown menus on click
    // Use capture=true to ensure we get the event even if other handlers stopPropagation
    document.addEventListener('click', (e) => {
      const toggleBtn = e.target.closest('.dropdown-toggle');
      const nestedToggleBtn = e.target.closest('.dropdown-nested-toggle');
      const insideMenu = e.target.closest('.dropdown-menu');

      // Handle nested dropdown toggle
      if (nestedToggleBtn) {
        e.preventDefault();
        e.stopPropagation();
        const nestedMenu = nestedToggleBtn.nextElementSibling;
        if (nestedMenu && nestedMenu.classList.contains('dropdown-menu-nested')) {
          const wasHidden = nestedMenu.classList.contains('hidden');
          closeSiblingMenus(wasHidden ? nestedMenu : null);
          if (wasHidden) showMenu(nestedMenu);
          sidebarHoverMenu = wasHidden ? nestedMenu : null;
        }
        return;
      }

      if (toggleBtn) {
        e.preventDefault();
        e.stopPropagation();
        const menu = toggleBtn.nextElementSibling;
        if (menu && menu.classList.contains('dropdown-menu')) {
          const wasHidden = menu.classList.contains('hidden');
          closeSiblingMenus(wasHidden ? menu : null);
          if (wasHidden) {
            showMenu(menu);
            toggleBtn.setAttribute('aria-expanded', 'true');
            sidebarHoverMenu = menu;
          } else {
            closeMenu(menu);
            sidebarHoverMenu = null;
          }
        }
        return;
      }

      // Outside click (not inside any dropdown) closes everything
      if (!insideMenu) {
        hideAllDropdowns();
        // Also hide nested menus
        document.querySelectorAll('.dropdown-menu-nested').forEach((m) => {
          m.classList.add('hidden');
        });
      }
    }, true);

    // Close on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        hideAllDropdowns();
      }
    });

    bindSidebarHover();
  }

  function sidebarDropMenu(node) {
    var drop = node && node.closest ? node.closest('header .dropdown') : null;
    if (!drop || drop.id === 'user-profile') return null;
    return drop.querySelector(':scope > .dropdown-menu, :scope > .dropdown-menu-nested');
  }

  function bindSidebarHover() {
    var header = document.querySelector('header');
    if (!header || header.dataset.rrMenuHover) return;
    header.dataset.rrMenuHover = '1';
    var finePointer = window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

    if (finePointer) {
      header.addEventListener('mouseover', function (event) {
        var menu = sidebarDropMenu(event.target);
        if (!menu) return;
        if (sidebarCloseTimer) clearTimeout(sidebarCloseTimer);
        if (menu === sidebarHoverMenu) return;
        closeSiblingMenus(menu);
        showMenu(menu);
        sidebarHoverMenu = menu;
      });
    }

    header.addEventListener('mouseleave', function () {
      if (sidebarCloseTimer) clearTimeout(sidebarCloseTimer);
      sidebarCloseTimer = setTimeout(function () {
        hideAllDropdowns();
      }, 160);
    });
  }

  function initMobileMenu() {
    // Tabbed mobile menu owns the hamburger on pages that load it.
    if (window.__rrMobileTabsMenu || document.getElementById('mobile-menu-tabs') || document.querySelector('script[src*="mobile-menu-tabs"]')) {
      const classic = document.getElementById('mobile-menu');
      if (classic) {
        classic.classList.add('hidden');
        classic.setAttribute('hidden', 'true');
        classic.style.display = 'none';
      }
      try { document.documentElement.classList.add('rr-has-mobile-tabs'); } catch (_) {}
      return;
    }

    const btn = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    if (!btn || !mobileMenu) return;

    // Make mobile menu visible and functional
    mobileMenu.classList.add('hidden'); // Start hidden

    function openMenu() {
      mobileMenu.classList.remove('hidden');
      try { document.body.style.overflow = 'hidden'; } catch (_) {}
      try { document.documentElement.classList.add('rr-mobile-menu-open'); } catch (_) {}
      btn.setAttribute('aria-expanded', 'true');
    }
    function closeMenu() {
      mobileMenu.classList.add('hidden');
      try { document.body.style.overflow = ''; } catch (_) {}
      try { document.documentElement.classList.remove('rr-mobile-menu-open'); } catch (_) {}
      btn.setAttribute('aria-expanded', 'false');
    }

    // Inject a close control once for full-screen drawer UX
    if (!mobileMenu.querySelector('[data-rr-mobile-close]')) {
      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.setAttribute('data-rr-mobile-close', '1');
      closeBtn.setAttribute('aria-label', 'Close menu');
      closeBtn.innerHTML = '&times;';
      closeBtn.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top,0px));right:14px;z-index:10060;width:44px;height:44px;border-radius:9999px;border:1px solid rgba(239,68,68,0.45);background:rgba(127,29,29,0.55);color:#fecaca;font-size:1.6rem;line-height:1;display:flex;align-items:center;justify-content:center;';
      closeBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeMenu();
      });
      mobileMenu.appendChild(closeBtn);
    }
    
    // Mobile menu toggle functionality
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (mobileMenu.classList.contains('hidden')) openMenu();
      else closeMenu();
    });
    
    // Close mobile menu when clicking outside
    document.addEventListener('click', (e) => {
      if (!mobileMenu.contains(e.target) && !btn.contains(e.target)) {
        closeMenu();
      }
    });
    
    // Initialize mobile accordion content
    const accordionContents = mobileMenu.querySelectorAll('.mobile-accordion-content');
    accordionContents.forEach(content => {
      content.style.maxHeight = '0';
      content.style.overflow = 'hidden';
      content.style.transition = 'max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
    });
    
    // Mobile accordion functionality
    const accordions = mobileMenu.querySelectorAll('.mobile-accordion');
    accordions.forEach(accordion => {
      accordion.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const content = accordion.nextElementSibling;
        const icon = accordion.querySelector('.accordion-icon');
        
        if (content && content.classList.contains('mobile-accordion-content')) {
          // Initialize content for CSS transitions
          content.style.overflow = 'hidden';
          content.style.transition = 'max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
          
          const isCurrentlyOpen = accordion.classList.contains('active');
          const currentMaxHeight = content.style.maxHeight;
          const isCurrentlyHidden = !isCurrentlyOpen || currentMaxHeight === '0px' || currentMaxHeight === '';
            
          // Close other accordions
          accordions.forEach(otherAccordion => {
            if (otherAccordion !== accordion) {
              const otherContent = otherAccordion.nextElementSibling;
              const otherIcon = otherAccordion.querySelector('.accordion-icon');
              if (otherContent) {
                otherContent.style.maxHeight = '0';
                otherAccordion.classList.remove('active');
                if (otherIcon) {
                  otherIcon.style.transform = 'rotate(0deg)';
                }
              }
            }
          });
          
          // Toggle current accordion
          if (isCurrentlyHidden) {
            accordion.classList.add('active');
            content.style.maxHeight = Math.max(content.scrollHeight, 2000) + 'px';
            content.style.overflow = 'visible';
            if (icon) {
              icon.style.transform = 'rotate(180deg)';
            }
          } else {
            accordion.classList.remove('active');
            content.style.maxHeight = '0';
            content.style.overflow = 'hidden';
            if (icon) {
              icon.style.transform = 'rotate(0deg)';
            }
          }
        }
      });
    });
    
    // Close mobile menu when clicking on navigation links
    const navLinks = mobileMenu.querySelectorAll('a');
    navLinks.forEach(link => {
      link.addEventListener('click', () => {
        closeMenu();
      });
    });
  }

  // Add real-time clock for mobile app
  function initClock() {
    const clockElement = document.getElementById('mobile-clock');
    if (clockElement) {
      function updateClock() {
        const now = new Date();
        const timeString = now.toLocaleTimeString('en-US', {
          hour12: true,
          hour: 'numeric',
          minute: '2-digit'
        });
        clockElement.textContent = timeString;
      }
      
      // Update immediately and then every second
      updateClock();
      setInterval(updateClock, 1000);
    }
  }

  async function initSentryGlobal() {
    try {
      const { initSentry } = await import('/assets/js/sentry-init.js');
      await initSentry();
    } catch (_) {}
  }

  async function logClientError(evt) {
    // Rich tracker owns client_logs writes (file/line/stack). Skip thin duplicate.
    if (window.__rrErrorTrackerActive || window.logError) return;
    try {
      // Throttle to max 1 write per 8s to avoid floods
      const now = Date.now();
      const last = window.__rr_last_log_ts || 0;
      if (now - last < 8000) return;
      window.__rr_last_log_ts = now;

      const { getFirestore, collection, addDoc, serverTimestamp } = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore.js');
      const { getAuth } = await import('https://www.gstatic.com/firebasejs/9.22.0/firebase-auth.js');
      const auth = getAuth();
      const db = getFirestore();

      const isErrorEvent = evt instanceof ErrorEvent;
      const isPromiseRejection = evt && evt.type === 'unhandledrejection';
      const errorObj = isPromiseRejection ? (evt.reason || {}) : (isErrorEvent ? (evt.error || {}) : evt);
      const message = (errorObj && (errorObj.message || String(errorObj))) || (evt && evt.message) || 'Unknown front-end error';
      const stack = (errorObj && errorObj.stack) || null;
      const filename = isErrorEvent ? (evt.filename || null) : null;
      const lineno = isErrorEvent ? (evt.lineno || 0) : 0;
      const colno = isErrorEvent ? (evt.colno || 0) : 0;

      const payload = {
        level: 'error',
        errorType: (errorObj && errorObj.name) || 'Error',
        message,
        stack,
        source: filename || ((location && location.href) || null),
        lineno,
        colno,
        location: filename && lineno ? String(filename).split('/').pop() + ':' + lineno + (colno ? ':' + colno : '') : 'Location unknown',
        page: (location && location.pathname) || null,
        fullUrl: (location && location.href) || null,
        userAgent: (navigator && navigator.userAgent) || null,
        uid: auth?.currentUser?.uid || null,
        email: auth?.currentUser?.email || null,
        userId: auth?.currentUser?.uid || localStorage.getItem('rr_auth_uid') || 'anonymous',
        createdAt: serverTimestamp(),
        serverTimestamp: serverTimestamp(),
      };
      await addDoc(collection(db, 'client_logs'), payload);
    } catch (_) {}
  }

  function upgradeNavMenus() {
    try {
      console.log('[RedsRacing] Upgrading navigation menus...');
      // Desktop: Drivers dropdown -> ensure nested structure
      const dropdownToggles = document.querySelectorAll('nav .dropdown-toggle');
      console.log('[RedsRacing] Found', dropdownToggles.length, 'dropdown toggles');
      
      dropdownToggles.forEach((btn) => {
        const label = (btn.textContent || '').toLowerCase();
        const menu = btn.nextElementSibling;
        if (!menu) return;
        
        // Skip user profile dropdown - don't upgrade it
        const isProfileDropdown = btn.closest('#user-profile') || btn.closest('#auth-section') || btn.id === 'account-toggle-loggedout';
        if (isProfileDropdown) return;
        
        // Normalize menus to be visible only on toggle
        menu.classList.add('dropdown-menu');
        menu.classList.add('modern-dropdown');

        if (label.includes('drivers')) {
          console.log('[RedsRacing] Upgrading Drivers desktop menu');
          menu.innerHTML = `
              <div class="relative dropdown-nested">
                <button class="dropdown-item dropdown-nested-toggle flex items-center justify-between w-full">
                  <span>Jon Kirsch #8</span>
                  <i class="fas fa-chevron-right ml-2 text-xs"></i>
                </button>
                <div class="dropdown-menu-nested modern-dropdown hidden">
                  <a href="jon.html" class="dropdown-item">Profile</a>
                  <a href="gallery.html" class="dropdown-item">Gallery</a>
                  <a href="jon-results.html" class="dropdown-item">Race Results</a>
                  <a href="jons.html" class="dropdown-item">K1 Karting Archive</a>
                </div>
              </div>
              <div class="relative dropdown-nested">
                <button class="dropdown-item dropdown-nested-toggle flex items-center justify-between w-full">
                  <span>Jonny Kirsch #88</span>
                  <i class="fas fa-chevron-right ml-2 text-xs"></i>
                </button>
                <div class="dropdown-menu-nested modern-dropdown hidden">
                  <a href="jonny.html" class="dropdown-item">Profile</a>
                  <a href="jonny-gallery.html" class="dropdown-item">Gallery</a>
                  <a href="jonny-results.html" class="dropdown-item">Race Results</a>
                </div>
              </div>
              <a href="legends.html" class="dropdown-item">Team Legends</a>
          `;
          console.log('[RedsRacing] Drivers desktop menu upgraded successfully');
        }
        if (label.includes('racing')) {
          console.log('[RedsRacing] Upgrading Racing desktop menu');
          menu.innerHTML = `
            <a href="live.html" class="dropdown-item">Live Race</a>
            <a href="next-race.html" class="dropdown-item">Next Race Hub</a>
            <a href="schedule.html" class="dropdown-item">Schedule</a>
            <a href="stats.html" class="dropdown-item">Season Stats</a>
            <a href="recaps.html" class="dropdown-item">Race Recaps</a>
            <a href="leaderboard.html" class="dropdown-item">Leaderboard</a>
            <a href="tracks.html" class="dropdown-item">Track Guides</a>
            <a href="videos.html" class="dropdown-item">Videos</a>
          `;
        }
        if (label.includes('community')) {
          console.log('[RedsRacing] Upgrading Community desktop menu');
          menu.innerHTML = `
            <a href="predictions.html" class="dropdown-item">Predictions</a>
            <a href="fan-wall.html" class="dropdown-item">Fan Wall</a>
            <a href="qna.html" class="dropdown-item">Q&amp;A</a>
            <a href="feedback.html" class="dropdown-item">Feedback</a>
            <a href="about.html" class="dropdown-item">About Us</a>
            <a href="contact.html" class="dropdown-item">Contact</a>
            <a href="racing-guide.html" class="dropdown-item">Racing Guide</a>
            <a href="sponsorship.html" class="dropdown-item">Sponsorship</a>
          `;
        }
      });

      // Mobile: Drivers accordion -> ensure nested structure
      const mobileMenu = document.getElementById('mobile-menu');
      console.log('[RedsRacing] Mobile menu found:', !!mobileMenu);
      if (mobileMenu) {
        const mobileAccordions = Array.from(mobileMenu.querySelectorAll('.mobile-accordion'));
        console.log('[RedsRacing] Found', mobileAccordions.length, 'mobile accordions');
        mobileAccordions.forEach(acc => {
          const label = (acc.textContent || '').toLowerCase();
          const content = acc.nextElementSibling;
          if (!content || !content.classList.contains('mobile-accordion-content')) return;
          if (label.includes('drivers')) {
            console.log('[RedsRacing] Upgrading Drivers mobile menu');
            content.innerHTML = `
              <button class="mobile-accordion mobile-accordion-nested">
                <span>Jon Kirsch #8</span><i class="fas fa-chevron-down accordion-icon"></i>
              </button>
              <div class="mobile-accordion-content mobile-accordion-content-nested">
                <a href="jon.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Profile</a>
                <a href="gallery.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Gallery</a>
                <a href="jon-results.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Race Results</a>
                <a href="jons.html" class="mobile-nav-subitem mobile-nav-subitem-nested">K1 Karting Archive</a>
              </div>
              <button class="mobile-accordion mobile-accordion-nested">
                <span>Jonny Kirsch #88</span><i class="fas fa-chevron-down accordion-icon"></i>
              </button>
              <div class="mobile-accordion-content mobile-accordion-content-nested">
                <a href="jonny.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Profile</a>
                <a href="jonny-gallery.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Gallery</a>
                <a href="jonny-results.html" class="mobile-nav-subitem mobile-nav-subitem-nested">Race Results</a>
              </div>
              <a href="legends.html" class="mobile-nav-subitem">Team Legends</a>
            `;
            console.log('[RedsRacing] Drivers mobile menu upgraded successfully');
          }
          if (label.includes('racing')) {
            console.log('[RedsRacing] Upgrading Racing mobile menu');
            content.innerHTML = `
              <a href="live.html" class="mobile-nav-subitem">Live Race</a>
              <a href="next-race.html" class="mobile-nav-subitem">Next Race Hub</a>
              <a href="schedule.html" class="mobile-nav-subitem">Schedule</a>
              <a href="stats.html" class="mobile-nav-subitem">Season Stats</a>
              <a href="recaps.html" class="mobile-nav-subitem">Race Recaps</a>
              <a href="leaderboard.html" class="mobile-nav-subitem">Leaderboard</a>
              <a href="tracks.html" class="mobile-nav-subitem">Track Guides</a>
              <a href="videos.html" class="mobile-nav-subitem">Videos</a>
            `;
          }
          if (label.includes('community')) {
            console.log('[RedsRacing] Upgrading Community mobile menu');
            content.innerHTML = `
              <a href="predictions.html" class="mobile-nav-subitem">Predictions</a>
              <a href="fan-wall.html" class="mobile-nav-subitem">Fan Wall</a>
              <a href="qna.html" class="mobile-nav-subitem">Q&amp;A</a>
              <a href="feedback.html" class="mobile-nav-subitem">Feedback</a>
              <a href="about.html" class="mobile-nav-subitem">About Us</a>
              <a href="contact.html" class="mobile-nav-subitem">Contact</a>
              <a href="racing-guide.html" class="mobile-nav-subitem">Racing Guide</a>
              <a href="sponsorship.html" class="mobile-nav-subitem">Sponsorship</a>
            `;
          }
        });
      }
      quietNavLabels();
      console.log('[RedsRacing] Navigation upgrade complete');
      
      // Re-initialize mobile menu to handle dynamically added nested accordions
      initMobileMenuNested();
    } catch (err) {
      console.error('[RedsRacing] Error upgrading navigation:', err);
    }
  }
  
  // Handle nested mobile accordions after dynamic menu upgrade
  function initMobileMenuNested() {
    const mobileMenu = document.getElementById('mobile-menu');
    if (!mobileMenu) return;
    
    // Initialize nested accordion content
    const nestedContents = mobileMenu.querySelectorAll('.mobile-accordion-content-nested');
    nestedContents.forEach(content => {
      content.style.maxHeight = '0';
      content.style.overflow = 'hidden';
      content.style.transition = 'max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
    });
    
    // Nested accordion functionality
    const nestedAccordions = mobileMenu.querySelectorAll('.mobile-accordion-nested');
    console.log('[RedsRacing] Found', nestedAccordions.length, 'nested mobile accordions');
    
    nestedAccordions.forEach(accordion => {
      // Remove old listeners to avoid duplicates
      const newAccordion = accordion.cloneNode(true);
      accordion.parentNode.replaceChild(newAccordion, accordion);
      
      newAccordion.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        
        const content = newAccordion.nextElementSibling;
        const icon = newAccordion.querySelector('.accordion-icon');
        
        if (content && content.classList.contains('mobile-accordion-content-nested')) {
          content.style.overflow = 'hidden';
          content.style.transition = 'max-height 0.3s cubic-bezier(0.4, 0, 0.2, 1)';
          
          const isCurrentlyOpen = newAccordion.classList.contains('active');
          const currentMaxHeight = content.style.maxHeight;
          const isCurrentlyHidden = !isCurrentlyOpen || currentMaxHeight === '0px' || currentMaxHeight === '';
          
          // Close other nested accordions
          nestedAccordions.forEach(otherAccordion => {
            if (otherAccordion !== newAccordion) {
              const otherContent = otherAccordion.nextElementSibling;
              const otherIcon = otherAccordion.querySelector('.accordion-icon');
              if (otherContent && otherContent.classList.contains('mobile-accordion-content-nested')) {
                otherContent.style.maxHeight = '0';
                otherAccordion.classList.remove('active');
                if (otherIcon) {
                  otherIcon.style.transform = 'rotate(0deg)';
                }
              }
            }
          });
          
          // Toggle current nested accordion
          if (isCurrentlyHidden) {
            newAccordion.classList.add('active');
            content.style.maxHeight = content.scrollHeight + 'px';
            if (icon) {
              icon.style.transform = 'rotate(180deg)';
            }
            
            // Update parent accordion height to accommodate nested content
            const parentContent = newAccordion.closest('.mobile-accordion-content');
            if (parentContent) {
              setTimeout(() => {
                parentContent.style.maxHeight = parentContent.scrollHeight + 'px';
              }, 50);
            }
          } else {
            newAccordion.classList.remove('active');
            content.style.maxHeight = '0';
            if (icon) {
              icon.style.transform = 'rotate(0deg)';
            }
            
            // Update parent accordion height
            const parentContent = newAccordion.closest('.mobile-accordion-content');
            if (parentContent) {
              setTimeout(() => {
                parentContent.style.maxHeight = parentContent.scrollHeight + 'px';
              }, 350);
            }
          }
        }
      });
    });
    
    console.log('[RedsRacing] Nested mobile accordion initialization complete');
  }
  
  // Make it globally available for debugging
  window.upgradeNavMenus = upgradeNavMenus;

  /** True for phone/tablet browser viewports (not the native WebView shell). */
  function isMobileBrowserViewport() {
    if (document.documentElement.classList.contains('rr-native-app')) return false;
    if (!window.matchMedia) return true;
    return window.matchMedia('(max-width: 1023.98px)').matches;
  }

  function pinHamburgerLeft(nav, btn) {
    if (btn.parentElement && btn.parentElement !== nav) {
      nav.insertBefore(btn, nav.firstChild);
      return;
    }
    if (nav.firstElementChild !== btn) nav.insertBefore(btn, nav.firstChild);
  }

  function hideAuthOnMobileHeader() {
    const auth = document.getElementById('admin-top-auth');
    if (!auth) return;
    auth.classList.add('hidden', 'md:flex');
  }

  function trailClockOnHeader(nav) {
    const clock = document.getElementById('mobile-clock');
    if (!clock) return;
    if (clock.parentElement === nav) {
      clock.style.marginLeft = 'auto';
    } else if (clock.parentElement) {
      clock.parentElement.style.marginLeft = 'auto';
    }
  }

  /** Put hamburger on the left of the header on mobile web; keep brand truncating. */
  function normalizeMobileHeader() {
    try {
      if (!isMobileBrowserViewport()) return;
      const nav = document.querySelector('header nav');
      const btn = document.getElementById('mobile-menu-button') || document.getElementById('mobile-menu-toggle');
      if (!nav || !btn) return;
      pinHamburgerLeft(nav, btn);
      hideAuthOnMobileHeader();
      trailClockOnHeader(nav);
    } catch (_) {}
  }

  function ready() {
    try { normalizeSignIn(); } catch (_) {}
    try { hideAdminConsoleLinks(); } catch (_) {} // Hide admin links by default until role verified
    try { upgradeNavMenus(); } catch (_) {}
    try { quietNavLabels(); } catch (_) {}
    try { normalizeMobileHeader(); } catch (_) {}
    try { initDropdowns(); } catch (_) {}
    try { initMobileMenu(); } catch (_) {}
    try { initClock(); } catch (_) {}
    // Initialize Sentry (error monitoring, tracing, profiling, replay) if DSN present
    try { initSentryGlobal(); } catch (_) {}
    // Global frontend error fallback to Firestore
    try {
      window.addEventListener('error', logClientError);
      window.addEventListener('unhandledrejection', logClientError);
    } catch (_) {}
    // Load role theme system on every page
    try {
      if (!document.getElementById('rr-theme-script')) {
        var s = document.createElement('script');
        s.id = 'rr-theme-script';
        s.src = 'assets/js/role-theme.js';
        document.head.appendChild(s);
      }
    } catch (_) {}

    // Load the site-wide AdSense auto-injection once. It self-skips on
    // auth/admin/dashboard paths via its internal deny-list.
    try {
      if (!document.getElementById('rr-ads-inject-script')) {
        var ads = document.createElement('script');
        ads.id = 'rr-ads-inject-script';
        ads.src = 'assets/js/ads-inject.js';
        ads.defer = true;
        document.head.appendChild(ads);
      }
    } catch (_) {}

    try {
      window.addEventListener('resize', function () {
        try { normalizeMobileHeader(); } catch (_) {}
      });
    } catch (_) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', ready);
  } else {
    ready();
  }
  
  // Android WebView sometimes needs extra time - retry upgrade after delay
  setTimeout(() => {
    try { upgradeNavMenus(); } catch (_) {}
  }, 100);
  
  setTimeout(() => {
    try { upgradeNavMenus(); } catch (_) {}
  }, 500);
})();
