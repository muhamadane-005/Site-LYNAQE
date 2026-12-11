// Connexion par e-mail (Firebase Authentication, plan gratuit) : parcours réels dans le navigateur, sur les émulateurs Auth + Firestore.
// Couvre : Super Admin (e-mail + PIN 4 chiffres préfixé), administration / professeur / élève / ASCA (e-mail + mot de passe), redirection
// automatique vers l'espace du rôle, blocage de 60 s après 3 erreurs, comptes désactivés ou sans profil, désactivation en direct,
// changement de PIN, droits Firestore de chaque rôle sur la collection users.
// Lancement : voir tests/e2e/README.md (serveur du site sur 8099 + `firebase emulators:exec --only auth,firestore`).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, auth } = admin()

await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Comptes de simulation ───────── */
const PW = 'Mot-de-passe-Test-1'
const SA = { email: 'superadmin@sim.test', pin: '4821' }
const uid = {}
uid.sa = await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
uid.adm = await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
uid.prof = await createAccount('prof@sim.test', PW, 'prof', { nom: 'M. Prof SIM' })
uid.eleve = await createAccount('eleve@sim.test', PW, 'eleve', { nom: 'Élève SIM' })
await db.collection('students').doc(uid.eleve).set({ prenom: 'Élève', nom: 'SIM', classe: 'Terminale S1', niveauScolaire: 'Terminale', serie: 'S1', actif: true, simulation: true })
uid.asca = await createAccount('asca@sim.test', PW, 'asca', { nom: 'ASCA SIM' })
await db.collection('asca-users').doc(uid.asca).set({ nom: 'ASCA SIM', email: 'asca@sim.test', role: 'admin_asca', actif: true, simulation: true })
await db.collection('asca-classes').doc('lycee-terminale-s1').set({ nom: 'Terminale S1 (SIM)', cycle: 'lycee', simulation: true })
uid.off = await createAccount('desactive@sim.test', PW, 'eleve', { nom: 'Compte désactivé' }); await db.collection('users').doc(uid.off).update({ actif: false })
uid.stray = (await auth.createUser({ email: 'sans-profil@sim.test', password: PW })).uid       // compte Authentication SANS profil users/{uid}
uid.live = await createAccount('live@sim.test', PW, 'prof', { nom: 'Prof désactivé en direct' })
await db.collection('config').doc('site').set({ nom: 'LYNAQE' })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(hash = '') {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB, null, { timeout: 150000 }); await page.waitForTimeout(600)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })
  return page
}
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const vis = (page, sel) => page.locator(sel).first().isVisible().catch(() => false)
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const errShown = (page, id, re, ms = 30000) => until(page, ([e, r]) => { const el = document.getElementById(e); return !!el && getComputedStyle(el).display !== 'none' && !el.hidden && new RegExp(r, 'i').test(el.innerText) }, [id, re], ms)
const signedOut = (page) => until(page, () => !firebase.auth().currentUser, null, 25000)
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const menuLabels = (page) => page.$$eval('#sb-nav .sb-link', (a) => a.map((x) => x.innerText.trim()))
const clearLock = (page) => page.evaluate(() => { localStorage.removeItem('uauth_lock') })
async function login(page, mode, email, secret, sel = { u: '#al-user', p: '#al-pass', b: '#al-btn' }) {
  await page.evaluate((m) => setMode(m), mode)
  await page.fill(sel.u, email); await page.fill(sel.p, secret); await hit(page, sel.b)
}
const ADM = { u: '#al-user', p: '#al-pass', b: '#al-btn' }, ELV = { u: '#el-user', p: '#el-pass', b: '#el-btn' }

