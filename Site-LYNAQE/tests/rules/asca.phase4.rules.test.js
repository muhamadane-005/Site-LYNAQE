/**
 * Règles Firestore — PHASE 4 : galerie (fiches média : téléversement, validation, consentement, publication), albums,
 * archives par année scolaire. Les règles Storage sont testées dans asca.storage.rules.test.js.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const anon = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).firestore();
const ts = serverTimestamp;

// Fiche média valide (lycée, non validée, non publiée) ; l'identifiant sert au chemin Storage
const M = (id, o = {}) => ({
  title: 'Nettoyage', caption: 'Avant / après', cycle: 'lycee', type: 'image', contentType: 'image/jpeg', size: 1000,
  storagePath: `asca-media/lycee/${id}/photo.jpg`, url: 'https://firebasestorage.example/photo.jpg', uploadedBy: 'survL',
  createdAt: ts(), validated: false, consentVerified: false, published: false, ...o
});

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' });
    await setDoc(doc(d, 'asca-users/adm'),   { role: 'admin_asca', actif: true });
    await setDoc(doc(d, 'asca-users/survL'), { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-users/survC'), { role: 'surveillant', actif: true, cycle: 'college' });
    await setDoc(doc(d, 'asca-users/clAdm'), { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvL'),  { role: 'eleve', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvOff'), { role: 'eleve', actif: false, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/dir'),   { role: 'directeur_etudes', actif: true });
    await setDoc(doc(d, 'asca-media/m-new'),   M('m-new'));
    await setDoc(doc(d, 'asca-media/m-new2'),  M('m-new2'));
    await setDoc(doc(d, 'asca-media/m-val'),   M('m-val',   { validated: true, consentVerified: true, validatedBy: 'adm' }));
    await setDoc(doc(d, 'asca-media/m-val2'),  M('m-val2',  { validated: true, consentVerified: true, validatedBy: 'adm' }));
    await setDoc(doc(d, 'asca-media/m-valnc'), M('m-valnc', { validated: true, consentVerified: false, validatedBy: 'adm' }));
    await setDoc(doc(d, 'asca-media/m-pub'),   M('m-pub',   { validated: true, consentVerified: true, published: true, validatedBy: 'adm', publishedBy: 'survL' }));
    await setDoc(doc(d, 'asca-media/m-pub2'),  M('m-pub2',  { validated: true, consentVerified: true, published: true, validatedBy: 'adm', publishedBy: 'survL' }));
    await setDoc(doc(d, 'asca-media/m-col'),   M('m-col',   { cycle: 'college', storagePath: 'asca-media/college/m-col/photo.jpg', uploadedBy: 'survC' }));
    await setDoc(doc(d, 'asca-albums/al-l'), { title: 'Semaine propre', cycle: 'lycee', createdBy: 'survL' });
    await setDoc(doc(d, 'asca-albums/al-c'), { title: 'Collège', cycle: 'college', createdBy: 'survC' });
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

describe('Médias : téléversement (la fiche naît non validée, non publiée)', () => {
  it('le surveillant crée la fiche d’un média de SON cycle', () => assertSucceeds(setDoc(doc(as('survL'), 'asca-media/n1'), M('n1'))));
  it('l’administration aussi (y compris pour « tous les cycles »)', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-media/n2'), M('n2', { uploadedBy: 'adm' })));
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-media/n3'), M('n3', { uploadedBy: 'adm', cycle: 'all', storagePath: 'asca-media/all/n3/p.jpg' })));
  });
  it('refusé : autre cycle, ni validé ni publié d’emblée, chemin incohérent, URL non https, type ou taille invalides', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x1'), M('x1', { cycle: 'college', storagePath: 'asca-media/college/x1/p.jpg' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x2'), M('x2', { validated: true })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x3'), M('x3', { published: true })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x4'), M('x4', { consentVerified: true })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x5'), M('x5', { storagePath: 'asca-media/lycee/autre/p.jpg' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x6'), M('x6', { storagePath: 'albums/x6/p.jpg' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x7'), M('x7', { url: 'http://exemple/p.jpg' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x8'), M('x8', { url: 'javascript:alert(1)' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x9'), M('x9', { type: 'pdf' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x10'), M('x10', { size: 26214401 })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x11'), M('x11', { uploadedBy: 'adm' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-media/x12'), M('x12', { intrus: 1 })));
  });
  it('ni élève, ni administrateur de classe, ni Direction, ni compte désactivé, ni visiteur', async () => {
    for (const u of ['elvL', 'clAdm', 'dir', 'elvOff']) await assertFails(setDoc(doc(as(u), 'asca-media/x13'), M('x13', { uploadedBy: u })));
    await assertFails(setDoc(doc(anon(), 'asca-media/x14'), M('x14')));
  });
});

describe('Médias : légende, validation, consentement, publication', () => {
  it('le surveillant corrige la légende tant que ce n’est ni validé ni publié', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-media/m-new'), { caption: 'Nouvelle légende', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-val'), { caption: 'Trop tard', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('survC'), 'asca-media/m-new'), { caption: 'Autre cycle', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new'), { cycle: 'college' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new'), { url: 'https://autre/p.jpg' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new'), { storagePath: 'asca-media/lycee/autre/p.jpg' }));
  });
  it('le surveillant ne valide pas et ne vérifie pas le consentement', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new'), { validated: true, consentVerified: true, validatedBy: 'survL', validatedAt: ts() }));
  });
  it('l’administrateur valide et vérifie le consentement (en s’identifiant)', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-media/m-new'), { validated: true, consentVerified: true, validatedBy: 'autre', validatedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-media/m-new'), { validated: true, consentVerified: true, validatedBy: 'adm', validatedAt: ts(), updatedAt: ts() }));
  });
  it('l’administrateur ne publie PAS (seul le surveillant publie)', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-media/m-val'), { published: true, validatedBy: 'adm', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-media/m-val'), { published: true, publishedBy: 'adm', updatedAt: ts() }));
  });
  it('le surveillant du cycle publie un média validé avec consentement vérifié', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-media/m-val'), { published: true, publishedBy: 'survL', publishedAt: ts(), updatedAt: ts() }));
  });
  it('jamais sans validation, jamais sans consentement, jamais hors de son cycle, jamais au nom d’un autre', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new2'), { published: true, publishedBy: 'survL', publishedAt: ts() }));         // non validé
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-valnc'), { published: true, publishedBy: 'survL', publishedAt: ts() }));        // consentement non vérifié
    await assertFails(updateDoc(doc(as('survC'), 'asca-media/m-val2'), { published: true, publishedBy: 'survC', publishedAt: ts() }));         // autre cycle
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-val2'), { published: true, publishedBy: 'adm', publishedAt: ts() }));           // au nom d'un autre
    await assertFails(updateDoc(doc(as('survL'), 'asca-media/m-new2'), { validated: true, consentVerified: true, published: true, publishedBy: 'survL', validatedBy: 'survL' })); // tout d'un coup
  });
  it('élève, administrateur de classe, Direction : aucune modification', async () => {
    for (const u of ['elvL', 'clAdm', 'dir']) {
      await assertFails(updateDoc(doc(as(u), 'asca-media/m-val2'), { published: true, publishedBy: u }));
      await assertFails(updateDoc(doc(as(u), 'asca-media/m-new2'), { caption: 'x' }));
    }
  });
  it('retirer la validation d’un média publié impose de le dépublier en même temps', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-media/m-pub'), { validated: false, validatedBy: 'adm', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-media/m-pub'), { consentVerified: false, validatedBy: 'adm', updatedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-media/m-pub'), { validated: false, published: false, validatedBy: 'adm', updatedAt: ts() }));
  });
  it('le surveillant peut dépublier un média de son cycle', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-media/m-pub2'), { published: false, publishedBy: 'survL', updatedAt: ts() }));
  });
});

describe('Médias : lecture', () => {
  it('public : seulement validé + consentement + publié', async () => {
    await assertSucceeds(getDocs(query(collection(anon(), 'asca-media'), where('published', '==', true), where('consentVerified', '==', true), where('validated', '==', true))));
    await assertFails(getDocs(query(collection(anon(), 'asca-media'), where('published', '==', true))));
    await assertFails(getDoc(doc(anon(), 'asca-media/m-valnc')));
    await assertFails(getDoc(doc(anon(), 'asca-media/m-new2')));
  });
  it('membres connectés : les médias validés, jamais les autres', async () => {
    for (const u of ['elvL', 'clAdm', 'dir']) {
      await assertSucceeds(getDoc(doc(as(u), 'asca-media/m-val2')));
      await assertSucceeds(getDoc(doc(as(u), 'asca-media/m-valnc')));
      await assertFails(getDoc(doc(as(u), 'asca-media/m-new2')));
    }
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-media'), where('validated', '==', true))));
    await assertFails(getDocs(collection(as('elvL'), 'asca-media')));
    await assertFails(getDoc(doc(as('elvOff'), 'asca-media/m-val2')));
  });
  it('surveillant : tous les médias de son cycle (même non validés), pas ceux d’un autre cycle', async () => {
    await assertSucceeds(getDoc(doc(as('survL'), 'asca-media/m-new2')));
    await assertFails(getDoc(doc(as('survC'), 'asca-media/m-new2')));
    await assertSucceeds(getDoc(doc(as('survC'), 'asca-media/m-col')));
    await assertSucceeds(getDocs(query(collection(as('survL'), 'asca-media'), where('cycle', '==', 'lycee'))));
    await assertFails(getDocs(query(collection(as('survL'), 'asca-media'), where('cycle', '==', 'college'))));
  });
  it('administrateur : tout', async () => {
    await assertSucceeds(getDoc(doc(as('adm'), 'asca-media/m-new2')));
    await assertSucceeds(getDocs(collection(as('adm'), 'asca-media')));
  });
});

describe('Médias : suppression', () => {
  it('le surveillant supprime un média non publié de son cycle ; jamais un média publié ni d’un autre cycle', async () => {
    await assertSucceeds(deleteDoc(doc(as('survL'), 'asca-media/n1')));
    await assertFails(deleteDoc(doc(as('survC'), 'asca-media/m-new2')));
  });
  it('un média publié ne se supprime que par l’administrateur', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'asca-media/m-live'), M('m-live', { validated: true, consentVerified: true, published: true, validatedBy: 'adm', publishedBy: 'survL' })); });
    await assertFails(deleteDoc(doc(as('survL'), 'asca-media/m-live')));
    await assertFails(deleteDoc(doc(as('survC'), 'asca-media/m-new2')));
    await assertFails(deleteDoc(doc(as('elvL'), 'asca-media/m-new2')));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-media/m-live')));
  });
});

describe('Albums', () => {
  it('le surveillant crée et gère les albums de son cycle', async () => {
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-albums/n1'), { title: 'Nouvel album', cycle: 'lycee', createdBy: 'survL' }));
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-albums/al-l'), { title: 'Semaine propre (2)' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-albums/al-l'), { cycle: 'college' }));
    await assertFails(setDoc(doc(as('survL'), 'asca-albums/x1'), { title: 'Autre cycle', cycle: 'college', createdBy: 'survL' }));
    await assertFails(setDoc(doc(as('survL'), 'asca-albums/x2'), { title: '', cycle: 'lycee', createdBy: 'survL' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-albums/al-c'), { title: 'Piraté' }));
    await assertSucceeds(deleteDoc(doc(as('survL'), 'asca-albums/n1')));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-albums/al-c')));
  });
  it('administration : tout ; élève et Direction : lecture seule ; visiteur : rien', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-albums/n2'), { title: 'Tous cycles', cycle: 'all', createdBy: 'adm' }));
    for (const u of ['elvL', 'clAdm', 'dir']) {
      await assertSucceeds(getDoc(doc(as(u), 'asca-albums/al-l')));
      await assertFails(setDoc(doc(as(u), 'asca-albums/x3'), { title: 'x', cycle: 'lycee', createdBy: u }));
    }
    await assertFails(getDoc(doc(anon(), 'asca-albums/al-l')));
    await assertFails(getDoc(doc(as('elvOff'), 'asca-albums/al-l')));
  });
});

describe('Archives par année scolaire : instantané, jamais modifié', () => {
  const ARC = (o = {}) => ({ year: '2025-2026', closedBy: 'adm', closedAt: ts(), summary: { evaluations: 120 }, weeks: [], ...o });
  it('l’administrateur archive une année', () => assertSucceeds(setDoc(doc(as('adm'), 'asca-archives/2025-2026'), ARC())));
  it('refusé : identifiant mal formé, année incohérente, auteur ou heure usurpés', async () => {
    await assertFails(setDoc(doc(as('adm'), 'asca-archives/annee-2026'), ARC({ year: 'annee-2026' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-archives/2024-2025'), ARC({ year: '2025-2026' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-archives/2023-2024'), ARC({ year: '2023-2024', closedBy: 'autre' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-archives/2022-2023'), ARC({ year: '2022-2023', closedAt: new Date('2020-01-01') })));
  });
  it('ni surveillant, ni élève, ni Direction ne créent une archive', async () => {
    for (const u of ['survL', 'elvL', 'dir', 'clAdm']) await assertFails(setDoc(doc(as(u), 'asca-archives/2021-2022'), ARC({ year: '2021-2022', closedBy: u })));
  });
  it('jamais modifiée ni supprimée, même par l’administrateur', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-archives/2025-2026'), { summary: { evaluations: 1 } }));
    await assertFails(deleteDoc(doc(as('adm'), 'asca-archives/2025-2026')));
    await assertFails(setDoc(doc(as('adm'), 'asca-archives/2025-2026'), ARC()));
  });
  it('lecture : administration, surveillant, Direction ; pas l’élève, ni l’administrateur de classe, ni le public', async () => {
    for (const u of ['adm', 'survL', 'dir']) await assertSucceeds(getDoc(doc(as(u), 'asca-archives/2025-2026')));
    for (const u of ['elvL', 'clAdm']) await assertFails(getDoc(doc(as(u), 'asca-archives/2025-2026')));
    await assertFails(getDoc(doc(anon(), 'asca-archives/2025-2026')));
  });
});
