// Module « Exercices, devoirs et GTD » : scénarios 1 à 5 du cahier des charges, permissions, notifications, documents, mobile.
// Émulateurs Firestore + Auth + Storage requis ; serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { admin } from './lib/accounts.mjs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync } from 'node:fs'

const SITE = fileURLToPath(new URL('../..', import.meta.url)).replace(/\\/g, '/').replace(/\/$/, '')
const OUT = fileURLToPath(new URL('./shots/exo/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })
const req = createRequire(SITE + '/tests/rules/package.json')
const { initializeTestEnvironment } = req('@firebase/rules-unit-testing')
const { doc, setDoc } = req('firebase/firestore')
// TEST UNIQUEMENT : l'émulateur Firestore charge firestore.rules ; Storage charge storage.rules (firebase.json).
const RULES = readFileSync(SITE + '/firestore.rules', 'utf8')

const PASS = 'Sim-Test-123', BASE = 'http://localhost:8099/?emulator=1&storage=firebase'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

/* ───────── Données de simulation (comptes et élèves « SIM », jamais réels) ───────── */
const PEOPLE = [
  ['su', 'su@sim.test', 'superadmin'], ['profA', 'profa@sim.test', 'prof'],
  ['sTS1', 'sts1@sim.test', 'eleve'], ['sTS2', 'sts2@sim.test', 'eleve'], ['sP1', 'sp1@sim.test', 'eleve'], ['sP2', 'sp2@sim.test', 'eleve'], ['sSEC', 'ssec@sim.test', 'eleve']
]
const STUDENTS = {
  sTS1: { prenom: 'Awa', nom: 'SIM Diop', classe: 'Terminale S1', niveau: 'Lycée', serie: 'S1' },
  sTS2: { prenom: 'Moussa', nom: 'SIM Ba', classe: 'Terminale S2', niveau: 'Lycée', serie: 'S2' },
  sP1: { prenom: 'Fatou', nom: 'SIM Sow', classe: 'Première S1', niveau: 'Lycée', serie: 'S1' },
  sP2: { prenom: 'Ibou', nom: 'SIM Fall', classe: 'Première S2', niveau: 'Lycée', serie: 'S2' },
  sSEC: { prenom: 'Aïda', nom: 'SIM Ndiaye', classe: 'Seconde A', niveau: 'Lycée', serie: '' }
}
const env = await initializeTestEnvironment({ projectId: 'demo-lynaqe', firestore: { rules: RULES } })
await env.clearFirestore()
await fetch('http://localhost:9099/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })
const uid = {}
for (const [k, email] of PEOPLE) {
  const r = await fetch('http://localhost:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: k === 'su' ? 'LYNAQE-PIN-4821' : PASS, returnSecureToken: true }) })
  uid[k] = (await r.json()).localId
}
await env.withSecurityRulesDisabled(async (ctx) => {
  const d = ctx.firestore()
  for (const [k, email, role] of PEOPLE) if (role) await setDoc(doc(d, 'users/' + uid[k]), role === 'prof' ? { role, email, actif: true, nom: 'M. SIM Ba', matieres: ['Mathématiques'] } : { role, email, actif: true })
  for (const [k, s] of Object.entries(STUDENTS)) await setDoc(doc(d, 'students/' + uid[k]), { ...s, matricule: 'SIM-' + k, anneeScolaire: '2026-2027', actif: true })
  // groupe GTD existant (fonctionnalité d'origine) dont l'élève TS1 est membre
  await setDoc(doc(d, 'gtd/g1'), { nom: 'SIM GTD1', respG: 'Resp G', respF: 'Resp F', edt: [{ jour: 'Lundi', mat: 'Mathématiques' }], membres: ['Awa SIM Diop'], membreUids: [uid.sTS1], rapports: [] })
})
const SECRET = (email) => email === 'su@sim.test' ? '4821' : (SECRETS[email] || PASS)   // secret saisi à la connexion
const SECRETS = {}
console.log(`Simulation : ${PEOPLE.length} comptes (dont 5 élèves SIM), 1 groupe GTD existant\n`)

/* ───────── Navigateur ───────── */
const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(vp = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.Exo && window.DB, null, { timeout: 150000 }); await page.waitForTimeout(800)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })   // l'écran de chargement du site intercepte les clics tant que les données initiales ne sont pas chargées
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })   // le défilement animé du site fige les clics du navigateur de test (constaté aussi sur la version d'origine)
  return page
}
// Clic « direct » : le bouton de connexion a une animation continue qui rend parfois l'état « stable » de Playwright imprévisible
const location_hash = (h) => h
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
async function loginAdmin(email, vp, mode = 'admin') {
  const page = await open(vp); await page.evaluate((m) => setMode(m), mode)
  await page.fill('#al-user', email); await page.fill('#al-pass', SECRET(email)); await hit(page, '#al-btn')
  await page.waitForFunction(() => document.getElementById('adm-dash').style.display === 'block', null, { timeout: 90000 }); await page.waitForTimeout(600)
  return page
}
async function loginStudent(email, vp) {
  const page = await open(vp); await page.evaluate(() => setMode('eleve'))
  await page.fill('#el-user', email); await page.fill('#el-pass', SECRET(email)); await hit(page, '#el-btn')
  await page.waitForFunction(() => document.getElementById('eleve-app').style.display === 'block' && window.DB && Array.isArray(DB.myExercices) && window.ExoUI && ExoUI.loadedAt > 0, null, { timeout: 150000 }); await page.waitForTimeout(600)
  return page
}
// Sur petit écran le menu latéral est un tiroir (hamburger, voir priv-nav.js) : on l'ouvre d'abord, comme un utilisateur.
const panel = async (page, label) => { const t = page.locator('#adm-dash .pn-toggle'); if (await t.count() && await t.isVisible()) { await t.click(); await page.waitForTimeout(150) } await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(700) }
const main = (page) => page.locator('#adm-main').innerText()
const sgo = async (page, id) => { await page.evaluate((i) => { const nav = [...document.querySelectorAll('#eleve-nav .en-item')]; showPage(i, nav.find((n) => (n.getAttribute('onclick') || '').includes("'" + i + "'"))) }, id); await page.waitForTimeout(500) }
const seen = (page, sel, text, ms = 20000) => until(page, ([s, t]) => [...document.querySelectorAll(s)].some((e) => e.innerText.includes(t)), [sel, text], ms)
const dayOff = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const PDF = { name: 'enonce.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF') }
const PNG = { name: 'schéma.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64') }