/* ═════════════ 1. Formulaires ═════════════ */
console.log('[1] Formulaires de connexion : e-mail + code')
const p1 = await open()
await p1.evaluate(() => setMode('admin'))
ok(await vis(p1, '#al-user[type="email"]') && await vis(p1, '#al-pass'), 'formulaire administration : champ e-mail + champ code')
ok(!/identifiant \(8|code pin \(4/i.test(await text(p1, '#adm-login')), 'plus aucune mention de l’identifiant à 8 caractères')
ok(await p1.evaluate(() => typeof firebase.functions === 'undefined'), 'le SDK Cloud Functions n’est plus chargé')
await p1.evaluate(() => setMode('eleve'))
ok(await vis(p1, '#el-user[type="email"]'), 'formulaire élève : champ e-mail')

/* ═════════════ 2. Super Admin : e-mail + PIN préfixé, blocage 60 s ═════════════ */
console.log('\n[2] Super Admin — e-mail + PIN de 4 chiffres, blocage temporaire')
await login(p1, 'admin', SA.email, '1111')
ok(await errShown(p1, 'al-err', 'incorrect'), 'mauvais PIN : message générique « incorrect »')
const msgBadPin = await text(p1, '#al-err')
await p1.fill('#al-user', 'inconnu@sim.test'); await p1.fill('#al-pass', '1111'); await hit(p1, '#al-btn')
ok(await until(p1, (m) => document.getElementById('al-err').innerText === m || /Trop/.test(document.getElementById('al-err').innerText), msgBadPin, 20000), 'e-mail inconnu : même message (l’existence du compte n’est pas révélée)')
await p1.fill('#al-pass', '2222'); await hit(p1, '#al-btn')
ok(await errShown(p1, 'al-err', 'Trop d.essais'), 'après 3 essais erronés : blocage annoncé avec compte à rebours')
ok(await p1.locator('#al-btn').isDisabled(), 'le bouton de connexion est désactivé pendant le blocage')
const left = await p1.evaluate(() => UAuth.lockLeft())
ok(left > 50 && left <= 60, 'durée du blocage ≈ 60 secondes', String(left))
await p1.fill('#al-user', SA.email); await p1.fill('#al-pass', SA.pin); await p1.evaluate(() => document.getElementById('al-btn').disabled = false); await hit(p1, '#al-btn')
await p1.waitForTimeout(800)
ok(await p1.evaluate(() => !firebase.auth().currentUser), 'même avec le bon PIN : aucune connexion pendant le blocage')
await clearLock(p1); await p1.reload({ waitUntil: 'domcontentloaded' }); await p1.waitForFunction(() => window.UAuth && window.DB, null, { timeout: 150000 }); await p1.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
await login(p1, 'admin', SA.email, SA.pin)
ok(await dashReady(p1), 'bon e-mail + bon PIN : tableau de bord du Super Admin')
const saMenu = await menuLabels(p1)
ok(saMenu.includes('Professeurs') && saMenu.includes('Messages de contact') && saMenu.includes('Administration et ASCA'), 'menu complet du Super Admin (gestion des comptes comprise)', saMenu.join(' | '))
ok(!saMenu.includes('Journal de sécurité'), 'plus de « Journal de sécurité » (supprimé avec l’ancien système)')
ok(await p1.evaluate(() => UAuth.session && UAuth.session.role === 'superadmin' && UAuth.session.espace === 'ADMINISTRATION'), 'session : rôle superadmin, espace ADMINISTRATION (lus dans users/{uid})')
ok(await p1.evaluate(async () => { const t = await firebase.auth().currentUser.getIdTokenResult(); return !t.claims.role && !t.claims.espace }), 'aucune « claim » personnalisée : le rôle ne vient que du profil Firestore')

/* ═════════════ 3. Super Admin : droits Firestore sur users ═════════════ */
console.log('\n[3] Super Admin — gestion de la collection users (règles Firestore)')
const sa1 = await p1.evaluate(async () => {
  const r = {}
  try { r.list = (await db.collection('users').get()).size } catch (e) { r.list = e.code }
  try { await db.collection('users').doc('creation-test').set({ role: 'prof', actif: true }); r.create = 'OK' } catch (e) { r.create = e.code }
  try { await db.collection('users').doc('creation-sa').set({ role: 'superadmin', actif: true }); r.createSa = 'OK' } catch (e) { r.createSa = e.code }
  try { await db.collection('users').doc('creation-test').delete(); r.del = 'OK' } catch (e) { r.del = e.code }
  return r
})
ok(typeof sa1.list === 'number' && sa1.list >= 7, 'lit tous les profils', JSON.stringify(sa1))
ok(sa1.create === 'OK' && sa1.del === 'OK', 'crée puis supprime un profil prof')
ok(/permission/.test(sa1.createSa), 'ne peut PAS créer un second superadmin', JSON.stringify(sa1))

/* ═════════════ 4. Changement de PIN (Mon compte) ═════════════ */
console.log('\n[4] Super Admin — changement du PIN depuis « Paramètres de sécurité »')
await p1.click('.sb-link:has-text("Paramètres de sécurité")'); await p1.waitForSelector('[id^="sec"][id$="-go"]', { timeout: 20000 })
const sid = await p1.evaluate(() => document.querySelector('[id^="sec"][id$="-go"]').id.replace(/-go$/, ''))
const setSec = async (o, n, c) => { await p1.fill(`#${sid}-old`, o); await p1.fill(`#${sid}-new`, n); await p1.fill(`#${sid}-conf`, c); await hit(p1, `#${sid}-go`) }
const secMsg = (re) => errShown(p1, sid + '-err', re, 30000)
ok((await text(p1, '#' + sid + '-id')).includes(SA.email), 'affiche l’adresse e-mail du compte')
await setSec(SA.pin, '0000', '0000'); ok(await secMsg('trop simple'), 'PIN 0000 refusé')
await setSec(SA.pin, '1234', '1234'); ok(await secMsg('trop simple'), 'PIN 1234 (suite) refusé')
await setSec(SA.pin, '5937', '5938'); ok(await secMsg('confirmation'), 'confirmation différente refusée')
await setSec('9999', '5937', '5937'); ok(await secMsg('incorrect'), 'ancien PIN erroné refusé (ré-authentification)')
await setSec(SA.pin, '5937', '5937'); ok(await secMsg('enregistrée'), 'nouveau PIN 5937 enregistré')
await p1.evaluate(() => doLogout()); ok(await signedOut(p1), 'déconnexion')
await clearLock(p1)
await login(p1, 'admin', SA.email, SA.pin); ok(await errShown(p1, 'al-err', 'incorrect'), 'l’ancien PIN ne fonctionne plus')
await clearLock(p1)
await login(p1, 'admin', SA.email, '5937'); ok(await dashReady(p1), 'le nouveau PIN ouvre le tableau de bord'); SA.pin = '5937'

/* ═════════════ 5. Administration : mêmes contenus, aucun compte ═════════════ */
console.log('\n[5] Rôle administration')
const p2 = await open()
await login(p2, 'admin', 'administration@sim.test', PW)
ok(await dashReady(p2), 'connexion e-mail + mot de passe : tableau de bord administration')
const admMenu = await menuLabels(p2)
ok(admMenu.includes('Élèves') && admMenu.includes('Palmarès') && admMenu.includes('Messages accueil'), 'menu : élèves, palmarès, annonces…', admMenu.join(' | '))
ok(!admMenu.includes('Professeurs') && !admMenu.includes('Administration et ASCA') && !admMenu.includes('Messages de contact') && !admMenu.includes('Idées reçues'), 'menu : aucune gestion de comptes ni boîtes de réception du Super Admin')
const ad = await p2.evaluate(async () => {
  const r = {}
  try { await db.collection('students').doc('stu-test').set({ nom: 'Test', actif: true }); r.stu = 'OK'; await db.collection('students').doc('stu-test').delete() } catch (e) { r.stu = e.code }
  try { await db.collection('palmares').doc('pal-test').set({ titre: 'x' }); r.pal = 'OK'; await db.collection('palmares').doc('pal-test').delete() } catch (e) { r.pal = e.code }
  try { await db.collection('users').doc('x-adm').set({ role: 'prof', actif: true }); r.userCreate = 'OK' } catch (e) { r.userCreate = e.code }
  try { r.users = (await db.collection('users').get()).size } catch (e) { r.users = e.code }
  try { await db.collection('users').doc(firebase.auth().currentUser.uid).update({ role: 'superadmin' }); r.escalate = 'OK' } catch (e) { r.escalate = e.code }
  return r
})
ok(ad.stu === 'OK' && ad.pal === 'OK', 'gère les fiches élèves et le contenu pédagogique', JSON.stringify(ad))
ok(/permission/.test(ad.userCreate) && /permission/.test(ad.users) && /permission/.test(ad.escalate), 'ne peut ni créer un compte, ni lister les comptes, ni s’octroyer le rôle superadmin', JSON.stringify(ad))

/* ═════════════ 6. Redirection automatique vers l'espace du rôle ═════════════ */
console.log('\n[6] Redirection vers l’espace du rôle')
const p3 = await open()
await login(p3, 'admin', 'prof@sim.test', PW)
const profOk = await until(p3, () => window.CURRENT_MODE === 'prof' && document.getElementById('adm-dash').style.display === 'block', null, 40000)
ok(profOk, 'professeur connecté depuis « Administration » → espace Professeur', await p3.evaluate(() => JSON.stringify({ mode: window.CURRENT_MODE, dash: document.getElementById('adm-dash').style.display, login: document.getElementById('adm-login').style.display, err: document.getElementById('al-err').innerText, sess: UAuth.session, uid: firebase.auth().currentUser && firebase.auth().currentUser.uid })))
ok((await menuLabels(p3)).includes('Mes classes'), 'menu professeur affiché')
await p3.context().close()
const p4 = await open()
await login(p4, 'admin', 'eleve@sim.test', PW)
ok(await until(p4, () => window.CURRENT_MODE === 'eleve' && document.getElementById('eleve-app').style.display !== 'none', null, 90000), 'élève connecté depuis « Administration » → espace Élève')
ok(!(await vis(p4, '#adm-dash')), 'le tableau de bord d’administration ne s’ouvre pas pour un élève')
await p4.context().close()
const p5 = await open()
await login(p5, 'eleve', 'eleve@sim.test', PW, ELV)
ok(await until(p5, () => document.getElementById('eleve-app').style.display !== 'none', null, 90000), 'élève : connexion directe dans l’Espace Élève')
await p5.evaluate(() => setMode('admin')); await p5.waitForTimeout(1200)
ok(!(await vis(p5, '#adm-dash')) && await p5.evaluate(() => window.CURRENT_MODE === 'eleve'), 'un élève qui ouvre « Administration » est ramené dans son espace')
const el = await p5.evaluate(async () => { const r = {}; try { r.users = (await db.collection('users').get()).size } catch (e) { r.users = e.code } try { await db.collection('students').doc('autre').set({ nom: 'x' }); r.write = 'OK' } catch (e) { r.write = e.code } return r })
ok(/permission/.test(el.users) && /permission/.test(el.write), 'un élève ne peut ni lister les comptes ni écrire une fiche élève', JSON.stringify(el))
await p5.context().close()
await p2.context().close()
const p6 = await open('#/espace/asca/prive'); await p6.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 120000 })
await p6.waitForSelector('#asca-login'); await p6.fill('#asca-id', 'asca@sim.test'); await p6.fill('#asca-pin', PW); await hit(p6, '#asca-login-btn')
ok(await until(p6, () => !!document.querySelector('.asca-shell'), null, 90000), 'ASCA : connexion e-mail + mot de passe → espace ASCA Privé')
await p6.context().close()
const p7 = await open()
await login(p7, 'admin', 'asca@sim.test', PW)
ok(await until(p7, () => window.CURRENT_MODE === 'asca', null, 90000), 'compte ASCA connecté depuis « Administration » → espace ASCA')

