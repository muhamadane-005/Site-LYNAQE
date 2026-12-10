/* ═══════════════════════════════════════════
   AUTHENTIFICATION CENTRALISÉE — côté navigateur
   Un seul système pour tous les espaces : identifiant (8 caractères) + code PIN (4 chiffres).
   Le navigateur n'a AUCUN secret : le PIN est vérifié exclusivement par les Cloud Functions (authLogin), qui renvoient un
   jeton de session Firebase. Le rôle et l'espace viennent du serveur ; l'utilisateur ne les choisit jamais.
   Ce fichier n'est qu'une COMMODITÉ d'affichage : toute protection est appliquée par le serveur (fonctions + règles).
═══════════════════════════════════════════ */
(function () {
  var REGION = 'europe-west1';
  var IDLE_MS = 30 * 60 * 1000;          // déconnexion après 30 min d'inactivité
  var ABSOLUTE_MS = 12 * 60 * 60 * 1000; // durée maximale d'une session : 12 h
  var T0_KEY = 'uauth_t0';

  var ROLE_LABEL = {
    SUPER_ADMIN: 'Super Administrateur général', SUPER_ADMIN_ASCA: 'Super Administrateur ASCA', ELEVE: 'Élève', PROFESSEUR: 'Professeur',
    RESPONSABLE_CLASSE: 'Responsable de classe', SURVEILLANT: 'Surveillant', RESPONSABLE_GALERIE: 'Responsable Galerie',
    RESPONSABLE_LECON: 'Responsable Leçon de vie', RESPONSABLE_GTD: 'Responsable de groupe GTD'
  };
  var ESPACE_LABEL = { ADMINISTRATION: 'Administration', PROFESSEURS: 'Professeurs', ELEVES: 'Élèves', ASCA: 'ASCA' };

  var U = window.UAuth = { REGION: REGION, ROLE_LABEL: ROLE_LABEL, ESPACE_LABEL: ESPACE_LABEL, user: null, session: null, account: null };

  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  U.esc = esc;

  /** PIN trop simple pour être choisi (miroir de la règle du serveur, qui fait foi) : 0000, chiffres identiques, suites. */
  U.weakPin = function (p) {
    if (!/^[0-9]{4}$/.test(p)) return true;
    if (p === '0000' || /^(\d)\1{3}$/.test(p)) return true;
    var d = p.split('').map(Number);
    return d.every(function (x, i) { return i === 0 || x === d[i - 1] + 1; }) || d.every(function (x, i) { return i === 0 || x === d[i - 1] - 1; });
  };

  /* ───────── Appels aux Cloud Functions ───────── */
  var fns = null;
  function functionsApp() {
    if (!fns) {
      fns = firebase.app().functions(REGION);
      if (typeof ASCA_EMULATOR !== 'undefined' && ASCA_EMULATOR) fns.useEmulator('localhost', 5001);
    }
    return fns;
  }
  /** Adresse de l'API portable (sans Cloud Functions) si elle est configurée (firebase.config.js), sinon ''. */
  function apiUrl() { return (typeof LYNAQE_API_URL !== 'undefined' && LYNAQE_API_URL) ? String(LYNAQE_API_URL).replace(/\/+$/, '') : ''; }
  /** Réveille l'hébergeur gratuit de l'API (mis en veille après inactivité) dès l'ouverture d'une page : la connexion ne subit pas le démarrage à froid. */
  (function warmUp() { var b = apiUrl(); if (!b) return; try { fetch(b.replace(/\/api$/, '') + '/healthz', { mode: 'no-cors', cache: 'no-store' }).catch(function () {}); } catch (e) { /* sans effet */ } })();
  /** Erreur au même format que celles des Cloud Functions (code « functions/… », details) : le reste du code n'a rien à savoir du transport. */
  function apiError(status, message, details) {
    var e = new Error(message || 'Une erreur est survenue.');
    e.code = 'functions/' + String(status || 'INTERNAL').toLowerCase().replace(/_/g, '-'); e.details = details;
    return e;
  }
  U.call = function (name, data) {
    var base = apiUrl();
    if (!base) return functionsApp().httpsCallable(name)(data || {}).then(function (r) { return r.data; });
    var cu = firebase.auth().currentUser;
    return (cu ? cu.getIdToken() : Promise.resolve('')).then(function (tok) {
      var headers = { 'Content-Type': 'application/json' }; if (tok) headers.Authorization = 'Bearer ' + tok;
      return fetch(base + '/' + name, { method: 'POST', headers: headers, body: JSON.stringify({ data: data || {} }), cache: 'no-store' });
    }).then(function (res) {
      return res.json().catch(function () { return null; });
    }, function (e) { throw apiError('UNAVAILABLE', String((e && e.message) || 'Failed to fetch')); }).then(function (j) {
      if (j && j.error) throw apiError(j.error.status, j.error.message, j.error.details);
      if (j && j.result !== undefined) return j.result;
      throw apiError('INTERNAL', 'Réponse inattendue du service.');
    });
  };
  /** Message lisible : les messages du serveur sont déjà rédigés pour l'utilisateur ; les pannes techniques restent génériques. */
  U.explain = function (e) {
    var c = (e && e.code) || '', m = String((e && e.message) || '').replace(/\s*\[\d{3}\]\s*$/, '');
    if (c === 'functions/internal' || c === 'functions/unavailable' || c === 'functions/deadline-exceeded' || /network|failed to fetch|timeout/i.test(m)) return 'Service momentanément indisponible. Vérifiez votre connexion et réessayez.';
    if (c === 'functions/not-found') return 'Le service d’authentification n’est pas encore disponible. Contactez l’administration.';
    return m && !/^INTERNAL$/i.test(m) ? m : 'Une erreur est survenue. Réessayez.';
  };
  var detailsOf = function (e) { return (e && e.details && typeof e.details === 'object') ? e.details : {}; };

  /**
   * Appel d'une opération SENSIBLE (administration des comptes) :
   *  • si le serveur exige une réauthentification (compte privilégié), le PIN est redemandé puis l'appel est rejoué une fois ;
   *  • si le serveur signale une session révoquée (compte désactivé, PIN modifié ailleurs…), l'utilisateur est déconnecté aussitôt.
   */
  U.callSensitive = async function (name, data) {
    try { return await U.call(name, data); }
    catch (e) {
      var d = detailsOf(e);
      if (d.logout) { U.logout('Votre session n’est plus valide : reconnectez-vous.'); throw e; }
      if (!d.reauth) throw e;
      await U.askReauth();                                 // lève une erreur si l'utilisateur annule ou se trompe
      try { return await U.call(name, data); }
      catch (e2) { if (detailsOf(e2).logout) U.logout('Votre session n’est plus valide : reconnectez-vous.'); throw e2; }
    }
  };
  /** Fenêtre de confirmation du PIN (réauthentification). */
  U.askReauth = function () {
    return new Promise(function (resolve, reject) {
      var old = document.getElementById('uauth-reauth'); if (old) old.remove();
      var o = document.createElement('div'); o.id = 'uauth-reauth'; o.className = 'uauth-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'ur-title');
      o.innerHTML = '<div class="uauth-box"><div class="al-icon-w"><div class="al-icon"><i class="fas fa-user-lock"></i></div></div>' +
        '<div class="al-title" id="ur-title">Confirmez votre code PIN</div>' +
        '<div class="al-sub">Cette opération est sensible : saisissez de nouveau votre code PIN pour la confirmer.</div>' +
        '<div id="ur-err" class="al-err" role="alert"></div>' +
        '<div class="al-field"><label for="ur-pin"><i class="fas fa-key"></i> Code PIN (4 chiffres)</label><input type="password" id="ur-pin" inputmode="numeric" maxlength="4" autocomplete="current-password" placeholder="••••"></div>' +
        '<button class="al-btn" id="ur-go" type="button"><i class="fas fa-check"></i> Confirmer</button>' +
        '<div class="al-sep" style="cursor:pointer" id="ur-cancel">Annuler</div></div>';
      document.body.appendChild(o);
      var pin = document.getElementById('ur-pin'), err = document.getElementById('ur-err'), go = document.getElementById('ur-go');
      pin.addEventListener('input', function () { var v = pin.value.replace(/\D/g, '').slice(0, 4); if (v !== pin.value) pin.value = v; });
      pin.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') go.click(); });
      document.getElementById('ur-cancel').addEventListener('click', function () { o.remove(); reject(new Error('Opération annulée.')); });
      go.addEventListener('click', async function () {
        err.style.display = 'none'; err.innerHTML = '';
        if (!/^[0-9]{4}$/.test(pin.value)) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> Saisissez votre code PIN (4 chiffres).'; return; }
        var label = go.innerHTML; go.disabled = true; go.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Vérification…';
        try { await U.call('authReauth', { pin: pin.value }); o.remove(); resolve(true); }
        catch (e) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + esc(U.explain(e)); pin.value = ''; go.disabled = false; go.innerHTML = label; if (detailsOf(e).logout) { o.remove(); U.logout('Votre session n’est plus valide : reconnectez-vous.'); reject(e); } }
      });
      setTimeout(function () { pin.focus(); }, 50);
    });
  };

  /* ───────── Connexion ───────── */
  U.signIn = async function (identifiant, pin) {
    var r = await U.call('authLogin', { identifiant: identifiant, pin: pin });
    await firebase.auth().setPersistence(firebase.auth.Auth.Persistence.SESSION);   // session liée à l'onglet : fermée avec lui
    await firebase.auth().signInWithCustomToken(r.token);
    try { sessionStorage.setItem(T0_KEY, String(Date.now())); } catch (e) { /* stockage indisponible : durée absolue non appliquée */ }
    return r;
  };

  /** Espace dans lequel conduire un utilisateur : jamais choisi par lui. */
  U.goSpace = function (espace) {
    if (typeof setMode !== 'function') return;
    if (espace === 'PROFESSEURS') setMode('prof');
    else if (espace === 'ELEVES') setMode('eleve');
    else if (espace === 'ASCA') { setMode('asca'); if (location.hash.indexOf('#/espace/asca/prive') !== 0) location.hash = '#/espace/asca/prive'; }
    else setMode('admin');
  };

  /** Garde d'espace : retourne le mode vers lequel conduire un utilisateur connecté qui ouvre l'espace d'un autre (ou null). */
  var MODE_OF = { ADMINISTRATION: 'admin', PROFESSEURS: 'prof', ELEVES: 'eleve', ASCA: 'asca' }, WANT = { admin: 'ADMINISTRATION', prof: 'PROFESSEURS', eleve: 'ELEVES', asca: 'ASCA' };
  U.guard = function (m) {
    var s = U.session; if (!s || s.pending || !s.espace || !WANT[m] || s.espace === WANT[m]) return null;
    if (s.role === 'SUPER_ADMIN' && (m === 'admin' || m === 'asca')) return null;          // le Super Administrateur général administre aussi ASCA
    if (m === 'asca' && !/\/prive/.test(location.hash)) return null;                        // la zone « ASCA Public » reste ouverte à tous
    return MODE_OF[s.espace] || null;
  };

  /** Saisie : identifiant en majuscules/chiffres (8), PIN en chiffres (4). */
  U.prepareInputs = function (idEl, pinEl) {
    if (idEl) {
      idEl.setAttribute('maxlength', '8'); idEl.setAttribute('autocapitalize', 'characters'); idEl.setAttribute('autocomplete', 'username'); idEl.setAttribute('spellcheck', 'false');
      idEl.addEventListener('input', function () { var v = idEl.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (v !== idEl.value) idEl.value = v; });
    }
    if (pinEl) {
      pinEl.setAttribute('maxlength', '4'); pinEl.setAttribute('inputmode', 'numeric'); pinEl.setAttribute('autocomplete', 'current-password');
      pinEl.addEventListener('input', function () { var v = pinEl.value.replace(/\D/g, '').slice(0, 4); if (v !== pinEl.value) pinEl.value = v; });
    }
  };
  U.togglePin = function (inputId, iconId) {
    var inp = document.getElementById(inputId), ico = document.getElementById(iconId); if (!inp) return;
    inp.type = inp.type === 'password' ? 'text' : 'password';
    if (ico) ico.className = inp.type === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
  };

  /** Soumission d'un formulaire de connexion (les trois espaces appellent ceci : même comportement partout). */
  U.submitLogin = async function (o) {
    var idEl = document.getElementById(o.id), pinEl = document.getElementById(o.pin), errEl = document.getElementById(o.err), btn = document.getElementById(o.btn);
    var show = function (m) { if (errEl) { errEl.style.display = 'block'; errEl.hidden = false; errEl.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + esc(m); } };
    if (errEl) { errEl.style.display = 'none'; errEl.hidden = true; errEl.innerHTML = ''; }
    var id = idEl ? idEl.value.trim().toUpperCase() : '', pin = pinEl ? pinEl.value : '';
    if (!/^[A-Z0-9]{8}$/.test(id) || !/^[0-9]{4}$/.test(pin)) return show('Saisissez votre identifiant (8 caractères) et votre code PIN (4 chiffres).');
    var label = btn ? btn.innerHTML : '';
    if (btn) { btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Connexion…'; }
    try {
      var r = await U.signIn(id, pin);
      if (pinEl) pinEl.value = '';
      if (!r.mustChange) U.goSpace(r.espace);   // sinon l'écran de configuration de sécurité s'affiche (voir plus bas) : rien d'autre n'est accessible
    } catch (e) {
      show(U.explain(e)); if (pinEl) pinEl.value = '';
    } finally { if (btn) { btn.disabled = false; btn.innerHTML = label; } }
  };

  /* ───────── Déconnexion et expiration de session ───────── */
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

  /* ───────── Session (jeton) + surveillance du compte ───────── */
  var unsubWatch = null, holdWatch = 0;
  /** Suspend la surveillance pendant NOS PROPRES changements d'accès (le serveur incrémente la version avant que le nouveau jeton n'arrive). */
  U.holdWatch = function (on) { holdWatch += on ? 1 : -1; if (holdWatch < 0) holdWatch = 0; if (!holdWatch) checkWatch(lastDoc); };
  var lastDoc = null;
  function checkWatch(d) {
    lastDoc = d;
    if (holdWatch || !d || !U.session || U.session.pending) return;
    if (d.actif === false || (d.securityVersion !== undefined && U.session.sv !== undefined && Number(d.securityVersion) !== Number(U.session.sv))) {
      U.logout('Votre accès a été modifié ou désactivé : reconnectez-vous.');
    }
  }
  function startWatch(uid) {
    stopWatch();
    if (typeof db === 'undefined') return;
    try { unsubWatch = db.collection('comptes').doc(uid).onSnapshot(function (s) { if (s.exists && !s.metadata.hasPendingWrites) checkWatch(s.data()); }, function () { /* lecture refusée : ignoré */ }); /* jamais sur une écriture LOCALE en attente (refusée ensuite par les règles) : seul l'état confirmé par le serveur compte */ } catch (e) { /* ignoré */ }
  }
  function stopWatch() { if (unsubWatch) { try { unsubWatch(); } catch (e) { /* ignoré */ } unsubWatch = null; } lastDoc = null; }

  async function readSession(user) {
    try {
      var t = await user.getIdTokenResult(), c = t.claims;
      U.session = { uid: user.uid, role: c.role || null, espace: c.espace || null, pending: c.pc === true, sv: c.sv };
    } catch (e) { U.session = { uid: user.uid, role: null, espace: null, pending: false, sv: undefined }; }
  }
  // Le jeton peut être renouvelé sans changement d'utilisateur (connexion avec le même uid, actualisation) : on relit toujours ses revendications.
  firebase.auth().onIdTokenChanged(async function (user) { if (user) { await readSession(user); checkWatch(lastDoc); } });
  firebase.auth().onAuthStateChanged(async function (user) {
    U.user = user;
    if (!user) { U.session = null; U.account = null; hideForced(); stopIdle(); stopWatch(); try { sessionStorage.removeItem(T0_KEY); } catch (e) { /* ignoré */ } fire(); return; }
    await readSession(user);
    if (U.session.pending) { showForced(); } else { hideForced(); startIdle(); }
    startWatch(user.uid);
    loadAccount().then(fire); fire();
  });
  function fire() { try { document.dispatchEvent(new CustomEvent('uauth:session', { detail: U.session })); } catch (e) { /* ignoré */ } }

  async function loadAccount() {
    var u = firebase.auth().currentUser; U.account = null;
    if (!u || typeof db === 'undefined') return null;
    try { var s = await db.collection('comptes').doc(u.uid).get(); U.account = s.exists ? Object.assign({ uid: u.uid }, s.data()) : null; } catch (e) { U.account = null; }
    return U.account;
  }
  U.loadAccount = loadAccount;

  /* ───────── Première connexion / PIN temporaire : configuration de sécurité OBLIGATOIRE (tous les rôles) ───────── */
  function hideForced() { var o = document.getElementById('uauth-force'); if (o) o.remove(); document.documentElement.classList.remove('uauth-locked'); }
  function showForced() {
    if (document.getElementById('uauth-force')) return;
    var sa = U.session && U.session.role === 'SUPER_ADMIN';
    var o = document.createElement('div'); o.id = 'uauth-force'; o.className = 'uauth-ov'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-labelledby', 'uf-title');
    o.innerHTML = '<div class="uauth-box">' +
      '<div class="al-icon-w"><div class="al-icon"><i class="fas fa-shield-halved"></i></div></div>' +
      '<div class="al-title" id="uf-title">' + (sa ? 'Sécurisez votre compte' : 'Configuration de sécurité') + '</div>' +
      '<div class="al-sub">' + (sa ? 'Pour votre première connexion, remplacez l’identifiant et le code PIN temporaires par les vôtres. Les valeurs temporaires ne fonctionneront plus ensuite.'
        : 'C’est votre première connexion (ou votre accès vient d’être réinitialisé) : choisissez un <strong>code PIN personnel</strong> de 4 chiffres. Le code temporaire <strong>0000</strong> ne fonctionnera plus ensuite, et vous ne pouvez accéder à rien d’autre avant d’avoir terminé.') + '</div>' +
      '<div id="uf-err" class="al-err" role="alert"></div>' +
      '<div class="al-field"><label><i class="fas fa-key"></i> Code PIN actuel (temporaire)</label><input type="password" id="uf-old" inputmode="numeric" maxlength="4" autocomplete="current-password" placeholder="4 chiffres"></div>' +
      (sa ? '<div class="al-field"><label><i class="fas fa-user"></i> Nouvel identifiant (8 caractères : lettres majuscules et chiffres)</label><input type="text" id="uf-id" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="Ex : K7M2QX9P"></div>' : '') +
      '<div class="al-field"><label><i class="fas fa-lock"></i> Nouveau code PIN personnel</label><div class="al-pwrap"><input type="password" id="uf-new" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="4 chiffres"><button class="al-eye" type="button" id="uf-eye" aria-label="Afficher ou masquer"><i class="fas fa-eye" id="uf-eye-ico"></i></button></div></div>' +
      '<div class="al-field"><label><i class="fas fa-lock"></i> Confirmer le nouveau code PIN</label><input type="password" id="uf-conf" inputmode="numeric" maxlength="4" autocomplete="new-password" placeholder="4 chiffres"></div>' +
      '<div class="uauth-note" style="margin:-4px 0 10px">Évitez les codes trop simples (0000, 1111, 1234…) : ils sont refusés.</div>' +
      '<button class="al-btn" id="uf-go" type="button"><i class="fas fa-check"></i> Valider et continuer</button>' +
      '<div class="al-sep" style="cursor:pointer" id="uf-out"><i class="fas fa-right-from-bracket"></i> Se déconnecter</div></div>';
    document.body.appendChild(o); document.documentElement.classList.add('uauth-locked');
    var digits = function (el) { el.addEventListener('input', function () { var v = el.value.replace(/\D/g, '').slice(0, 4); if (v !== el.value) el.value = v; }); };
    ['uf-old', 'uf-new', 'uf-conf'].forEach(function (i) { digits(document.getElementById(i)); });
    var idEl = document.getElementById('uf-id'); if (idEl) idEl.addEventListener('input', function () { var v = idEl.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (v !== idEl.value) idEl.value = v; });
    document.getElementById('uf-eye').addEventListener('click', function () {
      var t = document.getElementById('uf-new').type === 'password' ? 'text' : 'password';
      ['uf-old', 'uf-new', 'uf-conf'].forEach(function (i) { document.getElementById(i).type = t; });
      document.getElementById('uf-eye-ico').className = t === 'password' ? 'fas fa-eye' : 'fas fa-eye-slash';
    });
    document.getElementById('uf-out').addEventListener('click', function () { U.logout(); });
    document.getElementById('uf-go').addEventListener('click', async function () {
      var err = document.getElementById('uf-err'), btn = document.getElementById('uf-go');
      var show = function (m) { err.style.display = 'block'; err.innerHTML = '<i class="fas fa-circle-exclamation"></i> ' + esc(m); };
      err.style.display = 'none'; err.innerHTML = '';
      var old = document.getElementById('uf-old').value, nw = document.getElementById('uf-new').value, cf = document.getElementById('uf-conf').value, nid = idEl ? idEl.value : '';
      if (!/^[0-9]{4}$/.test(old)) return show('Saisissez votre code PIN actuel (4 chiffres).');
      if (sa && !/^[A-Z0-9]{8}$/.test(nid)) return show('Le nouvel identifiant doit contenir exactement 8 caractères : lettres majuscules et chiffres.');
      if (!/^[0-9]{4}$/.test(nw)) return show('Le nouveau code PIN doit contenir exactement 4 chiffres.');
      if (U.weakPin(nw)) return show('Ce code PIN est trop simple (0000, chiffres identiques ou suite) : choisissez-en un autre.');
      if (nw !== cf) return show('La confirmation ne correspond pas au nouveau code PIN.');
      var label = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enregistrement…';
      U.holdWatch(true);
      try {
        var r = sa ? await U.call('authChangeCredentials', { ancien: old, nouvelIdentifiant: nid, nouveauPin: nw, confirmation: cf })
                   : await U.call('authChangePin', { ancien: old, nouveau: nw, confirmation: cf });
        // Session renouvelée sans l'état « en attente » : on repasse par une déconnexion pour que les espaces (qui lisent le profil à
        // chaque connexion) se reconstruisent avec les nouveaux droits — se reconnecter avec le même uid ne les relancerait pas.
        var espace = (U.session && U.session.espace) || 'ADMINISTRATION';
        await firebase.auth().signOut(); await firebase.auth().signInWithCustomToken(r.token);
        try { sessionStorage.setItem(T0_KEY, String(Date.now())); } catch (e) { /* ignoré */ }
        hideForced(); if (typeof toast2 === 'function') toast2('✅ Votre accès est sécurisé.');
        U.goSpace(espace);
      } catch (e) { show(U.explain(e)); btn.disabled = false; btn.innerHTML = label; }
      finally { U.holdWatch(false); }
    });
    setTimeout(function () { var f = document.getElementById('uf-old'); if (f) f.focus(); }, 50);
  }

  /* ───────── Paramètres de sécurité (commun à tous les espaces) ───────── */
  var seq = 0;
  var JOURNAL_LABEL = {
    'connexion_privilegie': 'Connexion', 'connexion_apres_echecs': 'Connexion après des échecs', 'echec_connexion': 'Tentative de connexion échouée', 'echec_connexion_privilegie': 'Tentative de connexion échouée',
    'pin.modification': 'Code PIN modifié', 'pin.premiere_connexion': 'Code PIN personnel choisi', 'pin.reinitialisation': 'Code PIN réinitialisé par l’administration', 'identifiant.regeneration': 'Nouvel identifiant attribué',
    'compte.creation': 'Compte créé', 'compte.desactivation': 'Compte désactivé', 'compte.reactivation': 'Compte réactivé', 'compte.modification': 'Profil modifié', 'compte.deblocage': 'Compte débloqué',
    'identifiants.modification_super_admin': 'Identifiant et code PIN modifiés', 'reauthentification': 'Code PIN confirmé pour une opération sensible', 'alerte.verrouillage_adresse': 'Blocage temporaire après des échecs',
    'alerte.tentatives_distribuees': 'Tentatives suspectes depuis plusieurs adresses', 'alerte.nouvelle_adresse_privilegie': 'Connexion depuis une nouvelle adresse', 'compte.recuperation_urgence': 'Accès récupérés par l’opérateur'
  };
  /** Historique personnel : les dernières opérations de sécurité du compte (jamais de PIN, jamais d'adresse en clair). */
  async function historyHTML(uid) {
    try {
      var s = await db.collection('auth-journal').where('targetUid', '==', uid).orderBy('at', 'desc').limit(12).get();
      if (s.empty) return '<p class="uauth-note">Aucun événement enregistré pour le moment.</p>';
      return '<ul class="uauth-hist">' + s.docs.map(function (d) {
        var x = d.data(), dt = x.at && x.at.toDate ? x.at.toDate().toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '—';
        return '<li class="' + esc(x.level || 'info') + '"><span>' + esc(dt) + '</span> ' + esc(JOURNAL_LABEL[x.action] || x.action) + '</li>';
      }).join('') + '</ul>';
    } catch (e) { return '<p class="uauth-note">Historique indisponible pour le moment.</p>'; }
  }
  U.JOURNAL_LABEL = JOURNAL_LABEL;

  /** Affiche la rubrique « Paramètres de sécurité » dans un conteneur : identifiant, modification du PIN, historique. */
  U.mountSecurity = async function (box) {
    if (!box) return;
    var mine = ++seq, p = 'sec' + mine;
    box.innerHTML = '<div class="uauth-sec"><div class="p-title" style="margin-bottom:6px">Paramètres de sécurité</div><div class="loading-msg"><i class="fas fa-spinner fa-spin"></i> Chargement…</div></div>';
    var acc = await loadAccount(); if (mine !== seq) return;
    var sa = U.session && U.session.role === 'SUPER_ADMIN';
    var id = acc ? acc.identifiant : '';
    var hist = acc ? await historyHTML(acc.uid) : ''; if (mine !== seq) return;
    var pw = function (key, label, ac) { return '<div class="al-field"><label><i class="fas fa-lock"></i> ' + label + '</label><div class="al-pwrap"><input type="password" id="' + p + '-' + key + '" inputmode="numeric" maxlength="4" autocomplete="' + ac + '" placeholder="4 chiffres"><button class="al-eye" type="button" data-eye="' + p + '" aria-label="Afficher ou masquer"><i class="fas fa-eye"></i></button></div></div>'; };
    box.innerHTML = '<div class="uauth-sec">' +
      '<div class="p-title" style="margin-bottom:6px">Paramètres de sécurité</div><div class="p-sub">Votre identifiant de connexion et votre code PIN</div>' +
      '<div class="uauth-card"><h3><i class="fas fa-id-badge"></i> Mon identifiant de connexion</h3>' +
      (acc ? '<div class="uauth-idrow"><code class="uauth-id" id="' + p + '-id">' + esc(id) + '</code><button class="btn-s" type="button" id="' + p + '-copy"><i class="fas fa-copy"></i> Copier</button></div>' +
        '<div class="uauth-meta">' + esc(ROLE_LABEL[acc.role] || acc.role) + ' · espace ' + esc(ESPACE_LABEL[acc.espace] || acc.espace) + '</div>' +
        '<p class="uauth-note">Conservez cet identifiant : il est attribué définitivement à votre compte. Ne le communiquez à personne.</p>'
        : '<p class="uauth-note">Votre compte n’a pas encore d’identifiant de connexion centralisé : contactez l’administration.</p>') + '</div>' +
      '<div class="uauth-card"><h3><i class="fas fa-key"></i> Modifier mon code PIN</h3><div id="' + p + '-err" class="al-err" role="alert"></div>' +
      pw('old', 'Ancien code PIN', 'current-password') + pw('new', 'Nouveau code PIN (4 chiffres)', 'new-password') + pw('conf', 'Confirmer le nouveau code PIN', 'new-password') +
      '<button class="al-btn" id="' + p + '-go" type="button"><i class="fas fa-check"></i> Enregistrer le nouveau PIN</button></div>' +
      (sa ? '<div class="uauth-card"><h3><i class="fas fa-user-shield"></i> Modifier mon identifiant</h3><div id="' + p + '-err2" class="al-err" role="alert"></div>' +
        '<div class="al-field"><label><i class="fas fa-user"></i> Nouvel identifiant (8 caractères)</label><input type="text" id="' + p + '-nid" maxlength="8" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="Ex : K7M2QX9P"></div>' +
        pw('opin', 'Code PIN actuel', 'current-password') + pw('npin', 'Nouveau code PIN', 'new-password') + pw('cpin', 'Confirmer le nouveau code PIN', 'new-password') +
        '<button class="al-btn" id="' + p + '-go2" type="button"><i class="fas fa-check"></i> Enregistrer identifiant et PIN</button></div>' : '') +
      '<div class="uauth-card"><h3><i class="fas fa-clock-rotate-left"></i> Mon historique de sécurité</h3>' + hist +
      '<p class="uauth-note">Si vous ne reconnaissez pas une opération, changez immédiatement votre code PIN et prévenez l’administration.</p></div>' +
      '</div>';
    var q = function (k) { return document.getElementById(p + '-' + k); };
    box.querySelectorAll('input[inputmode="numeric"]').forEach(function (el) { el.addEventListener('input', function () { var v = el.value.replace(/\D/g, '').slice(0, 4); if (v !== el.value) el.value = v; }); });
    var nid = q('nid'); if (nid) nid.addEventListener('input', function () { var v = nid.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8); if (v !== nid.value) nid.value = v; });
    box.querySelectorAll('[data-eye="' + p + '"]').forEach(function (b) { b.addEventListener('click', function () { var inp = b.parentNode.querySelector('input'), show = inp.type === 'password'; inp.type = show ? 'text' : 'password'; b.firstChild.className = show ? 'fas fa-eye-slash' : 'fas fa-eye'; }); });
    var cp = q('copy'); if (cp) cp.addEventListener('click', function () { try { navigator.clipboard.writeText(id); if (typeof toast2 === 'function') toast2('📋 Identifiant copié'); } catch (e) { /* copie indisponible */ } });
    var run = async function (btnKey, errKey, fn) {
      var err = q(errKey), btn = q(btnKey), label = btn.innerHTML;
      var show = function (m, ok) { err.style.display = 'block'; err.className = 'al-err' + (ok ? ' ok' : ''); err.innerHTML = '<i class="fas ' + (ok ? 'fa-circle-check' : 'fa-circle-exclamation') + '"></i> ' + esc(m); };
      err.style.display = 'none'; err.innerHTML = '';
      var bad = fn(); if (bad) return show(bad);
      btn.disabled = true; btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> Enregistrement…';
      U.holdWatch(true);
      try {
        var r = await fn.call_(); await firebase.auth().signInWithCustomToken(r.token);
        await readSession(firebase.auth().currentUser);
        show('Modification enregistrée.', true);
        ['old', 'new', 'conf', 'opin', 'npin', 'cpin'].forEach(function (k) { if (q(k)) q(k).value = ''; });
        if (r.identifiant) { await loadAccount(); var ide = q('id'); if (ide) ide.textContent = r.identifiant; }
      } catch (e) { show(U.explain(e)); } finally { U.holdWatch(false); btn.disabled = false; btn.innerHTML = label; }
    };
    q('go').addEventListener('click', function () {
      var f = function () {
        var o = q('old').value, n = q('new').value, c = q('conf').value;
        if (!/^[0-9]{4}$/.test(o)) return 'Saisissez votre ancien code PIN (4 chiffres).';
        if (!/^[0-9]{4}$/.test(n)) return 'Le nouveau code PIN doit contenir exactement 4 chiffres.';
        if (U.weakPin(n)) return 'Ce code PIN est trop simple (0000, chiffres identiques ou suite) : choisissez-en un autre.';
        if (n !== c) return 'La confirmation ne correspond pas au nouveau code PIN.';
        if (n === o) return 'Le nouveau code PIN doit être différent de l’ancien.';
        return '';
      };
      f.call_ = function () { return U.call('authChangePin', { ancien: q('old').value, nouveau: q('new').value, confirmation: q('conf').value }); };
      run('go', 'err', f);
    });
    var g2 = q('go2'); if (g2) g2.addEventListener('click', function () {
      var f = function () {
        var o = q('opin').value, n = q('npin').value, c = q('cpin').value, i = q('nid').value;
        if (!/^[A-Z0-9]{8}$/.test(i)) return 'Le nouvel identifiant doit contenir exactement 8 caractères : lettres majuscules et chiffres.';
        if (!/^[0-9]{4}$/.test(o)) return 'Saisissez votre code PIN actuel (4 chiffres).';
        if (!/^[0-9]{4}$/.test(n)) return 'Le nouveau code PIN doit contenir exactement 4 chiffres.';
        if (U.weakPin(n)) return 'Ce code PIN est trop simple : choisissez-en un autre.';
        if (n !== c) return 'La confirmation ne correspond pas au nouveau code PIN.';
        return '';
      };
      f.call_ = function () { return U.call('authChangeCredentials', { ancien: q('opin').value, nouvelIdentifiant: q('nid').value, nouveauPin: q('npin').value, confirmation: q('cpin').value }); };
      run('go2', 'err2', f);
    });
  };
})();
