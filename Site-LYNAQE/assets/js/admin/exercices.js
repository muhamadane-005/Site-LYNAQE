/* ═══════════════════════════════════════════
   ESPACE PROFESSEUR — « Exercices et devoirs » (exercices de classe, exercices GTD, banque, calendrier)
   + panneaux du Super Admin : comptes professeurs, niveaux / séries / classes.

   S'intègre au tableau de bord d'administration existant (rôle « prof » dans BASE_ROLES, panneaux ouverts par
   openPanel/buildPanel). Rien d'autre n'est modifié.

   Le professeur PUBLIE ; l'élève CONSULTE ; le travail se fait sur papier. Aucune remise numérique n'existe.
═══════════════════════════════════════════ */

var ExoA = { items: [], loaded: false, scol: null, tab: { classe: 'tous', gtd: 'tous' }, edit: null, keep: [], files: [], calMonth: null, calTab: 'seances', bankMat: '', bankQ: '', profs: [], profsLoaded: false, busy: false, pendingEdit: null };

function exoAUid() { return firebase.auth().currentUser && firebase.auth().currentUser.uid; }
function exoAProfNom() { return (window.CURRENT_USER_DOC && CURRENT_USER_DOC.nom) || ''; }
function exoANow() { return typeof exoNow === 'function' ? exoNow() : Date.now(); }
function exoAFmt(ts) { var t = Exo.toMs(ts); return t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''; }
function exoAIsoLocal(ms) { var d = new Date(ms); return Exo.dayKey(d) + 'T' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2); }
/** Périmètre du professeur d'après ses AFFECTATIONS (users/{uid}.cibleAllowed, défini par l'administration et imposé par les règles de sécurité).
    null = compte antérieur à la gestion des affectations : aucune restriction de l'interface (les règles restent juges). */
function exoAAllowed() {
  var al = window.CURRENT_USER_DOC && CURRENT_USER_DOC.cibleAllowed;
  if (!Array.isArray(al)) return null;
  var classes = [], niv = {};
  al.forEach(function (k) {
    if (k.indexOf('classe:') === 0) classes.push(k.slice(7));
    else if (k.indexOf('gtd:') === 0) { var m = k.slice(4).split('|'); niv[m[0]] = niv[m[0]] || []; if (m[1] && m[1] !== '*') niv[m[0]].push(m[1]); }
  });
  return { classes: classes, niveaux: niv };
}
/** config/scolarite filtrée sur le périmètre du professeur : seules SES classes et les niveaux/séries de ses classes sont proposés. */
function exoAScol() {
  var s = ExoA.scol, a = exoAAllowed(), fa = Exo.faOnlyProf(exoAMatieres());
  if (!s || (!a && !fa)) return s;
  // Règle FA : un professeur dont toutes les matières sont LLA ou CAI ne se voit proposer que des classes FA (les autres gardent toutes leurs classes)
  var classes = Exo.classesVisibles((s.classes || []).filter(function (c) { return !a || a.classes.indexOf(c) >= 0; }), exoAMatieres());
  if (!a) return { classes: classes, niveaux: s.niveaux };
  return {
    classes: classes,
    niveaux: (s.niveaux || []).filter(function (n) { return a.niveaux[n.nom]; }).map(function (n) { var allowed = a.niveaux[n.nom]; return { nom: n.nom, series: (n.series || []).filter(function (x) { return allowed.indexOf(x) >= 0; }) }; })
  };
}
function exoAMatieres() { var m = window.CURRENT_USER_DOC && CURRENT_USER_DOC.matieres; return Array.isArray(m) ? m : []; }
/** Cases à cocher des classes pour une matière donnée : LLA et CAI ne proposent que les classes FA. */
function exoAClassBoxes(classes, matiere, checked) {
  var list = Exo.classesPourMatiere(classes, matiere);
  return (list.map(function (c) { return '<label><input type="checkbox" name="exa-classe" value="' + escHtml(c) + '"' + (checked.indexOf(c) >= 0 ? ' checked' : '') + '> ' + escHtml(c) + (Exo.isFA(c) ? ' <span class="sco-tag" title="Regroupement pédagogique du niveau">FA</span>' : '') + '</label>'; }).join('') || '<em style="color:var(--gray-500)">' + (classes.length && Exo.isMatiereFA(matiere) ? 'Aucune classe FA ne vous est affectée' : 'Aucune classe enregistrée') + '</em>') +
    (Exo.isMatiereFA(matiere) ? '<div class="exa-fa-note"><i class="fas fa-circle-info"></i> Les matières LLA et CAI ne s’enseignent que dans les classes FA.</div>' : '');
}
/** Changement de matière dans le formulaire : la liste des classes suit la règle FA, en conservant les cases déjà cochées. */
function exoAMatChange() {
  var box = document.getElementById('exa-classes'), m = document.getElementById('exa-matiere'); if (!box || !m) return;
  var checked = Array.prototype.map.call(box.querySelectorAll('input[name="exa-classe"]:checked'), function (c) { return c.value; });
  box.innerHTML = exoAClassBoxes((exoAScol() && exoAScol().classes) || [], m.value, checked);
}
function exoAById(id) { return ExoA.items.filter(function (x) { return x._id === id; })[0]; }
function exoAEffective(x) { return Exo.effectiveStatus(x, exoANow()); }

/* ───────── Chargement ───────── */
async function exoALoad() {
  if (typeof exoSyncClock === 'function') await exoSyncClock();
  try { var c = await db.collection('config').doc('scolarite').get(); ExoA.scol = c.exists ? c.data() : null; } catch (e) { ExoA.scol = null; }
  try {
    var s = await db.collection('exercices').where('profUid', '==', exoAUid()).get();
    ExoA.items = s.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); })
      .sort(function (a, b) { return Math.max(Exo.toMs(b.updatedAt), Exo.toMs(b.createdAt)) - Math.max(Exo.toMs(a.updatedAt), Exo.toMs(a.createdAt)); });
    ExoA.loaded = true;
  } catch (e) { console.error('Erreur chargement exercices :', e.code, e.message); ExoA.items = []; ExoA.loaded = true; toast2('Chargement impossible : ' + (e.code === 'permission-denied' ? 'droits insuffisants (compte professeur ?)' : e.message), 'var(--red)', 'fa-circle-xmark'); }
}
function exoARefresh() { if (currentPanelId && /^(ex-|pr-|scolarite-manage)/.test(currentPanelId)) { document.getElementById('adm-main').innerHTML = buildPanel(currentPanelId); if (currentPanelId === 'scolarite-manage' && typeof scoAfterRender === 'function') scoAfterRender(); } }

