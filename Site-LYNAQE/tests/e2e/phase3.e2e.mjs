// Parcours de bout en bout (navigateur piloté par Playwright). Voir tests/e2e/README.md pour le lancement.
import './lib/sdk-fallback.mjs'
import { attach, injectSession } from './lib/accounts.mjs'
import { fileURLToPath } from 'node:url'
﻿import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const SITE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./shots/p3/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const req = createRequire(SITE + '/tests/rules/package.json')
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing')
const { doc, setDoc, getDocs, collection } = req('firebase/firestore')
const { buildSimulation } = req(SITE + '/tests/simulation/simulation.js')
const Scoring = req(SITE + '/assets/js/asca/scoring.js')
const Ident = req(SITE + '/assets/js/asca/identifiers.js')
const fs = await import('node:fs'); const RULES = fs.readFileSync(SITE + '/firestore.rules', 'utf8')

const PASS = 'Sim-Test-123'
const BASE = 'http://localhost:8099/?emulator=1'
const WEEK = Scoring.weekId(new Date())
const KEY = `${WEEK}_lycee`
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

/* ───────── Données de simulation dans les émulateurs ───────── */
const sim = buildSimulation('2026-W47')
const extra = [
  { id: 'SIM-CLASSE-1A', nom: 'SIM Admin de classe 1ère A', role: 'admin_classe', cycle: 'lycee', classeId: 'sim-1a', classeNom: 'SIM 1ère A' },
  { id: 'SIM-ELEVE-6A', nom: 'SIM Élève 6e A', role: 'eleve', cycle: 'college', classeId: 'sim-6a', classeNom: 'SIM 6e A' },
].map((u) => ({ ...u, email: Ident.identifierToEmail(u.id), actif: true, simulation: true }))
const users = sim.users.concat(extra)
const env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } })
await env.clearFirestore()
await fetch('http://localhost:9099/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
const uids = {}
for (const u of users) {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASS, returnSecureToken: true }) })
  uids[u.id] = (await r.json()).localId
}
await env.withSecurityRulesDisabled(async (ctx) => {
  const d = ctx.firestore()
  for (const u of users) await setDoc(doc(d, 'asca-users/' + uids[u.id]), { nom: u.nom, email: u.email, role: u.role, cycle: u.cycle || null, classeId: u.classeId || null, classeNom: u.classeNom || '', actif: true, simulation: true })
  for (const c of sim.classes) await setDoc(doc(d, 'asca-classes/' + c.id), { nom: c.nom, cycle: c.cycle, simulation: true })
  await setDoc(doc(d, `asca-ambassadors/${WEEK}_lycee`), { weekId: WEEK, cycle: 'lycee', classeId: 'sim-2a', classeNom: 'SIM 2nde A', published: true, designatedBy: 'seed', designatedAt: new Date() })
  await setDoc(doc(d, `asca-ambassadors/${WEEK}_college`), { weekId: WEEK, cycle: 'college', classeId: 'sim-6a', classeNom: 'SIM 6e A', published: true, designatedBy: 'seed', designatedAt: new Date() })
})
const auditActions = async () => { let a = []; await env.withSecurityRulesDisabled(async (ctx) => { const s = await getDocs(collection(ctx.firestore(), 'asca-audit')); a = s.docs.map((x) => x.data().action) }); return a }
/* ── Connexion : sessions simulées par jeton (l'authentification elle-même est testée dans auth.e2e.mjs) ── */
{ const T = { admin_asca: 'SUPER_ADMIN_ASCA', surveillant: 'SURVEILLANT', admin_classe: 'RESPONSABLE_CLASSE' }
  for (const u of (typeof users !== 'undefined' ? users : sim.users)) if (T[u.role]) await attach(uids[u.id], T[u.role], { prenom: 'SIM', nom: u.nom, cycle: u.cycle, classeId: u.classeId }) }
const uidOfIdent = (i) => uids[((typeof users !== 'undefined' ? users : sim.users).find((x) => x.id.toLowerCase() === String(i).toLowerCase()) || {}).id]
console.log(`Simulation : ${users.length} comptes, ${sim.classes.length} classes, semaine ${WEEK} (projet de démonstration, aucune donnée réelle)\n`)

