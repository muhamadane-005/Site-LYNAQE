/* ═══════════════════════════════════════════
   ADMIN — Gestion des comptes (Super Administrateur général)
   Élèves · Professeurs · Responsables et ASCA · Journal de sécurité · Paramètres de sécurité.
   AUCUNE écriture directe : création, modification, activation, réinitialisation passent par les Cloud Functions, qui
   génèrent l'identifiant de 8 caractères et le PIN initial (0000) et revérifient le rôle de l'appelant côté serveur.
═══════════════════════════════════════════ */
var CPT = { id: null, list: [], loaded: false, error: '', q: '', result: null, editing: null, detail: null, journal: [], scol: null, edt: [] };

var CPT_PANELS = {
  'eleves-manage': { title: 'Élèves', icon: 'fa-user-graduate', roles: ['ELEVE'], types: [['ELEVE', 'Élève']], one: 'élève' },
  'prof-manage':   { title: 'Professeurs', icon: 'fa-chalkboard-user', roles: ['PROFESSEUR'], types: [['PROFESSEUR', 'Professeur']], one: 'professeur' },
  'resp-manage':   { title: 'Responsables et ASCA', icon: 'fa-user-gear', roles: ['SUPER_ADMIN_ASCA', 'RESPONSABLE_CLASSE', 'SURVEILLANT', 'RESPONSABLE_GALERIE', 'RESPONSABLE_LECON', 'RESPONSABLE_GTD'],
                    types: [['SUPER_ADMIN_ASCA', 'Super Administrateur ASCA'], ['RESPONSABLE_GALERIE', 'Responsable Galerie'], ['RESPONSABLE_LECON', 'Responsable Leçon de vie'], ['RESPONSABLE_GTD', 'Responsable de groupe GTD']], one: 'responsable' }
};
var CPT_ROLE = { SUPER_ADMIN: 'Super Administrateur général', SUPER_ADMIN_ASCA: 'Super Administrateur ASCA', ELEVE: 'Élève', PROFESSEUR: 'Professeur', RESPONSABLE_CLASSE: 'Responsable de classe', SURVEILLANT: 'Surveillant', RESPONSABLE_GALERIE: 'Responsable Galerie', RESPONSABLE_LECON: 'Responsable Leçon de vie', RESPONSABLE_GTD: 'Responsable de groupe GTD' };

function cptFmt(ts) { try { var d = ts && ts.toDate ? ts.toDate() : null; return d ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; } catch (e) { return '—'; } }

/* ───────── Aiguillage (appelé par panels.js) ───────── */
function buildComptesPanel(id) {
  if (CPT_PANELS[id]) return cptPanel(id);
  if (id === 'auth-journal') return cptJournalPanel();
  if (id === 'securite') return '<div id="sec-box"></div>';
  return null;
}
function afterOpenComptesPanel(id) {
  if (CPT_PANELS[id]) {
    CPT = { id: id, list: [], loaded: false, error: '', q: '', result: null, editing: null, detail: null, journal: [], scol: null, edt: [] };
    cptRefresh();   // la page a été construite AVANT cette remise à zéro : on la redessine à partir de l'état neuf (jamais d'un formulaire de modification périmé)
    cptLoad(id);
  } else if (id === 'auth-journal') { CPT = { id: id, list: [], loaded: false, error: '', q: '', result: null, editing: null, detail: null, journal: [] }; cptLoadJournal(id); }
  else if (id === 'securite' && window.UAuth) UAuth.mountSecurity(document.getElementById('sec-box'));
}
function cptRefresh() { if (CPT.id && currentPanelId === CPT.id) document.getElementById('adm-main').innerHTML = buildPanel(CPT.id); }