/** Appelé par openPanel après l'affichage initial : charge les données puis réaffiche. */
function afterOpenExoPanel(id) {
  if (/^pr-/.test(id) && typeof afterOpenProfPanel === 'function') afterOpenProfPanel(id);
  if (/^ex-/.test(id)) { ExoA.edit = ExoA.pendingEdit; ExoA.pendingEdit = null; exoALoad().then(function () { if (currentPanelId === id) exoARefresh(); }); }
  if (id === 'scolarite-manage') { if (typeof SCO !== 'undefined') { SCO.niv = SCO.serie = SCO.classe = null; } exoALoadScol().then(function () { if (currentPanelId === id) exoARefresh(); }); }
}

/* ───────── Aiguillage des panneaux ───────── */
function buildExoPanel(id) {
  if (/^pr-/.test(id) && typeof buildProfPanel === 'function') return buildProfPanel(id);
  if (id === 'ex-classe') return exoAListPanel('classe');
  if (id === 'ex-gtd') return exoAListPanel('gtd');
  if (id === 'ex-banque') return exoABankPanel();
  if (id === 'ex-cal') return exoACalPanel();
  if (id === 'scolarite-manage') return exoAScolPanel();
  return null;
}

var EXO_PAPER = '<div class="exa-paper"><i class="fas fa-pen"></i> <strong>Rappel :</strong> les élèves réalisent les exercices <strong>sur papier</strong> et vous les remettent directement. La plateforme sert à distribuer, consulter, organiser et archiver : il n’y a ni dépôt de copies, ni correction en ligne, ni notes.</div>';

/* ───────── Liste (classe / GTD) ───────── */
function exoACibleText(x) {
  if (x.type === 'gtd') return [x.niveau, x.serie && x.serie !== '*' ? 'Série ' + x.serie : (x.niveau ? 'Toutes les séries' : '')].filter(Boolean).join(' · ');
  return (x.classes || []).join(', ');
}
function exoAStatusBadge(x) {
  var st = exoAEffective(x), lab = Exo.STATUTS[st];
  if (st === 'programme') lab = 'Programmé · ' + exoAFmt(x.publishAt);
  return '<span class="exa-st ' + st + '">' + escHtml(lab) + '</span>';
}
function exoAItem(x) {
  var st = exoAEffective(x), future = st === 'programme', canDelete = st === 'brouillon' || future, gtd = x.type === 'gtd';
  var id = escHtml(x._id);
  return '<div class="exa-item' + (gtd ? ' gtd' : '') + '"><div><h4>' + escHtml(x.titre || '(sans titre)') + '</h4> ' + exoAStatusBadge(x) + '</div>' +
    '<small>' + escHtml(x.matiere || 'Matière à définir') + (x.chapitre ? ' · ' + escHtml(x.chapitre) : '') + ' — ' + escHtml(exoACibleText(x) || 'Destinataires à définir') + '</small>' +
    '<small>' + (gtd && x.seanceDate ? '<i class="fas fa-calendar-day"></i> Séance GTD : <strong>' + escHtml(Exo.fmtDayLong(x.seanceDate)) + (x.seanceHeure ? ' à ' + escHtml(x.seanceHeure) : '') + '</strong> · ' : '') +
      (!gtd && x.dateRealisation ? '<i class="fas fa-calendar-check"></i> À réaliser pour le ' + escHtml(Exo.fmtDay(x.dateRealisation)) + ' · ' : '') +
      (x.publishAt ? '<i class="fas fa-bullhorn"></i> Publication : ' + escHtml(exoAFmt(x.publishAt)) : 'Non publié') + ' · ' + (x.documents || []).length + ' document(s) · version ' + (x.revision || 1) + '</small>' +
    '<div class="exa-row"><button class="btn-s" onclick="exoAOpenForm(\'' + x.type + '\',\'' + id + '\')"><i class="fas fa-pen"></i> Modifier</button>' +
      '<button class="btn-s" onclick="exoADuplicate(\'' + id + '\')"><i class="fas fa-copy"></i> Dupliquer</button>' +
      (st === 'publie' ? '<button class="btn-s" onclick="exoAArchive(\'' + id + '\')"><i class="fas fa-box-archive"></i> Archiver</button>' : '') +
      (st === 'archive' ? '<button class="btn-s" onclick="exoAUnarchive(\'' + id + '\')"><i class="fas fa-rotate-left"></i> Remettre en ligne</button>' : '') +
      (canDelete ? '<button class="btn-d" onclick="exoADelete(\'' + id + '\')"><i class="fas fa-trash"></i> Supprimer</button>' : '') + '</div></div>';
}
function exoAListPanel(type) {
  if (ExoA.edit && ExoA.edit.type === type) return exoAFormPanel();
  var mine = ExoA.items.filter(function (x) { return x.type === type; });
  var tabs = [['tous', 'Tous'], ['brouillon', 'Brouillons'], ['programme', 'Programmés'], ['publie', 'Publiés'], ['archive', 'Archivés']];
  var cnt = function (k) { return k === 'tous' ? mine.length : mine.filter(function (x) { return exoAEffective(x) === k; }).length; };
  var cur = ExoA.tab[type], shown = mine.filter(function (x) { return cur === 'tous' || exoAEffective(x) === cur; });
  var title = type === 'gtd' ? 'Exercices GTD' : 'Exercices de classe';
  return '<div class="p-title">' + title + '</div><div class="p-sub">' + (type === 'gtd' ? 'Préparez à l’avance les séances de GTD : l’exercice apparaît dans l’espace GTD des élèves du niveau et de la série choisis.' : 'Publiez des exercices pour une ou plusieurs classes.') + '</div>' + EXO_PAPER +
    '<div class="btn-row" style="margin-bottom:12px"><button class="btn-p" onclick="exoAOpenForm(\'' + type + '\')"><i class="fas fa-circle-plus"></i> ' + (type === 'gtd' ? 'Nouvel exercice GTD' : 'Nouvel exercice de classe') + '</button></div>' +
    '<div class="exa-tabs">' + tabs.map(function (t) { return '<button class="' + (cur === t[0] ? 'on' : '') + '" onclick="exoATab(\'' + type + '\',\'' + t[0] + '\')">' + t[1] + ' (' + cnt(t[0]) + ')</button>'; }).join('') + '</div>' +
    (!ExoA.loaded ? '<div class="p-alert pa-info"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>' : (shown.map(exoAItem).join('') || '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun exercice dans cette catégorie.</div>'));
}
function exoATab(type, tab) { ExoA.tab[type] = tab; exoARefresh(); }

