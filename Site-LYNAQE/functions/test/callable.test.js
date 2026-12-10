/* Test des Cloud Functions RÉELLES (émulateur Functions + Firestore + Auth) : appels HTTP au protocole « callable »,
   avec de vrais jetons de session, contrôle de révocation, en-têtes d'adresse forgés…
   firebase emulators:exec --only functions,firestore,auth --project demo-lynaqe "node --test --test-concurrency=1 functions/test/callable.test.js" */
const test = require('node:test')
const assert = require('node:assert/strict')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { makeCore } = require('../src/core')

const PEPPER = process.env.PIN_PEPPER || 'poivre-de-test-0123456789'
initializeApp({ projectId: 'demo-lynaqe' })
const db = getFirestore()
const core = makeCore({ db, auth: require('firebase-admin/auth').getAuth(), pepper: PEPPER })
const FN = process.env.API_BASE || 'http://127.0.0.1:5001/demo-lynaqe/europe-west1/'   // API_BASE : API portable (sans Blaze) au lieu des Cloud Functions
const AU = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST
const FS = 'http://' + process.env.FIRESTORE_EMULATOR_HOST

async function call(name, data, idToken, headers) {
  const r = await fetch(FN + name, { method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json' }, idToken ? { Authorization: 'Bearer ' + idToken } : {}, headers || {}), body: JSON.stringify({ data }) })
  const j = await r.json(); return { http: r.status, result: j.result, error: j.error || { status: 'SUCCES', message: JSON.stringify(j.result) } }   // « SUCCES » rend lisible un appel qui aurait dû être refusé
}
async function idTokenOf(customToken) {
  const r = await fetch(AU + '/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: customToken, returnSecureToken: true }) })
  const j = await r.json(); assert.ok(j.idToken, JSON.stringify(j)); return j.idToken
}
const claimsOf = (idToken) => JSON.parse(Buffer.from(idToken.split('.')[1], 'base64url').toString())
async function reset() {
  await fetch(FS + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
  await fetch(AU + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
}
/** connexion + (si exigé) choix du PIN personnel ; retourne un jeton d'identité complet */
async function fullLogin(identifiant, pin, newPin) {
  let r = await call('authLogin', { identifiant, pin })
  assert.ok(r.result, JSON.stringify(r.error))
  let tok = await idTokenOf(r.result.token)
  if (r.result.mustChange) {
    r = await call('authChangePin', { ancien: pin, nouveau: newPin, confirmation: newPin }, tok); assert.ok(r.result, JSON.stringify(r.error))
    tok = await idTokenOf(r.result.token)
  }
  return tok
}

test('chaîne complète : Super Administrateur → élève → professeur → ASCA, avec PIN temporaire, réauthentification et jetons à version', async () => {
  await reset(); const init = await core.initSuperAdmin()
  // 1. Le Super Administrateur (identifiants temporaires aléatoires) : jeton « en attente », rien n'est autorisé
  let r = await call('authLogin', { identifiant: init.identifiant, pin: init.pinTemporaire })
  assert.equal(r.result.mustChange, true)
  let tok = await idTokenOf(r.result.token); assert.equal(claimsOf(tok).pc, true); assert.ok(claimsOf(tok).sv >= 1)
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'A', nom: 'B', classe: 'T S1' } }, tok)).error.status, 'FAILED_PRECONDITION')
  assert.equal((await call('authChangeCredentials', { ancien: init.pinTemporaire, nouvelIdentifiant: '00000000', nouveauPin: '4821', confirmation: '4821' }, tok)).error.status, 'INVALID_ARGUMENT')
  r = await call('authChangeCredentials', { ancien: init.pinTemporaire, nouvelIdentifiant: 'LYNAQE01', nouveauPin: '5827', confirmation: '5827' }, tok)
  assert.equal(r.result.identifiant, 'LYNAQE01')
  const su = await idTokenOf(r.result.token); assert.equal(claimsOf(su).pc, undefined); assert.equal(claimsOf(su).role, 'SUPER_ADMIN')
  assert.equal((await call('authChangePin', { ancien: '5827', nouveau: '2468', confirmation: '2468' }, tok)).error.status, 'UNAUTHENTICATED')   // l'ancien jeton (version périmée) est mort
  // 2. Opération critique : le PIN est redemandé quand la confirmation a expiré
  await db.collection('comptes').doc(claimsOf(su).user_id || claimsOf(su).sub).update({ reauthUntilMs: 0 })
  r = await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'Awa', nom: 'Diop', classe: 'Terminale S1', serie: 'S1', matricule: 'M-1' } }, su)
  assert.equal(r.error.status, 'FAILED_PRECONDITION'); assert.deepEqual(r.error.details, { reauth: true })
  assert.equal((await call('authReauth', { pin: '1357' }, su)).error.status, 'PERMISSION_DENIED')
  assert.ok((await call('authReauth', { pin: '5827' }, su)).result.ok)
  r = await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'Awa', nom: 'Diop', classe: 'Terminale S1', serie: 'S1', matricule: 'M-1' } }, su)
  const eleve = r.result; assert.match(eleve.identifiant, /^[A-Z0-9]{8}$/); assert.equal(eleve.pinInitial, '0000')
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'A', nom: 'B', classe: 'x' } })).error.status, 'UNAUTHENTICATED')   // sans session
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'A', nom: 'B', classe: 'x' } }, 'jeton.forge.invalide')).error.status, 'UNAUTHENTICATED')
  // 3. L'élève : PIN initial TEMPORAIRE, choix obligatoire, 0000 inutilisable ensuite, aucun pouvoir d'administration
  r = await call('authLogin', { identifiant: eleve.identifiant, pin: '0000' }); assert.equal(r.result.mustChange, true); assert.equal(r.result.espace, 'ELEVES')
  const pend = await idTokenOf(r.result.token); assert.equal(claimsOf(pend).pc, true)
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'X', nom: 'Y', classe: 'Z' } }, pend)).error.status, 'FAILED_PRECONDITION')
  for (const p of ['0000', '1111', '1234']) assert.equal((await call('authChangePin', { ancien: '0000', nouveau: p, confirmation: p }, pend)).error.status, 'INVALID_ARGUMENT', p)
  r = await call('authChangePin', { ancien: '0000', nouveau: '1357', confirmation: '1357' }, pend); const el = await idTokenOf(r.result.token)
  assert.equal(claimsOf(el).pc, undefined)
  assert.equal((await call('authLogin', { identifiant: eleve.identifiant, pin: '0000' })).error.status, 'UNAUTHENTICATED')
  assert.equal((await call('authLogin', { identifiant: eleve.identifiant, pin: '1357' })).result.mustChange, false)
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'X', nom: 'Y', classe: 'Z' } }, el)).error.status, 'PERMISSION_DENIED')
  // 4. Professeur, Super Administrateur ASCA (PIN temporaire pour chacun), puis surveillant créé par le Super Administrateur ASCA
  r = await call('adminCreateAccount', { type: 'PROFESSEUR', profil: { prenom: 'Moussa', nom: 'Ba', matieres: ['Maths'] } }, su)
  const pt = await fullLogin(r.result.identifiant, '0000', '7391'); assert.equal((await call('adminCreateAccount', { type: 'SURVEILLANT', profil: { prenom: 'A', nom: 'B', cycle: 'lycee' } }, pt)).error.status, 'PERMISSION_DENIED')
  r = await call('adminCreateAccount', { type: 'SUPER_ADMIN_ASCA', profil: { prenom: 'Fatou', nom: 'Sy' } }, su); const ascaId = r.result.identifiant
  let at = await fullLogin(ascaId, '0000', '3917')
  { const aUid = (await db.collection('comptes').where('identifiant', '==', ascaId).get()).docs[0].id; await db.collection('comptes').doc(aUid).update({ reauthUntilMs: 0 }) }     // la confirmation faite en choisissant le PIN a expiré
  assert.equal((await call('adminCreateAccount', { type: 'SURVEILLANT', profil: { prenom: 'Cheikh', nom: 'Ndiaye', cycle: 'lycee' } }, at)).error.status, 'FAILED_PRECONDITION')    // compte privilégié : PIN à confirmer
  assert.ok((await call('authReauth', { pin: '3917' }, at)).result.ok)
  r = await call('adminCreateAccount', { type: 'SURVEILLANT', profil: { prenom: 'Cheikh', nom: 'Ndiaye', cycle: 'lycee' } }, at); assert.ok(r.result.identifiant)
  assert.equal((await call('adminCreateAccount', { type: 'ELEVE', profil: { prenom: 'A', nom: 'B', classe: 'x' } }, at)).error.status, 'PERMISSION_DENIED')
  assert.equal((await call('adminResetPin', { uid: claimsOf(el).user_id || claimsOf(el).sub }, at)).error.status, 'PERMISSION_DENIED')
  // 5. RÉVOCATION IMMÉDIATE : l'administrateur désactive le Super Administrateur ASCA → son jeton, encore valide ~1 h, est refusé tout de suite
  const ascaUid = claimsOf(at).user_id || claimsOf(at).sub
  assert.ok((await call('authReauth', { pin: '3917' }, at)).result.ok)
  await call('authReauth', { pin: '5827' }, su)
  r = await call('adminSetActive', { uid: ascaUid, actif: false }, su); assert.ok(r.result.ok, JSON.stringify(r.error))
  for (const [n, d] of [['adminCreateAccount', { type: 'SURVEILLANT', profil: { prenom: 'Z', nom: 'Z', cycle: 'lycee' } }], ['authReauth', { pin: '3917' }], ['authChangePin', { ancien: '3917', nouveau: '2846', confirmation: '2846' }]]) {
    const x = await call(n, d, at); assert.equal(x.error.status, 'UNAUTHENTICATED', n); assert.equal(x.error.details && x.error.details.logout, true, n + ' → déconnexion demandée au client')
  }
  assert.equal((await call('authLogin', { identifiant: ascaId, pin: '3917' })).error.status, 'PERMISSION_DENIED')              // plus de nouvelle session
  r = await call('adminSetActive', { uid: ascaUid, actif: true }, su); assert.ok(r.result.ok)
  assert.equal((await call('authReauth', { pin: '3917' }, at)).error.status, 'UNAUTHENTICATED')                                // l'ancien jeton ne « revit » pas à la réactivation
  at = await fullLogin(ascaId, '3917'); assert.ok((await call('authReauth', { pin: '3917' }, at)).result.ok)                 // une NOUVELLE session fonctionne
  // 6. aucun détail technique ne fuit
  const bad = await call('adminCreateAccount', { type: 'ELEVE', profil: null }, su); assert.ok(bad.error); assert.ok(!/stack|at |\.js/.test(bad.error.message))
})

