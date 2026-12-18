/**
 * Règles Firestore — Vie scolaire (GOSCO / ASCO).
 * Vérifie : affectation par le seul coordonnateur de l'organisation, étanchéité GOSCO/ASCO, aucune auto-attribution par un élève,
 * programmes annuels (ministre auteur seul), réunions/PV/présences (vice-présidents, PV finalisé avec révision tracée), messagerie
 * (participants seulement, lastRead propre), activités/informations (public = publiées et échues seulement), boîte à idées
 * (coordonnateur GOSCO, ASCO selon le droit accordé), fin de mandat = perte immédiate des droits, héritage (join-requests,
 * gosco-messages) en lecture seule, rôle `vie_scolaire` créable par le Super Administrateur seul.
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, setDoc, updateDoc, deleteDoc, addDoc, collection, getDocs, query, where, orderBy, limit, serverTimestamp, Timestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const now = () => serverTimestamp();
const past = () => Timestamp.fromMillis(Date.now() - 86400000);
const read = async (p) => { let out; await env.withSecurityRulesDisabled(async (c) => { out = (await getDoc(doc(c.firestore(), p))).data(); }); return out; };
const future = () => Timestamp.fromMillis(Date.now() + 7 * 86400000);

const membre = (org, uid, niveau, extra = {}) => ({ uid, orgId: org, nom: 'Élève ' + uid, prenom: uid, classe: 'T S1', serie: 'S1', fonction: 'Fonction ' + niveau, niveau, statut: 'actif', creePar: 'coordo', createdAt: now(), updatedAt: now(), ...extra });
const progData = (org, uid, extra = {}) => ({ uid, orgId: org, nom: 'Ministre ' + uid, titre: 'Programme', description: 'd', objectifs: 'o', activites: 'a', calendrier: 'c', dates: 'x', resultats: 'r', statut: 'en_cours', avancement: 20, createdAt: now(), updatedAt: now(), ...extra });
const reunion = (org, uid, extra = {}) => ({ orgId: org, titre: 'Réunion', date: Timestamp.fromMillis(Date.now()), lieu: 'Salle', ordreDuJour: '1. Point', presences: { m1: { nom: 'M1', statut: 'present' } }, compteRendu: 'CR', statut: 'brouillon', auteurUid: uid, auteurNom: 'VP', revision: 1, createdAt: now(), updatedAt: now(), ...extra });

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin', actif: true });
    await setDoc(doc(d, 'users/adm'), { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/coordo'), { role: 'vie_scolaire', actif: true, orgs: ['gosco', 'asco'] });
    await setDoc(doc(d, 'users/coordoG'), { role: 'vie_scolaire', actif: true, orgs: ['gosco'] });
    await setDoc(doc(d, 'users/coordoOff'), { role: 'vie_scolaire', actif: false, orgs: ['gosco', 'asco'] });
    for (const u of ['gPres', 'gVp1', 'gVp2', 'gMin', 'gMem', 'aPres', 'aVp1', 'aMin', 'libre', 'libre2', 'ancien', 'cible']) {
      await setDoc(doc(d, 'users/' + u), { role: 'eleve', actif: true });
      await setDoc(doc(d, 'students/' + u), { uid: u, nom: u, prenom: u, classe: 'T S1', serie: 'S1', actif: true });
    }
    await setDoc(doc(d, 'users/prof1'), { role: 'prof', actif: true });
    const M = (org, uid, niv, ex) => setDoc(doc(d, `vs-membres/${org}__${uid}`), { ...membre(org, uid, niv, ex), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await M('gosco', 'gPres', 'president'); await M('gosco', 'gVp1', 'vp1'); await M('gosco', 'gVp2', 'vp2');
    await M('gosco', 'gMin', 'ministre'); await M('gosco', 'gMem', 'autre'); await M('gosco', 'ancien', 'ministre', { statut: 'termine' });
    await M('asco', 'aPres', 'president'); await M('asco', 'aVp1', 'vp1'); await M('asco', 'aMin', 'ministre');
    await setDoc(doc(d, 'vs-organisations/gosco'), { nom: 'GOSCO' });
    await setDoc(doc(d, 'vs-organisations/asco'), { nom: 'ASCO', accesIdees: 'aucun' });
    await setDoc(doc(d, 'vs-programmes/gosco__gMin'), { ...progData('gosco', 'gMin'), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-programmes/asco__aMin'), { ...progData('asco', 'aMin'), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-reunions/rg1'), { ...reunion('gosco', 'gVp1'), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-reunions/rg1f'), { ...reunion('gosco', 'gVp1', { statut: 'finalise' }), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-reunions/ra1'), { ...reunion('asco', 'aVp1'), createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-conversations/cg1'), { orgId: 'gosco', type: 'groupe', titre: 'G', participants: ['coordo', 'gPres', 'gMin'], createdBy: 'coordo', createdAt: Timestamp.now(), lastMessageAt: Timestamp.now(), lastMessageBy: 'coordo', lastMessageText: 'hi', lastRead: { coordo: Timestamp.now() } });
    await setDoc(doc(d, 'vs-conversations/cg1/messages/m1'), { text: 'hi', senderId: 'coordo', senderName: 'Coordo', createdAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-conversations/ca1'), { orgId: 'asco', type: 'direct', participants: ['coordo', 'aMin'], createdBy: 'coordo', createdAt: Timestamp.now(), lastMessageAt: Timestamp.now(), lastMessageBy: 'coordo', lastMessageText: 'x', lastRead: {} });
    await setDoc(doc(d, 'vs-activites/pub'), { orgId: 'gosco', titre: 'Pub', statut: 'en_cours', publication: 'publie', publishAt: past(), auteurUid: 'coordo', createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-activites/prog'), { orgId: 'gosco', titre: 'Programmée', statut: 'a_venir', publication: 'publie', publishAt: future(), auteurUid: 'coordo', createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-activites/brouillon'), { orgId: 'asco', titre: 'Brouillon', statut: 'a_venir', publication: 'brouillon', publishAt: past(), auteurUid: 'coordo', createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'vs-infos/pub'), { orgId: 'asco', titre: 'Info', contenu: 'c', publication: 'publie', publishAt: past(), auteurUid: 'coordo', createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(d, 'idees/i1'), { texte: 'une idée', createdAt: Timestamp.now() });
    await setDoc(doc(d, 'join-requests/gMem__gosco'), { uid: 'gMem', status: 'rejected', type: 'gosco' });
    await setDoc(doc(d, 'memberships/gMem__gosco'), { uid: 'gMem', type: 'gosco', nom: 'x', role: 'Membre' });
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('rôle vie_scolaire (users)', () => {
  it('le Super Administrateur crée un coordonnateur avec orgs valides ; ni l’administration ni l’intéressé ne le peuvent', async () => {
    await assertSucceeds(setDoc(doc(as('su'), 'users/nouveau'), { role: 'vie_scolaire', actif: true, orgs: ['gosco', 'asco'] }));
    await assertFails(setDoc(doc(as('adm'), 'users/n2'), { role: 'vie_scolaire', actif: true, orgs: ['gosco'] }));
    await assertFails(setDoc(doc(as('su'), 'users/n3'), { role: 'vie_scolaire', actif: true, orgs: ['cantine'] }));
    await assertFails(setDoc(doc(as('su'), 'users/n4'), { role: 'vie_scolaire', actif: true }));
  });
  it('un coordonnateur ne peut pas modifier son propre profil (orgs / rôle)', async () => {
    await assertFails(updateDoc(doc(as('coordoG'), 'users/coordoG'), { orgs: ['gosco', 'asco'] }));
    await assertFails(updateDoc(doc(as('gVp1'), 'users/gVp1'), { role: 'vie_scolaire', orgs: ['gosco'] }));
  });
  it('le coordonnateur lit les fiches élèves (choix des élèves) ; un élève ne lit pas celles des autres', async () => {
    await assertSucceeds(getDoc(doc(as('coordo'), 'students/libre')));
    await assertSucceeds(getDocs(query(collection(as('coordo'), 'students'))));
    await assertFails(getDoc(doc(as('gMin'), 'students/libre')));
  });
});

describe('vs-membres — affectation', () => {
  it('le coordonnateur affecte un élève existant à SON organisation, avec fonction et niveau', async () => {
    await assertSucceeds(setDoc(doc(as('coordo'), 'vs-membres/gosco__libre'), membre('gosco', 'libre', 'ministre', { creePar: 'coordo' })));
    await assertSucceeds(setDoc(doc(as('coordoG'), 'vs-membres/gosco__cible'), membre('gosco', 'cible', 'autre', { creePar: 'coordoG' })));
  });
  it('un coordonnateur GOSCO seul ne touche jamais à l’ASCO', async () => {
    await assertFails(setDoc(doc(as('coordoG'), 'vs-membres/asco__cible'), membre('asco', 'cible', 'autre', { creePar: 'coordoG' })));
    await assertFails(updateDoc(doc(as('coordoG'), 'vs-membres/asco__aMin'), { fonction: 'X', updatedAt: now() }));
  });
  it('aucun élève ne peut s’attribuer un rôle, modifier le sien ou ajouter quelqu’un', async () => {
    await assertFails(setDoc(doc(as('libre2'), 'vs-membres/gosco__libre2'), membre('gosco', 'libre2', 'president', { creePar: 'libre2' })));
    await assertFails(setDoc(doc(as('cible'), 'vs-membres/asco__cible'), membre('asco', 'cible', 'president', { creePar: 'cible' })));
    await assertFails(updateDoc(doc(as('gMin'), 'vs-membres/gosco__gMin'), { niveau: 'president', updatedAt: now() }));
    await assertFails(updateDoc(doc(as('gMem'), 'vs-membres/gosco__gMem'), { fonction: 'Président', updatedAt: now() }));
    await assertFails(setDoc(doc(as('gPres'), 'vs-membres/gosco__ajout'), membre('gosco', 'ajout', 'autre', { creePar: 'gPres' })));   // un président n'affecte pas
    await assertFails(deleteDoc(doc(as('gPres'), 'vs-membres/gosco__gMem')));
  });
  it('affecter un identifiant sans fiche élève, ou un compte non-élève, est refusé', async () => {
    await assertFails(setDoc(doc(as('coordo'), 'vs-membres/gosco__fantome'), membre('gosco', 'fantome', 'autre', { creePar: 'coordo' })));
    await assertFails(setDoc(doc(as('coordo'), 'vs-membres/gosco__prof1'), membre('gosco', 'prof1', 'autre', { creePar: 'coordo' })));
  });
  it('identifiant incohérent, niveau inconnu ou champ inattendu : refusés', async () => {
    await assertFails(setDoc(doc(as('coordo'), 'vs-membres/gosco__gMem2'), membre('gosco', 'gMem', 'autre', { creePar: 'coordo' })));
    await assertFails(setDoc(doc(as('coordo'), 'vs-membres/gosco__ancien'), membre('gosco', 'ancien', 'roi', { creePar: 'coordo' })));
    await assertFails(setDoc(doc(as('coordo'), 'vs-membres/gosco__ancien'), membre('gosco', 'ancien', 'autre', { creePar: 'coordo', pirate: true })));
  });
  it('modifier la fonction / mettre fin au mandat ; uid et organisation immuables ; jamais de suppression', async () => {
    const cur = await read('vs-membres/gosco__gMem');
    await assertSucceeds(updateDoc(doc(as('coordo'), 'vs-membres/gosco__gMem'), { ...membre('gosco', 'gMem', 'ministre', { creePar: 'coordo' }), createdAt: cur.createdAt }));
    await assertSucceeds(updateDoc(doc(as('coordo'), 'vs-membres/gosco__gMem'), { ...membre('gosco', 'gMem', 'ministre', { creePar: 'coordo', statut: 'termine' }), createdAt: cur.createdAt }));
    await assertFails(updateDoc(doc(as('coordo'), 'vs-membres/gosco__gMem'), { ...membre('gosco', 'gMem', 'ministre', { creePar: 'coordo', uid: 'libre' }), createdAt: cur.createdAt }));
    await assertFails(deleteDoc(doc(as('coordo'), 'vs-membres/gosco__gMem')));
    await assertFails(deleteDoc(doc(as('su'), 'vs-membres/gosco__gMem')));
  });
  it('lecture : les membres lisent leur organisation, jamais l’autre ; un élève non membre rien', async () => {
    await assertSucceeds(getDocs(query(collection(as('gMin'), 'vs-membres'), where('orgId', '==', 'gosco'))));
    await assertFails(getDocs(query(collection(as('gMin'), 'vs-membres'), where('orgId', '==', 'asco'))));
    await assertSucceeds(getDoc(doc(as('gMin'), 'vs-membres/gosco__gMin')));
    await assertFails(getDoc(doc(as('gMin'), 'vs-membres/asco__aMin')));
    await assertFails(getDocs(query(collection(as('ancien'), 'vs-membres'), where('orgId', '==', 'gosco'))));
    await assertFails(getDocs(query(collection(as('cible'), 'vs-membres'), where('orgId', '==', 'asco'))));
    await assertSucceeds(getDocs(query(collection(as('coordo'), 'vs-membres'), where('orgId', '==', 'asco'))));
    await assertFails(getDocs(query(collection(as('coordoG'), 'vs-membres'), where('orgId', '==', 'asco'))));
    await assertFails(getDocs(query(collection(anon(), 'vs-membres'), where('orgId', '==', 'gosco'))));
  });
  it('historique du mandat : ajout seul par le coordonnateur de l’organisation', async () => {
    const h = { action: 'affectation', fonction: 'Ministre', niveau: 'ministre', statut: 'actif', by: 'coordo', byNom: 'Coordo', at: now() };
    await assertSucceeds(addDoc(collection(as('coordo'), 'vs-membres/gosco__gMin/historique'), h));
    await assertFails(addDoc(collection(as('gMin'), 'vs-membres/gosco__gMin/historique'), { ...h, by: 'gMin' }));
    await assertFails(addDoc(collection(as('coordoG'), 'vs-membres/asco__aMin/historique'), { ...h, by: 'coordoG' }));
    await assertSucceeds(getDocs(collection(as('gMin'), 'vs-membres/gosco__gMin/historique')));
    await assertFails(getDocs(collection(as('gPres'), 'vs-membres/gosco__gMin/historique')));
  });
  it('fin de mandat : tous les droits disparaissent immédiatement (le compte élève reste intact)', async () => {
    await assertFails(getDocs(query(collection(as('ancien'), 'vs-membres'), where('orgId', '==', 'gosco'))));
    await assertFails(setDoc(doc(as('ancien'), 'vs-programmes/gosco__ancien'), progData('gosco', 'ancien')));
    await assertSucceeds(getDoc(doc(as('ancien'), 'students/ancien')));
  });
});

describe('vs-programmes — programmes annuels des ministres', () => {
  it('le ministre crée puis met à jour SON programme', async () => {
    await assertSucceeds(updateDoc(doc(as('gMin'), 'vs-programmes/gosco__gMin'), { ...progData('gosco', 'gMin', { statut: 'partiel', avancement: 55 }), createdAt: (await read('vs-programmes/gosco__gMin')).createdAt }));
    await assertSucceeds(addDoc(collection(as('gMin'), 'vs-programmes/gosco__gMin/maj'), { statut: 'partiel', avancement: 55, commentaire: 'ok', by: 'gMin', byNom: 'Ministre', at: now() }));
  });
  it('un autre ministre, un membre simple, un VP ou le coordonnateur ne peuvent pas écrire ce programme', async () => {
    for (const u of ['gMem', 'gVp1', 'gPres', 'coordo', 'aMin', 'libre']) await assertFails(setDoc(doc(as(u), 'vs-programmes/gosco__gMin'), progData('gosco', 'gMin')));
    await assertFails(setDoc(doc(as('gMem'), 'vs-programmes/gosco__gMem'), progData('gosco', 'gMem')));          // pas ministre
    await assertFails(setDoc(doc(as('gMin'), 'vs-programmes/asco__gMin'), progData('asco', 'gMin')));            // autre organisation
    await assertFails(setDoc(doc(as('gMin'), 'vs-programmes/gosco__gMin'), progData('gosco', 'gMin', { avancement: 150 })));
    await assertFails(addDoc(collection(as('gVp1'), 'vs-programmes/gosco__gMin/maj'), { statut: 'en_cours', avancement: 1, by: 'gVp1', byNom: 'x', at: now() }));
  });
  it('lecture : auteur, coordonnateur, président et VP de l’organisation ; pas les autres', async () => {
    for (const u of ['gMin', 'coordo', 'gPres', 'gVp1', 'gVp2']) await assertSucceeds(getDoc(doc(as(u), 'vs-programmes/gosco__gMin')));
    await assertSucceeds(getDocs(query(collection(as('gPres'), 'vs-programmes'), where('orgId', '==', 'gosco'))));
    await assertSucceeds(getDocs(query(collection(as('coordo'), 'vs-programmes'), where('orgId', '==', 'asco'))));
    for (const u of ['gMem', 'aPres', 'aVp1', 'libre', 'coordoG']) await assertFails(getDoc(doc(as(u), 'vs-programmes/' + (u === 'coordoG' ? 'asco__aMin' : 'gosco__gMin'))));
    await assertFails(getDocs(query(collection(as('gPres'), 'vs-programmes'), where('orgId', '==', 'asco'))));
    await assertFails(getDocs(query(collection(as('gMin'), 'vs-programmes'), where('orgId', '==', 'gosco'))));        // un ministre ne liste pas les autres
    await assertSucceeds(getDocs(query(collection(as('gMin'), 'vs-programmes'), where('orgId', '==', 'gosco'), where('uid', '==', 'gMin'))));
  });
});

describe('vs-reunions — procès-verbaux et présences', () => {
  it('un vice-président crée un brouillon, puis le finalise ; les statuts de présence sont enregistrés', async () => {
    await assertSucceeds(setDoc(doc(as('gVp2'), 'vs-reunions/nouveau'), reunion('gosco', 'gVp2')));
    await assertSucceeds(updateDoc(doc(as('gVp2'), 'vs-reunions/nouveau'), { ...reunion('gosco', 'gVp2', { statut: 'finalise', revision: 2, presences: { m1: { nom: 'M1', statut: 'retard' } }, createdAt: (await read('vs-reunions/nouveau')).createdAt }) }));
  });
  it('ni un ministre, ni un membre, ni le président, ni le coordonnateur ne rédigent un PV ; ni un VP d’une autre organisation', async () => {
    for (const u of ['gMin', 'gMem', 'gPres', 'coordo', 'libre']) await assertFails(setDoc(doc(as(u), 'vs-reunions/x_' + u), reunion('gosco', u)));
    await assertFails(setDoc(doc(as('aVp1'), 'vs-reunions/x_cross'), reunion('gosco', 'aVp1')));
    await assertFails(setDoc(doc(as('gVp1'), 'vs-reunions/x_usurp'), reunion('gosco', 'gVp2')));         // auteur ≠ compte
  });
  it('lecture : auteur, président, coordonnateur de l’organisation, Super Admin ; pas l’autre VP, un ministre ni l’autre organisation', async () => {
    for (const u of ['gVp1', 'gPres', 'coordo', 'su']) await assertSucceeds(getDoc(doc(as(u), 'vs-reunions/rg1')));
    for (const u of ['gVp2', 'gMin', 'gMem', 'aPres', 'libre']) await assertFails(getDoc(doc(as(u), 'vs-reunions/rg1')));
    await assertFails(getDoc(doc(as('coordoG'), 'vs-reunions/ra1')));
    await assertSucceeds(getDocs(query(collection(as('coordo'), 'vs-reunions'), where('orgId', '==', 'gosco'))));
  });
  it('PV finalisé : modification sans copie de la version précédente refusée ; avec motif + révision tracée acceptée', async () => {
    const orig = await read('vs-reunions/rg1f');
    const modif = { ...reunion('gosco', 'gVp1', { statut: 'finalise', revision: 2, compteRendu: 'CR corrigé', motifModification: 'Faute de frappe', createdAt: orig.createdAt }) };
    await assertFails(updateDoc(doc(as('gVp1'), 'vs-reunions/rg1f'), modif));                              // pas de révision
    const db = as('gVp1'), { writeBatch } = require('firebase/firestore');
    const b = writeBatch(db);
    b.set(doc(db, 'vs-reunions/rg1f/revisions/1'), { ...orig, by: 'gVp1', at: now() });
    b.update(doc(db, 'vs-reunions/rg1f'), modif);
    await assertSucceeds(b.commit());
  });
  it('PV finalisé : retour au brouillon, suppression et modification par un autre : refusés', async () => {
    const cur = await read('vs-reunions/rg1f');
    await assertFails(deleteDoc(doc(as('gVp1'), 'vs-reunions/rg1f')));
    await assertFails(deleteDoc(doc(as('coordo'), 'vs-reunions/rg1f')));
    await assertFails(updateDoc(doc(as('gVp2'), 'vs-reunions/rg1f'), { ...reunion('gosco', 'gVp1', { statut: 'finalise', revision: cur.revision + 1, createdAt: cur.createdAt }) }));
    await assertFails(updateDoc(doc(as('gVp1'), 'vs-reunions/rg1f'), { ...reunion('gosco', 'gVp1', { statut: 'brouillon', revision: cur.revision + 1, createdAt: cur.createdAt }) }));
  });
  it('un brouillon peut être supprimé par son auteur seulement', async () => {
    await assertFails(deleteDoc(doc(as('gPres'), 'vs-reunions/rg1')));
    await assertSucceeds(deleteDoc(doc(as('gVp1'), 'vs-reunions/rg1')));
  });
});

describe('vs-conversations — messagerie', () => {
  it('le coordonnateur crée une conversation de groupe et une conversation directe dans son organisation', async () => {
    const base = { orgId: 'gosco', createdBy: 'coordo', createdAt: now(), lastMessageAt: now(), lastMessageBy: 'coordo', lastMessageText: 'Bonjour', lastRead: {}, noms: {} };
    await assertSucceeds(setDoc(doc(as('coordo'), 'vs-conversations/n1'), { ...base, type: 'groupe', titre: 'Tous', participants: ['coordo', 'gPres', 'gMin', 'gMem'] }));
    await assertSucceeds(setDoc(doc(as('coordo'), 'vs-conversations/n2'), { ...base, type: 'direct', participants: ['coordo', 'gMin'] }));
    await assertSucceeds(setDoc(doc(as('gPres'), 'vs-conversations/n3'), { ...base, createdBy: 'gPres', lastMessageBy: 'gPres', type: 'direct', participants: ['gPres', 'gMin'] }));
  });
  it('un ministre, un VP ou un élève non membre ne créent pas de conversation ; ni dans l’autre organisation', async () => {
    const base = { orgId: 'gosco', type: 'direct', createdAt: now(), lastMessageAt: now(), lastRead: {}, noms: {} };
    await assertFails(setDoc(doc(as('gMin'), 'vs-conversations/z1'), { ...base, createdBy: 'gMin', lastMessageBy: 'gMin', participants: ['gMin', 'gPres'] }));
    await assertFails(setDoc(doc(as('gVp1'), 'vs-conversations/z2'), { ...base, createdBy: 'gVp1', lastMessageBy: 'gVp1', participants: ['gVp1', 'gPres'] }));
    await assertFails(setDoc(doc(as('coordoG'), 'vs-conversations/z3'), { ...base, orgId: 'asco', createdBy: 'coordoG', lastMessageBy: 'coordoG', participants: ['coordoG', 'aMin'] }));
  });
  it('seuls les participants lisent la conversation et ses messages ; jamais l’autre organisation ni le Super Admin', async () => {
    for (const u of ['coordo', 'gPres', 'gMin']) { await assertSucceeds(getDoc(doc(as(u), 'vs-conversations/cg1'))); await assertSucceeds(getDoc(doc(as(u), 'vs-conversations/cg1/messages/m1'))); }
    for (const u of ['gMem', 'gVp1', 'aMin', 'libre', 'su', 'coordoG']) { await assertFails(getDoc(doc(as(u), 'vs-conversations/cg1'))); await assertFails(getDoc(doc(as(u), 'vs-conversations/cg1/messages/m1'))); }
    await assertSucceeds(getDocs(query(collection(as('gMin'), 'vs-conversations'), where('orgId', '==', 'gosco'), where('participants', 'array-contains', 'gMin'))));
    await assertFails(getDocs(query(collection(as('gMin'), 'vs-conversations'), where('orgId', '==', 'asco'), where('participants', 'array-contains', 'gMin'))));
    await assertFails(getDocs(collection(as('gMin'), 'vs-conversations')));
  });
  it('un participant répond (message + aperçu) ; un non-participant ne peut pas écrire ; messages immuables', async () => {
    await assertSucceeds(addDoc(collection(as('gMin'), 'vs-conversations/cg1/messages'), { text: 'Bien reçu', senderId: 'gMin', senderName: 'Ministre', createdAt: now() }));
    await assertSucceeds(updateDoc(doc(as('gMin'), 'vs-conversations/cg1'), { lastMessageAt: now(), lastMessageBy: 'gMin', lastMessageText: 'Bien reçu' }));
    await assertFails(addDoc(collection(as('gMem'), 'vs-conversations/cg1/messages'), { text: 'intrus', senderId: 'gMem', senderName: 'x', createdAt: now() }));
    await assertFails(addDoc(collection(as('gMin'), 'vs-conversations/cg1/messages'), { text: 'usurpation', senderId: 'gPres', senderName: 'x', createdAt: now() }));
    await assertFails(updateDoc(doc(as('gMin'), 'vs-conversations/cg1/messages/m1'), { text: 'modifié' }));
    await assertFails(deleteDoc(doc(as('coordo'), 'vs-conversations/cg1/messages/m1')));
  });
  it('lu / non lu : chacun ne marque lu que pour LUI-MÊME ; participants et organisation immuables', async () => {
    const cur = await read('vs-conversations/cg1');
    await assertSucceeds(updateDoc(doc(as('gMin'), 'vs-conversations/cg1'), { lastRead: { ...cur.lastRead, gMin: now() } }));
    await assertFails(updateDoc(doc(as('gMin'), 'vs-conversations/cg1'), { lastRead: { ...cur.lastRead, gPres: now() } }));
    await assertFails(updateDoc(doc(as('gMin'), 'vs-conversations/cg1'), { participants: ['coordo', 'gPres', 'gMin', 'libre'] }));
    await assertFails(updateDoc(doc(as('gMin'), 'vs-conversations/cg1'), { orgId: 'asco' }));
  });
  it('un membre dont le mandat a pris fin ne lit plus ses conversations', async () => {
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'vs-conversations/cold'), { orgId: 'gosco', type: 'direct', participants: ['coordo', 'ancien'], createdBy: 'coordo', createdAt: Timestamp.now(), lastMessageAt: Timestamp.now(), lastMessageBy: 'coordo', lastRead: {} }));
    await assertFails(getDoc(doc(as('ancien'), 'vs-conversations/cold')));
  });
});

describe('activités et informations — publication', () => {
  const act = (org, over = {}) => ({ orgId: org, titre: 'Activité', description: 'd', dateDebut: Timestamp.now(), dateFin: Timestamp.now(), lieu: 'Cour', responsable: 'R', statut: 'a_venir', publication: 'brouillon', publishAt: Timestamp.now(), auteurUid: 'coordo', createdAt: now(), updatedAt: now(), ...over });
  it('le public ne lit que le publié et échu ; jamais brouillon, retiré ni programmé', async () => {
    await assertSucceeds(getDocs(query(collection(anon(), 'vs-activites'), where('publication', '==', 'publie'), where('publishAt', '<=', Timestamp.now()))));
    await assertSucceeds(getDocs(query(collection(anon(), 'vs-activites'), where('publication', '==', 'publie'), where('publishAt', '<=', Timestamp.now()), orderBy('publishAt', 'desc'), limit(100))));   // requête exacte de la page publique
    await assertSucceeds(getDoc(doc(anon(), 'vs-activites/pub')));
    await assertFails(getDoc(doc(anon(), 'vs-activites/prog')));
    await assertFails(getDoc(doc(anon(), 'vs-activites/brouillon')));
    await assertFails(getDocs(collection(anon(), 'vs-activites')));
    await assertSucceeds(getDoc(doc(anon(), 'vs-infos/pub')));
    await assertSucceeds(getDoc(doc(anon(), 'vs-organisations/gosco')));
  });
  it('le coordonnateur et le président de l’organisation créent, modifient et retirent ; ni VP, ministre, membre ni l’autre organisation', async () => {
    await assertSucceeds(setDoc(doc(as('coordo'), 'vs-activites/n1'), act('gosco')));
    await assertSucceeds(setDoc(doc(as('gPres'), 'vs-activites/n2'), act('gosco', { auteurUid: 'gPres', publication: 'publie' })));
    await assertSucceeds(setDoc(doc(as('aPres'), 'vs-infos/n3'), { orgId: 'asco', titre: 'I', contenu: 'c', publication: 'publie', publishAt: Timestamp.now(), auteurUid: 'aPres', createdAt: now(), updatedAt: now() }));
    for (const u of ['gVp1', 'gMin', 'gMem', 'libre']) await assertFails(setDoc(doc(as(u), 'vs-activites/x_' + u), act('gosco', { auteurUid: u })));
    await assertFails(setDoc(doc(as('gPres'), 'vs-activites/x_cross'), act('asco', { auteurUid: 'gPres' })));
    await assertFails(setDoc(doc(as('coordoG'), 'vs-infos/x_cross'), { orgId: 'asco', titre: 'I', publication: 'publie', publishAt: Timestamp.now(), auteurUid: 'coordoG', createdAt: now(), updatedAt: now() }));
  });
  it('un brouillon est lisible par la direction de SON organisation seulement', async () => {
    await assertSucceeds(getDoc(doc(as('coordo'), 'vs-activites/brouillon')));
    await assertSucceeds(getDoc(doc(as('aPres'), 'vs-activites/brouillon')));
    await assertFails(getDoc(doc(as('gPres'), 'vs-activites/brouillon')));
    await assertFails(getDoc(doc(as('coordoG'), 'vs-activites/brouillon')));
    await assertFails(getDoc(doc(as('gMin'), 'vs-activites/brouillon')));
  });
  it('statut d’activité inconnu et publication inconnue refusés', async () => {
    await assertFails(setDoc(doc(as('coordo'), 'vs-activites/b1'), act('gosco', { statut: 'bientot' })));
    await assertFails(setDoc(doc(as('coordo'), 'vs-activites/b2'), act('gosco', { publication: 'secret' })));
  });
});

describe('boîte à idées', () => {
  it('lecture : Super Admin et coordonnateur GOSCO ; ASCO seulement avec le droit accordé ; jamais un élève ni un président', async () => {
    await assertSucceeds(getDoc(doc(as('su'), 'idees/i1')));
    await assertSucceeds(getDoc(doc(as('coordoG'), 'idees/i1')));
    await assertFails(getDoc(doc(as('gPres'), 'idees/i1')));
    await assertFails(getDoc(doc(as('libre'), 'idees/i1')));
    await assertFails(getDoc(doc(as('coordoOff'), 'idees/i1')));
    await env.withSecurityRulesDisabled(async (c) => setDoc(doc(c.firestore(), 'users/coordoA'), { role: 'vie_scolaire', actif: true, orgs: ['asco'] }));
    await assertFails(getDoc(doc(as('coordoA'), 'idees/i1')));
    await assertFails(updateDoc(doc(as('coordoG'), 'vs-organisations/asco'), { accesIdees: 'gestion' }));          // seul le Super Admin accorde
    await assertFails(updateDoc(doc(as('coordoA'), 'vs-organisations/asco'), { accesIdees: 'gestion' }));
    await assertSucceeds(updateDoc(doc(as('su'), 'vs-organisations/asco'), { accesIdees: 'lecture' }));
    await assertSucceeds(getDoc(doc(as('coordoA'), 'idees/i1')));
    await assertFails(updateDoc(doc(as('coordoA'), 'idees/i1'), { statut: 'traitee' }));                          // lecture seulement
    await assertSucceeds(updateDoc(doc(as('su'), 'vs-organisations/asco'), { accesIdees: 'gestion' }));
    await assertSucceeds(updateDoc(doc(as('coordoA'), 'idees/i1'), { statut: 'en_cours', traitePar: 'coordoA' }));
  });
  it('traitement : le coordonnateur GOSCO ne modifie que le suivi, jamais le contenu ; un élève envoie mais ne relit pas', async () => {
    await assertSucceeds(updateDoc(doc(as('coordoG'), 'idees/i1'), { statut: 'traitee', traitePar: 'coordoG', traiteLe: now(), note: 'Étudié' }));
    await assertFails(updateDoc(doc(as('coordoG'), 'idees/i1'), { texte: 'falsifié' }));
    await assertFails(updateDoc(doc(as('coordoG'), 'idees/i1'), { statut: 'inconnu' }));
    await assertFails(deleteDoc(doc(as('coordoG'), 'idees/i1')));
    await assertSucceeds(addDoc(collection(as('libre'), 'idees'), { texte: 'nouvelle idée', createdAt: now() }));
  });
  it('ouverture / fermeture : coordonnateur GOSCO, administration, Super Admin ; pas l’ASCO seul ni un élève', async () => {
    await assertSucceeds(setDoc(doc(as('coordoG'), 'config/boite'), { ouverte: true }));
    await assertSucceeds(setDoc(doc(as('su'), 'config/boite'), { ouverte: false }));
    await assertSucceeds(setDoc(doc(as('adm'), 'config/boite'), { ouverte: true }));
    await assertFails(setDoc(doc(as('coordoA'), 'config/boite'), { ouverte: true }));
    await assertFails(setDoc(doc(as('gPres'), 'config/boite'), { ouverte: true }));
    await assertSucceeds(getDoc(doc(anon(), 'config/boite')));
  });
});

describe('héritage et non-régression', () => {
  it('les élèves ne peuvent plus demander à rejoindre le GOSCO ; l’historique reste lisible', async () => {
    await assertFails(setDoc(doc(as('libre'), 'join-requests/libre__gosco'), { uid: 'libre', status: 'pending', type: 'gosco', nom: 'x' }));
    await assertFails(updateDoc(doc(as('gMem'), 'join-requests/gMem__gosco'), { status: 'pending' }));
    await assertSucceeds(getDoc(doc(as('gMem'), 'join-requests/gMem__gosco')));
    await assertSucceeds(getDoc(doc(as('gMem'), 'memberships/gMem__gosco')));
  });
  it('l’ancien salon gosco-messages est en lecture seule', async () => {
    await assertFails(addDoc(collection(as('gMem'), 'gosco-messages'), { message: 'x', senderId: 'gMem', senderName: 'x', senderRole: 'Membre', createdAt: now() }));
  });
  it('les règles ASCA et les autres rôles ne changent pas (un coordonnateur n’a aucun droit ASCA ni administration)', async () => {
    await assertFails(getDoc(doc(as('coordo'), 'asca-users/su')));
    await assertFails(setDoc(doc(as('coordo'), 'palmares/x'), { a: 1 }));
    await assertFails(setDoc(doc(as('coordo'), 'users/coordo2'), { role: 'eleve', actif: true }));
    await assertFails(setDoc(doc(as('gPres'), 'vs-organisations/gosco'), { nom: 'pirate' }));
    await assertSucceeds(setDoc(doc(as('coordo'), 'vs-organisations/gosco'), { nom: 'GOSCO', presentation: 'Gouvernement scolaire' }));
    await assertFails(setDoc(doc(as('coordoG'), 'vs-organisations/asco'), { nom: 'ASCO', presentation: 'x' }));
  });
});
