/* ═══════════════════════════════════════════
   ADMIN — « Niveaux, séries et classes » : présentation hiérarchique (niveau → série → classe → détail).
   Affichage seul : tout est calculé à partir des fiches élèves réelles (DB.students, collection students) par Exo.buildClasseTree ;
   aucune donnée n'est écrite ici. L'enregistrement de la configuration reste dans admin/exercices.js (exoAScolApply).
   Les classes « FA » sont présentées comme des regroupements pédagogiques du niveau, séparés des classes ordinaires (effectifs jamais mélangés).
═══════════════════════════════════════════ */
var SCO = { niv: null, serie: null, classe: null, tree: null, profs: null };

var SCO_COLORS = { 'Collège': '#14b8a6', 'Seconde': '#3b82f6', 'Première': '#c9841a', 'Terminale': '#8b5cf6' };
var SCO_FA = '__fa__';

function scoPlural(n, un, plus) { return n + ' ' + (n > 1 ? (plus || un + 's') : un); }
function scoSerieLabel(k) { return k === SCO_FA ? 'Classes FA' : (k ? 'Série ' + k : 'Classes sans série'); }

/** Arbre courant (recalculé à chaque affichage depuis DB.students : toujours les données réelles du moment). */
function scoTree() { SCO.tree = Exo.buildClasseTree(DB.students || []); return SCO.tree; }

function scoClassCard(nom, t, niv, serie) {
  var c = t.classes[nom];
  var sexe = c.sexeRenseigne ? '<span title="Garçons / filles"><i class="fas fa-mars"></i> ' + c.garcons + ' · <i class="fas fa-venus"></i> ' + c.filles + '</span>' : '';
  return '<button type="button" class="sco-class' + (c.fa ? ' isfa' : '') + '" data-k="classe" data-niv="' + escHtml(niv) + '" data-serie="' + escHtml(serie) + '" data-classe="' + escHtml(nom) + '" onclick="scoGo(this)" aria-pressed="false">' +
    '<span class="sco-class-top"><strong>' + escHtml(nom) + '</strong>' + (c.fa ? '<span class="sco-tag">FA</span>' : '') + '</span>' +
    '<span class="sco-class-n"><i class="fas fa-users"></i> ' + scoPlural(c.effectif, 'élève') + '</span>' + sexe +
    '<i class="fas fa-chevron-right sco-go" aria-hidden="true"></i></button>';
}

function scoSerieBlock(n, key, label, effectif, classes, t, fa) {
  return '<div class="sco-serie' + (fa ? ' isfa' : '') + '" data-niv="' + escHtml(n.nom) + '" data-serie="' + escHtml(key) + '">' +
    '<button type="button" class="sco-band sco-band-s" data-k="serie" data-niv="' + escHtml(n.nom) + '" data-serie="' + escHtml(key) + '" onclick="scoGo(this)" aria-expanded="false">' +
      '<span class="sco-ico"><i class="fas ' + (fa ? 'fa-people-group' : 'fa-diagram-project') + '"></i></span>' +
      '<span class="sco-name">' + escHtml(label) + (fa ? ' <span class="sco-tag">FA</span>' : '') + '</span>' +
      '<span class="sco-meta"><span class="sco-pill">' + scoPlural(classes.length, 'classe') + '</span><span class="sco-pill">' + scoPlural(effectif, 'élève') + '</span></span>' +
      '<i class="fas fa-chevron-down sco-chev" aria-hidden="true"></i></button>' +
    '<div class="sco-collapse"><div class="sco-inner">' +
      (fa ? '<p class="sco-note"><i class="fas fa-circle-info"></i> Regroupements pédagogiques communs aux autres classes du niveau pour toutes les matières, <strong>sauf LLA et CAI</strong>, qui ne s’enseignent que dans les classes FA. Leurs effectifs ne sont jamais mélangés à ceux des classes ordinaires.</p>' : '') +
      '<div class="sco-classes">' + classes.map(function (c) { return scoClassCard(c, t, n.nom, key); }).join('') + '</div>' +
      '<div class="sco-detail" data-niv="' + escHtml(n.nom) + '" data-serie="' + escHtml(key) + '"><div class="sco-collapse"><div class="sco-inner"><div class="sco-detail-body"></div></div></div></div>' +
    '</div></div></div>';
}

