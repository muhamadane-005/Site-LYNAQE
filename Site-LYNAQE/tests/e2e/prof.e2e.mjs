// Espace professeur (tableau de bord, mes classes, emploi du temps, affectations, exercices de classe et GTD, publication programmée)
// parcours réels dans le navigateur, avec les VRAIES Cloud Functions (émulateur). Données de simulation « SIM » uniquement.
// Émulateurs requis : functions, firestore, auth, storage. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'
import { admin, reauth, firstLogin } from './lib/accounts.mjs'

const OUT = fileURLToPath(new URL('./shots/prof/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const API = process.env.E2E_API || ''      // E2E_API=http://localhost:8788/api : même parcours, mais via l'API portable (sans Cloud Functions)
const BASE = 'http://localhost:8099/?emulator=1' + (API ? '&api=' + encodeURIComponent(API) : '')
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, core } = admin()

await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Données de simulation : administrateur, élèves réels (comptes créés comme en production), scolarité ───────── */
const suR = await core.createAccount({ actorUid: null, type: 'SUPER_ADMIN', profil: { prenom: 'Super', nom: 'SIM Admin' }, pin: '0000', mustChange: false })
const eleve = (prenom, nom, classe, serie, mat) => core.createAccount({ actorUid: null, type: 'ELEVE', profil: { prenom, nom, classe, serie, matricule: mat, niveau: 'Lycée', niveauScolaire: classe.split(' ')[0] } })
const sA = await eleve('Awa', 'SIM Diop', 'Terminale S2', 'S2', 'SIM-A'); await eleve('Moussa', 'SIM Ba', 'Terminale S2', 'S2', 'SIM-B'); await eleve('Fatou', 'SIM Sow', 'Terminale S2', 'S2', 'SIM-C')
await eleve('Ibou', 'SIM Fall', 'Première S1', 'S1', 'SIM-D'); await eleve('Aïda', 'SIM Ndiaye', 'Première S1', 'S1', 'SIM-E')
await db.collection('config').doc('scolarite').set({ niveaux: [{ nom: 'Première', series: ['S1'] }, { nom: 'Terminale', series: ['S2'] }], classes: ['Première S1', 'Terminale S2'], source: 'simulation' })
const JOURS = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'], today = JOURS[new Date().getDay()]
console.log('Simulation : 1 administrateur, 5 élèves (3 en Terminale S2, 2 en Première S1)\n')

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(vp = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) }); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && window.Exo, null, { timeout: 150000 }); await page.waitForTimeout(600)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })
  return page
}
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const text = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const adminReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label) => { await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(900) }
const main = (page) => text(page, '#adm-main')
async function login(page, mode, id, pin, newPin) {
  await page.evaluate((m) => setMode(m), mode)
  const [i, p, b] = mode === 'eleve' ? ['#el-user', '#el-pass', '#el-btn'] : ['#al-user', '#al-pass', '#al-btn']
  await page.fill(i, id); await page.fill(p, pin); await hit(page, b)
  if (newPin) await firstLogin(page, pin, newPin, {}, 60000)
}
const dt = (ms) => { const d = new Date(ms - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16) }
const dayIso = (n) => new Date(Date.now() + n * 864e5 - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10)

