// Page publique « Palmarès » (galerie de cartes, filtre par année, fenêtre de détail animée) et panneau de gestion du Super Admin
// (fiches de lauréats à plusieurs prix).
// Parcours : anciennes fiches (un seul prix) · création d'une fiche à 1, 2 puis 3 prix · modification d'un seul prix · suppression d'un prix /
// de la fiche · validations · liste par année + recherche · page publique : carte épurée, année, « Toutes les années », regroupement, photo /
// initiales / photo cassée, bordures uniformes · ouverture/fermeture (clic, tactile, clavier, croix, extérieur, Échap, focus, piège à focus) ·
// animation réelle (Web Animations) et mouvement réduit · thème sombre · ordinateur / tablette / téléphone · non-régression.
// Émulateurs requis : auth, firestore (ONLY=auth,firestore). Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
const PHOTO = 'assets/img/nos élèves.jpeg'   // image du site, réellement chargeable

/* Anciennes fiches : exactement la structure que l'ancien formulaire enregistrait */
const OLD = (o) => Object.assign({ nom: 'Élève Ancien', classe: 'T S2', concours: 'Concours général', matiere: 'SVT', distinction: 'Premier Prix', niveau: 'Niveau National', annee: '2024/2025', img: null, createdAt: new Date('2025-01-01') }, o)
await db.collection('palmares').add(OLD({ img: PHOTO }))                                                                                 // un prix, avec photo
await db.collection('palmares').add(OLD({ nom: 'Awa Diop', classe: 'Première S1', distinction: '1er prix', matiere: 'Mathématiques', annee: '2023/2024', createdAt: new Date('2024-02-01') }))
await db.collection('palmares').add(OLD({ nom: 'Awa  Diop', classe: '', distinction: 'Premier accessit', matiere: 'Anglais', annee: '2023/2024', img: PHOTO, createdAt: new Date('2024-02-02') }))   // même élève, même année : une seule carte
await db.collection('palmares').add(OLD({ nom: 'Sans Année', classe: '2nde', annee: '', distinction: 'Mention', matiere: '', niveau: '', createdAt: new Date('2022-01-01') }))
await db.collection('palmares').add(OLD({ nom: 'Photo Cassée', classe: 'T L2', annee: '2024/2025', concours: 'Miss Maths', img: 'assets/img/introuvable-photo-eleve.jpg', distinction: 'Troisième Prix', matiere: 'Histoire', createdAt: new Date('2025-01-02') }))

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
/** noAnim : coupe les animations CSS pour stabiliser les captures ; les animations Web Animations (palmOpen/palmClose) ne sont pas concernées. */
async function open(viewport = { width: 1360, height: 900 }, opt = {}) {
  const ctx = await browser.newContext({ viewport, hasTouch: !!opt.touch, isMobile: !!opt.touch, reducedMotion: opt.reduced ? 'reduce' : 'no-preference' })
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && window.LynPalmares, null, { timeout: 150000 }); await page.waitForTimeout(500)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  if (!opt.anim) await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
  return page
}
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
async function login(page, email, secret) { await page.evaluate(() => setMode('admin')); await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn') }
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
const panel = async (page, label, field) => { await page.click(`.sb-link:has-text("${label}")`); await until(page, (f) => !!document.getElementById(f), field, 40000); await page.waitForTimeout(250) }
const poll = async (fn, ms = 20000) => { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await new Promise((r) => setTimeout(r, 300)) } }
const byName = async (nom) => { const s = await db.collection('palmares').where('nom', '==', nom).get(); return s.empty ? null : { id: s.docs[0].id, n: s.size, ...s.docs[0].data() } }
const toast = (page) => page.evaluate(() => document.getElementById('toast').textContent)
const total = async () => (await db.collection('palmares').get()).size

/** Page publique Palmarès vue par un visiteur. */
async function visit(viewport, opt) {
  const p = await open(viewport, opt)
  await p.evaluate(() => showPage('palmares', null))
  await until(p, () => !!document.querySelector('#palmares-pub .palm-card'), null, 60000)
  return p
}
const cards = (p) => p.$$eval('#palmares-pub .palm-card', (c) => c.map((x) => ({ key: x.dataset.key, txt: [x.querySelector('.palm-student-name').textContent].concat([...x.querySelectorAll('.palm-card-txt > :not(.palm-student-name)')].map((e) => e.textContent.trim())), all: x.innerText.replace(/\s+/g, ' ').trim(), ph: !!x.querySelector('.palm-ph-in') })))
const years = (p) => p.$$eval('#palm-years .palm-chip', (b) => b.map((x) => x.textContent.trim()))
/** Attend la fin des animations de la fenêtre (la machine de test est lente : on ne se fie pas à une durée fixe). */
const settle = (p) => p.evaluate(() => Promise.all([...document.querySelectorAll('.palm-detail, .palm-overlay, .palm-prize')].flatMap((e) => e.getAnimations().map((a) => a.finished.catch(() => 0))))).then(() => p.waitForTimeout(60))
const names = async (p) => (await cards(p)).map((c) => c.txt[0])

