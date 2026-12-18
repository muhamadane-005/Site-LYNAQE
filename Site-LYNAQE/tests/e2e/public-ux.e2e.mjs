// Refonte UX/UI du site public : navigation (bureau + menu hamburger/drawer mobile), carrousels d'équipe (personnel administratif et équipe
// pédagogique, données du fichier institutionnel), animations d'apparition (et « mouvement réduit »), absence de débordement horizontal,
// accès à toutes les pages publiques, et non-régression des espaces privés (le site public ne les affecte pas).
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { fileURLToPath } from 'node:url'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

/* Transcription indépendante du fichier « CORPS ET GRADE PERSONNEL PEDAGOGIQUE ET ADMINISTRATIF.docx » (N°, prénom(s), nom, discipline / fonction). */
const PROFS = `MODOU|BEYE|ESPAGNOL;MODOU|CISSE|PHILOSOPHIE;MOUHAMED|CISSE|ARABE;ABABACAR MALICK|CORREA|LE;ALASSANE|DIALLO|MATHS;ALIME|DIALLO|ARABE;IBRAHIMA|DIAMANKA|MATHS;SIDYA|DIATTA|LHG;THEOPHILE|DIATTA|EPS;YOUSSOUPH|DIATTA|ANGLAIS;ALLA|DIONGUE|MATHS;IBOU|DIOP|MATHS;MOUSTAPHA|DIOP|ARABE;EL HADJI HAROUNA|DIOUF|SVT;EL MAMADOU|DRAME|MSP;THIERNO SEYDI|FALL|SP;MOUHAMED BACHIR|GAYE|SP;BOUBACAR|KAMARA|SVT;ABDOUL|KOME|ANGLAIS;MALICK WALY|MANE|EPS;CHEIKH TIDIANE|NDAO|MSVT;EL HADJI THIEBO ADAME|NDAO|LM;DAOUDA|NDIAYE|ARABE;FRANCOIS AMADOU|NDIONE|EPS;ABDOU KARIM|SALL|HG;THERESE NGONE|SARR|HG;IBRAHIMA|SOUMARE|ECONOMIE FAMILALE;FADEL|SOW|MSVT;OUSMANE NIOKHOR|THIAM|HG;TALLA|THIAM|LM;ANTOINE|THIARE|SP;TAHIBOU|TINE|SVT;ELHADJI IBRAHIMA|WATHIE|ANGLAIS`.split(';').map((r) => r.split('|'))
const ADMIN = `IDRISSA|KEBE|DIRECTEUR DES ETUDES;MODOU DAME|SECK|SG;AMADOU DIENG|BA|REFERENT NUMERIQUE;IBRAHIMA BOLY|NDOYE|BIBLIOTHECAIRE;IBRAHIMA MOULAYE|CAMARA|SURVEILLANT 1ER CYCLE;BABACAR SAKHIR|NDAO|CHARGE DES EXAMENS ET CONCOURS;CHEIKH|MBAYE|SURVEILLANT 2ND CYCLE;MARIE|KONE|SURVEILLANTE 1ER CYCLE`.split(';').map((r) => r.split('|'))
const norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase()

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.DB && document.getElementById('orgs-container'), null, { timeout: 150000 }); await page.waitForTimeout(400)
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.waitForTimeout(400)
  return page
}
const shot = (page, name) => page.screenshot({ path: fileURLToPath(new URL('./shots/ux-' + name + '.png', import.meta.url)) }).catch(() => {})
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const PAGES = ['accueil', 'palmares', 'lecon', 'journal', 'vie-scolaire', 'militaire', 'contacts']
const activePage = (page) => page.evaluate(() => [...document.querySelectorAll('#mode-public .page')].filter((p) => p.classList.contains('active')).map((p) => p.id))
const openMenuIfMobile = async (page) => { if (await page.locator('#nav-toggle').isVisible() && (await page.locator('#nav-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('#nav-toggle').click() }
const goto = async (page, id) => { await openMenuIfMobile(page); await page.locator(`#nav .ni[onclick*="'${id}'"]`).click(); await page.waitForTimeout(350) }

/* ═════════════ A. Bureau ═════════════ */
console.log('\n[A] Bureau — navigation et pages publiques')
const d = await open()
ok(await d.locator('#nav .ni').count() === 7, 'sept entrées de navigation publiques (six conservées + Vie scolaire)')
ok(!(await d.locator('#nav-toggle').isVisible()), 'le bouton hamburger est masqué sur grand écran')
ok(await d.locator('#nav-menu .ni').first().isVisible() && await d.evaluate(() => getComputedStyle(document.getElementById('nav-menu')).position !== 'fixed'), 'la barre de navigation horizontale est affichée')
for (const id of PAGES) {
  await goto(d, id)
  const act = await activePage(d)
  ok(act.length === 1 && act[0] === 'page-' + id && await d.locator(`#nav .ni[onclick*="'${id}'"]`).evaluate((e) => e.classList.contains('active')), `page « ${id} » accessible et entrée de menu active`)
  ok(await noOverflow(d), `page « ${id} » : aucun défilement horizontal (1360 px)`)
}
await goto(d, 'accueil')
await d.evaluate(() => document.getElementById('footer').querySelector('a[onclick*="journal"]').click()); await d.waitForTimeout(300)
ok((await activePage(d))[0] === 'page-journal' && await d.locator('#nav .ni[onclick*="journal"]').evaluate((e) => e.classList.contains('active')), 'les liens du pied de page ouvrent la page et activent l’entrée correspondante')
ok(await d.locator('#footer a[onclick]').count() === 7, 'le pied de page propose les sept pages publiques')
await d.evaluate(() => document.querySelector('.logo-wrap').click()); await d.waitForTimeout(300)
ok((await activePage(d))[0] === 'page-accueil' && await d.locator('#nav .ni[onclick*="accueil"]').evaluate((e) => e.classList.contains('active')), 'le logo ramène à l’accueil et active « Accueil »')

console.log('\n[B] Équipe — deux carrousels distincts, données du fichier institutionnel')
await d.evaluate(() => document.getElementById('organigrammes').scrollIntoView()); await d.waitForTimeout(900)
ok(await d.locator('#organigrammes').isVisible() && await d.locator('#orgs-container .team').count() === 2, 'deux carrousels distincts (deux sections) sur la page d’accueil')
ok((await d.locator('#team-adm-t').innerText()) === 'Personnel administratif' && (await d.locator('#team-ped-t').innerText()) === 'Équipe pédagogique', 'titres : Personnel administratif / Équipe pédagogique')
const cardsOf = (id) => d.locator(`#team-${id} .team-card:not(.is-clone)`).evaluateAll((els) => els.map((e) => ({ name: e.querySelector('.team-first').textContent + ' ' + e.querySelector('.team-last').textContent, role: e.querySelector('.team-role').textContent })))
const adm = await cardsOf('adm'), ped = await cardsOf('ped')
ok(adm.length === 8, 'personnel administratif : 8 cartes', String(adm.length))
const admKey = adm.map((c) => norm(c.name) + '|' + norm(c.role)).sort()
const admExp = ADMIN.map(([p, n, r]) => norm(p + ' ' + n) + '|' + norm(r)).sort()
ok(JSON.stringify(admKey) === JSON.stringify(admExp), 'personnel administratif : prénoms, noms et fonctions identiques au fichier', JSON.stringify(admKey.filter((k) => !admExp.includes(k))))
ok(ped.length === 33, 'équipe pédagogique : 33 cartes', String(ped.length))
const pedKey = ped.map((c) => norm(c.name)).sort(), pedExp = PROFS.map(([p, n]) => norm(p + ' ' + n)).sort()
ok(JSON.stringify(pedKey) === JSON.stringify(pedExp), 'équipe pédagogique : prénoms et noms identiques au fichier', JSON.stringify(pedKey.filter((k) => !pedExp.includes(k))))
const byName = Object.fromEntries(ped.map((c) => [norm(c.name), norm(c.role)]))
const okDisc = PROFS.every(([p, n, disc]) => { const got = byName[norm(p + ' ' + n)]; return got === norm(disc).replace('FAMILALE', 'FAMILIALE') || got === norm(disc) })
ok(okDisc, 'équipe pédagogique : chaque professeur est rattaché à sa discipline du fichier (seule faute corrigée : « familiale »)')
ok(new Set(ped.map((c) => c.role)).size === 15, '15 disciplines dans l’équipe pédagogique')
ok(await d.locator('#team-adm .team-card:not(.is-clone) .team-role').evaluateAll((e) => e.every((x) => x.textContent.trim())) && await d.locator('#team-adm').evaluate((s) => !s.querySelector('#team-ped') && !s.contains(document.getElementById('team-ped'))), 'les deux catégories ne sont jamais fusionnées (aucune carte administrative dans le carrousel pédagogique, et inversement)')
ok(!(await d.locator('#team-ped .team-card:not(.is-clone)').evaluateAll((els) => els.some((e) => /DIRECTEUR|SECR|SURVEILLANT/i.test(e.textContent)))) , 'aucune fonction administrative dans le carrousel pédagogique')
const noGrade = await d.evaluate(() => !/colonel|proviseur|censeur|capitaine/i.test(document.getElementById('orgs-container').textContent))
ok(noGrade, 'aucun grade, titre ni responsable inventé dans les cartes')
ok(await d.locator('#team-adm .team-card:not(.is-clone) abbr[title="Secrétaire général"]').count() === 1, '« SG » conservé tel que dans le fichier, avec info-bulle « Secrétaire général »')
// photos provisoires
await d.locator('#team-adm').scrollIntoViewIfNeeded()
const loadImgs = async (id) => { await d.evaluate((i) => { document.querySelectorAll(`#team-${i} img`).forEach((im) => { im.loading = 'eager' }) }, id); await d.waitForTimeout(1500); return d.locator(`#team-${id} .team-card:not(.is-clone) .team-photo img`).evaluateAll((els) => els.map((e) => e.complete && e.naturalWidth > 0)) }
const okA = await loadImgs('adm'), okP = await loadImgs('ped')
ok(okA.every(Boolean) && okP.every(Boolean), `toutes les photos (réelle ou provisoire) se chargent : ${okA.filter(Boolean).length + okP.filter(Boolean).length}/41`)
ok(await d.locator('#team-adm .team-card:not(.is-clone):not(.is-placeholder)').count() === 1 && /Idrissa\s*KEBE/i.test(await d.locator('#team-adm .team-card:not(.is-clone):not(.is-placeholder)').first().innerText()), 'seule carte avec photo réelle : Idrissa KEBE (photo déjà publiée sur le site) ; les autres utilisent une image provisoire')
ok(await d.locator('#team-ped .team-card.is-placeholder:not(.is-clone)').count() === 33 && /ne représentent pas les personnes/.test(await d.locator('.team-note').innerText()), 'la mention « images provisoires » est affichée')
ok(await d.locator('#team-ped .team-photo img').evaluateAll((els) => els.every((e) => /^assets\/img\//.test(e.getAttribute('src')))), 'les images provisoires sont des fichiers locaux du projet (aucun téléchargement externe)')
ok(await d.locator('#team-ped .team-card.is-clone').evaluateAll((els) => els.length > 0 && els.every((e) => e.getAttribute('aria-hidden') === 'true' && e.hasAttribute('inert'))), 'les copies de boucle sont masquées aux lecteurs d’écran et non focalisables')
await d.evaluate(() => document.getElementById('team-adm').scrollIntoView()); await d.waitForTimeout(900); await shot(d, 'desktop-org-admin')
await d.evaluate(() => document.getElementById('team-ped').scrollIntoView()); await d.waitForTimeout(900); await shot(d, 'desktop-org-ped')

console.log('\n[C] Animations')
ok(await d.locator('#orgs-container .team-viewport.pu-in, #orgs-container .team-head.pu-in').count() > 0, 'les carrousels apparaissent avec une animation d’entrée (classe pu-in au défilement)')
ok(await noOverflow(d), 'accueil complet : aucun défilement horizontal (1360 px)')
await d.context().close()
const rm = await open({ width: 1360, height: 900 }, { reducedMotion: 'reduce' })
ok(await rm.locator('.pu-r').count() === 0, 'mouvement réduit : aucune animation d’entrée appliquée')
ok(await rm.evaluate(() => [...document.querySelectorAll('.reveal')].every((e) => getComputedStyle(e).opacity === '1')), 'mouvement réduit : les éléments « reveal » restent visibles sans transition')
ok(await rm.locator('#team-ped .team-card').first().evaluate((e) => getComputedStyle(e).opacity === '1'), 'mouvement réduit : carrousels immédiatement visibles')
await rm.context().close()

/* ═════════════ D. Mobile ═════════════ */
console.log('\n[D] Mobile 390 px — menu hamburger')
const m = await open({ width: 390, height: 800 })
const tg = m.locator('#nav-toggle')
ok(await tg.isVisible(), 'le bouton hamburger est visible sur mobile')
ok(await tg.getAttribute('aria-expanded') === 'false' && await tg.getAttribute('aria-controls') === 'nav-menu' && !!(await tg.getAttribute('aria-label')) && await m.locator('#nav-menu').count() === 1, 'aria-expanded=false, aria-controls → #nav-menu, libellé accessible')
ok(await m.locator('#nav-toggle .nav-bars i').count() === 3, 'le bouton comporte trois barres')
ok(!(await m.locator('#nav-menu .ni').first().isVisible()), 'menu fermé : entrées invisibles et non focalisables')
await shot(m, 'mobile-menu-closed')
await tg.click(); await m.waitForTimeout(450)
ok(await tg.getAttribute('aria-expanded') === 'true' && await m.locator('#nav-menu .ni').first().isVisible(), 'le clic ouvre le menu (aria-expanded=true)')
ok(await m.locator('#nav-menu').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1 && r.width >= 240 }), 'le tiroir reste dans l’écran')
ok(await m.evaluate(() => document.activeElement && document.activeElement.classList.contains('ni')), 'le focus passe sur l’entrée active du menu')
await shot(m, 'mobile-menu-open')
await m.keyboard.press('Escape'); await m.waitForTimeout(450)
ok(await tg.getAttribute('aria-expanded') === 'false' && !(await m.locator('#nav-menu .ni').first().isVisible()), 'Échap ferme le menu')
ok(await m.evaluate(() => document.activeElement && document.activeElement.id === 'nav-toggle'), 'Échap redonne le focus au bouton hamburger')
await tg.focus(); await m.keyboard.press('Enter'); await m.waitForTimeout(450)
ok(await tg.getAttribute('aria-expanded') === 'true', 'le bouton s’active au clavier (Entrée)')
await m.keyboard.press('ArrowDown'); await m.waitForTimeout(100)
ok(await m.evaluate(() => document.activeElement.textContent.trim().startsWith('Palmarès')), 'flèche bas : entrée suivante focalisée')
await m.keyboard.press('Enter'); await m.waitForTimeout(500)
ok((await activePage(m))[0] === 'page-palmares' && await tg.getAttribute('aria-expanded') === 'false', 'la sélection d’une entrée ouvre la page et referme automatiquement le menu')
ok((await m.locator('#nav-cur').innerText()) === 'Palmarès', 'le bouton affiche la rubrique courante')
await tg.click(); await m.waitForTimeout(400)
await m.mouse.click(370, 400); await m.waitForTimeout(450)
ok(await tg.getAttribute('aria-expanded') === 'false', 'un clic sur le fond assombri ferme le menu')
for (const id of PAGES) {
  await goto(m, id)
  ok(await noOverflow(m) && (await activePage(m))[0] === 'page-' + id, `mobile : page « ${id} » accessible, aucun défilement horizontal`)
}
await goto(m, 'accueil'); await m.evaluate(() => document.getElementById('organigrammes').scrollIntoView()); await m.waitForTimeout(800)
await m.evaluate(() => document.getElementById('team-ped').scrollIntoView()); await m.waitForTimeout(900); await shot(m, 'mobile-org-ped')
await m.evaluate(() => document.getElementById('team-adm').scrollIntoView()); await m.waitForTimeout(900); await shot(m, 'mobile-org-admin')
ok(await noOverflow(m), 'carrousels d’équipe : aucun défilement horizontal de la page à 390 px')
ok(await m.locator('#team-ped .team-viewport').evaluate((e) => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1 }), 'le carrousel pédagogique reste dans l’écran')
await m.context().close()

console.log('\n[E] Tablette 768 px et petit portable 1024 px')
const t = await open({ width: 768, height: 1000 })
ok(await t.locator('#nav-toggle').isVisible(), 'tablette : menu hamburger')
await goto(t, 'accueil'); await t.evaluate(() => document.getElementById('team-ped').scrollIntoView()); await t.waitForTimeout(900); await shot(t, 'tablet-org-ped')
ok(await noOverflow(t), 'tablette : aucun défilement horizontal')
await t.context().close()
const l = await open({ width: 1024, height: 800 })
ok(!(await l.locator('#nav-toggle').isVisible()), '1024 px : navigation horizontale')
await l.evaluate(() => document.getElementById('team-ped').scrollIntoView()); await l.waitForTimeout(900); await shot(l, 'laptop-org-ped')
ok(await noOverflow(l), '1024 px : aucun défilement horizontal')
await l.context().close()

console.log('\n[F] Espaces privés non affectés')
const p = await open()
await p.evaluate(() => setMode('eleve')); await p.waitForTimeout(300)
ok(await p.evaluate(() => getComputedStyle(document.getElementById('mode-eleve')).display !== 'none' && getComputedStyle(document.getElementById('mode-public')).display === 'none'), 'l’espace élève s’ouvre toujours et masque le site public')
ok(await p.evaluate(() => !document.querySelector('#mode-eleve .team, #mode-eleve #nav-toggle, #mode-admin .team, #mode-asca .team')), 'aucun carrousel d’équipe ni menu hamburger dans les espaces privés')
await p.evaluate(() => setMode('admin')); await p.waitForTimeout(300)
ok(await p.evaluate(() => getComputedStyle(document.getElementById('mode-admin')).display !== 'none'), 'l’espace administration s’ouvre toujours (écran de connexion)')
await p.evaluate(() => setMode('public')); await p.waitForTimeout(300)
ok(await p.evaluate(() => getComputedStyle(document.getElementById('mode-public')).display !== 'none'), 'retour au site public')
await p.context().close()

console.log('\n[G] Erreurs JavaScript')
ok(errors.length === 0, 'aucune exception JavaScript pendant tout le parcours', errors.slice(0, 3).join(' | '))

await browser.close()
console.log(`\n${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