/* ═════════════ A. L'administration crée le professeur (classes réelles + emploi du temps) ═════════════ */
console.log('[A] Administration — création du professeur')
const suId = suR.identifiant
const adm = await open(); await login(adm, 'admin', suId, '0000'); ok(await adminReady(adm), 'connexion du Super Administrateur')
await panel(adm, 'Professeurs')
await until(adm, () => document.querySelectorAll('input[name="c-classe"]').length >= 1, null, 30000)
ok(await adm.locator('input[name="c-classe"]').count() === 2, 'le formulaire propose les classes RÉELLES de l’établissement (cases à cocher)')
await adm.fill('#c-prenom', 'Moussa'); await adm.fill('#c-nom', 'SIM Professeur'); await adm.fill('#c-matricule', 'P-SIM-1'); await adm.fill('#c-matieres', 'Mathématiques, Physique')
await adm.check('input[name="c-classe"][value="Terminale S2"]')
await adm.click('button:has-text("Ajouter un créneau")'); await adm.click('button:has-text("Ajouter un créneau")')
await adm.selectOption('#c-edt-0-jour', 'Lundi'); await adm.fill('#c-edt-0-debut', '08:00'); await adm.fill('#c-edt-0-fin', '10:00'); await adm.fill('#c-edt-0-matiere', 'Mathématiques'); await adm.fill('#c-edt-0-classe', 'Terminale S2'); await adm.fill('#c-edt-0-salle', 'B2')
await adm.selectOption('#c-edt-1-jour', today === 'Dimanche' ? 'Samedi' : today); await adm.fill('#c-edt-1-debut', '14:00'); await adm.fill('#c-edt-1-fin', '16:00'); await adm.fill('#c-edt-1-matiere', 'Physique'); await adm.fill('#c-edt-1-classe', 'Terminale S2')
await hit(adm, '#cpt-go'); await reauth(adm, '0000', 40000)
const okCreate = await until(adm, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000)
ok(okCreate, 'professeur créé : identifiant généré', (await text(adm, '#cpt-err')) + ' | ' + errors.join(' ; ').slice(0, 500) + ' | STATE : ' + JSON.stringify(await adm.evaluate(() => ({ loaded: CPT.loaded, n: CPT.list.length, res: !!CPT.result, err: CPT.error, id: CPT.id, panel: currentPanelId, editing: !!CPT.editing, btn: document.getElementById('cpt-go') && document.getElementById('cpt-go').innerText }))) + ' | COMPTES : ' + (await db.collection('comptes').where('role', '==', 'PROFESSEUR').get()).size)
if (!okCreate) { await browser.close(); console.log(`
Résultat : ${pass} réussis, ${fail} échecs`); process.exit(1) }
const idProf = await adm.locator('.cpt-creds .cpt-id').first().innerText()
const pAcc = (await db.collection('comptes').where('identifiant', '==', idProf).get()).docs[0], pDoc = (await db.collection('users').doc(pAcc.id).get()).data()
ok(JSON.stringify(pDoc.classes) === '["Terminale S2"]' && JSON.stringify(pDoc.cibleAllowed.slice().sort()) === '["classe:Terminale S2","gtd:Terminale|*","gtd:Terminale|S2"]', 'affectations : classe + GTD du niveau/série RÉELS de cette classe (calculés côté serveur)', JSON.stringify(pDoc.cibleAllowed))
ok(pDoc.emploiDuTemps.length === 2 && pDoc.emploiDuTemps[0].jour !== undefined && pDoc.emploiDuTemps.every((c) => /^\d\d:\d\d$/.test(c.debut)), 'emploi du temps enregistré et validé par le serveur')
await adm.fill('#c-prenom', 'X'); await adm.fill('#c-nom', 'Créneau faux'); await adm.click('button:has-text("Ajouter un créneau")')
await adm.fill('#c-edt-2-debut', '10:00'); await adm.fill('#c-edt-2-fin', '09:00'); await adm.fill('#c-edt-2-matiere', 'Maths'); await hit(adm, '#cpt-go'); await reauth(adm, '0000', 40000)
ok(await until(adm, () => /heures invalides/.test(document.getElementById('cpt-err').innerText), null, 30000), 'un créneau aux heures incohérentes est refusé')
await adm.evaluate(() => doLogout())

/* ═════════════ B. Le professeur : tableau de bord ═════════════ */
console.log('\n[B] Professeur — tableau de bord (données réelles)')
const pr = await open(); await login(pr, 'prof', idProf, '0000', '2468')
ok(await adminReady(pr), 'connexion du professeur (premier PIN personnel choisi)')
const menu = await pr.$$eval('.sb-link', (l) => l.map((x) => x.textContent.trim()))
ok(menu.slice(0, 3).join('|') === 'Tableau de bord|Mes classes|Emploi du temps' && menu.some((m) => m.includes('Exercices GTD')) && menu.some((m) => m.includes('Paramètres de sécurité')), 'menu : tableau de bord, mes classes, emploi du temps, exercices, GTD, sécurité', menu.join(' | '))
ok(!menu.some((m) => /Élèves|Professeurs|Journal|Responsables/.test(m)), 'aucune rubrique d’administration')
ok(await until(pr, () => document.querySelectorAll('.pd-stats .p-stat-n').length === 4 && [...document.querySelectorAll('.pd-stats .p-stat-n')].every((n) => n.textContent === '0'), null, 40000), 'compteurs réels : 0 publié, 0 programmé, 0 brouillon, 0 archivé (aucune donnée fictive)')
let dash = await main(pr)
ok(dash.includes('Terminale S2') && dash.includes('Mathématiques') && dash.includes('Physique'), 'classes et matières du profil affichées', dash.slice(0, 200))
ok(today === 'Dimanche' || (dash.includes('Aujourd’hui') && dash.includes('14:00–16:00')), 'emploi du temps du jour (créneau réel du jour)')
ok(/Aucune séance GTD à venir/.test(dash) && /Aucune publication programmée/.test(dash) && /Aucun exercice publié/.test(dash), 'sections vides : messages honnêtes, rien d’inventé')
await pr.screenshot({ path: OUT + '01-dashboard.png', fullPage: true })

