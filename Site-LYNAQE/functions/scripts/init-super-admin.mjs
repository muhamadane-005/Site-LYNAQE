#!/usr/bin/env node
/* Initialisation du Super Administrateur général — SANS identifiants publics.
   Génère un identifiant (8 caractères) ET un PIN (4 chiffres) ALÉATOIRES et imprévisibles, affichés UNE SEULE FOIS dans ce terminal
   (rien n'est écrit sur le disque ; seul un hachage du PIN est conservé). Le changement de l'identifiant et du PIN est obligatoire
   à la première connexion : tant qu'il n'est pas fait, le compte n'a aucun droit.

   IDEMPOTENT et sans danger :
     • si un Super Administrateur existe déjà (nouveau système OU ancien compte « superadmin »), il ne fait RIEN ;
     • n'écrase jamais un compte, ne remet jamais les accès à zéro, n'est jamais appelé par un déploiement ;
     • n'existe que côté serveur : aucune fonction ni page du site ne peut l'exécuter ;
     • exige la clé de compte de service (GOOGLE_APPLICATION_CREDENTIALS) et le poivre (PIN_PEPPER) : deux secrets que seul l'opérateur détient.
   Pour un compte existant dont les accès sont perdus : recover-super-admin.mjs. */
import { boot } from './_env.mjs'
const { core } = boot()
const r = await core.initSuperAdmin()
if (r.created) {
  console.log('✔ Super Administrateur créé. À noter MAINTENANT (jamais réaffichés) :')
  console.log('   Identifiant     :', r.identifiant)
  console.log('   PIN temporaire  :', r.pinTemporaire)
  console.log('   Connectez-vous (Espace → Administration) : un écran vous demandera de choisir votre identifiant et votre PIN personnels.')
} else console.log('• Aucune action :', r.raison)
