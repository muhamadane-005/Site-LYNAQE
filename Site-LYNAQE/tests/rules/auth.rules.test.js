/**
 * Règles Firestore — authentification centralisée (identifiant 8 caractères + PIN 4 chiffres).
 * Vérifie : registre des comptes, données de connexion invisibles, session « changement d'identifiants en attente »
 * sans aucun droit, impossibilité de s'attribuer un rôle, étanchéité entre rôles.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, addDoc } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid, claims) => env.authenticatedContext(uid, Object.assign({ sv: 1 }, claims)).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const PENDING = { pc: true };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    const acc = (uid, role, espace, extra = {}) => setDoc(doc(d, 'comptes/' + uid), { uid, identifiant: 'ID' + uid.slice(0, 6).toUpperCase().padEnd(6, '0'), role, espace, nom: uid, actif: true, securityVersion: 1, ...extra });
    await setDoc(doc(d, 'users/su'), { role: 'superadmin' }); await acc('su', 'SUPER_ADMIN', 'ADMINISTRATION');
    await setDoc(doc(d, 'users/prof1'), { role: 'prof', nom: 'M. Ba' }); await acc('prof1', 'PROFESSEUR', 'PROFESSEURS');
    await setDoc(doc(d, 'users/stuA'), { role: 'eleve' }); await setDoc(doc(d, 'students/stuA'), { nom: 'A', actif: true, uid: 'stuA', classe: 'T S1' }); await acc('stuA', 'ELEVE', 'ELEVES');
    await setDoc(doc(d, 'users/stuB'), { role: 'eleve' }); await setDoc(doc(d, 'students/stuB'), { nom: 'B', actif: true, uid: 'stuB', classe: 'T S1' }); await acc('stuB', 'ELEVE', 'ELEVES');
    await setDoc(doc(d, 'asca-users/sa'), { role: 'admin_asca', actif: true, nom: 'SA ASCA' }); await acc('sa', 'SUPER_ADMIN_ASCA', 'ASCA');
    await setDoc(doc(d, 'asca-users/rc'), { role: 'admin_classe', actif: true, cycle: 'lycee', classeId: 'c1', nom: 'RC' }); await acc('rc', 'RESPONSABLE_CLASSE', 'ASCA');
    await setDoc(doc(d, 'asca-users/sv'), { role: 'surveillant', actif: true, cycle: 'lycee', nom: 'SV' }); await acc('sv', 'SURVEILLANT', 'ASCA');
    await setDoc(doc(d, 'identifiants/ABCD2345'), { uid: 'stuA' });
    await setDoc(doc(d, 'credentials/stuA'), { identifiant: 'ABCD2345', hash: 'x', salt: 'y' });
    await setDoc(doc(d, 'auth-attempts/k1'), { count: 1 });
    await setDoc(doc(d, 'auth-journal/j1'), { action: 'pin.modification', actorUid: 'stuA' });
    await setDoc(doc(d, 'config/site'), { nom: 'LYNAQE' });
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('Données de connexion : invisibles et inaccessibles pour tous les clients', () => {
  it('hachages, index d’identifiants et compteurs : aucun accès, même pour le Super Administrateur', async () => {
    for (const u of ['su', 'stuA', 'prof1', 'sa']) {
      for (const p of ['credentials/stuA', 'identifiants/ABCD2345', 'auth-attempts/k1']) {
        await assertFails(getDoc(doc(as(u), p)));
        await assertFails(setDoc(doc(as(u), p), { x: 1 }));
        await assertFails(deleteDoc(doc(as(u), p)));
      }
    }
    await assertFails(getDoc(doc(anon(), 'credentials/stuA')));
    await assertFails(getDocs(collection(as('su'), 'credentials')));
    await assertFails(getDocs(collection(as('su'), 'identifiants')));
  });
  it('journal : lisible par le Super Administrateur seulement, jamais modifiable', async () => {
    await assertSucceeds(getDoc(doc(as('su'), 'auth-journal/j1')));
    for (const u of ['stuA', 'prof1', 'sa', 'sv']) await assertFails(getDoc(doc(as(u), 'auth-journal/j1')));
    await assertFails(addDoc(collection(as('su'), 'auth-journal'), { action: 'forgé' }));
    await assertFails(updateDoc(doc(as('su'), 'auth-journal/j1'), { action: 'altéré' }));
    await assertFails(deleteDoc(doc(as('su'), 'auth-journal/j1')));
  });
});

describe('Registre des comptes (comptes/{uid})', () => {
  it('un utilisateur lit son propre compte (dont son identifiant) et pas celui d’un autre', async () => {
    await assertSucceeds(getDoc(doc(as('stuA'), 'comptes/stuA')));
    await assertFails(getDoc(doc(as('stuA'), 'comptes/stuB')));
    await assertFails(getDoc(doc(as('prof1'), 'comptes/stuA')));
    await assertFails(getDocs(collection(as('stuA'), 'comptes')));
    await assertFails(getDoc(doc(anon(), 'comptes/stuA')));
  });
  it('le Super Administrateur lit tous les comptes', async () => {
    await assertSucceeds(getDocs(collection(as('su'), 'comptes')));
    await assertSucceeds(getDoc(doc(as('su'), 'comptes/sv')));
  });
  it('le Super Administrateur ASCA ne lit que les responsables de classe et les surveillants', async () => {
    await assertSucceeds(getDocs(query(collection(as('sa'), 'comptes'), where('role', 'in', ['RESPONSABLE_CLASSE', 'SURVEILLANT']))));
    await assertSucceeds(getDoc(doc(as('sa'), 'comptes/rc')));
    await assertFails(getDoc(doc(as('sa'), 'comptes/stuA')));
    await assertFails(getDoc(doc(as('sa'), 'comptes/prof1')));
    await assertFails(getDoc(doc(as('sa'), 'comptes/su')));
    await assertFails(getDocs(collection(as('sa'), 'comptes')));
  });
  it('responsable de classe, surveillant, élève, professeur : ne lisent aucun autre compte', async () => {
    for (const u of ['rc', 'sv', 'stuA', 'prof1']) for (const t of ['su', 'sa', 'rc', 'sv', 'prof1', 'stuB']) if (t !== u) await assertFails(getDoc(doc(as(u), 'comptes/' + t)));
  });
  it('personne n’écrit dans le registre depuis le navigateur (pas de changement de rôle ni d’identifiant)', async () => {
    for (const u of ['su', 'sa', 'stuA', 'prof1', 'rc', 'sv']) {
      await assertFails(updateDoc(doc(as(u), 'comptes/stuA'), { role: 'SUPER_ADMIN' }));
      await assertFails(setDoc(doc(as(u), 'comptes/' + u), { role: 'SUPER_ADMIN', espace: 'ADMINISTRATION', actif: true }));
      await assertFails(deleteDoc(doc(as(u), 'comptes/' + u)));
    }
  });
});

describe('Session « changement d’identifiants en attente » (claim pc) : aucun droit', () => {
  it('le Super Administrateur en attente ne peut rien lire ni écrire, sauf son propre compte', async () => {
    const su = () => as('su', PENDING);
    await assertSucceeds(getDoc(doc(su(), 'comptes/su')));
    await assertFails(getDoc(doc(su(), 'comptes/stuA')));
    await assertFails(getDocs(collection(su(), 'comptes')));
    await assertFails(getDoc(doc(su(), 'users/su')));
    await assertFails(getDoc(doc(su(), 'students/stuA')));
    await assertFails(getDoc(doc(su(), 'auth-journal/j1')));
    await assertFails(setDoc(doc(su(), 'config/site'), { nom: 'piraté' }));
    await assertFails(setDoc(doc(su(), 'faq/q1'), { q: 'x' }));
  });
  it('la même session sans le claim retrouve ses droits', async () => {
    await assertSucceeds(getDoc(doc(as('su'), 'users/su')));
    await assertSucceeds(setDoc(doc(as('su'), 'faq/q1'), { q: 'x' }));
  });
});

describe('Profils (users) : personne ne peut s’attribuer un rôle', () => {
  it('lecture : son propre profil ; le Super Administrateur lit tous les profils ; aucun autre', async () => {
    await assertSucceeds(getDoc(doc(as('stuA'), 'users/stuA')));
    await assertFails(getDoc(doc(as('stuA'), 'users/su')));
    await assertFails(getDoc(doc(as('prof1'), 'users/stuA')));
    await assertSucceeds(getDoc(doc(as('su'), 'users/stuA')));
    await assertFails(getDoc(doc(anon(), 'users/su')));
  });
  it('aucune écriture depuis le navigateur', async () => {
    for (const u of ['su', 'stuA', 'prof1', 'sa']) {
      await assertFails(setDoc(doc(as(u), 'users/' + u), { role: 'superadmin' }));
      await assertFails(updateDoc(doc(as(u), 'users/stuA'), { role: 'superadmin' }));
      await assertFails(setDoc(doc(as(u), 'users/nouveau'), { role: 'prof' }));
    }
  });
  it('profil ASCA : un utilisateur ne peut pas modifier son propre rôle ni se réactiver', async () => {
    await assertFails(updateDoc(doc(as('sv'), 'asca-users/sv'), { role: 'admin_asca' }));
    await assertFails(updateDoc(doc(as('rc'), 'asca-users/rc'), { actif: true, role: 'surveillant' }));
    await assertFails(updateDoc(doc(as('sa'), 'asca-users/rc'), { actif: false }));
  });
});

describe('Fiches élèves (students) : un élève ne voit que la sienne ; création et activation réservées aux Cloud Functions', () => {
  it('lecture : sa fiche seulement ; le Super Administrateur lit toutes les fiches', async () => {
    await assertSucceeds(getDoc(doc(as('stuA'), 'students/stuA')));
    await assertFails(getDoc(doc(as('stuA'), 'students/stuB')));
    await assertFails(getDocs(collection(as('stuA'), 'students')));
    await assertFails(getDoc(doc(as('prof1'), 'students/stuA')));
    await assertFails(getDoc(doc(as('sa'), 'students/stuA')));
    await assertSucceeds(getDocs(collection(as('su'), 'students')));
  });
  it('le Super Administrateur complète une fiche mais ne crée, ne supprime ni ne (dés)active', async () => {
    await assertSucceeds(updateDoc(doc(as('su'), 'students/stuA'), { classe: 'Terminale S2' }));
    await assertFails(updateDoc(doc(as('su'), 'students/stuA'), { actif: false }));
    await assertFails(updateDoc(doc(as('su'), 'students/stuA'), { uid: 'autre' }));
    await assertFails(setDoc(doc(as('su'), 'students/nouveau'), { nom: 'N', actif: true }));
    await assertFails(deleteDoc(doc(as('su'), 'students/stuA')));
  });
  it('un élève ne modifie ni sa fiche ni celle d’un autre', async () => {
    await assertFails(updateDoc(doc(as('stuA'), 'students/stuA'), { classe: 'X' }));
    await assertFails(updateDoc(doc(as('stuA'), 'students/stuB'), { classe: 'X' }));
    await assertFails(setDoc(doc(as('prof1'), 'students/stuA'), { nom: 'x' }));
  });
});

describe('Étanchéité entre espaces', () => {
  it('un élève n’accède ni à l’administration, ni à ASCA privé', async () => {
    await assertFails(setDoc(doc(as('stuA'), 'config/site'), { nom: 'x' }));
    await assertFails(getDoc(doc(as('stuA'), 'asca-users/sa')));
    await assertFails(getDocs(collection(as('stuA'), 'asca-classes')));
    await assertFails(getDoc(doc(as('stuA'), 'config/asca')));
  });
  it('un professeur n’accède pas à l’espace ASCA privé ni aux fonctions d’administration', async () => {
    await assertFails(getDocs(collection(as('prof1'), 'asca-classes')));
    await assertFails(getDoc(doc(as('prof1'), 'asca-users/sa')));
    await assertFails(setDoc(doc(as('prof1'), 'config/site'), { nom: 'x' }));
    await assertFails(setDoc(doc(as('prof1'), 'asca-settings/evaluation'), { x: 1 }));
  });
  it('responsable de classe et surveillant ne modifient aucun compte', async () => {
    await assertFails(updateDoc(doc(as('rc'), 'asca-users/sv'), { actif: false }));
    await assertFails(updateDoc(doc(as('sv'), 'asca-users/rc'), { actif: false }));
    await assertFails(setDoc(doc(as('sv'), 'asca-users/new'), { role: 'admin_classe', cycle: 'lycee', actif: true }));
  });
  it('l’ancienne page publique ASCA (config/asca) n’est plus exposée au public', async () => {
    await assertFails(getDoc(doc(anon(), 'config/asca')));
    await assertSucceeds(getDoc(doc(anon(), 'config/site')));
  });
});

describe('Session : compte désactivé et jeton périmé refusés IMMÉDIATEMENT (sans attendre l’expiration du jeton)', () => {
  const seed = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
  const ctxWith = (uid, claims) => env.authenticatedContext(uid, claims).firestore();
  it('un compte désactivé (actif = false) ne lit plus rien, même avec un jeton encore valide', async () => {
    await seed(async (d) => { await setDoc(doc(d, 'users/stuOff'), { role: 'eleve' }); await setDoc(doc(d, 'students/stuOff'), { nom: 'O', actif: true, uid: 'stuOff' }); await setDoc(doc(d, 'comptes/stuOff'), { uid: 'stuOff', role: 'ELEVE', actif: false, securityVersion: 3 }); await setDoc(doc(d, 'albums/al1'), { nom: 'A' }); });
    const c = () => ctxWith('stuOff', { sv: 3 });
    await assertFails(getDoc(doc(c(), 'students/stuOff')));
    await assertFails(getDoc(doc(c(), 'albums/al1')));
    await assertFails(getDoc(doc(c(), 'users/stuOff')));
    await assertSucceeds(getDoc(doc(c(), 'comptes/stuOff')));     // il peut lire son état (pour se déconnecter côté client)
  });
  it('un jeton dont la version de session est périmée est refusé (PIN modifié, compte réactivé, nouvel identifiant…)', async () => {
    await seed(async (d) => { await setDoc(doc(d, 'users/stuV'), { role: 'eleve' }); await setDoc(doc(d, 'students/stuV'), { nom: 'V', actif: true, uid: 'stuV' }); await setDoc(doc(d, 'comptes/stuV'), { uid: 'stuV', role: 'ELEVE', actif: true, securityVersion: 5 }); await setDoc(doc(d, 'albums/al1'), { nom: 'A' }); });
    await assertSucceeds(getDoc(doc(ctxWith('stuV', { sv: 5 }), 'albums/al1')));
    await assertFails(getDoc(doc(ctxWith('stuV', { sv: 4 }), 'albums/al1')));
    await assertFails(getDoc(doc(ctxWith('stuV', {}), 'albums/al1')));                     // jeton sans version (ancienne session)
    await assertFails(getDoc(doc(ctxWith('stuV', { sv: 6 }), 'albums/al1')));              // version « future » : jamais acceptée
  });
  it('un compte sans registre (comptes/{uid}) — ancien compte non migré — n’a aucun accès authentifié', async () => {
    await seed(async (d) => { await setDoc(doc(d, 'users/ancien'), { role: 'superadmin' }); });
    await assertFails(getDoc(doc(ctxWith('ancien', { sv: 1 }), 'users/ancien')));
    await assertFails(setDoc(doc(ctxWith('ancien', { sv: 1 }), 'faq/x'), { q: 'y' }));
  });
  it('un compte privilégié désactivé perd ses droits d’écriture sur le champ (Super Administrateur)', async () => {
    await seed(async (d) => { await setDoc(doc(d, 'users/su2'), { role: 'superadmin' }); await setDoc(doc(d, 'comptes/su2'), { uid: 'su2', role: 'SUPER_ADMIN', actif: true, securityVersion: 2 }); });
    await assertSucceeds(setDoc(doc(ctxWith('su2', { sv: 2 }), 'faq/x'), { q: 'y' }));
    await seed(async (d) => { await setDoc(doc(d, 'comptes/su2'), { actif: false }, { merge: true }); });
    await assertFails(setDoc(doc(ctxWith('su2', { sv: 2 }), 'faq/x'), { q: 'z' }));
  });
});

describe('Historique personnel (auth-journal) et champs de sécurité', () => {
  const seed = (fn) => env.withSecurityRulesDisabled(async (ctx) => fn(ctx.firestore()));
  it('chacun lit les événements de SON compte (connexions, PIN), jamais ceux d’un autre ; le Super Administrateur lit tout', async () => {
    await seed(async (d) => { await setDoc(doc(d, 'auth-journal/m1'), { action: 'connexion', targetUid: 'stuA', level: 'info' }); await setDoc(doc(d, 'auth-journal/m2'), { action: 'alerte.verrouillage', targetUid: 'stuB', level: 'alert' }); });
    await assertSucceeds(getDocs(query(collection(as('stuA'), 'auth-journal'), where('targetUid', '==', 'stuA'))));
    await assertFails(getDocs(query(collection(as('stuA'), 'auth-journal'), where('targetUid', '==', 'stuB'))));
    await assertFails(getDocs(collection(as('stuA'), 'auth-journal')));
    await assertSucceeds(getDocs(collection(as('su'), 'auth-journal')));
  });
  it('aucun champ de sécurité du registre ne se modifie depuis le navigateur', async () => {
    for (const f of [{ securityVersion: 99 }, { actif: true }, { lockEpoch: 0 }, { reauthUntilMs: 9999999999999 }, { mustChange: false }, { identifiant: 'AAAAAAAA' }, { role: 'SUPER_ADMIN' }]) {
      await assertFails(updateDoc(doc(as('stuA'), 'comptes/stuA'), f));
      await assertFails(updateDoc(doc(as('su'), 'comptes/stuA'), f));
    }
  });
});
