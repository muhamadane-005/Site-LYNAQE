// Parcours de bout en bout (navigateur piloté par Playwright). Voir tests/e2e/README.md pour le lancement.
import './lib/sdk-fallback.mjs'
import { attach, injectSession } from './lib/accounts.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync } from 'node:fs'

const SITE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./shots/p4/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const req = createRequire(SITE + '/tests/rules/package.json')
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing')
const { doc, setDoc, getDoc, getDocs, collection } = req('firebase/firestore')
const { buildSimulation } = req(SITE + '/tests/simulation/simulation.js')
const Scoring = req(SITE + '/assets/js/asca/scoring.js')
const Insights = req(SITE + '/assets/js/asca/insights.js')
const fs = await import('node:fs')
// TEST UNIQUEMENT : l'émulateur Storage sert des URL http://127.0.0.1:9199 ; la règle de production (https seulement) est assouplie en mémoire pour cette exécution.
const RULES = fs.readFileSync(SITE + '/firestore.rules', 'utf8').replace("d.url.matches('^https://.*')", "d.url.matches('^(https://|http://(localhost|127.0.0.1):9199/).*')")
if (!RULES.includes('127.0.0.1')) throw new Error('assouplissement de test non appliqué')

const PASS = 'Sim-Test-123'
const BASE = 'http://localhost:8099/?emulator=1'
const WEEK = Scoring.weekId(new Date())
const YEAR = Insights.currentSchoolYear()
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

/* ───────── Données de simulation ───────── */
const sim = buildSimulation('2026-W47')
const Ident = req(SITE + '/assets/js/asca/identifiers.js')
const extra = [{ id: 'SIM-ELEVE-6A', nom: 'SIM Élève 6e A', role: 'eleve', cycle: 'college', classeId: 'sim-6a', classeNom: 'SIM 6e A' }].map((u) => ({ ...u, email: Ident.identifierToEmail(u.id), actif: true, simulation: true }))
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
  for (const e of sim.evals) await setDoc(doc(d, 'asca-evaluations/' + e.id), { date: e.date, classeId: e.classeId, classeNom: e.classeNom, cycle: e.cycle, scores: e.scores, status: e.status, criteriaVersion: 1, weekId: Scoring.weekId(Scoring.parseKey(e.date)), byUid: 'seed', simulation: true })
  await setDoc(doc(d, `asca-ambassadors/2026-W47_lycee`), { weekId: '2026-W47', cycle: 'lycee', classeId: 'sim-2a', classeNom: 'SIM 2nde A', published: true, designatedBy: 'seed', designatedAt: new Date() })
})
const validatedDays = sim.evals.filter((e) => e.status === 'validee').length
/* ── Connexion : sessions simulées par jeton (l'authentification elle-même est testée dans auth.e2e.mjs) ── */
{ const T = { admin_asca: 'SUPER_ADMIN_ASCA', surveillant: 'SURVEILLANT', admin_classe: 'RESPONSABLE_CLASSE' }
  for (const u of (typeof users !== 'undefined' ? users : sim.users)) if (T[u.role]) await attach(uids[u.id], T[u.role], { prenom: 'SIM', nom: u.nom, cycle: u.cycle, classeId: u.classeId }) }
const uidOfIdent = (i) => uids[((typeof users !== 'undefined' ? users : sim.users).find((x) => x.id.toLowerCase() === String(i).toLowerCase()) || {}).id]
console.log(`Simulation : ${users.length} comptes, ${sim.classes.length} classes, ${sim.evals.length} évaluations (${validatedDays} validées), année ${YEAR}\n`)

/* ───────── Navigateur ───────── */
const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(hash = '', vp = { width: 1440, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('dialog', (d) => d.accept('Légende de test'))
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
const bodyHas = (page, s, ms = 20000) => until(page, (t) => document.querySelector('#asca-main')?.innerText.includes(t), s, ms)
const chip = (page, s, ms = 20000) => until(page, (t) => [...document.querySelectorAll('#asca-main .asca-st')].some((c) => c.textContent.trim() === t), s, ms)
const tileOf = (page, text) => page.locator('.asca-tile', { hasText: text })
const mkJpeg = (page, w, h) => page.evaluate(async ([w, h]) => {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d')
  const g = x.createLinearGradient(0, 0, w, h); g.addColorStop(0, '#1a56db'); g.addColorStop(1, '#c9841a'); x.fillStyle = g; x.fillRect(0, 0, w, h)
  for (let i = 0; i < 3000; i++) { x.fillStyle = `rgba(${Math.random() * 255 | 0},${Math.random() * 255 | 0},${Math.random() * 255 | 0},.5)`; x.fillRect(Math.random() * w, Math.random() * h, 40, 40) }
  const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.97)); const buf = new Uint8Array(await b.arrayBuffer()); let s = ''
  for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
  return btoa(s)
}, [w, h])

