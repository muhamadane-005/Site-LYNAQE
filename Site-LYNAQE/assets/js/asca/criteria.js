/* ═══════════════════════════════════════════
   ASCA — Critères d'évaluation communs (module pur, testable sous Node)

   Les CINQ critères reprennent les « tâches communes » du cahier des charges : celles qui concernent
   TOUTES les classes et sont donc comparables. Les tâches spécifiques ASCA (arrosage, zones
   particulières, initiatives…) n'ont AUCUN critère ici : elles ne peuvent pas influencer le classement.

   Intitulés et coefficients sont CONFIGURABLES (collection asca-settings, document « evaluation »).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.ASCA = root.ASCA || {}; root.ASCA.Criteria = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  var KEYS = ['c1', 'c2', 'c3', 'c4', 'c5'];
  var MAX_SCORE = 20;

  /** Valeurs par défaut : coefficients égaux (1), à ajuster par la Direction. */
  var DEFAULT = {
    version: 1,
    formula: 'moyenne',
    criteria: [
      { key: 'c1', label: 'Entretien de la salle de classe',          hint: 'Sol, murs, tableau, propreté générale',                        coef: 1 },
      { key: 'c2', label: 'Entretien des tables et du mobilier',      hint: 'Tables, bancs, rangement, état du matériel',                   coef: 1 },
      { key: 'c3', label: 'Vérification des lumières et de l’équipement', hint: 'Extinction, ventilation, prises, fermeture des fenêtres', coef: 1 },
      { key: 'c4', label: 'Entretien des espaces communs',            hint: 'Zone attribuée : couloirs, cour, abords',                      coef: 1 },
      { key: 'c5', label: 'Respect des consignes collectives',        hint: 'Discipline, ponctualité, respect des personnes et des biens', coef: 1 }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  /**
   * Valide une configuration. Retourne { ok, errors[], config } — config est une copie nettoyée.
   * Règles : exactement 5 critères c1…c5, intitulé non vide (≤80), coefficient nombre > 0 et ≤ 10, formule connue.
   */
  function validate(cfg) {
    var errors = [];
    if (!cfg || !Array.isArray(cfg.criteria) || cfg.criteria.length !== KEYS.length) {
      return { ok: false, errors: ['Il faut exactement ' + KEYS.length + ' critères.'], config: null };
    }
    var out = { version: Math.max(1, parseInt(cfg.version, 10) || 1), formula: cfg.formula || 'moyenne', criteria: [] };
    if (out.formula !== 'moyenne') errors.push('Formule inconnue : « ' + out.formula + ' ».');
    KEYS.forEach(function (k, i) {
      var c = cfg.criteria[i] || {};
      var label = String(c.label == null ? '' : c.label).trim();
      var coef = Number(c.coef);
      if (c.key !== k) errors.push('Critère ' + (i + 1) + ' : clé attendue « ' + k + ' ».');
      if (!label) errors.push('Critère ' + (i + 1) + ' : l’intitulé est obligatoire.');
      if (label.length > 80) errors.push('Critère ' + (i + 1) + ' : intitulé trop long (80 caractères max).');
      if (!isFinite(coef) || coef <= 0 || coef > 10) errors.push('Critère ' + (i + 1) + ' : le coefficient doit être compris entre 0 (exclu) et 10.');
      out.criteria.push({ key: k, label: label, hint: String(c.hint || '').trim().slice(0, 120), coef: coef });
    });
    return { ok: errors.length === 0, errors: errors, config: errors.length ? null : out };
  }

  /** Note valide : nombre fini entre 0 et 20 (inclus). null = non noté. */
  function isValidScore(v) { return v === null || (typeof v === 'number' && isFinite(v) && v >= 0 && v <= MAX_SCORE); }

  function scoresAreValid(scores) {
    if (!scores || typeof scores !== 'object') return false;
    var keys = Object.keys(scores);
    if (keys.some(function (k) { return KEYS.indexOf(k) < 0; })) return false;
    return KEYS.every(function (k) { return !(k in scores) || isValidScore(scores[k]); });
  }

  return { KEYS: KEYS, MAX_SCORE: MAX_SCORE, DEFAULT: DEFAULT, defaults: function () { return clone(DEFAULT); }, validate: validate, isValidScore: isValidScore, scoresAreValid: scoresAreValid };
}));
