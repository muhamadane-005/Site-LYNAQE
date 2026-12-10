'use strict'
/* Cœur de l'authentification centralisée LYNAQE (indépendant de Cloud Functions : testable et réutilisable par les
   scripts d'initialisation / migration). Reçoit ses dépendances : { db, auth, pepper, now }.

   Modèle de données (tout est écrit par le SERVEUR ; le navigateur n'écrit jamais ici) :
     identifiants/{ID}   { uid }                     index d'unicité de l'identifiant à 8 caractères
     credentials/{uid}   { identifiant, hash, salt, params, mustChange, pinUpdatedAt }   — jamais lisible côté navigateur
     comptes/{uid}       { identifiant, role, espace, nom, actif, mustChange,
                           securityVersion, lockEpoch, accessModifiedAt, sessionsRevokedAt, reauthUntilMs, lastLoginAt, lastIpHash … }
     auth-attempts/{k}   compteurs de tentatives PROGRESSIFS (clés HMAC : ni identifiant ni adresse IP en clair)
     auth-journal/{auto} { at, action, level, actorUid, actorRole, targetUid, detail, ipHash }   journal des opérations sensibles
   Les documents déjà lus par les règles de sécurité (users/{uid}.role, students/{uid}, asca-users/{uid}) sont tenus à
   jour à la création : ainsi toutes les règles et fonctionnalités existantes continuent de s'appliquer au MÊME uid.

   VERSION DE SESSION : chaque compte porte `securityVersion`. Le jeton de session émis à la connexion contient `sv`. Toute
   désactivation, modification de PIN, réinitialisation ou nouvel identifiant INCRÉMENTE `securityVersion` : les anciens jetons
   (sv périmé) sont refusés immédiatement par les fonctions (actorOf) ET par les règles Firestore / Storage. */
const { createHmac } = require('node:crypto')
const { FieldValue } = require('firebase-admin/firestore')
const C = require('./config')
const { hashPin, verifyPin, dummyVerify, needsRehash } = require('./pin')
const { normalizeId, isValidId, isValidPin, isWeakPin, generateId, generatePin } = require('./ids')
const { canCreate, canManage, espaceOf, isKnownRole } = require('./policy')
const { POLICY, lockRemaining, afterFailure, minutes } = require('./ratelimit')

class AppError extends Error { constructor(code, message, details) { super(message); this.code = code; this.details = details || null } }
const BAD_LOGIN = () => new AppError('unauthenticated', 'Identifiant ou code PIN incorrect.')
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const strList = (v, maxItems, maxLen) => (Array.isArray(v) ? v.map((x) => str(x, maxLen)).filter(Boolean).slice(0, maxItems) : [])
const CYCLES = ['college', 'lycee']
const JOURS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']
const HEURE = /^([01][0-9]|2[0-3]):[0-5][0-9]$/
const NIVEAUX = ['Collège', 'Lycée']
const isPriv = (role) => C.PRIVILEGED.indexOf(role) >= 0

