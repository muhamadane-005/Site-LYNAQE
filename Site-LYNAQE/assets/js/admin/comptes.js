/* ═══════════════════════════════════════════
   ADMIN — Gestion des comptes (Super Administrateur)
   Élèves · Professeurs · Administration et ASCA · Paramètres de sécurité.
   100 % navigateur + Firestore (plan gratuit) : la création passe par une seconde instance Firebase en mémoire (assets/js/auth/accounts.js),
   le profil est écrit dans users/{uid} (+ students/ ou asca-users/). Les règles Firestore réservent ces écritures au Super Administrateur.
   Le rôle « administration » ne voit ici que les fiches élèves (panneau « Élèves ») : il ne crée ni ne désactive aucun compte.
═══════════════════════════════════════════ */
var CPT = { id: null, list: [], loaded: false, error: '', q: '', result: null, editing: null, detail: null, scol: null, edt: [], classes: [] };

var CPT_PANELS = {
  'eleves-manage': { title: 'Élèves', icon: 'fa-user-graduate', roles: ['eleve'], types: [['ELEVE', 'Élève']], one: 'élève' },
  'prof-manage':   { title: 'Professeurs', icon: 'fa-chalkboard-user', roles: ['prof'], types: [['PROFESSEUR', 'Professeur']], one: 'professeur' },
  'resp-manage':   { title: 'Administration et ASCA', icon: 'fa-user-gear', roles: ['administration', 'asca', 'vie_scolaire', 'asca_contenu'],
                    types: [['ADMINISTRATION', 'Administration'], ['SUPER_ADMIN_ASCA', 'Administrateur ASCA'], ['ASCA_CONTENU', 'Superadministrateur ASCA (page publique « Présentation »)'],['SURVEILLANT', 'Surveillant ASCA'], ['RESPONSABLE_CLASSE', 'Responsable de classe ASCA'], ['COORDONNATEUR_VS', 'Coordonnateur Vie scolaire (GOSCO / ASCO)']], one: 'compte' }
};
var CPT_ROLE = { ADMINISTRATION: 'Administration', ELEVE: 'Élève', PROFESSEUR: 'Professeur', SUPER_ADMIN_ASCA: 'Administrateur ASCA', ASCA_CONTENU: 'Superadministrateur ASCA', SURVEILLANT: 'Surveillant ASCA', RESPONSABLE_CLASSE: 'Responsable de classe ASCA', COORDONNATEUR_VS: 'Coordonnateur Vie scolaire', ASCA: 'ASCA' };

