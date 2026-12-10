/* Scripts d'exploitation (sauvegarde, migration, initialisation, récupération) exécutés pour de vrai sur les ÉMULATEURS.
   firebase emulators:exec --only firestore,auth --project demo-lynaqe "node --test --test-concurrency=1 functions/test/scripts.test.js" */
const test = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { initializeApp } = require('firebase-admin/app')
const { getFirestore } = require('firebase-admin/firestore')
const { getAuth } = require('firebase-admin/auth')

initializeApp({ projectId: 'demo-lynaqe' })
const db = getFirestore(), auth = getAuth()
const FS = 'http://' + process.env.FIRESTORE_EMULATOR_HOST, AU = 'http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST
const SCRIPTS = path.resolve(__dirname, '../scripts')
const ENV = Object.assign({}, process.env, { PIN_PEPPER: 'poivre-de-test-0123456789', GCLOUD_PROJECT: 'demo-lynaqe' })
const run = (script, args = []) => { const r = spawnSync(process.execPath, [path.join(SCRIPTS, script), ...args], { env: ENV, encoding: 'utf8' }); return { code: r.status, out: (r.stdout || '') + (r.stderr || '') } }
async function reset() { await fetch(FS + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' }); await fetch(AU + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' }) }

async function legacyWorld() {
  const mk = async (email, doc) => { const u = await auth.createUser({ email, password: 'Ancien!Mdp2026' }); return u.uid }
  const U = {}
  U.su = await mk('su@x.sn'); await db.collection('users').doc(U.su).set({ role: 'superadmin' })
  U.stu = await mk('stu@x.sn'); await db.collection('users').doc(U.stu).set({ role: 'eleve' }); await db.collection('students').doc(U.stu).set({ prenom: 'Awa', nom: 'Diop', classe: 'Terminale S1', serie: 'S1', matricule: 'M1', actif: true })
  U.stuOff = await mk('stuoff@x.sn'); await db.collection('users').doc(U.stuOff).set({ role: 'eleve' }); await db.collection('students').doc(U.stuOff).set({ prenom: 'Off', nom: 'Line', classe: 'Seconde A', matricule: 'M2', actif: false })
  U.prof = await mk('prof@x.sn'); await db.collection('users').doc(U.prof).set({ role: 'prof', nom: 'M. Ba', matieres: ['Maths'] })
  U.prov = await mk('prov@x.sn'); await db.collection('users').doc(U.prov).set({ role: 'proviseur' })
  U.ascaResp = await mk('ascaresp@x.sn'); await db.collection('users').doc(U.ascaResp).set({ role: 'asca' })
  U.gal = await mk('gal@x.sn'); await db.collection('users').doc(U.gal).set({ role: 'galerie', nom: 'Resp Galerie' })
  U.gtd = await mk('gtd@x.sn'); await db.collection('gtd').doc('g1').set({ nom: 'GTD1' }); await db.collection('users').doc(U.gtd).set({ role: 'gtd', gtdId: 'g1' })
  U.surv = await mk('surv@x.sn'); await db.collection('asca-users').doc(U.surv).set({ role: 'surveillant', cycle: 'lycee', nom: 'Cheikh Ndiaye', actif: true })
  U.colo = await mk('colo@x.sn'); await db.collection('asca-users').doc(U.colo).set({ role: 'colonel', nom: 'Le Colonel', actif: true })
  U.orphan = await mk('orphan@x.sn')
  return U
}