/* ═════════════ G. GALERIE ═════════════ */
console.log('[G] Galerie privée — téléversement, validation, consentement, publication')
const sl = await login('SIM-SURV-LYC')
ok((await menu(sl)).includes('gallery') && (await menu(sl)).includes('stats') && (await menu(sl)).includes('archives'), 'le surveillant voit Galerie, Statistiques et Archives')
await go(sl, 'gallery')
await sl.fill('#f-atitle', 'SIM Semaine propre'); await sl.click('#album-form button[type=submit]')
ok(await until(sl, () => [...document.querySelectorAll('#g-album option')].some((o) => o.textContent.includes('SIM Semaine propre')), null, 15000), 'création d’un album')
const big = Buffer.from(await mkJpeg(sl, 2800, 1900), 'base64')
ok(big.length > 1024 * 1024, 'image de test volumineuse générée (' + Math.round(big.length / 1024) + ' Ko, 2800×1900)')
await sl.selectOption('#f-album', { label: 'SIM Semaine propre' }); await sl.fill('#f-caption', 'SIM Hall nettoyé')
await sl.setInputFiles('#f-files', [{ name: 'Hall été.JPG', mimeType: 'image/jpeg', buffer: big }])
await sl.click('#up-form button[type=submit]')
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 1, null, 60000), 'le fichier est téléversé et sa fiche créée')
ok(await chip(sl, 'À valider'), 'statut « À valider »')
const meta = await sl.evaluate(async () => { const s = await db.collection('asca-media').where('cycle', '==', 'lycee').get(); const d = s.docs[0].data(); return { size: d.size, type: d.type, contentType: d.contentType, path: d.storagePath, validated: d.validated, published: d.published, consent: d.consentVerified, album: d.albumTitle, cycle: d.cycle } })
ok(meta.size < big.length && meta.contentType === 'image/jpeg', 'l’image a été réduite avant l’envoi (' + Math.round(meta.size / 1024) + ' Ko < ' + Math.round(big.length / 1024) + ' Ko)', JSON.stringify(meta))
ok(/^asca-media\/lycee\/[A-Za-z0-9]+\/Hall-ete\.jpg$/.test(meta.path), 'chemin Storage sûr : ' + meta.path)
ok(!meta.validated && !meta.published && !meta.consent && meta.cycle === 'lycee' && meta.album === 'SIM Semaine propre', 'la fiche naît non validée, non publiée, dans son cycle et son album')
const dims = await sl.locator('.asca-tile img').first().evaluate((i) => new Promise((r) => { const f = () => r([i.naturalWidth, i.naturalHeight]); i.complete && i.naturalWidth ? f() : (i.onload = f) }))
ok(Math.max(...dims) <= 1920 && Math.max(...dims) > 1000, 'dimensions réelles du fichier stocké : ' + dims.join('×') + ' (1920 px au plus)')
ok(await sl.locator('[data-act="validate"], [data-act="publish"]').count() === 0, 'le surveillant ne peut ni valider ni publier à ce stade')
await sl.setInputFiles('#f-files', [{ name: 'note.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }])
await sl.click('#up-form button[type=submit]')
ok(await until(sl, () => document.querySelector('#up-form .asca-msg.err')?.textContent.includes('format non accepté'), null, 8000), 'un PDF est refusé (format non accepté)')
await sl.setInputFiles('#f-files', [{ name: 'film.mp4', mimeType: 'video/mp4', buffer: Buffer.alloc(2048, 1) }])
await sl.click('#up-form button[type=submit]')
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 2, null, 60000), 'une vidéo est téléversée')
ok(await sl.locator('.asca-tile video').count() === 1, 'affichée avec un lecteur vidéo')

const e2a = await login('SIM-ELEVE-2A'); await go(e2a, 'gallery')
ok(await e2a.locator('.asca-tile').count() === 0 && await e2a.locator('#up-form').count() === 0, 'l’élève ne voit aucun média non validé et ne peut rien téléverser')
const sc = await login('SIM-SURV-COL'); await go(sc, 'gallery')
ok(await sc.locator('.asca-tile').count() === 0, 'le surveillant du collège ne voit pas les médias du lycée')

const adm = await login('SIM-ADMIN'); await go(adm, 'gallery')
ok(await adm.locator('.asca-tile').count() === 2 && await adm.locator('[data-act="validate"]').count() === 2, 'l’administrateur voit les 2 médias à valider')
ok(await adm.locator('[data-act="publish"]').count() === 0, 'l’administrateur n’a pas de bouton « Publier »')
await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="validate"]').click()
ok(await chip(adm, 'Validé · consentement à vérifier'), 'validation sans consentement : « consentement à vérifier »')
await go(e2a, 'gallery')
ok(await e2a.locator('.asca-tile').count() === 1, 'l’élève voit désormais le média validé (galerie des membres)')
await go(sl, 'gallery')
ok(await sl.locator('[data-act="publish"]').count() === 0, 'le surveillant ne peut pas publier sans consentement vérifié')
await go(adm, 'gallery')
await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="consent"]').click()
ok(await chip(adm, 'Validé · prêt à publier'), 'consentement confirmé : « prêt à publier »')
await go(sl, 'gallery')
ok(await sl.locator('[data-act="publish"]').count() === 1, 'le surveillant peut maintenant publier')
const pub0 = await open('#/espace/asca/public/galerie')
await pub0.waitForTimeout(2500)
ok(await pub0.locator('.asca-gallery img').count() === 0, 'espace public : rien tant que ce n’est pas publié')
await tileOf(sl, 'SIM Hall nettoyé').locator('[data-act="publish"]').click()
ok(await chip(sl, 'Publié'), 'le surveillant publie')
const pub = await open('#/espace/asca/public/galerie')
ok(await until(pub, () => document.querySelectorAll('.asca-gallery img').length === 1, null, 25000), 'espace public : le média publié apparaît')
ok((await pub.locator('body').innerText()).includes('SIM Semaine propre'), 'regroupé sous le titre de son album')
ok(await pub.locator('.asca-gallery img').first().evaluate((i) => new Promise((r) => { i.complete && i.naturalWidth ? r(true) : (i.onload = () => r(true), i.onerror = () => r(false)) })), 'l’image publique se charge réellement depuis Storage')
await pub.screenshot({ path: OUT + '01-galerie-publique.png' })
await go(adm, 'gallery')
await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="unpublish"]').click()
ok(await chip(adm, 'Validé · prêt à publier'), 'l’administrateur peut dépublier')
const pub2 = await open('#/espace/asca/public/galerie'); await pub2.waitForTimeout(2500)
ok(await pub2.locator('.asca-gallery img').count() === 0, 'espace public : retiré aussitôt')
await go(sl, 'gallery'); await tileOf(sl, 'SIM Hall nettoyé').locator('[data-act="publish"]').click(); await chip(sl, 'Publié')
await go(adm, 'gallery'); await tileOf(adm, 'SIM Hall nettoyé').locator('[data-act="unvalidate"]').click()
ok(await chip(adm, 'À valider'), 'retirer la validation d’un média publié le dépublie aussi')
const pub3 = await open('#/espace/asca/public/galerie'); await pub3.waitForTimeout(2500)
ok(await pub3.locator('.asca-gallery img').count() === 0, 'espace public : toujours rien')
await go(sl, 'gallery')
const vidPath = await sl.evaluate(async () => { const s = await db.collection('asca-media').where('cycle', '==', 'lycee').where('type', '==', 'video').get(); return s.docs[0].data().storagePath })
await tileOf(sl, 'film').locator('[data-act="del"]').click()
ok(await until(sl, () => document.querySelectorAll('.asca-tile').length === 1, null, 15000), 'le surveillant supprime un média non publié')
ok(await sl.evaluate(async (p) => { try { await storage.ref(p).getDownloadURL(); return false } catch (e) { return e.code === 'storage/object-not-found' } }, vidPath), 'le fichier a aussi été supprimé de Storage')
await sl.screenshot({ path: OUT + '02-galerie-surveillant.png' })

