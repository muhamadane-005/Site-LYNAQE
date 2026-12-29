/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Identité côté serveur (Firebase Authentication + profils Firestore)
   1. Le navigateur envoie son jeton Firebase (en-tête Authorization: Bearer …).
   2. Le serveur lit users/{uid} AVEC ce jeton : Firestore refuse tout jeton falsifié, expiré ou d'un autre projet.
   3. Les autres profils nécessaires (students, asca-users, vs-membres) sont lus de la même façon, selon la zone demandée.
   Le rôle n'est JAMAIS pris dans le jeton ni dans le corps de la requête : uniquement dans Firestore (comme les règles).
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

var UID = /^[A-Za-z0-9_-]{1,128}$/;

function bearerToken(req) {
  var h = req && req.headers && (req.headers.authorization || req.headers.Authorization);
  if (typeof h !== 'string') return '';
  var m = /^Bearer\s+([A-Za-z0-9._~+\/-]+=*)$/.exec(h.trim());
  return m && m[1].length < 4096 ? m[1] : '';
}

/** Lit l'identifiant du compte dans le jeton SANS le valider (la validation est faite par Firestore à la lecture suivante). */
function claimsOf(token, env, now) {
  env = env || process.env;
  var parts = String(token || '').split('.');
  if (parts.length !== 3) return null;
  var p;
  try { p = JSON.parse(Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')); } catch (e) { return null; }
  if (!p || typeof p.sub !== 'string' || !UID.test(p.sub)) return null;
  var nowS = Math.floor((now == null ? Date.now() : now) / 1000);
  if (typeof p.exp === 'number' && p.exp < nowS - 5) return null;                       // jeton expiré (contrôle de cohérence ; Firestore revalide)
  var project = env.LYNAQE_FIREBASE_PROJECT || 'lynaqe-kaffrine';
  if (p.aud && p.aud !== project) return null;                                            // jeton d'un autre projet
  return { uid: p.sub };
}

/**
 * Identifie l'appelant. Retourne :
 *   { anonymous: true }                                        aucun jeton
 *   { anonymous: false, token, uid, user }                     jeton accepté par Firestore (user peut être null : compte sans profil)
 *   { error: 'invalid-token' | 'unavailable' }
 */
async function authenticate(req, fs, env, now) {
  var token = bearerToken(req);
  if (!token) return { anonymous: true };
  var c = claimsOf(token, env, now);
  if (!c) return { error: 'invalid-token' };
  try {
    var user = await fs.getDoc('users/' + c.uid, token);
    return { anonymous: false, token: token, uid: c.uid, user: user };
  } catch (e) {
    if (e && (e.code === 'unauthenticated' || e.code === 'permission-denied')) return { error: 'invalid-token' };
    return { error: 'unavailable' };
  }
}

/**
 * Complète les faits nécessaires à une décision. `wants` : { student, asca, vsOrg }.
 * Un profil illisible (refus) est traité comme absent : aucun droit n'en découle.
 */
async function loadFacts(fs, who, wants) {
  wants = wants || {};
  var facts = { uid: who.uid, user: who.user || null, student: null, asca: null, vsMembre: function () { return null; } };
  var memo = who.memo = who.memo || {};              // une même lecture n'est faite qu'une fois par requête (ex. 30 images d'un album)
  async function read(path) {
    if (Object.prototype.hasOwnProperty.call(memo, path)) return memo[path];
    try { memo[path] = await fs.getDoc(path, who.token); }
    catch (e) { if (e && e.code === 'unavailable') throw e; memo[path] = null; }
    return memo[path];
  }
  if (facts.user && facts.user.actif !== false) {
    if (wants.student) facts.student = await read('students/' + who.uid);
    if (wants.asca) facts.asca = await read('asca-users/' + who.uid);
    if (wants.vsOrg) {
      var m = await read('vs-membres/' + wants.vsOrg + '__' + who.uid);
      facts.vsMembre = function (org) { return org === wants.vsOrg ? m : null; };
    }
  }
  return facts;
}

module.exports = { bearerToken: bearerToken, claimsOf: claimsOf, authenticate: authenticate, loadFacts: loadFacts, UID: UID };
