/* ═══════════════════════════════════════════════════════════════════════════
   ADMINISTRATION — « Gestion des Leçons de vie » (Super Admin)
   Panneau du tableau de bord existant : liste (publiées / programmées, filtres par thème et statut), aperçu, création, modification,
   suppression. Collection Firestore `lecons` (la même que le site public) ; les anciennes leçons restent visibles et modifiables.
   Droits : les règles Firestore autorisent déjà l'écriture à isManager() (superadmin, administration) et à l'ancien rôle « lecon » ;
   ce panneau n'est proposé qu'au Super Admin (menu) et refuse tout autre rôle. Aucune règle n'est modifiée.
   Aides partagées (assainissement, YouTube, dates, export) : assets/js/pages/lecon.js.
═══════════════════════════════════════════════════════════════════════════ */
var LECA = { mode: 'list', editId: null, viewId: null, fTheme: '', fStatus: '', q: '', busy: false, notice: '', loaded: false };
var LECA_IDS = ['lecons-admin', 'lecons-list', 'lecons-new'];

function lecaAllowed() { return !!(window.ADM_SESSION && (ADM_SESSION.role === 'superadmin' || ADM_SESSION.role === 'lecon')); }
function lecaThemes() { return Object.keys(DB.leconImgs); }
function lecaById(id) { return DB.lecons.filter(function(l) { return l._id === id; })[0]; }
function lecaEl(id) { return document.getElementById(id); }
function lecaRender() { if (LECA_IDS.indexOf(currentPanelId) !== -1) lecaEl('adm-main').innerHTML = buildPanel(currentPanelId); }

/* ── Points d'entrée appelés par panels.js ── */
function beforeOpenLeconsPanel(id) {
  if (LECA_IDS.indexOf(id) === -1) return;
  LECA.mode = id === 'lecons-new' ? 'form' : 'list';
  LECA.editId = null; LECA.viewId = null; LECA.notice = '';
}
function afterOpenLeconsPanel(id) {
  if (LECA_IDS.indexOf(id) === -1 || !lecaAllowed()) return;
  lecaReload();
}
/* Recharge la collection (programmées comprises) pour que la liste reflète la base. */
async function lecaReload() {
  try {
    var snap = await db.collection('lecons').orderBy('createdAt', 'desc').get();
    DB.lecons = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); });
    LECA.loaded = true;
    if (LECA.mode === 'list' || LECA.mode === 'view') lecaRender();
  } catch (e) { console.error('Leçons de vie — rechargement', e); }
}

function buildLeconsPanel(id) {
  if (LECA_IDS.indexOf(id) === -1) return null;
  if (!lecaAllowed()) return '<div class="p-title">Accès non autorisé</div><div class="p-alert pa-info"><i class="fas fa-lock"></i> Seul le Super Admin gère les leçons de vie.</div>';
  if (LECA.mode === 'form') return lecaForm();
  if (LECA.mode === 'view') return lecaView();
  return lecaListPanel();
}

