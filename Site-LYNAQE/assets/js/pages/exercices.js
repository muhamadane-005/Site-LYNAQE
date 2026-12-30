/* ═══════════════════════════════════════════
   ESPACE ÉLÈVE — Exercices, devoirs et GTD
   S'intègre à l'espace GTD EXISTANT (page « Mon GTD », sans le reconstruire) et ajoute « Exercices » et « Mon programme ».

   RÈGLE FONDAMENTALE : l'élève CONSULTE. Le travail se fait sur papier et se remet au professeur. Il n'y a ici aucun
   bouton « remettre », aucun dépôt de copie, aucun suivi de réalisation, aucune note.

   Les exercices qu'un élève reçoit sont déterminés PAR LE SERVEUR (firestore.rules) à partir de sa classe, de son
   niveau scolaire et de sa série ; cette page ne fait que les demander (3 requêtes au plus : sa classe, la série de
   son niveau, « toutes les séries » de son niveau) puis les présenter.
═══════════════════════════════════════════ */

var ExoNet = { offset: 0, synced: null };
var ExoUI = { filters: {}, open: null, loadedAt: 0, reloading: false };

/* ── Horloge du serveur ──
   Le serveur refuse toute requête dont la borne de publication est postérieure à SON heure : on cale donc l'horloge
   de l'appareil sur celle du serveur (en-tête Date de l'hébergement), avec une marge de sécurité. */
function exoSyncClock() {
  if (ExoNet.synced) return ExoNet.synced;
  ExoNet.synced = (async function () {
    try {
      var t0 = Date.now();
      // délai maximum de 4 s : cette synchronisation ne doit JAMAIS retarder l'espace de l'utilisateur
      var ctl = typeof AbortController === 'function' ? new AbortController() : null, to = ctl && setTimeout(function () { ctl.abort(); }, 4000);
      var r = await fetch(location.pathname || '/', { method: 'HEAD', cache: 'no-store', signal: ctl ? ctl.signal : undefined });
      if (to) clearTimeout(to);
      var h = r.headers.get('Date'), t1 = Date.now();
      if (h) ExoNet.offset = Date.parse(h) - (t0 + t1) / 2;
    } catch (e) { /* hors ligne ou en-tête absent : on s'en remettra aux marges de repli */ }
  })();
  return ExoNet.synced;
}
function exoNow() { return Date.now() + ExoNet.offset; }

/* ── Requête par HTTP (REST) ──
   Les règles comparent la date de publication à l'heure du serveur. Avec le SDK du navigateur, cette heure peut être celle de
   l'OUVERTURE de la connexion (constaté sur l'émulateur : elle vieillit avec la page, ce qui retarderait les publications
   récentes). Une requête HTTP est évaluée à l'heure de CHAQUE requête : c'est le chemin utilisé en premier. */
function exoFromRest(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) { var ms = Date.parse(v.timestampValue); return { toMillis: function () { return ms; } }; }
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(exoFromRest);
  if ('mapValue' in v) { var o = {}, f = v.mapValue.fields || {}; Object.keys(f).forEach(function (k) { o[k] = exoFromRest(f[k]); }); return o; }
  return null;
}
async function exoRestQuery(key, boundMs) {
  var user = firebase.auth().currentUser; if (!user) throw Object.assign(new Error('non connecté'), { code: 'unauthenticated' });
  var headers = { 'Content-Type': 'application/json', Authorization: 'Bearer ' + await user.getIdToken() };
  try { if (firebase.appCheck) { var t = await firebase.appCheck().getToken(); if (t && t.token) headers['X-Firebase-AppCheck'] = t.token; } } catch (e) { /* App Check non activé */ }
  var base = (typeof ASCA_EMULATOR !== 'undefined' && ASCA_EMULATOR) ? 'http://localhost:8080' : 'https://firestore.googleapis.com';
  var body = { structuredQuery: { from: [{ collectionId: 'exercices' }], limit: 400, where: { compositeFilter: { op: 'AND', filters: [
    { fieldFilter: { field: { fieldPath: 'cibleKeys' }, op: 'ARRAY_CONTAINS', value: { stringValue: key } } },
    { fieldFilter: { field: { fieldPath: 'publishAt' }, op: 'LESS_THAN_OR_EQUAL', value: { timestampValue: new Date(boundMs).toISOString() } } }] } } } };
  var r = await fetch(base + '/v1/projects/' + firebase.app().options.projectId + '/databases/(default)/documents:runQuery', { method: 'POST', headers: headers, body: JSON.stringify(body) });
  var j = await r.json().catch(function () { return null; });
  if (!r.ok || !Array.isArray(j)) { var st = j && (j.error || (j[0] && j[0].error)); throw Object.assign(new Error(st ? st.message : 'HTTP ' + r.status), { code: (r.status === 403 || (st && st.status === 'PERMISSION_DENIED')) ? 'permission-denied' : 'unavailable' }); }
  return j.filter(function (x) { return x.document; }).map(function (x) {
    var fields = x.document.fields || {}, o = { _id: x.document.name.split('/').pop() };
    Object.keys(fields).forEach(function (k) { o[k] = exoFromRest(fields[k]); }); return o;
  });
}

