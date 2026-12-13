#!/usr/bin/env node
/**
 * Diagnostic des refus « Missing or insufficient permissions » — LECTURE SEULE (n'écrit rien nulle part).
 *
 *   node diagnose-permissions.mjs --email <adresse e-mail du compte qui reçoit le refus> [--project lynaqe-kaffrine]
 *
 * Vérifie en production, dans l'ordre :
 *   1. le compte existe dans Firebase Authentication (uid, compte désactivé ?) ;
 *   2. son profil users/{uid} : existe-t-il, rôle EXACT (superadmin / administration…), champ `actif` (booléen true ou absent) ;
 *   3. les règles Firestore et Storage actuellement PUBLIÉES, comparées à firestore.rules / storage.rules du dépôt.
 * Le verdict dit laquelle de ces trois causes explique le refus et quelle commande exécuter.
 *
 * Identifiants : variable GOOGLE_APPLICATION_CREDENTIALS = chemin de la clé de compte de service du projet (jamais dans le dépôt) ;
 * ou émulateurs (FIRESTORE_EMULATOR_HOST + FIREBASE_AUTH_EMULATOR_HOST) pour les essais (la comparaison des règles est alors ignorée).
 */
import { readFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { initializeApp, applicationDefault } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { getFirestore } from 'firebase-admin/firestore'
import { getSecurityRules } from 'firebase-admin/security-rules'

const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > -1 ? process.argv[i + 1] : d }
const email = (arg('email', '') || '').trim().toLowerCase(), project = arg('project', 'lynaqe-kaffrine')
if (!email) { console.error('Usage : node diagnose-permissions.mjs --email <adresse e-mail> [--project <id>]'); process.exit(2) }
const emulator = !!(process.env.FIRESTORE_EMULATOR_HOST && process.env.FIREBASE_AUTH_EMULATOR_HOST)
if (!emulator && !process.env.GOOGLE_APPLICATION_CREDENTIALS) { console.error('Définissez GOOGLE_APPLICATION_CREDENTIALS (clé de compte de service) ou utilisez les émulateurs.'); process.exit(2) }

initializeApp(emulator ? { projectId: project } : { credential: applicationDefault(), projectId: project })
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const norm = (s) => String(s).replace(/\r\n/g, '\n').split('\n').map((l) => l.trimEnd()).join('\n').trim()
const problems = []
const line = (ok, text) => console.log((ok ? '  ✔ ' : '  ✖ ') + text)

console.log(`\nProjet : ${project}${emulator ? ' (ÉMULATEURS)' : ''}\nCompte : ${email}\n`)

/* 1. Authentication */
console.log('1. Firebase Authentication')
let user = null
try { user = await getAuth().getUserByEmail(email) } catch (e) { /* introuvable */ }
if (!user) { line(false, 'aucun compte Authentication pour cette adresse : la connexion ne peut pas aboutir avec elle'); problems.push('compte absent d’Authentication') }
else {
  line(true, `compte trouvé — uid ${user.uid}`)
  line(!user.disabled, user.disabled ? 'le compte est DÉSACTIVÉ dans Authentication' : 'compte actif dans Authentication')
  if (user.disabled) problems.push('compte désactivé dans Authentication')

  /* 2. Profil users/{uid} */
  console.log('\n2. Profil Firestore users/' + user.uid)
  const snap = await getFirestore().collection('users').doc(user.uid).get()
  if (!snap.exists) {
    line(false, 'AUCUN profil users/{uid} : sans ce document les règles refusent toute écriture (cause la plus fréquente)')
    problems.push('profil users/' + user.uid + ' absent')
  } else {
    const d = snap.data(), role = d.role, actif = d.actif
    const ROLES = ['superadmin', 'administration', 'prof', 'eleve', 'asca', 'galerie', 'lecon', 'gtd']
    line(ROLES.includes(role), `role = ${JSON.stringify(role)} (type ${typeof role})${ROLES.includes(role) ? '' : ' — valeur INCONNUE : attendu exactement superadmin, administration, prof, eleve ou asca (minuscules)'}`)
    if (!ROLES.includes(role)) problems.push('rôle invalide ' + JSON.stringify(role))
    const actifOk = actif === undefined || actif === true
    line(actifOk, `actif = ${JSON.stringify(actif)} (type ${actif === undefined ? 'absent' : typeof actif})${actifOk ? '' : ' — les règles n’acceptent que le booléen true (ou l’absence du champ)'}`)
    if (!actifOk) problems.push('champ actif invalide ' + JSON.stringify(actif))
    const manager = role === 'superadmin' || role === 'administration'
    line(manager, manager ? `le rôle ${role} peut modifier les paramètres du site et la boîte à idées` : `le rôle ${role} NE peut PAS modifier les paramètres du site (réservé à superadmin / administration)`)
    if (!manager) problems.push('rôle non autorisé à gérer le site : ' + role)
    line(role === 'superadmin', role === 'superadmin' ? 'le rôle superadmin peut aussi créer et gérer les comptes' : 'seul le rôle superadmin peut créer et gérer les comptes')
  }
}

/* 3. Règles publiées */
console.log('\n3. Règles de sécurité publiées')
if (emulator) console.log('  — ignoré avec les émulateurs')
else {
  for (const [label, file, get] of [['Firestore', 'firestore.rules', () => getSecurityRules().getFirestoreRuleset()], ['Storage', 'storage.rules', () => getSecurityRules().getStorageRuleset()]]) {
    try {
      const rs = await get(), deployed = norm(rs.source[0].content), local = existsSync(path.join(ROOT, file)) ? norm(readFileSync(path.join(ROOT, file), 'utf8')) : null
      console.log(`  ${label} : jeu de règles « ${rs.name.split('/').pop()} » créé le ${rs.createTime}`)
      if (local == null) line(false, `${file} introuvable dans le dépôt`)
      else if (deployed === local) line(true, `identiques à ${file} du dépôt`)
      else {
        line(false, `DIFFÉRENTES de ${file} du dépôt (publiées : ${deployed.length} car., dépôt : ${local.length} car.) — le serveur applique d’autres règles que celles du projet`)
        problems.push(`règles ${label} publiées ≠ dépôt`)
        const markers = label === 'Firestore' ? ['function isManager', 'militaire-chants', "get('actif', true)"] : ['militaire/']
        console.log('     repères absents des règles publiées : ' + (markers.filter((m) => !deployed.includes(m)).join(', ') || 'aucun'))
      }
    } catch (e) { line(false, `lecture des règles ${label} impossible : ${e.message}`); problems.push('règles ' + label + ' illisibles') }
  }
}

console.log('\n' + (problems.length
  ? 'VERDICT — cause(s) trouvée(s) :\n  • ' + problems.join('\n  • ') + '\n\nCorrections :\n  - règles différentes : firebase deploy --only firestore:rules,storage:rules   (depuis le dossier du site)\n  - profil absent / rôle ou actif invalide : corrigez le document users/{uid} dans la console Firestore (role en minuscules, actif = booléen true).\n'
  : 'VERDICT — profil et règles conformes : si le refus persiste, relevez le message affiché par le site (il indique la cause) et la console du navigateur (F12).\n'))
process.exit(problems.length ? 1 : 0)
