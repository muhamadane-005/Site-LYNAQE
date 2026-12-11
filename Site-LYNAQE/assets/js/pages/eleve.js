/* ═══════════════════════════════════════════
   ESPACE ÉLÈVE — Authentification + contrôle d'accès
   Firebase Authentication (connexion) + Firestore students/{uid} (profil + actif)
═══════════════════════════════════════════ */

var currentStudent   = null;  // profil Firestore students/{uid} + { uid } si accès valide, sinon null
var eleveAuthUser     = null; // utilisateur Firebase Auth courant (peut être non-élève)
var eleveAuthChecked  = false;

/* ── Écoute des changements d'authentification (indépendante de admin/auth.js) ── */
firebase.auth().onAuthStateChanged(async function(user) {
  eleveAuthUser = user;
  eleveAuthChecked = false;

  if (!user) {
    currentStudent = null;
    eleveAuthChecked = true;
    renderEspaceEleveGate();
    return;
  }

  try {
    // Les règles Firestore exigent users/{uid}.role === 'eleve' ET students/{uid}.actif === true
    // (voir isActiveStudent() dans firestore.rules) — on vérifie exactement la même chose côté
    // client pour ne jamais afficher un accès "accordé" qui échouerait ensuite silencieusement
    // sur les lectures gtd/albums/gosco.
    var userDoc    = await db.collection('users').doc(user.uid).get();
    var role0 = userDoc.exists ? userDoc.data().role : null;
    var hasEleveRole = role0 === 'eleve';
    if (!hasEleveRole) {
      // Compte d'un AUTRE espace (administration, professeur, ASCA…) : rien à lire ici (les règles refuseraient) — on le conduit dans le sien.
      currentStudent = null;
      var sp0 = window.UAuth && UAuth.ROLE_SPACE && UAuth.ROLE_SPACE[role0];
      if (sp0 && window.CURRENT_MODE === 'eleve') UAuth.goSpace(sp0);
      if (firebase.auth().currentUser !== user) return;
      eleveAuthChecked = true; renderEspaceEleveGate(); return;
    }
    var studentDoc = await db.collection('students').doc(user.uid).get();

    if (hasEleveRole && studentDoc.exists && studentDoc.data().actif === true) {
      currentStudent = Object.assign({ uid: user.uid }, studentDoc.data());
      // Recharge les données protégées (GTD, Albums, GOSCO) maintenant que l'accès est autorisé
      await loadFromFirestore();
      // Charge les données personnelles de membership (GTD/GOSCO) de cet élève précis
      await loadMyMemberships();
    } else {
      console.warn(
        'Accès élève refusé pour uid=' + user.uid +
        ' — users/{uid}.role="eleve" :', hasEleveRole,
        ', students/{uid} existe :', studentDoc.exists,
        ', actif :', studentDoc.exists ? studentDoc.data().actif : 'n/a'
      );
      currentStudent = null;
    }
  } catch (e) {
    console.error('Erreur de vérification du profil élève pour uid=' + user.uid + ' :', e.code, e.message);
    currentStudent = null;
  }

  eleveAuthChecked = true;
  renderEspaceEleveGate();
});

/* ── Afficher le bon écran de l'espace élève (login / refusé / app) ── */
function renderEspaceEleveGate() {
  var elLogin  = document.getElementById('eleve-login');
  var elDenied = document.getElementById('eleve-denied');
  var elApp    = document.getElementById('eleve-app');
  if (!elLogin || !elDenied || !elApp) return;

  if (!eleveAuthChecked) {
    // État transitoire pendant la vérification Firebase — on affiche le login par défaut
    elLogin.style.display = 'block'; elDenied.style.display = 'none'; elApp.style.display = 'none';
    return;
  }

  if (!eleveAuthUser) {
    elLogin.style.display = 'block'; elDenied.style.display = 'none'; elApp.style.display = 'none';
    return;
  }

  if (!currentStudent) {
    elLogin.style.display = 'none'; elDenied.style.display = 'block'; elApp.style.display = 'none';
    return;
  }

  elLogin.style.display = 'none'; elDenied.style.display = 'none'; elApp.style.display = 'block';
  renderStudentProfile();
  showPage('eleve-accueil', document.querySelector('#eleve-nav .en-item'));
}

/* ── Charge les données personnelles de membership (GTD/GOSCO) de l'élève connecté ── */
async function loadMyMemberships() {
  if (!currentStudent) return;
  var uid = currentStudent.uid;

  // GTD — requête .where(array-contains) correspondant exactement à la règle Firestore
  try {
    var gtdSnap = await db.collection('gtd').where('membreUids', 'array-contains', uid).get();
    DB.myGtdGroupes = gtdSnap.docs.map(function(d) { return Object.assign({ id: d.id }, d.data()); });
  } catch (e) {
    console.error('Erreur chargement Mon GTD :', e.code, e.message);
    DB.myGtdGroupes = [];
  }

  // GOSCO — appartenance + demande éventuelle (docs à ID déterministe {uid}__gosco)
  try {
    var gm = await db.collection('memberships').doc(uid + '__gosco').get();
    DB.myGoscoMembership = gm.exists ? Object.assign({ _id: gm.id }, gm.data()) : null;
  } catch (e) {
    console.error('Erreur chargement membership GOSCO :', e.code, e.message);
    DB.myGoscoMembership = null;
  }
  try {
    var gr = await db.collection('join-requests').doc(uid + '__gosco').get();
    DB.myGoscoRequest = gr.exists ? Object.assign({ _id: gr.id }, gr.data()) : null;
  } catch (e) {
    console.error('Erreur chargement demande GOSCO :', e.code, e.message);
    DB.myGoscoRequest = null;
  }

  // Exercices, devoirs et GTD (module ajouté — voir pages/exercices.js) ; une erreur ici ne doit jamais gêner le reste
  // Chargé EN ARRIÈRE-PLAN : l'espace élève s'ouvre sans attendre ; les exercices s'affichent dès qu'ils sont prêts.
  if (typeof loadMyExercices === 'function') {
    loadMyExercices().then(function () { if (typeof exoRerender === 'function') exoRerender(); })
      .catch(function (e) { console.error('Erreur chargement exercices :', e.code, e.message); DB.myExercices = []; });
  }
}

/* ── Profil affiché dans "Mon espace" ── */
function renderStudentProfile() {
  if (!currentStudent) return;
  var nomComplet = ((currentStudent.prenom || '') + ' ' + (currentStudent.nom || '')).trim() || 'Élève';
  setTxt('el-welcome-nom',   nomComplet);
  setTxt('el-p-matricule',   currentStudent.matricule || '—');
  setTxt('el-p-classe',      currentStudent.classe    || '—');
  setTxt('el-p-niveau',      currentStudent.niveau    || '—');
  setTxt('el-p-serie',       currentStudent.serie     || '—');
}
function setTxt(id, val) { var el = document.getElementById(id); if (el) el.textContent = val; }

/* ── Connexion élève : adresse e-mail + mot de passe, vérifiés par Firebase Authentication ── */
function doLoginEleve() {
  return UAuth.submitLogin({ id: 'el-user', pin: 'el-pass', err: 'el-err', btn: 'el-btn' });
}