/* ═════════════ C. Mes classes ═════════════ */
console.log('\n[C] Professeur — mes classes')
await panel(pr, 'Mes classes')
ok(await pr.locator('.pd-classes .pd-card').count() === 1 && (await main(pr)).includes('Terminale S2') && !(await main(pr)).includes('Première S1'), 'seule la classe affectée est listée')
await pr.locator('button:has-text("Voir les élèves")').click()
ok(await until(pr, () => document.querySelectorAll('.pd-classes tbody tr').length === 3, null, 30000), 'les 3 élèves réels de Terminale S2 sont listés')
const roster = await main(pr)
ok(roster.includes('SIM Diop') && roster.includes('SIM Ba') && roster.includes('SIM Sow') && !roster.includes('SIM Fall'), 'liste des élèves : uniquement ceux de la classe affectée')
const probeRoster = await pr.evaluate(async () => { const t = async (f) => { try { await f(); return 'OK' } catch (e) { return e.code || 'ERR' } }
  return { autre: await t(() => db.collection('students').where('classe', '==', 'Première S1').get()), toutes: await t(() => db.collection('students').get()), sienne: await t(() => db.collection('students').where('classe', '==', 'Terminale S2').get()),
    ecriture: await t(() => db.collection('students').where('classe', '==', 'Terminale S2').limit(1).get().then((s) => s.docs[0].ref.update({ classe: 'Première S1' }))) } })
ok(probeRoster.sienne === 'OK' && probeRoster.autre === 'permission-denied' && probeRoster.toutes === 'permission-denied' && probeRoster.ecriture === 'permission-denied', 'règles : sa classe lisible ; autre classe, collection entière et modification refusées', JSON.stringify(probeRoster))

/* ═════════════ D. Emploi du temps ═════════════ */
console.log('\n[D] Professeur — emploi du temps')
await panel(pr, 'Emploi du temps')
const edt = await main(pr)
ok(edt.includes('08:00–10:00') && edt.includes('Salle B2') && edt.includes('14:00–16:00'), 'créneaux saisis par l’administration affichés (lecture seule)')
ok(await pr.locator('.pd-day.today').count() === 1 || today === 'Dimanche', 'la journée en cours est mise en évidence')

