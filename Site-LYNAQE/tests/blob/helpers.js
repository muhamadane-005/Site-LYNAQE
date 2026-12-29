/* Aides de test : faux Firestore (selon le jeton), faux magasin Blob, requêtes/réponses Node simulées. */
'use strict';
const { createHandlers } = require('../../api/_lib/handlers');

/** Jeton Firebase factice : seule la charge utile est lue par le serveur ; la validité est celle que décide le FAUX Firestore. */
function token(uid, extra) {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return b({ alg: 'RS256' }) + '.' + b(Object.assign({ sub: uid, aud: 'lynaqe-kaffrine', exp: Math.floor(Date.now() / 1000) + 3600 }, extra || {})) + '.sig-' + uid;
}

/**
 * Faux Firestore. `docs` = { 'users/u1': {...} }. `deny(path, tokenUid)` peut simuler un refus des règles.
 * Un jeton absent ne lit que `publicDocs`. Un jeton « .sig-bad » est rejeté (401).
 */
function fakeFirestore(docs, opts) {
  opts = opts || {};
  const calls = [];
  return {
    calls,
    async getDoc(path, tk) {
      calls.push({ path, authed: !!tk });
      if (tk && /\.sig-bad$/.test(tk)) throw { code: 'unauthenticated' };
      if (opts.down) throw { code: 'unavailable' };
      const uid = tk ? tk.split('.sig-')[1] : null;
      if (opts.deny && opts.deny(path, uid)) throw { code: 'permission-denied' };
      if (!tk && !(opts.anonRead || []).some((p) => p === path)) {
        if (path in docs) throw { code: 'permission-denied' };
        throw { code: 'permission-denied' };
      }
      return path in docs ? JSON.parse(JSON.stringify(docs[path])) : null;
    }
  };
}

/** Faux Blob : enregistre les opérations, ne touche aucun réseau. */
function fakeBlob(opts) {
  opts = opts || {};
  const log = { upload: [], sign: [], del: [], head: [] };
  return {
    log,
    async handleUpload(o) {
      const cfg = await o.onBeforeGenerateToken(o.body.payload.pathname, o.body.payload.clientPayload, false);
      log.upload.push({ store: o.store, pathname: o.body.payload.pathname, cfg });
      return { type: 'blob.generate-presigned-url', presignedUrlPayload: { delegationToken: 'fake-delegation', signature: 'fake-signature', params: {} } };
    },
    async sign(o) { log.sign.push(o); return { url: 'https://fake.' + o.store + '.blob.example/' + o.pathname + '?sig=1&exp=' + o.validUntil }; },
    async del(o) { log.del.push(o); },
    async head(o) { log.head.push(o); return opts.head ? opts.head(o) : null; }
  };
}

function mockRes() {
  const r = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(b) { this.body = b || ''; this.ended = true; } };
  Object.defineProperty(r, 'json', { get() { return this.body ? JSON.parse(this.body) : null; } });
  return r;
}
async function call(handler, { method = 'POST', body, authToken } = {}) {
  const req = { method, headers: authToken ? { authorization: 'Bearer ' + authToken } : {}, body };
  const res = mockRes();
  await handler(req, res);
  return res;
}
function uploadBody(pathname, contentType, size) {
  return { type: 'blob.generate-presigned-url', payload: { pathname, clientPayload: JSON.stringify({ contentType, size }), multipart: false } };
}
function make(docs, fsOpts, blobOpts, now) {
  const fs = fakeFirestore(docs, fsOpts), blob = fakeBlob(blobOpts);
  const h = createHandlers({ fs, blob, now: now || (() => 1700000000000), env: { LYNAQE_FIREBASE_PROJECT: 'lynaqe-kaffrine' } });
  return { fs, blob, h };
}
module.exports = { token, fakeFirestore, fakeBlob, mockRes, call, uploadBody, make };
