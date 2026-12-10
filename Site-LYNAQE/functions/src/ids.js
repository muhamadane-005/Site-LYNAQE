'use strict'
const { randomInt } = require('node:crypto')

// Alphabet de génération : lettres majuscules et chiffres, sans caractères ambigus (O/0, I/1, L).
const GEN_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
const ID_RE = /^[A-Z0-9]{8}$/
const PIN_RE = /^[0-9]{4}$/

/** Identifiant normalisé (majuscules, sans espaces ni tirets saisis par erreur) ; '' si inutilisable. */
function normalizeId(s) {
  const t = String(s == null ? '' : s).trim().toUpperCase().replace(/[\s-]/g, '')
  return ID_RE.test(t) ? t : ''
}
const isValidId = (s) => typeof s === 'string' && ID_RE.test(s)
const isValidPin = (s) => typeof s === 'string' && PIN_RE.test(s)

/** Identifiant aléatoire de 8 caractères (cryptographiquement sûr). */
function generateId() {
  let out = ''
  for (let i = 0; i < 8; i++) out += GEN_ALPHABET[randomInt(GEN_ALPHABET.length)]
  return out
}

/** PIN TROP SIMPLE pour être choisi comme PIN PERSONNEL : 0000 (PIN initial, public), quatre chiffres identiques, suites 0123… / 3210… */
function isWeakPin(p) {
  if (!PIN_RE.test(String(p))) return true
  if (p === '0000' || /^(\d)\1{3}$/.test(p)) return true
  const d = p.split('').map(Number)
  const up = d.every((x, i) => i === 0 || x === d[i - 1] + 1), down = d.every((x, i) => i === 0 || x === d[i - 1] - 1)
  return up || down
}

/** PIN temporaire aléatoire (comptes privilégiés, récupération) : jamais un PIN faible. */
function generatePin() {
  for (;;) {
    const p = String(randomInt(10000)).padStart(4, '0')
    if (!isWeakPin(p)) return p
  }
}

module.exports = { GEN_ALPHABET, ID_RE, PIN_RE, normalizeId, isValidId, isValidPin, isWeakPin, generateId, generatePin }