/** Exécute une requête bornée par la date de publication ; repli automatique si l'horloge de l'appareil est en avance. */
async function exoBounded(build) {
  await exoSyncClock();
  var margins = [3000, 20000, 5 * 60000, 60 * 60000, 24 * 3600000], last = null;   // marge minimale d'abord : une publication apparaît ~3 s après l'heure choisie
  for (var i = 0; i < margins.length; i++) {
    try { return await build(firebase.firestore.Timestamp.fromMillis(exoNow() - margins[i])).get(); }
    catch (e) { if (e.code !== 'permission-denied') throw e; last = e; }
  }
  throw last;
}

/* ───────── Chargement ───────── */
async function loadMyExercices() {
  DB.myExercices = []; DB.myExoSeen = null; DB.myExoFavoris = [];
  if (!currentStudent) return;
  var keys = Exo.studentKeys(currentStudent), all = keys.classe.concat(keys.gtd), seen = {}, out = [];
  await Promise.all(all.map(async function (k) {
    try {
      var docs;
      try { await exoSyncClock(); docs = await exoRestQuery(k, exoNow() - 3000); }                       // heure du serveur propre à la requête
      catch (e) {
        if (e.code === 'permission-denied') throw e;                                                       // droits : inutile d'insister
        var s = await exoBounded(function (b) { return db.collection('exercices').where('cibleKeys', 'array-contains', k).where('publishAt', '<=', b); });
        docs = s.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); });
      }
      docs.forEach(function (d) { if (!seen[d._id]) { seen[d._id] = true; out.push(d); } });
    } catch (e) { console.error('Erreur chargement exercices (' + k + ') :', e.code, e.message); }
  }));
  out.sort(function (a, b) { return Exo.toMs(b.publishAt) - Exo.toMs(a.publishAt); });
  DB.myExercices = out;
  try {
    var p = await db.collection('exercices-prefs').doc(currentStudent.uid).get();
    if (p.exists) DB.myExoSeen = Exo.toMs(p.data().lastSeen);
    else {
      // Première visite : on fixe le point de départ (rien n'est « nouveau » avant), pour que les publications suivantes le soient.
      DB.myExoSeen = exoNow();
      db.collection('exercices-prefs').doc(currentStudent.uid).set({ lastSeen: firebase.firestore.FieldValue.serverTimestamp() }).catch(function () {});
    }
  } catch (e) { /* hors ligne : aucune nouveauté signalée */ }
  try { var f = await db.collection('exercices-favoris').doc(currentStudent.uid).get(); if (f.exists) DB.myExoFavoris = f.data().ids || []; } catch (e) { /* aucun favori */ }
  ExoUI.loadedAt = Date.now();
  exoUpdateBadges();
}
/** À l'ouverture d'une page : si les données ont plus d'une minute, on les recharge (une publication programmée a pu arriver à échéance). */
function exoMaybeReload() {
  if (!currentStudent || ExoUI.reloading || Date.now() - ExoUI.loadedAt < 60000) return;
  ExoUI.reloading = true;
  loadMyExercices().then(function () { exoRerender(); }).catch(function () {}).then(function () { ExoUI.reloading = false; });
}

