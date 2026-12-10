'use strict'
/* Adresse IP « de référence » d'une requête — jamais fournie librement par le navigateur.

   Un navigateur peut envoyer n'importe quel en-tête (X-Forwarded-For, X-Real-IP, CF-Connecting-IP, Forwarded, True-Client-IP…), et
   des bibliothèques comme Express DÉRIVENT `req.ip` de ces en-têtes quand elles sont « de confiance » : `req.ip` n'est donc JAMAIS utilisé.
   RÈGLES (chaque mode est explicite) :
     • « proxy » — PRODUCTION derrière l'infrastructure Google : on lit UNIQUEMENT X-Forwarded-For, en partant de la DROITE. Chaque proxy de
       confiance AJOUTE l'adresse qu'il a vue à la fin de la liste ; les entrées de gauche, forgeables, ne sont jamais utilisées.
       `trustedHops` = nombre de proxies de confiance à sauter depuis la droite. Si l'en-tête est absent ou inutilisable, on ne se rabat PAS sur
       l'adresse de la connexion (c'est celle du proxy, commune à tous les utilisateurs : bloquer dessus bloquerait tout le monde) : « inconnue »,
       et la limitation par adresse est alors simplement inactive (la limitation par identifiant reste entière).
     • « socket » — déploiement SANS proxy : seule l'adresse de la connexion TCP compte ; tous les en-têtes de transfert sont ignorés.
     • « emulator » — ÉMULATEUR UNIQUEMENT (jamais en production : exige FUNCTIONS_EMULATOR et un projet « demo-… ») : l'émulateur n'expose pas
       l'adresse de la connexion ; un en-tête de test `X-Emulator-Client-Ip` la simule. Les autres en-têtes de transfert restent ignorés.
   Toute valeur qui n'est pas une adresse IPv4/IPv6 valide est rejetée (→ « inconnue »). */
const net = require('node:net')

/** Normalise : retire le port et le préfixe IPv4-mappé (::ffff:1.2.3.4). Retourne '' si invalide. */
function clean(raw) {
  let v = String(raw == null ? '' : raw).trim()
  if (!v) return ''
  const m4 = v.match(/^(\d{1,3}(?:\.\d{1,3}){3}):\d{1,5}$/); if (m4) v = m4[1]
  const m6 = v.match(/^\[([0-9a-fA-F:.]+)\](?::\d{1,5})?$/); if (m6) v = m6[1]
  v = v.replace(/^::ffff:/i, '')
  return net.isIP(v) ? v.toLowerCase() : ''
}

const FORWARD_HEADERS = ['x-forwarded-for', 'x-real-ip', 'forwarded', 'true-client-ip', 'cf-connecting-ip', 'x-client-ip', 'x-originating-ip', 'x-emulator-client-ip']

/**
 * @param {object} o { headers, socketIp, mode: 'proxy'|'socket'|'emulator', trustedHops }
 * @returns {{ ip: string, source: 'xff'|'socket'|'emulateur'|'inconnue', spoofSuspected: boolean }}
 *   spoofSuspected = des en-têtes d'adresse sont présents alors qu'ils sont ignorés dans ce mode (journalisé comme anomalie).
 */
function clientIp({ headers = {}, socketIp = '', mode = 'proxy', trustedHops = 0 } = {}) {
  const h = {}; for (const k of Object.keys(headers || {})) h[k.toLowerCase()] = headers[k]
  const present = (names) => names.some((k) => h[k])
  if (mode === 'proxy') {
    const xff = String(h['x-forwarded-for'] || '').split(',').map((x) => x.trim()).filter(Boolean)
    const idx = xff.length - 1 - Math.max(0, trustedHops | 0)
    const ip = idx >= 0 ? clean(xff[idx]) : ''
    return ip ? { ip, source: 'xff', spoofSuspected: false } : { ip: 'inconnue', source: 'inconnue', spoofSuspected: false }
  }
  if (mode === 'emulator') {
    const ip = clean(h['x-emulator-client-ip']) || clean(socketIp)
    return { ip: ip || 'inconnue', source: ip ? 'emulateur' : 'inconnue', spoofSuspected: present(FORWARD_HEADERS.filter((k) => k !== 'x-emulator-client-ip')) }
  }
  const s = clean(socketIp)                                                  // « socket »
  return { ip: s || 'inconnue', source: s ? 'socket' : 'inconnue', spoofSuspected: present(FORWARD_HEADERS) }
}

module.exports = { clientIp, clean }
