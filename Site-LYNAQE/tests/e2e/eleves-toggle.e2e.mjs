// Panneau « Élèves » du Super Administrateur : la liste des comptes déjà créés est masquée par défaut (bouton Afficher / Masquer) pour que le
// formulaire de création reste immédiatement accessible. Affichage seul : aucune donnée n'est touchée.
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { admin, createAccount, PW } from './lib/accounts.mjs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const { db, auth } = admin()
await fetch('http://' + process.env.FIRESTORE_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/databases/(default)/documents', { method: 'DELETE' })
await fetch('http://' + process.env.FIREBASE_AUTH_EMULATOR_HOST + '/emulator/v1/projects/demo-lynaqe/accounts', { method: 'DELETE' })

const SA = { email: 'superadmin@sim.test', pin: '4821' }
await createAccount(SA.email, 'LYNAQE-PIN-' + SA.pin, 'superadmin', { nom: 'Super Admin SIM' })
await createAccount('administration@sim.test', PW, 'administration', { nom: 'Administration SIM' })
await db.collection('config').doc('scolarite').set({ niveaux: [{ nom: 'Terminale', series: ['S2'] }], classes: ['Terminale S2'], source: 'simulation' })

// 30 élèves existants : la liste est volontairement longue
const N = 30
const ids = []
for (let i = 1; i <= N; i++) {
  const n = String(i).padStart(2, '0')
  const uid = await createAccount(`eleve${n}@sim.test`, PW, 'eleve', { nom: `Eleve${n} Liste` })
  await db.collection('students').doc(uid).set({ uid, email: `eleve${n}@sim.test`, prenom: `Eleve${n}`, nom: 'Liste', classe: 'Terminale S2', serie: 'S2', niveau: 'Lycée', niveauScolaire: 'Terminale', actif: true, matricule: 'TG-' + n })
  ids.push(uid)
}
const snapshot = async () => { const s = await db.collection('students').get(), u = await db.collection('users').get(); return { s: s.size, u: u.size, a: (await auth.listUsers()).users.length } }
const before = await snapshot()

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
const loaded = (page) => until(page, () => window.CPT && CPT.loaded && !document.querySelector('#adm-main .loading-msg'), null, 40000)
async function login(page, mode, email, secret) {
  await page.evaluate((m) => setMode(m), mode)
  await page.fill('#al-user', email); await page.fill('#al-pass', secret); await hit(page, '#al-btn')
}
const panel = async (page, label) => { await page.evaluate((l) => { [...document.querySelectorAll('.sb-link')].find((e) => e.textContent.includes(l)).click() }, label); await page.waitForTimeout(700) }
const state = (page) => page.evaluate(() => {
  const box = document.getElementById('cpt-list'), btn = document.getElementById('cpt-toggle')
  const vis = (el) => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden'
  const form = document.getElementById('c-prenom'), r = form ? form.getBoundingClientRect() : null
  return {
    hasBox: !!box, boxVisible: vis(box), rowsInDom: document.querySelectorAll('#cpt-list tr[data-uid]').length, rowsVisible: [...document.querySelectorAll('#cpt-list tr[data-uid]')].filter(vis).length,
    searchVisible: vis(document.querySelector('.cpt-tools input')), btnText: btn ? btn.innerText.trim() : null, btnIcon: btn && btn.querySelector('i') ? btn.querySelector('i').className : null,
    expanded: btn ? btn.getAttribute('aria-expanded') : null, formVisible: vis(form), formTop: r ? Math.round(r.top) : null, vh: window.innerHeight, sub: (document.querySelector('.p-sub') || {}).innerText || '',
    btnTop: btn ? Math.round(btn.getBoundingClientRect().top) : null, bulkVisible: vis(document.getElementById('cpt-bulk-text')),
  }
})

/* ═════════════ A. Ouverture du panneau ═════════════ */
console.log('[A] Ouverture du panneau « Élèves » (Super Admin, ordinateur)')
const adm = await open(); await login(adm, 'admin', SA.email, SA.pin); ok(await dashReady(adm), 'connexion du Super Admin')
await panel(adm, 'Élèves'); ok(await loaded(adm), 'comptes chargés depuis Firebase')
let s = await state(adm)
ok(s.hasBox && !s.boxVisible && s.rowsVisible === 0, 'la liste est masquée par défaut', JSON.stringify(s))
ok(!s.searchVisible, 'la recherche est masquée avec la liste')
ok(s.rowsInDom === N, 'les ' + N + ' comptes sont bien chargés (présents dans la page, seulement masqués)', JSON.stringify(s.rowsInDom))
ok(s.btnText === 'Afficher les comptes créés' && /fa-eye$/.test(s.btnIcon) && s.expanded === 'false', 'bouton « Afficher les comptes créés » avec œil ouvert', JSON.stringify([s.btnText, s.btnIcon, s.expanded]))
ok(new RegExp('^' + N + ' compte').test(s.sub), 'le décompte « ' + N + ' compte(s) » reste affiché', s.sub)
ok(s.formVisible && s.formTop < s.vh, 'le formulaire de création est visible sans défilement', JSON.stringify([s.formTop, s.vh]))
ok(s.btnTop !== null && s.btnTop < 260, 'le bouton est tout en haut de la page', String(s.btnTop))
ok(s.bulkVisible || (await adm.locator('#cpt-bulk-text').count()) === 1, 'l’import CSV est toujours présent')

/* ═════════════ B. Afficher / masquer ═════════════ */
console.log('\n[B] Bouton Afficher / Masquer')
await adm.fill('#c-prenom', 'Saisie'); await adm.fill('#c-nom', 'EnCours')
await hit(adm, '#cpt-toggle'); s = await state(adm)
ok(s.boxVisible && s.rowsVisible === N && s.searchVisible, '1er clic : la liste complète apparaît (' + N + ' comptes) avec la recherche', JSON.stringify([s.boxVisible, s.rowsVisible]))
ok(s.btnText === 'Masquer les comptes créés' && /fa-eye-slash/.test(s.btnIcon) && s.expanded === 'true', 'bouton « Masquer les comptes créés » avec œil barré', JSON.stringify([s.btnText, s.btnIcon, s.expanded]))
ok(await adm.inputValue('#c-prenom') === 'Saisie' && await adm.inputValue('#c-nom') === 'EnCours', 'ce qui était saisi dans le formulaire est conservé (pas de rechargement)')
await hit(adm, '#cpt-toggle'); s = await state(adm)
ok(!s.boxVisible && s.rowsVisible === 0 && s.btnText === 'Afficher les comptes créés' && s.expanded === 'false', '2e clic : la liste est de nouveau masquée', JSON.stringify(s))
ok(await adm.inputValue('#c-prenom') === 'Saisie', 'saisie toujours conservée après le masquage')
await adm.fill('#c-prenom', ''); await adm.fill('#c-nom', '')
ok(JSON.stringify(await snapshot()) === JSON.stringify(before), 'aucune donnée modifiée par l’affichage / le masquage', JSON.stringify(await snapshot()))

/* ═════════════ C. Recherche et gestion dans la liste affichée ═════════════ */
console.log('\n[C] Recherche et gestion quand la liste est affichée')
await hit(adm, '#cpt-toggle')
await adm.fill('.cpt-tools input', 'Eleve07')
ok(await until(adm, () => document.querySelectorAll('#cpt-list tr[data-uid]').length === 1, null, 10000), 'la recherche filtre la liste (1 résultat pour « Eleve07 »)')
ok((await state(adm)).boxVisible, 'la liste reste affichée pendant la recherche')
await adm.locator('tr[data-uid]', { hasText: 'Eleve07' }).locator('button[title="Désactiver"]').click()
const u7 = await (async () => { for (let i = 0; i < 40; i++) { const d = (await db.collection('students').doc(ids[6]).get()).data(); if (d.actif === false) return d; await new Promise((r) => setTimeout(r, 400)) } return null })()
ok(!!u7, 'désactivation d’un compte depuis la liste (students.actif = false)')
await adm.locator('tr[data-uid]', { hasText: 'Eleve07' }).locator('button[title="Réactiver"]').click()
const u7b = await (async () => { for (let i = 0; i < 40; i++) { const d = (await db.collection('students').doc(ids[6]).get()).data(); if (d.actif === true) return d; await new Promise((r) => setTimeout(r, 400)) } return null })()
ok(!!u7b, 'réactivation')
await adm.locator('tr[data-uid]', { hasText: 'Eleve07' }).locator('button[title="Consulter"]').click()
ok(await until(adm, () => !!document.querySelector('.cpt-modal') && /Eleve07/.test(document.querySelector('.cpt-modal').innerText), null, 10000), 'la fiche « Consulter » s’ouvre')
await hit(adm, '.cpt-modal button.btn-s')
await adm.locator('tr[data-uid]', { hasText: 'Eleve07' }).locator('button[title="Modifier"]').click()
ok(await until(adm, () => /Modifier/.test((document.getElementById('cpt-form-title') || {}).innerText || '') && !!document.getElementById('c-classe'), null, 10000), '« Modifier » ouvre le formulaire d’édition')
await adm.fill('#c-classe', 'Terminale S1'); await hit(adm, '#cpt-go')
const ed = await (async () => { for (let i = 0; i < 40; i++) { const d = (await db.collection('students').doc(ids[6]).get()).data(); if (d.classe === 'Terminale S1') return d; await new Promise((r) => setTimeout(r, 400)) } return null })()
ok(!!ed, 'modification d’une fiche enregistrée')
await until(adm, () => /Créer/.test((document.getElementById('cpt-form-title') || {}).innerText || '') && !document.querySelector('#adm-main .loading-msg'), null, 30000)   // le panneau a fini de se redessiner
await adm.fill('.cpt-tools input', '')
ok(await until(adm, (n) => document.querySelectorAll('#cpt-list tr[data-uid]').length === n, N, 10000), 'recherche vidée : les ' + N + ' comptes sont de nouveau listés')
await db.collection('students').doc(ids[6]).set({ classe: 'Terminale S2' }, { merge: true })

/* ═════════════ D. Création avec la liste masquée ═════════════ */
console.log('\n[D] Création d’un compte avec la liste masquée')
await hit(adm, '#cpt-toggle'); ok(!(await state(adm)).boxVisible, 'liste masquée')
await adm.fill('#c-prenom', 'Nouveau'); await adm.fill('#c-nom', 'Compte'); await adm.fill('#c-email', 'nouveau@sim.test'); await adm.fill('#c-pass', 'Nouveau-Pass-2026'); await adm.fill('#c-matricule', 'TG-NEW'); await adm.fill('#c-classe', 'Terminale S2'); await adm.selectOption('#c-serie', 'S2')
await hit(adm, '#cpt-go')
const created = await until(adm, () => { const c = document.querySelector('.cpt-creds tbody tr:first-child .cpt-id'); return !!c && c.innerText === 'nouveau@sim.test' }, null, 60000)
ok(created, 'compte créé : adresse + mot de passe initial affichés', await adm.evaluate(() => (document.getElementById('cpt-err') || {}).innerText + ' | ' + (document.getElementById('cpt-form-title') || {}).innerText))
if (!created) { console.log(await adm.evaluate(() => document.getElementById('c-email') && document.getElementById('c-email').value)); await browser.close(); process.exit(1) }
const nu = await auth.getUserByEmail('nouveau@sim.test'), nuS = (await db.collection('students').doc(nu.uid).get()).data(), nuU = (await db.collection('users').doc(nu.uid).get()).data()
ok(nuU.role === 'eleve' && nuS.classe === 'Terminale S2' && nuS.actif === true, 'users/{uid} et students/{uid} créés comme avant', JSON.stringify(nuS))
s = await state(adm)
ok(!s.boxVisible && s.btnText === 'Afficher les comptes créés', 'après la création, la liste reste masquée', JSON.stringify([s.boxVisible, s.btnText]))
ok(new RegExp('^' + (N + 1) + ' compte').test(s.sub), 'le décompte passe à ' + (N + 1), s.sub)
await hit(adm, '#cpt-toggle'); s = await state(adm)
ok(s.rowsVisible === N + 1, 'liste affichée : les ' + N + ' comptes existants + le nouveau (' + (N + 1) + ')', String(s.rowsVisible))
ok(await adm.locator('tr[data-uid]', { hasText: 'Nouveau Compte' }).count() === 1, 'le nouveau compte figure dans la liste')
await adm.evaluate(() => { CPT.result = null; cptRefresh() })

/* ═════════════ E. Réouverture, autres panneaux ═════════════ */
console.log('\n[E] Réouverture du panneau et autres panneaux')
await panel(adm, 'Professeurs'); await loaded(adm)
ok(await adm.locator('#cpt-toggle').count() === 0 && await adm.locator('#cpt-list').count() === 0, 'panneau Professeurs : aucun bouton, aucun masquage (inchangé)')
await panel(adm, 'Administration et ASCA'); await loaded(adm)
ok(await adm.locator('#cpt-toggle').count() === 0 && await adm.locator('#cpt-list').count() === 0, 'panneau Administration et ASCA : inchangé')
await panel(adm, 'Élèves'); await loaded(adm); s = await state(adm)
ok(!s.boxVisible && s.btnText === 'Afficher les comptes créés', 'rouvert, le panneau Élèves est de nouveau masqué par défaut')
ok(JSON.stringify(await snapshot()) === JSON.stringify({ s: before.s + 1, u: before.u + 1, a: before.a + 1 }), 'seul le compte créé a été ajouté (aucune suppression ni autre modification)', JSON.stringify(await snapshot()))

/* ═════════════ F. Téléphone et tablette ═════════════ */
console.log('\n[F] Téléphone (390 px) et tablette (768 px)')
for (const vp of [{ width: 390, height: 800 }, { width: 768, height: 900 }]) {
  const m = await open(vp); await login(m, 'admin', SA.email, SA.pin); ok(await dashReady(m), `${vp.width} px — connexion`)
  await panel(m, 'Élèves'); await loaded(m); s = await state(m)
  ok(s.btnText === 'Afficher les comptes créés' && !s.boxVisible && s.formVisible, `${vp.width} px — bouton visible, liste masquée, formulaire présent`, JSON.stringify(s))
  const geo = await m.evaluate(() => { const b = document.getElementById('cpt-toggle').getBoundingClientRect(), W = window.innerWidth; return { inside: b.left >= 0 && b.right <= W + 1, noScroll: document.documentElement.scrollWidth <= W + 1, w: Math.round(b.width), h: Math.round(b.height) } })
  ok(geo.inside && geo.noScroll && geo.h >= 32, `${vp.width} px — bouton dans l’écran, sans débordement horizontal`, JSON.stringify(geo))
  await m.screenshot({ path: 'shots/eleves-toggle-masque-' + vp.width + '.png' }).catch(() => {})
  await hit(m, '#cpt-toggle'); s = await state(m)
  const geo2 = await m.evaluate(() => ({ noScroll: document.documentElement.scrollWidth <= window.innerWidth + 1 }))
  ok(s.boxVisible && s.rowsVisible === N + 1 && geo2.noScroll, `${vp.width} px — liste affichée (${N + 1} comptes), sans débordement de la page`, JSON.stringify([s.rowsVisible, geo2]))
  await m.screenshot({ path: 'shots/eleves-toggle-affiche-' + vp.width + '.png' }).catch(() => {})
  await m.context().close()
}

/* ═════════════ G. Rôle administration : inchangé ═════════════ */
console.log('\n[G] Rôle administration')
const ad = await open(); await login(ad, 'admin', 'administration@sim.test', PW); ok(await dashReady(ad), 'connexion du rôle administration')
await panel(ad, 'Élèves'); await loaded(ad)
ok(await ad.locator('#cpt-toggle').count() === 0 && await ad.locator('#adm-main tr[data-uid]').count() === N + 1, 'le rôle administration voit la liste comme avant (pas de bouton)')

const real = errors.filter((e) => !/permission|insufficient|net::|favicon|Failed to load resource|auth\/(invalid|wrong|user-|too-many)/i.test(e))
ok(real.length === 0, 'aucune erreur JavaScript inattendue', real.slice(0, 3).join(' || '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