/* ═════════════ A. SUPER ADMIN : niveaux / séries / classes réels, professeurs ═════════════ */
console.log('[A] Super Admin — niveaux, séries, classes et professeurs')
const su = await loginAdmin('su@sim.test')
const menuSu = await su.$$eval('.sb-link', (l) => l.map((x) => x.textContent.trim()))
ok(['Élèves', 'Gérer les GTD', 'Professeurs', 'Niveaux, séries, classes'].every((m) => menuSu.some((x) => x.includes(m))), 'menu Super Admin : entrées d’origine conservées + « Professeurs » + « Niveaux, séries, classes »', menuSu.join(' | '))
await su.evaluate(() => setMode('prof')); await su.waitForTimeout(500)
ok(await su.evaluate(() => window.CURRENT_MODE === 'admin' && document.getElementById('adm-dash').style.display === 'block'), 'un compte qui n’est pas professeur ouvrant « Professeur » est reconduit dans SON espace (Administration), sans être déconnecté')
await panel(su, 'Niveaux, séries, classes')
ok(await until(su, () => document.querySelectorAll('#sco-tree .sco-level').length === 3 && /5\s*Classes/.test(document.querySelector('.sco-stats').innerText), null, 20000), 'les niveaux sont calculés à partir des élèves réels (arborescence : 3 niveaux, 5 classes)')
const sc = await su.evaluate(() => document.getElementById('sco-tree').textContent)   // contenu complet de l'arborescence (les bandes sont repliées à l'ouverture)
const scMain = await main(su)
ok(/Terminale[\s\S]*S1[\s\S]*S2/.test(sc) && sc.includes('Première') && sc.includes('Seconde') && !sc.includes('S3'), 'Terminale/Première : séries S1 et S2 ; Seconde sans série ; aucune série inventée')
ok(sc.includes('Terminale S1') && sc.includes('Première S2') && sc.includes('Seconde A'), 'les classes existantes sont listées')
ok(scMain.includes('5 fiche(s)'), '5 fiches élève recevront leur niveau scolaire déduit', scMain.slice(scMain.indexOf('Enregistrer'), scMain.indexOf('Enregistrer') + 160))
await su.click('button:has-text("Enregistrer la configuration")')
ok(await su.waitForFunction(() => document.getElementById('toast').textContent.includes('Configuration enregistrée'), null, { timeout: 30000 }).then(() => true).catch(() => false), 'configuration enregistrée')
const chk = await su.evaluate(async (u) => ({ n: (await db.collection('students').doc(u).get()).data().niveauScolaire, cfg: (await db.collection('config').doc('scolarite').get()).data() }), uid.sTS1)
ok(chk.n === 'Terminale' && chk.cfg.niveaux.map((x) => x.nom).join() === 'Seconde,Première,Terminale' && chk.cfg.classes.length === 5, 'fiche élève complétée (Terminale) et config/scolarite écrite', JSON.stringify(chk.cfg))
await panel(su, 'Élèves')
await until(su, () => document.querySelectorAll('#adm-main tbody tr').length >= 5, null, 40000)
await su.evaluate((u) => cptAct('edit', u), uid.sTS1); await su.waitForSelector('#c-niveauscol', { timeout: 20000 })
ok(await su.locator('#c-niveauscol').inputValue() === 'Terminale' || await su.locator('#c-niveauscol').inputValue() === '', 'fiche élève : champ « Niveau scolaire » présent (mode automatique ou niveau déduit)')
await panel(su, 'Professeurs'); await su.waitForSelector('#c-matieres', { timeout: 30000 }); await until(su, () => CPT.id === 'prof-manage' && CPT.loaded, null, 30000)
await su.fill('#c-prenom', 'Mme SIM'); await su.fill('#c-nom', 'Sow'); await su.fill('#c-email', 'profb@sim.test'); await su.fill('#c-matieres', 'Physique, Chimie'); await su.click('#cpt-go')
ok(await until(su, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000), 'un compte professeur est créé depuis le panneau « Professeurs » (adresse e-mail + mot de passe initial)')
{ const cells = await su.$$eval('.cpt-creds tbody tr:first-child .cpt-id', (e) => e.map((x) => x.innerText)); SECRETS['profb@sim.test'] = cells[1] }
uid.profB = (await admin().auth.getUserByEmail('profb@sim.test')).uid
const direct = await su.evaluate(async (u) => { try { await db.collection('users').doc(u).set({ role: 'prof', nom: 'Piraté' }); return 'OK' } catch (e) { return e.code } }, uid.su)
ok(direct === 'permission-denied' && (await su.evaluate(async (u) => (await db.collection('users').doc(u).get()).data().role, uid.su)) === 'superadmin', 'aucun rôle ne peut être modifié depuis le navigateur (le Super Administrateur reste superadmin)')

