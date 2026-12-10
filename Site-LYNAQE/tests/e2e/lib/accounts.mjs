// Aide aux tests e2e : comptes de simulation créés par le MÊME code que les Cloud Functions (functions/src/core.js),
// sur les émulateurs uniquement (FIRESTORE_EMULATOR_HOST / FIREBASE_AUTH_EMULATOR_HOST fournis par `firebase emulators:exec`).
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const FUNCTIONS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../functions')
const req = createRequire(FUNCTIONS + '/package.json')
export const PEPPER = 'poivre-de-test-0123456789'

let cached = null
export function admin() {
  if (cached) return cached
  if (!process.env.FIRESTORE_EMULATOR_HOST || !process.env.FIREBASE_AUTH_EMULATOR_HOST) throw new Error('Émulateurs requis (jamais la production).')
  const { initializeApp, getApps } = req('firebase-admin/app')
  if (!getApps().length) initializeApp({ projectId: 'demo-lynaqe' })
  const { getFirestore } = req('firebase-admin/firestore'), { getAuth } = req('firebase-admin/auth')
  const { makeCore } = req('./src/core')
  const db = getFirestore(), auth = getAuth()
  cached = { db, auth, core: makeCore({ db, auth, pepper: PEPPER }) }
  return cached
}

/** Rattache des identifiants (identifiant + PIN) à un compte Firebase de simulation déjà créé. */
export async function attach(uid, type, profil, { pin = '0000', mustChange = false } = {}) {
  const r = await admin().core.attachAccount({ uid, type, profil, pin, mustChange })
  return r.identifiant
}
/** Jeton de session pour une session simulée (tests des modules qui ne portent pas sur la connexion elle-même) : il porte la
    version de session `sv` du compte, comme un vrai jeton. Un compte absent du registre (anciens rôles ASCA de simulation) reçoit un registre minimal. */
export async function customToken(uid) {
  const { db, auth } = admin()
  const ref = db.collection('comptes').doc(uid); let s = await ref.get()
  if (!s.exists) { await ref.set({ uid, role: 'SIMULATION', espace: 'ASCA', actif: true, mustChange: false, securityVersion: 1, lockEpoch: 0, reauthUntilMs: 0 }); s = await ref.get() }
  return auth.createCustomToken(uid, { role: s.data().role, espace: s.data().espace, sv: Number(s.data().securityVersion) })
}
export async function injectSession(page, uid) {
  const token = await customToken(uid)
  await page.evaluate((t) => firebase.auth().signInWithCustomToken(t), token)
}
/** Si la page demande de CONFIRMER le PIN (opération sensible d'un compte privilégié), le saisit. Retourne true si la demande a eu lieu. */
export async function reauth(page, pin = '0000', wait = 4000) {
  const asked = await page.waitForSelector('#ur-pin', { timeout: wait }).then(() => true).catch(() => false)
  if (!asked) return false
  await page.fill('#ur-pin', pin); await page.locator('#ur-go').evaluate((el) => el.click())
  await page.waitForSelector('#uauth-reauth', { state: 'detached', timeout: 30000 }).catch(() => {})
  return true
}
/** Termine l'écran de configuration obligatoire (premier PIN personnel) s'il s'affiche. Retourne true si c'était le cas. */
export async function firstLogin(page, oldPin, newPin, { id } = {}, wait = 6000) {
  const shown = await page.waitForSelector('#uauth-force', { timeout: wait }).then(() => true).catch(() => false)
  if (!shown) return false
  await page.fill('#uf-old', oldPin); if (id) await page.fill('#uf-id', id)
  await page.fill('#uf-new', newPin); await page.fill('#uf-conf', newPin); await page.locator('#uf-go').evaluate((el) => el.click())
  await page.waitForSelector('#uauth-force', { state: 'detached', timeout: 60000 }).catch(() => {})
  return true
}
