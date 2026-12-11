// Page Militaire — dashboard à six panneaux + gestion dans l'espace Administration.
// Vérifie dans un vrai navigateur, contre les ÉMULATEURS uniquement (projet demo-lynaqe) :
//  A. public : six panneaux, organigramme, commandement, chants (publiés seulement), valeurs, événements à venir/passés, galerie + visionneuse, clavier, mobile ;
//  B. Super Admin : créer / modifier / publier / dépublier / prévisualiser / supprimer (avec confirmation) dans chaque rubrique, import .txt, albums, validation ;
//  C. Administration : mêmes droits sur les contenus ;
//  D. accès refusés : anonyme, élève, professeur (écriture directe contre les règles) ; brouillons illisibles pour le public.
// Émulateurs : auth, firestore. Serveur du site : node tests/e2e/site-server.mjs (port 8099).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, PW } from './lib/accounts.mjs'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ── Données de simulation (émulateur) ── */
const iso = (d) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return iso(d) }
const col = (c, id, o) => db.collection(c).doc(id).set(o)
await col('militaire-corps', 'c1', { nom: 'Col. Simulé Un', grade: 'Colonel', role: 'Autorité suprême', tier: 'autorite-supreme', ordre: 1, badgeLabel: 'MILITAIRE', badgeClass: 'badge-gold', description: 'Présentation institutionnelle du Colonel SIM.', photo: '' })
await col('militaire-corps', 'c2', { nom: 'Cdt Simulé Deux', grade: 'Commandant', role: 'Responsable des forces', tier: 'responsable-forces', ordre: 1, badgeLabel: 'MILITAIRE', badgeClass: 'badge-silver' })
await col('militaire-corps', 'c3', { nom: 'Poste à pourvoir', grade: 'Intendant', role: 'Intendance', tier: 'intendance', ordre: 1, vacant: true, badgeLabel: 'Intendance', badgeClass: 'badge-navy' })
await col('militaire-corps', 'c4', { nom: 'Cne Brigade Un', grade: 'Capitaine', role: 'Brigade 1er cycle', tier: 'brigade-1er-cycle', ordre: 1, badgeLabel: '1er Cycle', badgeClass: 'badge-navy' })
await col('militaire-corps', 'c5', { nom: 'Cne Brigade Deux', grade: 'Capitaine', role: 'Brigade 2nd cycle', tier: 'brigade-2nd-cycle', ordre: 2, badgeLabel: '2nd Cycle', badgeClass: 'badge-navy' })
await col('militaire-corps', 'c6', { nom: 'Chef Retraité SIM', tier: 'chef-retraite', ordre: 1 })
await col('militaire-corps', 'c7', { nom: 'Chef Gendarme SIM', tier: 'chef-gendarme', ordre: 1 })
await col('config', 'militaire', { stats: { exercices: 3, heures: 2, ceremonies: 1 }, agenda: [{ date: '4 Avril SIM', tit: 'Agenda hérité SIM', desc: 'ancienne saisie' }] })
await col('militaire-chants', 'ch1', { titre: 'Chant PUBLIÉ SIM', categorie: 'Hymne', description: 'desc', paroles: 'Couplet un\nligne deux\n\nCouplet deux', audioUrl: 'https://exemple.test/chant.mp3', publie: true, ordre: 1 })
await col('militaire-chants', 'ch2', { titre: 'Chant BROUILLON SIM', paroles: 'secret', publie: false, ordre: 2 })
await col('militaire-valeurs', 'v1', { titre: 'Valeur PUBLIÉE SIM', rubrique: 'valeur', contenu: 'Paragraphe un.\n\nParagraphe deux.', citation: 'Une citation SIM', citationAuteur: 'Auteur SIM', publie: true, ordre: 1 })
await col('militaire-valeurs', 'v2', { titre: 'Valeur BROUILLON SIM', rubrique: 'tradition', contenu: 'secret', publie: false })
await col('militaire-evenements', 'e1', { titre: 'Événement FUTUR SIM', dateIso: plus(20), heure: '08:30', lieu: 'Cour SIM', description: 'à venir', publie: true })
await col('militaire-evenements', 'e2', { titre: 'Événement PASSÉ SIM', dateIso: plus(-20), lieu: 'Cour SIM', publie: true })
await col('militaire-evenements', 'e3', { titre: 'Événement BROUILLON SIM', dateIso: plus(5), publie: false })
for (let i = 1; i <= 3; i++) await col('militaire-photos', 'p' + i, { url: 'assets/img/campus.jpg', legende: 'Photo SIM ' + i, album: i < 3 ? 'Album A' : 'Album B', contexte: 'Ctx ' + i, publie: true, ordre: i })
await col('militaire-photos', 'p4', { url: 'assets/img/campus.jpg', legende: 'Photo BROUILLON SIM', album: 'Album A', publie: false, ordre: 4 })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
const stuUid = await createAccount('eleve@sim.test', PW, 'eleve', { nom: 'Élève SIM' })
await db.collection('students').doc(stuUid).set({ uid: stuUid, actif: true, classe: 'Terminale S2', nom: 'SIM' })
await createAccount('prof@sim.test', PW, 'prof', { nom: 'Prof SIM', classes: [] })

