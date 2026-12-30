/* ═══════════════════════════════════════════════════════════════════════════
   ADMINISTRATION — Gestion de la page Militaire (intégrée à l'espace Administration existant)
   Panneaux : Corps militaire (édition + présentation), Chants, Traditions et valeurs, Cérémonies et événements, Galerie militaire.
   Droits : Super Admin et rôle « administration » (mêmes rôles que les règles Firestore/Storage : isManager()).
   Brouillon / publication, aperçu avant publication, suppression avec confirmation, validation des champs, états de chargement.
   Fichiers (images, audio, documents) : Firebase Storage quand il est activé sur le projet ; sinon une adresse (URL ou chemin du site) suffit.
═══════════════════════════════════════════════════════════════════════════ */

var MILA_CFG = {
  'mil-chants':  { kind: 'chants',     coll: 'militaire-chants',     title: 'Chants militaires',      ico: 'fa-music' },
  'mil-valeurs': { kind: 'valeurs',    coll: 'militaire-valeurs',    title: 'Traditions et valeurs',  ico: 'fa-landmark-flag' },
  'mil-events':  { kind: 'evenements', coll: 'militaire-evenements', title: 'Cérémonies et événements', ico: 'fa-flag' },
  'mil-photos':  { kind: 'photos',     coll: 'militaire-photos',     title: 'Galerie militaire',      ico: 'fa-images' }
};
var MILA = { data: {}, state: {}, editing: {}, busy: false, corpsEditing: null };
/* Groupes = niveaux de la chaîne de commandement affichée sur la page Militaire (les clés enregistrées dans Firestore sont inchangées).
   « supervision » : ancien groupe (Capitaine Sakho Lo, en réalité Surveillant des internats) : toujours reconnu et affiché au niveau 3 ; à passer en « Surveillant des internats » à l’occasion. */
var MILA_TIER = {
  'autorite-supreme': 'Niveau 1 — Colonel', 'responsable-forces': 'Niveau 2 — Adjoint du Colonel',
  'intendance': 'Niveau 3 — Intendant', 'surveillant-internats': 'Niveau 3 — Surveillant des internats',
  'brigade-1er-cycle': 'Niveau 4 — Commandant du 1er cycle', 'brigade-2nd-cycle': 'Niveau 4 — Commandant du 2e cycle',
  'chef-retraite': 'Niveau 5 — Chef de classe des garçons (militaire à la retraite)', 'chef-gendarme': 'Niveau 5 — Chef de classe des filles (gendarme en activité)',
  'supervision': 'Ancien groupe « Supervision » (affiché comme Surveillant des internats)'
};
var MILA_VTYPE = { valeur: 'Valeur', principe: 'Principe', tradition: 'Tradition' };

function milaAllowed() { return !!(window.ADM_SESSION && (ADM_SESSION.role === 'superadmin' || ADM_SESSION.role === 'administration')); }
function milaCfgOf(kind) { return MILA_CFG[Object.keys(MILA_CFG).filter(function(k) { return MILA_CFG[k].kind === kind; })[0]]; }
function milaPanelOf(kind) { return Object.keys(MILA_CFG).filter(function(k) { return MILA_CFG[k].kind === kind; })[0]; }
function milaEl(id) { return document.getElementById('mila-' + id); }
function milaVal(id) { var e = milaEl(id); return e ? e.value.trim() : ''; }
function milaRefresh(id) { if (currentPanelId === id) document.getElementById('adm-main').innerHTML = buildPanel(id); }
function milaErr(msg) { var e = document.getElementById('mila-err'); if (!e) return; e.textContent = msg || ''; e.classList.toggle('show', !!msg); if (msg) e.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
function milaBusy(on) { MILA.busy = on; document.querySelectorAll('.mila-save').forEach(function(b) { b.disabled = on; }); var s = document.getElementById('mila-saving'); if (s) s.style.display = on ? 'inline' : 'none'; }

/* ── Points d'entrée appelés par panels.js ── */
function buildMilPanel(id) {
  if (!MILA_CFG[id] && id !== 'militaire-corps-admin') return null;
  if (!milaAllowed()) return '<div class="p-title">Accès non autorisé</div><div class="p-alert pa-info"><i class="fas fa-lock"></i> Seuls le Super Admin et l’Administration gèrent la page Militaire.</div>';
  if (id === 'militaire-corps-admin') return milaCorpsPanel();
  var cfg = MILA_CFG[id], st = MILA.state[cfg.kind];
  if (st === 'error') return '<div class="p-title">' + cfg.title + '</div><div class="p-alert pa-info"><i class="fas fa-triangle-exclamation"></i> Chargement impossible. <button class="btn-s" onclick="milaReload(\'' + id + '\')">Réessayer</button></div>';
  if (st !== 'ok') return '<div class="p-title">' + cfg.title + '</div><div class="mila-loading"><span class="mp-spin" aria-hidden="true"></span> Chargement…</div>';
  return milaListAndForm(id);
}
function afterOpenMilPanel(id) {
  if (id === 'militaire-corps-admin') MILA.corpsEditing = null;
  if (!MILA_CFG[id] || !milaAllowed()) return;
  var kind = MILA_CFG[id].kind;
  MILA.editing[kind] = null;
  milaLoad(id, true);
}
function milaReload(id) { MILA.state[MILA_CFG[id].kind] = null; milaRefresh(id); milaLoad(id, true); }
async function milaLoad(id, force) {
  var cfg = MILA_CFG[id];
  if (!force && MILA.state[cfg.kind] === 'ok') return;
  MILA.state[cfg.kind] = 'loading';
  try {
    var snap = await db.collection(cfg.coll).get();   // gestionnaire : brouillons compris
    MILA.data[cfg.kind] = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); });
    MILA.state[cfg.kind] = 'ok';
  } catch (e) {
    console.error('Administration militaire — ' + cfg.kind, e); MILA.state[cfg.kind] = 'error';
  }
  milaRefresh(id);
}

