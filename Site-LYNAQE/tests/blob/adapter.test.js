'use strict';
/* Adaptateur Vercel Blob : OIDC + identifiant EXPLICITE de chaque magasin, flux d'envoi « presigned », séparation stricte public / privé.
   Association confirmée : lynaqe-private = groupe BLOB, lynaqe-public = groupe BLOB2.
   Les valeurs ci-dessous sont des VALEURS DE TEST fictives. Aucun appel à Vercel : faux SDK, ou vrai SDK avec `fetch` intercepté. */
const test = require('node:test');
const assert = require('node:assert');
const { createBlobAdapter } = require('../../api/_lib/blob-adapter');
const policy = require('../../api/_lib/policy');

const ENV = { BLOB_STORE_ID: 'store_privatestore1', BLOB_WEBHOOK_PUBLIC_KEY: 'kPriv', BLOB2_STORE_ID: 'store_publicstore2', BLOB2_WEBHOOK_PUBLIC_KEY: 'kPub' };
const ID = { private: 'privatestore1', public: 'publicstore2' };            // identifiants sans « store_ »
const KEY = { private: 'kPriv', public: 'kPub' };
const oidc = async () => 'oidc-test-token';

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
/** Autorisation telle que l'API Vercel la renvoie : charge utile (avec le storeId) + signature. */
const delegation = (storeId, pathname, ops) => b64({ storeId: 'store_' + storeId, pathname, operations: ops, validUntil: Date.now() + 600000 }) + '.sig';

/** Faux SDK. `wrongStore` : l'API « se trompe » de magasin dans l'autorisation ; `wrongHost` : l'adresse signée vise un autre magasin. */
function fakeSdk(opts) {
  opts = opts || {};
  const calls = [];
  const sdk = {
    async issueSignedToken(o) { calls.push({ fn: 'issueSignedToken', o }); return { delegationToken: delegation(opts.wrongStore || normalize(o.storeId), o.pathname, o.operations), clientSigningToken: 'C', validUntil: o.validUntil }; },
    async presignUrl(t, o) { calls.push({ fn: 'presignUrl', t, o }); const sid = opts.wrongHost || JSON.parse(Buffer.from(t.delegationToken.split('.')[0], 'base64url')).storeId.replace(/^store_/, ''); return { presignedUrl: `https://${sid}.${o.access}.blob.vercel-storage.com/${o.pathname}?sig` }; },
    async del(p, o) { calls.push({ fn: 'del', p, o }); },
    async head(p, o) { calls.push({ fn: 'head', p, o }); return { uploadedAt: '2026-01-01T00:00:00Z' }; }
  };
  const client = {
    async handleUploadPresigned(o) {
      const c = await o.getSignedToken(o.body.payload.pathname, o.body.payload.clientPayload, !!o.body.payload.multipart);
      calls.push({ fn: 'handleUploadPresigned', webhookPublicKey: o.webhookPublicKey, signed: c });
      return { type: 'blob.generate-presigned-url', presignedUrlPayload: { delegationToken: c.token.delegationToken, signature: 'S', params: {} } };
    }
  };
  return { sdk, client, calls };
}
const normalize = (id) => String(id).replace(/^store_/, '');
const make = (opts, env) => { const f = fakeSdk(opts); return { f, a: createBlobAdapter(env || ENV, { sdk: f.sdk, client: f.client, getOidcToken: oidc }) }; };
const body = (p) => ({ type: 'blob.generate-presigned-url', payload: { pathname: p, clientPayload: '{}', multipart: false } });
const cfg = { allowedContentTypes: ['image/jpeg'], maximumSizeInBytes: 99, validUntil: 555, addRandomSuffix: true, allowOverwrite: false };

/** Un chemin valide pour chaque zone de la table de politique. */
const SAMPLE = { militaire: 'militaire/photos/doc1/a.jpg', 'asca-presentation': 'asca-presentation/i1/a.png', vs: 'vs/gosco/i1/a.jpg', albums: 'albums/Fete/a.jpg', 'asca-media': 'asca-media/lycee/m1/a.jpg', exercices: 'exercices/profA/ex1/a.pdf' };

test('SDK @vercel/blob 3.x : les fonctions utilisées par l’adaptateur existent (import CommonJS)', () => {
  const sdk = require('@vercel/blob'), client = require('@vercel/blob/client');
  for (const f of ['del', 'head', 'issueSignedToken', 'presignUrl']) assert.strictEqual(typeof sdk[f], 'function', f);
  assert.strictEqual(typeof client.handleUploadPresigned, 'function');
  assert.strictEqual(typeof client.uploadPresigned, 'function');
  assert.strictEqual(typeof require('@vercel/oidc').getVercelOidcToken, 'function');
  assert.match(JSON.parse(require('node:fs').readFileSync(require.resolve('@vercel/blob').replace(/dist[\\/].*$/, 'package.json'), 'utf8')).version, /^3\./);
});

