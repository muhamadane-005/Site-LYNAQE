/* ═══════════════════════════════════════════════════════════════════════
   ADMIN — Contenus de la page Militaire
   Chants · Traditions et valeurs · Cérémonies et événements · Galerie militaire.
   S'insère dans l'espace Administration existant (aiguillage buildPanel/openPanel de panels.js) : aucun second espace.
   Données : Firestore (militaire-chants, -valeurs, -evenements, -photos). Brouillon / publié : champ `publie`.
   Droits : Super Administrateur et Administration. Le contrôle RÉEL est celui de firestore.rules (écriture refusée aux autres,
   champs validés côté serveur) ; la vérification faite ici ne sert qu'à l'ergonomie.
   Fichiers : Firebase Storage n'est pas activé → pas de téléversement ; les médias sont référencés par chemin du site (assets/…)
   ou par lien https. Les paroles, elles, se saisissent ou s'importent depuis un fichier texte (.txt), lu dans le navigateur.
═══════════════════════════════════════════════════════════════════════ */

var MAD = { data: {}, status: {}, edit: {}, busy: false, token: 0 };
var MAD_RUBRIQUES = [['valeur', 'Valeur'], ['tradition', 'Tradition'], ['principe', 'Principe']];

var MAD_CFG = {
  'mil-chants-admin': {
    col: 'militaire-chants', key: 'chants', title: 'Chants militaires', one: 'chant', nouv: 'Nouveau chant', aucun: 'Aucun chant', modif: 'Modifier ce chant', ico: 'fa-music',
    sub: 'Paroles, enregistrement et document associé. Seuls les chants publiés apparaissent sur la page Militaire.',
    fields: [
      { n: 'titre', l: 'Titre', t: 'text', req: 1, max: 150, ph: 'Ex : Chant du lycée' },
      { n: 'categorie', l: 'Catégorie', t: 'text', max: 80, ph: 'Ex : Hymne, Marche, Chant de promotion…', list: 'categorie' },
      { n: 'description', l: 'Description', t: 'textarea', max: 600, rows: 3, ph: 'Contexte, origine ou occasion du chant (facultatif)' },
      { n: 'paroles', l: 'Paroles', t: 'textarea', req: 1, max: 30000, rows: 12, ph: 'Saisissez les paroles. Une ligne vide sépare deux couplets.', lyrics: 1 },
      { n: 'audioUrl', l: 'Enregistrement audio (lien)', t: 'url', max: 600, ph: 'https://…  ou  assets/audio/chant.mp3',
        help: "Lien vers un fichier audio déjà hébergé. Le téléversement direct n'est pas disponible : le stockage de fichiers (Firebase Storage) n'est pas activé." },
      { n: 'docUrl', l: 'Document associé (lien)', t: 'url', max: 600, ph: 'https://…  ou  assets/docs/chant.pdf', help: 'Partition, texte imprimable… (facultatif).' },
      { n: 'ordre', l: "Ordre d'affichage", t: 'number', def: 'auto' }
    ],
    cols: ['titre', 'categorie', 'audio']
  },
  'mil-valeurs-admin': {
    col: 'militaire-valeurs', key: 'valeurs', title: 'Traditions et valeurs', one: 'article', nouv: 'Nouvel article', aucun: 'Aucun article', modif: 'Modifier cet article', ico: 'fa-scale-balanced',
    sub: "Textes institutionnels rédigés par l'administration. Rien n'est affiché tant que vous n'avez rien publié.",
    fields: [
      { n: 'titre', l: 'Titre', t: 'text', req: 1, max: 150, ph: 'Ex : La discipline' },
      { n: 'rubrique', l: 'Rubrique', t: 'select', req: 1, opts: MAD_RUBRIQUES },
      { n: 'contenu', l: 'Texte', t: 'textarea', req: 1, max: 20000, rows: 10, ph: 'Rédigez le texte. Une ligne vide sépare deux paragraphes.' },
      { n: 'citation', l: 'Citation (facultatif)', t: 'textarea', max: 600, rows: 2, ph: 'Une phrase mise en exergue' },
      { n: 'citationAuteur', l: 'Auteur de la citation', t: 'text', max: 150 },
      { n: 'image', l: 'Illustration (lien)', t: 'url', max: 600, ph: 'assets/img/…  ou  https://…', help: "Facultatif. Chemin d'une image du site ou lien https (pas de téléversement : Storage non activé)." },
      { n: 'ordre', l: "Ordre d'affichage", t: 'number', def: 'auto' }
    ],
    cols: ['titre', 'rubrique']
  },
  'mil-events-admin': {
    col: 'militaire-evenements', key: 'evenements', title: 'Cérémonies et événements', one: 'événement', nouv: 'Nouvel événement', aucun: 'Aucun événement', modif: 'Modifier cet événement', ico: 'fa-flag',
    sub: 'Un événement est « à venir » ou « passé » automatiquement, selon sa date.',
    fields: [
      { n: 'titre', l: 'Titre', t: 'text', req: 1, max: 150, ph: 'Ex : Levée des couleurs de rentrée' },
      { n: 'dateIso', l: 'Date', t: 'date', req: 1 },
      { n: 'heure', l: 'Heure (facultatif)', t: 'time' },
      { n: 'lieu', l: 'Lieu', t: 'text', max: 200, ph: 'Ex : Cour d\'honneur du lycée' },
      { n: 'description', l: 'Description', t: 'textarea', max: 5000, rows: 5 },
      { n: 'affiche', l: 'Affiche ou photo (lien)', t: 'url', max: 600, ph: 'assets/img/…  ou  https://…', help: "Facultatif. Chemin d'une image du site ou lien https (pas de téléversement : Storage non activé)." }
    ],
    cols: ['titre', 'dateIso', 'lieu']
  },
  'mil-photos-admin': {
    col: 'militaire-photos', key: 'photos', title: 'Galerie militaire', one: 'photo', nouv: 'Nouvelle photo', aucun: 'Aucune photo', modif: 'Modifier cette photo', ico: 'fa-images',
    sub: "Photos des cérémonies et activités. Les albums se créent en saisissant un nom d'album commun à plusieurs photos.",
    fields: [
      { n: 'url', l: 'Image (lien)', t: 'url', req: 1, max: 600, ph: 'assets/img/…  ou  https://…', help: "Chemin d'une image du site ou lien https. Le téléversement direct n'est pas disponible : Firebase Storage n'est pas activé." },
      { n: 'legende', l: 'Légende', t: 'text', max: 300, ph: 'Ex : Défilé du 4 avril 2026' },
      { n: 'album', l: 'Album', t: 'text', max: 100, ph: 'Ex : Défilé du 4 avril', list: 'album' },
      { n: 'contexte', l: 'Date ou contexte (facultatif)', t: 'text', max: 100, ph: 'Ex : Kaffrine, avril 2026' },
      { n: 'ordre', l: "Ordre d'affichage", t: 'number', def: 'auto' }
    ],
    cols: ['vignette', 'legende', 'album']
  }
};