/* ═════════════ 7. Comptes refusés ═════════════ */
console.log('\n[7] Comptes désactivés ou sans profil')
await p7.context().close()
await p1.context().close()
const p8 = await open()
await login(p8, 'admin', 'desactive@sim.test', PW)
ok(await errShown(p8, 'al-err', 'désactivé') && await signedOut(p8), 'compte désactivé : message clair et session fermée')
await clearLock(p8)
await login(p8, 'admin', 'sans-profil@sim.test', PW)
ok(await errShown(p8, 'al-err', 'pas de profil') && await signedOut(p8), 'compte sans profil users/{uid} : refusé et déconnecté (inscription libre inopérante)')
const sp = await p8.evaluate(async () => { try { const c = await firebase.auth().createUserWithEmailAndPassword('intrus@sim.test', 'Intrus-Test-12'); return c.user.uid } catch (e) { return e.code } })
await p8.waitForTimeout(1500)
const intrus = await p8.evaluate(async () => { const r = {}; try { await db.collection('users').doc(firebase.auth().currentUser.uid).set({ role: 'superadmin', actif: true }); r.self = 'OK' } catch (e) { r.self = e.code || 'x' } try { r.cfg = (await db.collection('students').get()).size } catch (e) { r.cfg = e.code } return r })
ok(await signedOut(p8), 'inscription sauvage (createUser) : session fermée aussitôt par le site')
ok(!/OK/.test(intrus.self) && typeof intrus.cfg !== 'number', 'inscription sauvage : ni auto-attribution de rôle ni lecture des fiches élèves', JSON.stringify({ sp, intrus }))
await clearLock(p8)
await login(p8, 'admin', 'prof@sim.test', 'MauvaisMotDePasse'); ok(await errShown(p8, 'al-err', 'incorrect'), 'mauvais mot de passe : message générique')
await p8.fill('#al-user', 'pas-un-email'); await p8.fill('#al-pass', 'x'); await hit(p8, '#al-btn'); ok(await errShown(p8, 'al-err', 'e-mail'), 'adresse e-mail invalide : demandée à nouveau')