test('adaptateur : variables absentes → chaque opération échoue de façon fermée (aucun appel au SDK)', async () => {
  const { f, a } = make({}, {});
  const closed = (e) => e && e.code === 'store-not-configured';
  await assert.rejects(() => a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: Date.now() + 1000 }), closed);
  await assert.rejects(() => a.del({ store: 'public', pathname: SAMPLE.militaire }), closed);
  await assert.rejects(() => a.head({ store: 'private', pathname: SAMPLE.albums }), closed);
  await assert.rejects(() => a.handleUpload({ store: 'public', request: {}, body: body(SAMPLE.militaire), onBeforeGenerateToken: async () => ({}) }), closed);
  assert.strictEqual(f.calls.length, 0);
});

test('adaptateur : un magasin inconnu est refusé', async () => {
  const { a } = make();
  await assert.rejects(() => a.del({ store: 'autre', pathname: 'x/y' }), (e) => e && e.code === 'store-unknown');
});

test('MATRICE : pour chaque zone, envoi / signature / suppression / lecture d’état utilisent le storeId et la clé de webhook DE SON magasin', async () => {
  for (const [area, path] of Object.entries(SAMPLE)) {
    const store = policy.AREAS[area].store, other = store === 'public' ? 'private' : 'public';
    const { f, a } = make();
    await a.handleUpload({ store, request: {}, body: body(path), onBeforeGenerateToken: async () => cfg });
    if (store === 'private') await a.sign({ store, pathname: path, validUntil: 123 });
    await a.del({ store, pathname: path });
    await a.head({ store, pathname: path });
    const sdkCalls = f.calls.filter((c) => c.fn === 'issueSignedToken' || c.fn === 'del' || c.fn === 'head');
    assert.ok(sdkCalls.length >= 3, area);
    for (const c of sdkCalls) {
      assert.strictEqual(normalize(c.o.storeId), ID[store], `${area} (${c.fn}) : storeId du magasin ${store}`);
      assert.notStrictEqual(normalize(c.o.storeId), ID[other], `${area} (${c.fn}) : jamais le storeId de l’autre magasin`);
      assert.strictEqual(c.o.oidcToken, 'oidc-test-token'); assert.ok(!('token' in c.o), 'aucun jeton lecture/écriture');
    }
    assert.strictEqual(f.calls.find((c) => c.fn === 'handleUploadPresigned').webhookPublicKey, KEY[store], `${area} : clé de webhook du magasin ${store}`);
  }
});

test('association confirmée : zones privées (albums, asca-media, exercices) → BLOB ; zones publiques (militaire, asca-presentation, vs) → BLOB2', async () => {
  const priv = ['albums', 'asca-media', 'exercices'], pub = ['militaire', 'asca-presentation', 'vs'];
  assert.deepStrictEqual(Object.keys(policy.AREAS).filter((k) => policy.AREAS[k].store === 'private').sort(), [...priv].sort());
  assert.deepStrictEqual(Object.keys(policy.AREAS).filter((k) => policy.AREAS[k].store === 'public').sort(), [...pub].sort());
  for (const [area, expected] of [...priv.map((x) => [x, 'store_privatestore1']), ...pub.map((x) => [x, 'store_publicstore2'])]) {
    const { f, a } = make();
    await a.del({ store: policy.AREAS[area].store, pathname: SAMPLE[area] });
    assert.strictEqual(f.calls[0].o.storeId, expected, area);
  }
});

test('séparation : un chemin privé ne passe jamais par le magasin public, ni un chemin public par le magasin privé (aucun appel au SDK)', async () => {
  for (const [area, path] of Object.entries(SAMPLE)) {
    const wrong = policy.AREAS[area].store === 'public' ? 'private' : 'public';
    const { f, a } = make(); const bad = (e) => e && e.code === 'store-mismatch';
    await assert.rejects(() => a.handleUpload({ store: wrong, request: {}, body: body(path), onBeforeGenerateToken: async () => cfg }), bad, area + ' envoi');
    await assert.rejects(() => a.sign({ store: wrong, pathname: path, validUntil: 1 }), bad, area + ' signature');
    await assert.rejects(() => a.del({ store: wrong, pathname: path }), bad, area + ' suppression');
    await assert.rejects(() => a.head({ store: wrong, pathname: path }), bad, area + ' état');
    assert.strictEqual(f.calls.length, 0, area + ' : aucun appel au SDK');
  }
  const { a } = make();
  await assert.rejects(() => a.del({ store: 'public', pathname: 'secret/x/y.jpg' }), (e) => e && e.code === 'store-mismatch', 'chemin hors zone');
});

