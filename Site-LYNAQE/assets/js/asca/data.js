/* ═══════════════════════════════════════════
   ASCA — Accès aux données (Firestore) pour les modules privés.
   Toutes les écritures passent par les règles de sécurité (voir firestore.rules) : cette couche ne décide de rien,
   elle exécute. Aucune donnée fictive : tout vient de Firestore ou de l'utilisateur.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA;
  var Criteria = A.Criteria, Scoring = A.Scoring;
  var D = A.Data = {};

  D.ts = function () { return firebase.firestore.FieldValue.serverTimestamp(); };
  /** Retire les undefined et convertit en JSON pur (Firestore refuse undefined). */
  D.clean = function (o) { return JSON.parse(JSON.stringify(o, function (k, v) { return v === undefined ? null : v; })); };
  /** Date du jour à Dakar (UTC+0, sans heure d'été) au format AAAA-MM-JJ. */
  D.today = function () { return Scoring.dateKey(new Date()); };

  D.list = async function (col, filters, max) {
    var q = db.collection(col);
    (filters || []).forEach(function (f) { q = q.where(f[0], f[1], f[2]); });
    var s = await q.limit(max || 500).get();
    return s.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); });
  };
  D.get = async function (col, id) {
    var s = await db.collection(col).doc(id).get();
    return s.exists ? Object.assign({ _id: s.id }, s.data()) : null;
  };
  D.set = function (col, id, data) { return db.collection(col).doc(id).set(data); };
  D.update = function (col, id, data) { return db.collection(col).doc(id).update(data); };
  D.del = function (col, id) { return db.collection(col).doc(id).delete(); };

  /**
   * Journal d'audit (AJOUT SEUL, règle serveur : auteur et heure imposés).
   * Réservé à l'administration et aux surveillants ; ignoré silencieusement pour les autres rôles.
   * Retourne true si l'événement est écrit ; false sinon (l'appelant PEUT avertir l'utilisateur).
   */
  D.audit = async function (action, target, before, after, justification) {
    var p = A.state.profile, u = A.state.user;
    if (!p || !u || (p.role !== 'admin_asca' && p.role !== 'surveillant')) return false;
    try {
      await db.collection(A.COL.AUDIT).add({
        actorUid: u.uid, actorRole: p.role, action: action, target: target || '',
        before: before == null ? null : D.clean(before), after: after == null ? null : D.clean(after),
        justification: justification || '', at: D.ts()
      });
      return true;
    } catch (e) { console.warn('ASCA : audit non écrit (' + (e.code || e.message) + ')'); return false; }
  };

  /* ───────── Critères d'évaluation (versionnés) ───────── */
  var critCache = {};
  D.clearCriteria = function () { critCache = {}; };
  /** Critères en vigueur (ou d'une version donnée) ; valeurs par défaut tant que rien n'est configuré. */
  D.criteria = async function (version) {
    var key = version ? 'v' + version : 'current';
    if (critCache[key]) return critCache[key];
    var id = version ? 'evaluation-v' + version : 'evaluation', cfg = null;
    try { var d = await D.get('asca-settings', id); if (d) cfg = Criteria.validate(d).config; } catch (e) { console.warn('ASCA : critères indisponibles (' + (e.code || e.message) + ')'); }
    if (!cfg) cfg = version && version !== Criteria.DEFAULT.version ? null : Criteria.defaults();
    if (cfg) critCache[key] = cfg;
    return cfg;
  };
  /** Résolveur synchrone pour le calcul : charge d'abord toutes les versions utilisées par les évaluations. */
  D.criteriaResolver = async function (evals) {
    var versions = {}; (evals || []).forEach(function (e) { versions[e.criteriaVersion || 1] = true; });
    var map = {};
    for (var v in versions) map[v] = (await D.criteria(Number(v))) || Criteria.defaults();
    return function (e) { return map[e.criteriaVersion || 1] || Criteria.defaults(); };
  };

  /** Libellé d'erreur lisible (distingue les problèmes de connexion des refus de permission). */
  D.explain = function (e) {
    var c = e && e.code || '';
    if (c === 'permission-denied') return 'Action refusée : vos droits ne le permettent pas.';
    if (c === 'unavailable' || c === 'auth/network-request-failed') return 'Problème de connexion : réessayez quand le réseau est rétabli.';
    if (c === 'auth/email-already-in-use') return 'Ce compte de connexion existe déjà.';
    if (c === 'auth/weak-password') return 'Mot de passe trop faible.';
    if (c === 'auth/invalid-email') return 'Adresse e-mail invalide.';
    if (c === 'not-found') return 'Élément introuvable.';
    return 'Erreur : ' + ((e && e.message) || 'inconnue');
  };
})();
