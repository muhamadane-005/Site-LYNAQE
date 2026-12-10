#!/usr/bin/env node
/* Récupération administrative du compte Super Administrateur EXISTANT (identifiants perdus ou compte compromis).
 *
 *   node scripts/recover-super-admin.mjs [--uid <uid>] --confirm
 *
 * Ne remet JAMAIS de valeurs par défaut : génère un NOUVEL identifiant et un PIN temporaire ALÉATOIRES, affichés une seule fois dans ce
 * terminal (rien n'est écrit sur le disque). Toutes les sessions en cours sont révoquées et les blocages levés ; le changement
 * d'identifiant et de PIN est exigé à la connexion suivante. L'opération est journalisée (niveau « alerte »).
 * Réservé à l'opérateur : exige la clé de compte de service et le poivre. Sans --confirm, le script décrit ce qu'il ferait et s'arrête. */
import { boot, arg } from './_env.mjs'
const { db, core } = boot()
let uid = arg('--uid', null)
if (!uid || uid === true) {
  const a = await db.collection('comptes').where('role', '==', 'SUPER_ADMIN').get()
  const u = await db.collection('users').where('role', '==', 'superadmin').get()
  const ids = [...new Set([...a.docs.map((d) => d.id), ...u.docs.map((d) => d.id)])]
  if (ids.length !== 1) { console.error(ids.length ? 'Plusieurs Super Administrateurs : précisez --uid <uid> parmi ' + ids.join(', ') : 'Aucun Super Administrateur trouvé : lancez init-super-admin.mjs.'); process.exit(1) }
  uid = ids[0]
}
const has = (await db.collection('comptes').doc(uid).get()).exists
if (!has) { console.error('Ce compte n’a pas encore d’identifiants : lancez d’abord migrate-accounts.mjs --apply (il sera repris avec un PIN temporaire).'); process.exit(1) }
if (!process.argv.includes('--confirm')) {
  console.log('Compte visé :', uid)
  console.log('Cette opération va : générer un nouvel identifiant et un PIN temporaires, révoquer TOUTES les sessions de ce compte, lever ses blocages et exiger un changement à la connexion.')
  console.log('Relancez avec --confirm pour l’exécuter.'); process.exit(0)
}
const r = await core.emergencyReset(uid)
console.log('✔ Nouveaux accès du Super Administrateur (à noter MAINTENANT, jamais réaffichés) :')
console.log('   Identifiant :', r.identifiant)
console.log('   PIN temporaire :', r.pin)
console.log('   Le changement de l’identifiant et du PIN sera exigé à la connexion.')
