/* ═══════════════════════════════════════════════════════════════════════════
   Page publique PALMARÈS — galerie de cartes de lauréats

   · Une carte par fiche de lauréat (et par année), même si l'élève a obtenu plusieurs prix.
   · Face initiale : photo (ou emplacement de remplacement), nom et classe.
   · Au clic (ou Entrée / Espace au clavier) : la carte s'agrandit en fenêtre de détail avec l'année, le concours et TOUS les prix.
   · Filtre par année (années réellement présentes dans Firestore) + filtre par concours (existant).
   La logique de données (regroupement, années, filtres) est dans palmares-logic.js (LynPalmares), testée sous Node.
═══════════════════════════════════════════════════════════════════════════ */
var palmFilter = '';     // concours choisi ('' = tous)
var palmYear   = '';     // année choisie ('' = toutes ; LynPalmares.NO_YEAR = fiches sans année)
var PALM = { fiches: [] };
var PALM_UI = { ov: null, card: null, closing: false, onKey: null };

var PALM_MEDAL_ICON = { or: 'fa-medal', arg: 'fa-medal', bro: 'fa-medal', hon: 'fa-award' };   // icônes Font Awesome ; couleurs : palmares.css (.palm-prize.<classe> .palm-prize-ic)

function getMedalClass(dist) { return LynPalmares.medalClass(dist); }
function getMedalIcon(cls)   { return '<i class="fas ' + (PALM_MEDAL_ICON[cls] || PALM_MEDAL_ICON.hon) + '"></i>'; }

function palmPlural(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }

/* Emplacement de remplacement quand il n'y a pas de photo (ou qu'elle ne se charge pas) : initiales sur fond marine */
function palmPlaceholder(nom) {
  var ini = LynPalmares.initials(nom);
  return '<span class="palm-ph-in" aria-hidden="true">' + (ini ? '<b>' + escHtml(ini) + '</b>' : '<i class="fas fa-user-graduate"></i>') + '</span>';
}
function palmPhotoHtml(f, cls) {
  if (f.img) {
    return '<div class="' + cls + '"><img src="' + escHtml(f.img) + '" alt="Photo de ' + escHtml(f.nom) + '" loading="lazy" decoding="async" onerror="palmImgFail(this)"></div>';
  }
  return '<div class="' + cls + ' palm-ph">' + palmPlaceholder(f.nom) + '</div>';
}
function palmImgFail(img) {
  var box = img.parentNode; if (!box) return;
  var f = palmFind(box.closest('[data-key]') ? box.closest('[data-key]').getAttribute('data-key') : '');
  box.classList.add('palm-ph');
  box.innerHTML = palmPlaceholder(f ? f.nom : (img.alt || '').replace(/^Photo de /, ''));
}

function palmFind(key) {
  for (var i = 0; i < PALM.fiches.length; i++) if (PALM.fiches[i].key === key) return PALM.fiches[i];
  return null;
}

/* ── Filtres : année (en premier) et concours ── */
function palmChip(label, value, active, handler, extra) {
  return '<button type="button" class="fbtn palm-chip' + (active ? ' active' : '') + '" data-v="' + escHtml(value) + '" aria-pressed="' + (active ? 'true' : 'false') + '" onclick="' + handler + '">' +
    escHtml(label) + (extra || '') + '</button>';
}