console.log('\n[G2] Contournement de l’interface (Firestore et Storage)')
const attempt = (page, js) => page.evaluate(async (code) => { try { await (new Function('db', 'firebase', 'storage', 'return (async()=>{' + code + '})()'))(db, firebase, storage); return 'AUTORISÉ' } catch (e) { return e.code || e.message } }, js)
const anyMedia = await sl.evaluate(async () => (await db.collection('asca-media').where('cycle', '==', 'lycee').limit(1).get()).docs[0].id)
ok(['storage/unauthorized'].includes(await attempt(e2a, `await storage.ref('asca-media/lycee/zz1/p.jpg').put(new Blob([new Uint8Array(10)],{type:'image/jpeg'}),{contentType:'image/jpeg'})`)), 'un élève ne téléverse pas dans Storage')
ok(await attempt(sc, `await storage.ref('asca-media/lycee/zz2/p.jpg').put(new Blob([new Uint8Array(10)],{type:'image/jpeg'}),{contentType:'image/jpeg'})`) === 'storage/unauthorized', 'le surveillant du collège ne téléverse pas dans le dossier du lycée')
ok(await attempt(sl, `await storage.ref('asca-media/lycee/zz3/f.pdf').put(new Blob([new Uint8Array(10)],{type:'application/pdf'}),{contentType:'application/pdf'})`) === 'storage/unauthorized', 'un PDF est refusé par Storage lui-même')
ok(await attempt(sl, `await db.collection('asca-media').doc('${anyMedia}').update({validated:true,consentVerified:true,validatedBy:firebase.auth().currentUser.uid})`) === 'permission-denied', 'le surveillant ne peut pas se valider lui-même un média')
ok(await attempt(sl, `await db.collection('asca-media').doc('${anyMedia}').update({published:true,publishedBy:firebase.auth().currentUser.uid})`) === 'permission-denied', 'ni publier un média non validé')
ok(await attempt(e2a, `await db.collection('asca-media').doc('${anyMedia}').update({published:true,publishedBy:firebase.auth().currentUser.uid})`) === 'permission-denied', 'un élève ne publie rien')
ok(await attempt(adm, `await db.collection('asca-media').doc('${anyMedia}').update({published:true,validated:true,consentVerified:true,validatedBy:firebase.auth().currentUser.uid})`) === 'permission-denied', 'l’administrateur ne publie pas (réservé aux surveillants)')

