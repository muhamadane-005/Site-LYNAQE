'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { token, call, uploadBody, make } = require('./helpers');
const config = require('../../api/_lib/blob-config');
const auth = require('../../api/_lib/auth');
const rest = require('../../api/_lib/firestore-rest');

const DOCS = {
  'users/su': { role: 'superadmin' }, 'users/adm': { role: 'administration' }, 'users/gal': { role: 'galerie' }, 'users/lec': { role: 'lecon' },
  'users/off': { role: 'superadmin', actif: false }, 'users/eleveA': { role: 'eleve' }, 'users/eleveOff': { role: 'eleve' }, 'users/profA': { role: 'prof' }, 'users/profB': { role: 'prof' },
  'users/cont': { role: 'asca_contenu' }, 'users/survL': { role: 'asca' }, 'users/survC': { role: 'asca' }, 'users/aAdm': { role: 'asca' }, 'users/vsc': { role: 'vie_scolaire', orgs: ['gosco'] },
  'users/pres': { role: 'eleve' }, 'users/survOff': { role: 'asca' }, 'users/survDis': { role: 'asca', actif: false },
  'students/eleveA': { actif: true }, 'students/eleveOff': { actif: false }, 'students/pres': { actif: true },
  'asca-users/survL': { role: 'surveillant', cycle: 'lycee', actif: true }, 'asca-users/survC': { role: 'surveillant', cycle: 'college', actif: true }, 'asca-users/aAdm': { role: 'admin_asca', actif: true },
  'asca-users/survOff': { role: 'surveillant', cycle: 'lycee', actif: false }, 'asca-users/survDis': { role: 'surveillant', cycle: 'lycee', actif: true },   // profil ASCA désactivé ; compte désactivé
  'vs-membres/gosco__pres': { niveau: 'president', statut: 'actif' },
  'asca-media/pub': { storagePath: 'asca-media/lycee/pub/p.jpg', cycle: 'lycee', published: true, consentVerified: true, validated: true },
  'asca-media/val': { storagePath: 'asca-media/lycee/val/p.jpg', cycle: 'lycee', published: false, consentVerified: true, validated: true },
  'asca-media/pubNoConsent': { storagePath: 'asca-media/lycee/pubNoConsent/p.jpg', cycle: 'lycee', published: true, consentVerified: false, validated: true },
  'asca-media/pubNotVal': { storagePath: 'asca-media/lycee/pubNotVal/p.jpg', cycle: 'lycee', published: true, consentVerified: true, validated: false },
  'asca-media/draft': { storagePath: 'asca-media/lycee/draft/p.jpg', cycle: 'lycee', published: false, consentVerified: false, validated: false },
  'exercices/ex1': { profUid: 'profA', documents: [{ path: 'exercices/profA/ex1/a.pdf' }, { path: 'exercices/profA/ex1/b.png' }] }
};
// Règles Firestore simulées pour les lectures « en tant que » : une fiche non conforme n'est lisible que par les comptes autorisés
function deny(path, uid) {
  if (path.startsWith('asca-media/')) {
    const d = DOCS[path]; if (!d) return true;
    if (d.published && d.consentVerified && d.validated) return false;
    if (['aAdm', 'su'].includes(uid)) return false;
    if (uid === 'survL' && d.cycle === 'lycee') return false;
    if (['survL', 'survC', 'aAdm'].includes(uid) && d.validated) return false;
    return true;
  }
  // Firestore (isManager) laisse AUSSI lire la fiche au rôle « administration » ; eleveA = élève ciblé ; profB, autres : refusé
  if (path === 'exercices/ex1') return !['profA', 'su', 'eleveA', 'adm'].includes(uid);
  if (path.startsWith('users/')) return path !== 'users/' + uid && uid !== 'su';
  if (path.startsWith('students/')) return path !== 'students/' + uid;
  if (path.startsWith('asca-users/')) return path !== 'asca-users/' + uid;
  if (path.startsWith('vs-membres/')) return !path.endsWith('__' + uid);
  return false;
}
const mk = (o) => make(DOCS, Object.assign({ deny }, o || {}), o && o.blob);
const T = (uid) => token(uid);

/* ───────────── Authentification ───────────── */
test('auth : en-tête Bearer lu strictement', () => {
  assert.strictEqual(auth.bearerToken({ headers: { authorization: 'Bearer abc.def.ghi' } }), 'abc.def.ghi');
  for (const h of ['', 'Basic abc', 'Bearer', 'Bearer a b', 'bearer', 'Bearer ' + 'a'.repeat(5000), undefined]) assert.strictEqual(auth.bearerToken({ headers: { authorization: h } }), '', String(h).slice(0, 20));
  assert.strictEqual(auth.bearerToken({}), '');
});
test('auth : jeton mal formé, expiré, d’un autre projet ou à identifiant dangereux → refusé', async () => {
  const { h } = mk();
  for (const bad of ['xxx', 'a.b', 'a.b.c', token('../users/su'), token('su', { exp: 1 }), token('su', { aud: 'autre-projet' }), token('a/b'), token('')]) {
    const r = await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: bad });
    assert.strictEqual(r.statusCode, 401, bad.slice(0, 30));
  }
});
test('auth : jeton rejeté par Firestore (signature falsifiée) → 401, aucune clé étrangère acceptée', async () => {
  const { h, blob } = mk();
  const r = await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('su').replace(/\.sig-su$/, '.sig-bad') });
  assert.strictEqual(r.statusCode, 401); assert.strictEqual(blob.log.upload.length, 0);
});
test('auth : le rôle vient de Firestore, jamais du jeton ni du corps', async () => {
  const { h, blob } = mk();
  const tk = token('eleveA', { role: 'superadmin', admin: true });                      // revendications falsifiées dans le jeton
  const b = uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10); b.payload.role = 'superadmin'; b.role = 'superadmin';
  const r = await call(h.upload, { body: b, authToken: tk });
  assert.strictEqual(r.statusCode, 403); assert.strictEqual(blob.log.upload.length, 0);
});
test('auth : Firestore indisponible → 503 (jamais un accès accordé par défaut)', async () => {
  const { h, blob } = mk({ down: true });
  const r = await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('su') });
  assert.strictEqual(r.statusCode, 503); assert.strictEqual(blob.log.upload.length, 0);
});

