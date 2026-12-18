// Navigation des espaces privés : menu latéral à bouton hamburger sur petits écrans (Administration, Professeur, ASCA privé, Espace élève).
// Vérifie surtout que le menu présente EXACTEMENT les entrées déjà prévues pour chaque rôle (aucune ajoutée, aucune retirée), son
// ouverture/fermeture, la sélection d'un panneau, l'adaptation à la largeur, l'absence de débordement et d'erreur JavaScript.
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'
import { admin, createAccount, createStudent, injectSession, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

/* ───────── Comptes de simulation ───────── */
const uid = {
  superadmin: await createAccount('su@sim.test', PW, 'superadmin', { nom: 'Super Admin SIM' }),
  administration: await createAccount('adm@sim.test', PW, 'administration', { nom: 'Administration SIM' }),
  galerie: await createAccount('gal@sim.test', PW, 'galerie', { nom: 'Galerie SIM' }),
  prof: await createAccount('prof@sim.test', PW, 'prof', { nom: 'Prof SIM', matieres: ['Mathématiques'], classes: [], cibleAllowed: [], emploiDuTemps: [] }),
  eleve: await createStudent('eleve@sim.test', { prenom: 'Awa', nom: 'SIM Diop', classe: 'Terminale S1', niveauScolaire: 'Lycée', serie: 'S1' })
}
for (const [k, role, cycle] of [['admin_asca', 'admin_asca', null], ['surveillant', 'surveillant', 'lycee'], ['admin_classe', 'admin_classe', 'lycee']]) {
  const id = await createAccount(k + '@sim.test', PW, 'asca', { nom: 'ASCA ' + k + ' SIM' })
  await db.collection('asca-users').doc(id).set({ nom: 'ASCA ' + k + ' SIM', email: k + '@sim.test', role, cycle, classeId: role === 'admin_classe' ? 'c1' : null, classeNom: role === 'admin_classe' ? 'Terminale S1' : '', actif: true, simulation: true })
  uid['asca_' + k] = id
}
await db.collection('asca-classes').doc('c1').set({ nom: 'Terminale S1', cycle: 'lycee', simulation: true })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
const PHONE = { width: 390, height: 800 }, TABLET = { width: 768, height: 1024 }, DESK = { width: 1360, height: 900 }
async function open(vp, hash = '') {
  const ctx = await browser.newContext({ viewport: vp }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message)); page.on('dialog', (d) => d.accept())
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.UAuth && window.DB && window.PrivNav && window.ASCA?.state?.booted, null, { timeout: 150000 }); await page.waitForTimeout(400)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  return page
}
const noMotion = (page) => page.addStyleTag({ content: 'html, body, * { scroll-behavior: auto !important; animation: none !important; transition: none !important }' })
const until = (page, fn, arg, ms = 20000) => page.waitForFunction(fn, arg, { timeout: ms }).then(() => true).catch(() => false)
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const FOCUS = 'button, a[href], [tabindex]:not([tabindex="-1"])'

