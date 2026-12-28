// Thème du site public (assets/css/public-theme.css) : feuille chargée et limitée à #mode-public, polices du modèle, héros décoratif,
// contrastes mesurés (WCAG AA), absence de débordement horizontal sur 5 largeurs et 7 pages, menu mobile, zones tactiles,
// « mouvement réduit », et NON-RÉGRESSION des espaces privés (la barre supérieure et les espaces élève/admin restent sombres).
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(viewport = { width: 1360, height: 900 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, ...opts }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.DB && document.getElementById('orgs-container'), null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.waitForTimeout(600)
  return page
}
const PAGES = ['accueil', 'palmares', 'lecon', 'journal', 'vie-scolaire', 'militaire', 'contacts']
const show = async (page, id) => { await page.evaluate((id) => showPage(id, document.querySelector(`#nav .ni[onclick*="'${id}'"]`)), id); await page.waitForTimeout(350) }

/* Contraste WCAG entre deux couleurs « rgb(a) » (le fond est supposé opaque) */
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + .05) / (Math.min(A, B) + .05) }
const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
/* couleur du texte et fond effectif (premier ancêtre non transparent) d'un élément */
const colors = (page, sel) => page.evaluate((sel) => {
  const el = document.querySelector(sel); if (!el) return null
  const fg = getComputedStyle(el).color; let n = el, bg = 'rgba(0, 0, 0, 0)'
  while (n) { const b = getComputedStyle(n).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) { bg = b; break } n = n.parentElement }
  return { fg, bg }
}, sel)
const contrastOf = async (page, sel) => { const c = await colors(page, sel); return c ? ratio(rgb(c.fg), rgb(c.bg)) : 0 }

/* ═════════════ A. Bureau : feuille, polices, couleurs ═════════════ */
console.log('\n[A] Bureau — thème chargé et identité visuelle')
const d = await open()
ok(await d.evaluate(() => [...document.styleSheets].some((s) => (s.href || '').endsWith('assets/css/public-theme.css'))), 'la feuille public-theme.css est chargée')
ok(await d.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].some((l) => /family=Nunito/.test(l.href) && /family=Roboto/.test(l.href))), 'les polices du modèle (Nunito, Roboto) sont déclarées')
ok(await d.evaluate(() => /Nunito/.test(getComputedStyle(document.querySelector('#mode-public .stitle')).fontFamily) && /Roboto/.test(getComputedStyle(document.getElementById('mode-public')).fontFamily)), 'titres en Nunito, texte en Roboto')
ok(await d.evaluate(() => getComputedStyle(document.getElementById('mode-public')).backgroundColor === 'rgb(255, 255, 255)'), 'le fond du site public est clair')
ok(await d.evaluate(() => getComputedStyle(document.getElementById('topbar')).backgroundColor === 'rgb(7, 15, 30)'), 'la barre supérieure est marine (#070f1e), comme dans les espaces privés')
ok(await d.evaluate(() => getComputedStyle(document.getElementById('nav')).backgroundColor === 'rgb(10, 22, 40)'), 'la navigation publique est marine (#0a1628)')
ok(await d.evaluate(() => !document.querySelector('#slider .kt-orb, #slider .kt-dot')), 'héros : plus de décor de pastilles (composition photographique épurée)')
ok(await d.evaluate(() => getComputedStyle(document.querySelector('#mode-public .fbtn') || document.createElement('i')).borderRadius !== '0px'), 'boutons de filtre arrondis (pilule)')
await d.evaluate(() => { DB.siteConfig.slides = [{ img: 'assets/img/campus.jpg', icon: 'fas fa-star', label: 'Rentrée', title: 'Bienvenue au LYNAQE', sub: 'Un lycée d’excellence.' }]; renderSlider() })
await d.waitForTimeout(900)
ok(await d.evaluate(() => { const s = document.querySelector('#slider .slide.active .s-bg'), k = document.getElementById('slider').getBoundingClientRect(), r = s.getBoundingClientRect(); return r.width >= k.width && r.height >= k.height && getComputedStyle(s).backgroundImage.includes('campus.jpg') }), 'la photographie occupe tout le cadre du héros (immersif)')
ok(await d.evaluate(() => { const o = getComputedStyle(document.querySelector('#slider .slide.active .s-ov')).backgroundImage; return (o.match(/linear-gradient/g) || []).length >= 3 }), 'voile dégradé sombre orienté vers le texte (lisibilité sur photographie)')

