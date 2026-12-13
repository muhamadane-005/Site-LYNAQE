/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   SLIDER D'ACCUEIL — améliorations de confort et d'accessibilité (assets/js/nav.js reste la référence du mécanisme)
   nav.js continue de fournir goSlide / chSlide / initSliderDots, la bascule de la classe `.active` et le défilement automatique (5 s,
   pause au survol). Ce fichier s'y ajoute SANS les remplacer :
     • compteur « 01 / 03 » et jauge de progression synchronisée avec le délai réel du diaporama ;
     • bouton pause / lecture (WCAG 2.2.2), pause aussi quand le slider a le focus clavier ou que l'onglet est masqué ;
     • « mouvement réduit » : pas de défilement automatique (la navigation manuelle reste complète) ;
     • balayage au doigt (gauche / droite) sur mobile et tablette ;
     • profondeur par parallaxe à la souris (variables --px / --py lues par home-sections.css) ;
     • attributs ARIA des diapositives générées par renderSlider().
═══════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var slider = document.getElementById('slider');
  if (!slider || typeof goSlide !== 'function') return;

  var DELAY = 5000;
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = function () { return !!(mq && mq.matches); };
  var countEl = document.getElementById('s-count'), playBtn = document.getElementById('s-play');
  var userPaused = false, hovering = false, focused = false;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function stopped() { return userPaused || hovering || focused || document.hidden || reduced() || nS < 2; }

  /* (Re)lance le délai du diaporama selon l'état courant ; nav.js ré-arme lui-même son minuteur au survol, on garde le dernier mot. */
  function restart() {
    clearInterval(window.slT);
    if (!stopped()) window.slT = setInterval(function () { chSlide(1); }, DELAY);
    sync();
  }
  function sync() {
    slider.classList.toggle('is-paused', stopped());
    slider.setAttribute('aria-live', stopped() ? 'polite' : 'off');
    if (countEl) countEl.innerHTML = nS ? '<b>' + pad(cS + 1) + '</b> / ' + pad(nS) : '';
    if (playBtn) {
      playBtn.hidden = reduced() || nS < 2;
      playBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      playBtn.setAttribute('aria-label', userPaused ? 'Reprendre le diaporama' : 'Mettre le diaporama en pause');
      var i = playBtn.querySelector('i'); if (i) i.className = 'fas ' + (userPaused ? 'fa-play' : 'fa-pause');
    }
    var arrows = slider.querySelectorAll('.sarr'); for (var k = 0; k < arrows.length; k++) arrows[k].hidden = nS < 2;
  }
  function decorate() {                                              // attributs ARIA des diapositives (générées par renderSlider)
    var slides = slider.querySelectorAll('.slide');
    for (var i = 0; i < slides.length; i++) {
      slides[i].setAttribute('role', 'group'); slides[i].setAttribute('aria-roledescription', 'diapositive');
      slides[i].setAttribute('aria-label', (i + 1) + ' sur ' + slides.length);
      slides[i].setAttribute('aria-hidden', slides[i].classList.contains('active') ? 'false' : 'true');
    }
    var dots = slider.querySelectorAll('.dot');
    for (var d = 0; d < dots.length; d++) { dots[d].setAttribute('type', 'button'); dots[d].setAttribute('aria-label', 'Diapositive ' + (d + 1)); dots[d].setAttribute('aria-current', dots[d].classList.contains('active') ? 'true' : 'false'); }
  }

  /* Enveloppes : appelées par nav.js / renderSlider() via les fonctions globales */
  var origGo = window.goSlide, origDots = window.initSliderDots;
  window.goSlide = function (n) { origGo(n); decorate(); restart(); };
  if (typeof origDots === 'function') window.initSliderDots = function () { origDots(); decorate(); restart(); };

  /* Pause : survol, focus clavier (pas un simple clic), onglet masqué, bouton */
  slider.addEventListener('mouseenter', function () { hovering = true; restart(); });
  slider.addEventListener('mouseleave', function () { hovering = false; restart(); });   // exécuté après le gestionnaire de nav.js : l'état voulu l'emporte
  slider.addEventListener('focusin', function (e) { var kb = true; try { kb = e.target.matches(':focus-visible'); } catch (x) {} if (kb && e.target !== playBtn) { focused = true; restart(); } });
  slider.addEventListener('focusout', function () { focused = false; restart(); });
  document.addEventListener('visibilitychange', restart);
  if (mq) { var onMq = function () { restart(); }; if (mq.addEventListener) mq.addEventListener('change', onMq); else if (mq.addListener) mq.addListener(onMq); }
  if (playBtn) playBtn.addEventListener('click', function () { userPaused = !userPaused; restart(); });

  /* Balayage au doigt */
  var tx = 0, ty = 0, tt = 0;
  slider.addEventListener('touchstart', function (e) { var t = e.changedTouches[0]; tx = t.clientX; ty = t.clientY; tt = Date.now(); }, { passive: true });
  slider.addEventListener('touchend', function (e) {
    var t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - tt < 800) chSlide(dx < 0 ? 1 : -1);
  }, { passive: true });

  /* Parallaxe à la souris (jamais au toucher, jamais en « mouvement réduit ») */
  var raf = 0, mx = 0, my = 0;
  function applyPar() { raf = 0; slider.style.setProperty('--px', mx.toFixed(3)); slider.style.setProperty('--py', my.toFixed(3)); }
  slider.addEventListener('pointermove', function (e) {
    if (e.pointerType !== 'mouse' || reduced()) return;
    var r = slider.getBoundingClientRect();
    mx = ((e.clientX - r.left) / r.width - .5) * 2; my = ((e.clientY - r.top) / r.height - .5) * 2;
    if (!raf) raf = requestAnimationFrame(applyPar);
  });
  slider.addEventListener('pointerleave', function () { mx = 0; my = 0; if (!raf) raf = requestAnimationFrame(applyPar); });

  decorate(); restart();
})();
