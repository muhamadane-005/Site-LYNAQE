'use strict';
/* Module client LynBlob (assets/js/blob-storage.js) : chemins, adresses, envoi, lecture signée, suppression, gabarits.
   Tout est simulé (fetch, Firebase Auth, transport Vercel Blob) : aucun réseau. */
const test = require('node:test');
const assert = require('node:assert');
const L = require('../../assets/js/blob-storage.js');
const policy = require('../../api/_lib/policy');

function setup({ token = 'T.T.T', responses = {}, putImpl } = {}) {
  const calls = [];
  globalThis.firebase = { auth: () => ({ currentUser: token ? { getIdToken: async () => token } : null }) };
  globalThis.fetch = async (url, opts) => {
    calls.push({ url, opts, body: opts && opts.body ? JSON.parse(opts.body) : null });
    const name = String(url).split('/api/blob/')[1];
    const r = typeof responses[name] === 'function' ? responses[name](calls.at(-1)) : responses[name];
    if (!r) return { ok: false, status: 500, json: async () => ({}) };
    return { ok: r.status ? r.status < 300 : true, status: r.status || 200, json: async () => r.json };
  };
  const puts = [];
  // Imite le SDK « uploadPresigned » : il interroge lui-même handleUploadUrl (avec les en-têtes fournis), puis envoie le fichier au magasin.
  L.state.transport = { upload: async (pathname, file, o) => {
    const res = await globalThis.fetch(o.handleUploadUrl, { method: 'POST', headers: Object.assign({ 'content-type': 'application/json' }, o.headers), body: JSON.stringify({ type: 'blob.generate-presigned-url', payload: { pathname, clientPayload: o.clientPayload, multipart: o.multipart } }) });
    if (!res.ok) throw new Error('Failed to retrieve the presigned URL');
    const j = await res.json(); if (!j || !j.presignedUrlPayload) throw new Error('Missing presignedUrlPayload');
    if (putImpl) return putImpl(pathname, file, o);
    puts.push({ pathname, file, o }); const fin = pathname.replace(/(\.[a-z0-9]+)$/, '-RND$1');
    return { pathname: fin, url: 'https://abc.public.blob.vercel-storage.com/' + fin };
  } };
  L.forget();
  return { calls, puts };
}
const file = (name, type, size) => ({ name, type, size });

test('zones privées du client = zones privées du serveur (une seule vérité)', () => {
  assert.deepStrictEqual([...L.PRIVATE_AREAS].sort(), Object.keys(policy.AREAS).filter((k) => policy.AREAS[k].store === 'private').sort());
});

