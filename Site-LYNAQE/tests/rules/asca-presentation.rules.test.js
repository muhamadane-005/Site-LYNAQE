/**
 * Règles Firestore + Storage — page publique « Présentation » de l'ASCA (rôle users.role « asca_contenu » = Superadministrateur ASCA).
 * Vérifie : lecture publique de la SEULE version publiée, brouillon réservé au Superadministrateur ASCA, écriture et publication
 * refusées à tous les autres rôles (Super Administrateur général, administration, Administrateur ASCA, surveillant, élève, professeur,
 * vie scolaire, visiteur, compte désactivé), validité du contenu, version qui croît d'un cran, aucune suppression, étanchéité
 * (le rôle n'a aucun droit sur le reste d'ASCA ni sur les autres collections), création du rôle par le Super Administrateur seul,
 * images (Storage) : lecture publique, téléversement réservé au même rôle.
 * Exécution : firebase emulators:exec --only firestore,storage --project demo-lynaqe "node --test --test-concurrency=1 tests/rules/asca-presentation.rules.test.js"
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, collection, setDoc, updateDoc, deleteDoc, serverTimestamp } = require('firebase/firestore');
const { ref, uploadBytes, getBytes, deleteObject } = require('firebase/storage');

const FS_RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
const ST_RULES = fs.readFileSync(path.resolve(__dirname, '../../storage.rules'), 'utf8');
let env;
const fsAs = (uid) => env.authenticatedContext(uid).firestore();
const fsAnon = () => env.unauthenticatedContext().firestore();
const stAs = (uid) => env.authenticatedContext(uid).storage();
const stAnon = () => env.unauthenticatedContext().storage();
const PNG = { contentType: 'image/png' };
const bytes = (n = 16) => new Uint8Array(n);

const contenu = (extra = {}) => ({ titre: 'Le programme ASCA', sections: [{ id: 's1', titre: '', blocs: [{ id: 'b1', type: 'paragraphe', texte: 'Bonjour' }] }], ...extra });
const brouillon = (o = {}) => ({ contenu: contenu(), updatedAt: serverTimestamp(), updatedBy: 'cont', ...o });
const publie = (v, o = {}) => ({ contenu: contenu(), version: v, publieLe: serverTimestamp(), publiePar: 'cont', ...o });
const peek = async (p) => { let out; await env.withSecurityRulesDisabled(async (c) => { out = (await getDoc(doc(c.firestore(), p))).data(); }); return out; };

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: FS_RULES }, storage: { rules: ST_RULES } });
  await env.clearFirestore(); await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'), { role: 'superadmin', actif: true });
    await setDoc(doc(d, 'users/adm'), { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/cont'), { role: 'asca_contenu', actif: true });
    await setDoc(doc(d, 'users/contOff'), { role: 'asca_contenu', actif: false });
    await setDoc(doc(d, 'users/aAdm'), { role: 'asca', actif: true });
    await setDoc(doc(d, 'asca-users/aAdm'), { role: 'admin_asca', actif: true, nom: 'Admin ASCA' });
    await setDoc(doc(d, 'users/aSurv'), { role: 'asca', actif: true });
    await setDoc(doc(d, 'asca-users/aSurv'), { role: 'surveillant', actif: true, cycle: 'lycee' });
    await setDoc(doc(d, 'users/elv'), { role: 'eleve', actif: true });
    await setDoc(doc(d, 'students/elv'), { uid: 'elv', actif: true, classe: 'T S1' });
    await setDoc(doc(d, 'users/prof'), { role: 'prof', actif: true });
    await setDoc(doc(d, 'users/vs'), { role: 'vie_scolaire', actif: true, orgs: ['gosco'] });
    await setDoc(doc(d, 'users/sansProfilAsca'), { role: 'eleve', actif: true });
    // État initial : une version publiée (v1) et un brouillon plus récent
    await setDoc(doc(d, 'asca-presentation/publie'), { contenu: contenu({ titre: 'Publié v1' }), version: 1, publieLe: new Date(), publiePar: 'cont' });
    await setDoc(doc(d, 'asca-presentation/brouillon'), { contenu: contenu({ titre: 'Brouillon secret' }), updatedAt: new Date(), updatedBy: 'cont' });
    // Données ASCA existantes qui doivent rester hors de portée du nouveau rôle
    await setDoc(doc(d, 'asca-classes/c1'), { nom: 'T S1', cycle: 'lycee' });
    await setDoc(doc(d, 'asca-settings/criteres'), { x: 1 });
    await setDoc(doc(d, 'asca-calendar/e1'), { titre: 'Événement', cycle: 'all' });
    await setDoc(doc(d, 'config/site'), { nom: 'LYNAQE' });
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('Lecture : les visiteurs ne voient que la version publiée', () => {
  it('un visiteur anonyme lit la version publiée', async () => {
    const s = await assertSucceeds(getDoc(doc(fsAnon(), 'asca-presentation/publie')));
    if (s.data().titre === undefined && s.data().contenu.titre !== 'Publié v1') throw new Error('contenu inattendu');
  });
  it('un visiteur anonyme ne lit JAMAIS le brouillon', async () => { await assertFails(getDoc(doc(fsAnon(), 'asca-presentation/brouillon'))); });
  it('aucune liste de la collection (ni anonyme, ni connecté, ni Superadministrateur ASCA)', async () => {
    await assertFails(getDocs(collection(fsAnon(), 'asca-presentation')));
    await assertFails(getDocs(collection(fsAs('cont'), 'asca-presentation')));
    await assertFails(getDocs(collection(fsAs('su'), 'asca-presentation')));
  });
  it('le brouillon n’est lisible que par le Superadministrateur ASCA actif', async () => {
    await assertSucceeds(getDoc(doc(fsAs('cont'), 'asca-presentation/brouillon')));
    for (const u of ['su', 'adm', 'aAdm', 'aSurv', 'elv', 'prof', 'vs', 'contOff']) await assertFails(getDoc(doc(fsAs(u), 'asca-presentation/brouillon')));
  });
  it('tout compte connecté lit la version publiée (comme un visiteur)', async () => {
    for (const u of ['su', 'adm', 'aAdm', 'elv', 'prof', 'cont']) await assertSucceeds(getDoc(doc(fsAs(u), 'asca-presentation/publie')));
  });
  it('un autre document de la collection n’est lisible par personne', async () => {
    await assertFails(getDoc(doc(fsAnon(), 'asca-presentation/autre')));
    await assertFails(getDoc(doc(fsAs('cont'), 'asca-presentation/autre')));
  });
});

describe('Écriture du brouillon : Superadministrateur ASCA seul', () => {
  it('le Superadministrateur ASCA enregistre son brouillon (sans publier)', async () => {
    await assertSucceeds(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: contenu({ titre: 'Nouveau brouillon' }) })));
    const pub = await peek('asca-presentation/publie');
    if (pub.contenu.titre !== 'Publié v1') throw new Error('la version publiée a changé');
  });
  it('il peut enregistrer un brouillon incomplet (titre vide, aucune section)', async () => {
    await assertSucceeds(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: { titre: '', sections: [] } })));
  });
  it('tous les autres rôles sont refusés, même en contournant l’interface', async () => {
    for (const u of ['su', 'adm', 'aAdm', 'aSurv', 'elv', 'prof', 'vs', 'contOff', 'sansProfilAsca']) {
      await assertFails(setDoc(doc(fsAs(u), 'asca-presentation/brouillon'), brouillon({ updatedBy: u })));
    }
    await assertFails(setDoc(doc(fsAnon(), 'asca-presentation/brouillon'), brouillon({ updatedBy: 'x' })));
  });
  it('l’auteur et l’heure sont imposés (pas d’usurpation, pas d’antidatage)', async () => {
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ updatedBy: 'su' })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ updatedAt: new Date('2020-01-01') })));
  });
  it('champs inconnus, contenu mal formé ou démesuré refusés', async () => {
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ role: 'superadmin' })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: { titre: 'x', sections: [], extra: 1 } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: { titre: 'x', sections: 'non' } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: { titre: 'x'.repeat(161), sections: [] } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: { titre: 'x', sections: Array.from({ length: 31 }, () => ({})) } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/brouillon'), brouillon({ contenu: 'texte' })));
  });
  it('aucun autre document ne peut être créé dans la collection', async () => {
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/autre'), brouillon()));
  });
});

describe('Publication : Superadministrateur ASCA seul, version +1', () => {
  it('le Superadministrateur ASCA publie : v1 → v2', async () => {
    await assertSucceeds(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(2, { contenu: contenu({ titre: 'Publié v2' }) })));
    const v = await assertSucceeds(getDoc(doc(fsAnon(), 'asca-presentation/publie')));
    if (v.data().contenu.titre !== 'Publié v2' || v.data().version !== 2) throw new Error('publication non visible du public');
  });
  it('la version doit augmenter d’un cran exactement (pas de retour en arrière, pas de saut)', async () => {
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(2)));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(1)));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(9)));
    await assertSucceeds(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(3)));
  });
  it('tous les autres rôles refusés : Super Administrateur général, administration, Administrateur ASCA, surveillant, élève, professeur, vie scolaire, désactivé, visiteur', async () => {
    const v = (await peek('asca-presentation/publie')).version;
    for (const u of ['su', 'adm', 'aAdm', 'aSurv', 'elv', 'prof', 'vs', 'contOff', 'sansProfilAsca']) {
      await assertFails(setDoc(doc(fsAs(u), 'asca-presentation/publie'), publie(v + 1, { publiePar: u })));
      await assertFails(updateDoc(doc(fsAs(u), 'asca-presentation/publie'), { contenu: contenu({ titre: 'Piraté' }) }));
    }
    await assertFails(setDoc(doc(fsAnon(), 'asca-presentation/publie'), publie(v + 1, { publiePar: 'x' })));
    if ((await peek('asca-presentation/publie')).version !== v) throw new Error('la version publiée a changé');
  });
  it('publication invalide refusée : titre vide, aucune section, auteur ou heure falsifiés, champ en trop', async () => {
    const v = (await peek('asca-presentation/publie')).version;
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(v + 1, { contenu: { titre: '', sections: [{}] } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(v + 1, { contenu: { titre: 'T', sections: [] } })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(v + 1, { publiePar: 'su' })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(v + 1, { publieLe: new Date('2020-01-01') })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(v + 1, { admin: true })));
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie('4')));
  });
  it('aucune suppression, par personne', async () => {
    for (const u of ['cont', 'su', 'adm', 'aAdm']) {
      await assertFails(deleteDoc(doc(fsAs(u), 'asca-presentation/publie')));
      await assertFails(deleteDoc(doc(fsAs(u), 'asca-presentation/brouillon')));
    }
    await assertFails(deleteDoc(doc(fsAnon(), 'asca-presentation/publie')));
  });
  it('première publication (document absent) : version 1 seulement', async () => {
    await env.withSecurityRulesDisabled(async (c) => { await deleteDoc(doc(c.firestore(), 'asca-presentation/publie')); });
    await assertFails(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(2)));
    await assertSucceeds(setDoc(doc(fsAs('cont'), 'asca-presentation/publie'), publie(1)));
  });
  it('document publié absent : la lecture publique reste autorisée (le site retombe alors sur le contenu d’origine)', async () => {
    await env.withSecurityRulesDisabled(async (c) => { await deleteDoc(doc(c.firestore(), 'asca-presentation/publie')); });
    const s = await assertSucceeds(getDoc(doc(fsAnon(), 'asca-presentation/publie')));
    if (s.exists()) throw new Error('le document devrait être absent');
  });
});

describe('Étanchéité : le Superadministrateur ASCA n’a aucun autre droit', () => {
  it('aucun accès aux données ASCA privées (classes, paramètres, calendrier, profils)', async () => {
    const f = fsAs('cont');
    await assertFails(getDoc(doc(f, 'asca-classes/c1')));
    await assertFails(getDoc(doc(f, 'asca-settings/criteres')));
    await assertFails(getDoc(doc(f, 'asca-calendar/e1')));
    await assertFails(getDoc(doc(f, 'asca-users/aAdm')));
    await assertFails(setDoc(doc(f, 'asca-classes/c2'), { nom: 'X', cycle: 'lycee' }));
    await assertFails(setDoc(doc(f, 'asca-news/n1'), { title: 'x', published: true }));
    await assertFails(setDoc(doc(f, 'asca-users/cont'), { role: 'admin_asca', actif: true }));
  });
  it('aucun droit sur les autres espaces : élèves, comptes, contenus du site, vie scolaire', async () => {
    const f = fsAs('cont');
    await assertFails(getDoc(doc(f, 'students/elv')));
    await assertFails(getDoc(doc(f, 'users/su')));
    await assertFails(setDoc(doc(f, 'users/cont'), { role: 'superadmin', actif: true }));
    await assertFails(setDoc(doc(f, 'users/nouveau'), { role: 'asca_contenu', actif: true }));
    await assertFails(setDoc(doc(f, 'config/site'), { nom: 'Piraté' }));
    await assertFails(setDoc(doc(f, 'palmares/p1'), { nom: 'x' }));
    await assertFails(setDoc(doc(f, 'lecons/l1'), { titre: 'x' }));
    await assertFails(setDoc(doc(f, 'militaire-chants/c1'), { titre: 'x', publie: true }));
    await assertFails(setDoc(doc(f, 'vs-organisations/gosco'), { nom: 'GOSCO piraté' }));
  });
  it('son profil users/{uid} reste en lecture seule pour lui (il ne peut pas changer son rôle)', async () => {
    await assertSucceeds(getDoc(doc(fsAs('cont'), 'users/cont')));
    await assertFails(updateDoc(doc(fsAs('cont'), 'users/cont'), { role: 'superadmin' }));
  });
  it('les autres rôles gardent leurs droits (non-régression : lecture publique du site, administration)', async () => {
    await assertSucceeds(getDoc(doc(fsAnon(), 'config/site')));
    await assertSucceeds(setDoc(doc(fsAs('adm'), 'config/site'), { nom: 'LYNAQE' }));
    await assertSucceeds(getDoc(doc(fsAs('aAdm'), 'asca-classes/c1')));
    await assertSucceeds(getDoc(doc(fsAs('aSurv'), 'asca-classes/c1')));
  });
});

describe('Création et attribution du rôle : Super Administrateur général seul', () => {
  it('le Super Administrateur crée un compte « asca_contenu »', async () => {
    await assertSucceeds(setDoc(doc(fsAs('su'), 'users/nouveauCont'), { role: 'asca_contenu', actif: true, email: 'c@sim.test', nom: 'Contenu ASCA' }));
  });
  it('il peut le désactiver puis le réactiver, et attribuer le rôle à un compte existant', async () => {
    await assertSucceeds(updateDoc(doc(fsAs('su'), 'users/nouveauCont'), { actif: false }));
    await assertSucceeds(updateDoc(doc(fsAs('su'), 'users/nouveauCont'), { actif: true }));
    await assertSucceeds(updateDoc(doc(fsAs('su'), 'users/prof'), { role: 'asca_contenu' }));
    await assertSucceeds(updateDoc(doc(fsAs('su'), 'users/prof'), { role: 'prof' }));
  });
  it('personne d’autre ne peut créer ni attribuer ce rôle (administration, Administrateur ASCA, lui-même, élève, professeur, visiteur)', async () => {
    for (const u of ['adm', 'aAdm', 'cont', 'elv', 'prof', 'vs']) {
      await assertFails(setDoc(doc(fsAs(u), 'users/pirate-' + u), { role: 'asca_contenu', actif: true }));
      await assertFails(updateDoc(doc(fsAs(u), 'users/elv'), { role: 'asca_contenu' }));
    }
    await assertFails(setDoc(doc(fsAnon(), 'users/pirate'), { role: 'asca_contenu', actif: true }));
  });
  it('un compte désactivé perd aussitôt ses droits d’écriture et de lecture du brouillon', async () => {
    await assertFails(setDoc(doc(fsAs('contOff'), 'asca-presentation/brouillon'), brouillon({ updatedBy: 'contOff' })));
    await assertFails(getDoc(doc(fsAs('contOff'), 'asca-presentation/brouillon')));
  });
  it('« superadmin » n’est toujours pas attribuable depuis l’application', async () => {
    await assertFails(updateDoc(doc(fsAs('su'), 'users/cont'), { role: 'superadmin' }));
    await assertFails(setDoc(doc(fsAs('su'), 'users/autreSu'), { role: 'superadmin', actif: true }));
  });
});

describe('Storage : images de la présentation', () => {
  it('lecture publique d’une image téléversée', async () => {
    await assertSucceeds(uploadBytes(ref(stAs('cont'), 'asca-presentation/img1/a.png'), bytes(), PNG));
    await assertSucceeds(getBytes(ref(stAnon(), 'asca-presentation/img1/a.png')));
    await assertSucceeds(getBytes(ref(stAs('elv'), 'asca-presentation/img1/a.png')));
  });
  it('seul le Superadministrateur ASCA actif téléverse', async () => {
    for (const u of ['su', 'adm', 'aAdm', 'aSurv', 'elv', 'prof', 'vs', 'contOff']) await assertFails(uploadBytes(ref(stAs(u), 'asca-presentation/x-' + u + '/a.png'), bytes(), PNG));
    await assertFails(uploadBytes(ref(stAnon(), 'asca-presentation/x-anon/a.png'), bytes(), PNG));
  });
  it('jamais d’écrasement ; types d’images seulement ; 8 Mo au plus', async () => {
    await assertFails(uploadBytes(ref(stAs('cont'), 'asca-presentation/img1/a.png'), bytes(), PNG));
    await assertFails(uploadBytes(ref(stAs('cont'), 'asca-presentation/img2/doc.pdf'), bytes(), { contentType: 'application/pdf' }));
    await assertFails(uploadBytes(ref(stAs('cont'), 'asca-presentation/img3/v.mp4'), bytes(), { contentType: 'video/mp4' }));
    await assertFails(uploadBytes(ref(stAs('cont'), 'asca-presentation/img4/big.png'), bytes(8 * 1024 * 1024 + 1), PNG));
    await assertSucceeds(uploadBytes(ref(stAs('cont'), 'asca-presentation/img5/ok.jpg'), bytes(), { contentType: 'image/jpeg' }));
  });
  it('suppression : le Superadministrateur ASCA seulement', async () => {
    await assertFails(deleteObject(ref(stAs('su'), 'asca-presentation/img5/ok.jpg')));
    await assertFails(deleteObject(ref(stAs('adm'), 'asca-presentation/img5/ok.jpg')));
    await assertFails(deleteObject(ref(stAnon(), 'asca-presentation/img5/ok.jpg')));
    await assertSucceeds(deleteObject(ref(stAs('cont'), 'asca-presentation/img5/ok.jpg')));
  });
  it('le rôle n’écrit nulle part ailleurs dans Storage (galerie ASCA, militaire, exercices, albums)', async () => {
    const s = stAs('cont');
    await assertFails(uploadBytes(ref(s, 'asca-media/lycee/zz1/p.jpg'), bytes(), { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(s, 'militaire/photos/zz2/p.jpg'), bytes(), { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(s, 'albums/zz3/p.jpg'), bytes(), { contentType: 'image/jpeg' }));
    await assertFails(uploadBytes(ref(s, 'exercices/cont/zz4/p.pdf'), bytes(), { contentType: 'application/pdf' }));
  });
});