/* ───────── Formulaire ───────── */
/** Ouvre le formulaire dans le bon panneau (classe ou GTD), même depuis la banque ou le calendrier. */
function exoAGo(edit) {
  var panel = edit.type === 'gtd' ? 'ex-gtd' : 'ex-classe';
  ExoA.keep = edit.src ? (edit.src.documents || []).slice() : []; ExoA.files = [];
  if (currentPanelId === panel) { ExoA.edit = edit; exoARefresh(); window.scrollTo({ top: 0 }); return; }
  ExoA.pendingEdit = edit;
  var link = Array.prototype.filter.call(document.querySelectorAll('.sb-link'), function (l) { return (l.getAttribute('onclick') || '').indexOf("'" + panel + "'") >= 0; })[0];
  openPanel(panel, link || null);
}
function exoAOpenForm(type, id) { exoAGo({ type: type, id: id || null, src: id ? exoAById(id) : null, dup: false }); }
function exoACloseForm() { ExoA.edit = null; ExoA.files = []; ExoA.keep = []; exoARefresh(); }
function exoADuplicate(id) {
  var src = exoAById(id); if (!src) return;
  exoAGo({ type: src.type, id: null, src: src, dup: true });
  toast2('Exercice dupliqué : choisissez les nouveaux destinataires, puis enregistrez.', null, 'fa-copy');
}

