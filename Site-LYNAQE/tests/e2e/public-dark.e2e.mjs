// Thème clair / sombre du site public (assets/css/public-dark.css, assets/js/theme.js, bouton #theme-toggle de la barre supérieure) :
// clair par défaut, bascule instantanée, mémorisation (localStorage) après actualisation et navigation, application aux sept pages
// publiques (contrastes mesurés), bouton accessible au clavier et sur mobile, stockage indisponible, « mouvement réduit »,
// et NON-RÉGRESSION des espaces privés (Élève, Administration, Professeur/ASCA : aucune règle sombre ne les cible, le bouton y est masqué).
// Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README). Captures : shots/dark-*.png
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'

const BASE = 'http://localhost:8099/?emulator=1'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
const PAGES = ['accueil', 'palmares', 'lecon', 'journal', 'vie-scolaire', 'militaire', 'contacts']

async function open(viewport = { width: 1360, height: 900 }, { init, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport, ...opts })
  if (init) await ctx.addInitScript(init)
  const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.DB && document.getElementById('orgs-container'), null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.waitForTimeout(600)
  return page
}
const show = async (page, id) => { await page.evaluate((id) => { showPage(id, document.querySelector(`#nav .ni[onclick*="'${id}'"]`)); document.querySelectorAll('.reveal, .rl, .rr').forEach((e) => e.classList.add('on')) }, id); await page.waitForTimeout(450) }
const theme = (page) => page.evaluate(() => document.documentElement.getAttribute('data-theme'))
const stored = (page) => page.evaluate(() => { try { return localStorage.getItem('lynaqe-theme') } catch (e) { return 'ERR' } })
const bg = (page, sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel)
const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
const ratio = (a, b) => { const A = lum(a), B = lum(b); return (Math.max(A, B) + .05) / (Math.min(A, B) + .05) }
const rgb = (s) => (s.match(/[\d.]+/g) || []).slice(0, 3).map(Number)
const contrast = async (page, sel) => {
  const c = await page.evaluate((sel) => {
    const el = document.querySelector(sel); if (!el) return null
    const fg = getComputedStyle(el).color; let n = el, b = 'rgb(7, 15, 30)'
    while (n) { const v = getComputedStyle(n).backgroundColor; const m = v.match(/[\d.]+/g); if (m && (m[3] === undefined || +m[3] > .5)) { b = v; break } n = n.parentElement }
    return { fg, bg: b }
  }, sel)
  return c ? ratio(rgb(c.fg), rgb(c.bg)) : 0
}
/* Éléments de texte illisibles (contraste < 3:1) ou grandes surfaces claires dans une page publique, en thème sombre */
const audit = (page, id) => page.evaluate((id) => {
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4) }; return .2126 * f(r) + .7152 * f(g) + .0722 * f(b) }
  const parse = (s) => (s.match(/[\d.]+/g) || [0, 0, 0, 0]).map(Number)
  const bgOf = (el) => { for (let n = el; n; n = n.parentElement) { const c = parse(getComputedStyle(n).backgroundColor); if ((c[3] === undefined ? 1 : c[3]) > .5) return c.slice(0, 3) } return [7, 15, 30] }
  const out = new Set()
  const scope = [...document.querySelectorAll(`#page-${id} *`), ...(id === 'accueil' ? document.querySelectorAll('.partners-section *, #footer *') : [])]
  for (const el of scope) {
    if (!el.offsetParent || el.tagName === 'IMG' || el.closest('.partner-logo, .scard, .mil-stat, .ph, #slider, .oc-sel, .mbadge-logo')) continue
    const cs = getComputedStyle(el), b = bgOf(el), f = parse(cs.color)
    const L1 = lum(b), L2 = lum(f.slice(0, 3)), r = (Math.max(L1, L2) + .05) / (Math.min(L1, L2) + .05)
    const texte = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1)
    const bgc = parse(cs.backgroundColor), fondClair = lum(bgc.slice(0, 3)) > .45 && (bgc[3] === undefined ? 1 : bgc[3]) > .5
    if ((texte && r < 3) || fondClair) out.add(el.tagName.toLowerCase() + '.' + String(el.className || '').split(/\s+/).slice(0, 2).join('.') + (texte ? ` (${r.toFixed(1)}:1)` : ' (fond clair)'))
  }
  return [...out].slice(0, 8)
}, id)
const seed = (page) => page.evaluate(() => {
  DB.palmares = [{ nom: 'Awa DIOP', concours: 'Concours général', matiere: 'Maths', classe: 'Tle S2', distinction: 'Premier Prix', niveau: 'Niveau National', annee: '2025', distinctions: [{ distinction: 'Premier Prix', matiere: 'Maths' }, { distinction: 'Deuxième Prix' }, { distinction: 'Troisième Prix' }, { distinction: 'Mention' }] }, { nom: 'Moussa FALL', concours: 'Olympiades', distinction: 'Deuxième Prix' }, { nom: 'Fatou SARR', distinction: 'Médaille de bronze' }, { nom: 'Ibra BA', distinction: 'Mention' }]; renderPalmares()
  DB.lecons = [{ _id: 'a', theme: 'Citoyenneté', titre: 'Le respect du bien commun', eleve: 'Awa DIOP', matricule: 'M123', classe: 'Tle S2', datePub: '2025-01-10', video: 'https://youtu.be/dQw4w9WgXcQ' }]; renderLecons()
  DB.journal.numeros = [{ _id: 'j1', titre: 'Le Lynaqéen n°1', numero: '1', date: 'Mai 2026', desc: 'Premier numéro.', pdfUrl: 'https://example.com/x.pdf' }]
  DB.journal.actus = [{ tag: 'Sport', titre: 'Victoire', desc: 'Finale.' }]; renderJournal()
})