/* ═════════════ B. PROFESSEUR : exercice de classe (Scénario 1) ═════════════ */
console.log('\n[B] Professeur — exercice de classe')
const pa = await loginAdmin('profa@sim.test')
const menuP = await pa.$$eval('.sb-link', (l) => l.map((x) => x.textContent.trim()))
ok(menuP.length === 8 && menuP[0].includes('Tableau de bord') && menuP[3].includes('Exercices de classe') && menuP[4].includes('Exercices GTD'), 'espace professeur : tableau de bord, mes classes, emploi du temps, deux entrées claires (classe, GTD) + banque + calendrier + paramètres de sécurité', menuP.join(' | '))
/* Entrée « Professeur » du menu Espace : un seul espace, au niveau d'Administration / Élève / ASCA */
ok(await pa.evaluate(() => window.CURRENT_MODE === 'prof' && document.getElementById('btn-prof').classList.contains('active') && !document.getElementById('btn-admin').classList.contains('active')), 'un professeur qui passe par « Administration » est conduit dans l’espace Professeur (un seul espace)')
ok((await pa.locator('#adm-hd-title').innerText()).includes('Espace Professeur') && location_hash(await pa.evaluate(() => location.hash)) === '#/espace/professeur', 'en-tête « Espace Professeur » et adresse #/espace/professeur')
ok(await pa.evaluate(() => { const items = [...document.querySelectorAll('#ms-drop .ms-item')].map((b) => b.textContent.trim()); return items.join('|') === 'Administration|Élève|Professeur|ASCA' }), 'menu Espace : Administration · Élève · Professeur · ASCA (une seule entrée Professeur)')
await pa.evaluate(() => setMode('admin')); await pa.waitForTimeout(300)
ok(await pa.evaluate(() => window.CURRENT_MODE === 'prof'), 'recliquer sur « Administration » ramène le professeur dans son espace')
ok((await pa.locator('#sb-name').innerText()).includes('M. SIM Ba'), 'le nom du professeur vient de son profil')
ok(!menuP.some((m) => /Élèves|GOSCO|Palmarès|Paramètres du site/.test(m)), 'aucune autre rubrique d’administration pour un professeur')
await panel(pa, 'Exercices de classe'); await pa.click('button:has-text("Nouvel exercice de classe")')
await pa.waitForSelector('#exa-titre')
ok((await pa.locator('.exa-paper').first().innerText()).includes('sur papier'), 'rappel : travail sur papier, aucune remise numérique')
const classesProposees = await pa.$$eval('input[name="exa-classe"]', (c) => c.map((x) => x.value).sort())
ok(JSON.stringify(classesProposees) === JSON.stringify(['Première S1', 'Première S2', 'Seconde A', 'Terminale S1', 'Terminale S2']), 'classes proposées = classes réelles de la configuration', classesProposees.join())
ok(await pa.locator('#exa-fileinput').count() === 1 && await pa.locator('#exa-publishat').count() === 1, 'champs : documents joints, publication programmée')
await pa.click('#exa-save'); ok(await until(pa, () => document.getElementById('exa-err').style.display === 'block', null, 8000), 'un formulaire vide est refusé avec des messages clairs')
await pa.fill('#exa-titre', 'SIM Étude des limites'); await pa.fill('#exa-matiere', 'Mathématiques'); await pa.fill('#exa-chapitre', 'Limites'); await pa.fill('#exa-consignes', 'Exercices 1 à 4 page 52.\nÀ rendre au professeur lundi.')
await pa.fill('#exa-realisation', dayOff(0)); await pa.check('input[name="exa-classe"][value="Terminale S1"]')
await pa.setInputFiles('#exa-fileinput', [PDF, PNG])
ok(await until(pa, () => document.querySelectorAll('#exa-files .exa-file').length === 2, null, 8000), 'deux documents joints sélectionnés (PDF, image)')
await pa.check('input[name="exa-mode"][value="publie"]'); await pa.click('#exa-save')
ok(await seen(pa, '.exa-item', 'SIM Étude des limites', 60000) && (await main(pa)).includes('Publié'), 'exercice de classe publié immédiatement')
ok((await main(pa)).includes('2 document(s)'), 'les 2 documents sont enregistrés')

