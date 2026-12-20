// Référencement (SEO) du site public : adresses propres des rubriques (/palmares, /journal…), balises par rubrique (titre, description,
// canonique, Open Graph), historique du navigateur, un seul <h1> par rubrique, apparence inchangée des titres, données structurées,
// robots.txt / sitemap.xml servis tels quels, et non-régression (routes ASCA « # », espaces privés, erreurs JavaScript).
// Le serveur de test applique les réécritures de vercel.json (comme la production). Émulateurs requis : auth, firestore. Port 8099.
import './lib/sdk-fallback.mjs'
import { chromium } from 'playwright-core'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const HOST = 'http://localhost:8099'
const ORIGIN = 'https://www.lynaqekaffrine.com'
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }

const RUBRIQUES = [ // id de page, adresse, extrait attendu du <h1>
  ['accueil', '/', 'LYNAQE Kaffrine'], ['palmares', '/palmares', 'Palmarès'], ['lecon', '/lecon-de-vie', 'Leçon de vie'], ['journal', '/journal', 'Journal scolaire'],
  ['vie-scolaire', '/vie-scolaire', 'Vie scolaire'], ['militaire', '/militaire', 'Activités militaires'], ['contacts', '/contacts', 'Contacts']]

const browser = await chromium.launch({ executablePath: (process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'), headless: true })
const errors = []
async function open(path = '/', viewport = { width: 1360, height: 900 }) {
  const ctx = await browser.newContext({ viewport }); const page = await ctx.newPage()
  page.on('pageerror', (e) => errors.push(path + ' : ' + e.message))
  await page.goto(HOST + path, { waitUntil: 'domcontentloaded', timeout: 180000 })
  await page.waitForFunction(() => typeof setMode === 'function' && window.DB && document.getElementById('orgs-container'), null, { timeout: 150000 })
  await page.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 })
  await page.waitForTimeout(500)
  return page
}
const q = (page) => page.evaluate(() => ({
  title: document.title,
  desc: document.querySelector('meta[name="description"]')?.content,
  canon: [...document.querySelectorAll('link[rel="canonical"]')].map((l) => l.href),
  ogUrl: document.querySelector('meta[property="og:url"]')?.content,
  ogTitle: document.querySelector('meta[property="og:title"]')?.content,
  path: location.pathname, search: location.search, hash: location.hash,
  active: [...document.querySelectorAll('#mode-public .page')].filter((p) => p.classList.contains('active')).map((p) => p.id),
}))
const goto = async (page, id) => { if (await page.locator('#nav-toggle').isVisible() && (await page.locator('#nav-toggle').getAttribute('aria-expanded')) !== 'true') await page.locator('#nav-toggle').click(); await page.locator(`#nav .ni[onclick*="'${id}'"]`).click(); await page.waitForTimeout(350) }

const seoSrc = await readFile(new URL('../../assets/js/seo.js', import.meta.url), 'utf8')

console.log('\n[A] Accueil — balises de référence dans le HTML d’origine')
const raw = await (await fetch(HOST + '/')).text()
ok(/<title>LYNAQE Kaffrine — Lycée de la Nation Armée pour la Qualité et l’Équité<\/title>/.test(raw), 'titre d’accueil présent avant tout JavaScript')
ok(/<meta name="description" content="[^"]{70,}"/.test(raw), 'meta description présente avant tout JavaScript')
ok((raw.match(/application\/ld\+json/g) || []).length === 1, 'un bloc de données structurées JSON-LD')
ok(/<noscript>/.test(raw), 'repli <noscript> présent')

console.log('\n[B] Ouverture directe de chaque adresse (comme un robot ou un lien partagé)')
for (const [id, path, h1] of RUBRIQUES) {
  const p = await open(path + '?emulator=1')
  const s = await q(p)
  const url = ORIGIN + (path === '/' ? '/' : path)
  ok(s.active.length === 1 && s.active[0] === 'page-' + id, `${path} ouvre la rubrique « ${id} »`, JSON.stringify(s.active))
  ok(s.canon.length === 1 && s.canon[0] === url && s.ogUrl === url, `${path} : une seule canonique = ${url}`, JSON.stringify(s.canon))
  ok(s.title.includes('LYNAQE') && s.title.length > 10, `${path} : titre « ${s.title} »`)
  ok(!!s.desc && s.desc.length >= 70 && s.ogTitle === s.title, `${path} : description (${(s.desc || '').length} car.) et og:title = titre`)
  const h1s = await p.evaluate(() => [...document.querySelectorAll('#mode-public .page.active h1')].map((h) => h.textContent.trim()))
  ok(h1s.length === 1 && h1s[0].includes(h1), `${path} : exactement un <h1> visible dans la rubrique active (« ${h1s[0]} »)`, JSON.stringify(h1s))
  ok(s.search === '?emulator=1', `${path} : la chaîne de requête est conservée`, s.search)
  if (id !== 'accueil') ok(await p.locator(`#nav .ni[onclick*="'${id}'"]`).evaluate((e) => e.classList.contains('active')), `${path} : l’entrée de menu correspondante est active`)
  await p.context().close()
}
const titles = new Set()
for (const [, path] of RUBRIQUES) { const p = await open(path + '?emulator=1'); titles.add((await q(p)).title); await p.context().close() }
ok(titles.size === 7, 'sept titres différents', [...titles].join(' | '))

console.log('\n[C] Navigation dans le site : adresse, balises et historique')
const n = await open('/?emulator=1')
for (const [id, path] of RUBRIQUES.filter((r) => r[0] !== 'accueil')) {
  await goto(n, id)
  const s = await q(n)
  ok(s.path === path && s.canon.length === 1 && s.canon[0] === ORIGIN + path && s.active[0] === 'page-' + id, `clic menu « ${id} » → adresse ${path} + canonique + page active`, JSON.stringify(s))
}
await goto(n, 'accueil')
let s = await q(n)
ok(s.path === '/' && s.canon[0] === ORIGIN + '/' && /Lycée de la Nation Armée/.test(s.title), 'retour à l’accueil → adresse / et titre complet')
const histLen = await n.evaluate(() => history.length)
await goto(n, 'journal'); await goto(n, 'militaire')
ok((await n.evaluate(() => history.length)) === histLen + 2, 'chaque changement de rubrique ajoute une entrée d’historique')
await n.goBack(); await n.waitForTimeout(400); s = await q(n)
ok(s.path === '/journal' && s.active[0] === 'page-journal' && s.canon[0] === ORIGIN + '/journal', 'bouton Précédent → rubrique Journal et balises mises à jour', JSON.stringify(s))
await n.goForward(); await n.waitForTimeout(400); s = await q(n)
ok(s.path === '/militaire' && s.active[0] === 'page-militaire', 'bouton Suivant → rubrique Militaire', JSON.stringify(s))
const before = await n.evaluate(() => history.length)
await n.evaluate(() => showPage('militaire', null)); await n.waitForTimeout(200)
ok((await n.evaluate(() => history.length)) === before, 'rouvrir la rubrique déjà affichée n’ajoute pas d’entrée')
await n.evaluate(() => document.getElementById('footer').querySelector('a[href="/contacts"]').click()); await n.waitForTimeout(350); s = await q(n)
ok(s.path === '/contacts' && s.active[0] === 'page-contacts', 'lien du pied de page (href réel) → rubrique Contacts')
await n.evaluate(() => document.querySelector('.logo-wrap').click()); await n.waitForTimeout(350); s = await q(n)
ok(s.path === '/' && s.active[0] === 'page-accueil', 'le logo ramène à l’accueil (adresse /)')
await n.reload({ waitUntil: 'domcontentloaded' }); await n.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 }); await n.waitForTimeout(500)
ok((await q(n)).active[0] === 'page-accueil', 'rechargement sur / → accueil')
await goto(n, 'palmares'); await n.reload({ waitUntil: 'domcontentloaded' }); await n.waitForSelector('#loader.out', { state: 'attached', timeout: 150000 }); await n.waitForTimeout(600)
s = await q(n)
ok(s.path === '/palmares' && s.active[0] === 'page-palmares' && s.canon[0] === ORIGIN + '/palmares', 'rechargement sur /palmares → reste sur Palmarès (la réécriture sert index.html)', JSON.stringify(s))
await n.context().close()

