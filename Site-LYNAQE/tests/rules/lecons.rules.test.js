/**
 * Règles Firestore — collection `lecons` (Gestion des Leçons de vie).
 * Lecture publique ; création, modification et suppression réservées au Super Admin (et aux rôles de gestion déjà prévus par les règles :
 * administration, ancien rôle « lecon »). Visiteur anonyme, élève, professeur, ASCA, compte désactivé ou sans profil : aucune écriture.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const LECON = { theme: 'Respect', titre: 'Leçon test', eleve: 'Awa DIOP', matricule: 'LYN-1', classe: 'T S1', contenu: '<p>Texte</p>', datePub: '2026-01-05' };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin', actif: true });
    await setDoc(doc(d, 'users/suOff'), { role: 'superadmin', actif: false });
    await setDoc(doc(d, 'users/adm1'), { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/prof1'), { role: 'prof', actif: true });
    await setDoc(doc(d, 'users/stu'), { role: 'eleve', actif: true });
    await setDoc(doc(d, 'users/asc1'), { role: 'asca', actif: true });
    await setDoc(doc(d, 'lecons/ancienne'), { date: 'Lundi 28 avril 2025', theme: 'Solidarité', titre: 'Ancienne leçon', eleve: 'Moussa FALL', classe: '3e', extrait: 'Résumé', video: false, videoUrl: '' });
    await setDoc(doc(d, 'lecons/l1'), LECON);
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('lecons — lecture', () => {
  it('lecture publique : visiteur anonyme, élève et professeur lisent les leçons (anciennes comprises)', async () => {
    for (const c of [anon(), as('stu'), as('prof1')]) {
      await assertSucceeds(getDoc(doc(c, 'lecons/l1')));
      await assertSucceeds(getDoc(doc(c, 'lecons/ancienne')));
      await assertSucceeds(getDocs(collection(c, 'lecons')));
    }
  });
});

describe('lecons — écriture', () => {
  it('le Super Admin crée, modifie et supprime une leçon', async () => {
    const ref = await assertSucceeds(addDoc(collection(as('su'), 'lecons'), LECON));
    await assertSucceeds(updateDoc(doc(as('su'), 'lecons/' + ref.id), { titre: 'Modifiée', datePub: '2030-01-01' }));
    await assertSucceeds(setDoc(doc(as('su'), 'lecons/' + ref.id), { titre: 'Fusion' }, { merge: true }));
    await assertSucceeds(deleteDoc(doc(as('su'), 'lecons/' + ref.id)));
  });
  it('le Super Admin modifie aussi une ancienne leçon', async () => {
    await assertSucceeds(updateDoc(doc(as('su'), 'lecons/ancienne'), { matricule: 'LYN-9' }));
  });
  it('visiteur anonyme : aucune création, modification ni suppression', async () => {
    await assertFails(addDoc(collection(anon(), 'lecons'), LECON));
    await assertFails(updateDoc(doc(anon(), 'lecons/l1'), { titre: 'Piraté' }));
    await assertFails(deleteDoc(doc(anon(), 'lecons/l1')));
  });
  it('élève, professeur et ASCA : aucune écriture', async () => {
    for (const u of ['stu', 'prof1', 'asc1']) {
      await assertFails(addDoc(collection(as(u), 'lecons'), LECON));
      await assertFails(updateDoc(doc(as(u), 'lecons/l1'), { titre: 'Piraté' }));
      await assertFails(deleteDoc(doc(as(u), 'lecons/l1')));
    }
  });
  it('compte Super Admin désactivé, ou connecté sans profil : aucune écriture', async () => {
    await assertFails(addDoc(collection(as('suOff'), 'lecons'), LECON));
    await assertFails(addDoc(collection(as('inconnu'), 'lecons'), LECON));
    await assertFails(deleteDoc(doc(as('inconnu'), 'lecons/l1')));
  });
  it('les leçons existantes restent intactes après les tentatives refusées', async () => {
    const s = await assertSucceeds(getDoc(doc(anon(), 'lecons/l1')));
    if (s.data().titre !== 'Leçon test') throw new Error('leçon altérée');
  });
});
