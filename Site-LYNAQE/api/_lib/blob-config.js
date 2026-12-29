/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Configuration des deux magasins Vercel Blob (authentification OIDC, aucun jeton lecture/écriture)
     public  = lynaqe-public  (contenus affichés aux visiteurs : adresses durables, non devinables)
     privé   = lynaqe-private (contenus soumis à autorisation : jamais d'adresse permanente, seulement des adresses signées courtes)

   Vercel génère, pour chaque magasin connecté au projet, un groupe de variables préfixées :
     groupe 1 : BLOB_STORE_ID   · BLOB_WEBHOOK_PUBLIC_KEY
     groupe 2 : BLOB2_STORE_ID  · BLOB2_WEBHOOK_PUBLIC_KEY
   L'authentification des appels se fait par OIDC (VERCEL_OIDC_TOKEN, géré par Vercel — jamais créé ni lu ici).
   BLOB_READ_WRITE_TOKEN n'est ni supposé ni utilisé : chaque appel reçoit EXPLICITEMENT le storeId de son magasin,
   et la clé publique de webhook de SON magasin (le SDK lirait sinon BLOB_STORE_ID / BLOB_WEBHOOK_PUBLIC_KEY, c'est-à-dire le groupe 1 seulement).

   ASSOCIATION CONFIRMÉE par le propriétaire du projet (Vercel → Settings → Environment Variables) :
     lynaqe-private  →  groupe BLOB   (BLOB_STORE_ID,  BLOB_WEBHOOK_PUBLIC_KEY)
     lynaqe-public   →  groupe BLOB2  (BLOB2_STORE_ID, BLOB2_WEBHOOK_PUBLIC_KEY)
   Elle est écrite UNE SEULE FOIS, ici, et ne peut être modifiée par aucune variable d'environnement : une valeur d'environnement erronée ne peut donc
   pas échanger les deux magasins. Si une variable manque, l'opération échoue de façon fermée (503 « magasin non configuré »).
   Aucune valeur secrète n'est jamais lue pour être renvoyée ou journalisée.
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

/** Groupes de variables générés par Vercel (liste fermée). */
var GROUPS = Object.freeze({
  BLOB:  { storeId: 'BLOB_STORE_ID',  webhookKey: 'BLOB_WEBHOOK_PUBLIC_KEY' },
  BLOB2: { storeId: 'BLOB2_STORE_ID', webhookKey: 'BLOB2_WEBHOOK_PUBLIC_KEY' }
});

/** Association magasin LYNAQE → groupe de variables (confirmée). Gelée : non modifiable à l'exécution. */
var ASSOCIATION = Object.freeze({ public: 'BLOB2', private: 'BLOB' });

function prefixFor(store) {
  if (store !== 'public' && store !== 'private') throw { code: 'store-unknown' };
  var p = ASSOCIATION[store];
  return Object.prototype.hasOwnProperty.call(GROUPS, p) ? p : '';
}
function readVar(env, name) {
  var v = env[name];
  return typeof v === 'string' && v.trim() ? v.trim() : '';
}
/** État d'une variable SANS jamais exposer sa valeur : 'ok' | 'empty' (présente mais vide) | 'absent'. */
function varState(env, name) {
  var v = env[name];
  if (typeof v !== 'string') return 'absent';
  return v.trim() ? 'ok' : 'empty';
}

/**
 * Motifs de refus (liste FERMÉE, reprise telle quelle dans la réponse 503 — jamais une valeur, jamais un message libre) :
 *   association        l'association magasin → groupe est inconnue (garde interne, inatteignable tant que ASSOCIATION est gelée)
 *   same-group         les deux magasins pointeraient vers le même groupe de variables (garde interne)
 *   store-id-absent    la variable <GROUPE>_STORE_ID n'existe pas dans l'environnement de la fonction
 *   store-id-empty     la variable <GROUPE>_STORE_ID existe mais est vide
 *   same-store-id      <GROUPE>_STORE_ID égale l'identifiant de l'AUTRE magasin (un fichier privé pourrait être traité comme public)
 *   webhook-key-absent la variable <GROUPE>_WEBHOOK_PUBLIC_KEY n'existe pas (exigée pour l'envoi seulement)
 *   webhook-key-empty  la variable <GROUPE>_WEBHOOK_PUBLIC_KEY existe mais est vide
 *   oidc               aucun jeton OIDC (défini dans blob-adapter.js)
 */
var REASONS = Object.freeze(['association', 'same-group', 'store-id-absent', 'store-id-empty', 'same-store-id', 'webhook-key-absent', 'webhook-key-empty', 'oidc']);

/** Noms (jamais les valeurs) des variables de la famille Blob présentes dans l'environnement : repère un nom mal orthographié ou un autre préfixe. */
function seenNames(env) {
  try {
    return Object.keys(env || {}).filter(function (k) { return /^BLOB[A-Z0-9_]{0,24}_(STORE_ID|WEBHOOK_PUBLIC_KEY)$/.test(k); }).sort().slice(0, 12);
  } catch (e) { return []; }
}
function notConfigured(store, reason, env) {
  var e = { code: 'store-not-configured', store: store, reason: reason };
  if (reason !== 'association' && reason !== 'same-group') e.seen = seenNames(env);
  return e;
}
function normalizeId(id) { return id.indexOf('store_') === 0 ? id.slice(6) : id; }

/**
 * Configuration d'UN magasin : { prefix, storeId, webhookPublicKey }.
 * Lève { code:'store-not-configured' } si l'association n'est pas renseignée, si une variable manque, ou si les deux magasins
 * se confondent (même groupe ou même identifiant : un fichier privé pourrait alors être traité comme public).
 * `needWebhook` : la clé de webhook n'est exigée que pour l'envoi (flux « presigned »).
 */
function storeConfig(store, env, needWebhook) {
  env = env || process.env;
  var prefix = prefixFor(store);
  if (!prefix) throw notConfigured(store, 'association', env);
  var other = store === 'public' ? 'private' : 'public', otherPrefix = prefixFor(other);
  if (otherPrefix && otherPrefix === prefix) throw notConfigured(store, 'same-group', env);
  var idState = varState(env, GROUPS[prefix].storeId);
  if (idState !== 'ok') throw notConfigured(store, idState === 'empty' ? 'store-id-empty' : 'store-id-absent', env);
  var storeId = readVar(env, GROUPS[prefix].storeId);
  if (otherPrefix) {
    var otherId = readVar(env, GROUPS[otherPrefix].storeId);
    if (otherId && normalizeId(otherId) === normalizeId(storeId)) throw notConfigured(store, 'same-store-id', env);
  }
  var key = '';
  if (needWebhook) {
    var keyState = varState(env, GROUPS[prefix].webhookKey);
    if (keyState !== 'ok') throw notConfigured(store, keyState === 'empty' ? 'webhook-key-empty' : 'webhook-key-absent', env);
    key = readVar(env, GROUPS[prefix].webhookKey);
  }
  return { prefix: prefix, storeId: storeId, webhookPublicKey: key };
}

/** Vrai si les deux magasins sont associés à deux groupes différents, avec deux identifiants différents. */
function storesDistinct(env) {
  try { var a = storeConfig('public', env), b = storeConfig('private', env); return normalizeId(a.storeId) !== normalizeId(b.storeId); }
  catch (e) { return false; }
}

module.exports = { GROUPS: GROUPS, ASSOCIATION: ASSOCIATION, REASONS: REASONS, prefixFor: prefixFor, storeConfig: storeConfig, storesDistinct: storesDistinct, seenNames: seenNames };