let dlg = 'accept'
const browser = await chromium.launch({ executablePath: process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('dialog', (d) => dlg === 'accept' ? d.accept() : d.dismiss())
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && typeof milOnShow === 'function', null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation-duration: .01s !important; transition-duration: .01s !important }' })
  return page
}
const until = (page, fn, arg, ms = 30000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const hit = (page, sel) => page.locator(sel).first().evaluate((el) => el.click())
const visible = (page, sel) => page.locator(sel).first().isVisible().catch(() => false)
const count = (page, sel) => page.locator(sel).count()
const txt = async (page, sel) => (await page.locator(sel).first().innerText().catch(() => ''))
const fsDocs = async (c) => (await db.collection(c).get()).docs.map((d) => ({ id: d.id, ...d.data() }))
const waitFs = async (c, pred, ms = 8000) => { const t = Date.now(); for (;;) { const l = await fsDocs(c); if (pred(l) || Date.now() - t > ms) return l; await new Promise((r) => setTimeout(r, 150)) } }
const goMil = async (page) => { await page.evaluate(() => showPage('militaire', null)); await until(page, () => document.getElementById('mil-dash') && document.getElementById('mil-dash').children.length > 0) }
const tile = async (page, k) => { await hit(page, `#mil-t-${k}`); await page.waitForTimeout(150) }
const dashReady = (page) => until(page, () => document.getElementById('adm-dash').style.display === 'block', null, 90000)
async function login(page, mode, email, secret) {
  await page.evaluate((m) => setMode(m), mode)
  await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn')
}
const panel = async (page, label) => { await page.click(`.sb-link:has-text("${label}")`); await page.waitForTimeout(700) }
const rowState = (page, title, cls) => until(page, ([t, c]) => [...document.querySelectorAll('#mad-list tbody tr')].some((r) => r.innerText.includes(t) && !!r.querySelector('.mad-badge.' + c)), [title, cls], 10000)
const listReady = (page) => until(page, () => !!document.querySelector('#mad-list .p-tbl, #mad-list .p-alert') && !document.querySelector('#mad-list .mad-spin'), null, 30000)

/* ═════════════ A. Public ═════════════ */
console.log('[A] Visiteur — dashboard de la page Militaire')
const pub = await open()
await goMil(pub)
ok(await count(pub, '.md-tile') === 6, 'six panneaux (tuiles) affichés')
const titles = await pub.$$eval('.md-tile .md-tile-t', (e) => e.map((x) => x.innerText))
ok(['Organigramme militaire', 'Présentation du commandement', 'Chants militaires', 'Traditions et valeurs', 'Cérémonies et événements', 'Galerie militaire'].every((t) => titles.includes(t)), 'titres des six panneaux', titles.join(' | '))
ok(await count(pub, '.md-tile .md-tile-ic i') === 6 && (await count(pub, '.md-tile .md-tile-d')) === 6, 'chaque tuile a icône + description')
ok(await visible(pub, '#mil-p-organigramme') && !(await visible(pub, '#mil-p-chants')), 'organigramme ouvert par défaut, les autres panneaux masqués')
ok(await count(pub, '#mil-activites .mil-card') === 4, 'activités & programmes existants préservés')
ok(await txt(pub, '#mil-s3') !== '', 'chiffres clés existants préservés')

console.log('  — organigramme')
ok(await count(pub, '#corps-militaire-container [data-mid]') === 7, '7 membres issus de Firestore', String(await count(pub, '#corps-militaire-container [data-mid]')))
ok((await txt(pub, '.org-node.top')).includes('Col. Simulé Un'), 'le Colonel est au sommet')
const topY = await pub.locator('.org-node.top').first().evaluate((e) => e.getBoundingClientRect().top)
const cmdY = await pub.locator('[data-mid="c2"]').first().evaluate((e) => e.getBoundingClientRect().top)
const brigY = await pub.locator('[data-mid="c4"]').first().evaluate((e) => e.getBoundingClientRect().top)
ok(topY < cmdY && cmdY < brigY, 'hiérarchie verticale conservée (Colonel > Commandant > brigades)')
ok(await count(pub, '.org-link') >= 3 && await count(pub, '.org-row.multi .org-cell') >= 2, 'lignes de connexion et rangées de frères présentes')
ok(!(await pub.$$eval('.org-node img', (i) => i.some((x) => /Colonel\.jpg/.test(x.src)))), 'aucune photo d\'une autre personne utilisée comme substitut')
ok((await txt(pub, '[data-mid="c3"]')).includes('Information non communiquée'), 'poste vacant : champ vide géré proprement')
await pub.fill('#org-q', 'brigade deux'); await pub.waitForTimeout(150)
ok(await count(pub, '#corps-militaire-container .org-node.hit') === 1 && await count(pub, '#corps-militaire-container .org-node.dim') >= 3, 'recherche : correspondance mise en évidence, autres atténuées')
await pub.fill('#org-q', 'chef gendarme'); await pub.waitForTimeout(150)
ok(await pub.locator('details.org-sub-d').nth(1).evaluate((d) => d.open), 'recherche : la liste repliée contenant le résultat s\'ouvre')
await pub.fill('#org-q', '')
await hit(pub, '[data-mid="c1"]'); await pub.waitForTimeout(150)
ok(await visible(pub, '.md-modal .md-prof') && (await txt(pub, '.md-modal')).includes('Présentation institutionnelle du Colonel SIM'), 'clic sur une carte : profil avec présentation')
await pub.keyboard.press('Escape'); await pub.waitForTimeout(100)
ok(!(await visible(pub, '.md-modal')), 'Échap ferme le profil')
await hit(pub, '[data-mid="c2"]'); await pub.waitForTimeout(100)
ok((await txt(pub, '.md-modal')).includes('Aucune présentation'), 'profil sans biographie : message honnête, rien d\'inventé')
await pub.keyboard.press('Escape')

console.log('  — commandement')
await tile(pub, 'commandement')
ok(await visible(pub, '#mil-p-commandement') && !(await visible(pub, '#mil-p-organigramme')), 'navigation vers le panneau Commandement')
ok(await count(pub, '#mil-commandement .md-cmd') === 5, '5 profils de commandement (les chefs de classe n\'en font pas partie)', String(await count(pub, '#mil-commandement .md-cmd')))
ok((await txt(pub, '#mil-commandement .md-cmd')).includes('Col. Simulé Un'), 'ordre hiérarchique : le Colonel en premier')

console.log('  — chants')
await tile(pub, 'chants')
ok(await until(pub, () => document.querySelectorAll('#mil-chants .md-chant').length > 0), 'liste des chants chargée')
const chTitles = await pub.$$eval('#mil-chants .md-chant-t', (e) => e.map((x) => x.innerText))
ok(chTitles.length === 1 && chTitles[0] === 'Chant PUBLIÉ SIM', 'seuls les chants publiés sont listés', chTitles.join(','))
ok(!(await pub.content()).includes('BROUILLON SIM'), 'aucun contenu brouillon dans la page')
await pub.fill('#chant-q', 'zzz'); await pub.waitForTimeout(100)
ok(await visible(pub, '#mil-chants .md-state'), 'recherche sans résultat : état vide clair')
await pub.fill('#chant-q', 'ligne deux'); await pub.waitForTimeout(100)
ok(await count(pub, '#mil-chants .md-chant') === 1, 'recherche dans les paroles')
await hit(pub, '#mil-chants .md-chant'); await pub.waitForTimeout(100)
ok((await txt(pub, '.md-lyrics')).includes('Couplet deux'), 'fiche : paroles lues')
ok(await pub.locator('.md-fiche audio').getAttribute('src') === 'https://exemple.test/chant.mp3', 'lecteur audio relié au fichier')
ok(await count(pub, '.md-dl a[download]') === 1, 'lien de téléchargement présent uniquement parce qu\'un fichier existe')
await hit(pub, '[data-chant-back]'); await pub.waitForTimeout(100)
ok(await count(pub, '#mil-chants .md-chant') === 1, 'retour à la liste')

console.log('  — traditions et valeurs')
await tile(pub, 'valeurs'); await until(pub, () => document.querySelectorAll('#mil-valeurs .md-val').length > 0)
ok(await count(pub, '#mil-valeurs .md-val') === 1 && (await txt(pub, '#mil-valeurs')).includes('Valeur PUBLIÉE SIM') && !(await txt(pub, '#mil-valeurs')).includes('BROUILLON'), 'seul le contenu publié est affiché')
ok(await count(pub, '#mil-valeurs .md-val-body p') === 2 && await count(pub, '#mil-valeurs blockquote.md-quote') === 1, 'paragraphes structurés + citation')

console.log('  — cérémonies et événements')
await tile(pub, 'evenements'); await until(pub, () => document.querySelectorAll('#mil-evenements .md-ev').length > 0)
ok((await txt(pub, '#mil-evenements .md-ev-sec:not(.past)')).includes('Événement FUTUR SIM') && (await txt(pub, '#mil-evenements .md-ev-sec.past')).includes('Événement PASSÉ SIM'), 'à venir et passés distingués')
ok(!(await txt(pub, '#mil-evenements')).includes('BROUILLON'), 'événement brouillon invisible')
ok((await txt(pub, '#mil-evenements')).includes('08:30') && (await txt(pub, '#mil-evenements')).includes('Cour SIM'), 'heure et lieu affichés')
ok((await txt(pub, '#mil-agenda-wrap')).includes('Agenda hérité SIM'), 'agenda existant (config/militaire) préservé')

console.log('  — galerie')
await tile(pub, 'galerie'); await until(pub, () => document.querySelectorAll('#mil-galerie .md-ph').length > 0)
ok(await count(pub, '#mil-galerie .md-ph') === 3, '3 photos publiées (le brouillon est exclu)')
ok(await count(pub, '#mil-galerie .md-ph img[loading="lazy"]') === 3, 'chargement différé des images')
await hit(pub, '[data-album="Album B"]'); await pub.waitForTimeout(100)
ok(await count(pub, '#mil-galerie .md-ph') === 1, 'filtre par album')
await hit(pub, '[data-album=""]'); await pub.waitForTimeout(100)
await hit(pub, '#mil-galerie [data-ph="0"]'); await pub.waitForTimeout(150)
ok(await visible(pub, '.md-lb #md-lb-img') && (await txt(pub, '#md-lb-cap')) === 'Photo SIM 1', 'visionneuse : photo ouverte avec légende')
await pub.keyboard.press('ArrowRight'); await pub.waitForTimeout(80)
ok((await txt(pub, '#md-lb-cap')) === 'Photo SIM 2' && (await txt(pub, '#md-lb-count')) === '2 / 3', 'navigation au clavier')
await hit(pub, '[data-lb="-1"]'); await pub.waitForTimeout(80)
ok((await txt(pub, '#md-lb-cap')) === 'Photo SIM 1', 'navigation par bouton')
await pub.keyboard.press('Escape'); await pub.waitForTimeout(80)
ok(!(await visible(pub, '.md-modal')), 'Échap ferme la visionneuse')

console.log('  — clavier')
await pub.focus('#mil-t-galerie'); await pub.keyboard.press('ArrowLeft'); await pub.waitForTimeout(100)
ok(await pub.evaluate(() => document.activeElement.id) === 'mil-t-evenements' && await visible(pub, '#mil-p-evenements'), 'flèches : navigation entre les onglets')
ok(await pub.evaluate(() => document.querySelectorAll('.md-tile[role="tab"]').length === 6 && !!document.querySelector('[role="tablist"]') && !!document.querySelector('[role="tabpanel"]')), 'rôles ARIA tablist / tab / tabpanel')

console.log('  — mobile')
for (const w of [375, 768]) {
  const m = await open({ width: w, height: 800 }); await goMil(m)
  const over = await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
  ok(over <= 1, `largeur ${w}px : aucun défilement horizontal de la page`, 'débordement ' + over)
  for (const k of ['organigramme', 'chants', 'galerie']) { await tile(m, k); await m.waitForTimeout(150) }
  ok(await m.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth) <= 1, `largeur ${w}px : panneaux ouverts sans débordement`)
  await m.context().close()
}
await pub.context().close()

