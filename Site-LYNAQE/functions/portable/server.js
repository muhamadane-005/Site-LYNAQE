'use strict'
/* Serveur autonome de l'API d'authentification — pour tout hébergeur Node gratuit (Render, Railway, Fly, VM personnelle…) et pour les essais locaux.
   Démarrage : node functions/portable/server.js   (PORT, variables : voir boot.js). Écoute en HTTP : placez-le derrière le HTTPS de l'hébergeur. */
const http = require('node:http')
const { build } = require('./boot')

let app
try { app = build() } catch (e) { console.error('Configuration invalide :', e.message); process.exit(2) }
const LIMIT = 40 * 1024

const server = http.createServer((req, res) => {
  // Sonde de santé (hébergeur) et « réveil » : réponse fixe, sans lecture ni écriture de données.
  if (req.method === 'GET' && String(req.url).split('?')[0] === '/healthz') { res.writeHead(200, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }).end('ok'); return }
  const chunks = []; let size = 0, dead = false
  req.on('data', (c) => { size += c.length; if (size > LIMIT) { dead = true; res.writeHead(413).end(); req.destroy() } else chunks.push(c) })
  req.on('end', async () => {
    if (dead) return
    try {
      const r = await app.http.handle({ method: req.method, path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString('utf8'), socketIp: req.socket.remoteAddress })
      res.writeHead(r.status, r.headers).end(r.body)
    } catch (e) { console.error('Erreur serveur :', e && e.stack || e); res.writeHead(500, { 'Content-Type': 'application/json' }).end('{"error":{"status":"INTERNAL","message":"Une erreur est survenue. Réessayez plus tard."}}') }
  })
})
const port = Number(process.env.PORT || 8788)
server.listen(port, () => console.log(`API LYNAQE à l'écoute sur ${port} — projet ${app.project} — adresse IP : mode « ${app.mode} »${app.emulator ? ' (ÉMULATEUR)' : ''}`))
