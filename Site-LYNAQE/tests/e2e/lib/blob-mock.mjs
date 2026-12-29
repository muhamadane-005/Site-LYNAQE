// TESTS UNIQUEMENT — maquette locale de Vercel Blob pour les tests e2e (aucun accès à Vercel, aucun jeton).
// Les VRAIES fonctions api/_lib/handlers.js tournent ici (identité Firebase, profils Firestore de l'ÉMULATEUR, politiques) ; seul le
// magasin Blob est simulé en mémoire :
//   POST /api/blob/{upload,sign,delete}  et  GET /api/blob/file   → vraies fonctions
//   PUT  /_mock-blob/put?pathname=…      → « envoi direct » : vérifie l'autorisation d'envoi (type, taille, expiration), stocke, renvoie {url,pathname}
//   GET  /_mock-blob/public/<chemin>     → fichier public (adresse durable)
//   GET  /_mock-blob/get?p=…&exp=…&sig=… → fichier privé : adresse signée, refusée si expirée ou falsifiée
//   POST /_mock-blob/_admin (état, expiration forcée) pour les assertions des tests.
import { createRequire } from 'node:module'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const req = createRequire(ROOT + '/package.json')
const { createHandlers } = req('./api/_lib/handlers.js')
const { createFirestore } = req('./api/_lib/firestore-rest.js')

const ORIGIN = 'http://localhost:8099'
const SECRET = crypto.randomBytes(24).toString('hex')
const files = new Map()                    // pathname → { store, bytes, contentType, uploadedAt }
const log = []                             // journal des opérations (pour les tests)
let clock = null                           // horloge forcée par les tests (ms) ; null = temps réel
const nowMs = () => (clock == null ? Date.now() : clock)