/* ═════════════ B. Super Administrateur ═════════════ */
console.log('[B] Super Admin — gestion des contenus')
const adm = await open(); await login(adm, 'admin', SA.email, SA.pin)
ok(await dashReady(adm), 'connexion du Super Admin')
const menu = await adm.$$eval('.sb-link', (e) => e.map((x) => x.innerText.trim()))
ok(['Chants militaires', 'Traditions et valeurs', 'Cérémonies et événements', 'Galerie militaire'].every((l) => menu.some((m) => m.includes(l))), 'rubriques ajoutées au menu de l\'espace Administration existant (pas de second espace)')

console.log('  — chants')
await panel(adm, 'Chants militaires'); ok(await listReady(adm), 'liste chargée (brouillons compris)')
ok(await count(adm, '#mad-list tbody tr') === 2, 'brouillons et publiés visibles pour l\'administrateur')
await hit(adm, 'button:has-text("Nouveau chant")'); await adm.waitForTimeout(300)
await hit(adm, '#mad-save'); await adm.waitForTimeout(200)
ok((await fsDocs('militaire-chants')).length === 2, 'validation : titre et paroles obligatoires, rien n\'est écrit')
await adm.fill('#mad-f-titre', 'Chant ADMIN SIM'); await adm.fill('#mad-f-paroles', 'a'); await adm.fill('#mad-f-audioUrl', 'javascript:alert(1)')
await hit(adm, '#mad-save'); await adm.waitForTimeout(200)
ok((await fsDocs('militaire-chants')).length === 2, 'validation : lien javascript: refusé')
await adm.fill('#mad-f-audioUrl', '')
const dir = mkdtempSync(path.join(tmpdir(), 'mil-'))
writeFileSync(path.join(dir, 'paroles.txt'), 'Première ligne éàç\nDeuxième ligne\n\nCouplet 2', 'utf8')
adm.once('dialog', () => {})
await adm.locator('input[type=file]').setInputFiles(path.join(dir, 'paroles.txt')); await adm.waitForTimeout(400)
ok((await adm.inputValue('#mad-f-paroles')).includes('Première ligne éàç'), 'import d\'un fichier .txt dans l\'éditeur de paroles (accents conservés)')
writeFileSync(path.join(dir, 'x.pdf'), '%PDF-1.4', 'utf8')
await adm.locator('input[type=file]').setInputFiles(path.join(dir, 'x.pdf')); await adm.waitForTimeout(200)
ok((await adm.inputValue('#mad-f-paroles')).includes('Première ligne'), 'un fichier non texte est refusé sans effacer les paroles')
await hit(adm, '#mad-form button:has-text("Aperçu")'); await until(adm, () => !!document.querySelector('.md-modal'), null, 5000)
ok(await visible(adm, '.md-modal') && (await txt(adm, '.md-modal')).includes('brouillon, invisible du public'), 'aperçu avant publication', 'modale=' + await adm.locator('.md-modal').count() + ' toast=' + await txt(adm, '#toast'))
await adm.keyboard.press('Escape')
await hit(adm, '#mad-save')
await rowState(adm, 'Chant ADMIN SIM', 'brouillon')
let chants = await waitFs('militaire-chants', (l) => l.some((c) => c.titre === 'Chant ADMIN SIM')), cNew = chants.find((c) => c.titre === 'Chant ADMIN SIM')
ok(!!cNew && cNew.publie === false && cNew.createdAt, 'enregistré en BROUILLON dans Firestore (réel)', JSON.stringify(cNew))
ok(await until(adm, () => !!document.querySelector('#mad-list tr .mad-badge.brouillon'), null, 8000) && (await adm.locator('#mad-list tr:has-text("Chant ADMIN SIM") .mad-badge.brouillon').count()) > 0, 'statut « Brouillon » affiché')
await hit(adm, '#mad-list tr:has-text("Chant ADMIN SIM") button:has-text("Publier")')
await rowState(adm, 'Chant ADMIN SIM', 'pub')
ok((await waitFs('militaire-chants', (l) => l.some((c) => c.titre === 'Chant ADMIN SIM' && c.publie === true))).some((c) => c.titre === 'Chant ADMIN SIM' && c.publie === true), 'publication enregistrée')
await hit(adm, '#mad-list tr:has-text("Chant ADMIN SIM") button:has-text("Modifier")'); await adm.waitForTimeout(300)
ok(await adm.isChecked('#mad-f-publie'), 'le formulaire de modification reflète l\'état publié')
await adm.fill('#mad-f-titre', 'Chant ADMIN SIM modifié'); await hit(adm, '#mad-save')
await rowState(adm, 'Chant ADMIN SIM modifié', 'pub')
ok((await waitFs('militaire-chants', (l) => l.some((c) => c.titre === 'Chant ADMIN SIM modifié'))).some((c) => c.titre === 'Chant ADMIN SIM modifié' && c.publie === true), 'modification enregistrée')
await hit(adm, '#mad-list tr:has-text("Chant ADMIN SIM modifié") button:has-text("Dépublier")')
await rowState(adm, 'Chant ADMIN SIM modifié', 'brouillon')
ok((await waitFs('militaire-chants', (l) => l.some((c) => c.titre === 'Chant ADMIN SIM modifié' && c.publie === false))).some((c) => c.titre === 'Chant ADMIN SIM modifié' && c.publie === false), 'dépublication enregistrée')
dlg = 'dismiss'
await hit(adm, '#mad-list tr:has-text("Chant ADMIN SIM modifié") button.btn-d'); await adm.waitForTimeout(500)
ok((await fsDocs('militaire-chants')).some((c) => c.titre === 'Chant ADMIN SIM modifié'), 'suppression annulée : rien n\'est supprimé')
dlg = 'accept'
await hit(adm, '#mad-list tr:has-text("Chant ADMIN SIM modifié") button.btn-d')
ok(!(await waitFs('militaire-chants', (l) => !l.some((c) => c.titre.startsWith('Chant ADMIN SIM')))).some((c) => c.titre.startsWith('Chant ADMIN SIM')), 'suppression confirmée : document supprimé de Firestore')