function scoLevelBlock(n, t) {
  var color = SCO_COLORS[n.nom] || '#64748b';
  var groups = n.series.map(function (s) { return scoSerieBlock(n, s.nom, scoSerieLabel(s.nom), s.effectif, s.classes, t, false); });
  if (n.fa.length) groups.push(scoSerieBlock(n, SCO_FA, scoSerieLabel(SCO_FA), n.fa.reduce(function (x, c) { return x + t.classes[c].effectif; }, 0), n.fa, t, true));
  return '<section class="sco-level" data-niv="' + escHtml(n.nom) + '" style="--lv:' + color + '">' +
    '<button type="button" class="sco-band sco-band-l" data-k="niv" data-niv="' + escHtml(n.nom) + '" onclick="scoGo(this)" aria-expanded="false">' +
      '<span class="sco-ico"><i class="fas fa-layer-group"></i></span><span class="sco-name">' + escHtml(n.nom) + '</span>' +
      '<span class="sco-meta"><span class="sco-pill">' + (n.nbSeries ? scoPlural(n.nbSeries, 'série') : 'Sans série') + '</span><span class="sco-pill">' + scoPlural(n.nbClasses, 'classe') + '</span>' +
        (n.fa.length ? '<span class="sco-pill isfa">dont ' + n.fa.length + ' FA</span>' : '') + '<span class="sco-pill strong">' + scoPlural(n.effectif, 'élève') + '</span></span>' +
      '<i class="fas fa-chevron-down sco-chev" aria-hidden="true"></i></button>' +
    '<div class="sco-collapse"><div class="sco-inner"><div class="sco-series">' + groups.join('') + '</div></div></div></section>';
}

/** Bloc complet « arborescence » (appelé par exoAScolPanel). */
function scoPanelHtml() {
  var t = scoTree(), actifs = (DB.students || []).filter(function (s) { return s.actif !== false; }).length;
  var nbClasses = t.niveaux.reduce(function (x, n) { return x + n.nbClasses; }, 0), nbSeries = t.niveaux.reduce(function (x, n) { return x + n.nbSeries; }, 0), nbFa = t.niveaux.reduce(function (x, n) { return x + n.fa.length; }, 0);
  if (!t.niveaux.length) return '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun élève actif : rien à afficher pour l’instant.</div>';
  return '<div class="p-stats sco-stats">' + [['Niveaux', t.niveaux.length, 'fa-layer-group'], ['Séries', nbSeries, 'fa-diagram-project'], ['Classes', nbClasses, 'fa-chalkboard'], ['dont classes FA', nbFa, 'fa-people-group'], ['Élèves actifs', actifs, 'fa-users']].map(function (s) {
      return '<div class="p-stat"><div class="p-stat-n">' + s[1] + '</div><div class="p-stat-l"><i class="fas ' + s[2] + '"></i> ' + s[0] + '</div></div>'; }).join('') + '</div>' +
    '<p class="sco-help"><i class="fas fa-hand-pointer"></i> Cliquez sur un <strong>niveau</strong> pour voir ses séries, sur une <strong>série</strong> pour voir ses classes, puis sur une <strong>classe</strong> pour consulter son détail.</p>' +
    '<div class="sco" id="sco-tree">' + t.niveaux.map(function (n) { return scoLevelBlock(n, t); }).join('') + '</div>';
}

