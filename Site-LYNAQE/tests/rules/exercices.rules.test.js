/**
 * Règles Firestore — module « Exercices, devoirs et GTD » : professeurs, ciblage par classe / niveau / série,
 * publication programmée imposée par le serveur, brouillons, archivage, favoris, notifications.
 * Aucune remise numérique : on vérifie aussi qu'aucune écriture de copie/réponse/note n'est possible.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { seedSessions } = require('./lib/sessions');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs, serverTimestamp, Timestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const anon = () => env.unauthenticatedContext().firestore();
const as = (uid) => env.authenticatedContext(uid, { sv: 1 }).firestore();
const ts = serverTimestamp;
const past = (min = 60) => Timestamp.fromMillis(Date.now() - min * 60000);
const future = (min = 60) => Timestamp.fromMillis(Date.now() + min * 60000);
const bound = () => Timestamp.fromMillis(Date.now() - 30000);           // heure serveur estimée (marge de 30 s)

// Exercice valide (publié, classe Terminale S1) ; surcharges possibles
const strip = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));   // le SDK refuse les valeurs « undefined »
const EX = (o = {}) => strip({
  type: 'classe', titre: 'Étude des limites', consignes: 'Exercices 1 à 4 page 52.', matiere: 'Mathématiques', chapitre: 'Limites', infos: '',
  classes: ['Terminale S1'], cibleKeys: ['classe:Terminale S1'], dateRealisation: '2026-12-03', publishAt: past(60), status: 'publie',
  profUid: 'profA', profNom: 'M. Ba', documents: [], revision: 1, createdAt: ts(), updatedAt: ts(), ...o
});
const GTD = (o = {}) => EX({ type: 'gtd', classes: [], niveau: 'Terminale', serie: 'S1', cibleKeys: ['gtd:Terminale|S1'], seanceDate: '2026-12-05', dateRealisation: undefined, ...o });
const seed = (o) => strip({ ...o, createdAt: past(1000), updatedAt: past(1000) });
const KEYS = { TS1: 'classe:Terminale S1', G_TS1: 'gtd:Terminale|S1', G_P_ALL: 'gtd:Première|*' };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    const user = (id, role, extra = {}) => setDoc(doc(d, 'users/' + id), { role, ...extra });
    await user('su', 'superadmin'); await user('prov', 'proviseur'); await user('galerie', 'galerie');
    await user('profA', 'prof', { nom: 'M. Ba' }); await user('profB', 'prof', { nom: 'Mme Sow' }); await user('profNoNom', 'prof');
    const stu = async (id, extra, actif = true) => { await user(id, 'eleve'); await setDoc(doc(d, 'students/' + id), { nom: id, prenom: 'X', actif, ...extra }); };
    await stu('sTS1', { classe: 'Terminale S1', niveau: 'Lycée', niveauScolaire: 'Terminale', serie: 'S1' });
    await stu('sTS2', { classe: 'Terminale S2', niveau: 'Lycée', niveauScolaire: 'Terminale', serie: 'S2' });
    await stu('sP1',  { classe: 'Première S1', niveau: 'Lycée', niveauScolaire: 'Première', serie: 'S1' });
    await stu('sP2',  { classe: 'Première S2', niveau: 'Lycée', niveauScolaire: 'Première', serie: 'S2' });
    await stu('sSEC', { classe: 'Seconde A', niveau: 'Lycée', niveauScolaire: 'Seconde', serie: '' });
    await stu('sOff', { classe: 'Terminale S1', niveau: 'Lycée', niveauScolaire: 'Terminale', serie: 'S1' }, false);
    await stu('sNoNiv', { classe: 'Terminale S1', niveau: 'Lycée', serie: 'S1' });                          // niveau scolaire non renseigné
    const E = (id, o) => setDoc(doc(d, 'exercices/' + id), seed(o));
    await E('exC', EX());
    await E('exG1', GTD());
    await E('exGP', GTD({ niveau: 'Première', serie: '*', cibleKeys: ['gtd:Première|*'] }));
    await E('exFut', GTD({ status: 'programme', publishAt: future(60) }));
    await E('exDraft', EX({ status: 'brouillon', publishAt: undefined }));
    await E('exArch', EX({ status: 'archive', archivedAt: past(10) }));
    await E('exB', EX({ profUid: 'profB', profNom: 'Mme Sow', titre: 'Circuits', matiere: 'Physique' }));
    await E('exProg', GTD({ status: 'programme', publishAt: future(120), titre: 'Programmé', profUid: 'profA' }));
    await E('exDel1', EX({ status: 'brouillon', publishAt: undefined }));
    await E('exDel2', GTD({ status: 'programme', publishAt: future(300) }));
    await E('exDel3', EX());
    await E('exDel4', EX({ status: 'archive' }));
  });
  await seedSessions(env);   // registre de session (comptes/{uid}) pour chaque compte semé : le contrôle de session l'exige
});
after(async () => { if (env) await env.cleanup(); });

const gd = (db, id) => getDoc(doc(db, 'exercices/' + id));
const keyQuery = (db, key, b = bound()) => getDocs(query(collection(db, 'exercices'), where('cibleKeys', 'array-contains', key), where('publishAt', '<=', b)));

describe('SCÉNARIO 1 — exercice de classe : seuls les élèves de la classe y ont accès', () => {
  it('l’élève de Terminale S1 lit l’exercice de sa classe', () => assertSucceeds(gd(as('sTS1'), 'exC')));
  it('les élèves des autres classes et niveaux ne le lisent pas', async () => {
    for (const u of ['sTS2', 'sP1', 'sP2', 'sSEC']) await assertFails(gd(as(u), 'exC'));
  });
  it('un élève dont le niveau scolaire n’est pas renseigné reçoit encore les exercices de SA classe, mais aucun GTD', async () => {
    await assertSucceeds(gd(as('sNoNiv'), 'exC'));
    await assertFails(gd(as('sNoNiv'), 'exG1'));
  });
  it('un compte élève désactivé, un visiteur, un autre rôle d’administration : rien', async () => {
    await assertFails(gd(as('sOff'), 'exC'));
    await assertFails(gd(anon(), 'exC'));
    await assertFails(gd(as('galerie'), 'exC'));
  });
});

describe('SCÉNARIOS 2 et 3 — GTD : ciblage par niveau et par série', () => {
  it('GTD Terminale S1 : visible des seuls Terminale S1', async () => {
    await assertSucceeds(gd(as('sTS1'), 'exG1'));
    for (const u of ['sTS2', 'sP1', 'sP2', 'sSEC']) await assertFails(gd(as(u), 'exG1'));
  });
  it('GTD « toutes les séries » de Première : tous les élèves de Première, et eux seuls', async () => {
    await assertSucceeds(gd(as('sP1'), 'exGP')); await assertSucceeds(gd(as('sP2'), 'exGP'));
    for (const u of ['sTS1', 'sTS2', 'sSEC']) await assertFails(gd(as(u), 'exGP'));
  });
  it('un GTD d’un niveau sans série atteint tous les élèves de ce niveau', async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'exercices/exSec'), seed(GTD({ niveau: 'Seconde', serie: '*', cibleKeys: ['gtd:Seconde|*'] }))));
    await assertSucceeds(gd(as('sSEC'), 'exSec'));
    await assertFails(gd(as('sP1'), 'exSec'));
  });
});

describe('Publication programmée imposée par le serveur', () => {
  it('un exercice programmé dans le futur n’est PAS lisible par les élèves ciblés', async () => {
    await assertFails(gd(as('sTS1'), 'exFut'));
    await assertFails(gd(as('sTS1'), 'exProg'));
  });
  it('un brouillon n’est jamais lisible par un élève', () => assertFails(gd(as('sTS1'), 'exDraft')));
  it('quand l’heure de publication est passée, l’exercice devient lisible SANS aucune écriture', async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'exercices/exSoon'), seed(GTD({ status: 'programme', publishAt: Timestamp.fromMillis(Date.now() + 2500) }))));
    await assertFails(gd(as('sTS1'), 'exSoon'));
    await new Promise((r) => setTimeout(r, 3500));
    await assertSucceeds(gd(as('sTS1'), 'exSoon'));
  });
  it('un exercice archivé reste consultable (archives de l’élève)', () => assertSucceeds(gd(as('sTS1'), 'exArch')));
});

describe('Requêtes de liste de l’élève (les règles ne sont pas des filtres)', () => {
  it('par clé de classe + publication échue : les exercices publiés et archivés, pas le brouillon', async () => {
    const s = await assertSucceeds(keyQuery(as('sTS1'), KEYS.TS1));
    const ids = s.docs.map((x) => x.id).sort();
    for (const i of ['exArch', 'exB', 'exC']) if (!ids.includes(i)) throw new Error('manque ' + i + ' : ' + ids);
    if (ids.includes('exDraft')) throw new Error('brouillon renvoyé');
  });
  it('par clé GTD de sa série : la séance publiée, jamais la programmée', async () => {
    const s = await assertSucceeds(keyQuery(as('sTS1'), KEYS.G_TS1));
    const ids = s.docs.map((x) => x.id);
    if (!ids.includes('exG1') || ids.includes('exFut') || ids.includes('exProg')) throw new Error('GTD : ' + ids);
  });
  it('par clé GTD « toutes séries » de son niveau', async () => {
    await assertSucceeds(keyQuery(as('sP1'), KEYS.G_P_ALL));
    await assertSucceeds(keyQuery(as('sP2'), KEYS.G_P_ALL));
  });
  it('une clé qui n’est pas la sienne est refusée (autre série, autre niveau, autre classe)', async () => {
    await assertFails(keyQuery(as('sTS1'), 'gtd:Terminale|S2'));
    await assertFails(keyQuery(as('sTS1'), 'gtd:Première|*'));
    await assertFails(keyQuery(as('sTS2'), KEYS.TS1));
    await assertFails(keyQuery(as('sSEC'), KEYS.G_P_ALL));
  });
  it('sans borne de publication, ou avec une borne dans le futur (horloge en avance), la requête est refusée', async () => {
    await assertFails(getDocs(query(collection(as('sTS1'), 'exercices'), where('cibleKeys', 'array-contains', KEYS.TS1))));
    await assertFails(keyQuery(as('sTS1'), KEYS.TS1, future(5)));
  });
  it('lister toute la collection : refusé à l’élève, au visiteur et à un autre rôle', async () => {
    await assertFails(getDocs(collection(as('sTS1'), 'exercices')));
    await assertFails(getDocs(collection(anon(), 'exercices')));
    await assertFails(getDocs(collection(as('galerie'), 'exercices')));
  });
});

describe('Professeur : lecture', () => {
  it('lit les siens, brouillons et programmés compris (requête par auteur)', async () => {
    const s = await assertSucceeds(getDocs(query(collection(as('profA'), 'exercices'), where('profUid', '==', 'profA'))));
    const ids = s.docs.map((x) => x.id);
    for (const i of ['exDraft', 'exFut', 'exC']) if (!ids.includes(i)) throw new Error('manque ' + i);
    if (ids.includes('exB')) throw new Error('exercice d’un autre professeur renvoyé');
  });
  it('ne lit pas les exercices d’un autre professeur ni la collection entière', async () => {
    await assertFails(gd(as('profA'), 'exB'));
    await assertFails(getDocs(collection(as('profA'), 'exercices')));
    await assertFails(getDocs(query(collection(as('profA'), 'exercices'), where('profUid', '==', 'profB'))));
  });
  it('la direction (Super Administrateur) lit tout ; l’ancien rôle proviseur n’a plus aucun droit', async () => {
    await assertFails(gd(as('prov'), 'exDraft'))
    for (const u of ['su']) { await assertSucceeds(gd(as(u), 'exDraft')); await assertSucceeds(getDocs(collection(as(u), 'exercices'))); }
  });
});

describe('Professeur : création', () => {
  it('publie un exercice de classe immédiatement', () => assertSucceeds(setDoc(doc(as('profA'), 'exercices/n1'), EX({ publishAt: ts() }))));
  it('programme un exercice GTD pour une séance dans cinq jours (date de séance ≠ date de publication)', () =>
    assertSucceeds(setDoc(doc(as('profA'), 'exercices/n2'), GTD({ status: 'programme', publishAt: future(60), seanceDate: '2026-12-05' }))));
  it('enregistre un brouillon incomplet (sans publishAt)', () => assertSucceeds(setDoc(doc(as('profA'), 'exercices/n3'), EX({ status: 'brouillon', publishAt: undefined, consignes: '', cibleKeys: [] }))));
  it('un brouillon ne peut pas porter de date de publication (il serait lisible)', () => assertFails(setDoc(doc(as('profA'), 'exercices/x1'), EX({ status: 'brouillon' }))));
  it('un exercice diffusé sans date de publication est refusé', () => assertFails(setDoc(doc(as('profA'), 'exercices/x2'), EX({ publishAt: undefined }))));
  it('diffusé : matière, consignes, destinataires et date de séance GTD obligatoires', async () => {
    await assertFails(setDoc(doc(as('profA'), 'exercices/x3'), EX({ consignes: '' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x4'), EX({ matiere: '' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x5'), EX({ cibleKeys: [] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x6'), GTD({ seanceDate: '5 décembre' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x7'), GTD({ seanceDate: undefined })));
  });
  it('titre vide ou trop long, type inconnu, statut inconnu : refusés', async () => {
    await assertFails(setDoc(doc(as('profA'), 'exercices/x8'), EX({ titre: '' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x9'), EX({ titre: 'x'.repeat(151) })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x10'), EX({ type: 'devoir-maison' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x11'), EX({ status: 'corrige' })));
  });
  it('un professeur ne peut pas se faire passer pour un autre (uid, nom), ni forcer la révision ou l’horodatage', async () => {
    await assertFails(setDoc(doc(as('profA'), 'exercices/x12'), EX({ profUid: 'profB' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x13'), EX({ profNom: 'Mme Sow' })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x14'), EX({ revision: 5 })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/x15'), EX({ createdAt: past(5000) })));
    await assertFails(setDoc(doc(as('profNoNom'), 'exercices/x16'), EX({ profUid: 'profNoNom', profNom: '' })));
  });
  it('AUCUNE remise numérique : champs de copie, réponse, note ou correction refusés', async () => {
    for (const extra of [{ reponses: [] }, { copies: [] }, { note: 15 }, { correction: 'ok' }, { rendu: true }, { remises: {} }])
      await assertFails(setDoc(doc(as('profA'), 'exercices/x17'), EX(extra)));
  });
  it('pièces jointes : chemin dans le dossier du professeur, types et taille contrôlés, 8 au plus', async () => {
    const D = (o = {}) => ({ name: 'enonce.pdf', path: 'exercices/profA/d1/enonce.pdf', size: 12345, contentType: 'application/pdf', ...o });
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices/d1'), EX({ documents: [D(), D({ name: 'schema.png', path: 'exercices/profA/d1/schema.png', contentType: 'image/png' })] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d2'), EX({ documents: [D({ path: 'exercices/profA/AUTRE/enonce.pdf' })] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d3'), EX({ documents: [D({ path: 'exercices/profB/d3/enonce.pdf' })] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d4'), EX({ documents: [D({ contentType: 'application/x-msdownload' })] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d5'), EX({ documents: [D({ size: 99999999 })] })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d6'), EX({ documents: Array.from({ length: 9 }, () => D({ path: 'exercices/profA/d6/a.pdf' })) })));
    await assertFails(setDoc(doc(as('profA'), 'exercices/d7'), EX({ documents: [D({ path: 'exercices/profA/d7/a.pdf', url: 'https://x' })] })));
  });
  it('élève, administrateur d’un autre rôle, visiteur : aucune création', async () => {
    for (const u of ['sTS1', 'galerie']) await assertFails(setDoc(doc(as(u), 'exercices/x18'), EX({ profUid: u })));
    await assertFails(setDoc(doc(anon(), 'exercices/x19'), EX()));
  });
});

describe('SCÉNARIO 4 — modification, archivage, suppression', () => {
  const upd = (o) => ({ ...o, updatedAt: ts() });
  it('le propriétaire modifie un exercice publié : révision +1, modifiedAt = maintenant (les élèves en seront informés)', async () => {
    await assertSucceeds(updateDoc(doc(as('profA'), 'exercices/exG1'), upd({ seanceDate: '2026-12-08', revision: 2, modifiedAt: ts() })));
  });
  it('la révision doit avancer d’exactement 1 ; modifiedAt ne peut pas être antidaté', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exGP'), upd({ titre: 'x', revision: 1 })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exGP'), upd({ titre: 'x', revision: 3 })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exGP'), upd({ titre: 'x', revision: 2, modifiedAt: past(500) })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exGP'), { titre: 'x', revision: 2, updatedAt: past(5) }));
  });
  it('l’identité (auteur, type, création) est immuable', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exC'), upd({ revision: 2, profUid: 'profB' })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exC'), upd({ revision: 2, profNom: 'Autre' })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exC'), upd({ revision: 2, type: 'gtd', seanceDate: '2026-12-05' })));
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exC'), upd({ revision: 2, createdAt: past(1) })));
  });
  it('un autre professeur, un élève, la direction ne modifient pas', async () => {
    for (const u of ['profB', 'sTS1', 'su', 'prov', 'galerie']) await assertFails(updateDoc(doc(as(u), 'exercices/exC'), upd({ revision: 2, titre: 'Piraté' })));
  });
  it('archive sans rien supprimer ; l’exercice reste complet', async () => {
    await assertSucceeds(updateDoc(doc(as('profA'), 'exercices/exDel3'), upd({ status: 'archive', revision: 2, archivedAt: ts() })));
    const s = await getDoc(doc(as('su'), 'exercices/exDel3'));
    if (s.data().titre !== 'Étude des limites' || s.data().status !== 'archive') throw new Error('archivage destructif');
  });
  it('repasser un exercice publié en brouillon exige de retirer la date de publication (il n’est plus visible)', async () => {
    await assertFails(updateDoc(doc(as('profA'), 'exercices/exC'), upd({ status: 'brouillon', revision: 2 })));
  });
  it('suppression : brouillon et programmé futur par son auteur ; publié et archivé réservés à la direction', async () => {
    await assertSucceeds(deleteDoc(doc(as('profA'), 'exercices/exDel1')));
    await assertSucceeds(deleteDoc(doc(as('profA'), 'exercices/exDel2')));
    await assertFails(deleteDoc(doc(as('profA'), 'exercices/exC')));
    await assertFails(deleteDoc(doc(as('profA'), 'exercices/exDel4')));
    await assertFails(deleteDoc(doc(as('profB'), 'exercices/exProg')));
    await assertFails(deleteDoc(doc(as('sTS1'), 'exercices/exProg')));
    await assertSucceeds(deleteDoc(doc(as('su'), 'exercices/exDel4')));
  });
});

describe('Nouveautés (notifications calculées) et favoris', () => {
  it('chacun écrit sa dernière consultation (heure serveur) ; professeurs et élèves actifs seulement', async () => {
    await assertSucceeds(setDoc(doc(as('sTS1'), 'exercices-prefs/sTS1'), { lastSeen: ts() }));
    await assertSucceeds(setDoc(doc(as('profA'), 'exercices-prefs/profA'), { lastSeen: ts() }));
    await assertSucceeds(getDoc(doc(as('sTS1'), 'exercices-prefs/sTS1')));
  });
  it('refusé : heure choisie, champ en plus, compte d’un autre, élève désactivé, visiteur, rôle étranger', async () => {
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-prefs/sTS1'), { lastSeen: past(5) }));
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-prefs/sTS1'), { lastSeen: ts(), x: 1 }));
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-prefs/sTS2'), { lastSeen: ts() }));
    await assertFails(getDoc(doc(as('sTS2'), 'exercices-prefs/sTS1')));
    await assertFails(setDoc(doc(as('sOff'), 'exercices-prefs/sOff'), { lastSeen: ts() }));
    await assertFails(setDoc(doc(anon(), 'exercices-prefs/x'), { lastSeen: ts() }));
    await assertFails(setDoc(doc(as('galerie'), 'exercices-prefs/galerie'), { lastSeen: ts() }));
  });
  it('favoris : propres à l’élève, bornés à 300 identifiants', async () => {
    await assertSucceeds(setDoc(doc(as('sTS1'), 'exercices-favoris/sTS1'), { ids: ['exC', 'exG1'], updatedAt: ts() }));
    await assertSucceeds(getDoc(doc(as('sTS1'), 'exercices-favoris/sTS1')));
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-favoris/sTS1'), { ids: Array.from({ length: 301 }, (_, i) => 'e' + i), updatedAt: ts() }));
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-favoris/sTS1'), { ids: [1, 2], updatedAt: ts() }));
    await assertFails(setDoc(doc(as('sTS1'), 'exercices-favoris/sTS2'), { ids: [], updatedAt: ts() }));
    await assertFails(getDoc(doc(as('sTS2'), 'exercices-favoris/sTS1')));
    await assertFails(setDoc(doc(as('profA'), 'exercices-favoris/profA'), { ids: [], updatedAt: ts() }));
  });
});

describe('RÈGLE NON NÉGOCIABLE — aucune remise numérique, aucune note', () => {
  it('aucune collection ne permet à un élève de déposer une copie, une réponse ou un résultat', async () => {
    for (const col of ['remises', 'copies', 'reponses', 'rendus', 'devoirs-rendus', 'notes', 'corrections']) {
      await assertFails(setDoc(doc(as('sTS1'), col + '/x'), { uid: 'sTS1', fichier: 'copie.pdf' }));
      await assertFails(setDoc(doc(as('profA'), col + '/x'), { uid: 'sTS1', note: 12 }));
    }
  });
  it('pas de sous-collection de réponses sous un exercice', async () => {
    await assertFails(setDoc(doc(as('sTS1'), 'exercices/exC/remises/r1'), { fichier: 'copie.pdf' }));
    await assertFails(setDoc(doc(as('profA'), 'exercices/exC/reponses/r1'), { note: 10 }));
  });
});

describe('Non-régression de l’existant', () => {
  it('l’élève lit toujours son profil et ses GTD de groupe ; le professeur ne lit pas les profils d’élèves', async () => {
    await assertSucceeds(getDoc(doc(as('sTS1'), 'students/sTS1')));
    await assertFails(getDoc(doc(as('sTS1'), 'students/sTS2')));
    await assertFails(getDoc(doc(as('profA'), 'students/sTS1')));
  });
  it('le professeur n’a aucun droit d’administration du site (albums, groupes GTD, contacts)', async () => {
    await assertFails(getDocs(collection(as('profA'), 'albums')));
    await assertFails(setDoc(doc(as('profA'), 'albums/x'), { t: 1 }));
    await assertFails(getDocs(collection(as('profA'), 'gtd')));
    await assertFails(getDocs(collection(as('profA'), 'contacts')));
    await assertFails(setDoc(doc(as('profA'), 'config/site'), { nom: 'x' }));
    await assertFails(setDoc(doc(as('profA'), 'users/profA'), { role: 'superadmin' }));
  });
  it('un compte professeur ne se crée que par le Super Administrateur (jamais par un autre rôle, ni par soi-même)', async () => {
    await assertSucceeds(setDoc(doc(as('su'), 'users/profC'), { role: 'prof', actif: true, nom: 'M. Diop' }));
    await assertFails(setDoc(doc(as('prov'), 'users/profD'), { role: 'prof', nom: 'X' }));
    await assertFails(setDoc(doc(as('sTS1'), 'users/sTS1'), { role: 'prof', nom: 'X' }));
  });
});