console.log('  — traditions et valeurs')
await panel(adm, 'Traditions et valeurs'); await listReady(adm)
await hit(adm, 'button:has-text("Nouvel article")'); await adm.waitForTimeout(300)
await adm.fill('#mad-f-titre', 'Article ADMIN SIM'); await adm.selectOption('#mad-f-rubrique', 'principe'); await adm.fill('#mad-f-contenu', 'Un.\n\nDeux.')
await adm.check('#mad-f-publie'); await hit(adm, '#mad-save')
const va = (await waitFs('militaire-valeurs', (l) => l.some((v) => v.titre === 'Article ADMIN SIM'))).find((v) => v.titre === 'Article ADMIN SIM')
ok(!!va && va.rubrique === 'principe' && va.publie === true, 'article créé et publié', JSON.stringify(va))

console.log('  — cérémonies et événements')
await panel(adm, 'Cérémonies et événements'); await listReady(adm)
await hit(adm, 'button:has-text("Nouvel événement")'); await adm.waitForTimeout(300)
await adm.fill('#mad-f-titre', 'Événement ADMIN SIM'); await adm.fill('#mad-f-dateIso', plus(9)); await adm.fill('#mad-f-heure', '07:45'); await adm.fill('#mad-f-lieu', 'Lieu ADMIN')
await adm.check('#mad-f-publie'); await hit(adm, '#mad-save')
const ev = (await waitFs('militaire-evenements', (l) => l.some((v) => v.titre === 'Événement ADMIN SIM'))).find((v) => v.titre === 'Événement ADMIN SIM')
ok(!!ev && ev.dateIso === plus(9) && ev.heure === '07:45' && ev.publie === true, 'événement créé et publié', JSON.stringify(ev))

