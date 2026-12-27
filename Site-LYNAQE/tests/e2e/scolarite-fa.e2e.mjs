// « Niveaux, séries et classes » (présentation hiérarchique) + règle des classes FA pour les matières LLA et CAI.
// Parcours réels dans le navigateur ; données de simulation uniquement. Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, createStudent, createProfessor, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, auth } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Simulation ───────── */
const SU = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SU.email, 'LYNAQE-PIN-' + SU.pin, 'superadmin', { nom: 'Super SIM Admin' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
let n = 0
const stu = (classe, serie, niveauScolaire, niveau, extra = {}) => { n++; return createStudent('e' + n + '@sim.test', Object.assign({ prenom: 'Prenom' + n, nom: 'NomSIM' + String(n).padStart(2, '0'), classe, serie, matricule: 'M-' + n, niveau, niveauScolaire }, extra)) }
for (const sx of ['M', 'F', 'M', 'F']) await stu('Terminale S2', 'S2', 'Terminale', 'Lycée', { sexe: sx })
await stu('Terminale S1', 'S1', 'Terminale', 'Lycée'); await stu('Terminale S1', 'S1', 'Terminale', 'Lycée')
await stu('Terminale FA', 'S1', 'Terminale', 'Lycée'); await stu('Terminale FA', 'S2', 'Terminale', 'Lycée'); await stu('Terminale FA', 'S2', 'Terminale', 'Lycée')
await stu('Seconde A', '', 'Seconde', 'Lycée'); await stu('Seconde A', '', 'Seconde', 'Lycée', { actif: false })
await stu('Seconde FA', '', 'Seconde', 'Lycée'); await stu('Seconde FA', '', 'Seconde', 'Lycée')
await stu('6e B', '', 'Collège', 'Collège'); await stu('6e B', '', 'Collège', 'Collège')
await db.collection('config').doc('scolarite').set({ niveaux: [{ nom: 'Collège', series: [] }, { nom: 'Seconde', series: [] }, { nom: 'Terminale', series: ['S1', 'S2'] }], classes: ['6e B', 'Seconde A', 'Seconde FA', 'Terminale FA', 'Terminale S1', 'Terminale S2'], source: 'simulation' })
const prof = (email, nom, matieres, classes) => createProfessor(email, { prenom: 'Prof', nom, matieres, classes })
const U = {
  maths: await prof('maths@sim.test', 'Maths', ['Mathématiques'], ['Terminale S2', 'Terminale FA']),
  lla: await prof('lla@sim.test', 'LLA', ['LLA'], ['Terminale FA']),
  llaOld: await prof('llaold@sim.test', 'LLAancien', ['LLA'], ['Terminale S2', 'Terminale FA']),     // compte antérieur à la règle : classes ordinaires encore enregistrées
  cai: await prof('cai@sim.test', 'CAI', ['CAI'], ['Seconde FA']),
  mix: await prof('mix@sim.test', 'Mixte', ['LLA', 'Anglais'], ['Terminale S2', 'Terminale FA']),
}
const snap = async () => { const s = await db.collection('students').get(); return JSON.stringify(s.docs.map((d) => [d.id, d.data().classe, d.data().actif, d.data().serie]).sort()) + '|' + s.size }
const before = await snap(), usersBefore = JSON.stringify((await db.collection('users').get()).docs.map((d) => [d.id, d.data().role, d.data().classes || null]).sort())

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(vp = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.Accounts && window.DB && window.Exo, null, { timeout: 150000 }); await page.waitForTimeout(600)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important }' })
  return page
}
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
// Connexion avec UNE nouvelle tentative si l'application tarde (machine de test lente) ; le retard est écrit dans la sortie, jamais masqué.
const login = async (page, email, secret) => {
  for (let i = 0; i < 2; i++) {
    await page.evaluate(() => setMode('admin')); await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn')
    if (await until(page, () => document.getElementById('adm-dash').style.display === 'block', null, i ? 90000 : 45000)) return
    console.log('  … connexion lente pour ' + email + ' (' + (await page.evaluate(() => (document.getElementById('al-err') || {}).innerText || 'sans message')) + ') : nouvelle tentative')
  }
}
const panel = async (page, label) => { await page.evaluate((l) => { [...document.querySelectorAll('.sb-link')].find((e) => e.textContent.includes(l)).click() }, label); await page.waitForTimeout(800) }
const vis = (page, sel) => page.locator(sel).first().evaluate((el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).opacity !== '0').catch(() => false)
const txt = (page, sel) => page.locator(sel).first().innerText().catch(() => '')
const lvl = (name) => `.sco-level[data-niv="${name}"]`
const click = async (page, sel) => { await hit(page, sel); await page.waitForTimeout(450) }

