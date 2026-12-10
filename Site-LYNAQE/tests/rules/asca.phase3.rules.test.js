/**
 * Règles Firestore — PHASE 3 : rapports hebdomadaires, initiatives, annonces, messages (réponse restreinte), préférences.
 * Exécution : voir tests/rules/README.md. Projet de démonstration « demo-lynaqe » (émulateur uniquement).
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, addDoc, serverTimestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const anon = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).firestore();
const ts = serverTimestamp;

const WEEK = '2026-W48';
const CONTENT = (o = {}) => ({ resume: 'Semaine active.', activites: 'Nettoyage du hall.', ...o });
const REPORT = (o = {}) => ({ weekId: WEEK, cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', status: 'brouillon', content: CONTENT(), authorUid: 'clAdm', createdAt: ts(), updatedAt: ts(), ...o });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' });
    await setDoc(doc(d, 'asca-users/adm'),    { role: 'admin_asca', actif: true });
    await setDoc(doc(d, 'asca-users/survL'),  { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-users/survC'),  { role: 'surveillant', actif: true, cycle: 'college' });
    await setDoc(doc(d, 'asca-users/clAdm'),  { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/clAdm2'), { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c-lyc2' });
    await setDoc(doc(d, 'asca-users/clAdmC'), { role: 'admin_classe', actif: true, cycle: 'college', classeId: 'c-col' });
    await setDoc(doc(d, 'asca-users/elvL'),   { role: 'eleve', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvC'),   { role: 'eleve', actif: true, cycle: 'college', classeId: 'c-col' });
    await setDoc(doc(d, 'asca-users/elvOff'), { role: 'eleve', actif: false, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/dir'),    { role: 'directeur_etudes', actif: true });
    await setDoc(doc(d, 'asca-classes/c-lyc'),  { nom: 'SIM 2nde A', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-classes/c-lyc2'), { nom: 'SIM 2nde B', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-classes/c-col'),  { nom: 'SIM 6e A', cycle: 'college' });
    // Désignations de la semaine : 2nde A (lycée) et 6e A (collège). 2nde B n'est PAS ambassadrice.
    await setDoc(doc(d, `asca-ambassadors/${WEEK}_lycee`),   { weekId: WEEK, cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', published: true, designatedBy: 'adm' });
    await setDoc(doc(d, `asca-ambassadors/${WEEK}_college`), { weekId: WEEK, cycle: 'college', classeId: 'c-col', classeNom: 'SIM 6e A', published: true, designatedBy: 'adm' });
    // Initiatives
    const H = (s) => [{ status: s, at: 1, by: 'adm' }];
    await setDoc(doc(d, 'asca-initiatives/i-l'),    { title: 'Jardin', cycle: 'lycee', status: 'proposee', history: H('proposee'), published: false, createdBy: 'adm' });
    await setDoc(doc(d, 'asca-initiatives/i-l2'),   { title: 'Recyclage', cycle: 'lycee', status: 'etude', history: H('etude'), published: false, createdBy: 'adm' });
    await setDoc(doc(d, 'asca-initiatives/i-c'),    { title: 'Fresque', cycle: 'college', status: 'proposee', history: H('proposee'), published: false, createdBy: 'adm' });
    await setDoc(doc(d, 'asca-initiatives/i-all'),  { title: 'Collecte', cycle: 'all', status: 'proposee', history: H('proposee'), published: false, createdBy: 'adm' });
    await setDoc(doc(d, 'asca-initiatives/i-done'), { title: 'Terminée', cycle: 'lycee', status: 'realisee', history: H('realisee'), published: true, createdBy: 'adm' });
    // Annonces
    const A = (o) => ({ title: 'Titre', body: 'Texte', status: 'publiee', authorUid: 'adm', ...o });
    await setDoc(doc(d, 'asca-announcements/a-all'),    A({ audience: 'all:', audKind: 'all', audId: '', cycle: 'all' }));
    await setDoc(doc(d, 'asca-announcements/a-lyc'),    A({ audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'lycee' }));
    await setDoc(doc(d, 'asca-announcements/a-col'),    A({ audience: 'cycle:college', audKind: 'cycle', audId: 'college', cycle: 'college' }));
    await setDoc(doc(d, 'asca-announcements/a-classe'), A({ audience: 'classe:c-lyc', audKind: 'classe', audId: 'c-lyc', cycle: 'lycee' }));
    await setDoc(doc(d, 'asca-announcements/a-draft'),  A({ audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'lycee', status: 'brouillon' }));
    await setDoc(doc(d, 'asca-announcements/a-edit'),   A({ audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'lycee', authorUid: 'survL' }));
    // Messages
    const M = (o) => ({ subject: 'Objet', body: 'Texte', senderUid: 'adm', createdAt: new Date(), ...o });
    await setDoc(doc(d, 'asca-messages/m-user'),   M({ audience: 'user:elvL', audKind: 'user', audId: 'elvL', cycle: 'lycee', senderUid: 'survL' }));
    await setDoc(doc(d, 'asca-messages/m-classe'), M({ audience: 'classe:c-lyc', audKind: 'classe', audId: 'c-lyc', cycle: 'lycee' }));
    await setDoc(doc(d, 'asca-messages/m-cycle'),  M({ audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'lycee' }));
    await setDoc(doc(d, 'asca-messages/m-col'),    M({ audience: 'classe:c-col', audKind: 'classe', audId: 'c-col', cycle: 'college' }));
    await setDoc(doc(d, 'asca-messages/m-classe/replies/r-seed'), { authorUid: 'clAdm', body: 'Bien reçu.', createdAt: new Date() });
    await setDoc(doc(d, 'asca-messages/m-cycle/replies/r-seed2'), { authorUid: 'clAdm', body: 'Merci.', createdAt: new Date() });
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

/* ═════════════════════ RAPPORTS ═════════════════════ */
describe('Rapports : seule la classe désignée ambassadrice rédige', () => {
  const ID = `${WEEK}_lycee`;
  it('une classe non désignée ne peut pas rédiger (même avec son propre classeId)', () =>
    assertFails(setDoc(doc(as('clAdm2'), `asca-reports/${ID}`), REPORT({ classeId: 'c-lyc2', authorUid: 'clAdm2' }))));
  it('ni se faire passer pour la classe désignée', () => assertFails(setDoc(doc(as('clAdm2'), `asca-reports/${ID}`), REPORT({ authorUid: 'clAdm2' }))));
  it('l’administrateur de la classe ambassadrice crée un brouillon', () => assertSucceeds(setDoc(doc(as('clAdm'), `asca-reports/${ID}`), REPORT())));
  it('le rapport d’un cycle exige la désignation de CE cycle', () =>
    assertFails(setDoc(doc(as('clAdm'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college' }))));
  it('administrateur, surveillant, élève, Direction : pas de création', async () => {
    for (const u of ['adm', 'survL', 'elvL', 'dir']) await assertFails(setDoc(doc(as(u), `asca-reports/${WEEK}_lycee`), REPORT({ authorUid: u })));
  });
  it('création : statut « brouillon » obligatoire, identifiant conforme, contenu borné', async () => {
    await assertFails(setDoc(doc(as('clAdmC'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC', status: 'soumis' })));
    await assertFails(setDoc(doc(as('clAdmC'), 'asca-reports/mauvais-id'), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC' })));
    await assertFails(setDoc(doc(as('clAdmC'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC', content: { intrus: 'x' } })));
    await assertFails(setDoc(doc(as('clAdmC'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC', content: { resume: 'x'.repeat(4001) } })));
    await assertFails(setDoc(doc(as('clAdmC'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC', authorUid2: 'x' })));
    await assertSucceeds(setDoc(doc(as('clAdmC'), `asca-reports/${WEEK}_college`), REPORT({ cycle: 'college', classeId: 'c-col', authorUid: 'clAdmC' })));
  });
});

describe('Rapports : cycle de vie brouillon → soumis → à corriger → validé → archivé', () => {
  const ID = `${WEEK}_lycee`;
  it('l’auteur modifie son brouillon', () => assertSucceeds(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { content: CONTENT({ resultats: 'Hall propre.' }), updatedAt: ts() })));
  it('l’auteur ne change ni l’identité du rapport ni son auteur', async () => {
    await assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { weekId: '2026-W49' }));
    await assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { classeId: 'c-lyc2' }));
    await assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { authorUid: 'clAdm2' }));
  });
  it('soumission refusée sans résumé ni activités', () => assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { content: { resume: 'ok' }, status: 'soumis', submittedAt: ts() })));
  it('l’auteur ne s’auto-valide pas', () => assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { status: 'valide', validatedBy: 'clAdm', reviewedBy: 'clAdm' })));
  it('l’auteur soumet', () => assertSucceeds(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { status: 'soumis', submittedAt: ts(), updatedAt: ts() })));
  it('soumis : plus modifiable par l’auteur', () => assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { content: CONTENT({ resume: 'changé' }) })));
  it('seul le surveillant DU CYCLE valide : ni l’administrateur, ni un autre cycle, ni élève, ni Direction', async () => {
    for (const u of ['adm', 'survC', 'elvL', 'dir', 'clAdm2'])
      await assertFails(updateDoc(doc(as(u), `asca-reports/${ID}`), { status: 'valide', validatedBy: u, reviewedBy: u, reviewedAt: ts(), validatedAt: ts() }));
  });
  it('une correction exige un commentaire', () => assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'a_corriger', reviewedBy: 'survL', reviewedAt: ts() })));
  it('l’administrateur ne peut pas non plus demander de correction', () =>
    assertFails(updateDoc(doc(as('adm'), `asca-reports/${ID}`), { status: 'a_corriger', reviewComment: 'x', reviewedBy: 'adm', reviewedAt: ts() })));
  it('le surveillant du cycle demande une correction commentée', () =>
    assertSucceeds(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'a_corriger', reviewComment: 'Précisez les résultats.', reviewedBy: 'survL', reviewedAt: ts() })));
  it('le relecteur ne réécrit pas le contenu', () => assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { content: CONTENT({ resume: 'falsifié' }) })));
  it('l’auteur corrige puis soumet à nouveau', async () => {
    await assertSucceeds(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { content: CONTENT({ resultats: 'Détails ajoutés.' }), updatedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { status: 'soumis', submittedAt: ts() }));
  });
  it('validation : le relecteur doit s’identifier comme validateur', async () => {
    await assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'valide', reviewedBy: 'survL', reviewedAt: ts() }));
    await assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'valide', validatedBy: 'adm', reviewedBy: 'survL', reviewedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'valide', validatedBy: 'survL', validatedAt: ts(), reviewedBy: 'survL', reviewedAt: ts() }));
  });
  it('validé : verrouillé pour l’auteur et pour le surveillant', async () => {
    await assertFails(updateDoc(doc(as('clAdm'), `asca-reports/${ID}`), { content: CONTENT({ resume: 'trop tard' }) }));
    await assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'a_corriger', reviewComment: 'x', reviewedBy: 'survL' }));
    await assertFails(updateDoc(doc(as('survL'), `asca-reports/${ID}`), { status: 'archive', archivedBy: 'survL', archivedAt: ts() }));
  });
  it('l’administrateur archive un rapport validé', async () => {
    await assertFails(updateDoc(doc(as('adm'), `asca-reports/${ID}`), { status: 'archive', archivedBy: 'autre', archivedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('adm'), `asca-reports/${ID}`), { status: 'archive', archivedBy: 'adm', archivedAt: ts() }));
  });
  it('un rapport n’est jamais supprimé', async () => {
    await assertFails(deleteDoc(doc(as('adm'), `asca-reports/${ID}`)));
    await assertFails(deleteDoc(doc(as('clAdm'), `asca-reports/${ID}`)));
  });
});