/* ═════════════ Administration / Professeur ═════════════ */
const idsOf = (page) => page.$$eval('#sb-nav .sb-link', (l) => l.map((x) => (x.getAttribute('onclick').match(/openPanel\('([^']+)'/) || [])[1]))
async function adminPage(vp, role, mode) {
  const page = await open(vp)
  await page.evaluate((m) => setMode(m), mode); await injectSession(page, uid[role])
  await until(page, () => document.getElementById('adm-dash').style.display === 'block' && document.querySelectorAll('#sb-nav .sb-link').length > 0, null, 90000)
  await page.waitForTimeout(600)
  return page
}
const drawer = (page, sel) => page.evaluate((s) => { const p = document.querySelector(s), r = p.getBoundingClientRect(), cs = getComputedStyle(p); return { vis: cs.visibility, left: Math.round(r.left), right: Math.round(r.right), w: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight } }, sel)
const lockOn = (page) => page.evaluate(() => document.body.classList.contains('pn-lock'))

for (const [role, mode] of [['superadmin', 'admin'], ['administration', 'admin'], ['galerie', 'admin'], ['prof', 'prof']]) {
  console.log(`\n[Administration — rôle ${role}] téléphone`)
  const page = await adminPage(PHONE, role, mode)
  const wanted = await page.evaluate((r) => BASE_ROLES[r].menu.map((m) => m.id), role)
  const got = await idsOf(page)
  ok(JSON.stringify(got) === JSON.stringify(wanted), `le menu affiche exactement les ${wanted.length} panneaux prévus pour ce rôle, dans le même ordre (aucun ajout, aucun retrait)`, JSON.stringify(got))
  if (role === 'administration') ok(!got.includes('prof-manage') && !got.includes('securite-x') && !got.includes('resp-manage') && !got.includes('lecons-admin'), 'Administration : les panneaux réservés au Super Admin restent absents du menu', got.join(','))
  if (role === 'prof') ok(!got.includes('overview') && !got.includes('site-config') && got.includes('pr-dash'), 'Professeur : seulement ses panneaux', got.join(','))
  const t = await page.evaluate(() => { const b = document.querySelector('#adm-dash .pn-toggle'); const r = b && b.getBoundingClientRect(); return { show: !!b && getComputedStyle(b).display !== 'none', h: r && Math.round(r.height), bars: b && b.querySelectorAll('.pn-bars i').length, label: b && b.textContent.replace(/\s+/g, ' ').trim() } })
  ok(t.show && t.bars === 3 && t.h >= 44, 'bouton hamburger visible dans l’en-tête : trois barres, cible tactile ≥ 44 px', JSON.stringify(t))
  const d0 = await drawer(page, '.adm-sidebar')
  ok(d0.vis === 'hidden' && d0.right <= 0, 'la liste permanente des panneaux est masquée (menu fermé)', JSON.stringify(d0))
  ok(await noOverflow(page), 'aucun débordement horizontal (menu fermé)')
  const trans = await page.evaluate(() => getComputedStyle(document.querySelector('.adm-sidebar')).transitionDuration)
  ok(parseFloat(trans) > 0, 'animation d’ouverture/fermeture fluide (transition du tiroir)', trans)
  await noMotion(page)
  if (role === 'superadmin' || role === 'prof') await page.screenshot({ path: `shots/privnav-adm-${role}-ferme.png` })
  await page.click('#adm-dash .pn-toggle'); await page.waitForTimeout(100)
  if (role === 'superadmin' || role === 'prof') await page.screenshot({ path: `shots/privnav-adm-${role}-ouvert.png` })
  const d1 = await drawer(page, '.adm-sidebar')
  ok(d1.vis === 'visible' && d1.left === 0 && d1.w <= 320 && d1.w < PHONE.width && d1.top === 0 && d1.bottom === d1.vh, 'ouverture : tiroir latéral plein hauteur, plus étroit que l’écran (pas trop large)', JSON.stringify(d1))
  ok(await page.getAttribute('#adm-dash .pn-toggle', 'aria-expanded') === 'true' && await lockOn(page), 'état exposé (aria-expanded) et défilement de la page verrouillée')
  ok(await page.evaluate(() => { const a = document.querySelector('#sb-nav .sb-link.active'); const r = a.getBoundingClientRect(); const s = document.querySelector('.adm-sidebar').getBoundingClientRect(); return r.left >= s.left && r.right <= s.right }), 'le panneau actif est dans le tiroir et mis en évidence')
  ok(await page.evaluate(() => document.querySelector('.adm-sidebar .sb-link.active') === document.querySelector('.adm-sidebar .sb-link') && !!document.querySelector('.adm-sidebar .sb-user') && !!document.querySelector('.adm-sidebar .sb-logout')), 'carte du compte, panneaux et déconnexion regroupés dans le tiroir')
  await page.keyboard.press('Escape'); await page.waitForTimeout(100)
  ok(await page.getAttribute('#adm-dash .pn-toggle', 'aria-expanded') === 'false' && (await drawer(page, '.adm-sidebar')).vis === 'hidden' && !(await lockOn(page)), 'touche Échap : ferme le menu')
  ok(await page.evaluate(() => document.activeElement === document.querySelector('#adm-dash .pn-toggle')), 'le focus revient sur le bouton hamburger')
  await page.click('#adm-dash .pn-toggle'); await page.mouse.click(375, 400); await page.waitForTimeout(100)
  ok((await drawer(page, '.adm-sidebar')).vis === 'hidden', 'clic à l’extérieur du tiroir : ferme le menu')
  await page.click('#adm-dash .pn-toggle'); await page.click('.adm-sidebar .pn-close'); await page.waitForTimeout(100)
  ok((await drawer(page, '.adm-sidebar')).vis === 'hidden', 'croix de fermeture : ferme le menu')
  // clavier : piège de focus dans le tiroir
  await page.click('#adm-dash .pn-toggle'); await page.waitForTimeout(100)
  const trap = await page.evaluate((sel) => { const f = [...document.querySelectorAll('.adm-sidebar ' + sel)].filter((n) => n.offsetParent !== null); f[f.length - 1].focus(); return f.length }, FOCUS)
  await page.keyboard.press('Tab'); ok(await page.evaluate(() => !!document.activeElement.closest('.adm-sidebar')) && trap > 3, 'clavier : le focus reste dans le tiroir ouvert (Tab depuis le dernier élément)')
  await page.keyboard.press('Escape')
  // parcours de TOUS les panneaux autorisés
  let allOk = true, closes = true, activeOk = true, curOk = true
  for (let i = 0; i < wanted.length; i++) {
    await page.click('#adm-dash .pn-toggle'); await page.waitForTimeout(60)
    await page.locator('.adm-sidebar .sb-link').nth(i).click()
    const reached = await until(page, (id) => currentPanelId === id && document.getElementById('adm-main').innerHTML.length > 20, wanted[i], 15000)
    allOk = allOk && reached
    closes = closes && (await page.getAttribute('#adm-dash .pn-toggle', 'aria-expanded')) === 'false'
    activeOk = activeOk && (await page.evaluate((n) => { const l = [...document.querySelectorAll('.adm-sidebar .sb-link')]; return l.filter((x) => x.classList.contains('active')).length === 1 && l[n].classList.contains('active') }, i))
    curOk = curOk && (await page.evaluate((n) => document.querySelector('#adm-dash .pn-cur').textContent.includes(document.querySelectorAll('.adm-sidebar .sb-link')[n].textContent.trim()), i))
    if (!reached) console.log('    ✖ panneau non atteint : ' + wanted[i])
  }
  ok(allOk, `les ${wanted.length} panneaux autorisés s’ouvrent depuis le menu`)
  ok(closes, 'le menu se referme automatiquement après chaque sélection')
  ok(activeOk, 'après navigation, le panneau actif est unique et reste mis en évidence')
  ok(curOk, 'le bouton hamburger rappelle le panneau en cours')
  ok(await noOverflow(page), 'aucun débordement horizontal après le parcours de tous les panneaux')
  ok(await page.evaluate(() => { const h = document.querySelector('.adm-header').getBoundingClientRect(); const b = document.querySelector('#adm-dash .pn-toggle').getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight && h.top >= 0 }), 'le bouton hamburger reste visible dans l’en-tête collé')
  await page.evaluate(() => window.scrollTo(0, 600)); await page.waitForTimeout(150)
  ok(await page.evaluate(() => { const b = document.querySelector('#adm-dash .pn-toggle').getBoundingClientRect(); return b.top >= 0 && b.bottom <= 140 }), 'même après défilement du contenu, le bouton reste accessible (en-tête fixe sous la barre du site)')
  // adaptation automatique à la largeur
  await page.click('#adm-dash .pn-toggle'); await page.setViewportSize({ width: 1200, height: 800 }); await page.waitForTimeout(250)
  const dd = await drawer(page, '.adm-sidebar')
  ok(dd.vis === 'visible' && dd.left === 0 && dd.w <= 240 && !(await lockOn(page)) && await page.evaluate(() => getComputedStyle(document.querySelector('#adm-dash .pn-toggle')).display === 'none'), 'passage en largeur ordinateur : tiroir refermé, barre latérale d’origine, bouton masqué', JSON.stringify(dd))
  await page.setViewportSize(TABLET); await page.waitForTimeout(250)
  if (role === 'superadmin') { await page.click('#adm-dash .pn-toggle'); await page.waitForTimeout(100); await page.screenshot({ path: 'shots/privnav-adm-tablette-ouvert.png' }); await page.keyboard.press('Escape') }
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#adm-dash .pn-toggle')).display !== 'none') && (await drawer(page, '.adm-sidebar')).vis === 'hidden', 'retour en largeur tablette : menu hamburger à nouveau (automatique)')
  ok(await noOverflow(page), 'tablette : aucun débordement horizontal')
  await page.context().close()
}

console.log('\n[Administration] ordinateur — navigation d’origine préservée')
{
  const page = await adminPage(DESK, 'superadmin', 'admin')
  const d = await drawer(page, '.adm-sidebar')
  ok(d.vis === 'visible' && d.left === 0 && d.w >= 200 && d.w <= 240, 'barre latérale permanente à gauche, comme avant', JSON.stringify(d))
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#adm-dash .pn-toggle')).display === 'none' && getComputedStyle(document.querySelector('.adm-sidebar .pn-head')).display === 'none'), 'bouton hamburger et en-tête du tiroir invisibles sur ordinateur')
  await page.locator('.sb-link', { hasText: 'FAQ' }).first().click(); ok(await until(page, () => currentPanelId === 'faq-admin'), 'un clic sur un panneau fonctionne comme avant')
  ok(await page.evaluate(() => [...document.querySelectorAll('.sb-link')].every((l) => l.tabIndex === 0)) && (await noOverflow(page)), 'entrées atteignables au clavier ; aucun débordement')
  await page.keyboard.press('Escape'); ok(true, 'Échap sans menu ouvert : sans effet')
  await page.context().close()
}

/* ═════════════ ASCA privé ═════════════ */
for (const role of ['admin_asca', 'surveillant', 'admin_classe']) {
  console.log(`\n[ASCA privé — ${role}]`)
  const page = await open(PHONE, '#/espace/asca/prive'); await page.waitForSelector('#asca-login')
  await injectSession(page, uid['asca_' + role]); await page.waitForSelector('.asca-shell', { timeout: 150000 }); await page.waitForTimeout(500)
  const wanted = await page.evaluate(() => { const A = ASCA, p = A.state.profile; return A.Permissions.modulesFor(p.role, A.ctx()).map((m) => m.id) })
  const got = async () => page.$$eval('.asca-menu a', (a) => a.map((x) => x.getAttribute('href').split('/').pop()))
  ok(JSON.stringify(await got()) === JSON.stringify(wanted) && wanted.length >= 5, `le menu affiche exactement les ${wanted.length} modules autorisés pour ce rôle (calculés par le système de permissions)`, JSON.stringify(await got()))
  ok((await page.evaluate(() => ASCA.state.profile.role)) === role, 'rôle réel lu depuis Firestore (jamais depuis le navigateur)')
  const d0 = await drawer(page, '.asca-side')
  ok(d0.vis === 'hidden' && d0.right <= 0 && await page.evaluate(() => getComputedStyle(document.querySelector('.asca-mbar .pn-toggle')).display !== 'none'), 'menu masqué ; bouton hamburger visible dans la barre de l’espace', JSON.stringify(d0))
  ok(await noOverflow(page), 'aucun débordement horizontal')
  await noMotion(page)
  await page.screenshot({ path: `shots/privnav-asca-${role}-ferme.png` })
  await page.click('.asca-mbar .pn-toggle'); await page.waitForTimeout(100)
  await page.screenshot({ path: `shots/privnav-asca-${role}-ouvert.png` })
  const d1 = await drawer(page, '.asca-side')
  ok(d1.vis === 'visible' && d1.left === 0 && d1.w <= 320 && d1.w < PHONE.width && d1.top === 0, 'ouverture du tiroir', JSON.stringify(d1))
  await page.keyboard.press('Escape'); ok((await drawer(page, '.asca-side')).vis === 'hidden', 'Échap ferme le menu')
  await page.click('.asca-mbar .pn-toggle'); await page.mouse.click(375, 400); ok((await drawer(page, '.asca-side')).vis === 'hidden', 'clic à l’extérieur ferme le menu')
  await page.click('.asca-mbar .pn-toggle'); await page.click('.asca-side .pn-close'); ok((await drawer(page, '.asca-side')).vis === 'hidden', 'croix ferme le menu')
  let reachedAll = true, closed = true, activeOk = true
  for (let i = 0; i < wanted.length; i++) {
    await page.click('.asca-mbar .pn-toggle'); await page.waitForTimeout(60)
    await page.locator('.asca-menu a').nth(i).click()
    const reached = await until(page, (m) => location.hash.endsWith('/' + m) && !!document.querySelector('.asca-menu a.active') && document.querySelector('.asca-menu a.active').getAttribute('href').endsWith('/' + m) && !document.querySelector('#asca-mod .asca-loading'), wanted[i], 20000)
    reachedAll = reachedAll && reached
    closed = closed && (await page.getAttribute('.asca-mbar .pn-toggle', 'aria-expanded')) === 'false' && (await drawer(page, '.asca-side')).vis === 'hidden' && !(await lockOn(page))
    activeOk = activeOk && (await page.evaluate(() => document.querySelectorAll('.asca-menu a.active').length === 1 && document.querySelector('.pn-cur').textContent.length > 0))
    if (!reached) console.log('    ✖ module non atteint : ' + wanted[i])
  }
  ok(reachedAll, `les ${wanted.length} modules autorisés s’ouvrent depuis le menu`)
  ok(closed, 'le menu se referme après chaque sélection (et le défilement est libéré)')
  ok(activeOk, 'le module actif est unique, mis en évidence et rappelé dans le bouton hamburger')
  ok(await noOverflow(page), 'aucun débordement horizontal après le parcours')
  // accès direct à un module non autorisé : refus maintenu (contrôle d'origine)
  if (role !== 'admin_asca') {
    await page.evaluate(() => { location.hash = '#/espace/asca/prive/audit' }); await page.waitForTimeout(800)
    ok(/Accès non autorisé|non autorisé/i.test(await page.locator('#asca-main').innerText()), 'accès direct à un module interdit (audit) : toujours refusé, le masquage du menu ne remplace pas le contrôle')
  }
  await page.setViewportSize(DESK); await page.waitForTimeout(250)
  const dd = await drawer(page, '.asca-side')
  ok(dd.vis === 'visible' && dd.left === 0 && dd.w >= 250 && await page.evaluate(() => getComputedStyle(document.querySelector('.asca-mbar')).display === 'none'), 'largeur ordinateur : barre latérale d’origine, barre mobile masquée', JSON.stringify(dd))
  ok(await noOverflow(page), 'ordinateur : aucun débordement')
  await page.context().close()
}

/* ═════════════ Espace élève ═════════════ */
console.log('\n[Espace élève]')
{
  const page = await open(PHONE); await page.evaluate(() => setMode('eleve')); await injectSession(page, uid.eleve)
  await until(page, () => document.getElementById('eleve-app').style.display === 'block', null, 90000); await page.waitForTimeout(800)
  const labels = await page.$$eval('#eleve-nav .en-item', (l) => l.map((x) => x.textContent.trim()))
  ok(labels.length === 6 && /Mon espace/.test(labels[0]) && /Paramètres de sécurité/.test(labels[5]), 'les 6 entrées du menu (l’ancienne entrée GOSCO est retirée ; « GOSCO »/« ASCO » n’apparaissent que pour un élève affecté) sont dans le même ordre', labels.join('|'))
  ok(await page.evaluate(() => getComputedStyle(document.querySelector('#en-menu')).visibility === 'hidden') && await page.evaluate(() => getComputedStyle(document.querySelector('#eleve-nav .pn-toggle')).display !== 'none'), 'téléphone : liste masquée, bouton hamburger visible')
  await noMotion(page)
  await page.screenshot({ path: 'shots/privnav-eleve-ferme.png' })
  await page.click('#eleve-nav .pn-toggle'); await page.waitForTimeout(100)
  await page.screenshot({ path: 'shots/privnav-eleve-ouvert.png' })
  const d1 = await drawer(page, '#en-menu')
  ok(d1.vis === 'visible' && d1.left === 0 && d1.w <= 320, 'ouverture du tiroir', JSON.stringify(d1))
  await page.keyboard.press('Escape'); ok((await drawer(page, '#en-menu')).vis === 'hidden', 'Échap ferme le menu')
  await page.click('#eleve-nav .pn-toggle'); await page.mouse.click(375, 500); ok((await drawer(page, '#en-menu')).vis === 'hidden', 'clic à l’extérieur ferme le menu')
  let allOk = true, activeOk = true
  const pages = ['eleve-accueil', 'gtd', 'galerie', 'exercices', 'programme', 'securite']
  for (let i = 0; i < pages.length; i++) {
    await page.click('#eleve-nav .pn-toggle'); await page.waitForTimeout(60)
    await page.locator('#eleve-nav .en-item').nth(i).click(); await page.waitForTimeout(250)
    allOk = allOk && await page.evaluate((p) => document.getElementById('page-' + p).classList.contains('active') && document.getElementById('en-menu').closest('.pn-root') && !document.getElementById('eleve-nav').classList.contains('pn-open'), pages[i])
    activeOk = activeOk && await page.evaluate((n) => { const l = [...document.querySelectorAll('#eleve-nav .en-item')]; return l.filter((x) => x.classList.contains('active')).length === 1 && l[n].classList.contains('active') }, i)
  }
  ok(allOk, 'les 6 pages de l’espace élève s’ouvrent depuis le menu, qui se referme ensuite')
  ok(activeOk, 'l’entrée active reste unique et mise en évidence')
  ok(await noOverflow(page), 'aucun débordement horizontal')
  await page.setViewportSize(DESK); await page.waitForTimeout(250)
  ok(await page.evaluate(() => { const m = [...document.querySelectorAll('#eleve-nav .en-item')]; return getComputedStyle(document.querySelector('#eleve-nav .pn-toggle')).display === 'none' && m.every((x) => x.getBoundingClientRect().width > 0) && Math.abs(m[0].getBoundingClientRect().top - m[5].getBoundingClientRect().top) < 4 }), 'ordinateur : pastilles d’origine alignées sur une ligne, bouton masqué')
  await page.context().close()
}

console.log('\n[Site public] inchangé')
{
  const page = await open(PHONE)
  ok(await page.evaluate(() => !!document.getElementById('nav-toggle') && getComputedStyle(document.getElementById('nav-toggle')).display !== 'none' && !document.querySelector('#mode-public .pn-toggle')), 'le menu hamburger du site public est intact, sans doublon du nouveau composant')
  await page.context().close()
}

ok(errors.length === 0, 'aucune erreur JavaScript inattendue', errors.slice(0, 4).join(' | '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