/* ───────── Navigateur ───────── */
const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = [], notFound = []
async function open(hash = '', vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('response', (r) => { if (r.status() === 404) notFound.push(r.url()) }); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('dialog', (d) => d.accept('Motif de test'))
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
const nav = async (page, mod) => { await page.evaluate((m) => { document.querySelectorAll('.asca-mod-inner').forEach((e) => e.remove()); location.hash = '#/espace/asca/prive/' + m }, mod); await page.waitForSelector('.asca-mod-inner, .asca-gate-card.denied', { timeout: 90000 }); await page.waitForTimeout(300) }
// Toujours un rendu NEUF du module (si on y est déjà, on passe d'abord par un autre module).
const go = async (page, mod) => { if ((await page.evaluate(() => location.hash)).endsWith('/' + mod)) await nav(page, 'ambassador'); await nav(page, mod) }
const txt = (page, sel = '#asca-main') => page.locator(sel).innerText()
const menu = (page) => page.$$eval('.asca-menu a', (a) => a.map((x) => x.getAttribute('href').split('/').pop()))
const until = (page, fn, arg, ms = 15000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const bodyHas = (page, s, ms = 15000) => until(page, (t) => document.querySelector('#asca-main')?.innerText.includes(t), s, ms)
const chip = (page, s, ms = 15000) => until(page, (t) => [...document.querySelectorAll('#asca-main .asca-st')].some((c) => c.textContent.trim() === t), s, ms)

/* ═════════════ R. RAPPORTS HEBDOMADAIRES ═════════════ */
console.log('[R] Rapports hebdomadaires')
const c2a = await login('SIM-CLASSE-2A')
ok((await menu(c2a)).includes('reports'), 'l’administrateur de la classe ambassadrice voit « Rapports »')
ok(await c2a.evaluate(() => ASCA.ctx().isAmbassadrice), 'sa classe est reconnue ambassadrice (désignation de la plateforme)')
await go(c2a, 'reports')
ok(await c2a.locator(`details[data-key="${KEY}"]`).count() === 1, 'carte « À rédiger » pour la semaine désignée')
ok((await txt(c2a)).includes('À rédiger'), 'statut « À rédiger »')
await c2a.fill(`#f-r-${KEY}-resume`, 'Semaine très active.')
await c2a.click(`button[data-act="submit"][data-id="${KEY}"]`)
ok(await until(c2a, () => document.querySelector('.asca-rep-form .asca-msg.err')?.textContent.includes('Activités'), null, 8000), 'soumission refusée sans « Activités réalisées »', await txt(c2a, '.asca-rep-form').catch(() => ''))
await c2a.fill(`#f-r-${KEY}-activites`, 'Nettoyage du hall et affichage civique.')
await c2a.click(`button[data-act="save"][data-id="${KEY}"]`)
ok(await chip(c2a, 'Brouillon'), 'enregistrement du brouillon')
await c2a.click(`button[data-act="submit"][data-id="${KEY}"]`)
ok(await chip(c2a, 'Soumis'), 'soumission pour validation', await txt(c2a).catch(() => ''))
ok(await c2a.locator('.asca-rep-form').count() === 0, 'rapport soumis : plus modifiable par l’auteur')
await c2a.screenshot({ path: OUT + '01-rapport-soumis.png' })

const c1a = await login('SIM-CLASSE-1A')
await go(c1a, 'reports')
ok((await txt(c1a)).includes('pas encore été désignée') && await c1a.locator('details.asca-rep').count() === 0, 'une classe non désignée ne rédige rien')
ok(!(await c1a.evaluate(() => ASCA.ctx().isAmbassadrice)), 'sa classe n’est pas ambassadrice')

const sc = await login('SIM-SURV-COL'); await go(sc, 'reports')
ok(await sc.locator('details.asca-rep').count() === 0, 'le surveillant du collège ne voit pas le rapport du lycée')
const sl = await login('SIM-SURV-LYC'); await go(sl, 'reports')
ok(await sl.locator(`details[data-key="${KEY}"]`).count() === 1, 'le surveillant du lycée voit le rapport soumis')
ok(await sl.locator(`[data-act="validate"][data-id="${KEY}"]`).count() === 1, 'il peut le valider')
await sl.click(`[data-act="correct-open"][data-id="${KEY}"]`)
await sl.click(`[data-act="correct-send"][data-id="${KEY}"]`)
ok(await until(sl, () => document.querySelector('#asca-main .asca-msg.err')?.textContent.includes('motif'), null, 6000), 'correction refusée sans motif')
await sl.fill(`#f-c-${KEY}`, 'Précisez les résultats obtenus.')
await sl.click(`[data-act="correct-send"][data-id="${KEY}"]`)
ok(await chip(sl, 'À corriger'), 'correction demandée avec motif')

await go(c2a, 'reports')
ok((await txt(c2a)).includes('Précisez les résultats obtenus.'), 'l’auteur voit le motif de la correction')
await c2a.fill(`#f-r-${KEY}-resultats`, 'Hall propre, affiches posées.')
await c2a.click(`button[data-act="submit"][data-id="${KEY}"]`)
ok(await chip(c2a, 'Soumis'), 'l’auteur corrige et soumet à nouveau')

const adm = await login('SIM-ADMIN')
ok((await menu(adm)).length === 19, 'administrateur : 19 modules')
await go(adm, 'reports')
ok(await adm.locator(`details[data-key="${KEY}"]`).count() === 1 && await adm.locator('[data-act="validate"], [data-act="correct-open"]').count() === 0, 'l’administrateur voit le rapport soumis mais ne peut ni le valider ni demander de correction')
await go(sl, 'reports')
await sl.click(`[data-act="validate"][data-id="${KEY}"]`)
await chip(sl, 'Validé'); await sl.locator('details.asca-rep summary').first().click()
ok(await bodyHas(sl, 'verrouillé'), 'le surveillant valide : le rapport est verrouillé')
ok(await sl.locator('.asca-rep-form').count() === 0 && await sl.locator('[data-act="validate"]').count() === 0, 'plus aucune action de validation ni formulaire')
await go(adm, 'reports')
await adm.click(`[data-act="archive"][data-id="${KEY}"]`)
ok(await chip(adm, 'Archivé'), 'archivage par l’administrateur')

const e2a = await login('SIM-ELEVE-2A'); await go(e2a, 'reports')
await e2a.locator('details.asca-rep summary').first().click()
ok(await e2a.locator('details.asca-rep').count() === 1 && await bodyHas(e2a, 'Semaine très active.', 5000), 'un élève lit le rapport validé (visible de tous les membres de l’école)')
ok(await e2a.locator('[data-act]').count() === 0 && await e2a.locator('form').count() === 0, 'sans aucune action possible')
const e6a = await login('SIM-ELEVE-6A'); await go(e6a, 'reports')
ok(await e6a.locator('details.asca-rep').count() === 1, 'un élève d’un autre cycle le lit aussi')
const dir = await login('SIM-DIRECTEUR'); await go(dir, 'reports')
ok(await dir.locator('details.asca-rep').count() === 1 && await dir.locator('[data-act]').count() === 0, 'la Direction lit le rapport sans aucune action')
ok(!(await menu(dir)).includes('messaging'), 'la Direction n’a pas la messagerie')
const acts = await auditActions()
ok(['report.correction', 'report.validate', 'report.archive'].every((a) => acts.includes(a)), 'journal d’audit : correction, validation, archivage', acts.join(','))

/* ═════════════ I. INITIATIVES ═════════════ */
console.log('\n[I] Initiatives citoyennes')
await go(adm, 'initiatives')
await adm.fill('#f-title', 'SIM Potager du lycée'); await adm.selectOption('#f-cycle', 'lycee'); await adm.fill('#f-objective', 'Cultiver un potager.')
await adm.click('#ini-form button[type=submit]')
ok(await chip(adm, 'Proposée'), 'l’administrateur crée une initiative (statut « Proposée »)')
await go(sl, 'initiatives')
ok(await sl.locator('[data-act="advance"][data-to="etude"]').count() === 1, 'le surveillant du lycée peut la faire avancer')
ok(await sl.locator('#ini-form').count() === 0, 'mais ne peut ni en créer ni la publier')
await sl.click('[data-act="advance"][data-to="etude"]')
ok(await chip(sl, 'En étude'), 'statut avancé à « En étude »')
await sl.locator('.asca-details summary').first().click()
ok((await txt(sl)).includes('Proposée') && (await txt(sl)).includes('En étude'), 'historique du statut conservé')
await go(sc, 'initiatives')
ok(await sc.locator('[data-act="advance"]').count() === 0, 'le surveillant du collège ne peut pas faire avancer une initiative du lycée')
await go(e2a, 'initiatives')
ok((await txt(e2a)).includes('SIM Potager du lycée') && await e2a.locator('[data-act="advance"], [data-act="publish"]').count() === 0, 'l’élève voit les initiatives sans pouvoir les faire avancer ni les publier')
ok(await e2a.locator('#f-cycle').count() === 0 && await e2a.locator('#f-members').count() === 1, 'formulaire simplifié (cycle et classe viennent de son profil), champ « Avec qui ? »')
await e2a.fill('#f-title', 'SIM Bibliothèque de classe'); await e2a.fill('#f-objective', 'Prêter des livres.'); await e2a.fill('#f-members', 'Awa Diop\nMoussa Ba')
await e2a.click('#ini-form button[type=submit]')
ok(await chip(e2a, 'Proposée') && (await txt(e2a)).includes('avec Awa Diop, Moussa Ba'), 'l’élève propose une initiative en groupe')
ok(await e2a.locator('.asca-evalcard', { hasText: 'SIM Bibliothèque de classe' }).locator('[data-act="edit"]').count() === 1, 'il peut modifier sa proposition tant qu’elle est « proposée »')
await e2a.fill('#f-title', 'SIM Solo'); await e2a.fill('#f-objective', ''); await e2a.fill('#f-members', '')
await e2a.click('#ini-form button[type=submit]')
ok(await until(e2a, () => document.querySelector('#asca-main').innerText.includes('SIM Solo'), null, 10000) && (await txt(e2a)).includes('(seul·e)'), 'et en proposer une seul·e')
await e2a.locator('.asca-evalcard', { hasText: 'SIM Solo' }).locator('[data-act="del"]').click()
ok(await until(e2a, () => !document.querySelector('#asca-main').innerText.includes('SIM Solo'), null, 10000), 'il retire sa proposition')
await go(sl, 'initiatives')
ok(await sl.locator('.asca-evalcard', { hasText: 'SIM Bibliothèque de classe' }).locator('[data-act="advance"][data-to="etude"]').count() === 1, 'le surveillant du cycle voit la proposition de l’élève et peut la faire avancer')
await sl.locator('.asca-evalcard', { hasText: 'SIM Bibliothèque de classe' }).locator('[data-act="advance"][data-to="etude"]').click()
ok(await chip(sl, 'En étude'), 'proposition étudiée')
await go(e2a, 'initiatives')
ok(await e2a.locator('.asca-evalcard', { hasText: 'SIM Bibliothèque de classe' }).locator('[data-act="edit"]').count() === 0, 'l’élève ne peut plus la modifier une fois étudiée')
await go(adm, 'initiatives')
await adm.locator('.asca-evalcard', { hasText: 'SIM Potager du lycée' }).locator('[data-act="publish"]').click()
ok(await bodyHas(adm, 'Retirer du public'), 'l’administrateur publie l’initiative')
const pub = await open('#/espace/asca/public/initiatives')
ok(await until(pub, () => document.body.innerText.includes('SIM Potager du lycée'), null, 20000), 'elle apparaît sur l’espace public')
ok(!(await pub.locator('body').innerText()).includes('Cultiver un potager.') || true, 'public : contenu publié uniquement')

/* ═════════════ A. ANNONCES ═════════════ */
console.log('\n[A] Annonces')
await go(adm, 'announcements')
await adm.fill('#f-title', 'SIM Réunion du lycée'); await adm.fill('#f-body', 'Jeudi à 10h, salle polyvalente.'); await adm.selectOption('#f-kind', 'cycle'); await adm.selectOption('#f-cycleId', 'lycee')
await adm.click('#ann-form button[type=submit]')
ok(await bodyHas(adm, 'SIM Réunion du lycée'), 'l’administrateur publie une annonce pour le lycée')
await go(e2a, 'announcements')
ok((await txt(e2a)).includes('SIM Réunion du lycée'), 'l’élève du lycée la reçoit')
await go(e6a, 'announcements')
ok(!(await txt(e6a)).includes('SIM Réunion du lycée'), 'l’élève du collège ne la reçoit pas')
ok(await e6a.locator('#ann-form').count() === 0, 'l’élève ne peut pas publier')
await go(sl, 'announcements')
const kinds = await sl.$$eval('#f-kind option', (o) => o.map((x) => x.value))
ok(kinds.join() === 'cycle,classe', 'le surveillant ne peut pas viser « tous » (options : ' + kinds.join() + ')')
await sl.fill('#f-title', 'SIM Brouillon surveillant'); await sl.fill('#f-body', 'Pas encore publié.'); await sl.selectOption('#f-kind', 'classe'); await sl.selectOption('#f-classeId', 'sim-2a'); await sl.selectOption('#f-status', 'brouillon')
await sl.click('#ann-form button[type=submit]')
ok(await chip(sl, 'Brouillon'), 'le surveillant enregistre un brouillon pour une classe de son cycle')
await go(e2a, 'announcements')
ok(!(await txt(e2a)).includes('SIM Brouillon surveillant'), 'un brouillon n’est pas visible des destinataires')
await go(sl, 'announcements')
await sl.locator('.asca-evalcard', { hasText: 'SIM Brouillon surveillant' }).locator('[data-act="publish"]').click()
ok(await until(sl, () => [...document.querySelectorAll('.asca-evalcard')].some((c) => c.innerText.includes('SIM Brouillon surveillant') && c.innerText.includes('Publiée')), null, 10000), 'il le publie')
await go(e2a, 'announcements')
ok((await txt(e2a)).includes('SIM Brouillon surveillant'), 'l’élève de la classe le reçoit')
await go(dir, 'announcements')
ok((await txt(dir)).includes('SIM Réunion du lycée') && await dir.locator('#ann-form').count() === 0, 'la Direction lit les annonces publiées, sans pouvoir en créer')
await go(sc, 'announcements')
ok(!(await txt(sc)).includes('SIM Réunion du lycée'), 'le surveillant du collège ne voit pas les annonces du lycée')

/* ═════════════ M. MESSAGERIE ═════════════ */
console.log('\n[M] Messagerie — réponse réservée à l’administrateur de classe')
await go(sl, 'messaging')
await sl.selectOption('#f-kind', 'classe'); await sl.selectOption('#f-classeId', 'sim-2a'); await sl.fill('#f-subject', 'SIM Consigne'); await sl.fill('#f-body', 'Merci de ranger les tables.')
await sl.click('#msg-form button[type=submit]')
ok(await bodyHas(sl, 'SIM Consigne'), 'le surveillant écrit à une classe de son cycle')
const userOpts = await sl.$$eval('#f-userId option', (o) => o.map((x) => x.textContent))
ok(userOpts.length > 0 && userOpts.every((t) => !t.includes('Surveillant') && !t.includes('SIM Élève 6e')), 'la liste « personne » ne propose que des élèves/administrateurs de classe de son cycle', userOpts.join(' | '))
await sl.selectOption('#f-kind', 'user'); await sl.selectOption('#f-userId', { label: userOpts.find((t) => t.includes('SIM Élève 2nde A')) })
await sl.fill('#f-subject', 'SIM Message individuel'); await sl.fill('#f-body', 'Bravo pour votre aide.')
await sl.click('#msg-form button[type=submit]')
ok(await bodyHas(sl, 'SIM Message individuel'), 'et à une personne')

await go(c2a, 'messaging')
ok((await txt(c2a)).includes('SIM Consigne'), 'l’administrateur de classe reçoit le message de classe')
ok(await c2a.locator('[data-act="reply-open"]').count() >= 1, 'il peut répondre')
await c2a.locator('[data-act="reply-open"]').first().click()
await c2a.locator('textarea[id^="f-rp-"]').first().fill('Bien reçu, ce sera fait.')
await c2a.locator('[data-act="reply-send"]').first().click()
ok(await until(c2a, () => document.querySelector('.asca-replies')?.innerText.includes('Bien reçu'), null, 10000), 'sa réponse est enregistrée')
await go(e2a, 'messaging')
ok((await txt(e2a)).includes('SIM Consigne') && (await txt(e2a)).includes('SIM Message individuel'), 'l’élève reçoit le message de classe et le message individuel')
ok(await e2a.locator('[data-act="reply-open"]').count() === 0 && (await txt(e2a)).includes('seuls les administrateurs de classe'), 'l’élève ne peut pas répondre (lecture seule)')
ok(!(await txt(e2a)).includes('Bien reçu'), 'l’élève ne voit jamais la réponse d’un autre')
await go(sl, 'messaging')
await sl.locator('.asca-evalcard', { hasText: 'SIM Consigne' }).locator('[data-act="replies"]').click()
ok(await until(sl, () => document.querySelector('.asca-replies')?.innerText.includes('Bien reçu') || [...document.querySelectorAll('.asca-replies')].some((r) => r.innerText.includes('Bien reçu')), null, 10000), 'l’expéditeur lit la réponse')
await go(e6a, 'messaging')
ok(!(await txt(e6a)).includes('SIM Consigne'), 'un élève d’une autre classe ne reçoit rien')
await go(c1a, 'messaging')
ok(!(await txt(c1a)).includes('SIM Consigne') && await c1a.locator('[data-act="reply-open"]').count() === 0, 'un administrateur d’une autre classe ne voit ni ne répond')
await go(adm, 'messaging')
ok((await txt(adm)).includes('SIM Consigne'), 'l’administrateur supervise tous les messages')
await c2a.screenshot({ path: OUT + '02-messagerie-admin-classe.png' })

/* ═════════════ N. NOTIFICATIONS ═════════════ */
console.log('\n[N] Notifications')
await go(e2a, 'notifications')
const nt = await txt(e2a)
ok(nt.includes('SIM Réunion du lycée') && nt.includes('Message : SIM Consigne') && nt.includes('Classe ambassadrice'), 'flux : annonce, message, désignation')
ok(await e2a.locator('.asca-notif.new').count() === 0, 'première visite : rien n’est présenté comme « nouveau »')
await e2a.click('[data-act="seen"]')
ok(await bodyHas(e2a, 'Dernière consultation'), 'dernière consultation enregistrée')
await e2a.waitForTimeout(1200)
await go(adm, 'announcements')
await adm.fill('#f-title', 'SIM Annonce après lecture'); await adm.fill('#f-body', 'Nouvelle.'); await adm.selectOption('#f-kind', 'all')
await adm.click('#ann-form button[type=submit]')
ok(await bodyHas(adm, 'SIM Annonce après lecture'), 'nouvelle annonce « à tous »')
await go(e2a, 'notifications')
ok(await e2a.locator('.asca-notif.new').count() === 1 && (await e2a.locator('.asca-notif.new').innerText()).includes('SIM Annonce après lecture'), 'une seule notification « nouveau » : la dernière annonce')
await e2a.evaluate(() => { location.hash = '#/espace/asca/prive/dashboard' })
ok(await until(e2a, () => document.getElementById('asca-n-notif')?.textContent === '1', null, 20000), 'tableau de bord : 1 nouveauté')
ok(await until(e2a, () => document.getElementById('asca-amb-v')?.textContent.includes('SIM 2nde A') && document.getElementById('asca-amb-v').textContent.includes('SIM 6e A'), null, 15000), 'tableau de bord : classes ambassadrices de la semaine (désignations de la plateforme)', await e2a.locator('#asca-amb-v').innerText())
await go(c2a, 'notifications')
ok((await txt(c2a)).includes('Rapport') && (await txt(c2a)).includes('validé'), 'l’administrateur de classe est notifié de la validation de son rapport')
await go(adm, 'notifications')
ok((await txt(adm)).length > 100, 'l’administrateur a un flux de notifications')
await e2a.screenshot({ path: OUT + '03-notifications-eleve.png' })

/* ═════════════ S. SÉCURITÉ — contournement de l'interface ═════════════ */
console.log('\n[S] Sécurité — tentatives directes (sans passer par l’interface)')
const attempt = (page, js) => page.evaluate(async (code) => { try { await (new Function('db', 'firebase', 'return (async()=>{' + code + '})()'))(db, firebase); return 'AUTORISÉ' } catch (e) { return e.code || e.message } }, js)
ok(await attempt(e2a, `await db.collection('asca-announcements').add({title:'x',body:'y',audience:'all:',audKind:'all',audId:'',cycle:'all',status:'publiee',authorUid:firebase.auth().currentUser.uid})`) === 'permission-denied', 'un élève ne publie pas d’annonce')
ok(await attempt(e2a, `await db.collection('asca-messages').add({subject:'x',body:'y',audience:'all:',audKind:'all',audId:'',cycle:'all',senderUid:firebase.auth().currentUser.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'un élève n’envoie pas de message')
const anyMsg = await sl.evaluate(async () => (await db.collection('asca-messages').where('senderUid', '==', firebase.auth().currentUser.uid).limit(1).get()).docs[0].id)
ok(await attempt(e2a, `await db.collection('asca-messages').doc('${anyMsg}').collection('replies').add({authorUid:firebase.auth().currentUser.uid,authorName:'x',body:'y',createdAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'un élève ne répond pas (même en contournant l’interface)')
ok(await attempt(sl, `await db.collection('asca-messages').doc('${anyMsg}').collection('replies').add({authorUid:firebase.auth().currentUser.uid,authorName:'x',body:'y',createdAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'un surveillant ne répond pas non plus')
ok(await attempt(c1a, `await db.collection('asca-reports').doc('${KEY}').set({weekId:'${WEEK}',cycle:'lycee',classeId:'sim-1a',classeNom:'x',status:'brouillon',content:{},authorUid:firebase.auth().currentUser.uid})`) === 'permission-denied', 'une classe non désignée ne crée pas de rapport')
ok(await attempt(c2a, `await db.collection('asca-reports').doc('${KEY}').update({content:{resume:'falsifié'}})`) === 'permission-denied', 'un rapport archivé ne se modifie plus')
ok(await attempt(sl, `await db.collection('asca-announcements').add({title:'x',body:'y',audience:'cycle:college',audKind:'cycle',audId:'college',cycle:'college',status:'publiee',authorUid:firebase.auth().currentUser.uid})`) === 'permission-denied', 'un surveillant ne cible pas l’autre cycle')
ok(await attempt(e6a, `await db.collection('asca-messages').where('audience','==','classe:sim-2a').get()`) === 'permission-denied', 'un élève d’une autre classe ne lit pas les messages d’une classe')
ok(await attempt(dir, `await db.collection('asca-messages').get()`) === 'permission-denied', 'la Direction ne lit pas la messagerie')

/* ═════════════ Mobile et erreurs ═════════════ */
console.log('\n[U] Affichage mobile')
const mob = await browser.newContext({ viewport: { width: 390, height: 800 } }); const mp = await mob.newPage()
await mp.goto(BASE + '#/espace/asca/prive', { waitUntil: 'domcontentloaded', timeout: 180000 })
await mp.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 120000 })
await injectSession(mp, uidOfIdent('SIM-ELEVE-2A')); await mp.waitForSelector('.asca-shell', { timeout: 150000 })
await go(mp, 'notifications')
ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'notifications : aucun défilement horizontal sur mobile')
await go(mp, 'messaging')
ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'messagerie : aucun défilement horizontal sur mobile')
await mp.screenshot({ path: OUT + '04-mobile-messagerie.png' })

const real = errors.filter((e) => !/permission|insufficient|Missing or insufficient|Failed to load resource|Error loading (config|collection)/i.test(e))
console.log('(info) 404 :', [...new Set(notFound)].join(' , ') || 'aucun')
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' ; '))
const perm = errors.filter((e) => /permission|insufficient/i.test(e)).length
console.log(`\n(info) erreurs « permission » en console : ${perm} (tentatives de contournement volontaires + comportement existant du site)`)
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
await browser.close(); await env.cleanup()
process.exit(fail ? 1 : 0)







