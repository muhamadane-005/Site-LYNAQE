'use strict'
/* Classement des comptes existants pour la migration vers l'identifiant + PIN (logique pure, testable).
   Entrée : { users: doc users/{uid} | null, student: doc students/{uid} | null, asca: doc asca-users/{uid} | null, disabled: bool }
   Sortie : { type, profil, pin: 'default' | 'random', mustChange, actif } ou { skip: raison } */

const RETIRED = { proviseur: 'Rôle « Proviseur » supprimé de la plateforme', asca: 'Rôle « Responsable ASCA » (ancienne page publique) supprimé de la plateforme' }
const ASCA_SKIP = { directeur_etudes: 'Rôle ASCA hors périmètre du nouveau système', colonel: 'Rôle ASCA hors périmètre du nouveau système', encadrement: 'Rôle ASCA hors périmètre du nouveau système', eleve: 'Profil ASCA « élève » : l’élève se connecte avec son compte élève' }

function split(nom) { const t = String(nom || '').trim(); const i = t.lastIndexOf(' '); return i > 0 ? { prenom: t.slice(0, i), nom: t.slice(i + 1) } : { prenom: '', nom: t } }

function classify({ users, student, asca, disabled }) {
  const actif = !disabled
  const role = users && users.role
  if (role === 'superadmin') return Object.assign({ type: 'SUPER_ADMIN', pin: 'random', mustChange: true, actif }, { profil: Object.assign({ prenom: '', nom: 'Super Administrateur' }, users.nom ? split(users.nom) : {}) })
  if (role === 'prof') return { type: 'PROFESSEUR', pin: 'default', mustChange: true, actif, profil: Object.assign(split(users.nom), { matricule: users.matricule || '', matieres: users.matieres || [], classes: users.classes || [] }) }
  if (role === 'galerie' || role === 'lecon') return { type: role === 'galerie' ? 'RESPONSABLE_GALERIE' : 'RESPONSABLE_LECON', pin: 'random', mustChange: true, actif, profil: split(users.nom || (role === 'galerie' ? 'Responsable Galerie' : 'Responsable Leçon')) }
  if (role === 'gtd') return { type: 'RESPONSABLE_GTD', pin: 'random', mustChange: true, actif, profil: Object.assign(split(users.nom || 'Responsable GTD'), { gtdId: users.gtdId || '' }) }
  if (role === 'eleve' || student) {
    const s = student || {}
    return { type: 'ELEVE', pin: 'default', mustChange: true, actif: actif && s.actif !== false, profil: { prenom: s.prenom || '', nom: s.nom || 'Élève', classe: s.classe || '', niveau: s.niveau, serie: s.serie || '', matricule: s.matricule || '', niveauScolaire: s.niveauScolaire || '', anneeScolaire: s.anneeScolaire || '' } }
  }
  if (RETIRED[role]) return { skip: RETIRED[role], retired: true }
  if (asca) {
    const a = asca.role
    if (a === 'admin_asca') return { type: 'SUPER_ADMIN_ASCA', pin: 'random', mustChange: true, actif: actif && asca.actif !== false, profil: split(asca.nom) }
    if (a === 'surveillant') return { type: 'SURVEILLANT', pin: 'default', mustChange: true, actif: actif && asca.actif !== false, profil: Object.assign(split(asca.nom), { cycle: asca.cycle }) }
    if (a === 'admin_classe') return { type: 'RESPONSABLE_CLASSE', pin: 'default', mustChange: true, actif: actif && asca.actif !== false, profil: Object.assign(split(asca.nom), { classeId: asca.classeId, responsabilite: asca.responsabilite || '' }) }
    return { skip: ASCA_SKIP[a] || 'Rôle ASCA inconnu : « ' + a + ' »' }
  }
  if (role) return { skip: 'Rôle inconnu : « ' + role + ' »' }
  return { skip: 'Aucun profil (ni users, ni students, ni asca-users) : compte non classé' }
}

module.exports = { classify, split, RETIRED }