/* ── Droits (ergonomie : la sécurité réelle est dans firestore.rules) ── */
function madAllowed() { return !!(window.ADM_SESSION && ['superadmin', 'administration'].indexOf(ADM_SESSION.role) !== -1); }
function madOk(url) { return url === '' || /^https:\/\/[^\s<>"]+$/.test(url) || /^assets\/[^<>"]+$/.test(url); }
function madTs() { return firebase.firestore.FieldValue.serverTimestamp(); }
function madList(id) { return (MAD.data[id] || []).slice(); }
function madDoc(id, docId) { return madList(id).filter(function(d) { return d._id === docId; })[0] || null; }

/* ── Aiguillage (appelé par panels.js) ── */
function buildMilPanel(id) {
  var cfg = MAD_CFG[id]; if (!cfg) return null;
  if (!madAllowed()) return '<div class="p-title">' + cfg.title + '</div><div class="p-alert pa-info"><i class="fas fa-lock"></i> Cette rubrique est réservée au Super Administrateur et à l\'Administration.</div>';
  return '<div class="p-title">' + cfg.title + '</div><div class="p-sub">' + cfg.sub + '</div>' +
    '<div id="mad-list">' + madListHtml(id) + '</div><div id="mad-form">' + madFormHtml(id) + '</div>';
}
function afterOpenMilPanel(id) {
  var cfg = MAD_CFG[id]; if (!cfg || !madAllowed()) return;
  MAD.edit[id] = null; MAD.status[id] = 'loading';
  var tok = ++MAD.token;
  madRender(id);
  /* Le gestionnaire lit TOUS les documents (brouillons compris) : autorisé par les règles pour superadmin/administration seulement. */
  db.collection(cfg.col).get().then(function(snap) {
    if (tok !== MAD.token) return;   // l'utilisateur a changé de panneau : réponse tardive ignorée
    MAD.data[id] = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); });
    MAD.status[id] = 'ok';
  }).catch(function(e) {
    if (tok !== MAD.token) return;
    console.error('Admin militaire — lecture de ' + cfg.col + ' :', e);
    MAD.status[id] = 'error'; MAD.errMsg = e && e.code === 'permission-denied' ? "Accès refusé par les règles de sécurité (ou règles non déployées)." : (e && e.message) || 'Erreur inconnue';
  }).then(function() { if (currentPanelId === id && tok === MAD.token) madRender(id); });
}
function madRender(id) {
  var l = document.getElementById('mad-list'), f = document.getElementById('mad-form');
  if (l) l.innerHTML = madListHtml(id);
  if (f) f.innerHTML = madFormHtml(id);
}
function madRenderList(id) { var l = document.getElementById('mad-list'); if (l) l.innerHTML = madListHtml(id); }

