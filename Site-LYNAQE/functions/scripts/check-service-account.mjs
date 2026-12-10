#!/usr/bin/env node
/* Contrôle d'une clé de compte de service AVANT de la confier à l'hébergeur de l'API (lecture seule : n'écrit rien).
 *   node functions/scripts/check-service-account.mjs <chemin-de-la-clé.json>
 * Attendu pour le compte DÉDIÉ « lynaqe-api » (rôles : Utilisateur Cloud Datastore + Administrateur Firebase Authentication) :
 *   ✔ lire Firestore, lister les comptes Firebase Auth   ✘ lister les comptes de service, lire le IAM, lister Storage, lire les règles (doivent être REFUSÉS).
 * Si les deux ✘ sont des ✔, la clé a des droits excessifs (ex. clé « firebase-adminsdk » par défaut) : ne la confiez pas à un tiers. */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const admin = require('firebase-admin')
const file = process.argv[2]
if (!file) { console.error('Usage : node check-service-account.mjs <clé.json>'); process.exit(2) }
const sa = JSON.parse(readFileSync(file, 'utf8'))
if (sa.type !== 'service_account' || !sa.private_key) { console.error('Ce fichier n’est pas une clé de compte de service.'); process.exit(2) }
console.log('Compte :', sa.client_email, '| projet :', sa.project_id)
const cred = admin.credential.cert(sa)
admin.initializeApp({ credential: cred, projectId: sa.project_id })
const step = async (label, fn) => { try { const r = await fn(); console.log('  ✔', label, r === undefined ? '' : '— ' + r); return true } catch (e) { console.log('  ✘', label, '—', String(e.code || e.message).slice(0, 80)); return false } }
const okFs = await step('lire Firestore', async () => { await admin.firestore().collection('comptes').limit(1).get() })
const okAuth = await step('lister les comptes Firebase Auth', async () => { const r = await admin.auth().listUsers(1); return r.users.length + ' lu(s)' })
const token = (await cred.getAccessToken()).access_token
const call = async (url, opt) => { const r = await fetch(url, Object.assign({ headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' } }, opt)); return r.status }
const sIam = await call(`https://iam.googleapis.com/v1/projects/${sa.project_id}/serviceAccounts`)
const sPol = await call(`https://cloudresourcemanager.googleapis.com/v1/projects/${sa.project_id}:getIamPolicy`, { method: 'POST', body: '{}' })
console.log(sIam === 403 || sIam === 401 ? '  ✔' : '  ✘', 'lister les comptes de service : ' + (sIam === 200 ? 'AUTORISÉ (trop de droits)' : 'refusé (' + sIam + ')'))
console.log(sPol === 403 || sPol === 401 ? '  ✔' : '  ✘', 'lire la politique IAM du projet : ' + (sPol === 200 ? 'AUTORISÉ (trop de droits)' : 'refusé (' + sPol + ')'))
const sSto = await call('https://storage.googleapis.com/storage/v1/b?project=' + sa.project_id)
const sRul = await call(`https://firebaserules.googleapis.com/v1/projects/${sa.project_id}/rulesets?pageSize=1`)
console.log(sSto === 200 ? '  ✘' : '  ✔', 'lister les buckets Cloud Storage : ' + (sSto === 200 ? 'AUTORISÉ (droit superflu)' : 'refusé (' + sSto + ')'))
console.log(sRul === 200 ? '  ✘' : '  ✔', 'lire les règles de sécurité du projet : ' + (sRul === 200 ? 'AUTORISÉ (droit superflu)' : 'refusé (' + sRul + ')'))
const minimal = okFs && okAuth && sIam !== 200 && sPol !== 200 && sSto !== 200 && sRul !== 200
console.log(minimal ? '\nRésultat : droits adaptés à l’API (lecture/écriture des données et des comptes, rien d’administratif).' : '\nRésultat : ⚠️ clé INADAPTÉE pour un hébergeur tiers (droits manquants ou excessifs).')
process.exit(minimal ? 0 : 1)