/* ═════════════ A. Administrateur : niveaux, séries, classes ═════════════ */
console.log('[A] Super Admin — niveaux, séries et classes')
const su = await open(); await login(su, SU.email, SU.pin); ok(await dashReady(su), 'connexion du Super Admin', await su.evaluate(() => (document.getElementById('al-err') || {}).innerText + ' / ' + document.getElementById('adm-dash').style.display + ' / ' + (window.UAuth && UAuth.session ? UAuth.session.role : 'nosession')))
await panel(su, 'Niveaux, séries, classes'); ok(await until(su, () => !!document.querySelector('#sco-tree .sco-level'), null, 40000), 'l’arborescence s’affiche (calculée depuis les élèves réels)')
const names = await su.$$eval('.sco-level > .sco-band-l .sco-name', (e) => e.map((x) => x.innerText))
ok(names.join() === 'Collège,Seconde,Terminale', 'un niveau par bande, dans l’ordre pédagogique', names.join())
const tPills = (await txt(su, lvl('Terminale') + ' > .sco-band-l .sco-meta')).replace(/\s+/g, ' ')
ok(/2 séries/.test(tPills) && /3 classes/.test(tPills) && /dont 1 FA/.test(tPills) && /9 élèves/.test(tPills), 'Terminale : nombre de séries, de classes, classes FA et élèves', tPills)
ok(/Sans série/.test(await txt(su, lvl('Seconde') + ' > .sco-band-l .sco-meta')) && /2 classes/.test(await txt(su, lvl('Seconde') + ' > .sco-band-l .sco-meta')), 'Seconde : classes comptées (ordinaire + FA)')
ok(!(await vis(su, lvl('Terminale') + ' .sco-serie')), 'niveaux repliés à l’ouverture')
ok(await su.locator(lvl('Terminale') + ' > .sco-band-l').getAttribute('aria-expanded') === 'false', 'indicateur dépliable (aria-expanded=false)')
await click(su, lvl('Terminale') + ' > .sco-band-l')
ok(await su.locator(lvl('Terminale')).evaluate((e) => e.classList.contains('open')) && await vis(su, lvl('Terminale') + ' .sco-band-s'), 'clic sur le niveau : ses séries apparaissent')
ok(await su.locator(lvl('Terminale') + ' > .sco-band-l').getAttribute('aria-expanded') === 'true', 'indicateur : niveau déplié')
const series = await su.$$eval(lvl('Terminale') + ' .sco-band-s .sco-name', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').trim()))
ok(series.join('|') === 'Série S1|Série S2|Classes FA FA', 'séries du niveau + regroupement FA distinct', series.join('|'))
ok(!(await vis(su, lvl('Terminale') + ' .sco-class')), 'les classes ne s’affichent qu’au clic sur une série')
await click(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] > .sco-band-s')
ok(await vis(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class'), 'clic sur la série : ses classes apparaissent')
const s2cards = await su.$$eval(lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').trim()))
ok(s2cards.length === 1 && /Terminale S2/.test(s2cards[0]) && /4 élèves/.test(s2cards[0]), 'carte « Terminale S2 » : effectif réel 4 (sans les élèves FA)', JSON.stringify(s2cards))
await click(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class')
ok(await vis(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-card'), 'clic sur la classe : panneau de détails')
const d1 = (await txt(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-card')).replace(/\s+/g, ' ')
const dbS2 = (await db.collection('students').where('classe', '==', 'Terminale S2').get()).docs.map((x) => x.data()).filter((x) => x.actif !== false)
ok(/Terminale S2/.test(d1) && /4\s*Effectif total/.test(d1) && dbS2.length === 4, 'détail : nom + effectif total = élèves enregistrés dans Firebase (4)', d1.slice(0, 200))
ok(/2\s*Garçons/.test(d1) && /2\s*Filles/.test(d1) && dbS2.filter((x) => x.sexe === 'M').length === 2 && dbS2.filter((x) => x.sexe === 'F').length === 2, 'garçons / filles corrects quand la donnée existe (2 + 2)', d1.slice(0, 260))
ok(/Niveau\s*Terminale/.test(d1) && /Série\s*S2/.test(d1) && /Classe ordinaire/.test(d1), 'détail : niveau, série et type de classe')
ok(await su.locator(lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-tbl tbody tr').count() === 4, 'liste des 4 élèves inscrits (nom, matricule, série, e-mail)')
ok(/Professeurs affectés/.test(d1) && /Prof Maths/.test(d1) && /Prof LLAancien/.test(d1), 'professeurs affectés (comptes réels)', d1.slice(-300))
ok(await su.locator(lvl('Terminale') + ' .sco-class.on').count() === 1, 'carte de classe active mise en évidence')
// FA
await click(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] > .sco-band-s')
ok(!(await vis(su, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class')), 'second clic sur la série : classes repliées')
await click(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] > .sco-band-s')
const faCard = (await txt(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] .sco-class')).replace(/\s+/g, ' ')
ok(/Terminale FA/.test(faCard) && /FA/.test(faCard) && /3 élèves/.test(faCard), 'classe FA présentée à part, avec SON effectif (3)', faCard)
ok(/communs aux autres classes du niveau/.test(await txt(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] .sco-note')) && /LLA et CAI/.test(await txt(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] .sco-note')), 'explication de la règle FA affichée')
await click(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] .sco-class')
const dFa = (await txt(su, lvl('Terminale') + ' .sco-serie[data-serie="__fa__"] .sco-card')).replace(/\s+/g, ' ')
ok(/3\s*Effectif total/.test(dFa) && /regroupement pédagogique/.test(dFa) && /Classes ordinaires du niveau/.test(dFa) && /Terminale S1/.test(dFa) && /Terminale S2/.test(dFa), 'détail FA : effectif propre, lien avec les classes ordinaires du niveau', dFa.slice(0, 300))
ok(/non renseigné/.test(dFa), 'garçons / filles : « non renseigné » quand la donnée n’existe pas (pas de valeur inventée)')
ok(/Prof LLA\b/.test(dFa) && /Prof Maths/.test(dFa), 'professeurs affectés au regroupement FA')
// classe sans sexe + désactivé ; accordéon (un seul niveau ouvert)
await click(su, lvl('Seconde') + ' > .sco-band-l')
ok(!(await su.locator(lvl('Terminale')).evaluate((e) => e.classList.contains('open'))) && await su.locator(lvl('Seconde')).evaluate((e) => e.classList.contains('open')), 'ouvrir un niveau referme l’autre (navigation claire)')
await click(su, lvl('Seconde') + ' .sco-serie[data-serie=""] > .sco-band-s'); await click(su, lvl('Seconde') + ' .sco-serie[data-serie=""] .sco-class')
const dSec = (await txt(su, lvl('Seconde') + ' .sco-serie[data-serie=""] .sco-card')).replace(/\s+/g, ' ')
ok(/1\s*Effectif total/.test(dSec) && /1\s*Désactivé/.test(dSec), 'élève désactivé exclu de l’effectif (1) et signalé', dSec.slice(0, 220))
await click(su, lvl('Seconde') + ' .sco-card .btn-s')
ok(!(await vis(su, lvl('Seconde') + ' .sco-card')), 'bouton Fermer : le détail se referme')
ok((await snap()) === before, 'aucun élève dupliqué, déplacé ou modifié par la consultation')
// enregistrement de la configuration (fonction existante conservée)
await su.evaluate(() => { window.confirmDel = () => true })
await click(su, 'button:has-text("Enregistrer la configuration")'); await su.waitForTimeout(2500)
const cfg = (await db.collection('config').doc('scolarite').get()).data()
ok(cfg.classes.includes('Terminale FA') && cfg.classes.length === 6, 'enregistrement de la configuration toujours opérationnel (6 classes, FA incluse)', JSON.stringify(cfg.classes))
ok(JSON.parse((await snap()).split('|')[0]).every((r) => r[1]) && (await snap()).split('|')[1] === before.split('|')[1], 'élèves toujours au même nombre, mêmes classes après l’enregistrement')

/* ═════════════ B. Règle FA — espace professeur ═════════════ */
console.log('\n[B] Règle FA — professeur d’une autre matière')
const classesOf = (page) => page.$$eval('.pd-classes .pd-card h3', (e) => e.map((x) => x.innerText.replace(/\s+/g, ' ').replace(' FA', '').trim()))
const pm = await open(); await login(pm, 'maths@sim.test', PW); ok(await dashReady(pm), 'connexion du professeur de mathématiques')
await panel(pm, 'Mes classes'); await pm.waitForSelector('.pd-classes .pd-card', { timeout: 30000 })
ok((await classesOf(pm)).sort().join() === 'Terminale FA,Terminale S2', 'professeur de Mathématiques : classes ordinaires ET FA conservées', (await classesOf(pm)).join())
await panel(pm, 'Exercices de classe'); await pm.click('button:has-text("Nouvel exercice de classe")'); await pm.waitForSelector('#exa-titre', { timeout: 30000 })
const boxes = (page) => page.$$eval('input[name="exa-classe"]', (e) => e.map((x) => x.value).sort().join())
ok(await boxes(pm) === 'Terminale FA,Terminale S2', 'formulaire : toutes ses classes proposées')
await pm.fill('#exa-matiere', 'LLA'); ok(await boxes(pm) === 'Terminale FA', 'si la matière saisie est LLA : seule la classe FA reste proposée', await boxes(pm))
await pm.fill('#exa-matiere', 'Mathématiques'); ok(await boxes(pm) === 'Terminale FA,Terminale S2', 'matière redevenue Mathématiques : toutes les classes reviennent')
await pm.fill('#exa-titre', 'SIM Maths S2'); await pm.fill('#exa-consignes', 'Exercices 1 à 3.'); await pm.check('input[name="exa-classe"][value="Terminale S2"]'); await hit(pm, '#exa-save')
ok(await until(pm, () => !document.getElementById('exa-titre'), null, 30000), 'exercice de Mathématiques publié pour une classe ordinaire')
ok((await db.collection('exercices').where('profUid', '==', U.maths).get()).docs.some((d) => d.data().titre === 'SIM Maths S2' && d.data().cibleKeys.includes('classe:Terminale S2')), 'enregistré dans Firestore (classe ordinaire)')
await pm.context().close()

console.log('\n[C] Règle FA — professeurs de LLA et de CAI')
const pl = await open(); await login(pl, 'lla@sim.test', PW); ok(await dashReady(pl), 'connexion du professeur de LLA')
await panel(pl, 'Mes classes'); await pl.waitForSelector('.pd-classes .pd-card', { timeout: 30000 })
ok((await classesOf(pl)).join() === 'Terminale FA', 'professeur de LLA : uniquement la classe FA qui lui est affectée', (await classesOf(pl)).join())
await panel(pl, 'Exercices de classe'); await pl.click('button:has-text("Nouvel exercice de classe")'); await pl.waitForSelector('#exa-titre', { timeout: 30000 })
ok(await boxes(pl) === 'Terminale FA', 'formulaire d’exercice : aucune classe ordinaire proposée', await boxes(pl))
await pl.fill('#exa-matiere', 'LLA'); await pl.fill('#exa-titre', 'SIM LLA FA'); await pl.fill('#exa-consignes', 'Lecture.'); await pl.check('input[name="exa-classe"][value="Terminale FA"]'); await hit(pl, '#exa-save')
ok(await until(pl, () => !document.getElementById('exa-titre'), null, 30000) && (await db.collection('exercices').where('profUid', '==', U.lla).get()).docs.some((d) => d.data().cibleKeys.includes('classe:Terminale FA')), 'exercice de LLA publié pour la classe FA')
// règles Firestore : un professeur dont les affectations sont conformes ne peut pas viser une classe ordinaire
const wr = await pl.evaluate(async (uid) => {
  const base = (k) => ({ type: 'classe', titre: 'SIM direct', consignes: 'x', matiere: 'LLA', classes: [k], cibleKeys: ['classe:' + k], status: 'brouillon', profUid: uid, profNom: 'Prof LLA', documents: [], revision: 1, createdAt: firebase.firestore.FieldValue.serverTimestamp(), updatedAt: firebase.firestore.FieldValue.serverTimestamp() })
  const t = async (k) => { try { await db.collection('exercices').add(base(k)); return 'OK' } catch (e) { return e.code } }
  return { fa: await t('Terminale FA'), ordinaire: await t('Terminale S2') }
}, U.lla)
ok(wr.fa === 'OK' && wr.ordinaire === 'permission-denied', 'règles Firestore : classe FA acceptée, classe ordinaire REFUSÉE par le serveur (affectations conformes)', JSON.stringify(wr))
ok(await pl.evaluate(() => Exo.validate({ type: 'classe', mode: 'publie', titre: 'a', consignes: 'b', matiere: 'LLA', classes: ['Terminale S2'] }, {}).length > 0), 'validation côté interface : LLA + classe ordinaire refusé')
await pl.context().close()

const po = await open(); await login(po, 'llaold@sim.test', PW); ok(await dashReady(po), 'connexion d’un professeur LLA antérieur à la règle (classes ordinaires encore enregistrées)')
await panel(po, 'Mes classes'); await po.waitForSelector('.pd-classes .pd-card', { timeout: 30000 })
ok((await classesOf(po)).join() === 'Terminale FA', 'ses classes ordinaires ne sont plus visibles (filtrage à l’affichage, sans toucher aux données)', (await classesOf(po)).join())
await panel(po, 'Exercices de classe'); await po.click('button:has-text("Nouvel exercice de classe")'); await po.waitForSelector('#exa-titre', { timeout: 30000 })
ok(await boxes(po) === 'Terminale FA', 'formulaire : seule la classe FA est proposée')
await po.context().close()

const pc = await open(); await login(pc, 'cai@sim.test', PW); ok(await dashReady(pc), 'connexion du professeur de CAI')
await panel(pc, 'Mes classes'); await pc.waitForSelector('.pd-classes .pd-card', { timeout: 30000 })
ok((await classesOf(pc)).join() === 'Seconde FA', 'professeur de CAI : uniquement la classe FA de son niveau', (await classesOf(pc)).join())
await panel(pc, 'Exercices de classe'); await pc.click('button:has-text("Nouvel exercice de classe")'); await pc.waitForSelector('#exa-titre', { timeout: 30000 })
ok(await boxes(pc) === 'Seconde FA', 'formulaire : aucune classe ordinaire')
await pc.context().close()

const px = await open(); await login(px, 'mix@sim.test', PW); ok(await dashReady(px), 'connexion du professeur LLA + Anglais')
await panel(px, 'Mes classes'); await px.waitForSelector('.pd-classes .pd-card', { timeout: 30000 })
ok((await classesOf(px)).sort().join() === 'Terminale FA,Terminale S2', 'matières mixtes : il garde ses classes (pour Anglais)')
await panel(px, 'Exercices de classe'); await px.click('button:has-text("Nouvel exercice de classe")'); await px.waitForSelector('#exa-titre', { timeout: 30000 })
await px.fill('#exa-matiere', 'LLA'); ok(await boxes(px) === 'Terminale FA', 'matière LLA : classes FA uniquement')
await px.fill('#exa-matiere', 'Anglais'); ok(await boxes(px) === 'Terminale FA,Terminale S2', 'matière Anglais : toutes ses classes')
await px.context().close()

/* ═════════════ D. Affectation par le Super Admin ═════════════ */
console.log('\n[D] Affectation des classes par le Super Admin')
await panel(su, 'Professeurs'); await until(su, () => document.querySelectorAll('input[name="c-classe"]').length === 6, null, 40000)
ok(await su.locator('input[name="c-classe"]').count() === 6 && await su.locator('#c-classes-box .sco-tag').count() === 2, 'les 6 classes réelles sont proposées, les classes FA sont repérées')
await su.fill('#c-matieres', 'LLA')
ok(await su.locator('input[name="c-classe"]:disabled').count() === 4 && await su.locator('input[name="c-classe"]:not(:disabled)').count() === 2, 'matière LLA : les 4 classes ordinaires sont grisées, les 2 classes FA restent disponibles')
ok(/qu’aux classes FA/.test(await txt(su, '#c-fa-note')), 'message explicatif affiché')
await su.fill('#c-matieres', 'LLA, Anglais'); ok(await su.locator('input[name="c-classe"]:disabled').count() === 0, 'matière mixte : aucune classe grisée')
await su.fill('#c-matieres', 'CAI')
await su.fill('#c-prenom', 'Nouveau'); await su.fill('#c-nom', 'ProfCAI'); await su.fill('#c-email', 'nouveau.cai@sim.test'); await su.fill('#c-classes-extra', 'Terminale S2')
await hit(su, '#cpt-go')
ok(await until(su, () => { const e = document.getElementById('cpt-err'); return e && getComputedStyle(e).display !== 'none' && /qu’aux classes FA/.test(e.innerText) }, null, 30000), 'enregistrement refusé : un professeur CAI ne peut pas recevoir une classe ordinaire (saisie libre)')
ok((await auth.listUsers()).users.every((u) => u.email !== 'nouveau.cai@sim.test'), 'aucun compte créé')
await su.fill('#c-classes-extra', ''); await su.check('input[name="c-classe"][value="Seconde FA"]'); await hit(su, '#cpt-go')
ok(await until(su, () => !!document.querySelector('.cpt-creds .cpt-id'), null, 60000), 'avec une classe FA : compte professeur créé')
const nu = await auth.getUserByEmail('nouveau.cai@sim.test'), nd = (await db.collection('users').doc(nu.uid).get()).data()
ok(JSON.stringify(nd.classes) === '["Seconde FA"]' && nd.cibleAllowed.includes('classe:Seconde FA') && !nd.cibleAllowed.includes('classe:Terminale S2'), 'affectations enregistrées : classe FA seulement (donc aussi imposé par les règles Firestore)', JSON.stringify(nd.cibleAllowed))
ok(JSON.stringify((await db.collection('users').doc(U.maths).get()).data().classes) === '["Terminale S2","Terminale FA"]', 'les comptes existants ne sont pas modifiés')
await su.context().close()

/* ═════════════ E. Téléphone et tablette ═════════════ */
console.log('\n[E] Téléphone (390 px) et tablette (768 px)')
for (const vp of [{ width: 390, height: 800 }, { width: 768, height: 900 }]) {
  const m = await open(vp); await login(m, SU.email, SU.pin); ok(await dashReady(m), `${vp.width} px — connexion`)
  await panel(m, 'Niveaux, séries, classes'); await until(m, () => !!document.querySelector('#sco-tree .sco-level'), null, 40000)
  await click(m, lvl('Terminale') + ' > .sco-band-l'); await click(m, lvl('Terminale') + ' .sco-serie[data-serie="S2"] > .sco-band-s'); await click(m, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class')
  const g = await m.evaluate(() => { const W = window.innerWidth, r = (s) => document.querySelector(s).getBoundingClientRect(); const band = r('.sco-level[data-niv="Terminale"] > .sco-band-l'), card = r('.sco-level[data-niv="Terminale"] .sco-card');
    return { noScroll: document.documentElement.scrollWidth <= W + 1, band: band.left >= 0 && band.right <= W + 1, card: card.left >= 0 && card.right <= W + 1 && card.width > 200, tiles: document.querySelectorAll('.sco-tile').length } })
  ok(g.noScroll && g.band && g.card && g.tiles >= 3, `${vp.width} px — bande, cartes et détail dans l’écran, sans débordement`, JSON.stringify(g))
  await m.screenshot({ path: 'shots/scolarite-' + vp.width + '.png', fullPage: false }).catch(() => {})
  await m.context().close()
}
const ad = await open(); await login(ad, 'administration@sim.test', PW); ok(await dashReady(ad), 'rôle administration : connexion')
await panel(ad, 'Niveaux, séries, classes'); ok(await until(ad, () => !!document.querySelector('#sco-tree .sco-level'), null, 40000), 'le rôle administration consulte aussi l’arborescence')
await click(ad, lvl('Terminale') + ' > .sco-band-l'); await click(ad, lvl('Terminale') + ' .sco-serie[data-serie="S2"] > .sco-band-s'); await click(ad, lvl('Terminale') + ' .sco-serie[data-serie="S2"] .sco-class')
ok(/4\s*Effectif total/.test((await txt(ad, lvl('Terminale') + ' .sco-card')).replace(/\s+/g, ' ')) && !/Professeurs affectés/.test(await txt(ad, lvl('Terminale') + ' .sco-card')), 'effectif réel visible ; liste des professeurs réservée au Super Admin')

ok((await snap()) === before.replace(/^/, '') || (await snap()).split('|')[1] === before.split('|')[1], 'aucun élève dupliqué à la fin du parcours')
const usersAfter = JSON.stringify((await db.collection('users').get()).docs.filter((d) => d.id !== nu.uid).map((d) => [d.id, d.data().role, d.data().classes || null]).sort())
ok(usersAfter === usersBefore, 'comptes existants : rôles et classes inchangés')
const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
