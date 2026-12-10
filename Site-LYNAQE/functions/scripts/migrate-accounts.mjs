#!/usr/bin/env node
/* Migration des comptes EXISTANTS vers l'identifiant (8 caractères) + PIN (4 chiffres).
 *
 *   node scripts/migrate-accounts.mjs                    # essai à blanc : classe les comptes, n'écrit RIEN
 *   node scripts/migrate-accounts.mjs --apply            # applique (idempotent : un compte déjà migré est ignoré)
 *   node scripts/migrate-accounts.mjs --apply --only <uid> [--identifiant ASCA0001]   # UN SEUL compte (identifiant imposé facultatif)
 *   node scripts/migrate-accounts.mjs --rollback <rapport.json>   # annule une migration (comptes créés par ce rapport)
 *
 * Principes : le compte Firebase (uid) est CONSERVÉ → toutes les données, relations et règles de sécurité restent liées.
 * Rien n'est supprimé ni écrasé (ni comptes Auth, ni profils users/students/asca-users). Un compte n'est déclaré « migré » que
 * si sa connexion a été VÉRIFIÉE de bout en bout (identifiant → PIN → jeton). Les comptes non migrables sont listés avec la raison.
 * Sorties (dossier --out, par défaut ../backups/migration-<date>, hors dépôt) :
 *   rapport.json (sans secret) · secrets.json (PIN temporaires des comptes privilégiés) · eleves-identifiants.csv (à remettre aux élèves). */
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'
import { boot, arg } from './_env.mjs'
const require = createRequire(import.meta.url)
const { classify } = require('../src/migration')
const C = require('../src/config')
const { db, auth, core } = boot()

if (arg('--rollback', null)) {
  const rep = JSON.parse(readFileSync(String(arg('--rollback')), 'utf8')); let n = 0
  for (const m of rep.migres) {
    const acc = (await db.collection('comptes').doc(m.uid).get()).data()
    if (!acc || acc.createdBy !== 'migration') { console.log('• ignoré (non créé par la migration) :', m.uid); continue }
    const cred = (await db.collection('credentials').doc(m.uid).get()).data()
    if (cred && cred.identifiant) await db.collection('identifiants').doc(cred.identifiant).delete()
    await db.collection('credentials').doc(m.uid).delete(); await db.collection('comptes').doc(m.uid).delete(); n++
  }
  console.log('✔ Migration annulée pour', n, 'compte(s). Les comptes Firebase et leurs données n’ont jamais été touchés.'); process.exit(0)
}

const apply = arg('--apply', false) === true
const out = String(arg('--out', path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../backups/migration-' + new Date().toISOString().replace(/[:.]/g, '-'))))
const authUsers = []; let tok; do { const r = await auth.listUsers(1000, tok); authUsers.push(...r.users); tok = r.pageToken } while (tok)
const docs = async (c) => { const m = new Map(); (await db.collection(c).get()).forEach((d) => m.set(d.id, d.data())); return m }
const [users, students, ascaUsers, comptes] = [await docs('users'), await docs('students'), await docs('asca-users'), await docs('comptes')]

const rep = { projet: process.env.GCLOUD_PROJECT || null, date: new Date().toISOString(), mode: apply ? 'application' : 'essai à blanc', migres: [], dejaMigres: [], nonMigres: [], echecs: [] }
const secrets = [], eleves = []
const only = arg('--only', null), fixedId = arg('--identifiant', null)
if (fixedId && typeof only !== 'string') { console.error('--identifiant exige --only <uid> (un identifiant imposé ne concerne qu’un seul compte).'); process.exit(2) }
for (const u of authUsers) {
  if (typeof only === 'string' && u.uid !== only) continue
  if (comptes.has(u.uid)) { rep.dejaMigres.push({ uid: u.uid }); continue }
  const c = classify({ users: users.get(u.uid) || null, student: students.get(u.uid) || null, asca: ascaUsers.get(u.uid) || null, disabled: u.disabled })
  if (c.skip) { rep.nonMigres.push({ uid: u.uid, raison: c.skip, retire: !!c.retired }); continue }
  if (!apply) { rep.migres.push({ uid: u.uid, type: c.type, pin: c.pin, verifie: false }); continue }
  try {
    const pin = c.pin === 'random' ? core.generatePin() : C.DEFAULT_PIN
    const r = await core.attachAccount({ uid: u.uid, type: c.type, profil: c.profil, pin, mustChange: c.mustChange, actif: c.actif, identifiant: typeof fixedId === 'string' ? fixedId.toUpperCase() : null })
    const verifie = await core.verifyAccount(u.uid, pin)
    if (!verifie) { rep.echecs.push({ uid: u.uid, type: c.type, raison: 'Vérification de connexion échouée : compte NON considéré comme migré' }); continue }
    rep.migres.push({ uid: u.uid, type: c.type, verifie: true, pinTemporaire: c.pin === 'random' })
    if (c.pin === 'random') secrets.push({ uid: u.uid, type: c.type, identifiant: r.identifiant, pinTemporaire: pin })
    if (c.type === 'ELEVE') eleves.push({ prenom: c.profil.prenom, nom: c.profil.nom, classe: c.profil.classe || '', matricule: c.profil.matricule || '', identifiant: r.identifiant })
  } catch (e) { rep.echecs.push({ uid: u.uid, type: c.type, raison: e.message }) }
}
const count = (a) => a.reduce((m, x) => (m[x.type] = (m[x.type] || 0) + 1, m), {})
console.log('\n' + rep.mode.toUpperCase())
console.log('Comptes Firebase examinés :', authUsers.length)
console.log('  à migrer / migrés :', rep.migres.length, JSON.stringify(count(rep.migres)))
console.log('  déjà migrés       :', rep.dejaMigres.length)
console.log('  NON migrés        :', rep.nonMigres.length)
rep.nonMigres.forEach((x) => console.log('     -', x.uid, ':', x.raison))
console.log('  échecs            :', rep.echecs.length)
rep.echecs.forEach((x) => console.log('     -', x.uid, ':', x.raison))
if (apply) {
  mkdirSync(out, { recursive: true })
  writeFileSync(path.join(out, 'rapport.json'), JSON.stringify(rep, null, 2))
  writeFileSync(path.join(out, 'secrets.json'), JSON.stringify(secrets, null, 2))
  const q = (v) => '"' + String(v).replace(/"/g, '""') + '"'
  writeFileSync(path.join(out, 'eleves-identifiants.csv'), '\ufeffprenom;nom;classe;matricule;identifiant\n' + eleves.map((e) => [e.prenom, e.nom, e.classe, e.matricule, e.identifiant].map(q).join(';')).join('\n'))
  console.log('\nFichiers écrits dans', out, '\n  ⚠️ secrets.json et eleves-identifiants.csv contiennent des accès : à remettre puis supprimer, jamais dans le dépôt.')
} else console.log('\nEssai à blanc : rien n’a été écrit. Relancez avec --apply pour migrer.')
