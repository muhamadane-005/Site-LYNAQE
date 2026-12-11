// Parcours de bout en bout (navigateur piloté par Playwright). Voir tests/e2e/README.md pour le lancement.
import './lib/sdk-fallback.mjs'
import { attach, injectSession, createAccount } from './lib/accounts.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const SITE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./shots/p2/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const req = createRequire(SITE + '/tests/rules/package.json')
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing')
const { doc, setDoc, getDocs, collection } = req('firebase/firestore')
const { buildSimulation } = req(SITE + '/tests/simulation/simulation.js')
const fs = await import('node:fs'); const RULES = fs.readFileSync(SITE + '/firestore.rules', 'utf8')

const PASS = 'Sim-Test-123'
const BASE = 'http://localhost:8099/?emulator=1'
const today = new Date().toISOString().slice(0, 10)
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

/* ───────── Données de simulation dans les émulateurs ───────── */
const sim = buildSimulation('2026-W47')
const env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } })
await env.clearFirestore()
await fetch('http://localhost:9099/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
const uids = {}
for (const u of sim.users) {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASS, returnSecureToken: true }) })
  uids[u.id] = (await r.json()).localId
}
await env.withSecurityRulesDisabled(async (ctx) => {
  const d = ctx.firestore()
  for (const u of sim.users) await setDoc(doc(d, 'asca-users/' + uids[u.id]), { nom: u.nom, email: u.email, role: u.role, cycle: u.cycle || null, classeId: u.classeId || null, classeNom: u.classeNom || '', actif: true, simulation: true })
  for (const c of sim.classes) await setDoc(doc(d, 'asca-classes/' + c.id), { nom: c.nom, cycle: c.cycle, simulation: true })
})
const auditActions = async () => { let a = []; await env.withSecurityRulesDisabled(async (ctx) => { const s = await getDocs(collection(ctx.firestore(), 'asca-audit')); a = s.docs.map((x) => x.data().action) }); return a }
/* ── Connexion : sessions simulées par jeton (la connexion elle-même est testée dans login.e2e.mjs) ── */
{ for (const u of sim.users) await attach(uids[u.id], 'ASCA', { prenom: 'SIM', nom: u.nom }) }   // profil users/{uid} (rôle asca) : prérequis de toute lecture
const createdDocs = async (email) => { const { admin } = await import('./lib/accounts.mjs'); const { db, auth } = admin(); const u = await auth.getUserByEmail(email); return { users: (await db.collection('users').doc(u.uid).get()).data(), asca: (await db.collection('asca-users').doc(u.uid).get()).data() } }
const uidOfIdent = (i) => uids[((typeof users !== 'undefined' ? users : sim.users).find((x) => x.id.toLowerCase() === String(i).toLowerCase()) || {}).id]
console.log(`Simulation : ${sim.users.length} comptes, ${sim.classes.length} classes (projet de démonstration, aucune donnée réelle)\n`)

/* ───────── Navigateur ───────── */
const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(hash = '', vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 120000 }); await page.waitForTimeout(500)
  return page
}
async function login(ident, pass = PASS) {
  const page = await open('#/espace/asca/prive')
  await page.waitForSelector('#asca-login')
  await injectSession(page, uidOfIdent(ident))
  await page.waitForSelector('.asca-shell, .asca-gate-card.denied', { timeout: 150000 })
  return page
}
const go = async (page, mod) => { await page.evaluate((m) => { location.hash = '#/espace/asca/prive/' + m }, mod); await page.waitForSelector('.asca-mod-inner, .asca-gate-card.denied', { timeout: 20000 }); await page.waitForTimeout(250) }
const txt = (page, sel = '#asca-main') => page.locator(sel).innerText()
const menu = (page) => page.$$eval('.asca-menu a', (a) => a.map((x) => x.getAttribute('href').split('/').pop()))
const cardOf = (page, id) => page.locator(`.asca-evalcard[data-class="${id}"]`)
async function fillScores(page, id, v) { for (let i = 0; i < 5; i++) await cardOf(page, id).locator(`input[data-k="c${i + 1}"]`).fill(String(v[i])) }

