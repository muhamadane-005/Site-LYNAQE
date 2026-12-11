// Gestion des comptes par le Super Administrateur (100 % navigateur + Firestore, plan gratuit) : création des 4 types de compte via la
// seconde instance Firebase « SecondaryAuth », profils users/{uid} (+ students/ ou asca-users/), connexion de la personne créée,
// désactivation / réactivation, e-mail de réinitialisation, import CSV, et limites du rôle « administration ».
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, auth } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
const saUid = await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
await db.collection('config').doc('scolarite').set({ niveaux: [{ nom: 'Terminale', series: ['S2'] }], classes: ['Terminale S2'], source: 'simulation' })
await db.collection('asca-classes').doc('lycee-terminale-s2').set({ nom: 'Terminale S2', cycle: 'lycee', simulation: true })
// un élève existant (pour que « Terminale S2 » ait un niveau/série réels : les affectations du professeur en sont déduites)
const oldStu = await createAccount('ancien@sim.test', PW, 'eleve', { nom: 'Ancien SIM' })
await db.collection('students').doc(oldStu).set({ uid: oldStu, email: 'ancien@sim.test', prenom: 'Ancien', nom: 'SIM', classe: 'Terminale S2', serie: 'S2', niveau: 'Lycée', niveauScolaire: 'Terminale', actif: true, matricule: 'SIM-0' })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.Accounts && window.DB && window.Exo, null, { timeout: 150000 }); await page.waitForTimeout(600)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })
  return page
}
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label) => { await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(900) }
const loaded = (page) => until(page, () => window.CPT && CPT.loaded && !document.querySelector('#adm-main .loading-msg'), null, 40000)
const errBox = (page, re) => until(page, (r) => { const e = document.getElementById('cpt-err'); return !!e && getComputedStyle(e).display !== 'none' && new RegExp(r, 'i').test(e.innerText) }, re, 30000)
async function login(page, mode, email, secret) {
  await page.evaluate((m) => setMode(m), mode)
  const [i, p, b] = mode === 'eleve' ? ['#el-user', '#el-pass', '#el-btn'] : ['#al-user', '#al-pass', '#al-btn']
  await page.fill(i, email); await page.fill(p, secret); await hit(page, b)
}
const created = async (page, email) => { const ok1 = await until(page, (m) => { const c = document.querySelector('.cpt-creds tbody tr:first-child .cpt-id'); return !!c && (!m || c.innerText === m) }, email || null, 60000); if (!ok1) return null
  const cells = await page.$$eval('.cpt-creds tbody tr:first-child .cpt-id', (e) => e.map((x) => x.innerText)); return { email: cells[0], password: cells[1] } }

