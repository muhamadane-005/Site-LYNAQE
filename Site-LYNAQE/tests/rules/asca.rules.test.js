/**
 * Tests des règles Firestore (firestore.rules) — accès AUTORISÉS et REFUSÉS.
 * Exécution : voir tests/rules/README.md (émulateur Firestore, Java 21 requis).
 * Aucun appel au vrai projet Firebase : projet de démonstration « demo-lynaqe ».
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, getDocs } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;

const anon = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).firestore();

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    // Rôles du site existant
    await setDoc(doc(d, 'users/su'),      { role: 'superadmin' });
    await setDoc(doc(d, 'users/galerie'), { role: 'galerie' });
    await setDoc(doc(d, 'users/stu'),     { role: 'eleve' });
    await setDoc(doc(d, 'students/stu'),  { actif: true, nom: 'Démo' });
    // Profils ASCA
    await setDoc(doc(d, 'asca-users/adm'),      { role: 'admin_asca', actif: true,  nom: 'Admin' });
    await setDoc(doc(d, 'asca-users/adm_off'),  { role: 'admin_asca', actif: false, nom: 'Admin désactivé' });
    await setDoc(doc(d, 'asca-users/surv'),     { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-users/elv'),      { role: 'eleve', actif: true, classeNom: 'Démo' });
    // Contenus
    await setDoc(doc(d, 'asca-news/pub'),       { published: true,  title: 'Publiée' });
    await setDoc(doc(d, 'asca-news/draft'),     { published: false, title: 'Brouillon' });
    await setDoc(doc(d, 'asca-media/ok'),       { published: true,  consentVerified: true,  validated: true, url: 'https://x/ok.jpg' });
    await setDoc(doc(d, 'asca-media/novalid'),  { published: true,  consentVerified: true,  validated: false, url: 'https://x/nv.jpg' });
    await setDoc(doc(d, 'asca-media/nocons'),   { published: true,  consentVerified: false, validated: true, url: 'https://x/no.jpg' });
    await setDoc(doc(d, 'asca-media/draft'),    { published: false, consentVerified: true,  validated: true, url: 'https://x/d.jpg' });
    await setDoc(doc(d, 'asca-public-rankings/r1'), { published: true, rows: [] });
    await setDoc(doc(d, 'asca-classes/c1'),     { nom: 'Démo A' });
    await setDoc(doc(d, 'asca-audit/a1'),       { action: 'test' });
    // Existant (témoins de non-régression)
    await setDoc(doc(d, 'config/site'),         { nom: 'LYNAQE' });
    await setDoc(doc(d, 'albums/al1'),          { nom: 'Album' });
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

describe('Visiteur non connecté — espace public', () => {
  it('lit uniquement les contenus publiés (requête filtrée)', async () => {
    for (const col of ['asca-news', 'asca-activities', 'asca-initiatives', 'asca-public-rankings']) {
      await assertSucceeds(getDocs(query(collection(anon(), col), where('published', '==', true))));
    }
  });
  it('ne lit pas un brouillon', () => assertFails(getDoc(doc(anon(), 'asca-news/draft'))));
  it('ne peut pas lister sans filtre « published »', () => assertFails(getDocs(collection(anon(), 'asca-news'))));
  it('lit un média seulement si publié ET consentement vérifié', async () => {
    await assertSucceeds(getDocs(query(collection(anon(), 'asca-media'), where('published', '==', true), where('consentVerified', '==', true), where('validated', '==', true))));
    await assertSucceeds(getDoc(doc(anon(), 'asca-media/ok')));
    await assertFails(getDoc(doc(anon(), 'asca-media/nocons')));   // photo sans consentement : jamais publique
    await assertFails(getDoc(doc(anon(), 'asca-media/novalid')));  // photo non validée par l'administrateur : jamais publique
    await assertFails(getDoc(doc(anon(), 'asca-media/draft')));
    await assertFails(getDocs(query(collection(anon(), 'asca-media'), where('published', '==', true)))); // filtre insuffisant
  });
  it('ne lit ni profils, ni classes, ni audit', async () => {
    await assertFails(getDoc(doc(anon(), 'asca-users/adm')));
    await assertFails(getDocs(collection(anon(), 'asca-users')));
    await assertFails(getDocs(collection(anon(), 'asca-classes')));
    await assertFails(getDocs(collection(anon(), 'asca-audit')));
  });
  it('n’écrit nulle part', async () => {
    await assertFails(setDoc(doc(anon(), 'asca-news/x'), { published: true }));
    await assertFails(setDoc(doc(anon(), 'asca-users/x'), { role: 'admin_asca', actif: true }));
    await assertFails(addDoc(collection(anon(), 'asca-audit'), { action: 'x' }));
  });
  it('une collection ASCA inconnue reste refusée par défaut', () => assertFails(getDocs(collection(anon(), 'asca-inconnue'))));
});

describe('Élève du site SANS profil ASCA', () => {
  it('ne peut pas se donner un profil ni un rôle', async () => {
    await assertFails(setDoc(doc(as('stu'), 'asca-users/stu'), { role: 'admin_asca', actif: true }));
    await assertFails(setDoc(doc(as('stu'), 'asca-users/stu'), { role: 'eleve', actif: true }));
  });
  it('ne lit ni classes ni brouillons ni audit', async () => {
    await assertFails(getDoc(doc(as('stu'), 'asca-classes/c1')));
    await assertFails(getDoc(doc(as('stu'), 'asca-news/draft')));
    await assertFails(getDoc(doc(as('stu'), 'asca-audit/a1')));
  });
  it('lit toujours le contenu public publié', () => assertSucceeds(getDoc(doc(as('stu'), 'asca-news/pub'))));
});

describe('Élève AVEC profil ASCA actif', () => {
  it('lit son propre profil mais pas celui des autres', async () => {
    await assertSucceeds(getDoc(doc(as('elv'), 'asca-users/elv')));
    await assertFails(getDoc(doc(as('elv'), 'asca-users/adm')));
  });
  it('lit les classes et les brouillons (personnel ASCA) mais jamais l’audit', async () => {
    await assertSucceeds(getDoc(doc(as('elv'), 'asca-classes/c1')));
    await assertSucceeds(getDoc(doc(as('elv'), 'asca-news/draft')));
    await assertFails(getDoc(doc(as('elv'), 'asca-audit/a1')));
  });
  it('ne peut rien écrire, ni se promouvoir', async () => {
    await assertFails(updateDoc(doc(as('elv'), 'asca-users/elv'), { role: 'admin_asca' }));
    await assertFails(updateDoc(doc(as('elv'), 'asca-users/elv'), { actif: true, role: 'surveillant' }));
    await assertFails(setDoc(doc(as('elv'), 'asca-news/z'), { published: true }));
    await assertFails(setDoc(doc(as('elv'), 'asca-classes/z'), { nom: 'Z' }));
  });
});

describe('Surveillant (Phase 1 : aucune écriture avant les règles de cycle de la Phase 2)', () => {
  it('lit les classes, pas l’audit, n’écrit pas', async () => {
    await assertSucceeds(getDoc(doc(as('surv'), 'asca-classes/c1')));
    await assertFails(getDoc(doc(as('surv'), 'asca-audit/a1')));
    await assertFails(setDoc(doc(as('surv'), 'asca-news/z'), { published: true }));
    await assertFails(updateDoc(doc(as('surv'), 'asca-users/surv'), { role: 'admin_asca' }));
  });
});

describe('Administrateur ASCA désactivé', () => {
  it('perd tous ses droits', async () => {
    await assertFails(getDoc(doc(as('adm_off'), 'asca-classes/c1')));
    await assertFails(getDoc(doc(as('adm_off'), 'asca-news/draft')));
    await assertFails(getDoc(doc(as('adm_off'), 'asca-audit/a1')));
    await assertFails(setDoc(doc(as('adm_off'), 'asca-news/z'), { published: true }));
    await assertFails(setDoc(doc(as('adm_off'), 'asca-users/zz'), { role: 'admin_asca', actif: true }));
  });
});

describe('Administrateur ASCA actif', () => {
  it('gère les contenus, les classes et les profils', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-news/n-adm'), { published: false, title: 'x' }));
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-classes/c-adm'), { nom: 'Nouvelle' }));
    await assertFails(setDoc(doc(as('adm'), 'asca-users/nouveau'), { role: 'surveillant', actif: true }));    // comptes : Cloud Functions seulement
    await assertFails(updateDoc(doc(as('adm'), 'asca-users/surv'), { actif: false }));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-news/n-adm')));
  });
  it('lit l’audit mais NE PEUT PAS le modifier (réservé au serveur)', async () => {
    await assertSucceeds(getDoc(doc(as('adm'), 'asca-audit/a1')));
    await assertFails(setDoc(doc(as('adm'), 'asca-audit/a2'), { action: 'forgé' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-audit/a1'), { action: 'altéré' }));
    await assertFails(deleteDoc(doc(as('adm'), 'asca-audit/a1')));
  });
});

describe('Super Admin existant (amorçage, sans profil ASCA)', () => {
  it('gère les contenus ASCA mais ne crée pas de profil depuis le navigateur (Cloud Functions seulement)', async () => {
    await assertFails(setDoc(doc(as('su'), 'asca-users/premier'), { role: 'admin_asca', actif: true }));
    await assertSucceeds(setDoc(doc(as('su'), 'asca-news/n-su'), { published: true }));
    await assertSucceeds(getDoc(doc(as('su'), 'asca-audit/a1')));
  });
  it('ne peut pas non plus modifier l’audit', () => assertFails(setDoc(doc(as('su'), 'asca-audit/a3'), { action: 'x' })));
});

describe('Autres rôles d’administration du site (galerie, etc.) : aucun pouvoir sur ASCA', () => {
  it('ne peuvent ni écrire ni lire l’audit', async () => {
    await assertFails(setDoc(doc(as('galerie'), 'asca-news/z'), { published: true }));
    await assertFails(setDoc(doc(as('galerie'), 'asca-users/z'), { role: 'admin_asca', actif: true }));
    await assertFails(getDoc(doc(as('galerie'), 'asca-audit/a1')));
  });
});

describe('Non-régression : règles EXISTANTES inchangées', () => {
  it('config publique lisible, albums réservés', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'config/site')));
    await assertFails(getDoc(doc(anon(), 'albums/al1')));
    await assertSucceeds(getDoc(doc(as('stu'), 'albums/al1')));     // élève actif
    await assertSucceeds(getDoc(doc(as('galerie'), 'albums/al1')));  // admin
  });
  it('le formulaire de contact reste ouvert en création, fermé en lecture', async () => {
    await assertSucceeds(addDoc(collection(anon(), 'contacts'), { nom: 'V', message: 'm' }));
    await assertFails(getDocs(collection(anon(), 'contacts')));
  });
  it('personne n’attribue de rôle depuis le navigateur, pas même le Super Admin (Cloud Functions seulement)', async () => {
    await assertFails(setDoc(doc(as('su'), 'users/nouveau-role'), { role: 'lecon' }));
    await assertFails(setDoc(doc(as('stu'), 'users/stu'), { role: 'superadmin' }));
    await assertFails(setDoc(doc(as('galerie'), 'users/galerie'), { role: 'superadmin' }));
  });
});