describe('Rapports : lecture', () => {
  const ID = `${WEEK}_lycee`, DRAFT = `${WEEK}_college`;   // ID : archivé (donc validé) ; DRAFT : brouillon de la classe de collège
  it('un rapport validé ou archivé est lu par TOUS les membres de l’école connectés', async () => {
    for (const u of ['clAdm', 'adm', 'survL', 'dir', 'clAdm2', 'survC', 'elvL', 'elvC', 'clAdmC']) await assertSucceeds(getDoc(doc(as(u), `asca-reports/${ID}`)));
  });
  it('mais jamais par le public, ni par un compte désactivé', async () => {
    await assertFails(getDoc(doc(anon(), `asca-reports/${ID}`)));
    await assertFails(getDoc(doc(as('elvOff'), `asca-reports/${ID}`)));
  });
  it('un brouillon n’est lu que par son auteur, le surveillant du cycle, l’administration et la Direction', async () => {
    for (const u of ['clAdmC', 'survC', 'adm', 'dir']) await assertSucceeds(getDoc(doc(as(u), `asca-reports/${DRAFT}`)));
    for (const u of ['elvC', 'elvL', 'survL', 'clAdm', 'clAdm2']) await assertFails(getDoc(doc(as(u), `asca-reports/${DRAFT}`)));
    await assertFails(getDoc(doc(anon(), `asca-reports/${DRAFT}`)));
  });
  it('requêtes de l’élève : seulement les rapports validés ou archivés', async () => {
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-reports'), where('status', '==', 'archive'))));
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-reports'), where('status', '==', 'valide'))));
    await assertFails(getDocs(query(collection(as('elvL'), 'asca-reports'), where('status', '==', 'brouillon'))));
    await assertFails(getDocs(collection(as('elvL'), 'asca-reports')));
  });
  it('le surveillant liste les rapports de son cycle (requête filtrée seulement)', async () => {
    await assertSucceeds(getDocs(query(collection(as('survL'), 'asca-reports'), where('cycle', '==', 'lycee'))));
    await assertFails(getDocs(query(collection(as('survL'), 'asca-reports'), where('cycle', '==', 'college'))));
    await assertFails(getDocs(collection(as('survL'), 'asca-reports')));
  });
});