/* ═════════════ A. Création d'un professeur ═════════════ */
console.log('[A] Super Admin — création d’un professeur (SecondaryAuth)')
const adm = await open(); await login(adm, 'admin', SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin')
await panel(adm, 'Professeurs'); await loaded(adm)
ok(await adm.locator('input[name="c-classe"]').count() === 1, 'le formulaire propose les classes réelles')
await adm.fill('#c-prenom', 'Moussa'); await adm.fill('#c-nom', 'Professeur SIM'); await adm.fill('#c-email', 'prof.sim@sim.test')
await adm.fill('#c-matieres', 'Mathématiques, Physique'); await adm.check('input[name="c-classe"][value="Terminale S2"]')
await adm.click('button:has-text("Ajouter un créneau")')
await adm.selectOption('#c-edt-0-jour', 'Lundi'); await adm.fill('#c-edt-0-debut', '08:00'); await adm.fill('#c-edt-0-fin', '10:00'); await adm.fill('#c-edt-0-matiere', 'Mathématiques'); await adm.fill('#c-edt-0-classe', 'Terminale S2')
const uidBefore = await adm.evaluate(() => firebase.auth().currentUser.uid)
await hit(adm, '#cpt-go')
const pCred = await created(adm, 'prof.sim@sim.test')
ok(!!pCred && pCred.email === 'prof.sim@sim.test' && pCred.password.length >= 12, 'compte créé : adresse e-mail + mot de passe initial généré affiché', JSON.stringify(pCred))
ok(await adm.evaluate((u) => firebase.auth().currentUser.uid === u, uidBefore), 'le Super Admin reste connecté sous SON compte (seconde instance)')
ok(await adm.evaluate(() => firebase.app('SecondaryAuth').auth().currentUser === null), 'la seconde instance ne garde aucune session')
const pU = await auth.getUserByEmail('prof.sim@sim.test'), pDoc = (await db.collection('users').doc(pU.uid).get()).data()
ok(pDoc.role === 'prof' && pDoc.actif === true && pDoc.email === 'prof.sim@sim.test' && pDoc.creePar === saUid && !!pDoc.creeLe && pDoc.prenom === 'Moussa' && pDoc.nom === 'Moussa Professeur SIM', 'users/{uid} : email, nom, prenom, role, actif, creePar, creeLe', JSON.stringify(pDoc))
ok(JSON.stringify(pDoc.cibleAllowed.slice().sort()) === '["classe:Terminale S2","gtd:Terminale|*","gtd:Terminale|S2"]' && pDoc.emploiDuTemps.length === 1, 'affectations déduites des élèves réels + emploi du temps')
await adm.fill('#c-prenom', 'X'); await adm.fill('#c-nom', 'Doublon'); await adm.fill('#c-email', 'prof.sim@sim.test'); await hit(adm, '#cpt-go')
ok(await errBox(adm, 'déjà utilisée'), 'adresse e-mail déjà utilisée : refusée clairement')
await adm.fill('#c-email', 'pas-un-email'); await hit(adm, '#cpt-go'); ok(await errBox(adm, 'invalide'), 'adresse e-mail invalide : refusée')
await adm.fill('#c-email', 'court@sim.test'); await adm.fill('#c-pass', '123'); await hit(adm, '#cpt-go'); ok(await errBox(adm, '8 caractères'), 'mot de passe trop court : refusé')
ok((await db.collection('users').where('role', '==', 'prof').get()).size === 1, 'aucun profil créé par les tentatives refusées')

/* ═════════════ B. La personne créée se connecte ═════════════ */
console.log('\n[B] Le professeur créé se connecte')
const pr = await open(); await login(pr, 'admin', pCred.email, pCred.password)
ok(await until(pr, () => window.CURRENT_MODE === 'prof' && document.getElementById('adm-dash').style.display === 'block', null, 90000), 'connexion e-mail + mot de passe initial → espace Professeur')
await pr.context().close()

/* ═════════════ C. Élève (users + students) ═════════════ */
console.log('\n[C] Création d’un élève')
await panel(adm, 'Élèves'); await loaded(adm)
await adm.fill('#c-prenom', 'Awa'); await adm.fill('#c-nom', 'Diop'); await adm.fill('#c-email', 'awa@sim.test'); await adm.fill('#c-pass', 'Eleve-Awa-2026'); await adm.fill('#c-matricule', 'SIM-A'); await adm.fill('#c-classe', 'Terminale S2'); await adm.selectOption('#c-serie', 'S2')
await hit(adm, '#cpt-go')
const eCred = await created(adm, 'awa@sim.test')
ok(!!eCred && eCred.password === 'Eleve-Awa-2026', 'élève créé avec le mot de passe saisi')
const eU = await auth.getUserByEmail('awa@sim.test')
const eUser = (await db.collection('users').doc(eU.uid).get()).data(), eStu = (await db.collection('students').doc(eU.uid).get()).data()
ok(eUser.role === 'eleve' && eUser.actif === true && eStu.classe === 'Terminale S2' && eStu.actif === true && eStu.email === 'awa@sim.test' && eStu.niveauScolaire === 'Terminale', 'users/{uid} (eleve) ET students/{uid} (classe, niveau scolaire déduit, actif)', JSON.stringify(eStu))
await adm.fill('#c-prenom', 'Bis'); await adm.fill('#c-nom', 'Doublon'); await adm.fill('#c-email', 'bis@sim.test'); await adm.fill('#c-matricule', 'SIM-A'); await adm.fill('#c-classe', 'Terminale S2'); await hit(adm, '#cpt-go')
ok(await errBox(adm, 'matricule'), 'matricule déjà attribué : refusé')
ok((await auth.listUsers()).users.every((u) => u.email !== 'bis@sim.test'), 'aucun compte créé quand la fiche est refusée')
const stu = await open(); await login(stu, 'eleve', 'awa@sim.test', 'Eleve-Awa-2026')
ok(await until(stu, () => document.getElementById('eleve-app').style.display !== 'none', null, 90000), 'l’élève créé accède à l’Espace Élève')
await stu.context().close()

/* ═════════════ D. Comptes ASCA : users + asca-users ═════════════ */
console.log('\n[D] Comptes ASCA')
await panel(adm, 'Administration et ASCA'); await loaded(adm)
await adm.selectOption('#c-type', 'SUPER_ADMIN_ASCA'); await adm.fill('#c-prenom', 'Admin'); await adm.fill('#c-nom', 'ASCA SIM'); await adm.fill('#c-email', 'adminasca@sim.test'); await adm.fill('#c-pass', 'Admin-Asca-2026'); await hit(adm, '#cpt-go')
ok(!!(await created(adm, 'adminasca@sim.test')), 'administrateur ASCA créé')
await adm.selectOption('#c-type', 'SURVEILLANT'); await adm.fill('#c-prenom', 'Sur'); await adm.fill('#c-nom', 'Veillant'); await adm.fill('#c-email', 'surv@sim.test'); await adm.fill('#c-pass', ''); await adm.selectOption('#c-cycle', 'lycee'); await hit(adm, '#cpt-go')
ok(!!(await created(adm, 'surv@sim.test')), 'surveillant ASCA créé (cycle lycée)')
await adm.selectOption('#c-type', 'RESPONSABLE_CLASSE'); await adm.fill('#c-prenom', 'Resp'); await adm.fill('#c-nom', 'Classe'); await adm.fill('#c-email', 'rc@sim.test'); await adm.selectOption('#c-classeid', 'lycee-terminale-s2'); await adm.fill('#c-resp', 'Hygiène'); await hit(adm, '#cpt-go')
ok(!!(await created(adm, 'rc@sim.test')), 'responsable de classe ASCA créé')
await adm.selectOption('#c-type', 'ADMINISTRATION'); await adm.fill('#c-prenom', 'Ad'); await adm.fill('#c-nom', 'Ministration'); await adm.fill('#c-email', 'adm2@sim.test'); await hit(adm, '#cpt-go')
ok(!!(await created(adm, 'adm2@sim.test')), 'compte administration créé')
const aU = await auth.getUserByEmail('adminasca@sim.test'), sU = await auth.getUserByEmail('surv@sim.test'), rU = await auth.getUserByEmail('rc@sim.test'), dU = await auth.getUserByEmail('adm2@sim.test')
const g = async (c, u) => (await db.collection(c).doc(u.uid).get()).data()
ok((await g('users', aU)).role === 'asca' && (await g('asca-users', aU)).role === 'admin_asca' && (await g('asca-users', aU)).actif === true, 'admin ASCA : users (asca) + asca-users (admin_asca)')
ok((await g('users', sU)).role === 'asca' && (await g('asca-users', sU)).role === 'surveillant' && (await g('asca-users', sU)).cycle === 'lycee', 'surveillant : asca-users (surveillant, cycle)')
const rcDoc = await g('asca-users', rU)
ok(rcDoc.role === 'admin_classe' && rcDoc.classeId === 'lycee-terminale-s2' && rcDoc.cycle === 'lycee' && rcDoc.classeNom === 'Terminale S2' && rcDoc.responsabilite === 'Hygiène', 'responsable de classe : classe, cycle et responsabilité', JSON.stringify(rcDoc))
ok((await g('users', dU)).role === 'administration', 'administration : users (administration)')
const asc = await open(); await asc.goto(BASE + '#/espace/asca/prive', { waitUntil: 'domcontentloaded' }); await asc.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 120000 })
await asc.waitForSelector('#asca-login'); await asc.fill('#asca-id', 'adminasca@sim.test'); await asc.fill('#asca-pin', 'Admin-Asca-2026'); await hit(asc, '#asca-login-btn')
ok(await until(asc, () => !!document.querySelector('.asca-shell'), null, 90000), 'l’administrateur ASCA créé accède à ASCA Privé')
await asc.context().close()

