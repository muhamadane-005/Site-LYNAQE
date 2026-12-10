'use strict'
const { CREATE_MATRIX, MANAGE_MATRIX, ROLES } = require('./config')

const isKnownRole = (r) => Object.prototype.hasOwnProperty.call(ROLES, r)
/** L'acteur peut-il créer un compte de ce type ? */
const canCreate = (actorRole, targetRole) => (CREATE_MATRIX[actorRole] || []).indexOf(targetRole) >= 0
/** L'acteur peut-il gérer (activer, désactiver, réinitialiser) ce compte ? Jamais le sien pour désactiver (vérifié à part). */
const canManage = (actorRole, targetRole) => (MANAGE_MATRIX[actorRole] || []).indexOf(targetRole) >= 0

/** Espace dans lequel un rôle est redirigé après connexion. */
const espaceOf = (role) => (ROLES[role] ? ROLES[role].espace : null)

module.exports = { isKnownRole, canCreate, canManage, espaceOf }
