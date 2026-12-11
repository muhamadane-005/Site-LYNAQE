/**
 * Règles Firestore — page Militaire (chants, traditions et valeurs, cérémonies et événements, galerie militaire).
 * Vérifie : lecture publique des SEULS contenus publiés (requête filtrée), brouillons réservés aux gestionnaires,
 * écriture réservée au Super Administrateur et à l'Administration (jamais élève, professeur, ASCA, anonyme, compte désactivé),
 * validation des champs (liste fermée, types, tailles, liens https:// ou assets/ seulement, date et heure bien formées).
 * Lancer : firebase emulators:exec --only firestore --project demo-lynaqe "node --test tests/rules/militaire.rules.test.js"
 */
const { describe, it, before, after } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const { initializeTestEnvironment, assertSucceeds, assertFails } = require('@firebase/rules-unit-testing');
const { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, addDoc, collection, query, where, serverTimestamp } = require('firebase/firestore');

const RULES = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf8');
let env;
const as = (uid) => env.authenticatedContext(uid).firestore();
const anon = () => env.unauthenticatedContext().firestore();

const GOOD = {
  'militaire-chants':     { titre: 'Chant du lycée', paroles: 'Couplet 1\nCouplet 2', publie: true },
  'militaire-valeurs':    { titre: 'Discipline', rubrique: 'valeur', contenu: 'Texte', publie: true },
  'militaire-evenements': { titre: 'Levée des couleurs', dateIso: '2026-12-15', heure: '08:00', lieu: 'Cour d’honneur', publie: true },
  'militaire-photos':     { url: 'assets/img/campus.jpg', legende: 'Campus', album: 'Rentrée', publie: true },
};
const COLS = Object.keys(GOOD);

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } });
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const d = ctx.firestore();
    await setDoc(doc(d, 'users/su'),    { role: 'superadmin', actif: true });
    await setDoc(doc(d, 'users/adm'),   { role: 'administration', actif: true });
    await setDoc(doc(d, 'users/admOff'),{ role: 'administration', actif: false });
    await setDoc(doc(d, 'users/prof'),  { role: 'prof', actif: true });
    await setDoc(doc(d, 'users/stu'),   { role: 'eleve', actif: true }); await setDoc(doc(d, 'students/stu'), { nom: 'A', actif: true, classe: 'T S1' });
    await setDoc(doc(d, 'users/asc'),   { role: 'asca', actif: true });
    await setDoc(doc(d, 'users/gal'),   { role: 'galerie', actif: true });
    for (const c of COLS) {
      await setDoc(doc(d, c + '/pub'),   { ...GOOD[c], publie: true });
      await setDoc(doc(d, c + '/draft'), { ...GOOD[c], publie: false });
    }
  });
});
after(async () => { if (env) await env.cleanup(); });

describe('militaire — lecture', () => {
  for (const c of COLS) {
    it(c + ' : le public lit un contenu publié, jamais un brouillon', async () => {
      await assertSucceeds(getDoc(doc(anon(), c + '/pub')));
      await assertFails(getDoc(doc(anon(), c + '/draft')));
      await assertFails(getDoc(doc(as('stu'), c + '/draft')));
      await assertFails(getDoc(doc(as('prof'), c + '/draft')));
    });
    it(c + ' : la requête publique filtrée sur publie=true réussit ; la liste complète est refusée au public', async () => {
      const r = await assertSucceeds(getDocs(query(collection(anon(), c), where('publie', '==', true))));
      if (r.size !== 1) throw new Error('attendu 1 contenu publié, reçu ' + r.size);
      await assertFails(getDocs(collection(anon(), c)));
      await assertFails(getDocs(collection(as('stu'), c)));
      await assertFails(getDocs(query(collection(anon(), c), where('publie', '==', false))));
    });
    it(c + ' : le Super Administrateur et l’Administration lisent aussi les brouillons', async () => {
      for (const u of ['su', 'adm']) {
        await assertSucceeds(getDoc(doc(as(u), c + '/draft')));
        const r = await assertSucceeds(getDocs(collection(as(u), c)));
        if (r.size !== 2) throw new Error('attendu 2 documents, reçu ' + r.size);
      }
    });
    it(c + ' : un compte d’administration désactivé ne lit pas les brouillons', async () => {
      await assertFails(getDoc(doc(as('admOff'), c + '/draft')));
    });
  }
});

describe('militaire — écriture : qui peut modifier', () => {
  for (const c of COLS) {
    it(c + ' : seuls le Super Administrateur et l’Administration créent, modifient, publient, dépublient et suppriment', async () => {
      await assertSucceeds(addDoc(collection(as('su'), c), { ...GOOD[c], publie: false }));
      const ref = await addDoc(collection(as('adm'), c), { ...GOOD[c], publie: false });
      await assertSucceeds(updateDoc(ref, { publie: true }));
      await assertSucceeds(updateDoc(ref, { publie: false }));
      await assertSucceeds(deleteDoc(ref));
    });
    it(c + ' : anonyme, élève, professeur, ASCA, responsable galerie et compte désactivé ne peuvent rien écrire', async () => {
      for (const ctx of [anon(), as('stu'), as('prof'), as('asc'), as('gal'), as('admOff')]) {
        await assertFails(addDoc(collection(ctx, c), GOOD[c]));
        await assertFails(updateDoc(doc(ctx, c + '/pub'), { publie: false }));
        await assertFails(setDoc(doc(ctx, c + '/pub'), GOOD[c]));
        await assertFails(deleteDoc(doc(ctx, c + '/pub')));
      }
    });
  }
});

