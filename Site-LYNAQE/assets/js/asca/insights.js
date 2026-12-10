/* ═══════════════════════════════════════════
   ASCA — Phase 4 : règles PURES (testables sous Node) pour les statistiques, les archives par année scolaire
   et les médias. Aucune donnée n'est inventée : une semaine ou une classe sans évaluation validée reste « sans donnée »
   (jamais zéro).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./scoring.js'));
  else { root.ASCA = root.ASCA || {}; root.ASCA.Insights = factory(root.ASCA.Scoring); }
}(typeof self !== 'undefined' ? self : this, function (Scoring) {

  /* ───────── Année scolaire (de septembre à août) ───────── */
  function schoolYear(dateKey) {
    var d = Scoring.parseKey(dateKey); if (!d) return null;
    var y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
    var start = m >= 9 ? y : y - 1;
    return start + '-' + (start + 1);
  }
  /** Année d'une semaine ISO : celle de son jeudi (règle ISO), donc sans ambiguïté en fin d'août / début de septembre. */
  function schoolYearOfWeek(weekId) {
    var s = Scoring.weekStart(weekId); if (!s) return null;
    return schoolYear(Scoring.dateKey(Scoring.addDays(s, 3)));
  }
  function currentSchoolYear(now) { return schoolYear(Scoring.dateKey(now || new Date())); }
  function isSchoolYear(y) { return /^(\d{4})-(\d{4})$/.test(y || '') && Number(y.slice(5)) === Number(y.slice(0, 4)) + 1; }
  function yearBounds(year) {
    if (!isSchoolYear(year)) return null;
    var a = Number(year.slice(0, 4));
    return { from: a + '-09-01', to: (a + 1) + '-08-31' };
  }
  /** Semaines (identifiants ISO) dont le jeudi tombe dans l'année scolaire, de la plus ancienne à la plus récente. */
  function weeksOfYear(year) {
    var b = yearBounds(year); if (!b) return [];
    var out = [], d = Scoring.parseKey(b.from), end = Scoring.parseKey(b.to), seen = {};
    for (; d <= end; d = Scoring.addDays(d, 1)) {
      var w = Scoring.weekId(d);
      if (!seen[w] && schoolYearOfWeek(w) === year) { seen[w] = true; out.push(w); }
    }
    return out;
  }
  /** Années proposées : celles qui contiennent des dates connues, l'année en cours toujours incluse, la plus récente d'abord. */
  function yearsFrom(dateKeys, now) {
    var set = {}; (dateKeys || []).forEach(function (k) { var y = schoolYear(k); if (y) set[y] = true; });
    set[currentSchoolYear(now)] = true;
    return Object.keys(set).sort().reverse();
  }

  /* ───────── Statistiques ───────── */
  /**
   * evals   : évaluations { classeId, date, status, scores, cycle }
   * classes : [{ id, nom, cycle }]
   * config  : critères, ou fonction (évaluation → critères de la version utilisée)
   * weeks   : identifiants de semaines à considérer
   */
  function statsFor(evals, classes, config, weeks) {
    evals = evals || []; classes = classes || []; weeks = weeks || [];
    var perWeek = [], byClass = {};
    classes.forEach(function (c) { byClass[c.id] = { id: c.id, nom: c.nom, cycle: c.cycle || '', sum: 0, weeks: 0, days: 0 }; });
    weeks.forEach(function (w) {
      var rows = Scoring.rankWeek(classes, evals, w, config).filter(function (r) { return r.average !== null; });
      if (!rows.length) return;
      var avgOf = function (cycle) {
        var l = rows.filter(function (r) { return r.cycle === cycle; });
        return l.length ? Scoring.round2(l.reduce(function (a, r) { return a + r.average; }, 0) / l.length) : null;
      };
      perWeek.push({ weekId: w, college: avgOf('college'), lycee: avgOf('lycee'), classes: rows.length, days: rows.reduce(function (a, r) { return a + r.days; }, 0) });
      rows.forEach(function (r) { var c = byClass[r.classeId]; if (c) { c.sum += r.average; c.weeks++; c.days += r.days; } });
    });
    var perClass = Object.keys(byClass).map(function (k) {
      var c = byClass[k];
      return { id: c.id, nom: c.nom, cycle: c.cycle, average: c.weeks ? Scoring.round2(c.sum / c.weeks) : null, weeks: c.weeks, days: c.days };
    }).sort(function (a, b) {
      if (a.average === null && b.average === null) return a.nom.localeCompare(b.nom, 'fr');
      if (a.average === null) return 1; if (b.average === null) return -1;
      return b.average - a.average || a.nom.localeCompare(b.nom, 'fr');
    });
    var weekSet = {}; weeks.forEach(function (w) { weekSet[w] = true; });
    var inScope = evals.filter(function (e) { return weekSet[Scoring.weekId(Scoring.parseKey(e.date) || new Date(0))]; });
    var complete = inScope.filter(function (e) { return e.status === 'validee' && Scoring.isCompleteDay(e.scores); });
    var expected = classes.length * 5 * perWeek.length;
    return {
      perWeek: perWeek, perClass: perClass,
      totals: {
        classes: classes.length, classesEvaluated: perClass.filter(function (c) { return c.weeks > 0; }).length, weeksWithData: perWeek.length,
        validatedDays: complete.length,
        byStatus: { brouillon: count(inScope, 'brouillon'), soumise: count(inScope, 'soumise'), validee: count(inScope, 'validee') },
        // taux de couverture : journées validées complètes / journées attendues (5 jours × classes × semaines avec données)
        coverage: expected ? Math.round((complete.length / expected) * 100) : null
      }
    };
  }
  function count(list, status) { return list.filter(function (e) { return e.status === status; }).length; }

  /** Répartition par statut d'une liste d'objets ({status}) → { statut: n }. */
  function tally(list, key) {
    var out = {}; (list || []).forEach(function (x) { var k = x && x[key || 'status']; if (k) out[k] = (out[k] || 0) + 1; });
    return out;
  }

  /* ───────── Archives ───────── */
  /**
   * Instantané d'une année scolaire (agrégats par classe uniquement : jamais de note individuelle d'élève).
   * src : { evals, classes, config, ambassadors, reports, initiatives, media }
   */
  function buildArchive(year, src) {
    var weeks = weeksOfYear(year), b = yearBounds(year); if (!b) return null;
    var inYear = function (w) { return weeks.indexOf(w) >= 0; };
    var rankedWeeks = [];
    weeks.forEach(function (w) {
      var rows = Scoring.rankWeek(src.classes || [], src.evals || [], w, src.config).filter(function (r) { return r.average !== null; });
      if (rows.length) rankedWeeks.push({ weekId: w, rows: rows.map(function (r) { return { rank: r.rank, classe: r.classe, cycle: r.cycle, average: r.average, days: r.days }; }) });
    });
    var amb = (src.ambassadors || []).filter(function (a) { return inYear(a.weekId); })
      .map(function (a) { return { weekId: a.weekId, cycle: a.cycle, classe: a.classeNom }; })
      .sort(function (a, b) { return a.weekId.localeCompare(b.weekId) || String(a.cycle).localeCompare(b.cycle); });
    var reports = (src.reports || []).filter(function (r) { return inYear(r.weekId); }).map(function (r) { return { weekId: r.weekId, cycle: r.cycle, classe: r.classeNom, status: r.status }; });
    var initiatives = (src.initiatives || []).filter(function (i) { var t = toDateKey(i.createdAt); return t && t >= b.from && t <= b.to; }).map(function (i) { return { title: i.title, status: i.status, cycle: i.cycle }; });
    var media = (src.media || []).filter(function (m) { var t = toDateKey(m.createdAt); return t && t >= b.from && t <= b.to; });
    var validatedDays = (src.evals || []).filter(function (e) { return e.date >= b.from && e.date <= b.to && e.status === 'validee'; }).length;
    return {
      year: year, from: b.from, to: b.to,
      summary: {
        weeksWithRanking: rankedWeeks.length, validatedDays: validatedDays, classes: (src.classes || []).length,
        ambassadorDesignations: amb.length, reports: reports.length, reportsValidated: reports.filter(function (r) { return r.status === 'valide' || r.status === 'archive'; }).length,
        initiatives: initiatives.length, initiativesDone: initiatives.filter(function (i) { return i.status === 'realisee'; }).length,
        mediaTotal: media.length, mediaPublished: media.filter(function (m) { return m.published; }).length
      },
      weeks: rankedWeeks, ambassadors: amb, reports: reports, initiatives: initiatives
    };
  }
  function toDateKey(v) {
    if (!v) return null;
    var d = v && typeof v.toDate === 'function' ? v.toDate() : (v instanceof Date ? v : new Date(v));
    return isNaN(d) ? null : Scoring.dateKey(d);
  }

  /** CSV (séparateur « ; », BOM pour Excel) du classement des semaines d'une archive : agrégats par classe. */
  function archiveCsv(archive) {
    var cell = function (v) { v = String(v == null ? '' : v); return /[";\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['Semaine', 'Rang', 'Classe', 'Cycle', 'Moyenne', 'Journées évaluées'].join(';')];
    (archive.weeks || []).forEach(function (w) { w.rows.forEach(function (r) { lines.push([w.weekId, r.rank, r.classe, r.cycle, String(r.average).replace('.', ','), r.days].map(cell).join(';')); }); });
    return '﻿' + lines.join('\r\n');
  }

  /* ───────── Journal d'audit (consultation) ───────── */
  function msOf(v) { if (v == null) return 0; if (typeof v === 'number') return v; if (typeof v.toMillis === 'function') return v.toMillis(); if (v instanceof Date) return v.getTime(); return 0; }
  /** Famille d'une action : « evaluation.validate » → « evaluation ». */
  function auditFamily(action) { return String(action || '').split('.')[0] || ''; }
  function auditFamilies(rows) {
    var set = {}; (rows || []).forEach(function (r) { var f = auditFamily(r.action); if (f) set[f] = true; });
    return Object.keys(set).sort();
  }
  /** f = { q (texte libre), family, role, from (AAAA-MM-JJ), to (AAAA-MM-JJ, inclus) } ; tout critère vide est ignoré. */
  function filterAudit(rows, f) {
    f = f || {};
    var q = String(f.q || '').trim().toLowerCase();
    var from = f.from ? Date.parse(f.from + 'T00:00:00Z') : null, to = f.to ? Date.parse(f.to + 'T00:00:00Z') + 86400000 : null;
    return (rows || []).filter(function (r) {
      if (f.family && auditFamily(r.action) !== f.family) return false;
      if (f.role && r.actorRole !== f.role) return false;
      var t = msOf(r.at);
      if (from !== null && t < from) return false;
      if (to !== null && t >= to) return false;
      if (q && (String(r.action) + ' ' + String(r.target) + ' ' + String(r.justification) + ' ' + String(r.actorName || '')).toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
  }
  /** CSV (« ; », BOM) du journal : date ISO, auteur, rôle, action, cible, justification (les valeurs avant/après restent dans l'application). */
  function auditCsv(rows, nameOf) {
    var cell = function (v) { v = String(v == null ? '' : v); return /[";\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    var lines = [['Date (UTC)', 'Auteur', 'Rôle', 'Action', 'Cible', 'Justification'].join(';')];
    (rows || []).forEach(function (r) {
      var t = msOf(r.at);
      lines.push([t ? new Date(t).toISOString() : '', nameOf ? nameOf(r.actorUid) : r.actorUid, r.actorRole, r.action, r.target, r.justification].map(cell).join(';'));
    });
    return '\ufeff' + lines.join('\r\n');
  }

  /* ───────── Médias ───────── */
  var MEDIA_TYPES = { 'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image', 'video/mp4': 'video', 'video/webm': 'video', 'video/quicktime': 'video' };
  var MEDIA_MAX = 25 * 1024 * 1024;
  function mediaKind(contentType) { return MEDIA_TYPES[String(contentType || '').toLowerCase()] || null; }
  /** Message d'erreur, ou null si le fichier peut être téléversé. */
  function validateMediaFile(f) {
    if (!f || !f.name) return 'Aucun fichier.';
    if (!mediaKind(f.type)) return '« ' + f.name + ' » : format non accepté (images JPEG, PNG, WebP, GIF ; vidéos MP4, WebM, MOV).';
    if (!(f.size > 0)) return '« ' + f.name + ' » est vide.';
    if (f.size > MEDIA_MAX) return '« ' + f.name + ' » dépasse 25 Mo.';
    return null;
  }
  /** Nom de fichier sûr pour Storage : sans accents ni caractères spéciaux, extension conservée. */
  function safeFileName(name) {
    var s = String(name || 'fichier').normalize('NFD').replace(/[̀-ͯ]/g, '');
    var m = s.match(/\.([A-Za-z0-9]{1,5})$/), ext = m ? '.' + m[1].toLowerCase() : '', base = (m ? s.slice(0, -m[0].length) : s);
    base = base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'fichier';
    return base + ext;
  }
  function fmtSize(n) { return n >= 1048576 ? (Math.round(n / 104857.6) / 10) + ' Mo' : Math.max(1, Math.round(n / 1024)) + ' Ko'; }

  return {
    schoolYear: schoolYear, schoolYearOfWeek: schoolYearOfWeek, currentSchoolYear: currentSchoolYear, isSchoolYear: isSchoolYear, yearBounds: yearBounds,
    weeksOfYear: weeksOfYear, yearsFrom: yearsFrom, statsFor: statsFor, tally: tally, buildArchive: buildArchive, archiveCsv: archiveCsv,
    msOf: msOf, auditFamily: auditFamily, auditFamilies: auditFamilies, filterAudit: filterAudit, auditCsv: auditCsv,
    MEDIA_TYPES: MEDIA_TYPES, MEDIA_MAX: MEDIA_MAX, mediaKind: mediaKind, validateMediaFile: validateMediaFile, safeFileName: safeFileName, fmtSize: fmtSize
  };
}));