/* ───────────── Envoi ───────────── */
test('envoi : méthode, corps, anonyme, compte sans profil, désactivé', async () => {
  const { h, blob } = mk();
  assert.strictEqual((await call(h.upload, { method: 'GET', authToken: T('su') })).statusCode, 405);
  assert.strictEqual((await call(h.upload, { body: {}, authToken: T('su') })).statusCode, 400);
  assert.strictEqual((await call(h.upload, { body: { type: 'blob.upload-completed', payload: {} }, authToken: T('su') })).statusCode, 400, 'seul « generate-presigned-url » est servi');
  assert.strictEqual((await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10) })).statusCode, 401, 'anonyme');
  assert.strictEqual((await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('inconnu') })).statusCode, 403, 'sans profil users/…');
  assert.strictEqual((await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('off') })).statusCode, 403, 'compte désactivé');
  assert.strictEqual(blob.log.upload.length, 0);
});
test('envoi : Super Admin → militaire (magasin PUBLIC) ; jeton limité au type, à la taille, sans écrasement, avec suffixe aléatoire', async () => {
  const { h, blob } = mk();
  const r = await call(h.upload, { body: uploadBody('militaire/photos/doc1/17-a.jpg', 'image/jpeg', 1000), authToken: T('su') });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.json.type, 'blob.generate-presigned-url');
  const u = blob.log.upload[0]; assert.strictEqual(u.store, 'public');
  assert.deepStrictEqual(u.cfg.allowedContentTypes, ['image/jpeg']); assert.strictEqual(u.cfg.maximumSizeInBytes, 8 * 1024 * 1024 - 1);
  assert.strictEqual(u.cfg.addRandomSuffix, true); assert.strictEqual(u.cfg.allowOverwrite, false);
  assert.ok(u.cfg.validUntil - 1700000000000 === 10 * 60 * 1000, 'autorisation d’envoi de 10 minutes');
  assert.ok(!JSON.stringify(r.json).includes('vercel_blob_rw'), 'aucun jeton lecture/écriture dans la réponse');
});
test('envoi : exercices/albums/asca-media → magasin PRIVÉ ; vs/asca-presentation → PUBLIC', async () => {
  const { h, blob } = mk();
  await call(h.upload, { body: uploadBody('exercices/profA/ex1/a.pdf', 'application/pdf', 100), authToken: T('profA') });
  await call(h.upload, { body: uploadBody('albums/Fete/a.jpg', 'image/jpeg', 100), authToken: T('gal') });
  await call(h.upload, { body: uploadBody('asca-presentation/i1/a.png', 'image/png', 100), authToken: T('cont') });
  await call(h.upload, { body: uploadBody('vs/gosco/i1/a.jpg', 'image/jpeg', 100), authToken: T('vsc') });
  await call(h.upload, { body: uploadBody('asca-media/lycee/m9/a.mp4', 'video/mp4', 100), authToken: T('survL') });
  assert.deepStrictEqual(blob.log.upload.map((x) => x.store), ['private', 'private', 'public', 'public', 'private']);
});
test('envoi : matrice des refus (rôle, dossier d’un autre, cycle, organisation, type, taille, chemin)', async () => {
  const { h, blob } = mk();
  const cases = [
    ['militaire/photos/x/f.jpg', 'image/jpeg', 10, 'gal', 403], ['militaire/photos/x/f.jpg', 'image/jpeg', 10, 'eleveA', 403], ['militaire/photos/x/f.jpg', 'image/jpeg', 10, 'profA', 403],
    ['militaire/photos/x/f.jpg', 'image/jpeg', 10, 'adm', 200], ['militaire/photos/x/f.svg', 'image/svg+xml', 10, 'su', 400], ['militaire/photos/x/f.html', 'text/html', 10, 'su', 400],
    ['militaire/photos/x/f.jpg', 'image/jpeg', 8 * 1024 * 1024, 'su', 400], ['militaire/photos/x/f.mp3', 'audio/mpeg', 10, 'su', 400], ['militaire/chants/x/f.mp3', 'audio/mpeg', 10, 'su', 200],
    ['secret/x/f.jpg', 'image/jpeg', 10, 'su', 400], ['militaire/photos/../x/f.jpg', 'image/jpeg', 10, 'su', 400], ['militaire/photos/x/a b.jpg', 'image/jpeg', 10, 'su', 400],
    ['asca-presentation/i/f.png', 'image/png', 10, 'su', 403], ['asca-presentation/i/f.png', 'image/png', 10, 'cont', 200],
    ['exercices/profA/e/f.pdf', 'application/pdf', 10, 'profB', 403], ['exercices/profA/e/f.pdf', 'application/pdf', 10, 'eleveA', 403], ['exercices/profA/e/f.pdf', 'application/pdf', 10, 'profA', 200],
    ['exercices/profA/e/f.exe', 'application/x-msdownload', 10, 'profA', 400],
    ['vs/asco/i/f.jpg', 'image/jpeg', 10, 'vsc', 403], ['vs/gosco/i/f.jpg', 'image/jpeg', 10, 'vsc', 200], ['vs/gosco/i/f.jpg', 'image/jpeg', 10, 'pres', 200], ['vs/asco/i/f.jpg', 'image/jpeg', 10, 'pres', 403], ['vs/gosco/i/f.jpg', 'image/jpeg', 10, 'su', 403],
    ['asca-media/college/m/f.jpg', 'image/jpeg', 10, 'survL', 403], ['asca-media/lycee/m/f.jpg', 'image/jpeg', 10, 'survL', 200], ['asca-media/all/m/f.jpg', 'image/jpeg', 10, 'aAdm', 200],
    ['asca-media/lycee/m/f.pdf', 'application/pdf', 10, 'survL', 400], ['asca-media/lycee/m/f.mp4', 'video/mp4', 26 * 1024 * 1024, 'survL', 400],
    ['albums/A/f.jpg', 'image/jpeg', 10, 'eleveA', 403], ['albums/A/f.jpg', 'image/jpeg', 10, 'lec', 403], ['albums/A/f.jpg', 'image/jpeg', 10, 'adm', 403]
  ];
  for (const [p, ct, size, who, expected] of cases) {
    const r = await call(h.upload, { body: uploadBody(p, ct, size), authToken: T(who) });
    assert.strictEqual(r.statusCode, expected, `${who} → ${p} (${ct}, ${size})`);
  }
  assert.strictEqual(blob.log.upload.length, cases.filter((c) => c[4] === 200).length);
});
test('envoi : le chemin accepté est celui du corps ; une divergence est refusée', async () => {
  const { h, blob } = mk();
  const b = uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10);
  const real = blob.handleUpload; blob.handleUpload = async (o) => real({ ...o, body: { ...o.body, payload: { ...o.body.payload, pathname: 'militaire/photos/AUTRE/f.jpg' } } });
  const r = await call(h.upload, { body: b, authToken: T('su') });
  assert.notStrictEqual(r.statusCode, 200);
});
test('envoi : type déclaré absent ou charge utile illisible → 400', async () => {
  const { h } = mk();
  for (const cp of [undefined, 'pas du json', '{}', JSON.stringify({ contentType: 5 })]) {
    const b = { type: 'blob.generate-presigned-url', payload: { pathname: 'militaire/photos/x/f.jpg', clientPayload: cp, multipart: false } };
    assert.strictEqual((await call(h.upload, { body: b, authToken: T('su') })).statusCode, 400, String(cp));
  }
});