function exoAFormPanel() {
  var e = ExoA.edit, x = e.src || {}, gtd = e.type === 'gtd', scol = exoAScol(), uid = exoAUid();
  var mats = Exo.clean(window.CURRENT_USER_DOC && CURRENT_USER_DOC.matieres ? CURRENT_USER_DOC.matieres.join('|') : '').split('|').filter(Boolean).concat(typeof MATS !== 'undefined' ? MATS : []);
  var chaps = Exo.distinct(ExoA.items, 'chapitre');
  var niveaux = (scol && scol.niveaux) || [], classes = (scol && scol.classes) || [];
  var curNiv = x.niveau || (niveaux[0] && niveaux[0].nom) || '', series = (niveaux.filter(function (n) { return n.nom === curNiv; })[0] || {}).series || [];
  var visible = e.id && Exo.toMs(x.publishAt) && Exo.toMs(x.publishAt) <= exoANow() && x.status !== 'brouillon';
  var stateNow = e.id ? exoAEffective(x) : 'brouillon', isLive = e.id && (stateNow === 'publie' || stateNow === 'archive' || stateNow === 'programme');
  var defMode = isLive ? 'keep' : 'publie';
  var noConfig = !scol || (gtd ? !niveaux.length : !classes.length), noAffect = exoAAllowed() && !exoAAllowed().classes.length;
  var h = '<div class="p-title">' + (e.id ? 'Modifier l’exercice' : (e.dup ? 'Nouvel exercice (copie)' : (gtd ? 'Nouvel exercice GTD' : 'Nouvel exercice de classe'))) + '</div>' +
    '<div class="p-sub">' + (gtd ? 'Exercice destiné à une séance de GTD' : 'Exercice destiné à une ou plusieurs classes') + '</div>' + EXO_PAPER +
    (noAffect ? '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> <strong>Aucune classe ne vous est affectée</strong> : vous pouvez enregistrer un brouillon, mais pas diffuser. Demandez à l’administration de renseigner vos classes.</div>' : '') +
    (noConfig && !noAffect ? '<div class="p-alert pa-info"><i class="fas fa-triangle-exclamation"></i> L’administration n’a pas encore enregistré les ' + (gtd ? 'niveaux et séries' : 'classes') + ' de l’établissement (Super Admin → « Niveaux, séries et classes »). Vous pouvez enregistrer un brouillon, mais pas diffuser.</div>' : '') +
    (isLive && visible ? '<div class="p-alert pa-info"><i class="fas fa-bell"></i> Cet exercice est déjà visible : les élèves concernés seront <strong>informés de la modification</strong>.</div>' : '') +
    '<div class="p-form exa-form">' +
    '<fieldset><legend>Contenu</legend>' +
      '<div class="pf-fg"><label>Titre *</label><input id="exa-titre" maxlength="150" value="' + escHtml(x.titre || '') + '"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Matière *</label><input id="exa-matiere" list="exa-mats" maxlength="100" oninput="exoAMatChange()" value="' + escHtml(x.matiere || '') + '"><datalist id="exa-mats">' + Exo.distinct(mats.map(function (m) { return { m: m }; }), 'm').map(function (m) { return '<option value="' + escHtml(m) + '">'; }).join('') + '</datalist></div>' +
        '<div class="pf-fg"><label>Chapitre ou leçon</label><input id="exa-chapitre" list="exa-chaps" maxlength="150" value="' + escHtml(x.chapitre || '') + '"><datalist id="exa-chaps">' + chaps.map(function (c) { return '<option value="' + escHtml(c) + '">'; }).join('') + '</datalist></div></div>' +
      '<div class="pf-fg"><label>Consignes détaillées *</label><textarea id="exa-consignes" style="height:150px" maxlength="8000">' + escHtml(x.consignes || '') + '</textarea></div>' +
      '<div class="pf-fg"><label>Informations complémentaires (facultatif)</label><textarea id="exa-infos" maxlength="2000">' + escHtml(x.infos || '') + '</textarea></div></fieldset>' +
    '<fieldset><legend>Destinataires</legend>' + (gtd
      ? '<div class="pf-row"><div class="pf-fg"><label>Niveau *</label><select id="exa-niveau" onchange="exoALevelChange()"><option value="">— Choisir —</option>' + niveaux.map(function (n) { return '<option' + (n.nom === x.niveau ? ' selected' : '') + '>' + escHtml(n.nom) + '</option>'; }).join('') + '</select></div>' +
          '<div class="pf-fg" id="exa-serie-wrap"' + (series.length ? '' : ' style="display:none"') + '><label>Série *</label><select id="exa-serie">' + exoASerieOptions(series, x.serie) + '</select></div></div>' +
        '<div class="pf-row"><div class="pf-fg"><label>Date de la séance GTD *</label><input id="exa-seance" type="date" value="' + escHtml(x.seanceDate || '') + '"></div>' +
          '<div class="pf-fg"><label>Heure de la séance (facultatif)</label><input id="exa-heure" type="time" value="' + escHtml(x.seanceHeure || '') + '"></div></div>' +
        '<div class="p-alert pa-info" style="margin:0"><i class="fas fa-circle-info"></i> Les élèves du niveau et de la série choisis reçoivent l’exercice automatiquement dans leur espace GTD. La <strong>date de séance</strong> et la <strong>date de publication</strong> sont distinctes : publiez plusieurs jours à l’avance.</div>'
      : '<div class="pf-fg"><label>Classe(s) destinataire(s) *</label><div class="exa-checks" id="exa-classes">' + exoAClassBoxes(classes, x.matiere || '', x.classes || []) + '</div></div>' +
        '<div class="pf-fg"><label>Date prévue de réalisation (facultatif)</label><input id="exa-realisation" type="date" value="' + escHtml(x.dateRealisation || '') + '"></div>') + '</fieldset>' +
    '<fieldset><legend>Documents joints (PDF, Word, images — 15 Mo, 8 au plus)</legend><div class="exa-files" id="exa-files">' + exoAFilesHtml() + '</div>' +
      '<input id="exa-fileinput" type="file" multiple accept="application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp,image/gif" onchange="exoAAddFiles(this.files)"></fieldset>' +
    '<fieldset><legend>Publication</legend><div class="exa-radios">' +
      (isLive ? '<label><input type="radio" name="exa-mode" value="keep" ' + (defMode === 'keep' ? 'checked' : '') + '> Conserver l’état actuel (' + escHtml(Exo.STATUTS[stateNow]) + ')</label>' : '') +
      '<label><input type="radio" name="exa-mode" value="publie" ' + (defMode === 'publie' ? 'checked' : '') + '> Publier immédiatement</label>' +
      '<label><input type="radio" name="exa-mode" value="programme"> Programmer la publication le <input id="exa-publishat" type="datetime-local" value="' + (x.status === 'programme' && Exo.toMs(x.publishAt) > exoANow() ? exoAIsoLocal(Exo.toMs(x.publishAt)) : '') + '"></label>' +
      (isLive ? '' : '<label><input type="radio" name="exa-mode" value="brouillon"> Enregistrer comme brouillon (non visible)</label>') + '</div></fieldset>' +
    '<div class="btn-row"><button class="btn-p" id="exa-save" onclick="exoASave()"><i class="fas fa-floppy-disk"></i> Enregistrer</button> <button class="btn-s" onclick="exoACloseForm()">Annuler</button></div><div id="exa-err" class="p-alert" style="display:none;margin-top:10px;background:rgba(239,68,68,.1);color:#fca5a5;border-color:#ef4444"></div></div>';
  return h;
}
function exoASerieOptions(series, cur) { return '<option value="*">Toutes les séries</option>' + series.map(function (s) { return '<option' + (s === cur ? ' selected' : '') + '>' + escHtml(s) + '</option>'; }).join(''); }
function exoALevelChange() {
  var niv = document.getElementById('exa-niveau').value, n = ((exoAScol() && exoAScol().niveaux) || []).filter(function (x) { return x.nom === niv; })[0], series = n ? n.series : [];
  var w = document.getElementById('exa-serie-wrap'); w.style.display = series.length ? '' : 'none';
  document.getElementById('exa-serie').innerHTML = exoASerieOptions(series, '');
}
function exoAFilesHtml() {
  return ExoA.keep.map(function (d, i) { return '<div class="exa-file"><i class="fas fa-paperclip"></i> ' + escHtml(d.name) + ' <small>(' + (typeof exoSize === 'function' ? exoSize(d.size) : d.size) + ')</small> <button class="btn-d" type="button" onclick="exoARemoveDoc(' + i + ')" title="Retirer"><i class="fas fa-xmark"></i></button></div>'; }).join('') +
    ExoA.files.map(function (f, i) { return '<div class="exa-file"><i class="fas fa-file-arrow-up"></i> ' + escHtml(f.name) + ' <small>(nouveau)</small> <button class="btn-d" type="button" onclick="exoARemoveFile(' + i + ')" title="Retirer"><i class="fas fa-xmark"></i></button></div>'; }).join('') ||
    '<div style="color:var(--gray-500);font-size:.78rem">Aucun document joint.</div>';
}
function exoAAddFiles(list) {
  var err = [];
  Array.prototype.forEach.call(list || [], function (f) {
    var v = Exo.validateFile({ name: f.name, type: f.type, size: f.size });
    if (v) err.push(v); else if (ExoA.keep.length + ExoA.files.length >= Exo.FILES_MAX) err.push('8 documents au plus.'); else ExoA.files.push(f);
  });
  document.getElementById('exa-files').innerHTML = exoAFilesHtml(); document.getElementById('exa-fileinput').value = '';
  if (err.length) exoAError(err.join(' '));
}
function exoARemoveFile(i) { ExoA.files.splice(i, 1); document.getElementById('exa-files').innerHTML = exoAFilesHtml(); }
function exoARemoveDoc(i) { ExoA.keep.splice(i, 1); document.getElementById('exa-files').innerHTML = exoAFilesHtml(); }
function exoAError(msg) { var el = document.getElementById('exa-err'); if (!el) return toast2(msg, 'var(--red)', 'fa-circle-xmark'); el.style.display = msg ? 'block' : 'none'; el.innerHTML = msg ? '<i class="fas fa-circle-exclamation"></i> ' + escHtml(msg) : ''; if (msg) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); }

