// Génère les favicons du LYNAQE à partir de favicon-source.svg (rendu vectoriel direct à chaque taille, plus net qu'une réduction).
// Usage : node scripts/favicon/build-favicons.mjs   (depuis Site-LYNAQE ; utilise playwright-core + Edge déjà présents pour les tests e2e)
// Sorties : assets/icons/favicon-{48,96,192}.png, assets/icons/apple-touch-icon.png (180x180), favicon.ico (16/32/48) à la racine,
//           et un aperçu docs/seo/favicon-apercu.html (non publié : /docs/ est exclu du déploiement).
import { createRequire } from 'node:module'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const racine = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const require = createRequire(path.join(racine, 'tests/e2e/package.json'))
const { chromium } = require('playwright-core')

const svg = await readFile(path.join(racine, 'scripts/favicon/favicon-source.svg'), 'utf8')
const edge = process.env.BROWSER_PATH || 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'
const browser = await chromium.launch({ executablePath: edge, headless: true })

async function rendre(taille, { fond = null, marge = 0 } = {}) {
  const page = await browser.newPage({ viewport: { width: taille, height: taille }, deviceScaleFactor: 1 })
  const interne = taille - 2 * marge
  await page.setContent(`<!DOCTYPE html><html><body style="margin:0;background:${fond || 'transparent'};width:${taille}px;height:${taille}px;display:flex;align-items:center;justify-content:center">
    <div style="width:${interne}px;height:${interne}px">${svg.replace('<svg ', `<svg width="${interne}" height="${interne}" `)}</div></body></html>`)
  const buf = await page.screenshot({ omitBackground: !fond, clip: { x: 0, y: 0, width: taille, height: taille } })
  await page.close()
  return buf
}

const dossier = path.join(racine, 'assets/icons')
await mkdir(dossier, { recursive: true })
const png = {}
for (const t of [16, 32, 48, 96, 192]) png[t] = await rendre(t)
// apple-touch-icon : iOS n'accepte pas la transparence (fond noir) -> fond blanc opaque + petite marge
png.apple = await rendre(180, { fond: '#ffffff', marge: 14 })

await writeFile(path.join(dossier, 'favicon-48.png'), png[48])
await writeFile(path.join(dossier, 'favicon-96.png'), png[96])
await writeFile(path.join(dossier, 'favicon-192.png'), png[192])
await writeFile(path.join(dossier, 'apple-touch-icon.png'), png.apple)

// favicon.ico : conteneur ICO avec 3 images PNG (16, 32, 48)
const tailles = [16, 32, 48]
const entete = Buffer.alloc(6); entete.writeUInt16LE(0, 0); entete.writeUInt16LE(1, 2); entete.writeUInt16LE(tailles.length, 4)
let decalage = 6 + 16 * tailles.length
const entrees = [], donnees = []
for (const t of tailles) {
  const e = Buffer.alloc(16)
  e.writeUInt8(t, 0); e.writeUInt8(t, 1); e.writeUInt8(0, 2); e.writeUInt8(0, 3)
  e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png[t].length, 8); e.writeUInt32LE(decalage, 12)
  decalage += png[t].length; entrees.push(e); donnees.push(png[t])
}
await writeFile(path.join(racine, 'favicon.ico'), Buffer.concat([entete, ...entrees, ...donnees]))

// Aperçu visuel (16, 32, 48, 96 px sur fond clair et sombre, + comparaison avec l'ancienne icône)
const b64 = (b) => 'data:image/png;base64,' + b.toString('base64')
const ANCIENNE = '../../assets/img/cropped_circle_image%20(2).png' // référence relative : évite d'embarquer 450 Ko plusieurs fois
const ligne = (fond, txt) => `<div class="bloc" style="background:${fond};color:${txt}">` + [16, 32, 48, 96].map(t =>
  `<figure><img src="${b64(png[t])}" width="${t}" height="${t}"><figcaption>${t} px</figcaption></figure>`).join('') + '</div>'
const ligneAncienne = (fond, txt) => `<div class="bloc" style="background:${fond};color:${txt}">` + [16, 32, 48, 96].map(t =>
  `<figure><img src="${ANCIENNE}" width="${t}" height="${t}"><figcaption>${t} px</figcaption></figure>`).join('') + '</div>'
await mkdir(path.join(racine, 'docs/seo'), { recursive: true })
await writeFile(path.join(racine, 'docs/seo/favicon-apercu.html'), `<!DOCTYPE html><html lang="fr"><meta charset="utf-8"><title>Aperçu favicon LYNAQE</title>
<style>body{font-family:system-ui,sans-serif;margin:24px;color:#222}h2{font-size:15px;margin:22px 0 6px}.bloc{display:flex;gap:28px;align-items:flex-end;padding:18px;border:1px solid #ccc;border-radius:8px}figure{margin:0;text-align:center}figcaption{font-size:11px;margin-top:6px}img{image-rendering:auto}</style>
<h1>Favicon LYNAQE — aperçu (généré par scripts/favicon/build-favicons.mjs)</h1>
<h2>Nouvelle icône — fond clair (résultats Google, onglets)</h2>${ligne('#fff', '#222')}
<h2>Nouvelle icône — fond sombre</h2>${ligne('#202124', '#ddd')}
<h2>Nouvelle icône — apple-touch-icon 180 px, favicon-192 px</h2><div class="bloc"><figure><img src="${b64(png.apple)}" width="180"><figcaption>apple-touch 180</figcaption></figure><figure><img src="${b64(png[192])}" width="192"><figcaption>192</figcaption></figure></div>
<h2>Ancienne icône (pour comparaison) — fond clair</h2>${ligneAncienne('#fff', '#222')}
</html>`)
await browser.close()
console.log('OK : icônes générées')
