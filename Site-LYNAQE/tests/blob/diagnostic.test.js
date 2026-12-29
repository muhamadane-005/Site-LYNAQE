'use strict';
/* Diagnostic « stockage non configuré » : chaque cause possible donne un MOTIF précis (liste fermée) dans la réponse 503,
   sans jamais exposer une valeur (identifiant de magasin, clé de webhook, jeton OIDC, jeton Firebase, chemin interne).
   Les magasins sont indépendants : un défaut du groupe BLOB2 (public) ne change rien au fonctionnement du groupe BLOB (privé).
   Valeurs ci-dessous : FICTIVES. Aucun appel réseau (faux SDK, faux Firestore). */
const test = require('node:test');
const assert = require('node:assert');
const fsNode = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const config = require('../../api/_lib/blob-config');
const { createBlobAdapter } = require('../../api/_lib/blob-adapter');
const { createHandlers } = require('../../api/_lib/handlers');
const { token, fakeFirestore, call, uploadBody } = require('./helpers');

const SECRET = { priv: 'store_SECRETPRIVID777', privKey: 'KEY-PRIV-SECRET-888', pub: 'store_SECRETPUBID999', pubKey: 'KEY-PUB-SECRET-000', oidc: 'OIDC-SECRET-TOKEN-123' };
const ENV_OK = { BLOB_STORE_ID: SECRET.priv, BLOB_WEBHOOK_PUBLIC_KEY: SECRET.privKey, BLOB2_STORE_ID: SECRET.pub, BLOB2_WEBHOOK_PUBLIC_KEY: SECRET.pubKey, LYNAQE_FIREBASE_PROJECT: 'lynaqe-kaffrine' };
const without = (env, ...names) => { const e = { ...env }; names.forEach((n) => delete e[n]); return e; };

const DOCS = {
  'users/su': { role: 'superadmin' }, 'users/profA': { role: 'prof' }, 'users/eleveA': { role: 'eleve' }, 'students/eleveA': { actif: true },
  'asca-media/m1': { storagePath: 'asca-media/college/m1/a.jpg', cycle: 'college', published: true, consentVerified: true, validated: true }
};
const T = (uid) => token(uid);

/** Faux SDK / client : ils répondent toujours bien. Seule la configuration peut donc provoquer un refus. */
function fakeSdkClient() {
  const b = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const calls = [];
  const sdk = {
    async issueSignedToken(o) { calls.push('issueSignedToken'); return { delegationToken: b({ storeId: o.storeId }) + '.sig', validUntil: o.validUntil }; },
    async presignUrl(t, o) { calls.push('presignUrl'); const sid = JSON.parse(Buffer.from(t.delegationToken.split('.')[0], 'base64url')).storeId.replace(/^store_/, '').toLowerCase(); return { presignedUrl: `https://${sid}.${o.access}.blob.vercel-storage.com/${o.pathname}?sig=1` }; },
    async del() { calls.push('del'); }, async head() { calls.push('head'); return null; }
  };
  const client = {
    async handleUploadPresigned(o) { const c = await o.getSignedToken(o.body.payload.pathname, o.body.payload.clientPayload, false); calls.push('handleUploadPresigned'); return { type: 'blob.generate-presigned-url', presignedUrlPayload: { delegationToken: c.token.delegationToken, signature: 'S', params: {} } }; }
  };
  return { sdk, client, calls };
}
function make(env, oidc) {
  const f = fakeSdkClient();
  const blob = createBlobAdapter(env, { sdk: f.sdk, client: f.client, getOidcToken: oidc || (async () => SECRET.oidc) });
  const fs = fakeFirestore(DOCS, { anonRead: ['asca-media/m1'] });
  return { f, h: createHandlers({ fs, blob, now: () => 1700000000000, env: { LYNAQE_FIREBASE_PROJECT: 'lynaqe-kaffrine' } }) };
}
const PRIV = 'albums/fete/a.jpg', PUB = 'militaire/photos/d1/a.jpg';
const del = (m, p, uid = 'su') => call(m.h.remove, { body: { paths: [p] }, authToken: T(uid) });
const up = (m, p, ct, uid = 'su') => call(m.h.upload, { body: uploadBody(p, ct, 100), authToken: T(uid) });
const sign = (m, p, uid = 'su') => call(m.h.sign, { body: { paths: [p] }, authToken: T(uid) });