/* ───────── Enregistrement ───────── */
async function exoASave() {
  if (ExoA.busy) return;
  var e = ExoA.edit, x = e.src || {}, gtd = e.type === 'gtd', uid = exoAUid(), g = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
  var modeEl = document.querySelector('input[name="exa-mode"]:checked'), mode = modeEl ? modeEl.value : 'publie';
  var classes = Array.prototype.map.call(document.querySelectorAll('input[name="exa-classe"]:checked'), function (c) { return c.value; });
  var f = { type: e.type, mode: mode === 'keep' ? (x.status === 'brouillon' ? 'brouillon' : 'publie') : mode, titre: g('exa-titre'), consignes: document.getElementById('exa-consignes').value, matiere: g('exa-matiere'), chapitre: g('exa-chapitre'),
    classes: classes, niveau: g('exa-niveau'), serie: g('exa-serie'), seanceDate: g('exa-seance'), dateRealisation: g('exa-realisation'),
    publishAtMs: mode === 'programme' ? new Date(g('exa-publishat')).getTime() || 0 : 0, nowMs: exoANow() };
  if (gtd && f.niveau && !document.getElementById('exa-serie-wrap').offsetParent) f.serie = '';
  var ctx = { series: {} }; (((exoAScol() && exoAScol().niveaux) || [])).forEach(function (n) { ctx.series[n.nom] = n.series || []; });
  var errs = Exo.validate(f, ctx); if (errs.length) return exoAError(errs.join(' '));
  exoAError('');
  var scolOk = gtd ? (exoAScol() && (exoAScol().niveaux || []).length) : (exoAScol() && (exoAScol().classes || []).length);
  if (f.mode !== 'brouillon' && !scolOk) return exoAError('Les niveaux, séries et classes de l’établissement ne sont pas encore enregistrés : seul un brouillon peut être enregistré.');

  ExoA.busy = true; var btn = document.getElementById('exa-save'); if (btn) { btn.disabled = true; btn.textContent = 'Enregistrement…'; }
  var id = e.id || db.collection('exercices').doc().id, TS = firebase.firestore.FieldValue.serverTimestamp(), documents = ExoA.keep.slice(), sentNow = [];
  try {
    // 1. Documents : copie des pièces d'un exercice dupliqué, puis téléversement des nouveaux fichiers
    if (e.dup && documents.length) { documents = await exoACopyDocs(documents, uid, id); sentNow = documents.map(function (d) { return d.path; }); }
    for (var i = 0; i < ExoA.files.length; i++) {
      var file = ExoA.files[i], path = 'exercices/' + uid + '/' + id + '/' + Date.now() + '-' + i + '-' + Exo.safeFileName(file.name);
      if (!LynBlob.legacy()) { var up = await LynBlob.upload(file, path); path = up.path; sentNow.push(path); }   // Vercel Blob (magasin privé) : chemin final conservé dans la fiche
      else await storage.ref(path).put(file, { contentType: file.type });                                      // ── Ancien code Firebase Storage (retour arrière) ──
      documents.push({ name: file.name.slice(0, 120), path: path, size: file.size, contentType: file.type });
    }
    // 2. Document
    var doc = { type: e.type, titre: f.titre, consignes: f.consignes, matiere: f.matiere, profUid: uid, profNom: e.id ? x.profNom : exoAProfNom(), documents: documents };
    if (f.chapitre) doc.chapitre = f.chapitre;
    var infos = g('exa-infos'); if (infos) doc.infos = infos;
    if (gtd) {
      doc.niveau = f.niveau; if (f.niveau) doc.serie = f.serie || '*'; if (f.seanceDate) doc.seanceDate = f.seanceDate; if (g('exa-heure')) doc.seanceHeure = g('exa-heure');
      doc.cibleKeys = Exo.keysForGtd(f.niveau, f.serie);
    } else {
      doc.classes = classes; if (f.dateRealisation) doc.dateRealisation = f.dateRealisation; doc.cibleKeys = Exo.keysForClasses(classes);
    }
    if (e.dup && x._id) doc.sourceId = x._id;
    var status = mode === 'keep' ? x.status : (mode === 'programme' ? 'programme' : (mode === 'publie' ? 'publie' : 'brouillon'));
    doc.status = status;
    if (status !== 'brouillon') {
      if (mode === 'programme') doc.publishAt = firebase.firestore.Timestamp.fromMillis(f.publishAtMs);
      else if (mode === 'keep' && x.publishAt) doc.publishAt = x.publishAt;
      else doc.publishAt = TS;                                                  // publication immédiate (heure du serveur)
    }
    if (e.id) {
      doc.revision = (x.revision || 1) + 1; doc.createdAt = x.createdAt; doc.updatedAt = TS;
      var wasVisible = x.status !== 'brouillon' && Exo.toMs(x.publishAt) && Exo.toMs(x.publishAt) <= exoANow();
      if (wasVisible) doc.modifiedAt = TS; else if (x.modifiedAt) doc.modifiedAt = x.modifiedAt;
      if (x.archivedAt) doc.archivedAt = x.archivedAt;
      if (status === 'archive' && !doc.archivedAt) doc.archivedAt = TS;
    } else { doc.revision = 1; doc.createdAt = TS; doc.updatedAt = TS; }
    await db.collection('exercices').doc(id).set(doc);
    toast2(f.mode === 'brouillon' ? 'Brouillon enregistré' : (mode === 'programme' ? 'Publication programmée' : 'Exercice enregistré'), null, f.mode === 'brouillon' ? 'fa-floppy-disk' : (mode === 'programme' ? 'fa-clock' : 'fa-circle-check'));
    ExoA.edit = null; ExoA.files = []; ExoA.keep = [];
    await exoALoad(); exoARefresh(); window.scrollTo({ top: 0 });
  } catch (err) {
    console.error('Enregistrement impossible :', err.code, err.message);
    if (!LynBlob.legacy() && sentNow.length) LynBlob.remove(sentNow);   // fiche non enregistrée : les fichiers déjà envoyés sont nettoyés (pas d'orphelins)
    var storageErr = /^(storage|blob)\//.test(err.code || '');
    exoAError(/^blob\//.test(err.code || '') ? 'Les documents n’ont pas pu être téléversés : ' + err.message : storageErr ? 'Les documents n’ont pas pu être téléversés' + (err.code === 'storage/unknown' || err.code === 'storage/object-not-found' || err.code === 'storage/bucket-not-found' ? ' : le stockage de fichiers n’est pas encore activé sur ce site. Enregistrez sans document, ou réessayez plus tard.' : ' (' + err.code + ').')
      : (err.code === 'permission-denied' ? 'Enregistrement refusé : vérifiez vos droits (compte professeur) et que tous les champs obligatoires sont remplis.' : 'Erreur : ' + err.message));
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Enregistrer'; }
  } finally { ExoA.busy = false; }
}
/** Copie les pièces jointes d'un exercice vers le nouvel exercice (best effort : une pièce illisible est ignorée, avec avertissement). */
async function exoACopyDocs(docs, uid, newId) {
  var out = [], failed = 0;
  for (var i = 0; i < docs.length; i++) {
    try {
      var legacy = LynBlob.legacy();
      var url = legacy ? await storage.ref(docs[i].path).getDownloadURL() : await LynBlob.signed(docs[i].path);   // adresse signée temporaire (jamais enregistrée)
      if (!url) throw new Error('document illisible');
      var blob = await (await fetch(url)).blob();
      var path = 'exercices/' + uid + '/' + newId + '/' + Date.now() + '-' + i + '-' + Exo.safeFileName(docs[i].name);
      if (legacy) await storage.ref(path).put(blob, { contentType: docs[i].contentType });
      else path = (await LynBlob.upload(new File([blob], docs[i].name, { type: docs[i].contentType }), path)).path;
      out.push({ name: docs[i].name, path: path, size: docs[i].size, contentType: docs[i].contentType });
    } catch (e) { failed++; }
  }
  if (failed) toast2(failed + ' document(s) n’ont pas pu être copiés : rajoutez-les si besoin.', 'var(--red)', 'fa-triangle-exclamation');
  return out;
}

