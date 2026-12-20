// Page d'accueil — trois sections affinées : slider, messages de la direction (deux niveaux), équipe (deux carrousels continus).
// Vérifie le comportement (fondu, pagination, compteur, pause, balayage, mouvement réduit), la structure (Colonel puis Directeur des études,
// empilés et jamais côte à côte, photo à gauche de l'identité, message juste après la carte), les deux carrousels (séparés, 8 et 33 cartes,
// défilement continu, pause au survol, flèches, bouton pause, glisser, mouvement réduit), l'absence de débordement (320 → 1360 px)
// et l'absence d'erreurs JavaScript. Émulateurs requis : auth, firestore. Serveur du site sur le port 8099 (voir README).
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
  page.on('console', (m) => { if (m.type() === 'error' && !/favicon|ERR_|Failed to load resource|net::|Error loading|@firebase|FirebaseError/i.test(m.text())) errors.push('console: ' + m.text()) })
  page.on('response', (r) => { const u = r.url(); if (r.status() >= 400 && u.startsWith('http://localhost:8099')) errors.push(r.status() + ' ' + u) })
  await page.goto(BASE, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.DB && document.getElementById('orgs-container'), null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.waitForTimeout(500)
  return page
}
/* Trois diapositives de démonstration réutilisant des images déjà présentes dans le projet, et des messages de test */
const seed = (page) => page.evaluate(() => {
  DB.siteConfig.slides = [
    { img: 'assets/img/campus.jpg', icon: 'fas fa-star', label: 'Rentrée', title: 'Bienvenue au LYNAQE', sub: 'Un lycée d’excellence.' },
    { img: 'assets/img/apercu.jpg', icon: 'fas fa-book', label: 'Excellence', title: 'Réussir ensemble', sub: 'Discipline et savoir.' },
    { img: 'assets/img/bubliothèque.jpg', icon: 'fas fa-flag', label: 'Vie scolaire', title: 'Un campus vivant', sub: 'Clubs, sport et culture.' }]
  renderSlider()
  DB.commandant = { nom: 'Colonel TEST', msg: 'Premier paragraphe du message.\n\nSecond paragraphe du message du Colonel.' }
  DB.proviseur = { nom: 'Directeur TEST', msg: 'Message du directeur des études.' }
  renderAccueil()
})
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
const activeIdx = (page) => page.evaluate(() => [...document.querySelectorAll('#slider .slide')].findIndex((s) => s.classList.contains('active')))
const sl = (page, id) => page.locator('#team-' + id + ' .team-viewport')
const scrollOf = (page, id) => sl(page, id).evaluate((e) => e.scrollLeft)