/* ═════════════ A. Super Admin : fiches à un, deux puis trois prix ═════════════ */
console.log('[A] Panneau Super Admin — créer des fiches de lauréats')
const adm = await open(); await login(adm, SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin', await adm.evaluate(() => (document.getElementById('al-err')?.innerText || '')))
await panel(adm, 'Palmarès', 'f-pnom')
ok(await adm.locator('#palm-add-row').count() === 1 && /Ajouter un autre prix/.test(await adm.locator('#palm-add-row').innerText()), 'bouton « Ajouter un autre prix » présent')
ok(await adm.locator('#palm-rows .palm-row').count() === 1 && await adm.locator('.palm-row-x').first().isHidden(), 'un seul prix par défaut ; pas de bouton « retirer » sur un prix unique')
ok(await adm.locator('#f-pdist').inputValue() === 'Premier Prix' && await adm.locator('#f-pmat').inputValue() === 'Mathématiques' && await adm.locator('#f-pniv').inputValue() === 'Niveau International', 'valeurs par défaut du 1er prix identiques à l’ancien formulaire')
const adminList = await adm.locator('#palm-list').innerText()
ok(/2024\/2025/.test(adminList) && /2023\/2024/.test(adminList) && /Année non précisée/.test(adminList), 'liste d’administration organisée par année (2024/2025, 2023/2024, année non précisée)')
ok(/lauréat\(s\)/.test(await adm.locator('.p-sub').innerText()), 'compteur « lauréat(s) · distinction(s) »', await adm.locator('.p-sub').innerText())
const counts0 = await adm.evaluate(() => LynPalmares.count(DB.palmares))
ok(counts0.laureats === 4 && counts0.distinctions === 5, 'compteurs : 5 anciennes fiches = 4 lauréats (Awa Diop regroupée) et 5 distinctions', JSON.stringify(counts0))

console.log('\n[A1] Cas 1 — un seul prix, enregistré exactement comme avant')
await adm.fill('#f-pnom', 'Single Prize'); await adm.fill('#f-pcls', 'Terminale S1'); await adm.fill('#f-pannee', '2025-2026'); await hit(adm, '#palm-save')
let d1 = await poll(() => byName('Single Prize'))
ok(!!d1 && Object.keys(d1).filter((k) => k !== 'id' && k !== 'n').sort().join() === 'annee,classe,concours,createdAt,distinction,img,matiere,niveau,nom', 'structure du document inchangée (aucun champ nouveau) pour un seul prix', JSON.stringify(Object.keys(d1 || {})))
ok(d1?.distinction === 'Premier Prix' && d1?.annee === '2025/2026' && d1?.img === null, 'prix, année normalisée (2025-2026 → 2025/2026), photo facultative (null)', JSON.stringify(d1))

console.log('\n[A2] Cas 2 — deux prix dans deux matières, même année : UNE seule fiche')
await panel(adm, 'Palmarès', 'f-pnom')
await adm.fill('#f-pnom', 'Mouhamadane Fall'); await adm.fill('#f-pcls', 'Terminale S2'); await adm.fill('#f-pannee', '2025/2026')
await adm.selectOption('#f-pconc', 'Concours général'); await adm.selectOption('#f-pdist', 'Premier Prix'); await adm.selectOption('#f-pmat', 'Mathématiques')
await hit(adm, '#palm-add-row')
ok(await adm.locator('#palm-rows .palm-row').count() === 2 && await adm.locator('#f-pdist-1').count() === 1, 'un 2e prix apparaît (sans perdre ce qui est saisi)')
ok(await adm.locator('#f-pnom').inputValue() === 'Mouhamadane Fall', 'le nom saisi est conservé quand on ajoute un prix')
await adm.selectOption('#f-pdist-1', 'Premier accessit'); await adm.selectOption('#f-pmat-1', 'Anglais')
await adm.fill('#f-pimg', PHOTO); await hit(adm, '#palm-save')
let d2 = await poll(() => byName('Mouhamadane Fall'))
ok(!!d2 && d2.n === 1 && (await total()) === 7, 'UNE seule fiche créée (et non deux)', 'n=' + d2?.n + ' total=' + (await total()))
ok(d2?.distinctions?.length === 2 && d2.distinctions[0].distinction === 'Premier Prix' && d2.distinctions[1].distinction === 'Premier accessit' && d2.distinctions[1].matiere === 'Anglais', 'tableau « distinctions » à deux prix', JSON.stringify(d2?.distinctions))
ok(d2?.distinction === 'Premier Prix' && d2?.matiere === 'Mathématiques', 'champs d’origine = 1er prix (ancien affichage compatible)')

console.log('\n[A3] Cas 3 — trois prix ou davantage')
await panel(adm, 'Palmarès', 'f-pnom')
await adm.fill('#f-pnom', 'Trois Prix'); await adm.fill('#f-pcls', 'Première S2'); await adm.fill('#f-pannee', '2025/2026')
await adm.selectOption('#f-pdist', 'Premier Prix'); await adm.selectOption('#f-pmat', 'Physique')
await hit(adm, '#palm-add-row'); await adm.selectOption('#f-pdist-1', 'Deuxième Prix'); await adm.selectOption('#f-pmat-1', 'Chimie')
await hit(adm, '#palm-add-row'); await adm.selectOption('#f-pdist-2', 'Troisième Prix'); await adm.selectOption('#f-pmat-2', 'Philosophie')
await hit(adm, '#palm-add-row'); await adm.selectOption('#f-pdist-3', 'Mention'); await adm.selectOption('#f-pmat-3', 'Informatique')
ok(/Prix 4/.test(await adm.locator('#palm-rows .palm-row').nth(3).innerText()), 'les prix sont numérotés (Prix 1 … Prix 4)')
await hit(adm, '#palm-rows .palm-row:nth-child(4) .palm-row-x')    // on retire le 4e : retrait individuel avant enregistrement
ok(await adm.locator('#palm-rows .palm-row').count() === 3, 'un prix se retire sans toucher aux autres')
await adm.fill('#f-pimg', 'assets/img/nos élèves.jpeg'); await hit(adm, '#palm-save')
let d3 = await poll(() => byName('Trois Prix'))
ok(d3?.distinctions?.length === 3 && d3.distinctions.map((x) => x.matiere).join() === 'Physique,Chimie,Philosophie', 'trois prix enregistrés dans l’ordre', JSON.stringify(d3?.distinctions))

console.log('\n[A4] Validations')
await panel(adm, 'Palmarès', 'f-pnom')
await hit(adm, '#palm-save'); await adm.waitForTimeout(300); ok(/nom/i.test(await toast(adm)) && (await total()) === 8, 'nom obligatoire : message et rien d’enregistré', await toast(adm))
await adm.fill('#f-pnom', 'Doublon Prix'); await hit(adm, '#palm-add-row')   // 2e prix identique au 1er
await hit(adm, '#palm-save'); await adm.waitForTimeout(400)
ok(/déjà saisi/.test(await toast(adm)) && !(await byName('Doublon Prix')), 'deux prix identiques refusés, rien d’enregistré', await toast(adm))
await adm.fill('#f-pimg', 'data:text/html,x'); await adm.selectOption('#f-pdist-1', 'Mention'); await hit(adm, '#palm-save'); await adm.waitForTimeout(400)
ok(/doit commencer par https/.test(await toast(adm)) && !(await byName('Doublon Prix')), 'adresse de photo dangereuse refusée')

/* ═════════════ B. Modification d'un seul prix ═════════════ */
console.log('\n[B] Cas 8 — modifier / supprimer UN prix : les autres restent intacts')
await panel(adm, 'Palmarès', 'f-pnom')
await hit(adm, 'tr:has-text("Trois Prix") button[title="Modifier la fiche"]'); await until(adm, () => /Modifier la fiche de Trois Prix/.test(document.getElementById('palm-form-t').textContent))
ok(await adm.locator('#f-pnom').inputValue() === 'Trois Prix' && await adm.locator('#palm-rows .palm-row').count() === 3 && await adm.locator('#f-pdist-1').inputValue() === 'Deuxième Prix' && await adm.locator('#f-pmat-2').inputValue() === 'Philosophie', 'le formulaire d’édition reprend la fiche et ses 3 prix')
ok(/Enregistrer les modifications/.test(await adm.locator('#palm-save').innerText()), 'bouton « Enregistrer les modifications »')
await adm.selectOption('#f-pdist-1', 'Premier accessit'); await adm.selectOption('#f-pmat-1', 'Espagnol')       // on modifie seulement le 2e prix
await hit(adm, '#palm-save')
let b1 = await poll(async () => { const d = await byName('Trois Prix'); return d?.distinctions?.[1]?.matiere === 'Espagnol' ? d : null })
ok(!!b1 && b1.n === 1 && (await total()) === 8, 'une seule fiche modifiée, aucune fiche créée', 'total=' + (await total()))
ok(b1?.distinctions?.[0].distinction === 'Premier Prix' && b1?.distinctions?.[0].matiere === 'Physique' && b1?.distinctions?.[2].distinction === 'Troisième Prix' && b1?.distinctions?.[2].matiere === 'Philosophie' && b1?.distinctions?.[1].distinction === 'Premier accessit', 'le 2e prix est modifié ; le 1er et le 3e sont intacts', JSON.stringify(b1?.distinctions))
ok(b1?.img === PHOTO && b1?.classe === 'Première S2' && b1?.annee === '2025/2026', 'photo, classe et année conservées')
await until(adm, () => !document.getElementById('palm-form-t').textContent.includes('Modifier'))
ok(/Ajouter un lauréat/.test(await adm.locator('#palm-form-t').innerText()), 'retour en mode « Ajouter un lauréat » après l’enregistrement')

/* suppression d'un prix sans supprimer la fiche */
await hit(adm, 'tr:has-text("Trois Prix") .palm-adm-x >> nth=1')            // « Premier accessit · Espagnol »
let b2 = await poll(async () => { const d = await byName('Trois Prix'); return d?.distinctions?.length === 2 ? d : null })
ok(!!b2 && b2.distinctions.map((x) => x.matiere).join() === 'Physique,Philosophie' && b2.nom === 'Trois Prix', 'suppression d’un seul prix : la fiche et les autres prix restent', JSON.stringify(b2?.distinctions))
await hit(adm, 'tr:has-text("Trois Prix") .palm-adm-x >> nth=0')
let b3 = await poll(async () => { const d = await byName('Trois Prix'); return d && d.distinctions === undefined && d.distinction === 'Troisième Prix' ? d : null })
ok(!!b3 && b3.matiere === 'Philosophie', 'il reste un seul prix : le tableau disparaît, la fiche reprend la forme d’origine (champs plats)', JSON.stringify(b3))
ok(await adm.locator('tr:has-text("Trois Prix") .palm-adm-x').count() === 0, 'le dernier prix ne peut plus être supprimé séparément (pas de bouton ×)')

/* modification d'une ancienne fiche : prix ajouté, anciennes données conservées */
await hit(adm, 'tr:has-text("Élève Ancien") button[title="Modifier la fiche"]'); await until(adm, () => /Modifier la fiche de Élève Ancien/.test(document.getElementById('palm-form-t').textContent))
ok(await adm.locator('#f-pmat').inputValue() === 'SVT' && await adm.locator('#f-pannee').inputValue() === '2024/2025' && /Photo actuelle/.test(await adm.locator('.palm-adm-photo').innerText()), 'une ancienne fiche s’ouvre en édition avec ses valeurs et sa photo')
await hit(adm, '#palm-add-row'); await adm.selectOption('#f-pdist-1', 'Premier accessit'); await adm.selectOption('#f-pmat-1', 'Anglais'); await hit(adm, '#palm-save')
let b4 = await poll(async () => { const d = await byName('Élève Ancien'); return d?.distinctions?.length === 2 ? d : null })
ok(!!b4 && b4.img === PHOTO && b4.createdAt && b4.distinction === 'Premier Prix' && b4.matiere === 'SVT', 'ancienne fiche enrichie d’un 2e prix ; photo, date et 1er prix conservés', JSON.stringify(b4))
// retrait de la photo par la case dédiée
await hit(adm, 'tr:has-text("Élève Ancien") button[title="Modifier la fiche"]'); await until(adm, () => !!document.getElementById('f-pimg-del'))
await adm.check('#f-pimg-del'); await hit(adm, '#palm-save')
ok(!!(await poll(async () => (await byName('Élève Ancien'))?.img === null)), 'case « Retirer la photo » : photo retirée (et seulement elle)')
await panel(adm, 'Palmarès', 'f-pnom')
await hit(adm, 'tr:has-text("Élève Ancien") button[title="Modifier la fiche"]'); await until(adm, () => !!document.getElementById('f-pnom') && document.getElementById('f-pnom').value === 'Élève Ancien')
await adm.fill('#f-pimg', PHOTO); await hit(adm, '#palm-save'); await poll(async () => (await byName('Élève Ancien'))?.img === PHOTO)

/* ancienne fiche sans matière ni niveau : l'édition ne lui invente pas de valeur */
await panel(adm, 'Palmarès', 'f-pnom')
await hit(adm, 'tr:has-text("Sans Année") button[title="Modifier la fiche"]'); await until(adm, () => !!document.getElementById('f-pnom') && document.getElementById('f-pnom').value === 'Sans Année')
ok(await adm.locator('#f-pmat').inputValue() === '' && await adm.locator('#f-pniv').inputValue() === '', 'ancienne fiche sans matière ni niveau : les listes affichent « Non précisée »')
await adm.fill('#f-pcls', '2nde A'); await hit(adm, '#palm-save')
const sa = await poll(async () => { const d = await byName('Sans Année'); return d?.classe === '2nde A' ? d : null })
ok(!!sa && sa.matiere === '' && sa.niveau === '' && sa.annee === '' && sa.distinction === 'Mention', 'enregistrement : matière, niveau et année restent vides (rien n’est inventé)', JSON.stringify(sa))

/* liste : recherche et filtre par année */
await panel(adm, 'Palmarès', 'f-pnom')
await adm.fill('#palm-q', 'diop'); await adm.waitForTimeout(200)
ok(/Awa/.test(await adm.locator('#palm-list').innerText()) && !/Mouhamadane/.test(await adm.locator('#palm-list').innerText()), 'recherche d’une fiche par nom')
ok(/Affichée sur une seule carte/.test(await adm.locator('#palm-list').innerText()), 'les anciennes fiches regroupées à l’affichage sont signalées')
await adm.fill('#palm-q', ''); await adm.selectOption('#palm-ay', '2025/2026'); await adm.waitForTimeout(200)
const lt = await adm.locator('#palm-list').innerText()
ok(/Mouhamadane/.test(lt) && /Single Prize/.test(lt) && !/Awa/.test(lt) && !/2024\/2025/.test(lt), 'filtre par année dans la liste')
await adm.selectOption('#palm-ay', '')

/* suppression d'une fiche entière avec confirmation */
await panel(adm, 'Palmarès', 'f-pnom'); await adm.fill('#f-pnom', 'À Supprimer'); await adm.fill('#f-pannee', '2025/2026'); await hit(adm, '#palm-save')
await poll(() => byName('À Supprimer')); await adm.waitForTimeout(300)
const before = await total()
await hit(adm, 'tr:has-text("À Supprimer") button[title="Supprimer toute la fiche"]')
ok(!!(await poll(async () => (await total()) === before - 1 && !(await byName('À Supprimer')))), 'suppression d’une fiche entière (après confirmation)')
ok((await byName('Mouhamadane Fall'))?.distinctions?.length === 2, 'les autres fiches ne sont pas touchées')
const stats = await adm.evaluate(() => LynPalmares.count(DB.palmares))
ok(stats.distinctions > stats.laureats, 'plusieurs prix ne sont pas comptés comme plusieurs lauréats', JSON.stringify(stats))

/* ═════════════ C. Page publique ═════════════ */
console.log('\n[C] Page publique — cartes, année, regroupement')
const pub = await visit()
const all = await cards(pub)
const nm = all.map((c) => c.txt[0])
ok(all.length === 7, 'une carte par lauréat : 7 cartes (Awa Diop regroupée, plusieurs prix = une seule carte)', nm.join(' | '))
ok(new Set(nm).size === nm.length, 'aucun doublon de lauréat')
const mf = all.find((c) => c.txt[0] === 'Mouhamadane Fall')
ok(mf && mf.all === 'Mouhamadane Fall Terminale S2' && !/Prix|accessit|2025/i.test(mf.all), 'face initiale épurée : seulement le nom et la classe (aucun prix visible)', JSON.stringify(mf))
ok(!(await pub.locator('#palmares-pub .palm-card .palm-badge, #palmares-pub .palm-card .palm-card-accent').count()), 'plus de pastille de prix ni de bande colorée sur les cartes')
ok(await pub.locator('#palmares-pub .palm-card[role="button"][tabindex="0"][aria-haspopup="dialog"]').count() === 7, 'cartes focalisables, rôle « button », annoncées comme ouvrant une fenêtre')
const yy = await years(pub)
ok(yy.join('|') === 'Toutes les années|2025/2026|2024/2025|2023/2024|Année non précisée', 'filtre d’années : seules les années réelles, récentes d’abord, + « Toutes les années »', yy.join('|'))
const heads = await pub.$$eval('#palmares-pub .palm-year-title span', (e) => e.map((x) => x.textContent))
ok(heads.join('|') === '2025/2026|2024/2025|2023/2024|Année non précisée', 'cartes organisées par année (titres de section)', heads.join('|'))
ok(/7 lauréats · 10 distinctions/.test(await pub.locator('#palm-status').innerText()), 'résumé annoncé : 7 lauréats · 10 distinctions', await pub.locator('#palm-status').innerText())

console.log('\n[C2] Cas 6 / 7 — filtre par année')
await pub.evaluate(() => { window.__noReload = 1 })
await pub.click('#palm-years .palm-chip:has-text("2025/2026")'); await pub.waitForTimeout(200)
let n6 = await names(pub)
ok(n6.sort().join('|') === 'Mouhamadane Fall|Single Prize|Trois Prix', 'année 2025/2026 : uniquement ses lauréats', n6.join('|'))
ok(await pub.locator('#palm-years .palm-chip.active').innerText() === '2025/2026' && await pub.locator('#palm-years .palm-chip.active').getAttribute('aria-pressed') === 'true', 'le bouton de l’année choisie est actif (aria-pressed)')
ok(await pub.evaluate(() => window.__noReload === 1) && await pub.evaluate(() => document.querySelectorAll('#palmares-pub .palm-card').length) === 3, 'mise à jour des cartes sans recharger la page')
await pub.click('#palm-years .palm-chip:has-text("2023/2024")'); await pub.waitForTimeout(200)
n6 = await names(pub); ok(n6.length === 1 && n6[0] === 'Awa Diop', 'année 2023/2024 : une seule carte (deux anciennes fiches regroupées)', n6.join('|'))
await pub.click('#palm-years .palm-chip:has-text("Année non précisée")'); await pub.waitForTimeout(200)
n6 = await names(pub); ok(n6.join() === 'Sans Année', 'fiches sans année : filtre dédié', n6.join('|'))
await pub.click('#palm-years .palm-chip:has-text("Toutes les années")'); await pub.waitForTimeout(200)
n6 = await names(pub); ok(n6.length === 7 && new Set(n6).size === 7, '« Toutes les années » : tous les lauréats, sans doublon', n6.join('|'))
await pub.click('#palm-filters .palm-chip:has-text("Concours général")'); await pub.click('#palm-years .palm-chip:has-text("2024/2025")'); await pub.waitForTimeout(200)
ok((await names(pub)).join('|') === 'Élève Ancien', 'les deux filtres (année + concours) se combinent', (await names(pub)).join('|'))
await pub.click('#palm-filters .palm-chip:has-text("Tous")'); await pub.click('#palm-years .palm-chip:has-text("Toutes les années")')

console.log('\n[C3] Photos et emplacement de remplacement')
await pub.evaluate(() => document.querySelectorAll('#palmares-pub .palm-card-photo img').forEach((i) => { i.loading = 'eager' }))
await pub.waitForFunction(() => [...document.querySelectorAll('#palmares-pub .palm-card-photo img')].every((i) => i.complete), null, { timeout: 20000 }).catch(() => {})
await pub.waitForTimeout(500)
const ph = await pub.$$eval('#palmares-pub .palm-card', (c) => c.map((x) => ({ n: x.querySelector('.palm-student-name').textContent, img: !!x.querySelector('.palm-card-photo img'), ph: x.querySelector('.palm-card-photo').classList.contains('palm-ph'), nat: x.querySelector('img') ? x.querySelector('img').naturalWidth : 0, ini: (x.querySelector('.palm-ph-in') || {}).textContent })))
const g = (n) => ph.find((x) => x.n === n)
ok(g('Mouhamadane Fall').img && g('Mouhamadane Fall').nat > 0, 'cas 4 : plusieurs prix + une seule photo : la photo s’affiche', JSON.stringify(g('Mouhamadane Fall')))
ok(g('Awa Diop').img && g('Awa Diop').nat > 0, 'photo conservée après regroupement de deux anciennes fiches')
ok(!g('Single Prize').img && g('Single Prize').ph && g('Single Prize').ini === 'SP', 'cas 5 : sans photo : emplacement de remplacement avec les initiales (SP)', JSON.stringify(g('Single Prize')))
ok(!g('Photo Cassée').img && g('Photo Cassée').ph && g('Photo Cassée').ini === 'PC', 'photo introuvable : retombe sur l’emplacement de remplacement (aucune icône cassée)', JSON.stringify(g('Photo Cassée')))
ok(g('Élève Ancien').img && g('Élève Ancien').nat > 0, 'cas 9 : l’ancienne fiche à prix unique garde sa photo')

console.log('\n[C4] Design : bordures simples, fines et uniformes')
const bd = await pub.$$eval('#palmares-pub .palm-card', (c) => c.map((x) => { const s = getComputedStyle(x); return ['Top', 'Right', 'Bottom', 'Left'].map((k) => s['border' + k + 'Width'] + ' ' + s['border' + k + 'Style'] + ' ' + s['border' + k + 'Color']).join(' / ') }))
ok(new Set(bd).size === 1 && /^1px solid/.test(bd[0]) && bd[0].split(' / ').every((p) => p === bd[0].split(' / ')[0]), 'toutes les cartes : même bordure de 1 px, identique sur les 4 côtés', bd[0])
ok(await pub.$$eval('#palmares-pub .palm-card', (c) => c.every((x) => getComputedStyle(x, '::before').content === 'none' || getComputedStyle(x, '::before').opacity === '0' || getComputedStyle(x).borderImageSource === 'none')), 'aucune bordure décorative ajoutée (pas d’image de bordure)')
ok(await pub.$$eval('#palmares-pub .palm-card', (c) => c.every((x) => getComputedStyle(x).outlineStyle === 'none' || getComputedStyle(x).outlineWidth === '0px')), 'pas de contour supplémentaire au repos')

/* ═════════════ D. Fenêtre de détail : clic, clavier, focus ═════════════ */
console.log('\n[D] Ouverture et fermeture')
const openCard = async (p, nom) => { await p.locator('#palmares-pub .palm-card', { hasText: nom }).first().click(); return until(p, () => !!document.querySelector('.palm-overlay .palm-detail'), null, 8000) }
ok(await openCard(pub, 'Mouhamadane Fall'), 'clic sur une carte : la fenêtre de détail s’ouvre')
const dlg = await pub.evaluate(() => { const d = document.querySelector('.palm-detail'); return { role: d.getAttribute('role'), modal: d.getAttribute('aria-modal'), lab: document.getElementById(d.getAttribute('aria-labelledby')).textContent, txt: d.innerText, lock: document.documentElement.classList.contains('palm-lock'), focus: document.activeElement === d, host: document.querySelector('.palm-overlay').parentNode.id, hidden: getComputedStyle(document.querySelector('.palm-card-open')).visibility } })
ok(dlg.role === 'dialog' && dlg.modal === 'true' && dlg.lab === 'Mouhamadane Fall', 'rôle « dialog », aria-modal, titre associé (aria-labelledby)', JSON.stringify(dlg))
ok(/Terminale S2/.test(dlg.txt) && /2025\/2026/.test(dlg.txt) && /Concours général/.test(dlg.txt), 'détail : classe, année et concours')
ok(/Premier Prix/.test(dlg.txt) && /Mathématiques/.test(dlg.txt) && /Premier accessit/.test(dlg.txt) && /Anglais/.test(dlg.txt) && /Distinctions obtenues \(2\)/i.test(dlg.txt), 'détail : les DEUX prix avec leur matière, dans une seule fenêtre', dlg.txt.replace(/\n/g, ' | '))
ok(dlg.lock && dlg.focus && dlg.host === 'mode-public' && dlg.hidden === 'hidden', 'défilement de la page bloqué, focus placé dans la fenêtre, carte d’origine masquée pendant l’agrandissement')
ok(await pub.locator('.palm-detail .palm-d-photo img').count() === 1 && await pub.evaluate(() => document.querySelector('.palm-d-photo img').naturalWidth > 0), 'photo affichée dans le détail')
// piège à focus
const seen = new Set()
for (let i = 0; i < 6; i++) { await pub.keyboard.press('Tab'); seen.add(await pub.evaluate(() => !!document.activeElement.closest('.palm-detail') ? document.activeElement.className : 'DEHORS:' + document.activeElement.tagName)) }
ok(![...seen].some((s) => s.startsWith('DEHORS')), 'la touche Tab reste dans la fenêtre (piège à focus)', [...seen].join(','))
await pub.keyboard.press('Shift+Tab'); ok(await pub.evaluate(() => !!document.activeElement.closest('.palm-detail')), 'Maj+Tab aussi')
await pub.keyboard.press('Escape')
ok(await until(pub, () => !document.querySelector('.palm-overlay'), null, 5000), 'Échap ferme la fenêtre')
ok(await pub.evaluate(() => document.activeElement.classList.contains('palm-card') && document.activeElement.querySelector('.palm-student-name').textContent === 'Mouhamadane Fall' && !document.documentElement.classList.contains('palm-lock')), 'le focus revient sur la carte d’origine ; défilement rétabli')
// clavier : Entrée et Espace
await pub.locator('#palmares-pub .palm-card', { hasText: 'Single Prize' }).focus(); await pub.keyboard.press('Enter')
ok(await until(pub, () => !!document.querySelector('.palm-detail'), null, 5000) && /Premier Prix/.test(await pub.locator('.palm-detail').innerText()), 'Entrée ouvre la carte focalisée (un seul prix : « Distinction obtenue »)')
ok(/^Distinction obtenue$/i.test((await pub.locator('.palm-d-sub').innerText()).trim()), 'libellé au singulier pour un seul prix')
await pub.keyboard.press('Escape'); await until(pub, () => !document.querySelector('.palm-overlay'))
await pub.locator('#palmares-pub .palm-card', { hasText: 'Trois Prix' }).focus(); await pub.keyboard.press('Space')
ok(await until(pub, () => !!document.querySelector('.palm-detail'), null, 5000), 'Espace ouvre la carte focalisée')
// croix
await pub.click('.palm-close'); ok(await until(pub, () => !document.querySelector('.palm-overlay'), null, 5000), 'la croix ferme la fenêtre')
// extérieur
await openCard(pub, 'Awa Diop'); ok(/Premier accessit/.test(await pub.locator('.palm-detail').innerText()) && /1er prix/.test(await pub.locator('.palm-detail').innerText()), 'anciennes fiches regroupées : les deux prix dans le détail')
await pub.mouse.click(8, 8); ok(await until(pub, () => !document.querySelector('.palm-overlay'), null, 5000), 'un clic à l’extérieur de la carte ferme la fenêtre')
await openCard(pub, 'Awa Diop'); await pub.locator('.palm-detail').click({ position: { x: 40, y: 200 } }); await pub.waitForTimeout(500)
ok(await pub.locator('.palm-detail').count() === 1, 'un clic à l’intérieur de la fenêtre ne la ferme pas')
await pub.keyboard.press('Escape'); await until(pub, () => !document.querySelector('.palm-overlay'))
ok(await pub.evaluate(() => !document.querySelector('.palm-overlay') && !document.documentElement.classList.contains('palm-lock')), 'aucune fenêtre résiduelle')
// changement de filtre pendant l'ouverture impossible (fenêtre modale) ; re-rendu pendant l'ouverture ferme proprement
await openCard(pub, 'Single Prize'); await pub.evaluate(() => renderPalmares())
ok(await pub.evaluate(() => !document.querySelector('.palm-overlay') && !document.documentElement.classList.contains('palm-lock')), 'un rafraîchissement des données referme proprement la fenêtre')

/* ═════════════ E. Animation réelle ═════════════ */
console.log('\n[E] Cas 10 — animations (ordinateur, tablette, téléphone, mouvement réduit)')
const anim = await visit({ width: 1360, height: 900 }, { anim: true })
await anim.evaluate(() => { window.__an = []; const o = Element.prototype.animate; Element.prototype.animate = function (kf, opt) { window.__an.push({ cls: this.className, kf: JSON.stringify(kf), dur: opt && opt.duration }); return o.call(this, kf, opt) } })
await anim.locator('#palmares-pub .palm-card', { hasText: 'Mouhamadane Fall' }).click()
await until(anim, () => !!document.querySelector('.palm-detail'), null, 8000)
const a1 = await anim.evaluate(() => { const r = window.__an.filter((x) => /palm-detail/.test(x.cls)), v = window.__an.filter((x) => /palm-overlay/.test(x.cls)); return { n: r.length, dur: r[0] ? r[0].dur : 0, kf: r[0] ? r[0].kf : '', ov: v.length } })
ok(a1.n === 1 && a1.dur >= 300 && /translate\(/.test(a1.kf) && /scale\(/.test(a1.kf) && a1.ov === 1, 'ouverture animée : la fenêtre part de la carte (translation + échelle) ; fond en fondu', JSON.stringify(a1))
await settle(anim)
const r1 = await anim.evaluate(() => { const r = document.querySelector('.palm-detail').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight, tr: getComputedStyle(document.querySelector('.palm-detail')).transform } })
ok(r1.l >= 0 && r1.r <= r1.w && r1.t >= 0 && r1.b <= r1.h && Math.abs((r1.l + r1.r) / 2 - r1.w / 2) < 2 && (r1.tr === 'none' || /matrix\(1, 0, 0, 1, 0, 0\)/.test(r1.tr)), 'fin de l’ouverture : fenêtre centrée, entière dans l’écran, sans transformation résiduelle', JSON.stringify(r1))
ok(await anim.evaluate(() => [...document.querySelectorAll('.palm-prize')].every((p) => getComputedStyle(p).opacity === '1')), 'les prix sont tous visibles à la fin de l’animation d’apparition')
await anim.evaluate(() => { window.__an.length = 0 })
await anim.keyboard.press('Escape')
const c1 = await anim.evaluate(() => { const r = window.__an.filter((x) => /palm-detail/.test(x.cls)); return { n: r.length, kf: r[0] ? r[0].kf : '', out: !document.querySelector('.palm-overlay') || document.querySelector('.palm-overlay').classList.contains('palm-out') } })
ok(c1.n === 1 && /scale\(/.test(c1.kf) && c1.out, 'fermeture animée (la fenêtre se resserre sur sa carte)', JSON.stringify(c1))
ok(await until(anim, () => !document.querySelector('.palm-overlay'), null, 3000), 'la fenêtre est retirée à la fin de la fermeture')
ok(await anim.evaluate(() => document.activeElement.classList.contains('palm-card')), 'focus rendu à la carte après l’animation de fermeture')
await anim.context().close()

const red = await visit({ width: 1360, height: 900 }, { reduced: true, anim: true })
await red.locator('#palmares-pub .palm-card', { hasText: 'Mouhamadane Fall' }).click(); await until(red, () => !!document.querySelector('.palm-detail'), null, 8000)
const rr = await red.evaluate(() => ({ dlg: document.querySelector('.palm-detail').getAnimations().filter((a) => a.effect.getKeyframes().some((k) => k.transform && k.transform !== 'none')).length, rise: [...document.querySelectorAll('.palm-prize')].every((p) => getComputedStyle(p).animationName === 'none') }))
ok(rr.dlg === 0 && rr.rise, 'mouvement réduit : pas de zoom ni de cascade (ouverture instantanée)', JSON.stringify(rr))
await red.keyboard.press('Escape'); ok(await until(red, () => !document.querySelector('.palm-overlay'), null, 3000), 'mouvement réduit : fermeture correcte')
await red.context().close()

/* ═════════════ F. Tablette et téléphone ═════════════ */
for (const [label, vp, touch] of [['tablette 820 px', { width: 820, height: 1100 }, true], ['téléphone 390 px', { width: 390, height: 800 }, true], ['téléphone 360 px', { width: 360, height: 640 }, true]]) {
  const m = await visit(vp, { touch })
  const lay = await m.evaluate(() => ({ sw: document.documentElement.scrollWidth, w: innerWidth, cols: new Set([...document.querySelectorAll('#palmares-pub .palm-card')].map((c) => Math.round(c.getBoundingClientRect().left))).size, minW: Math.min(...[...document.querySelectorAll('#palmares-pub .palm-card')].map((c) => c.getBoundingClientRect().width)) }))
  ok(lay.sw <= lay.w + 1 && lay.minW > 120, `${label} : cartes visibles, sans défilement horizontal`, JSON.stringify(lay))
  if (vp.width <= 390) ok(lay.cols === 2, `${label} : deux colonnes de cartes`, JSON.stringify(lay))
  const chipH = await m.$$eval('#palm-years .palm-chip', (b) => Math.min(...b.map((x) => x.getBoundingClientRect().height)))
  ok(chipH >= (vp.width <= 560 ? 44 : 40) - 1, `${label} : boutons du filtre assez grands pour le toucher (${Math.round(chipH)} px)`)
  await m.locator('#palmares-pub .palm-card', { hasText: 'Mouhamadane Fall' }).tap(); ok(await until(m, () => !!document.querySelector('.palm-detail'), null, 8000), `${label} : toucher une carte l’ouvre`)
  await settle(m)
  const ds = await m.evaluate(() => { const r = document.querySelector('.palm-detail').getBoundingClientRect(), c = document.querySelector('.palm-close').getBoundingClientRect(); return { l: r.left, r: r.right, t: r.top, b: r.bottom, w: innerWidth, h: innerHeight, cw: c.width, ch: c.height, sw: document.documentElement.scrollWidth, scroll: document.querySelector('.palm-detail').scrollHeight > document.querySelector('.palm-detail').clientHeight } })
  ok(ds.l >= 0 && ds.r <= ds.w + 0.5 && ds.t >= 0 && ds.b <= ds.h + 0.5 && ds.sw <= ds.w + 1, `${label} : la fenêtre tient entièrement dans l’écran`, JSON.stringify(ds))
  ok(ds.cw >= 40 && ds.ch >= 40, `${label} : la croix est facile à toucher (${ds.cw}×${ds.ch})`)
  const prizes = await m.locator('.palm-prize').count(); ok(prizes === 2, `${label} : tous les prix accessibles (${prizes})`)
  await m.locator('.palm-close').tap(); ok(await until(m, () => !document.querySelector('.palm-overlay'), null, 4000), `${label} : la croix ferme (toucher)`)
  await m.locator('#palmares-pub .palm-card', { hasText: 'Single Prize' }).tap(); await until(m, () => !!document.querySelector('.palm-detail'), null, 8000); await settle(m)
  await m.touchscreen.tap(Math.round(vp.width / 2), 4); ok(await until(m, () => !document.querySelector('.palm-overlay'), null, 4000), `${label} : toucher à l’extérieur ferme`)
  await m.context().close()
}

/* ═════════════ G. Thème sombre ═════════════ */
console.log('\n[G] Thème sombre')
await pub.evaluate(() => { document.documentElement.setAttribute('data-theme', 'dark') })
await pub.locator('#palmares-pub .palm-card', { hasText: 'Mouhamadane Fall' }).click(); await until(pub, () => !!document.querySelector('.palm-detail'), null, 8000)
const dk = await pub.evaluate(() => { const d = getComputedStyle(document.querySelector('.palm-detail')), n = getComputedStyle(document.querySelector('.palm-d-name')); return { bg: d.backgroundColor, name: n.color, bw: d.borderTopWidth, card: getComputedStyle(document.querySelector('.palm-card')).backgroundColor } })
ok(dk.bg === 'rgb(13, 26, 46)' && dk.name !== 'rgb(10, 22, 40)' && dk.bw === '1px', 'thème sombre : fenêtre sombre, titre lisible, bordure de 1 px', JSON.stringify(dk))
await pub.keyboard.press('Escape'); await until(pub, () => !document.querySelector('.palm-overlay'))
await pub.evaluate(() => { document.documentElement.removeAttribute('data-theme') })

/* ═════════════ H. Non-régression ═════════════ */
console.log('\n[H] Non-régression')
const emptyPage = await open(); await emptyPage.evaluate(() => { DB.palmares = []; showPage('palmares', null); renderPalmares() })
ok(/Aucun palmarès publié/.test(await emptyPage.locator('#palmares-pub').innerText()) && (await emptyPage.locator('#palm-years').innerText()) === '', 'sans aucune fiche : message « Aucun palmarès publié », pas de filtre vide')
await emptyPage.evaluate(() => { DB.palmares = [{ _id: 'x', nom: 'Seul', distinction: 'Mention', annee: '' }]; renderPalmares() })
ok(await emptyPage.locator('#palmares-pub .palm-card').count() === 1, 'une fiche minimale (nom + distinction) s’affiche')
const home = await open(); await home.evaluate(() => showPage('accueil', null)); ok(await home.locator('#page-accueil').isVisible(), 'les autres pages publiques s’affichent toujours')
ok(typeof await adm.evaluate(() => typeof exportPalmaresPDF) === 'string' && await adm.evaluate(() => typeof exportPalmaresPDF) === 'function', 'export PDF toujours disponible')
const tdash = await adm.evaluate(() => { openPanel('overview', null); return document.getElementById('adm-main').innerText })
ok(/Palmarès/.test(tdash), 'tableau de bord : rubrique Palmarès toujours présente')
ok(errors.length === 0, 'aucune erreur JavaScript inattendue', errors.slice(0, 5).join(' || '))

await browser.close()
console.log(`\n${pass} validés, ${fail} échec(s)`)
process.exit(fail ? 1 : 0)