/* ───────── Petits composants ───────── */
function exoDate(ts) { var t = Exo.toMs(ts); return t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''; }
function exoDateTime(ts) { var t = Exo.toMs(ts); return t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : ''; }
function exoNl(s) { return escHtml(s || '').replace(/\n/g, '<br>'); }
function exoSize(n) { return n >= 1048576 ? (Math.round(n / 104857.6) / 10) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }
function exoFeedFor(types) { return Exo.feed(DB.myExercices || [], DB.myExoSeen, exoNow()).filter(function (n) { return !types || types.indexOf(n.type) >= 0; }); }

function exoUpdateBadges() {
  var set = function (id, n) { var el = document.getElementById(id); if (!el) return; el.textContent = n; el.style.display = n ? 'inline-block' : 'none'; };
  set('en-badge-gtd', exoFeedFor(['gtd']).filter(function (n) { return n.isNew; }).length);
  set('en-badge-exo', exoFeedFor(['classe']).filter(function (n) { return n.isNew; }).length);
}

function exoFeedHtml(types) {
  var f = exoFeedFor(types);
  if (!f.length) return '';
  var nw = f.filter(function (n) { return n.isNew; }).length;
  return '<div class="exo-feed"><div class="exo-feed-h"><strong><i class="fas fa-bell"></i> Nouveautés' + (nw ? ' <span class="exo-new">' + nw + ' nouveau' + (nw > 1 ? 'x' : '') + '</span>' : '') + '</strong>' +
    '<button type="button" class="btn-s" onclick="exoMarkSeen()"' + (nw ? '' : ' disabled') + '><i class="fas fa-check-double"></i> Tout marquer comme lu</button></div>' +
    f.slice(0, 6).map(function (n) {
      return '<button type="button" class="exo-feed-i' + (n.isNew ? ' new' : '') + '" onclick="openExercice(\'' + escHtml(n.id) + '\')"><span>' + escHtml(Exo.feedText(n)) + '</span><time>' + escHtml(exoDateTime(n.at)) + '</time></button>';
    }).join('') + '</div>';
}
async function exoMarkSeen() {
  if (!currentStudent) return;
  try {
    await db.collection('exercices-prefs').doc(currentStudent.uid).set({ lastSeen: firebase.firestore.FieldValue.serverTimestamp() });
    DB.myExoSeen = exoNow(); exoRerender();
  } catch (e) { toast2((e.code === 'unavailable' ? 'Pas de connexion : réessayez plus tard.' : 'Impossible d’enregistrer.'), 'var(--red)', 'fa-circle-xmark'); }
}