test('autorisation d’un autre magasin (réponse inattendue de l’API) → refusée avant tout envoi ou signature', async () => {
  for (const wrongStore of [ID.public, 'inconnu']) {
    const { a } = make({ wrongStore });
    await assert.rejects(() => a.handleUpload({ store: 'private', request: {}, body: body(SAMPLE.albums), onBeforeGenerateToken: async () => cfg }), (e) => e && e.code === 'store-mismatch');
    await assert.rejects(() => a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: 1 }), (e) => e && e.code === 'store-mismatch');
  }
  const { a } = make({ wrongStore: ID.private });
  await assert.rejects(() => a.handleUpload({ store: 'public', request: {}, body: body(SAMPLE.militaire), onBeforeGenerateToken: async () => cfg }), (e) => e && e.code === 'store-mismatch', 'un envoi public ne peut pas viser le magasin privé');
});

test('adresse signée : doit viser l’hôte <storeId>.private.blob.vercel-storage.com du magasin privé (jamais le public)', async () => {
  const ok = make(); const r = await ok.a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: 1 });
  assert.match(r.url, new RegExp('^https://' + ID.private + '\\.private\\.blob\\.vercel-storage\\.com/albums/'));
  assert.ok(!r.url.includes(ID.public));
  const bad = make({ wrongHost: ID.public });
  await assert.rejects(() => bad.a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: 1 }), (e) => e && e.code === 'store-mismatch', 'adresse vers le magasin public : refusée');
});

test('l’envoi transmet les contraintes du serveur (type, taille, durée, suffixe aléatoire, sans écrasement)', async () => {
  const { f, a } = make();
  const out = await a.handleUpload({ store: 'private', request: {}, body: body(SAMPLE.albums), onBeforeGenerateToken: async (p) => { assert.strictEqual(p, SAMPLE.albums); return cfg; } });
  assert.strictEqual(out.type, 'blob.generate-presigned-url');
  const iss = f.calls.find((c) => c.fn === 'issueSignedToken');
  assert.deepStrictEqual(iss.o.operations, ['put']); assert.deepStrictEqual(iss.o.allowedContentTypes, ['image/jpeg']); assert.strictEqual(iss.o.maximumSizeInBytes, 99); assert.strictEqual(iss.o.validUntil, 555);
  assert.deepStrictEqual(f.calls.find((c) => c.fn === 'handleUploadPresigned').signed.urlOptions, { validUntil: 555, allowedContentTypes: ['image/jpeg'], maximumSizeInBytes: 99, addRandomSuffix: true, allowOverwrite: false });
});

test('sans OIDC : échec fermé (le SDK ne retombe jamais sur un jeton lecture/écriture du projet)', async () => {
  for (const getOidcToken of [async () => '', async () => { throw new Error('no oidc'); }, async () => undefined]) {
    const f = fakeSdk(), a = createBlobAdapter({ ...ENV, BLOB_READ_WRITE_TOKEN: 'ne-doit-jamais-servir' }, { sdk: f.sdk, client: f.client, getOidcToken });
    await assert.rejects(() => a.del({ store: 'public', pathname: SAMPLE.militaire }), (e) => e && e.code === 'store-not-configured');
    await assert.rejects(() => a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: 1 }), (e) => e && e.code === 'store-not-configured');
    await assert.rejects(() => a.handleUpload({ store: 'public', request: {}, body: body(SAMPLE.militaire), onBeforeGenerateToken: async () => ({ validUntil: 1 }) }), (e) => e && e.code === 'store-not-configured');
    assert.strictEqual(f.calls.filter((c) => c.fn !== 'handleUploadPresigned').length, 0, 'aucun appel du SDK');
  }
});

/* ───────── Compatibilité avec le VRAI SDK installé (fetch intercepté : aucun réseau) ───────── */
async function withFetch(handler, fn) {
  const real = globalThis.fetch, seen = [];
  globalThis.fetch = async (input, init) => {
    const h = {}; for (const [k, v] of Object.entries((init && init.headers) || {})) h[k.toLowerCase()] = v;
    seen.push({ url: String(input), method: (init && init.method) || 'GET', headers: h, body: init && init.body ? String(init.body) : '' });
    return handler(String(input), init, seen.at(-1));
  };
  try { await fn(seen); } finally { globalThis.fetch = real; }
}
const jsonRes = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json' } });