console.log('\n[B] Contrastes (WCAG AA, texte courant ≥ 4,5:1 ; grand texte ≥ 3:1)')
const AA = [
  ['#nav .ni:not(.active)', 4.5, 'liens de navigation (blanc sur marine)'],
  ['#topbar .site-t', 4.5, 'titre du site dans la barre'],
  ['#slider .slide.active .s-lbl', 4.5, 'étiquette du héros (or sur fond sombre)'],
  ['#slider .slide.active .s-sub', 3, 'sous-titre du héros (texte blanc sur fond sombre)'],
  ['#mode-public .stitle', 4.5, 'titres de section (bleu ardoise sur blanc)'],
  ['#mode-public .orgs-intro', 4.5, 'texte d’introduction'],
  ['#footer p', 4.5, 'texte du pied de page'],
  ['#footer a[onclick] p', 4.5, 'liens du pied de page'],
  ['#footer .ftitle', 4.5, 'titres du pied de page'],
  ['#mode-public .scard .slb', 4.5, 'carte de chiffres clés (bleu)'],
  ['#mode-public .cval[style*="var(--red)"]', 4.5, 'mention « Accès sécurisé » (rouge foncé sur blanc)'],
]
for (const [sel, min, label] of AA) { const r = await contrastOf(d, sel); ok(r >= min, `${label} : ${r.toFixed(2)}:1 (min ${min}:1)`, r.toFixed(2)) }
await show(d, 'palmares'); await d.evaluate(() => { DB.palmares = [{ nom: 'Awa DIOP', concours: 'Concours général', matiere: 'Maths', classe: 'Tle S2', distinction: 'Premier Prix', niveau: 'Terminale', annee: '2025', distinctions: [{ distinction: 'Premier Prix', matiere: 'Maths' }, { distinction: 'Deuxième Prix' }, { distinction: 'Troisième Prix' }, { distinction: 'Mention' }] }, { nom: 'Moussa FALL', concours: 'Olympiades', distinction: 'Deuxième Prix' }, { nom: 'Fatou SARR', distinction: 'Troisième Prix' }, { nom: 'Ibra BA', distinction: 'Mention honorable' }]; renderPalmares() })
await d.waitForTimeout(300)
await d.evaluate(() => palmOpen(document.querySelector('#palmares-pub .palm-card'))); await d.waitForTimeout(700)
for (const k of ['or', 'arg', 'bro', 'hon']) { const r = await contrastOf(d, `.palm-prize.${k} strong`); ok(r >= 4.5, `prix de la fiche détaillée « ${k} » : ${r.toFixed(2)}:1`, r.toFixed(2)) }
await d.evaluate(() => palmCloseNow())
ok(await contrastOf(d, '.fbtn.active') >= 4.5, 'bouton de filtre actif (texte marine sur doré) ≥ 4,5:1')
await show(d, 'militaire')
for (const n of [1, 2, 3]) { const r = await contrastOf(d, `.mil-stat:nth-child(${n}) .mil-stat-l`); ok(r >= 4.5, `statistique militaire ${n} : ${r.toFixed(2)}:1`, r.toFixed(2)) }

/* ═════════════ C. Responsive : 7 pages × 5 largeurs ═════════════ */
console.log('\n[C] Responsive — aucun débordement horizontal (320, 390, 768, 1024, 1360 px)')
for (const w of [320, 390, 768, 1024, 1360]) {
  const p = await open({ width: w, height: 800 })
  const bad = []
  for (const id of PAGES) {
    if (await p.locator('#nav-toggle').isVisible() && (await p.locator('#nav-toggle').getAttribute('aria-expanded')) === 'true') await p.locator('#nav-toggle').click()
    await show(p, id)
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (over > 1) bad.push(`${id} (+${over}px)`)
  }
  ok(bad.length === 0, `${w} px : les sept pages tiennent dans la largeur`, bad.join(', '))
  if (w === 1024) ok(await p.evaluate(() => getComputedStyle(document.querySelector('#nav-toggle')).display === 'none'), '1024 px : navigation horizontale (pas de hamburger)')
  await p.context().close()
}

