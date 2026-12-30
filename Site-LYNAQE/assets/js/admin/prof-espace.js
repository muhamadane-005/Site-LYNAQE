/* ═══════════════════════════════════════════
   ESPACE PROFESSEUR — tableau de bord, mes classes, emploi du temps.
   Complète le module « Exercices et devoirs » (admin/exercices.js). TOUTES les informations viennent de données réelles :
     • profil du professeur (users/{uid} : matières, classes affectées, emploi du temps saisi par l'administration) ;
     • ses exercices (collection exercices, filtrés sur son uid par les règles) ;
     • les élèves de SES classes (collection students, lecture limitée par les règles aux classes qui lui sont affectées).
   Aucune statistique fictive : sans donnée, l'écran l'indique honnêtement. Le professeur PUBLIE, l'élève CONSULTE, le travail se fait sur
   papier : aucune remise numérique, aucune correction en ligne.
═══════════════════════════════════════════ */

var PR = { roster: {}, loading: {}, open: {}, err: {} };
var PR_JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

function prMe() { return window.CURRENT_USER_DOC || {}; }
function prMatieres() { var m = prMe().matieres; return Array.isArray(m) ? m.filter(Boolean) : []; }
/** Classes affectées, filtrées par la règle FA : un professeur dont TOUTES les matières sont LLA ou CAI ne voit que les classes FA (les autres gardent leurs classes). */
function prClasses() { var c = prMe().classes; return Exo.classesVisibles(Array.isArray(c) ? c.filter(Boolean) : [], prMatieres()); }
/** Emploi du temps : un créneau LLA/CAI (ou d'un professeur LLA/CAI) n'est affiché que pour une classe FA. */
function prSlots() {
  var fa = Exo.faOnlyProf(prMatieres());
  return (prMe().emploiDuTemps || []).filter(function (c) { return !c.classe || Exo.isFA(c.classe) || !(fa || Exo.isMatiereFA(c.matiere)); });
}
function prAssigned() { return Array.isArray(prMe().cibleAllowed); }   // false = compte antérieur à la gestion des affectations (aucune restriction de ciblage)
function prTodayName() { var d = new Date().getDay(); return PR_JOURS[(d + 6) % 7]; }
function prChips(list, empty) { return list.length ? list.map(function (x) { return '<span class="pd-chip">' + escHtml(x) + '</span>'; }).join('') : '<em class="pd-empty">' + escHtml(empty) + '</em>'; }

/* ───────── Aiguillage (appelé par buildExoPanel / afterOpenExoPanel) ───────── */
function buildProfPanel(id) {
  if (id === 'pr-dash') return prDash();
  if (id === 'pr-classes') return prClassesPanel();
  if (id === 'pr-edt') return prEdtPanel();
  return null;
}
function afterOpenProfPanel(id) {
  if (!/^pr-/.test(id)) return;
  exoALoad().then(function () { if (currentPanelId === id) exoARefresh(); });
}

/* ───────── Tableau de bord ───────── */
function prCard(icon, title, body, cls) { return '<section class="pd-card ' + (cls || '') + '"><h3><i class="fas ' + icon + '"></i> ' + title + '</h3>' + body + '</section>'; }
function prRow(x) {
  var gtd = x.type === 'gtd';
  var when = gtd ? (x.seanceDate ? Exo.fmtDay(x.seanceDate) + (x.seanceHeure ? ' · ' + x.seanceHeure : '') : '—') : (x.dateRealisation ? 'pour le ' + Exo.fmtDay(x.dateRealisation) : '—');
  return '<li><div><strong>' + escHtml(x.titre || '(sans titre)') + '</strong> ' + exoAStatusBadge(x) + '<small>' + escHtml(x.matiere || '') + ' — ' + escHtml(exoACibleText(x) || '—') + '</small></div><span class="pd-when">' + escHtml(when) + '</span></li>';
}
function prList(items, empty) { return items.length ? '<ul class="pd-list">' + items.map(prRow).join('') + '</ul>' : '<p class="pd-empty">' + escHtml(empty) + '</p>'; }

