/* ═══════════════════════════════════════════════════════════════════════════
   SITE PUBLIC — interactions de la refonte UX/UI
   1. Menu de navigation : barre desktop / drawer mobile (bouton hamburger accessible)
   2. Animations d'apparition au scroll (IntersectionObserver, désactivées si « mouvement réduit »)
   Ne touche qu'à #mode-public ; surcharge showPage() sans en changer le comportement pour les autres espaces.
═══════════════════════════════════════════════════════════════════════════ */
(function() {
  var mqMobile = window.matchMedia ? window.matchMedia('(max-width: 820px)') : { matches: false };
  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* ───────── 1. Navigation ───────── */
  var nav, toggle, menu, cur;
  function items() { return Array.prototype.slice.call(menu.querySelectorAll('.ni')); }
  function isOpen() { return nav.classList.contains('nav-open'); }

  function setOpen(open, refocus) {
    nav.classList.toggle('nav-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    toggle.setAttribute('aria-label', open ? 'Fermer le menu de navigation' : 'Ouvrir le menu de navigation');
    document.body.classList.toggle('nav-lock', open && mqMobile.matches);
    if (open && mqMobile.matches) { var a = menu.querySelector('.ni.active') || menu.querySelector('.ni'); if (a) a.focus(); }
    if (!open && refocus) toggle.focus();
  }
  function syncCurrent() {
    var a = menu.querySelector('.ni.active');
    cur.textContent = a ? a.textContent.trim() : 'Navigation';
  }

  function initNav() {
    nav = document.getElementById('nav'); toggle = document.getElementById('nav-toggle'); menu = document.getElementById('nav-menu'); cur = document.getElementById('nav-cur');
    if (!nav || !toggle || !menu) return;

    items().forEach(function(it) { it.setAttribute('role', 'link'); it.tabIndex = 0; });
    toggle.addEventListener('click', function() { setOpen(!isOpen()); });
    var bd = document.getElementById('nav-backdrop');
    if (bd) bd.addEventListener('click', function() { setOpen(false, true); });

    menu.addEventListener('click', function(e) { if (e.target.closest('.ni') && isOpen()) setOpen(false); });   // fermeture auto après sélection
    menu.addEventListener('keydown', function(e) {
      var it = e.target.closest('.ni'); if (!it) return;
      var list = items(), i = list.indexOf(it);
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); it.click(); }
      else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); list[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); list[list.length - 1].focus(); }
      else if (e.key === 'Tab' && isOpen() && mqMobile.matches) {            // piège de focus dans le drawer ouvert
        if (e.shiftKey && i === 0) { e.preventDefault(); toggle.focus(); }
        else if (!e.shiftKey && i === list.length - 1) { e.preventDefault(); toggle.focus(); }
      }
    });
    toggle.addEventListener('keydown', function(e) {
      if (e.key === 'Tab' && isOpen() && mqMobile.matches) { var list = items(); e.preventDefault(); (e.shiftKey ? list[list.length - 1] : list[0]).focus(); }
    });
    document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && isOpen()) { setOpen(false, true); } });
    var onBp = function() { if (!mqMobile.matches && isOpen()) setOpen(false); };
    if (mqMobile.addEventListener) mqMobile.addEventListener('change', onBp); else if (mqMobile.addListener) mqMobile.addListener(onBp);

    new MutationObserver(syncCurrent).observe(menu, { attributes: true, attributeFilter: ['class'], subtree: true });
    syncCurrent();

    /* Liens du pied de page : accessibles au clavier */
    document.querySelectorAll('#footer a[onclick]').forEach(function(a) { a.tabIndex = 0; a.setAttribute('role', 'link'); });
    document.getElementById('footer') && document.getElementById('footer').addEventListener('keydown', function(e) {
      var a = e.target.closest('a[onclick]'); if (a && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); a.click(); }
    });
  }

  /* showPage() : synchronise l'entrée active (logo / pied de page inclus), referme le menu, remonte en haut de page. */
  var baseShowPage = window.showPage;
  if (typeof baseShowPage === 'function') {
    window.showPage = function(id, el) {
      baseShowPage(id, el);
      var pg = document.getElementById('page-' + id);
      if (!pg || !pg.closest('#mode-public')) return;
      if (menu) {
        if (!el) {
          var own = menu.querySelector('.ni[onclick*="\'' + id + '\'"]');
          if (own) own.classList.add('active');
        }
        if (isOpen()) setOpen(false);
      }
      window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
      setTimeout(puScan, 60);
    };
  }

  /* ───────── 2. Apparition au scroll ───────── */
  var TARGETS = '#mode-public .stitle, #mode-public .pgrid .pg, #mode-public .scard, #mode-public .palm-grid > *, #mode-public .journal-grid > *, ' +
    '#mode-public .jactu-feed > *, #mode-public .cbox, #mode-public .cform, #mode-public .mil-grid > *, #mode-public .mil-stat, ' +
    '#mode-public .dirx-card, #mode-public .dirx-msg, #mode-public .team-head, #mode-public .team-viewport, #mode-public #lecon-pub > *, #mode-public #faq-pub > *';
  var io = null;
  function getIO() {
    if (io || !('IntersectionObserver' in window)) return io;
    io = new IntersectionObserver(function(entries) {
      entries.forEach(function(e) { if (e.isIntersecting) { e.target.classList.add('pu-in'); io.unobserve(e.target); } });
    }, { threshold: .08, rootMargin: '0px 0px -6% 0px' });
    return io;
  }
  function puScan() {
    if (reduced) return;
    var obs = getIO(); if (!obs) return;
    document.querySelectorAll(TARGETS).forEach(function(el, i) {
      if (el.dataset.puDone || el.classList.contains('reveal') || el.classList.contains('rl') || el.classList.contains('rr')) return;
      el.dataset.puDone = '1';
      el.classList.add('pu-r');
      if (!el.style.getPropertyValue('--pu-d')) el.style.setProperty('--pu-d', ((i % 6) * 0.06) + 's');
      obs.observe(el);
    });
  }
  window.puScan = puScan;

  function boot() {
    initNav();
    puScan();
    var t = null;
    var host = document.getElementById('mode-public');
    if (host && !reduced) new MutationObserver(function() { clearTimeout(t); t = setTimeout(puScan, 120); }).observe(host, { childList: true, subtree: true });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
