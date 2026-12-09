// Google Analytics 4 for harakah.si: website engagement only. scripts/build-static.mjs copies this file to
// site/analytics.js and adds <script defer src="/analytics.js"> to the landing, /tool/ and the doc pages (not the 404).
// The hosted tool's real usage (mcp.harakah.si) is counted separately and anonymously in Cloudflare Analytics Engine
// (mcp/, docs/MCP-USAGE.md); nothing here measures or calls it.
//
// - Loads only on https://harakah.si (never localhost, `harakah-fix serve`, *.pages.dev previews or other hosts).
// - Skipped for visitors who send Global Privacy Control or Do Not Track, and for visitors whose time zone is in
//   Europe (the site has no consent banner, so it does not set analytics cookies where consent would be required).
// - Google signals and ad personalization are off; ad storage is denied.
// - page_location keeps only the path and ?lang=; page_referrer keeps a same-origin path or another site's origin.
// - Events go through an allowlist: known names and parameters, short ASCII values only. Code, commands as typed,
//   copied text and email addresses never reach it: copies are reported by which command they were, from a fixed list.
// - Initialises once per page; GA sends the one page view, with the cleaned address.
(function () {
  'use strict';
  var MEASUREMENT_ID = 'G-JKC6J9TEJW';
  var ALLOWED_HOST = 'harakah.si';
  var SEARCH_KEYS = ['q', 's', 'search', 'query', 'keyword'];   // GA's default site-search parameters
  var INIT_KEY = '__harakahAnalyticsInit';
  var EXCLUDED_PATH = /^\/(api|cdn-cgi|functions)(\/|$)/i;
  var CONSENT_ZONES = /^(Europe\/|Atlantic\/(Azores|Canary|Faroe|Madeira|Reykjavik)$|Africa\/Ceuta$|Asia\/(Famagusta|Nicosia)$|Arctic\/Longyearbyen$)/;
  var VALUE = /^[A-Za-z0-9_.:\-]{1,40}$/;
  var S = 'string', N = 'number', B = 'boolean';
  var EVENTS = {
    code_copied: { page_type: S, copy_target: S, method: S },
    mcp_url_copied: { page_type: S, method: S },
    github_clicked: { page_type: S, placement: S, link_type: S },
    external_link_clicked: { page_type: S, placement: S, destination: S },
    tool_cta_clicked: { page_type: S, placement: S, target: S },
    documentation_viewed: { page_type: S, doc: S },
    doc_link_clicked: { page_type: S, doc: S },
    demo_interaction: { page_type: S, action: S, option: S },
    preference_changed: { page_type: S, setting: S, option: S },
    contact_clicked: { page_type: S, placement: S },
    generate_lead: { page_type: S, form_type: S },
    waitlist_error: { page_type: S, reason: S }
  };
  var DOCS = { tool: 1, mcp: 1, privacy: 1, terms: 1, support: 1 };

  function isEligible(w) {
    var loc = w.location || {};
    if (loc.protocol !== 'https:' || loc.hostname !== ALLOWED_HOST) return false;
    if (EXCLUDED_PATH.test(loc.pathname || '/')) return false;
    var nav = w.navigator || {};
    if (nav.globalPrivacyControl === true) return false;
    if (nav.doNotTrack === '1' || nav.doNotTrack === 'yes' || w.doNotTrack === '1') return false;
    var zone = '';
    try { zone = (w.Intl && w.Intl.DateTimeFormat().resolvedOptions().timeZone) || ''; } catch (e) { zone = ''; }
    if (!zone || CONSENT_ZONES.test(zone)) return false;
    return true;
  }

  function cleanLocation(loc) {
    var m = /[?&]lang=(ar|en)(&|$)/.exec(loc.search || '');
    return loc.protocol + '//' + loc.host + (loc.pathname || '/') + (m ? '?lang=' + m[1] : '');
  }

  function cleanReferrer(ref, loc) {
    if (!ref) return '';
    var m = /^(https?:\/\/[^\/?#]+)([^?#]*)/i.exec(ref);
    if (!m) return '';
    var origin = m[1].toLowerCase();
    if (origin === (loc.protocol + '//' + loc.host).toLowerCase()) return origin + (m[2] || '/');
    return origin + '/';
  }

  function cleanParams(name, params) {
    var schema = Object.prototype.hasOwnProperty.call(EVENTS, name) ? EVENTS[name] : null;
    if (!schema) return null;
    var out = {};
    for (var k in params) {
      if (!Object.prototype.hasOwnProperty.call(params, k) || !Object.prototype.hasOwnProperty.call(schema, k)) continue;
      var v = params[k], type = schema[k];
      if (type === N && typeof v === N && isFinite(v)) out[k] = Math.round(v * 100) / 100;
      else if (type === B && typeof v === B) out[k] = v;
      else if (type === S && typeof v === S && VALUE.test(v)) out[k] = v;
    }
    return out;
  }

  // landing, landing_en, tool, mcp, privacy, terms, support, other
  function pageType(pathname) {
    if (pathname === '/' || pathname === '/index.html') return 'landing';
    if (/^\/en\/?$/.test(pathname)) return 'landing_en';
    var m = /^\/([a-z]+)\/?$/.exec(pathname);
    return m && DOCS[m[1]] ? m[1] : 'other';
  }

  // which command a copy was, from a fixed list; never the text itself
  function commandOf(text) {
    var t = String(text || '');
    if (/mcp\.harakah\.si/.test(t)) return 'mcp_url';
    var sub = /harakah-fix(?:er)?\s+(check|fix|gate|doctor|serve|render|init)\b/.exec(t);
    if (sub) return sub[1];
    if (/npm\s+(i|install)\b[^\n]*harakah-fixer/.test(t)) return 'npm_install';
    if (/npx\b[^\n]*harakah/.test(t)) return 'npx_other';
    return '';
  }

  // where on the page a link or button sits
  function placement(el) {
    if (el.closest('footer, .foot')) return 'footer';
    if (el.closest('.final')) return 'final';
    if (el.closest('header')) return 'header';
    if (el.closest('#pro')) return 'pro';
    if (el.closest('.cta')) return 'hero';
    return 'body';
  }

  var w = window;
  w.harakahAnalytics = { isEligible: isEligible, cleanLocation: cleanLocation, cleanReferrer: cleanReferrer, cleanParams: cleanParams, pageType: pageType, commandOf: commandOf };
  if (!isEligible(w)) return;
  if (w[INIT_KEY]) return;
  w[INIT_KEY] = true;

  var loc = w.location, doc = w.document, root = doc.documentElement;
  var page = pageType(loc.pathname || '/');
  w.dataLayer = w.dataLayer || [];
  var gtag = function () { w.dataLayer.push(arguments); };
  w.gtag = w.gtag || gtag;
  gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
  // The cleaned address, referrer and title are set for every hit, not passed to one event: GA otherwise reads the
  // browser's own address for each event and for the page view it sends by itself (it sends one even with
  // send_page_view off). The set has to come before gtag('js'): after it, GA's own page view still carries the full
  // address (test/analytics-network.test.ts, with the real tag, catches that).
  var pv = { page_location: cleanLocation(loc), page_referrer: cleanReferrer(doc.referrer, loc), page_title: doc.title,
    site_language: (root.getAttribute('data-lang') || root.lang) === 'en' ? 'en' : 'ar' };
  gtag('set', pv);
  gtag('js', new Date());
  gtag('config', MEASUREMENT_ID, { allow_google_signals: false, allow_ad_personalization_signals: false });

  function track(name, params) {
    var clean = cleanParams(name, params || {});
    if (!clean) return false;
    clean.page_type = page;
    gtag('event', name, clean);
    return true;
  }
  w.harakahTrack = track;

  if (DOCS[page]) track('documentation_viewed', { doc: page });

  doc.addEventListener('click', function (e) {
    var el = e.target && e.target.closest ? e.target.closest('a, button') : null;
    if (!el) return;
    if (el.hasAttribute('data-copy')) {
      var box = el.parentNode, code = box && box.querySelector ? box.querySelector('code') : null;
      track('code_copied', { copy_target: commandOf(code && code.textContent) || 'other', method: 'button' });
      return;
    }
    var seg = el.closest('.seg, #vt-tabs');
    if (seg && el.tagName === 'BUTTON') {
      var v = el.getAttribute('data-v') || el.getAttribute('data-t') || '';
      if (seg.id === 'lang' || seg.id === 'theme' || seg.id === 'digits') track('preference_changed', { setting: seg.id, option: v });
      else if (seg.hasAttribute('data-pal')) track('preference_changed', { setting: 'palette', option: v });
      else if (seg.id === 'reel' || seg.id === 'pan') track('demo_interaction', { action: seg.id === 'reel' ? 'reel_view' : 'panel_view', option: v });
      else if (seg.id === 'vt-tabs') track('demo_interaction', { action: 'stack_tab', option: v.toLowerCase() });
      return;
    }
    if (el.id === 'vt-flip') { track('demo_interaction', { action: 'fix_toggle', option: el.getAttribute('aria-pressed') === 'true' ? 'fix' : 'show_bug' }); return; }
    if (el.id === 'pp') { track('demo_interaction', { action: 'video_toggle', option: 'press' }); return; }
    if (el.tagName !== 'A') return;
    var href = el.getAttribute('href') || '';
    var where = placement(el);
    if (/^mailto:/i.test(href)) { track('contact_clicked', { placement: where }); return; }
    var gh = /^https:\/\/github\.com\/harakah-si\/harakah(\/(issues|tree|blob))?/i.exec(href);
    if (gh) { track('github_clicked', { placement: where, link_type: gh[2] ? (gh[2].toLowerCase() === 'issues' ? 'issues' : 'source') : 'repo' }); return; }
    if (/^https:\/\/(www\.)?npmjs\.com\//i.test(href)) { track('external_link_clicked', { placement: where, destination: 'npm' }); return; }
    if (/^https:\/\/(x|twitter)\.com\//i.test(href)) { track('external_link_clicked', { placement: where, destination: 'x' }); return; }
    if (/^\/tool\/?(\?|$)/.test(href)) {
      track(el.classList.contains('btn') ? 'tool_cta_clicked' : 'doc_link_clicked',
        el.classList.contains('btn') ? { placement: where, target: 'tool_page' } : { doc: 'tool' });
      return;
    }
    var d = /^\/(mcp|privacy|terms|support)\/?$/.exec(href);
    if (d) track('doc_link_clicked', { doc: d[1] });
  });

  // a command or the connector URL copied by selecting it (the /mcp/ page has no copy buttons)
  doc.addEventListener('copy', function () {
    var sel = '';
    try { sel = String(w.getSelection ? w.getSelection() : ''); } catch (e) { sel = ''; }
    var what = commandOf(sel);
    if (what === 'mcp_url') track('mcp_url_copied', { method: 'selection' });
    else if (what) track('code_copied', { copy_target: what, method: 'selection' });
  });

  // the Pro waitlist: success or failure as the page shows it; never the address
  var form = doc.getElementById('waitlist'), msg = doc.getElementById('wl-msg');
  if (form && msg && w.MutationObserver) {
    var sent = false;
    new w.MutationObserver(function () {
      if (!sent && form.classList.contains('done')) { sent = true; track('generate_lead', { form_type: 'waitlist' }); return; }
      if (msg.classList.contains('err')) track('waitlist_error', { reason: form.querySelector('[aria-invalid="true"]') ? 'invalid' : 'not_saved' });
    }).observe(msg, { attributes: true, attributeFilter: ['class'] });
  }

  // GA's history page views read the full address. While it carries more than ?lang= (a shared link's parameters), a
  // back/forward or #fragment move is not passed on to listeners added after this one (gtag's; the site has none).
  function dirty() { return cleanLocation(w.location) !== w.location.protocol + '//' + w.location.host + (w.location.pathname || '/') + (w.location.search || ''); }
  function hold(e) { if (dirty()) e.stopImmediatePropagation(); }
  if (w.addEventListener) { w.addEventListener('popstate', hold); w.addEventListener('hashchange', hold); }

  // gtag also wraps history.pushState/replaceState and sends a page view with the raw new address. The site never calls
  // them; if anything ever does with an address that carries more than ?lang=, the call goes straight to the browser and
  // gtag's wrapper is skipped. Clean addresses still pass through gtag as usual.
  function dirtyUrl(u) {
    try {
      var x = new w.URL(u == null ? w.location.href : String(u), w.location.href);
      return cleanLocation(x) !== x.protocol + '//' + x.host + (x.pathname || '/') + (x.search || '');
    } catch (e) { return true; }
  }
  var H = w.history;
  ['pushState', 'replaceState'].forEach(function (name) {
    var native = H && H[name];
    if (typeof native !== 'function' || !w.URL) return;
    var outer = null, busy = false;
    function call(s, t, u) {
      if (busy || !outer || dirtyUrl(u)) return native.call(H, s, t, u);
      busy = true;
      try { return outer.call(H, s, t, u); } finally { busy = false; }
    }
    try { Object.defineProperty(H, name, { configurable: true, get: function () { return call; }, set: function (f) { outer = f; } }); } catch (e) { }
  });

  // GA's site search reads these keys from the browser's own address, not from page_location, and sends their values
  // as search_term (the wire test caught an Arabic line in ?q= going out). The site uses none of them, so they leave
  // the address before gtag loads.
  try {
    var q = new w.URLSearchParams(loc.search || ''), dropped = false;
    SEARCH_KEYS.forEach(function (k) { if (q.has(k)) { q.delete(k); dropped = true; } });
    if (dropped && w.history && w.history.replaceState) {
      var rest = q.toString();
      w.history.replaceState(w.history.state, '', (loc.pathname || '/') + (rest ? '?' + rest : '') + (loc.hash || ''));
    }
  } catch (e) { /* an address the browser won't rewrite stays as it is */ }

  var src = 'https://www.googletagmanager.com/gtag/js?id=' + MEASUREMENT_ID;
  if (!doc.querySelector('script[src="' + src + '"]')) {
    var s = doc.createElement('script');
    s.async = true;
    s.src = src;
    doc.head.appendChild(s);
  }
})();