/* ── Liste ── */
function madSorted(id) {
  var cfg = MAD_CFG[id], l = madList(id);
  if (cfg.key === 'evenements') return l.sort(function(a, b) { return String(b.dateIso).localeCompare(String(a.dateIso)); });
  return l.sort(function(a, b) { return (a.ordre == null ? 1e9 : a.ordre) - (b.ordre == null ? 1e9 : b.ordre) || String(a.titre || a.legende || '').localeCompare(String(b.titre || b.legende || ''), 'fr'); });
}
function madCell(id, c, d) {
  if (c === 'audio') return d.audioUrl ? '<span class="bdg bdg-b"><i class="fas fa-headphones"></i> Oui</span>' : '—';
  if (c === 'rubrique') { var r = MAD_RUBRIQUES.filter(function(x) { return x[0] === d.rubrique; })[0]; return escHtml(r ? r[1] : d.rubrique || '—'); }
  if (c === 'vignette') return /^(https:\/\/|assets\/)/.test(d.url || '') ? '<img class="mad-thumb" src="' + escHtml(d.url) + '" alt="" loading="lazy">' : '—';
  if (c === 'dateIso') { var p = String(d.dateIso || '').split('-'); return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] + (d.heure ? ' · ' + escHtml(d.heure) : '') : '—'; }
  return escHtml(d[c] || '—');
}
function madListHtml(id) {
  var cfg = MAD_CFG[id], st = MAD.status[id];
  var head = { titre: 'Titre', categorie: 'Catégorie', audio: 'Audio', rubrique: 'Rubrique', dateIso: 'Date', lieu: 'Lieu', vignette: 'Image', legende: 'Légende', album: 'Album' };
  if (st === 'loading' || !st) return '<div class="p-alert pa-info"><span class="mad-spin"></span> Chargement des ' + cfg.one + 's…</div>';
  if (st === 'error') return '<div class="p-alert pa-info" style="border-color:rgba(239,68,68,.4)"><i class="fas fa-triangle-exclamation"></i> Impossible de charger les contenus : ' + escHtml(MAD.errMsg || '') +
    '<div class="btn-row"><button class="btn-s" onclick="afterOpenMilPanel(\'' + id + '\')"><i class="fas fa-rotate-right"></i> Réessayer</button></div></div>';
  var l = madSorted(id), pub = l.filter(function(d) { return d.publie; }).length;
  var html = '<div class="mad-form-h"><div class="p-sec" style="margin:0">' + l.length + ' ' + cfg.one + (l.length > 1 ? 's' : '') + ' — ' + pub + ' publié' + (pub > 1 ? 's' : '') + ', ' + (l.length - pub) + ' brouillon' + (l.length - pub > 1 ? 's' : '') + '</div>' +
    '<button class="btn-p btn-kaki" onclick="madNew(\'' + id + '\')"><i class="fas fa-plus-circle"></i> ' + cfg.nouv + '</button></div>';
  if (cfg.key === 'photos' && l.length) html += madAlbumsHtml(id, l);
  if (!l.length) return html + '<div class="p-alert pa-info" style="margin-top:12px"><i class="fas fa-circle-info"></i> ' + cfg.aucun + ' pour le moment. Utilisez « ' + cfg.nouv + ' » pour commencer.</div>';
  return html + '<div class="p-tbl-wrap" style="margin-top:12px"><table class="p-tbl"><thead><tr>' + cfg.cols.map(function(c) { return '<th>' + head[c] + '</th>'; }).join('') + '<th>Statut</th><th></th></tr></thead><tbody>' +
    l.map(function(d) {
      return '<tr>' + cfg.cols.map(function(c, i) { return '<td>' + (i === 0 && c !== 'vignette' ? '<strong>' + madCell(id, c, d) + '</strong>' : madCell(id, c, d)) + '</td>'; }).join('') +
        '<td><span class="mad-badge ' + (d.publie ? 'pub' : 'brouillon') + '">' + (d.publie ? 'Publié' : 'Brouillon') + '</span></td>' +
        '<td><div class="mad-acts">' +
          '<button class="btn-s" onclick="madEdit(\'' + id + '\',\'' + d._id + '\')" title="Modifier"><i class="fas fa-pen"></i> Modifier</button>' +
          '<button class="btn-s" onclick="madTogglePub(\'' + id + '\',\'' + d._id + '\')">' + (d.publie ? '<i class="fas fa-eye-slash"></i> Dépublier' : '<i class="fas fa-eye"></i> Publier') + '</button>' +
          '<button class="btn-d" onclick="madDelete(\'' + id + '\',\'' + d._id + '\')" title="Supprimer" aria-label="Supprimer"><i class="fas fa-trash"></i></button>' +
        '</div></td></tr>';
    }).join('') + '</tbody></table></div>';
}
function madAlbumsHtml(id, l) {
  var by = {}; l.forEach(function(p) { var a = p.album || ''; if (a) (by[a] = by[a] || []).push(p); });
  var names = Object.keys(by).sort(); if (!names.length) return '';
  return '<div class="p-sec">Albums</div><div class="mad-alb">' + names.map(function(a, i) {
    var pub = by[a].filter(function(p) { return p.publie; }).length;
    return '<div class="p-stat" style="text-align:left;padding:12px 14px;min-width:220px"><div style="font-weight:700;color:var(--gray-100)">' + escHtml(a) + '</div>' +
      '<div class="p-stat-l">' + by[a].length + ' photo' + (by[a].length > 1 ? 's' : '') + ' — ' + pub + ' publiée' + (pub > 1 ? 's' : '') + '</div>' +
      '<div class="mad-acts" style="justify-content:flex-start;margin-top:8px">' +
        '<button class="btn-s" onclick="madAlbum(\'pub\',' + i + ')">Publier tout</button><button class="btn-s" onclick="madAlbum(\'unpub\',' + i + ')">Dépublier tout</button>' +
        '<button class="btn-d" onclick="madAlbum(\'del\',' + i + ')" aria-label="Supprimer l\'album ' + escHtml(a) + '"><i class="fas fa-trash"></i></button></div></div>';
  }).join('') + '</div>';
}
function madAlbumNames() {
  var by = {}; madList('mil-photos-admin').forEach(function(p) { if (p.album) by[p.album] = 1; });
  return Object.keys(by).sort();
}