/* ───────── Archiver, remettre en ligne, supprimer ───────── */
async function exoAUpdate(id, fields, okMsg, okIcon) {
  var x = exoAById(id); if (!x) return;
  try {
    await db.collection('exercices').doc(id).update(Object.assign({ revision: (x.revision || 1) + 1, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, fields));
    toast2(okMsg, null, okIcon); await exoALoad(); exoARefresh();
  } catch (e) { toast2((e.code === 'permission-denied' ? 'Action refusée.' : e.message), 'var(--red)', 'fa-circle-xmark'); }
}
function exoAArchive(id) { if (!confirmDel('Archiver cet exercice ? Il reste conservé (documents compris) et consultable dans les archives des élèves.')) return; exoAUpdate(id, { status: 'archive', archivedAt: firebase.firestore.FieldValue.serverTimestamp() }, 'Exercice archivé', 'fa-box-archive'); }
function exoAUnarchive(id) { exoAUpdate(id, { status: 'publie', modifiedAt: firebase.firestore.FieldValue.serverTimestamp() }, 'Exercice remis en ligne', 'fa-rotate-left'); }
async function exoADelete(id) {
  var x = exoAById(id); if (!x || !confirmDel('Supprimer définitivement cet exercice' + ((x.documents || []).length ? ' et ses documents' : '') + ' ?')) return;
  try {
    await db.collection('exercices').doc(id).delete();
    if (!LynBlob.legacy()) await LynBlob.remove((x.documents || []).map(function (d) { return d.path; }));   // Vercel Blob : suppression contrôlée côté serveur (échec silencieux, comme avant)
    else for (var i = 0; i < (x.documents || []).length; i++) { try { await storage.ref(x.documents[i].path).delete(); } catch (e) { /* fichier déjà absent */ } }
    toast2('Exercice supprimé', null, 'fa-trash'); await exoALoad(); exoARefresh();
  } catch (e) { toast2((e.code === 'permission-denied' ? 'Suppression refusée : un exercice publié ou archivé ne se supprime pas (archivez-le).' : e.message), 'var(--red)', 'fa-circle-xmark'); }
}

/* ───────── Banque personnelle ───────── */
function exoABankPanel() {
  var items = ExoA.items.filter(function (x) { return (!ExoA.bankMat || x.matiere === ExoA.bankMat) && (!ExoA.bankQ || Exo.fold([x.titre, x.chapitre, x.consignes].join(' ')).indexOf(Exo.fold(ExoA.bankQ)) >= 0); });
  var mats = Exo.distinct(ExoA.items, 'matiere'), groups = {};
  items.forEach(function (x) { var m = x.matiere || 'Sans matière', c = x.chapitre || 'Sans chapitre'; groups[m] = groups[m] || {}; (groups[m][c] = groups[m][c] || []).push(x); });
  var body = Object.keys(groups).sort(function (a, b) { return a.localeCompare(b, 'fr'); }).map(function (m) {
    return '<div class="p-sec">' + escHtml(m) + '</div>' + Object.keys(groups[m]).sort(function (a, b) { return a.localeCompare(b, 'fr'); }).map(function (c) {
      return '<h4 style="color:var(--gray-300);margin:10px 0 6px;font-size:.8rem"><i class="fas fa-bookmark"></i> ' + escHtml(c) + '</h4>' + groups[m][c].map(function (x) {
        var id = escHtml(x._id);
        return '<div class="exa-item' + (x.type === 'gtd' ? ' gtd' : '') + '"><div><h4>' + escHtml(x.titre) + '</h4> ' + exoAStatusBadge(x) + ' <span class="exa-st brouillon">' + (x.type === 'gtd' ? 'GTD' : 'Classe') + '</span></div><small>' + escHtml(exoACibleText(x)) + '</small>' +
          '<div class="exa-row"><button class="btn-p" style="padding:6px 12px" onclick="exoADuplicate(\'' + id + '\')"><i class="fas fa-recycle"></i> Réutiliser / republier pour d’autres destinataires</button><button class="btn-s" onclick="exoAOpenFormFromBank(\'' + id + '\')"><i class="fas fa-pen"></i> Modifier</button></div></div>';
      }).join('');
    }).join('');
  }).join('');
  return '<div class="p-title">Ma banque d’exercices</div><div class="p-sub">Tous vos exercices, rangés par matière et chapitre : réutilisez-les au lieu de les réécrire.</div>' +
    '<div class="exa-form"><div class="pf-row"><div class="pf-fg"><label>Matière</label><select onchange="ExoA.bankMat=this.value;exoARefresh()"><option value="">Toutes</option>' + mats.map(function (m) { return '<option' + (m === ExoA.bankMat ? ' selected' : '') + '>' + escHtml(m) + '</option>'; }).join('') + '</select></div>' +
      '<div class="pf-fg"><label>Recherche</label><input value="' + escHtml(ExoA.bankQ) + '" placeholder="titre, chapitre, consignes…" onchange="ExoA.bankQ=this.value.trim();exoARefresh()"></div></div></div>' +
    (!ExoA.loaded ? '<div class="p-alert pa-info"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>' : (body || '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Votre banque est vide : elle se remplit au fil de vos publications.</div>'));
}
function exoAOpenFormFromBank(id) { var x = exoAById(id); if (x) exoAGo({ type: x.type, id: id, src: x, dup: false }); }

/* ───────── Calendrier des séances GTD et historique des publications ───────── */
function exoACalPanel() {
  var tab = ExoA.calTab, gtd = ExoA.items.filter(function (x) { return x.type === 'gtd'; });
  var tabs = '<div class="exa-tabs"><button class="' + (tab === 'seances' ? 'on' : '') + '" onclick="ExoA.calTab=\'seances\';exoARefresh()">Séances GTD</button><button class="' + (tab === 'hist' ? 'on' : '') + '" onclick="ExoA.calTab=\'hist\';exoARefresh()">Historique des publications</button></div>';
  var head = '<div class="p-title">Calendrier et historique</div><div class="p-sub">Séances GTD (date de séance) et publications (date de publication) sont deux choses distinctes.</div>' + tabs;
  if (!ExoA.loaded) return head + '<div class="p-alert pa-info"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>';
  if (tab === 'hist') {
    var h = ExoA.items.slice().sort(function (a, b) { return (Exo.toMs(b.publishAt) || Exo.toMs(b.createdAt)) - (Exo.toMs(a.publishAt) || Exo.toMs(a.createdAt)); });
    return head + (h.length ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Publication</th><th>Exercice</th><th>Type</th><th>Destinataires</th><th>Séance GTD</th><th>Statut</th></tr></thead><tbody>' + h.map(function (x) {
      return '<tr><td>' + escHtml(x.publishAt ? exoAFmt(x.publishAt) : '—') + '</td><td><strong>' + escHtml(x.titre) + '</strong><br><small>' + escHtml(x.matiere || '') + '</small></td><td>' + (x.type === 'gtd' ? 'GTD' : 'Classe') + '</td><td>' + escHtml(exoACibleText(x)) + '</td><td>' + escHtml(x.seanceDate ? Exo.fmtDay(x.seanceDate) : '—') + '</td><td>' + exoAStatusBadge(x) + '</td></tr>';
    }).join('') + '</tbody></table></div>' : '<div class="p-alert pa-info">Aucune publication pour le moment.</div>');
  }
  var m = ExoA.calMonth || (ExoA.calMonth = new Date(exoANow()).getFullYear() * 100 + new Date(exoANow()).getMonth()), y = Math.floor(m / 100), mo = m % 100;
  var first = new Date(y, mo, 1), pad = (first.getDay() + 6) % 7, days = new Date(y, mo + 1, 0).getDate(), today = Exo.dayKey(new Date(exoANow()));
  var cells = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(function (d) { return '<div class="exa-cal-h">' + d + '</div>'; }).join('');
  for (var i = 0; i < pad; i++) cells += '<div class="exa-cal-d dim"></div>';
  for (var d = 1; d <= days; d++) {
    var key = y + '-' + ('0' + (mo + 1)).slice(-2) + '-' + ('0' + d).slice(-2);
    cells += '<div class="exa-cal-d' + (key === today ? ' today' : '') + '"><b>' + d + '</b>' + gtd.filter(function (x) { return x.seanceDate === key && x.status !== 'archive'; }).map(function (x) {
      return '<button class="' + (exoAEffective(x) === 'programme' ? 'prog' : '') + '" title="' + escHtml(x.matiere + ' — ' + x.titre) + '" onclick="exoAOpenFormFromBank(\'' + escHtml(x._id) + '\')">' + escHtml(x.matiere || '') + ' · ' + escHtml(exoACibleText(x).replace('Toutes les séries', 'toutes')) + '</button>';
    }).join('') + '</div>';
  }
  var s = Exo.gtdSections(gtd.filter(function (x) { return x.status !== 'archive'; }), new Date(exoANow())), arch = gtd.filter(function (x) { return exoAEffective(x) === 'archive'; });
  var prog = gtd.filter(function (x) { return exoAEffective(x) === 'programme'; }), brouillons = gtd.filter(function (x) { return x.status === 'brouillon'; });
  var sec = function (t, l) { return l.length ? '<div class="p-sec">' + t + ' (' + l.length + ')</div>' + l.map(exoAItem).join('') : ''; };
  return head + '<div class="btn-row" style="margin:0 0 10px;align-items:center"><button class="btn-s" onclick="exoACalMove(-1)" title="Mois précédent" aria-label="Mois précédent"><i class="fas fa-chevron-left"></i></button><strong style="min-width:150px;text-align:center;text-transform:capitalize">' +
    escHtml(first.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' })) + '</strong><button class="btn-s" onclick="exoACalMove(1)" title="Mois suivant" aria-label="Mois suivant"><i class="fas fa-chevron-right"></i></button></div>' +
    '<div class="exa-cal">' + cells + '</div><div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Sur le calendrier : <strong>marron</strong> = séance dont l’exercice est publié ; <strong>bleu</strong> = publication programmée ; les brouillons figurent dans la liste ci-dessous.</div>' +
    sec('Séances de la semaine', s.semaine) + sec('Prochaines séances', s.prochaines) + sec('Publications programmées', prog) + sec('Brouillons', brouillons) + sec('Séances passées', s.anciennes) + sec('Archivés', arch);
}
function exoACalMove(n) { var m = ExoA.calMonth, y = Math.floor(m / 100), mo = m % 100 + n; if (mo < 0) { mo = 11; y--; } if (mo > 11) { mo = 0; y++; } ExoA.calMonth = y * 100 + mo; exoARefresh(); }

