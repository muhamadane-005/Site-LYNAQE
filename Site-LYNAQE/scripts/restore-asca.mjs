#!/usr/bin/env node
/**
 * Restauration d'une sauvegarde ASCA (créée par backup-asca.mjs).
 *
 *   node restore-asca.mjs <dossier-de-sauvegarde> --project <id>                   # émulateur uniquement (FIRESTORE_EMULATOR_HOST)
 *   node restore-asca.mjs <dossier> --project <id> --production --confirm <id>     # PRODUCTION : double confirmation
 *
 * Sécurité :
 *  - vérifie d'abord l'intégrité de la sauvegarde (empreintes SHA-256) ; refuse de restaurer une sauvegarde altérée ;
 *  - par défaut, refuse d'écrire ailleurs que dans l'émulateur ;
 *  - en production, exige --production ET --confirm <identifiant exact du projet> ; ne SUPPRIME rien : les documents
 *    sont réécrits (set) ; ceux qui n'existent pas dans la sauvegarde restent en place.
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { decode } from './lib/serialize.mjs'
import { verify } from './backup-asca.mjs'

export async function restore({ dir, project, production = false, confirm }) {
  const v = verify(dir)
  if (!v.ok) throw new Error('sauvegarde altérée : ' + v.problems.join(' ; '))
  const emu = !!process.env.FIRESTORE_EMULATOR_HOST
  if (!emu) {
    if (!production) throw new Error('refus : aucune écriture en production sans --production.')
    if (confirm !== project) throw new Error('refus : --confirm doit répéter exactement l’identifiant du projet (' + project + ').')
  }
  const app = initializeApp(emu ? { projectId: project } : { projectId: project, credential: applicationDefault() }, 'restore-' + Date.now())
  const db = getFirestore(app), done = {}
  for (const file of Object.keys(v.manifest.files).filter((f) => f.endsWith('.json') && f !== 'manifest.json')) {
    const col = file === 'config-asca.json' ? 'config' : file.replace(/\.json$/, '')
    const rows = JSON.parse(readFileSync(path.join(dir, file), 'utf8'))
    let batch = db.batch(), n = 0, total = 0
    const flush = async () => { if (n) { await batch.commit(); batch = db.batch(); n = 0 } }
    for (const r of rows) {
      batch.set(db.collection(col).doc(r._id), decode(r._data, db)); n++; total++
      for (const [sub, docs] of Object.entries(r._sub || {})) for (const s of docs) { batch.set(db.collection(col).doc(r._id).collection(sub).doc(s._id), decode(s._data, db)); n++; total++ }
      if (n >= 400) await flush()
    }
    await flush(); done[col] = total
  }
  return done
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), dir = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--project' && args[args.indexOf(a) - 1] !== '--confirm')
  const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined }
  if (!dir || !opt('--project')) { console.error('Usage : node restore-asca.mjs <dossier> --project <id> [--production --confirm <id>]'); process.exit(2) }
  restore({ dir: path.resolve(dir), project: opt('--project'), production: args.includes('--production'), confirm: opt('--confirm') })
    .then((d) => { console.log('✔ Restauration terminée :'); for (const [c, n] of Object.entries(d)) console.log('  ' + c.padEnd(24) + n + ' document(s)') })
    .catch((e) => { console.error('✖ ' + e.message); process.exit(1) })
}
