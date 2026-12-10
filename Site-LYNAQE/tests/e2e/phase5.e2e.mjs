// Phase 5 : journal d'audit consultable, matrice des permissions (Paramètres), accès refusés, mobile.
// Émulateurs Firestore + Auth requis ; serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { attach, injectSession, admin } from './lib/accounts.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const SITE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./shots/p5/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const req = createRequire(SITE + '/tests/rules/package.json')
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing')
const { doc, setDoc } = req('firebase/firestore')
const { buildSimulation } = req(SITE + '/tests/simulation/simulation.js')
const RULES = readFileSync(SITE + '/firestore.rules', 'utf8')

const PASS = 'Sim-Test-123', BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

const sim = buildSimulation('2026-W47'), users = sim.users
const env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } })
await env.clearFirestore()
await fetch('http://localhost:9099/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
const uids = {}
for (const u of users) {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: u.email, password: PASS, returnSecureToken: true }) })
  uids[u.id] = (await r.json()).localId
}
const day = (n) => new Date(Date.UTC(2026, 10, n, 10, 0, 0))
await env.withSecurityRulesDisabled(async (ctx) => {
  const d = ctx.firestore()
  for (const u of users) await setDoc(doc(d, 'asca-users/' + uids[u.id]), { nom: u.nom, email: u.email, role: u.role, cycle: u.cycle || null, classeId: u.classeId || null, classeNom: u.classeNom || '', actif: true, simulation: true })
  const A = uids['SIM-ADMIN'], S = uids['SIM-SURV-LYC']
  const ev = [
    ['a1', { actorUid: A, actorRole: 'admin_asca', action: 'evaluation.validate', target: 'asca-evaluations/2026-11-23_sim-2a', before: { status: 'soumise' }, after: { status: 'validee' }, justification: '', at: day(23) }],
    ['a2', { actorUid: A, actorRole: 'admin_asca', action: 'evaluation.correction', target: 'asca-evaluations/2026-11-23_sim-2a', before: { scores: { c1: 12 } }, after: { scores: { c1: 20 } }, justification: 'Erreur de saisie constatée', at: day(24) }],
    ['a3', { actorUid: S, actorRole: 'surveillant', action: 'user.create', target: 'asca-users/xyz', before: null, after: { role: 'eleve' }, justification: '', at: day(25) }],
    ['a4', { actorUid: S, actorRole: 'surveillant', action: 'media.publish', target: 'asca-media/m1', before: { published: false }, after: { published: true }, justification: '', at: day(26) }],
    ['a5', { actorUid: A, actorRole: 'admin_asca', action: 'archive.create', target: 'asca-archives/2026-2027', before: null, after: { validatedDays: 22 }, justification: '', at: day(27) }],
    ['a6', { actorUid: A, actorRole: 'admin_asca', action: 'report.validate', target: 'asca-reports/2026-W47_lycee', before: null, after: { status: 'valide' }, justification: '<script>alert(1)</script>', at: day(28) }]
  ]
  for (const [id, e] of ev) await setDoc(doc(d, 'asca-audit/' + id), e)
})
/* ── Connexion : sessions simulées par jeton (l'authentification elle-même est testée dans auth.e2e.mjs) ── */
for (const c of sim.classes) await admin().db.collection('asca-classes').doc(c.id).set({ nom: c.nom, cycle: c.cycle, simulation: true })   // le responsable de classe exige que sa classe existe
{ const T = { admin_asca: 'SUPER_ADMIN_ASCA', surveillant: 'SURVEILLANT', admin_classe: 'RESPONSABLE_CLASSE' }
  for (const u of (typeof users !== 'undefined' ? users : sim.users)) if (T[u.role]) await attach(uids[u.id], T[u.role], { prenom: 'SIM', nom: u.nom, cycle: u.cycle, classeId: u.classeId }) }
const uidOfIdent = (i) => uids[((typeof users !== 'undefined' ? users : sim.users).find((x) => x.id.toLowerCase() === String(i).toLowerCase()) || {}).id]
console.log(`Simulation : ${users.length} comptes, 6 événements d’audit (projet de démonstration)\n`)

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
let alerts = 0
async function open(hash = '', vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('dialog', (d) => { alerts++; d.dismiss() })
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 150000 }); await page.waitForTimeout(500)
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
const go = async (page, mod) => { if ((await page.evaluate(() => location.hash)).endsWith('/' + mod)) await nav(page, 'ambassador'); await nav(page, mod) }
const txt = (page, sel = '#asca-main') => page.locator(sel).innerText()
const menu = (page) => page.$$eval('.asca-menu a', (a) => a.map((x) => x.getAttribute('href').split('/').pop()))
const until = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const rows = (page) => page.locator('#au-list tbody tr').count()