/* ═════════════ E. Désactivation / réactivation / réinitialisation ═════════════ */
console.log('\n[E] Désactivation, réactivation, réinitialisation')
await panel(adm, 'Professeurs'); await loaded(adm)
await adm.locator('tr[data-uid]', { hasText: 'Professeur SIM' }).locator('button[title="Désactiver"]').click()
ok(await until(adm, () => [...document.querySelectorAll('tr[data-uid]')].some((r) => r.innerText.includes('Professeur SIM') && r.innerText.includes('Désactivé')), null, 30000), 'le professeur apparaît « Désactivé »')
ok((await db.collection('users').doc(pU.uid).get()).data().actif === false, 'users/{uid}.actif = false')
const off = await open(); await login(off, 'admin', pCred.email, pCred.password)
ok(await until(off, () => { const e = document.getElementById('al-err'); return e && /désactivé/.test(e.innerText) && !firebase.auth().currentUser }, null, 60000), 'un compte désactivé ne peut plus se connecter')
await off.context().close()
await adm.locator('tr[data-uid]', { hasText: 'Professeur SIM' }).locator('button[title="Réactiver"]').click()
ok(await until(adm, () => [...document.querySelectorAll('tr[data-uid]')].some((r) => r.innerText.includes('Professeur SIM') && r.innerText.includes('Actif')), null, 30000), 'réactivation')
const on = await open(); await login(on, 'admin', pCred.email, pCred.password)
ok(await until(on, () => window.CURRENT_MODE === 'prof' && document.getElementById('adm-dash').style.display === 'block', null, 90000), 'après réactivation, la connexion refonctionne'); await on.context().close()
await adm.locator('tr[data-uid]', { hasText: 'Professeur SIM' }).locator('button[title^="Envoyer un e-mail"]').click(); await adm.waitForTimeout(1500)
const oob = await (await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/oobCodes')).json()
ok((oob.oobCodes || []).filter((m) => m.email === 'prof.sim@sim.test' && m.requestType === 'PASSWORD_RESET').length >= 2, 'e-mail de réinitialisation envoyé (en plus de celui joint à la création)')
await adm.locator('tr[data-uid]', { hasText: 'Professeur SIM' }).locator('button[title="Modifier"]').click()
await adm.waitForSelector('#c-matieres'); await adm.fill('#c-matieres', 'Mathématiques'); await hit(adm, '#cpt-go')
ok(await until(adm, () => !document.getElementById('cpt-form-title') || /Créer/.test(document.getElementById('cpt-form-title').innerText), null, 30000) && (await db.collection('users').doc(pU.uid).get()).data().matieres.join() === 'Mathématiques', 'modification de la fiche enregistrée')

/* ═════════════ F. Import CSV d'élèves ═════════════ */
console.log('\n[F] Import CSV')
await panel(adm, 'Élèves'); await loaded(adm)
await adm.fill('#cpt-bulk-text', 'prenom;nom;email;classe;serie;matricule\nCsv;Un;csv1@sim.test;Terminale S2;S2;CSV-1\nCsv;Deux;csv2@sim.test;Terminale S2;S2;CSV-2\nCsv;Faux;pas-un-email;Terminale S2;S2;CSV-3')
await hit(adm, '#cpt-bulk-go')
ok(await until(adm, () => { const e = document.getElementById('cpt-bulk-err'); return e && getComputedStyle(e).display !== 'none' && /Ligne 4/.test(e.innerText) }, null, 20000), 'une ligne invalide bloque l’import avec son numéro')
await adm.fill('#cpt-bulk-text', 'prenom;nom;email;classe;serie;matricule\nCsv;Un;csv1@sim.test;Terminale S2;S2;CSV-1\nCsv;Deux;csv2@sim.test;Terminale S2;S2;CSV-2')
await hit(adm, '#cpt-bulk-go')
ok(await until(adm, () => /2 compte\(s\) créé\(s\)/.test(document.querySelector('.cpt-creds') ? document.querySelector('.cpt-creds').innerText : ''), null, 90000), '2 comptes élèves créés d’un coup')
ok((await db.collection('students').where('matricule', 'in', ['CSV-1', 'CSV-2']).get()).size === 2 && (await auth.getUserByEmail('csv2@sim.test')).uid.length > 5, 'fiches students et comptes Authentication créés')
const stillMe = await adm.evaluate((u) => firebase.auth().currentUser.uid === u, uidBefore)
ok(stillMe, 'le Super Admin est toujours connecté après toutes ces créations')
await adm.evaluate(() => doLogout())

/* ═════════════ G. Rôle administration : fiches élèves seulement ═════════════ */
console.log('\n[G] Rôle administration')
const ad = await open(); await login(ad, 'admin', 'administration@sim.test', PW); await dashReady(ad)
await panel(ad, 'Élèves'); await loaded(ad)
const adTxt = await text(ad, '#adm-main')
ok(adTxt.includes('Awa Diop') && adTxt.includes('Csv Un'), 'voit les fiches élèves')
ok(await ad.locator('#c-email').count() === 0 && await ad.locator('#cpt-bulk-text').count() === 0, 'aucun formulaire de création de compte ni import')
ok(await ad.locator('button[title^="Envoyer un e-mail"]').count() === 0, 'aucune réinitialisation de mot de passe d’autrui')
await ad.locator('tr[data-uid]', { hasText: 'Awa Diop' }).locator('button[title="Modifier"]').click()
await ad.waitForSelector('#c-classe'); await ad.fill('#c-classe', 'Terminale S1'); await hit(ad, '#cpt-go')
ok(await until(ad, () => true, null, 100) && await (async () => { for (let i = 0; i < 40; i++) { if ((await db.collection('students').doc(eU.uid).get()).data().classe === 'Terminale S1') return true; await new Promise((r) => setTimeout(r, 500)) } return false })(), 'modifie la fiche d’un élève (students/)')
ok((await db.collection('users').doc(eU.uid).get()).data().role === 'eleve', 'le compte (users/) reste intact')
await ad.locator('tr[data-uid]', { hasText: 'Awa Diop' }).locator('button[title="Désactiver"]').click()
for (let i = 0; i < 40 && (await db.collection('students').doc(eU.uid).get()).data().actif !== false; i++) await new Promise((r) => setTimeout(r, 500))
ok((await db.collection('students').doc(eU.uid).get()).data().actif === false, 'désactive la fiche élève (students.actif)')
const probe = await ad.evaluate(async (uid) => { const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return { users: await t(() => db.collection('users').get()), create: await t(() => db.collection('users').doc('x-adm2').set({ role: 'prof', actif: true })), actifUser: await t(() => db.collection('users').doc(uid).update({ actif: false })) } }, eU.uid)
ok(Object.values(probe).every((v) => v === 'permission-denied'), 'règles : ne peut ni lister, ni créer, ni désactiver un compte (users)', JSON.stringify(probe))

const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