describe('militaire — validation des champs', () => {
  const su = () => as('su');
  const bad = async (c, patch) => assertFails(addDoc(collection(su(), c), { ...GOOD[c], ...patch }));
  const good = async (c, patch) => assertSucceeds(addDoc(collection(su(), c), { ...GOOD[c], ...patch }));

  it('refuse un champ inconnu, un titre vide ou trop long, un « publie » qui n’est pas booléen', async () => {
    for (const c of COLS) {
      await bad(c, { admin: true });
      await bad(c, { publie: 'oui' });
    }
    for (const c of ['militaire-chants', 'militaire-valeurs', 'militaire-evenements']) {
      await bad(c, { titre: '' });
      await bad(c, { titre: 'x'.repeat(151) });
    }
  });
  it('refuse un champ obligatoire manquant', async () => {
    await assertFails(addDoc(collection(su(), 'militaire-chants'), { titre: 'Sans paroles', publie: false }));
    await assertFails(addDoc(collection(su(), 'militaire-valeurs'), { titre: 'Sans rubrique', contenu: 'x', publie: false }));
    await assertFails(addDoc(collection(su(), 'militaire-evenements'), { titre: 'Sans date', publie: false }));
    await assertFails(addDoc(collection(su(), 'militaire-photos'), { legende: 'Sans image', publie: false }));
  });
  it('chants : paroles limitées à 30 000 caractères, liens https ou assets seulement', async () => {
    await good('militaire-chants', { paroles: 'x'.repeat(30000) });
    await bad('militaire-chants', { paroles: 'x'.repeat(30001) });
    await good('militaire-chants', { audioUrl: 'https://exemple.sn/chant.mp3', docUrl: 'assets/docs/chant.pdf' });
    await good('militaire-photos', { url: 'assets/img/nos élèves.jpeg' });   // les images du site portent des espaces et des accents
    await bad('militaire-photos', { url: 'assets/img/x"onerror="1.jpg' });
    await bad('militaire-chants', { audioUrl: 'javascript:alert(1)' });
    await bad('militaire-chants', { audioUrl: 'http://exemple.sn/chant.mp3' });
    await bad('militaire-chants', { docUrl: 'data:text/html;base64,AAAA' });
    await bad('militaire-chants', { audioUrl: 'https://exemple.sn/avec espace.mp3' });
  });
  it('valeurs : rubrique dans une liste fermée', async () => {
    for (const r of ['valeur', 'tradition', 'principe']) await good('militaire-valeurs', { rubrique: r });
    await bad('militaire-valeurs', { rubrique: 'secret' });
    await bad('militaire-valeurs', { image: 'ftp://exemple.sn/x.jpg' });
  });
  it('événements : date AAAA-MM-JJ et heure HH:MM bien formées', async () => {
    await good('militaire-evenements', { heure: '' });
    await good('militaire-evenements', { heure: '23:59' });
    await bad('militaire-evenements', { dateIso: '15/12/2026' });
    await bad('militaire-evenements', { dateIso: 'demain' });
    await bad('militaire-evenements', { heure: '25:00' });
    await bad('militaire-evenements', { heure: '8h' });
    await good('militaire-evenements', { affiche: 'https://exemple.sn/affiche.jpg' });
    await bad('militaire-evenements', { affiche: 'javascript:1' });
  });
  it('photos : image obligatoire, légende et album bornés', async () => {
    await bad('militaire-photos', { url: '' });
    await bad('militaire-photos', { url: 'file:///C:/x.jpg' });
    await bad('militaire-photos', { legende: 'x'.repeat(301) });
    await bad('militaire-photos', { album: 'x'.repeat(101) });
    await good('militaire-photos', { url: 'https://exemple.sn/p.jpg', ordre: 3, createdAt: serverTimestamp() });
    await bad('militaire-photos', { ordre: 'premier' });
  });
  it('une modification qui introduit un champ interdit ou un lien dangereux est refusée', async () => {
    await assertFails(updateDoc(doc(su(), 'militaire-chants/pub'), { role: 'superadmin' }));
    await assertFails(updateDoc(doc(su(), 'militaire-chants/pub'), { audioUrl: 'javascript:1' }));
    await assertSucceeds(updateDoc(doc(su(), 'militaire-chants/pub'), { titre: 'Nouveau titre' }));
  });
});

describe('militaire — existant préservé', () => {
  it('l’organigramme (militaire-corps) reste public en lecture et réservé aux gestionnaires en écriture', async () => {
    await env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), 'militaire-corps/m1'), { nom: 'X', tier: 'autorite-supreme' }); });
    await assertSucceeds(getDoc(doc(anon(), 'militaire-corps/m1')));
    await assertSucceeds(updateDoc(doc(as('adm'), 'militaire-corps/m1'), { nom: 'Y' }));
    await assertFails(updateDoc(doc(as('stu'), 'militaire-corps/m1'), { nom: 'Z' }));
    await assertFails(updateDoc(doc(anon(), 'militaire-corps/m1'), { nom: 'Z' }));
  });
});