/* ───────────── Lecture signée ───────────── */
const signOf = async (m, paths, who) => call(m.h.sign, { body: { paths }, authToken: who ? T(who) : undefined });
const fileOf = async (m, p, who) => { const req = { method: 'GET', url: '/api/blob/file?p=' + encodeURIComponent(p), headers: who ? { authorization: 'Bearer ' + T(who) } : {} }; const { mockRes } = require('./helpers'); const res = mockRes(); await m.h.file(req, res); return res; };
test('lecture : entrées invalides', async () => {
  const m = mk();
  for (const b of [{}, { paths: [] }, { paths: 'x' }, { paths: new Array(31).fill('albums/a/b.jpg') }]) assert.strictEqual((await call(m.h.sign, { body: b })).statusCode, 400);
  assert.strictEqual((await call(m.h.sign, { method: 'GET' })).statusCode, 405);
  assert.strictEqual((await call(m.h.sign, { body: { paths: ['albums/a/b.jpg'] }, authToken: 'xxx' })).statusCode, 401, 'jeton invalide : jamais rétrogradé en visiteur');
});
test('lecture : fichiers publics jamais signés ; chemins inconnus refusés', async () => {
  const m = mk(); const r = await signOf(m, ['militaire/photos/x/f.jpg', 'secret/x/f', '../albums/a/b.jpg'], 'su');
  assert.deepStrictEqual(Object.values(r.json.results).map((x) => x.error), ['not-private', 'invalid', 'invalid']); assert.strictEqual(m.blob.log.sign.length, 0);
});
test('albums : administrateurs autorisés et élèves actifs seulement ; adresse signée temporaire (10 min)', async () => {
  const m = mk();
  for (const who of ['su', 'gal', 'lec', 'eleveA']) { const r = await signOf(m, ['albums/Fete/a.jpg'], who); assert.ok(r.json.results['albums/Fete/a.jpg'].url, who); }
  const ok = m.blob.log.sign.at(-1); assert.strictEqual(ok.store, 'private'); assert.strictEqual(ok.validUntil, 1700000000000 + 10 * 60 * 1000);
  for (const who of [null, 'adm', 'eleveOff', 'profA', 'off', 'inconnu', 'cont']) { const r = await signOf(m, ['albums/Fete/a.jpg'], who); const e = r.json && r.json.results ? r.json.results['albums/Fete/a.jpg'] : r.json; assert.ok(!e.url, 'refusé : ' + who); }
});
// Un visiteur lit par l'adresse stable /api/blob/file (un fichier par requête) : /api/blob/sign est réservé aux comptes connectés (A1).
test('ASCA : un visiteur anonyme lit UNIQUEMENT si published, consentVerified ET validated sont vrais (revérifié côté serveur)', async () => {
  const m = mk({ anonRead: ['asca-media/pub', 'asca-media/val', 'asca-media/pubNoConsent', 'asca-media/pubNotVal', 'asca-media/draft'], deny: () => false });
  assert.strictEqual((await fileOf(m, 'asca-media/lycee/pub/p.jpg')).statusCode, 302, 'média conforme');
  for (const p of ['val', 'pubNoConsent', 'pubNotVal', 'draft', 'inexistant']) assert.strictEqual((await fileOf(m, 'asca-media/lycee/' + p + '/p.jpg')).statusCode, 403, p);
  assert.strictEqual(m.blob.log.sign.length, 1);
  assert.strictEqual(m.blob.log.sign[0].validUntil, 1700000000000 + 5 * 60 * 1000, 'visiteur : 5 minutes');
});
test('ASCA : même si les règles Firestore laissaient lire (défaillance), un visiteur ne reçoit rien d’un média non conforme', async () => {
  const m = mk({ anonRead: Object.keys(DOCS).filter((k) => k.startsWith('asca-media/')), deny: () => false });
  for (const p of ['asca-media/lycee/val/p.jpg', 'asca-media/lycee/pubNoConsent/p.jpg', 'asca-media/lycee/draft/p.jpg']) assert.strictEqual((await fileOf(m, p)).statusCode, 403, p);
  assert.strictEqual(m.blob.log.sign.length, 0);
});
test('ASCA : le chemin doit correspondre à la fiche (storagePath et cycle) — pas de lecture d’un autre fichier via l’identifiant d’un média publié', async () => {
  const m = mk({ anonRead: ['asca-media/pub'], deny: () => false });
  for (const p of ['asca-media/lycee/pub/autre.jpg', 'asca-media/college/pub/p.jpg']) assert.strictEqual((await fileOf(m, p)).statusCode, 403, p);
  // même règle pour un compte connecté qui n'est pas du personnel ASCA (élève)
  const r = await signOf(m, ['asca-media/lycee/pub/autre.jpg', 'asca-media/college/pub/p.jpg'], 'eleveA');
  assert.ok(Object.values(r.json.results).every((v) => v.error === 'forbidden'));
});
test('ASCA : personnel et membres selon les règles Firestore (validé = membres, tout = personnel du cycle)', async () => {
  const m = mk();
  const draft = 'asca-media/lycee/draft/p.jpg', val = 'asca-media/lycee/val/p.jpg';
  assert.ok((await signOf(m, [draft], 'survL')).json.results[draft].url, 'surveillant du cycle : brouillon');
  assert.ok((await signOf(m, [draft], 'aAdm')).json.results[draft].url, 'admin ASCA');
  assert.ok((await signOf(m, [draft], 'su')).json.results[draft].url, 'Super Admin');
  assert.strictEqual((await signOf(m, [draft], 'survC')).json.results[draft].error, 'forbidden', 'surveillant d’un autre cycle : non validé');
  assert.ok((await signOf(m, [val], 'survC')).json.results[val].url, 'membre ASCA : média validé');
  for (const who of ['eleveA', 'profA', 'gal']) assert.strictEqual((await signOf(m, [draft], who)).json.results[draft].error, 'forbidden', who + ' : brouillon');
  assert.strictEqual((await signOf(m, [val], 'eleveA')).json.results[val].error, 'forbidden', 'élève non ASCA : validé mais non publié');
});
test('exercices : lecture uniquement si Firestore laisse lire la fiche ET que le fichier en fait partie', async () => {
  const m = mk(); const a = 'exercices/profA/ex1/a.pdf';
  for (const who of ['profA', 'su', 'eleveA']) assert.ok((await signOf(m, [a], who)).json.results[a].url, who);
  for (const who of ['profB', 'gal', 'eleveOff', 'adm']) assert.strictEqual((await signOf(m, [a], who)).json.results[a].error, 'forbidden', who);
  assert.strictEqual((await signOf(m, [a], null)).statusCode, 401, 'anonyme : adresse signée réservée aux comptes connectés');
  const other = 'exercices/profA/ex1/pirate.pdf';
  assert.strictEqual((await signOf(m, [other], 'eleveA')).json.results[other].error, 'forbidden', 'fichier non listé dans la fiche');
  const wrong = 'exercices/profB/ex1/a.pdf';
  assert.strictEqual((await signOf(m, [wrong], 'eleveA')).json.results[wrong].error, 'forbidden', 'dossier professeur incohérent avec la fiche');
});
test('exercices : le rôle « administration » n’obtient AUCUNE adresse signée (storage.rules), même si la fiche Firestore lui est lisible', async () => {
  const a = 'exercices/profA/ex1/a.pdf', b = 'exercices/profA/ex1/b.png';
  // Cas réel : la règle Firestore (isManager) lit la fiche pour « administration » → le contrôle de rôle du serveur doit refuser seul.
  const m = mk(); const r = await signOf(m, [a, b], 'adm');
  assert.strictEqual(r.statusCode, 200);
  for (const p of [a, b]) { assert.strictEqual(r.json.results[p].error, 'forbidden', p); assert.ok(!r.json.results[p].url, p); }
  assert.strictEqual(m.blob.log.sign.length, 0, 'aucune signature demandée au magasin pour « administration »');
  // Firestore permissif (toute fiche lisible) : seuls les rôles prévus passent, les autres sont refusés par le serveur lui-même
  const open = mk({ deny: (path, uid) => (path === 'exercices/ex1' ? false : deny(path, uid)) });
  for (const who of ['su', 'profA', 'eleveA']) assert.ok((await signOf(open, [a], who)).json.results[a].url, who + ' autorisé');
  for (const who of ['adm', 'gal', 'lec', 'profB', 'eleveOff', 'off', 'cont', 'vsc', 'survL'])
    assert.strictEqual((await signOf(open, [a], who)).json.results[a].error, 'forbidden', who + ' refusé');
  assert.strictEqual((await signOf(open, [a], null)).statusCode, 401, 'non authentifié');
  assert.strictEqual((await signOf(open, [a], 'profB')).json.results[a].error, 'forbidden', 'professeur non propriétaire');
});
test('lecture : traitement groupé, doublons ignorés, Firestore indisponible → 503', async () => {
  const m = mk(); const r = await signOf(m, ['albums/F/a.jpg', 'albums/F/a.jpg', 'albums/F/b.jpg'], 'su');
  assert.deepStrictEqual(Object.keys(r.json.results).sort(), ['albums/F/a.jpg', 'albums/F/b.jpg']);
  const d = mk({ down: true }); assert.strictEqual((await signOf(d, ['albums/F/a.jpg'], 'su')).statusCode, 503);
});
test('lecture : une adresse signée n’est jamais une autorisation durable (expiration rendue au client, refus recalculé à chaque demande)', async () => {
  const t = 1700000000000; const m = make(DOCS, { deny }, null, () => t);
  const r1 = await signOf(m, ['albums/F/a.jpg'], 'eleveA'); assert.ok(r1.json.results['albums/F/a.jpg'].url);
  assert.strictEqual(r1.json.results['albums/F/a.jpg'].expiresAt, t + 600000);
  DOCS['students/eleveA'].actif = false;                                   // l'élève est désactivé : la demande suivante est refusée
  try { const r2 = await signOf(m, ['albums/F/a.jpg'], 'eleveA'); assert.strictEqual(r2.json.results['albums/F/a.jpg'].error, 'forbidden'); } finally { DOCS['students/eleveA'].actif = true; }
});