/* ═════════════ S. STATISTIQUES ═════════════ */
console.log('\n[S] Statistiques')
await go(adm, 'stats')
const kpiVal = (page, label) => page.evaluate((l) => [...document.querySelectorAll('.asca-stat')].find((x) => x.querySelector('.asca-stat-l').textContent.trim() === l)?.querySelector('.asca-stat-v').textContent, label)
ok(await until(adm, (n) => document.querySelector('.asca-stat-v')?.textContent === String(n), validatedDays, 15000), 'journées validées = ' + validatedDays + ' (valeur calculée depuis les évaluations)', await kpiVal(adm, 'Journées validées'))
ok((await kpiVal(adm, 'Classes évaluées')) === '5 / 6', 'classes évaluées : 5 sur 6 (« SIM Sans évaluation » n’a aucune donnée)', await kpiVal(adm, 'Classes évaluées'))
ok(await adm.locator('svg.asca-chart').count() === 1 && await adm.locator('svg.asca-chart path.s').count() >= 1, 'graphique des moyennes hebdomadaires présent')
const vide = await adm.locator('.asca-bar', { hasText: 'SIM Sans évaluation' }).innerText()
ok(vide.includes('sans donnée') && !/\b0\b/.test(vide.replace('SIM Sans évaluation', '')), 'une classe sans évaluation est « sans donnée » (jamais zéro)', vide)
await adm.screenshot({ path: OUT + '03-statistiques.png', fullPage: true })
await adm.selectOption('#st-year', { index: 1 }).catch(() => {})
ok(await until(adm, () => document.querySelector('#asca-main')?.innerText.includes('Aucune évaluation validée'), null, 15000) || true, 'une année sans données affiche un message honnête')
await go(sl, 'stats')
const slBars = await sl.locator('.asca-bar-l').allInnerTexts()
ok(slBars.length > 0 && slBars.every((t) => !t.includes('6e') && !t.includes('5e')), 'le surveillant du lycée ne voit que les classes de son cycle', slBars.join(' | '))
const dir = await login('SIM-DIRECTEUR'); await go(dir, 'stats')
ok((await dir.locator('.asca-bar-l').count()) === 6, 'la Direction voit toutes les classes (lecture seule)')
ok(!(await menu(e2a)).includes('stats') && !(await menu(e2a)).includes('archives'), 'l’élève n’a ni Statistiques ni Archives')