function renderPalmFilters(ys, conc) {
  var yEl = document.getElementById('palm-years');
  if (yEl) {
    if (!ys.list.length && !ys.undated) { yEl.innerHTML = ''; yEl.style.display = 'none'; }
    else {
      yEl.style.display = '';
      yEl.innerHTML = '<span class="palm-filter-lbl" id="palm-years-lbl"><i class="fas fa-calendar-days" aria-hidden="true"></i> Année</span>' +
        '<div class="palm-chips" role="group" aria-labelledby="palm-years-lbl">' +
        palmChip('Toutes les années', '', palmYear === '', 'setPalmYear(this.dataset.v)') +
        ys.list.map(function (a) { return palmChip(a, a, palmYear === a, 'setPalmYear(this.dataset.v)'); }).join('') +
        (ys.undated ? palmChip('Année non précisée', LynPalmares.NO_YEAR, palmYear === LynPalmares.NO_YEAR, 'setPalmYear(this.dataset.v)') : '') +
        '</div>';
    }
  }
  var fEl = document.getElementById('palm-filters');
  if (fEl) {
    if (conc.length < 2 && !palmFilter) { fEl.innerHTML = ''; fEl.style.display = 'none'; return; }
    fEl.style.display = '';
    fEl.innerHTML = '<span class="palm-filter-lbl" id="palm-conc-lbl"><i class="fas fa-trophy" aria-hidden="true"></i> Concours</span>' +
      '<div class="palm-chips" role="group" aria-labelledby="palm-conc-lbl">' +
      palmChip('Tous', '', palmFilter === '', 'setPalmFilter(this.dataset.v,this)') +
      conc.map(function (c) { return palmChip(c, c, palmFilter === c, 'setPalmFilter(this.dataset.v,this)'); }).join('') + '</div>';
  }
}

/* ── Cartes ── */
function palmCardHtml(f, i) {
  var delay = 'animation-delay:' + (Math.min(i, 8) * .05) + 's';
  return '<div class="palm-card reveal" role="button" tabindex="0" aria-haspopup="dialog" data-key="' + escHtml(f.key) + '" style="' + delay + '" ' +
    'aria-label="' + escHtml(f.nom + (f.classe ? ', ' + f.classe : '') + ' : voir les distinctions') + '">' +
    palmPhotoHtml(f, 'palm-card-photo') +
    '<div class="palm-card-txt">' +
      '<div class="palm-student-name">' + escHtml(f.nom) + '</div>' +
      (f.classe ? '<div class="palm-card-cls">' + escHtml(f.classe) + '</div>' : '') +
    '</div>' +
  '</div>';
}

function renderPalmGrid() {
  var el = document.getElementById('palmares-pub');
  if (!el) return;
  var list = LynPalmares.filter(PALM.fiches, { year: palmYear, concours: palmFilter });

  var st = document.getElementById('palm-status');
  if (st) {
    var nbD = list.reduce(function (n, f) { return n + f.distinctions.length; }, 0);
    st.textContent = list.length ? palmPlural(list.length, 'lauréat', 'lauréats') + ' · ' + palmPlural(nbD, 'distinction', 'distinctions') : '';
  }

  if (!list.length) {
    var filtered = !!(palmYear || palmFilter);
    el.innerHTML = '<div class="empty" style="grid-column:1/-1"><span><i class="fas fa-trophy" aria-hidden="true"></i></span>' +
      '<strong>' + (filtered ? 'Aucun palmarès pour cette sélection' : 'Aucun palmarès publié') + '</strong>' +
      '<small>' + (filtered ? 'Choisissez une autre année ou « Toutes les années ».' : 'Les distinctions apparaîtront ici dès leur publication.') + '</small></div>';
    return;
  }

  /* Organisation par année : un titre de section par année (années récentes d'abord) */
  el.innerHTML = LynPalmares.byYear(list).map(function (g) {
    return '<h2 class="palm-year-title"><span>' + escHtml(g.annee || 'Année non précisée') + '</span><small>' + palmPlural(g.fiches.length, 'lauréat', 'lauréats') + '</small></h2>' +
      g.fiches.map(palmCardHtml).join('');
  }).join('');

  if (typeof initReveal === 'function') setTimeout(initReveal, 50);
  palmBindGrid(el);
}

/* ── Rendu principal ── */
function renderPalmares() {
  var el = document.getElementById('palmares-pub');
  if (!el) return;
  PALM.fiches = LynPalmares.groupFiches(DB.palmares);
  var ys = LynPalmares.years(PALM.fiches), conc = LynPalmares.concoursList(PALM.fiches);
  if (palmYear === LynPalmares.NO_YEAR ? !ys.undated : (palmYear && ys.list.indexOf(palmYear) === -1)) palmYear = '';
  if (palmFilter && conc.indexOf(palmFilter) === -1) palmFilter = '';
  if (PALM_UI.ov) palmCloseNow();
  renderPalmFilters(ys, conc);
  renderPalmGrid();
}

