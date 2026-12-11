// Aide aux tests e2e : comptes de simulation (Firebase Authentication + profil users/{uid}) créés avec le SDK Admin
// sur les émulateurs UNIQUEMENT (FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST fournis par `firebase emulators:exec`).
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const req = createRequire(ROOT + '/package.json')       // firebase-admin vient de node_modules à la racine du site (outil local de test)

let cached = null
export function admin() {
  if (cached) return cached
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Émulateurs requis (jamais la production).')
  const { initializeApp, getApps } = req('firebase-admin/app')
  if (!getApps().length) initializeApp({ projectId: 'demo-lynaqe' })
  const { getFirestore } = req('firebase-admin/firestore'), { getAuth } = req('firebase-admin/auth')
  cached = { db: getFirestore(), auth: getAuth() }
  return cached
}

/** Rôle de l'application pour un ancien « type » de compte des tests ASCA. */
const ROLE_OF = { SUPER_ADMIN: 'superadmin', ADMINISTRATION: 'administration', ELEVE: 'eleve', PROFESSEUR: 'prof' }
/** Écrit le profil users/{uid} d'un compte déjà créé dans Authentication. Retourne l'uid. */
export async function attach(uid, type, profil = {}, { actif = true } = {}) {
  const role = ROLE_OF[type] || 'asca'
  await admin().db.collection('users').doc(uid).set({ role, actif, nom: [profil.prenom, profil.nom].filter(Boolean).join(' '), simulation: true })
  return uid
}
/** Crée un compte Authentication (e-mail + mot de passe) ET son profil users/{uid}. Retourne l'uid. */
export async function createAccount(email, password, role, extra = {}) {
  const { db, auth } = admin()
  const u = await auth.createUser({ email, password, emailVerified: true })
  await db.collection('users').doc(u.uid).set({ role, actif: true, email, simulation: true, ...extra })
  return u.uid
}
/** Jeton de session simulé (tests des modules qui ne portent pas sur la connexion elle-même). Le rôle vient de users/{uid}, jamais du jeton. */
export async function customToken(uid) { return admin().auth.createCustomToken(uid) }
export async function injectSession(page, uid) {
  const token = await customToken(uid)
  await page.evaluate((t) => firebase.auth().signInWithCustomToken(t), token)
}