function prDash() {
  var me = prMe(), mine = ExoA.items, ready = ExoA.loaded;
  var st = function (k) { return mine.filter(function (x) { return exoAEffective(x) === k; }); };
  var today = Exo.dayKey(new Date(exoANow()));
  var gtdNext = mine.filter(function (x) { var s = exoAEffective(x); return x.type === 'gtd' && x.seanceDate && x.seanceDate >= today && s !== 'archive'; })
    .sort(function (a, b) { return String(a.seanceDate).localeCompare(String(b.seanceDate)); }).slice(0, 5);
  var prog = st('programme').sort(function (a, b) { return Exo.toMs(a.publishAt) - Exo.toMs(b.publishAt); }).slice(0, 5);
  var recent = st('publie').sort(function (a, b) { return Exo.toMs(b.publishAt) - Exo.toMs(a.publishAt); }).slice(0, 6);
  var slotsToday = prSlots().filter(function (c) { return c.jour === prTodayName(); });
  var classes = prClasses(), noAffect = prAssigned() && !classes.length;

  var alerts = '';
  if (noAffect) alerts += '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> <strong>Aucune classe ne vous est affectée.</strong> Vous pouvez préparer des brouillons, mais pas diffuser d’exercice : demandez à l’administration de renseigner vos classes.</div>';
  if (!prAssigned() && !classes.length) alerts += '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Vos classes ne sont pas encore renseignées dans votre profil : l’administration peut les définir depuis « Professeurs ».</div>';
  if (ready && !ExoA.scol) alerts += '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Les niveaux, séries et classes de l’établissement n’ont pas encore été enregistrés par l’administration : vous pouvez enregistrer des brouillons.</div>';

  var stats = '<div class="p-stats pd-stats">' +
    [['Publiés', st('publie').length, 'fa-bullhorn'], ['Programmés', st('programme').length, 'fa-clock'], ['Brouillons', st('brouillon').length, 'fa-pen-ruler'], ['Archivés', st('archive').length, 'fa-box-archive']].map(function (s) {
      return '<div class="p-stat"><div class="p-stat-n">' + (ready ? s[1] : '…') + '</div><div class="p-stat-l"><i class="fas ' + s[2] + '"></i> ' + s[0] + '</div></div>'; }).join('') + '</div>';

  var edt = slotsToday.length
    ? '<ul class="pd-list">' + slotsToday.map(function (c) { return '<li><div><strong>' + escHtml(c.matiere) + '</strong><small>' + escHtml([c.classe, c.salle ? 'Salle ' + c.salle : ''].filter(Boolean).join(' · ') || '—') + '</small></div><span class="pd-when">' + escHtml(c.debut + '–' + c.fin) + '</span></li>'; }).join('') + '</ul>'
    : '<p class="pd-empty">' + ((me.emploiDuTemps || []).length ? 'Aucun cours prévu aujourd’hui (' + prTodayName().toLowerCase() + ').' : 'Votre emploi du temps n’a pas encore été renseigné par l’administration.') + '</p>';

  return '<div class="p-title">Tableau de bord</div><div class="p-sub">' + escHtml(me.nom || 'Professeur') + ' — vos exercices, vos classes et vos prochaines séances</div>' + alerts +
    '<div class="btn-row pd-actions"><button class="btn-p" onclick="exoAOpenForm(\'classe\')"><i class="fas fa-circle-plus"></i> Nouvel exercice de classe</button> <button class="btn-s" onclick="exoAOpenForm(\'gtd\')"><i class="fas fa-microscope"></i> Nouvel exercice GTD</button></div>' +
    stats +
    '<div class="pd-grid">' +
      prCard('fa-people-roof', 'Mes classes', '<div class="pd-chips">' + prChips(classes, 'Aucune classe affectée') + '</div>' + (classes.length ? '<a class="pd-link" onclick="openPanel(\'pr-classes\', prLink(\'pr-classes\'))">Voir les élèves <i class="fas fa-arrow-right"></i></a>' : '')) +
      prCard('fa-book', 'Mes matières', '<div class="pd-chips">' + prChips(prMatieres(), 'Aucune matière renseignée') + '</div>') +
      prCard('fa-clock', 'Aujourd’hui — ' + escHtml(prTodayName()), edt + '<a class="pd-link" onclick="openPanel(\'pr-edt\', prLink(\'pr-edt\'))">Emploi du temps complet <i class="fas fa-arrow-right"></i></a>') +
      prCard('fa-microscope', 'Prochaines séances GTD', ready ? prList(gtdNext, 'Aucune séance GTD à venir. Préparez-en une à l’avance depuis « Exercices GTD ».') : '<p class="pd-empty">Chargement…</p>', 'wide') +
      prCard('fa-calendar-check', 'Publications programmées', ready ? prList(prog, 'Aucune publication programmée.') : '<p class="pd-empty">Chargement…</p>') +
      prCard('fa-clock-rotate-left', 'Historique des publications', ready ? prList(recent, 'Aucun exercice publié pour le moment.') : '<p class="pd-empty">Chargement…</p>', 'wide') +
    '</div>' + EXO_PAPER;
}
function prLink(id) { return Array.prototype.filter.call(document.querySelectorAll('.sb-link'), function (l) { return (l.getAttribute('onclick') || '').indexOf("'" + id + "'") >= 0; })[0] || null; }