/* ═════════════ A. Slider ═════════════ */
console.log('\n[A] Slider — transitions, navigation, accessibilité')
const d = await open(); await seed(d); await d.waitForTimeout(700)
ok(await d.locator('#slider .slide').count() === 3 && await d.locator('#sdots .dot').count() === 3, 'trois diapositives et trois indicateurs (nombre conservé)')
ok(await activeIdx(d) === 0 && await d.locator('#sdots .dot.active').count() === 1, 'la première diapositive est active, un seul indicateur actif')
ok(await d.evaluate(() => { const o = [...document.querySelectorAll('#slider .slide')].map((s) => parseFloat(getComputedStyle(s).opacity)); return o[0] > .9 && o[1] < .1 && o[2] < .1 }), 'fondu enchaîné : seule la diapositive active est visible')
ok((await d.locator('#s-count').innerText()).replace(/\s+/g, '') === '01/03', 'compteur « 01 / 03 »')
ok(await d.locator('#slider').getAttribute('role') === 'region' && await d.locator('#slider').getAttribute('aria-roledescription') === 'carrousel', 'le slider est une région « carrousel » accessible')
ok(await d.locator('#slider .slide').evaluateAll((s) => s.every((e, i) => e.getAttribute('aria-roledescription') === 'diapositive' && e.getAttribute('aria-label') === (i + 1) + ' sur ' + s.length)), 'chaque diapositive porte son rang (« 1 sur 3 »)')
await d.locator('#slider .sarr.r').click(); await d.waitForTimeout(300)
ok(await activeIdx(d) === 1 && (await d.locator('#s-count').innerText()).replace(/\s+/g, '') === '02/03', 'flèche suivante : diapositive 2, compteur mis à jour')
await d.locator('#slider .sarr.l').click(); await d.locator('#slider .sarr.l').click(); await d.waitForTimeout(300)
ok(await activeIdx(d) === 2, 'flèche précédente : retour en boucle sur la dernière diapositive')
await d.locator('#sdots .dot').nth(1).click(); await d.waitForTimeout(300)
ok(await activeIdx(d) === 1 && await d.locator('#sdots .dot').nth(1).getAttribute('aria-current') === 'true', 'un indicateur ouvre la diapositive correspondante')
ok(await d.locator('#slider .sarr').evaluateAll((b) => b.every((e) => e.tagName === 'BUTTON' && e.getAttribute('aria-label'))), 'les flèches sont de vrais boutons étiquetés')
// bouton pause
await d.locator('#s-play').click()
ok(await d.locator('#s-play').getAttribute('aria-pressed') === 'true' && await d.locator('#slider.is-paused').count() === 1, 'le bouton pause arrête le diaporama (aria-pressed=true)')
const before = await activeIdx(d); await d.mouse.move(5, 5); await d.waitForTimeout(7900)
ok(await activeIdx(d) === before, 'en pause, aucune avance automatique (8 s)')
await d.locator('#s-play').click(); await d.mouse.move(5, 5)
ok(await d.locator('#s-play').getAttribute('aria-pressed') === 'false', 'reprise du diaporama')
// avance automatique
await d.locator('#sdots .dot').nth(0).click(); await d.mouse.move(5, 5); await d.waitForTimeout(7900)
ok(await activeIdx(d) === 1, 'avance automatique toutes les 7 s')
// survol
await d.locator('#slider').hover(); const idxH = await activeIdx(d); await d.waitForTimeout(7900)
ok(await activeIdx(d) === idxH, 'le survol met le diaporama en pause')
await d.mouse.move(5, 5)
// balayage tactile (événements synthétiques)
const sw = await d.evaluate(async () => {
  const el = document.getElementById('slider'), r = el.getBoundingClientRect(), y = r.top + r.height / 2
  const mk = (type, x) => { const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y }); el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], changedTouches: [t] })) }
  const i0 = [...document.querySelectorAll('#slider .slide')].findIndex((s) => s.classList.contains('active'))
  mk('touchstart', r.left + r.width * .8); mk('touchend', r.left + r.width * .3)
  await new Promise((res) => setTimeout(res, 250))
  return [i0, [...document.querySelectorAll('#slider .slide')].findIndex((s) => s.classList.contains('active'))]
})
ok(sw[1] === (sw[0] + 1) % 3, 'balayage vers la gauche : diapositive suivante', JSON.stringify(sw))
// images / contenu inchangés
ok(await d.locator('#slider .slide .s-tit').evaluateAll((e) => e.map((x) => x.textContent).join('|') === 'Bienvenue au LYNAQE|Réussir ensemble|Un campus vivant'), 'titres des diapositives inchangés (contenu administrable conservé)')
ok(await d.evaluate(() => { const s = document.querySelector('#slider .slide.active .s-bg'), k = document.getElementById('slider').getBoundingClientRect(), r = s.getBoundingClientRect(); return r.width >= k.width && r.height >= k.height }), 'la photographie occupe tout le cadre du héros (immersif)')
ok(await d.evaluate(() => (getComputedStyle(document.querySelector('#slider .slide.active .s-ov')).backgroundImage.match(/linear-gradient/g) || []).length >= 3), 'voile dégradé sombre orienté vers le texte (lisibilité)')
const hero = await d.evaluate(() => { const g = (s) => getComputedStyle(document.querySelector(s)); const a = document.querySelector('#slider .slide.active'); const sc = a.querySelector('.sc').getBoundingClientRect(), k = document.getElementById('slider').getBoundingClientRect(); const dots = [...document.querySelectorAll('#sdots .dot')].map((e) => e.getBoundingClientRect()); const btns = [...document.querySelectorAll('#slider .sarr, #slider .sctl')].map((e) => e.getBoundingClientRect()); return { h: k.height, bgAnim: g('#slider .slide.active .s-bg').animationName, bgDur: g('#slider .slide.active .s-bg').animationDuration, lbl: g('#slider .slide.active .s-lbl').animationDelay, tit: g('#slider .slide.active .s-tit').animationDelay, sub: g('#slider .slide.active .s-sub').animationDelay, titFont: g('#slider .slide.active .s-tit').fontFamily, dotH: dots[0].height, btnMax: Math.max(...btns.map((b) => Math.max(b.width, b.height))), btnMin: Math.min(...btns.map((b) => Math.min(b.width, b.height))), fill: getComputedStyle(document.querySelector('#sdots .dot.active'), '::before').animationName, filet: getComputedStyle(document.getElementById('slider'), '::after').height, textRight: sc.right, kRight: k.right } })
ok(hero.h >= 540, 'hero de grande hauteur (' + Math.round(hero.h) + ' px)')
ok(hero.bgAnim === 'sl-kb' && parseFloat(hero.bgDur) >= 10, 'effet Ken Burns lent sur la photographie (' + hero.bgDur + ')', JSON.stringify(hero))
ok(parseFloat(hero.lbl) < parseFloat(hero.tit) && parseFloat(hero.tit) < parseFloat(hero.sub), 'apparition du texte par étapes : étiquette → titre → sous-titre', hero.lbl + ' / ' + hero.tit + ' / ' + hero.sub)
ok(/Playfair/.test(hero.titFont), 'titre en police à empattements (Playfair Display)')
ok(hero.dotH <= 4 && hero.fill === 'sl-fill', 'pagination en barres fines avec jauge de progression')
ok(hero.btnMin >= 44 && hero.btnMax <= 48, 'boutons de navigation discrets (44 px) et confortables')
ok(parseFloat(hero.filet) >= 3, 'filet institutionnel bleu / or en pied du héros')
await d.locator('#slider .sarr.r').focus(); await d.keyboard.press('Tab'); await d.keyboard.press('Shift+Tab')
ok(await d.evaluate(() => { const e = document.activeElement; return e.classList.contains('sarr') && getComputedStyle(e).outlineStyle !== 'none' && parseFloat(getComputedStyle(e).outlineWidth) >= 2 }), 'focus clavier visible sur les boutons')
// ancienne diapositive : le Ken Burns continue pendant le fondu
await d.locator('#slider').evaluate((e) => { goSlide(2) }); await d.waitForTimeout(150)
ok(await d.evaluate(() => { const l = document.querySelector('#slider .slide.leaving'); return !!l && getComputedStyle(l.querySelector('.s-bg')).animationName === 'sl-kb' }), 'la diapositive sortante garde son mouvement pendant le fondu (aucun saut)')
await d.mouse.move(5, 5)
await d.context().close()

