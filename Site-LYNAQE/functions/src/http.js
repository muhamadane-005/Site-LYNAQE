'use strict'
/* Couche HTTP de l'API portable — indépendante de l'hébergeur (serveur Node autonome, tests).
   Entrée : { method, path, headers, body (texte), socketIp }.  Sortie : { status, headers, body (texte JSON) }.

   CORS : n'est PAS une authentification (un script hors navigateur l'ignore) — il empêche seulement qu'une AUTRE page web, ouverte par un
   utilisateur connecté, déclenche des appels depuis son navigateur. Origines acceptées : liste explicite (ALLOWED_ORIGINS) et l'origine
   de l'API elle-même. La vraie protection reste le jeton de session, le PIN et les contrôles du cœur. */
const { ROUTES } = require('./routes')
const { wireError } = require('./api')

const MAX_BODY = 32 * 1024          // une requête légitime fait quelques centaines d'octets
const NAME = /^[A-Za-z]{3,40}$/

function parseOrigins(v) { return String(v || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean) }

function makeHttp(api, { allowedOrigins = [], extraAllowHeaders = [] } = {}) {
  const allowed = Array.isArray(allowedOrigins) ? allowedOrigins : parseOrigins(allowedOrigins)

  function cors(origin, host) {
    if (!origin) return {}
    let ok = allowed.indexOf(origin.replace(/\/+$/, '')) >= 0
    try { if (!ok && host && new URL(origin).host === host) ok = true } catch (e) { /* origine illisible : refusée */ }
    return ok ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Headers': ['Content-Type', 'Authorization'].concat(extraAllowHeaders).join(', '), 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '600' } : { Vary: 'Origin' }
  }
  const out = (status, bodyObj, extra) => ({ status, headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, extra), body: bodyObj === undefined ? '' : JSON.stringify(bodyObj) })

  async function handle({ method, path, headers, body, socketIp }) {
    const h = {}; for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = headers[k]
    const c = cors(h.origin, h.host)
    if (method === 'OPTIONS') return out(204, undefined, c)
    if (method !== 'POST') return out(405, wireError('invalid-argument', 'Méthode non autorisée.').body, Object.assign({ Allow: 'POST, OPTIONS' }, c))
    // Un navigateur d'un site non autorisé ne reçoit jamais de réponse exploitable (et la requête n'est pas exécutée).
    if (h.origin && !c['Access-Control-Allow-Origin']) return out(403, wireError('permission-denied', 'Origine non autorisée.').body, c)
    const name = String(path || '').split('?')[0].split('/').filter(Boolean).pop() || ''
    if (!NAME.test(name) || !Object.prototype.hasOwnProperty.call(ROUTES, name)) { const e = wireError('not-found', 'Service inconnu.'); return out(e.status, e.body, c) }
    if (!/^application\/json/i.test(h['content-type'] || '')) { const e = wireError('invalid-argument', 'Format de requête invalide.'); return out(e.status, e.body, c) }
    const text = String(body == null ? '' : body)
    if (text.length > MAX_BODY) { const e = wireError('invalid-argument', 'Requête trop volumineuse.'); return out(413, e.body, c) }
    let data
    try { const j = text ? JSON.parse(text) : {}; data = j && j.data } catch (e) { const er = wireError('invalid-argument', 'Requête illisible.'); return out(er.status, er.body, c) }
    const r = await api.handle(name, { data, authorization: h.authorization, headers: h, socketIp })
    return out(r.status, r.body, c)
  }
  return { handle }
}

module.exports = { makeHttp, parseOrigins }