console.log('  — galerie')
await panel(adm, 'Galerie militaire'); await listReady(adm)
await hit(adm, 'button:has-text("Nouvelle photo")'); await adm.waitForTimeout(300)
await adm.fill('#mad-f-url', 'file:///C:/secret.jpg'); await hit(adm, '#mad-save'); await adm.waitForTimeout(200)
ok(!(await fsDocs('militaire-photos')).some((p) => /file:/.test(p.url)), 'validation : lien file:// refusé')
await adm.fill('#mad-f-url', 'assets/img/nos élèves.jpeg'); await adm.fill('#mad-f-legende', 'Légende ADMIN SIM'); await adm.fill('#mad-f-album', 'Album ADMIN'); await adm.check('#mad-f-publie')
await hit(adm, '#mad-save')
ok((await waitFs('militaire-photos', (l) => l.some((p) => p.legende === 'Légende ADMIN SIM'))).some((p) => p.legende === 'Légende ADMIN SIM' && p.album === 'Album ADMIN' && p.publie === true && p.url === 'assets/img/nos élèves.jpeg'), 'photo créée (chemin du site avec espaces et accents accepté)')
ok(await until(adm, () => [...document.querySelectorAll('#mad-list .mad-alb .p-stat')].some((e) => e.innerText.includes('Album ADMIN') && e.innerText.includes('1 publiée')), null, 10000), 'album listé avec son décompte')
await hit(adm, '#mad-list .p-stat:has-text("Album ADMIN") button:has-text("Dépublier tout")')
await until(adm, () => [...document.querySelectorAll('#mad-list .mad-alb .p-stat')].some((e) => e.innerText.includes('Album ADMIN') && e.innerText.includes('0 publiée')), null, 10000)
ok((await waitFs('militaire-photos', (l) => l.some((p) => p.album === 'Album ADMIN' && p.publie === false))).find((p) => p.album === 'Album ADMIN').publie === false, 'album dépublié en un geste')
await hit(adm, '#mad-list .p-stat:has-text("Album ADMIN") button.btn-d')
ok(!(await waitFs('militaire-photos', (l) => !l.some((p) => p.album === 'Album ADMIN'))).some((p) => p.album === 'Album ADMIN'), 'album supprimé après confirmation')