/* ═════════════════════ INITIATIVES ═════════════════════ */
describe('Initiatives : le surveillant fait avancer le statut dans son cycle', () => {
  const PROP = (o = {}) => ({ title: 'Collecte de livres', objective: 'Une bibliothèque de classe.', cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', members: ['Awa Diop', 'Moussa Ba'], status: 'proposee', history: [{ status: 'proposee', at: 1, by: 'elvL' }], published: false, createdBy: 'elvL', authorName: 'SIM Élève', createdAt: ts(), ...o });
  const adv = (id, to, by = 'survL') => ({ status: to, history: [{ status: 'proposee', at: 1, by: 'adm' }, { status: to, at: 2, by }], updatedAt: ts(), updatedBy: by });
  it('l’administration crée une initiative (statut valide seulement)', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-initiatives/n1'), { title: 'x', cycle: 'lycee', status: 'proposee', history: [], published: false }));
    await assertFails(setDoc(doc(as('adm'), 'asca-initiatives/n2'), { title: 'x', cycle: 'lycee', status: 'inventé', history: [], published: false }));
  });
  it('Direction et surveillant : pas de création', async () => {
    for (const u of ['dir', 'survL']) await assertFails(setDoc(doc(as(u), 'asca-initiatives/n3'), PROP({ createdBy: u })));
  });
  it('avance le statut d’une initiative de son cycle, avec une ligne d’historique', () =>
    assertSucceeds(updateDoc(doc(as('survL'), 'asca-initiatives/i-l'), adv('i-l', 'etude'))));
  it('refuse : statut sans historique, historique réécrit, mauvais dernier statut', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-l2'), { status: 'acceptee', updatedAt: ts(), updatedBy: 'survL' }));
    // historique réécrit : la ligne d'origine est remplacée au lieu d'être conservée
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-l2'), { status: 'acceptee', history: [{ status: 'proposee', at: 9, by: 'x' }, { status: 'acceptee', at: 2, by: 'survL' }], updatedAt: ts(), updatedBy: 'survL' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-l2'), { status: 'acceptee', history: [{ status: 'etude', at: 1, by: 'adm' }, { status: 'cours', at: 2, by: 'survL' }], updatedAt: ts(), updatedBy: 'survL' }));
  });
  it('ne touche ni au titre, ni à la publication, ni aux autres cycles', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-l2'), { title: 'Piraté' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-l2'), { published: true }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-c'), adv('i-c', 'etude')));
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-all'), adv('i-all', 'etude')));
  });
  it('un statut final (réalisée) ne se rouvre pas par le surveillant, mais par l’administration', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-initiatives/i-done'), { status: 'cours', history: [{ status: 'realisee', at: 1, by: 'adm' }, { status: 'cours', at: 2, by: 'survL' }], updatedAt: ts(), updatedBy: 'survL' }));
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-initiatives/i-done'), { status: 'cours' }));
  });
  it('le surveillant ne supprime pas ; élève et Direction ne modifient pas', async () => {
    await assertFails(deleteDoc(doc(as('survL'), 'asca-initiatives/i-l')));
    await assertFails(updateDoc(doc(as('elvL'), 'asca-initiatives/i-l'), adv('i-l', 'acceptee', 'elvL')));   // pas l'auteur de cette initiative
    await assertFails(updateDoc(doc(as('dir'), 'asca-initiatives/i-l'), adv('i-l', 'acceptee', 'dir')));
  });
  it('un élève propose une initiative, seul ou en groupe', async () => {
    await assertSucceeds(setDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), PROP()));
    await assertSucceeds(setDoc(doc(as('elvL'), 'asca-initiatives/p-seul'), PROP({ members: [] })));
    await assertSucceeds(setDoc(doc(as('clAdm'), 'asca-initiatives/p-adm'), PROP({ createdBy: 'clAdm' })));
  });
  it('la proposition est toujours « proposée », non publiée, à son nom, dans son cycle et sa classe', async () => {
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q1'), PROP({ status: 'acceptee', history: [{ status: 'acceptee', at: 1, by: 'elvL' }] })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q2'), PROP({ published: true })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q3'), PROP({ createdBy: 'elvC' })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q4'), PROP({ cycle: 'college' })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q5'), PROP({ classeId: 'c-lyc2' })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q6'), PROP({ title: '' })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q7'), PROP({ intrus: 1 })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/q8'), PROP({ history: [] })));
  });
  it('au plus 10 co-auteurs, de 80 caractères au plus', async () => {
    await assertSucceeds(setDoc(doc(as('elvL'), 'asca-initiatives/m10'), PROP({ members: Array.from({ length: 10 }, (_, i) => 'Élève ' + i) })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/m11'), PROP({ members: Array.from({ length: 11 }, (_, i) => 'Élève ' + i) })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/mlong'), PROP({ members: ['x'.repeat(81)] })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-initiatives/mtype'), PROP({ members: [42] })));
  });
  it('l’auteur modifie sa proposition tant qu’elle est « proposée » (jamais le statut ni la publication)', async () => {
    await assertSucceeds(updateDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), { title: 'Collecte de livres (v2)', members: ['Awa Diop'], updatedAt: ts(), updatedBy: 'elvL' }));
    await assertFails(updateDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), { status: 'acceptee', updatedAt: ts(), updatedBy: 'elvL' }));
    await assertFails(updateDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), { published: true, updatedAt: ts(), updatedBy: 'elvL' }));
    await assertFails(updateDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), { cycle: 'college', updatedAt: ts(), updatedBy: 'elvL' }));
  });
  it('un autre élève ne modifie ni ne retire la proposition d’autrui', async () => {
    await assertFails(updateDoc(doc(as('elvC'), 'asca-initiatives/p-groupe'), { title: 'Piraté', updatedAt: ts(), updatedBy: 'elvC' }));
    await assertFails(updateDoc(doc(as('clAdm'), 'asca-initiatives/p-groupe'), { title: 'Piraté', updatedAt: ts(), updatedBy: 'clAdm' }));
    await assertFails(deleteDoc(doc(as('elvC'), 'asca-initiatives/p-groupe')));
  });
  it('le surveillant du cycle fait avancer la proposition ; l’auteur ne la modifie alors plus', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-initiatives/p-groupe'), { status: 'etude', history: [{ status: 'proposee', at: 1, by: 'elvL' }, { status: 'etude', at: 2, by: 'survL' }], updatedAt: ts(), updatedBy: 'survL' }));
    await assertFails(updateDoc(doc(as('elvL'), 'asca-initiatives/p-groupe'), { title: 'Trop tard', updatedAt: ts(), updatedBy: 'elvL' }));
    await assertFails(deleteDoc(doc(as('elvL'), 'asca-initiatives/p-groupe')));
  });
  it('l’auteur retire sa proposition tant qu’elle est « proposée »', async () => {
    await assertSucceeds(deleteDoc(doc(as('elvL'), 'asca-initiatives/p-seul')));
  });
  it('lecture publique : seulement les initiatives publiées', async () => {
    await assertSucceeds(getDocs(query(collection(anon(), 'asca-initiatives'), where('published', '==', true))));
    await assertFails(getDoc(doc(anon(), 'asca-initiatives/i-c')));
  });
});

