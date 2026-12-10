/**
 * Règles Storage — PHASE 4 : fichiers de la galerie ASCA (asca-media/<cycle>/<mediaId>/<fichier>).
 * Exécution : firebase emulators:exec --only firestore,storage --project demo-lynaqe "node --test --test-concurrency=1 tests/rules/asca.storage.rules.test.js"
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, setDoc } = require('firebase/firestore');
const { ref, uploadBytes, getBytes, deleteObject } = require('firebase/storage');

const FS_RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
const ST_RULES = fs.readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8');
let env;
const anon = () => env.unauthenticatedContext().storage();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).storage();
const JPG = { contentType: 'image/jpeg' };
const bytes = (n = 16) => new Uint8Array(n);
const media = (o) => ({ cycle: 'lycee', type: 'image', storagePath: 'x', url: 'https://x', uploadedBy: 'survL', validated: false, consentVerified: false, published: false, ...o });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: FS_RULES }, storage: { rules: ST_RULES } });
  await env.clearFirestore(); await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' });
    await setDoc(doc(d, 'asca-users/adm'),   { role: 'admin_asca', actif: true });
    await setDoc(doc(d, 'asca-users/survL'), { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-users/survC'), { role: 'surveillant', actif: true, cycle: 'college' });
    await setDoc(doc(d, 'asca-users/clAdm'), { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvL'),  { role: 'eleve', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvOff'), { role: 'eleve', actif: false, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-media/sn'), media({ storagePath: 'asca-media/lycee/sn/p.jpg' }));                                                       // non validé
    await setDoc(doc(d, 'asca-media/sv'), media({ storagePath: 'asca-media/lycee/sv/p.jpg', validated: true, consentVerified: true }));              // validé
    await setDoc(doc(d, 'asca-media/sp'), media({ storagePath: 'asca-media/lycee/sp/p.jpg', validated: true, consentVerified: true, published: true })); // publié
    await setDoc(doc(d, 'asca-media/snc'), media({ storagePath: 'asca-media/lycee/snc/p.jpg', validated: true, consentVerified: false, published: true })); // incohérent : jamais public
    const st = ctx.storage();
    for (const id of ['sn', 'sv', 'sp', 'snc', 'del1', 'del2', 'orphan']) await uploadBytes(ref(st, `asca-media/lycee/${id}/p.jpg`), bytes(), JPG);
    await setDoc(doc(d, 'asca-media/del1'), media({ storagePath: 'asca-media/lycee/del1/p.jpg' }));
    await setDoc(doc(d, 'asca-media/del2'), media({ storagePath: 'asca-media/lycee/del2/p.jpg', validated: true, consentVerified: true, published: true }));
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

describe('Storage : téléversement', () => {
  it('le surveillant téléverse une image ou une vidéo dans le dossier de SON cycle', async () => {
    await assertSucceeds(uploadBytes(ref(as('survL'), 'asca-media/lycee/n1/photo.jpg'), bytes(), JPG));
    await assertSucceeds(uploadBytes(ref(as('survL'), 'asca-media/lycee/n2/film.mp4'), bytes(), { contentType: 'video/mp4' }));
    await assertSucceeds(uploadBytes(ref(as('survL'), 'asca-media/lycee/n3/img.png'), bytes(), { contentType: 'image/png' }));
  });
  it('l’administrateur ASCA téléverse partout, y compris « tous les cycles »', async () => {
    await assertSucceeds(uploadBytes(ref(as('adm'), 'asca-media/all/n4/p.jpg'), bytes(), JPG));
    await assertSucceeds(uploadBytes(ref(as('adm'), 'asca-media/college/n5/p.jpg'), bytes(), JPG));
  });
  it('refusé : autre cycle, type de fichier, taille, dossier inconnu', async () => {
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/college/x1/p.jpg'), bytes(), JPG));
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/all/x2/p.jpg'), bytes(), JPG));
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/lycee/x3/doc.pdf'), bytes(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/lycee/x4/s.svg'), bytes(), { contentType: 'image/svg+xml' }));
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/lycee/x5/g.mp4'), new Uint8Array(25 * 1024 * 1024 + 1), { contentType: 'video/mp4' }));
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/secret/x6/p.jpg'), bytes(), JPG));
    await assertFails(uploadBytes(ref(as('survL'), 'divers/x7/p.jpg'), bytes(), JPG));
  });
  it('jamais d’écrasement d’un fichier existant (fiche déjà créée, ou même chemin)', async () => {
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/lycee/sv/p.jpg'), bytes(), JPG));
    await assertFails(uploadBytes(ref(as('adm'), 'asca-media/lycee/sp/p.jpg'), bytes(), JPG));
  });
  it('ni élève, ni administrateur de classe, ni compte désactivé, ni visiteur', async () => {
    for (const u of ['elvL', 'clAdm', 'elvOff']) await assertFails(uploadBytes(ref(as(u), `asca-media/lycee/y-${u}/p.jpg`), bytes(), JPG));
    await assertFails(uploadBytes(ref(anon(), 'asca-media/lycee/y-anon/p.jpg'), bytes(), JPG));
  });
});

describe('Storage : lecture', () => {
  it('visiteur : seulement un média publié, validé et au consentement vérifié', async () => {
    await assertSucceeds(getBytes(ref(anon(), 'asca-media/lycee/sp/p.jpg')));
    await assertFails(getBytes(ref(anon(), 'asca-media/lycee/sv/p.jpg')));
    await assertFails(getBytes(ref(anon(), 'asca-media/lycee/sn/p.jpg')));
    await assertFails(getBytes(ref(anon(), 'asca-media/lycee/snc/p.jpg')));
    await assertFails(getBytes(ref(anon(), 'asca-media/lycee/orphan/p.jpg')));
  });
  it('membres connectés : les médias validés, jamais les autres', async () => {
    for (const u of ['elvL', 'clAdm']) {
      await assertSucceeds(getBytes(ref(as(u), 'asca-media/lycee/sv/p.jpg')));
      await assertFails(getBytes(ref(as(u), 'asca-media/lycee/sn/p.jpg')));
    }
    await assertFails(getBytes(ref(as('elvOff'), 'asca-media/lycee/sv/p.jpg')));
  });
  it('surveillant : tout son cycle (même non validé), rien des autres cycles', async () => {
    await assertSucceeds(getBytes(ref(as('survL'), 'asca-media/lycee/sn/p.jpg')));
    await assertSucceeds(getBytes(ref(as('survL'), 'asca-media/lycee/orphan/p.jpg')));
    await assertFails(getBytes(ref(as('survC'), 'asca-media/lycee/sn/p.jpg')));
  });
  it('administrateur : tout', async () => {
    await assertSucceeds(getBytes(ref(as('adm'), 'asca-media/lycee/sn/p.jpg')));
  });
});

describe('Storage : suppression et modification', () => {
  it('le surveillant supprime le fichier d’un média non publié (ou orphelin) de son cycle', async () => {
    await assertSucceeds(deleteObject(ref(as('survL'), 'asca-media/lycee/del1/p.jpg')));
    await assertSucceeds(deleteObject(ref(as('survL'), 'asca-media/lycee/orphan/p.jpg')));
  });
  it('jamais le fichier d’un média publié, ni d’un autre cycle ; l’administrateur le peut', async () => {
    await assertFails(deleteObject(ref(as('survL'), 'asca-media/lycee/del2/p.jpg')));
    await assertFails(deleteObject(ref(as('survC'), 'asca-media/lycee/sn/p.jpg')));
    await assertFails(deleteObject(ref(as('elvL'), 'asca-media/lycee/sn/p.jpg')));
    await assertSucceeds(deleteObject(ref(as('adm'), 'asca-media/lycee/del2/p.jpg')));
  });
  it('un fichier n’est jamais remplacé en place', async () => {
    await assertFails(uploadBytes(ref(as('survL'), 'asca-media/lycee/n1/photo.jpg'), bytes(32), JPG));
  });
  it('le dossier « albums » existant garde ses règles (élèves en lecture, pas d’écriture)', async () => {
    await assertFails(uploadBytes(ref(as('survL'), 'albums/a1/p.jpg'), bytes(), JPG));
    await assertFails(getBytes(ref(anon(), 'albums/a1/p.jpg')));
  });
});