/* ═════════════ E. Exercices : périmètre limité aux affectations ═════════════ */
console.log('\n[E] Professeur — exercices de classe et GTD, publication programmée')
await panel(pr, 'Exercices de classe'); await pr.click('button:has-text("Nouvel exercice de classe")')
await pr.waitForSelector('#exa-titre', { timeout: 30000 })
const classeOpts = await pr.$$eval('input[name="exa-classe"]', (c) => c.map((x) => x.value))
ok(classeOpts.join() === 'Terminale S2', 'le formulaire ne propose QUE les classes affectées au professeur', classeOpts.join())
await pr.fill('#exa-titre', 'SIM Limites et continuité'); await pr.fill('#exa-matiere', 'Mathématiques'); await pr.fill('#exa-chapitre', 'Limites'); await pr.fill('#exa-consignes', 'Exercices 1 à 4 page 52.')
await pr.check('input[name="exa-classe"][value="Terminale S2"]'); await pr.fill('#exa-realisation', dayIso(3)); await hit(pr, '#exa-save')
ok(await until(pr, () => [...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('SIM Limites')), null, 60000), 'exercice de classe publié immédiatement')
await panel(pr, 'Exercices GTD'); await pr.click('button:has-text("Nouvel exercice GTD")'); await pr.waitForSelector('#exa-niveau', { timeout: 30000 })
const nivOpts = await pr.$$eval('#exa-niveau option', (o) => o.map((x) => x.textContent.trim()).filter((x) => x && !x.startsWith('—')))
ok(nivOpts.join() === 'Terminale', 'GTD : seuls les niveaux des classes du professeur sont proposés (pas « Première »)', nivOpts.join())
await pr.selectOption('#exa-niveau', 'Terminale')
const serOpts = await pr.$$eval('#exa-serie option', (o) => o.map((x) => x.textContent.trim()))
ok(serOpts.join() === 'Toutes les séries,S2', 'séries proposées : celles de ses classes seulement', serOpts.join())
await pr.selectOption('#exa-serie', 'S2'); await pr.fill('#exa-titre', 'SIM GTD Fonctions numériques'); await pr.fill('#exa-matiere', 'Mathématiques'); await pr.fill('#exa-consignes', 'Préparer les exercices du GTD.')
await pr.fill('#exa-seance', dayIso(5)); await pr.check('input[name="exa-mode"][value="programme"]'); await pr.fill('#exa-publishat', dt(Date.now() + 3 * 3600e3)); await hit(pr, '#exa-save')
ok(await until(pr, () => [...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('SIM GTD Fonctions') && /Programmé/.test(e.innerText)), null, 60000), 'exercice GTD créé à l’avance, publication programmée dans 3 h')
await pr.click('button:has-text("Nouvel exercice GTD")'); await pr.waitForSelector('#exa-titre'); await pr.fill('#exa-titre', 'SIM Brouillon'); await pr.check('input[name="exa-mode"][value="brouillon"]'); await hit(pr, '#exa-save')
ok(await until(pr, () => [...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('SIM Brouillon')), null, 60000), 'brouillon enregistré')
await panel(pr, 'Tableau de bord')
ok(await until(pr, () => { const n = [...document.querySelectorAll('.pd-stats .p-stat-n')].map((x) => x.textContent); return n.join() === '1,1,1,0' }, null, 40000), 'tableau de bord : 1 publié, 1 programmé, 1 brouillon (calculés sur les exercices réels)')
dash = await main(pr)
ok(dash.includes('SIM GTD Fonctions') && dash.includes('SIM Limites') && /Prochaines séances GTD/.test(dash), 'séance GTD à venir, publication programmée et historique alimentés par les exercices réels')
// l'élève de Terminale S2 : voit l'exercice publié, PAS l'exercice programmé (publication future)
const stu = await open(); await login(stu, 'eleve', sA.identifiant, '0000', '2468')
await until(stu, () => document.getElementById('eleve-app').style.display === 'block', null, 90000)
await stu.evaluate(() => showPage('exercices', [...document.querySelectorAll('#eleve-nav .en-item')].find((n) => (n.getAttribute('onclick') || '').includes("'exercices'"))))
ok(await until(stu, () => document.getElementById('page-exercices').innerText.includes('SIM Limites'), null, 60000), 'l’élève voit l’exercice publié par son professeur')
await stu.evaluate(() => showPage('gtd', [...document.querySelectorAll('#eleve-nav .en-item')].find((n) => (n.getAttribute('onclick') || '').includes("'gtd'")))); await stu.waitForTimeout(1500)
ok(!(await text(stu, '#page-gtd')).includes('SIM GTD Fonctions') && !(await text(stu, '#page-exercices')).includes('SIM Brouillon'), 'l’exercice GTD programmé et le brouillon sont invisibles pour l’élève avant la date')