function setPalmYear(v) {
  palmYear = v || '';
  renderPalmFilters(LynPalmares.years(PALM.fiches), LynPalmares.concoursList(PALM.fiches));
  renderPalmGrid();
}
function setPalmFilter(v) {
  palmFilter = v || '';
  renderPalmFilters(LynPalmares.years(PALM.fiches), LynPalmares.concoursList(PALM.fiches));
  renderPalmGrid();
}

/* ── Interaction : clic souris, toucher, clavier (délégation sur la grille, posée une seule fois) ── */
function palmBindGrid(el) {
  if (el._palmBound) return;
  el._palmBound = true;
  el.addEventListener('click', function (e) {
    var c = e.target.closest ? e.target.closest('.palm-card') : null;
    if (c) palmOpen(c);
  });
  el.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') && e.target.classList && e.target.classList.contains('palm-card')) {
      e.preventDefault(); palmOpen(e.target);
    }
  });
}

/* ── Fenêtre de détail ── */
function palmDetailHtml(f) {
  var n = f.distinctions.length;
  var chips = '';
  if (f.annee)     chips += '<span class="palm-d-chip"><i class="fas fa-calendar-days" aria-hidden="true"></i> ' + escHtml(f.annee) + '</span>';
  if (f.concours)  chips += '<span class="palm-d-chip"><i class="fas fa-trophy" aria-hidden="true"></i> ' + escHtml(f.concours) + '</span>';
  var prizes = f.distinctions.map(function (d, i) {
    var mc = LynPalmares.medalClass(d.distinction);
    var sub = [d.matiere, d.niveau].filter(Boolean).map(escHtml).join('<span class="palm-meta-sep">·</span>');
    return '<li class="palm-prize ' + mc + '" style="animation-delay:' + (0.22 + i * .07) + 's">' +
      '<span class="palm-prize-ic" aria-hidden="true">' + getMedalIcon(mc) + '</span>' +
      '<span class="palm-prize-tx"><strong>' + escHtml(d.distinction) + '</strong>' + (sub ? '<span class="palm-prize-sub">' + sub + '</span>' : '') + '</span></li>';
  }).join('');
  return '<div class="palm-detail" role="dialog" aria-modal="true" aria-labelledby="palm-d-name" tabindex="-1" data-key="' + escHtml(f.key) + '">' +
    '<button type="button" class="palm-close" aria-label="Fermer la fiche"><i class="fas fa-xmark" aria-hidden="true"></i></button>' +
    '<div class="palm-d-head">' +
      palmPhotoHtml(f, 'palm-d-photo') +
      '<div class="palm-d-id">' +
        '<h3 class="palm-d-name" id="palm-d-name">' + escHtml(f.nom) + '</h3>' +
        (f.classe ? '<div class="palm-d-cls">' + escHtml(f.classe) + '</div>' : '') +
        (chips ? '<div class="palm-d-chips">' + chips + '</div>' : '') +
      '</div>' +
    '</div>' +
    '<div class="palm-d-body">' +
      '<div class="palm-d-sub">' + (n > 1 ? 'Distinctions obtenues (' + n + ')' : 'Distinction obtenue') + '</div>' +
      '<ul class="palm-prizes">' + prizes + '</ul>' +
    '</div>' +
  '</div>';
}

function palmReduced() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }

/** Transformation qui ramène la fenêtre sur le rectangle de la carte d'origine (point de départ / d'arrivée de l'animation). */
function palmFlip(from, to) {
  var dx = (from.left + from.width / 2) - (to.left + to.width / 2);
  var dy = (from.top + from.height / 2) - (to.top + to.height / 2);
  var sx = Math.max(.2, from.width / to.width), sy = Math.max(.2, from.height / to.height);
  return 'translate(' + dx.toFixed(1) + 'px,' + dy.toFixed(1) + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')';
}

