/* ═══════════════════════════════════════════
   ASCA — Phase 3 : règles métier PURES (testables sous Node) pour les rapports, initiatives,
   annonces, messages et notifications.

   Ce fichier ne protège RIEN : il décide quels boutons afficher. Les mêmes règles sont imposées par
   firestore.rules (tests/rules/asca.phase3.rules.test.js).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.ASCA = root.ASCA || {}; root.ASCA.Workflow = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  /* ───────── Rapports hebdomadaires ───────── */
  var REPORT_STATUS = { brouillon: 'Brouillon', soumis: 'Soumis', a_corriger: 'À corriger', valide: 'Validé', archive: 'Archivé' };
  var REPORT_SECTIONS = [
    { id: 'resume',       label: 'Résumé de la semaine',        required: true },
    { id: 'activites',    label: 'Activités réalisées',         required: true },
    { id: 'resultats',    label: 'Résultats obtenus',           required: false },
    { id: 'difficultes',  label: 'Difficultés rencontrées',     required: false },
    { id: 'propositions', label: 'Propositions et suggestions', required: false }
  ];
  var REPORT_MAX = 4000;

  /** Identifiant d'un rapport : un par cycle et par semaine (comme la désignation de la classe ambassadrice). */
  function reportId(weekId, cycle) { return weekId + '_' + cycle; }

  /** Contenu complet (toutes les sections, texte nettoyé). */
  function normalizeContent(c) {
    var out = {};
    REPORT_SECTIONS.forEach(function (s) { out[s.id] = String((c && c[s.id]) == null ? '' : c[s.id]).trim(); });
    return out;
  }
  /** Liste d'erreurs ; vide si le contenu peut être soumis. (Un brouillon peut être incomplet : voir `forSubmit`.) */
  function validateReport(content, forSubmit) {
    var c = normalizeContent(content), errors = [];
    REPORT_SECTIONS.forEach(function (s) {
      if (c[s.id].length > REPORT_MAX) errors.push('« ' + s.label + ' » dépasse ' + REPORT_MAX + ' caractères.');
      if (forSubmit && s.required && !c[s.id]) errors.push('« ' + s.label + ' » est obligatoire pour soumettre.');
    });
    return errors;
  }

  /**
   * Actions possibles sur un rapport.
   * who = { role, isAuthor }  (isAuthor = administrateur de la classe ambassadrice de ce rapport)
   * Le périmètre du surveillant (son cycle) est vérifié par l'appelant et par les règles serveur.
   */
  function reportActions(status, who) {
    var out = [];
    if (who.role === 'admin_classe' && who.isAuthor && (status === 'brouillon' || status === 'a_corriger')) {
      out.push({ id: 'save', to: status, label: 'Enregistrer le brouillon' });
      out.push({ id: 'submit', to: 'soumis', label: 'Soumettre pour validation' });
    }
    // La validation appartient au surveillant du cycle (décision de la Direction) ; l'administrateur archive seulement.
    if (who.role === 'surveillant' && status === 'soumis') {
      out.push({ id: 'validate', to: 'valide', label: 'Valider' });
      out.push({ id: 'correct', to: 'a_corriger', label: 'Demander une correction', needsComment: true });
    }
    if (who.role === 'admin_asca' && status === 'valide') out.push({ id: 'archive', to: 'archive', label: 'Archiver' });
    return out;
  }
  function reportEditable(status, who) { return who.role === 'admin_classe' && !!who.isAuthor && (status === 'brouillon' || status === 'a_corriger'); }

  /* ───────── Initiatives citoyennes ───────── */
  // Même vocabulaire que l'espace public (public.js).
  var INITIATIVE_STATUS = { proposee: 'Proposée', etude: 'En étude', acceptee: 'Acceptée', preparation: 'En préparation', cours: 'En cours', realisee: 'Réalisée', refusee: 'Refusée', suspendue: 'Suspendue' };
  var INITIATIVE_FLOW = ['proposee', 'etude', 'acceptee', 'preparation', 'cours', 'realisee'];
  var INITIATIVE_FINAL = ['realisee', 'refusee'];

  /** Statuts proposés à partir d'un statut : l'étape suivante, plus refus / suspension / reprise. Un statut final est figé. */
  function initiativeNext(status) {
    if (INITIATIVE_FINAL.indexOf(status) >= 0) return [];
    var i = INITIATIVE_FLOW.indexOf(status), out = [];
    if (status === 'suspendue') return ['etude', 'acceptee', 'preparation', 'cours', 'refusee'];
    if (i >= 0 && i < INITIATIVE_FLOW.length - 1) out.push(INITIATIVE_FLOW[i + 1]);
    out.push('suspendue', 'refusee');
    return out;
  }

  /** Co-auteurs d'une initiative (un nom par ligne ou séparés par « ; » / virgule) : nettoyés, sans doublon, 10 au plus. */
  var MEMBERS_MAX = 10, MEMBER_LEN = 80;
  function parseMembers(text) {
    var seen = {}, out = [];
    String(text == null ? '' : text).split(/[\n;,]+/).forEach(function (raw) {
      var n = raw.replace(/\s+/g, ' ').trim().slice(0, MEMBER_LEN), k = n.toLowerCase();
      if (n && !seen[k]) { seen[k] = true; out.push(n); }
    });
    return out.slice(0, MEMBERS_MAX);
  }
  /** Une proposition modifiable par son auteur ? (tant qu'elle est « proposée ») */
  function proposalEditable(initiative, uid) { return !!initiative && initiative.createdBy === uid && initiative.status === 'proposee' && !initiative.published; }

  /* ───────── Destinataires (annonces et messages) ───────── */
  // Clé d'audience « genre:identifiant » : une même clé sert à l'interroger et à la vérifier côté règles.
  var AUD_KINDS = ['all', 'cycle', 'classe', 'user'];
  function audienceKey(kind, id) { return kind + ':' + (kind === 'all' ? '' : (id || '')); }
  function audiencesFor(profile) {
    var out = ['all:'];
    if (profile && profile.cycle) out.push('cycle:' + profile.cycle);
    if (profile && profile.classeId) out.push('classe:' + profile.classeId);
    if (profile && profile.uid) out.push('user:' + profile.uid);
    return out;
  }
  /** Le cycle « scoping » d'un envoi (utilisé par les surveillants) : cohérent avec la cible. */
  function audienceCycle(kind, id, ref) {
    if (kind === 'all') return 'all';
    if (kind === 'cycle') return id;
    return ref || null; // classe / user : cycle de la classe ou de l'utilisateur ciblé
  }
  /** Cibles qu'un rôle peut choisir (le serveur contrôle aussi). messages = true → individuel autorisé. */
  function targetKinds(role, isMessage) {
    if (role === 'admin_asca') return isMessage ? ['all', 'cycle', 'classe', 'user'] : ['all', 'cycle', 'classe'];
    if (role === 'surveillant') return isMessage ? ['cycle', 'classe', 'user'] : ['cycle', 'classe'];
    return [];
  }

  /* ───────── Notifications (flux calculé, rien n'est écrit par un tiers) ───────── */
  /**
   * items : [{ kind, title, text, at (ms), link }] ; lastSeen : ms ou null.
   * Retourne le flux trié (récent d'abord), `isNew` = postérieur à la dernière consultation.
   */
  var FEED_MAX = 40, FEED_WINDOW_MS = 30 * 24 * 3600 * 1000;
  function buildFeed(items, lastSeen, now) {
    var limit = (now == null ? Date.now() : now) - FEED_WINDOW_MS, seen = lastSeen == null ? null : Number(lastSeen);
    return (items || []).filter(function (i) { return i && Number(i.at) > 0 && Number(i.at) >= limit; })
      .sort(function (a, b) { return b.at - a.at; })
      .slice(0, FEED_MAX)
      .map(function (i) { return Object.assign({}, i, { isNew: seen == null ? false : i.at > seen }); });
  }
  function countNew(feed) { return feed.filter(function (i) { return i.isNew; }).length; }

  /** Horodatage Firestore / Date / nombre → millisecondes (0 si absent). */
  function toMs(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (v instanceof Date) return v.getTime();
    return 0;
  }

  return {
    REPORT_STATUS: REPORT_STATUS, REPORT_SECTIONS: REPORT_SECTIONS, REPORT_MAX: REPORT_MAX,
    reportId: reportId, normalizeContent: normalizeContent, validateReport: validateReport, reportActions: reportActions, reportEditable: reportEditable,
    INITIATIVE_STATUS: INITIATIVE_STATUS, INITIATIVE_FLOW: INITIATIVE_FLOW, INITIATIVE_FINAL: INITIATIVE_FINAL, initiativeNext: initiativeNext, parseMembers: parseMembers, proposalEditable: proposalEditable, MEMBERS_MAX: MEMBERS_MAX,
    AUD_KINDS: AUD_KINDS, audienceKey: audienceKey, audiencesFor: audiencesFor, audienceCycle: audienceCycle, targetKinds: targetKinds,
    buildFeed: buildFeed, countNew: countNew, toMs: toMs, FEED_MAX: FEED_MAX, FEED_WINDOW_MS: FEED_WINDOW_MS
  };
}));