/* ═══════════ SUPER ADMIN — niveaux, séries et classes (issus des élèves réels) ═══════════ */
async function exoALoadScol() {
  if (typeof loadElevesAdmin === 'function') await loadElevesAdmin();
  try { var c = await db.collection('config').doc('scolarite').get(); ExoA.scol = c.exists ? c.data() : null; } catch (e) { ExoA.scol = null; }
  // Professeurs affectés (affichage dans le détail d'une classe) : réservé au Super Administrateur, qui seul peut lister les comptes
  if (typeof SCO !== 'undefined') { try { SCO.profs = window.Accounts && typeof cptCanAccounts === 'function' && cptCanAccounts() ? await Accounts.list(['prof']) : null; } catch (e) { SCO.profs = null; } }
}
function exoAScolPanel() {
  var st = DB.students || [], c = Exo.buildScolarite(st);
  var actifs = st.filter(function (s) { return s.actif !== false; }), toFill = actifs.filter(function (s) { return !Exo.clean(s.niveauScolaire) && Exo.niveauScolaire(s.classe, s.niveau); });
  var saved = ExoA.scol;
  return '<div class="p-title">Niveaux, séries et classes</div><div class="p-sub">Utilisés par les professeurs pour choisir les destinataires des exercices (classes) et des séances GTD (niveau + série)</div>' +
    '<div class="p-alert pa-info" style="margin-bottom:14px"><i class="fas fa-circle-info"></i> Cette liste est <strong>calculée à partir des élèves actifs réellement enregistrés</strong> : aucune série n’est inventée. Le niveau scolaire (Collège, Seconde, Première, Terminale) est déduit de la classe ; vous pouvez le corriger dans la fiche de l’élève.</div>' + (typeof scoPanelHtml === 'function' ? scoPanelHtml() : '') +
    (c.sansNiveau.length ? '<div class="p-alert" style="background:rgba(201,132,26,.1);color:var(--brown-200);border-color:var(--brown-500)"><i class="fas fa-triangle-exclamation"></i> <strong>' + c.sansNiveau.length + ' élève(s) dont le niveau scolaire est indéterminé</strong> (ils ne recevront aucun exercice GTD tant que le niveau n’est pas précisé dans leur fiche) : ' + c.sansNiveau.map(function (s) { return escHtml(((s.prenom || '') + ' ' + (s.nom || '')).trim() + ' (' + (s.classe || 'sans classe') + ')'); }).join(', ') + '</div>' : '') +
    '<div class="p-sec">Enregistrer</div><div class="p-form"><p style="font-size:.8rem;color:var(--sll);margin-bottom:10px">' + (toFill.length ? '<strong>' + toFill.length + '</strong> fiche(s) élève recevront leur niveau scolaire déduit (champ ajouté, rien d’autre n’est modifié). ' : 'Toutes les fiches ont déjà leur niveau scolaire. ') +
      (saved ? 'Dernier enregistrement : ' + escHtml(exoAFmt(saved.updatedAt)) + '.' : 'Aucune configuration enregistrée : les professeurs ne peuvent pas encore diffuser.') + '</p>' +
      '<div class="btn-row"><button class="btn-p" onclick="exoAScolApply()"><i class="fas fa-floppy-disk"></i> Enregistrer la configuration et compléter les fiches</button></div></div>';
}
async function exoAScolApply() {
  var st = DB.students || [], actifs = st.filter(function (s) { return s.actif !== false; });
  var toFill = actifs.filter(function (s) { return !Exo.clean(s.niveauScolaire) && Exo.niveauScolaire(s.classe, s.niveau); });
  if (!confirmDel(toFill.length + ' fiche(s) élève vont recevoir leur niveau scolaire déduit, puis la configuration sera enregistrée. Continuer ?')) return;
  try {
    for (var i = 0; i < toFill.length; i += 400) {
      var batch = db.batch(); toFill.slice(i, i + 400).forEach(function (s) { batch.set(db.collection('students').doc(s.uid), { niveauScolaire: Exo.niveauScolaire(s.classe, s.niveau), updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true }); }); await batch.commit();
      toFill.slice(i, i + 400).forEach(function (s) { s.niveauScolaire = Exo.niveauScolaire(s.classe, s.niveau); });
    }
    var c = Exo.buildScolarite(st);
    await db.collection('config').doc('scolarite').set({ niveaux: c.niveaux, classes: c.classes, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    toast2('Configuration enregistrée', null, 'fa-circle-check'); await exoALoadScol(); exoARefresh();
  } catch (e) { toast2(e.message, 'var(--red)', 'fa-circle-xmark'); }
}