function cptFmt(ts) { try { var d = ts && ts.toDate ? ts.toDate() : null; return d ? d.toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—'; } catch (e) { return '—'; } }
/** Le Super Administrateur gère les comptes ; le rôle « administration » ne gère que les fiches élèves. */
function cptCanAccounts() { return !!(window.UAuth && UAuth.session && UAuth.session.role === 'superadmin'); }

/* ───────── Aiguillage (appelé par panels.js) ───────── */
function buildComptesPanel(id) {
  if (CPT_PANELS[id]) return cptPanel(id);
  if (id === 'securite') return '<div id="sec-box"></div>';
  return null;
}
function afterOpenComptesPanel(id) {
  if (CPT_PANELS[id]) {
    CPT = { id: id, list: [], loaded: false, error: '', q: '', result: null, editing: null, detail: null, scol: null, edt: [], classes: [] };
    cptRefresh();   // la page a été construite AVANT cette remise à zéro : on la redessine à partir de l'état neuf (jamais d'un formulaire de modification périmé)
    cptLoad(id);
  }
  else if (id === 'securite' && window.UAuth) UAuth.mountSecurity(document.getElementById('sec-box'));
}
function cptRefresh() { if (CPT.id && currentPanelId === CPT.id) document.getElementById('adm-main').innerHTML = buildPanel(CPT.id); }

async function cptLoad(id) {
  var cfg = CPT_PANELS[id], state = CPT;   // « state » : l'état du panneau au départ ; si l'utilisateur change de panneau pendant le chargement, on ignore cette réponse tardive
  try {
    if (cptCanAccounts()) CPT.list = await Accounts.list(cfg.roles);
    else {
      // Rôle « administration » : fiches élèves uniquement (students/), sans aucun accès aux comptes
      var ss = await db.collection('students').get();
      CPT.list = ss.docs.map(function (d) { var s = d.data(); return { uid: d.id, type: 'ELEVE', role: 'eleve', nom: ((s.prenom || '') + ' ' + (s.nom || '')).trim(), email: s.email || '', actif: s.actif !== false, resume: (s.classe || '') + (s.serie ? ' ' + s.serie : ''), user: {}, student: s, asca: null, createdAt: s.createdAt || null }; })
        .sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); });
    }
    if (CPT !== state) return;
    if (id === 'eleves-manage' && typeof loadElevesAdmin === 'function') await loadElevesAdmin();
    if (CPT !== state) return;
    if (id === 'prof-manage') { try { var sc = await db.collection('config').doc('scolarite').get(); if (CPT !== state) return; CPT.scol = sc.exists ? sc.data() : null; } catch (e) { CPT.scol = null; } }   // classes réelles proposées pour les affectations
    if (id === 'resp-manage') { try { var cs = await db.collection('asca-classes').get(); if (CPT !== state) return; CPT.classes = cs.docs.map(function (d) { return { id: d.id, nom: d.data().nom || d.id, cycle: d.data().cycle }; }); } catch (e) { CPT.classes = []; } }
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
  var cfg = CPT_PANELS[id], canAcc = cptCanAccounts();
  var q = (CPT.q || '').toLowerCase();
  var rows = CPT.list.filter(function (c) { return !q || [c.nom, c.email, c.resume, CPT_ROLE[c.type]].join(' ').toLowerCase().indexOf(q) >= 0; });
  var multi = cfg.types.length > 1;
  var table = !CPT.loaded ? '<div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>'
    : CPT.error ? '<div class="p-alert pa-warn"><i class="fas fa-triangle-exclamation"></i> ' + escHtml(CPT.error) + '</div>'
    : rows.length ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Adresse e-mail</th>' + (multi ? '<th>Rôle</th>' : '') + '<th>Détail</th><th>Statut</th><th></th></tr></thead><tbody>' + rows.map(function (c) {
        var u = escHtml(c.uid);
        return '<tr data-uid="' + u + '"><td><strong>' + escHtml(c.nom || '—') + '</strong></td><td><span class="cpt-id">' + escHtml(c.email || '—') + '</span></td>' + (multi ? '<td>' + escHtml(CPT_ROLE[c.type] || c.role) + '</td>' : '') +
          '<td>' + escHtml(c.resume || '—') + '</td><td>' + (c.actif === false ? '<span class="cpt-badge off">Désactivé</span>' : '<span class="cpt-badge on">Actif</span>') + '</td>' +
          '<td class="cpt-actions"><button class="btn-s" title="Consulter" onclick="cptAct(\'detail\',\'' + u + '\')"><i class="fas fa-eye"></i></button>' +
          '<button class="btn-s" title="Modifier" onclick="cptAct(\'edit\',\'' + u + '\')"><i class="fas fa-pen"></i></button>' +
          '<button class="btn-s" title="' + (c.actif === false ? 'Réactiver' : 'Désactiver') + '" onclick="cptAct(\'toggle\',\'' + u + '\')"><i class="fas fa-power-off"></i></button>' +
          (canAcc ? '<button class="btn-s" title="Envoyer un e-mail de réinitialisation du mot de passe" onclick="cptAct(\'reset\',\'' + u + '\')"><i class="fas fa-key"></i></button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun compte' + (q ? ' ne correspond à la recherche.' : ' pour le moment.') + '</div>';

  var res = CPT.result ? '<div class="cpt-creds"><strong><i class="fas fa-circle-check"></i> ' + escHtml(CPT.result.titre) + '</strong>' +
    (CPT.result.lignes.length ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Adresse e-mail (identifiant)</th><th>Mot de passe initial</th></tr></thead><tbody>' + CPT.result.lignes.map(function (l) {
      return '<tr><td>' + escHtml(l.nom) + '</td><td><span class="cpt-id">' + escHtml(l.email) + '</span></td><td><span class="cpt-id">' + escHtml(l.password) + '</span></td></tr>'; }).join('') + '</tbody></table></div>' +
    '<p class="uauth-note">À remettre à chaque personne, <strong>une seule fois</strong> : ce mot de passe n’est plus affiché après avoir masqué ce cadre (il n’est conservé nulle part). Chacun peut le remplacer dans « Paramètres de sécurité » ou via « Mot de passe oublié ».</p>' +
    '<div class="btn-row"><button class="btn-s" onclick="cptDownload()"><i class="fas fa-download"></i> Télécharger (CSV)</button> <button class="btn-s" onclick="window.print()"><i class="fas fa-print"></i> Imprimer</button> <button class="btn-s" onclick="CPT.result=null;cptRefresh()">Masquer</button></div>' : '<div class="btn-row"><button class="btn-s" onclick="CPT.result=null;cptRefresh()">Masquer</button></div>') + '</div>' : '';

  // Panneau « Élèves » du Super Administrateur : la liste (recherche + tableau) est masquée par défaut pour laisser le formulaire de création immédiatement accessible.
  var fold = id === 'eleves-manage' && canAcc;
  var list = '<div class="cpt-tools"><input type="search" placeholder="Rechercher (nom, e-mail…)" value="' + escHtml(CPT.q || '') + '" oninput="cptSearch(this)"></div>' + table;
  if (fold) list = '<div id="cpt-list"' + (CPT.showList ? '' : ' hidden') + '>' + list + '</div>';
  return '<div class="p-title">' + escHtml(cfg.title) + '</div><div class="p-sub">' + CPT.list.length + ' compte(s) — connexion par adresse e-mail' + (canAcc ? '' : ' (consultation et modification des fiches élèves)') + '</div>' +
    (fold ? '<div class="cpt-toggle-row"><button type="button" class="btn-s" id="cpt-toggle" aria-controls="cpt-list" aria-expanded="' + (CPT.showList ? 'true' : 'false') + '" onclick="cptToggleList()">' + cptToggleInner(!!CPT.showList) + '</button></div>' : '') +
    (canAcc ? '<div class="p-alert pa-info" style="margin-bottom:14px"><i class="fas fa-circle-info"></i> La personne se connecte avec <strong>son adresse e-mail</strong> et le mot de passe initial que vous lui remettez (généré si vous n’en saisissez pas). Une « désactivation » bloque tout accès aux données ; elle ne supprime pas l’adresse dans Firebase Authentication.</div>' : '') +
    res + list +
    ((canAcc || CPT.editing) ? cptForm(id) : '') + (id === 'eleves-manage' && canAcc ? cptBulk() : '') + cptDetailModal();
}
/** Libellé + icône du bouton « Afficher / Masquer les comptes créés » (panneau Élèves, Super Administrateur). */
function cptToggleInner(shown) { return '<i class="fas ' + (shown ? 'fa-eye-slash' : 'fa-eye') + '"></i> ' + (shown ? 'Masquer les comptes créés' : 'Afficher les comptes créés'); }
/** Affichage seul : on bascule le cadre sans redessiner le panneau (ce qui est saisi dans le formulaire reste intact) ; aucune donnée n'est touchée. */
function cptToggleList() {
  CPT.showList = !CPT.showList;
  var box = document.getElementById('cpt-list'), btn = document.getElementById('cpt-toggle');
  if (box) box.hidden = !CPT.showList;
  if (btn) { btn.innerHTML = cptToggleInner(CPT.showList); btn.setAttribute('aria-expanded', CPT.showList ? 'true' : 'false'); }
}
function cptSearch(el) { CPT.q = el.value; var pos = el.selectionStart; cptRefresh(); var n = document.querySelector('.cpt-tools input'); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (e) { /* ignoré */ } } }