console.log('\n[A3] Hero — chargement des images et pause hors écran')
const z = await open(); await z.evaluate(() => { DB.siteConfig.slides = ['campus', 'apercu', 'bubliothèque', 'campage', 'Club AS'].map((n, k) => ({ img: 'assets/img/' + n + (n === 'campage' ? '.jpeg' : '.jpg'), icon: 'fas fa-star', label: 'L' + k, title: 'Titre ' + k, sub: 'Sous-titre ' + k })); renderSlider() }); await z.waitForTimeout(500)
const lazy = () => z.evaluate(() => [...document.querySelectorAll('#slider .s-bg')].map((b) => b.hasAttribute('data-bg') ? 0 : 1).join(''))
ok(await lazy() === '11001' || await lazy() === '11000' || /^11/.test(await lazy()) && /0/.test(await lazy()), 'chargement paresseux : seules la diapositive courante et ses voisines sont chargées (' + await lazy() + ')')
await z.evaluate(() => goSlide(2)); await z.waitForTimeout(300)
ok((await lazy())[3] === '1', 'en avançant, la diapositive suivante est chargée à l’avance (' + await lazy() + ')')
await z.locator('#sdots .dot').first().click(); await z.mouse.move(5, 5)
await z.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await z.waitForTimeout(8500)
ok(await z.evaluate(() => [...document.querySelectorAll('#slider .slide')].findIndex((s) => s.classList.contains('active'))) === 0 && await z.locator('#slider.is-paused').count() === 1, 'le diaporama se met en pause quand le héros n’est plus visible')
await z.evaluate(() => window.scrollTo(0, 0)); await z.waitForTimeout(8500)
ok(await z.evaluate(() => [...document.querySelectorAll('#slider .slide')].findIndex((s) => s.classList.contains('active'))) >= 1, 'il reprend quand le héros redevient visible')
await z.context().close()