/* ═════════════ A. Nouveau visiteur : thème clair par défaut ═════════════ */
console.log('\n[A] Nouveau visiteur — thème clair (apparence actuelle) par défaut')
const a = await open()
ok(await a.locator('#theme-toggle').count() === 1 && await a.locator('#theme-toggle').isVisible(), 'le bouton de thème est présent et visible dans la barre supérieure')
ok(await a.evaluate(() => { const b = document.getElementById('theme-toggle'), e = document.getElementById('btn-espace'); return b.closest('.mode-switch') && e.closest('.mode-switch') && b.getBoundingClientRect().left >= e.getBoundingClientRect().right - 1 }), 'le bouton est placé dans le sélecteur de mode, à droite de « Espace »')
ok(await theme(a) === null, 'aucun attribut data-theme : thème clair', String(await theme(a)))
ok(await stored(a) === null, 'aucune préférence écrite sans action de l’utilisateur')
ok(await bg(a, '#mode-public') === 'rgb(255, 255, 255)', 'fond du site public : blanc (thème d’origine)')
ok(await bg(a, '#topbar') === 'rgb(7, 15, 30)' && await bg(a, '#nav') === 'rgb(10, 22, 40)', 'barre supérieure et navigation : marine d’origine')
ok((await a.locator('#theme-toggle').getAttribute('aria-label')) === 'Passer au thème sombre', 'nom accessible : « Passer au thème sombre »')
ok(await a.evaluate(() => { const b = document.getElementById('theme-toggle'); return b.tagName === 'BUTTON' && b.type === 'button' && !b.textContent.trim() && b.querySelectorAll('i.ic-moon[aria-hidden="true"], i.ic-sun[aria-hidden="true"]').length === 2 }), 'bouton natif, icônes décoratives (Font Awesome), aucun texte superflu')
ok(await a.evaluate(() => { const i = (s) => +getComputedStyle(document.querySelector('#theme-toggle ' + s)).opacity; return i('.ic-moon') === 1 && i('.ic-sun') === 0 }), 'thème clair : la lune est affichée (thème vers lequel on bascule)')
await a.screenshot({ path: 'shots/dark-A-clair.png', clip: { x: 0, y: 0, width: 1360, height: 140 } })