console.log('\n[D] Hiérarchie des titres et apparence')
const m = await open('/?emulator=1')
const hs = await m.evaluate(() => [...document.querySelectorAll('#mode-public .page')].map((p) => ({ id: p.id, h1: p.querySelectorAll('h1').length, h2: p.querySelectorAll('h2, [role=heading][aria-level="2"]').length })))
ok(hs.every((p) => p.h1 === 1), 'chaque rubrique publique contient exactement un <h1> (même masquée)', JSON.stringify(hs.filter((p) => p.h1 !== 1)))
ok(await m.evaluate(() => { const h = document.querySelector('#page-accueil h1'); const r = h.getBoundingClientRect(); return h.classList.contains('sr-only') && getComputedStyle(h).position === 'absolute' && r.width <= 1 && r.height <= 1 }), 'le <h1> de l’accueil est réservé aux lecteurs d’écran et aux robots (aucun changement visuel)')
// Les titres de rubrique (h1) gardent exactement l’aspect qu’avait le h2 : on compare à un h2 temporaire au même endroit
const same = await m.evaluate(() => {
  const out = []
  for (const id of ['palmares', 'lecon', 'vie-scolaire', 'journal', 'militaire', 'contacts']) {
    const pg = document.getElementById('page-' + id); const h = pg.querySelector('.ph h1, .corps-hero h1'); if (!h) { out.push(id + ': h1 introuvable'); continue }
    const clone = document.createElement('h2'); clone.className = h.className; clone.textContent = h.textContent; h.after(clone)
    const a = getComputedStyle(h), b = getComputedStyle(clone)
    for (const k of ['fontSize', 'fontWeight', 'fontFamily', 'lineHeight', 'color', 'letterSpacing', 'textTransform', 'marginTop', 'marginBottom', 'textAlign', 'textShadow']) if (a[k] !== b[k]) out.push(`${id}.${k}: h1=${a[k]} h2=${b[k]}`)
    clone.remove()
  }
  return out
})
ok(same.length === 0, 'chaque titre de rubrique a exactement le style qu’avait le <h2> d’origine', same.join(' ; '))
ok(await m.evaluate(() => [...document.querySelectorAll('#mode-public img')].every((i) => i.hasAttribute('alt'))), 'toutes les images du site public ont un attribut alt')
ok(await m.evaluate(() => [...document.querySelectorAll('#footer a')].every((a) => a.getAttribute('href'))), 'tous les liens du pied de page ont un href')
await m.context().close()