/** Carte d'un exercice : titre, matière, professeur, niveau, série, consignes, documents, dates. */
function exoCardHtml(x) {
  var fav = (DB.myExoFavoris || []).indexOf(x._id) >= 0, isGtd = x.type === 'gtd';
  var cible = isGtd ? [x.niveau, x.serie && x.serie !== '*' ? 'Série ' + x.serie : 'Toutes les séries'].filter(Boolean).join(' · ') : (x.classes || []).join(', ');
  var dates = '<span><i class="fas fa-bullhorn"></i> Publié le ' + escHtml(exoDate(x.publishAt)) + '</span>' +
    (isGtd && x.seanceDate ? '<span class="exo-seance"><i class="fas fa-calendar-day"></i> Séance GTD : ' + escHtml(Exo.fmtDayLong(x.seanceDate)) + (x.seanceHeure ? ' à ' + escHtml(x.seanceHeure) : '') + '</span>' : '') +
    (!isGtd && x.dateRealisation ? '<span class="exo-seance"><i class="fas fa-calendar-check"></i> À réaliser pour le ' + escHtml(Exo.fmtDayLong(x.dateRealisation)) + '</span>' : '');
  var docs = (x.documents || []).map(function (d, i) {
    var kind = Exo.fileKind(d.contentType), icon = kind === 'pdf' ? 'fa-file-pdf' : (kind === 'word' ? 'fa-file-word' : 'fa-file-image');
    return '<div class="exo-doc"><i class="fas ' + icon + '"></i><span class="exo-doc-n">' + escHtml(d.name) + ' <small>' + escHtml(exoSize(d.size || 0)) + '</small></span>' +
      (kind === 'pdf' || kind === 'image' ? '<button type="button" class="btn-s" onclick="exoPreview(\'' + escHtml(x._id) + '\',' + i + ')"><i class="fas fa-eye"></i> Aperçu</button>' : '') +
      '<button type="button" class="btn-s" onclick="exoDownload(\'' + escHtml(x._id) + '\',' + i + ')"><i class="fas fa-download"></i> Télécharger</button></div>';
  }).join('');
  return '<details class="exo-card' + (isGtd ? ' gtd' : '') + (x.status === 'archive' ? ' arch' : '') + '" id="exo-' + escHtml(x._id) + '"' + (ExoUI.open === x._id ? ' open' : '') + '>' +
    '<summary><span class="exo-badge ' + (isGtd ? 'gtd' : 'cl') + '">' + (isGtd ? 'GTD' : 'Classe') + '</span><span class="exo-mat">' + escHtml(x.matiere || '') + '</span>' +
    '<span class="exo-tit">' + escHtml(x.titre || '') + '</span>' + (isGtd && x.seanceDate ? '<span class="exo-sdate">' + escHtml(Exo.fmtDay(x.seanceDate)) + '</span>' : '') + (fav ? '<i class="fas fa-star exo-favi"></i>' : '') + '</summary>' +
    '<div class="exo-body">' +
      '<div class="exo-meta"><span><i class="fas fa-user-tie"></i> ' + escHtml(x.profNom || '') + '</span>' + (x.chapitre ? '<span><i class="fas fa-bookmark"></i> ' + escHtml(x.chapitre) + '</span>' : '') +
        '<span><i class="fas fa-users"></i> ' + escHtml(cible) + '</span></div>' +
      '<div class="exo-meta">' + dates + '</div>' +
      '<div class="exo-consignes">' + exoNl(x.consignes) + '</div>' +
      (x.infos ? '<div class="exo-infos"><i class="fas fa-circle-info"></i> ' + exoNl(x.infos) + '</div>' : '') +
      (docs ? '<div class="exo-docs">' + docs + '</div>' : '') +
      '<div class="exo-actions"><button type="button" class="btn-s" onclick="exoToggleFav(\'' + escHtml(x._id) + '\')"><i class="' + (fav ? 'fas' : 'far') + ' fa-star"></i> ' + (fav ? 'Retirer des favoris' : 'Ajouter aux favoris') + '</button>' +
        '<button type="button" class="btn-s" onclick="exoPrint(\'' + escHtml(x._id) + '\')"><i class="fas fa-print"></i> Imprimer</button></div>' +
      '<p class="exo-paper"><i class="fas fa-pen"></i> Travail à réaliser sur papier et à remettre directement à votre professeur.</p>' +
    '</div></details>';
}
function exoEmpty(icon, title, txt) { return '<div class="empty-state"><div class="empty-icon"><i class="fas ' + icon + '" aria-hidden="true"></i></div><div class="empty-title">' + escHtml(title) + '</div><div class="empty-txt">' + escHtml(txt) + '</div></div>'; }

