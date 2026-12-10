// Test d'intégration de la sauvegarde / vérification / restauration, sur ÉMULATEURS uniquement.
// Lancer : firebase emulators:exec --only firestore,storage --project demo-lynaqe "node scripts/test-backup.mjs"
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { initializeApp } from 'firebase-admin/app'
import { getFirestore, Timestamp, GeoPoint } from 'firebase-admin/firestore'
import { backup, verify, COLLECTIONS } from './backup-asca.mjs'
import { restore } from './restore-asca.mjs'

if (!process.env.FIRESTORE_EMULATOR_HOST) { console.error('Refus : ce test ne s’exécute que sur l’émulateur Firestore.'); process.exit(2) }
const PROJECT = 'demo-lynaqe'
const db = getFirestore(initializeApp({ projectId: PROJECT }, 'seed'))
let pass = 0
const ok = (c, label) => { assert.ok(c, label); pass++; console.log('  ✔ ' + label) }

// Jeu de données : types variés (horodatages, tableaux, objets imbriqués, accents, sous-collection)
const when = Timestamp.fromDate(new Date('2026-11-23T10:15:30.123Z'))
const seed = async () => {
  await db.doc('asca-users/u1').set({ nom: 'SIM Élève Ñandú', role: 'eleve', actif: true, cycle: 'lycee', createdAt: when })
  await db.doc('asca-evaluations/2026-11-23_c1').set({ date: '2026-11-23', scores: { c1: 12.5, c2: 14, c3: 0, c4: 20, c5: null }, status: 'validee', validatedAt: when, simulation: true })
  await db.doc('asca-initiatives/i1').set({ title: 'Potager « bio »', members: ['Awa', 'Moussa'], history: [{ status: 'proposee', at: 1, by: 'u1' }], published: false, createdAt: when })
  await db.doc('asca-messages/m1').set({ subject: 'Consigne', body: 'Ranger les tables.', createdAt: when })
  await db.doc('asca-messages/m1/replies/r1').set({ authorUid: 'u2', body: 'Bien reçu.', createdAt: when })
  await db.doc('asca-media/md1').set({ cycle: 'lycee', url: 'https://x/p.jpg', geo: new GeoPoint(14.1, -15.5), published: false })
  await db.doc('asca-archives/2025-2026').set({ year: '2025-2026', summary: { validatedDays: 22 }, closedAt: when })
  await db.doc('config/asca').set({ current: { classe: 'SIM 2nde A', semaine: 'Semaine 1' } })
}
const dump = async () => {
  const out = {}
  for (const col of COLLECTIONS.concat(['config'])) {
    const s = await db.collection(col).get()
    for (const d of s.docs) { out[`${col}/${d.id}`] = JSON.stringify(d.data()); if (col === 'asca-messages') for (const r of (await d.ref.collection('replies').get()).docs) out[`${col}/${d.id}/replies/${r.id}`] = JSON.stringify(r.data()) }
  }
  return out
}
const wipe = async () => { for (const col of COLLECTIONS.concat(['config'])) { const s = await db.collection(col).get(); for (const d of s.docs) { await db.recursiveDelete(d.ref) } } }

await wipe(); await seed()
const before = await dump()
const dir = mkdtempSync(path.join(tmpdir(), 'asca-backup-'))

console.log('[Sauvegarde]')
const r = await backup({ out: dir, project: PROJECT })
ok(r.verified.ok, 'la sauvegarde se vérifie (empreintes SHA-256)')
ok(r.manifest.collections['asca-users'] === 1 && r.manifest.collections['asca-messages'] === 1 && r.manifest.collections['asca-archives'] === 1, 'les collections ASCA sont comptées')
ok(Object.keys(r.manifest.files).includes('asca-evaluations.json') && Object.keys(r.manifest.files).includes('config-asca.json'), 'évaluations et donnée existante config/asca incluses')
ok(JSON.parse(readFileSync(path.join(dir, 'asca-messages.json'), 'utf8'))[0]._sub.replies.length === 1, 'la sous-collection « replies » est incluse')
ok(JSON.parse(readFileSync(path.join(dir, 'asca-users.json'), 'utf8'))[0]._data.createdAt.__type === 'timestamp', 'les horodatages sont conservés avec leur type')
ok(r.manifest.notes.some((n) => n.includes('émulateur')), 'sur émulateur, l’absence des règles déployées est signalée honnêtement')
ok(Object.keys(r.manifest.files).includes('repo-firestore.rules'), 'les règles du dépôt sont jointes à la sauvegarde')

console.log('[Intégrité]')
writeFileSync(path.join(dir, 'asca-users.json'), readFileSync(path.join(dir, 'asca-users.json'), 'utf8').replace('SIM', 'XXX'))
const bad = verify(dir)
ok(!bad.ok && bad.problems.some((p) => p.includes('asca-users.json')), 'une sauvegarde modifiée est détectée')
writeFileSync(path.join(dir, 'asca-users.json'), readFileSync(path.join(dir, 'asca-users.json'), 'utf8').replace('XXX', 'SIM'))
ok(verify(dir).ok, 'la sauvegarde rétablie est de nouveau intègre')

console.log('[Restauration]')
await wipe()
ok(Object.keys(await dump()).length === 0, 'base vidée avant restauration')
const done = await restore({ dir, project: PROJECT })
ok(done['asca-messages'] === 2 && done['asca-users'] === 1, 'restauration : documents et sous-collections réécrits (' + JSON.stringify(done) + ')')
const after = await dump()
ok(JSON.stringify(Object.keys(after).sort()) === JSON.stringify(Object.keys(before).sort()), 'mêmes documents qu’avant la sauvegarde (' + Object.keys(after).length + ')')
ok(Object.keys(before).every((k) => before[k] === after[k]), 'contenu strictement identique (types, accents, horodatages, tableaux, objets imbriqués)')

console.log('[Garde-fous de restauration]')
const prodEnv = process.env.FIRESTORE_EMULATOR_HOST; delete process.env.FIRESTORE_EMULATOR_HOST
await assert.rejects(() => restore({ dir, project: 'lynaqe-kaffrine' }), /sans --production/); pass++; console.log('  ✔ hors émulateur : refus sans --production')
await assert.rejects(() => restore({ dir, project: 'lynaqe-kaffrine', production: true, confirm: 'autre-projet' }), /--confirm/); pass++; console.log('  ✔ hors émulateur : refus si --confirm ne répète pas le projet')
writeFileSync(path.join(dir, 'asca-users.json'), readFileSync(path.join(dir, 'asca-users.json'), 'utf8').replace('SIM', 'ZZZ')); await assert.rejects(() => restore({ dir, project: PROJECT, production: true, confirm: PROJECT }), /altérée/); pass++; console.log('  ✔ une sauvegarde altérée n’est jamais restaurée')
process.env.FIRESTORE_EMULATOR_HOST = prodEnv

rmSync(dir, { recursive: true, force: true })
console.log(`\nRésultat : ${pass} vérifications réussies`)
process.exit(0)
