// Opérations d'administration réelles dans le navigateur (émulateurs Auth + Firestore) : paramètres du site, boîte à idées,
// refus des comptes non autorisés avec message de diagnostic précis, lecture stricte du champ `actif` à la connexion,
// et vérification que les écritures sont réellement présentes dans Firestore (aucun faux succès).
// Complète comptes.e2e.mjs (création / modification / désactivation des comptes) et tests/rules/admin-ops.rules.test.js.
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
await createAccount('prof@sim.test', PW, 'prof', { nom: 'Prof SIM' })
await createAccount('null@sim.test', PW, 'administration', { nom: 'Actif null', actif: null })
await createAccount('texte@sim.test', PW, 'administration', { nom: 'Actif texte', actif: 'true' })
await createAccount('off@sim.test', PW, 'administration', { nom: 'Actif faux', actif: false })
await db.collection('config').doc('site').set({ signification: 'Ancienne', telephone: '000', slides: [], partners: [] })
await db.collection('config').doc('boite').set({ ouverte: false })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = [], logs = []
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 } }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  page.on('console', (m) => { if (m.type() === 'error') logs.push(m.text()) })
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB, null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
  return page
}
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
async function login(page, email, secret) {
  await page.evaluate(() => setMode('admin'))
  await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn')
}
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 60000)
const loginError = async (page) => { await page.waitForTimeout(2500); return (await page.locator('#al-err').innerText().catch(() => '')).trim() }
const toastText = async (page) => { await until(page, () => document.getElementById('toast').classList.contains('show') && document.getElementById('toast').textContent.length > 0, null, 15000); return page.locator('#toast').innerText() }
const toastIcon = (page) => page.evaluate(() => { const i = document.querySelector('#toast .toast-ic'); return i ? i.className : '' })   // icône Font Awesome du message
const getDoc = async (path) => { const s = await db.doc(path).get(); return s.exists ? s.data() : null }
const reload = async (page) => { await page.evaluate(() => firebase.auth().signOut()); await page.waitForTimeout(500) }

/* ═════════════ A. Super Administrateur : paramètres du site ═════════════ */
console.log('\n[A] Super Administrateur — paramètres du site et boîte à idées')
const sa = await open(); await login(sa, SA.email, SA.pin)
ok(await dashReady(sa), 'connexion du Super Administrateur par e-mail + PIN')
await sa.click('.sb-link:has-text("Paramètres du site")'); await sa.waitForSelector('#f-site-tel')
await sa.fill('#f-site-tel', '78 000 11 22'); await sa.fill('#f-site-sign', 'Lycée Nation Armée — test'); await sa.fill('#f-site-adresse', 'Km 15, Kaffrine')
await sa.click('button:has-text("Enregistrer")')
const t1 = await toastText(sa), ic1 = await toastIcon(sa)
ok(/Paramètres du site mis à jour/.test(t1) && /fa-circle-check/.test(ic1) && !/fa-circle-xmark/.test(ic1), 'le message de réussite apparaît (icône de réussite, aucune icône d’erreur)', t1 + ' | ' + ic1)
const site = await getDoc('config/site')
ok(site && site.telephone === '78 000 11 22' && site.signification === 'Lycée Nation Armée — test' && site.adresse === 'Km 15, Kaffrine', 'config/site contient réellement les nouvelles valeurs dans Firestore', JSON.stringify(site))
ok(Array.isArray(site.slides) && Array.isArray(site.partners), 'les diapositives et partenaires existants ne sont pas effacés')
await sa.click('.sb-link:has-text("Boîte à idées")'); await sa.waitForSelector('.btn-toggle')
await sa.click('.btn-toggle'); await sa.waitForTimeout(1200)
ok((await getDoc('config/boite')).ouverte === true, 'activation de la boîte à idées : config/boite.ouverte = true dans Firestore')
await sa.click('.btn-toggle'); await sa.waitForTimeout(1200)
ok((await getDoc('config/boite')).ouverte === false, 'désactivation de la boîte à idées : config/boite.ouverte = false dans Firestore')
// autres écritures administratives
await sa.click('.sb-link:has-text("Chiffres clés")'); await sa.waitForSelector('#f-st-bac, input[id^="f-st"]')
const idStat = await sa.locator('input[id^="f-st"]').first().getAttribute('id')
await sa.fill('#' + idStat, '97 %'); await sa.click('button:has-text("Enregistrer")'); await sa.waitForTimeout(1200)
ok(!!(await getDoc('config/stats')), 'chiffres clés enregistrés dans config/stats')

