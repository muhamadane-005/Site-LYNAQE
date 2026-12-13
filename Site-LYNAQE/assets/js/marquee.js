/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   MARQUEE — carrousel horizontal à défilement continu et navigation manuelle (page d'accueil : équipe du LYNAQE)

   Principe repris du bandeau « Nos partenaires » (renderPartners) : le contenu est DUPLIQUÉ pour former une boucle sans couture,
   les copies sont masquées aux lecteurs d'écran (aria-hidden + inert), le défilement se met en pause au survol, au toucher et au
   clavier, et il est supprimé si l'utilisateur demande « mouvement réduit ».
   Différence voulue : le défilement s'appuie sur le défilement NATIF du conteneur (scrollLeft) au lieu d'une animation CSS, ce qui
   permet en plus le glissement au doigt, la molette horizontale, le « glisser-déposer » à la souris, les flèches précédent/suivant
   et le clavier — impossible avec une simple translation CSS.

   Usage :
     new Marquee(viewportEl, { root, prev, next, toggle, speed });
   Le viewport contient un seul élément (la piste) dont les enfants sont les cartes. Aucune dépendance.
═══════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function (global) {
  'use strict';

  var mq = global.matchMedia ? global.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var prefersReduced = function () { return !!(mq && mq.matches); };

  function Marquee(vp, o) {
    o = o || {};
    var track = o.track || vp.firstElementChild;
    if (!vp || !track || !track.children.length) return;

    var base = Array.prototype.slice.call(track.children);          // cartes réelles (lues par les lecteurs d'écran)
    var n = base.length;
    var speed = o.speed || 36;                                      // px/s : vitesse modérée
    var dir = o.direction === 'right' ? -1 : 1;                     // 1 = le contenu défile vers la gauche (comme les partenaires)
    var root = o.root || vp;

    var perSet = 0, S = 0, stepW = 0;                               // cartes par jeu, largeur d'un jeu (période de la boucle), largeur d'une carte + écart
    var pos = 0, applied = 0;                                       // position flottante, dernière position écrite
    var raf = 0, last = 0, anim = null;
    var hover = false, focused = false, touching = false, visible = true, userPaused = false, hold = 0;

    /* ── Construction : [copies][cartes réelles][copies] ; chaque jeu = perSet répétitions de la liste ── */
    function clone(el) {
      var c = el.cloneNode(true);
      c.setAttribute('aria-hidden', 'true'); c.setAttribute('inert', '');
      c.removeAttribute('id'); Array.prototype.forEach.call(c.querySelectorAll('[id]'), function (x) { x.removeAttribute('id'); });
      Array.prototype.forEach.call(c.querySelectorAll('a,button,[tabindex]'), function (x) { x.setAttribute('tabindex', '-1'); });
      c.classList.add('is-clone');
      return c;
    }
    function copies(times) { var f = document.createDocumentFragment(); for (var t = 0; t < times; t++) base.forEach(function (b) { f.appendChild(clone(b)); }); return f; }
    function build(count) {
      perSet = count;
      Array.prototype.slice.call(track.querySelectorAll('.is-clone')).forEach(function (c) { c.remove(); });
      track.insertBefore(copies(perSet), base[0]);                  // jeu précédent
      track.appendChild(copies(perSet - 1));                        // répétitions du jeu réel (si le jeu doit être plus large)
      track.appendChild(copies(perSet));                            // jeu suivant
    }

    function measure() {
      stepW = n > 1 ? base[1].offsetLeft - base[0].offsetLeft : (base[0].offsetWidth || 0);
      var first = track.querySelector('.is-clone');                 // première copie = début du jeu précédent
      S = first ? base[0].offsetLeft - first.offsetLeft : 0;
    }
    function wrap(p) {                                              // ramène p dans [0, 2S[ (le contenu est périodique de période S)
      if (!S) return p;
      var shift = 0;
      while (p - shift >= 2 * S) shift += S;
      while (p - shift < 0) shift -= S;
      return shift ? p - shift : p;
    }
    function layout() {
      if (!vp.clientWidth) return;                                  // conteneur masqué : on attend la prochaine mesure
      var rel = S ? pos / S : 1;
      measure();
      if (stepW) {
        var need = Math.max(1, Math.ceil((vp.clientWidth * 1.6) / (n * stepW)));
        if (need !== perSet) { build(need); measure(); }
      }
      pos = S ? wrap(rel * S) : 0;
      write(pos);
      schedule();
    }
    function write(p) { vp.scrollLeft = p; applied = vp.scrollLeft; }

    /* ── Boucle d'animation (active seulement si nécessaire) ── */
    function canAuto(t) {
      return !prefersReduced() && !userPaused && !hover && !focused && !touching && visible && !document.hidden && S > 0 && t >= hold;
    }
    function tick(t) {
      raf = 0;
      var dt = last ? Math.min(0.05, (t - last) / 1000) : 0; last = t;
      var moving = false;
      if (anim) {
        var k = Math.min(1, (t - anim.t0) / anim.d), e = 1 - Math.pow(1 - k, 3);
        pos = anim.from + (anim.to - anim.from) * e; moving = true;
        if (k >= 1) anim = null;
      } else if (canAuto(t)) {
        pos += dir * speed * dt; moving = true;
      }
      if (moving) {
        var w = wrap(pos);
        if (w !== pos) { var d = w - pos; pos = w; if (anim) { anim.from += d; anim.to += d; } }
        write(pos);
      }
      if (anim || (!prefersReduced() && !userPaused && visible && !document.hidden && S > 0)) raf = requestAnimationFrame(tick);
      else last = 0;
    }
    function schedule() { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } }
    function bump() { hold = performance.now() + 2600; schedule(); } // l'utilisateur vient d'agir : le défilement reprend après un court délai

    /* ── Navigation manuelle ── */
    function go(sign) {
      var page = Math.max(stepW, Math.round((vp.clientWidth * 0.8) / (stepW || 1)) * (stepW || 1));
      var to = pos + sign * page;
      if (prefersReduced()) { pos = wrap(to); write(pos); return; }
      anim = { from: pos, to: to, t0: performance.now(), d: 520 };
      bump();
    }
    if (o.prev) o.prev.addEventListener('click', function () { go(-1); });
    if (o.next) o.next.addEventListener('click', function () { go(1); });

    function syncToggle() {
      var b = o.toggle; if (!b) return;
      var reduced = prefersReduced();
      b.hidden = reduced;                                           // « mouvement réduit » : pas de défilement automatique, donc pas de bouton pause
      var paused = userPaused;
      b.setAttribute('aria-label', paused ? 'Reprendre le défilement automatique' : 'Mettre en pause le défilement automatique');
      var i = b.querySelector('i'); if (i) i.className = 'fas ' + (paused ? 'fa-play' : 'fa-pause');
    }
    if (o.toggle) o.toggle.addEventListener('click', function () { userPaused = !userPaused; syncToggle(); schedule(); });
    if (mq) { var onMq = function () { syncToggle(); schedule(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }

    /* ── Interactions : pause au survol / focus / toucher, et reprise de la position quand l'utilisateur fait défiler ── */
    root.addEventListener('pointerenter', function (e) { if (e.pointerType === 'mouse') { hover = true; } });
    root.addEventListener('pointerleave', function (e) { if (e.pointerType === 'mouse') { hover = false; schedule(); } });
    /* Le focus ne met en pause que s'il vient du clavier (un clic souris sur une flèche laisse le focus sur le bouton : le défilement reprendrait jamais) */
    root.addEventListener('focusin', function (e) { var kb = true; try { kb = e.target.matches(':focus-visible'); } catch (x) {} focused = kb; });
    root.addEventListener('focusout', function () { focused = false; schedule(); });
    vp.addEventListener('touchstart', function () { touching = true; anim = null; }, { passive: true });
    var endTouch = function () { touching = false; bump(); };
    vp.addEventListener('touchend', endTouch, { passive: true });
    vp.addEventListener('touchcancel', endTouch, { passive: true });
    vp.addEventListener('scroll', function () {
      if (Math.abs(vp.scrollLeft - applied) <= 2) return;           // c'est notre propre écriture
      pos = vp.scrollLeft; anim = null; bump();
      var w = wrap(pos); if (w !== pos) { pos = w; write(pos); }
    }, { passive: true });
    vp.addEventListener('wheel', function (e) { if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) bump(); }, { passive: true });
    vp.addEventListener('dragstart', function (e) { e.preventDefault(); });

    /* Glisser-déposer à la souris */
    var drag = null;
    vp.addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      drag = { x: e.clientX, left: vp.scrollLeft, moved: false }; anim = null;
    });
    global.addEventListener('pointermove', function (e) {
      if (!drag) return;
      var dx = e.clientX - drag.x;
      if (!drag.moved && Math.abs(dx) > 4) { drag.moved = true; vp.classList.add('is-dragging'); }
      if (drag.moved) vp.scrollLeft = drag.left - dx;
    });
    var endDrag = function () { if (!drag) return; var m = drag.moved; drag = null; vp.classList.remove('is-dragging'); if (m) bump(); };
    global.addEventListener('pointerup', endDrag); global.addEventListener('pointercancel', endDrag);

    /* Clavier : flèches gauche / droite quand le carrousel a le focus */
    vp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); go(1); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); go(-1); }
    });

    /* Visibilité : on ne fait rien tourner hors écran ou onglet masqué */
    if ('IntersectionObserver' in global) new IntersectionObserver(function (es) { visible = es[0].isIntersecting; schedule(); }, { threshold: 0.05 }).observe(vp);
    document.addEventListener('visibilitychange', function () { schedule(); });
    if ('ResizeObserver' in global) new ResizeObserver(function () { layout(); }).observe(vp);
    else global.addEventListener('resize', layout);

    /* ── Démarrage ── */
    build(1);
    syncToggle();
    layout();
    if (S) { pos = wrap(S); write(pos); }                           // on démarre sur les cartes réelles (le jeu précédent permet de reculer)
    schedule();

    this.go = go; this.layout = layout;
    this.pause = function () { userPaused = true; syncToggle(); };
    this.play = function () { userPaused = false; syncToggle(); schedule(); };
  }

  global.Marquee = Marquee;
})(window);