/* ───────── Espace GTD existant : séances préparées par les professeurs ───────── */
function renderGtdExercices() {
  var cont = document.getElementById('my-gtd-exos'); if (!cont) return;
  exoMaybeReload();
  var list = (DB.myExercices || []).filter(function (x) { return x.type === 'gtd'; });
  var head = '<div class="stitle"><div class="ic"><i class="fas fa-clipboard-list"></i></div> Exercices des séances GTD</div>';
  if (!list.length) { cont.innerHTML = head + exoFeedHtml(['gtd']) + exoEmpty('fa-pen-to-square', 'Aucun exercice GTD pour le moment', 'Les exercices préparés par vos professeurs pour les séances de GTD de votre niveau et de votre série apparaîtront ici.'); return; }
  var s = Exo.gtdSections(list.filter(function (x) { return x.status !== 'archive'; }), new Date(exoNow()));
  var arch = list.filter(function (x) { return x.status === 'archive'; });
  var block = function (title, icon, items) { return items.length ? '<h4 class="exo-h"><i class="fas ' + icon + '"></i> ' + title + ' <span>' + items.length + '</span></h4>' + items.map(exoCardHtml).join('') : ''; };
  var old = s.anciennes.concat(arch);
  cont.innerHTML = head + exoFeedHtml(['gtd']) +
    block('Séances de la semaine', 'fa-calendar-week', s.semaine) + block('Prochaines séances GTD', 'fa-forward', s.prochaines) +
    (old.length ? '<details class="exo-old"><summary><i class="fas fa-clock-rotate-left"></i> Anciennes séances GTD <span>' + old.length + '</span></summary>' + old.map(exoCardHtml).join('') + '</details>' : '') +
    (!s.semaine.length && !s.prochaines.length ? '<p class="exo-none">Aucune séance à venir pour le moment.</p>' : '');
}

/* ───────── Page « Exercices » (exercices de classe) ───────── */
function renderExercicesPage() {
  var cont = document.getElementById('exo-page'); if (!cont) return;
  exoMaybeReload();
  var all = (DB.myExercices || []).filter(function (x) { return x.type === 'classe'; });
  if (!all.length) { cont.innerHTML = exoFeedHtml(['classe']) + exoEmpty('fa-book', 'Aucun exercice pour le moment', 'Les exercices publiés par vos professeurs pour votre classe apparaîtront ici automatiquement.'); return; }
  var f = ExoUI.filters, opt = function (list, cur, label) { return '<option value="">' + label + '</option>' + list.map(function (v) { return '<option' + (v === cur ? ' selected' : '') + '>' + escHtml(v) + '</option>'; }).join(''); };
  var filtered = Exo.applyFilters(all, f, DB.myExoFavoris);
  var recent = filtered.filter(function (x) { return x.status !== 'archive'; }), arch = filtered.filter(function (x) { return x.status === 'archive'; });
  cont.innerHTML = exoFeedHtml(['classe']) +
    '<div class="exo-filters">' +
      '<input id="exf-q" type="search" placeholder="Rechercher (titre, consignes, chapitre…)" value="' + escHtml(f.q || '') + '" oninput="exoFilterChange()">' +
      '<select id="exf-mat" onchange="exoFilterChange()">' + opt(Exo.distinct(all, 'matiere'), f.matiere, 'Toutes les matières') + '</select>' +
      '<select id="exf-prof" onchange="exoFilterChange()">' + opt(Exo.distinct(all, 'profNom'), f.prof, 'Tous les professeurs') + '</select>' +
      '<input id="exf-chap" type="search" placeholder="Chapitre" value="' + escHtml(f.chapitre || '') + '" oninput="exoFilterChange()">' +
      '<label>Du <input id="exf-from" type="date" value="' + escHtml(f.from || '') + '" onchange="exoFilterChange()"></label>' +
      '<label>Au <input id="exf-to" type="date" value="' + escHtml(f.to || '') + '" onchange="exoFilterChange()"></label>' +
      '<label class="exo-chk"><input id="exf-fav" type="checkbox"' + (f.favoris ? ' checked' : '') + ' onchange="exoFilterChange()"> Favoris</label>' +
      '<button type="button" class="btn-s" onclick="exoFilterReset()"><i class="fas fa-rotate-left"></i> Réinitialiser</button></div>' +
    '<div class="exo-count">' + filtered.length + ' exercice' + (filtered.length > 1 ? 's' : '') + '</div>' +
    (recent.map(exoCardHtml).join('') || '<p class="exo-none">' + (arch.length ? 'Aucun exercice en cours : vos anciens exercices sont dans les archives ci-dessous.' : 'Aucun exercice ne correspond à ces critères.') + '</p>') +
    (arch.length ? '<details class="exo-old"><summary><i class="fas fa-box-archive"></i> Archives <span>' + arch.length + '</span></summary>' + arch.map(exoCardHtml).join('') + '</details>' : '');
}
function exoFilterChange() {
  var g = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  ExoUI.filters = { q: g('exf-q'), matiere: g('exf-mat'), prof: g('exf-prof'), chapitre: g('exf-chap'), from: g('exf-from'), to: g('exf-to'), favoris: !!(document.getElementById('exf-fav') || {}).checked };
  var act = document.activeElement && document.activeElement.id; renderExercicesPage();
  if (act) { var el = document.getElementById(act); if (el && el.focus) { el.focus(); if (el.setSelectionRange && el.type === 'search') { var n = el.value.length; el.setSelectionRange(n, n); } } }
}
function exoFilterReset() { ExoUI.filters = {}; renderExercicesPage(); }

