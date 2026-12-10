'use strict'
/* Démarrage commun de l'API portable (serveur autonome) : lit la configuration dans les VARIABLES D'ENVIRONNEMENT de
   l'hébergeur (jamais dans le dépôt) et construit l'API.

   Variables :
     FIREBASE_SERVICE_ACCOUNT  clé JSON d'un compte de service DÉDIÉ et à droits minimaux (voir docs/auth/SANS_BLAZE.md) — secret
     PIN_PEPPER                poivre des PIN (≥ 16 caractères) — secret, EXACTEMENT le même que celui de la migration
     ALLOWED_ORIGINS           origines du site autorisées à appeler l'API (ex. https://lynaqe-kaffrine.web.app), séparées par des virgules
     IP_MODE                   « socket » (défaut : l'hébergeur fournit l'adresse réelle) ou « proxy » (X-Forwarded-For lu depuis la droite)
     IP_TRUSTED_HOPS           nombre de proxies de confiance à sauter en mode « proxy » (défaut 0)
   Essais locaux : FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST et un projet « demo-… » (jamais avec le vrai projet). */
const admin = require('firebase-admin')
const { makeApi } = require('../src/api')
const { makeHttp, parseOrigins } = require('../src/http')

function build(env = process.env) {
  const emu = !!env.FIRESTORE_EMULATOR_HOST
  let project = env.FIREBASE_PROJECT_ID || env.GCLOUD_PROJECT || ''
  const pepper = env.PIN_PEPPER || ''
  if (pepper.length < 16) throw new Error('PIN_PEPPER manquant ou trop court (16 caractères minimum).')
  let credential
  if (emu) {
    // Garde-fou : un émulateur n'est accepté qu'avec un projet de démonstration — jamais avec les données réelles.
    if (!/^demo-/.test(project)) throw new Error('Mode émulateur refusé : le projet doit commencer par « demo- ».')
  } else {
    const raw = env.FIREBASE_SERVICE_ACCOUNT || ''
    if (!raw) throw new Error('FIREBASE_SERVICE_ACCOUNT manquant (clé JSON du compte de service dédié).')
    let sa
    try { sa = JSON.parse(raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf8')) } catch (e) { throw new Error('FIREBASE_SERVICE_ACCOUNT illisible (JSON ou base64 de ce JSON attendu).') }
    if (!sa.project_id || !sa.private_key || !sa.client_email) throw new Error('FIREBASE_SERVICE_ACCOUNT incomplet.')
    project = sa.project_id
    credential = admin.credential.cert(sa)
  }
  const app = admin.apps.length ? admin.app() : admin.initializeApp(emu ? { projectId: project } : { credential, projectId: project })
  const mode = emu ? 'emulator' : (env.IP_MODE === 'proxy' ? 'proxy' : 'socket')
  const api = makeApi({ db: admin.firestore(app), auth: admin.auth(app), pepper, ipMode: mode, ipHops: Number(env.IP_TRUSTED_HOPS || 0) })
  // En-têtes de test (adresse simulée et adresses « forgées » du test d'usurpation) : acceptés par CORS UNIQUEMENT en mode émulateur.
  const http = makeHttp(api, { allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS), extraAllowHeaders: emu ? ['X-Emulator-Client-Ip', 'X-Forwarded-For', 'X-Real-IP'] : [] })
  return { api, http, project, mode, emulator: emu }
}

module.exports = { build }