test('chemins et adresses : pathOf / isPrivateRef / display / attr', () => {
  const cu = L.canonicalUrl('albums/Fete/a b.jpg');
  assert.strictEqual(L.pathOf(cu), 'albums/Fete/a b.jpg');
  assert.strictEqual(L.pathOf('albums/Fete/a.jpg'), 'albums/Fete/a.jpg');
  assert.strictEqual(L.pathOf('https://abc.public.blob.vercel-storage.com/militaire/photos/x/a-RND.jpg'), 'militaire/photos/x/a-RND.jpg');
  assert.strictEqual(L.pathOf('https://abc.private.blob.vercel-storage.com/albums/F/a%20b.jpg'), 'albums/F/a b.jpg');
  for (const bad of ['', null, undefined, 'https://exemple.org/a.jpg', 'assets/img/a.jpg'.replace('assets', '/assets'), 'javascript:alert(1)', 'data:image/png;base64,AA', 'blob:x', './x']) assert.strictEqual(L.pathOf(bad), '', String(bad));
  assert.strictEqual(L.pathOf('assets/img/a.jpg'), 'assets/img/a.jpg', 'un chemin du site est « un chemin » mais jamais privé');
  assert.strictEqual(L.isPrivateRef('assets/img/a.jpg'), false);
  assert.ok(L.isPrivateRef(cu)); assert.ok(L.isPrivateRef('albums/F/a.jpg')); assert.ok(L.isPrivateRef('https://preview-x.vercel.app/api/blob/file?p=exercices%2Fp%2Fe%2Ff.pdf'));
  assert.strictEqual(L.isPrivateRef('https://abc.public.blob.vercel-storage.com/militaire/photos/x/a.jpg'), false);
  assert.strictEqual(L.display(cu), '/api/blob/file?p=albums%2FFete%2Fa%20b.jpg', 'affichage : même origine que la page');
  assert.strictEqual(L.display('https://exemple.org/a.jpg'), 'https://exemple.org/a.jpg');
  assert.strictEqual(L.display('assets/img/a.jpg'), 'assets/img/a.jpg');
  assert.strictEqual(L.attr(cu), ' data-blob-src="' + cu.replace(/&/g, '&amp;') + '"');
  assert.strictEqual(L.attr('assets/img/a.jpg'), ' src="assets/img/a.jpg"');
  assert.strictEqual(L.attr('https://x.org/a"b.jpg'), ' src="https://x.org/a&quot;b.jpg"', 'échappement');
  assert.match(L.attrHref(cu), /^ data-blob-href="/);
});

test('noms de fichiers : accents retirés, aucun caractère interdit par le serveur', () => {
  assert.strictEqual(L.safeName('Été 2026 (photo).JPG'), 'Ete-2026-photo-.JPG');
  assert.strictEqual(L.safeName('../../etc/passwd'), 'etc-passwd');
  assert.ok(/^[A-Za-z0-9._-]+$/.test(L.safeName('日本語 😀.png')));
  assert.strictEqual(L.safeName(''), 'fichier');
  assert.ok(L.safeName('a'.repeat(300) + '.jpg').length <= 80);
  for (const n of ['Été 2026 (photo).JPG', '../x', 'a b/c.pdf']) assert.ok(policy.SEGMENT.test(L.safeName(n)), n);
});

test('envoi public : autorisation demandée au serveur avec le jeton Firebase, fichier envoyé au transport, chemin FINAL renvoyé', async () => {
  const s = setup({ responses: { upload: { json: { type: 'blob.generate-presigned-url', presignedUrlPayload: { delegationToken: 'D', signature: 'S', params: {} } } } } });
  const r = await L.upload(file('a.jpg', 'image/jpeg', 1000), 'militaire/photos/x/a.jpg');
  assert.strictEqual(s.calls.length, 1); assert.strictEqual(s.calls[0].opts.headers.Authorization, 'Bearer T.T.T');
  assert.deepStrictEqual(JSON.parse(s.calls[0].body.payload.clientPayload), { contentType: 'image/jpeg', size: 1000 });
  assert.strictEqual(s.puts[0].o.access, 'public'); assert.strictEqual(s.puts[0].o.handleUploadUrl, '/api/blob/upload'); assert.ok(!('token' in s.puts[0].o), 'aucun jeton passé au transport'); assert.strictEqual(s.puts[0].o.multipart, false);
  assert.strictEqual(r.path, 'militaire/photos/x/a-RND.jpg'); assert.match(r.url, /^https:\/\/abc\.public\.blob\.vercel-storage\.com\//); assert.strictEqual(r.access, 'public');
});
test('envoi privé : adresse enregistrée = adresse stable, jamais l’adresse brute du magasin ; gros fichier en morceaux', async () => {
  const s = setup({ responses: { upload: { json: { presignedUrlPayload: { delegationToken: 'D', signature: 'S', params: {} } } } } });
  const r = await L.upload(file('v.mp4', 'video/mp4', 20 * 1024 * 1024), 'asca-media/lycee/m1/v.mp4');
  assert.strictEqual(s.puts[0].o.access, 'private'); assert.strictEqual(s.puts[0].o.multipart, true);
  assert.strictEqual(r.url, L.canonicalUrl('asca-media/lycee/m1/v-RND.mp4')); assert.strictEqual(r.path, 'asca-media/lycee/m1/v-RND.mp4'); assert.match(r.url, /^https:\/\//);
  assert.ok(!/blob\.vercel-storage/.test(r.url));
});
test('envoi public : un fichier public qui atterrirait dans le magasin PRIVÉ est refusé côté client (jamais enregistré)', async () => {
  setup({ responses: { upload: { json: { presignedUrlPayload: { delegationToken: 'D', signature: 'S', params: {} } } } }, putImpl: async (p) => ({ pathname: p, url: 'https://privatestore1.private.blob.vercel-storage.com/' + p }) });
  await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => e.code === 'blob/store-mismatch');
  setup({ responses: { upload: { json: { presignedUrlPayload: { delegationToken: 'D', signature: 'S', params: {} } } } }, putImpl: async (p) => ({ pathname: p, url: 'https://publicstore2.public.blob.vercel-storage.com/' + p }) });
  const r = await L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'); assert.match(r.url, /\.public\.blob\.vercel-storage\.com\//);
});
test('envoi : aucun jeton Firebase → aucune requête ; erreurs serveur traduites en messages clairs', async () => {
  let s = setup({ token: '' });
  await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => e.code === 'blob/login' && s.calls.length === 0);
  for (const [status, code, re] of [[401, 'blob/login', /session/], [403, 'blob/forbidden', /droits insuffisants/], [400, 'blob/refused', /refusé/], [503, 'blob/unavailable', /momentanément|pas encore configuré/], [500, 'blob/error', /erreur/]]) {
    setup({ responses: { upload: { status, json: { error: status === 503 ? 'store-not-configured' : 'x' } } } });
    await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => e.code === code && re.test(e.message), code);
  }
  setup({ responses: { upload: { status: 400, json: { error: 'refused', reason: 'fichier trop volumineux' } } } });
  await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => /trop volumineux/.test(e.message));
});
test('envoi : échec du transport (réseau) → erreur lisible ; réponse sans autorisation → erreur', async () => {
  setup({ responses: { upload: { json: { presignedUrlPayload: { delegationToken: 'D', signature: 'S', params: {} } } } }, putImpl: async () => { throw new Error('socket hang up'); } });
  await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => /L’envoi du fichier a échoué/.test(e.message));
  setup({ responses: { upload: { json: {} } } });
  await assert.rejects(() => L.upload(file('a.jpg', 'image/jpeg', 10), 'militaire/photos/x/a.jpg'), (e) => /L’envoi du fichier a échoué/.test(e.message), 'réponse sans autorisation d’envoi');
});