function cptField(id, label, val, o) {
  o = o || {};
  var ctl = o.options ? '<select id="' + id + '">' + o.options.map(function (x) { var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x; return '<option value="' + escHtml(v) + '"' + (String(v) === String(val || '') ? ' selected' : '') + '>' + escHtml(l) + '</option>'; }).join('') + '</select>'
    : '<input id="' + id + '"' + (o.type ? ' type="' + o.type + '"' : '') + ' value="' + escHtml(val || '') + '"' + (o.ph ? ' placeholder="' + escHtml(o.ph) + '"' : '') + (o.max ? ' maxlength="' + o.max + '"' : '') + (o.ac ? ' autocomplete="' + o.ac + '"' : '') + '>';
  return '<div class="pf-fg"><label>' + label + (o.req ? ' <span style="color:var(--red)">*</span>' : '') + '</label>' + ctl + '</div>';
}

function cptForm(id) {
  var cfg = CPT_PANELS[id], e = CPT.editing, v = (e && e.profil) || {};
  var type = e ? e.type : cfg.types[0][0];
  var head = e ? 'Modifier ' + escHtml(e.nom || '') : 'Créer un compte ' + cfg.one;
  var h = '<div class="p-sec" id="cpt-form-title">' + head + '</div><div class="p-form"><div id="cpt-err" class="al-err" role="alert"></div>' +
    (cfg.types.length > 1 && !e ? '<div class="pf-row">' + cptField('c-type', 'Catégorie de compte', type, { options: cfg.types }).replace('<select id="c-type">', '<select id="c-type" onchange="cptTypeChange()">') + '<div class="pf-fg"></div></div>' : '<input type="hidden" id="c-type" value="' + escHtml(type) + '">') +
    '<div class="pf-row">' + cptField('c-prenom', 'Prénom', v.prenom, { req: 1, max: 60 }) + cptField('c-nom', 'Nom', v.nom, { req: 1, max: 60 }) + '</div>';
  if (!e) h += '<div class="pf-row">' + cptField('c-email', 'Adresse e-mail (identifiant de connexion)', '', { req: 1, type: 'email', ph: 'prenom.nom@exemple.com', max: 160, ac: 'off' }) +
    cptField('c-pass', 'Mot de passe initial (vide = généré)', '', { ph: '8 caractères au moins', max: 80, ac: 'new-password' }) + '</div>' +
    '<div class="pf-fg"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="c-reset" checked> Envoyer aussi un e-mail pour que la personne choisisse elle-même son mot de passe</label></div>';
  else h += '<p class="uauth-note">Adresse e-mail : <strong>' + escHtml(e.email || '—') + '</strong> (non modifiable ici : c’est l’identifiant de connexion).</p>';
  if (id === 'eleves-manage') {
    h += '<div class="pf-row">' + cptField('c-matricule', 'Matricule', v.matricule, { ph: 'Ex : LYN-2026-0001', max: 40 }) + cptField('c-annee', 'Année scolaire', v.anneeScolaire || '2026-2027', { max: 20 }) + '</div>' +
      '<div class="pf-row">' + cptField('c-niveau', 'Niveau', v.niveau || 'Collège', { options: ['Collège', 'Lycée'] }) + cptField('c-classe', 'Classe', v.classe, { req: 1, ph: 'Ex : Terminale S2', max: 40 }) + '</div>' +
      '<div class="pf-row">' + cptField('c-serie', 'Série (lycée)', v.serie, { options: [['', '—'], 'S1', 'S2'] }) + cptField('c-niveauscol', 'Niveau scolaire (ciblage des exercices GTD)', v.niveauScolaire, { options: [['', 'Automatique (déduit de la classe)']].concat(window.Exo ? Exo.NIVEAUX_ORDRE : []) }) + '</div>';
  } else if (id === 'prof-manage') {
    var realClasses = (CPT.scol && CPT.scol.classes) || [], mine = v.classes || [];
    var extra = mine.filter(function (c) { return realClasses.indexOf(c) < 0; });
    h += '<div class="pf-row">' + cptField('c-matricule', 'Matricule ou référence', v.matricule, { max: 40 }) + cptField('c-matieres', 'Matières enseignées (séparées par des virgules)', (v.matieres || []).join(', '), { ph: 'Ex : Mathématiques, Physique' }).replace('<input id="c-matieres"', '<input id="c-matieres" oninput="cptMatChange()"') + '</div>' +
      '<div class="pf-fg"><label>Classes affectées <span style="color:var(--gray-500);font-weight:400">— le professeur ne pourra publier que pour ces classes (et les GTD de leur niveau et série)</span></label>' +
      (realClasses.length ? '<div class="cpt-classes" id="c-classes-box">' + cptClassBoxes(realClasses, mine, v.matieres || []) + '</div>'
        : '<div class="p-alert pa-info" style="margin:6px 0"><i class="fas fa-circle-info"></i> Les classes de l’établissement ne sont pas encore enregistrées (Super Admin → « Niveaux, séries, classes »). Saisissez-les à la main ci-dessous.</div>') +
      '<input id="c-classes-extra" value="' + escHtml(extra.join(', ')) + '" placeholder="' + (realClasses.length ? 'Autres classes (séparées par des virgules)' : 'Ex : Terminale S1, Première S2') + '" maxlength="300"><div id="c-fa-note">' + cptFaNote(v.matieres || []) + '</div></div>' +
      '<div class="pf-fg"><label>Emploi du temps <span style="color:var(--gray-500);font-weight:400">— créneaux de cours (facultatif ; consultable par le professeur)</span></label><div id="c-edt-box">' + cptEdtRows() + '</div>' +
      '<div class="btn-row"><button type="button" class="btn-s" onclick="cptEdtAdd()"><i class="fas fa-plus"></i> Ajouter un créneau</button></div></div>';
  } else {
    var cl = (CPT.classes || []).map(function (c) { return [c.id, c.nom + (c.cycle ? ' (' + (c.cycle === 'lycee' ? 'Lycée' : 'Collège') + ')' : '')]; });
    h += '<div class="pf-fg" id="c-vs-row" style="' + (type === 'COORDONNATEUR_VS' ? '' : 'display:none') + '"><label>Organisations coordonnées <span style="color:var(--red)">*</span></label><div class="cpt-classes">' + ['gosco', 'asco'].map(function (o) { return '<label><input type="checkbox" name="c-org" value="' + o + '"' + (((v.orgs || ['gosco', 'asco']).indexOf(o) >= 0) ? ' checked' : '') + '> ' + (o === 'gosco' ? 'GOSCO — Gouvernement scolaire' : 'ASCO — Assemblée scolaire') + '</label>'; }).join('') + '</div></div>' +
      '<div class="pf-row" id="c-cl-row" style="' + (type === 'RESPONSABLE_CLASSE' ? '' : 'display:none') + '">' + cptField('c-classeid', 'Classe ASCA', v.classeId, { options: [['', '—']].concat(cl) }) + cptField('c-resp', 'Responsabilité', v.responsabilite, { ph: 'Ex : Hygiène des locaux', max: 120 }) + '</div>' +
      '<div class="pf-row" id="c-cy-row" style="' + (type === 'SURVEILLANT' ? '' : 'display:none') + '">' + cptField('c-cycle', 'Cycle (surveillant)', v.cycle, { options: [['', '—'], ['college', 'Collège'], ['lycee', 'Lycée']] }) + '<div class="pf-fg"></div></div>';
  }
  h += '<div class="btn-row"><button class="btn-p" id="cpt-go" onclick="cptSubmit()"><i class="fas fa-floppy-disk"></i> ' + (e ? 'Enregistrer les modifications' : 'Créer le compte') + '</button>' + (e ? ' <button class="btn-s" onclick="CPT.editing=null;cptRefresh()">Annuler</button>' : '') + '</div></div>';
  return h;
}
/** Règle FA : un professeur dont toutes les matières sont LLA ou CAI n'est affecté qu'aux classes FA (les autres classes lui sont grisées, jamais supprimées en silence : l'enregistrement le dira). */
function cptClassBoxes(realClasses, checked, matieres) {
  var bad = Exo.classesInterdites(realClasses, matieres);
  return realClasses.map(function (c) {
    var off = bad.indexOf(c) >= 0;
    return '<label' + (off ? ' class="off" title="Classe ordinaire : réservée aux autres matières que LLA et CAI"' : '') + '><input type="checkbox" name="c-classe" value="' + escHtml(c) + '"' + (off ? ' disabled' : (checked.indexOf(c) >= 0 ? ' checked' : '')) + '> ' + escHtml(c) + (Exo.isFA(c) ? ' <span class="sco-tag" title="Regroupement pédagogique du niveau">FA</span>' : '') + '</label>';
  }).join('');
}
function cptFaNote(matieres) {
  if (Exo.faOnlyProf(matieres)) return '<div class="cpt-fa-note"><i class="fas fa-circle-info"></i> Matières LLA / CAI : ce professeur n’est affecté <strong>qu’aux classes FA</strong> de ses niveaux. Les classes ordinaires sont réservées aux autres matières.</div>';
  if ((matieres || []).some(Exo.isMatiereFA)) return '<div class="cpt-fa-note"><i class="fas fa-circle-info"></i> Ce professeur enseigne LLA/CAI et d’autres matières : dans son espace, LLA et CAI ne proposeront que les classes FA ; ses autres matières gardent toutes ses classes.</div>';
  return '';
}
function cptMatChange() {
  var inp = document.getElementById('c-matieres'), box = document.getElementById('c-classes-box'), note = document.getElementById('c-fa-note'); if (!inp) return;
  var mats = inp.value.split(',').map(function (x) { return x.trim(); }).filter(Boolean);
  if (box) {
    var checked = [].slice.call(box.querySelectorAll('input[name="c-classe"]:checked')).map(function (c) { return c.value; });
    var all = [].slice.call(box.querySelectorAll('input[name="c-classe"]')).map(function (c) { return c.value; });
    box.innerHTML = cptClassBoxes(all, checked, mats);
  }
  if (note) note.innerHTML = cptFaNote(mats);
}
function cptTypeChange() {
  var t = document.getElementById('c-type').value, a = document.getElementById('c-cl-row'), b = document.getElementById('c-cy-row'), vsr = document.getElementById('c-vs-row');
  if (vsr) vsr.style.display = t === 'COORDONNATEUR_VS' ? '' : 'none';
  if (a) a.style.display = t === 'RESPONSABLE_CLASSE' ? '' : 'none';
  if (b) b.style.display = t === 'SURVEILLANT' ? '' : 'none';
}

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
  } else { p.cycle = g('c-cycle'); p.classeId = g('c-classeid'); p.responsabilite = g('c-resp'); p.orgs = [].slice.call(document.querySelectorAll('input[name="c-org"]:checked')).map(function (c) { return c.value; }); }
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
    if (e) {
      if (cptCanAccounts()) await Accounts.update(e.uid, e.type, prof);
      else await cptSaveStudentFiche(e.uid, prof);                 // rôle « administration » : fiche élève seulement
      toast2('Compte modifié', null, 'fa-circle-check'); CPT.editing = null;
    } else {
      var type = document.getElementById('c-type').value, email = document.getElementById('c-email').value.trim(), pass = document.getElementById('c-pass').value;
      var r = await Accounts.create({ type: type, email: email, password: pass, sendReset: document.getElementById('c-reset').checked, profil: prof });
      CPT.result = { titre: 'Compte créé — ' + r.nom, lignes: [{ nom: r.nom, email: r.email, password: r.password }] };
    }
    await cptLoad(id);
  } catch (ex) { show(await UAuth.explainAsync(ex, 'création/modification de compte')); btn.disabled = false; btn.innerHTML = label; }
}
/** Modification d'une fiche élève par le rôle « administration » (students/{uid} uniquement ; aucun compte n'est touché). */
async function cptSaveStudentFiche(uid, p) {
  if (!p.classe) throw { code: 'lynaqe/invalid', message: 'La classe est obligatoire.' };
  await db.collection('students').doc(uid).set({ prenom: p.prenom, nom: p.nom, matricule: p.matricule, anneeScolaire: p.anneeScolaire, niveau: p.niveau, classe: p.classe, serie: p.serie, niveauScolaire: p.niveauScolaire, updatedAt: firebase.firestore.FieldValue.serverTimestamp() }, { merge: true });
}