console.log('[J] Journal d’audit — administrateur')
const adm = await login('SIM-ADMIN')
ok((await menu(adm)).length === 19 && (await menu(adm)).includes('audit'), 'menu complet : 19 modules dont le journal d’audit')
ok(await adm.locator('.asca-menu em').count() === 0, 'plus aucun module « bientôt »')
await go(adm, 'audit')
ok(await rows(adm) === 6, 'les 6 événements sont affichés', String(await rows(adm)))
const t0 = await txt(adm, '#au-list')
ok(t0.includes('Évaluation validée') && t0.includes('Évaluation corrigée') && t0.includes('Année archivée'), 'libellés lisibles pour chaque action')
ok(t0.includes('SIM Administrateur') && t0.includes('SIM Surveillant lycée'), 'auteurs affichés par leur nom (et pas seulement leur identifiant)')
ok((await txt(adm)).includes('infalsifiable') && (await txt(adm)).includes('pas garanti exhaustif'), 'limite assumée annoncée honnêtement (infalsifiable, non exhaustif)')
ok(alerts === 0 && !(await adm.locator('#au-list script').count()), 'contenu de justification échappé : aucun script exécuté')
ok(t0.includes('<script>alert(1)</script>'), 'la justification est affichée comme du texte')
await adm.selectOption('#f-family', 'evaluation'); await adm.click('#au-form button[type=submit]')
ok(await until(adm, () => document.querySelectorAll('#au-list tbody tr').length === 2, null, 8000), 'filtre par type d’opération (évaluations : 2)')
await adm.selectOption('#f-family', ''); await adm.selectOption('#f-role', 'surveillant'); await adm.click('#au-form button[type=submit]')
ok(await until(adm, () => document.querySelectorAll('#au-list tbody tr').length === 2, null, 8000), 'filtre par rôle de l’auteur (surveillant : 2)')
await adm.selectOption('#f-role', ''); await adm.fill('#f-q', 'erreur de saisie'); await adm.click('#au-form button[type=submit]')
ok(await until(adm, () => document.querySelectorAll('#au-list tbody tr').length === 1, null, 8000), 'recherche libre dans la justification (1)')
await adm.fill('#f-q', ''); await adm.fill('#f-from', '2026-11-25'); await adm.fill('#f-to', '2026-11-26'); await adm.click('#au-form button[type=submit]')
ok(await until(adm, () => document.querySelectorAll('#au-list tbody tr').length === 2, null, 8000), 'filtre par période, bornes incluses (25 → 26 nov. : 2)')
await adm.fill('#f-q', 'zzz-introuvable'); await adm.click('#au-form button[type=submit]')
ok(await until(adm, () => document.querySelector('#au-list')?.innerText.includes('Aucun événement ne correspond'), null, 8000), 'aucun résultat : message honnête')
await adm.fill('#f-q', ''); await adm.fill('#f-from', ''); await adm.fill('#f-to', ''); await adm.click('#au-form button[type=submit]')
await adm.locator('#au-list details summary').first().click()
ok((await txt(adm, '#au-list')).includes('Avant :') && (await txt(adm, '#au-list')).includes('Après :'), 'détail « avant / après » consultable')
const dl = adm.waitForEvent('download', { timeout: 15000 }); await adm.click('[data-act="csv"]'); const d1 = await dl
const csv = readFileSync(await d1.path(), 'utf8')
ok(csv.startsWith('\ufeffDate (UTC);Auteur;Rôle;Action') && csv.split('\r\n').length === 7 && csv.includes('SIM Administrateur') && csv.includes('evaluation.correction'), 'export CSV : 6 lignes + en-tête, auteurs nommés')
await adm.screenshot({ path: OUT + '01-audit.png', fullPage: true })