/* ═════════════ B. Message de diagnostic en cas de refus ═════════════ */
console.log('\n[B] Diagnostic précis d’un refus (jamais de faux succès)')
const diag = await sa.evaluate(async () => { const r = await UAuth.diagnose({ code: 'permission-denied', message: 'Missing or insufficient permissions.' }, 'test'); return r })
ok(diag.cause === 'rules-mismatch' && /redéployez|firebase deploy/i.test(diag.message), 'profil correct mais refus Firebase → cause « règles publiées différentes » avec la commande de déploiement', JSON.stringify(diag))
await sa.evaluate(() => firebase.auth().signOut()); await sa.waitForTimeout(600)
const diag0 = await sa.evaluate(async () => UAuth.diagnose({ code: 'permission-denied' }, 'test'))
ok(diag0.cause === 'no-session', 'sans session → « reconnectez-vous »', JSON.stringify(diag0))
await sa.context().close()

const pr = await open(); await login(pr, 'prof@sim.test', PW); await pr.waitForTimeout(3500)
const prWrite = await pr.evaluate(async () => { const done = await fbSet('config', 'site', { telephone: 'piraté' }); return done })
const prToast = await toastText(pr), prIcon = await toastIcon(pr)
ok(prWrite === false, 'un professeur ne peut pas écrire config/site (fbSet renvoie false)')
ok(/fa-circle-xmark/.test(prIcon) && /Professeur/.test(prToast) && /droit/.test(prToast), 'message clair pour un professeur : son rôle ne donne pas le droit (icône d’erreur)', prToast + ' | ' + prIcon)
ok((await getDoc('config/site')).telephone === '78 000 11 22', 'la donnée n’a pas été modifiée')
ok(logs.some((l) => /\[LYNAQE\] Refus Firebase/.test(l)), 'le détail technique est conservé dans la console de développement')
await pr.context().close()

/* ═════════════ C. Lecture stricte du champ actif à la connexion ═════════════ */
console.log('\n[C] Champ « actif » : même lecture dans le navigateur et dans les règles')
for (const [email, label] of [['null@sim.test', 'actif = null'], ['texte@sim.test', 'actif = "true" (texte)'], ['off@sim.test', 'actif = false']]) {
  const p = await open(); await login(p, email, PW)
  const msg = await loginError(p)
  ok(/désactivé/.test(msg) && !(await dashReady(p).catch(() => false)), `${label} : connexion refusée avec un message clair (le navigateur ne laisse plus entrer un compte que les règles refuseraient)`, msg)
  await p.context().close()
}
const ad = await open(); await login(ad, 'administration@sim.test', PW)
ok(await dashReady(ad), 'le rôle « administration » se connecte')
await ad.click('.sb-link:has-text("Paramètres du site")'); await ad.waitForSelector('#f-site-tel'); await ad.fill('#f-site-tel', '70 111 22 33'); await ad.click('button:has-text("Enregistrer")')
ok(/mis à jour/.test(await toastText(ad)) && (await getDoc('config/site')).telephone === '70 111 22 33', 'l’administration modifie les paramètres du site (droit conservé)')
ok(await ad.locator('.sb-link:has-text("Professeurs")').count() === 0 && await ad.locator('.sb-link:has-text("Administration et ASCA")').count() === 0, 'l’administration ne voit pas la gestion des comptes')
await ad.context().close()

console.log('\n[D] Erreurs JavaScript')
ok(errors.length === 0, 'aucune exception JavaScript', errors.slice(0, 3).join(' | '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
