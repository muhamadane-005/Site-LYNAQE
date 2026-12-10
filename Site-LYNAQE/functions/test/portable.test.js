/* API PORTABLE (sans Cloud Functions / sans Blaze) : comportement de la couche HTTP — CORS, méthodes, format, taille, services inconnus.
   Les scénarios métier (connexion, PIN temporaire, réauthentification, révocation, IP forgée…) sont rejoués par callable.test.js avec API_BASE.
   Lancement : node functions/test/run-portable.mjs   (démarre le serveur portable sur l'émulateur, puis exécute les deux fichiers) */
const test = require('node:test')
const assert = require('node:assert/strict')
const BASE = process.env.API_BASE
const OK_ORIGIN = 'http://localhost:5500'
const post = (name, body, headers) => fetch(BASE + name, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}), body: typeof body === 'string' ? body : JSON.stringify(body) })

test('API portable : service inconnu, méthode, format et taille sont refusés proprement', { skip: !BASE }, async () => {
  let r = await post('nExistePas', { data: {} }); assert.equal(r.status, 404); assert.equal((await r.json()).error.status, 'NOT_FOUND')
  r = await post('constructor', { data: {} }); assert.equal(r.status, 404)                      // pas de contournement par les propriétés d'objet
  r = await fetch(BASE + 'authLogin'); assert.equal(r.status, 405)                              // GET refusé
  r = await fetch(BASE + 'authLogin', { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: '{}' }); assert.equal(r.status, 400)
  r = await post('authLogin', '{pas du json'); assert.equal(r.status, 400); assert.equal((await r.json()).error.status, 'INVALID_ARGUMENT')
  r = await post('authLogin', JSON.stringify({ data: { identifiant: 'A'.repeat(40000) } })); assert.equal(r.status, 413)
  r = await post('authLogin', { data: { identifiant: 'ZZZZ9999', pin: '1111' } }); assert.equal(r.status, 401)       // login inconnu : message neutre
  assert.equal((await r.json()).error.message, 'Identifiant ou code PIN incorrect.')
})

test('API portable : CORS limité aux origines autorisées, une page étrangère ne peut pas appeler l’API', { skip: !BASE }, async () => {
  let r = await fetch(BASE + 'authLogin', { method: 'OPTIONS', headers: { Origin: OK_ORIGIN, 'Access-Control-Request-Method': 'POST' } })
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), OK_ORIGIN)
  assert.match(r.headers.get('access-control-allow-headers'), /authorization/i)
  r = await fetch(BASE + 'authLogin', { method: 'OPTIONS', headers: { Origin: 'https://pirate.example', 'Access-Control-Request-Method': 'POST' } })
  assert.equal(r.headers.get('access-control-allow-origin'), null)
  // appel réel depuis une origine étrangère : NON exécuté (même un bon PIN ne produirait rien)
  r = await post('authLogin', { data: { identifiant: 'ZZZZ9999', pin: '1111' } }, { Origin: 'https://pirate.example' })
  assert.equal(r.status, 403); assert.equal(r.headers.get('access-control-allow-origin'), null)
  r = await post('authLogin', { data: { identifiant: 'ZZZZ9999', pin: '1111' } }, { Origin: OK_ORIGIN })
  assert.equal(r.status, 401); assert.equal(r.headers.get('access-control-allow-origin'), OK_ORIGIN)
  assert.equal(r.headers.get('cache-control'), 'no-store')
})
