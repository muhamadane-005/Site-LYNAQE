'use strict'
/* API portable (SANS Cloud Functions, donc sans forfait Blaze) : exécute les MÊMES opérations (src/routes.js, src/core.js) depuis
   n'importe quel hébergeur Node gratuit. Le format d'échange reste celui des fonctions « callable » de Firebase
   ({ data } → { result } ou { error: { status, message, details } }) : le navigateur et les tests n'ont donc presque rien à changer.

   Sécurité (inchangée) :
     • rien n'est cru sur parole : le jeton de session est revérifié ICI (signature, expiration, REVOCATION) puis la version de session
       (`sv`) est comparée à celle du compte par le cœur (core.actorOf) ;
     • l'adresse IP vient de l'infrastructure (voir src/ip.js), jamais d'un en-tête que le navigateur peut forger ;
     • les messages d'erreur sont ceux du cœur (déjà rédigés pour l'utilisateur) ; toute autre panne reste générique. */
const { makeCore, AppError } = require('./core')
const { clientIp } = require('./ip')
const { ROUTES, asData } = require('./routes')

// Codes du cœur → « status » du protocole callable et code HTTP correspondant.
const WIRE = {
  'invalid-argument': ['INVALID_ARGUMENT', 400], 'failed-precondition': ['FAILED_PRECONDITION', 400], 'out-of-range': ['OUT_OF_RANGE', 400],
  unauthenticated: ['UNAUTHENTICATED', 401], 'permission-denied': ['PERMISSION_DENIED', 403], 'not-found': ['NOT_FOUND', 404],
  'already-exists': ['ALREADY_EXISTS', 409], aborted: ['ABORTED', 409], 'resource-exhausted': ['RESOURCE_EXHAUSTED', 429],
  unavailable: ['UNAVAILABLE', 503], internal: ['INTERNAL', 500]
}
function wireError(code, message, details) {
  const [status, http] = WIRE[code] || WIRE.internal
  return { status: http, body: { error: Object.assign({ message, status }, details ? { details } : {}) } }
}

/**
 * @param {object} o { db, auth, pepper, ipMode: 'proxy'|'socket'|'emulator', ipHops, log }
 *   ipMode « socket » = adresse fournie par l'hébergeur (ex. adresse de la connexion TCP) passée telle quelle comme `socketIp`.
 */
function makeApi({ db, auth, pepper, ipMode = 'socket', ipHops = 0, log = console }) {
  const core = makeCore({ db, auth, pepper })

  async function session(authorization) {
    const m = /^Bearer\s+(.+)$/i.exec(String(authorization || '').trim())
    if (!m) throw new AppError('unauthenticated', 'Connexion requise.')
    let decoded
    try { decoded = await auth.verifyIdToken(m[1].trim(), true) }     // true = contrôle de révocation : effet immédiat
    catch (e) { throw new AppError('unauthenticated', 'Votre session n’est plus valide. Reconnectez-vous.', { logout: true }) }
    return { uid: decoded.uid, session: { sv: decoded.sv } }
  }

  /** @returns {Promise<{status:number, body:object}>} */
  async function handle(name, { data, authorization, headers, socketIp } = {}) {
    const route = Object.prototype.hasOwnProperty.call(ROUTES, name) ? ROUTES[name] : null
    if (!route) return wireError('not-found', 'Service inconnu.')
    try {
      const x = { ipMode, ip: clientIp({ headers: headers || {}, socketIp: socketIp || '', mode: ipMode, trustedHops: ipHops }) }
      if (route.session) Object.assign(x, await session(authorization))
      return { status: 200, body: { result: await route.run(core, x, asData(data)) } }
    } catch (e) {
      if (e instanceof AppError) return wireError(e.code, e.message, e.details)
      log.error('Erreur interne :', (e && e.stack) || e)
      return wireError('internal', 'Une erreur est survenue. Réessayez plus tard.')
    }
  }
  return { handle, core }
}

module.exports = { makeApi, wireError }