console.log('  — commandement (corps militaire existant)')
await panel(adm, 'Corps militaire'); await adm.waitForTimeout(500)
await hit(adm, 'tr:has-text("Cdt Simulé Deux") button:has-text("Modifier")'); await adm.waitForTimeout(300)
ok((await adm.inputValue('#f-mc-nom')) === 'Cdt Simulé Deux', 'le formulaire se remplit avec le membre choisi')
await adm.fill('#f-mc-desc', 'Biographie ajoutée SIM'); await hit(adm, '#mc-save')
await waitFs('militaire-corps', (l) => l.some((c) => c.id === 'c2' && c.description === 'Biographie ajoutée SIM'))
ok((await db.collection('militaire-corps').doc('c2').get()).data().description === 'Biographie ajoutée SIM', 'modification d\'un membre enregistrée')
ok((await db.collection('militaire-corps').doc('c2').get()).data().grade === 'Commandant', 'les autres champs sont conservés')
// Régression : « Modifier » puis « Annuler » puis « Ajouter » doit CRÉER un membre, pas écraser celui qu'on avait ouvert
await panel(adm, 'Corps militaire'); await adm.waitForTimeout(400)
await hit(adm, 'tr:has-text("Cdt Simulé Deux") button:has-text("Modifier")'); await adm.waitForTimeout(200)
await hit(adm, '#mc-cancel'); await adm.waitForTimeout(600)
await adm.fill('#f-mc-nom', 'Nouveau Membre SIM'); await adm.selectOption('#f-mc-tier', 'chef-gendarme'); await hit(adm, '#mc-save')
const cl = await waitFs('militaire-corps', (l) => l.some((c) => c.nom === 'Nouveau Membre SIM'))
ok(cl.some((c) => c.nom === 'Nouveau Membre SIM') && cl.find((c) => c.id === 'c2').nom === 'Cdt Simulé Deux', 'après « Annuler », « Ajouter » crée un nouveau membre sans écraser l\'ancien')
ok(!cl.find((c) => c.nom === 'Nouveau Membre SIM').photo, 'sans photo saisie, aucune photo par défaut n\'est enregistrée')