const mime = (p) => ({ jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', mp4: 'video/mp4', pdf: 'application/pdf', mp3: 'audio/mpeg', txt: 'text/plain' }[p.split('.').pop().toLowerCase()] || 'application/octet-stream')
const sign = (p, exp) => crypto.createHmac('sha256', SECRET).update(p + '|' + exp).digest('base64url')

const adapter = {
  async handleUpload({ store, body, onBeforeGenerateToken }) {
    const cfg = await onBeforeGenerateToken(body.payload.pathname, body.payload.clientPayload, !!body.payload.multipart)
    const token = Buffer.from(JSON.stringify({ store, pathname: body.payload.pathname, ...cfg })).toString('base64url')
    log.push({ op: 'token', store, pathname: body.payload.pathname })
    return { type: 'blob.generate-presigned-url', presignedUrlPayload: { delegationToken: 'mock.' + token, signature: 'mock', params: {} } }
  },
  async sign({ store, pathname, validUntil }) { log.push({ op: 'sign', store, pathname, validUntil }); return { url: `${ORIGIN}/_mock-blob/get?p=${encodeURIComponent(pathname)}&exp=${validUntil}&sig=${sign(pathname, validUntil)}` } },
  async del({ store, pathname }) { log.push({ op: 'del', store, pathname }); files.delete(pathname) },
  async head({ pathname }) { const f = files.get(pathname); return f ? { uploadedAt: f.uploadedAt } : null }
}

// Firestore de l'ÉMULATEUR (port défini dans firebase.json) ; jamais la production
const env = { LYNAQE_FIRESTORE_BASE: 'http://localhost:8080/v1/projects/demo-lynaqe/databases/(default)/documents', LYNAQE_FIREBASE_PROJECT: 'demo-lynaqe' }
const handlers = createHandlers({ fs: createFirestore({ env }), blob: adapter, env, now: nowMs })

async function readRaw(rq) { const c = []; for await (const x of rq) c.push(x); return Buffer.concat(c) }

export async function blobRoute(rq, rs) {
  const url = new URL(rq.url, ORIGIN), p = url.pathname
  const json = (code, o) => { rs.statusCode = code; rs.setHeader('Content-Type', 'application/json'); rs.end(JSON.stringify(o)) }
  try {
    if (p === '/_mock-blob/_admin') {
      const b = JSON.parse((await readRaw(rq)).toString() || '{}')
      if (b.op === 'clock') { clock = b.ms; return json(200, { ok: true }) }
      if (b.op === 'reset') { files.clear(); log.length = 0; clock = null; return json(200, { ok: true }) }
      if (b.op === 'state') return json(200, { files: [...files].map(([k, v]) => ({ path: k, store: v.store, size: v.bytes.length, contentType: v.contentType })), log })
      return json(400, { error: 'op' })
    }
    if (p === '/_mock-blob/put' && rq.method === 'PUT') {
      const tk = String(rq.headers.authorization || '').replace(/^Bearer mock\./, '')
      let c; try { c = JSON.parse(Buffer.from(tk, 'base64url').toString()) } catch { return json(401, { error: 'token' }) }
      const pathname = url.searchParams.get('pathname'), ct = String(rq.headers['content-type'] || '').split(';')[0]
      if (c.pathname !== pathname) return json(403, { error: 'pathname' })
      if (c.validUntil < nowMs()) return json(401, { error: 'expired' })
      if (!(c.allowedContentTypes || []).includes(ct)) return json(400, { error: 'content-type' })
      const bytes = await readRaw(rq)
      if (bytes.length > c.maximumSizeInBytes) return json(400, { error: 'size' })
      const dot = pathname.lastIndexOf('.'), fin = c.addRandomSuffix ? pathname.slice(0, dot > pathname.lastIndexOf('/') ? dot : pathname.length) + '-' + crypto.randomBytes(5).toString('hex') + (dot > pathname.lastIndexOf('/') ? pathname.slice(dot) : '') : pathname
      if (files.has(fin) && !c.allowOverwrite) return json(409, { error: 'exists' })
      files.set(fin, { store: c.store, bytes, contentType: ct, uploadedAt: nowMs() }); log.push({ op: 'put', store: c.store, pathname: fin })
      return json(200, { pathname: fin, contentType: ct, url: c.store === 'public' ? `${ORIGIN}/_mock-blob/public/${fin}` : `${ORIGIN}/_mock-blob/private/${fin}` })
    }
    if (p.startsWith('/_mock-blob/public/')) {
      const f = files.get(decodeURIComponent(p.slice('/_mock-blob/public/'.length)))
      if (!f || f.store !== 'public') { rs.statusCode = 404; return rs.end() }
      rs.writeHead(200, { 'Content-Type': f.contentType, 'Access-Control-Allow-Origin': '*' }); return rs.end(f.bytes)
    }
    if (p === '/_mock-blob/get') {
      const q = decodeURIComponent(url.searchParams.get('p') || ''), exp = Number(url.searchParams.get('exp')), f = files.get(q)
      if (url.searchParams.get('sig') !== sign(q, exp) || exp < nowMs()) { rs.statusCode = 403; return rs.end('expired or invalid') }
      if (!f || f.store !== 'private') { rs.statusCode = 404; return rs.end() }
      rs.writeHead(200, { 'Content-Type': f.contentType, 'Access-Control-Allow-Origin': '*' }); return rs.end(f.bytes)
    }
    if (p.startsWith('/_mock-blob/private/')) { rs.statusCode = 401; return rs.end('private: use a signed address') }   // aucune lecture directe d'un fichier privé
    if (p.startsWith('/api/blob/')) {
      const name = p.slice('/api/blob/'.length)
      if (rq.method === 'POST') { const raw = await readRaw(rq); try { rq.body = raw.length ? JSON.parse(raw.toString()) : undefined } catch { rq.body = undefined } }
      const fn = { upload: handlers.upload, sign: handlers.sign, delete: handlers.remove, file: handlers.file }[name]
      if (!fn) { rs.statusCode = 404; return rs.end() }
      return await fn(rq, rs)
    }
    rs.statusCode = 404; rs.end()
  } catch (e) { rs.statusCode = 500; rs.end(String(e && e.message)) }
}
