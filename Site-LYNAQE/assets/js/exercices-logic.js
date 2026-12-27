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
      if (isMatiereFA(f.matiere) && (f.classes || []).some(function (c) { return !isFA(c); })) e.push('Les matières LLA et CAI ne s’enseignent que dans les classes FA : retirez les classes ordinaires.');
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

  /* ───────── Classes « FA » et matières LLA / CAI ─────────
     Une classe « FA » est un regroupement pédagogique commun aux autres classes de son niveau. Pour toutes les matières SAUF LLA et CAI, un professeur
     travaille dans les classes ordinaires de son niveau et dans les regroupements FA, selon ses affectations. Les matières LLA et CAI ne s'enseignent
     que dans les classes FA : leurs professeurs ne voient et ne choisissent que des classes FA. Les classes sont reconnues d'après leur NOM (champ libre
     déjà utilisé partout) : rien n'est créé ni déplacé. */
  function isFA(classe) { return /(^|[^a-z0-9])fa\d*($|[^a-z0-9])/.test(fold(classe)); }
  function isMatiereFA(matiere) { return /(^|[^a-z0-9])(lla|cai)($|[^a-z0-9])/.test(fold(matiere).replace(/\./g, '')); }
  /** Professeur dont TOUTES les matières sont LLA ou CAI : il n'a accès qu'aux classes FA. (Un professeur qui enseigne aussi une autre matière garde ses classes ;
      la restriction s'applique alors matière par matière, voir classesPourMatiere.) */
  function faOnlyProf(matieres) { var m = (matieres || []).map(clean).filter(Boolean); return m.length > 0 && m.every(isMatiereFA); }
  function classesVisibles(classes, matieres) { return (classes || []).filter(function (c) { return !faOnlyProf(matieres) || isFA(c); }); }
  function classesPourMatiere(classes, matiere) { return (classes || []).filter(function (c) { return !isMatiereFA(matiere) || isFA(c); }); }
  /** Classes non-FA qui ne peuvent pas être affectées à ce professeur (liste vide = affectation conforme). */
  function classesInterdites(classes, matieres) { return faOnlyProf(matieres) ? (classes || []).map(clean).filter(function (c) { return c && !isFA(c); }) : []; }

  /* ───────── Arbre niveaux → séries → classes (panneau « Niveaux, séries, classes ») ─────────
     Calculé UNIQUEMENT à partir des fiches élèves réelles : effectifs = élèves actifs de la classe (students.classe), sans doublon ni déplacement. */
  function sexeOf(s) {
    var v = fold(s && (s.sexe != null && s.sexe !== '' ? s.sexe : s && s.genre));
    if (/^(m|h|g|masculin|homme|garcon)$/.test(v)) return 'M';
    if (/^(f|feminin|femme|fille)$/.test(v)) return 'F';
    return '';
  }
  function modeOf(list) { var n = {}, best = '', max = 0; list.forEach(function (x) { if (!x) return; n[x] = (n[x] || 0) + 1; if (n[x] > max) { max = n[x]; best = x; } }); return best; }
  function sortFr(a, b) { return String(a).localeCompare(String(b), 'fr', { numeric: true }); }
  function nomEleve(s) { return (clean(s.nom) + ' ' + clean(s.prenom)).trim(); }
  function buildClasseTree(students) {
    var byClass = {}, sansClasse = 0;
    (students || []).forEach(function (s) {
      var nom = clean(s.classe);
      if (!nom) { if (s.actif !== false) sansClasse++; return; }
      (byClass[nom] = byClass[nom] || []).push(s);
    });
    var classes = {};
    Object.keys(byClass).sort(sortFr).forEach(function (nom) {
      var all = byClass[nom], actifs = all.filter(function (s) { return s.actif !== false; }), base = actifs.length ? actifs : all;
      var niveau = modeOf(base.map(function (s) { return clean(s.niveauScolaire) || niveauScolaire(s.classe, s.niveau); })) || niveauScolaire(nom, '');
      var series = uniq(actifs.map(function (s) { return clean(s.serie); }).filter(Boolean)).sort(sortFr);
      var g = 0, f = 0; actifs.forEach(function (s) { var x = sexeOf(s); if (x === 'M') g++; else if (x === 'F') f++; });
      classes[nom] = {
        nom: nom, niveau: niveau, series: series, fa: isFA(nom), effectif: actifs.length, desactives: all.length - actifs.length,
        garcons: g, filles: f, sexeInconnu: actifs.length - g - f, sexeRenseigne: g + f > 0,
        annees: uniq(actifs.map(function (s) { return clean(s.anneeScolaire); }).filter(Boolean)).sort(sortFr),
        eleves: actifs.slice().sort(function (a, b) { return sortFr(nomEleve(a), nomEleve(b)); }).map(function (s) {
          return { uid: s.uid || '', nom: clean(s.nom), prenom: clean(s.prenom), matricule: clean(s.matricule), serie: clean(s.serie), email: clean(s.email), sexe: sexeOf(s), anneeScolaire: clean(s.anneeScolaire) };
        })
      };
    });
    var niv = {}, sansNiveau = [];
    Object.keys(classes).forEach(function (nom) {
      var c = classes[nom]; if (!c.effectif && !c.desactives) return;
      if (!c.niveau) { sansNiveau.push(nom); return; }
      var n = niv[c.niveau] = niv[c.niveau] || { nom: c.niveau, groupes: {}, fa: [], classes: [], effectif: 0 };
      n.classes.push(nom); n.effectif += c.effectif;
      if (c.fa) { n.fa.push(nom); return; }
      var keys = c.series.length ? c.series : [''];
      keys.forEach(function (k) { var gr = n.groupes[k] = n.groupes[k] || { nom: k, classes: [], effectif: 0 }; gr.classes.push(nom); });
    });
    // effectif d'une série = élèves de cette série dans les classes ordinaires du niveau (chaque élève compté une seule fois)
    Object.keys(niv).forEach(function (nn) {
      var n = niv[nn];
      Object.keys(n.groupes).forEach(function (k) {
        n.groupes[k].effectif = n.groupes[k].classes.reduce(function (t, cn) { return t + (classes[cn].series.length ? classes[cn].eleves.filter(function (e) { return e.serie === k; }).length : classes[cn].effectif); }, 0);
      });
    });
    var names = Object.keys(niv).sort(function (a, b) { var i = NIVEAUX_ORDRE.indexOf(a), j = NIVEAUX_ORDRE.indexOf(b); return (i < 0 ? 99 : i) - (j < 0 ? 99 : j) || sortFr(a, b); });
    return {
      niveaux: names.map(function (nn) {
        var n = niv[nn], keys = Object.keys(n.groupes).sort(function (a, b) { return a === '' ? 1 : b === '' ? -1 : sortFr(a, b); });
        return { nom: nn, effectif: n.effectif, nbClasses: n.classes.length, nbSeries: keys.filter(Boolean).length, fa: n.fa.sort(sortFr),
          ordinaires: n.classes.filter(function (c) { return !classes[c].fa; }).sort(sortFr),
          series: keys.map(function (k) { return { nom: k, effectif: n.groupes[k].effectif, classes: n.groupes[k].classes.sort(sortFr) }; }) };
      }),
      classes: classes, sansNiveau: sansNiveau.sort(sortFr), sansClasse: sansClasse
    };
  }

  return {
    STATUTS: STATUTS, TYPES: TYPES, NIVEAUX_ORDRE: NIVEAUX_ORDRE, FILE_MAX: FILE_MAX, FILES_MAX: FILES_MAX, FEED_WINDOW: FEED_WINDOW,
    clean: clean, fold: fold, niveauScolaire: niveauScolaire, keyClasse: keyClasse, keyGtd: keyGtd, keysForClasses: keysForClasses, keysForGtd: keysForGtd, studentKeys: studentKeys,
    toMs: toMs, dayKey: dayKey, parseDayKey: parseDayKey, isDayKey: isDayKey, weekRange: weekRange, fmtDay: fmtDay, fmtDayLong: fmtDayLong, fmtWeek: fmtWeek,
    effectiveStatus: effectiveStatus, visibleToStudent: visibleToStudent, validate: validate, validateFile: validateFile, fileKind: fileKind, safeFileName: safeFileName,
    gtdSections: gtdSections, programme: programme, applyFilters: applyFilters, distinct: distinct, feed: feed, feedText: feedText, buildScolarite: buildScolarite,
    isFA: isFA, isMatiereFA: isMatiereFA, faOnlyProf: faOnlyProf, classesVisibles: classesVisibles, classesPourMatiere: classesPourMatiere, classesInterdites: classesInterdites,
    sexeOf: sexeOf, buildClasseTree: buildClasseTree
  };
}));