/* ── Liste + formulaire ── */
function milaDateStr(ts) { var d = milToDate(ts); return d ? d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') : ''; }
function milaTimeStr(ts) { var d = milToDate(ts); return d ? String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0') : ''; }
function milaSorted(kind) {
  var l = (MILA.data[kind] || []).slice();
  if (kind === 'evenements') return l.sort(function(a, b) { return milToDate(b.dateDebut) - milToDate(a.dateDebut); });
  return l.sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0); });
}
function milaRowTitle(kind, x) {
  if (kind === 'photos') return escHtml(x.legende || 'Photo sans légende') + (x.album ? ' <small>· ' + escHtml(x.album) + '</small>' : '');
  return escHtml(x.titre || '—');
}
function milaRowInfo(kind, x) {
  if (kind === 'chants') return escHtml(x.categorie || '—') + (milUrl(x.audioUrl) ? ' · <i class="fas fa-headphones" title="Audio"></i>' : '');
  if (kind === 'valeurs') return escHtml(MILA_VTYPE[x.type] || x.type || '—');
  if (kind === 'evenements') { var d = milToDate(x.dateDebut); return d ? d.toLocaleDateString('fr-FR') + (x.avecHeure ? ' ' + milaTimeStr(x.dateDebut) : '') : '—'; }
  return x.dateInfo ? escHtml(x.dateInfo) : '—';
}
function milaListAndForm(id) {
  var cfg = MILA_CFG[id], kind = cfg.kind, list = milaSorted(kind), ed = MILA.editing[kind];
  var editing = ed ? list.filter(function(x) { return x._id === ed; })[0] : null;
  var rows = list.length
    ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>' + (kind === 'photos' ? 'Photo' : 'Titre') + '</th><th>Détail</th><th>Statut</th><th></th></tr></thead><tbody>' +
      list.map(function(x) {
        var safe = escHtml(x._id);
        return '<tr><td>' + (kind === 'photos' && milUrl(x.url) ? '<img class="mila-thumb" src="' + escHtml(milUrl(x.url)) + '" alt="" loading="lazy"> ' : '') + '<strong>' + milaRowTitle(kind, x) + '</strong></td><td>' + milaRowInfo(kind, x) + '</td>' +
          '<td><span class="mila-pill ' + (x.publie ? 'pub' : 'draft') + '">' + (x.publie ? 'Publié' : 'Brouillon') + '</span></td>' +
          '<td><div class="mila-act"><button class="btn-s" onclick="milaToggle(\'' + id + '\',\'' + safe + '\')">' + (x.publie ? 'Dépublier' : 'Publier') + '</button>' +
          '<button class="btn-s" onclick="milaEdit(\'' + id + '\',\'' + safe + '\')"><i class="fas fa-pen"></i> Modifier</button>' +
          '<button class="btn-d" onclick="milaDelete(\'' + id + '\',\'' + safe + '\')" aria-label="Supprimer"><i class="fas fa-trash"></i></button></div></td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun contenu pour le moment. Utilisez le formulaire ci-dessous pour créer le premier.</div>';
  var nPub = list.filter(function(x) { return x.publie; }).length;
  return '<div class="p-title">' + cfg.title + '</div><div class="p-sub">' + list.length + ' élément(s) — ' + nPub + ' publié(s), ' + (list.length - nPub) + ' brouillon(s). La page publique n’affiche que les éléments publiés.</div>' + rows +
    '<div class="p-sec">' + (editing ? 'Modifier' : 'Ajouter') + '</div>' +
    (editing ? '<div class="mila-edit-banner"><i class="fas fa-pen"></i> Modification en cours. <button class="btn-s" onclick="milaCancel(\'' + id + '\')">Annuler</button></div>' : '') +
    '<div class="p-form">' + milaForm(kind, editing || {}) + '<div class="mila-err" id="mila-err" role="alert"></div>' +
    '<div class="btn-row"><button class="btn-s" type="button" onclick="milaPreview(\'' + kind + '\')"><i class="fas fa-eye"></i> Aperçu</button>' +
    '<button class="btn-s mila-save" type="button" onclick="milaSave(\'' + kind + '\',false)"><i class="fas fa-file-pen"></i> Enregistrer en brouillon</button>' +
    '<button class="btn-p btn-kaki mila-save" type="button" onclick="milaSave(\'' + kind + '\',true)"><i class="fas fa-bullhorn"></i> Publier</button>' +
    '<span id="mila-saving" style="display:none;color:var(--gray-400);font-size:12px;align-self:center"><span class="mp-spin"></span> Enregistrement…</span></div></div>';
}
function milaFg(label, inner, hint, forId) { return '<div class="pf-fg"><label' + (forId ? ' for="mila-' + forId + '"' : '') + '>' + label + '</label>' + inner + (hint ? '<div class="mila-hint">' + hint + '</div>' : '') + '</div>'; }
function milaIn(id, v, ph, type, extra) { return '<input id="mila-' + id + '" type="' + (type || 'text') + '" value="' + escHtml(v == null ? '' : v) + '"' + (ph ? ' placeholder="' + escHtml(ph) + '"' : '') + (extra || '') + '>'; }
function milaFile(id, accept, multiple, label) {
  return '<div class="mila-file"><input id="mila-' + id + '" type="file" accept="' + accept + '"' + (multiple ? ' multiple' : '') + ' aria-label="' + label + '"></div>';
}
var MILA_STORAGE_HINT = 'Vous pouvez aussi coller une adresse (https://…) ou un chemin du site (assets/…) à la place d’un fichier.';
function milaForm(kind, x) {
  var dflOrdre = x.ordre != null ? x.ordre : (milaSorted(kind).reduce(function(m, y) { return Math.max(m, y.ordre || 0); }, 0) + 1);
  if (kind === 'chants') {
    return '<div class="pf-row">' + milaFg('Titre *', milaIn('titre', x.titre, 'Ex : Le chant de la Brigade', 'text', ' maxlength="150"'), '', 'titre') +
      milaFg('Catégorie', milaIn('categorie', x.categorie, 'Ex : Marche, Hymne, Cérémonie', 'text', ' maxlength="60"'), '', 'categorie') + '</div>' +
      milaFg('Description', '<textarea id="mila-description" maxlength="600" placeholder="Courte présentation (facultatif)">' + escHtml(x.description || '') + '</textarea>', '', 'description') +
      milaFg('Paroles', '<textarea id="mila-paroles" style="height:220px" maxlength="20000" placeholder="Saisissez les paroles : une ligne par vers, une ligne vide entre les couplets">' + escHtml(x.paroles || '') + '</textarea>' +
        milaFile('paroles-file', '.txt,text/plain', false, 'Importer les paroles depuis un fichier texte'),
        'Vous pouvez aussi importer un fichier texte (.txt, UTF-8) : son contenu remplace le champ ci-dessus. Les formats Word et PDF ne sont pas lus : copiez-collez le texte, ou joignez le document ci-dessous.', 'paroles') +
      milaFg('Enregistrement audio', milaIn('audioUrl', x.audioUrl, 'https://… ou assets/audio/…', 'text', ' maxlength="1000"') + milaFile('audio-file', 'audio/*', false, 'Téléverser un fichier audio') +
        (x.audioPath ? '<input id="mila-audioPath" type="hidden" value="' + escHtml(x.audioPath) + '">' : ''), 'Formats : MP3, M4A, WAV, OGG (20 Mo au plus). ' + MILA_STORAGE_HINT, 'audioUrl') +
      milaFg('Document associé (téléchargement)', milaIn('fichierUrl', x.fichierUrl, 'https://… (PDF, texte…)', 'text', ' maxlength="1000"') + milaIn('fichierNom', x.fichierNom, 'Nom affiché, ex : Partition.pdf', 'text', ' maxlength="200"') +
        milaFile('fichier-file', 'application/pdf,text/plain', false, 'Téléverser un document') + (x.fichierPath ? '<input id="mila-fichierPath" type="hidden" value="' + escHtml(x.fichierPath) + '">' : ''), 'PDF ou texte, 10 Mo au plus. ' + MILA_STORAGE_HINT, 'fichierUrl') +
      milaFg('Ordre d’affichage', milaIn('ordre', dflOrdre, '', 'number'), '', 'ordre');
  }
  if (kind === 'valeurs') {
    return '<div class="pf-row">' + milaFg('Titre *', milaIn('titre', x.titre, 'Ex : Le respect du drapeau', 'text', ' maxlength="150"'), '', 'titre') +
      milaFg('Type', '<select id="mila-type">' + Object.keys(MILA_VTYPE).map(function(k) { return '<option value="' + k + '"' + ((x.type || 'valeur') === k ? ' selected' : '') + '>' + MILA_VTYPE[k] + '</option>'; }).join('') + '</select>', '', 'type') + '</div>' +
      milaFg('Contenu', '<textarea id="mila-contenu" style="height:220px" maxlength="20000" placeholder="Texte de présentation. Séparez les paragraphes par une ligne vide.">' + escHtml(x.contenu || '') + '</textarea>', 'Seul le texte que vous saisissez est publié : rien n’est ajouté automatiquement.', 'contenu') +
      '<div class="pf-row">' + milaFg('Citation (facultatif)', milaIn('citation', x.citation, '', 'text', ' maxlength="500"'), '', 'citation') + milaFg('Auteur de la citation', milaIn('auteurCitation', x.auteurCitation, '', 'text', ' maxlength="150"'), '', 'auteurCitation') + '</div>' +
      milaFg('Illustration (facultatif)', milaIn('image', x.image, 'https://… ou assets/img/…', 'text', ' maxlength="1000"') + milaFile('image-file', 'image/*', false, 'Téléverser une image') + (x.imagePath ? '<input id="mila-imagePath" type="hidden" value="' + escHtml(x.imagePath) + '">' : ''), MILA_STORAGE_HINT, 'image') +
      milaFg('Ordre d’affichage', milaIn('ordre', dflOrdre, '', 'number'), '', 'ordre');
  }
  if (kind === 'evenements') {
    return milaFg('Titre *', milaIn('titre', x.titre, 'Ex : Levée des couleurs du 4 avril', 'text', ' maxlength="150"'), '', 'titre') +
      '<div class="pf-row">' + milaFg('Date *', milaIn('date', milaDateStr(x.dateDebut), '', 'date'), '', 'date') +
      milaFg('Heure (facultatif)', milaIn('heure', x.avecHeure ? milaTimeStr(x.dateDebut) : '', '', 'time'), 'Laissez vide si l’heure n’est pas connue.', 'heure') + '</div>' +
      milaFg('Lieu', milaIn('lieu', x.lieu, 'Ex : Place d’armes du lycée', 'text', ' maxlength="150"'), '', 'lieu') +
      milaFg('Description', '<textarea id="mila-description" style="height:130px" maxlength="3000">' + escHtml(x.description || '') + '</textarea>', '', 'description') +
      milaFg('Affiche ou photo (facultatif)', milaIn('affiche', x.affiche, 'https://… ou assets/img/…', 'text', ' maxlength="1000"') + milaFile('affiche-file', 'image/*', false, 'Téléverser une affiche') + (x.affichePath ? '<input id="mila-affichePath" type="hidden" value="' + escHtml(x.affichePath) + '">' : ''), MILA_STORAGE_HINT, 'affiche');
  }
  // photos
  var albums = []; (MILA.data.photos || []).forEach(function(p) { if (p.album && albums.indexOf(p.album) === -1) albums.push(p.album); });
  return milaFg('Photo *', milaIn('url', x.url, 'https://… ou assets/img/…', 'text', ' maxlength="1000"') +
      milaFile('url-file', 'image/*', !x._id, 'Téléverser des photos') + (x.storagePath ? '<input id="mila-storagePath" type="hidden" value="' + escHtml(x.storagePath) + '">' : ''),
      (x._id ? '' : 'Vous pouvez sélectionner plusieurs fichiers : chacun devient une photo (avec l’album et la légende ci-dessous). ') + 'Les images sont réduites automatiquement (1 600 px au plus). ' + MILA_STORAGE_HINT, 'url') +
    '<div class="pf-row">' + milaFg('Légende', milaIn('legende', x.legende, 'Ex : Défilé du 4 avril 2026', 'text', ' maxlength="300"'), '', 'legende') +
    milaFg('Album', milaIn('album', x.album, 'Ex : Cérémonies 2026', 'text', ' maxlength="80" list="mila-albums"') + '<datalist id="mila-albums">' + albums.map(function(a) { return '<option value="' + escHtml(a) + '">'; }).join('') + '</datalist>', 'Les photos d’un même nom d’album sont regroupées sur la page publique.', 'album') + '</div>' +
    '<div class="pf-row">' + milaFg('Date ou contexte', milaIn('dateInfo', x.dateInfo, 'Ex : 4 avril 2026', 'text', ' maxlength="80"'), '', 'dateInfo') + milaFg('Ordre d’affichage', milaIn('ordre', dflOrdre, '', 'number'), '', 'ordre') + '</div>';
}

/* ── Import des paroles depuis un fichier texte (lecture locale, aucun stockage nécessaire) ── */
document.addEventListener('change', function(e) {
  var t = e.target;
  if (!t || t.id !== 'mila-paroles-file' || !t.files || !t.files[0]) return;
  var f = t.files[0];
  if (f.size > 200 * 1024) { milaErr('Ce fichier est trop volumineux pour des paroles (200 Ko au plus).'); t.value = ''; return; }
  var r = new FileReader();
  r.onload = function() {
    var txt = String(r.result || '').replace(/\r\n?/g, '\n').trim();
    if (txt.length > 20000) { milaErr('Les paroles dépassent 20 000 caractères.'); return; }
    var ta = milaEl('paroles'); if (!ta) return;
    if (ta.value.trim() && !window.confirm('Remplacer les paroles déjà saisies par le contenu du fichier ?')) { t.value = ''; return; }
    ta.value = txt; milaErr(''); toast2('Paroles importées depuis « ' + f.name + ' »', null, 'fa-file-import');
  };
  r.onerror = function() { milaErr('Lecture du fichier impossible.'); };
  r.readAsText(f, 'utf-8');
});

/* ── Téléversement (Vercel Blob via LynBlob ; l'ancien code Firebase Storage reste en repli) ── */
function milaStorageMsg(e) {
  var c = (e && e.code) || '';
  if (/^blob\//.test(c) && e.message) return e.message;
  if (c === 'storage/unauthorized' || c === 'storage/unauthenticated') return 'Téléversement refusé : droits insuffisants pour ce compte.';
  if (c === 'storage/canceled') return 'Téléversement annulé.';
  return 'Le stockage de fichiers n’est pas disponible sur ce projet Firebase pour le moment (' + (c || (e && e.message) || 'erreur') + '). Collez à la place l’adresse (https://…) ou le chemin (assets/…) du fichier.';
}
function milaCompress(file) {
  return new Promise(function(resolve) {
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function() {
      var max = 1600, w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, max / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob(function(b) { resolve(b ? new File([b], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', .85);
    };
    img.onerror = function() { URL.revokeObjectURL(url); resolve(file); };
    img.src = url;
  });
}
async function milaUpload(file, rubrique, docId) {
  var f = file;
  if (/^image\//.test(file.type) && file.type !== 'image/gif') f = await milaCompress(file);
  var lim = /^image\//.test(f.type) ? 8 : /^audio\//.test(f.type) ? 20 : 10;
  if (f.size >= lim * 1024 * 1024) throw { code: 'mila/size', message: 'Fichier trop volumineux (' + lim + ' Mo au plus) : ' + file.name };
  var name = f.name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').slice(-80);
  var path = 'militaire/' + rubrique + '/' + docId + '/' + Date.now() + '-' + name;
  if (!LynBlob.legacy()) {   // Vercel Blob (magasin public) : le chemin FINAL renvoyé (suffixe aléatoire inclus) est celui à conserver
    try { var up = await LynBlob.upload(f, path); return { url: up.url, path: up.path, name: file.name }; }
    catch (e) { throw { code: e.code, message: e.message, storage: true }; }
  }
  try {   // ── Ancien code Firebase Storage (retour arrière : window.LYNAQE_STORAGE_BACKEND = 'firebase') ──
    if (storage.setMaxUploadRetryTime) storage.setMaxUploadRetryTime(15000);   // échec rapide si le stockage n'est pas activé
    var ref = storage.ref(path);
    await ref.put(f, { contentType: f.type || 'application/octet-stream' });
    return { url: await ref.getDownloadURL(), path: path, name: file.name };
  } catch (e) { if (e && e.code === 'mila/size') throw e; throw { code: e.code, message: milaStorageMsg(e), storage: true }; }
}
function milaDropFiles(paths) {
  paths = (paths || []).filter(Boolean);
  if (!LynBlob.legacy()) { if (paths.length) LynBlob.remove(paths); return; }   // Vercel Blob : suppression contrôlée côté serveur (échec silencieux, comme avant)
  paths.forEach(function(p) { storage.ref(p).delete().catch(function() { /* fichier déjà absent */ }); });
}

/* ── Lecture et validation du formulaire ── */
function milaFileOf(id) { var e = milaEl(id); return e && e.files && e.files[0] ? e.files[0] : null; }
async function milaCollect(kind, publier, docId, old) {
  var d = { publie: !!publier }, rub = kind, uploaded = [], drop = [];
  var num = function(id) { var n = parseInt(milaVal(id), 10); return isNaN(n) ? 0 : n; };
  async function withFile(fileId, urlId, pathId, nameId) {
    var f = milaFileOf(fileId); if (!f) return;
    var up = await milaUpload(f, rub, docId); uploaded.push(up.path);
    d[urlId] = up.url; if (pathId) { if (old && old[pathId]) drop.push(old[pathId]); d[pathId] = up.path; }
    if (nameId && !milaVal(nameId)) d[nameId] = up.name;
  }
  if (kind === 'chants') {
    d.titre = milaVal('titre'); d.categorie = milaVal('categorie'); d.description = milaVal('description'); d.paroles = milaVal('paroles');
    d.audioUrl = milaVal('audioUrl'); d.fichierUrl = milaVal('fichierUrl'); d.fichierNom = milaVal('fichierNom'); d.ordre = num('ordre');
    d.audioPath = milaVal('audioPath'); d.fichierPath = milaVal('fichierPath');
    if (!d.titre) throw { message: 'Le titre du chant est obligatoire.' };
    if (publier && !d.paroles && !d.audioUrl && !milaFileOf('audio-file')) throw { message: 'Pour publier, ajoutez au moins les paroles ou un enregistrement audio (sinon enregistrez en brouillon).' };
    await withFile('audio-file', 'audioUrl', 'audioPath'); await withFile('fichier-file', 'fichierUrl', 'fichierPath', 'fichierNom');
    if (!milaFileOf('audio-file') && old && old.audioPath && d.audioUrl !== old.audioUrl) { drop.push(old.audioPath); d.audioPath = ''; }
    if (!milaFileOf('fichier-file') && old && old.fichierPath && d.fichierUrl !== old.fichierUrl) { drop.push(old.fichierPath); d.fichierPath = ''; }
    [['audioUrl', 'audio'], ['fichierUrl', 'document']].forEach(function(p) { if (d[p[0]] && !milUrl(d[p[0]])) throw { message: 'L’adresse du ' + p[1] + ' doit commencer par https:// ou assets/.' }; });
  } else if (kind === 'valeurs') {
    d.titre = milaVal('titre'); d.type = milaVal('type') || 'valeur'; d.contenu = milaVal('contenu'); d.citation = milaVal('citation'); d.auteurCitation = milaVal('auteurCitation');
    d.image = milaVal('image'); d.imagePath = milaVal('imagePath'); d.ordre = num('ordre');
    if (!d.titre) throw { message: 'Le titre est obligatoire.' };
    if (publier && !d.contenu && !d.citation) throw { message: 'Pour publier, rédigez le contenu (ou une citation). Sinon enregistrez en brouillon.' };
    await withFile('image-file', 'image', 'imagePath');
    if (!milaFileOf('image-file') && old && old.imagePath && d.image !== old.image) { drop.push(old.imagePath); d.imagePath = ''; }
    if (d.image && !milUrl(d.image)) throw { message: 'L’adresse de l’image doit commencer par https:// ou assets/.' };
  } else if (kind === 'evenements') {
    d.titre = milaVal('titre'); d.lieu = milaVal('lieu'); d.description = milaVal('description'); d.affiche = milaVal('affiche'); d.affichePath = milaVal('affichePath');
    var ds = milaVal('date'), hs = milaVal('heure');
    if (!d.titre) throw { message: 'Le titre de l’événement est obligatoire.' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ds)) throw { message: 'La date est obligatoire.' };
    var dt = new Date(ds + 'T' + (hs || '00:00') + ':00'); if (isNaN(dt.getTime())) throw { message: 'Date ou heure invalide.' };
    d.dateDebut = firebase.firestore.Timestamp.fromDate(dt); d.avecHeure = !!hs;
    await withFile('affiche-file', 'affiche', 'affichePath');
    if (!milaFileOf('affiche-file') && old && old.affichePath && d.affiche !== old.affiche) { drop.push(old.affichePath); d.affichePath = ''; }
    if (d.affiche && !milUrl(d.affiche)) throw { message: 'L’adresse de l’affiche doit commencer par https:// ou assets/.' };
  } else {
    d.url = milaVal('url'); d.legende = milaVal('legende'); d.album = milaVal('album'); d.dateInfo = milaVal('dateInfo'); d.storagePath = milaVal('storagePath'); d.ordre = num('ordre');
    if (d.url && !milUrl(d.url)) throw { message: 'L’adresse de la photo doit commencer par https:// ou assets/.' };
    var f = milaFileOf('url-file');
    if (f) { var up = await milaUpload(f, rub, docId); uploaded.push(up.path); if (old && old.storagePath) drop.push(old.storagePath); d.url = up.url; d.storagePath = up.path; }
    else if (old && old.storagePath && d.url !== old.url) { drop.push(old.storagePath); d.storagePath = ''; }
    if (!d.url) throw { message: 'Ajoutez une photo (fichier ou adresse).' };
  }
  d._uploaded = uploaded; d._drop = drop;
  return d;
}

async function milaSave(kind, publier) {
  if (MILA.busy || !milaAllowed()) return;
  var cfg = milaCfgOf(kind), id = milaPanelOf(kind), edId = MILA.editing[kind], old = edId ? (MILA.data[kind] || []).filter(function(x) { return x._id === edId; })[0] : null;
  milaErr(''); milaBusy(true);
  var created = [];
  try {
    // plusieurs photos sélectionnées à la création : une fiche par fichier
    var multi = kind === 'photos' && !edId && milaEl('url-file') && milaEl('url-file').files.length > 1;
    var files = multi ? Array.prototype.slice.call(milaEl('url-file').files) : [null];
    var uid = firebase.auth().currentUser && firebase.auth().currentUser.uid;
    for (var i = 0; i < files.length; i++) {
      var ref = edId ? db.collection(cfg.coll).doc(edId) : db.collection(cfg.coll).doc(), docId = ref.id, data;
      if (multi) {
        var up = await milaUpload(files[i], kind, docId); created.push(up.path);
        data = { publie: !!publier, url: up.url, storagePath: up.path, legende: milaVal('legende'), album: milaVal('album'), dateInfo: milaVal('dateInfo'), ordre: (parseInt(milaVal('ordre'), 10) || 0) + i, _uploaded: [up.path], _drop: [] };
      } else data = await milaCollect(kind, publier, docId, old);
      var uploaded = data._uploaded, drop = data._drop; delete data._uploaded; delete data._drop;
      data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
      if (!edId) { data.createdAt = firebase.firestore.FieldValue.serverTimestamp(); data.creePar = uid || ''; }
      try { await ref.set(data, { merge: true }); }
      catch (e) { milaDropFiles(uploaded); throw { message: 'Enregistrement refusé : ' + (await UAuth.explainAsync(e, 'rubrique militaire')) }; }
      milaDropFiles(drop);
      var local = Object.assign({}, old || {}, data, { _id: docId });
      if (edId) MILA.data[kind] = MILA.data[kind].map(function(x) { return x._id === docId ? local : x; }); else (MILA.data[kind] = MILA.data[kind] || []).push(local);
    }
    MILA.editing[kind] = null; milaDone();
    toast2(publier ? 'Publié : visible sur la page Militaire' : 'Enregistré en brouillon (non visible du public)', null, publier ? 'fa-circle-check' : 'fa-pen-to-square');
    milaBusy(false); milaRefresh(id);
  } catch (e) {
    milaBusy(false); milaDropFiles(created);
    milaErr(e && e.message ? e.message : 'Enregistrement impossible.');
  }
}
function milaDone() { if (typeof milInvalidate === 'function') { milInvalidate(); if (typeof renderMilitaireDash === 'function') renderMilitaireDash(); } }

function milaEdit(id, docId) { MILA.editing[MILA_CFG[id].kind] = docId; milaRefresh(id); var f = document.querySelector('#adm-main .p-form'); if (f) f.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function milaCancel(id) { MILA.editing[MILA_CFG[id].kind] = null; milaRefresh(id); }
async function milaToggle(id, docId) {
  var cfg = MILA_CFG[id], x = (MILA.data[cfg.kind] || []).filter(function(y) { return y._id === docId; })[0]; if (!x || MILA.busy) return;
  var next = !x.publie;
  if (next && cfg.kind === 'chants' && !x.paroles && !x.audioUrl) { toast2('Ajoutez les paroles ou un audio avant de publier', 'var(--red)', 'fa-circle-xmark'); return; }
  if (!await fbMerge(cfg.coll, docId, { publie: next, updatedAt: firebase.firestore.FieldValue.serverTimestamp() })) return;
  x.publie = next; milaDone(); toast2(next ? 'Publié' : 'Dépublié (repassé en brouillon)', null, next ? 'fa-circle-check' : 'fa-eye-slash'); milaRefresh(id);
}
async function fbMerge(col, docId, data) {
  fbSaving(true);
  try { await db.collection(col).doc(docId).set(data, { merge: true }); return true; }
  catch (e) { toast2((await UAuth.explainAsync(e, 'rubrique militaire')), 'var(--red)', 'fa-circle-xmark'); return false; }
  finally { fbSaving(false); }
}
async function milaDelete(id, docId) {
  var cfg = MILA_CFG[id], x = (MILA.data[cfg.kind] || []).filter(function(y) { return y._id === docId; })[0]; if (!x) return;
  var nom = x.titre || x.legende || 'cet élément';
  if (!window.confirm('Supprimer définitivement « ' + nom + ' » ?' + (x.publie ? ' Il est actuellement publié et disparaîtra de la page Militaire.' : '') + ' Cette action est irréversible.')) return;
  if (!await fbDel(cfg.coll, docId)) return;
  milaDropFiles([x.audioPath, x.fichierPath, x.imagePath, x.affichePath, x.storagePath]);
  MILA.data[cfg.kind] = MILA.data[cfg.kind].filter(function(y) { return y._id !== docId; });
  if (MILA.editing[cfg.kind] === docId) MILA.editing[cfg.kind] = null;
  milaDone(); toast2('Supprimé', null, 'fa-trash-can'); milaRefresh(id);
}

/* ── Aperçu avant publication (même rendu que la page publique) ── */
function milaPreview(kind) {
  var blob = [], mk = function(fid) { var f = milaFileOf(fid); if (!f) return ''; var u = URL.createObjectURL(f); blob.push(u); return u; };
  var body = '', label = 'Aperçu';
  MIL.allowBlob = true;
  try {
    if (kind === 'chants') {
      body = milChantDetail({ titre: milaVal('titre') || 'Sans titre', categorie: milaVal('categorie'), description: milaVal('description'), paroles: milaVal('paroles'),
        audioUrl: mk('audio-file') || milaVal('audioUrl'), fichierUrl: milaVal('fichierUrl'), fichierNom: milaVal('fichierNom') }, true);
    } else if (kind === 'valeurs') {
      body = '<div class="mv-group">' + milValeurHtml({ titre: milaVal('titre') || 'Sans titre', contenu: milaVal('contenu'), citation: milaVal('citation'), auteurCitation: milaVal('auteurCitation'), image: mk('image-file') || milaVal('image') }) + '</div>';
    } else if (kind === 'evenements') {
      var ds = milaVal('date'), hs = milaVal('heure'), dt = ds ? new Date(ds + 'T' + (hs || '00:00') + ':00') : null;
      if (!dt || isNaN(dt.getTime())) { milaErr('Indiquez la date pour voir l’aperçu.'); return; }
      body = '<div class="mev-list">' + milEventHtml({ titre: milaVal('titre') || 'Sans titre', dateDebut: dt, avecHeure: !!hs, lieu: milaVal('lieu'), description: milaVal('description'), affiche: mk('affiche-file') || milaVal('affiche') }, milIsUpcoming({ dateDebut: dt, avecHeure: !!hs }, new Date())) + '</div>';
    } else {
      var src = mk('url-file') || milaVal('url');
      body = milUrl(src) ? '<figure class="mlb"><img src="' + escHtml(src) + '" alt=""><figcaption>' + (milaVal('legende') ? '<b>' + escHtml(milaVal('legende')) + '</b>' : '') + (milaVal('dateInfo') ? ' <small>' + escHtml(milaVal('dateInfo')) + '</small>' : '') + '</figcaption></figure>' : '<p class="mp-note">Ajoutez une photo pour la prévisualiser.</p>';
    }
    milaErr('');
    milModal('<span class="mil-preview-badge"><i class="fas fa-eye"></i> Aperçu — pas encore publié</span>' + body, label);
  } finally { MIL.allowBlob = false; }
  var m = document.getElementById('mil-modal');
  if (m) { var close = m.onclick; m.onclick = function(e) { close(e); if (!document.getElementById('mil-modal').classList.contains('open')) blob.forEach(URL.revokeObjectURL); }; }
}

/* ═════════ Corps militaire : liste, ajout ET modification (biographie, photo) ═════════ */
function milaCorpsPanel() {
  var ed = MILA.corpsEditing, x = ed ? DB.militaireCorps.filter(function(p) { return p._id === ed; })[0] : null; x = x || {};
  var list = DB.militaireCorps.length
    ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Grade</th><th>Groupe</th><th>Ordre</th><th></th></tr></thead><tbody>' +
      DB.militaireCorps.map(function(p) {
        return '<tr><td><strong>' + escHtml(p.nom) + '</strong></td><td>' + escHtml(p.grade || '—') + '</td><td>' + escHtml(MILA_TIER[p.tier] || p.tier) + '</td><td>' + (p.ordre != null ? p.ordre : '—') + '</td>' +
          '<td><div class="mila-act"><button class="btn-s" onclick="milaCorpsEdit(\'' + escHtml(p._id) + '\')"><i class="fas fa-pen"></i> Modifier</button>' +
          '<button class="btn-d" onclick="delMilitaireCorps(\'' + escHtml(p._id) + '\')" aria-label="Supprimer"><i class="fas fa-trash"></i></button></div></td></tr>';
      }).join('') + '</tbody></table></div>'
    : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun membre publié.</div>' +
      (window.__militaireCorpsSeedAvailable ? '<div class="btn-row"><button class="btn-s" onclick="seedMilitaireCorps()"><i class="fas fa-rotate"></i> Importer les 22 membres actuellement affichés sur le site (une seule fois)</button></div>' : '');
  return '<div class="p-title">Corps militaire</div><div class="p-sub">' + DB.militaireCorps.length + ' membre(s) — alimente l’organisation et la chaîne de commandement (page Militaire)</div>' + list +
    '<div class="p-sec">' + (ed ? 'Modifier un membre' : 'Ajouter un membre') + '</div>' +
    (ed ? '<div class="mila-edit-banner"><i class="fas fa-pen"></i> Modification de « ' + escHtml(x.nom || '') + ' ». <button class="btn-s" onclick="milaCorpsEdit(null)">Annuler</button></div>' : '') +
    '<div class="p-form"><div class="pf-row">' + milaFg('Nom complet *', milaIn('c-nom', x.nom, 'Ex : Colonel Cheikhna Dieng', 'text', ' maxlength="150"'), '', 'c-nom') + milaFg('Grade', milaIn('c-grade', x.grade, 'Ex : Colonel', 'text', ' maxlength="80"'), '', 'c-grade') + '</div>' +
    milaFg('Fonction', milaIn('c-role', x.role, 'Ex : Autorité suprême de l’encadrement militaire', 'text', ' maxlength="200"'), '', 'c-role') +
    milaFg('Présentation / biographie', '<textarea id="mila-c-bio" style="height:150px" maxlength="4000" placeholder="Présentation institutionnelle (facultatif). Laissez vide si l’information n’est pas disponible.">' + escHtml(x.biographie || x.description || '') + '</textarea>', 'Texte affiché dans la fiche de ce membre (page Militaire).', 'c-bio') +
    '<div class="pf-row">' + milaFg('Niveau dans la chaîne de commandement', '<select id="mila-c-tier">' + Object.keys(MILA_TIER).map(function(t) { return '<option value="' + t + '"' + (x.tier === t ? ' selected' : '') + '>' + MILA_TIER[t] + '</option>'; }).join('') + '</select>', '', 'c-tier') +
      milaFg('Badge affiché', milaIn('c-badge', x.badgeLabel, 'Ex : MILITAIRE, Intendance, 1er Cycle…', 'text', ' maxlength="40"'), '', 'c-badge') + '</div>' +
    '<div class="pf-row">' + milaFg('Couleur du badge', '<select id="mila-c-badgeclass">' + [['badge-gold', 'Or'], ['badge-silver', 'Argent'], ['badge-navy', 'Navy'], ['badge-teal', 'Teal']].map(function(b) { return '<option value="' + b[0] + '"' + ((x.badgeClass || 'badge-navy') === b[0] ? ' selected' : '') + '>' + b[1] + '</option>'; }).join('') + '</select>', '', 'c-badgeclass') +
      milaFg('Ordre d’affichage', milaIn('c-ordre', x.ordre != null ? x.ordre : DB.militaireCorps.length + 1, '', 'number'), '', 'c-ordre') + '</div>' +
    '<div class="pf-fg"><label for="mila-c-vacant" class="mila-check"><input type="checkbox" id="mila-c-vacant"' + (x.vacant ? ' checked' : '') + '> Poste à pourvoir (information non communiquée)</label></div>' +
    milaFg('Photo officielle', milaIn('c-photo', milPhoto(x), 'https://… ou assets/img/…', 'text', ' maxlength="1000"') + milaFile('c-photo-file', 'image/*', false, 'Téléverser une photo') + (x.photoPath ? '<input id="mila-c-photoPath" type="hidden" value="' + escHtml(x.photoPath) + '">' : ''),
      'Sans photo, les initiales du membre sont affichées. ' + MILA_STORAGE_HINT, 'c-photo') +
    '<div class="mila-err" id="mila-err" role="alert"></div>' +
    '<div class="btn-row"><button class="btn-p btn-kaki mila-save" type="button" onclick="milaCorpsSave()"><i class="fas fa-floppy-disk"></i> ' + (ed ? 'Enregistrer les modifications' : 'Ajouter') + '</button></div></div>';
}
function milaCorpsEdit(id) { MILA.corpsEditing = id || null; milaRefresh('militaire-corps-admin'); }
async function milaCorpsSave() {
  if (MILA.busy || !milaAllowed()) return;
  var ed = MILA.corpsEditing, old = ed ? DB.militaireCorps.filter(function(p) { return p._id === ed; })[0] : null;
  milaErr('');
  var nom = milaVal('c-nom'), tier = milaVal('c-tier');
  if (!nom) { milaErr('Le nom est obligatoire.'); return; }
  var photo = milaVal('c-photo'); if (photo && !milUrl(photo)) { milaErr('L’adresse de la photo doit commencer par https:// ou assets/.'); return; }
  milaBusy(true); var uploaded = [];
  try {
    var ref = ed ? db.collection('militaire-corps').doc(ed) : db.collection('militaire-corps').doc();
    var data = { nom: nom, grade: milaVal('c-grade'), role: milaVal('c-role'), biographie: milaVal('c-bio'), tier: tier, badgeLabel: milaVal('c-badge') || milaVal('c-grade'),
      badgeClass: milaVal('c-badgeclass') || 'badge-navy', ordre: parseInt(milaVal('c-ordre'), 10) || (DB.militaireCorps.length + 1), vacant: !!(milaEl('c-vacant') && milaEl('c-vacant').checked), photo: photo, photoPath: milaVal('c-photoPath') };
    var f = milaFileOf('c-photo-file');
    if (f) { var up = await milaUpload(f, 'corps', ref.id); uploaded.push(up.path); data.photo = up.url; data.photoPath = up.path; }
    if (old && old.photoPath && data.photoPath !== old.photoPath) milaDropFiles([old.photoPath]);
    if (!ed) data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
    data.updatedAt = firebase.firestore.FieldValue.serverTimestamp();
    if (!data.biographie && old && old.description) data.description = old.description;
    else if (data.biographie) data.description = data.biographie;   // l'organigramme existant lit « description » : on garde les deux champs cohérents
    await ref.set(data, { merge: true });
    var local = Object.assign({}, old || {}, data, { _id: ref.id });
    DB.militaireCorps = ed ? DB.militaireCorps.map(function(p) { return p._id === ed ? local : p; }) : DB.militaireCorps.concat([local]);
    DB.militaireCorps.sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0); });
    MILA.corpsEditing = null; milaBusy(false);
    if (typeof renderMilitaireDash === 'function') renderMilitaireDash();
    toast2(ed ? 'Membre modifié' : 'Membre ajouté', null, ed ? 'fa-circle-check' : 'fa-shield-halved'); milaRefresh('militaire-corps-admin');
  } catch (e) {
    milaBusy(false); milaDropFiles(uploaded);
    milaErr(e && e.storage ? e.message : e && e.code === 'permission-denied' ? 'Enregistrement refusé : ' + (await UAuth.explainAsync(e, 'corps militaire')) : (e && e.message) || 'Enregistrement impossible.');
  }
}