console.log('  — la page publique reflète la publication')
const pub2 = await open(); await goMil(pub2); await tile(pub2, 'valeurs'); await until(pub2, () => document.querySelectorAll('#mil-valeurs .md-val').length > 1)
ok((await txt(pub2, '#mil-valeurs')).includes('Article ADMIN SIM'), 'contenu publié par l\'administrateur visible du public')
await tile(pub2, 'evenements'); await until(pub2, () => document.querySelectorAll('#mil-evenements .md-ev').length > 2)
ok((await txt(pub2, '#mil-evenements')).includes('Événement ADMIN SIM'), 'événement publié visible du public')
await pub2.context().close()

/* ═════════════ C. Administration ═════════════ */
console.log('[C] Rôle « administration »')
const ad = await open(); await login(ad, 'admin', 'administration@sim.test', PW)
ok(await dashReady(ad), 'connexion de l\'Administration')
await panel(ad, 'Chants militaires'); ok(await listReady(ad), 'liste chargée')
await hit(ad, 'button:has-text("Nouveau chant")'); await ad.waitForTimeout(300)
await ad.fill('#mad-f-titre', 'Chant PAR ADMINISTRATION SIM'); await ad.fill('#mad-f-paroles', 'texte'); await hit(ad, '#mad-save')
ok((await waitFs('militaire-chants', (l) => l.some((c) => c.titre === 'Chant PAR ADMINISTRATION SIM'))).some((c) => c.titre === 'Chant PAR ADMINISTRATION SIM'), 'l\'Administration peut créer un chant')