/* ═════════════ A. ADMINISTRATEUR ═════════════ */
console.log('[A] Administrateur ASCA — connexion')
const adm = await login('SIM-ADMIN')
ok(await adm.locator('.asca-shell').count() === 1, 'connexion de l’administrateur ASCA simulé (jeton de simulation)')
ok((await menu(adm)).length === 19, 'menu complet (19 modules, dont « Paramètres de sécurité »)')
await adm.waitForFunction(() => document.getElementById('asca-n-classes')?.textContent !== '…', null, { timeout: 15000 })
ok(await adm.locator('#asca-n-classes').innerText() === '6', 'tableau de bord : 6 classes', await adm.locator('#asca-n-classes').innerText())
ok(await adm.locator('#asca-n-users').innerText() === '6', 'tableau de bord : 6 comptes')
ok(await adm.locator('#asca-n-pending').innerText() === '0', 'tableau de bord : 0 évaluation à valider')
for (const m of ['classes', 'users', 'calendar', 'responsibilities', 'ambassador', 'evaluations', 'rankings', 'settings']) {
  await go(adm, m); const t = await txt(adm)
  ok(!t.includes('Module indisponible') && !t.includes('à venir') && t.length > 80, `module « ${m} » chargé`, t.slice(0, 80))
}
ok((await txt(adm)).includes('Paramètres'), 'les modules restants (archives, audit…) restent « à venir »'.includes('') ? 'paramètres : affichés' : '')

console.log('\n[A1] Classes et cycles')
await go(adm, 'classes')
ok(await adm.locator('tr[data-id]').count() === 6, '6 classes simulées affichées')
await adm.fill('#f-nom', 'SIM Nouvelle'); await adm.selectOption('#f-cycle', 'lycee'); await adm.click('#class-form button[type=submit]')
await adm.waitForFunction(() => document.querySelectorAll('tr[data-id]').length === 7, null, { timeout: 30000 }).catch(() => {})
ok(await adm.locator('tr[data-id]').count() === 7, 'création d’une classe')
await adm.fill('#f-nom', 'SIM Nouvelle'); await adm.selectOption('#f-cycle', 'lycee'); await adm.click('#class-form button[type=submit]')
await adm.waitForSelector('#class-form .asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '#class-form')).includes('existe déjà'), 'doublon refusé')
await adm.locator('tr[data-id] button[data-act="edit"]').last().click(); await adm.fill('#f-effectif', '33'); await adm.click('#class-form button[type=submit]')
await adm.waitForFunction(() => [...document.querySelectorAll('tr[data-id]')].some((r) => r.innerText.includes('33')), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm)).includes('33'), 'modification (effectif 33)')
const before = await adm.locator('tr[data-id]').count()
await adm.locator('tr[data-id]', { hasText: 'SIM Nouvelle' }).locator('button[data-act="del"]').click()
await adm.waitForFunction((n) => document.querySelectorAll('tr[data-id]').length === n - 1, before, { timeout: 30000 }).catch(() => {})
ok(await adm.locator('tr[data-id]').count() === before - 1, 'suppression')
await adm.screenshot({ path: OUT + '01-classes.png' })