/* ═════════════ 8. Désactivation en direct et expiration ═════════════ */
console.log('\n[8] Désactivation en direct, inactivité')
await p8.context().close()
const p9 = await open()
await login(p9, 'admin', 'live@sim.test', PW)
ok(await until(p9, () => window.CURRENT_MODE === 'prof' && document.getElementById('adm-dash').style.display === 'block', null, 90000), 'professeur connecté')
await db.collection('users').doc(uid.live).update({ actif: false })
ok(await signedOut(p9), 'désactivé par le Super Admin pendant sa session → déconnecté automatiquement')
await p9.context().close()
const p10 = await open()
await login(p10, 'admin', 'administration@sim.test', PW); await dashReady(p10)
await p10.evaluate(() => UAuth._idleCheck())
ok(await signedOut(p10), 'inactivité prolongée → session fermée')
await p10.evaluate(() => UAuth._lockReset())

/* ═════════════ 9. Mot de passe oublié ═════════════ */
console.log('\n[9] Mot de passe oublié')
await p10.context().close()
const p11 = await open(); await p11.evaluate(() => setMode('admin'))
await p11.fill('#al-user', 'inconnu@sim.test'); await p11.evaluate(() => UAuth.forgot('al-user', 'al-err'))
ok(await errShown(p11, 'al-err', 'Si un compte existe'), 'réponse neutre, même pour une adresse inconnue')
const mails = await (await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/oobCodes')).json()
ok(!(mails.oobCodes || []).some((m) => m.email === 'inconnu@sim.test'), 'aucun e-mail envoyé pour une adresse inconnue')
await p11.fill('#al-user', 'prof@sim.test'); await p11.evaluate(() => UAuth.forgot('al-user', 'al-err')); await p11.waitForTimeout(1500)
const mails2 = await (await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/oobCodes')).json()
ok((mails2.oobCodes || []).some((m) => m.email === 'prof@sim.test' && m.requestType === 'PASSWORD_RESET'), 'e-mail de réinitialisation émis pour un compte existant')

const real = errors.filter((e) => !/permission|insufficient|Missing or insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue dans les pages', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
