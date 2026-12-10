'use strict'
/* Constantes de l'authentification centralisée LYNAQE. */

const REGION = 'europe-west1'

// Rôles du nouveau système (les six exigés) + trois rôles « responsables » hérités du site (galerie, leçon, GTD),
// conservés pour ne casser aucune fonctionnalité métier existante.
const ROLES = {
  SUPER_ADMIN:         { espace: 'ADMINISTRATION', label: 'Super Administrateur général' },
  SUPER_ADMIN_ASCA:    { espace: 'ASCA',           label: 'Super Administrateur ASCA' },
  ELEVE:               { espace: 'ELEVES',         label: 'Élève' },
  PROFESSEUR:          { espace: 'PROFESSEURS',    label: 'Professeur' },
  RESPONSABLE_CLASSE:  { espace: 'ASCA',           label: 'Responsable de classe' },
  SURVEILLANT:         { espace: 'ASCA',           label: 'Surveillant' },
  RESPONSABLE_GALERIE: { espace: 'ADMINISTRATION', label: 'Responsable Galerie', legacy: true },
  RESPONSABLE_LECON:   { espace: 'ADMINISTRATION', label: 'Responsable Leçon de vie', legacy: true },
  RESPONSABLE_GTD:     { espace: 'ADMINISTRATION', label: 'Responsable de groupe GTD', legacy: true }
}

// Correspondance avec les documents existants lus par les règles de sécurité (users/{uid}.role, asca-users/{uid}.role)
const LEGACY_ROLE = {
  SUPER_ADMIN: { col: 'users', role: 'superadmin' },
  ELEVE: { col: 'users', role: 'eleve' },
  PROFESSEUR: { col: 'users', role: 'prof' },
  RESPONSABLE_GALERIE: { col: 'users', role: 'galerie' },
  RESPONSABLE_LECON: { col: 'users', role: 'lecon' },
  RESPONSABLE_GTD: { col: 'users', role: 'gtd' },
  SUPER_ADMIN_ASCA: { col: 'asca-users', role: 'admin_asca' },
  RESPONSABLE_CLASSE: { col: 'asca-users', role: 'admin_classe' },
  SURVEILLANT: { col: 'asca-users', role: 'surveillant' }
}

// Qui peut créer / gérer quels comptes (vérifié côté serveur à chaque appel)
const CREATE_MATRIX = {
  SUPER_ADMIN: ['ELEVE', 'PROFESSEUR', 'SUPER_ADMIN_ASCA', 'RESPONSABLE_GALERIE', 'RESPONSABLE_LECON', 'RESPONSABLE_GTD'],
  SUPER_ADMIN_ASCA: ['RESPONSABLE_CLASSE', 'SURVEILLANT']
}
const MANAGE_MATRIX = {
  SUPER_ADMIN: ['ELEVE', 'PROFESSEUR', 'SUPER_ADMIN_ASCA', 'RESPONSABLE_GALERIE', 'RESPONSABLE_LECON', 'RESPONSABLE_GTD', 'RESPONSABLE_CLASSE', 'SURVEILLANT'],
  SUPER_ADMIN_ASCA: ['RESPONSABLE_CLASSE', 'SURVEILLANT']
}

// PIN INITIAL (temporaire) de tous les comptes créés par l'administration : ne fonctionne que pour la première connexion,
// qui impose de choisir un PIN personnel. Il ne peut jamais être choisi comme PIN personnel.
const DEFAULT_PIN = '0000'
const DEFAULT_SUPER_ADMIN_ID = '00000000'

// Réauthentification (PIN redemandé) pour les opérations critiques des comptes privilégiés
const REAUTH_MINUTES = 15
const PRIVILEGED = ['SUPER_ADMIN', 'SUPER_ADMIN_ASCA']
// Opérations qui exigent une réauthentification récente quand l'acteur est privilégié
const REAUTH_OPS = ['adminCreateAccount', 'adminSetActive', 'adminResetPin', 'adminRegenerateId', 'adminUpdateProfile', 'adminUnlock']

const COL = {
  IDS: 'identifiants', CRED: 'credentials', ACC: 'comptes', ATT: 'auth-attempts', JOURNAL: 'auth-journal'
}

module.exports = { REGION, ROLES, LEGACY_ROLE, CREATE_MATRIX, MANAGE_MATRIX, DEFAULT_PIN, DEFAULT_SUPER_ADMIN_ID, REAUTH_MINUTES, PRIVILEGED, REAUTH_OPS, COL }