/* ═════════════ C. ÉLÈVES : qui reçoit quoi ═════════════ */
console.log('\n[C] Élèves — exercice de classe : seuls les élèves de la classe y ont accès')
const ts1 = await loginStudent('sts1@sim.test')
ok((await ts1.$$eval('#eleve-nav .en-item', (n) => n.map((x) => x.textContent.trim()))).join('|').match(/Mon espace.*GTD.*Galerie.*Exercices.*Mon programme/), 'navigation élève : entrées d’origine dans le même ordre, puis Exercices et Mon programme')
await ts1.waitForTimeout(6000); await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'exercices')   // la publication immédiate est visible ~3 s après son heure (marge d'horloge)
ok(await seen(ts1, '.exo-card', 'SIM Étude des limites'), 'Terminale S1 : l’exercice apparaît dans « Exercices »', errors.slice(-3).join(' ; '))
await ts1.click('.exo-card:has-text("SIM Étude des limites") > summary')
const card = await ts1.locator('.exo-card:has-text("SIM Étude des limites")').innerText()
ok(card.includes('M. SIM Ba') && card.includes('Mathématiques') && card.includes('Limites') && card.includes('Exercices 1 à 4 page 52.') && card.includes('Terminale S1') && /Publié le/.test(card) && /À réaliser pour le/.test(card), 'la carte affiche titre, matière, professeur, chapitre, consignes, classe, dates de publication et de réalisation')
ok(card.includes('sur papier') && !/remettre mon|envoyer ma copie|déposer/i.test(await ts1.locator('#page-exercices').innerText()), 'rappel « sur papier » et AUCUN bouton de remise numérique')
ok(await ts1.locator('.exo-doc').count() === 2, 'deux documents joints listés')
await ts1.click('.exo-doc:has-text("enonce.pdf") button:has-text("Aperçu")')
ok(await until(ts1, () => document.querySelector('#exo-modal') && document.querySelector('#exo-modal').style.display === 'flex' && document.querySelector('#exo-modal iframe, #exo-modal img'), null, 15000), 'aperçu du PDF dans la plateforme')
await ts1.click('#exo-modal button:has-text("Fermer")')
await ts1.click('.exo-doc:has-text("schéma.png") button:has-text("Aperçu")')
ok(await until(ts1, () => document.querySelector('#exo-modal img'), null, 15000), 'aperçu de l’image dans la plateforme')
await ts1.click('#exo-modal button:has-text("Fermer")')
const dl = await ts1.evaluate(async () => { const x = DB.myExercices.find((e) => e.titre === 'SIM Étude des limites'); const r = await exoDocUrl(x._id, 0); return r.url })
ok(/^https?:\/\//.test(dl), 'le document se télécharge (adresse résolue sous contrôle des règles Storage)')
for (const [k, label] of [['sts2', 'Terminale S2'], ['sp1', 'Première S1'], ['sp2', 'Première S2'], ['ssec', 'Seconde']]) {
  const o = await loginStudent(k + '@sim.test'); await o.waitForTimeout(3000); await sgo(o, 'exercices')
  ok(await o.locator('.exo-card').count() === 0 && (await o.locator('#exo-page').innerText()).includes('Aucun exercice'), `${label} : ne reçoit pas l’exercice de la classe Terminale S1`)
  await o.context().close()
}

/* ═════════════ D. GTD : programmation, séances, ciblage ═════════════ */
console.log('\n[D] Exercices GTD — Scénarios 2, 3 et 5')
await panel(pa, 'Exercices GTD'); await pa.click('button:has-text("Nouvel exercice GTD")'); await pa.waitForSelector('#exa-niveau')
const niveaux = await pa.$$eval('#exa-niveau option', (o) => o.map((x) => x.value).filter(Boolean))
ok(niveaux.join() === 'Seconde,Première,Terminale', 'niveaux proposés = niveaux réels (Collège absent : aucun élève)', niveaux.join())
await pa.selectOption('#exa-niveau', 'Terminale')
ok(await pa.locator('#exa-serie-wrap').isVisible() && (await pa.$$eval('#exa-serie option', (o) => o.map((x) => x.textContent))).join('|') === 'Toutes les séries|S1|S2', 'Terminale : choix de la série (S1, S2, toutes) — séries réelles uniquement')
await pa.selectOption('#exa-niveau', 'Seconde'); ok(!(await pa.locator('#exa-serie-wrap').isVisible()), 'Seconde : aucun choix de série (non obligatoire)')
await pa.selectOption('#exa-niveau', 'Terminale')
// Scénario 2 : programmée pour une séance dans cinq jours
const target = Math.ceil((Date.now() + 6000) / 60000) * 60000, tl = new Date(target - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)
await pa.fill('#exa-titre', 'SIM Fonctions numériques'); await pa.fill('#exa-matiere', 'Mathématiques'); await pa.fill('#exa-chapitre', 'Fonctions'); await pa.fill('#exa-consignes', 'Étudier la fonction f(x)=x²-3x+2.')
await pa.selectOption('#exa-serie', 'S1'); await pa.fill('#exa-seance', dayOff(5)); await pa.fill('#exa-heure', '10:00'); await pa.fill('#exa-infos', 'Apportez votre calculatrice.')
await pa.check('input[name="exa-mode"][value="programme"]'); await pa.fill('#exa-publishat', tl); await pa.click('#exa-save')
ok(await seen(pa, '.exa-item', 'SIM Fonctions numériques', 60000) && (await main(pa)).includes('Programmé'), 'Scénario 2 : exercice GTD Terminale S1 programmé (séance dans 5 jours, publication distincte)')
ok((await main(pa)).includes('Séance GTD') && (await main(pa)).includes('Publication'), 'séance GTD et publication sont deux informations différentes')
// Scénario 5 : plusieurs séances à des dates différentes
const mk = async (titre, mat, seance, niveau, serie, mode = 'publie') => {
  await panel(pa, 'Exercices GTD'); await pa.click('button:has-text("Nouvel exercice GTD")'); await pa.waitForSelector('#exa-niveau')
  await pa.fill('#exa-titre', titre); await pa.fill('#exa-matiere', mat); await pa.fill('#exa-consignes', 'Consignes de ' + titre); await pa.selectOption('#exa-niveau', niveau)
  if (serie && await pa.locator('#exa-serie-wrap').isVisible()) await pa.selectOption('#exa-serie', serie)
  await pa.fill('#exa-seance', seance); await pa.check(`input[name="exa-mode"][value="${mode}"]`); await pa.click('#exa-save')
  return seen(pa, '.exa-item', titre, 60000)
}
ok(await mk('SIM GTD cette semaine', 'Physique', dayOff(0), 'Terminale', 'S1'), 'exercice GTD publié pour une séance cette semaine')
ok(await mk('SIM GTD semaine prochaine', 'Mathématiques', dayOff(9), 'Terminale', 'S1'), 'exercice GTD publié pour une séance la semaine prochaine')
ok(await mk('SIM GTD ancienne', 'Chimie', dayOff(-9), 'Terminale', 'S1'), 'exercice GTD publié pour une séance passée')
// Scénario 3 : toutes les séries de Première
ok(await mk('SIM GTD Première toutes séries', 'Mathématiques', dayOff(3), 'Première', '*'), 'Scénario 3 : exercice GTD « toutes les séries » de Première')
ok(await mk('SIM GTD Seconde', 'Français', dayOff(3), 'Seconde', ''), 'exercice GTD de Seconde (sans série)')
// Élève TS1 : avant l'heure de publication, l'exercice programmé n'est pas visible
await sgo(ts1, 'gtd'); await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'gtd'); await seen(ts1, '#page-gtd .exo-card', 'SIM GTD cette semaine', 30000); await ts1.waitForTimeout(800)
await seen(ts1, '#page-gtd', 'Anciennes séances GTD', 30000)
const gtdTxt = await ts1.locator('#page-gtd').innerText()
ok(gtdTxt.includes('SIM GTD1') && gtdTxt.includes('Emploi du temps') && gtdTxt.includes('Responsables'), 'le module GTD EXISTANT (groupe, emploi du temps, responsables) fonctionne toujours')
ok(!gtdTxt.includes('SIM Fonctions numériques'), 'avant la date de publication : l’exercice programmé est invisible pour l’élève')
ok(gtdTxt.includes('Séances de la semaine') && gtdTxt.includes('SIM GTD cette semaine') && gtdTxt.includes('Prochaines séances GTD') && gtdTxt.includes('SIM GTD semaine prochaine') && gtdTxt.includes('Anciennes séances GTD'), 'GTD élève : séances de la semaine, prochaines séances, anciennes séances', gtdTxt.replace(/\s+/g, ' ').slice(0, 900))
ok(!gtdTxt.includes('SIM GTD Première toutes séries') && !gtdTxt.includes('SIM GTD Seconde'), 'Terminale S1 ne reçoit ni le GTD de Première ni celui de Seconde')
const wait = target + 8000 - Date.now(); console.log('  … attente de l’heure de publication programmée (' + Math.round(Math.max(0, wait) / 1000) + ' s)')
await new Promise((r) => setTimeout(r, Math.max(0, wait)))
await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'gtd'); await ts1.waitForTimeout(4000)
ok(await seen(ts1, '#page-gtd .exo-card', 'SIM Fonctions numériques', 30000), 'à l’heure dite, l’exercice programmé apparaît dans l’espace GTD, sans aucune intervention')
await ts1.click('.exo-card:has-text("SIM Fonctions numériques") > summary').catch(() => {})
const g1 = await ts1.locator('.exo-card:has-text("SIM Fonctions numériques")').innerText()
ok(g1.includes('Mathématiques') && g1.includes('M. SIM Ba') && g1.includes('Terminale') && g1.includes('Série S1') && g1.includes('Étudier la fonction') && g1.includes('Apportez votre calculatrice') && /Séance GTD/.test(g1) && /Publié le/.test(g1) && g1.includes('10:00'), 'carte GTD : titre, matière, professeur, niveau, série, consignes, infos, date de séance, heure, date de publication')
await ts1.screenshot({ path: OUT + '01-gtd-eleve.png', fullPage: true })
const others = {}
for (const [k, label] of [['sts2', 'Terminale S2'], ['sp1', 'Première S1'], ['sp2', 'Première S2'], ['ssec', 'Seconde']]) {
  const o = await loginStudent(k + '@sim.test'); await sgo(o, 'gtd'); await o.waitForTimeout(800); others[k] = await o.locator('#page-gtd').innerText(); await o.context().close()
}
ok(!others.sts2.includes('SIM Fonctions') && !others.sts2.includes('SIM GTD cette') && !others.sp1.includes('SIM Fonctions') && !others.sp2.includes('SIM Fonctions') && !others.ssec.includes('SIM Fonctions'), 'les autres séries et niveaux ne reçoivent aucun GTD de Terminale S1')
ok(others.sp1.includes('SIM GTD Première toutes séries') && others.sp2.includes('SIM GTD Première toutes séries') && !others.sts2.includes('Première toutes') && !others.ssec.includes('Première toutes'), 'Scénario 3 : tous les élèves de Première (S1 et S2) reçoivent le GTD « toutes séries », eux seuls')
ok(others.ssec.includes('SIM GTD Seconde') && !others.sp1.includes('SIM GTD Seconde'), 'le GTD de Seconde atteint la Seconde seulement')