/* ───────── « Mon programme de travail » ───────── */
function renderProgramme() {
  var cont = document.getElementById('exo-programme'); if (!cont) return;
  exoMaybeReload();
  var p = Exo.programme(DB.myExercices || [], new Date(exoNow()));
  var line = function (x, gtd) {
    return '<button type="button" class="exo-prog-i' + (gtd ? ' gtd' : '') + '" onclick="openExercice(\'' + escHtml(x._id) + '\')"><strong>' + escHtml(x.matiere || '') + '</strong> : ' + escHtml(x.titre || '') +
      (gtd ? ' — <em>' + escHtml(Exo.fmtDay(x.seanceDate)) + (x.seanceHeure ? ' · ' + escHtml(x.seanceHeure) : '') + '</em>' : (x.dateRealisation ? ' — <em>pour le ' + escHtml(Exo.fmtDay(x.dateRealisation)) + '</em>' : '')) +
      (x.chapitre && !gtd ? ' <small>(' + escHtml(x.chapitre) + ')</small>' : '') + '</button>';
  };
  cont.innerHTML = '<div class="exo-prog-h">MON PROGRAMME DE TRAVAIL — SEMAINE ' + escHtml(p.label.toUpperCase()) + '</div>' +
    '<h4 class="exo-h"><i class="fas fa-chalkboard"></i> Exercices de classe <span>' + p.classe.length + '</span></h4>' +
    (p.classe.map(function (x) { return line(x, false); }).join('') || '<p class="exo-none">Aucun exercice de classe cette semaine.</p>') +
    '<h4 class="exo-h gtd"><i class="fas fa-microscope"></i> GTD <span>' + p.gtd.length + '</span></h4>' +
    (p.gtd.map(function (x) { return line(x, true); }).join('') || '<p class="exo-none">Aucune séance GTD cette semaine.</p>') +
    '<p class="exo-paper"><i class="fas fa-pen"></i> Les exercices se réalisent sur papier et se remettent directement aux professeurs.</p>';
}

/* ───────── Ouvrir un exercice (depuis une notification ou le programme) ───────── */
function openExercice(id) {
  var x = (DB.myExercices || []).filter(function (e) { return e._id === id; })[0]; if (!x) { toast2('Exercice introuvable.', 'var(--red)'); return; }
  ExoUI.open = id;
  var page = x.type === 'gtd' ? 'gtd' : 'exercices', nav = document.querySelectorAll('#eleve-nav .en-item');
  var el = Array.prototype.filter.call(nav, function (n) { return (n.getAttribute('onclick') || '').indexOf("'" + page + "'") >= 0; })[0];
  ExoUI.filters = {};
  showPage(page, el);
  setTimeout(function () {
    var card = document.getElementById('exo-' + id);
    if (card) { var old = card.closest('details.exo-old'); if (old) old.open = true; card.open = true; card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('flash'); setTimeout(function () { card.classList.remove('flash'); }, 2200); }
  }, 120);
}
function exoRerender() {
  if (typeof renderGtdExercices === 'function') renderGtdExercices();
  renderExercicesPage(); renderProgramme(); exoUpdateBadges();
}

