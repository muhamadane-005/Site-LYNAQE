// Parcours de bout en bout (navigateur piloté par Playwright). Voir tests/e2e/README.md pour le lancement.
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'
import { mkdirSync } from 'node:fs'

const BASE = 'http://localhost:8099/'
const OUT = fileURLToPath(new URL('./shots/p1/', import.meta.url)).replace(/\\/g, '/')
mkdirSync(OUT, { recursive: true })

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
let pass = 0, fail = 0
const ok = (cond, label, extra = '') => { cond ? pass++ : fail++; console.log((cond ? '  ✔ ' : '  ✖ ') + label + (cond ? '' : '  ' + extra)) }

async function newPage(vp = { width: 1440, height: 900 }, mobile = false) {
  const ctx = await browser.newContext({ viewport: vp, isMobile: mobile, hasTouch: mobile })
  const page = await ctx.newPage()
  page.errors = []; page.warns = []
  page.on('pageerror', (e) => page.errors.push(e.message))
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); if (m.type() === 'warning') page.warns.push(m.text()) })
  return page
}
const ready = async (page, hash = '') => {
  await page.goto(BASE + hash, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => document.getElementById('loader')?.classList.contains('out') && window.ASCA?.state?.booted, null, { timeout: 120000 })
  await page.waitForTimeout(500)
}
const vis = (page, sel) => page.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none' && e.offsetParent !== null }, sel)
const hash = (page) => page.evaluate(() => location.hash)

/* ─────────── 1. Site existant intact ─────────── */
console.log('\n[1] Site existant')
let page = await newPage()
await ready(page)
ok(await vis(page, '#mode-public'), 'le site public s’affiche par défaut')
ok(!(await vis(page, '#mode-asca')), 'le mode ASCA est masqué par défaut')
ok(await page.locator('#nav .ni').count() === 6, 'les 6 entrées de navigation publiques restantes sont conservées (la page ASCA publique a été supprimée)')
for (const id of ['palmares', 'lecon', 'journal', 'militaire', 'contacts', 'accueil']) {
  await page.locator(`#nav .ni[onclick*="'${id}'"]`).click(); await page.waitForTimeout(250)
  const active = await page.evaluate(() => document.querySelector('#mode-public .page.active')?.id)
  ok(active === 'page-' + id, `page « ${id} » s’ouvre`, active)
}
ok(await page.locator('#nav .ni[onclick*="asca"]').count() === 0 && await page.locator('#page-asca').count() === 0, 'plus aucun lien ni page ASCA dans la partie publique')
await page.evaluate(() => { location.hash = '#/pages/asca' }); await page.waitForTimeout(400)
ok(await page.evaluate(() => document.querySelector('#mode-public .page.active')?.id) === 'page-accueil', 'l’ancienne adresse #/pages/asca retombe sur l’accueil')

/* ─────────── 2. Menu Espace ─────────── */
console.log('\n[2] Menu Espace (Administration / Élève / ASCA)')
ok(await vis(page, '#btn-espace'), 'le bouton « Espace » est présent')
ok(!(await vis(page, '#ms-drop')) || !(await page.evaluate(() => document.getElementById('ms-drop').classList.contains('open'))), 'menu fermé par défaut')
await page.locator('#btn-espace').click(); await page.waitForTimeout(250)
ok(await page.evaluate(() => document.getElementById('ms-drop').classList.contains('open')), 'le menu s’ouvre au clic')
ok(await page.locator('#ms-drop .ms-item').count() === 4, 'il contient 4 espaces')
const labels = await page.locator('#ms-drop .ms-item').allInnerTexts()
ok(labels.map((l) => l.trim()).join('|') === 'Administration|Élève|Professeur|ASCA', 'ordre : Administration, Élève, Professeur, ASCA', labels.join('|'))
await page.keyboard.press('Escape'); await page.waitForTimeout(150)
ok(!(await page.evaluate(() => document.getElementById('ms-drop').classList.contains('open'))), 'Échap ferme le menu')