console.log('\n[D2] Présentation institutionnelle, chiffres clés, introductions et liens internes')
const h = await open('/?emulator=1')
ok(await h.evaluate(() => { const i = document.getElementById('presentation'), sl = document.getElementById('slider'), v = [...document.querySelectorAll('#page-accueil .stitle')].find((e) => /La vie au LYNAQE/.test(e.textContent)); return !!i && getComputedStyle(i).display !== 'none' && !!(sl.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(i.compareDocumentPosition(v) & Node.DOCUMENT_POSITION_FOLLOWING) }), 'la présentation est visible, après le diaporama et avant « La vie au LYNAQE »')
ok(await h.locator('#presentation .inst-card').count() === 4 && /Lycée de la Nation Armée pour la Qualité et l’Équité \(LYNAQE\)/.test(await h.locator('#presentation .inst-lead').innerText()) && /Kaffrine, Sénégal/.test(await h.locator('#presentation .inst-lead').innerText()), 'quatre cartes ; texte avec le nom officiel (LYNAQE) et « Kaffrine, Sénégal »')
ok(await h.evaluate(() => [...document.querySelectorAll('#presentation h3')].map((e) => e.textContent).join('|')) === 'Notre mission|Organisation pédagogique|Encadrement militaire|Valeurs et vie d’internat', 'titres des cartes (H3 sous le H2 de la section)')
ok(await h.evaluate(() => { const s = document.getElementById('presentation'); return [...s.querySelectorAll('.inst-card')].every((c) => c.getBoundingClientRect().height > 100 && c.scrollWidth <= c.clientWidth + 1) }), 'cartes lisibles, sans débordement interne')
for (const [w, cols] of [[1360, 4], [1024, 4], [768, 2], [390, 1], [320, 1]]) {
  const r = await open('/?emulator=1', { width: w, height: 800 })
  const xs = await r.evaluate(() => [...new Set([...document.querySelectorAll('#presentation .inst-card')].map((c) => Math.round(c.getBoundingClientRect().left)))].length)
  ok(await r.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1) && xs >= 1 && xs <= cols, `${w} px : aucun débordement horizontal, ${xs} colonne(s) de cartes (≤ ${cols})`)
  if (w === 1360 || w === 390) await r.locator('#presentation').screenshot({ path: fileURLToPath(new URL(`./shots/seo-presentation-${w}.png`, import.meta.url)) }).catch(() => {})
  await r.context().close()
}
// liens des cartes : explorables et fonctionnels
ok(await h.evaluate(() => [...document.querySelectorAll('#presentation .inst-link')].every((a) => a.tagName === 'A' && a.getAttribute('href'))), 'les liens des cartes sont de vraies balises <a href>')
await h.locator('#presentation a[href="/militaire"]').click(); await h.waitForTimeout(400)
s = await q(h)
ok(s.path === '/militaire' && s.active[0] === 'page-militaire', 'carte « Encadrement militaire » → /militaire', JSON.stringify(s))
await h.evaluate(() => showPage('accueil', null)); await h.waitForTimeout(300)
await h.locator('#presentation a[href="/palmares"]').click(); await h.waitForTimeout(400); s = await q(h)
ok(s.path === '/palmares' && s.active[0] === 'page-palmares', 'carte « Organisation pédagogique » → /palmares')
await h.evaluate(() => showPage('accueil', null)); await h.waitForTimeout(300)
await h.locator('#presentation a[href="/vie-scolaire"]').click(); await h.waitForTimeout(400); s = await q(h)
ok(s.path === '/vie-scolaire' && s.active[0] === 'page-vie-scolaire', 'carte « Valeurs » → /vie-scolaire')
await h.evaluate(() => showPage('accueil', null)); await h.waitForTimeout(300)
await h.locator('#presentation a[href="/#organigrammes"]').click(); await h.waitForTimeout(900)
ok((await q(h)).path === '/' && await h.evaluate(() => document.getElementById('organigrammes').getBoundingClientRect().top < window.innerHeight), 'carte « Notre mission » → défilement vers l’équipe, adresse inchangée')
// « Voir aussi » : chaque lien ouvre bien la rubrique visée
for (const [id] of RUBRIQUES.filter((r) => r[0] !== 'accueil')) {
  await h.evaluate((id) => showPage(id, null), id); await h.waitForTimeout(250)
  const targets = await h.evaluate((id) => [...document.querySelectorAll(`#page-${id} .seealso a`)].map((a) => a.getAttribute('href')), id)
  ok(targets.length >= 3, `« ${id} » : ${targets.length} liens « Voir aussi »`)
  const first = await h.locator(`#page-${id} .seealso a`).first().getAttribute('href')
  await h.locator(`#page-${id} .seealso a`).first().click(); await h.waitForTimeout(350)
  const s2 = await q(h); ok(s2.path === first && s2.active.length === 1, `« ${id} » → premier lien « Voir aussi » (${first}) ouvre la bonne rubrique`, JSON.stringify(s2))
}
// introductions et H1
await h.evaluate(() => showPage('palmares', null)); await h.waitForTimeout(250)
ok(await h.evaluate(() => Object.entries({ palmares: 'Palmarès du LYNAQE de Kaffrine', lecon: 'Leçon de vie au LYNAQE', 'vie-scolaire': 'Vie scolaire au LYNAQE', journal: 'Journal scolaire du LYNAQE', militaire: 'Activités militaires du LYNAQE', contacts: 'Contacts et FAQ du LYNAQE' }).every(([id, t]) => document.querySelector(`#page-${id} h1`).textContent.trim() === t)), 'H1 descriptifs, avec le sigle LYNAQE, sur les six rubriques')
ok(await h.evaluate(() => ['palmares', 'journal', 'militaire', 'contacts'].every((id) => { const p = document.querySelector(`#page-${id} .pg-intro`); return p && p.textContent.length > 150 && getComputedStyle(p).display !== 'none' })), 'introductions visibles sur Palmarès, Journal, Militaire et Contacts')
// Chiffres clés : masqués sans valeur réelle, visibles avec une valeur, jamais de valeur de remplacement
await h.evaluate(() => showPage('accueil', null)); await h.waitForTimeout(250)
const vis = () => h.evaluate(() => ({ title: getComputedStyle(document.getElementById('stats-title')).display, grid: getComputedStyle(document.getElementById('stats-grid')).display, cards: [...document.querySelectorAll('#stats-grid .scard')].map((c) => getComputedStyle(c).display !== 'none') }))
await h.evaluate(() => { DB.stats = { bac: '', elv: '', brs: '' }; renderAccueil() })
let sv = await vis()
ok(sv.title === 'none' && sv.grid === 'none' && sv.cards.every((x) => !x), 'sans aucune valeur : rubrique « Chiffres clés » entièrement masquée', JSON.stringify(sv))
await h.evaluate(() => { DB.stats = { bac: 'à définir', elv: '7 distinctions', brs: '  À définir. ' }; renderAccueil() })
sv = await vis()
ok(sv.title !== 'none' && sv.grid !== 'none' && JSON.stringify(sv.cards) === '[false,true,false]', '« à définir » (toute casse) masqué ; la carte renseignée reste visible', JSON.stringify(sv))
ok(await h.evaluate(() => document.getElementById('st-elv').textContent === '7 distinctions' && document.getElementById('st-bac').textContent === '' && document.getElementById('st-brs').textContent === ''), 'aucune valeur de remplacement affichée')
await h.evaluate(() => { DB.stats = { bac: '88 %', elv: '7 distinctions', brs: '91 %' }; renderAccueil() })
sv = await vis(); ok(JSON.stringify(sv.cards) === '[true,true,true]', 'valeurs saisies depuis l’administration : les trois cartes réapparaissent', JSON.stringify(sv))
await h.context().close()