/* ═════════════ D. Accès refusés ═════════════ */
console.log('[D] Accès non autorisés (écriture directe contre les règles Firestore)')
const tryWrite = (page) => page.evaluate(async () => {
  const out = {}
  for (const c of ['militaire-chants', 'militaire-valeurs', 'militaire-evenements', 'militaire-photos']) {
    try { await db.collection(c).add({ titre: 'PIRATE', paroles: 'x', rubrique: 'valeur', contenu: 'x', dateIso: '2026-01-01', url: 'assets/x.jpg', publie: true }); out[c] = 'ECRIT' } catch (e) { out[c] = e.code }
    try { await db.collection(c).doc('ch1').delete(); out[c + ':del'] = 'SUPPRIME' } catch (e) { out[c + ':del'] = e.code }
  }
  return out
})
const noWrite = (o) => Object.values(o).every((v) => v === 'permission-denied')
const anon = await open()
ok(noWrite(await tryWrite(anon)), 'visiteur anonyme : aucune création ni suppression')
const draftRead = await anon.evaluate(async () => { try { await db.collection('militaire-chants').doc('ch2').get(); return 'LU' } catch (e) { return e.code } })
ok(draftRead === 'permission-denied', 'visiteur anonyme : lecture directe d\'un brouillon refusée')
const listAll = await anon.evaluate(async () => { try { await db.collection('militaire-chants').get(); return 'LU' } catch (e) { return e.code } })
ok(listAll === 'permission-denied', 'visiteur anonyme : liste complète (brouillons inclus) refusée')
const pubOnly = await anon.evaluate(async () => (await db.collection('militaire-chants').where('publie', '==', true).get()).size)
ok(pubOnly >= 1, 'visiteur anonyme : la requête « publiés » aboutit')
await anon.context().close()
for (const [lbl, mail, mode] of [['élève', 'eleve@sim.test', 'eleve'], ['professeur', 'prof@sim.test', 'admin']]) {
  const p = await open(); await p.evaluate((m) => setMode(m), mode)
  await p.evaluate(([e, pw]) => firebase.auth().signInWithEmailAndPassword(e, pw), [mail, PW]); await p.waitForTimeout(800)
  ok(noWrite(await tryWrite(p)), `${lbl} connecté : aucune création ni suppression`)
  await p.context().close()
}
const intact = await fsDocs('militaire-chants')
ok(!intact.some((c) => c.titre === 'PIRATE') && intact.some((c) => c.id === 'ch1'), 'aucune donnée altérée par les tentatives')

ok(errors.filter((e) => !/Firebase|network|gstatic|Failed to load/i.test(e)).length === 0, 'aucune erreur JavaScript dans la console', errors.join(' | '))
await browser.close()
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