/* ═════════════ B. Bascule, mémorisation, retour ═════════════ */
console.log('\n[B] Bascule instantanée et mémorisation')
await seed(a)
await a.evaluate(() => { window.__sw = false; new MutationObserver(() => { if (document.documentElement.classList.contains('theme-switching')) window.__sw = true }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }) })
await a.locator('#theme-toggle').click()
ok(await theme(a) === 'dark', 'un clic : data-theme="dark" immédiatement')
ok(await a.evaluate(() => window.__sw === true), 'classe de transition posée pendant le fondu')
await a.waitForTimeout(700)
ok(await a.evaluate(() => !document.documentElement.classList.contains('theme-switching')), 'classe de transition retirée après le fondu (aucun coût permanent)')
ok(await stored(a) === 'dark', 'choix mémorisé dans localStorage (lynaqe-theme = dark)')
ok(await bg(a, '#mode-public') === 'rgb(7, 15, 30)', 'fond du site public : marine #070f1e', await bg(a, '#mode-public'))
ok((await a.locator('#theme-toggle').getAttribute('aria-label')) === 'Passer au thème clair', 'nom accessible mis à jour : « Passer au thème clair »')
ok(await a.evaluate(() => { const i = (s) => +getComputedStyle(document.querySelector('#theme-toggle ' + s)).opacity; return i('.ic-sun') === 1 && i('.ic-moon') === 0 }), 'thème sombre : le soleil est affiché')
await a.screenshot({ path: 'shots/dark-B-sombre.png', clip: { x: 0, y: 0, width: 1360, height: 140 } })
await a.reload({ waitUntil: 'domcontentloaded' })
ok(await theme(a) === 'dark', 'après actualisation : le thème sombre est conservé (posé avant le premier affichage)')
await a.waitForFunction(() => typeof setMode === 'function' && document.getElementById('orgs-container'), null, { timeout: 150000 })
ok(await a.evaluate(() => document.getElementById('theme-toggle').getAttribute('aria-label') === 'Passer au thème clair'), 'le bouton reflète le thème mémorisé après actualisation')
await a.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
await seed(a)
await a.locator('#theme-toggle').click(); await a.waitForTimeout(700)
ok(await theme(a) === null && await stored(a) === 'light' && await bg(a, '#mode-public') === 'rgb(255, 255, 255)', 'second clic : retour au thème clair, mémorisé (light)')
await a.locator('#theme-toggle').click(); await a.waitForTimeout(700)

/* ═════════════ C. Les sept pages publiques en thème sombre ═════════════ */
console.log('\n[C] Navigation : le thème sombre s’applique aux sept pages publiques')
for (const id of PAGES) {
  await show(a, id)
  const t = await theme(a), fond = await bg(a, '#mode-public'), body = await a.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const bad = await audit(a, id)
  ok(t === 'dark' && fond === 'rgb(7, 15, 30)' && body === 'rgb(7, 15, 30)', `page « ${id} » : thème conservé, fond sombre`, `${t} ${fond} ${body}`)
  ok(bad.length === 0, `page « ${id} » : aucun texte illisible (< 3:1) ni surface claire résiduelle`, bad.join(' | '))
  await a.screenshot({ path: `shots/dark-C-${id}.png`, fullPage: false })
}
console.log('\n    Contrastes WCAG mesurés en thème sombre (texte courant ≥ 4,5:1)')
await show(a, 'accueil')
for (const [sel, label] of [['#mode-public .stitle', 'titres de section'], ['#mode-public .inst-lead', 'texte de présentation'], ['#mode-public .inst-card p', 'texte des cartes'], ['#mode-public .inst-link', 'liens des cartes'], ['#mode-public .dirx-msg-h', 'intertitre du message'], ['#footer p', 'pied de page'], ['#nav .ni:not(.active)', 'navigation']]) {
  const r = await contrast(a, sel); ok(r >= 4.5, `${label} : ${r.toFixed(2)}:1`, r.toFixed(2))
}
await show(a, 'palmares')
ok(await contrast(a, '.palm-student-name') >= 7 && await contrast(a, '.palm-card-cls') >= 4.5, 'cartes du palmarès : nom ≥ 7:1, classe ≥ 4,5:1')
await a.evaluate(() => palmOpen(document.querySelector('#palmares-pub .palm-card'))); await a.waitForTimeout(700)
for (const k of ['or', 'arg', 'bro', 'hon']) { const r = await contrast(a, `.palm-prize.${k} strong`); ok(r >= 4.5, `prix de la fiche détaillée « ${k} » : ${r.toFixed(2)}:1`, r.toFixed(2)) }
ok(await contrast(a, '.palm-d-name') >= 7 && await contrast(a, '.palm-prize-sub') >= 4.5, 'fiche détaillée : nom ≥ 7:1, matière / niveau ≥ 4,5:1')
await a.evaluate(() => palmCloseNow())
await show(a, 'lecon')
ok(await contrast(a, '.lvc-title') >= 7 && await contrast(a, '.lvc-meta') >= 4.5 && await contrast(a, '.lvc-theme') >= 4.5, 'leçons de vie : titre, informations et thème lisibles')
await show(a, 'contacts')
for (const [sel, label] of [['.clabel', 'étiquettes de contact'], ['.cval', 'valeurs de contact'], ['.fg label', 'libellés du formulaire'], ['.fg input', 'champ du formulaire']]) { const r = await contrast(a, `#page-contacts ${sel}`); ok(r >= 4.5, `contacts : ${label} ${r.toFixed(2)}:1`, r.toFixed(2)) }
await show(a, 'militaire')
ok(await contrast(a, '.mdash-tile.active .mdash-t') >= 4.5 && await contrast(a, '.oc-title') >= 4.5, 'militaire : rubrique active et organigramme lisibles')

