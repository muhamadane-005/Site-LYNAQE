import http from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.mp4': 'video/mp4', '.svg': 'image/svg+xml', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8' }

// Réécritures de vercel.json (même comportement que la production : l'adresse reste /palmares, le contenu est index.html)
let REWRITES = {}
try { for (const r of JSON.parse(await readFile(path.join(ROOT, 'vercel.json'), 'utf8')).rewrites || []) REWRITES[r.source] = r.destination } catch { /* aucune réécriture */ }

http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    // Maquette Vercel Blob (tests uniquement) : les VRAIES fonctions api/blob/* tournent ici, face au Firestore de l'émulateur
    if (p.startsWith('/api/blob/') || p.startsWith('/_mock-blob/')) {
      try { await (await import('./lib/blob-mock.mjs')).blobRoute(req, res) } catch (e) { console.error('blob-mock:', e && e.message); if (!res.headersSent) res.writeHead(500); res.end() }
      return
    }
    if (REWRITES[p]) p = REWRITES[p]
    if (process.env.NOSEO && p === '/assets/js/seo.js') { res.writeHead(200, { 'Content-Type': TYPES['.js'] }).end('/* seo.js désactivé (NOSEO=1) : comparaison de non-régression */'); return }
    if (p.endsWith('/')) p += 'index.html'
    const file = path.join(ROOT, p)
    if (!path.resolve(file).startsWith(path.resolve(ROOT))) { res.writeHead(403).end(); return }
    await stat(file)
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' })
    res.end(await readFile(file))
  } catch { res.writeHead(404).end('not found') }
}).listen(8099, () => console.log('site on 8099'))