console.log('\n[E] Données structurées (JSON-LD)')
const j = await open('/?emulator=1')
const ld = await j.evaluate(() => [...document.querySelectorAll('script[type="application/ld+json"]')].map((s) => { try { return JSON.parse(s.textContent) } catch { return null } }))
ok(ld.length === 1 && ld[0] && ld[0]['@context'] === 'https://schema.org', 'JSON-LD valide, contexte schema.org')
const nodes = ld[0]?.['@graph'] || []
const web = nodes.find((x) => x['@type'] === 'WebSite'), sch = nodes.find((x) => /School/.test(x['@type']))
ok(web && web.url === ORIGIN + '/' && web.inLanguage === 'fr', 'WebSite : url canonique et langue fr', JSON.stringify(web))
ok(sch && sch.url === ORIGIN + '/' && sch.address?.addressLocality === 'Kaffrine' && sch.address?.addressCountry === 'SN' && (sch.alternateName || []).includes('LYNAQE Kaffrine'), 'établissement : nom officiel, Kaffrine, Sénégal, noms alternatifs', JSON.stringify(sch))
const imgOk = await j.evaluate(async (u) => (await fetch(new URL(u).pathname)).ok, decodeURI(sch?.logo?.url || sch?.logo || ORIGIN + '/x'))
ok(imgOk, 'le logo déclaré existe bien sur le site')
await j.context().close()