/* ═════════════ D. Espaces privés inchangés ═════════════ */
console.log('\n[D] Espaces privés : aucun effet du thème sombre (bouton masqué, couleurs identiques)')
const snap = (page, mode) => page.evaluate((mode) => {
  const g = (s, p) => { const e = document.querySelector(s); return e ? getComputedStyle(e)[p] : null }
  const tok = (s, n) => { const e = document.querySelector(s); return e ? getComputedStyle(e).getPropertyValue(n).trim() : null }
  return { topbar: g('#topbar', 'backgroundColor'), body: getComputedStyle(document.body).backgroundColor, bodyColor: getComputedStyle(document.body).color, surface: tok('#mode-' + mode, '--surface-0'), surface1: tok('#mode-' + mode, '--surface-1'), gray50: tok('#mode-' + mode, '--gray-50'), kt: tok('#mode-' + mode, '--kt-bg'), toggle: g('#theme-toggle', 'display'),
    site: g('#topbar .site-t', 'color'), logo: g('#topbar .logo-img', 'width') }
}, mode)
const privSnaps = {}
for (const mode of ['eleve', 'admin', 'asca']) {
  await a.evaluate((m) => setMode(m), mode); await a.waitForTimeout(500)
  const dark = await snap(a, mode)
  await a.evaluate(() => document.documentElement.removeAttribute('data-theme')); await a.waitForTimeout(100)
  const light = await snap(a, mode)
  await a.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark')); await a.waitForTimeout(100)
  privSnaps[mode] = { dark, light }
  const { toggle: td, ...d } = dark, { toggle: tl, ...l } = light
  ok(JSON.stringify(d) === JSON.stringify(l), `espace « ${mode} » : barre, fond, jetons et couleurs identiques en thème clair et sombre`, JSON.stringify(d) + ' ≠ ' + JSON.stringify(l))
  ok(dark.surface === '#070f1e' && dark.surface1 === '#0d1a2e', `espace « ${mode} » : jetons sombres d’origine intacts (aucun jeton --kt-* du thème)`, JSON.stringify(dark))
  ok(td === 'none', `espace « ${mode} » : le bouton de thème est masqué`, td)
}
await a.evaluate(() => setMode('public')); await a.waitForTimeout(500)
ok(await theme(a) === 'dark' && await a.locator('#theme-toggle').isVisible() && await bg(a, '#mode-public') === 'rgb(7, 15, 30)', 'retour au site public : le thème sombre est conservé et le bouton réapparaît')
ok(await a.evaluate(() => [...document.querySelectorAll('link[rel=stylesheet]')].some((l) => /assets\/css\/public-dark\.css$/.test(l.getAttribute('href') || ''))), 'la feuille public-dark.css est chargée')
{
  const css = readFileSync(new URL('../../assets/css/public-dark.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/@media[^{]*\{/g, '')
  const sels = [...css.matchAll(/([^{}@]+)\{/g)].map((m) => m[1].trim()).filter(Boolean).flatMap((x) => { const out = []; let d = 0, cur = ''; for (const ch of x) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && d === 0) { out.push(cur.trim()); cur = '' } else cur += ch } out.push(cur.trim()); return out })
  const permis = (p) => /^html\[data-theme="dark"\] (#mode-public|#vs-public|#page-militaire|body:has\(> #mode-public:not\(\[style\*="none"\]\)\))/.test(p) || /^body:has\(> #mode-public(:not)?\[?\(?\[?style\*="none"/.test(p) || /^(\.theme-toggle|html\.theme-switching|html\[data-theme="dark"\] \.theme-toggle)/.test(p)
  const hors = sels.filter((p) => !permis(p))
  ok(sels.length > 60 && hors.length === 0, `public-dark.css : ${sels.length} sélecteurs, tous cantonnés à #mode-public, à la barre supérieure en mode public ou au bouton`, hors.slice(0, 4).join(' | '))
}

/* ═════════════ E. Clavier et accessibilité ═════════════ */
console.log('\n[E] Clavier et accessibilité')
await a.evaluate(() => document.documentElement.removeAttribute('data-theme')); await a.evaluate(() => { try { localStorage.removeItem('lynaqe-theme') } catch (e) {} })
await a.locator('#btn-espace').focus()
await a.keyboard.press('Tab'); await a.waitForTimeout(100)
ok(await a.evaluate(() => document.activeElement && document.activeElement.id === 'theme-toggle'), 'Tab depuis « Espace » : le bouton de thème reçoit le focus')
ok(await a.evaluate(() => { const c = getComputedStyle(document.activeElement); return parseFloat(c.outlineWidth) >= 2 && c.outlineStyle !== 'none' }), 'contour de focus visible')
await a.keyboard.press('Enter'); await a.waitForTimeout(650)
ok(await theme(a) === 'dark', 'Entrée : bascule vers le thème sombre')
await a.keyboard.press('Space'); await a.waitForTimeout(650)
ok(await theme(a) === null, 'Espace : retour au thème clair')
ok(await a.evaluate(() => document.activeElement.id === 'theme-toggle'), 'le focus reste sur le bouton après la bascule')

/* ═════════════ F. Mobile et petits écrans ═════════════ */
console.log('\n[F] Responsive — bouton accessible et aucun débordement (320, 360, 390, 768, 1024, 1360 px)')
for (const w of [320, 360, 390, 768, 1024, 1360]) {
  const p = await open({ width: w, height: 800 }, { hasTouch: w < 800, init: () => { try { localStorage.setItem('lynaqe-theme', 'dark') } catch (e) {} } })
  const box = await p.locator('#theme-toggle').boundingBox()
  const vis = await p.locator('#theme-toggle').isVisible()
  const tbBox = await p.evaluate(() => { const t = document.getElementById('topbar').getBoundingClientRect(), m = document.querySelector('.mode-switch').getBoundingClientRect(); return { right: Math.round(m.right), tbRight: Math.round(t.right) } })
  ok(vis && box && box.x >= 0 && box.x + box.width <= w + 0.5 && tbBox.right <= w, `${w} px : bouton visible et dans l’écran (${box ? Math.round(box.width) + '×' + Math.round(box.height) : '—'} px)`, JSON.stringify({ box, tbBox }))
  if (w <= 820) ok(box && box.height >= 44 && box.width >= 36, `${w} px : zone tactile ≥ 44 px de haut (${Math.round(box.width)}×${Math.round(box.height)})`, JSON.stringify(box))
  await p.evaluate(() => { DB.palmares = [{ nom: 'Awa DIOP', concours: 'CG', distinction: 'Premier Prix' }]; renderPalmares() })
  const bad = []
  for (const id of PAGES) {
    if (await p.locator('#nav-toggle').isVisible() && (await p.locator('#nav-toggle').getAttribute('aria-expanded')) === 'true') await p.locator('#nav-toggle').click()
    await show(p, id)
    const over = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    if (over > 1) bad.push(`${id} (+${over}px)`)
  }
  ok(bad.length === 0, `${w} px (thème sombre) : les sept pages tiennent dans la largeur`, bad.join(', '))
  if (w === 390) {
    await show(p, 'accueil')
    await p.locator('#nav-toggle').click(); await p.waitForTimeout(450)
    ok(await p.evaluate(() => getComputedStyle(document.getElementById('nav-menu')).backgroundColor === 'rgb(13, 26, 46)') && await contrast(p, '#nav-menu .ni:not(.active)') >= 4.5, 'mobile : le tiroir de navigation est sombre et lisible (≥ 4,5:1)')
    await p.screenshot({ path: 'shots/dark-F-mobile-menu.png' })
    await p.keyboard.press('Escape'); await p.waitForTimeout(300)
    await p.locator('#theme-toggle').tap(); await p.waitForTimeout(650)
    ok(await theme(p) === null && await stored(p) === 'light', 'mobile : un toucher sur le bouton rétablit le thème clair')
    await p.locator('#theme-toggle').tap(); await p.waitForTimeout(650)
    await p.screenshot({ path: 'shots/dark-F-mobile.png' })
  }
  if (w === 320) await p.screenshot({ path: 'shots/dark-F-320.png', clip: { x: 0, y: 0, width: 320, height: 130 } })
  await p.context().close()
}

/* ═════════════ G. Stockage indisponible, mouvement réduit ═════════════ */
console.log('\n[G] Cas limites')
const ns = await open({ width: 1360, height: 900 }, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('stockage bloqué') } }) } })
await ns.locator('#theme-toggle').click(); await ns.waitForTimeout(650)
ok(await theme(ns) === 'dark', 'localStorage inaccessible : la bascule fonctionne pour la session, sans erreur')
await ns.locator('#theme-toggle').click(); await ns.waitForTimeout(650)
ok(await theme(ns) === null, 'localStorage inaccessible : retour au thème clair')
await ns.context().close()
const rm = await open({ width: 1360, height: 900 }, { reducedMotion: 'reduce' })
await rm.locator('#theme-toggle').click(); await rm.waitForTimeout(100)
ok(await theme(rm) === 'dark' && await rm.evaluate(() => { const c = getComputedStyle(document.getElementById('theme-toggle')); const d = getComputedStyle(document.querySelector('#theme-toggle .ic-sun')); return parseFloat(c.transitionDuration) === 0 && parseFloat(d.transitionDuration) === 0 && parseFloat(getComputedStyle(document.querySelector('#mode-public .stitle')).transitionDuration || '0') === 0 }), '« mouvement réduit » : bascule immédiate, aucune transition')
await rm.context().close()
const nm = await open({ width: 1360, height: 900 })
await nm.evaluate(() => { window.__td = null; new MutationObserver(() => { if (!window.__td && document.documentElement.classList.contains('theme-switching')) window.__td = { corps: parseFloat(getComputedStyle(document.querySelector('#mode-public .stitle')).transitionDuration), icone: parseFloat(getComputedStyle(document.querySelector('#theme-toggle .ic-sun')).transitionDuration) } }).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] }) })
await nm.locator('#theme-toggle').click(); await nm.waitForTimeout(100)
ok(await nm.evaluate(() => window.__td && window.__td.corps > 0 && window.__td.icone > 0), 'sans préférence : fondu de couleurs et animation des icônes actifs pendant la bascule', JSON.stringify(await nm.evaluate(() => window.__td)))
await nm.context().close()
const old = await open({ width: 1360, height: 900 }, { init: () => { try { localStorage.setItem('lynaqe-theme', 'n-importe-quoi') } catch (e) {} } })
ok(await theme(old) === null, 'valeur mémorisée invalide : thème clair')
await old.context().close()
await a.context().close()

ok(errors.length === 0, 'aucune erreur JavaScript pendant les tests', errors.slice(0, 3).join(' | '))
await browser.close()
console.log(`\n${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