function palmOpen(card) {
  if (PALM_UI.ov || !card) return;
  var f = palmFind(card.getAttribute('data-key'));
  if (!f) return;
  var host = document.getElementById('mode-public') || document.body;
  var ov = document.createElement('div');
  ov.className = 'palm-overlay';
  ov.innerHTML = palmDetailHtml(f);
  host.appendChild(ov);
  var dlg = ov.querySelector('.palm-detail');
  PALM_UI.ov = ov; PALM_UI.card = card; PALM_UI.closing = false;
  document.documentElement.classList.add('palm-lock');

  /* Ouverture : la fenêtre part du rectangle de la carte et s'agrandit jusqu'à sa place ; le contenu apparaît ensuite en cascade */
  var from = card.getBoundingClientRect();
  if (dlg.animate && !palmReduced()) {
    var to = dlg.getBoundingClientRect();
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 280, easing: 'ease-out', fill: 'backwards' });
    dlg.animate([{ transform: palmFlip(from, to), opacity: .35 }, { transform: 'none', opacity: 1 }],
      { duration: 460, easing: 'cubic-bezier(.22,.8,.3,1)', fill: 'backwards' });
    ov.classList.add('palm-in');
  } else if (ov.animate) {
    ov.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'backwards' });
  }
  card.classList.add('palm-card-open');

  ov.addEventListener('click', function (e) { if (e.target === ov) palmClose(); });
  dlg.querySelector('.palm-close').addEventListener('click', palmClose);
  PALM_UI.onKey = function (e) {
    if (!PALM_UI.ov) return;
    if (e.key === 'Escape' || e.key === 'Esc') { e.preventDefault(); e.stopPropagation(); palmClose(); return; }
    if (e.key === 'Tab') {   // le focus reste dans la fenêtre tant qu'elle est ouverte
      var foc = Array.prototype.slice.call(dlg.querySelectorAll('button, a[href], [tabindex]:not([tabindex="-1"])'));
      if (!foc.length) { e.preventDefault(); dlg.focus(); return; }
      var first = foc[0], last = foc[foc.length - 1], act = document.activeElement;
      if (e.shiftKey && (act === first || act === dlg)) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && act === last) { e.preventDefault(); first.focus(); }
      else if (!dlg.contains(act)) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', PALM_UI.onKey, true);
  dlg.focus({ preventScroll: true });
}

/** Fermeture immédiate, sans animation (re-rendu de la page, changement de rubrique). */
function palmCloseNow() {
  var ov = PALM_UI.ov, card = PALM_UI.card;
  if (!ov) return;
  if (ov.parentNode) ov.parentNode.removeChild(ov);
  if (card) card.classList.remove('palm-card-open');
  document.documentElement.classList.remove('palm-lock');
  document.removeEventListener('keydown', PALM_UI.onKey, true);
  PALM_UI.ov = null; PALM_UI.card = null; PALM_UI.closing = false; PALM_UI.onKey = null;
}

/** Fermeture animée : la fenêtre se resserre sur sa carte, puis le focus revient sur la carte. */
function palmClose() {
  var ov = PALM_UI.ov;
  if (!ov || PALM_UI.closing) return;
  PALM_UI.closing = true;
  var card = PALM_UI.card, dlg = ov.querySelector('.palm-detail');
  var finish = function () {
    if (PALM_UI.ov !== ov) return;
    palmCloseNow();
    if (card && document.body.contains(card)) { try { card.focus({ preventScroll: true }); } catch (e) { card.focus(); } }
  };
  if (dlg && dlg.animate && !palmReduced() && card && document.body.contains(card)) {
    ov.classList.add('palm-out');
    var to = dlg.getBoundingClientRect(), from = card.getBoundingClientRect();
    ov.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 340, easing: 'ease-in', fill: 'forwards' });
    var a = dlg.animate([{ transform: 'none', opacity: 1 }, { transform: palmFlip(from, to), opacity: 0 }],
      { duration: 340, easing: 'cubic-bezier(.4,0,.2,1)', fill: 'forwards' });
    a.onfinish = finish;
    setTimeout(finish, 700);   // filet de sécurité si l'animation est interrompue
  } else finish();
}