/* ───────── 1. Configuration : un motif précis pour chaque cause ───────── */
test('config : chaque cause donne son motif, le magasin concerné, et ne contient AUCUNE valeur', () => {
  const why = (store, env, wh) => { try { config.storeConfig(store, env, wh); return null; } catch (e) { return e; } };
  const cases = [
    ['public', without(ENV_OK, 'BLOB2_STORE_ID'), false, 'store-id-absent'],
    ['public', { ...ENV_OK, BLOB2_STORE_ID: '' }, false, 'store-id-empty'],
    ['public', { ...ENV_OK, BLOB2_STORE_ID: '   ' }, false, 'store-id-empty'],
    ['public', { ...ENV_OK, BLOB2_STORE_ID: SECRET.priv }, false, 'same-store-id'],
    ['private', { ...ENV_OK, BLOB2_STORE_ID: SECRET.priv }, false, 'same-store-id'],
    ['public', { ...ENV_OK, BLOB2_STORE_ID: 'SECRETPRIVID777' }, false, 'same-store-id'],            // avec / sans « store_ »
    ['public', without(ENV_OK, 'BLOB2_WEBHOOK_PUBLIC_KEY'), true, 'webhook-key-absent'],
    ['public', { ...ENV_OK, BLOB2_WEBHOOK_PUBLIC_KEY: ' ' }, true, 'webhook-key-empty'],
    ['private', without(ENV_OK, 'BLOB_STORE_ID'), false, 'store-id-absent'],
    ['private', { ...ENV_OK, BLOB_STORE_ID: '' }, false, 'store-id-empty'],
    ['private', without(ENV_OK, 'BLOB_WEBHOOK_PUBLIC_KEY'), true, 'webhook-key-absent'],
    ['private', { ...ENV_OK, BLOB_WEBHOOK_PUBLIC_KEY: '' }, true, 'webhook-key-empty']
  ];
  for (const [store, env, wh, reason] of cases) {
    const e = why(store, env, wh);
    assert.ok(e, `${store}/${reason} : doit refuser`);
    assert.strictEqual(e.code, 'store-not-configured'); assert.strictEqual(e.reason, reason, `${store} ${JSON.stringify(Object.keys(env))}`); assert.strictEqual(e.store, store);
    assert.ok(config.REASONS.includes(e.reason));
    const dump = JSON.stringify(e);
    for (const v of [SECRET.priv, SECRET.privKey, SECRET.pub, SECRET.pubKey, 'SECRETPRIVID777']) assert.ok(!dump.includes(v), `valeur exposée dans ${dump}`);
  }
  assert.strictEqual(why('public', without(ENV_OK, 'BLOB2_WEBHOOK_PUBLIC_KEY'), false), null, 'la clé de webhook n’est exigée que pour l’envoi');
  assert.strictEqual(why('public', ENV_OK, true), null); assert.strictEqual(why('private', ENV_OK, true), null);
});

test('config : « seen » ne liste que des NOMS de la famille Blob (jamais de valeur, jamais une autre variable)', () => {
  const env = { ...without(ENV_OK, 'BLOB2_STORE_ID'), BLOB_2_STORE_ID: 'x', BLOB2_READ_WRITE_TOKEN: 'vercel_blob_rw_SECRET', VERCEL_OIDC_TOKEN: 'o', DATABASE_URL: 'd', BLOB_WEBHOOK_PUBLIC_KEY: 'k' };
  let e; try { config.storeConfig('public', env); } catch (x) { e = x; }
  assert.deepStrictEqual(e.seen, ['BLOB2_WEBHOOK_PUBLIC_KEY', 'BLOB_2_STORE_ID', 'BLOB_STORE_ID', 'BLOB_WEBHOOK_PUBLIC_KEY']);
  assert.ok(!JSON.stringify(e).includes('SECRET'));
  assert.ok(!e.seen.includes('BLOB2_READ_WRITE_TOKEN') && !e.seen.includes('VERCEL_OIDC_TOKEN') && !e.seen.includes('DATABASE_URL'));
  assert.deepStrictEqual(config.seenNames({}), []); assert.deepStrictEqual(config.seenNames(undefined), []);
});

test('config : gardes internes (association inconnue, même groupe) — motifs « association » / « same-group »', () => {
  const file = require.resolve('../../api/_lib/blob-config.js'), src = fsNode.readFileSync(file, 'utf8');
  const load = (from, to) => { const mod = new Module(file, null); mod.filename = file; mod.paths = Module._nodeModulePaths(path.dirname(file)); const patched = src.replace(from, to); assert.notStrictEqual(patched, src, 'remplacement'); mod._compile(patched, file); return mod.exports; };
  const A = "var ASSOCIATION = Object.freeze({ public: 'BLOB2', private: 'BLOB' });";
  const same = load(A, "var ASSOCIATION = Object.freeze({ public: 'BLOB', private: 'BLOB' });");
  for (const st of ['public', 'private']) assert.throws(() => same.storeConfig(st, ENV_OK), (e) => e.code === 'store-not-configured' && e.reason === 'same-group' && e.store === st && !('seen' in e));
  const unknown = load(A, "var ASSOCIATION = Object.freeze({ public: 'AUTRE', private: 'BLOB' });");
  assert.throws(() => unknown.storeConfig('public', ENV_OK), (e) => e.reason === 'association' && e.store === 'public');
});