/* ───────── Mes classes ───────── */
function prClassesPanel() {
  var classes = prClasses(), scol = ExoA.scol;
  var head = '<div class="p-title">Mes classes</div><div class="p-sub">Les classes qui vous sont affectées par l’administration, avec leurs élèves et vos exercices</div>';
  if (!classes.length) return head + '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune classe ne vous est affectée pour le moment. L’administration les renseigne depuis « Professeurs ».</div>';
  return head + '<div class="pd-classes">' + classes.map(function (c) {
    var niv = Exo.niveauScolaire(c, ''), list = PR.roster[c], exos = ExoA.items.filter(function (x) { return x.type === 'classe' && (x.classes || []).indexOf(c) >= 0; });
    var live = exos.filter(function (x) { return exoAEffective(x) === 'publie'; }).length, prog = exos.filter(function (x) { return exoAEffective(x) === 'programme'; }).length;
    var serie = list && list.length ? (list.map(function (s) { return s.serie; }).filter(Boolean)[0] || '') : '';
    var open = !!PR.open[c], q = encodeURIComponent(c);
    var body = '<div class="pd-meta">' + [niv ? '<span><i class="fas fa-layer-group"></i> ' + escHtml(niv) + '</span>' : '', serie ? '<span><i class="fas fa-flask"></i> Série ' + escHtml(serie) + '</span>' : '',
        '<span><i class="fas fa-users"></i> ' + (list ? list.length + ' élève(s)' : 'effectif non chargé') + '</span>', '<span><i class="fas fa-bullhorn"></i> ' + live + ' publié(s)</span>', prog ? '<span><i class="fas fa-clock"></i> ' + prog + ' programmé(s)</span>' : ''].filter(Boolean).join('') + '</div>' +
      '<div class="btn-row"><button class="btn-s" onclick="prToggle(decodeURIComponent(\'' + q + '\'))"><i class="fas fa-' + (open ? 'chevron-up' : 'list') + '"></i> ' + (open ? 'Masquer' : 'Voir') + ' les élèves</button> ' +
      '<button class="btn-s" onclick="exoAOpenForm(\'classe\')"><i class="fas fa-circle-plus"></i> Nouvel exercice</button></div>';
    if (open) body += prRoster(c, list);
    if (exos.length) body += '<div class="pd-sub2">Exercices de cette classe</div><ul class="pd-list">' + exos.slice(0, 6).map(prRow).join('') + '</ul>';
    return prCard('fa-chalkboard', escHtml(c) + (Exo.isFA(c) ? ' <span class="sco-tag" title="Regroupement pédagogique du niveau">FA</span>' : ''), body);
  }).join('') + '</div>';
}
function prRoster(c, list) {
  if (PR.loading[c]) return '<p class="pd-empty"><i class="fas fa-spinner fa-spin"></i> Chargement des élèves…</p>';
  if (PR.err[c]) return '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> ' + escHtml(PR.err[c]) + '</div>';
  if (!list) return '';
  if (!list.length) return '<p class="pd-empty">Aucun élève n’est enregistré dans cette classe.</p>';
  return '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Élève</th><th>Matricule</th><th>Série</th></tr></thead><tbody>' + list.map(function (s) {
    return '<tr><td><strong>' + escHtml(((s.nom || '') + ' ' + (s.prenom || '')).trim() || '—') + '</strong></td><td>' + escHtml(s.matricule || '—') + '</td><td>' + escHtml(s.serie || '—') + '</td></tr>'; }).join('') + '</tbody></table></div>';
}
async function prToggle(c) {
  PR.open[c] = !PR.open[c];
  if (PR.open[c] && !PR.roster[c] && !PR.loading[c]) {
    PR.loading[c] = true; PR.err[c] = ''; exoARefresh();
    try {
      var s = await db.collection('students').where('classe', '==', c).get();
      PR.roster[c] = s.docs.map(function (d) { return d.data(); }).filter(function (x) { return x.actif !== false; })
        .sort(function (a, b) { return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr') || String(a.prenom || '').localeCompare(String(b.prenom || ''), 'fr'); });
    } catch (e) { PR.err[c] = e.code === 'permission-denied' ? 'Accès refusé : cette classe ne vous est pas affectée.' : 'Chargement impossible (' + (e.code || e.message) + ').'; }
    PR.loading[c] = false;
  }
  exoARefresh();
}

/* ───────── Emploi du temps (saisi par l'administration ; lecture seule pour le professeur) ───────── */
function prEdtPanel() {
  var slots = prSlots(), today = prTodayName();
  var head = '<div class="p-title">Emploi du temps</div><div class="p-sub">Vos créneaux de cours, tels que renseignés par l’administration</div>';
  if (!slots.length && (prMe().emploiDuTemps || []).length) return head + '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun créneau de votre emploi du temps ne concerne vos classes (les matières LLA et CAI ne s’enseignent que dans les classes FA).</div>';
  if (!slots.length) return head + '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Votre emploi du temps n’a pas encore été renseigné. L’administration le saisit depuis « Professeurs » ; aucun créneau n’est inventé en attendant.</div>';
  var days = PR_JOURS.filter(function (j) { return slots.some(function (c) { return c.jour === j; }); });
  return head + '<div class="pd-edt">' + days.map(function (j) {
    return '<section class="pd-day' + (j === today ? ' today' : '') + '"><h3>' + j + (j === today ? ' <small>aujourd’hui</small>' : '') + '</h3><ul class="pd-list">' +
      slots.filter(function (c) { return c.jour === j; }).map(function (c) { return '<li><div><strong>' + escHtml(c.matiere) + '</strong><small>' + escHtml([c.classe, c.salle ? 'Salle ' + c.salle : ''].filter(Boolean).join(' · ') || '—') + '</small></div><span class="pd-when">' + escHtml(c.debut + '–' + c.fin) + '</span></li>'; }).join('') + '</ul></section>';
  }).join('') + '</div>';
}