/* ═════════════ F. L'administration modifie les affectations ═════════════ */
console.log('\n[F] Administration — nouvelle affectation')
const adm2 = await open(); await login(adm2, 'admin', suId, '0000'); await adminReady(adm2); await panel(adm2, 'Professeurs')
await until(adm2, () => document.querySelectorAll('#adm-main tbody tr').length >= 1, null, 30000)
await adm2.evaluate((u) => cptAct('edit', u), pAcc.id); await adm2.waitForSelector('input[name="c-classe"]', { timeout: 30000 })
ok(await adm2.locator('input[name="c-classe"][value="Terminale S2"]').isChecked() && await adm2.locator('#c-edt-box .cpt-edt-row').count() === 2, 'modification : affectations et créneaux existants rechargés')
await adm2.check('input[name="c-classe"][value="Première S1"]'); await hit(adm2, '#cpt-go'); await reauth(adm2, '0000', 40000)
await until(adm2, () => !document.querySelector('#cpt-go') || document.querySelector('#cpt-go').textContent.includes('Créer'), null, 40000)
const pDoc2 = (await db.collection('users').doc(pAcc.id).get()).data()
ok(pDoc2.classes.length === 2 && pDoc2.cibleAllowed.includes('classe:Première S1') && pDoc2.cibleAllowed.includes('gtd:Première|S1') && pDoc2.emploiDuTemps.length === 2, 'affectations recalculées côté serveur, emploi du temps conservé', JSON.stringify(pDoc2.cibleAllowed))

/* ═════════════ G. Professeur sans affectation : rien n'est inventé, rien n'est diffusable ═════════════ */
console.log('\n[G] Professeur sans classe ni emploi du temps')
const vide = await core.createAccount({ actorUid: null, type: 'PROFESSEUR', profil: { prenom: 'Mme', nom: 'SIM Sans-classe', matieres: ['Histoire'] } })
const pv = await open(); await login(pv, 'prof', vide.identifiant, '0000', '3917'); await adminReady(pv)
ok(await until(pv, () => /Aucune classe ne vous est affectée/.test(document.getElementById('adm-main').innerText), null, 40000), 'tableau de bord : avertissement « aucune classe affectée »')
await panel(pv, 'Mes classes'); ok(/Aucune classe ne vous est affectée/.test(await main(pv)), '« Mes classes » : message honnête')
await panel(pv, 'Emploi du temps'); ok(/n’a pas encore été renseigné/.test(await main(pv)), '« Emploi du temps » : message honnête, aucun créneau inventé')
await panel(pv, 'Exercices de classe'); await pv.click('button:has-text("Nouvel exercice de classe")'); await pv.waitForSelector('#exa-titre', { timeout: 30000 })
ok(/Aucune classe ne vous est affectée/.test(await main(pv)) && await pv.locator('input[name="exa-classe"]').count() === 0, 'formulaire : aucune classe proposée, brouillon seulement')
const forced = await pv.evaluate(async () => { try { await db.collection('exercices').doc('x-direct').set({ type: 'classe', titre: 'T', consignes: 'c', matiere: 'Histoire', classes: ['Terminale S2'], cibleKeys: ['classe:Terminale S2'], status: 'publie', publishAt: firebase.firestore.FieldValue.serverTimestamp(), profUid: firebase.auth().currentUser.uid, profNom: 'Mme SIM Sans-classe', documents: [], revision: 1, createdAt: firebase.firestore.FieldValue.serverTimestamp(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() }); return 'OK' } catch (e) { return e.code } })
ok(forced === 'permission-denied', 'contournement par le navigateur : publication vers une classe non affectée refusée par les règles', forced)

/* ═════════════ H. Mobile ═════════════ */
console.log('\n[H] Mobile')
const mob = await open({ width: 390, height: 800 }); await login(mob, 'prof', idProf, '2468'); await adminReady(mob)
await mob.waitForTimeout(1500)
for (const [lbl, id] of [['Tableau de bord', 'pr-dash'], ['Mes classes', 'pr-classes'], ['Emploi du temps', 'pr-edt']]) {
  await mob.evaluate((i) => openPanel(i, null), id); await mob.waitForTimeout(900)
  ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), lbl + ' : aucun défilement horizontal sur téléphone')
}
await mob.evaluate(() => openPanel('pr-dash', null)); await mob.waitForTimeout(600); await mob.screenshot({ path: OUT + '02-dashboard-mobile.png', fullPage: true })
const lastErr = errors.filter((e) => !/permission|insufficient|Missing or insufficient|resource-exhausted|Failed to load resource|net::ERR|FirebaseError|auth\/|functions\//i.test(e))
ok(lastErr.length === 0, 'aucune erreur JavaScript inattendue', lastErr.slice(0, 3).join(' | '))

await browser.close()
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