await page.locator('#btn-espace').click(); await page.locator('#btn-admin').click(); await page.waitForTimeout(300)
ok(await vis(page, '#mode-admin') && !(await vis(page, '#mode-public')), 'Administration : le mode admin s’ouvre')
ok(await hash(page) === '#/espace/administration', 'URL #/espace/administration', await hash(page))
await page.locator('#btn-espace').click(); await page.locator('#btn-eleve').click(); await page.waitForTimeout(300)
ok(await vis(page, '#mode-eleve') && !(await vis(page, '#mode-admin')), 'Élève : le mode élève s’ouvre')
ok(await hash(page) === '#/espace/eleve', 'URL #/espace/eleve', await hash(page))
ok(await vis(page, '#eleve-login'), 'l’espace élève demande toujours une connexion')
await page.locator('#btn-espace').click(); await page.locator('#btn-asca').click(); await page.waitForTimeout(400)
ok(await vis(page, '#mode-asca') && !(await vis(page, '#mode-eleve')), 'ASCA : le mode ASCA s’ouvre')
ok(await hash(page) === '#/espace/asca', 'URL #/espace/asca', await hash(page))
ok(await page.evaluate(() => document.getElementById('btn-espace').classList.contains('active')), 'le bouton « Espace » est actif')
await page.screenshot({ path: OUT + '01-accueil-asca.png' })
await page.locator('#btn-public').click(); await page.waitForTimeout(300)
ok(await vis(page, '#mode-public') && !(await vis(page, '#mode-asca')), 'retour au site public')