/* ═════════════ E. MODIFICATION et NOTIFICATIONS (Scénario 4) ═════════════ */
console.log('\n[E] Modification et notifications — Scénario 4')
await ts1.click('#page-gtd button:has-text("Tout marquer comme lu")').catch(() => {}); await ts1.waitForTimeout(1500)
ok((await ts1.locator('#en-badge-gtd').isVisible()) === false, 'après « Tout marquer comme lu » : plus aucune pastille de nouveauté')
await panel(pa, 'Exercices GTD'); await pa.click('.exa-item:has-text("SIM Fonctions numériques") button:has-text("Modifier")'); await pa.waitForSelector('#exa-seance')
ok((await main(pa)).includes('informés de la modification'), 'le professeur est averti que les élèves seront informés')
await pa.fill('#exa-seance', dayOff(6)); await pa.fill('#exa-heure', '14:00'); await pa.click('#exa-save')
ok(await seen(pa, '.exa-item', 'version 2', 60000), 'modification enregistrée (version 2)')
await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'gtd')
ok(await seen(ts1, '#page-gtd .exo-feed-i.new', 'Exercice modifié'), 'les élèves concernés reçoivent une notification de mise à jour')
const nt = await ts1.locator('#page-gtd .exo-feed-i.new').first().innerText()
ok(nt.includes('Mathématiques') && nt.includes('SIM Fonctions numériques') && nt.includes('séance du') && nt.includes('M. SIM Ba'), 'la notification précise matière, titre, date de séance et professeur', nt)
ok((await ts1.locator('#en-badge-gtd').innerText()) === '1', 'pastille « 1 » sur l’entrée GTD du menu')
const newDate = await ts1.evaluate((d) => Exo.fmtDay(d), dayOff(6))
ok(nt.includes(newDate), 'la nouvelle date de séance (' + newDate + ') est affichée')
await sgo(ts1, 'eleve-accueil'); await ts1.click('#eleve-nav .en-item:has-text("Mon programme")'); await ts1.waitForTimeout(600)
await ts1.evaluate(() => { const n = DB.myExercices.find((e) => e.titre === 'SIM Fonctions numériques'); openExercice(n._id) })
ok(await until(ts1, () => document.querySelector('#page-gtd').classList.contains('active') && document.querySelector('.exo-card[open] .exo-tit') && [...document.querySelectorAll('.exo-card[open]')].some((c) => c.innerText.includes('SIM Fonctions numériques')), null, 15000), 'un clic sur la notification ouvre directement l’exercice dans l’espace GTD existant')
ok((await ts1.locator('.exo-card:has-text("SIM Fonctions numériques")').innerText()).includes('14:00'), 'l’exercice ouvert affiche l’heure modifiée (14:00)')

