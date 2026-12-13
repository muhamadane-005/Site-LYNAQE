/**
 * Règles Firestore — opérations d'administration (celles qui échouaient avec « Missing or insufficient permissions »).
 * Vérifie, rôle par rôle : paramètres du site (config/site, config/stats, config/messages), boîte à idées (config/boite),
 * données administratives (FAQ, palmarès, fiches élèves), création de comptes (users + students + asca-users) et la lecture stricte
 * du champ `actif` (seuls « absent » et `true` donnent des droits — le navigateur applique la même lecture, voir UAuth.isActif).
 * Aucun contact avec la production : émulateur Firestore uniquement.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, writeBatch } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin', actif: true });
    await setDoc(doc(d, 'users/suLegacy'), { role: 'superadmin' });                      // ancien profil : champ `actif` absent
    await setDoc(doc(d, 'users/adm'), { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/prof'), { role: 'prof', actif: true });
    await setDoc(doc(d, 'users/ele'), { role: 'eleve', actif: true });
    await setDoc(doc(d, 'users/asc'), { role: 'asca', actif: true });
    await setDoc(doc(d, 'users/gal'), { role: 'galerie', actif: true });                 // rôle hérité
    await setDoc(doc(d, 'users/suNull'), { role: 'superadmin', actif: null });           // valeur invalide
    await setDoc(doc(d, 'users/suStr'), { role: 'superadmin', actif: 'true' });          // texte au lieu d'un booléen
    await setDoc(doc(d, 'users/suOff'), { role: 'superadmin', actif: false });
    await setDoc(doc(d, 'users/suCase'), { role: 'SuperAdmin', actif: true });           // casse incorrecte
    await setDoc(doc(d, 'config/site'), { nom: 'LYNAQE' });
    await setDoc(doc(d, 'config/boite'), { ouverte: false });
    await setDoc(doc(d, 'faq/f1'), { q: 'Q', a: 'A' });
  });
});
after(async () => { if (env) await env.cleanup(); });

const WRITERS = ['su', 'suLegacy', 'adm'];
const DENIED = { prof: 'professeur', ele: 'élève', asc: 'ASCA', gal: 'galerie (hérité)' };
const SITE = { signification: 'S', devise: 'D', telephone: '1', email: 'a@b.c', adresse: 'x', anneeCreation: '2020', anneeScolaire: '2026-2027', reseaux: {}, slides: [], partners: [] };

describe('paramètres du site et boîte à idées', () => {
  for (const uid of WRITERS) {
    it(`${uid} : enregistre config/site, config/stats, config/messages`, async () => {
      for (const id of ['site', 'stats', 'messages', 'militaire', 'scolarite']) await assertSucceeds(setDoc(doc(as(uid), 'config/' + id), id === 'site' ? SITE : { v: 1 }));
    });
    it(`${uid} : ouvre puis ferme la boîte à idées (config/boite)`, async () => {
      await assertSucceeds(setDoc(doc(as(uid), 'config/boite'), { ouverte: true }));
      await assertSucceeds(setDoc(doc(as(uid), 'config/boite'), { ouverte: false }));
    });
    it(`${uid} : modifie les données administratives (FAQ, palmarès, fiche élève)`, async () => {
      await assertSucceeds(setDoc(doc(as(uid), 'faq/f1'), { q: 'Q2', a: 'A2' }));
      await assertSucceeds(setDoc(doc(as(uid), 'palmares/p1'), { nom: 'Élève', concours: 'CG', distinction: '1er prix' }));
      await assertSucceeds(setDoc(doc(as(uid), 'students/stuX'), { nom: 'X', classe: 'T S1', actif: true }));
    });
  }
  for (const [uid, label] of Object.entries(DENIED)) {
    it(`${label} : ne peut modifier ni les paramètres du site ni la boîte à idées`, async () => {
      await assertFails(setDoc(doc(as(uid), 'config/site'), SITE));
      await assertFails(updateDoc(doc(as(uid), 'config/site'), { nom: 'Piraté' }));
      await assertFails(setDoc(doc(as(uid), 'config/boite'), { ouverte: true }));
      await assertFails(setDoc(doc(as(uid), 'config/stats'), { bac: '100 %' }));
      await assertFails(setDoc(doc(as(uid), 'faq/f1'), { q: 'x', a: 'y' }));
    });
  }
  it('visiteur anonyme : lit la configuration publique, ne peut rien écrire', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'config/site')));
    await assertFails(setDoc(doc(anon(), 'config/site'), SITE));
    await assertFails(setDoc(doc(anon(), 'config/boite'), { ouverte: true }));
  });
  it('compte connecté SANS profil users/{uid} : aucun droit d’écriture', async () => {
    await assertFails(setDoc(doc(as('inconnu'), 'config/site'), SITE));
  });
});

describe('champ « actif » : lecture stricte (le navigateur applique la même)', () => {
  for (const [uid, why] of [['suNull', 'actif = null'], ['suStr', 'actif = "true" (texte)'], ['suOff', 'actif = false'], ['suCase', 'rôle « SuperAdmin » (casse incorrecte)']]) {
    it(`${why} : aucune écriture, quel que soit le rôle affiché`, async () => {
      await assertFails(setDoc(doc(as(uid), 'config/site'), SITE));
      await assertFails(setDoc(doc(as(uid), 'users/nouveau'), { role: 'prof', actif: true }));
    });
  }
  it('un profil sans champ actif (compte antérieur) reste actif', async () => {
    await assertSucceeds(setDoc(doc(as('suLegacy'), 'config/site'), SITE));
  });
  it('chacun peut toujours lire son propre profil (nécessaire au diagnostic en cas de refus)', async () => {
    for (const uid of ['su', 'suNull', 'suStr', 'suOff', 'prof', 'ele']) await assertSucceeds(getDoc(doc(as(uid), 'users/' + uid)));
    await assertFails(getDoc(doc(as('prof'), 'users/su')));
  });
});

describe('création de comptes (profil users + fiche liée, écrits en un seul lot)', () => {
  const batchOf = (uid, role, extra) => { const b = writeBatch(as(uid)); b.set(doc(as(uid), 'users/new-' + role), { role, actif: true, email: role + '@x.test', nom: 'N N' }); extra && extra(b); return b; };
  it('Super Administrateur : crée un élève (users + students)', async () => {
    const d = as('su'); const b = writeBatch(d);
    b.set(doc(d, 'users/new-eleve'), { role: 'eleve', actif: true, email: 'e@x.test', nom: 'E E' });
    b.set(doc(d, 'students/new-eleve'), { uid: 'new-eleve', nom: 'E', prenom: 'E', classe: 'T S1', actif: true });
    await assertSucceeds(b.commit());
  });
  it('Super Administrateur : crée un professeur', async () => {
    const d = as('su'); const b = writeBatch(d);
    b.set(doc(d, 'users/new-prof'), { role: 'prof', actif: true, email: 'p@x.test', nom: 'P P', classes: ['T S1'], matieres: ['Maths'] });
    await assertSucceeds(b.commit());
  });
  it('Super Administrateur : crée un compte administration et les trois profils ASCA', async () => {
    const d = as('su'); const b = writeBatch(d);
    b.set(doc(d, 'users/new-adm'), { role: 'administration', actif: true, email: 'a@x.test', nom: 'A A' });
    for (const r of ['admin_asca', 'surveillant', 'admin_classe']) {
      b.set(doc(d, 'users/new-asca-' + r), { role: 'asca', actif: true, email: r + '@x.test', nom: 'S S' });
      b.set(doc(d, 'asca-users/new-asca-' + r), { role: r, cycle: r === 'admin_classe' ? 'lycee' : null, nom: 'S S', actif: true });
    }
    await assertSucceeds(b.commit());
  });
  it('Super Administrateur : ne peut PAS créer un autre « superadmin » depuis l’application', async () => {
    await assertFails(setDoc(doc(as('su'), 'users/copie'), { role: 'superadmin', actif: true }));
  });
  it('administration, professeur, élève, ASCA, visiteur : aucune création de compte', async () => {
    for (const uid of ['adm', 'prof', 'ele', 'asc', 'gal']) await assertFails(setDoc(doc(as(uid), 'users/x-' + uid), { role: 'prof', actif: true }));
    await assertFails(setDoc(doc(anon(), 'users/x-anon'), { role: 'prof', actif: true }));
  });
  it('personne ne peut s’attribuer un rôle plus élevé en modifiant son propre profil', async () => {
    await assertFails(updateDoc(doc(as('prof'), 'users/prof'), { role: 'superadmin' }));
    await assertFails(updateDoc(doc(as('adm'), 'users/adm'), { role: 'superadmin' }));
    await assertFails(updateDoc(doc(as('ele'), 'users/ele'), { actif: true, role: 'administration' }));
  });
  it('Super Administrateur : modifie et désactive un compte, supprime un compte non-superadmin', async () => {
    await assertSucceeds(updateDoc(doc(as('su'), 'users/new-prof'), { nom: 'Nouveau nom' }));
    await assertSucceeds(updateDoc(doc(as('su'), 'users/new-prof'), { actif: false }));
    await assertSucceeds(deleteDoc(doc(as('su'), 'users/new-prof')));
    await assertFails(deleteDoc(doc(as('su'), 'users/su')));                            // jamais supprimer un Super Administrateur
  });
  it('administration : lit et modifie les fiches élèves mais ne lit pas les profils des autres', async () => {
    await assertSucceeds(updateDoc(doc(as('adm'), 'students/stuX'), { classe: 'T S2' }));
    await assertFails(getDoc(doc(as('adm'), 'users/prof')));
  });
});