console.log('\n[R] Journal en ajout seul et réservé à l’administrateur')
const attempt = (page, js) => page.evaluate(async (code) => { try { await (new Function('db', 'firebase', 'return (async()=>{' + code + '})()'))(db, firebase); return 'AUTORISÉ' } catch (e) { return e.code || e.message } }, js)
ok(await attempt(adm, `await db.collection('asca-audit').doc('a1').update({action:'x'})`) === 'permission-denied', 'même l’administrateur ne peut pas modifier une ligne')
ok(await attempt(adm, `await db.collection('asca-audit').doc('a1').delete()`) === 'permission-denied', 'ni la supprimer')
ok(await attempt(adm, `await db.collection('asca-audit').add({actorUid:'autre',actorRole:'admin_asca',action:'faux.evenement',target:'',before:null,after:null,justification:'',at:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'ni écrire au nom d’un autre')
ok(await attempt(adm, `await db.collection('asca-audit').add({actorUid:firebase.auth().currentUser.uid,actorRole:'admin_asca',action:'ancien.evenement',target:'',before:null,after:null,justification:'',at:new Date('2020-01-01')})`) === 'permission-denied', 'ni antidater un événement')
const sl = await login('SIM-SURV-LYC')
ok(!(await menu(sl)).includes('audit'), 'le surveillant n’a pas le journal dans son menu')
await go(sl, 'audit')
ok((await txt(sl)).includes('Accès non autorisé'), 'et l’adresse directe affiche « Accès non autorisé »')
ok(await attempt(sl, `await db.collection('asca-audit').get()`) === 'permission-denied', 'sa lecture directe du journal est refusée par le serveur')
const e2a = await login('SIM-ELEVE-2A')
ok(await attempt(e2a, `await db.collection('asca-audit').get()`) === 'permission-denied', 'un élève ne lit pas le journal')
ok(await attempt(e2a, `await db.collection('asca-audit').add({actorUid:firebase.auth().currentUser.uid,actorRole:'eleve',action:'faux',at:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'et n’y écrit pas')
const dir = await login('SIM-DIRECTEUR')
ok(!(await menu(dir)).includes('audit') && await attempt(dir, `await db.collection('asca-audit').get()`) === 'permission-denied', 'la Direction non plus (lecture réservée à l’administrateur)')

console.log('\n[P] Paramètres — matrice des permissions')
await go(adm, 'settings')
const pm = adm.locator('table.asca-pm')
ok(await pm.count() === 1 && await pm.locator('tbody tr').count() === 19 && await pm.locator('thead th').count() === 8, 'matrice : 19 modules × 7 rôles')
const cell = (mod, roleLabel) => adm.evaluate(([m, r]) => {
  const heads = [...document.querySelectorAll('table.asca-pm thead th')].map((h) => h.textContent.trim()), col = heads.indexOf(r)
  const row = [...document.querySelectorAll('table.asca-pm tbody tr')].find((t) => t.cells[0].textContent.trim() === m)
  return row && col > 0 ? row.cells[col].textContent.trim() : null
}, [mod, roleLabel])
const rep = await cell('Rapports hebdomadaires', 'Surveillant'), repAdm = await cell('Rapports hebdomadaires', 'Administrateur ASCA')
ok(rep && rep.includes('V') && repAdm && !repAdm.includes('V') && repAdm.includes('A'), 'rapports : le surveillant valide (V), l’administrateur archive (A) sans valider', rep + ' | ' + repAdm)
ok((await cell('Messagerie', 'Élève')) === 'L' && (await cell('Initiatives citoyennes', 'Élève')).includes('C'), 'élève : messagerie en lecture, initiatives créables (C)')
ok((await cell('Utilisateurs', 'Colonel')) === '—' && (await cell('Évaluations', 'Colonel')) === 'L', 'Colonel : lecture seule, aucun accès à la gestion des utilisateurs')
ok((await cell('Rapports hebdomadaires', 'Administrateur de classe')).includes('C*'), 'administrateur de classe : rédaction des rapports conditionnée à la classe ambassadrice (*)')
ok((await txt(adm)).includes('Hypothèses de travail'), 'hypothèses de travail listées')
await adm.screenshot({ path: OUT + '02-parametres.png', fullPage: true })
const dash = await login('SIM-ADMIN')
ok(await dash.locator('.asca-phases li.done').count() === 5, 'tableau de bord : les 5 phases sont marquées réalisées', String(await dash.locator('.asca-phases li.done').count()))

console.log('\n[U] Affichage mobile')
const mob = await browser.newContext({ viewport: { width: 390, height: 800 } }); const mp = await mob.newPage()
await mp.goto(BASE + '#/espace/asca/prive', { waitUntil: 'domcontentloaded', timeout: 180000 })
await mp.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 150000 })
await injectSession(mp, uidOfIdent('SIM-ADMIN')); await mp.waitForSelector('.asca-shell', { timeout: 150000 })
for (const m of ['audit', 'settings']) { await go(mp, m); ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), m + ' : aucun défilement horizontal de la page sur mobile') }
await mp.screenshot({ path: OUT + '03-mobile-audit.png' })

const real = errors.filter((e) => !/permission|insufficient|Missing or insufficient|Failed to load resource|Error loading (config|collection)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' ; '))
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
await browser.close(); await env.cleanup()
process.exit(fail ? 1 : 0)