/* ═════════════════════ ANNONCES ═════════════════════ */
describe('Annonces : cibles et publication', () => {
  const ANN = (o) => ({ title: 'Annonce', body: 'Texte', status: 'publiee', authorUid: 'survL', ...o });
  const L = { audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'lycee' };
  it('l’administration publie à tous', () => assertSucceeds(setDoc(doc(as('adm'), 'asca-announcements/n-all'), ANN({ authorUid: 'adm', audience: 'all:', audKind: 'all', audId: '', cycle: 'all' }))));
  it('le surveillant publie pour son cycle ou une classe de son cycle', async () => {
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-announcements/n-l'), ANN(L)));
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-announcements/n-lc'), ANN({ audience: 'classe:c-lyc', audKind: 'classe', audId: 'c-lyc', cycle: 'lycee' })));
  });
  it('le surveillant ne cible ni tous, ni un autre cycle, ni une classe d’un autre cycle', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-announcements/x1'), ANN({ audience: 'all:', audKind: 'all', audId: '', cycle: 'all' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-announcements/x2'), ANN({ audience: 'cycle:college', audKind: 'cycle', audId: 'college', cycle: 'college' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-announcements/x3'), ANN({ audience: 'classe:c-col', audKind: 'classe', audId: 'c-col', cycle: 'lycee' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-announcements/x4'), ANN({ audience: 'classe:c-col', audKind: 'classe', audId: 'c-col', cycle: 'college' })));
  });
  it('cible incohérente, individuelle, ou champs invalides : refusé', async () => {
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x5'), ANN({ authorUid: 'adm', audience: 'cycle:lycee', audKind: 'cycle', audId: 'lycee', cycle: 'college' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x6'), ANN({ authorUid: 'adm', audience: 'user:elvL', audKind: 'user', audId: 'elvL', cycle: 'lycee' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x7'), ANN({ authorUid: 'adm', ...L, title: '' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x8'), ANN({ authorUid: 'adm', ...L, status: 'archivee' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x9'), ANN({ authorUid: 'survL', ...L })));
    await assertFails(setDoc(doc(as('adm'), 'asca-announcements/x10'), ANN({ authorUid: 'adm', ...L, intrus: 1 })));
  });
  it('élève, administrateur de classe, Direction : pas de publication', async () => {
    for (const u of ['elvL', 'clAdm', 'dir']) await assertFails(setDoc(doc(as(u), 'asca-announcements/x11'), ANN({ authorUid: u, ...L })));
  });
  it('lecture : les destinataires lisent les annonces publiées qui les concernent', async () => {
    for (const id of ['a-all', 'a-lyc', 'a-classe']) await assertSucceeds(getDoc(doc(as('elvL'), `asca-announcements/${id}`)));
    await assertSucceeds(getDoc(doc(as('clAdm'), 'asca-announcements/a-lyc')));
  });
  it('lecture : ni autre cycle, ni autre classe, ni brouillon, ni compte désactivé, ni visiteur', async () => {
    await assertFails(getDoc(doc(as('elvL'), 'asca-announcements/a-col')));
    await assertFails(getDoc(doc(as('elvC'), 'asca-announcements/a-lyc')));
    await assertFails(getDoc(doc(as('elvC'), 'asca-announcements/a-classe')));
    await assertFails(getDoc(doc(as('elvL'), 'asca-announcements/a-draft')));
    await assertFails(getDoc(doc(as('elvOff'), 'asca-announcements/a-all')));
    await assertFails(getDoc(doc(anon(), 'asca-announcements/a-all')));
  });
  it('requêtes : par audience + statut publié ; jamais sans le filtre « publiée »', async () => {
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-announcements'), where('audience', '==', 'all:'), where('status', '==', 'publiee'))));
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-announcements'), where('audience', '==', 'cycle:lycee'), where('status', '==', 'publiee'))));
    await assertFails(getDocs(query(collection(as('elvL'), 'asca-announcements'), where('audience', '==', 'cycle:college'), where('status', '==', 'publiee'))));
    await assertFails(getDocs(query(collection(as('elvL'), 'asca-announcements'), where('audience', '==', 'cycle:lycee'))));
  });
  it('le surveillant voit les brouillons de son cycle (requête par cycle) mais pas ceux d’un autre', async () => {
    await assertSucceeds(getDocs(query(collection(as('survL'), 'asca-announcements'), where('cycle', '==', 'lycee'))));
    await assertFails(getDocs(query(collection(as('survL'), 'asca-announcements'), where('cycle', '==', 'college'))));
    await assertSucceeds(getDoc(doc(as('survL'), 'asca-announcements/a-draft')));
    await assertFails(getDoc(doc(as('survC'), 'asca-announcements/a-draft')));
  });
  it('la Direction lit les annonces publiées (pas les brouillons)', async () => {
    await assertSucceeds(getDocs(query(collection(as('dir'), 'asca-announcements'), where('status', '==', 'publiee'))));
    await assertFails(getDoc(doc(as('dir'), 'asca-announcements/a-draft')));
    await assertFails(setDoc(doc(as('dir'), 'asca-announcements/x12'), ANN({ authorUid: 'dir', ...L })));
  });
  it('modification : sans changer la cible ni l’auteur ; archivage par l’administration seule', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-announcements/a-edit'), { body: 'Texte corrigé', updatedAt: ts() }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-announcements/a-edit'), { audience: 'cycle:college', audKind: 'cycle', audId: 'college', cycle: 'college' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-announcements/a-edit'), { authorUid: 'adm' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-announcements/a-edit'), { status: 'archivee' }));
    await assertFails(updateDoc(doc(as('survC'), 'asca-announcements/a-edit'), { body: 'x' }));
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-announcements/a-edit'), { status: 'archivee' }));
  });
  it('suppression : administration seule', async () => {
    await assertFails(deleteDoc(doc(as('survL'), 'asca-announcements/a-edit')));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-announcements/a-edit')));
  });
});