function makeCore({ db, auth, pepper, now = () => Date.now() }) {
  if (!pepper) throw new Error('PIN_PEPPER manquant')
  const col = (n) => db.collection(n)
  /** Empreinte HMAC (avec le poivre serveur) : les identifiants et adresses IP ne sont jamais stockés en clair ni en SHA brut. */
  const h = (s) => createHmac('sha256', String(pepper)).update('k:' + String(s)).digest('hex').slice(0, 40)
  const ipInfo = (ip) => (ip && typeof ip === 'object' ? ip : { ip: ip || 'inconnue', spoofSuspected: false })
  const ipUsable = (i) => !!i.ip && i.ip !== 'inconnue'
  const tooMany = (ms) => new AppError('resource-exhausted', 'Trop de tentatives. Réessayez dans ' + minutes(ms) + ' minute(s).')

  /* ───────── Journal (jamais de PIN) ───────── */
  async function journal(action, actor, targetUid, detail, level, ipHash) {
    try {
      await col(C.COL.JOURNAL).add({ at: FieldValue.serverTimestamp(), action, level: level || 'info', actorUid: actor ? actor.uid : null, actorRole: actor ? actor.role || null : null, targetUid: targetUid || null, detail: detail || {}, ipHash: ipHash || null })
    } catch (e) { console.error('journal non écrit', action, e.message) }
  }

  /* ───────── Limitation progressive des tentatives ───────── */
  async function readState(key) { const s = await col(C.COL.ATT).doc(key).get(); return s.exists ? s.data() : null }
  async function bump(key, policy, extra) {
    const ref = col(C.COL.ATT).doc(key); let out = null
    await db.runTransaction(async (tx) => {
      const s = await tx.get(ref)
      out = afterFailure(s.exists ? s.data() : null, now(), policy, extra)
      tx.set(ref, Object.assign({}, out, { updatedAt: FieldValue.serverTimestamp(), expireAt: new Date(now() + 3 * 24 * 3600e3) }))   // expireAt : politique TTL Firestore (nettoyage automatique)
    })
    return out
  }
  const forget = (key) => col(C.COL.ATT).doc(key).delete().catch(() => {})
  /** Clés de compteurs d'un compte : la « génération de blocage » (lockEpoch) change à chaque déblocage/réinitialisation → tous les compteurs repartent de zéro. */
  const keysFor = (idNorm, epoch, ip) => ({
    pair: ipUsable(ip) ? 'pair:' + h(idNorm + '|' + epoch + '|' + ip.ip) : null,
    acc: 'acc:' + h(idNorm + '|' + epoch),
    ip: ipUsable(ip) ? 'ip:' + h(ip.ip) : null
  })

  /* ───────── Session : version, révocation, réauthentification ───────── */
  const sessionError = () => new AppError('unauthenticated', 'Votre session n’est plus valide. Reconnectez-vous.', { logout: true })
  /**
   * Acteur d'une opération sensible. TOUJOURS relu côté serveur (le navigateur n'est jamais cru sur parole) :
   *  - le compte doit exister et être actif ;
   *  - `session.sv` (version portée par le jeton) doit égaler la `securityVersion` actuelle du compte ;
   *  - un compte dont le PIN doit être changé (mustChange) ne peut rien faire d'autre que le changer ;
   *  - `op` : les comptes privilégiés doivent s'être réauthentifiés récemment pour les opérations critiques.
   * `session` absent = appel interne de confiance (scripts d'exploitation).
   */
  async function actorOf(uid, { session, allowPending = false, op } = {}) {
    if (!uid) throw new AppError('unauthenticated', 'Connexion requise.')
    const s = await col(C.COL.ACC).doc(uid).get()
    const a = s.exists ? s.data() : null
    if (!a) throw new AppError('permission-denied', 'Compte inactif ou inconnu.')
    if (a.actif === false) throw new AppError('permission-denied', 'Ce compte est désactivé.', { logout: true })
    if (session && session.sv !== undefined && Number(session.sv) !== Number(a.securityVersion)) throw sessionError()
    if (session && session.sv === undefined && a.securityVersion !== undefined) throw sessionError()   // jeton antérieur au contrôle de version
    if (a.mustChange && !allowPending) throw new AppError('failed-precondition', 'Vous devez d’abord choisir votre code PIN personnel.')
    if (op && session && isPriv(a.role) && C.REAUTH_OPS.indexOf(op) >= 0 && !(Number(a.reauthUntilMs) > now())) throw new AppError('failed-precondition', 'Confirmez votre code PIN pour continuer.', { reauth: true })
    return Object.assign({ uid }, a)
  }
  /** Incrémente la version de session (et la génération de blocage) : tous les jetons déjà émis deviennent caducs. */
  async function bumpSecurity(uid, extra, { revoke = true, resetLocks = true } = {}) {
    const upd = Object.assign({ securityVersion: FieldValue.increment(1), accessModifiedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, extra || {})
    if (revoke) upd.sessionsRevokedAt = FieldValue.serverTimestamp()
    if (resetLocks) upd.lockEpoch = FieldValue.increment(1)
    if (!('reauthUntilMs' in upd)) upd.reauthUntilMs = 0   // toute modification d'accès referme la fenêtre de réauthentification, sauf si elle vient de prouver le PIN
    await col(C.COL.ACC).doc(uid).update(upd)
    if (revoke) await auth.revokeRefreshTokens(uid)
    return (await col(C.COL.ACC).doc(uid).get()).data()
  }
  async function tokenFor(uid, acc, mustChange) {
    const claims = { role: acc.role, espace: acc.espace, sv: Number(acc.securityVersion) }
    if (mustChange) claims.pc = true
    return auth.createCustomToken(uid, claims)
  }

  /* ───────── Connexion ───────── */
  async function login({ identifiant, pin, ip: ipIn }) {
    const ip = ipInfo(ipIn), t = now()
    const typed = String(identifiant == null ? '' : identifiant).trim().toUpperCase().slice(0, 40)
    const id = normalizeId(identifiant)
    const idSnap = id ? await col(C.COL.IDS).doc(id).get() : null
    const uid = idSnap && idSnap.exists ? idSnap.data().uid : null
    const acc = uid ? (await col(C.COL.ACC).doc(uid).get()).data() || null : null
    const priv = !!acc && isPriv(acc.role)
    const K = keysFor(id || typed, acc ? Number(acc.lockEpoch) || 0 : 0, ip)
    const ipH = ipUsable(ip) ? h(ip.ip) : null

    // 1. blocages en vigueur (même message pour un identifiant inconnu : l'existence d'un compte n'est jamais révélée)
    const [sPair, sAcc, sIp] = await Promise.all([K.pair ? readState(K.pair) : null, readState(K.acc), K.ip ? readState(K.ip) : null])
    const lock = Math.max(lockRemaining(sPair, t), lockRemaining(sAcc, t), lockRemaining(sIp, t))
    if (lock) throw tooMany(lock)

    // 2. vérification du PIN (temps égalisé quand le compte n'existe pas)
    const cred = uid ? (await col(C.COL.CRED).doc(uid).get()).data() : null
    const formatOk = !!id && isValidPin(pin)
    const ok = formatOk && cred && acc ? await verifyPin(pin, cred, pepper) : (await dummyVerify(String(pin || '0000'), pepper))
    if (!ok) {
      const [r1, r2, r3] = await Promise.all([
        K.pair ? bump(K.pair, priv ? POLICY.pairPriv : POLICY.pair) : null,
        bump(K.acc, priv ? POLICY.accountPriv : POLICY.account, ipH || 'sans-ip'),
        K.ip ? bump(K.ip, POLICY.ip, h(id || typed)) : null
      ])
      if (acc) await journal(priv ? 'echec_connexion_privilegie' : 'echec_connexion', { uid, role: acc.role }, uid, {}, priv ? 'warn' : 'info', ipH)
      if (ip.spoofSuspected) await journal('alerte.en_tetes_ip_falsifies', null, acc ? uid : null, { note: 'en-têtes de transfert ignorés (mode socket)' }, 'warn', ipH)
      if (r1 && r1.justLocked) await journal('alerte.verrouillage_adresse', null, uid, { palier: r1.level }, priv ? 'alert' : 'warn', ipH)
      if (r2 && r2.justLocked) await journal('alerte.tentatives_distribuees', null, uid, { palier: r2.level }, priv ? 'alert' : 'warn', ipH)
      if (r3 && r3.justLocked) await journal('alerte.bourrage_identifiants', null, null, { palier: r3.level }, 'alert', ipH)
      throw BAD_LOGIN()
    }
    // 3. compte désactivé : signalé seulement APRÈS un PIN correct
    let disabled = acc.actif === false
    if (!disabled) { try { disabled = (await auth.getUser(uid)).disabled === true } catch (e) { disabled = true } }
    if (disabled) throw new AppError('permission-denied', 'Ce compte est désactivé. Contactez l’administration.')

    // 4. succès : remise à zéro des compteurs de CETTE adresse, ré-hachage si les paramètres ont été renforcés, traçabilité
    await Promise.all([K.pair ? forget(K.pair) : null])
    if (needsRehash(cred)) { const hh = await hashPin(pin, pepper); await col(C.COL.CRED).doc(uid).update(hh) }
    const mustChange = cred.mustChange === true
    const upd = { lastLoginAt: FieldValue.serverTimestamp() }
    if (ipH) upd.lastIpHash = ipH
    await col(C.COL.ACC).doc(uid).update(upd).catch(() => {})
    if (priv) {
      await journal('connexion_privilegie', { uid, role: acc.role }, uid, {}, 'info', ipH)
      if (ipH && acc.lastIpHash && acc.lastIpHash !== ipH) await journal('alerte.nouvelle_adresse_privilegie', { uid, role: acc.role }, uid, {}, 'warn', ipH)
    } else if (sPair && (sPair.count || 0) >= 2) await journal('connexion_apres_echecs', { uid, role: acc.role }, uid, { echecsPrecedents: sPair.count }, 'warn', ipH)
    const token = await tokenFor(uid, acc, mustChange)
    return { token, role: acc.role, espace: acc.espace, mustChange, nom: acc.nom || '' }
  }

  /** Vérifie un PIN pour un compte DÉJÀ connecté (ancien PIN, réauthentification), avec la même limitation progressive. */
  async function checkPin(uid, acc, cred, pin, ipIn) {
    const ip = ipInfo(ipIn), t = now(), priv = isPriv(acc.role)
    const K = keysFor(cred.identifiant, Number(acc.lockEpoch) || 0, ip)
    const [sPair, sAcc] = await Promise.all([K.pair ? readState(K.pair) : null, readState(K.acc)])
    const lock = Math.max(lockRemaining(sPair, t), lockRemaining(sAcc, t)); if (lock) throw tooMany(lock)
    if (!isValidPin(pin) || !(await verifyPin(pin, cred, pepper))) {
      const [r1, r2] = await Promise.all([K.pair ? bump(K.pair, priv ? POLICY.pairPriv : POLICY.pair) : null, bump(K.acc, priv ? POLICY.accountPriv : POLICY.account, ipUsable(ip) ? h(ip.ip) : 'sans-ip')])
      await journal(priv ? 'echec_confirmation_privilegie' : 'echec_confirmation_pin', { uid, role: acc.role }, uid, {}, priv ? 'warn' : 'info', ipUsable(ip) ? h(ip.ip) : null)
      if ((r1 && r1.justLocked) || (r2 && r2.justLocked)) await journal('alerte.verrouillage_adresse', null, uid, {}, priv ? 'alert' : 'warn', ipUsable(ip) ? h(ip.ip) : null)
      throw new AppError('permission-denied', 'Code PIN incorrect.')
    }
    if (K.pair) await forget(K.pair)
  }

  /** Réauthentification d'un compte privilégié (PIN redemandé) : ouvre une fenêtre de quelques minutes pour les opérations critiques. */
  async function reauth({ uid, pin, session, ip }) {
    const actor = await actorOf(uid, { session })
    const cred = (await col(C.COL.CRED).doc(uid).get()).data(); if (!cred) throw new AppError('not-found', 'Compte introuvable.')
    await checkPin(uid, actor, cred, pin, ip)
    const until = now() + C.REAUTH_MINUTES * 60000
    await col(C.COL.ACC).doc(uid).update({ reauthUntilMs: until })
    await journal('reauthentification', actor, uid, {}, 'info', ipUsable(ipInfo(ip)) ? h(ipInfo(ip).ip) : null)
    return { ok: true, jusqua: until }
  }

  /* ───────── Modification du PIN par l'utilisateur lui-même (aussi : choix du PIN personnel à la première connexion) ───────── */
  async function changePin({ uid, ancien, nouveau, confirmation, session, ip }) {
    const actor = await actorOf(uid, { session, allowPending: true })
    if (!isValidPin(nouveau)) throw new AppError('invalid-argument', 'Le nouveau code PIN doit contenir exactement 4 chiffres.')
    if (nouveau !== confirmation) throw new AppError('invalid-argument', 'La confirmation ne correspond pas au nouveau code PIN.')
    if (nouveau === ancien) throw new AppError('invalid-argument', 'Le nouveau code PIN doit être différent de l’ancien.')
    if (isWeakPin(nouveau)) throw new AppError('invalid-argument', 'Ce code PIN est trop simple (0000, chiffres identiques ou suite) : choisissez-en un autre.')
    const cred = (await col(C.COL.CRED).doc(uid).get()).data()
    if (!cred) throw new AppError('not-found', 'Compte introuvable.')
    await checkPin(uid, actor, cred, ancien, ip)
    const hh = await hashPin(nouveau, pepper)
    await col(C.COL.CRED).doc(uid).update(Object.assign({}, hh, { mustChange: false, pinUpdatedAt: FieldValue.serverTimestamp() }))
    const acc = await bumpSecurity(uid, { mustChange: false, reauthUntilMs: now() + C.REAUTH_MINUTES * 60000 })       // l'ancien PIN et toutes les anciennes sessions cessent de fonctionner
    await journal(actor.mustChange ? 'pin.premiere_connexion' : 'pin.modification', actor, uid, {}, 'info', ipUsable(ipInfo(ip)) ? h(ipInfo(ip).ip) : null)
    return { token: await tokenFor(uid, acc, false) }
  }

  /* ───────── Super Administrateur : identifiant ET PIN personnels (obligatoire à la première connexion) ───────── */
  async function changeCredentials({ uid, ancien, nouvelIdentifiant, nouveauPin, confirmation, session, ip }) {
    const actor = await actorOf(uid, { session, allowPending: true })
    if (actor.role !== 'SUPER_ADMIN') throw new AppError('permission-denied', 'Réservé au Super Administrateur général.')
    const newId = normalizeId(nouvelIdentifiant)
    if (!newId) throw new AppError('invalid-argument', 'Le nouvel identifiant doit contenir exactement 8 caractères : lettres majuscules et chiffres.')
    if (newId === C.DEFAULT_SUPER_ADMIN_ID || /^(.)\1{7}$/.test(newId)) throw new AppError('invalid-argument', 'Cet identifiant est trop prévisible : choisissez-en un autre.')
    if (!isValidPin(nouveauPin)) throw new AppError('invalid-argument', 'Le nouveau code PIN doit contenir exactement 4 chiffres.')
    if (isWeakPin(nouveauPin)) throw new AppError('invalid-argument', 'Ce code PIN est trop simple : choisissez-en un autre.')
    if (nouveauPin !== confirmation) throw new AppError('invalid-argument', 'La confirmation ne correspond pas au nouveau code PIN.')
    const cred = (await col(C.COL.CRED).doc(uid).get()).data()
    if (!cred) throw new AppError('not-found', 'Compte introuvable.')
    await checkPin(uid, actor, cred, ancien, ip)
    const hh = await hashPin(nouveauPin, pepper), oldId = cred.identifiant
    await db.runTransaction(async (tx) => {
      if (newId !== oldId) {
        const taken = await tx.get(col(C.COL.IDS).doc(newId))
        if (taken.exists) throw new AppError('already-exists', 'Cet identifiant n’est pas disponible.')
        tx.create(col(C.COL.IDS).doc(newId), { uid, createdAt: FieldValue.serverTimestamp() })
        tx.delete(col(C.COL.IDS).doc(oldId))
      }
      tx.update(col(C.COL.CRED).doc(uid), Object.assign({}, hh, { identifiant: newId, mustChange: false, pinUpdatedAt: FieldValue.serverTimestamp() }))
      tx.update(col(C.COL.ACC).doc(uid), { identifiant: newId })
    })
    const acc = await bumpSecurity(uid, { mustChange: false, reauthUntilMs: now() + C.REAUTH_MINUTES * 60000 })
    await journal('identifiants.modification_super_admin', actor, uid, { identifiantModifie: newId !== oldId }, 'warn', ipUsable(ipInfo(ip)) ? h(ipInfo(ip).ip) : null)
    return { token: await tokenFor(uid, acc, false), identifiant: newId }
  }

  /* ───────── Affectations et emploi du temps d'un professeur ───────── */
  /** Cibles autorisées d'après les élèves réels : « classe:<classe> », et pour le niveau/la série de ces élèves « gtd:<niveau>|<série> » et « gtd:<niveau>|* ». */
  async function allowedTargets(classes) {
    const keys = new Set()
    for (const c of classes) {
      keys.add('classe:' + c)
      const s = await col('students').where('classe', '==', c).limit(1).get()
      if (s.empty) continue
      const d = s.docs[0].data(), niv = str(d.niveauScolaire, 20), serie = str(d.serie, 20)
      if (niv) { keys.add('gtd:' + niv + '|*'); if (serie) keys.add('gtd:' + niv + '|' + serie) }
    }
    return Array.from(keys).slice(0, 120)
  }
  /** Emploi du temps saisi par l'administration : créneaux { jour, debut, fin, classe, matiere, salle } validés ; rien n'est inventé. */
  function cleanTimetable(v) {
    if (v == null || v === '') return []
    if (!Array.isArray(v) || v.length > 60) throw new AppError('invalid-argument', 'Emploi du temps invalide (60 créneaux au plus).')
    return v.map((c, i) => {
      const jour = str(c && c.jour, 12), debut = str(c && c.debut, 5), fin = str(c && c.fin, 5)
      if (JOURS.indexOf(jour) < 0) throw new AppError('invalid-argument', 'Créneau ' + (i + 1) + ' : jour invalide.')
      if (!HEURE.test(debut) || !HEURE.test(fin) || debut >= fin) throw new AppError('invalid-argument', 'Créneau ' + (i + 1) + ' : heures invalides (début avant fin, format HH:MM).')
      const matiere = str(c && c.matiere, 60); if (!matiere) throw new AppError('invalid-argument', 'Créneau ' + (i + 1) + ' : la matière est obligatoire.')
      return { jour, debut, fin, classe: str(c && c.classe, 40), matiere, salle: str(c && c.salle, 30) }
    }).sort((a, b) => JOURS.indexOf(a.jour) - JOURS.indexOf(b.jour) || a.debut.localeCompare(b.debut))
  }

  /* ───────── Profils par type de compte ───────── */
  const full = (p) => (str(p.prenom, 60) + ' ' + str(p.nom, 60)).trim()
  async function buildProfile(type, p, exceptUid, opts) {
    p = p || {}; opts = opts || {}
    const prenom = str(p.prenom, 60), nom = str(p.nom, 60)
    // Migration : on reprend les données telles qu'elles existent (un professeur n'a parfois qu'un nom d'usage)
    if (!nom || (!prenom && !opts.migration)) throw new AppError('invalid-argument', 'Prénom et nom sont obligatoires.')
    const base = { prenom, nom, display: full(p) }
    switch (type) {
      case 'ELEVE': {
        const classe = str(p.classe, 40) || (opts.migration ? 'Non renseignée' : ''); if (!classe) throw new AppError('invalid-argument', 'La classe est obligatoire.')
        const niveau = NIVEAUX.indexOf(p.niveau) >= 0 ? p.niveau : (/seconde|premi|termin|lyc/i.test(classe) ? 'Lycée' : 'Collège')
        const matricule = str(p.matricule, 40)
        if (matricule && !opts.migration) {
          const dup = await col('students').where('matricule', '==', matricule).limit(2).get()
          if (dup.docs.some((d) => d.id !== exceptUid)) throw new AppError('already-exists', 'Un élève porte déjà ce matricule.')
        }
        return Object.assign(base, { student: { matricule, nom, prenom, classe, niveau, serie: str(p.serie, 20), niveauScolaire: str(p.niveauScolaire, 20), anneeScolaire: str(p.anneeScolaire, 20) }, resume: classe + (p.serie ? ' ' + str(p.serie, 20) : '') })
      }
      case 'PROFESSEUR': {
        const matieres = strList(p.matieres, 12, 60), classes = strList(p.classes, 30, 40)
        // `cibleAllowed` = les seules cibles d'exercices que ce professeur peut viser (ses classes + les GTD des niveaux/séries RÉELS de ces classes),
        // calculées ici d'après les élèves réels et imposées par les règles de sécurité. Un professeur sans classe affectée ne peut rien cibler.
        const cibleAllowed = await allowedTargets(classes)
        return Object.assign(base, { user: { nom: base.display, prenom, nomFamille: nom, matricule: str(p.matricule, 40), matieres, classes, cibleAllowed, emploiDuTemps: cleanTimetable(p.emploiDuTemps) }, resume: matieres.join(', ') })
      }
      case 'SUPER_ADMIN': return Object.assign(base, { user: { nom: base.display, prenom, nomFamille: nom }, resume: 'Administration' })
      case 'SUPER_ADMIN_ASCA': return Object.assign(base, { asca: { cycle: null, classeId: null, classeNom: '' }, resume: 'ASCA' })
      case 'SURVEILLANT': {
        if (CYCLES.indexOf(p.cycle) < 0) throw new AppError('invalid-argument', 'Le cycle (collège ou lycée) est obligatoire pour un surveillant.')
        return Object.assign(base, { asca: { cycle: p.cycle, classeId: null, classeNom: '' }, resume: p.cycle === 'lycee' ? 'Lycée' : 'Collège' })
      }
      case 'RESPONSABLE_CLASSE': {
        const classeId = str(p.classeId, 80); if (!classeId) throw new AppError('invalid-argument', 'La classe est obligatoire.')
        const cl = await col('asca-classes').doc(classeId).get()
        if (!cl.exists) throw new AppError('invalid-argument', 'Cette classe n’existe pas dans ASCA : créez-la d’abord.')
        return Object.assign(base, { asca: { cycle: cl.data().cycle, classeId, classeNom: cl.data().nom || '', responsabilite: str(p.responsabilite, 120) }, resume: (cl.data().nom || '') + (p.responsabilite ? ' · ' + str(p.responsabilite, 120) : '') })
      }
      case 'RESPONSABLE_GALERIE': case 'RESPONSABLE_LECON': return Object.assign(base, { user: { nom: base.display, prenom, nomFamille: nom }, resume: C.ROLES[type].label })
      case 'RESPONSABLE_GTD': {
        const gtdId = str(p.gtdId, 80); if (!gtdId) throw new AppError('invalid-argument', 'Le groupe GTD est obligatoire.')
        const g = await col('gtd').doc(gtdId).get(); if (!g.exists) throw new AppError('invalid-argument', 'Ce groupe GTD n’existe pas.')
        return Object.assign(base, { user: { nom: base.display, prenom, nomFamille: nom, gtdId }, resume: g.data().nom || 'GTD' })
      }
      default: throw new AppError('invalid-argument', 'Type de compte inconnu.')
    }
  }

  /** Documents « métier » liés au compte (lus par les règles de sécurité et par les pages existantes). */
  function legacyWrites(batch, uid, type, prof, extra) {
    const L = C.LEGACY_ROLE[type], ts = FieldValue.serverTimestamp()
    if (prof.student) {
      batch.set(col('students').doc(uid), Object.assign({ uid, email: '', photoURL: null, actif: true, createdAt: ts, updatedAt: ts }, prof.student, extra || {}))
      batch.set(col('users').doc(uid), { role: 'eleve' })
    } else if (prof.asca) {
      batch.set(col('asca-users').doc(uid), Object.assign({ nom: prof.display, role: L.role, actif: true, createdAt: ts }, prof.asca, extra || {}))
    } else if (prof.user) {
      batch.set(col('users').doc(uid), Object.assign({ role: L.role }, prof.user))
    }
  }
  const accDoc = (uid, id, type, prof, mustChange, createdBy, extra) => Object.assign({
    uid, identifiant: id, role: type, espace: espaceOf(type), nom: prof.display, prenom: prof.prenom, nomFamille: prof.nom, resume: prof.resume || '',
    actif: true, mustChange, securityVersion: 1, lockEpoch: 0, reauthUntilMs: 0, createdAt: FieldValue.serverTimestamp(), createdBy, updatedAt: FieldValue.serverTimestamp(), accessModifiedAt: FieldValue.serverTimestamp()
  }, extra || {})

  /** Crée un compte complet : connexion Firebase, identifiant unique, PIN initial TEMPORAIRE, registre, profils métier. */
  async function createAccount({ actorUid, session, ip, type, profil, pin = C.DEFAULT_PIN, mustChange = true, identifiant = null }) {
    const actor = actorUid ? await actorOf(actorUid, { session, op: 'adminCreateAccount' }) : null
    if (actor && !canCreate(actor.role, type)) throw new AppError('permission-denied', 'Vous n’êtes pas autorisé à créer ce type de compte.')
    if (!isKnownRole(type)) throw new AppError('invalid-argument', 'Type de compte inconnu.')
    const prof = await buildProfile(type, profil)
    const hh = await hashPin(pin, pepper)
    const user = await auth.createUser({ displayName: prof.display })
    const uid = user.uid
    try {
      for (let attempt = 0; attempt < 12; attempt++) {
        const id = identifiant || generateId()
        const batch = db.batch(), ts = FieldValue.serverTimestamp()
        batch.create(col(C.COL.IDS).doc(id), { uid, createdAt: ts })
        batch.set(col(C.COL.CRED).doc(uid), Object.assign({ identifiant: id, mustChange, createdAt: ts, pinUpdatedAt: ts }, hh))
        batch.set(col(C.COL.ACC).doc(uid), accDoc(uid, id, type, prof, mustChange, actor ? actor.uid : 'systeme'))
        legacyWrites(batch, uid, type, prof, actor ? { createdBy: actor.uid } : {})
        try { await batch.commit() } catch (e) {
          if (!identifiant && (e.code === 6 || /ALREADY_EXISTS|already exists/i.test(e.message || ''))) continue   // identifiant déjà pris : on en tire un autre
          throw e
        }
        await journal('compte.creation', actor || { uid: 'systeme', role: 'SYSTEME' }, uid, { type }, isPriv(type) ? 'warn' : 'info', ipUsable(ipInfo(ip)) ? h(ipInfo(ip).ip) : null)
        return { uid, identifiant: id, role: type, pinInitial: pin === C.DEFAULT_PIN ? pin : null }
      }
      throw new AppError('internal', 'Impossible de générer un identifiant unique.')
    } catch (e) { await auth.deleteUser(uid).catch(() => {}); throw e }
  }

  /* ───────── Gestion d'un compte par un administrateur ───────── */
  async function targetOf(actor, uid) {
    const s = await col(C.COL.ACC).doc(String(uid || '')).get()
    if (!s.exists) throw new AppError('not-found', 'Compte introuvable.')
    const t = Object.assign({ uid: s.id }, s.data())
    if (!canManage(actor.role, t.role)) throw new AppError('permission-denied', 'Ce compte ne relève pas de votre périmètre.')
    return t
  }
  const ipH = (ip) => (ipUsable(ipInfo(ip)) ? h(ipInfo(ip).ip) : null)

  async function setActive({ actorUid, session, ip, uid, actif }) {
    const actor = await actorOf(actorUid, { session, op: 'adminSetActive' }), t = await targetOf(actor, uid)
    if (actor.uid === t.uid) throw new AppError('failed-precondition', 'Vous ne pouvez pas désactiver votre propre compte.')
    actif = actif === true
    const batch = db.batch()
    batch.update(col(C.COL.ACC).doc(t.uid), { actif, updatedAt: FieldValue.serverTimestamp() })
    if (t.role === 'ELEVE') batch.set(col('students').doc(t.uid), { actif, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    if (C.LEGACY_ROLE[t.role] && C.LEGACY_ROLE[t.role].col === 'asca-users') batch.set(col('asca-users').doc(t.uid), { actif }, { merge: true })
    await batch.commit()
    // Désactivation ET réactivation : nouvelle version de session → aucun ancien jeton ne survit (règles + fonctions) ; jetons Firebase révoqués
    await bumpSecurity(t.uid, actif ? {} : { desactiveAt: FieldValue.serverTimestamp() })
    await auth.updateUser(t.uid, { disabled: !actif })
    await journal(actif ? 'compte.reactivation' : 'compte.desactivation', actor, t.uid, { role: t.role }, isPriv(t.role) ? 'warn' : 'info', ipH(ip))
    return { ok: true, actif }
  }

  async function resetPin({ actorUid, session, ip, uid }) {
    const actor = await actorOf(actorUid, { session, op: 'adminResetPin' }), t = await targetOf(actor, uid)
    const hh = await hashPin(C.DEFAULT_PIN, pepper)
    await col(C.COL.CRED).doc(t.uid).update(Object.assign({}, hh, { mustChange: true, pinUpdatedAt: FieldValue.serverTimestamp() }))
    await bumpSecurity(t.uid, { mustChange: true })           // nouvelle version, anciennes sessions révoquées, compteurs de blocage remis à zéro
    await journal('pin.reinitialisation', actor, t.uid, { role: t.role }, isPriv(t.role) ? 'warn' : 'info', ipH(ip))
    return { ok: true, pinInitial: C.DEFAULT_PIN }
  }

  /** Débloque un compte verrouillé par des tentatives (récupération sans changer le PIN). */
  async function unlock({ actorUid, session, ip, uid }) {
    const actor = await actorOf(actorUid, { session, op: 'adminUnlock' }), t = await targetOf(actor, uid)
    await col(C.COL.ACC).doc(t.uid).update({ lockEpoch: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() })
    await journal('compte.deblocage', actor, t.uid, { role: t.role }, 'info', ipH(ip))
    return { ok: true }
  }

  async function regenerateId({ actorUid, session, ip, uid }) {
    const actor = await actorOf(actorUid, { session, op: 'adminRegenerateId' }), t = await targetOf(actor, uid)
    const cred = (await col(C.COL.CRED).doc(t.uid).get()).data()
    for (let attempt = 0; attempt < 12; attempt++) {
      const id = generateId()
      try {
        await db.runTransaction(async (tx) => {
          const taken = await tx.get(col(C.COL.IDS).doc(id)); if (taken.exists) throw new AppError('already-exists', 'pris')
          tx.create(col(C.COL.IDS).doc(id), { uid: t.uid, createdAt: FieldValue.serverTimestamp() })
          if (cred && cred.identifiant) tx.delete(col(C.COL.IDS).doc(cred.identifiant))
          tx.update(col(C.COL.CRED).doc(t.uid), { identifiant: id })
          tx.update(col(C.COL.ACC).doc(t.uid), { identifiant: id })
        })
        await bumpSecurity(t.uid)
        await journal('identifiant.regeneration', actor, t.uid, { role: t.role }, isPriv(t.role) ? 'warn' : 'info', ipH(ip))
        return { ok: true, identifiant: id }
      } catch (e) { if (!(e instanceof AppError) || e.code !== 'already-exists') throw e }
    }
    throw new AppError('internal', 'Impossible de générer un identifiant unique.')
  }

  async function updateProfile({ actorUid, session, ip, uid, profil }) {
    const actor = await actorOf(actorUid, { session, op: 'adminUpdateProfile' }), t = await targetOf(actor, uid)
    const prof = await buildProfile(t.role, profil, t.uid)
    const batch = db.batch(), ts = FieldValue.serverTimestamp()
    batch.update(col(C.COL.ACC).doc(t.uid), { nom: prof.display, prenom: prof.prenom, nomFamille: prof.nom, resume: prof.resume || '', updatedAt: ts })
    if (prof.student) batch.set(col('students').doc(t.uid), Object.assign({ updatedAt: ts }, prof.student), { merge: true })
    else if (prof.asca) batch.set(col('asca-users').doc(t.uid), Object.assign({ nom: prof.display }, prof.asca), { merge: true })
    else if (prof.user) batch.set(col('users').doc(t.uid), prof.user, { merge: true })
    await batch.commit()
    await auth.updateUser(t.uid, { displayName: prof.display }).catch(() => {})
    await journal('compte.modification', actor, t.uid, { role: t.role }, 'info', ipH(ip))
    return { ok: true }
  }

  /* ───────── Initialisation du Super Administrateur (serveur uniquement, idempotente, SANS identifiants publics) ───────── */
  async function superAdminExists() {
    const a = await col(C.COL.ACC).where('role', '==', 'SUPER_ADMIN').limit(1).get()
    if (!a.empty) return true
    const u = await col('users').where('role', '==', 'superadmin').limit(1).get()
    return !u.empty
  }
  /** Crée le premier Super Administrateur avec un identifiant ET un PIN temporaires ALÉATOIRES (affichés une seule fois à l'opérateur). */
  async function initSuperAdmin() {
    if (await superAdminExists()) return { created: false, raison: 'Un Super Administrateur existe déjà : rien n’a été modifié.' }
    const pin = generatePin()
    const r = await createAccount({ actorUid: null, type: 'SUPER_ADMIN', profil: { prenom: 'Super', nom: 'Administrateur' }, pin, mustChange: true })
    await journal('super_admin.initialisation', { uid: 'script', role: 'SYSTEME' }, r.uid, {}, 'alert')
    return { created: true, uid: r.uid, identifiant: r.identifiant, pinTemporaire: pin }
  }

  /* ───────── Vérification réelle d'un compte (migration) : va jusqu'au jeton, sans effet de bord ───────── */
  async function verifyAccount(uid, pin) {
    const cred = (await col(C.COL.CRED).doc(uid).get()).data(), acc = (await col(C.COL.ACC).doc(uid).get()).data()
    if (!cred || !acc) return false
    const idx = await col(C.COL.IDS).doc(cred.identifiant).get()
    if (!idx.exists || idx.data().uid !== uid) return false
    if (!(await verifyPin(pin, cred, pepper))) return false
    try { return typeof (await tokenFor(uid, acc, cred.mustChange === true)) === 'string' } catch (e) { return false }
  }

  /** Attache des identifiants à un compte Firebase EXISTANT (migration : même uid → les données et les règles restent liées). */
  async function attachAccount({ uid, type, profil, pin, mustChange = true, actif = true, identifiant = null }) {
    if (!isKnownRole(type)) throw new AppError('invalid-argument', 'Type inconnu.')
    // Identifiant imposé (migration ciblée d'un compte) : même format que partout, et jamais d'écrasement d'un identifiant existant.
    if (identifiant && !isValidId(identifiant)) throw new AppError('invalid-argument', 'Identifiant invalide : 8 caractères (A-Z, 0-9).')
    const prof = await buildProfile(type, profil, uid, { migration: true })
    const hh = await hashPin(pin, pepper)
    for (let attempt = 0; attempt < 12; attempt++) {
      const id = identifiant || generateId(), batch = db.batch(), ts = FieldValue.serverTimestamp()
      batch.create(col(C.COL.IDS).doc(id), { uid, createdAt: ts })
      batch.set(col(C.COL.CRED).doc(uid), Object.assign({ identifiant: id, mustChange, createdAt: ts, pinUpdatedAt: ts, migrated: true }, hh))
      batch.set(col(C.COL.ACC).doc(uid), accDoc(uid, id, type, prof, mustChange, 'migration', { actif, migrated: true }))
      try { await batch.commit() } catch (e) { if (e.code === 6 || /ALREADY_EXISTS|already exists/i.test(e.message || '')) { if (identifiant) throw new AppError('already-exists', 'Cet identifiant est déjà utilisé.'); continue } throw e }
      return { uid, identifiant: id }
    }
    throw new AppError('internal', 'Impossible de générer un identifiant unique.')
  }

  /** Récupération d'urgence (script d'exploitation uniquement, jamais exposée en fonction) : nouvel identifiant aléatoire
      et PIN temporaire aléatoire, changement obligatoire à la prochaine connexion. Retourne les valeurs à remettre. */
  async function emergencyReset(uid) {
    const accRef = col(C.COL.ACC).doc(uid), acc = (await accRef.get()).data()
    if (!acc) throw new AppError('not-found', 'Aucun compte identifié pour cet uid : utilisez d’abord la migration.')
    const old = (await col(C.COL.CRED).doc(uid).get()).data(), pin = generatePin(), hh = await hashPin(pin, pepper)
    for (let attempt = 0; attempt < 12; attempt++) {
      const id = generateId()
      try {
        await db.runTransaction(async (tx) => {
          const taken = await tx.get(col(C.COL.IDS).doc(id)); if (taken.exists) throw new AppError('already-exists', 'pris')
          tx.create(col(C.COL.IDS).doc(id), { uid, createdAt: FieldValue.serverTimestamp() })
          if (old && old.identifiant) tx.delete(col(C.COL.IDS).doc(old.identifiant))
          tx.set(col(C.COL.CRED).doc(uid), Object.assign({ identifiant: id, mustChange: true, pinUpdatedAt: FieldValue.serverTimestamp() }, hh), { merge: true })
          tx.update(accRef, { identifiant: id, mustChange: true, actif: true })
        })
        await bumpSecurity(uid, { mustChange: true })
        await auth.updateUser(uid, { disabled: false }).catch(() => {})
        await journal('compte.recuperation_urgence', { uid: 'script', role: 'SYSTEME' }, uid, { role: acc.role }, 'alert')
        return { identifiant: id, pin }
      } catch (e) { if (!(e instanceof AppError) || e.code !== 'already-exists') throw e }
    }
    throw new AppError('internal', 'Impossible de générer un identifiant unique.')
  }

  return { emergencyReset, login, reauth, changePin, changeCredentials, createAccount, setActive, resetPin, unlock, regenerateId, updateProfile, initSuperAdmin, superAdminExists, verifyAccount, attachAccount, actorOf, journal, generatePin, h }
}

module.exports = { makeCore, AppError }
