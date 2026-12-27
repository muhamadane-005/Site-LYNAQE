/* ═══════════════════════════════════════════
   COMPTES — création et gestion par le Super Administrateur (100 % navigateur + Firestore, plan gratuit Spark)
   • Création : une SECONDE instance Firebase en mémoire (« SecondaryAuth ») crée le compte e-mail + mot de passe ; la session du Super
     Administrateur (instance principale) n'est jamais touchée. Le profil users/{uid} est ensuite écrit par le Super Administrateur
     (les règles Firestore l'y autorisent seul) ; un compte sans profil ne peut rien faire et est déconnecté par le site.
   • ASCA : users/{uid} (role « asca ») ET asca-users/{uid} (rôle ASCA précis, cycle, classe). Élève : users/{uid} ET students/{uid}.
   • Désactivation / réactivation : champ `actif` (plan gratuit : impossible de supprimer ou de désactiver côté Firebase Authentication ;
     le compte reste dans la console mais ne peut plus rien faire). Mot de passe oublié : e-mail de réinitialisation Firebase.
   Les règles de sécurité font foi : ce fichier n'est qu'une commodité d'interface.
═══════════════════════════════════════════ */
(function () {
  var NIVEAUX = ['Collège', 'Lycée'], CYCLES = ['college', 'lycee'];
  var JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'], HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
  var EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

  /** Types de compte que le Super Administrateur peut créer. `role` = rôle de users/{uid}. */
  var TYPES = {
    ADMINISTRATION:     { role: 'administration', label: 'Administration' },
    ELEVE:              { role: 'eleve', label: 'Élève' },
    PROFESSEUR:         { role: 'prof', label: 'Professeur' },
    SUPER_ADMIN_ASCA:   { role: 'asca', ascaRole: 'admin_asca', label: 'Administrateur ASCA' },
    // Superadministrateur ASCA : gère UNIQUEMENT la page publique « Présentation » (users.role « asca_contenu », aucun profil asca-users : il n'a aucun droit sur le reste d'ASCA)
    ASCA_CONTENU:       { role: 'asca_contenu', label: 'Superadministrateur ASCA' },
    SURVEILLANT:        { role: 'asca', ascaRole: 'surveillant', label: 'Surveillant ASCA' },
    RESPONSABLE_CLASSE: { role: 'asca', ascaRole: 'admin_classe', label: 'Responsable de classe ASCA' },
    COORDONNATEUR_VS:   { role: 'vie_scolaire', label: 'Coordonnateur Vie scolaire' }   // GOSCO et/ou ASCO (Assemblée scolaire) : users.orgs
  };
  var A = window.Accounts = { TYPES: TYPES, EMAIL: EMAIL };

  var str = function (v, max) { return String(v == null ? '' : v).trim().slice(0, max); };
  var strList = function (v, n, max) { return (Array.isArray(v) ? v : []).map(function (x) { return str(x, max); }).filter(Boolean).slice(0, n); };
  function err(code, msg) { var e = new Error(msg); e.code = code; return e; }
  var ts = function () { return firebase.firestore.FieldValue.serverTimestamp(); };

  function requireSuperAdmin() {
    var s = window.UAuth && UAuth.session, u = firebase.auth().currentUser;
    if (!u || !s || s.role !== 'superadmin') throw err('lynaqe/forbidden', 'Seul le Super Administrateur peut gérer les comptes.');
    return u;
  }

  /** Mot de passe initial aléatoire (12 caractères, sans caractères ambigus). */
  A.generatePassword = function () {
    var abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789', out = '', buf = new Uint32Array(12);
    (window.crypto || window.msCrypto).getRandomValues(buf);
    for (var i = 0; i < 12; i++) out += abc.charAt(buf[i] % abc.length);
    return out + '-7';   // garantit chiffre + symbole
  };

  /* ───────── Seconde instance Firebase (en mémoire, sans persistance) ───────── */
  var emuDone = false;
  async function secondaryAuth() {
    var app; try { app = firebase.app('SecondaryAuth'); } catch (e) { app = firebase.initializeApp(firebase.app().options, 'SecondaryAuth'); }
    var a = app.auth();
    await a.setPersistence(firebase.auth.Auth.Persistence.NONE);
    if (typeof ASCA_EMULATOR !== 'undefined' && ASCA_EMULATOR && !emuDone) { a.useEmulator('http://localhost:9099', { disableWarnings: true }); emuDone = true; }
    return a;
  }

  /* ───────── Profils ───────── */
  /** Cibles d'exercices autorisées d'un professeur : ses classes + les GTD du niveau/série RÉELS de ces classes (d'après les élèves). */
  async function allowedTargets(classes) {
    var keys = {};
    for (var i = 0; i < classes.length; i++) {
      var c = classes[i]; keys['classe:' + c] = 1;
      var s = await db.collection('students').where('classe', '==', c).limit(1).get();
      if (s.empty) continue;
      var d = s.docs[0].data(), niv = str(d.niveauScolaire, 20), serie = str(d.serie, 20);
      if (niv) { keys['gtd:' + niv + '|*'] = 1; if (serie) keys['gtd:' + niv + '|' + serie] = 1; }
    }
    return Object.keys(keys).slice(0, 120);
  }
  function cleanTimetable(v) {
    if (v == null || v === '') return [];
    if (!Array.isArray(v) || v.length > 60) throw err('lynaqe/invalid', 'Emploi du temps invalide (60 créneaux au plus).');
    return v.map(function (c, i) {
      var jour = str(c && c.jour, 12), debut = str(c && c.debut, 5), fin = str(c && c.fin, 5);
      if (JOURS.indexOf(jour) < 0) throw err('lynaqe/invalid', 'Créneau ' + (i + 1) + ' : jour invalide.');
      if (!HEURE.test(debut) || !HEURE.test(fin) || debut >= fin) throw err('lynaqe/invalid', 'Créneau ' + (i + 1) + ' : heures invalides (début avant fin, format HH:MM).');
      var matiere = str(c && c.matiere, 60); if (!matiere) throw err('lynaqe/invalid', 'Créneau ' + (i + 1) + ' : la matière est obligatoire.');
      return { jour: jour, debut: debut, fin: fin, classe: str(c && c.classe, 40), matiere: matiere, salle: str(c && c.salle, 30) };
    }).sort(function (a, b) { return JOURS.indexOf(a.jour) - JOURS.indexOf(b.jour) || a.debut.localeCompare(b.debut); });
  }
  /** Valide la fiche d'un type de compte et retourne { display, resume, user, student, asca } (documents à écrire en plus de users/{uid}). */
  async function buildProfile(type, p, exceptUid) {
    p = p || {};
    var spec = TYPES[type]; if (!spec) throw err('lynaqe/invalid', 'Type de compte inconnu.');
    var prenom = str(p.prenom, 60), nom = str(p.nom, 60);
    if (!prenom || !nom) throw err('lynaqe/invalid', 'Prénom et nom sont obligatoires.');
    var display = prenom + ' ' + nom, out = { display: display, resume: spec.label, user: { nom: display, prenom: prenom, nomFamille: nom } };
    if (type === 'ELEVE') {
      var classe = str(p.classe, 40); if (!classe) throw err('lynaqe/invalid', 'La classe est obligatoire.');
      var niveau = NIVEAUX.indexOf(p.niveau) >= 0 ? p.niveau : (/seconde|premi|termin|lyc/i.test(classe) ? 'Lycée' : 'Collège'), matricule = str(p.matricule, 40);
      if (matricule) {
        var dup = await db.collection('students').where('matricule', '==', matricule).limit(2).get();
        if (dup.docs.some(function (d) { return d.id !== exceptUid; })) throw err('lynaqe/duplicate', 'Un élève porte déjà ce matricule.');
      }
      out.student = { matricule: matricule, nom: nom, prenom: prenom, classe: classe, niveau: niveau, serie: str(p.serie, 20), niveauScolaire: str(p.niveauScolaire, 20), anneeScolaire: str(p.anneeScolaire, 20) };
      out.resume = classe + (out.student.serie ? ' ' + out.student.serie : '');
    } else if (type === 'PROFESSEUR') {
      var matieres = strList(p.matieres, 12, 60), classes = strList(p.classes, 30, 40);
      var edt = cleanTimetable(p.emploiDuTemps);
      // Règle FA : LLA et CAI ne s'enseignent que dans les classes FA (regroupements communs d'un niveau) ; les autres matières gardent toutes les classes.
      if (window.Exo) {
        var interdites = Exo.classesInterdites(classes, matieres);
        if (interdites.length) throw err('lynaqe/invalid', 'Un professeur de LLA ou de CAI n’est affecté qu’aux classes FA : retirez ' + interdites.join(', ') + ' de ses classes (ou ajoutez-lui une autre matière).');
        edt.forEach(function (c, i) { if (c.classe && !Exo.isFA(c.classe) && (Exo.faOnlyProf(matieres) || Exo.isMatiereFA(c.matiere))) throw err('lynaqe/invalid', 'Créneau ' + (i + 1) + ' : les matières LLA et CAI ne s’enseignent que dans les classes FA.'); });
      }
      Object.assign(out.user, { matricule: str(p.matricule, 40), matieres: matieres, classes: classes, cibleAllowed: await allowedTargets(classes), emploiDuTemps: edt });
      out.resume = matieres.join(', ');
    } else if (type === 'COORDONNATEUR_VS') {
      var orgs = (Array.isArray(p.orgs) ? p.orgs : []).filter(function (o, i, a) { return (o === 'gosco' || o === 'asco') && a.indexOf(o) === i; });
      if (!orgs.length) throw err('lynaqe/invalid', 'Choisissez au moins une organisation à coordonner (GOSCO et/ou ASCO).');
      out.user.orgs = orgs; out.resume = orgs.map(function (o) { return o.toUpperCase(); }).join(' + ');
    } else if (type === 'SURVEILLANT') {
      if (CYCLES.indexOf(p.cycle) < 0) throw err('lynaqe/invalid', 'Le cycle (collège ou lycée) est obligatoire pour un surveillant.');
      out.asca = { role: spec.ascaRole, cycle: p.cycle, classeId: null, classeNom: '' }; out.resume = p.cycle === 'lycee' ? 'Lycée' : 'Collège';
    } else if (type === 'SUPER_ADMIN_ASCA') {
      out.asca = { role: spec.ascaRole, cycle: null, classeId: null, classeNom: '' };
    } else if (type === 'RESPONSABLE_CLASSE') {
      var classeId = str(p.classeId, 80); if (!classeId) throw err('lynaqe/invalid', 'La classe est obligatoire.');
      var cl = await db.collection('asca-classes').doc(classeId).get();
      if (!cl.exists) throw err('lynaqe/invalid', 'Cette classe n’existe pas dans ASCA : créez-la d’abord.');
      out.asca = { role: spec.ascaRole, cycle: cl.data().cycle, classeId: classeId, classeNom: cl.data().nom || '', responsabilite: str(p.responsabilite, 120) };
      out.resume = (cl.data().nom || '') + (out.asca.responsabilite ? ' · ' + out.asca.responsabilite : '');
    }
    return out;
  }

  /* ───────── Création ───────── */
  /** Crée un compte complet. o = { type, email, password?, sendReset?, profil }. Retourne { uid, email, password, type, nom }. */
  A.create = async function (o) {
    var me = requireSuperAdmin(), spec = TYPES[o.type]; if (!spec) throw err('lynaqe/invalid', 'Type de compte inconnu.');
    var email = str(o.email, 160).toLowerCase(); if (!EMAIL.test(email)) throw err('lynaqe/invalid', 'Adresse e-mail invalide.');
    var password = o.password ? String(o.password) : A.generatePassword(); if (password.length < 8) throw err('lynaqe/invalid', 'Le mot de passe initial doit contenir au moins 8 caractères.');
    var prof = await buildProfile(o.type, o.profil);                       // toute erreur de saisie avant de créer quoi que ce soit
    var sec = await secondaryAuth(), cred;
    try { cred = await sec.createUserWithEmailAndPassword(email, password); }
    catch (e) { if (e.code === 'auth/email-already-in-use') throw err(e.code, 'Cette adresse e-mail est déjà utilisée par un autre compte.'); if (e.code === 'auth/weak-password') throw err(e.code, 'Mot de passe trop faible (6 caractères au minimum ; 8 recommandés).'); throw e; }
    var uid = cred.user.uid;
    try {
      var b = db.batch(), t = ts();
      b.set(db.collection('users').doc(uid), Object.assign({ email: email, role: spec.role, actif: true, creePar: me.uid, creeLe: t }, prof.user));
      if (prof.student) b.set(db.collection('students').doc(uid), Object.assign({ uid: uid, email: email, photoURL: null, actif: true, createdAt: t, updatedAt: t, createdBy: me.uid }, prof.student));
      if (prof.asca) b.set(db.collection('asca-users').doc(uid), Object.assign({ nom: prof.display, email: email, actif: true, createdAt: t, createdBy: me.uid }, prof.asca));
      await b.commit();
    } catch (e) {
      // Profil non écrit : on retire le compte tout juste créé (sa session existe encore dans l'instance secondaire) pour ne laisser aucune trace
      var cleaned = true;
      try { await cred.user.delete(); } catch (e2) { cleaned = false; console.error('[LYNAQE] Nettoyage du compte ' + email + ' impossible :', e2); }
      if (!cleaned) {   // opération partielle : on le dit clairement, sans faux succès
        var why = await UAuth.explainAsync(e, 'création de compte');
        throw err('lynaqe/forbidden', why + ' Attention : la connexion ' + email + ' a été créée dans Firebase Authentication mais sans profil ; supprimez-la dans la console Firebase (Authentication › Utilisateurs) avant de réessayer.');
      }
      throw e;
    } finally { try { await sec.signOut(); } catch (e3) { /* ignoré */ } }
    if (o.sendReset) { try { await firebase.auth().sendPasswordResetEmail(email); } catch (e4) { /* non bloquant */ } }
    return { uid: uid, email: email, password: password, type: o.type, nom: prof.display };
  };

  /* ───────── Lecture ───────── */
  var TYPE_OF_ASCA = { admin_asca: 'SUPER_ADMIN_ASCA', surveillant: 'SURVEILLANT', admin_classe: 'RESPONSABLE_CLASSE' };
  /** Liste les comptes dont le rôle users/{uid} est dans `roles` (fusionnés avec students/ et asca-users/). */
  A.list = async function (roles) {
    requireSuperAdmin();
    var users = (await db.collection('users').where('role', 'in', roles).get()).docs.map(function (d) { return Object.assign({ uid: d.id }, d.data()); });
    var stu = {}, asc = {};
    if (roles.indexOf('eleve') >= 0) (await db.collection('students').get()).docs.forEach(function (d) { stu[d.id] = d.data(); });
    if (roles.indexOf('asca') >= 0) (await db.collection('asca-users').get()).docs.forEach(function (d) { asc[d.id] = d.data(); });
    return users.map(function (u) {
      var s = stu[u.uid], a = asc[u.uid];
      var type = u.role === 'eleve' ? 'ELEVE' : u.role === 'prof' ? 'PROFESSEUR' : u.role === 'administration' ? 'ADMINISTRATION' : u.role === 'vie_scolaire' ? 'COORDONNATEUR_VS' : u.role === 'asca_contenu' ? 'ASCA_CONTENU' : (a && TYPE_OF_ASCA[a.role]) || 'ASCA';
      var nom = u.nom || (s && ((s.prenom || '') + ' ' + (s.nom || '')).trim()) || (a && a.nom) || '';
      var resume = u.role === 'vie_scolaire' ? (u.orgs || []).map(function (o) { return String(o).toUpperCase(); }).join(' + ') : s ? (s.classe || '') + (s.serie ? ' ' + s.serie : '') : a ? (a.classeNom || (a.cycle === 'lycee' ? 'Lycée' : a.cycle === 'college' ? 'Collège' : '')) : u.role === 'prof' ? (u.matieres || []).join(', ') : '';
      return { uid: u.uid, type: type, role: u.role, nom: nom, email: u.email || (s && s.email) || (a && a.email) || '', actif: u.actif !== false, resume: resume, user: u, student: s || null, asca: a || null, createdAt: u.creeLe || (s && s.createdAt) || (a && a.createdAt) || null };
    }).sort(function (x, y) { return String(x.nom).localeCompare(String(y.nom), 'fr'); });
  };

  /* ───────── Modification, activation, mot de passe ───────── */
  /** Met à jour la fiche d'un compte (l'adresse e-mail ne peut pas être modifiée côté navigateur). */
  A.update = async function (uid, type, profil) {
    requireSuperAdmin();
    var prof = await buildProfile(type, profil, uid), b = db.batch(), t = ts();
    b.update(db.collection('users').doc(uid), Object.assign({ modifieLe: t }, prof.user));
    if (prof.student) b.set(db.collection('students').doc(uid), Object.assign({ updatedAt: t }, prof.student), { merge: true });
    if (prof.asca) { var a = Object.assign({ nom: prof.display }, prof.asca); delete a.role; b.set(db.collection('asca-users').doc(uid), a, { merge: true }); }   // le rôle ASCA ne change jamais ici
    await b.commit();
  };
  /** Active / désactive un compte : users/{uid} + la fiche liée (élève ou ASCA). `ascaOnly` : administrateur ASCA (n'agit que sur asca-users). */
  A.setActive = async function (uid, type, actif, opts) {
    opts = opts || {}; var me = firebase.auth().currentUser; if (!me) throw err('lynaqe/forbidden', 'Connexion requise.');
    var b = db.batch(), t = ts(), isAsca = /^(SUPER_ADMIN_ASCA|SURVEILLANT|RESPONSABLE_CLASSE|ASCA)$/.test(type);   // ASCA_CONTENU n'a pas de fiche asca-users
    if (!opts.ascaOnly) { requireSuperAdmin(); b.update(db.collection('users').doc(uid), { actif: !!actif, modifieLe: t, modifiePar: me.uid }); }
    if (type === 'ELEVE' && !opts.ascaOnly) b.update(db.collection('students').doc(uid), { actif: !!actif, updatedAt: t });
    if (isAsca) b.update(db.collection('asca-users').doc(uid), { actif: !!actif, updatedAt: t });
    await b.commit();
  };
  /** E-mail de réinitialisation du mot de passe envoyé par Firebase (le navigateur ne peut pas changer le mot de passe d'un autre compte). */
  A.sendReset = async function (email) {
    if (!EMAIL.test(String(email || ''))) throw err('lynaqe/invalid', 'Ce compte n’a pas d’adresse e-mail enregistrée.');
    await firebase.auth().sendPasswordResetEmail(String(email).trim().toLowerCase());
  };
})();