test('suppression : ne lève jamais d’erreur, accepte chemins et adresses, ignore les adresses étrangères', async () => {
  const s = setup({ responses: { delete: (c) => ({ json: { results: Object.fromEntries(c.body.paths.map((p) => [p, p.startsWith('vs/') ? { ok: true } : { error: 'forbidden' }])) } }) } });
  const r = await L.remove(['vs/gosco/i/a.jpg', 'https://abc.public.blob.vercel-storage.com/vs/asco/i/b.jpg', 'albums/F/c.jpg', 'https://exemple.org/x.jpg', 'assets/img/y.jpg'.replace('assets/img/y.jpg', ''), null]);
  assert.deepStrictEqual(s.calls[0].body.paths, ['vs/gosco/i/a.jpg', 'vs/asco/i/b.jpg', 'albums/F/c.jpg']);
  assert.deepStrictEqual(r, { ok: ['vs/gosco/i/a.jpg', 'vs/asco/i/b.jpg'], failed: ['albums/F/c.jpg'] });
  setup({ responses: {} }); assert.deepStrictEqual(await L.remove(['vs/gosco/i/a.jpg']), { ok: [], failed: ['vs/gosco/i/a.jpg'] }, 'erreur serveur : pas d’exception');
  setup({ token: '' }); assert.deepStrictEqual((await L.remove(['vs/gosco/i/a.jpg'])).failed, ['vs/gosco/i/a.jpg']);
  assert.deepStrictEqual(await L.remove([]), { ok: [], failed: [] });
});