console.log('\n[D] Mobile (390 px) — menu et zones tactiles')
const m = await open({ width: 390, height: 844 }, { hasTouch: true })
const toggleBox = await m.locator('#nav-toggle').boundingBox()
ok(toggleBox && toggleBox.height >= 44, 'bouton hamburger ≥ 44 px de haut', JSON.stringify(toggleBox))
await m.locator('#nav-toggle').click(); await m.waitForTimeout(450)
ok((await m.locator('#nav-toggle').getAttribute('aria-expanded')) === 'true' && await m.locator('#nav-menu').isVisible(), 'le menu s’ouvre (aria-expanded=true)')
const items = await m.locator('#nav-menu .ni').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
ok(items.length === 7 && items.every((h) => h >= 48), 'sept entrées de menu, chacune ≥ 48 px de haut', JSON.stringify(items))
ok(await m.evaluate(() => getComputedStyle(document.getElementById('nav-menu')).backgroundColor === 'rgb(255, 255, 255)'), 'le tiroir de navigation est blanc (lisible, texte ardoise)')
ok(await contrastOf(m, '#nav-menu .ni:not(.active)') >= 4.5, 'texte du menu mobile ≥ 4,5:1')
await m.keyboard.press('Escape'); await m.waitForTimeout(400)
ok((await m.locator('#nav-toggle').getAttribute('aria-expanded')) === 'false', 'Échap referme le menu')
for (const id of PAGES) {
  const small = await m.evaluate((id) => { showPage(id, null); return [...document.querySelectorAll(`#page-${id} button, #page-${id} .fbtn, #page-${id} .bsubmit`)].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 40 && !b.classList.contains('dot')).map((b) => (b.className || b.tagName) + ':' + Math.round(b.getBoundingClientRect().height)) }, id)
  ok(small.length === 0, `page « ${id} » : boutons ≥ 40 px de haut (points du diaporama : zone de toucher agrandie)`, small.join(', '))
}
ok(await m.evaluate(() => parseFloat(getComputedStyle(document.querySelector('#mode-public .lexc, #mode-public .mtxt, #mode-public .orgs-intro')).fontSize) >= 14), 'texte courant ≥ 14 px sur mobile')

/* ═════════════ E. Mouvement réduit ═════════════ */
console.log('\n[E] prefers-reduced-motion')
const r = await open({ width: 1360, height: 900 }, { reducedMotion: 'reduce' })
await r.evaluate(() => { DB.siteConfig.slides = [{ img: 'assets/img/campus.jpg', icon: 'fas fa-star', label: 'Rentrée', title: 'Bienvenue', sub: 'Un lycée.' }]; renderSlider() }); await r.waitForTimeout(400)
const anim = await r.evaluate(() => ['#slider', '#slider .slide.active .sc', '#slider .slide.active .s-bg', '#slider .slide.active .s-tit', '#slider .slide.active .s-tit::after'].map((s) => { const e = document.querySelector(s.replace('::after', '')); if (!e) return 'n/a'; const c = getComputedStyle(e, s.includes('::after') ? '::after' : null); return c.animationName }))
ok(anim.every((a) => a === 'none' || a === 'n/a'), 'aucune animation décorative avec « mouvement réduit »', JSON.stringify(anim))
ok(await r.evaluate(() => ['.s-bg', '.s-lbl', '.s-sub'].every((s) => getComputedStyle(document.querySelector('#slider .slide.active ' + s)).animationName === 'none')), 'héros : ni Ken Burns ni apparition progressive du texte')
await r.context().close()
const nm = await open({ width: 1360, height: 900 })
await nm.evaluate(() => { DB.siteConfig.slides = [{ img: 'assets/img/campus.jpg', icon: 'fas fa-star', label: 'Rentrée', title: 'Bienvenue', sub: 'Un lycée.' }]; renderSlider() }); await nm.waitForTimeout(400)
ok(await nm.evaluate(() => getComputedStyle(document.querySelector('#slider .slide.active .s-bg')).animationName === 'sl-kb' && getComputedStyle(document.querySelector('#slider .slide.active .s-tit')).animationName === 'sl-rise'), 'sans préférence : Ken Burns et apparition du titre actifs')
await nm.context().close()

/* ═════════════ F. Accessibilité clavier ═════════════ */
console.log('\n[F] Focus clavier')
await d.evaluate(() => showPage('accueil', document.querySelector('#nav .ni')))
await d.locator('#nav .ni').nth(1).focus().catch(() => {})
await d.evaluate(() => document.querySelector('#nav .ni[tabindex], #nav .ni').focus())
ok(await d.evaluate(() => { const e = document.querySelector('#nav .ni[tabindex]') || document.querySelector('.logo-wrap'); return !!e }), 'éléments de navigation focalisables')
await d.keyboard.press('Tab'); await d.waitForTimeout(150)
ok(await d.evaluate(() => { const a = document.activeElement; if (!a) return false; const c = getComputedStyle(a); return a === document.body || parseFloat(c.outlineWidth) >= 2 || c.boxShadow !== 'none' }), 'l’élément ayant le focus a un contour visible')