/* ───────────── Suppression ───────────── */
const delOf = (m, paths, who) => call(m.h.remove, { body: { paths }, authToken: who ? T(who) : undefined });
test('suppression : identité obligatoire, entrées valides', async () => {
  const m = mk();
  assert.strictEqual((await delOf(m, ['militaire/photos/x/f.jpg'])).statusCode, 401);
  assert.strictEqual((await call(m.h.remove, { body: { paths: [] }, authToken: T('su') })).statusCode, 400);
  assert.strictEqual((await call(m.h.remove, { method: 'GET' })).statusCode, 405);
  assert.strictEqual(m.blob.log.del.length, 0);
});
test('suppression : mêmes rôles que l’envoi, chaque chemin jugé séparément', async () => {
  const m = mk();
  const r = await delOf(m, ['militaire/photos/x/f.jpg', 'militaire/photos/../x', 'secret/x/y'], 'su');
  assert.deepStrictEqual(Object.values(r.json.results).map((v) => v.ok || v.error), [true, 'invalid', 'invalid']);
  assert.deepStrictEqual(m.blob.log.del, [{ store: 'public', pathname: 'militaire/photos/x/f.jpg' }]);
  const n = m.blob.log.del.length;
  for (const [who, p] of [['gal', 'militaire/photos/x/f.jpg'], ['eleveA', 'albums/A/f.jpg'], ['profB', 'exercices/profA/e/f.pdf'], ['su', 'vs/gosco/i/f.jpg'], ['cont', 'militaire/photos/x/f.jpg'], ['pres', 'vs/asco/i/f.jpg']])
    assert.strictEqual((await delOf(m, [p], who)).json.results[p].error, 'forbidden', who + ' ' + p);
  assert.strictEqual(m.blob.log.del.length, n);
  for (const [who, p] of [['gal', 'albums/A/f.jpg'], ['profA', 'exercices/profA/e/f.pdf'], ['su', 'exercices/profA/e/f.pdf'], ['cont', 'asca-presentation/i/f.png'], ['vsc', 'vs/gosco/i/f.jpg'], ['pres', 'vs/gosco/i/f.jpg']])
    assert.ok((await delOf(m, [p], who)).json.results[p].ok, who + ' ' + p);
});
test('suppression ASCA : surveillant — jamais un média publié ; fichier orphelin récent seulement ; administrateur toujours', async () => {
  const m = mk({ blob: { head: () => ({ uploadedAt: 1700000000000 - 60000 }) } });
  const pub = 'asca-media/lycee/pub/p.jpg', draft = 'asca-media/lycee/draft/p.jpg';
  assert.strictEqual((await delOf(m, [pub], 'survL')).json.results[pub].error, 'forbidden', 'média publié');
  assert.ok((await delOf(m, [draft], 'survL')).json.results[draft].ok, 'brouillon de son cycle');
  assert.ok((await delOf(m, [pub], 'aAdm')).json.results[pub].ok, 'administrateur ASCA');
  const orph = 'asca-media/lycee/zzz/p.jpg';
  assert.ok((await delOf(m, [orph], 'survL')).json.results[orph].ok, 'orphelin téléversé il y a 1 minute');
  const old = mk({ blob: { head: () => ({ uploadedAt: 1700000000000 - 3600000 }) } });
  assert.strictEqual((await delOf(old, [orph], 'survL')).json.results[orph].error, 'forbidden', 'orphelin ancien : refusé');
  const none = mk({ blob: { head: () => null } });
  assert.strictEqual((await delOf(none, [orph], 'survL')).json.results[orph].error, 'forbidden', 'fichier inexistant : rien à nettoyer');
  assert.strictEqual((await delOf(m, ['asca-media/college/draft/p.jpg'], 'survL')).json.results['asca-media/college/draft/p.jpg'].error, 'forbidden', 'autre cycle');
  assert.strictEqual((await delOf(m, [draft], 'eleveA')).json.results[draft].error, 'forbidden');
});