console.log('\n[F] Fichiers de référencement servis tels quels')
const rb = await fetch(HOST + '/robots.txt'), sm = await fetch(HOST + '/sitemap.xml')
ok(rb.status === 200 && /text\/plain/.test(rb.headers.get('content-type')) && /^User-agent: \*/m.test(await rb.text()), '/robots.txt : 200, texte brut')
const smt = await sm.text()
ok(sm.status === 200 && /xml/.test(sm.headers.get('content-type')) && smt.includes('<urlset'), '/sitemap.xml : 200, XML')
ok(!/id="page-accueil"/.test(smt), 'ni robots.txt ni sitemap.xml ne sont remplacés par la page de l’application')
ok((await fetch(HOST + '/inexistant')).status === 404, 'une adresse inconnue renvoie 404 (pas de règle fourre-tout)')
for (const [, path] of RUBRIQUES.slice(1)) { const r = await fetch(HOST + path); ok(r.status === 200 && /id="page-accueil"/.test(await r.text()), `${path} → 200 (index.html réécrit)`) }
ok(/Sitemap: https:\/\/www\.lynaqekaffrine\.com\/sitemap\.xml/.test(await (await fetch(HOST + '/robots.txt')).text()), 'robots.txt déclare le sitemap')

console.log('\n[G] Non-régression : routes ASCA « # », espaces privés, navigation')
const a = await open('/?emulator=1#/espace/asca/public')
await a.waitForFunction(() => window.ASCA?.state?.booted, null, { timeout: 120000 }).catch(() => {})
await a.waitForTimeout(600)
ok(await a.evaluate(() => getComputedStyle(document.getElementById('mode-asca')).display !== 'none' && getComputedStyle(document.getElementById('mode-public')).display === 'none'), 'la route #/espace/asca/public ouvre toujours l’espace ASCA')
ok(await a.evaluate(() => location.pathname === '/' && location.hash.startsWith('#/espace/asca')), 'l’adresse reste / avec sa route « # » intacte', await a.evaluate(() => location.pathname + location.hash))
await a.context().close()
const hn = await open('/?emulator=1')
await hn.evaluate(() => { location.hash = '#/espace/asca/prive' }); await hn.waitForTimeout(800)
ok(await hn.evaluate(() => getComputedStyle(document.getElementById('mode-asca')).display !== 'none' && location.hash === '#/espace/asca/prive'), 'changer seulement le « # » (comme comptes/login e2e) ouvre ASCA sans que seo.js réécrive l’adresse', await hn.evaluate(() => location.pathname + location.hash))
await hn.context().close()
const a2 = await open('/journal?emulator=1#/espace/asca/public')
await a2.waitForTimeout(800)
ok(await a2.evaluate(() => getComputedStyle(document.getElementById('mode-asca')).display !== 'none'), '/journal#/espace/asca… : la route ASCA reste prioritaire')
await a2.context().close()
const pv = await open('/palmares?emulator=1')
for (const mode of ['eleve', 'admin', 'public']) {
  await pv.evaluate((x) => setMode(x), mode); await pv.waitForTimeout(300)
  ok(await pv.evaluate((x) => getComputedStyle(document.getElementById('mode-' + x)).display !== 'none', mode), `l’espace « ${mode} » s’ouvre depuis /palmares`)
}
const pubVisible = (pg) => pg.evaluate(() => getComputedStyle(document.getElementById('mode-public')).display !== 'none')
for (const [id, path, h1] of [['palmares', '/palmares'], ['vie-scolaire', '/vie-scolaire']]) {
  const r = await open(path + '?emulator=1')
  await r.evaluate(() => setMode('eleve')); await r.waitForTimeout(300)
  ok(!(await pubVisible(r)), `${path} : l’espace élève est ouvert`)
  await r.goBack(); await r.waitForTimeout(600)
  const st = await q(r)
  ok(await pubVisible(r) && st.active[0] === 'page-' + id && st.canon[0] === ORIGIN + path && st.title.includes('LYNAQE') && !/^LYNAQE Kaffrine — Lycée/.test(st.title), `${path} : Précédent depuis l’espace élève → retour au site public, même rubrique, titre et canonique de la rubrique`, JSON.stringify(st))
  await r.context().close()
}
const leg = await open('/?emulator=1#/pages/palmares')
let ls = await q(leg)
ok(ls.active[0] === 'page-palmares' && ls.path === '/palmares' && ls.canon[0] === ORIGIN + '/palmares' && /^Palmarès/.test(ls.title), 'ancienne adresse /#/pages/palmares : ouvre Palmarès, adresse normalisée en /palmares, titre de la rubrique', JSON.stringify(ls))
await leg.context().close()
const dbl = await open('/journal?emulator=1')
const hl0 = await dbl.evaluate(() => history.length)
await dbl.waitForTimeout(500)
ok((await dbl.evaluate(() => history.length)) === hl0 && (await q(dbl)).hash === '#/pages/journal', 'ouverture directe de /journal : aucune entrée d’historique en double, hash ASCA conservé', (await q(dbl)).hash)
await dbl.context().close()
await pv.context().close()

console.log('\n[H] Mobile (390 px)')
const mo = await open('/militaire?emulator=1', { width: 390, height: 800 })
ok((await q(mo)).active[0] === 'page-militaire', '/militaire s’ouvre sur mobile')
await goto(mo, 'contacts'); s = await q(mo)
ok(s.path === '/contacts' && s.active[0] === 'page-contacts', 'menu hamburger : navigation vers /contacts')
ok(await mo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'aucun défilement horizontal')
await mo.context().close()

console.log('\n[I] Erreurs JavaScript')
ok(errors.length === 0, 'aucune exception JavaScript pendant tout le parcours', errors.slice(0, 3).join(' | '))
ok(/window\.SEO/.test(seoSrc), 'seo.js exposé sous window.SEO')

await browser.close()
console.log(`\nRésultat : ${pass} réussis, ${fail} échecs`)
process.exit(fail ? 1 : 0)