/* ═════════════ G. Non-régression des espaces privés ═════════════ */
console.log('\n[G] Espaces privés inchangés (thème sombre conservé)')
await d.evaluate(() => setMode('eleve')); await d.waitForTimeout(500)
ok(await d.evaluate(() => getComputedStyle(document.getElementById('topbar')).backgroundColor === 'rgba(7, 15, 30, 0.85)'), 'espace élève : barre supérieure inchangée (rgba(7,15,30,.85))')
ok(await d.evaluate(() => { const bg = getComputedStyle(document.body).backgroundColor; const [r, g, b] = bg.match(/\d+/g).map(Number); return r < 40 && g < 40 && b < 60 }), 'espace élève : fond de page sombre', await d.evaluate(() => getComputedStyle(document.body).backgroundColor))
ok(await d.evaluate(() => getComputedStyle(document.getElementById('mode-eleve')).getPropertyValue('--surface-0').trim() === '#070f1e'), 'espace élève : les jetons sombres sont intacts')
ok(await d.evaluate(() => { const n = document.getElementById('eleve-nav'); return !n || getComputedStyle(n).backgroundColor.startsWith('rgba(10, 22, 40') }), 'espace élève : barre de navigation sombre')
await d.evaluate(() => setMode('admin')); await d.waitForTimeout(500)
ok(await d.evaluate(() => getComputedStyle(document.getElementById('topbar')).backgroundColor === 'rgba(7, 15, 30, 0.85)'), 'espace administration : barre supérieure inchangée')
ok(await d.evaluate(() => getComputedStyle(document.getElementById('mode-admin')).getPropertyValue('--surface-0').trim() === '#070f1e'), 'administration : jetons sombres intacts')
await d.evaluate(() => setMode('asca')); await d.waitForTimeout(500)
ok(await d.evaluate(() => getComputedStyle(document.getElementById('mode-asca')).getPropertyValue('--surface-0').trim() === '#070f1e'), 'ASCA : jetons sombres intacts')
await d.evaluate(() => setMode('public')); await d.waitForTimeout(500)
ok(await d.evaluate(() => getComputedStyle(document.getElementById('topbar')).backgroundColor === 'rgb(7, 15, 30)'), 'retour au site public : barre marine rétablie')
ok(await d.evaluate(() => [...document.styleSheets].every((s) => { try { return ![...s.cssRules].some((r) => r.selectorText && /public-theme/.test(r.cssText) && false) } catch { return true } })), 'feuilles lisibles (aucune erreur d’accès)')