/* ───────────── Configuration des magasins ───────────── */
// Valeurs de TEST fictives. Association CONFIRMÉE : privé = groupe BLOB, public = groupe BLOB2.
const ENV_OK = { BLOB_STORE_ID: 'store_PRIV', BLOB_WEBHOOK_PUBLIC_KEY: 'kPriv', BLOB2_STORE_ID: 'store_PUB', BLOB2_WEBHOOK_PUBLIC_KEY: 'kPub' };
test('configuration : privé = BLOB, public = BLOB2 (association confirmée, gelée, non modifiable par l’environnement)', () => {
  assert.deepStrictEqual({ ...config.ASSOCIATION }, { public: 'BLOB2', private: 'BLOB' });
  assert.ok(Object.isFrozen(config.ASSOCIATION) && Object.isFrozen(config.GROUPS));
  const a = config.storeConfig('private', ENV_OK, true), b = config.storeConfig('public', ENV_OK, true);
  assert.deepStrictEqual([a.prefix, a.storeId, a.webhookPublicKey], ['BLOB', 'store_PRIV', 'kPriv']);
  assert.deepStrictEqual([b.prefix, b.storeId, b.webhookPublicKey], ['BLOB2', 'store_PUB', 'kPub']);
  // aucune variable d'environnement ne peut inverser l'association
  const hostile = { ...ENV_OK, LYNAQE_BLOB_PUBLIC_PREFIX: 'BLOB', LYNAQE_BLOB_PRIVATE_PREFIX: 'BLOB2' };
  assert.strictEqual(config.storeConfig('public', hostile).storeId, 'store_PUB'); assert.strictEqual(config.storeConfig('private', hostile).storeId, 'store_PRIV');
  assert.throws(() => config.storeConfig('autre', {}), (e) => e.code === 'store-unknown');
});
test('configuration : variable manquante = échec fermé ; les deux magasins doivent avoir des identifiants différents', () => {
  for (const st of ['public', 'private']) assert.throws(() => config.storeConfig(st, {}), (e) => e.code === 'store-not-configured', st);
  assert.strictEqual(config.storesDistinct({}), false);
  assert.ok(config.storesDistinct(ENV_OK));
  assert.throws(() => config.storeConfig('private', { ...ENV_OK, BLOB_STORE_ID: '' }), (e) => e.code === 'store-not-configured', 'identifiant privé manquant');
  assert.throws(() => config.storeConfig('public', { ...ENV_OK, BLOB2_STORE_ID: '  ' }), (e) => e.code === 'store-not-configured', 'identifiant public manquant');
  assert.throws(() => config.storeConfig('public', { ...ENV_OK, BLOB2_WEBHOOK_PUBLIC_KEY: '' }, true), (e) => e.code === 'store-not-configured', 'clé de webhook publique manquante (exigée pour l’envoi)');
  assert.throws(() => config.storeConfig('private', { ...ENV_OK, BLOB_WEBHOOK_PUBLIC_KEY: '' }, true), (e) => e.code === 'store-not-configured', 'clé de webhook privée manquante (exigée pour l’envoi)');
  assert.strictEqual(config.storeConfig('private', { ...ENV_OK, BLOB_WEBHOOK_PUBLIC_KEY: '' }).storeId, 'store_PRIV', 'lecture/suppression : clé de webhook non exigée');
  for (const st of ['public', 'private']) assert.throws(() => config.storeConfig(st, { ...ENV_OK, BLOB2_STORE_ID: 'PRIV' }), (e) => e.code === 'store-not-configured', 'mêmes identifiants (avec ou sans « store_ ») : refusé pour les deux');
  assert.strictEqual(config.storesDistinct({ ...ENV_OK, BLOB2_STORE_ID: 'store_PRIV' }), false);
  assert.ok(!JSON.stringify(config.GROUPS).includes('READ_WRITE'), 'aucun jeton lecture/écriture supposé');
});
test('un magasin non configuré renvoie 503 sans détail ni jeton', async () => {
  const { createHandlers } = require('../../api/_lib/handlers'); const { fakeFirestore } = require('./helpers');
  const h = createHandlers({ fs: fakeFirestore(DOCS, { deny }), blob: { async handleUpload() { throw { code: 'store-not-configured', store: 'public' }; } }, now: () => 1 });
  const r = await call(h.upload, { body: uploadBody('militaire/photos/x/f.jpg', 'image/jpeg', 10), authToken: T('su') });
  assert.strictEqual(r.statusCode, 503); assert.deepStrictEqual(r.json, { error: 'store-not-configured' });
});

