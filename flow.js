/* PINed flow helper, shared by index.html (wrapper), prototype.html (main) and the two sub pages.
   Pages never navigate on their own: they ask the wrapper's router (PINRouter) to run a transition.
   Opened without the wrapper, they fall back to a plain page load. */
(function () {
  'use strict';
  var URLS = { main: 'prototype.html', 'sub-light': 'sub-light.html', 'sub-dark': 'sub-dark.html' };

  function store(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { /* private mode: flow still works, just without memory */ } return null; }
  function visited() { try { return JSON.parse(store('pined.visited') || '[]'); } catch (e) { return []; } }
  function addVisited(list) {
    if (!list || !list.length) return;
    var s = visited(); list.forEach(function (n) { if (s.indexOf(n) < 0) s.push(n); });
    store('pined.visited', JSON.stringify(s));
  }
  // dest: 'main' | 'sub-light' | 'sub-dark'; o: { theme:'L'|'D', y:number } for main
  function url(dest, o) {
    o = o || {};
    var u = URLS[dest] || dest;
    if (dest === 'main') {
      var p = new URLSearchParams({ nointro: '1', resume: '1', theme: o.theme || 'L', y: String(Math.round(o.y || 0)) });
      var v = visited(); if (v.length) p.set('visited', v.join(','));
      u += '?' + p.toString();
    }
    return u;
  }
  function router() { try { return window.parent !== window && window.parent.PINRouter; } catch (e) { return null; } }
  function go(dest, o) {
    o = o || {};
    addVisited(o.visit);
    var r = router();
    if (r) r.go(dest, o); else location.href = url(dest, o);
  }
  window.PIN_URL = url;
  window.PIN_GO = go;
  window.PIN_VISITED = visited;
  window.PIN_STORE = store;
  // a page tells the wrapper it has drawn its first frame
  // ---------------------------------------------------------------- loading (pin-100 speed pass, 12/09)
  // In the wrapper a page marks <html> data-track in its <head>, and data-hold when the pictures below its first screen
  // should wait (a rule there keeps their backgrounds and masks off). Here the elements on the first screen are found by
  // position (at the resume y on the main page); their pictures are loaded and counted in PIN_LOAD, which the wrapper's
  // loading card shows. Then the hold lifts (data-loaded), the other pictures come, plus PIN_LATER (pictures only set from
  // script), and data-idle tells the wrapper it may fetch the other pages. data-later names elements that can wait even on
  // the first screen (the slides not shown yet). The hold also waits for PIN_READY (the page's fonts), so the pictures
  // further down never take the line from the type. A page opened on its own is left as it was. PIN_LOAD.t keeps the times.
  var DE = document.documentElement, LOADED = {}, LOAD = window.PIN_LOAD = { done: 0, total: 0, t: {} }, after = [], check = function () {};
  function stamp(k) { if (!(k in LOAD.t)) LOAD.t[k] = Math.round(performance.now()); }
  window.PIN_READY = function () { DE.setAttribute('data-ready', '1'); stamp('ready'); check(); };
  var URL_RE = /url\(\s*(["']?)([^"')]+)\1\s*\)/g;
  function tracking() { return DE.hasAttribute('data-track'); }
  function abs(u) { try { return new URL(u, location.href).href; } catch (e) { return u; } }
  window.PIN_HAS = function (u) { return !tracking() || !!LOADED[abs(u)]; };
  window.PIN_AFTER = function (fn) { if (!tracking() || DE.getAttribute('data-loaded') === '1') fn(); else after.push(fn); };
  function urlsOf(el, out) {
    var vals = [el.style && el.style.backgroundImage];   // inline too: a page may hide a picture until its effect is ready
    [null, '::before', '::after'].forEach(function (ps) {
      var cs = getComputedStyle(el, ps); vals.push(cs.backgroundImage, cs.maskImage, cs.webkitMaskImage);
    });
    vals.forEach(function (v) {
      if (v && v !== 'none') v.replace(URL_RE, function (m, q, u) { if (!/^data:/i.test(u)) out[abs(u)] = 1; return m; });
    });
    if (el.tagName === 'IMG') { var s = el.currentSrc || el.src; if (s && !/^data:/i.test(s)) out[abs(s)] = 1; }
  }
  function skip(el) { var t = el.tagName; return t === 'SCRIPT' || t === 'STYLE' || t === 'TEMPLATE' || t === 'NOSCRIPT'; }
  function walk(root, fn, later) {
    for (var c = root.firstElementChild; c; c = c.nextElementSibling) {
      if (skip(c) || (later && c.matches(later))) continue;
      fn(c);
      if (!(c instanceof SVGElement)) walk(c, fn, later);
    }
  }
  function get(u) {
    return LOADED[u] ? Promise.resolve() : new Promise(function (res) {
      var im = new Image(), fin = function () { LOADED[u] = 1; res(); };
      im.onload = fin; im.onerror = fin; im.src = u;
    });
  }
  // the first screen: blocks up to 1.5 screens tall are taken whole, bigger ones on their own and then their children
  function firstScreen() {
    var q = new URLSearchParams(location.search), vh = innerHeight || 1080, sy = scrollY;
    var y0 = q.has('resume') ? (+q.get('y') || 0) : 0, y1 = y0 + vh, later = DE.getAttribute('data-later') || '', picked = [], out = {};
    (function visit(root, fixed) {
      for (var c = root.firstElementChild; c; c = c.nextElementSibling) {
        if (skip(c) || (later && c.matches(later))) continue;
        var r = c.getBoundingClientRect();
        var fx = fixed || (c.offsetParent === null && r.width > 0 && getComputedStyle(c).position === 'fixed');
        var top = r.top + (fx ? y0 : sy), bot = r.bottom + (fx ? y0 : sy);
        var hit = r.width > 0 && r.height > 0 && top < y1 - 1 && bot > y0 + 1;
        if (hit && bot - top <= vh * 1.5) { c.setAttribute('data-now', ''); picked.push([c, 1]); continue; }
        if (hit) { c.setAttribute('data-now-self', ''); picked.push([c, 0]); }
        if (!(c instanceof SVGElement)) visit(c, fx);
      }
    })(document.body, false);
    picked.forEach(function (p) { urlsOf(p[0], out); if (p[1]) walk(p[0], function (k) { urlsOf(k, out); }, later); });
    return Object.keys(out);
  }
  function idle() {
    var out = {};
    walk(document.body, function (c) { urlsOf(c, out); });
    (window.PIN_LATER || []).forEach(function (u) { out[abs(u)] = 1; });
    Promise.all(Object.keys(out).map(get)).then(function () { DE.setAttribute('data-idle', '1'); stamp('idle'); });
  }
  function track() {
    if (!tracking()) return;
    stamp('dcl');
    var list = firstScreen(), released = false, shown = false;
    LOAD.total = list.length;
    function release() {
      if (released) return;
      released = true; stamp('loaded');
      DE.removeAttribute('data-hold'); DE.setAttribute('data-loaded', '1');
      var fns = after; after = [];
      fns.forEach(function (fn) { setTimeout(fn, 0); });
      if (window.requestIdleCallback) requestIdleCallback(idle, { timeout: 1200 }); else setTimeout(idle, 300);
    }
    check = function () { if (shown && DE.getAttribute('data-ready') === '1') release(); };
    setTimeout(release, 9000);   // a picture or a font that never answers must not keep the page covered
    Promise.all(list.map(function (u) { return get(u).then(function () { LOAD.done++; }); })).then(function () { shown = true; stamp('pictures'); check(); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', track); else track();
})();