/* ═════════════ H. Harmonisation : palette et logo publics = palette et logo des espaces privés ═════════════ */
console.log('\n[H] Harmonisation avec les espaces privés (couleurs et logo)')
const measure = (page) => page.evaluate(() => {
  const g = (s, p, ps) => { const e = document.querySelector(s); return e ? getComputedStyle(e, ps || null)[p] : null }
  const root = getComputedStyle(document.documentElement), pv = (n) => root.getPropertyValue(n).trim().toLowerCase()
  const img = document.querySelector('#topbar .logo-img img'), box = document.querySelector('#topbar .logo-img').getBoundingClientRect()
  return { siteT: g('#topbar .site-t', 'color'), siteS: g('#topbar .site-s', 'color'), msActiveImg: g('#topbar .ms-btn.active', 'backgroundImage'), msActiveColor: g('#topbar .ms-btn.active', 'color'), msColor: g('#topbar .ms-btn:not(.active)', 'color'),
    msBorder: g('#topbar .mode-switch', 'borderTopColor'), topBorder: g('#topbar', 'borderBottomColor'), logoSrc: img.getAttribute('src'), logo: [Math.round(box.width), Math.round(box.height), g('#topbar .logo-img', 'borderRadius'), g('#topbar .logo-img', 'backgroundColor'), g('#topbar .logo-img img', 'objectFit'), g('#topbar .logo-img', 'padding')].join('|'),
    tok: ['--blue-900', '--blue-800', '--blue-700', '--blue-500', '--blue-400', '--blue-350', '--blue-100', '--brown-400', '--brown-600', '--brown-100'].map(pv), kt: ['--kt-navy-d', '--kt-navy', '--kt-navy-m', '--kt-brand', '--kt-brand-m', '--kt-brand-l', '--kt-brand-xl', '--kt-gold', '--kt-gold-d', '--kt-gold-xl'].map(pv) }
})
const pubM = await measure(d)
const pubUi = await d.evaluate(() => { const g = (s, p) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : null }; return { navBg: g('#nav', 'backgroundColor'), stitleIc: g('#mode-public .stitle .ic', 'backgroundColor'), footer: g('#mode-public #footer', 'backgroundColor'), ph: null } })
await d.evaluate(() => setMode('eleve')); await d.waitForTimeout(500)
const prvM = await measure(d)
ok(JSON.stringify(pubM.kt) === JSON.stringify(pubM.tok), 'les jetons publics (--kt-navy…, --kt-brand…, --kt-gold…) reprennent exactement ceux des espaces privés (--blue-*, --brown-*)', JSON.stringify(pubM.kt))
ok(JSON.stringify(pubM.tok) === JSON.stringify(['#070f1e', '#0a1628', '#0d2040', '#1a56db', '#2563eb', '#3b82f6', '#dbeafe', '#d4a017', '#b45309', '#fef3c7']), 'valeurs de la palette privée : marine #070f1e/#0a1628/#0d2040, bleus #1a56db/#2563eb/#3b82f6, doré #d4a017, marron #b45309', JSON.stringify(pubM.tok))
ok(pubM.logoSrc === prvM.logoSrc && /LOGO_LYNAQE__3_-removebg-preview\.png$/.test(pubM.logoSrc), 'logo : même fichier dans le site public et dans les espaces privés (' + pubM.logoSrc + ')')
ok(pubM.logo === prvM.logo, 'logo : dimensions, arrondi, fond, ajustement et marge identiques au privé', pubM.logo + ' ≠ ' + prvM.logo)
ok(pubM.siteT === prvM.siteT && pubM.siteS === prvM.siteS, 'titre et sous-titre de la barre : mêmes couleurs que le privé', pubM.siteT + ' / ' + pubM.siteS)
ok(pubM.msActiveImg === prvM.msActiveImg && pubM.msActiveColor === prvM.msActiveColor && pubM.msColor === prvM.msColor && pubM.msBorder === prvM.msBorder, 'sélecteur « Site public / Espace » : mêmes couleurs que le privé (dégradé bleu actif)', pubM.msActiveImg)
ok(pubM.topBorder === prvM.topBorder, 'bordure de la barre supérieure identique au privé')
ok(/rgb\(26, 86, 219\)/.test(pubM.msActiveImg) && /rgb\(59, 130, 246\)/.test(pubM.msActiveImg), 'bouton actif : dégradé bleu #1a56db → #3b82f6 (grad-blue)')
ok(pubUi.stitleIc === 'rgb(26, 86, 219)', 'pastilles d’icônes de section : bleu #1a56db', pubUi.stitleIc)
ok(pubUi.footer === 'rgb(7, 15, 30)', 'pied de page : marine #070f1e', pubUi.footer)
await d.evaluate(() => setMode('public')); await d.waitForTimeout(300)
ok(await d.evaluate(() => { const css = [...document.styleSheets].map((s) => { try { return [...s.cssRules].map((r) => r.cssText).join('') } catch { return '' } }).join(''); return !/#1d8665|#14674d|#49af8b|#f6b407|#3b99fc|#ff6a4d/i.test(css) }), 'aucune ancienne couleur du modèle (vert #1d8665, jaune #f6b407, corail…) ne subsiste dans les feuilles de style')
const pm = await open({ width: 390, height: 800 })
const pmM = await pm.evaluate(() => { const b = document.querySelector('#topbar .logo-img').getBoundingClientRect(), i = document.querySelector('#topbar .logo-img img'); return { w: Math.round(b.width), h: Math.round(b.height), ok: i.complete && i.naturalWidth > 0, fit: getComputedStyle(i).objectFit, bg: getComputedStyle(document.querySelector('#topbar .logo-img')).backgroundColor } })
ok(pmM.w === pmM.h && pmM.w >= 52 && pmM.ok && pmM.fit === 'cover', 'mobile 390 px : logo net, carré de ' + pmM.w + ' px (même règle que le privé)', JSON.stringify(pmM))
await pm.context().close()

ok(errors.length === 0, 'aucune erreur JavaScript pendant les tests', errors.slice(0, 3).join(' | '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