/* ─────────── 3. ASCA Public (sans connexion) ─────────── */
console.log('\n[3] ASCA Public — sans connexion')
await page.locator('#btn-espace').click(); await page.locator('#btn-asca').click(); await page.waitForTimeout(300)
await page.locator('.asca-choice').first().click(); await page.waitForTimeout(600)
ok(await hash(page) === '#/espace/asca/public/presentation' || await hash(page) === '#/espace/asca/public', 'clic « ASCA Public » → ' + await hash(page))
ok(await page.locator('#asca-public .asca-tabs a').count() === 8, '8 sections publiques')
ok((await page.locator('#asca-public-body').innerText()).includes('La citoyenneté s’organise'), 'présentation et slogan affichés')
ok(!(await vis(page, '#eleve-login')) && !(await vis(page, '#asca-login')), 'aucune demande de connexion')
const sections = ['presentation', 'classe-ambassadrice', 'actualites', 'activites', 'initiatives', 'galerie', 'historique', 'classements']
for (const s of sections) {
  await page.evaluate((h) => { location.hash = h }, '#/espace/asca/public/' + s)
  await page.waitForFunction((s) => document.querySelector('#asca-public .asca-tabs a.active')?.getAttribute('href')?.endsWith('/' + s) && document.getElementById('asca-public-body')?.getAttribute('aria-busy') === 'false', s, { timeout: 15000 }).catch(() => {})
  const txt = await page.locator('#asca-public-body').innerText()
  ok(txt.trim().length > 20 && !/undefined|\[object/.test(txt), `section « ${s} » rendue sans valeur parasite`, txt.slice(0, 80))
}
await page.evaluate(() => { location.hash = '#/espace/asca/public/historique' }); await page.waitForTimeout(700)
await page.screenshot({ path: OUT + '02-public-historique.png' })
await page.evaluate(() => { location.hash = '#/espace/asca/public/presentation' }); await page.waitForTimeout(700)
await page.screenshot({ path: OUT + '03-public-presentation.png' })

/* ─────────── 4. ASCA Privé (protégé) ─────────── */
console.log('\n[4] ASCA Privé — protégé par authentification')
await page.evaluate(() => { location.hash = '#/espace/asca/prive' }); await page.waitForTimeout(1500)
ok(await vis(page, '#asca-login'), 'sans session : formulaire de connexion')
ok(!(await vis(page, '.asca-shell')), 'sans session : aucun tableau de bord')
ok((await page.locator('#asca-prive').innerText()).includes('Aucune inscription libre'), 'aucune inscription publique libre')
await page.screenshot({ path: OUT + '04-prive-connexion.png' })
// Soumission vide : message, aucun appel d'authentification réussi
await page.locator('#asca-login-btn').click(); await page.waitForTimeout(300)
ok(await vis(page, '#asca-login-err') && (await page.locator('#asca-login-err').innerText()).includes('identifiants'), 'champs vides : message d’erreur')
// Lien profond vers un module protégé
await page.evaluate(() => { location.hash = '#/espace/asca/prive/evaluations' }); await page.waitForTimeout(800)
ok(await vis(page, '#asca-login') && !(await vis(page, '.asca-shell')), 'lien profond vers un module protégé → connexion exigée')

/* ─────────── 5. Interface privée par rôle (état simulé côté UI, aucune écriture Firebase) ─────────── */
console.log('\n[5] ASCA Privé — menus par rôle (rendu de l’interface)')
const roles = ['admin_asca', 'surveillant', 'admin_classe', 'eleve', 'directeur_etudes', 'colonel', 'encadrement']
for (const role of roles) {
  const r = await page.evaluate((role) => {
    const A = ASCA; A.state.authReady = true; A.state.user = { email: 't@exemple.sn', uid: 'u' }
    A.state.profile = { uid: 'u', email: 't@exemple.sn', nom: 'Test', role, actif: true, cycle: null, classeId: null, classeNom: '', via: 'asca-users' }
    A.state.zone = 'prive'
    const expected = A.Permissions.modulesFor(role, A.ctx()).map((m) => m.id)
    A.Prive.render('dashboard')
    const shown = [...document.querySelectorAll('.asca-menu a')].map((a) => a.getAttribute('href').split('/').pop())
    // module non autorisé / inconnu / « à venir »
    const noAccess = (() => { A.Prive.render('audit'); return document.getElementById('asca-main').innerText })()
    const unknown = (() => { A.Prive.render('zzz'); return document.getElementById('asca-main').innerText })()
    return { expected, shown, noAccess, unknown, dash: (A.Prive.render('dashboard'), document.getElementById('asca-main').innerText) }
  }, role)
  ok(JSON.stringify(r.expected) === JSON.stringify(r.shown), `${role} : menu = ${r.shown.length} modules conformes à la matrice`, JSON.stringify(r.shown))
  if (role !== 'admin_asca') ok(r.noAccess.includes('Accès non autorisé'), `${role} : journal d’audit refusé`)
  ok(r.unknown.includes('introuvable'), `${role} : module inconnu géré`)
  ok(r.dash.includes('Tableau de bord') && r.dash.includes('Votre accès'), `${role} : tableau de bord affiché`)
}
// Compte désactivé / sans rôle / sans profil
for (const [label, prof] of [['compte désactivé', { role: 'admin_asca', actif: false }], ['rôle inconnu', { role: null, actif: true }], ['sans profil ASCA', null]]) {
  const txt = await page.evaluate((prof) => { const A = ASCA; A.state.profile = prof; A.Prive.render('dashboard'); return document.getElementById('asca-prive').innerText }, prof)
  ok(txt.includes('Accès refusé') && !(await vis(page, '.asca-shell')), `${label} → accès refusé`)
}
await page.evaluate(() => {
  const A = ASCA; A.state.profile = { uid: 'u', email: 't@exemple.sn', nom: 'Test Utilisateur', role: 'admin_asca', actif: true, via: 'superadmin' }
  A.state.zone = 'prive'; location.hash = '#/espace/asca/prive/classes'
// Tous les modules sont désormais développés : pour vérifier le message honnête « à venir », on retire le module d'audit de la page (simulation d'un module non développé).
}); await page.waitForTimeout(600)
await page.evaluate(() => { delete ASCA.Modules.audit; location.hash = '#/espace/asca/prive/audit' }); await page.waitForTimeout(900)
ok(await page.locator('.asca-soon').count() === 1 && (await page.locator('.asca-soon').innerText()).includes('Module à venir'), 'module non développé : annoncé honnêtement « à venir »')
ok(await page.locator('.asca-main button, .asca-main form').count() === 0, 'aucun faux bouton fonctionnel dans un module à venir')
await page.screenshot({ path: OUT + '05-prive-module-avenir.png' })
await page.evaluate(() => { location.hash = '#/espace/asca/prive' }); await page.waitForTimeout(900)
await page.screenshot({ path: OUT + '06-prive-dashboard.png' })

/* ─────────── 6. Navigation et historique ─────────── */
console.log('\n[6] Historique du navigateur et liens directs')
await page.goBack(); await page.waitForTimeout(700)
ok((await hash(page)).includes('/prive/audit'), 'retour → module précédent', await hash(page))
await page.goBack(); await page.goBack(); await page.waitForTimeout(500)
const afterBack = await hash(page)
ok(afterBack.startsWith('#/espace/asca'), 'retour multiple reste cohérent', afterBack)
const p2 = await newPage(); await ready(p2, '#/pages/palmares')
ok(await p2.evaluate(() => document.querySelector('#mode-public .page.active')?.id) === 'page-palmares', 'lien direct #/pages/palmares')
const p3 = await newPage(); await ready(p3, '#/espace/asca/public/classements')
ok(await vis(p3, '#mode-asca') && (await p3.locator('#asca-public .asca-tabs a.active').innerText()).includes('Classements'), 'lien direct vers ASCA Public / Classements')
const p4 = await newPage(); await ready(p4, '#/espace/eleve')
ok(await vis(p4, '#mode-eleve'), 'lien direct vers l’espace élève')
const p5 = await newPage(); await ready(p5, '#section-inconnue')
ok(await vis(p5, '#mode-public'), 'ancre inconnue : le site s’affiche normalement')

/* ─────────── 7. Mobile ─────────── */
console.log('\n[7] Smartphone (390 px)')
const m = await newPage({ width: 390, height: 844 }, true); await ready(m)
await m.locator('#btn-espace').tap(); await m.waitForTimeout(300)
ok(await m.evaluate(() => { const r = document.getElementById('ms-drop').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth }), 'le menu Espace tient dans l’écran')
await m.screenshot({ path: OUT + '07-mobile-menu.png' })
await m.locator('#btn-asca').tap(); await m.waitForTimeout(400)
ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'accueil ASCA sans défilement horizontal')
await m.evaluate(() => { location.hash = '#/espace/asca/public/presentation' }); await m.waitForTimeout(700)
ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'ASCA Public sans défilement horizontal')
await m.screenshot({ path: OUT + '08-mobile-public.png' })
await m.evaluate(() => { const A = ASCA; A.state.authReady = true; A.state.user = { email: 't@exemple.sn' }; A.state.profile = { uid: 'u', email: 't@exemple.sn', nom: 'Test', role: 'admin_asca', actif: true, via: 'superadmin' }; location.hash = '#/espace/asca/prive/dashboard' }); await m.waitForTimeout(900)
ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'ASCA Privé sans défilement horizontal')
await m.screenshot({ path: OUT + '09-mobile-prive.png' })

/* ─────────── 8. Erreurs ─────────── */
console.log('\n[8] Console')
const realErrors = [...page.errors, ...p2.errors, ...p3.errors, ...p4.errors, ...p5.errors, ...m.errors].filter((e) => !/Failed to load resource|net::ERR|favicon/.test(e)).filter((e) => !/^Error loading (collection|config)/.test(e)) // 6 erreurs de permission déjà présentes AVANT ASCA (vérifié sur le commit 0a4b1a8)
ok(realErrors.length === 0, 'aucune erreur nouvelle (hors 6 refus de permission préexistants)', realErrors.slice(0, 5).join(' | '))
const warns = [...new Set([...page.warns, ...p3.warns].filter((w) => w.includes('ASCA')))]
console.log('  ℹ avertissements ASCA attendus (règles non encore déployées) :', warns.length ? '\n      ' + warns.slice(0, 6).join('\n      ') : 'aucun')

console.log(`\nRÉSULTAT : ${pass} réussis, ${fail} échoués`)
await browser.close()
process.exit(fail ? 1 : 0)