/* ═════════════════════ MESSAGES ═════════════════════ */
describe('Messages : envoi et lecture', () => {
  const MSG = (o) => ({ subject: 'Objet', body: 'Texte', senderUid: 'survL', createdAt: ts(), ...o });
  const UL = { audience: 'user:elvL', audKind: 'user', audId: 'elvL', cycle: 'lycee' };
  it('l’administration écrit à tous, à un cycle, une classe, une personne', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-messages/n1'), MSG({ senderUid: 'adm', audience: 'all:', audKind: 'all', audId: '', cycle: 'all' })));
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-messages/n2'), MSG({ senderUid: 'adm', ...UL })));
  });
  it('le surveillant écrit dans son cycle (personne, classe, cycle), jamais ailleurs ni à tous', async () => {
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-messages/n3'), MSG(UL)));
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-messages/n4'), MSG({ audience: 'classe:c-lyc', audKind: 'classe', audId: 'c-lyc', cycle: 'lycee' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x1'), MSG({ audience: 'user:elvC', audKind: 'user', audId: 'elvC', cycle: 'college' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x2'), MSG({ audience: 'user:elvC', audKind: 'user', audId: 'elvC', cycle: 'lycee' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x3'), MSG({ audience: 'all:', audKind: 'all', audId: '', cycle: 'all' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x4'), MSG({ audience: 'cycle:college', audKind: 'cycle', audId: 'college', cycle: 'college' })));
  });
  it('élève, administrateur de classe, Direction n’initient aucun message', async () => {
    for (const u of ['elvL', 'clAdm', 'dir']) await assertFails(setDoc(doc(as(u), 'asca-messages/x5'), MSG({ senderUid: u, ...UL })));
  });
  it('expéditeur et heure imposés par le serveur', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x6'), MSG({ ...UL, senderUid: 'adm' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x7'), MSG({ ...UL, createdAt: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x8'), MSG({ ...UL, body: '' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-messages/x9'), MSG({ ...UL, intrus: 1 })));
  });
  it('un message est immuable ; seule l’administration le supprime', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-messages/m-user'), { body: 'modifié' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-messages/m-user'), { body: 'modifié' }));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-messages/m-user')));
  });
  it('lisent : destinataire, expéditeur, administration', async () => {
    await assertSucceeds(getDoc(doc(as('elvL'), 'asca-messages/m-user')));
    await assertSucceeds(getDoc(doc(as('elvL'), 'asca-messages/m-classe')));
    await assertSucceeds(getDoc(doc(as('clAdm2'), 'asca-messages/m-cycle')));
    await assertSucceeds(getDoc(doc(as('survL'), 'asca-messages/m-user')));
    await assertSucceeds(getDoc(doc(as('adm'), 'asca-messages/m-col')));
  });
  it('ne lisent pas : autre élève, autre classe, autre surveillant, Direction, compte désactivé, visiteur', async () => {
    await assertFails(getDoc(doc(as('elvC'), 'asca-messages/m-user')));
    await assertFails(getDoc(doc(as('elvL'), 'asca-messages/m-col')));
    await assertFails(getDoc(doc(as('clAdm2'), 'asca-messages/m-classe')));
    await assertFails(getDoc(doc(as('survC'), 'asca-messages/m-user')));
    await assertFails(getDoc(doc(as('dir'), 'asca-messages/m-cycle')));
    await assertFails(getDoc(doc(as('elvOff'), 'asca-messages/m-user')));
    await assertFails(getDoc(doc(anon(), 'asca-messages/m-user')));
  });
  it('requêtes : par audience propre ou par expéditeur ; jamais la collection entière', async () => {
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-messages'), where('audience', '==', 'user:elvL'))));
    await assertSucceeds(getDocs(query(collection(as('elvL'), 'asca-messages'), where('audience', '==', 'classe:c-lyc'))));
    await assertFails(getDocs(query(collection(as('elvL'), 'asca-messages'), where('audience', '==', 'user:elvC'))));
    await assertFails(getDocs(collection(as('elvL'), 'asca-messages')));
    await assertSucceeds(getDocs(query(collection(as('survL'), 'asca-messages'), where('senderUid', '==', 'survL'))));
    await assertFails(getDocs(query(collection(as('survL'), 'asca-messages'), where('senderUid', '==', 'adm'))));
  });
});

