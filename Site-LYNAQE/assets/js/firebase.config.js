/* ═══════════════════════════════════════════
   FIREBASE — Initialisation et persistance
═══════════════════════════════════════════ */

const firebaseConfig = {
  apiKey: "AIzaSyAw9jURKvmG2OIpcfD6UZlge446B258pw8",
  authDomain: "lynaqe-kaffrine.firebaseapp.com",
  projectId: "lynaqe-kaffrine",
  storageBucket: "lynaqe-kaffrine.firebasestorage.app",
  messagingSenderId: "136492404499",
  appId: "1:136492404499:web:207e42fee93cc1f0be94e6"
};

/* Mode émulateur — réservé aux TESTS : actif uniquement sur localhost avec « ?emulator=1 ».
   En production (domaine Firebase Hosting) cette condition est toujours fausse : aucun effet.
   Il utilise un projet de démonstration : impossible de toucher aux données réelles. */
const ASCA_EMULATOR = (location.hostname === 'localhost' || location.hostname === '127.0.0.1') && /[?&]emulator=1/.test(location.search);
if (ASCA_EMULATOR) { firebaseConfig.projectId = 'demo-lynaqe'; firebaseConfig.apiKey = 'demo-key'; }

/* API d'authentification SANS Cloud Functions (hébergeur Node gratuit : serveur Node autonome…) — voir docs/auth/SANS_BLAZE.md.
   Adresse PUBLIQUE de l'API (ex. 'https://api.mon-domaine.example/api'), sans secret. Vide = Cloud Functions Firebase (forfait Blaze).
   En mode émulateur seulement, « ?api=http://localhost:8788/api » permet de tester l'API portable en local. */
let LYNAQE_API_URL = '';
if (ASCA_EMULATOR) { const apiParam = location.search.match(/[?&]api=([^&]+)/); if (apiParam) LYNAQE_API_URL = decodeURIComponent(apiParam[1]); }

firebase.initializeApp(firebaseConfig);

/* App Check (anti-abus) : prouve que les requêtes viennent bien de CE site. Clé reCAPTCHA v3 PUBLIQUE (console Firebase → App Check),
   laissée vide tant que l'enregistrement n'est pas fait ; l'application des règles (« enforce ») se décide ensuite dans la console,
   d'abord en observation. Voir docs/asca/EXPLOITATION.md. Inactif en mode émulateur. */
const ASCA_APPCHECK_SITE_KEY = '';
if (!ASCA_EMULATOR && ASCA_APPCHECK_SITE_KEY && firebase.appCheck) {
  try { firebase.appCheck().activate(ASCA_APPCHECK_SITE_KEY, true); } catch (e) { console.warn('App Check indisponible :', e.message); }
}

const db      = firebase.firestore();
const storage = firebase.storage();

if (ASCA_EMULATOR) {
  db.useEmulator('localhost', 8080);
  storage.useEmulator('localhost', 9199);
  firebase.auth().useEmulator('http://localhost:9099', { disableWarnings: true });
  console.info('LYNAQE : mode émulateur (aucune donnée de production)');
}

/* Persistance offline : Firestore écrit localement d'abord,
   synchronise en arrière-plan → latence quasi nulle (désactivée en mode émulateur) */
if (!ASCA_EMULATOR) db.enablePersistence({ synchronizeTabs: true }).catch(function(e) {
  if (e.code === 'failed-precondition') {
    console.warn('Persistance désactivée (plusieurs onglets ouverts)');
  } else if (e.code === 'unimplemented') {
    console.warn('Persistance non supportée par ce navigateur');
  }
});
