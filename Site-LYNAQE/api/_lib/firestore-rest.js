/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Lecture de documents Firestore par l'API REST, AVEC le jeton Firebase de l'utilisateur.
   Aucune clé de compte de service : Firestore applique ses règles à cet utilisateur exactement comme dans le navigateur.
   Une lecture réussie prouve donc deux choses : le jeton est authentique ET les règles autorisent la lecture.
   Adresse de base : production par défaut ; l'émulateur (tests) se règle par LYNAQE_FIRESTORE_BASE (variable non secrète).
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

var DEFAULT_PROJECT = 'lynaqe-kaffrine';

function baseUrl(env) {
  env = env || process.env;
  if (env.LYNAQE_FIRESTORE_BASE) return String(env.LYNAQE_FIRESTORE_BASE).replace(/\/$/, '');
  return 'https://firestore.googleapis.com/v1/projects/' + (env.LYNAQE_FIREBASE_PROJECT || DEFAULT_PROJECT) + '/databases/(default)/documents';
}

/** Décode une valeur au format REST de Firestore vers une valeur JavaScript simple. */
function decodeValue(v) {
  if (v == null || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('referenceValue' in v) return v.referenceValue;
  if ('mapValue' in v) return decodeFields(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  return null;
}
function decodeFields(fields) {
  var o = {};
  Object.keys(fields || {}).forEach(function (k) { o[k] = decodeValue(fields[k]); });
  return o;
}

/**
 * Crée un lecteur de documents. `fetchImpl` est injectable (tests).
 * getDoc(chemin, idToken) → objet | null (document absent)
 * Erreurs : { code: 'unauthenticated' | 'permission-denied' | 'unavailable' }
 */
function createFirestore(options) {
  options = options || {};
  var fetchImpl = options.fetch || globalThis.fetch;
  return {
    async getDoc(path, idToken) {
      if (typeof path !== 'string' || !/^[A-Za-z0-9_\-\/]+$/.test(path) || path.indexOf('//') >= 0) throw { code: 'invalid-path' };
      var headers = { Accept: 'application/json' };
      if (idToken) headers.Authorization = 'Bearer ' + idToken;
      var res;
      try { res = await fetchImpl(baseUrl(options.env) + '/' + path, { headers: headers }); }
      catch (e) { throw { code: 'unavailable' }; }
      if (res.status === 404) return null;
      if (res.status === 401) throw { code: 'unauthenticated' };
      if (res.status === 403) throw { code: 'permission-denied' };
      if (!res.ok) throw { code: 'unavailable' };
      var json = await res.json();
      return decodeFields(json.fields || {});
    }
  };
}

module.exports = { createFirestore: createFirestore, decodeFields: decodeFields, decodeValue: decodeValue, baseUrl: baseUrl };