/* ───────── 2. Réponses des fonctions : motif + magasin, jamais de valeur ───────── */
test('public non configuré (BLOB2_STORE_ID absent) : suppression et envoi → 503 motif précis ; le PRIVÉ fonctionne comme avant', async () => {
  const m = make(without(ENV_OK, 'BLOB2_STORE_ID'));
  const d = await del(m, PUB);
  assert.strictEqual(d.statusCode, 503);
  assert.deepStrictEqual(d.json, { error: 'store-not-configured', reason: 'store-id-absent', store: 'public', seen: ['BLOB2_WEBHOOK_PUBLIC_KEY', 'BLOB_STORE_ID', 'BLOB_WEBHOOK_PUBLIC_KEY'] });
  const u = await up(m, PUB, 'image/jpeg');
  assert.strictEqual(u.statusCode, 503); assert.strictEqual(u.json.reason, 'store-id-absent'); assert.strictEqual(u.json.store, 'public');
  // privé : mêmes réponses qu'avec une configuration complète
  const ok = make(ENV_OK);
  for (const [name, run] of [['del', (x) => del(x, PRIV)], ['sign', (x) => sign(x, PRIV)], ['upload', (x) => up(x, PRIV, 'image/jpeg')]]) {
    const a = await run(m), b = await run(ok);
    assert.strictEqual(a.statusCode, 200, name); assert.strictEqual(a.statusCode, b.statusCode, name);
    assert.deepStrictEqual(Object.keys(a.json).sort(), Object.keys(b.json).sort(), name);
  }
  assert.ok((await sign(m, PRIV)).json.results[PRIV].url.includes('.private.blob.vercel-storage.com'));
  assert.deepStrictEqual(m.f.calls.filter((c) => c === 'del').length, 1, 'une seule suppression réelle : celle du privé');
});

test('public : variable présente mais VIDE → motif « store-id-empty »', async () => {
  const m = make({ ...ENV_OK, BLOB2_STORE_ID: '  ' });
  const r = await del(m, PUB); assert.strictEqual(r.statusCode, 503); assert.strictEqual(r.json.reason, 'store-id-empty'); assert.strictEqual(r.json.store, 'public');
});

test('mêmes identifiants pour les deux magasins → 503 « same-store-id » pour le public ET le privé (échec fermé)', async () => {
  const m = make({ ...ENV_OK, BLOB2_STORE_ID: SECRET.priv });
  for (const [p, st] of [[PUB, 'public'], [PRIV, 'private']]) { const r = await del(m, p); assert.strictEqual(r.statusCode, 503); assert.strictEqual(r.json.reason, 'same-store-id'); assert.strictEqual(r.json.store, st); }
  assert.strictEqual(m.f.calls.length, 0, 'aucun appel au SDK');
});

test('clé de webhook publique absente / vide : l’ENVOI échoue (motif précis), la suppression et la lecture non', async () => {
  for (const [env, reason] of [[without(ENV_OK, 'BLOB2_WEBHOOK_PUBLIC_KEY'), 'webhook-key-absent'], [{ ...ENV_OK, BLOB2_WEBHOOK_PUBLIC_KEY: '' }, 'webhook-key-empty']]) {
    const m = make(env);
    const u = await up(m, PUB, 'image/jpeg'); assert.strictEqual(u.statusCode, 503); assert.strictEqual(u.json.reason, reason); assert.strictEqual(u.json.store, 'public');
    const d = await del(m, PUB); assert.strictEqual(d.statusCode, 200); assert.strictEqual(d.json.results[PUB].ok, true);
  }
});