test('adresse IP : un en-tête X-Forwarded-For / X-Real-IP forgé ne change JAMAIS l’identité de l’appelant', async () => {
  await reset(); const init = await core.initSuperAdmin()
  const REAL = '10.9.9.9'                                                       // l'adresse « réelle » (simulée par l'en-tête de test, réservé à l'émulateur)
  const hdr = (i) => ({ 'X-Emulator-Client-Ip': REAL, 'X-Forwarded-For': '203.0.113.' + i + ', 198.51.100.' + i, 'X-Real-IP': '192.0.2.' + i, 'CF-Connecting-IP': '198.18.0.' + i })
  const w = await call('authWhoami', {}, null, hdr(7))
  assert.equal(w.result.mode, 'emulator'); assert.equal(w.result.ip, REAL); assert.equal(w.result.enTetesSuspects, true)
  const w2 = await call('authWhoami', {}, null, { 'X-Forwarded-For': '203.0.113.50' })      // aucun en-tête de test : un X-Forwarded-For seul n'est PAS une adresse
  // Cloud Functions : l'émulateur n'expose pas l'adresse de connexion → « inconnue » ; API portable : adresse réelle de la connexion (127.0.0.1). Jamais celle de l'en-tête.
  assert.notEqual(w2.result.ip, '203.0.113.50'); assert.ok(w2.result.ip === 'inconnue' || (process.env.API_BASE && w2.result.ip === '127.0.0.1'), w2.result.ip); assert.equal(w2.result.enTetesSuspects, true)
  // l'attaquant change d'adresse « déclarée » à chaque tentative pour contourner le blocage : en vain (compte privilégié : 3 échecs)
  const statuses = []
  for (let i = 0; i < 6; i++) statuses.push((await call('authLogin', { identifiant: init.identifiant, pin: '9317' }, null, hdr(i))).error.status)
  assert.deepEqual(statuses.slice(0, 3), Array(3).fill('UNAUTHENTICATED')); assert.ok(statuses.slice(3).every((x) => x === 'RESOURCE_EXHAUSTED'), statuses.join(','))
  assert.equal((await call('authLogin', { identifiant: init.identifiant, pin: init.pinTemporaire }, null, hdr(123))).error.status, 'RESOURCE_EXHAUSTED')
  // une AUTRE adresse réelle n'est pas bloquée par l'attaquant (il ne peut pas enfermer la victime)
  assert.equal((await call('authLogin', { identifiant: init.identifiant, pin: init.pinTemporaire }, null, { 'X-Emulator-Client-Ip': '10.1.1.1' })).result.mustChange, true)
  const alerts = (await db.collection('auth-journal').get()).docs.map((d) => d.data().action)
  assert.ok(alerts.includes('alerte.en_tetes_ip_falsifies') && alerts.includes('alerte.verrouillage_adresse'))
})
test('messages identiques pour un identifiant inconnu (aucune énumération de comptes) via les Cloud Functions', async () => {
  await reset(); await core.initSuperAdmin()
  const seen = []
  for (let i = 0; i < 4; i++) { const r = await call('authLogin', { identifiant: 'ZZZZ' + (1000 + i), pin: '1111' }); seen.push(r.error.status + '|' + r.error.message) }
  assert.ok(seen.every((x) => x === 'UNAUTHENTICATED|Identifiant ou code PIN incorrect.'), seen.join(' ; '))
})