console.log('\n[A2] Slider — mouvement réduit')
const rm = await open({ width: 1360, height: 900 }, { reducedMotion: 'reduce' }); await seed(rm)
await rm.waitForTimeout(8200)
ok(await activeIdx(rm) === 0, 'mouvement réduit : pas de défilement automatique (8 s)')
ok(await rm.locator('#s-play').isHidden(), 'mouvement réduit : le bouton pause est masqué (rien à arrêter)')
await rm.locator('#slider .sarr.r').click(); await rm.waitForTimeout(200)
ok(await activeIdx(rm) === 1, 'mouvement réduit : la navigation manuelle fonctionne')
ok(await rm.evaluate(() => [...document.querySelectorAll('#slider .slide.active .s-tit, #slider .slide.active .s-sub')].every((e) => getComputedStyle(e).animationName === 'none' || parseFloat(getComputedStyle(e).animationDuration) < .05)), 'mouvement réduit : pas d’animation d’apparition du texte')
await rm.context().close()

/* ═════════════ B. Messages de la direction ═════════════ */
console.log('\n[B] Messages de la direction — deux niveaux distincts')
const p = await open(); await seed(p)
const lv = p.locator('#direction .dirx-level')
ok(await lv.count() === 2, 'deux niveaux distincts')
const geo = await p.evaluate(() => { const r = (s) => document.querySelector(s).getBoundingClientRect(); const c = document.querySelectorAll('#direction .dirx-level'); const a = c[0].getBoundingClientRect(), b = c[1].getBoundingClientRect(); return { aBottom: a.bottom, bTop: b.top, aLeft: a.left, bLeft: b.left, aW: a.width, bW: b.width } })
ok(geo.bTop >= geo.aBottom - 1 && Math.abs(geo.aLeft - geo.bLeft) < 2, 'les deux niveaux sont empilés (le second sous le premier), pas côte à côte', JSON.stringify(geo))
ok(await p.evaluate(() => { const L = document.querySelectorAll('#direction .dirx-level'); return /Colonel/.test(L[0].querySelector('.dirx-msg-h').textContent) && /Directeur des études/.test(L[1].querySelector('.dirx-msg-h').textContent) }), 'ordre : Colonel d’abord, Directeur des études ensuite')
ok(await p.locator('#direction .dirx-sep').count() === 1 && await p.evaluate(() => { const s = document.querySelector('#direction .dirx-sep').getBoundingClientRect(), c = document.querySelectorAll('#direction .dirx-level'); return s.top >= c[0].getBoundingClientRect().bottom - 1 && s.bottom <= c[1].getBoundingClientRect().top + 1 }), 'séparation visuelle nette entre les deux niveaux')
await p.locator('#direction').scrollIntoViewIfNeeded(); await p.evaluate(() => document.querySelectorAll('#direction img').forEach((im) => { im.loading = 'eager' })); await p.waitForTimeout(2500)
for (const [i, nom, who] of [[0, 'Colonel TEST', 'Colonel'], [1, 'Directeur TEST', 'Directeur']]) {
  const g = await p.evaluate((i) => { const L = document.querySelectorAll('#direction .dirx-level')[i]; const ph = L.querySelector('.dirx-photo').getBoundingClientRect(), id = L.querySelector('.dirx-id').getBoundingClientRect(), card = L.querySelector('.dirx-card').getBoundingClientRect(), msg = L.querySelector('.dirx-msg').getBoundingClientRect(), tx = L.querySelector('.dirx-text'), img = L.querySelector('.dirx-photo img'); return { phRight: ph.right, idLeft: id.left, phTop: ph.top, idTop: id.top, cardW: card.width, cardBottom: card.bottom, msgTop: msg.top, msgW: msg.width, txtW: tx.getBoundingClientRect().width, lh: parseFloat(getComputedStyle(tx).lineHeight), fs: parseFloat(getComputedStyle(tx).fontSize), imgOk: img.complete && img.naturalWidth > 0, imgW: img.getBoundingClientRect().width } }, i)
  ok(g.phRight <= g.idLeft + 2, `${who} : photo à gauche, identité à droite`, JSON.stringify(g))
  ok(g.cardW > 700, `${who} : carte de présentation large et horizontale (${Math.round(g.cardW)} px)`)
  ok(g.msgTop >= g.cardBottom - 1 && g.msgTop - g.cardBottom < 80, `${who} : le message suit immédiatement la carte`, JSON.stringify(g))
  ok(g.imgOk, `${who} : la photo se charge`)
  ok(g.fs >= 16 && g.lh / g.fs >= 1.5, `${who} : texte lisible (${g.fs}px, interligne ${(g.lh / g.fs).toFixed(2)})`)
  ok(g.txtW <= 74 * g.fs, `${who} : largeur de lecture confortable (${Math.round(g.txtW)} px)`)
  const txt = await p.locator('#direction .dirx-level').nth(i).innerText()
  ok(txt.includes(nom), `${who} : le nom enregistré est affiché`)
}
ok(await p.locator('#pub-cmsg').innerText() === 'Premier paragraphe du message.\n\nSecond paragraphe du message du Colonel.' && await p.locator('#pub-pmsg').innerText() === 'Message du directeur des études.', 'les messages enregistrés sont repris tels quels (retours à la ligne conservés)')
ok((await p.locator('#pub-csig').innerText()) === 'Colonel TEST' && (await p.locator('#pub-psig').innerText()) === 'Directeur TEST', 'signature discrète sous chaque message')
ok(await p.evaluate(() => { const a = document.querySelector('#direction .dirx-level .dirx-photo img').getAttribute('src'), b = document.querySelectorAll('#direction .dirx-level')[1].querySelector('.dirx-photo img').getAttribute('src'); return /Colonel\.jpg$/.test(a) && /Idrissa/.test(b) }), 'photos existantes du projet (aucune image inventée)')
await p.locator('#direction').scrollIntoViewIfNeeded(); await p.waitForTimeout(1000)
ok(await noOverflow(p), 'direction : aucun défilement horizontal (1360 px)')