test('OIDC indisponible (vide ou exception) → 503 « oidc » avec le magasin concerné, sans jeton', async () => {
  for (const oidc of [async () => '', async () => '   ', async () => { throw new Error('oidc-down ' + SECRET.oidc); }, async () => undefined]) {
    const m = make(ENV_OK, oidc);
    for (const [p, st] of [[PUB, 'public'], [PRIV, 'private']]) {
      const r = await del(m, p); assert.strictEqual(r.statusCode, 503); assert.strictEqual(r.json.reason, 'oidc'); assert.strictEqual(r.json.store, st);
      assert.ok(!JSON.stringify(r.json).includes('oidc-down') && !JSON.stringify(r.json).includes(SECRET.oidc));
    }
    const u = await up(m, PUB, 'image/jpeg'); assert.strictEqual(u.statusCode, 503); assert.strictEqual(u.json.reason, 'oidc');
    assert.ok(!m.f.calls.includes('del') && !m.f.calls.includes('issueSignedToken'), 'aucun appel au SDK sans OIDC');
  }
});

test('configuration complète : aucune différence de comportement (200, aucun champ de diagnostic)', async () => {
  const m = make(ENV_OK);
  for (const r of [await del(m, PUB), await del(m, PRIV), await sign(m, PRIV), await up(m, PUB, 'image/jpeg'), await up(m, PRIV, 'image/jpeg')]) {
    assert.strictEqual(r.statusCode, 200); assert.ok(!('reason' in r.json) && !('seen' in r.json) && !('store' in r.json));
  }
});

/* ───────── 3. Aucune information sensible dans les réponses d'erreur ───────── */
test('AUCUNE valeur sensible dans une réponse 503 ou un en-tête, pour toutes les causes', async () => {
  const scenarios = [
    [without(ENV_OK, 'BLOB2_STORE_ID')], [{ ...ENV_OK, BLOB2_STORE_ID: '' }], [{ ...ENV_OK, BLOB2_STORE_ID: SECRET.priv }],
    [without(ENV_OK, 'BLOB2_WEBHOOK_PUBLIC_KEY')], [ENV_OK, async () => ''], [ENV_OK, async () => { throw new Error(SECRET.oidc); }], [{}]
  ];
  const secrets = [SECRET.priv, SECRET.privKey, SECRET.pub, SECRET.pubKey, SECRET.oidc, 'SECRETPRIVID777', 'SECRETPUBID999', 'sig-su', T('su')];
  const ALLOWED = ['error', 'reason', 'store', 'seen'];
  for (const [env, oidc] of scenarios) {
    const m = make(env, oidc);
    for (const r of [await del(m, PUB), await del(m, PRIV), await up(m, PUB, 'image/jpeg'), await up(m, PRIV, 'image/jpeg'), await sign(m, PRIV)]) {
      if (r.statusCode !== 503) continue;
      const all = JSON.stringify(r.json) + JSON.stringify(r.headers);
      for (const s of secrets) assert.ok(!all.includes(s), `valeur exposée : ${s} dans ${all}`);
      assert.ok(Object.keys(r.json).every((k) => ALLOWED.includes(k)), JSON.stringify(Object.keys(r.json)));
      assert.ok(r.json.reason === undefined || config.REASONS.includes(r.json.reason));
      assert.ok(!all.includes(PUB) && !all.includes(PRIV), 'pas de chemin dans l’erreur');
      assert.ok((r.json.seen || []).every((n) => /^BLOB[A-Z0-9_]*_(STORE_ID|WEBHOOK_PUBLIC_KEY)$/.test(n)));
    }
  }
});

test('un visiteur sans compte reçoit le motif mais PAS la liste « seen » ; une erreur sans motif connu reste inchangée', async () => {
  const m = make(without(ENV_OK, 'BLOB_STORE_ID'));          // média ASCA publié, lu sans compte : signature privée impossible
  const req ={ method: 'GET', headers: {}, url: '/api/blob/file?p=' + encodeURIComponent('asca-media/college/m1/a.jpg') };
  const res = require('./helpers').mockRes(); await m.h.file(req, res);
  assert.strictEqual(res.statusCode, 503); assert.deepStrictEqual(res.json, { error: 'store-not-configured', reason: 'store-id-absent', store: 'private' });
  // compte connecté : même cause, avec la liste des noms présents
  const withTok = await sign(m, 'asca-media/college/m1/a.jpg');
  assert.strictEqual(withTok.statusCode, 503); assert.ok(Array.isArray(withTok.json.seen));
  // erreur « store-not-configured » sans motif de la liste fermée (ex. ancienne forme) → corps minimal, strictement comme avant
  const h = createHandlers({ fs: fakeFirestore(DOCS, {}), blob: { async handleUpload() { throw { code: 'store-not-configured', store: 'public', reason: '<script>', seen: ['x'] }; } }, now: () => 1 });
  const x = await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('su') });
  assert.strictEqual(x.statusCode, 503); assert.deepStrictEqual(x.json, { error: 'store-not-configured' });
});
