'use strict'
/* Table des opérations de l'API d'authentification — UNE SEULE définition, partagée par :
     • les Cloud Functions (functions/index.js, forfait Blaze) ;
     • l'API portable (src/api.js) : hébergeur Node gratuit (serveur Node autonome…), sans Blaze.
   `session: false` = aucune connexion préalable (login, diagnostic). Sinon le jeton est revérifié côté serveur avant tout traitement.
   `run(core, x, data)` : x = { ip, ipMode, uid, session } fournis par l'infrastructure, JAMAIS par le navigateur. */
const ROUTES = {
  // Connexion : identifiant (8 caractères) + PIN (4 chiffres) → jeton de session.
  authLogin: { session: false, run: (c, x, d) => c.login({ identifiant: d.identifiant, pin: d.pin, ip: x.ip }) },
  // Diagnostic d'exploitation : quelle adresse le serveur retient-il ? (un en-tête forgé ne doit avoir aucun effet)
  authWhoami: { session: false, run: (c, x) => ({ ip: x.ip.ip, source: x.ip.source, mode: x.ipMode, enTetesSuspects: x.ip.spoofSuspected }) },
  // L'utilisateur modifie son propre PIN (ou choisit son PIN personnel à la première connexion).
  authChangePin: { session: true, run: (c, x, d) => c.changePin({ uid: x.uid, session: x.session, ip: x.ip, ancien: d.ancien, nouveau: d.nouveau, confirmation: d.confirmation }) },
  // Super Administrateur : nouvel identifiant ET nouveau PIN.
  authChangeCredentials: { session: true, run: (c, x, d) => c.changeCredentials({ uid: x.uid, session: x.session, ip: x.ip, ancien: d.ancien, nouvelIdentifiant: d.nouvelIdentifiant, nouveauPin: d.nouveauPin, confirmation: d.confirmation }) },
  // Réauthentification (PIN redemandé) d'un compte privilégié avant une opération critique.
  authReauth: { session: true, run: (c, x, d) => c.reauth({ uid: x.uid, session: x.session, ip: x.ip, pin: d.pin }) },
  // Administration des comptes (rôle et version de session de l'appelant revérifiés côté serveur à chaque appel).
  adminCreateAccount: { session: true, run: (c, x, d) => c.createAccount({ actorUid: x.uid, session: x.session, ip: x.ip, type: d.type, profil: d.profil }) },
  adminSetActive: { session: true, run: (c, x, d) => c.setActive({ actorUid: x.uid, session: x.session, ip: x.ip, uid: d.uid, actif: d.actif }) },
  adminResetPin: { session: true, run: (c, x, d) => c.resetPin({ actorUid: x.uid, session: x.session, ip: x.ip, uid: d.uid }) },
  adminUnlock: { session: true, run: (c, x, d) => c.unlock({ actorUid: x.uid, session: x.session, ip: x.ip, uid: d.uid }) },
  adminRegenerateId: { session: true, run: (c, x, d) => c.regenerateId({ actorUid: x.uid, session: x.session, ip: x.ip, uid: d.uid }) },
  adminUpdateProfile: { session: true, run: (c, x, d) => c.updateProfile({ actorUid: x.uid, session: x.session, ip: x.ip, uid: d.uid, profil: d.profil }) }
}
const asData = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {})
module.exports = { ROUTES, asData }
