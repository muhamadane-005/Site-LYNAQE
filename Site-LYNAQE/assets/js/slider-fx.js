/* ═══════════════════════════════════════════════════════════════════════════════════════════════════════════════
   HERO SLIDER D'ACCUEIL — comportement complémentaire (assets/js/nav.js reste la référence du mécanisme)
   nav.js continue de fournir goSlide / chSlide / initSliderDots et la bascule de la classe `.active`. Ce fichier s'y ajoute SANS les
   remplacer :
     • défilement automatique de 7 s (au lieu de 5 s : le temps de lire et d'apprécier la photographie) et barre de progression
       synchronisée sur ce délai (variable CSS --sl-dur) ;
     • pauses : survol, focus clavier, onglet masqué, slider hors de l'écran (économie de ressources), bouton pause (WCAG 2.2.2) ;
     • « mouvement réduit » : aucun défilement automatique (la navigation manuelle reste complète) ;
     • diapositive sortante marquée `.leaving` pendant le fondu (le Ken Burns ne « saute » pas) ;
     • images : seules la diapositive courante et ses voisines sont chargées (les autres portent data-bg) ;
     • compteur « 01 / 03 », balayage au doigt, parallaxe discrète à la souris, attributs ARIA des diapositives.
═══════════════════════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var slider = document.getElementById('slider');
  if (!slider || typeof goSlide !== 'function') return;

  var DELAY = 7000;
  slider.style.setProperty('--sl-dur', DELAY + 'ms');
  var mq = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var reduced = function () { return !!(mq && mq.matches); };
  var countEl = document.getElementById('s-count'), playBtn = document.getElementById('s-play');
  var userPaused = false, hovering = false, focused = false, inView = true;

  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function stopped() { return userPaused || hovering || focused || !inView || document.hidden || reduced() || nS < 2; }

  /* (Re)lance le délai du diaporama selon l'état courant ; nav.js ré-arme lui-même son minuteur au survol, on garde le dernier mot. */
  function restart() {
    clearInterval(window.slT);
    if (!stopped()) window.slT = setInterval(function () { chSlide(1); }, DELAY);
    sync();
  }
  function sync() {
    slider.classList.toggle('is-paused', stopped());
    slider.setAttribute('aria-live', stopped() ? 'polite' : 'off');
    if (countEl) { countEl.innerHTML = nS ? '<b>' + pad(cS + 1) + '</b> / ' + pad(nS) : ''; countEl.hidden = nS < 2; }
    if (playBtn) {
      playBtn.hidden = reduced() || nS < 2;
      playBtn.setAttribute('aria-pressed', userPaused ? 'true' : 'false');
      playBtn.setAttribute('aria-label', userPaused ? 'Reprendre le diaporama' : 'Mettre le diaporama en pause');
      var i = playBtn.querySelector('i'); if (i) i.className = 'fas ' + (userPaused ? 'fa-play' : 'fa-pause');
    }
    var arrows = slider.querySelectorAll('.sarr'); for (var k = 0; k < arrows.length; k++) arrows[k].hidden = nS < 2;
  }

  /* Chargement paresseux : la diapositive courante et ses deux voisines */
  function ensureBg(i) {
    var s = slider.querySelectorAll('.slide')[i]; if (!s) return;
    var b = s.querySelector('.s-bg'), u = b && b.getAttribute('data-bg');
    if (u) { b.style.backgroundImage = 'url("' + u.replace(/["\\\n\r]/g, function (c) { return encodeURIComponent(c); }) + '")'; b.removeAttribute('data-bg'); }
  }
  function loadAround() { if (!nS) return; ensureBg(cS); ensureBg((cS + 1) % nS); ensureBg((cS - 1 + nS) % nS); }

  function decorate() {                                              /* attributs ARIA (diapositives générées par renderSlider) */
    var slides = slider.querySelectorAll('.slide');
    for (var i = 0; i < slides.length; i++) {
      slides[i].setAttribute('role', 'group'); slides[i].setAttribute('aria-roledescription', 'diapositive');
      slides[i].setAttribute('aria-label', (i + 1) + ' sur ' + slides.length);
      slides[i].setAttribute('aria-hidden', slides[i].classList.contains('active') ? 'false' : 'true');
    }
    var dots = slider.querySelectorAll('.dot');
    for (var d = 0; d < dots.length; d++) { dots[d].setAttribute('type', 'button'); dots[d].setAttribute('aria-label', 'Diapositive ' + (d + 1)); dots[d].setAttribute('aria-current', dots[d].classList.contains('active') ? 'true' : 'false'); }
    loadAround();
  }

  /* Enveloppes : appelées par nav.js / renderSlider() via les fonctions globales */
  var origGo = window.goSlide, origDots = window.initSliderDots;
  window.goSlide = function (n) {
    var prev = slider.querySelector('.slide.active');
    origGo(n);
    var cur = slider.querySelector('.slide.active');
    if (cur) cur.classList.remove('leaving');
    if (prev && prev !== cur) {                                      /* le Ken Burns de la sortante continue pendant le fondu (1,2 s) */
      prev.classList.add('leaving'); clearTimeout(prev._lv);
      prev._lv = setTimeout(function () { prev.classList.remove('leaving'); }, 1400);
    }
    decorate(); restart();
  };
  if (typeof origDots === 'function') window.initSliderDots = function () { origDots(); decorate(); restart(); };

  /* Pauses : survol, focus clavier (pas un simple clic), onglet masqué, slider hors de l'écran, bouton */
  slider.addEventListener('mouseenter', function () { hovering = true; restart(); });
  slider.addEventListener('mouseleave', function () { hovering = false; restart(); });   // exécuté après le gestionnaire de nav.js : l'état voulu l'emporte
  slider.addEventListener('focusin', function (e) { var kb = true; try { kb = e.target.matches(':focus-visible'); } catch (x) {} if (kb && e.target !== playBtn) { focused = true; restart(); } });
  slider.addEventListener('focusout', function () { focused = false; restart(); });
  document.addEventListener('visibilitychange', restart);
  if ('IntersectionObserver' in window) new IntersectionObserver(function (en) { inView = en[0].isIntersecting; restart(); }, { threshold: .15 }).observe(slider);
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