describe('Messages : la réponse est réservée à l’administrateur de classe destinataire', () => {
  const REP = (o = {}) => ({ authorUid: 'clAdm', authorName: 'Admin 2nde A', body: 'Bien reçu.', createdAt: ts(), ...o });
  it('l’administrateur de classe destinataire répond (message de classe ou de cycle)', async () => {
    await assertSucceeds(setDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/r1'), REP()));
    await assertSucceeds(setDoc(doc(as('clAdm2'), 'asca-messages/m-cycle/replies/r2'), REP({ authorUid: 'clAdm2' })));
  });
  it('un administrateur de classe qui n’est PAS destinataire ne répond pas', async () => {
    await assertFails(setDoc(doc(as('clAdm2'), 'asca-messages/m-classe/replies/x1'), REP({ authorUid: 'clAdm2' })));
    await assertFails(setDoc(doc(as('clAdm'), 'asca-messages/m-col/replies/x2'), REP()));
  });
  it('ni l’élève, ni le surveillant, ni l’administrateur, ni la Direction ne répondent', async () => {
    for (const u of ['elvL', 'survL', 'adm', 'dir']) await assertFails(setDoc(doc(as(u), 'asca-messages/m-classe/replies/x3'), REP({ authorUid: u })));
    await assertFails(setDoc(doc(as('elvL'), 'asca-messages/m-user/replies/x4'), REP({ authorUid: 'elvL' })));
  });
  it('auteur, heure et contenu contrôlés ; réponse immuable', async () => {
    await assertFails(setDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/x5'), REP({ authorUid: 'clAdm2' })));
    await assertFails(setDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/x6'), REP({ createdAt: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/x7'), REP({ body: '' })));
    await assertFails(setDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/x8'), REP({ intrus: 1 })));
    await assertFails(updateDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/r1'), { body: 'modifié' }));
    await assertFails(deleteDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/r1')));
  });
  it('les réponses sont lues par l’expéditeur, l’administration et leur auteur — jamais par les autres destinataires', async () => {
    await assertSucceeds(getDoc(doc(as('adm'), 'asca-messages/m-classe/replies/r1')));
    await assertSucceeds(getDoc(doc(as('clAdm'), 'asca-messages/m-classe/replies/r1')));
    await assertSucceeds(getDocs(collection(as('adm'), 'asca-messages/m-classe/replies')));
    await assertSucceeds(getDocs(query(collection(as('clAdm'), 'asca-messages/m-cycle/replies'), where('authorUid', '==', 'clAdm'))));
    await assertFails(getDoc(doc(as('elvL'), 'asca-messages/m-classe/replies/r1')));
    await assertFails(getDoc(doc(as('clAdm2'), 'asca-messages/m-cycle/replies/r-seed2')));   // réponse d'un autre administrateur de classe
    await assertFails(getDoc(doc(as('dir'), 'asca-messages/m-classe/replies/r1')));
    await assertFails(getDoc(doc(anon(), 'asca-messages/m-classe/replies/r1')));
  });
  it('l’expéditeur lit les réponses à son message', async () => {
    await assertSucceeds(getDocs(collection(as('survL'), 'asca-messages/m-user/replies')));
    await assertFails(getDocs(collection(as('survL'), 'asca-messages/m-classe/replies')));   // message envoyé par l'administrateur, pas par survL
  });
});

/* ═════════════════════ PRÉFÉRENCES ═════════════════════ */
describe('Préférences de notification : propres à chaque compte', () => {
  it('chacun écrit sa dernière consultation (horodatage serveur)', async () => {
    await assertSucceeds(setDoc(doc(as('elvL'), 'asca-prefs/elvL'), { lastSeen: ts() }));
    await assertSucceeds(setDoc(doc(as('elvL'), 'asca-prefs/elvL'), { lastSeen: ts() }));
    await assertSucceeds(getDoc(doc(as('elvL'), 'asca-prefs/elvL')));
  });
  it('refusé : horodatage choisi, champ en plus, document d’un autre, compte désactivé, visiteur', async () => {
    await assertFails(setDoc(doc(as('elvL'), 'asca-prefs/elvL'), { lastSeen: new Date('2020-01-01') }));
    await assertFails(setDoc(doc(as('elvL'), 'asca-prefs/elvL'), { lastSeen: ts(), role: 'admin_asca' }));
    await assertFails(setDoc(doc(as('elvL'), 'asca-prefs/adm'), { lastSeen: ts() }));
    await assertFails(getDoc(doc(as('adm'), 'asca-prefs/elvL')));
    await assertFails(setDoc(doc(as('elvOff'), 'asca-prefs/elvOff'), { lastSeen: ts() }));
    await assertFails(setDoc(doc(anon(), 'asca-prefs/x'), { lastSeen: ts() }));
  });
});