/* ───────────── Lecture Firestore REST ───────────── */
test('firestore-rest : décodage des types et codes d’erreur', async () => {
  assert.deepStrictEqual(rest.decodeFields({ a: { stringValue: 'x' }, b: { booleanValue: true }, c: { integerValue: '5' }, d: { nullValue: null }, e: { arrayValue: { values: [{ stringValue: 'g' }] } }, f: { mapValue: { fields: { z: { stringValue: 'y' } } } }, t: { timestampValue: '2026-01-01T00:00:00Z' } }),
    { a: 'x', b: true, c: 5, d: null, e: ['g'], f: { z: 'y' }, t: '2026-01-01T00:00:00Z' });
  const mkf = (status, json) => rest.createFirestore({ fetch: async () => ({ status, ok: status < 300, json: async () => json }), env: {} });
  assert.deepStrictEqual(await mkf(200, { fields: { r: { stringValue: 'prof' } } }).getDoc('users/u', 't'), { r: 'prof' });
  assert.strictEqual(await mkf(404, {}).getDoc('users/u', 't'), null);
  await assert.rejects(() => mkf(401, {}).getDoc('users/u', 't'), (e) => e.code === 'unauthenticated');
  await assert.rejects(() => mkf(403, {}).getDoc('users/u', 't'), (e) => e.code === 'permission-denied');
  await assert.rejects(() => mkf(500, {}).getDoc('users/u', 't'), (e) => e.code === 'unavailable');
  await assert.rejects(() => mkf(200, {}).getDoc('users/../x?y=1', 't'), (e) => e.code === 'invalid-path');
  let seen; const f2 = rest.createFirestore({ fetch: async (u, o) => { seen = { u, o }; return { status: 404, ok: false }; }, env: {} });
  await f2.getDoc('users/abc', 'TKN'); assert.ok(seen.u.startsWith('https://firestore.googleapis.com/v1/projects/lynaqe-kaffrine/databases/(default)/documents/users/abc')); assert.strictEqual(seen.o.headers.Authorization, 'Bearer TKN');
  await f2.getDoc('users/abc', ''); assert.strictEqual(seen.o.headers.Authorization, undefined, 'anonyme : aucun en-tête d’autorisation');
});