/* ═════════════ F. PROGRAMME, FAVORIS, FILTRES, IMPRESSION ═════════════ */
console.log('\n[F] Mon programme de travail, favoris, filtres, impression')
await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme')
ok(await seen(ts1, '#exo-programme', 'Exercices de classe'), 'page « Mon programme de travail »'); await seen(ts1, '#exo-programme', 'SIM GTD cette semaine', 30000); await ts1.waitForTimeout(500)
const pg = await ts1.locator('#exo-programme').innerText()
ok(/SEMAINE DU \d+(ER)? [A-ZÉÛ]+ AU \d+ [A-ZÉÛ]+/.test(pg.split('\n')[0]), 'titre : « MON PROGRAMME DE TRAVAIL — SEMAINE DU … AU … »', pg.split('\n')[0])
ok(pg.includes('SIM Étude des limites') && pg.includes('SIM GTD cette semaine') && !pg.includes('SIM GTD semaine prochaine') && !pg.includes('SIM GTD ancienne'), 'regroupe les exercices de classe ET les GTD de la semaine, sans saisie supplémentaire')
ok(await ts1.locator('#exo-programme .exo-prog-i.gtd').count() >= 1 && await ts1.locator('#exo-programme .exo-prog-i:not(.gtd)').count() >= 1, 'les deux catégories sont visuellement distinctes')
await ts1.click('.exo-prog-i:has-text("SIM Étude des limites")')
ok(await until(ts1, () => document.querySelector('#page-exercices').classList.contains('active') && [...document.querySelectorAll('.exo-card[open]')].some((c) => c.innerText.includes('SIM Étude des limites')), null, 15000), 'un élément du programme ouvre directement l’exercice concerné')
await ts1.click('.exo-card:has-text("SIM Étude des limites") button:has-text("favoris")')
ok(await until(ts1, () => document.querySelector('.exo-card .exo-favi'), null, 10000), 'favori ajouté')
await ts1.reload({ waitUntil: 'domcontentloaded' }); await ts1.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 }); await ts1.waitForFunction(() => window.Exo && window.DB, null, { timeout: 90000 }); await ts1.evaluate(() => setMode('eleve')); await ts1.waitForFunction(() => window.Exo && document.getElementById('eleve-app').style.display === 'block' && Array.isArray(DB.myExoFavoris) && DB.myExoFavoris.length === 1, null, { timeout: 90000 }).catch(() => {})
ok(await ts1.evaluate(() => DB.myExoFavoris.length === 1), 'le favori est conservé (persistant, propre à l’élève)')
await sgo(ts1, 'exercices'); await ts1.fill('#exf-q', 'LIMITES')
ok(await until(ts1, () => document.querySelectorAll('#exo-page .exo-card').length === 1, null, 8000), 'recherche libre insensible à la casse')
await ts1.fill('#exf-q', ''); await ts1.selectOption('#exf-mat', 'Mathématiques'); ok(await ts1.locator('#exo-page .exo-card').count() === 1, 'filtre par matière'); await ts1.selectOption('#exf-prof', 'M. SIM Ba'); ok(await ts1.locator('#exo-page .exo-card').count() === 1, 'filtre par professeur')
await ts1.fill('#exf-chap', 'zzz'); ok(await until(ts1, () => document.querySelectorAll('#exo-page .exo-card').length === 0, null, 8000), 'filtre par chapitre')
await ts1.click('button:has-text("Réinitialiser")'); await ts1.check('#exf-fav'); ok(await ts1.locator('#exo-page .exo-card').count() === 1, 'filtre « favoris »')
await ts1.evaluate(() => { window.__print = null; window.print = () => { const c = document.querySelector('.exo-print-target'); window.__print = { body: document.body.classList.contains('exo-printing'), open: !!(c && c.open), title: c && c.innerText.includes('SIM Étude') }; } })
await ts1.click('.exo-card:has-text("SIM Étude des limites") > summary'); await ts1.click('.exo-card:has-text("SIM Étude des limites") button:has-text("Imprimer")')
const pr = await ts1.evaluate(() => window.__print)
ok(pr && pr.body && pr.open && pr.title, 'impression : seul l’exercice choisi est ciblé (mise en page d’impression)')