test('VRAI SDK : issueSignedToken / del / head envoient le storeId du bon magasin (en-tête x-vercel-blob-store-id) et le jeton OIDC fourni', async () => {
  const a = createBlobAdapter(ENV, { getOidcToken: oidc });
  await withFetch((url) => {
    if (url.includes('/signed-token')) return jsonRes({ delegationToken: delegation(ID.private, SAMPLE.albums, ['get']), clientSigningToken: 'CST', validUntil: Date.now() + 1000 });
    if (url.includes('/delete')) return jsonRes({});
    return jsonRes({ url: 'x', downloadUrl: 'x', pathname: SAMPLE.albums, size: 1, contentType: 'image/jpeg', contentDisposition: 'inline', cacheControl: 'x', uploadedAt: '2026-01-01T00:00:00Z', etag: 'e' });
  }, async (seen) => {
    const s = await a.sign({ store: 'private', pathname: SAMPLE.albums, validUntil: Date.now() + 60000 });
    assert.match(s.url, new RegExp('^https://' + ID.private + '\\.private\\.blob\\.vercel-storage\\.com/albums/Fete/a\\.jpg\\?'));
    await a.del({ store: 'public', pathname: SAMPLE.militaire });
    await a.head({ store: 'private', pathname: SAMPLE.albums });
    assert.strictEqual(seen.length, 3);
    assert.deepStrictEqual(seen.map((r) => r.headers['x-vercel-blob-store-id']), [ID.private, ID.public, ID.private]);
    for (const r of seen) assert.strictEqual(r.headers.authorization, 'Bearer oidc-test-token');
    const body0 = JSON.parse(seen[0].body); assert.deepStrictEqual(body0.operations, ['get']); assert.strictEqual(body0.pathname, SAMPLE.albums);
  });
});

test('VRAI SDK : handleUploadPresigned reçoit la clé de webhook du bon magasin et produit une adresse d’envoi liée au bon magasin', async () => {
  const a = createBlobAdapter(ENV, { getOidcToken: oidc });
  await withFetch((url, init) => {
    const req = JSON.parse(init.body);
    return jsonRes({ delegationToken: delegation(url ? (init.headers['x-vercel-blob-store-id'].replace(/^store_/, '')) : '', req.pathname, req.operations), clientSigningToken: 'CST', validUntil: req.validUntil });
  }, async (seen) => {
    for (const [store, path] of [['private', SAMPLE.albums], ['public', SAMPLE.militaire]]) {
      const out = await a.handleUpload({ store, request: { headers: {} }, body: body(path), onBeforeGenerateToken: async () => ({ ...cfg, validUntil: Date.now() + 600000 }) });
      assert.strictEqual(out.type, 'blob.generate-presigned-url');
      const p = out.presignedUrlPayload; assert.ok(p.delegationToken && p.signature && p.params);
      assert.strictEqual(JSON.parse(Buffer.from(p.delegationToken.split('.')[0], 'base64url')).storeId.replace(/^store_/, ''), ID[store], store + ' : autorisation liée au bon magasin');
    }
    assert.deepStrictEqual(seen.map((r) => r.headers['x-vercel-blob-store-id']), [ID.private, ID.public]);
  });
});

test('VRAI SDK : sans OIDC fourni, rien ne part (aucune requête réseau)', async () => {
  const a = createBlobAdapter({ ...ENV, BLOB_READ_WRITE_TOKEN: 'ne-doit-jamais-servir' }, { getOidcToken: async () => '' });
  await withFetch(() => jsonRes({}), async (seen) => {
    await assert.rejects(() => a.del({ store: 'public', pathname: SAMPLE.militaire }), (e) => e && e.code === 'store-not-configured');
    assert.strictEqual(seen.length, 0);
  });
});

test('le code des fonctions ne contient aucun jeton, aucun BLOB_READ_WRITE_TOKEN lu, aucune journalisation', () => {
  const fs = require('node:fs'), path = require('node:path');
  const root = path.join(__dirname, '..', '..', 'api'), out = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else out.push(fs.readFileSync(p, 'utf8')); } })(root);
  const all = out.join('\n');
  assert.ok(!/vercel_blob_rw_[A-Za-z0-9]/.test(all), 'jeton Blob en clair');
  assert.ok(!/process\.env\.BLOB_READ_WRITE_TOKEN|env\[['"]BLOB_READ_WRITE_TOKEN/.test(all), 'lecture de BLOB_READ_WRITE_TOKEN');
  assert.ok(!/VERCEL_OIDC_TOKEN/.test(all.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')), 'VERCEL_OIDC_TOKEN n’est pas lu directement (géré par Vercel)');
  assert.ok(!/console\.(log|info|debug|warn|error)\(/.test(all), 'aucune journalisation dans les fonctions');
});