async function cptLoad(id) {
  var cfg = CPT_PANELS[id], state = CPT;   // « state » : l'état du panneau au départ ; si l'utilisateur change de panneau pendant le chargement, on ignore cette réponse tardive
  try {
    var snap = await db.collection('comptes').where('role', 'in', cfg.roles).get();
    if (CPT !== state) return;
    CPT.list = snap.docs.map(function (d) { return Object.assign({ uid: d.id }, d.data()); }).sort(function (a, b) { return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'); });
    if (id === 'eleves-manage' && typeof loadElevesAdmin === 'function') await loadElevesAdmin();
    if (CPT !== state) return;
    if (id === 'prof-manage') { try { var sc = await db.collection('config').doc('scolarite').get(); if (CPT !== state) return; CPT.scol = sc.exists ? sc.data() : null; } catch (e) { CPT.scol = null; } }   // classes réelles proposées pour les affectations
    CPT.error = '';
  } catch (e) { if (CPT !== state) return; console.error('Erreur chargement des comptes :', e.code, e.message); CPT.list = []; CPT.error = 'Chargement impossible (' + (e.code || e.message) + ').'; }
  if (CPT !== state) return;
  var first = !CPT.loaded;
  CPT.loaded = true;
  if (currentPanelId === id) { var keep = first ? cptFormSnapshot() : null; cptRefresh(); if (keep) cptFormRestore(keep); }
}
/** Fin du premier chargement : la liste et les classes réelles s'affichent SANS effacer ce que la personne a déjà commencé à saisir. */
function cptFormSnapshot() {
  var els = [].slice.call(document.querySelectorAll('#adm-main [id^="c-"]:not([id^="c-edt-"]):not(#c-type), #adm-main input[name="c-classe"]'));
  var edt = typeof cptEdtSync === 'function' ? cptEdtSync() : [];
  return { edt: edt, vals: els.filter(function (e) { return e.id; }).map(function (e) { return [e.id, e.value]; }), checked: els.filter(function (e) { return e.name === 'c-classe' && e.checked; }).map(function (e) { return e.value; }) };
}
function cptFormRestore(k) {
  CPT.edt = k.edt || CPT.edt;
  var box = document.getElementById('c-edt-box'); if (box && CPT.edt.length) box.innerHTML = cptEdtRows();
  k.vals.forEach(function (v) { var el = document.getElementById(v[0]); if (el && el.type !== 'checkbox') el.value = v[1]; });
  k.checked.forEach(function (c) { var el = document.querySelector('input[name="c-classe"][value="' + c.replace(/"/g, '') + '"]'); if (el) el.checked = true; });
}

/* ───────── Panneau liste + formulaire ───────── */
function cptPanel(id) {
  var cfg = CPT_PANELS[id];
  var q = (CPT.q || '').toLowerCase();
  var rows = CPT.list.filter(function (c) { return !q || [c.nom, c.identifiant, c.resume, CPT_ROLE[c.role]].join(' ').toLowerCase().indexOf(q) >= 0; });
  var multi = cfg.roles.length > 1;
  var table = !CPT.loaded ? '<div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>'
    : CPT.error ? '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> ' + escHtml(CPT.error) + '</div>'
    : rows.length ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Identifiant</th>' + (multi ? '<th>Rôle</th>' : '') + '<th>Détail</th><th>Statut</th><th></th></tr></thead><tbody>' + rows.map(function (c) {
        var u = escHtml(c.uid);
        var manageable = c.role !== 'RESPONSABLE_CLASSE' && c.role !== 'SURVEILLANT';   // ces deux catégories sont gérées par le Super Administrateur ASCA
        return '<tr data-uid="' + u + '"><td><strong>' + escHtml(c.nom || '—') + '</strong></td><td><span class="cpt-id">' + escHtml(c.identifiant || '—') + '</span></td>' + (multi ? '<td>' + escHtml(CPT_ROLE[c.role] || c.role) + '</td>' : '') +
          '<td>' + escHtml(c.resume || '—') + '</td><td>' + (c.actif === false ? '<span class="cpt-badge off">Désactivé</span>' : '<span class="cpt-badge on">Actif</span>') + (c.mustChange ? ' <span class="cpt-badge warn">PIN temporaire</span>' : '') + '</td>' +
          '<td class="cpt-actions"><button class="btn-s" title="Consulter" onclick="cptAct(\'detail\',\'' + u + '\')"><i class="fas fa-eye"></i></button>' +
          (manageable ? '<button class="btn-s" title="Modifier" onclick="cptAct(\'edit\',\'' + u + '\')"><i class="fas fa-pen"></i></button>' : '') +
          '<button class="btn-s" title="' + (c.actif === false ? 'Réactiver' : 'Désactiver') + '" onclick="cptAct(\'toggle\',\'' + u + '\')"><i class="fas fa-power-off"></i></button>' +
          '<button class="btn-s" title="Réinitialiser le PIN à 0000" onclick="cptAct(\'reset\',\'' + u + '\')"><i class="fas fa-key"></i></button>' +
          '<button class="btn-s" title="Débloquer (tentatives échouées)" onclick="cptAct(\'unlock\',\'' + u + '\')"><i class="fas fa-lock-open"></i></button>' +
          '<button class="btn-s" title="Générer un nouvel identifiant" onclick="cptAct(\'newid\',\'' + u + '\')"><i class="fas fa-rotate"></i></button></td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun compte' + (q ? ' ne correspond à la recherche.' : ' pour le moment.') + '</div>';

  var res = CPT.result ? '<div class="cpt-creds"><strong><i class="fas fa-circle-check"></i> ' + escHtml(CPT.result.titre) + '</strong>' +
    '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Identifiant de connexion</th><th>Code PIN temporaire</th></tr></thead><tbody>' + CPT.result.lignes.map(function (l) {
      return '<tr><td>' + escHtml(l.nom) + '</td><td><span class="cpt-id">' + escHtml(l.identifiant) + '</span></td><td><span class="cpt-id">' + escHtml(l.pin) + '</span></td></tr>'; }).join('') + '</tbody></table></div>' +
    '<p class="uauth-note">À remettre à chaque personne. Le code PIN <strong>0000</strong> est <strong>temporaire</strong> : à sa première connexion, chacun doit choisir un PIN personnel (aucune autre fonction n’est accessible avant), et 0000 ne fonctionne plus ensuite.</p>' +
    '<div class="btn-row"><button class="btn-s" onclick="cptDownload()"><i class="fas fa-download"></i> Télécharger (CSV)</button> <button class="btn-s" onclick="window.print()"><i class="fas fa-print"></i> Imprimer</button> <button class="btn-s" onclick="CPT.result=null;cptRefresh()">Masquer</button></div></div>' : '';

  return '<div class="p-title">' + escHtml(cfg.title) + '</div><div class="p-sub">' + CPT.list.length + ' compte(s) — identifiant de 8 caractères + code PIN de 4 chiffres</div>' +
    '<div class="p-alert pa-info" style="margin-bottom:14px"><i class="fas fa-circle-info"></i> Les comptes se créent ici : l’identifiant est généré automatiquement et le code PIN temporaire est <strong>0000</strong> (à remplacer par un PIN personnel dès la première connexion). Les opérations sensibles peuvent vous redemander votre code PIN.</div>' +
    res + '<div class="cpt-tools"><input type="search" placeholder="Rechercher (nom, identifiant…)" value="' + escHtml(CPT.q || '') + '" oninput="cptSearch(this)"></div>' + table +
    cptForm(id) + (id === 'eleves-manage' ? cptBulk() : '') + cptDetailModal();
}
function cptSearch(el) { CPT.q = el.value; var pos = el.selectionStart; cptRefresh(); var n = document.querySelector('.cpt-tools input'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignoré */ } } }

function cptField(id, label, val, o) {
  o = o || {};
  var ctl = o.options ? '<select id="' + id + '">' + o.options.map(function (x) { var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x; return '<option value="' + escHtml(v) + '"' + (String(v) === String(val || '') ? ' selected' : '') + '>' + escHtml(l) + '</option>'; }).join('') + '</select>'
    : '<input id="' + id + '" value="' + escHtml(val || '') + '"' + (o.ph ? ' placeholder="' + escHtml(o.ph) + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + '>';
  return '<div class="pf-fg"><label>' + label + (o.req ? ' <span style="color:var(--red)">*</span>' : '') + '</label>' + ctl + '</div>';
}

function cptForm(id) {
  var cfg = CPT_PANELS[id], e = CPT.editing, v = (e && e.profil) || {};
  var type = e ? e.role : cfg.types[0][0];
  var head = e ? 'Modifier ' + escHtml(e.nom || '') : 'Créer un compte ' + cfg.one;
  var h = '<div class="p-sec" id="cpt-form-title">' + head + '</div><div class="p-form"><div id="cpt-err" class="al-err" role="alert"></div>' +
    (cfg.types.length > 1 && !e ? '<div class="pf-row">' + cptField('c-type', 'Catégorie de compte', type, { options: cfg.types }).replace('<select id="c-type">', '<select id="c-type" onchange="cptTypeChange()">') + '<div class="pf-fg"></div></div>' : '<input type="hidden" id="c-type" value="' + escHtml(type) + '">') +
    '<div class="pf-row">' + cptField('c-prenom', 'Prénom', v.prenom, { req: 1, max: 60 }) + cptField('c-nom', 'Nom', v.nom, { req: 1, max: 60 }) + '</div>';
  if (id === 'eleves-manage') {
    h += '<div class="pf-row">' + cptField('c-matricule', 'Matricule', v.matricule, { ph: 'Ex : LYN-2026-0001', max: 40 }) + cptField('c-annee', 'Année scolaire', v.anneeScolaire || '2026-2027', { max: 20 }) + '</div>' +
      '<div class="pf-row">' + cptField('c-niveau', 'Niveau', v.niveau || 'Collège', { options: ['Collège', 'Lycée'] }) + cptField('c-classe', 'Classe', v.classe, { req: 1, ph: 'Ex : Terminale S2', max: 40 }) + '</div>' +
      '<div class="pf-row">' + cptField('c-serie', 'Série (lycée)', v.serie, { options: [['', '—'], 'S1', 'S2'] }) + cptField('c-niveauscol', 'Niveau scolaire (ciblage des exercices GTD)', v.niveauScolaire, { options: [['', 'Automatique (déduit de la classe)']].concat(window.Exo ? Exo.NIVEAUX_ORDRE : []) }) + '</div>';
  } else if (id === 'prof-manage') {
    var realClasses = (CPT.scol && CPT.scol.classes) || [], mine = v.classes || [];
    var extra = mine.filter(function (c) { return realClasses.indexOf(c) < 0; });
    h += '<div class="pf-row">' + cptField('c-matricule', 'Matricule ou référence', v.matricule, { max: 40 }) + cptField('c-matieres', 'Matières enseignées (séparées par des virgules)', (v.matieres || []).join(', '), { ph: 'Ex : Mathématiques, Physique' }) + '</div>' +
      '<div class="pf-fg"><label>Classes affectées <span style="color:var(--gray-500);font-weight:400">— le professeur ne pourra publier que pour ces classes (et les GTD de leur niveau et série)</span></label>' +
      (realClasses.length ? '<div class="cpt-classes">' + realClasses.map(function (c) { return '<label><input type="checkbox" name="c-classe" value="' + escHtml(c) + '"' + (mine.indexOf(c) >= 0 ? ' checked' : '') + '> ' + escHtml(c) + '</label>'; }).join('') + '</div>'
        : '<div class="p-alert pa-info" style="margin:6px 0"><i class="fas fa-circle-info"></i> Les classes de l’établissement ne sont pas encore enregistrées (Super Admin → « Niveaux, séries, classes »). Saisissez-les à la main ci-dessous.</div>') +
      '<input id="c-classes-extra" value="' + escHtml(extra.join(', ')) + '" placeholder="' + (realClasses.length ? 'Autres classes (séparées par des virgules)' : 'Ex : Terminale S1, Première S2') + '" maxlength="300"></div>' +
      '<div class="pf-fg"><label>Emploi du temps <span style="color:var(--gray-500);font-weight:400">— créneaux de cours (facultatif ; consultable par le professeur)</span></label><div id="c-edt-box">' + cptEdtRows() + '</div>' +
      '<div class="btn-row"><button type="button" class="btn-s" onclick="cptEdtAdd()"><i class="fas fa-plus"></i> Ajouter un créneau</button></div></div>';
  } else {
    var gtd = (typeof DB !== 'undefined' && DB.gtdGroupes ? DB.gtdGroupes : []).map(function (g) { return [g.id, g.nom]; });
    h += '<div class="pf-row" id="c-gtd-row" style="' + (type === 'RESPONSABLE_GTD' ? '' : 'display:none') + '">' + cptField('c-gtd', 'Groupe GTD', v.gtdId, { options: [['', '—']].concat(gtd) }) + '<div class="pf-fg"></div></div>';
  }
  h += '<div class="btn-row"><button class="btn-p" id="cpt-go" onclick="cptSubmit()"><i class="fas fa-floppy-disk"></i> ' + (e ? 'Enregistrer les modifications' : 'Créer le compte') + '</button>' + (e ? ' <button class="btn-s" onclick="CPT.editing=null;cptRefresh()">Annuler</button>' : '') + '</div></div>';
  return h;
}
function cptTypeChange() { var r = document.getElementById('c-gtd-row'); if (r) r.style.display = document.getElementById('c-type').value === 'RESPONSABLE_GTD' ? '' : 'none'; }

function cptProfilFromForm(id) {
  var g = function (k) { var el = document.getElementById(k); return el ? el.value.trim() : ''; };
  var p = { prenom: g('c-prenom'), nom: g('c-nom') };
  if (id === 'eleves-manage') {
    p.matricule = g('c-matricule'); p.anneeScolaire = g('c-annee'); p.niveau = g('c-niveau'); p.classe = g('c-classe'); p.serie = g('c-serie');
    p.niveauScolaire = g('c-niveauscol') || (window.Exo ? Exo.niveauScolaire(p.classe, p.niveau) : '') || '';
  } else if (id === 'prof-manage') {
    p.matricule = g('c-matricule'); p.matieres = g('c-matieres').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    var checked = [].slice.call(document.querySelectorAll('input[name="c-classe"]:checked')).map(function (c) { return c.value; });
    var typed = g(document.getElementById('c-classes-extra') ? 'c-classes-extra' : 'c-classes').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
    p.classes = checked.concat(typed.filter(function (c) { return checked.indexOf(c) < 0; }));
    p.emploiDuTemps = cptEdtSync();
  } else p.gtdId = g('c-gtd');
  return p;
}
async function cptSubmit() {
  var id = CPT.id, err = document.getElementById('cpt-err'), btn = document.getElementById('cpt-go'), e = CPT.editing;
  var show = function (m) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + escHtml(m); };
  err.style.display = 'none';
  var prof = cptProfilFromForm(id);
  if (!prof.prenom || !prof.nom) return show('Prénom et nom sont obligatoires.');
  if (id === 'eleves-manage' && !prof.classe) return show('La classe est obligatoire.');
  var label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enregistrement…';
  try {
    if (e) { await UAuth.callSensitive('adminUpdateProfile', { uid: e.uid, profil: prof }); toast2('✅ Compte modifié'); CPT.editing = null; }
    else {
      var r = await UAuth.callSensitive('adminCreateAccount', { type: document.getElementById('c-type').value, profil: prof });
      CPT.result = { titre: 'Compte créé', lignes: [{ nom: prof.prenom + ' ' + prof.nom, identifiant: r.identifiant, pin: r.pinInitial || '0000' }] };
    }
    await cptLoad(id);
  } catch (ex) { show(UAuth.explain(ex)); btn.disabled = false; btn.innerHTML = label; }
}

/* ───────── Actions sur un compte ───────── */
async function cptAct(act, uid) {
  var c = CPT.list.filter(function (x) { return x.uid === uid; })[0]; if (!c) return;
  try {
    if (act === 'toggle') { await UAuth.callSensitive('adminSetActive', { uid: uid, actif: c.actif === false }); toast2(c.actif === false ? '✅ Compte réactivé' : '🔒 Compte désactivé'); await cptLoad(CPT.id); }
    else if (act === 'reset') {
      if (!confirm('Réinitialiser le code PIN de ' + (c.nom || 'ce compte') + ' ? Le code temporaire 0000 sera rétabli, les sessions en cours seront fermées et la personne devra choisir un nouveau PIN personnel à sa prochaine connexion.')) return;
      await UAuth.callSensitive('adminResetPin', { uid: uid }); toast2('🔑 PIN réinitialisé (temporaire 0000) — sessions fermées'); await cptLoad(CPT.id);
    } else if (act === 'unlock') {
      await UAuth.callSensitive('adminUnlock', { uid: uid }); toast2('🔓 Compte débloqué');
    } else if (act === 'newid') {
      if (!confirm('Générer un nouvel identifiant pour ' + (c.nom || 'ce compte') + ' ? L’ancien cessera de fonctionner.')) return;
      var r = await UAuth.callSensitive('adminRegenerateId', { uid: uid });
      CPT.result = { titre: 'Nouvel identifiant généré', lignes: [{ nom: c.nom, identifiant: r.identifiant, pin: 'inchangé' }] }; await cptLoad(CPT.id);
    } else if (act === 'edit') { await cptEdit(c); }
    else if (act === 'detail') { await cptDetail(c); }
  } catch (ex) { toast2('❌ ' + UAuth.explain(ex), 'var(--red)'); }
}
async function cptEdit(c) {
  var profil = {};
  try {
    var col = c.role === 'ELEVE' ? 'students' : (c.role === 'PROFESSEUR' || /^RESPONSABLE_(GALERIE|LECON|GTD)$/.test(c.role) ? 'users' : 'asca-users');
    var d = (await db.collection(col).doc(c.uid).get()).data() || {};
    profil = col === 'users' ? { prenom: d.prenom || c.prenom || '', nom: d.nomFamille || c.nomFamille || d.nom || '', matricule: d.matricule, matieres: d.matieres, classes: d.classes, gtdId: d.gtdId, emploiDuTemps: d.emploiDuTemps } : d;
    if (col === 'users' && !profil.prenom) profil.prenom = c.prenom || '';
  } catch (e) { /* formulaire vide en repli */ }
  if (c.role === 'PROFESSEUR') CPT.edt = (profil.emploiDuTemps || []).map(function (x) { return Object.assign({}, x); });
  CPT.editing = Object.assign({}, c, { profil: profil }); cptRefresh();
  var t = document.getElementById('cpt-form-title'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
async function cptDetail(c) {
  var lignes = [['Nom', c.nom], ['Rôle', CPT_ROLE[c.role] || c.role], ['Espace', c.espace], ['Identifiant', c.identifiant], ['Statut', c.actif === false ? 'Désactivé' : 'Actif'], ['Détail', c.resume],
    ['Créé le', cptFmt(c.createdAt)], ['Dernière connexion', cptFmt(c.lastLoginAt)], ['PIN', c.mustChange ? 'Temporaire — changement exigé à la prochaine connexion' : 'Personnel (jamais affiché : seul son empreinte est conservée)']];
  if (c.role === 'ELEVE') { var s = (DB.students || []).filter(function (x) { return x.uid === c.uid; })[0]; if (s) lignes.push(['Matricule', s.matricule], ['Classe', (s.classe || '') + (s.serie ? ' ' + s.serie : '')], ['Niveau scolaire', s.niveauScolaire], ['Année scolaire', s.anneeScolaire]); }
  CPT.detail = { titre: c.nom, lignes: lignes }; cptRefresh();
}
function cptDetailModal() {
  if (!CPT.detail) return '';
  return '<div class="cpt-modal" onclick="if(event.target===this){CPT.detail=null;cptRefresh()}"><div role="dialog" aria-modal="true"><h3 style="margin:0 0 8px">' + escHtml(CPT.detail.titre) + '</h3><dl class="cpt-dl">' +
    CPT.detail.lignes.map(function (l) { return '<dt>' + escHtml(l[0]) + '</dt><dd>' + escHtml(l[1] == null || l[1] === '' ? '—' : l[1]) + '</dd>'; }).join('') + '</dl><div class="btn-row" style="margin-top:14px"><button class="btn-s" onclick="CPT.detail=null;cptRefresh()">Fermer</button></div></div></div>';
}
function cptDownload() {
  if (!CPT.result) return;
  var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
  var csv = '﻿nom;identifiant;pin_initial\n' + CPT.result.lignes.map(function (l) { return [l.nom, l.identifiant, l.pin].map(q).join(';'); }).join('\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'identifiants.csv'; document.body.appendChild(a); a.click(); a.remove();
}

/* ───────── Création groupée d'élèves (CSV) ───────── */
function cptBulk() {
  return '<div class="p-sec">Créer plusieurs élèves (fichier CSV)</div><div class="p-form"><div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Colonnes : <code>prenom;nom;classe;serie;matricule;niveau</code> (séparateur « ; » ou « , »). Prénom, nom et classe sont obligatoires. Les identifiants générés sont proposés en téléchargement une fois la création terminée.</div>' +
    '<div id="cpt-bulk-err" class="al-err" role="alert"></div><div class="pf-fg"><textarea id="cpt-bulk-text" rows="6" placeholder="prenom;nom;classe;serie;matricule;niveau"></textarea></div>' +
    '<div class="btn-row"><input type="file" id="cpt-bulk-file" accept=".csv,text/csv" onchange="cptBulkFile(this)"> <button class="btn-p" id="cpt-bulk-go" onclick="cptBulkRun()"><i class="fas fa-users-gear"></i> Créer les comptes</button></div><div id="cpt-bulk-prog" class="uauth-note"></div></div>';
}
function cptBulkFile(el) { var f = el.files[0]; if (!f) return; if (f.size > 1024 * 1024) { toast2('❌ Fichier trop volumineux (1 Mo maximum)', 'var(--red)'); return; } var r = new FileReader(); r.onload = function () { document.getElementById('cpt-bulk-text').value = String(r.result).replace(/^﻿/, ''); }; r.readAsText(f, 'utf-8'); }
function cptBulkParse(text) {
  var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); }); if (lines.length < 2) return { rows: [], errors: ['Le fichier doit contenir une ligne d’en-têtes et au moins un élève.'] };
  var d = lines[0].split(';').length >= lines[0].split(',').length ? ';' : ',';
  var head = lines[0].split(d).map(function (h) { return h.trim().toLowerCase().replace(/é/g, 'e').replace(/è/g, 'e'); }), rows = [], errors = [];
  var ix = function (n) { return head.indexOf(n); };
  ['prenom', 'nom', 'classe'].forEach(function (n) { if (ix(n) < 0) errors.push('Colonne obligatoire manquante : « ' + n + ' ».'); });
  if (errors.length) return { rows: [], errors: errors };
  for (var i = 1; i < lines.length; i++) {
    var c = lines[i].split(d).map(function (x) { return x.trim().replace(/^"|"$/g, ''); });
    var g = function (n) { return ix(n) >= 0 ? (c[ix(n)] || '') : ''; };
    if (!g('prenom') || !g('nom') || !g('classe')) { errors.push('Ligne ' + (i + 1) + ' : prénom, nom et classe obligatoires.'); continue; }
    var niveau = g('niveau') || (/seconde|premi|termin|lyc/i.test(g('classe')) ? 'Lycée' : 'Collège');
    rows.push({ prenom: g('prenom'), nom: g('nom'), classe: g('classe'), serie: g('serie'), matricule: g('matricule'), niveau: niveau, anneeScolaire: '2026-2027', niveauScolaire: window.Exo ? Exo.niveauScolaire(g('classe'), niveau) || '' : '' });
  }
  return { rows: rows, errors: errors };
}
async function cptBulkRun() {
  var err = document.getElementById('cpt-bulk-err'), prog = document.getElementById('cpt-bulk-prog'), btn = document.getElementById('cpt-bulk-go');
  err.style.display = 'none';
  var r = cptBulkParse(document.getElementById('cpt-bulk-text').value);
  if (!r.rows.length) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + escHtml(r.errors.join(' ') || 'Aucun élève à créer.'); return; }
  if (!confirm('Créer ' + r.rows.length + ' compte(s) élève ?')) return;
  btn.disabled = true; var ok = [], ko = [];
  for (var i = 0; i < r.rows.length; i++) {
    prog.textContent = 'Création ' + (i + 1) + ' / ' + r.rows.length + '…';
    try { var x = await UAuth.callSensitive('adminCreateAccount', { type: 'ELEVE', profil: r.rows[i] }); ok.push({ nom: r.rows[i].prenom + ' ' + r.rows[i].nom, identifiant: x.identifiant, pin: x.pinInitial || '0000' }); }
    catch (ex) { ko.push('Ligne ' + (i + 2) + ' (' + r.rows[i].prenom + ' ' + r.rows[i].nom + ') : ' + UAuth.explain(ex)); }
  }
  btn.disabled = false; prog.textContent = '';
  CPT.result = { titre: ok.length + ' compte(s) créé(s)' + (ko.length ? ' — ' + ko.length + ' en échec : ' + ko.join(' ; ') : ''), lignes: ok };
  await cptLoad('eleves-manage');
}

/* ───────── Journal de sécurité ───────── */
async function cptLoadJournal(id) {
  try { var s = await db.collection('auth-journal').orderBy('at', 'desc').limit(150).get(); CPT.journal = s.docs.map(function (d) { return d.data(); }); CPT.error = ''; }
  catch (e) { CPT.journal = []; CPT.error = 'Journal indisponible (' + (e.code || e.message) + ').'; }
  CPT.loaded = true; if (currentPanelId === id) document.getElementById('adm-main').innerHTML = buildPanel(id);
}
function cptJournalPanel() {
  var LBL = UAuth.JOURNAL_LABEL || {};
  var extra = { 'super_admin.initialisation': 'Super Administrateur initialisé', 'auth.echec_super_admin': 'Échec de connexion (Super Administrateur)', 'alerte.en_tetes_ip_falsifies': 'En-têtes d’adresse falsifiés ignorés', 'alerte.bourrage_identifiants': 'Essais massifs d’identifiants depuis une adresse', 'echec_confirmation_pin': 'Confirmation du PIN échouée', 'echec_confirmation_privilegie': 'Confirmation du PIN échouée (privilégié)' };
  var only = CPT.alertsOnly, rows = CPT.journal.filter(function (j) { return !only || j.level === 'alert' || j.level === 'warn'; });
  return '<div class="p-title">Journal de sécurité</div><div class="p-sub">Opérations sensibles, tentatives échouées et alertes (jamais modifiable ; aucun PIN ni adresse IP en clair)</div>' +
    '<div class="cpt-tools"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" ' + (only ? 'checked' : '') + ' onchange="CPT.alertsOnly=this.checked;document.getElementById(\'adm-main\').innerHTML=buildPanel(\'auth-journal\')"> Alertes et avertissements seulement</label></div>' +
    (CPT.error ? '<div class="p-alert pa-warn">' + escHtml(CPT.error) + '</div>' : !CPT.loaded ? '<div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>'
      : rows.length ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Date</th><th>Niveau</th><th>Opération</th><th>Auteur</th><th>Compte concerné</th><th>Adresse (empreinte)</th></tr></thead><tbody>' + rows.map(function (j) {
          return '<tr><td>' + escHtml(cptFmt(j.at)) + '</td><td><span class="cpt-lvl ' + escHtml(j.level || 'info') + '">' + escHtml(j.level === 'alert' ? 'Alerte' : j.level === 'warn' ? 'Attention' : 'Info') + '</span></td><td>' + escHtml(LBL[j.action] || extra[j.action] || j.action) + '</td><td>' + escHtml(CPT_ROLE[j.actorRole] || j.actorRole || '—') + '</td><td><small>' + escHtml(j.targetUid || '—') + '</small></td><td><small>' + escHtml(j.ipHash ? String(j.ipHash).slice(0, 8) : '—') + '</small></td></tr>'; }).join('') + '</tbody></table></div>'
        : '<div class="p-alert pa-info">Aucune opération enregistrée.</div>');
}

/** Pastille « alertes des dernières 24 h » sur l'entrée « Journal de sécurité » du menu (Super Administrateur). */
async function cptAlertBadge() {
  try {
    var since = new Date(Date.now() - 24 * 3600 * 1000);
    var s = await db.collection('auth-journal').where('level', '==', 'alert').orderBy('at', 'desc').limit(30).get();
    var n = s.docs.filter(function (d) { var t = d.data().at; return t && t.toDate && t.toDate() > since; }).length;
    var link = [].slice.call(document.querySelectorAll('.sb-link')).filter(function (l) { return /Journal de sécurité/.test(l.textContent); })[0];
    if (link && n) { var old = link.querySelector('.cpt-alert-badge'); if (old) old.remove(); link.insertAdjacentHTML('beforeend', '<span class="cpt-alert-badge" title="Alertes des dernières 24 h">' + n + '</span>'); }
  } catch (e) { /* journal illisible : pas de pastille */ }
}

/* ───────── Emploi du temps d'un professeur (saisi par l'administration) ───────── */
var CPT_JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];
function cptEdtRows() {
  if (!CPT.edt.length) return '<p class="uauth-note" style="margin:4px 0">Aucun créneau : l’emploi du temps du professeur restera vide (rien n’est inventé).</p>';
  return CPT.edt.map(function (c, i) {
    return '<div class="cpt-edt-row">' +
      '<select id="c-edt-' + i + '-jour">' + CPT_JOURS.map(function (j) { return '<option' + (j === c.jour ? ' selected' : '') + '>' + j + '</option>'; }).join('') + '</select>' +
      '<input id="c-edt-' + i + '-debut" type="time" value="' + escHtml(c.debut || '') + '" aria-label="Début">' +
      '<input id="c-edt-' + i + '-fin" type="time" value="' + escHtml(c.fin || '') + '" aria-label="Fin">' +
      '<input id="c-edt-' + i + '-matiere" value="' + escHtml(c.matiere || '') + '" placeholder="Matière" maxlength="60" aria-label="Matière">' +
      '<input id="c-edt-' + i + '-classe" value="' + escHtml(c.classe || '') + '" placeholder="Classe" maxlength="40" aria-label="Classe">' +
      '<input id="c-edt-' + i + '-salle" value="' + escHtml(c.salle || '') + '" placeholder="Salle" maxlength="30" aria-label="Salle">' +
      '<button type="button" class="btn-d" onclick="cptEdtDel(' + i + ')" title="Retirer ce créneau"><i class="fas fa-xmark"></i></button></div>';
  }).join('');
}
/** Relit les champs affichés dans CPT.edt (avant ajout/suppression ou envoi) et retourne la liste. */
function cptEdtSync() {
  var val = function (id) { var el = document.getElementById(id); return el ? el.value.trim() : ''; };
  if (document.getElementById('c-edt-box') && CPT.edt.length && document.getElementById('c-edt-0-jour'))
    CPT.edt = CPT.edt.map(function (c, i) { return { jour: val('c-edt-' + i + '-jour'), debut: val('c-edt-' + i + '-debut'), fin: val('c-edt-' + i + '-fin'), matiere: val('c-edt-' + i + '-matiere'), classe: val('c-edt-' + i + '-classe'), salle: val('c-edt-' + i + '-salle') }; });
  return CPT.edt.slice();
}
function cptEdtAdd() { cptEdtSync(); if (CPT.edt.length >= 60) return toast2('❌ 60 créneaux au plus', 'var(--red)'); CPT.edt.push({ jour: 'Lundi', debut: '08:00', fin: '10:00', matiere: '', classe: '', salle: '' }); document.getElementById('c-edt-box').innerHTML = cptEdtRows(); }
function cptEdtDel(i) { cptEdtSync(); CPT.edt.splice(i, 1); document.getElementById('c-edt-box').innerHTML = cptEdtRows(); }
