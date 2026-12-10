/* ── Page Palmarès ── */
var palmFilter = '';

/* ── Correspondance distinction → classe CSS ── */
var MEDAL_MAP = {
  'Premier Prix':     'or',  "Médaille d'or":    'or',  '1er Prix':     'or',
  'Deuxième Prix':    'arg', "Médaille d'argent":'arg', '2ème Prix':    'arg',
  'Troisième Prix':   'bro', 'Médaille de bronze':'bro','3ème Prix':    'bro'
};

function getMedalClass(dist) {
  if (!dist) return 'hon';
  var k = Object.keys(MEDAL_MAP).find(function(k) {
    return dist.toLowerCase().includes(k.toLowerCase());
  });
  return k ? MEDAL_MAP[k] : 'hon';
}

/* Emoji en fonction de la distinction */
function getMedalEmoji(cls) {
  return cls === 'or' ? '🥇' : cls === 'arg' ? '🥈' : cls === 'bro' ? '🥉' : '🏅';
}

/* Construit la ligne méta "Concours · Matière · Classe" */
function buildPalmMeta(p) {
  var parts = [];
  if (p.concours) parts.push(escHtml(p.concours));
  if (p.matiere)  parts.push(escHtml(p.matiere));
  if (p.classe)   parts.push(escHtml(p.classe));
  return parts.join('<span class="palm-meta-sep">·</span>');
}

/* ── Rendu principal ── */
function renderPalmares() {
  var list = DB.palmares.filter(function(p) {
    return !palmFilter || p.concours === palmFilter;
  });
  var el = document.getElementById('palmares-pub');
  if (!el) return;

  /* Filtres dynamiques par concours */
  var concours = [...new Set(DB.palmares.map(function(p) { return p.concours; }))].filter(Boolean);
  var fEl = document.getElementById('palm-filters');
  if (fEl) {
    fEl.innerHTML =
      '<button class="fbtn' + (palmFilter === '' ? ' active' : '') + '" onclick="setPalmFilter(\'\',this)">Tous</button>' +
      concours.map(function(c) {
        return '<button class="fbtn' + (palmFilter === c ? ' active' : '') + '" onclick="setPalmFilter(\'' + escHtml(c) + '\',this)">' + escHtml(c) + '</button>';
      }).join('');
  }

  /* État vide */
  if (!list.length) {
    el.innerHTML =
      '<div class="empty" style="grid-column:1/-1">' +
      '<span>🏆</span>' +
      '<strong>Aucun palmarès publié</strong>' +
      '<small>Les distinctions apparaîtront ici dès leur publication.</small>' +
      '</div>';
    return;
  }

  /* Génération des cartes */
  el.innerHTML = list.map(function(p, i) {
    var mc    = getMedalClass(p.distinction);
    var delay = 'animation-delay:' + (i * .06) + 's';

    /* Visuel principal : photo ou cercle médaille */
    var visualH = p.img
      ? '<div class="palm-card-photo"><img src="' + escHtml(p.img) + '" alt="' + escHtml(p.nom) + '" loading="lazy"></div>'
      : '<div class="palm-medal-circle ' + mc + '">' + getMedalEmoji(mc) + '</div>';

    /* Ligne niveau + année */
    var niveauTxt = [p.niveau, p.annee].filter(Boolean).join(' · ');

    return (
      '<div class="palm-card reveal" style="' + delay + '">' +
        '<div class="palm-card-accent ' + mc + '"></div>' +

        /* Visuel */
        visualH +

        /* Nom */
        '<div class="palm-student-name">' + escHtml(p.nom) + '</div>' +

        /* Concours · Matière · Classe */
        '<div class="palm-meta">' + buildPalmMeta(p) + '</div>' +

        /* Badge distinction */
        '<span class="palm-badge ' + mc + '">' + escHtml(p.distinction) + '</span>' +

        /* Niveau · Année */
        (niveauTxt ? '<div class="palm-niveau">' + escHtml(niveauTxt) + '</div>' : '') +

      '</div>'
    );
  }).join('');

  setTimeout(initReveal, 50);
}

function setPalmFilter(v, btn) {
  palmFilter = v;
  document.querySelectorAll('#palm-filters .fbtn').forEach(function(b) {
    b.classList.remove('active');
  });
  if (btn) btn.classList.add('active');
  renderPalmares();
}
