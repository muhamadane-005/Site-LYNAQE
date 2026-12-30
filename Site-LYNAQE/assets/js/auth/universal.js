/* ═══════════════════════════════════════════
   AUTHENTIFICATION — côté navigateur (Firebase Authentication, e-mail + code, plan gratuit Spark)
   Un seul système pour tous les espaces : adresse e-mail + code.
     • Super Administrateur : code PIN de 4 chiffres. Firebase exige 6 caractères au minimum : le navigateur préfixe donc le PIN
       saisi avec « LYNAQE-PIN- » avant de l'envoyer à Firebase Authentication (le PIN n'est jamais transmis seul).
     • Autres espaces (administration, professeur, élève, ASCA) : mot de passe habituel.
       Règle unique : une saisie de EXACTEMENT 4 chiffres est un PIN ; toute autre saisie est un mot de passe.
   Le rôle vient TOUJOURS du profil users/{uid} (écrit par le Super Administrateur seul, voir firestore.rules) : l'utilisateur ne le
   choisit jamais et le navigateur ne fait foi de rien. Ce fichier n'est qu'une commodité d'affichage ; la protection réelle est
   appliquée par les règles de sécurité Firestore/Storage.
   LIMITES ASSUMÉES (pas de serveur) : le blocage de 60 s après 3 essais est appliqué par ce navigateur ; il décourage un usage
   courant mais ne remplace pas une protection serveur (un script peut appeler Firebase directement, qui applique alors sa propre
   limite générale). Un PIN de 4 chiffres ne offre que 10 000 combinaisons : préférez un mot de passe fort pour les comptes sensibles.
═══════════════════════════════════════════ */
(function () {
  var PIN_PREFIX = 'LYNAQE-PIN-';
  var IDLE_MS = 30 * 60 * 1000;          // déconnexion après 30 min d'inactivité
  var ABSOLUTE_MS = 12 * 60 * 60 * 1000; // durée maximale d'une session : 12 h
  var T0_KEY = 'uauth_t0', LOCK_KEY = 'uauth_lock';
  var MAX_TRIES = 3, LOCK_MS = 60 * 1000;

  var ROLE_LABEL = {
    superadmin: 'Super Administrateur', administration: 'Administration', prof: 'Professeur', eleve: 'Élève', asca: 'ASCA',
    galerie: 'Responsable Galerie', lecon: 'Responsable Leçon de vie', gtd: 'Responsable de groupe GTD', vie_scolaire: 'Coordonnateur Vie scolaire', asca_contenu: 'Superadministrateur ASCA'
  };
  var ESPACE_LABEL = { ADMINISTRATION: 'Administration', PROFESSEURS: 'Professeurs', ELEVES: 'Élèves', ASCA: 'ASCA' };
  /* Espace de chaque rôle (jamais choisi par l'utilisateur). Les rôles hérités (galerie, lecon, gtd) restent dans l'administration. */
  var ROLE_SPACE = { superadmin: 'ADMINISTRATION', administration: 'ADMINISTRATION', galerie: 'ADMINISTRATION', lecon: 'ADMINISTRATION', gtd: 'ADMINISTRATION', vie_scolaire: 'ADMINISTRATION', asca_contenu: 'ADMINISTRATION', prof: 'PROFESSEURS', eleve: 'ELEVES', asca: 'ASCA' };

  var U = window.UAuth = { PIN_PREFIX: PIN_PREFIX, ROLE_LABEL: ROLE_LABEL, ESPACE_LABEL: ESPACE_LABEL, ROLE_SPACE: ROLE_SPACE, user: null, session: null, account: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  U.esc = esc;

  /** PIN trop simple pour être choisi : 0000, chiffres identiques, suites. */
  U.weakPin = function (p) {
    if (!/^[0-9]{4}$/.test(p)) return true;
    if (p === '0000' || /^(\d)\1{3}$/.test(p)) return true;
    var d = p.split('').map(Number);
    return d.every(function (x, i) { return i === 0 || x === d[i - 1] + 1; }) || d.every(function (x, i) { return i === 0 || x === d[i - 1] - 1; });
  };

  /** Secret envoyé à Firebase : 4 chiffres = PIN préfixé ; sinon mot de passe tel quel. */
  U.secretFor = function (raw) { raw = String(raw == null ? '' : raw); return /^[0-9]{4}$/.test(raw) ? PIN_PREFIX + raw : raw; };

  /* ───────── Messages ───────── */
  var MSG = {
    'auth/invalid-credential': 'Adresse e-mail ou code incorrect.', 'auth/wrong-password': 'Adresse e-mail ou code incorrect.', 'auth/user-not-found': 'Adresse e-mail ou code incorrect.',
    'auth/invalid-login-credentials': 'Adresse e-mail ou code incorrect.', 'auth/invalid-email': 'Adresse e-mail invalide.',
    'auth/user-disabled': 'Ce compte est désactivé. Contactez l’administration.',
    'auth/too-many-requests': 'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
    'auth/network-request-failed': 'Connexion impossible : vérifiez votre réseau et réessayez.',
    'auth/requires-recent-login': 'Pour cette opération, reconnectez-vous puis réessayez.',
    'auth/weak-password': 'Le nouveau code est trop court (6 caractères au minimum pour un mot de passe).',
    'auth/email-already-in-use': 'Cette adresse e-mail est déjà utilisée par un autre compte.',
    'lynaqe/no-profile': 'Ce compte n’a pas de profil dans la plateforme. Contactez l’administration.',
    'lynaqe/inactive': 'Ce compte est désactivé. Contactez l’administration.',
    'lynaqe/unknown-role': 'Le rôle de ce compte n’est pas reconnu. Contactez l’administration.',
    'permission-denied': 'Action refusée par les règles de sécurité : votre compte n’a pas le droit d’effectuer cette opération.',
    'unavailable': 'Service Firebase momentanément inaccessible : vérifiez votre connexion puis réessayez.',
    'unauthenticated': 'Votre session a expiré : reconnectez-vous.'
  };
  function lynaqeError(code, message) { var e = new Error(message || MSG[code] || 'Une erreur est survenue.'); e.code = code; return e; }
  /** Message lisible pour l'utilisateur ; les pannes techniques restent génériques. */
  U.explain = function (e) {
    var c = (e && e.code) || '';
    if (MSG[c]) return MSG[c];
    if (/^lynaqe\/(locked|invalid|duplicate|forbidden)$/.test(c)) return e.message;
    if (c && /^(unavailable|deadline-exceeded)$/.test(c)) return MSG.unavailable;
    if (/network|failed to fetch|timeout/i.test(String((e && e.message) || ''))) return MSG['auth/network-request-failed'];
    return 'Une erreur est survenue. Réessayez.';
  };

  /** Un refus « permission-denied » est-il celui de Firestore/Storage ? */
  U.isDenied = function (e) { var c = (e && e.code) || ''; return c === 'permission-denied' || c === 'storage/unauthorized' || /insufficient permissions/i.test(String((e && e.message) || '')); };

  /** Explique POURQUOI un refus a eu lieu, en relisant le profil du compte connecté (users/{uid}, toujours lisible par son titulaire).
      Retourne { cause, message } ; `cause` ∈ no-session | profile-unreadable | no-profile | inactive | role | rules-mismatch.
      Les détails techniques sont écrits dans la console du navigateur (jamais masqués). */
  U.diagnose = async function (e, op) {
    var user = firebase.auth().currentUser, info = { op: op || '', code: (e && e.code) || '', message: String((e && e.message) || ''), uid: user ? user.uid : null, email: user ? user.email : null };
    var out;
    if (!user) out = { cause: 'no-session', message: 'Votre session a expiré ou n’existe plus : reconnectez-vous puis réessayez.' };
    else {
      var acc = await loadAccount(user);
      info.profileState = U.accountState; info.role = acc && acc.role; info.actif = acc && acc.actif;
      if (U.accountState === 'error') out = { cause: 'profile-unreadable', message: 'Votre profil (users/' + user.uid + ') ne peut pas être lu : les règles de sécurité publiées sur Firebase sont probablement obsolètes ou absentes. Le propriétaire du projet doit les redéployer (firebase deploy --only firestore:rules).' };
      else if (!acc) out = { cause: 'no-profile', message: 'Votre compte est connecté mais n’a pas de profil users/' + user.uid + ' : sans profil, Firebase refuse toute écriture. Le profil (role, actif) doit être créé dans la collection users.' };
      else if (!U.isActif(acc.actif)) out = { cause: 'inactive', message: 'Votre profil est marqué inactif (actif = ' + JSON.stringify(acc.actif) + '). Seul `true` (ou l’absence du champ) est accepté : corrigez le champ actif de users/' + user.uid + '.' };
      else if (!ROLE_SPACE[acc.role]) out = { cause: 'role', message: 'Le rôle de votre profil (' + JSON.stringify(acc.role) + ') n’est pas reconnu. Valeurs attendues : superadmin, administration, prof, eleve, asca, vie_scolaire.' };
      else if (acc.role !== 'superadmin' && acc.role !== 'administration') out = { cause: 'role', message: 'Votre rôle (' + (ROLE_LABEL[acc.role] || acc.role) + ') ne donne pas le droit d’effectuer cette opération : elle est réservée à l’administration ou au Super Administrateur.' };
      else out = { cause: 'rules-mismatch', message: 'Votre profil est correct (rôle ' + acc.role + ', actif) mais Firebase a quand même refusé l’opération : les règles publiées sur Firebase ne correspondent pas à celles du projet. Redéployez-les : firebase deploy --only firestore:rules (puis storage:rules si besoin).' };
    }
    info.cause = out.cause;
    console.error('[LYNAQE] Refus Firebase — diagnostic :', info, e);
    return out;
  };

  /** Message lisible pour n'importe quelle erreur (Auth, Firestore, Storage) ; pour un refus de permission, fait le diagnostic ci-dessus. */
  U.explainAsync = async function (e, op) {
    if (U.isDenied(e)) { try { return (await U.diagnose(e, op)).message; } catch (e2) { return MSG['permission-denied']; } }
    console.error('[LYNAQE] Erreur Firebase' + (op ? ' (' + op + ')' : '') + ' :', e);
    return U.explain(e);
  };

  /* ───────── Blocage temporaire (60 s après 3 essais erronés) — appliqué par CE navigateur ───────── */
  function lockRead() { try { return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function lockWrite(o) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(o)); } catch (e) { /* stockage indisponible : pas de blocage local */ } }
  /** Secondes restantes avant de pouvoir réessayer (0 = aucun blocage). */
  U.lockLeft = function () { var s = lockRead(); return s.until && s.until > Date.now() ? Math.ceil((s.until - Date.now()) / 1000) : 0; };
  function lockFail() {
    var s = lockRead(); if (s.until && s.until <= Date.now()) s = {};
    s.n = (s.n || 0) + 1;
    if (s.n >= MAX_TRIES) s = { n: 0, until: Date.now() + LOCK_MS };
    lockWrite(s);
  }
  function lockClear() { try { localStorage.removeItem(LOCK_KEY); } catch (e) { /* ignoré */ } }
  U._lockReset = lockClear;   // tests

  /* ───────── Profil du compte : users/{uid} ───────── */
  async function loadAccount(user) {
    user = user || firebase.auth().currentUser; U.account = null; U.accountState = 'error';
    if (!user || typeof db === 'undefined') return null;
    try {
      var s = await db.collection('users').doc(user.uid).get();
      U.account = s.exists ? Object.assign({ uid: user.uid, email: user.email || '' }, s.data()) : null;
      U.accountState = s.exists ? 'ok' : 'missing';
    } catch (e) { U.account = null; U.accountState = 'error'; }
    return U.account;
  }
  U.loadAccount = loadAccount;
  /** Même lecture que les règles Firestore (`get('actif', true) == true`) : champ absent ou `true` = actif ; toute autre valeur (false, null, "true"…) = refusé. */
  U.isActif = function (v) { return v === undefined || v === true; };
  function sessionOf(acc) { return acc ? { uid: acc.uid, role: acc.role || null, espace: ROLE_SPACE[acc.role] || null, actif: U.isActif(acc.actif) } : null; }

  /* ───────── Connexion ───────── */
  /** Connexion e-mail + code. Refuse (et déconnecte) un compte sans profil, désactivé ou de rôle inconnu. */
  U.signIn = async function (email, raw) {
    await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.SESSION);   // session liée à l'onglet : fermée avec lui
    var cred = await firebase.auth().signInWithEmailAndPassword(String(email).trim().toLowerCase(), U.secretFor(raw));
    var acc = await loadAccount(cred.user), why = !acc ? 'lynaqe/no-profile' : !U.isActif(acc.actif) ? 'lynaqe/inactive' : !ROLE_SPACE[acc.role] ? 'lynaqe/unknown-role' : '';
    if (why) { await firebase.auth().signOut(); throw lynaqeError(why); }
    U.session = sessionOf(acc);
    try { sessionStorage.setItem(T0_KEY, String(Date.now())); } catch (e) { /* stockage indisponible : durée absolue non appliquée */ }
    return { role: acc.role, espace: U.session.espace, uid: acc.uid };
  };

  /** Espace dans lequel conduire un utilisateur : jamais choisi par lui. */
  U.goSpace = function (espace) {
    if (typeof setMode !== 'function') return;
    if (espace === 'PROFESSEURS') setMode('prof');
    else if (espace === 'ELEVES') setMode('eleve');
    else if (espace === 'ASCA') { setMode('asca'); if (location.hash.indexOf('#/espace/asca/prive') !== 0) location.hash = '#/espace/asca/prive'; }
    else setMode('admin');
  };

  /** Garde d'espace : mode vers lequel conduire un utilisateur connecté qui ouvre l'espace d'un autre (ou null). */
  var MODE_OF = { ADMINISTRATION: 'admin', PROFESSEURS: 'prof', ELEVES: 'eleve', ASCA: 'asca' }, WANT = { admin: 'ADMINISTRATION', prof: 'PROFESSEURS', eleve: 'ELEVES', asca: 'ASCA' };
  U.guard = function (m) {
    var s = U.session; if (!s || !s.espace || !WANT[m] || s.espace === WANT[m]) return null;
    if (s.role === 'superadmin' && (m === 'admin' || m === 'asca')) return null;            // le Super Administrateur administre aussi ASCA
    if (m === 'asca' && !/\/prive/.test(location.hash)) return null;                        // la zone « ASCA Public » reste ouverte à tous
    return MODE_OF[s.espace] || null;
  };

  /** Saisie : adresse e-mail (minuscules) et code (aucune limite : un PIN fait 4 chiffres, un mot de passe davantage). */
  U.prepareInputs = function (idEl, pinEl) {
    if (idEl) { idEl.setAttribute('type', 'email'); idEl.setAttribute('autocomplete', 'username'); idEl.setAttribute('autocapitalize', 'none'); idEl.setAttribute('spellcheck', 'false'); idEl.removeAttribute('maxlength'); }
    if (pinEl) { pinEl.setAttribute('autocomplete', 'current-password'); pinEl.removeAttribute('maxlength'); pinEl.removeAttribute('inputmode'); }
  };
  U.togglePin = function (inputId, iconId) {
    var inp = document.getElementById(inputId), ico = document.getElementById(iconId); if (!inp) return;
    inp.type = inp.type === 'password' ? 'text' : 'password';
    if (ico) ico.className = inp.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
  };

  var lockTimer = null;
  /** Soumission d'un formulaire de connexion (tous les espaces appellent ceci : même comportement partout). */
  U.submitLogin = async function (o) {
    var idEl = document.getElementById(o.id), pinEl = document.getElementById(o.pin), errEl = document.getElementById(o.err), btn = document.getElementById(o.btn);
    var show = function (m) { if (errEl) { errEl.style.display = 'block'; errEl.hidden = false; errEl.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + esc(m); } };
    var clear = function () { if (errEl) { errEl.style.display = 'none'; errEl.hidden = true; errEl.innerHTML = ''; } };
    clear(); if (lockTimer) { clearInterval(lockTimer); lockTimer = null; }
    var email = idEl ? idEl.value.trim().toLowerCase() : '', raw = pinEl ? pinEl.value : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || !raw) return show('Saisissez votre adresse e-mail et votre code (PIN de 4 chiffres ou mot de passe).');
    var left = U.lockLeft();
    if (left) {
      var tick = function () { var l = U.lockLeft(); if (!l) { clearInterval(lockTimer); lockTimer = null; clear(); if (btn) btn.disabled = false; return; } show('Trop d’essais erronés. Réessayez dans ' + l + ' s.'); };
      if (btn) btn.disabled = true; tick(); lockTimer = setInterval(tick, 1000); return;
    }
    var label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connexion…'; }
    try {
      var r = await U.signIn(email, raw);
      lockClear(); if (pinEl) pinEl.value = '';
      U.goSpace(r.espace);
    } catch (e) {
      if (/^auth\/(invalid-credential|wrong-password|user-not-found|invalid-login-credentials)$/.test(e && e.code)) {
        lockFail();
        var l2 = U.lockLeft();
        show(l2 ? 'Trop d’essais erronés. Réessayez dans ' + l2 + ' s.' : U.explain(e));
        if (l2 && btn) { btn.disabled = true; lockTimer = setInterval(function () { var l = U.lockLeft(); if (!l) { clearInterval(lockTimer); lockTimer = null; clear(); btn.disabled = false; } else show('Trop d’essais erronés. Réessayez dans ' + l + ' s.'); }, 1000); }
      } else show(U.explain(e));
      if (pinEl) pinEl.value = '';
    } finally { if (btn && !lockTimer) { btn.disabled = false; btn.innerHTML = label; } else if (btn) btn.innerHTML = label; }
  };

  /** « Mot de passe oublié » : e-mail de réinitialisation de Firebase (message neutre : on ne révèle jamais si l'adresse existe). */
  U.forgot = async function (idId, errId) {
    var idEl = document.getElementById(idId), errEl = document.getElementById(errId), email = idEl ? idEl.value.trim().toLowerCase() : '';
    var show = function (m, ok) { if (errEl) { errEl.style.display = 'block'; errEl.hidden = false; errEl.className = (errEl.className || '').replace(/\s*\bok\b/, '') + (ok ? ' ok' : ''); errEl.innerHTML = '<i class="fas ' + (ok ? 'fa-circle-check' : 'fa-circle-exclamation') + '"></i> ' + esc(m); } };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return show('Saisissez d’abord votre adresse e-mail ci-dessus.');
    try { await firebase.auth().sendPasswordResetEmail(email); } catch (e) { if (e && e.code === 'auth/network-request-failed') return show(U.explain(e)); /* autres erreurs : réponse neutre */ }
    show('Si un compte existe pour cette adresse, un e-mail de réinitialisation vient d’être envoyé. Sans boîte e-mail, demandez la réinitialisation à l’administration.', true);
  };

  /* ───────── Déconnexion, expiration, surveillance du compte ───────── */
  U.logout = function (message) {
    return firebase.auth().signOut().then(function () { if (message && typeof toast2 === 'function') toast2(message, 'var(--red)'); });
  };
  var lastAct = Date.now(), idleTimer = null;
  function touch() { lastAct = Date.now(); }
  function startIdle() {
    if (idleTimer) return;
    lastAct = Date.now();
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(function (ev) { window.addEventListener(ev, touch, { passive: true }); });
    idleTimer = setInterval(function () {
      var t0 = 0; try { t0 = Number(sessionStorage.getItem(T0_KEY)) || 0; } catch (e) { /* ignoré */ }
      if (!t0) { try { sessionStorage.setItem(T0_KEY, String(Date.now())); } catch (e) { /* ignoré */ } t0 = Date.now(); }
      if (Date.now() - lastAct > IDLE_MS) U.logout('Session expirée par inactivité : reconnectez-vous.');
      else if (Date.now() - t0 > ABSOLUTE_MS) U.logout('Session expirée : reconnectez-vous.');
    }, 20000);
  }
  function stopIdle() {
    if (!idleTimer) return;
    clearInterval(idleTimer); idleTimer = null;
    ['mousemove', 'keydown', 'click', 'touchstart', 'scroll'].forEach(function (ev) { window.removeEventListener(ev, touch); });
  }
  U._idleCheck = function () { lastAct = 0; };   // pour les tests : force l'expiration au prochain contrôle

  /* Surveillance du profil : un compte désactivé ou dont le rôle change est déconnecté aussitôt (les règles refusent déjà ses lectures). */
  var unsubWatch = null;
  function startWatch(uid, role) {
    stopWatch();
    if (typeof db === 'undefined') return;
    try {
      unsubWatch = db.collection('users').doc(uid).onSnapshot(function (s) {
        if (s.metadata.hasPendingWrites || !U.session) return;       // seul l'état confirmé par le serveur compte
        var d = s.exists ? s.data() : null;
        if (!d || !U.isActif(d.actif) || d.role !== role) U.logout('Votre accès a été modifié ou désactivé : reconnectez-vous.');
      }, function () { /* lecture refusée : les règles font foi */ });
    } catch (e) { /* ignoré */ }
  }
  function stopWatch() { if (unsubWatch) { try { unsubWatch(); } catch (e) { /* ignoré */ } unsubWatch = null; } }

  firebase.auth().onAuthStateChanged(async function (user) {
    U.user = user;
    if (!user) { U.session = null; U.account = null; stopIdle(); stopWatch(); try { sessionStorage.removeItem(T0_KEY); } catch (e) { /* ignoré */ } fire(); return; }
    var acc = await loadAccount(user);
    if (firebase.auth().currentUser !== user) return;                // l'utilisateur a changé pendant la lecture
    var okAcc = acc && U.isActif(acc.actif) && ROLE_SPACE[acc.role];
    U.session = okAcc ? sessionOf(acc) : null;
    if (okAcc) { startIdle(); startWatch(user.uid, acc.role); } else { stopIdle(); stopWatch(); }
    fire();
    // Compte sans profil, désactivé ou de rôle inconnu : session fermée (inscription publique impossible à bloquer sur Spark ;
    // les règles refusent déjà tout à un tel compte). Une simple panne réseau, elle, ne déconnecte personne.
    if (!okAcc && U.accountState !== 'error') firebase.auth().signOut();
  });
  function fire() { try { document.dispatchEvent(new CustomEvent('uauth:session', { detail: U.session })); } catch (e) { /* ignoré */ } }

  /* ───────── « Mon compte » : adresse e-mail, rôle, changement de code (commun à tous les espaces) ───────── */
  var seq = 0;
  U.mountSecurity = async function (box) {
    if (!box) return;
    var mine = ++seq, p = 'sec' + mine;
    box.innerHTML = '<div class="uauth-sec"><div class="p-title" style="margin-bottom:6px">Mon compte</div><div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div></div>';
    var acc = U.account || await loadAccount(); if (mine !== seq) return;
    var u = firebase.auth().currentUser;
    if (!u || !acc) { box.innerHTML = '<div class="uauth-sec"><div class="p-title">Mon compte</div><p class="uauth-note">Connectez-vous pour gérer votre compte.</p></div>'; return; }
    var sa = acc.role === 'superadmin';
    var pw = function (key, label, ac, ph) { return '<div class="al-field"><label><i class="fas fa-lock"></i> ' + label + '</label><div class="al-pwrap"><input type="password" id="' + p + '-' + key + '" autocomplete="' + ac + '" placeholder="' + ph + '"><button class="al-eye" type="button" data-eye="' + p + '" aria-label="Afficher ou masquer"><i class="fas fa-eye"></i></button></div></div>'; };
    var hint = sa ? 'Un code PIN de 4 chiffres (évitez 0000, 1111, 1234…) ou un mot de passe de 8 caractères au moins.' : 'Un mot de passe de 8 caractères au moins.';
    box.innerHTML = '<div class="uauth-sec">' +
      '<div class="p-title" style="margin-bottom:6px">Mon compte</div><div class="p-sub">Votre adresse de connexion et votre code</div>' +
      '<div class="uauth-card"><h3><i class="fas fa-id-badge"></i> Mon adresse de connexion</h3>' +
      '<div class="uauth-idrow"><code class="uauth-id" id="' + p + '-id">' + esc(u.email || acc.email || '') + '</code></div>' +
      '<div class="uauth-meta">' + esc(ROLE_LABEL[acc.role] || acc.role) + ' · espace ' + esc(ESPACE_LABEL[ROLE_SPACE[acc.role]] || '—') + '</div>' +
      '<p class="uauth-note">Votre adresse e-mail est votre identifiant. Seul le Super Administrateur crée les comptes.</p></div>' +
      '<div class="uauth-card"><h3><i class="fas fa-key"></i> Modifier mon ' + (sa ? 'code (PIN ou mot de passe)' : 'mot de passe') + '</h3><div id="' + p + '-err" class="al-err" role="alert"></div>' +
      pw('old', 'Code ou mot de passe actuel', 'current-password', '') + pw('new', 'Nouveau ' + (sa ? 'code' : 'mot de passe'), 'new-password', '') + pw('conf', 'Confirmer le nouveau ' + (sa ? 'code' : 'mot de passe'), 'new-password', '') +
      '<p class="uauth-note">' + hint + '</p>' +
      '<button class="al-btn" id="' + p + '-go" type="button"><i class="fas fa-floppy-disk"></i> Enregistrer</button></div>' +
      '</div>';
    var q = function (k) { return document.getElementById(p + '-' + k); };
    box.querySelectorAll('[data-eye="' + p + '"]').forEach(function (b) { b.addEventListener('click', function () { var inp = b.parentNode.querySelector('input'), show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.firstChild.className = show ? 'fas fa-eye-slash' : 'fas fa-eye'; }); });
    q('go').addEventListener('click', async function () {
      var err = q('err'), btn = q('go'), label = btn.innerHTML;
      var show = function (m, ok) { err.style.display = 'block'; err.className = 'al-err' + (ok ? ' ok' : ''); err.innerHTML = '<i class="fas ' + (ok ? 'fa-circle-check' : 'fa-circle-exclamation') + '"></i> ' + esc(m); };
      err.style.display = 'none'; err.innerHTML = '';
      var o = q('old').value, n = q('new').value, c = q('conf').value;
      if (!o) return show('Saisissez votre code ou mot de passe actuel.');
      var isPin = /^[0-9]{4}$/.test(n);
      if (isPin && !sa) return show('Un code de 4 chiffres est réservé au Super Administrateur : choisissez un mot de passe d’au moins 8 caractères.');
      if (isPin && U.weakPin(n)) return show('Ce code PIN est trop simple (0000, chiffres identiques ou suite) : choisissez-en un autre.');
      if (!isPin && n.length < 8) return show('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      if (n !== c) return show('La confirmation ne correspond pas au nouveau code.');
      if (n === o) return show('Le nouveau code doit être différent de l’actuel.');
      btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enregistrement…';
      try {
        var cu = firebase.auth().currentUser;
        await cu.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(cu.email, U.secretFor(o)));
        await cu.updatePassword(U.secretFor(n));
        ['old', 'new', 'conf'].forEach(function (k) { q(k).value = ''; });
        show('Modification enregistrée.', true);
      } catch (e) { show(U.explain(e)); } finally { btn.disabled = false; btn.innerHTML = label; }
    });
  };
})();
