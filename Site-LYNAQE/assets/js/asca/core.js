/* ═══════════════════════════════════════════
   ASCA — Cœur : navigation par hash, intégration aux modes du site, authentification, accès Firestore.

   INTÉGRATION : ce module s'appuie sur les mécanismes existants (setMode, showPage, firebase, db, escHtml)
   sans les remplacer. Le seul code modifié ailleurs : 1 ligne dans setMode() et showPage() (nav.js) et 1 dans app.js,
   qui appellent ASCA.onMode / ASCA.onPage / ASCA.boot.

   SÉCURITÉ : l'interface ne protège rien. Les droits sont appliqués par firestore.rules (voir docs/asca/).
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA = window.ASCA || {};
  var Routes = A.Routes;
  var Perm = A.Permissions;
  var baseTitle = document.title;

  /** Collections Firestore d'ASCA (préfixe asca-, jamais mélangées aux collections existantes). */
  A.COL = {
    USERS: 'asca-users', CLASSES: 'asca-classes',
    NEWS: 'asca-news', ACTIVITIES: 'asca-activities', INITIATIVES: 'asca-initiatives',
    MEDIA: 'asca-media', RANKINGS: 'asca-public-rankings', AUDIT: 'asca-audit',
    CALENDAR: 'asca-calendar', RESPONSIBILITIES: 'asca-responsibilities', AMBASSADORS: 'asca-ambassadors', EVALUATIONS: 'asca-evaluations', SETTINGS: 'asca-settings',
    REPORTS: 'asca-reports', ANNOUNCEMENTS: 'asca-announcements', MESSAGES: 'asca-messages', PREFS: 'asca-prefs'
  };

  A.state = { booted: false, applying: false, authReady: false, user: null, profile: null, zone: null, module: null };

  /* ───────── Utilitaires ───────── */
  A.esc = function (s) { return (typeof escHtml === 'function') ? escHtml(s == null ? '' : s) : String(s == null ? '' : s); };

  /** N'autorise que des URL https (images/vidéos) : jamais javascript: ni data:. */
  A.safeUrl = function (u) {
    if (typeof u !== 'string') return '';
    u = u.trim();
    if (/^https:\/\//i.test(u)) return u;
    // Émulateur Storage local (tests uniquement) : jamais actif en production (le drapeau n'existe que sur localhost avec ?emulator=1).
    if (typeof ASCA_EMULATOR !== 'undefined' && ASCA_EMULATOR && /^http:\/\/(localhost|127\.0\.0\.1):9199\//.test(u)) return u;
    return '';
  };

  A.fmtDate = function (ts) {
    try {
      var d = ts && ts.toDate ? ts.toDate() : (ts ? new Date(ts) : null);
      if (!d || isNaN(d)) return '';
      return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Dakar' });
    } catch (e) { return ''; }
  };

  function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ' ').trim(); }

  /** Contexte de permission : la classe de l'utilisateur est-elle la classe ambassadrice en cours ? */
  A.ctx = function () {
    var p = A.state.profile, cur = (typeof DB !== 'undefined' && DB.asca) ? DB.asca.current : null, amb = A.state.amb;
    // Désignation de la plateforme (asca-ambassadors, semaine en cours) ; à défaut, donnée existante du site (config/asca).
    if (amb && p) return { isAmbassadrice: !!p.classeId && amb.classeId === p.classeId };
    return { isAmbassadrice: !!(p && p.classeNom && cur && cur.classe && norm(p.classeNom) === norm(cur.classe)) };
  };

  /** Charge la désignation de la semaine en cours pour le cycle de l'utilisateur (données publiques des classes). */
  async function resolveAmbassadrice() {
    A.state.amb = null;
    var p = A.state.profile;
    if (!p || !p.cycle || !p.classeId) return;
    try {
      var s = await db.collection(A.COL.AMBASSADORS).doc(A.Scoring.weekId(new Date()) + '_' + p.cycle).get();
      if (s.exists) A.state.amb = { classeId: s.data().classeId };
    } catch (e) { console.warn('ASCA : désignation indisponible (' + (e.code || e.message) + ')'); }
  }

  /* ───────── Accès Firestore ───────── */
  /** Contenus PUBLICS : uniquement les documents publiés (la règle serveur l'impose aussi). */
  A.fetchPublished = async function (col, opts) {
    opts = opts || {};
    try {
      var q = db.collection(col).where('published', '==', true);
      (opts.where || []).forEach(function (w) { q = q.where(w[0], w[1], w[2]); });
      var s = await q.limit(opts.limit || 50).get();
      return { ok: true, docs: s.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); }) };
    } catch (e) {
      console.warn('ASCA : lecture impossible de ' + col + ' (' + (e.code || e.message) + ')');
      return { ok: false, docs: [], code: e.code || 'error' };
    }
  };

  A.count = async function (col) {
    try { var s = await db.collection(col).get(); return s.size; }
    catch (e) { console.warn('ASCA : comptage impossible de ' + col + ' (' + (e.code || e.message) + ')'); return null; }
  };

  /* ───────── Profil ASCA de l'utilisateur connecté ───────── */
  async function resolveProfile(user) {
    A.state.profile = null;
    if (!user) return;
    try {
      var snap = await db.collection(A.COL.USERS).doc(user.uid).get();
      if (snap.exists) {
        var d = snap.data();
        A.state.profile = {
          uid: user.uid, email: user.email || '', nom: d.nom || '', role: Perm.isKnownRole(d.role) ? d.role : null,
          cycle: d.cycle || null, classeId: d.classeId || null, classeNom: d.classeNom || '', actif: d.actif === true, via: 'asca-users'
        };
        return;
      }
    } catch (e) { console.warn('ASCA : profil indisponible (' + (e.code || e.message) + ')'); }
    // Amorçage : tant qu'aucun profil ASCA n'existe, le Super Admin existant administre ASCA.
    try {
      var u = await db.collection('users').doc(user.uid).get();
      if (u.exists && u.data().role === 'superadmin') {
        A.state.profile = { uid: user.uid, email: user.email || '', nom: 'Super Admin', role: 'admin_asca', cycle: null, classeId: null, classeNom: '', actif: true, via: 'superadmin' };
      }
    } catch (e) { /* pas un compte d'administration : normal pour un élève ou un visiteur */ }
  }

  firebase.auth().onAuthStateChanged(function (user) {
    A.state.user = user;
    resolveProfile(user).then(resolveAmbassadrice).then(function () {
      A.state.authReady = true;
      if (A.state.zone === 'prive' && A.Prive) A.Prive.render(A.state.module);
    });
  });

  /* ───────── Menu « Espace » de la barre supérieure ───────── */
  function menuEls() { return { btn: document.getElementById('btn-espace'), drop: document.getElementById('ms-drop') }; }
  A.closeMenu = function () {
    var m = menuEls(); if (!m.drop) return;
    m.drop.classList.remove('open'); if (m.btn) m.btn.setAttribute('aria-expanded', 'false');
  };
  window.toggleEspaceMenu = function (ev) {
    if (ev) ev.stopPropagation();
    var m = menuEls(); if (!m.drop) return;
    var open = !m.drop.classList.contains('open');
    m.drop.classList.toggle('open', open); m.btn.setAttribute('aria-expanded', String(open));
    if (open) { var first = m.drop.querySelector('.ms-item'); if (first) first.focus(); }
  };
  document.addEventListener('click', function (e) { if (!e.target.closest || !e.target.closest('#ms-espace')) A.closeMenu(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { var m = menuEls(); if (m.drop && m.drop.classList.contains('open')) { A.closeMenu(); if (m.btn) m.btn.focus(); } }
  });

  /* ───────── Navigation ───────── */
  function pushHash(h) {
    var cur = location.hash || '';
    if (cur === h || (h === '#/' && (cur === '' || cur === '#'))) return;
    history.pushState(null, '', h);
  }

  function currentPublicPage() {
    var el = document.querySelector('#mode-public .page.active');
    var id = el ? el.id.replace(/^page-/, '') : 'accueil';
    return Routes.PAGES.indexOf(id) >= 0 ? id : 'accueil';
  }

  function showZone(route) {
    var zone = route.zone || 'accueil';
    A.state.zone = zone; A.state.module = route.module || null;
    ['accueil', 'public', 'prive'].forEach(function (z) {
      var el = document.getElementById('asca-' + z); if (el) el.classList.toggle('active', z === zone);
    });
    var crumb = document.getElementById('asca-crumb-last');
    if (crumb) crumb.textContent = zone === 'public' ? 'Public' : zone === 'prive' ? 'Privé' : 'Accueil';
    document.title = 'ASCA — ' + baseTitle;
    if (zone === 'public' && A.Public) A.Public.render(route.section);
    if (zone === 'prive' && A.Prive) A.Prive.render(route.module);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function apply(route) {
    if (!route) return;
    A.state.applying = true;
    try {
      if (route.mode === 'public') {
        setMode('public');
        var item = document.querySelector('#nav .ni[onclick*="\'' + route.page + '\'"]');
        showPage(route.page, item);
      } else if (route.mode === 'admin') { setMode('admin'); }
      else if (route.mode === 'eleve') { setMode('eleve'); }
      else if (route.mode === 'prof') { setMode('prof'); }
      else if (route.mode === 'asca') { setMode('asca'); showZone(route); }
      if (route.mode !== 'asca') { document.title = baseTitle; if (route.mode === 'public' && window.SEO) SEO.refresh(); }
    } finally { A.state.applying = false; }
  }

  /** Appelé par setMode() (nav.js) à chaque changement de mode. */
  A.onMode = function (m) {
    A.closeMenu();
    if (!A.state.booted || A.state.applying) return;
    if (m === 'asca') {
      var cur = Routes.parse(location.hash);
      if (!cur || cur.mode !== 'asca') { pushHash(Routes.build({ mode: 'asca', zone: 'accueil' })); showZone({ zone: 'accueil' }); }
      return;
    }
    document.title = baseTitle;
    pushHash(Routes.build(m === 'public' ? { mode: 'public', page: currentPublicPage() } : { mode: m }));
  };

  /** Appelé par showPage() (nav.js) : garde l'URL synchronisée avec la page institutionnelle affichée. */
  A.onPage = function (id, scopeId) {
    if (!A.state.booted || A.state.applying || scopeId !== 'mode-public') return;
    if (Routes.PAGES.indexOf(id) >= 0) pushHash(Routes.build({ mode: 'public', page: id }));
  };

  /** Navigation programmatique vers une route ASCA ou autre. */
  A.go = function (route) {
    var h = Routes.build(route);
    if (location.hash === h) apply(route); else location.hash = h; // hashchange → apply
  };

  /** Appelé une fois les données du site chargées (app.js). */
  A.boot = function () {
    A.state.booted = true;
    var r = Routes.parse(location.hash);
    if (r) apply(r);
  };

  window.addEventListener('hashchange', function () {
    if (!A.state.booted) return;
    var r = Routes.parse(location.hash);
    if (r) apply(r);
  });
})();
