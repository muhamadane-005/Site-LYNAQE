// Initialisation commune des scripts d'exploitation (Firebase Admin).
//  - Production : variable GOOGLE_APPLICATION_CREDENTIALS (clé de compte de service, JAMAIS dans le dépôt) + PIN_PEPPER.
//  - Essais : émulateurs (FIRESTORE_EMULATOR_HOST, FIREBASE_AUTH_EMULATOR_HOST) — aucun accès à la production.
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const { initializeApp, applicationDefault } = require('firebase-admin/app')
const { getAuth } = require('firebase-admin/auth')
const { getFirestore } = require('firebase-admin/firestore')
const { makeCore, AppError } = require('../src/core')

export function arg(name, def) {
  const i = process.argv.indexOf(name)
  if (i < 0) return def
  const v = process.argv[i + 1]
  return v === undefined || v.startsWith('--') ? true : v
}
export function boot(opts = {}) {
  const emu = !!process.env.FIRESTORE_EMULATOR_HOST
  const projectId = String(arg('--project', process.env.GCLOUD_PROJECT || (emu ? 'demo-lynaqe' : 'lynaqe-kaffrine')))
  if (!emu && !process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error('GOOGLE_APPLICATION_CREDENTIALS manquant (clé de compte de service, hors dépôt).'); process.exit(2) }
  const pepper = process.env.PIN_PEPPER
  if (opts.pepper !== false && (!pepper || pepper.length < 16)) { console.error('PIN_PEPPER manquant ou trop court (16 caractères minimum) : utilisez EXACTEMENT le même secret que celui des Cloud Functions.'); process.exit(2) }
  initializeApp(emu ? { projectId } : { credential: applicationDefault(), projectId })
  const db = getFirestore(), auth = getAuth()
  console.log('Projet :', projectId, emu ? '(ÉMULATEUR)' : '(PRODUCTION)')
  return { db, auth, projectId, emu, core: opts.pepper === false ? null : makeCore({ db, auth, pepper }), AppError }
}
