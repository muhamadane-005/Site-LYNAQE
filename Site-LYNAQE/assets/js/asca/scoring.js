/* ═══════════════════════════════════════════
   ASCA — Semaines, moyennes et classements (module pur, testable sous Node)

   RÈGLES DU CAHIER DES CHARGES, appliquées ici :
   - Moyenne journalière = somme des notes pondérées / somme des coefficients.
   - Moyenne hebdomadaire = moyenne des journées COMPLÈTES évaluées ; une journée sans évaluation est EXCLUE,
     jamais transformée en zéro.
   - Le classement ne repose QUE sur les critères communs comparables (aucune autre donnée n'entre ici).
   - Seules les évaluations VALIDÉES comptent pour le classement.

   ATTENTION : ces fonctions calculent une valeur « proposée » côté navigateur. Le calcul officiel côté serveur
   (Cloud Functions) viendra avec le plan Blaze ; en attendant, rien de calculé n'est jamais STOCKÉ
   (aucune surface de falsification) : le classement est recalculé à l'affichage à partir de données verrouillées.
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./criteria.js'));
  else { root.ASCA = root.ASCA || {}; root.ASCA.Scoring = factory(root.ASCA.Criteria); }
}(typeof self !== 'undefined' ? self : this, function (Criteria) {

  // Arrondi à 2 décimales, robuste aux imprécisions des flottants (13,145 → 13,15 et non 13,14)
  function round2(n) { return Math.round((Number(n) + Number.EPSILON) * 100) / 100; }

  /* ───────── Dates et semaines ISO (fuseau Africa/Dakar = UTC+0, sans heure d'été) ───────── */
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function dateKey(d) { return d.getUTCFullYear() + '-' + pad(d.getUTCMonth() + 1) + '-' + pad(d.getUTCDate()); }
  function parseKey(k) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(k));
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return dateKey(d) === k ? d : null; // refuse 2026-02-31
  }
  function addDays(d, n) { var x = new Date(d.getTime()); x.setUTCDate(x.getUTCDate() + n); return x; }

  /** Identifiant de semaine ISO « AAAA-Www » d'une date. */
  function weekId(d) {
    var t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    var day = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - day);
    var y = t.getUTCFullYear();
    var w = Math.ceil(((t - new Date(Date.UTC(y, 0, 1))) / 86400000 + 1) / 7);
    return y + '-W' + pad(w);
  }

  /** Lundi (début) d'une semaine ISO. */
  function weekStart(id) {
    var m = /^(\d{4})-W(\d{2})$/.exec(String(id));
    if (!m) return null;
    var jan4 = new Date(Date.UTC(+m[1], 0, 4));
    var mon = addDays(jan4, 1 - (jan4.getUTCDay() || 7));
    var start = addDays(mon, (+m[2] - 1) * 7);
    return weekId(start) === id ? start : null; // refuse W54, W00…
  }

  /** Les 7 jours (clés AAAA-MM-JJ) d'une semaine, du lundi au dimanche. */
  function weekDays(id) {
    var s = weekStart(id); if (!s) return [];
    return [0, 1, 2, 3, 4, 5, 6].map(function (i) { return dateKey(addDays(s, i)); });
  }

  function previousWeekId(id) { var s = weekStart(id); return s ? weekId(addDays(s, -7)) : null; }

  /* ───────── Moyennes ───────── */
  /** Une journée est complète quand les 5 critères ont une note numérique valide. */
  function isCompleteDay(scores) {
    return !!scores && Criteria.scoresAreValid(scores) && Criteria.KEYS.every(function (k) { return typeof scores[k] === 'number'; });
  }

  /** config = objet de critères, OU fonction (évaluation) → critères de la version utilisée lors de la saisie. */
  function cfgOf(config, e) { return typeof config === 'function' ? config(e) : config; }

  /** Moyenne pondérée EXACTE (non arrondie) d'une journée, ou null si la journée est incomplète. */
  function dailyRaw(scores, config) {
    if (!isCompleteDay(scores)) return null;
    var crit = (config || Criteria.DEFAULT).criteria, sum = 0, coefs = 0;
    crit.forEach(function (c) { sum += scores[c.key] * c.coef; coefs += c.coef; });
    return coefs > 0 ? sum / coefs : null;
  }

  /** Moyenne journalière affichée (arrondie à 2 décimales). */
  function dailyAverage(scores, config) {
    var r = dailyRaw(scores, config);
    return r === null ? null : round2(r);
  }

  /**
   * Moyenne hebdomadaire d'une classe.
   * evals : évaluations de la classe pour la semaine { status, scores } ; seules les VALIDÉES et COMPLÈTES comptent.
   */
  function weeklyAverage(evals, config) {
    var avgs = (evals || [])
      .filter(function (e) { return e && e.status === 'validee'; })
      .map(function (e) { return dailyRaw(e.scores, cfgOf(config, e)); }) // valeurs exactes : un seul arrondi, à la fin
      .filter(function (a) { return a !== null; });
    if (!avgs.length) return { average: null, days: 0 };
    var s = avgs.reduce(function (a, b) { return a + b; }, 0);
    return { average: round2(s / avgs.length), days: avgs.length };
  }

  /** Note finale PROPOSÉE (formule configurable ; « moyenne » = la moyenne hebdomadaire). */
  function proposedFinal(weekly, config) {
    if (!weekly || weekly.average === null) return null;
    var f = (config && typeof config !== 'function' && config.formula) || 'moyenne';
    if (f === 'moyenne') return weekly.average;
    return null; // formule inconnue : jamais de valeur inventée
  }

  /* ───────── Classement ───────── */
  /**
   * classes    : [{ id, nom, cycle }]
   * evals      : évaluations (toutes classes) { classeId, date, status, scores }
   * Retourne les lignes triées : rang (ex æquo = même rang), moyenne, jours évalués, évolution vs semaine précédente.
   */
  function rankWeek(classes, evals, weekIdStr, config) {
    var days = weekDays(weekIdStr), prevDays = weekDays(previousWeekId(weekIdStr));
    var rows = (classes || []).map(function (c) {
      var mine = (evals || []).filter(function (e) { return e.classeId === c.id; });
      var cur = weeklyAverage(mine.filter(function (e) { return days.indexOf(e.date) >= 0; }), config);
      var prev = weeklyAverage(mine.filter(function (e) { return prevDays.indexOf(e.date) >= 0; }), config);
      var avg = proposedFinal(cur, config), prevAvg = proposedFinal(prev, config);
      return {
        classeId: c.id, classe: c.nom, cycle: c.cycle || '', average: avg, days: cur.days,
        evolution: (avg !== null && prevAvg !== null) ? round2(avg - prevAvg) : null,
        status: avg === null ? 'non évaluée' : 'classée', rank: null
      };
    });
    var ranked = rows.filter(function (r) { return r.average !== null; })
      .sort(function (a, b) { return b.average - a.average || a.classe.localeCompare(b.classe, 'fr'); });
    ranked.forEach(function (r, i) { r.rank = (i > 0 && r.average === ranked[i - 1].average) ? ranked[i - 1].rank : i + 1; });
    var unranked = rows.filter(function (r) { return r.average === null; }).sort(function (a, b) { return a.classe.localeCompare(b.classe, 'fr'); });
    return ranked.concat(unranked);
  }

  return {
    round2: round2, dateKey: dateKey, parseKey: parseKey, addDays: addDays, weekId: weekId, weekStart: weekStart, weekDays: weekDays,
    previousWeekId: previousWeekId, isCompleteDay: isCompleteDay, dailyAverage: dailyAverage, weeklyAverage: weeklyAverage,
    proposedFinal: proposedFinal, rankWeek: rankWeek
  };
}));