/* ───────── Détail d'une classe ───────── */
function scoProfsOf(nom) {
  return (SCO.profs || []).filter(function (p) { return (p.user && p.user.classes || []).indexOf(nom) >= 0; });
}
function scoDetailHtml(nom) {
  var t = SCO.tree || scoTree(), c = t.classes[nom]; if (!c) return '';
  var n = t.niveaux.filter(function (x) { return x.nom === c.niveau; })[0];
  var sexeTile = c.sexeRenseigne
    ? '<div class="sco-tile"><b>' + c.garcons + '</b><span><i class="fas fa-mars"></i> Garçons</span></div><div class="sco-tile"><b>' + c.filles + '</b><span><i class="fas fa-venus"></i> Filles</span></div>' +
      (c.sexeInconnu ? '<div class="sco-tile muted"><b>' + c.sexeInconnu + '</b><span>Sexe non renseigné</span></div>' : '')
    : '<div class="sco-tile muted wide"><b>—</b><span><i class="fas fa-mars-and-venus"></i> Garçons / filles : non renseigné (aucune fiche élève ne contient cette information)</span></div>';
  var liees = n ? (c.fa ? n.ordinaires : n.fa) : [];
  var profs = SCO.profs ? scoProfsOf(nom) : null;
  var info = [['Niveau', escHtml(c.niveau || 'À préciser')], ['Série', c.series.length ? c.series.map(function (s) { return '<span class="bdg bdg-b">' + escHtml(s) + '</span>'; }).join(' ') : (c.fa ? 'Toutes séries du niveau' : '—')],
    ['Type', c.fa ? '<span class="sco-tag">FA</span> regroupement pédagogique du niveau' : 'Classe ordinaire'], ['Année scolaire', c.annees.length ? escHtml(c.annees.join(', ')) : '—']];
  if (liees.length) info.push([c.fa ? 'Classes ordinaires du niveau' : 'Regroupements FA du niveau', liees.map(function (x) { return '<span class="pd-chip">' + escHtml(x) + '</span>'; }).join(' ')]);
  if (profs) info.push(['Professeurs affectés', profs.length ? profs.map(function (p) {
    var restr = Exo.faOnlyProf(p.user.matieres || []) && !c.fa;
    return '<span class="pd-chip' + (restr ? ' warn' : '') + '" title="' + (restr ? 'Professeur LLA/CAI : accès réservé aux classes FA (cette classe lui est masquée ; à retirer de ses affectations)' : '') + '">' + escHtml(p.nom || p.email || '') + ((p.user.matieres || []).length ? ' · ' + escHtml(p.user.matieres.join(', ')) : '') + '</span>'; }).join(' ') : '<em class="pd-empty">Aucun professeur affecté</em>']);
  var rows = c.eleves.length ? '<div class="p-tbl-wrap"><table class="p-tbl sco-tbl"><thead><tr><th>#</th><th>Élève</th><th>Matricule</th><th>Série</th>' + (c.sexeRenseigne ? '<th>Sexe</th>' : '') + '<th>E-mail</th></tr></thead><tbody>' +
    c.eleves.map(function (e, i) { return '<tr><td>' + (i + 1) + '</td><td><strong>' + escHtml(((e.nom || '') + ' ' + (e.prenom || '')).trim() || '—') + '</strong></td><td>' + escHtml(e.matricule || '—') + '</td><td>' + escHtml(e.serie || '—') + '</td>' +
      (c.sexeRenseigne ? '<td>' + (e.sexe === 'M' ? 'Garçon' : e.sexe === 'F' ? 'Fille' : '—') + '</td>' : '') + '<td><span class="sco-mail">' + escHtml(e.email || '—') + '</span></td></tr>'; }).join('') + '</tbody></table></div>'
    : '<p class="pd-empty">Aucun élève actif dans cette classe.</p>';
  return '<div class="sco-card"><div class="sco-card-head"><h3><i class="fas fa-chalkboard-user"></i> ' + escHtml(nom) + (c.fa ? ' <span class="sco-tag">FA</span>' : '') + '</h3>' +
      '<button type="button" class="btn-s" onclick="scoCloseDetail()" aria-label="Fermer le détail"><i class="fas fa-xmark"></i> Fermer</button></div>' +
    '<div class="sco-tiles"><div class="sco-tile main"><b>' + c.effectif + '</b><span><i class="fas fa-users"></i> Effectif total</span></div>' + sexeTile + (c.desactives ? '<div class="sco-tile muted"><b>' + c.desactives + '</b><span>Désactivé(s), non comptés</span></div>' : '') + '</div>' +
    '<dl class="sco-info">' + info.map(function (r) { return '<dt>' + r[0] + '</dt><dd>' + r[1] + '</dd>'; }).join('') + '</dl>' +
    '<div class="pd-sub2">Élèves inscrits (' + c.eleves.length + ')</div>' + rows + '</div>';
}

/* ───────── Navigation (sans redessiner : les transitions CSS restent fluides) ───────── */
function scoGo(el) {
  var k = el.dataset.k, niv = el.dataset.niv, serie = el.dataset.serie, classe = el.dataset.classe;
  if (k === 'niv') { SCO.niv = SCO.niv === niv ? null : niv; SCO.serie = null; SCO.classe = null; }
  else if (k === 'serie') { var same = SCO.niv === niv && SCO.serie === serie; SCO.niv = niv; SCO.serie = same ? null : serie; SCO.classe = null; }
  else if (k === 'classe') { var sameC = SCO.niv === niv && SCO.serie === serie && SCO.classe === classe; SCO.niv = niv; SCO.serie = serie; SCO.classe = sameC ? null : classe; }
  scoSync(true);
}
function scoCloseDetail() { SCO.classe = null; scoSync(false); }
function scoSync(scroll) {
  var root = document.getElementById('sco-tree'); if (!root) return;
  [].forEach.call(root.querySelectorAll('.sco-level'), function (l) { var on = l.dataset.niv === SCO.niv; l.classList.toggle('open', on); l.querySelector('.sco-band-l').setAttribute('aria-expanded', on ? 'true' : 'false'); });
  [].forEach.call(root.querySelectorAll('.sco-serie'), function (s) { var on = s.dataset.niv === SCO.niv && s.dataset.serie === SCO.serie; s.classList.toggle('open', on); s.querySelector('.sco-band-s').setAttribute('aria-expanded', on ? 'true' : 'false'); });
  [].forEach.call(root.querySelectorAll('.sco-class'), function (c) { var on = SCO.classe && c.dataset.classe === SCO.classe && c.dataset.niv === SCO.niv && c.dataset.serie === SCO.serie; c.classList.toggle('on', !!on); c.setAttribute('aria-pressed', on ? 'true' : 'false'); });
  [].forEach.call(root.querySelectorAll('.sco-detail'), function (d) {
    var on = !!SCO.classe && d.dataset.niv === SCO.niv && d.dataset.serie === SCO.serie;
    if (on) d.querySelector('.sco-detail-body').innerHTML = scoDetailHtml(SCO.classe);
    d.classList.toggle('open', on);
    if (on && scroll) setTimeout(function () { try { d.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (e) { /* ignoré */ } }, 120);
  });
}
/** Remet l'état d'ouverture après un redessin du panneau (chargement des données). */
function scoAfterRender() { scoSync(false); }
