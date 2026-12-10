/**
 * Règles Firestore — espace professeur : liste des élèves de SES classes uniquement, et exercices ciblés seulement sur SES affectations
 * (`cibleAllowed`, calculé côté serveur par la création/modification du compte). Un compte sans affectation définie reste sans restriction
 * de ciblage mais ne lit aucun élève ; un compte à affectations vides ne peut rien cibler.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, collection, query, where, getDocs, serverTimestamp, Timestamp } = require('firebase/firestore');
const { seedSessions } = require('./lib/sessions');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).firestore();
const ts = serverTimestamp;
const past = (min = 60) => Timestamp.fromMillis(Date.now() - min * 60000);
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const EX = (o = {}) => strip({
  type: 'classe', titre: 'Étude des limites', consignes: 'Exercices 1 à 4 page 52.', matiere: 'Mathématiques', chapitre: 'Limites', infos: '',
  classes: ['Terminale S1'], cibleKeys: ['classe:Terminale S1'], dateRealisation: '2026-12-03', publishAt: past(60), status: 'publie',
  profUid: 'profA', profNom: 'M. Ba', documents: [], revision: 1, createdAt: ts(), updatedAt: ts(), ...o
});
const GTD = (o = {}) => EX({ type: 'gtd', classes: [], niveau: 'Terminale', serie: 'S2', cibleKeys: ['gtd:Terminale|S2'], seanceDate: '2026-12-05', dateRealisation: undefined, ...o });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' });
    await setDoc(doc(d, 'users/profA'), { role: 'prof', nom: 'M. Ba', classes: ['Terminale S1', 'Terminale S2'], cibleAllowed: ['classe:Terminale S1', 'classe:Terminale S2', 'gtd:Terminale|*', 'gtd:Terminale|S1', 'gtd:Terminale|S2'] });
    await setDoc(doc(d, 'users/profLegacy'), { role: 'prof', nom: 'M. Ancien' });                       // compte antérieur à la gestion des affectations
    await setDoc(doc(d, 'users/profNone'), { role: 'prof', nom: 'Mme Vide', classes: [], cibleAllowed: [] });
    await setDoc(doc(d, 'users/galerie'), { role: 'galerie' });
    for (const [id, classe] of [['sTS1', 'Terminale S1'], ['sTS2', 'Terminale S2'], ['sP1', 'Première S1']]) {
      await setDoc(doc(d, 'users/' + id), { role: 'eleve' });
      await setDoc(doc(d, 'students/' + id), { uid: id, nom: id, prenom: 'X', classe, niveauScolaire: classe.split(' ')[0], serie: classe.split(' ')[1], actif: true, matricule: 'M-' + id });
    }
    await setDoc(doc(d, 'exercices/exA'), { ...EX(), createdAt: past(1000), updatedAt: past(1000) });
  });
  await seedSessions(env);
});
after(async () => { if (env) await env.cleanup(); });

describe('Liste des élèves : un professeur ne voit que les élèves de SES classes', () => {
  it('requête filtrée sur une classe affectée : autorisée', async () => {
    await assertSucceeds(getDocs(query(collection(as('profA'), 'students'), where('classe', '==', 'Terminale S1'))));
    await assertSucceeds(getDocs(query(collection(as('profA'), 'students'), where('classe', '==', 'Terminale S2'))));
    await assertSucceeds(getDoc(doc(as('profA'), 'students/sTS1')));
  });
  it('classe non affectée, lecture de toute la collection, fiche d’une autre classe : refusées', async () => {
    await assertFails(getDocs(query(collection(as('profA'), 'students'), where('classe', '==', 'Première S1'))));
    await assertFails(getDocs(collection(as('profA'), 'students')));
    await assertFails(getDoc(doc(as('profA'), 'students/sP1')));
  });
  it('compte sans affectation ou à affectations vides : aucun élève', async () => {
    for (const u of ['profLegacy', 'profNone']) {
      await assertFails(getDocs(query(collection(as(u), 'students'), where('classe', '==', 'Terminale S1'))));
      await assertFails(getDoc(doc(as(u), 'students/sTS1')));
    }
  });
  it('un professeur n’écrit jamais dans une fiche élève ; les autres rôles restent sans accès', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'students/sTS1'), { classe: 'Première S1' }));
    await assertFails(setDoc(doc(as('profA'), 'students/nouveau'), { nom: 'X', classe: 'Terminale S1', actif: true }));
    await assertFails(getDoc(doc(as('galerie'), 'students/sTS1')));
    await assertFails(getDocs(query(collection(as('sTS1'), 'students'), where('classe', '==', 'Terminale S1'))));
    await assertSucceeds(getDoc(doc(as('sTS1'), 'students/sTS1')));                                    // l'élève lit toujours SA fiche
    await assertFails(getDoc(doc(as('sTS1'), 'students/sTS2')));
  });
  it('le Super Administrateur lit toujours tout', async () => { await assertSucceeds(getDocs(collection(as('su'), 'students'))); });
});

describe('Exercices : un professeur ne cible que ses affectations', () => {
  it('classe affectée et GTD d’un niveau/série de ses classes : autorisés', async () => {
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices/n1'), EX()));
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices/n2'), EX({ classes: ['Terminale S2'], cibleKeys: ['classe:Terminale S2', 'classe:Terminale S1'] })));
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices/n3'), GTD()));
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices/n4'), GTD({ serie: '*', cibleKeys: ['gtd:Terminale|*'] })));
  });
  it('classe, niveau ou série HORS affectation : refusés (même mélangés à des cibles autorisées)', async () => {
    await assertFails(setDoc(doc(as('profA'), 'exercices/x1'), EX({ classes: ['Première S1'], cibleKeys: ['classe:Première S1'] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x2'), EX({ classes: ['Terminale S1', 'Première S1'], cibleKeys: ['classe:Terminale S1', 'classe:Première S1'] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x3'), GTD({ niveau: 'Première', serie: 'S1', cibleKeys: ['gtd:Première|S1'] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x4'), GTD({ serie: 'S3', cibleKeys: ['gtd:Terminale|S3'] })));
  });
  it('modifier un exercice pour y ajouter une cible non affectée : refusé', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exA'), { classes: ['Terminale S1', 'Première S1'], cibleKeys: ['classe:Terminale S1', 'classe:Première S1'], revision: 2, updatedAt: ts() }));
    await assertSucceeds(updateDoc(doc(as('profA'), 'exercices/exA'), { titre: 'Limites (v2)', revision: 2, updatedAt: ts() }));
  });
  it('un brouillon sans destinataire reste possible ; sans affectation (liste vide) aucune cible', async () => {
    await assertSucceeds(setDoc(doc(as('profNone'), 'exercices/d1'), EX({ profUid: 'profNone', profNom: 'Mme Vide', status: 'brouillon', publishAt: undefined, cibleKeys: [], classes: [] })));
    await assertFails(setDoc(doc(as('profNone'), 'exercices/d2'), EX({ profUid: 'profNone', profNom: 'Mme Vide' })));
  });
  it('compte sans affectation définie (ancien) : pas de restriction de ciblage (compatibilité)', async () => {
    await assertSucceeds(setDoc(doc(as('profLegacy'), 'exercices/l1'), EX({ profUid: 'profLegacy', profNom: 'M. Ancien', classes: ['Première S1'], cibleKeys: ['classe:Première S1'] })));
  });
  it('un professeur ne se donne pas de nouvelles affectations (profil non modifiable depuis le navigateur)', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'users/profA'), { cibleAllowed: ['classe:Première S1'], classes: ['Première S1'] }));
    await assertFails(setDoc(doc(as('profA'), 'users/profA'), { role: 'prof', cibleAllowed: ['classe:Première S1'] }));
  });
});
