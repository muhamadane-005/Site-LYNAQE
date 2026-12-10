#!/usr/bin/env node
/* Sauvegarde AVANT migration des comptes (lecture seule : n'écrit rien dans Firebase).
 *   node scripts/backup-auth.mjs [--out <dossier>]
 * Contenu : tous les comptes Firebase Authentication (uid, e-mail, état, EMPREINTES de mots de passe incluses — ce qui rend la
 * migration réversible : elles peuvent être réimportées avec auth.importUsers) + les collections users, students, asca-users, comptes,
 * credentials, identifiants (si elles existent déjà), avec une empreinte SHA-256 par fichier (manifest.json).
 * ⚠️ Le dossier contient des données personnelles et des empreintes de mots de passe : accès restreint, hors dépôt (backups/ est ignoré par Git). */
import { createHash } from 'node:crypto'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { boot, arg } from './_env.mjs'
const { db, auth, projectId } = boot({ pepper: false })
const out = String(arg('--out', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backups/auth-' + new Date().toISOString().replace(/[:.]/g, '-'))))
mkdirSync(out, { recursive: true })
const manifest = { projet: projectId, date: new Date().toISOString(), files: {} }
const sha = (b) => createHash('sha256').update(b).digest('hex')
const put = (name, data) => { const b = Buffer.from(JSON.stringify(data, null, 2)); writeFileSync(path.join(out, name), b); manifest.files[name] = { sha256: sha(b), bytes: b.length } }
const enc = (v) => (v && typeof v.toDate === 'function' ? { __ts: v.toDate().toISOString() } : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v)

const users = []; let tok; do { const r = await auth.listUsers(1000, tok); users.push(...r.users.map((u) => u.toJSON())); tok = r.pageToken } while (tok)
put('auth-users.json', users)
const counts = { 'auth-users': users.length }
for (const c of ['users', 'students', 'asca-users', 'comptes', 'credentials', 'identifiants']) {
  const s = await db.collection(c).get(); put(c + '.json', s.docs.map((d) => ({ id: d.id, data: enc(d.data()) }))); counts[c] = s.size
}
writeFileSync(path.join(out, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log('✔ Sauvegarde écrite dans', out); console.log('  ', JSON.stringify(counts))