/* ═════════════ C. Équipe : deux carrousels ═════════════ */
console.log('\n[C] Équipe — deux carrousels continus, séparés')
await p.locator('#organigrammes').scrollIntoViewIfNeeded(); await p.waitForTimeout(1200)
ok(await p.locator('#orgs-container .team').count() === 2 && await p.locator('#team-adm .team-card:not(.is-clone)').count() === 8 && await p.locator('#team-ped .team-card:not(.is-clone)').count() === 33, 'deux sections : 8 cartes administratives, 33 cartes pédagogiques')
ok(await p.evaluate(() => { const a = document.getElementById('team-adm'), b = document.getElementById('team-ped'); return !a.contains(b) && !b.contains(a) && a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top + 1 }), 'les deux carrousels sont séparés (l’un sous l’autre)')
ok(await p.evaluate(() => [...document.querySelectorAll('.team-card:not(.is-clone)')].every((c) => c.querySelector('.team-photo img') && c.querySelector('.team-first').textContent.trim() && c.querySelector('.team-last').textContent.trim() && c.querySelector('.team-role').textContent.trim())), 'chaque carte : photo, prénom, nom, fonction')
ok(await p.evaluate(() => { const r = [...document.querySelectorAll('#team-ped .team-card:not(.is-clone) .team-photo')].slice(0, 12).map((e) => { const b = e.getBoundingClientRect(); return Math.round(b.width) + 'x' + Math.round(b.height) }); return new Set(r).size === 1 }), 'cadrage de photo uniforme sur toutes les cartes')
ok(await p.evaluate(() => [...document.querySelectorAll('.team-photo img')].every((i) => getComputedStyle(i).objectFit === 'cover')), 'photos recadrées (object-fit: cover)')
// défilement continu
const s0 = await scrollOf(p, 'adm'); await p.mouse.move(5, 5); await p.waitForTimeout(2500); const s1 = await scrollOf(p, 'adm')
ok(Math.abs(s1 - s0) > 20, `carrousel administratif : défilement continu (${Math.round(s1 - s0)} px en 2,5 s)`, `${s0} → ${s1}`)
await p.locator('#team-ped').scrollIntoViewIfNeeded(); await p.waitForTimeout(700)
const q0 = await scrollOf(p, 'ped'); await p.waitForTimeout(1500); const q1 = await scrollOf(p, 'ped')
ok(Math.abs(q1 - q0) > 10, `carrousel pédagogique : défilement continu (${Math.round(q1 - q0)} px en 1,5 s)`, `${q0} → ${q1}`)
ok(Math.abs((s1 - s0) / 2.5) < 90 && Math.abs((s1 - s0) / 2.5) > 10, `vitesse modérée (${Math.round(Math.abs(s1 - s0) / 2.5)} px/s)`)
// pause au survol
await sl(p, 'ped').hover(); await p.waitForTimeout(250); const h0 = await scrollOf(p, 'ped'); await p.waitForTimeout(1500); const h1 = await scrollOf(p, 'ped')
ok(Math.abs(h1 - h0) < 3, 'pause au survol de la souris', `${h0} → ${h1}`)
await p.mouse.move(5, 5); await p.waitForTimeout(3200); const h2 = await scrollOf(p, 'ped')
ok(Math.abs(h2 - h1) > 10, 'reprise du défilement après le survol')
// boucle infinie
ok(await sl(p, 'ped').evaluate((e) => e.scrollWidth > e.clientWidth * 2), 'boucle : la piste est plus large que deux fois l’écran (clones)')
// flèches
await p.locator('#team-adm').scrollIntoViewIfNeeded(); await p.mouse.move(5, 5); await sl(p, 'adm').evaluate((e) => { e.scrollLeft = 400 }); await p.waitForTimeout(150)
await p.locator('#team-adm [data-team=toggle]').click(); await p.waitForTimeout(200)
const a0 = await scrollOf(p, 'adm'); await p.locator('#team-adm [data-team=next]').click(); await p.waitForTimeout(900); const a1 = await scrollOf(p, 'adm')
ok(a1 - a0 > 150, `flèche suivante : le carrousel avance (${Math.round(a1 - a0)} px)`, `${a0} → ${a1}`)
await p.locator('#team-adm [data-team=prev]').click(); await p.waitForTimeout(900); const a2 = await scrollOf(p, 'adm')
ok(a1 - a2 > 150, 'flèche précédente : le carrousel recule')
ok(await p.locator('#team-adm [data-team=toggle]').getAttribute('aria-label') !== 'Mettre en pause le défilement automatique', 'le bouton pause bascule son libellé (reprise proposée)')
const pz0 = await scrollOf(p, 'adm'); await p.mouse.move(5, 5); await p.waitForTimeout(1200)
ok(Math.abs((await scrollOf(p, 'adm')) - pz0) < 3, 'carrousel en pause (bouton) : immobile')
ok(Math.abs((await scrollOf(p, 'ped')) - h2) > 10, 'la pause d’un carrousel n’arrête pas l’autre (indépendants)')
await p.locator('#team-adm [data-team=toggle]').click()
// clavier
await sl(p, 'adm').focus(); const k0 = await scrollOf(p, 'adm'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(900)
ok(Math.abs((await scrollOf(p, 'adm')) - k0) > 100, 'clavier : flèche droite fait avancer le carrousel')
// effet de survol
ok(await p.evaluate(() => getComputedStyle(document.querySelector('.team-card')).transitionProperty !== 'none' || getComputedStyle(document.querySelector('.team-card article')).transitionProperty !== 'none'), 'effet de survol sur les cartes (transition définie)')
await p.locator('#team-ped').scrollIntoViewIfNeeded(); await p.waitForTimeout(700)
await p.locator('#team-adm').screenshot({ path: new URL('./shots/hs-team-adm.png', import.meta.url).pathname.replace(/^\//, '') }).catch(() => {})
ok(await noOverflow(p), 'équipe : aucun défilement horizontal de la page (1360 px)')
await p.context().close()

console.log('\n[C2] Équipe — mouvement réduit')
const r2 = await open({ width: 1360, height: 900 }, { reducedMotion: 'reduce' })
await r2.locator('#organigrammes').scrollIntoViewIfNeeded(); await r2.waitForTimeout(800)
const z0 = await scrollOf(r2, 'ped'); await r2.waitForTimeout(2500)
ok(Math.abs((await scrollOf(r2, 'ped')) - z0) < 2, 'mouvement réduit : aucun défilement automatique')
ok(await r2.locator('#team-ped [data-team=toggle]').isHidden(), 'mouvement réduit : bouton pause masqué')
const zb = await scrollOf(r2, 'ped'); await r2.locator('#team-ped [data-team=next]').click(); await r2.waitForTimeout(900)
ok(Math.abs((await scrollOf(r2, 'ped')) - zb) > 100, 'mouvement réduit : la navigation manuelle fonctionne')
await r2.context().close()

/* ═════════════ D. Responsive ═════════════ */
console.log('\n[D] Responsive — aucun débordement (320, 390, 768, 1024, 1360 px)')
for (const w of [320, 390, 768, 1024, 1360]) {
  const q = await open({ width: w, height: 800 }); await seed(q); await q.waitForTimeout(900)
  ok(await noOverflow(q), `${w} px : aucun défilement horizontal de la page`)
  const meas = await q.evaluate(() => {
    const L = document.querySelectorAll('#direction .dirx-level'), res = {}
    res.stacked = L[1].getBoundingClientRect().top >= L[0].getBoundingClientRect().bottom - 1
    res.inside = [...document.querySelectorAll('#direction .dirx-card, #direction .dirx-msg, #slider .sc')].every((e) => { const r = e.getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1 })
    const sc = document.querySelector('#slider .slide.active .sc').getBoundingClientRect()
    res.slideText = sc.width > 150
    res.vp = ['adm', 'ped'].every((id) => { const r = document.querySelector('#team-' + id + ' .team-viewport').getBoundingClientRect(); return r.left >= -1 && r.right <= window.innerWidth + 1 })
    res.cardW = Math.round(document.querySelector('#team-ped .team-card').getBoundingClientRect().width)
    { const sc = document.querySelector('#slider .slide.active .sc').getBoundingClientRect(), dt = document.getElementById('sdots').getBoundingClientRect(), tl = document.querySelector('#slider .s-tools').getBoundingClientRect(), k = document.getElementById('slider').getBoundingClientRect(); res.heroClear = sc.bottom <= dt.top + 1 && sc.bottom <= tl.top + 1 && sc.top >= k.top - 1 && tl.right <= window.innerWidth + 1 && dt.right <= window.innerWidth + 1; res.heroH = Math.round(k.height) }
    res.dirRow = (() => { const ph = L[0].querySelector('.dirx-photo').getBoundingClientRect(), id = L[0].querySelector('.dirx-id').getBoundingClientRect(); return ph.right <= id.left + 2 })()
    return res
  })
  ok(meas.stacked && meas.inside && meas.vp, `${w} px : direction empilée et carrousels contenus dans l’écran`, JSON.stringify(meas))
  ok(meas.slideText, `${w} px : texte du slider lisible (largeur suffisante)`)
  ok(meas.heroClear, `${w} px : hero — texte, pagination et commandes sans chevauchement ni débordement (hauteur ${meas.heroH} px)`, JSON.stringify(meas))
  if (w >= 1024) ok(meas.dirRow, `${w} px : carte de direction horizontale (photo à gauche)`)
  if (w <= 390) ok(meas.cardW >= 150 && meas.cardW <= 200, `${w} px : cartes d’équipe compactes (${meas.cardW} px)`)
  await q.context().close()
}

/* ═════════════ E. Non-régression ═════════════ */
console.log('\n[E] Autres sections et espaces privés')
const n = await open(); await seed(n)
ok(await n.evaluate(() => ['st-bac', 'st-brs'].every((id) => getComputedStyle(document.getElementById(id).closest('.scard')).display === 'none') && getComputedStyle(document.getElementById('st-elv').closest('.scard')).display !== 'none' && !/définir/i.test(document.getElementById('stats-grid').textContent)) && await n.locator('.pgrid .pg, .partners-track').count() > 0, 'chiffres clés : cartes sans valeur masquées, aucun « À définir », carte renseignée visible ; photos et partenaires toujours présents')
ok(await n.locator('.partners-track').first().evaluate((e) => getComputedStyle(e).animationName === 'partners-scroll'), 'bandeau des partenaires inchangé (animation partners-scroll)')
for (const id of ['palmares', 'lecon', 'journal', 'militaire', 'contacts']) { await n.evaluate((id) => showPage(id, document.querySelector(`#nav .ni[onclick*="'${id}'"]`)), id); await n.waitForTimeout(250); ok(await n.evaluate((id) => document.getElementById('page-' + id).classList.contains('active'), id) && await noOverflow(n), `page « ${id} » toujours accessible`) }
await n.evaluate(() => setMode('eleve')); await n.waitForTimeout(300)
ok(await n.evaluate(() => getComputedStyle(document.getElementById('mode-eleve')).display !== 'none' && !document.querySelector('#mode-eleve .team, #mode-eleve .dirx')), 'espace élève inchangé')
await n.context().close()

console.log('\n[F] Erreurs JavaScript')
ok(errors.length === 0, 'aucune erreur JavaScript ni erreur console pendant tout le parcours', errors.slice(0, 4).join(' | '))

await browser.close()
console.log(`\n${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
