/**
 * Règles Storage — pièces jointes des exercices (exercices/<prof>/<exercice>/<fichier>).
 * Exécution : firebase emulators:exec --only firestore,storage --project demo-lynaqe "node --test --test-concurrency=1 tests/rules/exercices.storage.rules.test.js"
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, setDoc, Timestamp } = require('firebase/firestore');
const { ref, uploadBytes, getBytes, deleteObject } = require('firebase/storage');

const FS_RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
const ST_RULES = fs.readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8');
let env;
const anon = () => env.unauthenticatedContext().storage();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).storage();
const PDF = { contentType: 'application/pdf' };
const bytes = (n = 16) => new Uint8Array(n);
const ex = (o) => ({ type: 'gtd', titre: 'T', status: 'publie', profUid: 'profA', profNom: 'M. Ba', documents: [], revision: 1, ...o });
const past = Timestamp.fromMillis(Date.now() - 3600e3), future = Timestamp.fromMillis(Date.now() + 3600e3);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: FS_RULES }, storage: { rules: ST_RULES } });
  await env.clearFirestore(); await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    for (const [id, role] of [['su', 'superadmin'], ['profA', 'prof'], ['profB', 'prof'], ['galerie', 'galerie']]) await setDoc(doc(d, 'users/' + id), { role });
    const stu = async (id, e, actif = true) => { await setDoc(doc(d, 'users/' + id), { role: 'eleve' }); await setDoc(doc(d, 'students/' + id), { actif, ...e }); };
    await stu('sTS1', { classe: 'Terminale S1', niveauScolaire: 'Terminale', serie: 'S1' });
    await stu('sTS2', { classe: 'Terminale S2', niveauScolaire: 'Terminale', serie: 'S2' });
    await stu('sP1', { classe: 'Première S1', niveauScolaire: 'Première', serie: 'S1' });
    await stu('sOff', { classe: 'Terminale S1', niveauScolaire: 'Terminale', serie: 'S1' }, false);
    await setDoc(doc(d, 'exercices/pub'), ex({ publishAt: past, cibleKeys: ['gtd:Terminale|S1'] }));
    await setDoc(doc(d, 'exercices/fut'), ex({ publishAt: future, status: 'programme', cibleKeys: ['gtd:Terminale|S1'] }));
    await setDoc(doc(d, 'exercices/draft'), ex({ status: 'brouillon', cibleKeys: ['gtd:Terminale|S1'] }));
    await setDoc(doc(d, 'exercices/all'), ex({ publishAt: past, cibleKeys: ['gtd:Terminale|*'] }));
    const st = ctx.storage();
    for (const id of ['pub', 'fut', 'draft', 'all', 'del']) await uploadBytes(ref(st, `exercices/profA/${id}/enonce.pdf`), bytes(), PDF);
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

describe('Pièces jointes : téléversement', () => {
  it('un professeur téléverse dans SON dossier (PDF, Word, image)', async () => {
    await assertSucceeds(uploadBytes(ref(as('profA'), 'exercices/profA/n1/enonce.pdf'), bytes(), PDF));
    await assertSucceeds(uploadBytes(ref(as('profA'), 'exercices/profA/n1/schema.png'), bytes(), { contentType: 'image/png' }));
    await assertSucceeds(uploadBytes(ref(as('profA'), 'exercices/profA/n1/sujet.docx'), bytes(), { contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
  });
  it('refusé : dossier d’un autre professeur, format, taille, écrasement', async () => {
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profB/n2/enonce.pdf'), bytes(), PDF));
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/n3/virus.exe'), bytes(), { contentType: 'application/x-msdownload' }));
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/n3/s.svg'), bytes(), { contentType: 'image/svg+xml' }));
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/n3/gros.pdf'), new Uint8Array(15 * 1024 * 1024 + 1), PDF));
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/pub/enonce.pdf'), bytes(32), PDF));
  });
  it('AUCUNE remise : un élève ne téléverse nulle part dans exercices/', async () => {
    for (const p of ['exercices/sTS1/n4/copie.pdf', 'exercices/profA/pub/copie.pdf', 'exercices/profA/n4/copie.pdf']) await assertFails(uploadBytes(ref(as('sTS1'), p), bytes(), PDF));
  });
  it('ni visiteur, ni autre rôle d’administration, ni direction (qui ne téléverse pas pour un professeur)', async () => {
    await assertFails(uploadBytes(ref(anon(), 'exercices/profA/n5/a.pdf'), bytes(), PDF));
    await assertFails(uploadBytes(ref(as('galerie'), 'exercices/galerie/n5/a.pdf'), bytes(), PDF));
    await assertFails(uploadBytes(ref(as('su'), 'exercices/profA/n5/a.pdf'), bytes(), PDF));
  });
});

describe('Pièces jointes : lecture protégée', () => {
  it('élève ciblé : fichier d’un exercice publié', () => assertSucceeds(getBytes(ref(as('sTS1'), 'exercices/profA/pub/enonce.pdf'))));
  it('élève d’une autre série, d’un autre niveau, désactivé, visiteur : refusé', async () => {
    for (const u of ['sTS2', 'sP1', 'sOff']) await assertFails(getBytes(ref(as(u), 'exercices/profA/pub/enonce.pdf')));
    await assertFails(getBytes(ref(anon(), 'exercices/profA/pub/enonce.pdf')));
  });
  it('« toutes les séries » du niveau : les deux séries lisent', async () => {
    await assertSucceeds(getBytes(ref(as('sTS1'), 'exercices/profA/all/enonce.pdf')));
    await assertSucceeds(getBytes(ref(as('sTS2'), 'exercices/profA/all/enonce.pdf')));
    await assertFails(getBytes(ref(as('sP1'), 'exercices/profA/all/enonce.pdf')));
  });
  it('programmé (publication future) et brouillon : jamais lisibles par les élèves', async () => {
    await assertFails(getBytes(ref(as('sTS1'), 'exercices/profA/fut/enonce.pdf')));
    await assertFails(getBytes(ref(as('sTS1'), 'exercices/profA/draft/enonce.pdf')));
  });
  it('le professeur propriétaire et la direction lisent ; un autre professeur non', async () => {
    await assertSucceeds(getBytes(ref(as('profA'), 'exercices/profA/draft/enonce.pdf')));
    await assertSucceeds(getBytes(ref(as('su'), 'exercices/profA/fut/enonce.pdf')));
    await assertFails(getBytes(ref(as('profB'), 'exercices/profA/draft/enonce.pdf')));
  });
});

describe('Pièces jointes : suppression, modification', () => {
  it('le propriétaire supprime son fichier ; ni élève ni autre professeur', async () => {
    await assertFails(deleteObject(ref(as('sTS1'), 'exercices/profA/del/enonce.pdf')));
    await assertFails(deleteObject(ref(as('profB'), 'exercices/profA/del/enonce.pdf')));
    await assertSucceeds(deleteObject(ref(as('profA'), 'exercices/profA/del/enonce.pdf')));
  });
  it('un fichier n’est jamais remplacé en place', () => assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/n1/enonce.pdf'), bytes(64), PDF)));
  it('les dossiers existants gardent leurs règles (albums)', async () => {
    await assertFails(uploadBytes(ref(as('profA'), 'albums/a1/p.jpg'), bytes(), { contentType: 'image/jpeg' }));
  });
});

describe('Session révoquée : Cloud Storage refuse IMMÉDIATEMENT un compte désactivé ou un jeton périmé', () => {
  const setSession = (uid, data) => env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'comptes/' + uid), data, { merge: true }));
  it('élève ciblé : lecture possible, puis refusée dès la désactivation (jeton pourtant encore valide)', async () => {
    await assertSucceeds(getBytes(ref(as('sTS1'), 'exercices/profA/pub/enonce.pdf')));
    await setSession('sTS1', { actif: false });
    await assertFails(getBytes(ref(as('sTS1'), 'exercices/profA/pub/enonce.pdf')));
    await setSession('sTS1', { actif: true });
  });
  it('version de session périmée (PIN modifié, compte réactivé, nouvel identifiant) : refusé ; jeton sans version : refusé', async () => {
    await setSession('sTS1', { securityVersion: 4 });
    await assertFails(getBytes(ref(as('sTS1'), 'exercices/profA/pub/enonce.pdf')));                                  // le jeton porte sv = 1
    await assertSucceeds(getBytes(ref(env.authenticatedContext('sTS1', { sv: 4 }).storage(), 'exercices/profA/pub/enonce.pdf')));
    await assertFails(getBytes(ref(env.authenticatedContext('sTS1', {}).storage(), 'exercices/profA/pub/enonce.pdf')));
    await setSession('sTS1', { securityVersion: 1 });
  });
  it('professeur désactivé : plus aucun téléversement', async () => {
    await assertSucceeds(uploadBytes(ref(as('profA'), 'exercices/profA/rev1/enonce.pdf'), bytes(), PDF));
    await setSession('profA', { actif: false });
    await assertFails(uploadBytes(ref(as('profA'), 'exercices/profA/rev2/enonce.pdf'), bytes(), PDF));
    await setSession('profA', { actif: true });
  });
  it('session en attente de changement de PIN (claim pc) : aucun accès aux fichiers', async () => {
    await assertFails(getBytes(ref(env.authenticatedContext('sTS1', { sv: 1, pc: true }).storage(), 'exercices/profA/pub/enonce.pdf')));
  });
});
