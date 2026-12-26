// Contrôles SEO — fichiers statiques (sans navigateur ni émulateur) et, avec « --live », site réellement publié.
//   node tests/seo/check-seo.mjs            → vérifie les fichiers du dépôt
//   node tests/seo/check-seo.mjs --live     → vérifie aussi https://www.lynaqekaffrine.com (après déploiement)
// Aucun accès à Firebase, aucune donnée personnelle envoyée : seulement des GET sur les adresses publiques du site.
import { readFile, readdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const ORIGIN = 'https://www.lynaqekaffrine.com'
const LIVE = process.argv.includes('--live')
let pass = 0, fail = 0
const ok = (c, label, extra = '') => { c ? pass++ : fail++; console.log((c ? '  ✔ ' : '  ✖ ') + label + (c ? '' : '   → ' + extra)) }
const read = (f) => readFile(new URL('../../' + f, import.meta.url), 'utf8')

/* ── Routes déclarées dans seo.js (source de vérité) ── */
const seoSrc = await read('assets/js/seo.js')
const routes = [...seoSrc.matchAll(/'([a-z-]+)':\s*\{\s*path:\s*'([^']+)',\s*title:\s*'((?:[^'\\]|\\.)*)',\s*\n\s*desc:\s*'((?:[^'\\]|\\.)*)'/g)]
  .map((m) => ({ id: m[1], path: m[2], title: m[3], desc: m[4] }))
/* Rubriques en ligne mais volontairement absentes du sitemap (contenu encore insuffisant) */
const JOURNAL_EN_ATTENTE = ['/journal']
const ids = ['accueil', 'palmares', 'lecon', 'journal', 'vie-scolaire', 'militaire', 'contacts']

console.log('\n[1] Table des routes (seo.js)')
ok(routes.length === 7 && ids.every((i) => routes.some((r) => r.id === i)), 'sept rubriques publiques déclarées', JSON.stringify(routes.map((r) => r.id)))
ok(new Set(routes.map((r) => r.path)).size === routes.length, 'adresses toutes distinctes')
ok(new Set(routes.map((r) => r.title)).size === routes.length, 'titres tous uniques')
ok(new Set(routes.map((r) => r.desc)).size === routes.length, 'descriptions toutes uniques')
ok(routes.every((r) => r.title.length > 10 && r.title.length <= 75), 'titres de 10 à 75 caractères', routes.map((r) => r.title.length).join(','))
ok(routes.every((r) => r.desc.length >= 70 && r.desc.length <= 175), 'descriptions de 70 à 175 caractères', routes.map((r) => r.desc.length).join(','))
ok(routes.every((r) => r.path === '/' || /^\/[a-z0-9-]+$/.test(r.path)), 'adresses à un seul segment (les ressources relatives restent valides)')

console.log('\n[2] sitemap.xml')
const sm = await read('sitemap.xml')
const vjson0 = JSON.parse(await read('vercel.json'))
ok(sm.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), 'déclaration XML UTF-8 en première ligne')
ok(/<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/.test(sm) && sm.trimEnd().endsWith('</urlset>'), 'élément racine urlset avec l’espace de noms sitemaps.org')
// Bien-formé : chaque balise ouverte est refermée dans l’ordre (le sitemap n’utilise que <urlset>, <url>, <loc>)
const stack = []; let wellFormed = true
for (const t of sm.replace(/<\?xml[^>]*\?>/, '').matchAll(/<(\/?)([a-zA-Z]+)([^>]*)>/g)) {
  if (t[1]) { if (stack.pop() !== t[2]) wellFormed = false } else if (!t[3].endsWith('/')) stack.push(t[2])
}
ok(wellFormed && stack.length === 0, 'balises correctement imbriquées et fermées')
ok(!/&(?!amp;|lt;|gt;|quot;|apos;|#)/.test(sm), 'aucune esperluette non échappée')
const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
const attendues = routes.filter((r) => !JOURNAL_EN_ATTENTE.includes(r.path))
ok(locs.length === attendues.length && new Set(locs).size === locs.length, `${attendues.length} adresses distinctes (les 7 rubriques sauf celles en attente : ${JOURNAL_EN_ATTENTE.join(', ')})`, String(locs.length))
ok(locs.every((l) => l.startsWith(ORIGIN + '/')), 'toutes les adresses sont sur https://www.lynaqekaffrine.com')
ok(JSON.stringify([...locs].sort()) === JSON.stringify(attendues.map((r) => ORIGIN + (r.path === '/' ? '/' : r.path)).sort()), 'les adresses du sitemap = les routes de seo.js (hors rubriques en attente)')
ok(JOURNAL_EN_ATTENTE.every((p) => !sm.includes('<loc>' + ORIGIN + p + '</loc>') && routes.some((r) => r.path === p) && (vjson0.rewrites || []).some((w) => w.source === p)), 'rubrique en attente : absente du sitemap mais toujours routée (seo.js, vercel.json)')
ok(!locs.some((l) => /#|\?|index\.html|admin|login|espace|dashboard|mon-|eleve|prof|asca|firebase/i.test(l)), 'aucune adresse privée, de connexion, avec « # » ou « ? »')
ok(!/<lastmod>/.test(sm), 'aucune date de modification inventée')

console.log('\n[3] robots.txt')
const rb = await read('robots.txt')
const rl = rb.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#'))
ok(rl.includes('User-agent: *'), 'User-agent: *')
ok(rl.includes('Allow: /'), 'les pages publiques sont autorisées (Allow: /)')
ok(!rl.includes('Disallow: /'), 'le site n’est pas bloqué en entier')
ok(['/docs/', '/tests/', '/scripts/'].every((d) => rl.includes('Disallow: ' + d)), 'dossiers techniques exclus de l’exploration')
ok(!rl.some((l) => /^Disallow:\s*\/(assets|index\.html|palmares|lecon-de-vie|journal|vie-scolaire|militaire|contacts)/.test(l)), 'ni les ressources (/assets/) ni les pages publiques ne sont bloquées')
ok(rl.filter((l) => l.startsWith('Sitemap:')).join() === 'Sitemap: ' + ORIGIN + '/sitemap.xml', 'ligne Sitemap avec l’adresse complète')
ok(!/<html|<!doctype/i.test(rb), 'texte brut, pas de HTML')

console.log('\n[4] vercel.json')
const vj = JSON.parse(await read('vercel.json'))
const rew = vj.rewrites || []
ok(rew.length === 6 && rew.every((r) => r.destination === '/index.html'), 'six réécritures vers /index.html')
ok(JSON.stringify(rew.map((r) => r.source).sort()) === JSON.stringify(routes.filter((r) => r.path !== '/').map((r) => r.path).sort()), 'réécritures = routes de seo.js (hors accueil)')
ok(!rew.some((r) => /robots|sitemap|\*|\(|:/.test(r.source)), 'aucune règle générique : robots.txt, sitemap.xml et ressources ne sont jamais interceptés')
ok(!vj.redirects && !vj.cleanUrls && !vj.trailingSlash, 'aucune redirection ni option qui changerait les adresses www/apex')
const hdr = vj.headers || []
ok(routes.every((r) => hdr.some((h) => h.source === r.path && h.headers.some((x) => x.key === 'Link' && x.value === `<${ORIGIN}${r.path === '/' ? '/' : r.path}>; rel="canonical"`))), 'en-tête HTTP « Link: rel=canonical » identique à la canonique de chaque route')

console.log('\n[5] index.html')
const html = await read('index.html')
const head = html.slice(0, html.indexOf('</head>'))
ok(/<html[^>]*lang="fr"/.test(html), 'langue fr déclarée')
ok(/<title>[^<]*Lycée Nation Armée pour la Qualité et l’Équité[^<]*<\/title>/.test(head), 'titre d’accueil avec le nom officiel de l’établissement')
ok(head.includes(`content="${routes[0].desc}"`), 'description d’accueil = seo.js')
ok(head.includes(`<title>${routes[0].title}</title>`), 'titre d’accueil = seo.js')
ok(!/noindex|nofollow/i.test(head), 'aucune directive noindex/nofollow')
ok(/<meta name="robots" content="index, follow/.test(head), 'robots meta : index, follow')
ok(!/rel="canonical"/.test(head), 'pas de canonique statique (elle est donnée par l’en-tête HTTP et seo.js, toujours identiques)')
ok(/property="og:title"/.test(head) && /property="og:description"/.test(head) && /name="twitter:card"/.test(head), 'balises Open Graph et Twitter présentes')
ok(/<script src="assets\/js\/seo\.js"><\/script>/.test(html), 'seo.js chargé')
const ld = [...head.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]) } catch { return null } })
ok(ld.length >= 1 && ld.every(Boolean), 'JSON-LD présent et valide')
const g = ld[0] && ld[0]['@graph'] || []
const school = g.find((n) => /School/.test(n['@type']))
ok(!!school && school.name === 'Lycée Nation Armée pour la Qualité et l’Équité' && ['LYNAQE', 'LYNAQE Kaffrine', 'Lycée LYNAQE'].every((a) => (school.alternateName || []).includes(a)) && school.address && school.address.addressCountry === 'SN' && school.address.addressLocality === 'Kaffrine', 'schema.org : établissement scolaire à Kaffrine (SN)')
ok(school && !('telephone' in school) && !('email' in school), 'schema.org : ni téléphone ni e-mail (modifiables depuis l’administration, rien d’inventé)')
ok(school && (school.sameAs || []).every((u) => /^https:\/\/(www\.)?(facebook|instagram|tiktok|youtube)\.com\//.test(u)), 'schema.org : sameAs = réseaux sociaux du pied de page')
// Titres : un seul <h1> par rubrique publique
const pageBlocks = ids.map((i) => { const a = html.indexOf(`id="page-${i}"`); return [i, a] })
const sorted = pageBlocks.map((p) => p[1]).sort((a, b) => a - b)
for (const [i, a] of pageBlocks) {
  const next = sorted.find((x) => x > a) ?? html.indexOf('id="footer"')
  const seg = html.slice(a, next)
  ok((seg.match(/<h1[\s>]/g) || []).length === 1, `rubrique « ${i} » : exactement un <h1>`)
}
ok(!/<img(?![^>]*\balt=)[^>]*>/i.test(html), 'toute image du HTML statique a un attribut alt')
const footer = html.slice(html.indexOf('id="footer"'))
ok(routes.every((r) => footer.includes(`href="${r.path}"`)), 'liens du pied de page explorables (href réel vers chaque rubrique)')

console.log('\n[6] Espaces privés non référencés')
const pub = [sm, rb, JSON.stringify(vj), JSON.stringify(ld), head].join('\n')
ok(!/#\/espace|\/espace\/|admin|dashboard|serviceAccount|apiKey|AIza/i.test(sm + JSON.stringify(vj) + JSON.stringify(ld)), 'sitemap, vercel.json et JSON-LD ne mentionnent aucun espace privé ni clé')
ok(!/Disallow:.*(espace|admin)/i.test(rb), 'robots.txt ne révèle pas les adresses des espaces privés')
ok(!/@[a-z0-9-]+\.[a-z]{2,}/i.test(JSON.stringify(ld)), 'aucune adresse e-mail dans les données structurées')

console.log('\n[6b] Contenu éditorial, noms et liens internes')
const body = html.slice(html.indexOf('<body'))
const storeSrc = await read('assets/js/store.js'), orgSrc = await read('assets/js/data/organigrammes.js')
const NOM = 'Lycée Nation Armée pour la Qualité et l’Équité'   // nom officiel exact (sans « de la »)
const accueilHtml = head + html.slice(html.indexOf('<body'), html.indexOf('<div id="page-palmares"'))
const accueilSeo = seoSrc.split('\n').slice(12, 15).join('\n')
ok(!/Lycée de la Nation Armée/i.test(accueilHtml + accueilSeo + storeSrc + orgSrc) && accueilHtml.includes(NOM) && accueilSeo.includes(NOM), 'nom officiel « Lycée Nation Armée pour la Qualité et l’Équité » (sans « de la ») dans l’en-tête, la page d’accueil, seo.js (accueil), store.js et organigrammes.js')
ok(/id="inst-t"/.test(html) && (html.match(/class="inst-card"/g) || []).length === 4 && html.includes(NOM + ' (LYNAQE) est un lycée à encadrement militaire situé à Kaffrine, Sénégal'), 'accueil : section de présentation avec 4 cartes et le nom officiel (LYNAQE), Kaffrine, Sénégal')
ok(html.indexOf('id="inst-t"') > html.indexOf('id="slider"') && html.indexOf('id="inst-t"') < html.indexOf('La vie au LYNAQE'), 'la section de présentation est placée après le diaporama, avant « La vie au LYNAQE »')
const instLinks = [...html.matchAll(/class="inst-link" href="([^"]+)" onclick="([^"]+)"/g)]
ok(instLinks.length === 4 && instLinks.every((m) => m[1] === '/#organigrammes' || routes.some((r) => r.path === m[1] && m[2].includes(`showPage('${r.id}',null)`))), 'les 4 liens des cartes sont de vrais <a href> vers une rubrique réelle', JSON.stringify(instLinks.map((m) => m[1])))
ok(!/lycée militaire/i.test(body) && !/lycée militaire/i.test(seoSrc), '« lycée militaire » absent des contenus visibles et des titres (« lycée à encadrement militaire » employé)')
ok(!/Laboratoires? de pointe|Laboratoire moderne|équipements modernes/i.test(html + storeSrc), 'affirmations non vérifiées sur les laboratoires retirées (page et valeurs de secours)')
ok(!/À définir/i.test(html) && /id="stats-grid"[^>]*display:none/.test(html) && (html.match(/class="scard" style="display:none"/g) || []).length === 3, 'chiffres clés : aucun « À définir » dans le HTML, cartes masquées par défaut')
ok(/property="og:image:width" content="1371"/.test(head) && /property="og:image:height" content="768"/.test(head) && /property="og:image:type" content="image\/png"/.test(head), 'Open Graph : dimensions et type de l’image')
ok(g.find((n) => n['@type'] === 'WebSite')?.name === 'LYNAQE' && school?.description && /Kaffrine/.test(school.description) && !('foundingDate' in school), 'schema.org : WebSite « LYNAQE », description sans date de fondation inventée')
const h1s = Object.fromEntries(pageBlocks.map(([i, a]) => [i, (html.slice(a).match(/<h1[^>]*>([^<]*)<\/h1>/) || [])[1]]))
ok(Object.entries(h1s).every(([i, t]) => i === 'accueil' || /LYNAQE/.test(t)), 'chaque H1 de rubrique contient le sigle LYNAQE', JSON.stringify(h1s))
for (const [i, a] of pageBlocks.filter((p) => p[0] !== 'accueil')) {
  const next = sorted.find((x) => x > a) ?? html.indexOf('id="footer"'), seg = html.slice(a, next)
  const see = [...seg.matchAll(/<nav class="seealso"[^>]*>(.*?)<\/nav>/gs)]
  const links = see.length ? [...see[0][1].matchAll(/<a href="([^"]+)" onclick="showPage\('([^']+)',null\);return false">/g)] : []
  ok(see.length === 1 && links.length >= 3 && links.every((m) => routes.some((r) => r.path === m[1] && r.id === m[2]) && m[2] !== i), `rubrique « ${i} » : bloc « Voir aussi » avec ≥ 3 liens <a href> valides, sans lien vers elle-même`, JSON.stringify(links.map((m) => m[1])))
}
for (const i of ['palmares', 'journal', 'militaire', 'contacts']) { const a = html.indexOf(`id="page-${i}"`); ok(/class="pg-intro"[^>]*>[^<]*LYNAQE[^<]*Kaffrine/.test(html.slice(a, a + 6500)) || /class="pg-intro"[^>]*>[^<]*Kaffrine[^<]*LYNAQE/.test(html.slice(a, a + 6500)), `rubrique « ${i} » : introduction avec le nom (LYNAQE) et Kaffrine`) }
const linksAll = [...new Set([...html.matchAll(/<a href="(\/[a-z-]*)"/g)].map((m) => m[1]))]
ok(linksAll.every((l) => routes.some((r) => r.path === l)), 'tous les liens internes <a href="/…"> pointent vers une rubrique réelle', linksAll.join(','))

console.log('\n[7] Déploiement — .vercelignore (fichiers réellement envoyés à Vercel)')
const vi = (await read('.vercelignore')).split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))
const toRe = (pat) => {
  const anchored = pat.startsWith('/'), body = pat.replace(/^\//, '').replace(/\/$/, '')
  const re = body.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[^/]*')
  return new RegExp((anchored ? '^' : '(^|.*/)') + re + '(/.*)?$')
}
const rules = vi.map(toRe)
const ignored = (rel) => rules.some((r) => r.test(rel))
const files = []
async function walk(dir, rel = '') {
  for (const e of await readdir(new URL('../../' + dir, import.meta.url), { withFileTypes: true })) {
    if (e.name === '.git' || e.name === 'node_modules') continue
    const r = rel + e.name
    if (e.isDirectory()) await walk(dir + e.name + '/', r + '/'); else files.push(r)
  }
}
await walk('')
const served = files.filter((f) => !ignored(f))
const top = [...new Set(served.map((f) => f.split('/')[0]))].sort()
const NEEDED = ['index.html', '404.html', 'robots.txt', 'sitemap.xml', 'vercel.json', 'assets/js/seo.js', 'assets/js/app.js', 'assets/css/layout.css']
ok(NEEDED.every((f) => !ignored(f)), 'index.html, 404.html, robots.txt, sitemap.xml, vercel.json et assets/ restent déployés', NEEDED.filter(ignored).join(','))
ok(files.filter((f) => f.startsWith('assets/')).every((f) => !ignored(f)), 'aucun fichier de assets/ n’est exclu', files.filter((f) => f.startsWith('assets/') && ignored(f)).slice(0, 3).join(','))
ok(JSON.stringify(top) === JSON.stringify(['404.html', 'assets', 'favicon.ico', 'index.html', 'robots.txt', 'sitemap.xml', 'vercel.json']), 'seuls ces éléments sont servis à la racine : 404.html, assets, favicon.ico, index.html, robots.txt, sitemap.xml, vercel.json', top.join(', '))
const INTERNES = ['docs/seo/README.md', 'tests/seo/check-seo.mjs', 'scripts/package.json', 'CAHIER_DES_CHARGES.md', 'firestore.rules', 'storage.rules', 'firebase.json', 'firestore.indexes.json', '.firebaserc', 'presentation/index.html', 'presentation/package.json', 'create-admin.cjs', 'serviceAccountKey.json.json', 'package.json', '.vercelignore']
ok(INTERNES.filter((f) => files.includes(f)).every(ignored) && INTERNES.every((f) => ignored(f)), 'documentation, tests, scripts, règles/config Firebase, presentation/, clés et .vercelignore sont exclus', INTERNES.filter((f) => !ignored(f)).join(','))
// Aucune ressource locale référencée par la page ne doit être exclue
const refs = [...html.matchAll(/(?:src|href)="(?!https?:|#|\/\/|data:|mailto:|tel:)([^"?#]+)"/g)].map((m) => decodeURIComponent(m[1]).replace(/^\//, ''))
ok(refs.length > 5 && refs.every((r) => !ignored(r)), `les ${refs.length} ressources locales de index.html ne sont pas exclues`, refs.filter(ignored).join(','))
ok(!/^\/?vercel\.json|^\/?robots|^\/?sitemap|^\/?404|^\/?index\.html|^\/?assets/.test(vi.join('\n')), '.vercelignore ne mentionne pas les fichiers indispensables')

console.log('\n[7b] Favicons (icône des résultats Google et des onglets)')
// Google : image carrée, côté multiple de 48 px (au moins 48×48), adresse stable, explorable
const ICONES = [['assets/icons/favicon-48.png', 48], ['assets/icons/favicon-96.png', 96], ['assets/icons/favicon-192.png', 192], ['assets/icons/apple-touch-icon.png', 180]]
const lireBin = (f) => readFile(new URL('../../' + f, import.meta.url))
const pngInfo = (b) => (b.length > 33 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && b.subarray(12, 16).toString() === 'IHDR') ? { w: b.readUInt32BE(16), h: b.readUInt32BE(20), couleur: b[25] } : null
const bin = {}
for (const [f, t] of ICONES) {
  bin[f] = await lireBin(f).catch(() => null)
  const i = bin[f] && pngInfo(bin[f])
  ok(i && i.w === t && i.h === t, `${f} : PNG ${t}×${t} px`, i ? `${i.w}×${i.h}` : 'absent ou pas un PNG')
  ok(bin[f] && bin[f].length > 300 && bin[f].length <= 30 * 1024, `${f} : poids raisonnable (≤ 30 Ko)`, bin[f] ? bin[f].length + ' octets' : 'absent')
  if (f !== 'assets/icons/apple-touch-icon.png') ok(i && i.w % 48 === 0 && i.couleur === 6, `${f} : côté multiple de 48 et canal alpha (fond transparent)`, i ? `${i.w}, type couleur ${i.couleur}` : '')
  else ok(i && i.couleur !== 6 && i.couleur !== 4, `${f} : fond opaque (iOS n’accepte pas la transparence)`, i ? `type couleur ${i.couleur}` : '')
}
const ico = await lireBin('favicon.ico').catch(() => null)
let icoTailles = []
if (ico && ico.length > 22 && ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1) {
  for (let k = 0; k < ico.readUInt16LE(4); k++) {
    const e = 6 + 16 * k, t = ico[e] || 256, off = ico.readUInt32LE(e + 12), len = ico.readUInt32LE(e + 8), inf = pngInfo(ico.subarray(off, off + len))
    icoTailles.push(inf && inf.w === t && inf.h === t && off + len <= ico.length ? t : 'invalide')
  }
}
ok(JSON.stringify(icoTailles) === JSON.stringify([16, 32, 48]), 'favicon.ico : format ICO valide, trois images 16, 32 et 48 px', JSON.stringify(icoTailles))
ok(ico && ico.length <= 30 * 1024, 'favicon.ico : poids raisonnable (≤ 30 Ko)', ico ? ico.length + ' octets' : 'absent')
const ANCIEN_LOGO = /cropped_circle_image/
for (const [nom, src] of [['index.html', html], ['404.html', await read('404.html')]]) {
  const tags = [...src.matchAll(/<link\s+rel="(icon|apple-touch-icon)"[^>]*>/g)].map((m) => m[0])
  const href = (t) => (t.match(/href="([^"]+)"/) || [])[1]
  ok(tags.length === 5 && tags.every((t) => /^\//.test(href(t)) && !/\s|%20|[()]/.test(href(t))), `${nom} : 5 balises d’icône, chemins absolus sans espace ni parenthèse`, tags.join(' | '))
  ok(['/favicon.ico', '/assets/icons/favicon-48.png', '/assets/icons/favicon-96.png', '/assets/icons/favicon-192.png', '/assets/icons/apple-touch-icon.png'].every((h) => tags.some((t) => href(t) === h)), `${nom} : icônes ICO, 48, 96, 192 px et apple-touch-icon déclarées`, tags.map(href).join(','))
  ok(tags.filter((t) => /rel="icon"/.test(t) && /type="image\/png"/.test(t)).every((t) => { const m = href(t).match(/favicon-(\d+)\.png/); return m && t.includes(`sizes="${m[1]}x${m[1]}"`) }), `${nom} : attribut sizes cohérent avec chaque PNG`)
  ok(!ANCIEN_LOGO.test(tags.join('')), `${nom} : le logo de l’en-tête n’est plus utilisé comme favicon`)
}
ok(!/^\s*Disallow:\s*\/(favicon\.ico|assets)/mi.test(rb) && /^\s*Allow:\s*\/\s*$/m.test(rb), 'robots.txt n’interdit ni /favicon.ico ni /assets/ (icônes explorables)')

if (LIVE) {
  console.log('\n[8] Production — ' + ORIGIN)
  const get = (u, o = {}) => fetch(u, { redirect: 'manual', headers: { 'user-agent': 'lynaqe-seo-check/1.0' }, ...o })
  const r1 = await get(ORIGIN + '/sitemap.xml'); const t1 = await r1.text()
  ok(r1.status === 200 && /xml/.test(r1.headers.get('content-type') || ''), '/sitemap.xml : 200 et type XML', `${r1.status} ${r1.headers.get('content-type')}`)
  ok(t1.replace(/\r\n/g, '\n') === sm.replace(/\r\n/g, '\n'), '/sitemap.xml publié = fichier du dépôt')
  const r2 = await get(ORIGIN + '/robots.txt'); const t2 = await r2.text()
  ok(r2.status === 200 && /text\/plain/.test(r2.headers.get('content-type') || ''), '/robots.txt : 200 et type texte', `${r2.status} ${r2.headers.get('content-type')}`)
  ok(t2.replace(/\r\n/g, '\n') === rb.replace(/\r\n/g, '\n'), '/robots.txt publié = fichier du dépôt')
  for (const r of routes) {
    const u = ORIGIN + (r.path === '/' ? '/' : r.path)
    const x = await get(u); const body = await x.text()
    ok(x.status === 200 && /text\/html/.test(x.headers.get('content-type') || '') && /id="page-accueil"/.test(body), `${r.path} : 200, HTML de l’application`, String(x.status))
    ok((x.headers.get('link') || '').includes(`<${u}>; rel="canonical"`), `${r.path} : en-tête Link canonique correct`, x.headers.get('link') || '(absent)')
  }
  const ap = await get('https://lynaqekaffrine.com/palmares')
  ok([301, 307, 308].includes(ap.status) && (ap.headers.get('location') || '').startsWith(ORIGIN + '/'), 'apex → www (redirection conservée)', `${ap.status} ${ap.headers.get('location')}`)
  const ht = await get('http://www.lynaqekaffrine.com/robots.txt')
  ok([301, 307, 308].includes(ht.status) && (ht.headers.get('location') || '').startsWith('https://'), 'HTTP → HTTPS', `${ht.status} ${ht.headers.get('location')}`)
  const nf = await get(ORIGIN + '/page-qui-nexiste-pas-xyz')
  ok(nf.status === 404, 'une adresse inconnue renvoie toujours 404 (pas de règle fourre-tout)', String(nf.status))
  for (const f of ['docs/seo/README.md', 'tests/seo/check-seo.mjs', 'scripts/package.json', 'CAHIER_DES_CHARGES.md', 'firestore.rules', 'storage.rules', 'firebase.json', 'presentation/index.html', 'package.json', '.vercelignore']) { const a = await get(ORIGIN + '/' + f); ok(a.status === 404, '/' + f + ' : non servi (404)', String(a.status)) }
  for (const f of ['assets/js/seo.js', 'assets/js/app.js', 'assets/css/layout.css']) { const a = await get(ORIGIN + '/' + f); ok(a.status === 200, '/' + f + ' : 200', String(a.status)) }
  // Favicons publiés : mêmes octets que les fichiers du dépôt, types image, y compris pour les robots Google
  const UA_GOOGLE = { 'user-agent': 'Googlebot-Image/1.0' }
  for (const f of ['favicon.ico', ...ICONES.map(([n]) => n)]) {
    const local = f === 'favicon.ico' ? ico : bin[f]
    const a = await get(ORIGIN + '/' + f, { headers: UA_GOOGLE }); const octets = Buffer.from(await a.arrayBuffer())
    const type = a.headers.get('content-type') || ''
    ok(a.status === 200 && (f.endsWith('.ico') ? /image\/(x-icon|vnd\.microsoft\.icon)/.test(type) : /image\/png/.test(type)), `/${f} : 200 et type image (Googlebot-Image)`, `${a.status} ${type}`)
    ok(local && octets.equals(local), `/${f} publié = fichier du dépôt`, `${octets.length} octets publiés`)
  }
  const pageEnLigne = await (await get(ORIGIN + '/')).text()
  ok(/<link rel="icon" href="\/favicon\.ico"/.test(pageEnLigne) && /rel="apple-touch-icon" sizes="180x180" href="\/assets\/icons\/apple-touch-icon\.png"/.test(pageEnLigne), 'la page d’accueil publiée déclare les nouvelles icônes')
  const apFav = await get('https://lynaqekaffrine.com/favicon.ico')
  ok([301, 307, 308].includes(apFav.status) && (apFav.headers.get('location') || '') === ORIGIN + '/favicon.ico', 'apex /favicon.ico → www/favicon.ico', `${apFav.status} ${apFav.headers.get('location')}`)
}

console.log(`\n${fail ? '✖' : '✔'} ${pass} réussis, ${fail} échoués`)
process.exit(fail ? 1 : 0)
