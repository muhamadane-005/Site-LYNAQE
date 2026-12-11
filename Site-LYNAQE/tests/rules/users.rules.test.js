/**
 * Règles Firestore — authentification par e-mail (Firebase Authentication, plan gratuit) et rôles dans users/{uid}.
 * Vérifie : création/modification/suppression des profils réservées au Super Administrateur, jamais de second « superadmin »
 * depuis l'application, comptes désactivés sans accès, connexion Firebase SANS profil (inscription publique) sans aucun droit,
 * étanchéité entre rôles (administration, eleve, prof, asca) et compatibilité avec les profils antérieurs (sans champ `actif`).
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin', actif: true, nom: 'Super Admin' });
    await setDoc(doc(d, 'users/su2'), { role: 'superadmin', actif: true, nom: 'Second SA' });
    await setDoc(doc(d, 'users/adm1'), { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/prof1'), { role: 'prof', actif: true, classes: ['T S1'] });
    await setDoc(doc(d, 'users/stuA'), { role: 'eleve', actif: true }); await setDoc(doc(d, 'students/stuA'), { nom: 'A', actif: true, uid: 'stuA', classe: 'T S1' });
    await setDoc(doc(d, 'users/stuB'), { role: 'eleve', actif: true }); await setDoc(doc(d, 'students/stuB'), { nom: 'B', actif: true, uid: 'stuB', classe: '2nde 4' });
    await setDoc(doc(d, 'users/asc1'), { role: 'asca', actif: true });
    await setDoc(doc(d, 'users/off'), { role: 'eleve', actif: false }); await setDoc(doc(d, 'students/off'), { nom: 'Off', actif: true, uid: 'off' });
    await setDoc(doc(d, 'users/legacy'), { role: 'galerie' });                       // profil antérieur : AUCUN champ `actif`
    await setDoc(doc(d, 'users/legacySA'), { role: 'superadmin' });                  // ancien Super Administrateur de production (sans `actif`)
    await setDoc(doc(d, 'config/site'), { nom: 'LYNAQE' });
    await setDoc(doc(d, 'config/gosco'), { x: 1 });
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('users — lecture', () => {
  it('chacun lit son propre profil, mais pas celui d’un autre', async () => {
    for (const u of ['adm1', 'prof1', 'stuA', 'asc1', 'legacy']) await assertSucceeds(getDoc(doc(as(u), 'users/' + u)));
    await assertFails(getDoc(doc(as('stuA'), 'users/stuB')));
    await assertFails(getDoc(doc(as('prof1'), 'users/su')));
    await assertFails(getDoc(doc(as('adm1'), 'users/stuA')));
  });
  it('le Super Administrateur lit tous les profils ; un visiteur anonyme aucun', async () => {
    for (const t of ['stuA', 'prof1', 'adm1', 'asc1', 'legacy', 'su2']) await assertSucceeds(getDoc(doc(as('su'), 'users/' + t)));
    await assertFails(getDoc(doc(anon(), 'users/stuA')));
  });
  it('l’ancien Super Administrateur (profil sans champ `actif`) reste Super Administrateur', async () => {
    await assertSucceeds(getDoc(doc(as('legacySA'), 'users/stuA')));
    await assertSucceeds(setDoc(doc(as('legacySA'), 'users/neuf1'), { role: 'prof', actif: true }));
  });
});

describe('users — création', () => {
  it('le Super Administrateur crée un compte administration, eleve, prof ou asca', async () => {
    for (const [i, r] of ['administration', 'eleve', 'prof', 'asca'].entries()) await assertSucceeds(setDoc(doc(as('su'), 'users/n' + i), { role: r, actif: true }));
  });
  it('jamais un autre « superadmin » (ni un rôle inconnu ou absent) depuis l’application, même par le Super Administrateur', async () => {
    await assertFails(setDoc(doc(as('su'), 'users/x1'), { role: 'superadmin', actif: true }));
    await assertFails(setDoc(doc(as('su'), 'users/x2'), { role: 'root', actif: true }));
    await assertFails(setDoc(doc(as('su'), 'users/x3'), { actif: true }));
    await assertFails(setDoc(doc(as('su'), 'users/x4'), { role: 'galerie', actif: true }));
  });
  it('aucun autre rôle ne peut créer de profil, et personne ne peut s’en attribuer un', async () => {
    for (const u of ['adm1', 'prof1', 'stuA', 'asc1', 'legacy', 'off']) await assertFails(setDoc(doc(as(u), 'users/y_' + u), { role: 'eleve', actif: true }));
    await assertFails(setDoc(doc(as('stuA'), 'users/stuA'), { role: 'superadmin', actif: true }));
    await assertFails(setDoc(doc(anon(), 'users/anon1'), { role: 'eleve', actif: true }));
  });
  it('inscription publique : un compte Firebase SANS profil ne peut ni se créer un profil ni lire quoi que ce soit', async () => {
    await assertFails(setDoc(doc(as('intrus'), 'users/intrus'), { role: 'superadmin', actif: true }));
    await assertFails(setDoc(doc(as('intrus'), 'users/intrus'), { role: 'eleve', actif: true }));
    await assertFails(getDoc(doc(as('intrus'), 'users/stuA')));
    await assertFails(getDoc(doc(as('intrus'), 'students/stuA')));
    await assertFails(getDoc(doc(as('intrus'), 'config/gosco')));
  });
});

describe('users — modification et suppression', () => {
  it('le Super Administrateur désactive, réactive et change le rôle d’un compte applicatif', async () => {
    await assertSucceeds(updateDoc(doc(as('su'), 'users/stuB'), { actif: false }));
    await assertSucceeds(updateDoc(doc(as('su'), 'users/stuB'), { actif: true }));
    await assertSucceeds(updateDoc(doc(as('su'), 'users/stuB'), { role: 'prof' }));
    await assertSucceeds(updateDoc(doc(as('su'), 'users/legacy'), { actif: false }));       // profil antérieur : rôle inchangé
    await assertSucceeds(updateDoc(doc(as('su'), 'users/legacy'), { actif: true }));
  });
  it('nul ne peut être promu « superadmin » ; un Super Administrateur ne peut être ni rétrogradé, ni désactivé, ni supprimé', async () => {
    await assertFails(updateDoc(doc(as('su'), 'users/stuA'), { role: 'superadmin' }));
    await assertFails(updateDoc(doc(as('su'), 'users/su2'), { role: 'eleve' }));
    await assertFails(updateDoc(doc(as('su'), 'users/su2'), { actif: false }));
    await assertFails(updateDoc(doc(as('su'), 'users/su'), { actif: false }));
    await assertFails(deleteDoc(doc(as('su'), 'users/su2')));
    await assertFails(deleteDoc(doc(as('su'), 'users/su')));
  });
  it('un Super Administrateur reste modifiable (nom…)', async () => {
    await assertSucceeds(updateDoc(doc(as('su'), 'users/su'), { nom: 'Directeur' }));
  });
  it('le Super Administrateur supprime un compte applicatif', async () => {
    await assertSucceeds(deleteDoc(doc(as('su'), 'users/n0')));
  });
  it('personne d’autre ne peut modifier ou supprimer un profil, pas même le sien (élévation de rôle, réactivation)', async () => {
    for (const u of ['adm1', 'prof1', 'stuA', 'asc1', 'legacy']) {
      await assertFails(updateDoc(doc(as(u), 'users/' + u), { role: 'superadmin' }));
      await assertFails(updateDoc(doc(as(u), 'users/' + u), { actif: true, nom: 'x' }));
      await assertFails(deleteDoc(doc(as(u), 'users/' + u)));
      await assertFails(updateDoc(doc(as(u), 'users/stuA'), { actif: false }));
    }
    await assertFails(updateDoc(doc(as('off'), 'users/off'), { actif: true }));
    await assertFails(updateDoc(doc(anon(), 'users/stuA'), { actif: false }));
  });
});

describe('compte désactivé et profils antérieurs', () => {
  it('un compte désactivé (actif: false) perd immédiatement tous ses droits', async () => {
    await assertFails(getDoc(doc(as('off'), 'students/off')));
    await assertFails(getDoc(doc(as('off'), 'config/gosco')));
    await assertSucceeds(getDoc(doc(as('off'), 'users/off')));                              // peut lire son propre profil (message « compte désactivé »)
  });
  it('un profil antérieur sans champ `actif` fonctionne comme avant', async () => {
    await assertSucceeds(setDoc(doc(as('legacy'), 'palmares/p1'), { titre: 'x' }));          // galerie
    await assertFails(setDoc(doc(as('legacy'), 'config/site'), { nom: 'x' }));
  });
});

describe('étanchéité des espaces (administration, eleve, prof, asca)', () => {
  it('élèves : fiche créée/modifiée/supprimée par le Super Administrateur ou l’administration seulement', async () => {
    await assertSucceeds(setDoc(doc(as('su'), 'students/neuf'), { nom: 'N', actif: true, uid: 'neuf', classe: 'T S1' }));
    await assertSucceeds(updateDoc(doc(as('su'), 'students/neuf'), { actif: false }));
    await assertSucceeds(deleteDoc(doc(as('su'), 'students/neuf')));
    for (const u of ['prof1', 'stuA', 'asc1', 'legacy']) {
      await assertFails(setDoc(doc(as(u), 'students/z_' + u), { nom: 'Z', actif: true, uid: 'z_' + u }));
      await assertFails(updateDoc(doc(as(u), 'students/stuA'), { classe: 'Autre' }));
      await assertFails(deleteDoc(doc(as(u), 'students/stuA')));
    }
  });
  it('élèves : un élève lit sa fiche, pas celle d’un autre ; le professeur lit celles de SES classes', async () => {
    await assertSucceeds(getDoc(doc(as('stuA'), 'students/stuA')));
    await assertFails(getDoc(doc(as('stuA'), 'students/stuB')));
    await assertSucceeds(getDoc(doc(as('prof1'), 'students/stuA')));                         // T S1
    await assertFails(getDoc(doc(as('prof1'), 'students/stuB')));                            // 2nde 4
  });
  it('configuration et contenus réservés : Super Administrateur / administration (ou rôle dédié) ; élève, prof, asca refusés', async () => {
    await assertSucceeds(setDoc(doc(as('su'), 'config/site'), { nom: 'L' }));
    for (const u of ['prof1', 'stuA', 'asc1']) {
      await assertFails(setDoc(doc(as(u), 'config/site'), { nom: 'x' }));
      await assertFails(setDoc(doc(as(u), 'palmares/p2'), { titre: 'x' }));
      await assertFails(setDoc(doc(as(u), 'albums/a1'), { titre: 'x' }));
    }
  });
  it('profils ASCA : l’administration ASCA / le Super Administrateur les gèrent ; un compte « asca » sans profil ASCA ne gère rien', async () => {
    await assertSucceeds(setDoc(doc(as('su'), 'asca-users/uA'), { role: 'eleve', actif: true, cycle: 'lycee' }));
    await assertFails(setDoc(doc(as('asc1'), 'asca-users/uB'), { role: 'admin_asca', actif: true }));
    for (const u of ['adm1', 'prof1', 'stuA']) await assertFails(setDoc(doc(as(u), 'asca-users/uC'), { role: 'eleve', actif: true }));
  });
  it('accès public inchangé : lecture de la configuration publique, envoi d’un message de contact', async () => {
    await assertSucceeds(getDoc(doc(anon(), 'config/site')));
    await assertFails(getDoc(doc(anon(), 'config/gosco')));
    await assertSucceeds(addDoc(collection(anon(), 'contacts'), { nom: 'V', message: 'Bonjour', createdAt: new Date() }));
  });
  it('les anciennes collections d’authentification par identifiant n’existent plus : accès refusé par défaut', async () => {
    for (const p of ['comptes/su', 'credentials/su', 'identifiants/X', 'auth-journal/j']) await assertFails(getDoc(doc(as('su'), p)));
  });
});

describe('rôle « administration » : mêmes droits de gestion que le Super Administrateur sur les contenus, jamais sur les comptes', () => {
  it('gère les fiches élèves, les annonces/configuration, le palmarès, les leçons, les albums, la FAQ, le journal', async () => {
    await assertSucceeds(setDoc(doc(as('adm1'), 'students/viaAdm'), { nom: 'N', actif: true, uid: 'viaAdm', classe: 'T S1' }));
    await assertSucceeds(updateDoc(doc(as('adm1'), 'students/viaAdm'), { actif: false }));
    await assertSucceeds(deleteDoc(doc(as('adm1'), 'students/viaAdm')));
    await assertSucceeds(setDoc(doc(as('adm1'), 'config/messages'), { texte: 'Annonce' }));
    for (const p of ['palmares/pA', 'lecons/lA', 'albums/aA', 'faq/fA', 'journal-numeros/jA']) await assertSucceeds(setDoc(doc(as('adm1'), p), { titre: 'x' }));
    await assertSucceeds(getDoc(doc(as('adm1'), 'albums/aA')));
  });
  it('ne gère JAMAIS les comptes : ni création, ni modification, ni suppression dans users, ni profil ASCA', async () => {
    await assertFails(setDoc(doc(as('adm1'), 'users/nouveau'), { role: 'eleve', actif: true }));
    await assertFails(setDoc(doc(as('adm1'), 'users/nouveau2'), { role: 'superadmin', actif: true }));
    await assertFails(updateDoc(doc(as('adm1'), 'users/stuA'), { actif: false }));
    await assertFails(updateDoc(doc(as('adm1'), 'users/adm1'), { role: 'superadmin' }));
    await assertFails(deleteDoc(doc(as('adm1'), 'users/stuA')));
    await assertFails(getDoc(doc(as('adm1'), 'users/stuA')));
    await assertFails(setDoc(doc(as('adm1'), 'asca-users/zz'), { role: 'admin_asca', actif: true }));
  });
  it('n’accède pas aux messages privés ni à la configuration ASCA', async () => {
    await assertFails(getDoc(doc(as('adm1'), 'config/asca')));
    await assertFails(getDoc(doc(as('adm1'), 'contacts/c1')));
    await assertFails(getDoc(doc(as('adm1'), 'idees/i1')));
  });
  it('désactivé, il perd tous ces droits ; les autres rôles (prof, eleve, asca) n’en gagnent aucun', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'users/adm1'), { role: 'administration', actif: false }));
    await assertFails(setDoc(doc(as('adm1'), 'palmares/pB'), { titre: 'x' }));
    await env.withSecurityRulesDisabled(async (ctx) => setDoc(doc(ctx.firestore(), 'users/adm1'), { role: 'administration', actif: true }));
    for (const u of ['prof1', 'stuA', 'asc1']) await assertFails(setDoc(doc(as(u), 'palmares/pC'), { titre: 'x' }));
  });
});