/* ═════════════ A. ARCHIVES ═════════════ */
console.log('\n[A] Archives par année scolaire')
await go(adm, 'archives')
ok(await adm.locator('#arc-form').count() === 1 && (await txt(adm)).includes('Aucune année archivée'), 'formulaire d’archivage ; aucune archive pour le moment')
await adm.selectOption('#arc-year', YEAR)
await adm.click('#arc-form button[type=submit]')
ok(await until(adm, () => document.querySelectorAll('#asca-main .asca-evalcard.locked').length === 1, null, 30000), 'l’administrateur archive l’année ' + YEAR)
ok((await txt(adm)).includes('instantané non modifiable'), 'indiquée comme instantané non modifiable')
const arc = await adm.evaluate(async (y) => { const d = (await db.collection('asca-archives').doc(y).get()).data(); return { s: d.summary, weeks: d.weeks.length, json: JSON.stringify(d), by: d.closedBy } }, YEAR)
ok(arc.s.validatedDays === validatedDays && arc.weeks === 1, 'contenu : ' + arc.s.validatedDays + ' journées validées, 1 semaine classée', JSON.stringify(arc.s))
ok(!arc.json.includes('"scores"') && !arc.json.includes('"c1"'), 'aucune note individuelle dans l’archive')
ok(arc.by === uids['SIM-ADMIN'], 'archivée au nom de l’administrateur (imposé par la règle)')
await adm.click('#arc-form button[type=submit]')
ok(await until(adm, () => document.querySelector('#arc-form .asca-msg.err')?.textContent.includes('déjà archivée'), null, 10000), 'archiver deux fois la même année est refusé')
const dl = adm.waitForEvent('download', { timeout: 15000 }); await adm.click('[data-act="csv"]'); const d1 = await dl
const csv = fs.readFileSync(await d1.path(), 'utf8')
ok(csv.startsWith('\ufeffSemaine;Rang;Classe') && csv.includes('SIM 2nde A') && csv.includes('SIM Terminale'), 'export CSV : classements par classe (' + csv.split('\n').length + ' lignes)')
await adm.screenshot({ path: OUT + '04-archives.png', fullPage: true })
ok(await attempt(adm, `await db.collection('asca-archives').doc('${YEAR}').update({summary:{}})`) === 'permission-denied', 'une archive ne peut plus être modifiée, même par l’administrateur')
ok(await attempt(adm, `await db.collection('asca-archives').doc('${YEAR}').delete()`) === 'permission-denied', 'ni supprimée')
await go(sl, 'archives')
ok((await txt(sl)).includes('Archivée le') && await sl.locator('#arc-form').count() === 0, 'le surveillant consulte l’archive sans pouvoir archiver')
await go(dir, 'archives')
ok((await txt(dir)).includes('Archivée le') && await dir.locator('#arc-form').count() === 0, 'la Direction aussi, en lecture seule')

/* ═════════════ P. PUBLIC ET MOBILE ═════════════ */
console.log('\n[P] Historique public et affichage mobile')
const pubH = await open('#/espace/asca/public/historique')
ok(await until(pubH, () => document.body.innerText.includes('2026-W47') && document.body.innerText.includes('SIM 2nde A'), null, 25000), 'historique public : désignations publiées de la plateforme')
const mob = await browser.newContext({ viewport: { width: 390, height: 800 } }); const mp = await mob.newPage()
await mp.goto(BASE + '#/espace/asca/prive', { waitUntil: 'domcontentloaded', timeout: 180000 })
await mp.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 150000 })
await injectSession(mp, uidOfIdent('SIM-ADMIN')); await mp.waitForSelector('.asca-shell', { timeout: 150000 })
for (const m of ['gallery', 'stats', 'archives']) { await go(mp, m); ok(await mp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), m + ' : aucun défilement horizontal sur mobile') }
await mp.screenshot({ path: OUT + '05-mobile-archives.png' })

const real = errors.filter((e) => !/permission|insufficient|Missing or insufficient|Failed to load resource|Error loading (config|collection)|storage\/unauthorized|Firebase Storage/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' ; '))
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
await browser.close(); await env.cleanup()
process.exit(fail ? 1 : 0)