/* ───────── Actions sur un compte ───────── */
async function cptAct(act, uid) {
  var c = CPT.list.filter(function (x) { return x.uid === uid; })[0]; if (!c) return;
  try {
    if (act === 'toggle') {
      if (cptCanAccounts()) await Accounts.setActive(uid, c.type, c.actif === false);
      else await db.collection('students').doc(uid).update({ actif: c.actif === false, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
      toast2(c.actif === false ? 'Compte réactivé' : 'Compte désactivé', null, c.actif === false ? 'fa-circle-check' : 'fa-lock'); await cptLoad(CPT.id);
    } else if (act === 'reset') {
      if (!confirm('Envoyer à ' + (c.email || 'cette personne') + ' un e-mail de réinitialisation du mot de passe ?')) return;
      await Accounts.sendReset(c.email); toast2('E-mail de réinitialisation envoyé', null, 'fa-envelope');
    } else if (act === 'edit') { cptEdit(c); }
    else if (act === 'detail') { cptDetail(c); }
  } catch (ex) { toast2(await UAuth.explainAsync(ex, 'gestion de compte'), 'var(--red)', 'fa-circle-xmark'); }
}
function cptEdit(c) {
  var u = c.user || {}, s = c.student || {}, a = c.asca || {}, profil;
  if (c.type === 'ELEVE') profil = Object.assign({}, s);
  else if (c.type === 'PROFESSEUR') profil = { prenom: u.prenom || '', nom: u.nomFamille || '', matricule: u.matricule, matieres: u.matieres, classes: u.classes, emploiDuTemps: u.emploiDuTemps };
  else profil = { prenom: u.prenom || '', nom: u.nomFamille || '', cycle: a.cycle || '', classeId: a.classeId || '', responsabilite: a.responsabilite || '', orgs: u.orgs || [] };
  if (c.type === 'PROFESSEUR') CPT.edt = (profil.emploiDuTemps || []).map(function (x) { return Object.assign({}, x); });
  CPT.editing = Object.assign({}, c, { profil: profil }); cptRefresh();
  var t = document.getElementById('cpt-form-title'); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'center' });
}
function cptDetail(c) {
  var lignes = [['Nom', c.nom], ['Rôle', CPT_ROLE[c.type] || c.role], ['Adresse e-mail', c.email], ['Statut', c.actif === false ? 'Désactivé' : 'Actif'], ['Détail', c.resume], ['Créé le', cptFmt(c.createdAt)]];
  if (c.type === 'ELEVE' && c.student) lignes.push(['Matricule', c.student.matricule], ['Classe', (c.student.classe || '') + (c.student.serie ? ' ' + c.student.serie : '')], ['Niveau scolaire', c.student.niveauScolaire], ['Année scolaire', c.student.anneeScolaire]);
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
  var csv = '﻿nom;email;mot_de_passe_initial\n' + CPT.result.lignes.map(function (l) { return [l.nom, l.email, l.password].map(q).join(';'); }).join('\n');
  var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'comptes.csv'; document.body.appendChild(a); a.click(); a.remove();
}

