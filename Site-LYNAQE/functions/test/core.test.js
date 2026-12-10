/* Tests d'intégration du cœur d'authentification sur les ÉMULATEURS Firestore + Auth (aucun accès à la production).
   firebase emulators:exec --only firestore,auth --project demo-lynaqe "node --test --test-concurrency=1 functions/test/core.test.js" */
const test = require('node:test')
const assert = require('node:assert/strict')
const { createHmac, scryptSync } = require('node:crypto')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { getAuth } = require('firebase-admin/auth')
const { makeCore, AppError } = require('../src/core')
const { classify } = require('../src/migration')

const PEPPER = 'poivre-de-test-0123456789'
initializeApp({ projectId: 'demo-lynaqe' })
const db = getFirestore(), auth = getAuth()
const clock = { t: Date.now() }                       // horloge pilotable : on avance le temps sans attendre
const core = makeCore({ db, auth, pepper: PEPPER, now: () => clock.t })
const FS = 'http://' + process.env.FIRESTORE_EMULATOR_HOST, AU = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST
const MIN = 60000

async function reset() {
  await fetch(FS + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
  await fetch(AU + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
  clock.t = Date.now()
}
// jeton personnalisé : uid au premier niveau, revendications (role, espace, sv, pc) dans `claims` — on les aplatit comme le fait le jeton d'identité
const claims = (token) => { const p = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()); return Object.assign({ uid: p.uid }, p.claims || {}) }
const code = async (p) => { try { await p; return null } catch (e) { return e instanceof AppError ? e.code + '|' + e.message : 'AUTRE:' + e.message } }
const err = async (p) => { try { await p; return null } catch (e) { return e } }
const login = (identifiant, pin, ip = '1.1.1.1') => core.login({ identifiant, pin, ip })
const acc = async (uid) => (await db.collection('comptes').doc(uid).get()).data()
const sess = async (uid) => ({ sv: (await acc(uid)).securityVersion })        // session « à jour » du compte

/** Super administrateur initialisé (identifiants temporaires ALÉATOIRES), puis passé par le changement obligatoire. */
async function bootSuper() {
  const r = await core.initSuperAdmin()
  const l = await login(r.identifiant, r.pinTemporaire)
  const uid = claims(l.token).uid
  await core.changeCredentials({ uid, ancien: r.pinTemporaire, nouvelIdentifiant: 'SUPER001', nouveauPin: '4821', confirmation: '4821', session: { sv: claims(l.token).sv } })
  return uid
}
/** Création d'un compte puis premier changement de PIN (le PIN initial 0000 est temporaire pour TOUS les rôles). */
async function ready(actor, type, profil, pin = '2468') {
  const a = await core.createAccount({ actorUid: actor, type, profil })
  const l = await login(a.identifiant, '0000', '9.9.9.' + Math.floor(Math.random() * 250))
  await core.changePin({ uid: a.uid, ancien: '0000', nouveau: pin, confirmation: pin, session: { sv: claims(l.token).sv } })
  return Object.assign(a, { pin })
}
const eleve = (o) => Object.assign({ prenom: 'Awa', nom: 'Diop', classe: 'Terminale S1', serie: 'S1', matricule: 'LYN-1' }, o)

test('initialisation : identifiants ALÉATOIRES (jamais 00000000/0000), une seule fois, sans jamais écraser un compte', async () => {
  await reset()
  const a = await core.initSuperAdmin(); assert.equal(a.created, true)
  assert.match(a.identifiant, /^[A-Z0-9]{8}$/); assert.notEqual(a.identifiant, '00000000'); assert.match(a.pinTemporaire, /^[0-9]{4}$/); assert.notEqual(a.pinTemporaire, '0000')
  assert.equal((await db.collection('identifiants').doc('00000000').get()).exists, false)
  assert.equal((await core.initSuperAdmin()).created, false)                                    // idempotent (ex. redéploiement)
  assert.equal((await db.collection('comptes').where('role', '==', 'SUPER_ADMIN').get()).size, 1)
  assert.match(await code(login('00000000', '0000')), /^unauthenticated/)                      // les valeurs « publiques » n'ouvrent rien
  const cred = (await db.collection('credentials').doc(a.uid).get()).data(); assert.ok(!JSON.stringify(cred).includes(a.pinTemporaire) || cred.hash.length > 20)
  // deux initialisations sur deux bases vierges ne produisent jamais les mêmes identifiants
  await reset(); const b = await core.initSuperAdmin(); assert.ok(b.identifiant !== a.identifiant || b.pinTemporaire !== a.pinTemporaire)
})
test('initialisation : n’écrase jamais l’ancien Super Administrateur (users.role = superadmin)', async () => {
  await reset()
  const u = await auth.createUser({ email: 'ancien@exemple.sn', password: 'MotDePasse!2026' })
  await db.collection('users').doc(u.uid).set({ role: 'superadmin' })
  assert.equal((await core.initSuperAdmin()).created, false)
  assert.equal((await db.collection('comptes').get()).size, 0)
})
test('Test 1 — Super Administrateur : connexion initiale, changement OBLIGATOIRE, aucune action avant, reconnexion', async () => {
  await reset(); const init = await core.initSuperAdmin()
  const l = await login(init.identifiant, init.pinTemporaire)
  assert.equal(l.mustChange, true); assert.equal(l.role, 'SUPER_ADMIN'); const c = claims(l.token); assert.equal(c.pc, true); assert.equal(c.sv, 1)
  const uid = c.uid, s = { sv: c.sv }
  assert.match(await code(core.createAccount({ actorUid: uid, session: s, type: 'ELEVE', profil: eleve() })), /^failed-precondition/)
  const bad = (o) => core.changeCredentials(Object.assign({ uid, session: s, ancien: init.pinTemporaire, nouvelIdentifiant: 'SUPER001', nouveauPin: '4821', confirmation: '4821' }, o))
  for (const o of [{ nouvelIdentifiant: '00000000' }, { nouvelIdentifiant: 'AAAAAAAA' }, { nouveauPin: '0000', confirmation: '0000' }, { nouveauPin: '1234', confirmation: '1234' }, { nouveauPin: '7777', confirmation: '7777' }, { nouvelIdentifiant: 'abc' }, { confirmation: '4822' }]) assert.match(await code(bad(o)), /^invalid-argument/, JSON.stringify(o))
  assert.match(await code(bad({ ancien: '9999' })), /^permission-denied/)
  const ok = await bad({}); assert.equal(ok.identifiant, 'SUPER001'); const c2 = claims(ok.token); assert.equal(c2.pc, undefined); assert.equal(c2.sv, 2)
  assert.match(await code(login(init.identifiant, init.pinTemporaire)), /^unauthenticated/)  // les identifiants temporaires ne fonctionnent plus
  const l2 = await login('super001', '4821'); assert.equal(l2.mustChange, false)
  assert.equal((await core.createAccount({ actorUid: uid, session: { sv: c2.sv }, type: 'ELEVE', profil: eleve() })).role, 'ELEVE')
  assert.match(await code(core.createAccount({ actorUid: uid, session: { sv: c2.sv }, type: 'SUPER_ADMIN', profil: eleve() })), /^permission-denied/)
  const j = (await db.collection('auth-journal').get()).docs.map((d) => d.data())
  assert.ok(j.some((x) => x.action === 'super_admin.initialisation') && j.some((x) => x.action === 'identifiants.modification_super_admin') && j.some((x) => x.action === 'connexion_privilegie'))
})
test('Test 2 — Élève : PIN initial 0000 TEMPORAIRE, choix OBLIGATOIRE d’un PIN personnel avant tout accès, 0000 ensuite refusé', async () => {
  await reset(); const su = await bootSuper()
  const a = await core.createAccount({ actorUid: su, type: 'ELEVE', profil: eleve() })
  assert.match(a.identifiant, /^[A-Z0-9]{8}$/); assert.equal(a.pinInitial, '0000')
  assert.equal((await acc(a.uid)).mustChange, true)
  assert.match(await code(core.createAccount({ actorUid: su, type: 'ELEVE', profil: eleve({ prenom: 'Autre' }) })), /^already-exists/)
  const st = (await db.collection('students').doc(a.uid).get()).data(); assert.equal(st.actif, true); assert.equal(st.classe, 'Terminale S1')
  const cred = (await db.collection('credentials').doc(a.uid).get()).data(); assert.ok(cred.hash && cred.salt && cred.params.N === 32768)
  const l = await login(a.identifiant, '0000'); assert.equal(l.mustChange, true); assert.equal(claims(l.token).pc, true)
  const s = { sv: claims(l.token).sv }
  // tant que le PIN n'est pas choisi : aucune opération autre que ce choix
  assert.match(await code(core.resetPin({ actorUid: a.uid, session: s, uid: su })), /^failed-precondition/)
  assert.match(await code(core.reauth({ uid: a.uid, session: s, pin: '0000' })), /^failed-precondition/)
  for (const p of ['0000', '1111', '1234', '4321', '12', 'abcd']) assert.match(await code(core.changePin({ uid: a.uid, session: s, ancien: '0000', nouveau: p, confirmation: p })), /^invalid-argument/, p)
  assert.match(await code(core.changePin({ uid: a.uid, session: s, ancien: '0000', nouveau: '5827', confirmation: '5828' })), /^invalid-argument/)
  assert.match(await code(core.changePin({ uid: a.uid, session: s, ancien: '1357', nouveau: '5827', confirmation: '5827' })), /^permission-denied/)
  const r = await core.changePin({ uid: a.uid, session: s, ancien: '0000', nouveau: '5827', confirmation: '5827' })
  const c2 = claims(r.token); assert.equal(c2.pc, undefined); assert.equal(c2.sv, 2)
  assert.match(await code(login(a.identifiant, '0000')), /^unauthenticated/)                  // 0000 ne fonctionne PLUS
  const l2 = await login(a.identifiant, '5827'); assert.equal(l2.mustChange, false)
  // l'ancienne session (avant le changement) est caduque
  assert.match(await code(core.changePin({ uid: a.uid, session: s, ancien: '5827', nouveau: '2468', confirmation: '2468' })), /^unauthenticated/)
})
test('Tous les rôles : PIN initial temporaire et choix obligatoire (professeur, ASCA, responsable, surveillant)', async () => {
  await reset(); const su = await bootSuper()
  const p = await core.createAccount({ actorUid: su, type: 'PROFESSEUR', profil: { prenom: 'Moussa', nom: 'Ba', matieres: ['Maths', 'Physique'], classes: ['Terminale S1'], matricule: 'P-9' } })
  const sa = await core.createAccount({ actorUid: su, type: 'SUPER_ADMIN_ASCA', profil: { prenom: 'Fatou', nom: 'Sy' } })
  await db.collection('asca-classes').doc('c1').set({ nom: 'Terminale S1', cycle: 'lycee' })
  // le Super Administrateur ASCA doit d'abord choisir son PIN avant de créer
  const lsa = await login(sa.identifiant, '0000'); assert.equal(lsa.mustChange, true)
  assert.match(await code(core.createAccount({ actorUid: sa.uid, session: { sv: claims(lsa.token).sv }, type: 'SURVEILLANT', profil: { prenom: 'A', nom: 'B', cycle: 'lycee' } })), /^failed-precondition/)
  await core.changePin({ uid: sa.uid, session: { sv: claims(lsa.token).sv }, ancien: '0000', nouveau: '3917', confirmation: '3917' })
  await core.reauth({ uid: sa.uid, session: await sess(sa.uid), pin: '3917' })      // compte privilégié : PIN confirmé avant de créer des comptes
  const rc = await core.createAccount({ actorUid: sa.uid, session: await sess(sa.uid), type: 'RESPONSABLE_CLASSE', profil: { prenom: 'Ibou', nom: 'Fall', classeId: 'c1' } })
  const sv = await core.createAccount({ actorUid: sa.uid, session: await sess(sa.uid), type: 'SURVEILLANT', profil: { prenom: 'Cheikh', nom: 'Ndiaye', cycle: 'lycee' } })
  for (const x of [p, rc, sv]) { const l = await login(x.identifiant, '0000', '8.8.8.' + Math.floor(Math.random() * 250)); assert.equal(l.mustChange, true, x.role) }
  const u = (await db.collection('users').doc(p.uid).get()).data(); assert.equal(u.role, 'prof'); assert.deepEqual(u.matieres, ['Maths', 'Physique'])
  assert.equal((await db.collection('asca-users').doc(rc.uid).get()).data().role, 'admin_classe')
})
test('Test 5 — Sécurité : chaque rôle reste dans son périmètre', async () => {
  await reset(); const su = await bootSuper()
  const sa = await ready(su, 'SUPER_ADMIN_ASCA', { prenom: 'Fatou', nom: 'Sy' })
  await db.collection('asca-classes').doc('c1').set({ nom: '6e A', cycle: 'college' })
  await core.reauth({ uid: sa.uid, session: await sess(sa.uid), pin: sa.pin })
  const rc = await core.createAccount({ actorUid: sa.uid, session: await sess(sa.uid), type: 'RESPONSABLE_CLASSE', profil: { prenom: 'Ibou', nom: 'Fall', classeId: 'c1' } })
  const sv = await core.createAccount({ actorUid: sa.uid, session: await sess(sa.uid), type: 'SURVEILLANT', profil: { prenom: 'Cheikh', nom: 'Ndiaye', cycle: 'college' } })
  const el = await ready(su, 'ELEVE', eleve()), pr = await ready(su, 'PROFESSEUR', { prenom: 'M', nom: 'Ba' })
  const S = await sess(sa.uid)
  for (const t of ['ELEVE', 'PROFESSEUR', 'SUPER_ADMIN', 'SUPER_ADMIN_ASCA', 'RESPONSABLE_GALERIE']) assert.match(await code(core.createAccount({ actorUid: sa.uid, session: S, type: t, profil: eleve({ matricule: 'z' + t }) })), /^permission-denied/, t)
  for (const u of [el.uid, pr.uid, su]) for (const f of [() => core.resetPin({ actorUid: sa.uid, session: S, uid: u }), () => core.setActive({ actorUid: sa.uid, session: S, uid: u, actif: false }), () => core.regenerateId({ actorUid: sa.uid, session: S, uid: u }), () => core.unlock({ actorUid: sa.uid, session: S, uid: u }), () => core.updateProfile({ actorUid: sa.uid, session: S, uid: u, profil: eleve() })]) assert.match(await code(f()), /^permission-denied/)
  assert.match(await code(core.changeCredentials({ uid: sa.uid, session: S, ancien: sa.pin, nouvelIdentifiant: 'HACK0001', nouveauPin: '9317', confirmation: '9317' })), /^permission-denied/)
  for (const actor of [rc, sv, el, pr]) {                                    // jamais de gestion pour les autres rôles (premier PIN non choisi ou non : refus de toute façon)
    const a = await acc(actor.uid)
    assert.match(await code(core.resetPin({ actorUid: actor.uid, session: { sv: a.securityVersion }, uid: sv.uid })), /^(permission-denied|failed-precondition)/)
    assert.match(await code(core.createAccount({ actorUid: actor.uid, session: { sv: a.securityVersion }, type: 'SURVEILLANT', profil: { prenom: 'A', nom: 'B', cycle: 'college' } })), /^(permission-denied|failed-precondition)/)
  }
  assert.match(await code(core.setActive({ actorUid: su, session: await sess(su), uid: su, actif: false })), /^(failed-precondition|permission-denied)/)
})

test('Blocage PROGRESSIF : 5 min, puis 15 min…, jamais définitif ; l’identifiant inconnu reçoit exactement les mêmes messages', async () => {
  await reset(); const su = await bootSuper()
  const a = await ready(su, 'ELEVE', eleve()), IP = '10.0.0.7'
  const wrong = [], unknown = []
  for (let i = 0; i < 5; i++) { wrong.push(await code(login(a.identifiant, '9999', IP))); unknown.push(await code(login('NOEXIST1', '9999', IP))) }
  assert.deepEqual(wrong.slice(0, 4), Array(4).fill('unauthenticated|Identifiant ou code PIN incorrect.')); assert.deepEqual(wrong, unknown)
  // 5 échecs : bloqué pour 5 minutes, MÊME avec le bon PIN — sans rien révéler
  assert.match(await code(login(a.identifiant, a.pin, IP)), /^resource-exhausted\|Trop de tentatives\. Réessayez dans 5 minute/)
  assert.match(await code(login('NOEXIST1', '0000', IP)), /^resource-exhausted\|Trop de tentatives\. Réessayez dans 5 minute/)
  clock.t += 5 * MIN + 1000                                                  // le blocage se lève tout seul
  assert.equal((await login(a.identifiant, a.pin, IP)).role, 'ELEVE')         // le bon PIN fonctionne de nouveau (récupération naturelle)
  // une connexion réussie remet à zéro le palier de CETTE adresse : la série suivante bloque de nouveau 5 minutes
  for (let i = 0; i < 5; i++) await code(login(a.identifiant, '9999', IP))
  assert.match(await code(login(a.identifiant, a.pin, IP)), /Réessayez dans 5 minute/)
  // sans connexion réussie entre deux séries, le blocage S'ALLONGE : 15 minutes
  clock.t += 5 * MIN + 1000; for (let i = 0; i < 5; i++) await code(login(a.identifiant, '8888', IP))
  assert.match(await code(login(a.identifiant, a.pin, IP)), /Réessayez dans 15 minute/)
  clock.t += 16 * MIN; assert.equal((await login(a.identifiant, a.pin, IP)).role, 'ELEVE')           // jamais définitif
  const j = (await db.collection('auth-journal').get()).docs.map((d) => d.data().action)
  assert.ok(j.includes('echec_connexion') && j.includes('alerte.verrouillage_adresse'), 'échecs et verrouillages journalisés')
})
test('Un attaquant ne bloque pas un utilisateur légitime venant d’une AUTRE adresse (blocage par identifiant + adresse)', async () => {
  await reset(); const su = await bootSuper(); const a = await ready(su, 'ELEVE', eleve())
  for (let i = 0; i < 5; i++) await code(login(a.identifiant, '1357', '66.66.66.66'))        // l'attaquant, depuis son adresse
  assert.match(await code(login(a.identifiant, a.pin, '66.66.66.66')), /^resource-exhausted/)  // lui est bloqué…
  assert.equal((await login(a.identifiant, a.pin, '10.1.1.1')).role, 'ELEVE')                  // …l'élève, depuis l'école, se connecte normalement
})
test('Attaque DISTRIBUÉE : blocage doux du compte (plafonné), alerte journalisée, déblocage par l’administration', async () => {
  await reset(); const su = await bootSuper(); const a = await ready(su, 'ELEVE', eleve())
  await core.reauth({ uid: su, session: await sess(su), pin: '4821' })
  for (let i = 0; i < 12; i++) await code(login(a.identifiant, '1357', '77.0.0.' + (i % 6 + 1)))   // 12 échecs depuis 6 adresses
  assert.match(await code(login(a.identifiant, a.pin, '10.1.1.1')), /^resource-exhausted/)      // blocage doux du compte
  assert.ok((await db.collection('auth-journal').get()).docs.some((d) => d.data().action === 'alerte.tentatives_distribuees'), 'anomalie journalisée')
  await core.unlock({ actorUid: su, session: await sess(su), uid: a.uid })                      // récupération sécurisée par l'administration
  assert.equal((await login(a.identifiant, a.pin, '10.1.1.1')).role, 'ELEVE')
  // sans administration : le blocage s'arrête de lui-même (≤ 2 h)
  for (let i = 0; i < 12; i++) await code(login(a.identifiant, '1357', '78.0.0.' + (i % 6 + 1)))
  clock.t += 16 * MIN; assert.equal((await login(a.identifiant, a.pin, '10.1.1.1')).role, 'ELEVE')
})
test('Réseau scolaire : de nombreux élèves derrière la même adresse ne se bloquent pas ; le bourrage d’identifiants, si', async () => {
  await reset(); const su = await bootSuper()
  const eleves = []; for (let i = 0; i < 6; i++) eleves.push(await ready(su, 'ELEVE', eleve({ prenom: 'E' + i, matricule: 'M' + i })))
  const ECOLE = '41.82.0.10'
  for (const e of eleves) { await code(login(e.identifiant, '1357', ECOLE)); await code(login(e.identifiant, '1357', ECOLE)) }   // 12 erreurs de saisie dans la classe
  for (const e of eleves) assert.equal((await login(e.identifiant, e.pin, ECOLE)).role, 'ELEVE', 'chaque élève se connecte')
  // bourrage : 80+ échecs sur des identifiants variés depuis une même adresse → blocage de CETTE adresse seulement
  for (let i = 0; i < 90; i++) await code(login('Z' + String(i).padStart(7, '0'), '1357', '203.0.113.50'))
  assert.match(await code(login(eleves[0].identifiant, eleves[0].pin, '203.0.113.50')), /^resource-exhausted/)
  assert.equal((await login(eleves[0].identifiant, eleves[0].pin, ECOLE)).role, 'ELEVE')
  assert.ok((await db.collection('auth-journal').get()).docs.some((d) => d.data().action === 'alerte.bourrage_identifiants'))
})
test('Comptes privilégiés : seuils plus stricts, alertes, nouvelle adresse signalée', async () => {
  await reset(); const su = await bootSuper()
  for (let i = 0; i < 3; i++) await code(login('SUPER001', '1357', '55.5.5.5'))
  assert.match(await code(login('SUPER001', '4821', '55.5.5.5')), /^resource-exhausted\|.*15 minute/)                  // 3 échecs → 15 min
  const j = (await db.collection('auth-journal').get()).docs.map((d) => d.data())
  assert.ok(j.some((x) => x.action === 'echec_connexion_privilegie' && x.level === 'warn') && j.some((x) => x.action === 'alerte.verrouillage_adresse' && x.level === 'alert'))
  assert.equal((await login('SUPER001', '4821', '10.2.2.2')).role, 'SUPER_ADMIN')                                       // depuis une autre adresse : possible
  await login('SUPER001', '4821', '10.3.3.3')
  assert.ok((await db.collection('auth-journal').get()).docs.some((d) => d.data().action === 'alerte.nouvelle_adresse_privilegie'), 'changement d’adresse d’un compte privilégié signalé')
  assert.ok(!JSON.stringify((await db.collection('auth-journal').get()).docs.map((d) => d.data())).match(/10\.2\.2\.2|10\.3\.3\.3|55\.5\.5\.5/), 'aucune adresse IP en clair dans le journal')
  assert.ok(!JSON.stringify((await db.collection('auth-attempts').get()).docs.map((d) => d.id)).match(/SUPER001|55\.5\.5\.5/), 'ni identifiant ni adresse en clair dans les compteurs')
  void su
})
test('Adresse forgée : un en-tête de transfert ne change jamais l’adresse de référence (objet IP « socket »)', async () => {
  await reset(); const su = await bootSuper(); const a = await ready(su, 'ELEVE', eleve())
  const real = { ip: '10.9.9.9', source: 'socket', spoofSuspected: true }
  for (let i = 0; i < 5; i++) await code(core.login({ identifiant: a.identifiant, pin: '1357', ip: real }))          // l'attaquant change d'en-tête à chaque essai : sans effet
  assert.match(await code(core.login({ identifiant: a.identifiant, pin: a.pin, ip: real })), /^resource-exhausted/)
  assert.ok((await db.collection('auth-journal').get()).docs.some((d) => d.data().action === 'alerte.en_tetes_ip_falsifies'))
})

test('Session : désactivation → anciens jetons refusés IMMÉDIATEMENT ; réactivation, PIN, réinitialisation, nouvel identifiant aussi', async () => {
  await reset(); const su = await bootSuper(); const S = () => sess(su)
  await core.reauth({ uid: su, session: await S(), pin: '4821' })
  const sa = await ready(su, 'SUPER_ADMIN_ASCA', { prenom: 'Fatou', nom: 'Sy' })
  await db.collection('asca-classes').doc('c1').set({ nom: '6e A', cycle: 'college' })
  const old = await sess(sa.uid)                                                  // jeton déjà émis, valable ~1 h côté Firebase
  await core.reauth({ uid: sa.uid, session: old, pin: sa.pin })
  assert.ok(await core.createAccount({ actorUid: sa.uid, session: old, type: 'SURVEILLANT', profil: { prenom: 'A', nom: 'B', cycle: 'college' } }))
  await core.setActive({ actorUid: su, session: await S(), uid: sa.uid, actif: false })
  const a1 = await acc(sa.uid); assert.equal(a1.actif, false); assert.equal(a1.securityVersion, old.sv + 1); assert.ok(a1.sessionsRevokedAt && a1.accessModifiedAt)
  assert.equal((await auth.getUser(sa.uid)).disabled, true)
  assert.match(await code(core.createAccount({ actorUid: sa.uid, session: old, type: 'SURVEILLANT', profil: { prenom: 'C', nom: 'D', cycle: 'college' } })), /^permission-denied/)   // refus immédiat
  await core.setActive({ actorUid: su, session: await S(), uid: sa.uid, actif: true })
  assert.match(await code(core.createAccount({ actorUid: sa.uid, session: old, type: 'SURVEILLANT', profil: { prenom: 'C', nom: 'D', cycle: 'college' } })), /^unauthenticated/)     // l'ancien jeton ne « revit » pas
  const fresh = await login(sa.identifiant, sa.pin, '4.4.4.4'); const n = { sv: claims(fresh.token).sv }
  assert.equal(n.sv, old.sv + 2)
  await core.reauth({ uid: sa.uid, session: n, pin: sa.pin })
  assert.ok(await core.createAccount({ actorUid: sa.uid, session: n, type: 'SURVEILLANT', profil: { prenom: 'E', nom: 'F', cycle: 'college' } }))
  // réinitialisation du PIN et nouvel identifiant : mêmes effets
  await core.resetPin({ actorUid: su, session: await S(), uid: sa.uid }); assert.match(await code(core.reauth({ uid: sa.uid, session: n, pin: sa.pin })), /^unauthenticated/)
  assert.equal((await acc(sa.uid)).mustChange, true)
  const l2 = await login(sa.identifiant, '0000', '4.4.4.5'); const n2 = { sv: claims(l2.token).sv }
  await core.regenerateId({ actorUid: su, session: await S(), uid: sa.uid }); assert.match(await code(core.changePin({ uid: sa.uid, session: n2, ancien: '0000', nouveau: '5827', confirmation: '5827' })), /^unauthenticated/)
  // un jeton sans version (session antérieure au contrôle) est refusé
  assert.match(await code(core.createAccount({ actorUid: su, session: {}, type: 'ELEVE', profil: eleve() })), /^unauthenticated/)
})
test('Réauthentification : les comptes privilégiés doivent confirmer leur PIN avant les opérations critiques (fenêtre limitée)', async () => {
  await reset(); const su = await bootSuper(); const s = await sess(su)
  clock.t += 16 * MIN                                                   // la confirmation faite en choisissant le PIN a expiré
  const e = await err(core.createAccount({ actorUid: su, session: s, type: 'ELEVE', profil: eleve() }))
  assert.equal(e.code, 'failed-precondition'); assert.deepEqual(e.details, { reauth: true })
  assert.match(await code(core.reauth({ uid: su, session: s, pin: '1357' })), /^permission-denied\|Code PIN incorrect/)       // un mauvais PIN n'ouvre rien (et compte comme échec)
  const r = await core.reauth({ uid: su, session: s, pin: '4821' }); assert.ok(r.jusqua > clock.t)
  assert.ok(await core.createAccount({ actorUid: su, session: s, type: 'ELEVE', profil: eleve() }))
  clock.t += 16 * MIN                                                                                                       // la fenêtre est expirée
  assert.equal((await err(core.createAccount({ actorUid: su, session: s, type: 'ELEVE', profil: eleve({ matricule: 'x2' }) }))).details.reauth, true)
  // un compte NON privilégié n'a pas à se réauthentifier
  await core.reauth({ uid: su, session: s, pin: '4821' }); const el = await ready(su, 'ELEVE', eleve({ matricule: 'x3' }))
  assert.equal(el.role, 'ELEVE')
  // un appel interne de confiance (scripts d'exploitation) n'est pas concerné
  assert.ok(await core.createAccount({ actorUid: su, type: 'ELEVE', profil: eleve({ matricule: 'x4' }) }))
  // les échecs de confirmation sont bloqués comme les échecs de connexion (3 pour un compte privilégié)
  for (let i = 0; i < 3; i++) await code(core.reauth({ uid: su, session: s, pin: '1357', ip: '5.5.5.5' }))
  assert.match(await code(core.reauth({ uid: su, session: s, pin: '4821', ip: '5.5.5.5' })), /^resource-exhausted/)
})
test('Historique : connexions, changements de PIN, créations et désactivations journalisés — sans jamais de PIN', async () => {
  await reset(); const su = await bootSuper(); await core.reauth({ uid: su, session: await sess(su), pin: '4821' })
  const el = await ready(su, 'ELEVE', eleve()); await core.setActive({ actorUid: su, session: await sess(su), uid: el.uid, actif: false })
  const acts = (await db.collection('auth-journal').get()).docs.map((d) => d.data().action)
  for (const a of ['compte.creation', 'pin.premiere_connexion', 'compte.desactivation', 'connexion_privilegie', 'reauthentification', 'identifiants.modification_super_admin']) assert.ok(acts.includes(a), a)
  const all = JSON.stringify((await db.collection('auth-journal').get()).docs.map((d) => d.data()))
  assert.ok(!all.includes('4821') && !all.includes(el.pin) && !/"pin"/i.test(all), 'aucun PIN dans le journal')
})
test('Ré-hachage transparent : un ancien hachage (scrypt N=16384) est renforcé à la première connexion réussie', async () => {
  await reset(); const su = await bootSuper(); const a = await ready(su, 'ELEVE', eleve())
  const salt = Buffer.from('0123456789abcdef'); const pre = createHmac('sha256', PEPPER).update(a.pin).digest()
  const key = scryptSync(pre, salt, 32, { N: 16384, r: 8, p: 1 })
  await db.collection('credentials').doc(a.uid).update({ hash: key.toString('base64'), salt: salt.toString('base64'), params: { algo: 'scrypt', N: 16384, r: 8, p: 1, keylen: 32, v: 1 } })
  assert.equal((await login(a.identifiant, a.pin, '3.3.3.3')).role, 'ELEVE')
  assert.equal((await db.collection('credentials').doc(a.uid).get()).data().params.N, 32768)
  assert.equal((await login(a.identifiant, a.pin, '3.3.3.3')).role, 'ELEVE')                // toujours vérifiable après ré-hachage
})
test('désactivation / réactivation / réinitialisation (retour à un PIN temporaire) / nouvel identifiant / modification du profil', async () => {
  await reset(); const su = await bootSuper(); const a = await ready(su, 'ELEVE', eleve())
  clock.t += 16 * MIN
  assert.equal((await err(core.setActive({ actorUid: su, session: await sess(su), uid: a.uid, actif: false }))).details.reauth, true)     // sans confirmation récente : refusé
  await core.reauth({ uid: su, session: await sess(su), pin: '4821' })
  await core.setActive({ actorUid: su, session: await sess(su), uid: a.uid, actif: false })
  assert.equal((await db.collection('students').doc(a.uid).get()).data().actif, false); assert.equal((await auth.getUser(a.uid)).disabled, true)
  assert.match(await code(login(a.identifiant, a.pin, '6.6.6.1')), /désactivé/)
  await core.setActive({ actorUid: su, session: await sess(su), uid: a.uid, actif: true }); assert.equal((await login(a.identifiant, a.pin, '6.6.6.2')).role, 'ELEVE')
  const r = await core.resetPin({ actorUid: su, session: await sess(su), uid: a.uid }); assert.equal(r.pinInitial, '0000')
  assert.match(await code(login(a.identifiant, a.pin, '6.6.6.3')), /^unauthenticated/); assert.equal((await login(a.identifiant, '0000', '6.6.6.3')).mustChange, true)   // retour au PIN temporaire : choix obligatoire
  const n = await core.regenerateId({ actorUid: su, session: await sess(su), uid: a.uid }); assert.notEqual(n.identifiant, a.identifiant)
  assert.match(await code(login(a.identifiant, '0000', '6.6.6.4')), /^unauthenticated/); assert.equal((await login(n.identifiant, '0000', '6.6.6.4')).role, 'ELEVE')
  assert.equal((await db.collection('identifiants').doc(a.identifiant).get()).exists, false)
  await core.updateProfile({ actorUid: su, session: await sess(su), uid: a.uid, profil: eleve({ classe: 'Première S2', serie: 'S2' }) })
  assert.equal((await db.collection('students').doc(a.uid).get()).data().classe, 'Première S2')
})
test('format : identifiant et PIN invalides refusés sans indice', async () => {
  await reset(); await bootSuper(); let n = 0
  for (const [i, p] of [['', ''], ['SUPER00', '4821'], ['SUPER001', '482'], ['SUPER001', 'abcd'], [null, null], ['SUPER001', 4821]]) assert.equal(await code(login(i, p, '7.7.7.' + (n++))), 'unauthenticated|Identifiant ou code PIN incorrect.')
})
test('migration : un compte existant garde son uid et ses données ; PIN initial temporaire (choix obligatoire) ; connexion vérifiée', async () => {
  await reset()
  const s = await auth.createUser({ email: 'eleve1@ex.sn', password: 'Ancien!Mdp2026' })
  await db.collection('users').doc(s.uid).set({ role: 'eleve' })
  await db.collection('students').doc(s.uid).set({ prenom: 'Aïssatou', nom: 'Gueye', classe: 'Première S2', serie: 'S2', matricule: 'LYN-7', actif: true })
  await db.collection('students').doc('autre').set({ prenom: 'X', nom: 'Y', classe: 'Première S2', matricule: 'LYN-7', actif: true })
  const c = classify({ users: { role: 'eleve' }, student: (await db.collection('students').doc(s.uid).get()).data() })
  assert.equal(c.mustChange, true)
  const r = await core.attachAccount({ uid: s.uid, type: c.type, profil: c.profil, pin: '0000', mustChange: c.mustChange })
  assert.equal(await core.verifyAccount(s.uid, '0000'), true); assert.equal(await core.verifyAccount(s.uid, '1234'), false)
  const l = await login(r.identifiant, '0000'); assert.equal(claims(l.token).uid, s.uid); assert.equal(l.mustChange, true)
  assert.equal((await db.collection('students').doc(s.uid).get()).data().matricule, 'LYN-7'); assert.equal((await auth.getUser(s.uid)).email, 'eleve1@ex.sn')
  assert.equal((await acc(s.uid)).securityVersion, 1)
})
test('récupération administrative du Super Administrateur : nouvel identifiant, sessions révoquées, jamais les valeurs par défaut', async () => {
  await reset(); const su = await bootSuper(); const before = await acc(su)
  const r = await core.emergencyReset(su)
  assert.notEqual(r.identifiant, '00000000'); assert.notEqual(r.pin, '0000'); assert.match(r.identifiant, /^[A-Z0-9]{8}$/)
  const l = await login(r.identifiant, r.pin); assert.equal(l.mustChange, true); assert.equal(claims(l.token).pc, true)
  assert.ok(claims(l.token).sv > before.securityVersion)
  assert.match(await code(login('SUPER001', '4821')), /^unauthenticated/)
  assert.match(await code(core.createAccount({ actorUid: su, session: { sv: before.securityVersion }, type: 'ELEVE', profil: eleve() })), /^unauthenticated/)       // ancienne session révoquée
  assert.ok((await db.collection('auth-journal').get()).docs.some((d) => d.data().action === 'compte.recuperation_urgence' && d.data().level === 'alert'))
  assert.match(await code(core.emergencyReset('inconnu')), /^not-found/)
})

test('Professeur : affectations (cibleAllowed) calculées d’après les élèves RÉELS ; emploi du temps validé et trié ; recalcul à la modification', async () => {
  await reset(); const su = await bootSuper()
  await db.collection('students').doc('s1').set({ classe: 'Terminale S2', niveauScolaire: 'Terminale', serie: 'S2', actif: true })
  await db.collection('students').doc('s2').set({ classe: 'Première S1', niveauScolaire: 'Première', serie: 'S1', actif: true })
  const slot = (o) => Object.assign({ jour: 'Lundi', debut: '08:00', fin: '10:00', classe: 'Terminale S2', matiere: 'Mathématiques', salle: '' }, o)
  const mk = (extra) => core.createAccount({ actorUid: su, type: 'PROFESSEUR', profil: Object.assign({ prenom: 'Moussa', nom: 'Ba', matieres: ['Mathématiques'], classes: ['Terminale S2'] }, extra) })
  const p = await mk({ classes: ['Terminale S2', 'Classe Inconnue'], emploiDuTemps: [slot({ jour: 'Mardi', debut: '10:00', fin: '12:00', salle: 'B2' }), slot()] })
  const u = (await db.collection('users').doc(p.uid).get()).data()
  assert.deepEqual(u.cibleAllowed.slice().sort(), ['classe:Classe Inconnue', 'classe:Terminale S2', 'gtd:Terminale|*', 'gtd:Terminale|S2'])   // GTD seulement pour les niveaux/séries réellement observés
  assert.deepEqual(u.emploiDuTemps.map((c) => c.jour + ' ' + c.debut), ['Lundi 08:00', 'Mardi 10:00'])                                         // trié par jour puis heure
  for (const bad of [[slot({ jour: 'Funday' })], [slot({ debut: '10:00', fin: '09:00' })], [slot({ debut: '8h', fin: '9h' })], [slot({ matiere: '' })], Array(61).fill(slot()), 'pas une liste'])
    assert.match(await code(mk({ matricule: 'x' + Math.random(), emploiDuTemps: bad })), /^invalid-argument/)
  // sans classe affectée : le champ existe (liste vide) → les règles interdisent toute cible ; sans emploi du temps : liste vide (rien d'inventé)
  const vide = await mk({ classes: [] }); const uv = (await db.collection('users').doc(vide.uid).get()).data()
  assert.deepEqual(uv.cibleAllowed, []); assert.deepEqual(uv.emploiDuTemps, [])
  // modification par l'administration : recalcul
  await core.updateProfile({ actorUid: su, uid: p.uid, profil: { prenom: 'Moussa', nom: 'Ba', matieres: ['Mathématiques'], classes: ['Première S1'], emploiDuTemps: [] } })
  const u2 = (await db.collection('users').doc(p.uid).get()).data()
  assert.deepEqual(u2.cibleAllowed.slice().sort(), ['classe:Première S1', 'gtd:Première|*', 'gtd:Première|S1']); assert.deepEqual(u2.emploiDuTemps, [])
})