test('lecture signée : une demande groupée, mémoire jusqu’à 45 s avant expiration, renouvellement ensuite, publics inchangés', async () => {
  let now = 1000000; const realNow = Date.now; Date.now = () => now;
  try {
    const s = setup({ responses: { sign: (c) => ({ json: { results: Object.fromEntries(c.body.paths.map((p) => [p, { url: 'https://s.example/' + p + '?n=' + now, expiresAt: now + 600000 }])) } }) } });
    const a = 'albums/F/a.jpg', b = L.canonicalUrl('albums/F/b.jpg');
    const m = await L.signMany([a, b, a, 'https://exemple.org/x.jpg', 'assets/img/z.jpg']);
    assert.strictEqual(s.calls.length, 1); assert.deepStrictEqual(s.calls[0].body.paths, ['albums/F/a.jpg', 'albums/F/b.jpg']);
    assert.match(m[a], /^https:\/\/s\.example\/albums\/F\/a\.jpg/); assert.match(m[b], /b\.jpg/); assert.strictEqual(m['https://exemple.org/x.jpg'], 'https://exemple.org/x.jpg'); assert.strictEqual(m['assets/img/z.jpg'], 'assets/img/z.jpg');
    await L.signMany([a]); assert.strictEqual(s.calls.length, 1, 'adresse encore valide : pas de nouvelle demande');
    now += 600000 - 40000; await L.signMany([a]); assert.strictEqual(s.calls.length, 2, 'moins de 45 s avant expiration : renouvelée');
    now += 700000; assert.match(await L.signed(a), /n=/); assert.strictEqual(s.calls.length, 3);
  } finally { Date.now = realNow; }
});
test('lecture signée : refus ou erreur → adresse vide (jamais l’adresse brute), pas d’exception', async () => {
  setup({ responses: { sign: { json: { results: { 'albums/F/a.jpg': { error: 'forbidden' } } } } } });
  assert.strictEqual(await L.signed('albums/F/a.jpg'), '');
  setup({ responses: {} }); assert.strictEqual(await L.signed('albums/F/a.jpg'), '');
  setup({ responses: {} }); assert.strictEqual(await L.signed('militaire/photos/x/a.jpg'), '', 'un chemin public sans adresse n’est pas signé');
});
test('lecture signée : demandes par paquets de 30', async () => {
  const s = setup({ responses: { sign: (c) => ({ json: { results: Object.fromEntries(c.body.paths.map((p) => [p, { url: 'u/' + p, expiresAt: Date.now() + 600000 }])) } }) } });
  const paths = Array.from({ length: 65 }, (_, i) => 'albums/F/p' + i + '.jpg');
  await L.signMany(paths); assert.deepStrictEqual(s.calls.map((c) => c.body.paths.length), [30, 30, 5]);
});

test('hydrate : remplit src/href, retire l’attribut temporaire, marque un refus', async () => {
  const mk = (attrs, tag) => { const a = { ...attrs }; return { tagName: tag || 'IMG', getAttribute: (k) => a[k] ?? null, hasAttribute: (k) => k in a, removeAttribute: (k) => { delete a[k]; }, setAttribute: (k, v) => { a[k] = v; }, dispatchEvent() { a.__err = 1; }, _a: a }; };
  const ok = mk({ 'data-blob-src': 'albums/F/a.jpg' }), link = mk({ 'data-blob-href': L.canonicalUrl('albums/F/b.jpg') }, 'A'), no = mk({ 'data-blob-src': 'albums/F/zz.jpg' });
  setup({ responses: { sign: (c) => ({ json: { results: Object.fromEntries(c.body.paths.map((p) => [p, p.includes('zz') ? { error: 'forbidden' } : { url: 'https://s/' + p, expiresAt: Date.now() + 600000 }])) } }) } });
  await L.hydrate({ querySelectorAll: () => [ok, link, no] });
  assert.strictEqual(ok._a.src, 'https://s/albums/F/a.jpg'); assert.ok(!('data-blob-src' in ok._a));
  assert.strictEqual(link._a.href, 'https://s/albums/F/b.jpg');
  assert.ok(!('src' in no._a) && no._a['data-blob-denied'] === '1');
  await L.hydrate({ querySelectorAll: () => [] });
});

test('retour arrière : Firebase Storage ne s’active que par un réglage explicite', () => {
  assert.strictEqual(L.legacy(), false);
  globalThis.LYNAQE_STORAGE_BACKEND = 'firebase'; try { assert.strictEqual(L.legacy(), true); } finally { delete globalThis.LYNAQE_STORAGE_BACKEND; }
  assert.strictEqual(L.legacy(), false);
});