/* ── Formulaire ── */
function madFormHtml(id) {
  var cfg = MAD_CFG[id], ed = MAD.edit[id];
  if (ed === null || ed === undefined) return '';
  var d = ed === 'new' ? {} : (madDoc(id, ed) || {});
  var isNew = ed === 'new';
  var auto = madList(id).reduce(function(m, x) { return Math.max(m, x.ordre || 0); }, 0) + 1;
  var lists = '';
  var fields = cfg.fields.map(function(f) {
    var v = d[f.n] != null ? d[f.n] : (f.def === 'auto' ? auto : '');
    var fid = 'mad-f-' + f.n, attrs = (f.max ? ' maxlength="' + f.max + '"' : '') + (f.ph ? ' placeholder="' + escHtml(f.ph) + '"' : '');
    var input;
    if (f.t === 'textarea') input = '<textarea id="' + fid + '" rows="' + (f.rows || 4) + '" style="height:auto"' + attrs + '>' + escHtml(v) + '</textarea>';
    else if (f.t === 'select') input = '<select id="' + fid + '">' + f.opts.map(function(o) { return '<option value="' + o[0] + '"' + (o[0] === (v || f.opts[0][0]) ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select>';
    else if (f.t === 'number') input = '<input id="' + fid + '" type="number" min="0" max="100000" value="' + escHtml(v) + '">';
    else if (f.t === 'date' || f.t === 'time') input = '<input id="' + fid + '" type="' + f.t + '" value="' + escHtml(v) + '">';
    else {
      var lst = f.list ? ' list="mad-dl-' + f.n + '"' : '';
      input = '<input id="' + fid + '" type="' + (f.t === 'url' ? 'text' : 'text') + '"' + lst + ' value="' + escHtml(v) + '"' + attrs + ' autocomplete="off">';
      if (f.list) {
        var vals = f.list === 'album' ? madAlbumNames() : madList(id).map(function(x) { return x.categorie; }).filter(function(x, i, a) { return x && a.indexOf(x) === i; });
        lists += '<datalist id="mad-dl-' + f.n + '">' + vals.map(function(x) { return '<option value="' + escHtml(x) + '">'; }).join('') + '</datalist>';
      }
    }
    var extra = f.lyrics ? '<div class="btn-row" style="margin-top:6px"><label class="btn-s" style="cursor:pointer;margin:0"><i class="fas fa-file-import"></i> Importer un fichier texte (.txt)' +
      '<input type="file" accept=".txt,text/plain" style="display:none" onchange="madImportLyrics(this)"></label></div><div class="mad-help">Seuls les fichiers texte (.txt, 200 Ko max.) sont lus. Pour un document Word ou PDF, copiez-collez le texte ou ajoutez-le comme « Document associé ».</div>' : '';
    return '<div class="pf-fg"><label for="' + fid + '">' + f.l + (f.req ? ' <span style="color:var(--red)">*</span>' : '') + '</label>' + input + extra + (f.help ? '<div class="mad-help">' + f.help + '</div>' : '') + '</div>';
  });
  /* mise en page : date/heure et lieu sur une même ligne pour les événements */
  var body = fields.join('');
  if (cfg.key === 'evenements') body = fields[0] + '<div class="pf-row">' + fields[1] + fields[2] + '</div>' + fields.slice(3).join('');
  return '<div class="p-sec">' + (isNew ? cfg.nouv : cfg.modif) + '</div><div class="p-form">' + lists + body +
    '<div class="pf-fg"><div class="mad-pub-row"><input type="checkbox" id="mad-f-publie"' + (d.publie ? ' checked' : '') + '><label for="mad-f-publie"><strong>Publier</strong> — visible par tous les visiteurs. Décoché : enregistré comme brouillon, invisible du public.</label></div></div>' +
    '<div class="btn-row"><button class="btn-p btn-kaki" id="mad-save" onclick="madSave(\'' + id + '\')"><i class="fas fa-floppy-disk"></i> Enregistrer</button>' +
    '<button class="btn-s" onclick="madPreview(\'' + id + '\')"><i class="fas fa-eye"></i> Aperçu</button>' +
    '<button class="btn-s" onclick="madCancel(\'' + id + '\')">Annuler</button></div></div>';
}

/* ── Actions ── */
function madNew(id) { MAD.edit[id] = 'new'; madRenderForm(id, true); }
function madEdit(id, docId) { MAD.edit[id] = docId; madRenderForm(id, true); }
function madCancel(id) { MAD.edit[id] = null; madRenderForm(id, false); }
function madRenderForm(id, focus) {
  var f = document.getElementById('mad-form'); if (!f) return;
  f.innerHTML = madFormHtml(id);
  if (focus) { f.scrollIntoView({ behavior: 'smooth', block: 'start' }); var first = f.querySelector('input,textarea,select'); if (first) setTimeout(function() { first.focus({ preventScroll: true }); }, 250); }
}

/** Lit et valide le formulaire (mêmes contraintes que les règles Firestore). Retourne { data } ou { error }. */
function madCollect(id) {
  var cfg = MAD_CFG[id], data = {};
  for (var i = 0; i < cfg.fields.length; i++) {
    var f = cfg.fields[i], el = document.getElementById('mad-f-' + f.n), v = el ? el.value : '';
    if (f.t === 'textarea') v = v.replace(/\r\n/g, '\n').replace(/^\s+|\s+$/g, ''); else v = v.trim();
    if (f.req && !v) return { error: '« ' + f.l + ' » est obligatoire.', field: f.n };
    if (f.max && v.length > f.max) return { error: '« ' + f.l + ' » dépasse ' + f.max + ' caractères.', field: f.n };
    if (f.t === 'url' && !madOk(v)) return { error: '« ' + f.l + ' » : saisissez un lien https://… ou un chemin du site commençant par assets/ (sans espace pour un lien https).', field: f.n };
    if (f.t === 'date' && v && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return { error: '« ' + f.l + ' » : date invalide.', field: f.n };
    if (f.t === 'time' && v && !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) return { error: '« ' + f.l + ' » : heure invalide.', field: f.n };
    if (f.t === 'number') { if (v === '') continue; var n = parseInt(v, 10); if (isNaN(n) || n < 0 || n > 100000) return { error: '« ' + f.l + ' » doit être un nombre entre 0 et 100 000.', field: f.n }; data[f.n] = n; continue; }
    data[f.n] = v;
  }
  data.publie = !!(document.getElementById('mad-f-publie') || {}).checked;
  return { data: data };
}

async function madSave(id) {
  if (MAD.busy) return;
  if (!madAllowed()) { toast2('❌ Action réservée au Super Administrateur et à l\'Administration', 'var(--red)'); return; }
  var cfg = MAD_CFG[id], r = madCollect(id);
  if (r.error) { toast2('❌ ' + r.error, 'var(--red)'); var bad = document.getElementById('mad-f-' + r.field); if (bad) bad.focus(); return; }
  var ed = MAD.edit[id], btn = document.getElementById('mad-save');
  MAD.busy = true; if (btn) { btn.disabled = true; btn.innerHTML = '<span class="mad-spin"></span> Enregistrement…'; }
  try {
    var data = r.data, ref;
    if (ed === 'new') {
      data.createdAt = madTs(); data.updatedAt = madTs();
      ref = await db.collection(cfg.col).add(data);
    } else {
      data.updatedAt = madTs();
      await db.collection(cfg.col).doc(ed).update(data);
    }
    toast2(data.publie ? '✅ Enregistré et publié' : '✅ Enregistré en brouillon');
    MAD.edit[id] = null;
    DB.milContent.status[cfg.key] = 'idle';   // la page publique rechargera ce contenu à sa prochaine ouverture
    await madReload(id);
    madRender(id);
  } catch (e) {
    console.error(e);
    toast2('❌ ' + (e && e.code === 'permission-denied' ? 'Refusé par les règles de sécurité (droits ou données invalides)' : (e.message || 'Erreur')), 'var(--red)');
    if (btn) { btn.disabled = false; btn.innerHTML = '<i class="fas fa-floppy-disk"></i> Enregistrer'; }
  } finally { MAD.busy = false; }
}
async function madReload(id) {
  var snap = await db.collection(MAD_CFG[id].col).get();
  MAD.data[id] = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); }); MAD.status[id] = 'ok';
}

async function madTogglePub(id, docId) {
  if (MAD.busy) return;
  var d = madDoc(id, docId); if (!d) return;
  var cfg = MAD_CFG[id], next = !d.publie;
  MAD.busy = true;
  try {
    await db.collection(cfg.col).doc(docId).update({ publie: next, updatedAt: madTs() });
    d.publie = next; DB.milContent.status[cfg.key] = 'idle';
    toast2(next ? '✅ Publié' : '✅ Dépublié (repassé en brouillon)');
    madRenderList(id);
  } catch (e) { toast2('❌ ' + (e && e.code === 'permission-denied' ? 'Refusé par les règles de sécurité' : e.message), 'var(--red)'); }
  finally { MAD.busy = false; }
}

async function madDelete(id, docId) {
  if (MAD.busy) return;
  var d = madDoc(id, docId); if (!d) return;
  var cfg = MAD_CFG[id], name = d.titre || d.legende || 'cet élément';
  if (!confirmDel('Supprimer définitivement « ' + name + ' » ? Cette action est irréversible.' + (d.publie ? '\n\nIl est actuellement publié : il disparaîtra de la page Militaire.' : ''))) return;
  MAD.busy = true;
  try {
    await db.collection(cfg.col).doc(docId).delete();
    MAD.data[id] = madList(id).filter(function(x) { return x._id !== docId; });
    if (MAD.edit[id] === docId) { MAD.edit[id] = null; madRenderForm(id, false); }
    DB.milContent.status[cfg.key] = 'idle';
    toast2('🗑️ Supprimé'); madRenderList(id);
  } catch (e) { toast2('❌ ' + (e && e.code === 'permission-denied' ? 'Refusé par les règles de sécurité' : e.message), 'var(--red)'); }
  finally { MAD.busy = false; }
}

/* Actions sur un album entier (lot Firestore, 450 documents au plus par lot) */
async function madAlbum(action, idx) {
  if (MAD.busy) return;
  var id = 'mil-photos-admin', name = madAlbumNames()[idx]; if (!name) return;
  var items = madList(id).filter(function(p) { return p.album === name; });
  if (action === 'del' && !confirmDel('Supprimer l\'album « ' + name + ' » et ses ' + items.length + ' photo(s) ? Cette action est irréversible.')) return;
  MAD.busy = true;
  try {
    for (var i = 0; i < items.length; i += 450) {
      var batch = db.batch();
      items.slice(i, i + 450).forEach(function(p) {
        var ref = db.collection('militaire-photos').doc(p._id);
        if (action === 'del') batch.delete(ref); else batch.update(ref, { publie: action === 'pub', updatedAt: madTs() });
      });
      await batch.commit();
    }
    DB.milContent.status.photos = 'idle';
    await madReload(id); madRender(id);
    toast2(action === 'del' ? '🗑️ Album supprimé' : action === 'pub' ? '✅ Album publié' : '✅ Album dépublié');
  } catch (e) { toast2('❌ ' + (e && e.code === 'permission-denied' ? 'Refusé par les règles de sécurité' : e.message), 'var(--red)'); }
  finally { MAD.busy = false; }
}

/* Importation des paroles depuis un fichier texte : lecture locale (FileReader), rien n'est envoyé ailleurs. */
function madImportLyrics(input) {
  var file = input.files && input.files[0]; input.value = '';
  if (!file) return;
  if (!/\.txt$/i.test(file.name) && file.type !== 'text/plain') { toast2('❌ Format non pris en charge : choisissez un fichier .txt', 'var(--red)'); return; }
  if (file.size > 200 * 1024) { toast2('❌ Fichier trop volumineux (200 Ko maximum)', 'var(--red)'); return; }
  var ta = document.getElementById('mad-f-paroles'); if (!ta) return;
  if (ta.value.trim() && !window.confirm('Remplacer les paroles déjà saisies par le contenu du fichier « ' + file.name + ' » ?')) return;
  var rd = new FileReader();
  rd.onload = function() {
    var txt = String(rd.result || '').replace(/^﻿/, '').replace(/\r\n/g, '\n');
    if (txt.indexOf('�') !== -1) { toast2('⚠️ Certains caractères n\'ont pas pu être lus : enregistrez le fichier en UTF-8', 'var(--red)'); }
    if (txt.length > 30000) { toast2('❌ Les paroles dépassent 30 000 caractères', 'var(--red)'); return; }
    ta.value = txt; toast2('✅ Paroles importées (' + txt.length + ' caractères) — vérifiez avant d\'enregistrer');
  };
  rd.onerror = function() { toast2('❌ Lecture du fichier impossible', 'var(--red)'); };
  rd.readAsText(file, 'UTF-8');
}

/* Aperçu : rend le contenu avec les mêmes fonctions que la page publique, sans rien enregistrer */
function madPreview(id) {
  var r = madCollect(id);
  if (r.error) { toast2('❌ ' + r.error, 'var(--red)'); return; }
  var d = r.data, cfg = MAD_CFG[id], html;
  if (cfg.key === 'chants') html = milChantFiche(d, true);
  else if (cfg.key === 'valeurs') html = milValeurHtml(d);
  else if (cfg.key === 'evenements') html = milEventHtml(d, d.dateIso < milTodayIso());
  else html = '<figure class="md-ph" style="margin:0"><img src="' + escHtml(milSafeUrl(d.url)) + '" alt="" style="width:100%;display:block">' + ((d.legende || d.contexte) ? '<figcaption style="opacity:1;transform:none">' + escHtml(d.legende || '') + (d.contexte ? '<small>' + escHtml(d.contexte) + '</small>' : '') + '</figcaption>' : '') + '</figure>';
  milOpenModal('<div class="md-dlg" style="width:min(100%,820px)"><button type="button" class="md-x" data-md-close aria-label="Fermer"><i class="fas fa-xmark"></i></button>' +
    '<div class="md-tag gold" style="margin-bottom:14px"><i class="fas fa-eye"></i> Aperçu — ' + (d.publie ? 'sera publié à l\'enregistrement' : 'brouillon, invisible du public') + '</div>' + html + '</div>', { label: 'Aperçu' });
}