/* ── Liste ── */
function lecaStatus(l) { return leconPublished(l) ? 'pub' : 'prog'; }
function lecaListPanel() {
  var all = DB.lecons, pub = all.filter(function(l) { return lecaStatus(l) === 'pub'; }).length, prog = all.length - pub;
  var byTheme = lecaThemes().map(function(t) {
    var a = all.filter(function(l) { return l.theme === t; }), p = a.filter(function(l) { return lecaStatus(l) === 'pub'; }).length;
    return '<span class="lec-chip" data-theme="' + escHtml(t) + '"><b>' + escHtml(t) + '</b> ' + p + ' publiée(s)' + (a.length - p ? ' · ' + (a.length - p) + ' programmée(s)' : '') + '</span>';
  }).join('');
  return '<div class="p-title">Gestion des Leçons de vie</div>' +
    '<div class="p-sub">Création, modification, programmation et suppression des leçons affichées sur la page publique « Leçon de vie ».</div>' +
    (LECA.notice ? '<div class="p-alert pa-ok" id="lec-notice" role="status"><i class="fas fa-circle-check"></i> ' + LECA.notice + '</div>' : '') +
    '<div class="p-stats lec-stats">' +
      '<div class="p-stat"><div class="p-stat-n" id="lec-n-all">' + all.length + '</div><div class="p-stat-l">Leçons</div></div>' +
      '<div class="p-stat"><div class="p-stat-n" id="lec-n-pub">' + pub + '</div><div class="p-stat-l">Publiées</div></div>' +
      '<div class="p-stat"><div class="p-stat-n" id="lec-n-prog">' + prog + '</div><div class="p-stat-l">Programmées</div></div>' +
    '</div>' +
    '<div class="lec-chips" aria-label="Leçons par thème">' + byTheme + '</div>' +
    '<div class="lec-bar">' +
      '<select id="lec-f-theme" aria-label="Filtrer par thème" onchange="LECA.fTheme=this.value;lecaRefreshList()"><option value="">Tous les thèmes</option>' +
        lecaThemes().map(function(t) { return '<option' + (LECA.fTheme === t ? ' selected' : '') + '>' + escHtml(t) + '</option>'; }).join('') + '</select>' +
      '<select id="lec-f-status" aria-label="Filtrer par statut" onchange="LECA.fStatus=this.value;lecaRefreshList()">' +
        '<option value="">Tous les statuts</option><option value="pub"' + (LECA.fStatus === 'pub' ? ' selected' : '') + '>Publiées</option><option value="prog"' + (LECA.fStatus === 'prog' ? ' selected' : '') + '>Programmées</option></select>' +
      '<input id="lec-f-q" type="search" placeholder="Rechercher (titre, présentateur, matricule)" aria-label="Rechercher" value="' + escHtml(LECA.q) + '" oninput="LECA.q=this.value;lecaRefreshList()">' +
      '<button type="button" class="btn-p" id="lec-new" onclick="lecaNew()"><i class="fas fa-plus"></i> Nouvelle leçon</button>' +
    '</div>' +
    '<div id="lec-list-wrap">' + lecaListBody() + '</div>';
}
function lecaRefreshList() { var w = lecaEl('lec-list-wrap'); if (w) w.innerHTML = lecaListBody(); }
function lecaListBody() {
  var q = LECA.q.trim().toLowerCase();
  var rows = DB.lecons.filter(function(l) {
    if (LECA.fTheme && l.theme !== LECA.fTheme) return false;
    if (LECA.fStatus && lecaStatus(l) !== LECA.fStatus) return false;
    if (q && [l.titre, l.eleve, l.matricule, l.classe].join(' ').toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).sort(function(a, b) { return leconSortKey(b) < leconSortKey(a) ? -1 : leconSortKey(b) > leconSortKey(a) ? 1 : 0; });
  if (!rows.length) return '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> ' + (DB.lecons.length ? 'Aucune leçon ne correspond aux filtres.' : 'Aucune leçon pour le moment. Utilisez « Nouvelle leçon ».') + '</div>';
  return '<div class="p-tbl-wrap lec-tbl-wrap"><table class="p-tbl lec-tbl"><thead><tr><th>Publication</th><th>Thème</th><th>Titre</th><th>Présentateur</th><th>Matricule</th><th>Classe</th><th>Statut</th><th></th></tr></thead><tbody>' +
    rows.map(function(l) {
      var st = lecaStatus(l), id = escHtml(l._id), dt = l.datePub && leconDateOk(l.datePub) ? leconDateFr(l.datePub) : (l.date || '—');
      return '<tr data-id="' + id + '" data-status="' + st + '">' +
        '<td data-l="Publication">' + escHtml(dt) + '</td>' +
        '<td data-l="Thème"><span class="bdg bdg-b">' + escHtml(l.theme || '') + '</span></td>' +
        '<td data-l="Titre" class="lec-t">' + escHtml(l.titre || '') + (leconVideoLink(l) ? ' <i class="fab fa-youtube lec-yt" title="Lien vidéo"></i>' : '') + (l.contenu ? '' : ' <span class="bdg lec-old" title="Ancienne leçon : résumé seulement">ancienne</span>') + '</td>' +
        '<td data-l="Présentateur">' + escHtml(l.eleve || '') + '</td>' +
        '<td data-l="Matricule">' + escHtml(l.matricule || '—') + '</td>' +
        '<td data-l="Classe">' + escHtml(l.classe || '') + '</td>' +
        '<td data-l="Statut"><span class="bdg lec-st lec-st-' + st + '">' + (st === 'pub' ? 'Publiée' : 'Programmée') + '</span></td>' +
        '<td class="lec-act">' +
          '<button type="button" class="btn-s lec-b-view" title="Aperçu" aria-label="Aperçu" onclick="lecaOpenView(\'' + id + '\')"><i class="fas fa-eye"></i></button>' +
          '<button type="button" class="btn-s lec-b-edit" title="Modifier" aria-label="Modifier" onclick="lecaEdit(\'' + id + '\')"><i class="fas fa-pen"></i></button>' +
          '<button type="button" class="btn-d lec-b-del" title="Supprimer" aria-label="Supprimer" onclick="lecaDelete(\'' + id + '\')"><i class="fas fa-trash"></i></button>' +
        '</td></tr>';
    }).join('') + '</tbody></table></div>';
}

/* ── Aperçu ── */
function lecaOpenView(id) { LECA.mode = 'view'; LECA.viewId = id; lecaRender(); }
function lecaView() {
  var l = lecaById(LECA.viewId);
  if (!l) { LECA.mode = 'list'; return lecaListPanel(); }
  var st = lecaStatus(l), link = leconVideoLink(l);
  var body = l.contenu ? leconSanitize(l.contenu) : '<p>' + escHtml(l.extrait || '') + '</p>';
  return '<div class="p-title">' + escHtml(l.titre || '') + '</div>' +
    '<div class="p-sub"><span class="bdg bdg-b">' + escHtml(l.theme || '') + '</span> <span class="bdg lec-st lec-st-' + st + '">' + (st === 'pub' ? 'Publiée' : 'Programmée') + '</span></div>' +
    '<div class="p-form lec-view">' +
      '<div class="lec-vmeta"><span><i class="fas fa-user-graduate"></i> ' + escHtml(l.eleve || '') + '</span><span><i class="fas fa-id-badge"></i> Matricule : ' + escHtml(l.matricule || '—') + '</span><span><i class="fas fa-users"></i> Classe : ' + escHtml(l.classe || '—') + '</span>' +
      '<span><i class="fas fa-calendar-day"></i> ' + escHtml(l.datePub && leconDateOk(l.datePub) ? leconDateFr(l.datePub) : (l.date || '—')) + '</span>' +
      (link ? '<span><i class="fab fa-youtube"></i> <a href="' + escHtml(link) + '" target="_blank" rel="noopener noreferrer">' + escHtml(link) + '</a></span>' : '') + '</div>' +
      '<div class="lec-prev" id="lec-prev">' + body + '</div>' +
      (l.contenu ? '' : '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> Ancienne leçon : seul le résumé existe. Modifiez-la pour ajouter le texte intégral et le matricule.</div>') +
      '<div class="btn-row"><button type="button" class="btn-p" onclick="lecaEdit(\'' + escHtml(l._id) + '\')"><i class="fas fa-pen"></i> Modifier</button>' +
      '<button type="button" class="btn-s" onclick="exportLecon(\'' + escHtml(l._id) + '\')"><i class="fas fa-file-arrow-down"></i> Exporter le texte</button>' +
      '<button type="button" class="btn-s" onclick="lecaBack()"><i class="fas fa-arrow-left"></i> Retour à la liste</button></div></div>';
}

/* ── Formulaire ── */
function lecaNew() { LECA.mode = 'form'; LECA.editId = null; LECA.notice = ''; lecaRender(); }
function lecaEdit(id) { LECA.mode = 'form'; LECA.editId = id; LECA.notice = ''; lecaRender(); }
function lecaBack() { LECA.mode = 'list'; LECA.editId = null; LECA.viewId = null; lecaRender(); }

function lecaForm() {
  var l = LECA.editId ? lecaById(LECA.editId) : null;
  if (LECA.editId && !l) { LECA.mode = 'list'; return lecaListPanel(); }
  var v = l || {};
  var datePub = v.datePub && leconDateOk(v.datePub) ? v.datePub : (l ? leconSortKey(l) : leconToday());
  var html = v.contenu ? leconSanitize(v.contenu) : (v.extrait ? '<p>' + escHtml(v.extrait) + '</p>' : '');
  var yt = v.videoUrl ? (leconVideoLink(v) || v.videoUrl) : '';
  function tb(cmd, val, ico, lbl) { return '<button type="button" class="lec-tb" title="' + lbl + '" aria-label="' + lbl + '" onmousedown="event.preventDefault()" onclick="leconCmd(\'' + cmd + '\',\'' + (val || '') + '\')"><i class="fas ' + ico + '"></i></button>'; }
  function fld(id, label, input, hint) { return '<div class="pf-fg lec-fg" id="lec-fg-' + id + '"><label for="lec-' + id + '">' + label + '</label>' + input + (hint ? '<div class="lec-hint">' + hint + '</div>' : '') + '<div class="lec-ferr" id="lec-e-' + id + '" role="alert"></div></div>'; }
  var req = ' <span style="color:var(--red)" aria-hidden="true">*</span>';
  return '<div class="p-title">' + (l ? 'Modifier la leçon de vie' : 'Nouvelle leçon de vie') + '</div>' +
    '<div class="p-sub">Les champs marqués d’une étoile sont obligatoires. Le lien YouTube est facultatif.</div>' +
    '<div class="p-form lec-form" id="lec-form" novalidate>' +
      '<div class="p-alert pa-warn lec-errbox" id="lec-err" role="alert" style="display:none"></div>' +
      (l && !l.contenu ? '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Ancienne leçon : seul le résumé existe. Complétez le texte intégral et le matricule du présentateur.</div>' : '') +
      '<div class="pf-row">' +
        fld('theme', 'Thème' + req, '<select id="lec-theme">' + lecaThemes().map(function(t) { return '<option' + (v.theme === t ? ' selected' : '') + '>' + escHtml(t) + '</option>'; }).join('') + '</select>') +
        fld('date', 'Date de publication' + req, '<input id="lec-date" type="date" value="' + escHtml(datePub) + '">', 'Une date future programme la leçon : elle n’apparaît sur le site qu’à partir de ce jour.') +
      '</div>' +
      fld('titre', 'Titre de la leçon' + req, '<input id="lec-titre" maxlength="150" placeholder="Ex : L’engagement civique" value="' + escHtml(v.titre || '') + '">') +
      '<div class="pf-row">' +
        fld('eleve', 'Nom et prénom du présentateur' + req, '<input id="lec-eleve" maxlength="80" placeholder="Prénom NOM" value="' + escHtml(v.eleve || '') + '">') +
        fld('mat', 'Matricule du présentateur' + req, '<input id="lec-mat" maxlength="40" placeholder="Ex : LYN-2026-0001" value="' + escHtml(v.matricule || '') + '">') +
      '</div>' +
      '<div class="pf-row">' +
        fld('cls', 'Classe du présentateur' + req, '<input id="lec-cls" maxlength="40" placeholder="Ex : Terminale S2" value="' + escHtml(v.classe || '') + '">') +
        fld('yt', 'Lien YouTube (facultatif)', '<input id="lec-yt" type="url" inputmode="url" placeholder="https://www.youtube.com/watch?v=…" value="' + escHtml(yt) + '">', 'Formats acceptés : youtube.com/watch, youtu.be, shorts, embed. Laissez vide s’il n’y a pas de vidéo.') +
      '</div>' +
      '<div class="pf-fg lec-fg" id="lec-fg-contenu"><label id="lec-contenu-l">Contenu intégral de la leçon' + req + '</label>' +
        '<div class="lec-editor-wrap">' +
          '<div class="lec-toolbar" role="toolbar" aria-label="Mise en forme">' +
            tb('formatBlock', 'p', 'fa-paragraph', 'Paragraphe') + tb('formatBlock', 'h3', 'fa-heading', 'Intertitre') +
            tb('bold', '', 'fa-bold', 'Gras') + tb('italic', '', 'fa-italic', 'Italique') + tb('underline', '', 'fa-underline', 'Souligné') +
            tb('insertUnorderedList', '', 'fa-list-ul', 'Liste à puces') + tb('insertOrderedList', '', 'fa-list-ol', 'Liste numérotée') +
            tb('formatBlock', 'blockquote', 'fa-quote-right', 'Citation') + tb('removeFormat', '', 'fa-eraser', 'Effacer la mise en forme') +
          '</div>' +
          '<div id="lec-contenu" class="lec-editor" contenteditable="true" role="textbox" aria-multiline="true" aria-labelledby="lec-contenu-l" data-ph="Rédigez ici le texte complet de la leçon…" onpaste="leconPaste(event)" onfocus="try{document.execCommand(\'defaultParagraphSeparator\',false,\'p\')}catch(e){}">' + html + '</div>' +
        '</div><div class="lec-ferr" id="lec-e-contenu" role="alert"></div></div>' +
      '<div class="btn-row"><button type="button" class="btn-p lec-save" id="lec-save" onclick="lecaSave()"><i class="fas fa-floppy-disk"></i> ' + (l ? 'Enregistrer les modifications' : 'Enregistrer la leçon') + '</button>' +
      '<button type="button" class="btn-s" id="lec-cancel" onclick="lecaBack()">Annuler</button><span id="lec-saving" class="lec-saving" style="display:none"><i class="fas fa-spinner fa-spin"></i> Enregistrement…</span></div>' +
    '</div>';
}

/* Barre d'outils de l'éditeur */
function leconCmd(cmd, val) {
  var ed = lecaEl('lec-contenu'); if (!ed) return;
  ed.focus();
  try { document.execCommand('defaultParagraphSeparator', false, 'p'); } catch (e) {}
  document.execCommand(cmd, false, cmd === 'formatBlock' ? '<' + val + '>' : null);
}
/* Collage : toujours en texte brut (pas de HTML externe), les lignes vides deviennent des paragraphes. */
function leconPaste(ev) {
  ev.preventDefault();
  var t = ((ev.clipboardData || window.clipboardData).getData('text/plain') || '').replace(/\r\n?/g, '\n').trim();
  if (!t) return;
  var html = t.split(/\n{2,}/).map(function(p) { return '<p>' + escHtml(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
  document.execCommand('insertHTML', false, html);
}

/* Validation : renvoie { data, errors:[{id,msg}] } */
function lecaCollect() {
  var errs = [], g = function(id) { var e = lecaEl(id); return e ? e.value.trim() : ''; };
  var theme = g('lec-theme'), titre = g('lec-titre'), date = g('lec-date'), eleve = g('lec-eleve').replace(/\s+/g, ' '), mat = g('lec-mat'), cls = g('lec-cls'), ytRaw = g('lec-yt');
  var ed = lecaEl('lec-contenu'), contenu = leconSanitize(ed ? ed.innerHTML : ''), plain = leconToText(contenu);
  if (lecaThemes().indexOf(theme) === -1) errs.push({ id: 'theme', msg: 'Choisissez un thème dans la liste.' });
  if (titre.length < 3) errs.push({ id: 'titre', msg: 'Le titre est obligatoire (3 caractères minimum).' });
  else if (titre.length > 150) errs.push({ id: 'titre', msg: 'Le titre est trop long (150 caractères maximum).' });
  if (!date) errs.push({ id: 'date', msg: 'La date de publication est obligatoire.' });
  else if (!leconDateOk(date) || +date.slice(0, 4) < 2000 || +date.slice(0, 4) > 2100) errs.push({ id: 'date', msg: 'Date invalide : utilisez le format JJ/MM/AAAA (jour réel du calendrier).' });
  if (!eleve) errs.push({ id: 'eleve', msg: 'Le nom et prénom du présentateur sont obligatoires.' });
  else if (eleve.split(' ').length < 2 || eleve.length < 5 || !/^[\p{L}][\p{L}'’.\- ]*$/u.test(eleve)) errs.push({ id: 'eleve', msg: 'Indiquez le prénom et le nom (lettres uniquement), ex. « Awa DIOP ».' });
  if (!mat) errs.push({ id: 'mat', msg: 'Le matricule du présentateur est obligatoire.' });
  else if (!/^[A-Za-z0-9][A-Za-z0-9 ._\/-]{1,39}$/.test(mat)) errs.push({ id: 'mat', msg: 'Matricule invalide (lettres, chiffres, tirets, 2 à 40 caractères).' });
  if (!cls) errs.push({ id: 'cls', msg: 'La classe du présentateur est obligatoire.' });
  else if (cls.length > 40) errs.push({ id: 'cls', msg: 'Classe trop longue (40 caractères maximum).' });
  var yt = '';
  if (ytRaw) { yt = leconYoutube(ytRaw); if (!yt) errs.push({ id: 'yt', msg: 'Lien YouTube invalide. Exemple : https://www.youtube.com/watch?v=XXXXXXXXXXX ou https://youtu.be/XXXXXXXXXXX.' }); }
  if (plain.length < 20) errs.push({ id: 'contenu', msg: 'Le contenu intégral de la leçon est obligatoire (20 caractères minimum).' });
  else if (contenu.length > 200000) errs.push({ id: 'contenu', msg: 'Le contenu est trop long.' });
  return { errors: errs, yt: yt, data: { theme: theme, titre: titre, datePub: date, eleve: eleve, matricule: mat, classe: cls, contenu: contenu, extrait: leconPlainExcerpt(contenu, 240) } };
}
function lecaShowErrors(errs) {
  document.querySelectorAll('.lec-ferr').forEach(function(e) { e.textContent = ''; });
  document.querySelectorAll('.lec-fg').forEach(function(e) { e.classList.remove('has-err'); });
  var box = lecaEl('lec-err');
  errs.forEach(function(e) { var m = lecaEl('lec-e-' + e.id), fg = lecaEl('lec-fg-' + e.id); if (m) m.textContent = e.msg; if (fg) fg.classList.add('has-err'); });
  if (box) {
    box.style.display = errs.length ? 'flex' : 'none';
    box.innerHTML = errs.length ? '<i class="fas fa-triangle-exclamation"></i> <div><b>Le formulaire contient ' + errs.length + ' erreur(s) :</b><ul>' + errs.map(function(e) { return '<li>' + escHtml(e.msg) + '</li>'; }).join('') + '</ul></div>' : '';
  }
  if (errs.length) { var f = lecaEl('lec-fg-' + errs[0].id); if (f) f.scrollIntoView({ block: 'center', behavior: 'smooth' }); var i = lecaEl('lec-' + errs[0].id); if (i) i.focus(); }
}
function lecaBusy(on) { LECA.busy = on; var b = lecaEl('lec-save'); if (b) b.disabled = on; var s = lecaEl('lec-saving'); if (s) s.style.display = on ? 'inline-flex' : 'none'; }

async function lecaSave() {
  if (LECA.busy) return;
  if (!lecaAllowed()) { toast2('Action réservée au Super Admin', 'var(--red)', 'fa-circle-xmark'); return; }
  var r = lecaCollect();
  lecaShowErrors(r.errors);
  if (r.errors.length) return;
  var d = r.data, p = d.datePub.split('-').map(Number);
  var data = Object.assign({}, d, {
    date: leconDateFr(d.datePub),                                              // champ historique (texte), conservé pour l'ancien affichage
    publishAt: firebase.firestore.Timestamp.fromDate(new Date(p[0], p[1] - 1, p[2])),
    video: !!r.yt, videoUrl: r.yt,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  lecaBusy(true);
  try {
    var id = LECA.editId;
    if (id) {
      await db.collection('lecons').doc(id).set(data, { merge: true });       // merge : createdAt et champs inconnus conservés
      var cur = lecaById(id); if (cur) Object.assign(cur, data, { updatedAt: null });
    } else {
      data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
      var ref = await db.collection('lecons').add(data);
      DB.lecons.unshift(Object.assign({}, data, { _id: ref.id, createdAt: null, updatedAt: null }));
      id = ref.id;
    }
    var future = d.datePub > leconToday();
    LECA.notice = 'Leçon « ' + escHtml(d.titre) + ' » enregistrée. ' + (future ? 'Elle est <b>programmée</b> : elle sera visible sur le site le ' + escHtml(leconDateFr(d.datePub)) + '.' : 'Elle est <b>publiée</b> sur la page « Leçon de vie ».');
    LECA.mode = 'list'; LECA.editId = null;
    renderLecons(); lecaRender();
    toast2(future ? 'Leçon programmée' : 'Leçon publiée', null, future ? 'fa-calendar-days' : 'fa-book-open');
  } catch (e) {
    lecaBusy(false);
    if (typeof fbFail === 'function') await fbFail(e, 'enregistrement de la leçon');
    var box = lecaEl('lec-err');
    if (box) { box.style.display = 'flex'; box.innerHTML = '<i class="fas fa-triangle-exclamation"></i> <div><b>Enregistrement impossible.</b> ' + (e && e.code === 'permission-denied' ? 'Droits insuffisants : seul le Super Admin connecté peut modifier les leçons.' : 'Vérifiez votre connexion puis réessayez.') + '</div>'; }
    return;
  }
  lecaBusy(false);
}

async function lecaDelete(id) {
  if (!lecaAllowed()) return;
  var l = lecaById(id);
  if (!confirmDel('Supprimer définitivement la leçon « ' + (l ? l.titre : '') + ' » ?')) return;
  var ok = await fbDel('lecons', id); if (!ok) return;
  DB.lecons = DB.lecons.filter(function(x) { return x._id !== id; });
  LECA.notice = 'La leçon a été supprimée.'; LECA.mode = 'list';
  renderLecons(); lecaRender();
}
