/**
 * Règles Firestore — PHASE 2 (modules sans serveur) : utilisateurs par cycle, classes, calendrier, responsabilités,
 * désignation de la classe ambassadrice, évaluations (cycle de vie + verrouillage), journal d'audit en ajout seul.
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

const S = (a = 12, b = 12, c = 12, d = 12, e = 12) => ({ c1: a, c2: b, c3: c, c4: d, c5: e });
// Évaluation valide (lycée par défaut) ; surcharges possibles
const EV = (o = {}) => ({ date: '2026-11-23', classeId: 'c-lyc', classeNom: 'SIM 2nde A', cycle: 'lycee', scores: S(), status: 'brouillon', byUid: 'survL', criteriaVersion: 1, weekId: '2026-W48', ...o });
const evId = (d, c) => `${d}_${c}`;

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' });
    await setDoc(doc(d, 'users/stu'), { role: 'eleve' });
    await setDoc(doc(d, 'students/stu'), { actif: true });
    await setDoc(doc(d, 'asca-users/adm'),   { role: 'admin_asca', actif: true });
    await setDoc(doc(d, 'asca-users/survL'), { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'asca-users/survC'), { role: 'surveillant', actif: true, cycle: 'college' });
    await setDoc(doc(d, 'asca-users/clAdm'), { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvL'),  { role: 'eleve', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvL2'), { role: 'eleve', actif: true, cycle: 'lycee', classeId: 'c-lyc' });
    await setDoc(doc(d, 'asca-users/elvC'),  { role: 'eleve', actif: true, cycle: 'college', classeId: 'c-col' });
    await setDoc(doc(d, 'asca-users/dir'),   { role: 'directeur_etudes', actif: true });
    await setDoc(doc(d, 'asca-classes/c-lyc'), { nom: 'SIM 2nde A', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-classes/c-col'), { nom: 'SIM 6e A', cycle: 'college' });
    await setDoc(doc(d, 'asca-settings/evaluation'), { version: 1 });
    await setDoc(doc(d, 'asca-calendar/cal-l'),   { title: 'x', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-calendar/cal-c'),   { title: 'x', cycle: 'college' });
    await setDoc(doc(d, 'asca-responsibilities/resp-l'), { title: 'x', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-responsibilities/resp-c'), { title: 'x', cycle: 'college' });
    await setDoc(doc(d, 'asca-ambassadors/2026-W40_lycee'), { weekId: '2026-W40', cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', published: true, designatedBy: 'adm' });
    await setDoc(doc(d, 'asca-ambassadors/2026-W41_lycee'), { weekId: '2026-W41', cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', published: false, designatedBy: 'adm' });
    await setDoc(doc(d, 'asca-evaluations/' + evId('2026-11-24', 'c-lyc')), EV({ date: '2026-11-24' }));                       // brouillon lycée
    await setDoc(doc(d, 'asca-evaluations/' + evId('2026-11-25', 'c-lyc')), EV({ date: '2026-11-25', status: 'validee', validatedBy: 'adm' })); // verrouillée
    await setDoc(doc(d, 'asca-evaluations/' + evId('2026-11-24', 'c-col')), EV({ date: '2026-11-24', classeId: 'c-col', classeNom: 'SIM 6e A', cycle: 'college', byUid: 'survC' }));
    await setDoc(doc(d, 'asca-audit/a1'), { action: 'seed', actorUid: 'adm' });
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

describe('Utilisateurs ASCA : gérés par l’administration ASCA / le Super Administrateur, et par le surveillant dans SON cycle', () => {
  it('le surveillant crée un élève ou un administrateur de classe de SON cycle, jamais un autre rôle ni un autre cycle', async () => {
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-users/new1'), { role: 'eleve', cycle: 'lycee', actif: true }));
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-users/new2'), { role: 'admin_classe', cycle: 'lycee', actif: true }));
    await assertFails(setDoc(doc(as('survL'), 'asca-users/n2'), { role: 'surveillant', cycle: 'lycee', actif: true }));
    await assertFails(setDoc(doc(as('survL'), 'asca-users/n3'), { role: 'admin_asca', cycle: 'lycee', actif: true }));
    await assertFails(setDoc(doc(as('survL'), 'asca-users/n5'), { role: 'eleve', cycle: 'college', actif: true }));
  });
  it('liste les utilisateurs de son cycle uniquement (requête filtrée)', async () => {
    await assertSucceeds(getDocs(query(collection(as('survL'), 'asca-users'), where('cycle', '==', 'lycee'))));
    await assertFails(getDocs(query(collection(as('survL'), 'asca-users'), where('cycle', '==', 'college'))));
    await assertFails(getDocs(collection(as('survL'), 'asca-users')));
  });
  it('le surveillant désactive un compte de son cycle sans changer son rôle ni son cycle', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-users/elvL2'), { actif: false }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-users/elvL2'), { role: 'surveillant' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-users/elvL2'), { cycle: 'college' }));
  });
  it('ne touche ni aux comptes d’un autre cycle, ni au sien, ni ne supprime', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-users/elvC'), { actif: false }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-users/survL'), { role: 'admin_asca' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-users/survC'), { actif: false }));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-users/elvL2')));
  });
  it('l’administration ASCA et le Super Administrateur gèrent et suppriment ; élève, Direction et visiteur ne le peuvent pas', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-users/y'), { role: 'surveillant', actif: true, cycle: 'college' }));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-users/y')));
    await assertSucceeds(setDoc(doc(as('su'), 'asca-users/z'), { role: 'eleve', actif: true, cycle: 'lycee' }));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-users/z')));
    await assertFails(setDoc(doc(as('elvL'), 'asca-users/x'), { role: 'eleve', cycle: 'lycee', actif: true }));
    await assertFails(setDoc(doc(as('dir'), 'asca-users/x'), { role: 'eleve', cycle: 'lycee', actif: true }));
    await assertFails(setDoc(doc(anon(), 'asca-users/x'), { role: 'eleve', cycle: 'lycee', actif: true }));
  });
});

describe('Classes, paramètres, calendrier, responsabilités', () => {
  it('classes : le surveillant modifie une classe de son cycle sans la changer de cycle ; ne crée ni ne supprime', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-classes/c-lyc'), { nom: 'SIM 2nde A bis' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-classes/c-lyc'), { cycle: 'college' }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-classes/c-col'), { nom: 'x' }));
    await assertFails(setDoc(doc(as('survL'), 'asca-classes/c-new'), { nom: 'N', cycle: 'lycee' }));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-classes/c-lyc')));
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-classes/c-new'), { nom: 'N', cycle: 'lycee' }));
  });
  it('paramètres : lisibles par le personnel, modifiables par l’administration seule', async () => {
    await assertSucceeds(getDoc(doc(as('elvL'), 'asca-settings/evaluation')));
    await assertFails(getDoc(doc(anon(), 'asca-settings/evaluation')));
    await assertFails(setDoc(doc(as('survL'), 'asca-settings/evaluation'), { version: 2 }));
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-settings/evaluation'), { version: 2 }));
  });
  for (const [col, own, other] of [['asca-calendar', 'cal-l', 'cal-c'], ['asca-responsibilities', 'resp-l', 'resp-c']]) {
    it(`${col} : le surveillant n’agit que sur son cycle (jamais « all »)`, async () => {
      await assertSucceeds(setDoc(doc(as('survL'), `${col}/new`), { title: 'ok', cycle: 'lycee' }));
      await assertFails(setDoc(doc(as('survL'), `${col}/new2`), { title: 'x', cycle: 'all' }));
      await assertFails(setDoc(doc(as('survL'), `${col}/new3`), { title: 'x', cycle: 'college' }));
      await assertSucceeds(updateDoc(doc(as('survL'), `${col}/${own}`), { title: 'modifié' }));
      await assertFails(updateDoc(doc(as('survL'), `${col}/${own}`), { cycle: 'college' }));
      await assertFails(updateDoc(doc(as('survL'), `${col}/${other}`), { title: 'x' }));
      await assertFails(deleteDoc(doc(as('survL'), `${col}/${other}`)));
      await assertSucceeds(deleteDoc(doc(as('survL'), `${col}/${own}`)));
      await assertSucceeds(setDoc(doc(as('adm'), `${col}/all1`), { title: 'commun', cycle: 'all' }));
    });
    it(`${col} : l’élève lit mais n’écrit pas ; le visiteur n’accède à rien`, async () => {
      await assertSucceeds(getDoc(doc(as('elvL'), `${col}/${other}`)));
      await assertFails(setDoc(doc(as('elvL'), `${col}/z`), { title: 'x', cycle: 'lycee' }));
      await assertFails(setDoc(doc(as('dir'), `${col}/z`), { title: 'x', cycle: 'lycee' }));
      await assertFails(getDoc(doc(anon(), `${col}/${other}`)));
    });
  }
});

describe('Classe ambassadrice : une désignation par cycle et par semaine', () => {
  const D = (o = {}) => ({ weekId: '2026-W48', cycle: 'lycee', classeId: 'c-lyc', classeNom: 'SIM 2nde A', published: true, designatedBy: 'survL', ...o });
  it('le surveillant désigne une classe de son cycle pour une semaine', () => assertSucceeds(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W48_lycee'), D())));
  it('l’identifiant doit être AAAA-Www_cycle (garantit l’unicité par cycle et par semaine)', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/n-importe-quoi'), D()));
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W49_lycee'), D({ weekId: '2026-W50' }))); // id ≠ semaine
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W49_primaire'), D({ weekId: '2026-W49', cycle: 'primaire' })));
  });
  it('refuse : autre cycle, classe d’un autre cycle, auteur usurpé', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W51_college'), D({ weekId: '2026-W51', cycle: 'college', classeId: 'c-col' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W52_lycee'), D({ weekId: '2026-W52', classeId: 'c-col' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W52_lycee'), D({ weekId: '2026-W52', designatedBy: 'adm' })));
  });
  it('modifier une désignation existante exige une justification (pas de contradiction silencieuse)', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W40_lycee'), D({ weekId: '2026-W40' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W40_lycee'), D({ weekId: '2026-W40', justification: '' })));
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-ambassadors/2026-W40_lycee'), D({ weekId: '2026-W40', justification: 'Erreur de saisie corrigée' })));
    await assertFails(updateDoc(doc(as('survL'), 'asca-ambassadors/2026-W40_lycee'), { weekId: '2026-W45', justification: 'x', designatedBy: 'survL' }));
  });
  it('lecture publique des désignations publiées seulement ; suppression par l’administration seule', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'asca-ambassadors/2026-W40_lycee')));
    await assertSucceeds(getDocs(query(collection(anon(), 'asca-ambassadors'), where('published', '==', true))));
    await assertFails(getDoc(doc(anon(), 'asca-ambassadors/2026-W41_lycee')));
    await assertFails(getDocs(collection(anon(), 'asca-ambassadors')));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-ambassadors/2026-W40_lycee')));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-ambassadors/2026-W40_lycee')));
  });
  it('l’élève, l’administrateur de classe et la Direction ne désignent pas', async () => {
    for (const uid of ['elvL', 'clAdm', 'dir']) await assertFails(setDoc(doc(as(uid), 'asca-ambassadors/2026-W53_lycee'), D({ weekId: '2026-W53', designatedBy: uid })));
  });
});

describe('Évaluations : création', () => {
  it('le surveillant crée un brouillon pour une classe de son cycle', () =>
    assertSucceeds(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-11-23', 'c-lyc')), EV())));
  it('accepte une journée partielle (null) mais refuse les notes invalides', async () => {
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-11-30', 'c-lyc')), EV({ date: '2026-11-30', scores: S(10, null, 12, null, 14) })));
    const invalides = [21, -1, 'douze', NaN, 20.01];
    for (let i = 0; i < invalides.length; i++) {
      const date = '2026-12-0' + (i + 1);
      await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId(date, 'c-lyc')), EV({ date, scores: S(invalides[i]) })));
    }
    await assertSucceeds(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-09', 'c-lyc')), EV({ date: '2026-12-09', scores: S(0, 20, 0, 20, 0.5) })));
  });
  it('refuse un sixième critère et un champ inconnu', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-10', 'c-lyc')), EV({ date: '2026-12-10', scores: { ...S(), c6: 10 } })));
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-11', 'c-lyc')), EV({ date: '2026-12-11', bonus: 5 })));
  });
  it('refuse : autre cycle, cycle mensonger, auteur usurpé, identifiant incohérent, statut « validée » dès la création', async () => {
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-12', 'c-col')), EV({ date: '2026-12-12', classeId: 'c-col', cycle: 'college' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-13', 'c-col')), EV({ date: '2026-12-13', classeId: 'c-col', cycle: 'lycee' }))); // classe du collège déclarée « lycée »
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-14', 'c-lyc')), EV({ date: '2026-12-14', byUid: 'adm' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/n-importe-quoi'), EV({ date: '2026-12-15' })));
    await assertFails(setDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-12-16', 'c-lyc')), EV({ date: '2026-12-16', status: 'validee' })));
    await assertFails(setDoc(doc(as('adm'), 'asca-evaluations/' + evId('2026-12-17', 'c-lyc')), EV({ date: '2026-12-17', status: 'validee', byUid: 'adm', validatedBy: 'adm' })));
  });
  it('l’administrateur peut saisir ; élève, administrateur de classe, Direction et visiteur ne le peuvent pas', async () => {
    await assertSucceeds(setDoc(doc(as('adm'), 'asca-evaluations/' + evId('2026-12-18', 'c-col')), EV({ date: '2026-12-18', classeId: 'c-col', cycle: 'college', byUid: 'adm' })));
    for (const uid of ['elvL', 'clAdm', 'dir']) await assertFails(setDoc(doc(as(uid), 'asca-evaluations/' + evId('2026-12-19', 'c-lyc')), EV({ date: '2026-12-19', byUid: uid })));
    await assertFails(setDoc(doc(anon(), 'asca-evaluations/' + evId('2026-12-19', 'c-lyc')), EV({ date: '2026-12-19' })));
  });
});

describe('Évaluations : validation et VERROUILLAGE', () => {
  const draft = evId('2026-11-24', 'c-lyc'), locked = evId('2026-11-25', 'c-lyc');
  it('le surveillant passe son brouillon à « soumise » mais ne peut PAS valider', async () => {
    await assertSucceeds(updateDoc(doc(as('survL'), 'asca-evaluations/' + draft), { status: 'soumise', scores: S(15, 15, 15, 15, 15) }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-evaluations/' + draft), { status: 'validee', validatedBy: 'survL' }));
  });
  it('l’administrateur valide (en signant) ; sans signature, refus', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + draft), { status: 'validee' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + draft), { status: 'validee', validatedBy: 'survL' }));
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-evaluations/' + draft), { status: 'validee', validatedBy: 'adm' }));
  });
  it('une fois validée, l’évaluation est VERROUILLÉE pour le surveillant', async () => {
    await assertFails(updateDoc(doc(as('survL'), 'asca-evaluations/' + locked), { scores: S(20, 20, 20, 20, 20) }));
    await assertFails(updateDoc(doc(as('survL'), 'asca-evaluations/' + locked), { status: 'brouillon' }));
  });
  it('correction exceptionnelle : administrateur + justification + signature ; statut inchangé', async () => {
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { scores: S(14, 14, 14, 14, 14) }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { scores: S(14, 14, 14, 14, 14), justification: '', correctedBy: 'adm' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { scores: S(14, 14, 14, 14, 14), justification: 'Erreur de saisie', correctedBy: 'survL' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { status: 'brouillon', justification: 'Je rouvre', correctedBy: 'adm' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { scores: S(25, 14, 14, 14, 14), justification: 'Erreur', correctedBy: 'adm' })); // notes toujours validées
    await assertSucceeds(updateDoc(doc(as('adm'), 'asca-evaluations/' + locked), { scores: S(14, 14, 14, 14, 14), justification: 'Erreur de saisie', correctedBy: 'adm' }));
  });
  it('l’identité (date, classe, cycle) ne change jamais', async () => {
    const id = evId('2026-12-18', 'c-col');
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + id), { date: '2026-12-20' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + id), { classeId: 'c-lyc' }));
    await assertFails(updateDoc(doc(as('adm'), 'asca-evaluations/' + id), { cycle: 'lycee' }));
  });
  it('suppression : jamais une évaluation validée, jamais par un surveillant', async () => {
    await assertFails(deleteDoc(doc(as('adm'), 'asca-evaluations/' + locked)));
    await assertFails(deleteDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-11-23', 'c-lyc'))));
    await assertSucceeds(deleteDoc(doc(as('adm'), 'asca-evaluations/' + evId('2026-11-23', 'c-lyc'))));
  });
  it('un surveillant ne modifie pas l’évaluation d’un autre cycle', () =>
    assertFails(updateDoc(doc(as('survL'), 'asca-evaluations/' + evId('2026-11-24', 'c-col')), { status: 'soumise' })));
});

describe('Évaluations : lecture', () => {
  const L = (uid, f) => getDocs(query(collection(as(uid), 'asca-evaluations'), ...f));
  it('le surveillant lit son cycle, pas l’autre', async () => {
    await assertSucceeds(L('survL', [where('cycle', '==', 'lycee')]));
    await assertFails(L('survL', [where('cycle', '==', 'college')]));
    await assertFails(getDocs(collection(as('survL'), 'asca-evaluations')));
  });
  it('l’administrateur de classe lit sa classe seulement', async () => {
    await assertSucceeds(L('clAdm', [where('classeId', '==', 'c-lyc')]));
    await assertFails(L('clAdm', [where('classeId', '==', 'c-col')]));
  });
  it('l’administrateur et la Direction lisent tout ; l’élève et le visiteur rien', async () => {
    await assertSucceeds(getDocs(collection(as('adm'), 'asca-evaluations')));
    await assertSucceeds(getDocs(collection(as('dir'), 'asca-evaluations')));
    await assertFails(getDocs(collection(as('elvL'), 'asca-evaluations')));
    await assertFails(getDoc(doc(as('elvL'), 'asca-evaluations/' + evId('2026-11-25', 'c-lyc'))));
    await assertFails(getDocs(collection(anon(), 'asca-evaluations')));
  });
});

describe('Journal d’audit : AJOUT SEUL, auteur et heure imposés', () => {
  const A = (o = {}) => ({ actorUid: 'adm', actorRole: 'admin_asca', action: 'evaluation.correction', target: 'asca-evaluations/x', before: { c1: 10 }, after: { c1: 14 }, justification: 'Erreur', at: serverTimestamp(), ...o });
  it('l’administrateur et le surveillant ajoutent un événement à leur nom', async () => {
    await assertSucceeds(addDoc(collection(as('adm'), 'asca-audit'), A()));
    await assertSucceeds(addDoc(collection(as('survL'), 'asca-audit'), A({ actorUid: 'survL', actorRole: 'surveillant' })));
  });
  it('impossible d’écrire au nom d’un autre, d’antidater, ou d’ajouter des champs', async () => {
    await assertFails(addDoc(collection(as('survL'), 'asca-audit'), A({ actorUid: 'adm' })));
    await assertFails(addDoc(collection(as('adm'), 'asca-audit'), A({ at: new Date('2020-01-01') })));
    await assertFails(addDoc(collection(as('adm'), 'asca-audit'), A({ secret: 'x' })));
    await assertFails(addDoc(collection(as('adm'), 'asca-audit'), A({ action: '' })));
  });
  it('jamais modifié ni supprimé — pas même par l’administrateur ou le Super Admin', async () => {
    for (const uid of ['adm', 'su']) {
      await assertFails(updateDoc(doc(as(uid), 'asca-audit/a1'), { action: 'altéré' }));
      await assertFails(deleteDoc(doc(as(uid), 'asca-audit/a1')));
    }
  });
  it('lecture : administration seule ; élève, surveillant, Direction, visiteur refusés', async () => {
    await assertSucceeds(getDoc(doc(as('adm'), 'asca-audit/a1')));
    for (const uid of ['elvL', 'survL', 'dir', 'clAdm']) await assertFails(getDoc(doc(as(uid), 'asca-audit/a1')));
    await assertFails(getDoc(doc(anon(), 'asca-audit/a1')));
  });
  it('élève, administrateur de classe, Direction et visiteur n’ajoutent rien', async () => {
    for (const uid of ['elvL', 'clAdm', 'dir']) await assertFails(addDoc(collection(as(uid), 'asca-audit'), A({ actorUid: uid })));
    await assertFails(addDoc(collection(anon(), 'asca-audit'), A({ actorUid: 'x' })));
  });
});