/* ═════════════ G. PROFESSEUR : brouillon, duplication, archivage, banque, calendrier ═════════════ */
console.log('\n[G] Professeur — brouillon, duplication, archivage, banque, calendrier')
await panel(pa, 'Exercices de classe'); await pa.click('button:has-text("Nouvel exercice de classe")'); await pa.waitForSelector('#exa-titre')
await pa.fill('#exa-titre', 'SIM Brouillon à finir'); await pa.check('input[name="exa-mode"][value="brouillon"]'); await pa.click('#exa-save')
ok(await seen(pa, '.exa-item', 'SIM Brouillon à finir', 30000) && (await pa.locator('.exa-item:has-text("SIM Brouillon à finir") .exa-st.brouillon').count()) === 1, 'enregistrement d’un brouillon incomplet')
await sgo(ts1, 'exercices'); await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'exercices'); await ts1.waitForTimeout(1200)
ok(!(await ts1.locator('#page-exercices').innerText()).includes('SIM Brouillon'), 'un brouillon n’est jamais visible des élèves')
ok(await pa.locator('.exa-item:has-text("SIM Brouillon à finir") button:has-text("Supprimer")').count() === 1 && await pa.locator('.exa-item:has-text("SIM Étude des limites") button:has-text("Supprimer")').count() === 0, 'suppression proposée pour un brouillon, pas pour un exercice publié (archivage à la place)')
await pa.click('.exa-item:has-text("SIM Brouillon à finir") button:has-text("Supprimer")')
ok(await until(pa, () => ![...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('SIM Brouillon à finir')), null, 20000), 'suppression du brouillon')
await pa.click('.exa-item:has-text("SIM Étude des limites") button:has-text("Dupliquer")'); await pa.waitForSelector('#exa-titre')
ok(await pa.inputValue('#exa-titre') === 'SIM Étude des limites' && (await pa.locator('#exa-files .exa-file').count()) === 2, 'duplication : contenu et documents repris dans un nouveau formulaire')
await pa.uncheck('input[name="exa-classe"][value="Terminale S1"]').catch(() => {}); await pa.check('input[name="exa-classe"][value="Première S1"]'); await pa.check('input[name="exa-mode"][value="publie"]'); await pa.click('#exa-save')
ok(await until(pa, () => document.querySelectorAll('.exa-item').length >= 2 && [...document.querySelectorAll('.exa-item')].filter((e) => e.innerText.includes('SIM Étude des limites')).length === 2, null, 60000), 'republié pour une autre classe (Première S1) : l’original est conservé')
const p1 = await loginStudent('sp1@sim.test'); await sgo(p1, 'exercices')
ok(await seen(p1, '.exo-card', 'SIM Étude des limites'), 'les élèves de Première S1 reçoivent la copie')
await p1.click('.exo-card:has-text("SIM Étude des limites") > summary'); ok(await p1.locator('.exo-doc').count() === 2, 'les documents joints ont été copiés avec l’exercice dupliqué')
await panel(pa, 'Exercices de classe'); await pa.click('.exa-item:has-text("Terminale S1") button:has-text("Archiver")')
ok(await until(pa, () => [...document.querySelectorAll('.exa-item')].some((e) => e.innerText.includes('Terminale S1') && e.innerText.includes('Archivé')), null, 20000), 'archivage d’un exercice publié')
const arch = await pa.evaluate(async (u) => { const s = await db.collection('exercices').where('profUid', '==', u).get(); const a = s.docs.map((d) => d.data()).find((d) => d.status === 'archive'); return { titre: a.titre, docs: a.documents.length, consignes: a.consignes } }, uid.profA)
ok(arch.docs === 2 && arch.consignes.includes('Exercices 1 à 4'), 'l’archivage ne supprime rien : consignes et documents conservés')
await ts1.evaluate(() => { ExoUI.loadedAt = 0 }); await sgo(ts1, 'programme'); await sgo(ts1, 'exercices'); await ts1.waitForTimeout(1200)
ok(await ts1.locator('details.exo-old:has-text("Archives") .exo-card:has-text("SIM Étude des limites")').count() === 1, 'côté élève : l’exercice archivé est retrouvé dans les « Archives »')
await panel(pa, 'Ma banque')
ok(await seen(pa, '#adm-main', 'Mathématiques') && (await main(pa)).includes('Limites') && (await main(pa)).includes('Réutiliser'), 'banque personnelle : exercices rangés par matière et chapitre, avec réutilisation')
await panel(pa, 'Calendrier et historique')
ok(await seen(pa, '#adm-main', 'SIM Fonctions numériques'), 'calendrier GTD du professeur')
const cal = await main(pa)
ok(cal.includes('Séances de la semaine') && cal.includes('Prochaines séances') && cal.includes('Séances passées'), 'séances de la semaine, prochaines séances, séances passées')
await pa.click('button:has-text("Historique des publications")')
ok(await seen(pa, '#adm-main .p-tbl', 'SIM GTD ancienne', 20000), 'historique des publications')
await pa.screenshot({ path: OUT + '02-prof-calendrier.png', fullPage: true })