/* ───────── Favoris ───────── */
async function exoToggleFav(id) {
  if (!currentStudent) return;
  var ids = (DB.myExoFavoris || []).slice(), i = ids.indexOf(id);
  if (i >= 0) ids.splice(i, 1); else ids.push(id);
  try {
    await db.collection('exercices-favoris').doc(currentStudent.uid).set({ ids: ids, updatedAt: firebase.firestore.FieldValue.serverTimestamp() });
    DB.myExoFavoris = ids; ExoUI.open = id; exoRerender();
  } catch (e) { toast2('Impossible d’enregistrer le favori.', 'var(--red)', 'fa-circle-xmark'); }
}

/* ───────── Documents : aperçu et téléchargement (adresse résolue à l'ouverture, sous contrôle des règles Storage) ───────── */
async function exoDocUrl(id, i) {
  var x = (DB.myExercices || []).filter(function (e) { return e._id === id; })[0], d = x && (x.documents || [])[i];
  if (!d) throw new Error('document introuvable');
  if (LynBlob.legacy()) return { url: await storage.ref(d.path).getDownloadURL(), doc: d };       // ── Ancien code Firebase Storage (retour arrière) ──
  var url = await LynBlob.signed(d.path);                                                          // Vercel Blob (magasin privé) : adresse signée de 10 minutes, droits revérifiés par le serveur
  if (!url) throw { code: 'blob/forbidden', message: 'document non accessible' };
  return { url: url, doc: d };
}
function exoDocError(e) {
  console.error('Document indisponible :', e.code || e.message);
  toast2('Document momentanément indisponible' + (e.code === 'storage/object-not-found' || e.code === 'storage/unknown' ? ' (le stockage de fichiers n’est peut-être pas encore activé).' : '.'), 'var(--red)', 'fa-circle-xmark');
}
async function exoDownload(id, i) {
  try { var r = await exoDocUrl(id, i); var a = document.createElement('a'); a.href = r.url; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.download = r.doc.name; document.body.appendChild(a); a.click(); a.remove(); }
  catch (e) { exoDocError(e); }
}
async function exoPreview(id, i) {
  try {
    var r = await exoDocUrl(id, i), kind = Exo.fileKind(r.doc.contentType), m = document.getElementById('exo-modal');
    if (!m) { m = document.createElement('div'); m.id = 'exo-modal'; m.className = 'exo-modal'; m.onclick = function (ev) { if (ev.target === m) exoClosePreview(); }; document.body.appendChild(m); }
    var u = escHtml(r.url);
    m.innerHTML = '<div class="exo-modal-b"><div class="exo-modal-h"><strong>' + escHtml(r.doc.name) + '</strong><span><a class="btn-s" href="' + u + '" target="_blank" rel="noopener noreferrer"><i class="fas fa-up-right-from-square"></i> Ouvrir</a> <button type="button" class="btn-s" onclick="exoClosePreview()"><i class="fas fa-xmark"></i> Fermer</button></span></div>' +
      (kind === 'image' ? '<div class="exo-modal-c"><img src="' + u + '" alt="' + escHtml(r.doc.name) + '"></div>' : '<iframe class="exo-modal-f" src="' + u + '" title="' + escHtml(r.doc.name) + '"></iframe>') + '</div>';
    m.style.display = 'flex';
  } catch (e) { exoDocError(e); }
}
function exoClosePreview() { var m = document.getElementById('exo-modal'); if (m) { m.style.display = 'none'; m.innerHTML = ''; } }

/* ───────── Impression d'un exercice (la feuille ne contient que cet exercice) ───────── */
function exoPrint(id) {
  var card = document.getElementById('exo-' + id); if (!card) return;
  card.open = true; card.classList.add('exo-print-target'); document.body.classList.add('exo-printing');
  var done = function () { card.classList.remove('exo-print-target'); document.body.classList.remove('exo-printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  window.print();
}

/* ───────── Actualisation : une publication programmée devient visible sans recharger la page ───────── */
setInterval(function () {
  if (!currentStudent || document.hidden) return;
  var pg = document.querySelector('#eleve-content .page.active'); if (!pg || ['page-gtd', 'page-exercices', 'page-programme', 'page-eleve-accueil'].indexOf(pg.id) < 0) return;
  loadMyExercices().then(function () { if (pg.id !== 'page-eleve-accueil') exoRerender(); }).catch(function () {});
}, 5 * 60 * 1000);