/* ───────────── Adresse stable /api/blob/file (visiteurs : médias ASCA publiés seulement) ───────────── */
test('file : redirection signée (5 min) pour un média ASCA publié, sans identification', async () => {
  const m = mk({ anonRead: ['asca-media/pub', 'asca-media/val'], deny: () => false });
  const r = await fileOf(m, 'asca-media/lycee/pub/p.jpg');
  assert.strictEqual(r.statusCode, 302); assert.match(r.headers.location, /^https:\/\/fake\.private\.blob\.example\//);
  assert.strictEqual(m.blob.log.sign[0].validUntil, 1700000000000 + 300000); assert.strictEqual(r.headers['cache-control'], 'public, max-age=120, s-maxage=60');
  assert.strictEqual((await fileOf(m, 'asca-media/lycee/val/p.jpg')).statusCode, 403, 'validé mais non publié');
});
test('file : refus pour fichiers publics, chemins invalides, albums et exercices sans identification', async () => {
  const m = mk();
  for (const p of ['militaire/photos/x/f.jpg', 'secret/a/b', '', '../x', 'albums/F/a.jpg', 'exercices/profA/ex1/a.pdf']) { const r = await fileOf(m, p); assert.ok([403, 404].includes(r.statusCode), p + ' → ' + r.statusCode); assert.ok(!r.headers.location, p); }
  assert.strictEqual((await call(m.h.file, { method: 'POST' })).statusCode, 405);
});
test('file : un jeton invalide n’est pas rétrogradé en visiteur', async () => {
  const m = mk({ anonRead: ['asca-media/pub'], deny: () => false });
  const { mockRes } = require('./helpers'); const res = mockRes();
  await m.h.file({ method: 'GET', url: '/api/blob/file?p=asca-media%2Flycee%2Fpub%2Fp.jpg', headers: { authorization: 'Bearer xxx' } }, res);
  assert.strictEqual(res.statusCode, 401);
});

/* ───────────── Protection contre les abus : A1 (/sign réservé aux comptes), A2 (cache CDN des médias publiés), A3 (personnel ASCA) ───────────── */
test('A1 — /api/blob/sign sans compte : 401, sans AUCUNE lecture Firestore ni signature (même 30 chemins de médias)', async () => {
  const m = mk({ anonRead: ['asca-media/pub'], deny: () => false });
  const paths = ['asca-media/lycee/pub/p.jpg'].concat(Array.from({ length: 29 }, (_, i) => 'asca-media/lycee/m' + i + '/x.jpg'));
  const r = await signOf(m, paths, null);
  assert.strictEqual(r.statusCode, 401); assert.deepStrictEqual(r.json, { error: 'login-required' });
  assert.strictEqual(m.fs.calls.length, 0, 'aucune lecture Firestore'); assert.strictEqual(m.blob.log.sign.length, 0, 'aucune signature');
  assert.strictEqual((await call(m.h.sign, { body: { paths: 'x' } })).statusCode, 400, 'corps invalide : 400 avant toute identification (inchangé)');
  assert.strictEqual((await fileOf(m, 'asca-media/lycee/pub/p.jpg')).statusCode, 302, 'la voie des visiteurs reste /file');
  assert.strictEqual(m.fs.calls.length, 1, '/file : une seule lecture (la fiche du média)');
});
test('A2 — /file : seule la redirection d’un média PUBLIÉ demandée SANS compte est partageable par le CDN (60 s) ; compte connecté, refus et erreurs : jamais', async () => {
  const m = mk({ anonRead: ['asca-media/pub', 'asca-media/val'], deny: () => false });
  const anon = await fileOf(m, 'asca-media/lycee/pub/p.jpg');
  assert.strictEqual(anon.statusCode, 302); assert.strictEqual(anon.headers['cache-control'], 'public, max-age=120, s-maxage=60');
  // compte connecté, même média publié : réponse privée (élève : accès par la fiche publiée ; surveillant : accès par son profil, A3)
  for (const who of ['eleveA', 'survL']) {
    const r = await fileOf(m, 'asca-media/lycee/pub/p.jpg', who);
    assert.strictEqual(r.statusCode, 302, who); assert.strictEqual(r.headers['cache-control'], 'private, max-age=120', who);
  }
  // refus et chemins invalides : jamais mis en cache
  for (const p of ['asca-media/lycee/val/p.jpg', 'albums/F/a.jpg', 'militaire/photos/x/f.jpg']) {
    const r = await fileOf(m, p); assert.ok([403, 404].includes(r.statusCode), p); assert.strictEqual(r.headers['cache-control'], 'no-store', p);
  }
  // magasin non configuré (503) : jamais mis en cache
  const broken = make(DOCS, { anonRead: ['asca-media/pub'], deny: () => false });
  broken.blob.sign = async () => { throw { code: 'store-not-configured', store: 'private', reason: 'store-id-absent' }; };
  const r503 = await fileOf(broken, 'asca-media/lycee/pub/p.jpg');
  assert.strictEqual(r503.statusCode, 503); assert.strictEqual(r503.headers['cache-control'], 'no-store');
  // durées : CDN + navigateur < validité de l'adresse signée → une redirection mise en cache pointe toujours vers une adresse encore valide
  const C = require('../../api/_lib/handlers')._const;
  assert.ok((C.FILE_CDN_TTL_S + C.FILE_BROWSER_TTL_S) * 1000 < C.SIGN_TTL_ANON_MS, JSON.stringify(C));
});
test('A3 — personnel ASCA : tout le dossier de son cycle d’après son profil, SANS lire les fiches (storage.rules)', async () => {
  const m = mk();
  const paths = ['asca-media/lycee/draft/p.jpg', 'asca-media/lycee/val/p.jpg', 'asca-media/lycee/pub/p.jpg', 'asca-media/lycee/orphelin/x.jpg'];
  for (const who of ['survL', 'aAdm', 'su']) {
    const n = m.fs.calls.length;
    const r = await signOf(m, paths, who);
    assert.ok(paths.every((p) => r.json.results[p].url), who + ' : tout le dossier du cycle, y compris un fichier sans fiche (comme storage.rules) — ' + JSON.stringify(r.json));
    assert.deepStrictEqual(m.fs.calls.slice(n).map((c) => c.path), ['users/' + who, 'asca-users/' + who], who + ' : deux lectures de profil pour 4 médias, aucune fiche lue');
  }
  assert.ok((await signOf(m, ['asca-media/college/orphelin/x.jpg'], 'aAdm')).json.results['asca-media/college/orphelin/x.jpg'].url, 'administrateur ASCA : tous les cycles');
  assert.ok((await signOf(m, ['asca-media/all/orphelin/x.jpg'], 'su')).json.results['asca-media/all/orphelin/x.jpg'].url, 'Super Admin : tous les cycles');
  assert.strictEqual((await signOf(m, ['asca-media/college/orphelin/x.jpg'], 'survL')).json.results['asca-media/college/orphelin/x.jpg'].error, 'forbidden', 'surveillant : jamais un autre cycle');
});
test('A3 — hors personnel du cycle, la fiche décide toujours (aucune extension de droits)', async () => {
  const m = mk();
  const draft = 'asca-media/lycee/draft/p.jpg', val = 'asca-media/lycee/val/p.jpg', orph = 'asca-media/lycee/orphelin/x.jpg';
  const n = m.fs.calls.length;
  const rc = await signOf(m, [draft, val, orph], 'survC');                       // surveillant d'un AUTRE cycle
  assert.strictEqual(rc.json.results[draft].error, 'forbidden', 'brouillon d’un autre cycle'); assert.ok(rc.json.results[val].url, 'média validé : lisible comme membre ASCA');
  assert.strictEqual(rc.json.results[orph].error, 'forbidden', 'fichier sans fiche d’un autre cycle');
  assert.ok(m.fs.calls.slice(n).some((c) => c.path === 'asca-media/draft'), 'la fiche est lue pour lui');
  // profil ASCA désactivé, compte désactivé, autres rôles : aucun raccourci → brouillon et fichier sans fiche refusés
  for (const who of ['survOff', 'survDis', 'eleveA', 'profA', 'gal', 'adm', 'cont', 'lec']) {
    const r = await signOf(m, [orph, draft], who);
    assert.ok(r.json.results[orph].error === 'forbidden' && r.json.results[draft].error === 'forbidden', who + ' : ' + JSON.stringify(r.json));
  }
});