test('sauvegarde, migration (essai à blanc, application, idempotence, annulation), initialisation et récupération', async () => {
  await reset(); const U = await legacyWorld()
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'lynaqe-')); const bk = path.join(tmp, 'bk'), mg = path.join(tmp, 'mg')

  // 0. sauvegarde (lecture seule)
  const b = run('backup-auth.mjs', ['--out', bk]); assert.equal(b.code, 0, b.out)
  const authBk = JSON.parse(fs.readFileSync(path.join(bk, 'auth-users.json'), 'utf8')); assert.equal(authBk.length, 11)
  assert.ok(authBk.every((u) => u.passwordHash), 'les empreintes de mots de passe sont sauvegardées (migration réversible)')
  assert.ok(JSON.parse(fs.readFileSync(path.join(bk, 'manifest.json'), 'utf8')).files['auth-users.json'].sha256)

  // 1. essai à blanc : n'écrit RIEN
  const d = run('migrate-accounts.mjs'); assert.equal(d.code, 0, d.out); assert.match(d.out, /ESSAI À BLANC/)
  assert.equal((await db.collection('comptes').get()).size, 0); assert.equal((await db.collection('credentials').get()).size, 0)

  // 2. application
  const a = run('migrate-accounts.mjs', ['--apply', '--out', mg]); assert.equal(a.code, 0, a.out)
  const rep = JSON.parse(fs.readFileSync(path.join(mg, 'rapport.json'), 'utf8'))
  const types = Object.fromEntries((await db.collection('comptes').get()).docs.map((x) => [x.id, x.data().role]))
  assert.deepEqual(types[U.su], 'SUPER_ADMIN'); assert.equal(types[U.stu], 'ELEVE'); assert.equal(types[U.prof], 'PROFESSEUR'); assert.equal(types[U.gal], 'RESPONSABLE_GALERIE'); assert.equal(types[U.gtd], 'RESPONSABLE_GTD'); assert.equal(types[U.surv], 'SURVEILLANT')
  for (const k of ['prov', 'ascaResp', 'colo', 'orphan']) assert.equal(types[U[k]], undefined, k + ' ne doit pas être migré')
  assert.equal(rep.migres.length, 7); assert.equal(rep.nonMigres.length, 4); assert.equal(rep.echecs.length, 0)
  assert.ok(rep.migres.every((m) => m.verifie === true), 'chaque compte migré a été vérifié de bout en bout')
  assert.ok(rep.nonMigres.some((n) => n.retire && /Proviseur/.test(n.raison)) && rep.nonMigres.some((n) => /Responsable ASCA/.test(n.raison)), 'les comptes retirés sont signalés clairement')
  assert.equal((await db.collection('comptes').doc(U.stuOff).get()).data().actif, false, 'un élève désactivé reste désactivé')
  const secrets = JSON.parse(fs.readFileSync(path.join(mg, 'secrets.json'), 'utf8')); assert.equal(secrets.length, 3)   // SA, galerie, gtd : PIN temporaires (aucun pour élèves, professeurs, surveillants)
  assert.ok(secrets.every((x) => /^[0-9]{4}$/.test(x.pinTemporaire) && x.pinTemporaire !== '0000'))
  const csv = fs.readFileSync(path.join(mg, 'eleves-identifiants.csv'), 'utf8'); assert.equal(csv.trim().split('\n').length, 3)   // en-tête + 2 élèves
  // données et comptes Firebase intacts
  assert.equal((await db.collection('students').doc(U.stu).get()).data().matricule, 'M1'); assert.equal((await auth.getUser(U.stu)).email, 'stu@x.sn'); assert.equal((await db.collection('users').doc(U.su).get()).data().role, 'superadmin')
  assert.equal((await db.collection('users').doc(U.prov).get()).data().role, 'proviseur')
  assert.ok(!JSON.stringify((await db.collection('credentials').get()).docs.map((x) => x.data())).includes('"0000"'))

  // 3. idempotence : rien n'est dupliqué
  const ids1 = (await db.collection('identifiants').get()).size
  const a2 = run('migrate-accounts.mjs', ['--apply', '--out', path.join(tmp, 'mg2')]); assert.equal(a2.code, 0, a2.out)
  assert.equal((await db.collection('identifiants').get()).size, ids1); assert.equal((await db.collection('comptes').get()).size, 7)
  assert.equal(JSON.parse(fs.readFileSync(path.join(tmp, 'mg2', 'rapport.json'), 'utf8')).dejaMigres.length, 7)

  // 4. initialisation : ne touche jamais le Super Administrateur existant
  const i = run('init-super-admin.mjs'); assert.equal(i.code, 0, i.out); assert.match(i.out, /existe déjà/)
  assert.equal((await db.collection('identifiants').doc('00000000').get()).exists, false)
  assert.ok((await db.collection('comptes').get()).docs.every((x) => x.data().mustChange === true), 'tous les comptes migrés doivent choisir un PIN personnel à la première connexion')

  // 5. récupération du Super Administrateur existant : nouvel identifiant, jamais les valeurs par défaut
  const before = (await db.collection('comptes').doc(U.su).get()).data().identifiant
  const dry = run('recover-super-admin.mjs'); assert.equal(dry.code, 0); assert.match(dry.out, /--confirm/); assert.equal((await db.collection('comptes').doc(U.su).get()).data().identifiant, before, 'sans --confirm rien ne change')
  const rc = run('recover-super-admin.mjs', ['--confirm']); assert.equal(rc.code, 0, rc.out)
  const m = rc.out.match(/Identifiant : ([A-Z0-9]{8})[\s\S]*PIN temporaire : (\d{4})/); assert.ok(m, rc.out)
  assert.notEqual(m[1], before); assert.notEqual(m[1], '00000000'); assert.notEqual(m[2], '0000')
  assert.equal((await db.collection('comptes').doc(U.su).get()).data().mustChange, true)
  assert.ok(!fs.existsSync(path.join(tmp, 'secret')), 'rien n’est écrit sur le disque par la récupération')

  // 6. annulation de la migration
  const rb = run('migrate-accounts.mjs', ['--rollback', path.join(mg, 'rapport.json')]); assert.equal(rb.code, 0, rb.out)
  assert.equal((await db.collection('comptes').get()).size, 0); assert.equal((await db.collection('credentials').get()).size, 0); assert.equal((await db.collection('identifiants').get()).size, 0)
  assert.equal((await auth.listUsers()).users.length, 11); assert.equal((await db.collection('students').doc(U.stu).get()).data().matricule, 'M1')
})

test('initialisation sur une base vierge : identifiants ALÉATOIRES (jamais 00000000/0000), une seule fois', async () => {
  await reset()
  const i = run('init-super-admin.mjs'); assert.equal(i.code, 0, i.out)
  const m = i.out.match(/Identifiant\s*:\s*([A-Z0-9]{8})[\s\S]*PIN temporaire\s*:\s*(\d{4})/); assert.ok(m, i.out)
  assert.notEqual(m[1], '00000000'); assert.notEqual(m[2], '0000'); assert.ok(!/00000000/.test(i.out.replace(m[1], '')))
  const c = (await db.collection('comptes').where('role', '==', 'SUPER_ADMIN').get()); assert.equal(c.size, 1); assert.equal(c.docs[0].data().mustChange, true); assert.equal(c.docs[0].data().identifiant, m[1])
  const j = run('init-super-admin.mjs'); assert.match(j.out, /Aucune action/); assert.equal((await db.collection('comptes').get()).size, 1)
  assert.doesNotMatch(j.out, new RegExp(m[1]))     // jamais réaffiché
})
test('les scripts refusent de tourner sans poivre', async () => {
  const r = spawnSync(process.execPath, [path.join(SCRIPTS, 'init-super-admin.mjs')], { env: Object.assign({}, process.env, { PIN_PEPPER: '' }), encoding: 'utf8' })
  assert.equal(r.status, 2); assert.match(r.stderr, /PIN_PEPPER/)
})
