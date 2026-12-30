/* ═══════════════════════════════════════════
   VIE SCOLAIRE — GOSCO (Gouvernement scolaire) et ASCO (Assemblée scolaire) : cœur commun
   (l'ASCA, programme d'entretien, n'a aucun lien avec l'ASCO et n'est pas touché.)

   Ce fichier ne protège RIEN : il construit des écrans. Les droits réels sont appliqués par firestore.rules / storage.rules
   (collections « vs- »). Même code pour deux « hôtes » : l'espace privé du coordonnateur (Administration) et l'espace élève
   (président, vice-présidents, ministres, membres).
═══════════════════════════════════════════ */
(function () {
  var VS = window.VS = { modules: {}, state: {} };

  VS.ORGS = {
    gosco: { sigle: 'GOSCO', nom: 'Gouvernement scolaire', ico: 'fa-landmark', col: '#e8a020' },
    asco:  { sigle: 'ASCO',  nom: 'Assemblée scolaire',     ico: 'fa-people-group', col: '#3b82f6' }
  };
  VS.NIVEAUX = { president: 'Président', vp1: 'Premier vice-président', vp2: 'Second vice-président', ministre: 'Ministre', autre: 'Autre fonction' };
  VS.PROG_STATUTS = { non_commence: 'Non commencé', en_cours: 'En cours', partiel: 'Partiellement réalisé', realise: 'Réalisé', en_retard: 'En retard' };
  VS.PRES = { present: 'Présent', absent: 'Absent', retard: 'En retard' };
  VS.ACT_STATUTS = { a_venir: 'À venir', en_cours: 'En cours', terminee: 'Terminée' };
  VS.IDEE_STATUTS = { recue: 'Reçue', en_cours: 'En cours d’examen', traitee: 'Traitée', rejetee: 'Non retenue' };
  /** Fonctions proposées par défaut ; configurables par le coordonnateur (vs-organisations/{org}.fonctions). Seul le `niveau` pilote les droits. */
  VS.DEFAULT_FONCTIONS = [
    { cle: 'president', label: 'Président', niveau: 'president' },
    { cle: 'vp1', label: 'Premier vice-président', niveau: 'vp1' },
    { cle: 'vp2', label: 'Second vice-président', niveau: 'vp2' },
    { cle: 'ministre', label: 'Ministre', niveau: 'ministre', libre: true },
    { cle: 'autre', label: 'Autre fonction', niveau: 'autre', libre: true }
  ];

  /* ───────── Utilitaires ───────── */
  VS.esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var esc = VS.esc;
  VS.nl = function (s) { return esc(s).replace(/\n/g, '<br>'); };
  VS.ts = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
  VS.Timestamp = function (d) { return firebase.firestore.Timestamp.fromDate(d); };
  VS.date = function (t, withTime) {
    var d = t && t.toDate ? t.toDate() : (t instanceof Date ? t : null);
    if (!d) return '—';
    return d.toLocaleString('fr-FR', withTime ? { dateStyle: 'medium', timeStyle: 'short' } : { dateStyle: 'long' });
  };
  VS.ms = function (t) { return t && t.toMillis ? t.toMillis() : (t instanceof Date ? t.getTime() : 0); };
  /** Valeur pour <input type="datetime-local"> (heure locale). */
  VS.toInput = function (t, dateOnly) {
    var d = t && t.toDate ? t.toDate() : (t instanceof Date ? t : null); if (!d) return '';
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    var day = d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
    return dateOnly ? day : day + 'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  };
  VS.fromInput = function (v) { if (!v) return null; var d = new Date(v); return isNaN(d.getTime()) ? null : firebase.firestore.Timestamp.fromDate(d); };
  VS.initials = function (nom) { return String(nom || '?').split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase(); };
  VS.toast = function (msg, bad) { if (typeof toast2 === 'function') toast2(msg, bad ? 'var(--red)' : undefined, bad ? 'fa-circle-xmark' : 'fa-circle-check'); };
  VS.err = function (e) {
    var c = e && e.code || '';
    if (c === 'permission-denied') return 'Action refusée : votre compte n’a pas ce droit pour cette organisation.';
    if (c === 'unavailable') return 'Service momentanément inaccessible : vérifiez votre connexion.';
    return (e && e.message) || 'Erreur inattendue.';
  };
  VS.badge = function (txt, tone) { return '<span class="vs-badge vs-b-' + (tone || 'gray') + '">' + esc(txt) + '</span>'; };
  VS.orgBadge = function (org) { var o = VS.ORGS[org] || { sigle: org }; return '<span class="vs-org vs-org-' + esc(org) + '">' + esc(o.sigle) + '</span>'; };
  VS.progTone = { non_commence: 'gray', en_cours: 'blue', partiel: 'gold', realise: 'green', en_retard: 'red' };
  VS.bar = function (pct) { pct = Math.max(0, Math.min(100, Number(pct) || 0)); return '<div class="vs-bar" role="progressbar" aria-valuenow="' + pct + '" aria-valuemin="0" aria-valuemax="100"><i style="width:' + pct + '%"></i></div>'; };
  VS.loading = function () { return '<div class="vs-state"><i class="fas fa-spinner fa-spin"></i> Chargement…</div>'; };
  VS.empty = function (msg, ico) { return '<div class="vs-state"><i class="fas ' + (ico || 'fa-inbox') + '"></i> ' + esc(msg) + '</div>'; };
  VS.fail = function (e) { return '<div class="p-alert pa-info vs-alert"><i class="fas fa-triangle-exclamation"></i> ' + esc(VS.err(e)) + '</div>'; };

  /* ───────── Boîtes de dialogue ───────── */
  VS.dialog = function (o) {
    var host = document.createElement('div');
    host.className = 'vs-modal';
    host.innerHTML = '<div class="vs-modal-bg" data-x></div><div class="vs-modal-box' + (o.wide ? ' vs-wide' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(o.title || '') + '">' +
      '<div class="vs-modal-head"><strong>' + esc(o.title || '') + '</strong><button type="button" class="vs-x" data-x aria-label="Fermer"><i class="fas fa-xmark"></i></button></div>' +
      '<div class="vs-modal-body">' + (o.body || '') + '</div>' +
      (o.actions ? '<div class="vs-modal-foot">' + o.actions.map(function (a, i) { return '<button type="button" class="' + (a.cls || 'btn-s') + '" data-act="' + i + '">' + a.label + '</button>'; }).join('') + '</div>' : '') +
      '</div>';
    var prevFocus = document.activeElement;
    function close() { if (host.parentNode) host.parentNode.removeChild(host); document.removeEventListener('keydown', onKey, true); document.body.classList.remove('vs-lock'); if (prevFocus && prevFocus.focus) { try { prevFocus.focus(); } catch (e) { /* ignoré */ } } }
    function onKey(e) { if (e.key === 'Escape') { e.stopPropagation(); close(); } }
    host.addEventListener('click', function (e) {
      if (e.target.closest('[data-x]')) return close();
      var b = e.target.closest('[data-act]'); if (!b) return;
      var a = o.actions[+b.getAttribute('data-act')];
      if (a && a.fn) Promise.resolve(a.fn(host, close, b)).catch(function (er) { VS.toast(VS.err(er), true); });
    });
    document.addEventListener('keydown', onKey, true);
    document.body.appendChild(host); document.body.classList.add('vs-lock');
    var f = host.querySelector('input,select,textarea,button:not(.vs-x)'); if (f) try { f.focus(); } catch (e) { /* ignoré */ }
    host.close = close;
    return host;
  };
  VS.confirm = function (msg, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var d = VS.dialog({ title: o.title || 'Confirmation', body: '<p class="vs-p">' + VS.nl(msg) + '</p>', actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); resolve(false); } },
        { label: o.ok || 'Confirmer', cls: o.danger ? 'btn-d' : 'btn-p', fn: function (h, close) { close(); resolve(true); } }
      ] });
      d.addEventListener('click', function (e) { if (e.target.closest('[data-x]')) resolve(false); });
    });
  };
  VS.prompt = function (msg, o) {
    o = o || {};
    return new Promise(function (resolve) {
      var d = VS.dialog({ title: o.title || 'Précision requise', body: '<label class="vs-lbl">' + esc(msg) + '</label><textarea id="vs-prompt" rows="3" maxlength="500"></textarea>', actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); resolve(null); } },
        { label: o.ok || 'Valider', cls: 'btn-p', fn: function (h, close) { var v = h.querySelector('#vs-prompt').value.trim(); if (!v) { VS.toast('Ce champ est obligatoire.', true); return; } close(); resolve(v); } }
      ] });
      d.addEventListener('click', function (e) { if (e.target.closest('[data-x]')) resolve(null); });
    });
  };

  /* ───────── Identité et droits (interface seulement : les règles Firestore font foi) ───────── */
  /** Compte connecté : { uid, nom, kind: 'coord' | 'student' | 'superadmin' | null, orgs: [...] (coordonnateur) }. */
  VS.me = function () {
    var u = firebase.auth().currentUser, a = window.UAuth && UAuth.account;
    if (!u || !a) return null;
    var nom = a.nom || ((a.prenom || '') + ' ' + (a.nomFamille || '')).trim() || u.email || 'Utilisateur';
    if (a.role === 'vie_scolaire') return { uid: u.uid, nom: nom, kind: 'coord', orgs: (a.orgs || []).filter(function (o) { return VS.ORGS[o]; }) };
    if (a.role === 'eleve') return { uid: u.uid, nom: nom, kind: 'student', orgs: [] };
    if (a.role === 'superadmin') return { uid: u.uid, nom: nom, kind: 'superadmin', orgs: [] };
    return null;
  };
  /** Contexte d'un module : organisation, compte, niveau de fonction et capacités. `mb` = fiche vs-membres de l'élève (ou null). */
  VS.ctx = function (org, mb) {
    var me = VS.me() || {}, coord = me.kind === 'coord' && me.orgs.indexOf(org) >= 0, lvl = mb && mb.statut === 'actif' ? mb.niveau : '';
    var c = {
      org: org, uid: me.uid, nom: me.nom, coord: coord, level: coord ? 'coord' : lvl, member: mb || null,
      manage: coord,                                                  // affecter / modifier / terminer les mandats, configurer
      lead: coord || lvl === 'president',                             // activités, informations, nouvelles conversations
      readPv: coord || lvl === 'president' || lvl === 'vp1' || lvl === 'vp2',
      writePv: lvl === 'vp1' || lvl === 'vp2',                        // rédaction des procès-verbaux et des présences
      seeProgs: coord || lvl === 'president' || lvl === 'vp1' || lvl === 'vp2',
      myProg: lvl === 'ministre',                                     // « Mon programme annuel »
      ideas: coord && (org === 'gosco' || (VS.state.accesIdees && VS.state.accesIdees !== 'aucun'))
    };
    return c;
  };

  /* ───────── Accès aux données ───────── */
  VS.col = function (n) { return db.collection(n); };
  /** Horodatages serveur « estimés » tant que l'écriture est en attente : sans cela `lastRead` serait null juste après l'envoi et la conversation redeviendrait « non lue » en boucle. */
  VS.docs = function (snap) { return snap.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data({ serverTimestamps: 'estimate' })); }); };
  /** Requête bornée par la date de publication (les règles comparent `publishAt` à l'heure du SERVEUR). Même mécanisme que le module
   *  Exercices : horloge calée sur le serveur et marges de repli croissantes si l'appareil est en avance. build(Timestamp) → Query. */
  VS.bounded = async function (build) {
    var off = 0;
    try { if (typeof exoSyncClock === 'function') { await exoSyncClock(); off = (typeof ExoNet !== 'undefined' && ExoNet.offset) || 0; } } catch (e) { /* horloge locale */ }
    var margins = [3000, 20000, 5 * 60000, 60 * 60000, 24 * 3600000], last = null;
    for (var i = 0; i < margins.length; i++) {
      try { return await build(firebase.firestore.Timestamp.fromMillis(Date.now() + off - margins[i])).get(); }
      catch (e) { if (e.code !== 'permission-denied') throw e; last = e; }
    }
    throw last;
  };
  VS.members = async function (org) { return VS.docs(await VS.col('vs-membres').where('orgId', '==', org).get()); };
  /** Fiche d'affectation d'un élève (ou null) : lecture directe par identifiant déterministe {org}__{uid}. */
  VS.myMembership = async function (org, uid) {
    try { var s = await VS.col('vs-membres').doc(org + '__' + uid).get(); return s.exists ? Object.assign({ _id: s.id }, s.data()) : null; }
    catch (e) { return null; }
  };
  VS.orgDoc = async function (org) {
    var base = { _id: org, nom: VS.ORGS[org].nom, fonctions: VS.DEFAULT_FONCTIONS, accesIdees: 'aucun' };
    try {
      var s = await VS.col('vs-organisations').doc(org).get();
      if (s.exists) { var d = s.data(); base = Object.assign(base, d); if (!d.fonctions || !d.fonctions.length) base.fonctions = VS.DEFAULT_FONCTIONS; }
    } catch (e) { /* valeurs par défaut */ }
    if (org === 'asco') VS.state.accesIdees = base.accesIdees || 'aucun';
    return base;
  };

  /** Démonte les écouteurs temps réel du module précédent d'un conteneur, puis monte le nouveau. */
  VS.mount = function (el, name, ctx) {
    if (!el) return;
    (el._vsUnsubs || []).forEach(function (f) { try { f(); } catch (e) { /* ignoré */ } });
    el._vsUnsubs = [];
    el._vsToken = (el._vsToken || 0) + 1;
    el.classList.add('vs-root');
    ctx = Object.assign({ onSnap: function (unsub) { el._vsUnsubs.push(unsub); }, token: el._vsToken, el: el, alive: function () { return el._vsToken === ctx.token && document.body.contains(el); } }, ctx);
    ctx.alive = function () { return el._vsToken === ctx.token && document.body.contains(el); };
    var fn = VS.modules[name];
    if (!fn) { el.innerHTML = VS.empty('Module inconnu.'); return; }
    try { fn(el, ctx); } catch (e) { console.error('[Vie scolaire]', name, e); el.innerHTML = VS.fail(e); }
  };
  /** Arrête les écoutes temps réel de l'élément ET de tous les modules montés dedans (sinon un module quitté continuerait, par exemple, à marquer des messages comme lus). */
  VS.unmount = function (el) {
    if (!el) return;
    [el].concat([].slice.call(el.querySelectorAll('.vs-root'))).forEach(function (n) {
      (n._vsUnsubs || []).forEach(function (f) { try { f(); } catch (e) { /* ignoré */ } }); n._vsUnsubs = []; n._vsToken = (n._vsToken || 0) + 1;
    });
  };

  /** Nombre de messages non lus (temps réel) pour les organisations données : appelle cb(total, parOrg). Retourne la fonction d'arrêt. */
  VS.watchUnread = function (orgs, uid, cb) {
    var per = {}, unsubs = [];
    orgs.forEach(function (org) {
      try {
        unsubs.push(VS.col('vs-conversations').where('orgId', '==', org).where('participants', 'array-contains', uid).onSnapshot(function (snap) {
          per[org] = VS.docs(snap).filter(function (c) { return VS.isUnread(c, uid); }).length;
          cb(Object.keys(per).reduce(function (t, k) { return t + per[k]; }, 0), per);
        }, function () { per[org] = 0; }));
      } catch (e) { /* ignoré */ }
    });
    return function () { unsubs.forEach(function (f) { try { f(); } catch (e) { /* ignoré */ } }); };
  };
  VS.isUnread = function (c, uid) {
    if (!c.lastMessageAt || c.lastMessageBy === uid) return false;
    var seen = c.lastRead && c.lastRead[uid];
    return !seen || VS.ms(c.lastMessageAt) > VS.ms(seen);
  };
})();