/* ═════════════ H. SÉCURITÉ : tentatives directes ═════════════ */
console.log('\n[H] Sécurité — tentatives de contournement')
const atx = (page, js) => page.evaluate(async (code) => { try { await (new Function('db', 'firebase', 'storage', 'return (async()=>{' + code + '})()'))(db, firebase, storage); return 'AUTORISÉ' } catch (e) { return e.code || e.message } }, js)
const ts2 = await loginStudent('sts2@sim.test')
const exoId = await pa.evaluate(async (u) => (await db.collection('exercices').where('profUid', '==', u).get()).docs.find((d) => d.data().titre === 'SIM GTD cette semaine').id, uid.profA)
ok(await atx(ts2, `await db.collection('exercices').doc('${exoId}').get()`) === 'permission-denied', 'un élève d’une autre série ne peut pas lire l’exercice GTD (lecture directe)')
ok(await atx(ts2, `await db.collection('exercices').where('cibleKeys','array-contains','gtd:Terminale|S1').where('publishAt','<=',firebase.firestore.Timestamp.fromMillis(Date.now()-60000)).get()`) === 'permission-denied', 'ni par requête sur la clé de Terminale S1')
ok(await atx(ts2, `await db.collection('exercices').get()`) === 'permission-denied', 'ni lister toute la collection')
ok(await atx(ts2, `await db.collection('exercices').add({type:'gtd',titre:'x',status:'brouillon',profUid:firebase.auth().currentUser.uid,profNom:'x',cibleKeys:[],revision:1,documents:[]})`) === 'permission-denied', 'un élève ne peut pas créer d’exercice')
ok(await atx(ts2, `await db.collection('remises').add({fichier:'copie.pdf'})`) === 'permission-denied' && await atx(ts2, `await db.collection('exercices').doc('${exoId}').collection('remises').add({fichier:'copie.pdf'})`) === 'permission-denied', 'AUCUNE remise numérique possible, même en contournant l’interface')
ok(await atx(ts2, `await storage.ref('exercices/${uid.profA}/${exoId}/copie.pdf').put(new Blob(['x'],{type:'application/pdf'}),{contentType:'application/pdf'})`) === 'storage/unauthorized', 'un élève ne peut rien téléverser dans exercices/ (pas de dépôt de copies)')
const docPath = await pa.evaluate(async (u) => { const d = (await db.collection('exercices').where('profUid', '==', u).get()).docs.map((x) => x.data()).find((x) => x.documents.length); return d.documents[0].path }, uid.profA)
ok(await atx(ts2, `await storage.ref('${docPath}').getDownloadURL()`) === 'storage/unauthorized', 'les documents d’une classe qui ne le concerne pas sont protégés (Storage)')
const pb = await loginAdmin('profb@sim.test', undefined, 'prof')
ok(await atx(pb, `await db.collection('exercices').doc('${exoId}').get()`) === 'permission-denied', 'un autre professeur ne peut pas lire les exercices de M. Ba')
ok(await atx(pb, `await db.collection('exercices').doc('${exoId}').update({titre:'Piraté',revision:99,updatedAt:firebase.firestore.FieldValue.serverTimestamp()})`) === 'permission-denied', 'ni les modifier')
ok(await atx(pb, `await db.collection('exercices').doc('${exoId}').delete()`) === 'permission-denied', 'ni les supprimer')
await panel(pb, 'Exercices de classe'); await pb.waitForTimeout(800); ok(await pb.locator('.exa-item').count() === 0, 'le professeur B voit sa propre liste (vide) et pas celle de M. Ba')
ok(await atx(pb, `await db.collection('students').get()`) === 'permission-denied', 'un professeur ne lit pas les profils des élèves')
ok(await atx(pa, `await db.collection('exercices').doc('${exoId}').delete()`) === 'permission-denied', 'même l’auteur ne supprime pas un exercice publié (il l’archive)')

/* ═════════════ I. Existant et mobile ═════════════ */
console.log('\n[I] Fonctionnalités existantes et affichage mobile')
await ts1.evaluate(() => { showPage('eleve-accueil', document.querySelector('#eleve-nav .en-item')) }); await ts1.waitForTimeout(500)
ok((await ts1.locator('#el-p-classe').innerText()) === 'Terminale S1' && (await ts1.locator('#el-p-serie').innerText()) === 'S1', 'accueil élève : profil (classe, série) inchangé')
ok(await ts1.locator('#eleve-nav .en-item').count() === 6, 'menu élève : 6 entrées (3 d’origine + 2 exercices + paramètres de sécurité ; l’ancienne entrée GOSCO est retirée)')
await su.evaluate(() => openPanel('eleves-manage', document.querySelector('.sb-link:nth-child(4)'))); await su.waitForTimeout(1000)
await until(su, () => document.querySelectorAll('#adm-main tbody tr').length >= 5, null, 40000)
await su.evaluate(() => cptToggleList())   // la liste des comptes est masquée à l'ouverture : on l'affiche
ok((await su.locator('#adm-main').innerText()).includes('SIM Diop') && await su.locator('#c-niveau').count() === 1, 'panneau « Élèves » : liste et formulaire fonctionnels (comptes gérés par le Super Administrateur)')
await su.evaluate((u) => cptAct('edit', u), uid.sTS2); await su.waitForSelector('#c-classe', { timeout: 20000 }); await su.fill('#c-classe', 'Terminale S2'); await su.click('#cpt-go')
await su.waitForTimeout(2500)
ok((await su.evaluate(async (u) => (await db.collection('students').doc(u).get()).data().niveauScolaire, uid.sTS2)) === 'Terminale', 'modifier un élève conserve/calcule son niveau scolaire')
const mob = await loginStudent('sts1@sim.test', { width: 390, height: 800 })
for (const p of ['gtd', 'exercices', 'programme']) { await sgo(mob, p); await mob.waitForTimeout(500); ok(await mob.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), p + ' : aucun défilement horizontal sur mobile') }
await sgo(mob, 'exercices'); await mob.screenshot({ path: OUT + '03-mobile-exercices.png', fullPage: true })
const mobP = await loginAdmin('profa@sim.test', { width: 390, height: 800 }, 'prof')
for (const l of ['Exercices de classe', 'Exercices GTD', 'Calendrier et historique']) { await panel(mobP, l); ok(await mobP.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'espace professeur « ' + l + ' » : aucun défilement horizontal sur mobile') }

const real = errors.filter((e) => !/permission|insufficient|Missing or insufficient|Failed to load resource|Error loading (config|collection)|storage\/unauthorized|Erreur chargement|Firebase Storage|Document indisponible/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 4).join(' ; '))
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
await browser.close(); await env.cleanup()
process.exit(fail ? 1 : 0)
