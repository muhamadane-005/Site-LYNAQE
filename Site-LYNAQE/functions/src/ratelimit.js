'use strict'
/* Limitation des tentatives PROGRESSIVE — logique pure (l'état est stocké dans Firestore par core.js).

   État d'un compteur : { count, windowStart, level, lockedUntil, lastAt, ... } (millisecondes).
   • Une « série » d'échecs = `max` échecs dans la fenêtre `windowMs`. Au seuil : blocage, puis nouvelle série.
   • Le blocage s'allonge à chaque série (paliers `lockMinutes`) : 5 min, puis 15, 30, 60… plafonné au dernier palier
     (jamais définitif : un attaquant ne peut pas bloquer un compte à vie).
   • Le niveau retombe à zéro après `decayMs` sans aucun échec (ou après une connexion réussie). */

const MIN = 60000

/** Politiques de blocage. Les comptes privilégiés ont des seuils plus stricts. */
const POLICY = {
  // même identifiant depuis la MÊME adresse : c'est la protection principale contre le devinage de PIN
  pair:       { max: 5, windowMs: 15 * MIN, lockMinutes: [5, 15, 30, 60, 120, 240, 480], decayMs: 24 * 60 * MIN },
  pairPriv:   { max: 3, windowMs: 30 * MIN, lockMinutes: [15, 30, 60, 120, 240, 480],     decayMs: 24 * 60 * MIN },
  // même identifiant depuis PLUSIEURS adresses (attaque distribuée) : blocage doux du compte, plafonné à 2 h
  account:    { max: 12, windowMs: 30 * MIN, lockMinutes: [15, 30, 60, 120],               decayMs: 24 * 60 * MIN, minDistinct: 3 },
  accountPriv:{ max: 6,  windowMs: 30 * MIN, lockMinutes: [30, 60, 120, 240],              decayMs: 24 * 60 * MIN, minDistinct: 2 },
  // même adresse, identifiants variés (bourrage d'identifiants) : seuil élevé pour ne pas bloquer un réseau scolaire entier
  ip:         { max: 80, windowMs: 10 * MIN, lockMinutes: [5, 15, 30, 60],                 decayMs: 6 * 60 * MIN, minDistinct: 8 }
}

/** Le compteur est-il verrouillé à l'instant now ? Retourne les millisecondes restantes (0 = libre). */
function lockRemaining(state, now) {
  return state && state.lockedUntil && state.lockedUntil > now ? state.lockedUntil - now : 0
}

/**
 * État après un échec. `extra` = identifiant distinct (haché) à mémoriser (adresses pour un compte, identifiants pour une adresse),
 * pour détecter les attaques distribuées. Le blocage ne se déclenche que si `minDistinct` valeurs distinctes ont été vues
 * (si la politique l'exige) : un seul élève qui se trompe souvent n'est jamais bloqué par la protection « distribuée ».
 */
function afterFailure(state, now, policy, extra) {
  const base = state || {}
  const fresh = !(base.windowStart != null && now - base.windowStart < policy.windowMs)
  let level = base.level || 0
  if (base.lastAt && now - base.lastAt > policy.decayMs) level = 0
  const s = {
    count: fresh ? 0 : (base.count || 0), windowStart: fresh ? now : base.windowStart, level,
    lockedUntil: base.lockedUntil || 0, lastAt: now, distinct: fresh ? [] : (base.distinct || []).slice(0, 30)
  }
  s.count += 1
  if (extra && s.distinct.indexOf(extra) < 0) s.distinct.push(extra)
  if (s.count >= policy.max && (!policy.minDistinct || s.distinct.length >= policy.minDistinct)) {
    s.lockedUntil = now + policy.lockMinutes[Math.min(s.level, policy.lockMinutes.length - 1)] * MIN
    s.level += 1            // la prochaine série bloquera plus longtemps
    s.count = 0; s.windowStart = now; s.distinct = []
    s.justLocked = true
  }
  return s
}

/** Après une connexion réussie : on repart de zéro (palier compris) pour ce compteur. */
const afterSuccess = () => null

/** Libellé de durée pour le message (arrondi à la minute supérieure). */
const minutes = (ms) => Math.max(1, Math.ceil(ms / MIN))

module.exports = { POLICY, lockRemaining, afterFailure, afterSuccess, minutes }
