/* ═══════════════════════════════════════════
   ASCA PRIVÉ — accessible uniquement après authentification (Firebase Authentication, session partagée avec le site).
   Phase 1 : accès, menu par rôle, tableau de bord réel. Les autres modules sont annoncés honnêtement « à venir » :
   aucun faux bouton, aucune donnée fictive.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA;
  var Perm = A.Permissions;
  var esc = A.esc;
  var W = A.Workflow;

  var ACTION_FR = { read: 'Lecture', create: 'Création', update: 'Modification', delete: 'Suppression', validate: 'Validation', publish: 'Publication', archive: 'Archivage', admin: 'Administration' };
  var SCOPE_FR = { all: 'Tout le programme', cycle: 'Son cycle', classe: 'Sa classe', own: 'Ses propres données' };
  var COND_FR = { ambassadrice: 'si sa classe est la classe ambassadrice' };
  var PHASES = [
    { n: 1, t: 'Structure du site, accès et tableau de bord', done: true },
    { n: 2, t: 'Utilisateurs, classes, calendrier, évaluations et classements', done: true },
    { n: 3, t: 'Rapports, initiatives, messagerie, annonces, notifications (envoi hors site : plus tard)', done: true },
    { n: 4, t: 'Galerie, archives, statistiques et espace public enrichi', done: true },
    { n: 5, t: 'Journal d’audit, paramètres, sécurité et tests finaux', done: true }
  ];

  var seq = 0;

  function root() { return document.getElementById('asca-prive'); }
  function paint(html) { var r = root(); if (r) r.innerHTML = html; }
  function notice(kind, icon, title, text, extra) {
    return '<div class="asca-gate"><div class="asca-gate-card ' + kind + '"><div class="asca-gate-ico"><i class="fas ' + icon + '"></i></div>' +
      '<h2>' + esc(title) + '</h2>' + (text ? '<p>' + esc(text) + '</p>' : '') + (extra || '') + '</div></div>';
  }

  /* ───────── Écrans d'accès ───────── */
  function viewLogin(msg) {
    return '<div class="asca-gate"><form class="asca-gate-card" id="asca-login" novalidate>' +
      '<div class="asca-gate-ico"><i class="fas fa-lock"></i></div>' +
      '<h2>ASCA Privé</h2><p>Espace réservé aux utilisateurs autorisés du programme. Aucune inscription libre : les comptes sont créés par le Super Administrateur ASCA.</p>' +
      '<div class="asca-alert" id="asca-login-err" role="alert"' + (msg ? '' : ' hidden') + '>' + esc(msg || '') + '</div>' +
      '<label for="asca-id">Adresse e-mail</label>' +
      '<input id="asca-id" type="email" required placeholder="adresse@exemple.com" autocomplete="username">' +
      '<label for="asca-pin">Mot de passe</label>' +
      '<input id="asca-pin" type="password" required placeholder="••••••••" autocomplete="current-password">' +
      '<button type="submit" class="asca-btn" id="asca-login-btn"><i class="fas fa-arrow-right-to-bracket"></i> Se connecter</button>' +
      '<div class="asca-fineprint"><a href="#" id="asca-forgot">Mot de passe oublié ?</a> Un e-mail de réinitialisation vous sera envoyé.<br>Votre session est partagée avec les autres espaces du site LYNAQE.</div>' +
      '</form></div>';
  }

  function viewDenied() {
    var p = A.state.profile;
    var why = p && !p.actif ? 'Ce compte ASCA est désactivé.' : p && !p.role ? 'Le rôle de ce compte n’est pas reconnu.' : 'Ce compte n’appartient pas à l’espace ASCA.';
    return notice('denied', 'fa-ban', 'Accès refusé', why + ' Si vous pensez qu’il s’agit d’une erreur, contactez les responsables ASCA.',
      '<button type="button" class="asca-btn" id="asca-logout"><i class="fas fa-right-from-bracket"></i> Se déconnecter</button>');
  }

  function bindLogin() {
    var f = document.getElementById('asca-login'); if (!f) return;
    var fg = document.getElementById('asca-forgot');
    if (fg) fg.addEventListener('click', function (ev) { ev.preventDefault(); UAuth.forgot('asca-id', 'asca-login-err'); });
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      UAuth.submitLogin({ id: 'asca-id', pin: 'asca-pin', err: 'asca-login-err', btn: 'asca-login-btn' });
    });
  }

  function bindLogout() {
    var b = document.getElementById('asca-logout');
    if (b) b.addEventListener('click', function () { firebase.auth().signOut(); });
  }

  /* ───────── Modules ───────── */
  function viewSoon(mod, role, ctx) {
    var rows = Perm.whoCan(mod.id).map(function (w) {
      var acts = w.actions.map(function (a) { return ACTION_FR[a]; }).join(', ');
      var cond = w.when ? Object.keys(w.when).map(function (k) { return ACTION_FR[k] + ' ' + (COND_FR[w.when[k]] || ''); }).join(' ; ') : '';
      return '<tr' + (w.role === role ? ' class="me"' : '') + '><td><strong>' + esc(w.label) + '</strong>' + (w.role === role ? ' <span class="asca-chip">vous</span>' : '') + '</td><td>' + esc(SCOPE_FR[w.scope]) + '</td><td>' + esc(acts) + '</td><td>' + esc(cond) + '</td></tr>';
    }).join('');
    return '<h2>' + esc(mod.label) + '</h2><p class="asca-lead">' + esc(mod.desc) + '</p>' +
      '<div class="asca-soon"><i class="fas fa-hammer"></i><div><strong>Module à venir</strong> — prévu en phase ' + mod.phase + ' du développement. Aucune donnée n’est saisie ni affichée ici pour l’instant.</div></div>' +
      '<h3>Qui y accède (matrice des permissions)</h3>' +
      '<div class="asca-table-wrap"><table class="asca-table"><thead><tr><th>Rôle</th><th>Périmètre</th><th>Droits</th><th>Condition</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="asca-note">Ces droits décrivent l’interface ; l’application réelle est faite par les règles de sécurité du serveur.</p>';
  }

  function viewDashboard(p, ctx) {
    var cur = (typeof DB !== 'undefined' && DB.asca) ? DB.asca.current : null;
    var mods = Perm.modulesFor(p.role, ctx);
    var impl = mods.filter(function (m) { return Perm.IMPLEMENTED[m.id]; }).length;
    var canClasses = Perm.can(p.role, 'classes', 'read', ctx), canUsers = Perm.can(p.role, 'users', 'read', ctx);
    var cards = '' +
      '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-award"></i> Classe ambassadrice</div><div class="asca-stat-v" id="asca-amb-v">' + (cur ? esc(cur.classe) : '—') + '</div><div class="asca-stat-s" id="asca-amb-s">' + (cur ? esc(cur.semaine) : 'Aucune désignée') + '</div></div>' +
      (canClasses ? '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-school"></i> Classes enregistrées</div><div class="asca-stat-v" id="asca-n-classes">…</div><div class="asca-stat-s">programme ASCA</div></div>' : '') +
      (canUsers ? '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-users"></i> Comptes ASCA</div><div class="asca-stat-v" id="asca-n-users">…</div><div class="asca-stat-s">tous rôles confondus</div></div>' : '') +
      (p.role === 'admin_asca' ? '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-clipboard-check"></i> Évaluations à valider</div><div class="asca-stat-v" id="asca-n-pending">…</div><div class="asca-stat-s">soumises par les surveillants</div></div>' : '') +
      (Perm.can(p.role, 'notifications', 'read', ctx) ? '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-bell"></i> Nouveautés</div><div class="asca-stat-v" id="asca-n-notif">…</div><div class="asca-stat-s"><a href="#/espace/asca/prive/notifications">depuis votre dernière visite</a></div></div>' : '') +
      '<div class="asca-stat"><div class="asca-stat-l"><i class="fas fa-layer-group"></i> Modules accessibles</div><div class="asca-stat-v">' + mods.length + '</div><div class="asca-stat-s">dont ' + impl + ' actif' + (impl > 1 ? 's' : '') + '</div></div>';

    var hyp = (p.role === 'admin_asca') ? '<details class="asca-details"><summary>Hypothèses de travail à valider par la Direction</summary><ul>' +
      Perm.HYPOTHESES.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></details>' : '';

    return '<h2>Tableau de bord</h2><div class="asca-stats">' + cards + '</div>' +
      '<div class="asca-two">' +
      '<section class="asca-panel"><h3>Votre accès</h3><dl class="asca-dl">' +
      '<dt>Rôle</dt><dd>' + esc(Perm.ROLES[p.role].label) + '</dd>' +
      '<dt>Périmètre</dt><dd>' + esc(SCOPE_FR[Perm.ROLES[p.role].scope]) + '</dd>' +
      (p.cycle ? '<dt>Cycle</dt><dd>' + esc(p.cycle) + '</dd>' : '') +
      (p.classeNom ? '<dt>Classe</dt><dd>' + esc(p.classeNom) + (ctx.isAmbassadrice ? ' <span class="asca-chip">ambassadrice</span>' : '') + '</dd>' : '') +
      (p.via === 'superadmin' ? '<dt>Origine</dt><dd>Super Admin du site (administration ASCA par défaut)</dd>' : '') +
      '</dl></section>' +
      '<section class="asca-panel"><h3>Avancement de la plateforme</h3><ol class="asca-phases">' +
      PHASES.map(function (ph) { return '<li class="' + (ph.done ? 'done' : '') + '"><i class="fas ' + (ph.done ? 'fa-circle-check' : 'fa-circle') + '"></i> <span><strong>Phase ' + ph.n + '</strong> — ' + esc(ph.t) + '</span></li>'; }).join('') +
      '</ol></section></div>' + hyp;
  }

  function fillCount(col, elId, mine) {
    return A.count(col).then(function (n) {
      var el = document.getElementById(elId);
      if (el && mine === seq) el.textContent = n == null ? '—' : n; // « — » = indisponible (jamais un faux zéro)
    });
  }

  function fillCounts(p, ctx, mine) {
    var jobs = [];
    if (Perm.can(p.role, 'classes', 'read', ctx)) jobs.push(fillCount(A.COL.CLASSES, 'asca-n-classes', mine));
    if (Perm.can(p.role, 'users', 'read', ctx)) jobs.push(fillCount(A.COL.USERS, 'asca-n-users', mine));
    if (p.role === 'admin_asca') jobs.push(A.Data.list(A.COL.EVALUATIONS, [['status', '==', 'soumise']], 500).then(function (l) { var el = document.getElementById('asca-n-pending'); if (el && mine === seq) el.textContent = l.length; }).catch(function () { var el = document.getElementById('asca-n-pending'); if (el && mine === seq) el.textContent = '—'; }));
    // Désignations de la plateforme pour la semaine en cours (elles priment sur l'ancienne donnée du site).
    jobs.push(A.fetchPublished(A.COL.AMBASSADORS, { where: [['weekId', '==', A.Scoring.weekId(new Date())]] }).then(function (r) {
      var v = document.getElementById('asca-amb-v'), s = document.getElementById('asca-amb-s');
      if (!r.docs.length || !v || mine !== seq) return;
      var docs = r.docs.sort(function (a, b) { return String(a.cycle).localeCompare(b.cycle); });
      v.innerHTML = docs.map(function (d) { return esc(d.classeNom); }).join(' · ');
      s.textContent = docs.map(function (d) { return (d.cycle === 'lycee' ? 'Lycée' : 'Collège'); }).join(' · ') + ' — ' + A.Scoring.weekId(new Date());
    }));
    if (Perm.can(p.role, 'notifications', 'read', ctx) && A.Modules && A.Modules.notifications) {
      jobs.push(A.Modules.notifications.load(p, ctx).then(function (r) { var el = document.getElementById('asca-n-notif'); if (el && mine === seq) el.textContent = W.countNew(r.feed); })
        .catch(function () { var el = document.getElementById('asca-n-notif'); if (el && mine === seq) el.textContent = '—'; }));
    }
    return Promise.all(jobs); // en parallèle : un refus lent sur une collection ne retarde pas l'autre
  }

  function viewShell(p, moduleId, ctx) {
    var mods = Perm.modulesFor(p.role, ctx);
    var id = moduleId || 'dashboard';
    var mod = Perm.getModule(id);
    var body;
    if (!mod) body = '<h2>Module introuvable</h2><p class="asca-lead">Ce module n’existe pas.</p>';
    else if (!Perm.can(p.role, id, 'read', ctx)) body = '<h2>' + esc(mod.label) + '</h2>' + notice('denied', 'fa-ban', 'Accès non autorisé', 'Votre rôle ne donne pas accès à ce module.');
    else if (id === 'dashboard') body = viewDashboard(p, ctx);
    else if (A.Modules && A.Modules[id]) body = '<div id="asca-mod"><div class="asca-loading"><i class="fas fa-spinner fa-spin"></i> Chargement…</div></div>';
    else body = viewSoon(mod, p.role, ctx);

    var menu = mods.map(function (m) {
      return '<a href="#/espace/asca/prive/' + m.id + '"' + (m.id === id ? ' class="active" aria-current="page"' : '') + '><i class="fas ' + m.icon + '"></i><span>' + esc(m.label) + '</span>' +
        (Perm.IMPLEMENTED[m.id] ? '' : '<em>bientôt</em>') + '</a>';
    }).join('');

    return '<div class="asca-shell"><div class="asca-mbar"></div>' +
      '<aside class="asca-side" aria-label="Navigation ASCA Privé">' +
      '<div class="asca-user"><div class="asca-avatar" aria-hidden="true">' + esc((p.nom || '?').trim().charAt(0).toUpperCase()) + '</div>' +
      '<div><div class="asca-user-n">' + esc(p.nom || '') + '</div><div class="asca-user-r">' + esc(Perm.ROLES[p.role].label) + '</div></div></div>' +
      '<nav class="asca-menu">' + menu + '</nav>' +
      '<button type="button" class="asca-logout" id="asca-logout"><i class="fas fa-right-from-bracket"></i> Se déconnecter</button>' +
      '<div class="asca-fineprint">La déconnexion s’applique à tous les espaces du site.</div>' +
      '</aside><main class="asca-main" id="asca-main" tabindex="-1">' + body + '</main></div>';
  }

  /** Charge un module réel dans #asca-mod. Chaque rendu crée un nouvel élément (donc de nouveaux écouteurs) : aucun cumul. */
  async function loadModule(id, p, ctx, mine) {
    var M = A.Modules[id];
    async function draw() {
      var el = document.createElement('div'); el.className = 'asca-mod-inner';
      try { el.innerHTML = await M.render(p, ctx); }
      catch (e) { console.warn('ASCA : module ' + id + ' indisponible (' + (e.code || e.message) + ')'); el.innerHTML = notice('denied', 'fa-triangle-exclamation', 'Module indisponible', A.Data ? A.Data.explain(e) : 'Erreur de chargement.'); }
      var box = document.getElementById('asca-mod');
      if (!box || mine !== seq) return; // l'utilisateur a changé de page entre-temps
      box.replaceChildren(el);
      if (M.bind && el.querySelector('*')) { try { M.bind(el, p, ctx, draw); } catch (e) { console.warn('ASCA : liaison du module ' + id, e); } }
    }
    await draw();
  }

  A.Prive = {
    render: function (moduleId) {
      var s = A.state, mine = ++seq;
      if (!root()) return;
      if (window.PrivNav) PrivNav.unmount('asca');   // le menu latéral mobile est reconstruit avec la page
      if (!s.authReady) { paint('<div class="asca-gate"><div class="asca-loading"><i class="fas fa-spinner fa-spin"></i> Vérification de votre session…</div></div>'); return; }
      if (!s.user) { paint(viewLogin()); bindLogin(); return; }
      var p = s.profile;
      if (!p || !p.actif || !p.role) { paint(viewDenied()); bindLogout(); return; }
      var ctx = A.ctx();
      paint(viewShell(p, moduleId, ctx));
      bindLogout();
      var shell = root().querySelector('.asca-shell');
      if (window.PrivNav && shell) PrivNav.mount({ key: 'asca', root: shell, bar: shell.querySelector('.asca-mbar'), panel: shell.querySelector('.asca-side'), item: '.asca-menu a', label: 'Navigation ASCA' });
      if (!moduleId || moduleId === 'dashboard') fillCounts(p, ctx, mine);
      else if (A.Modules && A.Modules[moduleId] && Perm.can(p.role, moduleId, 'read', ctx)) loadModule(moduleId, p, ctx, mine);
    }
  };
})();
