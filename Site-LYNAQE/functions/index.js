'use strict'
/* Cloud Functions — authentification centralisée LYNAQE.
   Tout ce qui est privilégié passe ici : le navigateur n'écrit jamais d'identifiant, de PIN ni de rôle. */
const { onCall, HttpsError } = require('firebase-functions/v2/https')
const { defineSecret } = require('firebase-functions/params')
const admin = require('firebase-admin')
const { REGION } = require('./src/config')
const { makeCore, AppError } = require('./src/core')
const { clientIp } = require('./src/ip')
const { ROUTES, asData } = require('./src/routes')

admin.initializeApp()
// Poivre des PIN : secret serveur (Secret Manager). Jamais dans le dépôt, jamais dans Firestore.
const PIN_PEPPER = defineSecret('PIN_PEPPER')

// App Check : vérifie que les appels viennent bien du site LYNAQE (complète l'authentification, ne la remplace JAMAIS).
// À activer (ENFORCE_APPCHECK=true dans functions/.env.<projet>) APRÈS enregistrement du site dans la console et déploiement de la clé reCAPTCHA.
const ENFORCE_APPCHECK = process.env.ENFORCE_APPCHECK === 'true'
const OPTS = { region: REGION, secrets: [PIN_PEPPER], cors: true, maxInstances: 20, enforceAppCheck: ENFORCE_APPCHECK }

// Adresse IP de référence — JAMAIS dictée par le navigateur (voir src/ip.js ; `req.ip` d'Express n'est jamais utilisé : il est dérivé des en-têtes).
// Production : « proxy » = X-Forwarded-For lu depuis la DROITE (entrées ajoutées par l'infrastructure), IP_TRUSTED_HOPS proxies de confiance sautés.
// Émulateur (seul cas où FUNCTIONS_EMULATOR est défini ET le projet commence par « demo- ») : en-tête de test X-Emulator-Client-Ip.
const EMULATED = process.env.FUNCTIONS_EMULATOR === 'true' && /^demo-/.test(process.env.GCLOUD_PROJECT || '')
const IP_MODE = EMULATED ? 'emulator' : (process.env.IP_TRUST_MODE === 'socket' ? 'socket' : 'proxy')
const IP_HOPS = Number(process.env.IP_TRUSTED_HOPS || 0)
const ipOf = (req) => {
  const r = req.rawRequest || {}
  const socketIp = (r.socket && r.socket.remoteAddress) || (r.connection && r.connection.remoteAddress) || ''
  return clientIp({ headers: r.headers || {}, socketIp, mode: IP_MODE, trustedHops: IP_HOPS })
}

let cached = null
function core() {
  if (!cached) {
    const pepper = process.env.PIN_PEPPER || PIN_PEPPER.value()
    cached = makeCore({ db: admin.firestore(), auth: admin.auth(), pepper })
  }
  return cached
}
const bearer = (req) => { const a = String((req.rawRequest && req.rawRequest.headers && req.rawRequest.headers.authorization) || ''); return /^Bearer /i.test(a) ? a.slice(7).trim() : '' }

/**
 * Session présentée : le jeton est RE-VÉRIFIÉ côté serveur avec contrôle de révocation (checkRevoked) — un compte désactivé ou dont les
 * jetons ont été révoqués est refusé immédiatement, sans attendre l'expiration naturelle (1 h). `sv` = version de session portée par le jeton,
 * comparée ensuite à la version actuelle du compte (voir core.actorOf).
 */
async function session(req) {
  const raw = bearer(req)
  if (!raw || !req.auth) throw new AppError('unauthenticated', 'Connexion requise.')
  let decoded
  try { decoded = await admin.auth().verifyIdToken(raw, true) }
  catch (e) { throw new AppError('unauthenticated', 'Votre session n’est plus valide. Reconnectez-vous.', { logout: true }) }
  return { uid: decoded.uid, session: { sv: decoded.sv } }
}

// Les opérations sont définies UNE SEULE FOIS (src/routes.js) : ces fonctions et l'API portable (sans Blaze) partagent le même code.
for (const [name, route] of Object.entries(ROUTES)) {
  exports[name] = onCall(OPTS, async (req) => {
    try {
      const ctx = { ip: ipOf(req), ipMode: IP_MODE }
      if (route.session) Object.assign(ctx, await session(req))
      return await route.run(core(), ctx, asData(req.data))
    } catch (e) {
      if (e instanceof AppError) throw new HttpsError(e.code, e.message, e.details || undefined)
      console.error('Erreur interne :', e && e.stack || e)
      throw new HttpsError('internal', 'Une erreur est survenue. Réessayez plus tard.')
    }
  })
}