/* ───────── Création groupée d'élèves (CSV) ───────── */
function cptBulk() {
  return '<div class="p-sec">Créer plusieurs élèves (fichier CSV)</div><div class="p-form"><div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Colonnes : <code>prenom;nom;email;classe;serie;matricule;niveau</code> (séparateur « ; » ou « , »). Prénom, nom, e-mail et classe sont obligatoires. Un mot de passe initial est généré pour chaque élève et proposé en téléchargement une fois la création terminée.</div>' +
    '<div id="cpt-bulk-err" class="al-err" role="alert"></div><div class="pf-fg"><textarea id="cpt-bulk-text" rows="6" placeholder="prenom;nom;email;classe;serie;matricule;niveau"></textarea></div>' +
    '<div class="pf-fg"><label style="display:flex;gap:8px;align-items:center"><input type="checkbox" id="cpt-bulk-reset" checked> Envoyer à chacun un e-mail pour choisir son mot de passe</label></div>' +
    '<div class="btn-row"><input type="file" id="cpt-bulk-file" accept=".csv,text/csv" onchange="cptBulkFile(this)"> <button class="btn-p" id="cpt-bulk-go" onclick="cptBulkRun()"><i class="fas fa-users-gear"></i> Créer les comptes</button></div><div id="cpt-bulk-prog" class="uauth-note"></div></div>';
}
function cptBulkFile(el) { var f = el.files[0]; if (!f) return; if (f.size > 1024 * 1024) { toast2('Fichier trop volumineux (1 Mo maximum)', 'var(--red)', 'fa-circle-xmark'); return; } var r = new FileReader(); r.onload = function () { document.getElementById('cpt-bulk-text').value = String(r.result).replace(/^﻿/, ''); }; r.readAsText(f, 'utf-8'); }
function cptBulkParse(text) {
  var lines = String(text).split(/\r?\n/).filter(function (l) { return l.trim(); }); if (lines.length < 2) return { rows: [], errors: ['Le fichier doit contenir une ligne d’en-têtes et au moins un élève.'] };
  var d = lines[0].split(';').length >= lines[0].split(',').length ? ';' : ',';
  var head = lines[0].split(d).map(function (h) { return h.trim().toLowerCase().replace(/é/g, 'e').replace(/è/g, 'e').replace(/-/g, ''); }), rows = [], errors = [];
  var ix = function (n) { return head.indexOf(n); };
  ['prenom', 'nom', 'email', 'classe'].forEach(function (n) { if (ix(n) < 0) errors.push('Colonne obligatoire manquante : « ' + n + ' ».'); });
  if (errors.length) return { rows: [], errors: errors };
  for (var i = 1; i < lines.length; i++) {
    var c = lines[i].split(d).map(function (x) { return x.trim().replace(/^"|"$/g, ''); });
    var g = function (n) { return ix(n) >= 0 ? (c[ix(n)] || '') : ''; };
    if (!g('prenom') || !g('nom') || !g('classe') || !Accounts.EMAIL.test(g('email'))) { errors.push('Ligne ' + (i + 1) + ' : prénom, nom, classe et une adresse e-mail valide sont obligatoires.'); continue; }
    var niveau = g('niveau') || (/seconde|premi|termin|lyc/i.test(g('classe')) ? 'Lycée' : 'Collège');
    rows.push({ email: g('email'), profil: { prenom: g('prenom'), nom: g('nom'), classe: g('classe'), serie: g('serie'), matricule: g('matricule'), niveau: niveau, anneeScolaire: '2026-2027', niveauScolaire: window.Exo ? Exo.niveauScolaire(g('classe'), niveau) || '' : '' } });
  }
  return { rows: rows, errors: errors };
}
async function cptBulkRun() {
  var err = document.getElementById('cpt-bulk-err'), prog = document.getElementById('cpt-bulk-prog'), btn = document.getElementById('cpt-bulk-go');
  err.style.display = 'none';
  var r = cptBulkParse(document.getElementById('cpt-bulk-text').value), reset = document.getElementById('cpt-bulk-reset').checked;
  if (r.errors.length || !r.rows.length) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + escHtml(r.errors.join(' ') || 'Aucun élève à créer.'); return; }
  if (!confirm('Créer ' + r.rows.length + ' compte(s) élève ?')) return;
  btn.disabled = true; var ok = [], ko = [];
  for (var i = 0; i < r.rows.length; i++) {
    prog.textContent = 'Création ' + (i + 1) + ' / ' + r.rows.length + '…';
    try { var x = await Accounts.create({ type: 'ELEVE', email: r.rows[i].email, sendReset: reset, profil: r.rows[i].profil }); ok.push({ nom: x.nom, email: x.email, password: x.password }); }
    catch (ex) { ko.push('Ligne ' + (i + 2) + ' (' + r.rows[i].profil.prenom + ' ' + r.rows[i].profil.nom + ') : ' + await UAuth.explainAsync(ex, 'création en lot')); }
  }
  btn.disabled = false; prog.textContent = '';
  CPT.result = { titre: ok.length + ' compte(s) créé(s)' + (ko.length ? ' — ' + ko.length + ' en échec : ' + ko.join(' ; ') : ''), lignes: ok };
  await cptLoad('eleves-manage');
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
function cptEdtAdd() { cptEdtSync(); if (CPT.edt.length >= 60) return toast2('60 créneaux au plus', 'var(--red)', 'fa-circle-xmark'); CPT.edt.push({ jour: 'Lundi', debut: '08:00', fin: '10:00', matiere: '', classe: '', salle: '' }); document.getElementById('c-edt-box').innerHTML = cptEdtRows(); }
function cptEdtDel(i) { cptEdtSync(); CPT.edt.splice(i, 1); document.getElementById('c-edt-box').innerHTML = cptEdtRows(); }
