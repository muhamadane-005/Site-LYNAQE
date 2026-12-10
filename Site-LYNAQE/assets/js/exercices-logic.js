/* ═══════════════════════════════════════════
   EXERCICES, DEVOIRS ET GTD — règles métier PURES (testables sous Node, sans Firebase ni DOM).

   Principe fondamental du module : la plateforme DISTRIBUE, CONSULTE, ORGANISE et ARCHIVE les exercices.
   Les élèves travaillent sur papier et remettent leurs travaux aux professeurs : il n'existe ici AUCUNE remise
   numérique, AUCUN suivi de copies, AUCUNE note. Ce module est indépendant de « Notes et évaluations ».

   Ces fonctions décident de ce qu'on AFFICHE ; les mêmes règles de ciblage et de visibilité sont imposées par
   firestore.rules (tests/rules/exercices.rules.test.js) : l'interface ne protège rien à elle seule.
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Exo = factory();
}(typeof self !== 'undefined' ? self : this, function () {

  var STATUTS = { brouillon: 'Brouillon', programme: 'Programmé', publie: 'Publié', archive: 'Archivé' };
  var TYPES = { classe: 'Exercice de classe', gtd: 'Exercice GTD' };
  var MIME_OK = {
    'application/pdf': 'pdf', 'application/msword': 'word',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'word',
    'image/jpeg': 'image', 'image/png': 'image', 'image/webp': 'image', 'image/gif': 'image'
  };
  var FILE_MAX = 15 * 1024 * 1024, FILES_MAX = 8;

  /* ───────── Texte ───────── */
  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
  function fold(s) { return clean(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); }

  /* ───────── Niveau scolaire, série, classe d'un élève ───────── */
  var NIVEAUX_ORDRE = ['Collège', 'Seconde', 'Première', 'Terminale'];

  /**
   * Niveau scolaire d'une classe, déduit du TEXTE de la classe (champ libre : « Terminale S2 », « Première S1C »,
   * « 5M1 A »…) ; à défaut, du champ « niveau » existant (« Collège » ou « Lycée »). Retourne '' si indéterminé :
   * jamais de valeur inventée — l'administration complète alors le niveau dans la fiche de l'élève.
   */
  function niveauScolaire(classe, niveau) {
    var c = fold(classe), n = fold(niveau);
    if (/\b(terminale|tle|term)\b/.test(c)) return 'Terminale';
    if (/\b(premiere|1ere|1re|1ère)\b/.test(c) || /^1(ere|re)\b/.test(c)) return 'Première';
    if (/\b(seconde|2nde|2nd|2de)\b/.test(c)) return 'Seconde';
    if (n === 'college') return 'Collège';
    if (/^[3-6]\s?(e|eme|m)?\d*\b/.test(c) && !/\bs[0-9]/.test(c)) return 'Collège'; // 6e, 5e, 4e, 3e, « 5M1 A »
    return '';
  }

  /** Clés de ciblage d'un exercice. Une clé = un « type:valeur » ; la règle serveur teste leur présence. */
  function keyClasse(classe) { return 'classe:' + clean(classe); }
  function keyGtd(niveau, serie) { return 'gtd:' + clean(niveau) + '|' + (clean(serie) || '*'); }
  function keysForClasses(classes) { return uniq((classes || []).map(clean).filter(Boolean).map(keyClasse)); }
  function keysForGtd(niveau, serie) { return niveau ? [keyGtd(niveau, serie)] : []; }
  /** Clés d'un élève : celles qu'il peut recevoir (classe ; GTD de sa série ; GTD « toutes séries » de son niveau). */
  function studentKeys(s) {
    s = s || {};
    var niv = clean(s.niveauScolaire), serie = clean(s.serie), out = { classe: [], gtd: [] };
    if (clean(s.classe)) out.classe.push(keyClasse(s.classe));
    if (niv) { out.gtd.push('gtd:' + niv + '|*'); if (serie) out.gtd.push('gtd:' + niv + '|' + serie); }
    return out;
  }
  function uniq(a) { var seen = {}; return a.filter(function (x) { if (seen[x]) return false; seen[x] = true; return true; }); }

  /* ───────── Dates ───────── */
  function toMs(v) {
    if (v == null) return 0;
    if (typeof v === 'number') return v;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (v instanceof Date) return v.getTime();
    return 0;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  /** AAAA-MM-JJ en heure locale de l'appareil. */
  function dayKey(d) { d = d instanceof Date ? d : new Date(d); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDayKey(k) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(k || ''); if (!m) return null; var d = new Date(+m[1], +m[2] - 1, +m[3]); return d.getFullYear() === +m[1] && d.getMonth() === +m[2] - 1 && d.getDate() === +m[3] ? d : null; }
  function isDayKey(k) { return !!parseDayKey(k); }
  /** Semaine du lundi au dimanche contenant la date : { from, to } (clés AAAA-MM-JJ). */
  function weekRange(d) {
    d = d instanceof Date ? d : new Date(d);
    var x = new Date(d.getFullYear(), d.getMonth(), d.getDate()), wd = (x.getDay() + 6) % 7; // lundi = 0
    var a = new Date(x); a.setDate(x.getDate() - wd); var b = new Date(a); b.setDate(a.getDate() + 6);
    return { from: dayKey(a), to: dayKey(b) };
  }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function fmtDay(k) { var d = parseDayKey(k); return d ? (d.getDate() === 1 ? '1er' : d.getDate()) + ' ' + MOIS[d.getMonth()] : (k || ''); }
  function fmtDayLong(k) { var d = parseDayKey(k); return d ? ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][d.getDay()] + ' ' + fmtDay(k) + ' ' + d.getFullYear() : (k || ''); }
  function fmtWeek(r) { return 'du ' + fmtDay(r.from) + ' au ' + fmtDay(r.to); }

  /* ───────── Statuts ───────── */
  /**
   * Statut EFFECTIF à un instant donné : un exercice « programmé » dont l'heure de publication est passée est
   * publié, sans intervention de personne (le serveur applique la même règle à la lecture : publishAt <= heure serveur).
   */
  function effectiveStatus(ex, nowMs) {
    var st = ex && ex.status;
    if (st === 'programme' && toMs(ex.publishAt) <= nowMs) return 'publie';
    return st || 'brouillon';
  }
  /** Visible par un élève : jamais un brouillon ; publication échue ; ciblage conforme à ses affectations. */
  function visibleToStudent(ex, student, nowMs) {
    if (!ex || ['programme', 'publie', 'archive'].indexOf(ex.status) < 0) return false;
    if (toMs(ex.publishAt) > nowMs) return false;
    var keys = studentKeys(student), want = ex.cibleKeys || [];
    return keys.classe.concat(keys.gtd).some(function (k) { return want.indexOf(k) >= 0; });
  }

  /* ───────── Validation ───────── */
  /**
   * f = { type, titre, consignes, matiere, chapitre, classes[], niveau, serie, seanceDate, publishAtMs, dateRealisation, mode }
   * mode : 'brouillon' ne demande presque rien ; 'programme'/'publie' exigent un exercice complet.
   * ctx = { series: { niveau: [séries existantes] } } (configuration réelle, jamais codée en dur).
   */
  function validate(f, ctx) {
    var e = [], full = f.mode !== 'brouillon';
    if (!clean(f.titre)) e.push('Le titre est obligatoire.');
    if (clean(f.titre).length > 150) e.push('Le titre dépasse 150 caractères.');
    if (String(f.consignes || '').length > 8000) e.push('Les consignes dépassent 8 000 caractères.');
    if (full) {
      if (!clean(f.consignes)) e.push('Les consignes sont obligatoires pour publier.');
      if (!clean(f.matiere)) e.push('La matière est obligatoire.');
    }
    if (f.type === 'classe') {
      if (full && !(f.classes && f.classes.length)) e.push('Choisissez au moins une classe destinataire.');
      if (f.dateRealisation && !isDayKey(f.dateRealisation)) e.push('La date prévue de réalisation est invalide.');
    } else if (f.type === 'gtd') {
      if (full && !clean(f.niveau)) e.push('Choisissez le niveau concerné.');
      var series = ctx && ctx.series && ctx.series[f.niveau] || [];
      if (full && f.niveau && series.length && !clean(f.serie)) e.push('Choisissez la série (ou « Toutes les séries »).');
      if (f.serie && f.serie !== '*' && series.length && series.indexOf(f.serie) < 0) e.push('Cette série n’existe pas pour ce niveau.');
      if (full && !isDayKey(f.seanceDate)) e.push('La date de la séance GTD est obligatoire.');
      if (f.seanceDate && !isDayKey(f.seanceDate)) e.push('La date de la séance GTD est invalide.');
    } else e.push('Type d’exercice inconnu.');
    if (f.mode === 'programme') {
      if (!(f.publishAtMs > 0)) e.push('La date et l’heure de publication sont obligatoires pour programmer.');
      else if (f.publishAtMs <= (f.nowMs || Date.now())) e.push('La publication programmée doit être dans le futur (sinon, publiez immédiatement).');
    }
    if (f.type === 'gtd' && isDayKey(f.seanceDate) && f.publishAtMs > 0 && f.mode === 'programme') {
      var end = parseDayKey(f.seanceDate); end.setDate(end.getDate() + 1);
      if (f.publishAtMs >= end.getTime()) e.push('La publication doit précéder la fin du jour de la séance.');
    }
    return e;
  }
  function validateFile(f) {
    if (!f || !f.name) return 'Aucun fichier.';
    if (!MIME_OK[String(f.type || '').toLowerCase()]) return '« ' + f.name + ' » : format non accepté (PDF, Word, images JPEG/PNG/WebP/GIF).';
    if (!(f.size > 0)) return '« ' + f.name + ' » est vide.';
    if (f.size > FILE_MAX) return '« ' + f.name + ' » dépasse 15 Mo.';
    return null;
  }
  function fileKind(contentType) { return MIME_OK[String(contentType || '').toLowerCase()] || null; }
  function safeFileName(name) {
    var s = String(name || 'document').normalize('NFD').replace(/[̀-ͯ]/g, '');
    var m = s.match(/\.([A-Za-z0-9]{1,5})$/), ext = m ? '.' + m[1].toLowerCase() : '', base = m ? s.slice(0, -m[0].length) : s;
    return (base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '').slice(0, 60) || 'document') + ext;
  }

  /* ───────── Affichage côté élève ───────── */
  /**
   * Séances GTD classées : « semaine » (la semaine en cours), « prochaines » (après), « anciennes » (avant).
   * Chaque liste est triée : prochaines et semaine par date de séance croissante, anciennes par date décroissante.
   */
  function gtdSections(list, now) {
    var wk = weekRange(now || new Date()), out = { semaine: [], prochaines: [], anciennes: [] };
    (list || []).forEach(function (x) {
      var d = x.seanceDate || '';
      if (d >= wk.from && d <= wk.to) out.semaine.push(x); else if (d > wk.to) out.prochaines.push(x); else out.anciennes.push(x);
    });
    var asc = function (a, b) { return String(a.seanceDate).localeCompare(b.seanceDate) || String(a.seanceHeure || '').localeCompare(b.seanceHeure || ''); };
    out.semaine.sort(asc); out.prochaines.sort(asc); out.anciennes.sort(function (a, b) { return asc(b, a); });
    return out;
  }
  /**
   * « Mon programme de travail » : exercices de classe (date de réalisation dans la semaine ; à défaut, publiés
   * dans la semaine) et séances GTD de la semaine. Aucune saisie : tout vient des publications existantes.
   */
  function programme(list, now) {
    var wk = weekRange(now || new Date()), cls = [], gtd = [];
    (list || []).forEach(function (x) {
      if (x.status === 'archive') return;
      if (x.type === 'gtd') { if (x.seanceDate >= wk.from && x.seanceDate <= wk.to) gtd.push(x); }
      else {
        var k = x.dateRealisation || (toMs(x.publishAt) ? dayKey(new Date(toMs(x.publishAt))) : '');
        if (k >= wk.from && k <= wk.to) cls.push(x);
      }
    });
    cls.sort(function (a, b) { return String(a.dateRealisation || '').localeCompare(b.dateRealisation || '') || String(a.matiere).localeCompare(b.matiere, 'fr'); });
    gtd.sort(function (a, b) { return String(a.seanceDate).localeCompare(b.seanceDate) || String(a.matiere).localeCompare(b.matiere, 'fr'); });
    return { range: wk, label: fmtWeek(wk), classe: cls, gtd: gtd };
  }
  /** Filtres de l'élève : matière, professeur, chapitre (texte), période, favoris, recherche libre. */
  function applyFilters(list, f, favoris) {
    f = f || {}; var q = fold(f.q);
    return (list || []).filter(function (x) {
      if (f.matiere && x.matiere !== f.matiere) return false;
      if (f.prof && x.profNom !== f.prof) return false;
      if (f.chapitre && fold(x.chapitre).indexOf(fold(f.chapitre)) < 0) return false;
      if (f.favoris && (favoris || []).indexOf(x._id) < 0) return false;
      var t = toMs(x.publishAt);
      if (f.from && t < Date.parse(f.from + 'T00:00:00')) return false;
      if (f.to && t >= Date.parse(f.to + 'T00:00:00') + 86400000) return false;
      if (q && fold([x.titre, x.consignes, x.matiere, x.chapitre, x.profNom, x.infos].join(' ')).indexOf(q) < 0) return false;
      return true;
    });
  }
  function distinct(list, key) { return uniq((list || []).map(function (x) { return x[key]; }).filter(Boolean)).sort(function (a, b) { return String(a).localeCompare(b, 'fr'); }); }

  /* ───────── Notifications (flux calculé : rien n'est écrit pour un tiers) ───────── */
  var FEED_WINDOW = 30 * 24 * 3600 * 1000, FEED_MAX = 40;
  /**
   * Nouveautés d'un élève : publication (au moment où la publication est échue) ou modification après publication.
   * `modifiedAt` n'est renseigné par le professeur que pour une modification d'un exercice DÉJÀ visible.
   */
  function feed(list, lastSeenMs, nowMs) {
    var now = nowMs == null ? Date.now() : nowMs, seen = lastSeenMs == null ? null : lastSeenMs;
    return (list || []).map(function (x) {
      var pub = toMs(x.publishAt), mod = toMs(x.modifiedAt), modified = mod > pub;
      var at = modified ? mod : pub;
      return { id: x._id, kind: modified ? 'modification' : 'publication', type: x.type, at: at, isNew: seen == null ? false : at > seen,
        titre: x.titre, matiere: x.matiere, profNom: x.profNom, seanceDate: x.seanceDate || '', dateRealisation: x.dateRealisation || '' };
    }).filter(function (n) { return n.at > 0 && n.at <= now && n.at >= now - FEED_WINDOW; })
      .sort(function (a, b) { return b.at - a.at; }).slice(0, FEED_MAX);
  }
  function feedText(n) {
    var when = n.type === 'gtd' && n.seanceDate ? ' — séance du ' + fmtDay(n.seanceDate) : (n.dateRealisation ? ' — à faire pour le ' + fmtDay(n.dateRealisation) : '');
    return (n.kind === 'modification' ? 'Exercice modifié' : (n.type === 'gtd' ? 'Nouvel exercice GTD' : 'Nouvel exercice')) + ' · ' + clean(n.matiere) + ' · ' + clean(n.titre) + when + ' · ' + clean(n.profNom);
  }

  /* ───────── Niveaux, séries et classes réels (à partir des élèves enregistrés) ───────── */
  /**
   * Configuration « scolarité » : uniquement ce qui existe réellement chez les élèves actifs.
   * { niveaux: [{ nom, series: [..] }], classes: [..], sansNiveau: [élèves dont le niveau reste indéterminé] }
   */
  function buildScolarite(students) {
    var niv = {}, classes = {}, sans = [];
    (students || []).forEach(function (s) {
      if (s.actif === false) return;
      var n = clean(s.niveauScolaire) || niveauScolaire(s.classe, s.niveau);
      if (clean(s.classe)) classes[clean(s.classe)] = true;
      if (!n) { sans.push(s); return; }
      niv[n] = niv[n] || {};
      if (clean(s.serie)) niv[n][clean(s.serie)] = true;
    });
    var names = Object.keys(niv).sort(function (a, b) { var i = NIVEAUX_ORDRE.indexOf(a), j = NIVEAUX_ORDRE.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || a.localeCompare(b, 'fr'); });
    return {
      niveaux: names.map(function (n) { return { nom: n, series: Object.keys(niv[n]).sort() }; }),
      classes: Object.keys(classes).sort(function (a, b) { return a.localeCompare(b, 'fr'); }),
      sansNiveau: sans
    };
  }

  return {
    STATUTS: STATUTS, TYPES: TYPES, NIVEAUX_ORDRE: NIVEAUX_ORDRE, FILE_MAX: FILE_MAX, FILES_MAX: FILES_MAX, FEED_WINDOW: FEED_WINDOW,
    clean: clean, fold: fold, niveauScolaire: niveauScolaire, keyClasse: keyClasse, keyGtd: keyGtd, keysForClasses: keysForClasses, keysForGtd: keysForGtd, studentKeys: studentKeys,
    toMs: toMs, dayKey: dayKey, parseDayKey: parseDayKey, isDayKey: isDayKey, weekRange: weekRange, fmtDay: fmtDay, fmtDayLong: fmtDayLong, fmtWeek: fmtWeek,
    effectiveStatus: effectiveStatus, visibleToStudent: visibleToStudent, validate: validate, validateFile: validateFile, fileKind: fileKind, safeFileName: safeFileName,
    gtdSections: gtdSections, programme: programme, applyFilters: applyFilters, distinct: distinct, feed: feed, feedText: feedText, buildScolarite: buildScolarite
  };
}));
