#!/usr/bin/env node
/**
 * Sauvegarde des données ASCA (Firestore + règles actuellement déployées + médias facultatifs) et vérification.
 *
 *   node backup-asca.mjs [--out <dossier>] [--project <id>] [--with-media] [--no-rules]
 *   node backup-asca.mjs --verify <dossier>
 *
 * Identifiants : variable GOOGLE_APPLICATION_CREDENTIALS (clé de compte de service du projet — jamais dans le dépôt),
 * ou émulateurs (FIRESTORE_EMULATOR_HOST, FIREBASE_STORAGE_EMULATOR_HOST) pour les essais.
 * Lecture seule : ce script n'écrit jamais dans Firestore ni dans Storage.
 */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { getSecurityRules } from 'firebase-admin/security-rules'
import { encode } from './lib/serialize.mjs'

export const COLLECTIONS = [
  'asca-users', 'asca-classes', 'asca-settings', 'asca-calendar', 'asca-responsibilities', 'asca-ambassadors', 'asca-evaluations',
  'asca-reports', 'asca-initiatives', 'asca-announcements', 'asca-messages', 'asca-prefs', 'asca-albums', 'asca-media',
  'asca-archives', 'asca-news', 'asca-activities', 'asca-public-rankings', 'asca-audit'
]
const SUBCOLLECTIONS = { 'asca-messages': ['replies'] }   // sous-collections à inclure
const sha = (buf) => createHash('sha256').update(buf).digest('hex')

function arg(name, def) { const i = process.argv.indexOf(name); return i >= 0 ? (process.argv[i + 1] && !process.argv[i + 1].startsWith('--') ? process.argv[i + 1] : true) : def }

export function verify(dir) {
  const mf = path.join(dir, 'manifest.json')
  if (!existsSync(mf)) throw new Error('manifest.json introuvable dans ' + dir)
  const manifest = JSON.parse(readFileSync(mf, 'utf8')), problems = []
  for (const [file, info] of Object.entries(manifest.files)) {
    const p = path.join(dir, file)
    if (!existsSync(p)) { problems.push('fichier manquant : ' + file); continue }
    const buf = readFileSync(p)
    if (sha(buf) !== info.sha256) problems.push('empreinte différente : ' + file)
    if (file.endsWith('.json') && info.count !== undefined && JSON.parse(buf.toString('utf8')).length !== info.count) problems.push('nombre de documents différent : ' + file)
  }
  return { ok: problems.length === 0, problems, manifest }
}

export async function backup({ out, project, withMedia = false, rules = true, rulesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..') }) {
  const opts = { projectId: project }
  const emu = !!process.env.FIRESTORE_EMULATOR_HOST
  if (!emu) opts.credential = applicationDefault()
  if (withMedia) opts.storageBucket = process.env.STORAGE_BUCKET || `${project}.firebasestorage.app`
  const app = initializeApp(opts), db = getFirestore(app)
  mkdirSync(out, { recursive: true })
  const files = {}, counts = {}
  const write = (name, data, count) => { const buf = Buffer.from(typeof data === 'string' ? data : JSON.stringify(data, null, 1), 'utf8'); writeFileSync(path.join(out, name), buf); files[name] = { sha256: sha(buf), bytes: buf.length, ...(count !== undefined ? { count } : {}) } }

  for (const col of COLLECTIONS) {
    const snap = await db.collection(col).get(), rows = []
    for (const d of snap.docs) {
      const row = { _id: d.id, _data: encode(d.data()), _sub: {} }
      for (const sub of SUBCOLLECTIONS[col] || []) {
        const ss = await d.ref.collection(sub).get()
        row._sub[sub] = ss.docs.map((x) => ({ _id: x.id, _data: encode(x.data()) }))
      }
      rows.push(row)
    }
    counts[col] = rows.length
    write(`${col}.json`, rows, rows.length)
  }
  // Donnée existante du site utilisée par ASCA (classe ambassadrice actuelle et historique)
  const cfg = await db.collection('config').doc('asca').get()
  write('config-asca.json', cfg.exists ? [{ _id: 'asca', _data: encode(cfg.data()), _sub: {} }] : [], cfg.exists ? 1 : 0)

  const notes = []
  if (rules) {
    // Règles ACTUELLEMENT DÉPLOYÉES : la sauvegarde indispensable avant de les remplacer.
    try {
      const sr = getSecurityRules(app)
      const fs_ = await sr.getFirestoreRuleset(); write('deployed-firestore.rules', fs_.source[0].content)
      try { const st = await sr.getStorageRuleset(); write('deployed-storage.rules', st.source[0].content) } catch (e) { notes.push('règles Storage déployées non récupérées : ' + (e.code || e.message)) }
    } catch (e) { notes.push('règles déployées non récupérées (' + (e.code || e.message) + ') — non disponible sur émulateur') }
    for (const f of ['firestore.rules', 'storage.rules']) if (existsSync(path.join(rulesDir, f))) write('repo-' + f, readFileSync(path.join(rulesDir, f)))
  }

  if (withMedia) {
    const bucket = getStorage(app).bucket(), [list] = await bucket.getFiles({ prefix: 'asca-media/' })
    let n = 0
    for (const f of list) {
      const dest = path.join(out, 'media', f.name); mkdirSync(path.dirname(dest), { recursive: true })
      await f.download({ destination: dest }); const buf = readFileSync(dest); files['media/' + f.name] = { sha256: sha(buf), bytes: buf.length }; n++
    }
    counts['(médias Storage)'] = n
  }
  const manifest = { createdAt: new Date().toISOString(), project: project || null, emulator: emu, collections: counts, notes, files }
  writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 1))
  const v = verify(out)
  return { manifest, verified: v }
}

// Exécution en ligne de commande
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const vdir = arg('--verify')
  if (vdir) {
    const r = verify(String(vdir))
    console.log(r.ok ? `✔ Sauvegarde intègre (${Object.keys(r.manifest.files).length} fichiers, créée le ${r.manifest.createdAt}).` : '✖ Sauvegarde ALTÉRÉE :\n  - ' + r.problems.join('\n  - '))
    process.exit(r.ok ? 0 : 1)
  }
  const project = arg('--project', process.env.GCLOUD_PROJECT || process.env.GOOGLE_CLOUD_PROJECT)
  if (!project || project === true) { console.error('Précisez le projet : --project <id> (ou GCLOUD_PROJECT).'); process.exit(2) }
  if (!process.env.FIRESTORE_EMULATOR_HOST && !process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error('GOOGLE_APPLICATION_CREDENTIALS non défini : indiquez la clé de compte de service (hors dépôt).'); process.exit(2) }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const out = path.resolve(String(arg('--out', path.join('backups', 'asca-' + stamp))))
  backup({ out, project, withMedia: !!arg('--with-media', false), rules: !arg('--no-rules', false) }).then((r) => {
    console.log('Sauvegarde écrite dans', out)
    for (const [c, n] of Object.entries(r.manifest.collections)) console.log('  ' + c.padEnd(24) + n)
    r.manifest.notes.forEach((n) => console.log('  ⚠ ' + n))
    console.log(r.verified.ok ? '✔ Vérification d’intégrité réussie.' : '✖ Vérification échouée : ' + r.verified.problems.join(' ; '))
    process.exit(r.verified.ok ? 0 : 1)
  }).catch((e) => { console.error('✖ Échec de la sauvegarde :', e.message); process.exit(1) })
}
