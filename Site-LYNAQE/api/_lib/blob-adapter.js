/* ═══════════════════════════════════════════════════════════════════════════
   LYNAQE — Adaptateur Vercel Blob (seul fichier qui importe @vercel/blob)
   Authentification : OIDC (géré par Vercel) + identifiant EXPLICITE du magasin visé (blob-config.js). Aucun jeton lecture/écriture.
   Interface (remplaçable par un faux dans les tests) :
     handleUpload({ store, request, body, onBeforeGenerateToken })  → charge « presigned » (le fichier ne transite pas par la fonction)
     sign({ store, pathname, validUntil })                          → { url }  adresse signée en lecture seule, expirant à validUntil
     del({ store, pathname })                                       → supprime (sans erreur si le fichier est déjà absent)
     head({ store, pathname })                                      → { uploadedAt } | null
   Aucune valeur de configuration n'est renvoyée ni journalisée.
═══════════════════════════════════════════════════════════════════════════ */
'use strict';

var config = require('./blob-config');
var policy = require('./policy');


function normId(id) { id = String(id || '').toLowerCase(); return id.indexOf('store_') === 0 ? id.slice(6) : id; }
/** storeId inscrit dans une autorisation (delegationToken = <charge utile base64url>.<signature>), '' si illisible. */
function storeOfDelegation(token) {
  try {
    var seg = String(token || '').split('.')[0];
    var j = JSON.parse(Buffer.from(seg.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8'));
    return normId(j && j.storeId);
  } catch (e) { return ''; }
}
/** Le chemin doit appartenir à une zone de CE magasin (un fichier privé ne passe jamais par le magasin public, et inversement). */
function assertPathInStore(store, pathname) {
  var parsed = policy.parsePath(pathname);
  if (!parsed.ok || parsed.store !== store) throw { code: 'store-mismatch', reason: 'path' };
}
/** L'autorisation délivrée par Vercel doit viser le magasin attendu (sinon on n'en fait rien). */
function assertTokenStore(tok, cfg) {
  if (!tok || storeOfDelegation(tok.delegationToken) !== normId(cfg.storeId)) throw { code: 'store-mismatch', reason: 'token' };
}
/** Une adresse signée doit pointer vers l'hôte du magasin attendu, avec le bon niveau d'accès : <storeId>.<private|public>.blob.vercel-storage.com. */
function assertUrlStore(url, store, cfg) {
  var host = '';
  try { host = new URL(url).hostname.toLowerCase(); } catch (e) { host = ''; }
  var m = /^([a-z0-9]+)\.(public|private)\.blob\.vercel-storage\.com$/.exec(host);
  if (!m || m[1] !== normId(cfg.storeId) || m[2] !== store) throw { code: 'store-mismatch', reason: 'url' };
}

function createBlobAdapter(env, deps) {
  env = env || process.env;
  deps = deps || {};
  var sdk = deps.sdk || null, client = deps.client || null, oidc = null;     // deps.sdk / deps.client : faux SDK des tests
  function load() { if (!sdk) sdk = require('@vercel/blob'); if (!client) client = require('@vercel/blob/client'); }
  /**
   * Identifiants d'un appel : { storeId, oidcToken }. Le jeton OIDC (géré par Vercel) est obtenu ICI et passé explicitement avec le storeId :
   * sans cela, si l'OIDC est indisponible, le SDK retomberait en silence sur BLOB_READ_WRITE_TOKEN (s'il existe) et ignorerait le storeId,
   * donc pourrait écrire dans un AUTRE magasin. Ici : pas d'OIDC = échec fermé.
   */
  async function authFor(cfg, store) {
    var tok = '';
    try {
      if (deps.getOidcToken) tok = await deps.getOidcToken();
      else { if (!oidc) oidc = require('@vercel/oidc'); tok = await oidc.getVercelOidcToken(); }
    } catch (e) { tok = ''; }
    tok = typeof tok === 'string' ? tok.trim() : '';
    if (!tok) throw { code: 'store-not-configured', store: store, reason: 'oidc', seen: config.seenNames(env) };
    return { storeId: cfg.storeId, oidcToken: tok };
  }
  return {
    async handleUpload(o) {
      var cfg = config.storeConfig(o.store, env, true);          // échoue de façon fermée AVANT tout appel au SDK
      assertPathInStore(o.store, o.body && o.body.payload && o.body.payload.pathname);
      load();
      return client.handleUploadPresigned({
        request: o.request, body: o.body, webhookPublicKey: cfg.webhookPublicKey,   // la clé de CE magasin (le SDK lirait sinon BLOB_WEBHOOK_PUBLIC_KEY)
        getSignedToken: async function (pathname, clientPayload, multipart) {
          var c = await o.onBeforeGenerateToken(pathname, clientPayload, multipart);
          var a = await authFor(cfg, o.store);
          var token = await sdk.issueSignedToken({
            storeId: a.storeId, oidcToken: a.oidcToken, pathname: pathname, operations: ['put'],
            validUntil: c.validUntil, allowedContentTypes: c.allowedContentTypes, maximumSizeInBytes: c.maximumSizeInBytes
          });
          assertTokenStore(token, cfg);
          return { token: token, urlOptions: { validUntil: c.validUntil, allowedContentTypes: c.allowedContentTypes, maximumSizeInBytes: c.maximumSizeInBytes, addRandomSuffix: c.addRandomSuffix, allowOverwrite: c.allowOverwrite } };
        }
      });
    },
    async sign(o) {
      var cfg = config.storeConfig(o.store, env);
      assertPathInStore(o.store, o.pathname);
      load();
      var a = await authFor(cfg, o.store);
      var signed = await sdk.issueSignedToken({ storeId: a.storeId, oidcToken: a.oidcToken, pathname: o.pathname, operations: ['get'], validUntil: o.validUntil });
      assertTokenStore(signed, cfg);
      var r = await sdk.presignUrl(signed, { operation: 'get', pathname: o.pathname, validUntil: o.validUntil, access: o.store === 'private' ? 'private' : 'public' });
      assertUrlStore(r.presignedUrl, o.store, cfg);
      return { url: r.presignedUrl };
    },
    async del(o) {
      var cfg = config.storeConfig(o.store, env);
      assertPathInStore(o.store, o.pathname);
      load();
      var a = await authFor(cfg, o.store);
      try { await sdk.del(o.pathname, { storeId: a.storeId, oidcToken: a.oidcToken }); }
      catch (e) { if (e && e.name === 'BlobNotFoundError') return; throw e; }
    },
    async head(o) {
      var cfg = config.storeConfig(o.store, env);
      assertPathInStore(o.store, o.pathname);
      load();
      var a = await authFor(cfg, o.store);
      try { var h = await sdk.head(o.pathname, { storeId: a.storeId, oidcToken: a.oidcToken }); return { uploadedAt: h && h.uploadedAt ? new Date(h.uploadedAt).getTime() : 0 }; }
      catch (e) { if (e && e.name === 'BlobNotFoundError') return null; throw e; }
    }
  };
}

module.exports = { createBlobAdapter: createBlobAdapter };
