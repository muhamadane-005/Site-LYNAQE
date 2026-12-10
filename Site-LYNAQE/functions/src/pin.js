'use strict'
/* Hachage des PIN : HMAC-SHA256 avec un SECRET SERVEUR (« poivre », jamais dans Firestore ni dans le code)
   puis scrypt avec un sel aléatoire propre à chaque compte. Les paramètres sont stockés avec le hachage pour
   pouvoir les renforcer plus tard sans casser les comptes existants.
   ⚠️ Limite connue : un PIN de 4 chiffres n'a que 10 000 valeurs. Sans le poivre, un hachage volé est
   inexploitable ; avec lui il serait cassé instantanément. La vraie protection est donc la limitation des tentatives
   côté serveur et le secret du poivre (Secret Manager). */
const { scrypt, randomBytes, timingSafeEqual, createHmac } = require('node:crypto')

const PARAMS = { algo: 'scrypt', N: 32768, r: 8, p: 1, keylen: 32, v: 2 }   // v1 (N=16384) reste vérifiable ; ré-haché au prochain succès

function scryptAsync(secret, salt, params) {
  return new Promise((resolve, reject) => {
    scrypt(secret, salt, params.keylen, { N: params.N, r: params.r, p: params.p, maxmem: 128 * 1024 * 1024 }, (e, k) => (e ? reject(e) : resolve(k)))
  })
}
const pre = (pin, pepper) => createHmac('sha256', String(pepper)).update(String(pin)).digest()

/** Calcule { hash, salt, params } (base64) pour un PIN. */
async function hashPin(pin, pepper) {
  if (!pepper) throw new Error('poivre (PIN_PEPPER) absent')
  const salt = randomBytes(16)
  const key = await scryptAsync(pre(pin, pepper), salt, PARAMS)
  return { hash: key.toString('base64'), salt: salt.toString('base64'), params: PARAMS }
}

/** Vérifie un PIN contre un enregistrement ; comparaison à temps constant. */
async function verifyPin(pin, rec, pepper) {
  if (!pepper) throw new Error('poivre (PIN_PEPPER) absent')
  if (!rec || !rec.hash || !rec.salt) return false
  const params = Object.assign({}, PARAMS, rec.params || {})
  const key = await scryptAsync(pre(pin, pepper), Buffer.from(rec.salt, 'base64'), params)
  const want = Buffer.from(rec.hash, 'base64')
  return key.length === want.length && timingSafeEqual(key, want)
}

// Enregistrement factice : sert à égaliser le temps de réponse quand l'identifiant n'existe pas.
const DUMMY = { hash: Buffer.alloc(32).toString('base64'), salt: Buffer.alloc(16, 7).toString('base64'), params: PARAMS }
async function dummyVerify(pin, pepper) { await verifyPin(pin, DUMMY, pepper); return false }

/** Le hachage stocké utilise-t-il des paramètres plus faibles que les actuels ? (ré-hachage transparent à la connexion réussie) */
const needsRehash = (rec) => !rec || !rec.params || rec.params.N !== PARAMS.N || rec.params.r !== PARAMS.r || rec.params.p !== PARAMS.p

module.exports = { PARAMS, hashPin, verifyPin, dummyVerify, needsRehash }