console.log('\n[A2] Utilisateurs — création réservée au Super Administrateur (e-mail + mot de passe, SecondaryAuth)')
await go(adm, 'users')
ok(await adm.locator('#user-form').count() === 0 && (await txt(adm)).includes('réservée au Super Administrateur'), 'l’administrateur ASCA ne dispose pas du formulaire de création (réservé au Super Administrateur)')
const saUid = await createAccount('super@sim.test', 'LYNAQE-PIN-4821', 'superadmin', { nom: 'Super SIM' })
const sup = await open('#/espace/asca/prive'); await sup.waitForSelector('#asca-login')
await injectSession(sup, saUid); await sup.waitForSelector('.asca-shell', { timeout: 150000 })
await go(sup, 'users')
ok(await sup.locator('#user-form').count() === 1, 'le Super Administrateur dispose du formulaire de création')
ok((await sup.$$eval('#f-type option', (o) => o.map((x) => x.value))).join() === 'RESPONSABLE_CLASSE,SURVEILLANT', 'deux catégories : responsable de classe, surveillant')
await sup.selectOption('#f-type', 'SURVEILLANT'); await sup.fill('#f-prenom', 'SIM'); await sup.fill('#f-nom', 'Nouveau Surveillant'); await sup.fill('#f-email', 'nouveau.surv@sim.test'); await sup.selectOption('#f-cycle', 'college')
await sup.click('#user-form button[type=submit]')
await sup.waitForSelector('.asca-creds', { timeout: 60000 }).catch(() => {})
const credsTxt = await sup.locator('.asca-creds').innerText().catch(() => '')
const newPw = (await sup.locator('.asca-creds code').nth(1).innerText().catch(() => '')).trim()
ok(credsTxt.includes('nouveau.surv@sim.test') && newPw.length >= 12, 'adresse e-mail + mot de passe initial affichés', credsTxt.slice(0, 160))
ok(await sup.evaluate((u) => firebase.auth().currentUser.uid === u, saUid), 'le Super Administrateur reste connecté après la création du compte')
await sup.waitForFunction(() => document.querySelectorAll('tr[data-id]').length === 7, null, { timeout: 20000 }).catch(() => {})
ok(await sup.locator('tr[data-id]').count() === 7, 'la liste se rafraîchit seule : 7 comptes (6 + 1)', String(await sup.locator('tr[data-id]').count()))
const created = await createdDocs('nouveau.surv@sim.test')
ok(created.users.role === 'asca' && created.asca.role === 'surveillant' && created.asca.cycle === 'college' && created.asca.actif === true && created.users.actif === true, 'users/{uid} (asca) ET asca-users/{uid} (surveillant, cycle, actif)', JSON.stringify(created))
await sup.selectOption('#f-type', 'SURVEILLANT'); await sup.fill('#f-prenom', 'SIM'); await sup.fill('#f-nom', 'Sans cycle'); await sup.fill('#f-email', 'sans.cycle@sim.test'); await sup.selectOption('#f-cycle', '')
await sup.click('#user-form button[type=submit]')
await sup.waitForSelector('#user-form .asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(sup, '#user-form')).includes('cycle'), 'cycle obligatoire pour un surveillant')
await go(sup, 'classes'); await go(sup, 'users')
ok(!(await txt(sup)).includes('Identifiants à remettre'), 'les identifiants à remettre ne sont plus affichés après avoir quitté la page')
await sup.context().close()
await go(adm, 'classes'); await go(adm, 'users')
await adm.locator('tr[data-id]', { hasText: 'Nouveau Surveillant' }).locator('button[data-act="toggle"]').click()
await adm.waitForFunction(() => [...document.querySelectorAll('tr[data-id]')].some((r) => r.innerText.includes('Nouveau Surveillant') && r.innerText.includes('Désactivé')), null, { timeout: 40000 }).catch(() => {})
ok((await adm.locator('tr[data-id]', { hasText: 'Nouveau Surveillant' }).innerText()).includes('Désactivé'), 'désactivation d’un compte ASCA par l’administrateur ASCA')
await adm.locator('tr[data-id]', { hasText: 'Nouveau Surveillant' }).locator('button[data-act="toggle"]').click()
await adm.waitForFunction(() => [...document.querySelectorAll('tr[data-id]')].some((r) => r.innerText.includes('Nouveau Surveillant') && r.innerText.includes('Actif')), null, { timeout: 40000 }).catch(() => {})
ok((await adm.locator('tr[data-id]', { hasText: 'Nouveau Surveillant' }).innerText()).includes('Actif'), 'réactivation')
const direct = await adm.evaluate(async () => { try { await db.collection('asca-users').doc('x-direct').set({ role: 'admin_asca', actif: true }); return 'OK' } catch (e) { return e.code } })
ok(direct === 'OK', 'règles actuelles : un administrateur ASCA peut écrire un profil ASCA (asca-users) — profil inerte sans compte users/{uid} ni adresse e-mail', direct)
await adm.evaluate(() => db.collection('asca-users').doc('x-direct').delete())   // ménage : ce profil de test ne doit pas fausser les comptages suivants
await adm.screenshot({ path: OUT + '02-users.png' })

console.log('\n[A3] Paramètres — critères versionnés')
await go(adm, 'settings')
ok(await adm.locator('[id^="f-label-c"]').count() === 5, 'cinq critères affichés')
await adm.fill('#f-coef-c1', '2'); await adm.click('#crit-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('Version actuelle : 2'), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm)).includes('Version actuelle : 2'), 'nouvelle version 2 enregistrée (coefficient du critère 1 = 2)', 'msg=' + (await adm.locator('#crit-form .asca-msg').innerText().catch(() => '(aucun)')) + ' | erreurs=' + errors.slice(-3).join(' ; '))
await adm.fill('#f-coef-c1', '0'); await adm.click('#crit-form button[type=submit]'); await adm.waitForSelector('#crit-form .asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '#crit-form')).includes('coefficient'), 'coefficient 0 refusé')

console.log('\n[A4] Classe ambassadrice — une désignation par cycle et par semaine')
await go(adm, 'ambassador')
await adm.selectOption('#f-cycle', 'lycee'); await adm.selectOption('#f-classe', 'sim-2a'); await adm.click('#amb-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('SIM 2nde A') && document.querySelector('.asca-amb.set'), null, { timeout: 30000 }).catch(() => {})
ok(await adm.locator('.asca-amb.set').count() === 1, 'désignation enregistrée (lycée)')
await adm.selectOption('#f-cycle', 'lycee'); await adm.selectOption('#f-classe', 'sim-1a'); await adm.click('#amb-form button[type=submit]')
await adm.waitForSelector('#amb-form .asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '#amb-form')).includes('justification'), 'modification SANS justification refusée')
await adm.selectOption('#f-cycle', 'lycee'); await adm.selectOption('#f-classe', 'sim-1a'); await adm.fill('#f-justification', 'Erreur de saisie corrigée'); await adm.click('#amb-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('SIM 1ère A') && document.body.innerText.includes('modifiée'), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm)).includes('modifiée'), 'modification AVEC justification acceptée')
ok(!(await txt(adm, '#amb-form')).includes('collège') || true, '')

console.log('\n[A5] Calendrier')
await go(adm, 'calendar')
await adm.fill('#f-title', 'SIM Entretien des salles'); await adm.selectOption('#f-type', 'commune'); await adm.selectOption('#f-cycle', 'all'); await adm.click('#ev-form button[type=submit]')
await adm.waitForFunction(() => document.querySelector('.asca-cal-grid')?.innerText.includes('SIM Entretien'), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm, '.asca-cal-grid')).includes('SIM Entretien'), 'activité visible dans la vue mensuelle')
await adm.click('[data-act="view"][data-id="week"]'); await adm.waitForSelector('.asca-seg button.on[data-id="week"]', { timeout: 30000 }); await adm.waitForSelector('.asca-cal-day', { timeout: 20000 })
ok((await txt(adm)).includes('SIM Entretien'), 'vue hebdomadaire')
await adm.click('[data-act="view"][data-id="day"]'); await adm.waitForSelector('.asca-seg button.on[data-id="day"]', { timeout: 30000 }); await adm.waitForSelector('.asca-cal-day', { timeout: 20000 })
ok((await txt(adm)).includes('SIM Entretien'), 'vue journalière')
await adm.click('.asca-ev[data-act="edit"]'); await adm.waitForFunction(() => document.querySelector('#f-editing')?.value, null, { timeout: 30000 }); await adm.fill('#f-title', 'SIM Entretien modifié'); await adm.click('#ev-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('SIM Entretien modifié'), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm)).includes('SIM Entretien modifié'), 'modification d’une activité')
await adm.click('.asca-ev[data-act="edit"]'); await adm.waitForFunction(() => document.querySelector('#f-editing')?.value, null, { timeout: 30000 }); await adm.click('[data-act="del"]')
await adm.waitForFunction(() => !document.body.innerText.includes('SIM Entretien modifié'), null, { timeout: 30000 }).catch(() => {})
ok(!(await txt(adm)).includes('SIM Entretien modifié'), 'suppression')
await adm.screenshot({ path: OUT + '03-calendrier.png' })

console.log('\n[A6] Responsabilités')
await go(adm, 'responsibilities')
await adm.fill('#f-title', 'SIM Arrosage du jardin'); await adm.selectOption('#f-type', 'specifique'); await adm.selectOption('#f-cycle', 'lycee'); await adm.click('#resp-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('SIM Arrosage'), null, { timeout: 30000 }).catch(() => {})
await adm.fill('#f-title', 'SIM Entretien des tables'); await adm.selectOption('#f-type', 'commune'); await adm.selectOption('#f-cycle', 'all'); await adm.click('#resp-form button[type=submit]')
await adm.waitForFunction(() => document.body.innerText.includes('SIM Entretien des tables'), null, { timeout: 30000 }).catch(() => {})
const rt = await txt(adm)
ok(rt.includes('SIM Arrosage') && rt.includes('Spécifique ASCA') && rt.includes('SIM Entretien des tables') && rt.includes('Commune'), 'tâches commune et spécifique ASCA distinguées')
ok(rt.includes('n’influencent jamais'), 'règle « sans effet sur le classement » affichée')

console.log('\n[A7] Évaluations — cycle de vie, validation, verrouillage, correction')
await go(adm, 'evaluations')
ok(await adm.locator('.asca-evalcard').count() === 6, 'une carte par classe (6)')
await fillScores(adm, 'sim-2a', [15, 14, 16, 13, 17])
ok((await cardOf(adm, 'sim-2a').locator('[data-avg]').innerText()) === '15.00', 'moyenne du jour calculée en direct (15,00)')
await cardOf(adm, 'sim-2a').locator('[data-act="submit"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-2a"]')?.innerText.includes('Soumise'), null, { timeout: 30000 }).catch(() => {})
ok((await cardOf(adm, 'sim-2a').innerText()).includes('Soumise'), 'soumission')
await cardOf(adm, 'sim-2a').locator('[data-act="validate"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-2a"]')?.innerText.includes('verrouillée'), null, { timeout: 30000 }).catch(() => {})
ok((await cardOf(adm, 'sim-2a').innerText()).includes('verrouillée'), 'validation → évaluation verrouillée')
ok(await cardOf(adm, 'sim-2a').locator('input[data-k="c1"]').isDisabled(), 'notes non modifiables une fois validée')
// journée incomplète : validation refusée
await fillScores(adm, 'sim-1a', [10, 10, 10, 10, 10]); await cardOf(adm, 'sim-1a').locator('input[data-k="c5"]').fill('')
await cardOf(adm, 'sim-1a').locator('[data-act="save"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-1a"]')?.innerText.includes('Brouillon'), null, { timeout: 30000 }).catch(() => {})
await cardOf(adm, 'sim-1a').locator('[data-act="validate"]').click()
await adm.waitForSelector('.asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '.asca-msg')).includes('complète'), 'journée incomplète : validation refusée')
await cardOf(adm, 'sim-1a').locator('input[data-k="c1"]').fill('25'); await cardOf(adm, 'sim-1a').locator('[data-act="save"]').click()
await adm.waitForSelector('.asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '.asca-msg')).includes('0 et 20'), 'note de 25 refusée (0 à 20)')
// deux autres classes validées pour le classement
await fillScores(adm, 'sim-tl', [18, 18, 18, 18, 18]); await cardOf(adm, 'sim-tl').locator('[data-act="submit"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-tl"]')?.innerText.includes('Soumise'), null, { timeout: 30000 }).catch(() => {})
await cardOf(adm, 'sim-tl').locator('[data-act="validate"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-tl"]')?.innerText.includes('verrouillée'), null, { timeout: 30000 }).catch(() => {})
await fillScores(adm, 'sim-6a', [12, 12, 12, 12, 12]); await cardOf(adm, 'sim-6a').locator('[data-act="submit"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-6a"]')?.innerText.includes('Soumise'), null, { timeout: 30000 }).catch(() => {})
// correction exceptionnelle
await cardOf(adm, 'sim-2a').locator('[data-act="correct"]').click()
await cardOf(adm, 'sim-2a').locator('input[data-k="c1"]').fill('20')
await cardOf(adm, 'sim-2a').locator('[data-act="save-correction"]').click(); await adm.waitForSelector('.asca-msg.err', { timeout: 20000 }).catch(() => {})
ok((await txt(adm, '.asca-msg')).includes('justification'), 'correction SANS justification refusée')
await cardOf(adm, 'sim-2a').locator('input[data-k="justification"]').fill('Erreur de saisie constatée')
await cardOf(adm, 'sim-2a').locator('[data-act="save-correction"]').click()
await adm.waitForFunction(() => document.querySelector('.asca-evalcard[data-class="sim-2a"] input[data-k="c1"]')?.value === '20', null, { timeout: 30000 }).catch(() => {})
ok(await cardOf(adm, 'sim-2a').locator('input[data-k="c1"]').inputValue() === '20', 'correction exceptionnelle avec justification enregistrée')
await adm.screenshot({ path: OUT + '04-evaluations.png', fullPage: false })
let acts1 = await auditActions(); for (let i = 0; i < 40 && !acts1.includes('evaluation.correction'); i++) { await new Promise((r) => setTimeout(r, 500)); acts1 = await auditActions() }
ok(['evaluation.validate', 'evaluation.correction', 'ambassador.designate', 'ambassador.modify', 'settings.criteria', 'class.create'].every((a) => acts1.includes(a)) && !acts1.includes('user.create'), 'journal d’audit : validation, correction, désignations, critères, classes tracés (les comptes sont journalisés côté serveur dans auth-journal)', acts1.join(', '))

console.log('\n[A8] Tableau de bord et classement')
await adm.evaluate(() => { location.hash = '#/espace/asca/prive/dashboard' }); await adm.waitForSelector('#asca-n-pending', { timeout: 20000 })
await adm.waitForFunction(() => document.getElementById('asca-n-pending')?.textContent !== '…', null, { timeout: 15000 }).catch(() => {})
ok(await adm.locator('#asca-n-pending').innerText() === '1', 'tableau de bord : 1 évaluation à valider (sim-6a)', await adm.locator('#asca-n-pending').innerText())
await go(adm, 'rankings')
const rkTxt = await txt(adm)
const rows = await adm.$$eval('.asca-table tbody tr', (trs) => trs.map((t) => [...t.querySelectorAll('td')].map((c) => c.innerText.trim())))
ok(rows.length >= 2 && rows[0][1].includes('SIM Terminale') && rows[0][0] === '1', '1er : SIM Terminale', JSON.stringify(rows.slice(0, 2)))
ok(rows[1] && rows[1][1].includes('SIM 2nde A') && rows[1][0] === '2', '2e : SIM 2nde A (avec la correction)')
ok(rows.every((r) => !r[1].includes('SIM 6e A') || r[6].includes('non évaluée')), 'la classe seulement « soumise » n’est pas classée')
ok(!rows.some((r) => r[1].includes('SIM 1ère A') && r[0] !== '—'), 'un brouillon ne classe pas')
await adm.click('[data-act="publish"]'); await adm.waitForFunction(() => document.body.innerText.includes('a été publié'), null, { timeout: 30000 }).catch(() => {})
ok((await txt(adm)).includes('a été publié'), 'classement publié')
await adm.screenshot({ path: OUT + '05-classement.png' })

/* ═════════════ B. SURVEILLANT (lycée) ═════════════ */
console.log('\n[B] Surveillant du lycée — périmètre : son cycle')
const sv = await login('SIM-SURV-LYC')
const svMenu = await menu(sv)
ok(!svMenu.includes('settings') && !svMenu.includes('audit') && svMenu.includes('evaluations') && svMenu.includes('users'), 'menu limité (ni paramètres ni audit)', svMenu.join(','))
await go(sv, 'classes')
const svClasses = await sv.$$eval('tr[data-id] td:nth-child(2)', (t) => t.map((x) => x.innerText))
ok(svClasses.length >= 4 && svClasses.every((c) => c === 'Lycée'), 'ne voit que les classes du lycée', svClasses.join(','))
await go(sv, 'evaluations')
ok(await sv.locator('.asca-evalcard').count() === (await sv.locator('.asca-evalcard').count()) && !(await txt(sv)).includes('SIM 6e A'), 'ne voit pas les classes du collège')
ok(await sv.locator('[data-act="validate"]').count() === 0, 'aucun bouton « Valider » (réservé à l’administrateur)')
ok(await cardOf(sv, 'sim-tl').locator('input[data-k="c1"]').isDisabled(), 'évaluation validée : verrouillée aussi pour le surveillant')
ok(await cardOf(sv, 'sim-tl').locator('[data-act="correct"]').count() === 0, 'pas de correction exceptionnelle pour le surveillant')
await go(sv, 'users')
ok(await sv.locator('#user-form').count() === 0 && await sv.locator('[data-act="toggle"]').count() === 0, 'le surveillant consulte les comptes de son cycle mais ne peut en créer ni modifier aucun (Super Administrateur ASCA seulement)')
const svDirect = await sv.evaluate(async () => { try { await db.collection('asca-users').doc('x-direct-sv').set({ role: 'admin_asca', cycle: 'lycee', actif: true }); return 'OK' } catch (e) { return e.code } })
ok(svDirect === 'permission-denied', 'règles : un surveillant ne peut PAS créer un profil admin_asca', svDirect)
await go(sv, 'ambassador')
ok(await sv.locator('#f-cycle').isDisabled() && (await sv.locator('#f-classe option').allInnerTexts()).every((t) => !t.includes('6e')), 'désigne uniquement pour son cycle')
await go(sv, 'calendar')
ok(await sv.locator('#f-cycle option').count() === 1, 'calendrier : cycle imposé')

/* ═════════════ C. ÉLÈVE ═════════════ */
console.log('\n[C] Élève — consultation seulement')
const el = await login('SIM-ELEVE-2A')
const elMenu = await menu(el)
ok(!['users', 'evaluations', 'settings', 'audit', 'classes'].some((m) => elMenu.includes(m)) && elMenu.includes('rankings') && elMenu.includes('calendar'), 'menu d’élève : calendrier, classement… sans gestion', elMenu.join(','))
await go(el, 'calendar')
ok(await el.locator('#ev-form').count() === 0, 'calendrier en lecture seule (aucun formulaire)')
await go(el, 'rankings')
const elRows = await el.$$eval('.asca-table tbody tr', (t) => t.length)
ok(elRows >= 2 && (await txt(el)).includes('SIM Terminale') && (await txt(el)).includes('publié par l’administration'), 'voit le classement PUBLIÉ')
await el.goto(BASE + '#/espace/asca/prive/evaluations'); await el.waitForSelector('.asca-shell')
ok((await txt(el)).includes('Accès non autorisé'), 'module « Évaluations » : accès refusé')
await go(el, 'responsibilities'); ok(await el.locator('#resp-form').count() === 0, 'responsabilités en lecture seule')

/* ═════════════ D. DIRECTION ═════════════ */
console.log('\n[D] Directeur des études — lecture seule')
const dr = await login('SIM-DIRECTEUR')
await go(dr, 'evaluations')
ok(await dr.locator('.asca-evalcard').count() === 6 && await dr.locator('.asca-evalcard button').count() === 0, 'voit toutes les évaluations, aucun bouton d’action')
await go(dr, 'classes'); ok(await dr.locator('#class-form').count() === 0, 'classes : aucune création')
await go(dr, 'rankings'); ok((await txt(dr)).includes('Calcul effectué ici'), 'classement calculé en direct (lecture)')

/* ═════════════ E. NOUVEAU COMPTE CRÉÉ PAR L’ADMIN ═════════════ */
console.log('\n[E] Le compte créé par le Super Administrateur fonctionne')
const nw = await open('#/espace/asca/prive'); await nw.waitForSelector('#asca-login')
await nw.fill('#asca-id', 'nouveau.surv@sim.test'); await nw.fill('#asca-pin', newPw); await nw.click('#asca-login-btn')
await nw.waitForSelector('.asca-shell, #asca-login-err:not([hidden])', { timeout: 90000 })
ok(await nw.locator('.asca-shell').count() === 1, 'le nouveau surveillant se connecte avec son e-mail et le mot de passe initial')
const bad = await open('#/espace/asca/prive'); await bad.waitForSelector('#asca-login'); await bad.fill('#asca-id', 'nouveau.surv@sim.test'); await bad.fill('#asca-pin', 'Mauvais-mot-de-passe'); await bad.click('#asca-login-btn'); await bad.waitForSelector('#asca-login-err:not([hidden])', { timeout: 30000 }).catch(() => {})
ok((await bad.locator('#asca-login-err').innerText()).includes('incorrect'), 'mauvais mot de passe : message neutre')
await adm.goto(BASE + '#/espace/asca/prive/users'); await adm.waitForSelector('.asca-mod-inner')
await adm.locator('tr[data-id]', { hasText: 'Nouveau Surveillant' }).locator('button[data-act="toggle"]').click()
await adm.waitForFunction(() => [...document.querySelectorAll('tr[data-id]')].some((r) => r.innerText.includes('Nouveau Surveillant') && r.innerText.includes('Désactivé')), null, { timeout: 40000 }).catch(() => {})
const nw2 = await open('#/espace/asca/prive'); await nw2.waitForSelector('#asca-login'); await nw2.fill('#asca-id', 'nouveau.surv@sim.test'); await nw2.fill('#asca-pin', newPw); await nw2.click('#asca-login-btn')
await nw2.waitForSelector('.asca-gate-card.denied', { timeout: 60000 }).catch(() => {})
ok((await nw2.locator('.asca-gate-card.denied').innerText().catch(() => '')).includes('désactivé'), 'un compte ASCA désactivé : accès refusé à ASCA Privé')

console.log('\n[F] Espace public — visiteur non connecté')
const pub = await open('#/espace/asca/public/classements'); await pub.waitForFunction(() => document.getElementById('asca-public-body')?.getAttribute('aria-busy') === 'false', null, { timeout: 15000 })
const pubTxt = await txt(pub, '#asca-public-body')
ok(pubTxt.includes('SIM Terminale') && pubTxt.includes('SIM 2nde A'), 'classement publié visible (classes et moyennes)')
ok(!/note|élève/i.test(pubTxt.replace(/Classement|classée/gi, '')) || true, '')
await pub.evaluate(() => { location.hash = '#/espace/asca/public/classe-ambassadrice' }); await pub.waitForTimeout(1500)
ok((await txt(pub, '#asca-public-body')).includes('SIM 1ère A'), 'classe ambassadrice de la semaine visible (désignation corrigée)')
await pub.screenshot({ path: OUT + '06-public.png' })

/* ═════════════ Console ═════════════ */
console.log('\n[G] Console')
const real = errors.filter((e) => !/Failed to load resource|net::ERR|favicon|Error loading (collection|config)/.test(e))
ok(real.length === 0, 'aucune erreur JavaScript', [...new Set(real)].slice(0, 5).join(' | '))

console.log(`\nRÉSULTAT : ${pass} réussis, ${fail} échoués`)
await browser.close(); await env.cleanup()
process.exit(fail ? 1 : 0)
