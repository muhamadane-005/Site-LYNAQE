/* ═══════════════════════════════════════════
   PALMARÈS — Logique pure (module testable sous Node, sans accès au navigateur ni à Firebase)

   Une FICHE de lauréat = un document de la collection Firestore « palmares » :
     { nom, classe, concours, annee, img, createdAt,
       matiere, distinction, niveau,          ← 1er prix de la fiche (champs d'origine, toujours écrits)
       distinctions: [ { distinction, matiere, niveau }, … ] }   ← présent seulement si la fiche compte 2 prix ou plus

   Compatibilité :
     · une ancienne fiche (un seul prix, champs plats) reste valable telle quelle : distinctionsOf() en tire une liste d'un prix ;
     · une fiche à un seul prix s'enregistre EXACTEMENT comme avant (aucun champ nouveau) ;
     · pour une fiche à plusieurs prix, les champs plats recopient le 1er prix : un ancien affichage montre au moins ce prix.
   Plusieurs prix d'une même fiche ne forment jamais plusieurs lauréats. De plus, les anciennes fiches séparées qui désignent
   le même élève, la même année et le même concours sont REGROUPÉES À L'AFFICHAGE (aucune donnée n'est modifiée).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LynPalmares = factory();
}(typeof self !== 'undefined' ? self : this, function () {

  var NO_YEAR = '__sans-annee';          // valeur du filtre « fiches sans année »
  var MAX_DISTINCTIONS = 20;

  var MEDAL_MAP = {
    'premier prix': 'or',  "médaille d'or": 'or',     '1er prix': 'or',
    'deuxième prix': 'arg', "médaille d'argent": 'arg', '2ème prix': 'arg', '2e prix': 'arg',
    'troisième prix': 'bro', 'médaille de bronze': 'bro', '3ème prix': 'bro', '3e prix': 'bro'
  };

  function clean(s) { return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }

  /** Clé de comparaison : sans accents, sans casse, sans ponctuation superflue. */
  function fold(s) {
    var t = clean(s).toLowerCase();
    if (t.normalize) t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return t.replace(/[^a-z0-9]+/g, ' ').trim();
  }

  /** « 2025-2026 », « 2025 / 2026 », « 2025–2026 » → « 2025/2026 » ; toute autre saisie est seulement nettoyée. */
  function yearLabel(a) {
    var t = clean(a);
    var m = /^(\d{4})\s*[\/\-–—]\s*(\d{4})$/.exec(t);
    return m ? m[1] + '/' + m[2] : t;
  }

  /** Valeur de tri d'une année (la plus récente des années citées) ; sans année : -1. */
  function yearSort(label) {
    var m = String(label || '').match(/\d{4}/g);
    return m ? Math.max.apply(null, m.map(Number)) : -1;
  }

  function medalClass(dist) {
    var d = clean(dist).toLowerCase();
    if (!d) return 'hon';
    var keys = Object.keys(MEDAL_MAP);
    for (var i = 0; i < keys.length; i++) if (d.indexOf(keys[i]) !== -1) return MEDAL_MAP[keys[i]];
    return 'hon';
  }

  function oneDist(d) {
    d = d || {};
    return { distinction: clean(d.distinction), matiere: clean(d.matiere), niveau: clean(d.niveau) };
  }

  /** Liste des prix d'un document, quelle que soit sa forme (nouvelle ou ancienne). */
  function distinctionsOf(doc) {
    doc = doc || {};
    var out = [];
    if (Array.isArray(doc.distinctions)) {
      doc.distinctions.forEach(function (d) { var x = oneDist(d); if (x.distinction) out.push(x); });
    }
    if (!out.length && clean(doc.distinction)) out.push(oneDist({ distinction: doc.distinction, matiere: doc.matiere, niveau: doc.niveau }));
    return out;
  }

  function sameDist(a, b) { return fold(a.distinction) === fold(b.distinction) && fold(a.matiere) === fold(b.matiere) && fold(a.niveau) === fold(b.niveau); }

  /** Document brut → fiche normalisée. */
  function fiche(doc) {
    doc = doc || {};
    var id = doc._id || doc.id || '';
    return {
      key: id, ids: id ? [id] : [],
      nom: clean(doc.nom), classe: clean(doc.classe), concours: clean(doc.concours),
      annee: yearLabel(doc.annee), img: clean(doc.img),
      distinctions: distinctionsOf(doc)
    };
  }

  /**
   * Liste de documents → liste de fiches publiques. L'ordre d'arrivée est conservé (la collection est triée du plus récent au plus
   * ancien) ; les documents du même élève (nom), de la même année et du même concours sont fusionnés, sans doublon de prix.
   */
  function groupFiches(docs) {
    var out = [], index = {};
    (docs || []).forEach(function (doc) {
      var f = fiche(doc);
      if (!f.distinctions.length && !f.nom) return;
      var k = f.nom ? fold(f.nom) + '|' + fold(f.annee) + '|' + fold(f.concours) : 'id:' + f.key;
      var g = index[k];
      if (!g) { index[k] = f; out.push(f); return; }
      f.ids.forEach(function (id) { if (g.ids.indexOf(id) === -1) g.ids.push(id); });
      if (!g.img && f.img) g.img = f.img;
      if (!g.classe && f.classe) g.classe = f.classe;
      f.distinctions.forEach(function (d) { if (!g.distinctions.some(function (x) { return sameDist(x, d); })) g.distinctions.push(d); });
    });
    return out;
  }

  /** Années réellement présentes, de la plus récente à la plus ancienne ; « undated » = des fiches n'ont pas d'année. */
  function years(fiches) {
    var seen = {}, list = [], undated = false;
    (fiches || []).forEach(function (f) {
      if (!f.annee) { undated = true; return; }
      if (!seen[f.annee]) { seen[f.annee] = 1; list.push(f.annee); }
    });
    list.sort(function (a, b) { return (yearSort(b) - yearSort(a)) || (a < b ? 1 : a > b ? -1 : 0); });
    return { list: list, undated: undated };
  }

  function concoursList(fiches) {
    var seen = {}, list = [];
    (fiches || []).forEach(function (f) { if (f.concours && !seen[f.concours]) { seen[f.concours] = 1; list.push(f.concours); } });
    return list;
  }

  /** Filtre : year '' = toutes les années ; NO_YEAR = fiches sans année ; concours '' = tous. */
  function filter(fiches, opt) {
    opt = opt || {};
    return (fiches || []).filter(function (f) {
      if (opt.year === NO_YEAR) { if (f.annee) return false; }
      else if (opt.year && f.annee !== opt.year) return false;
      if (opt.concours && f.concours !== opt.concours) return false;
      return true;
    });
  }

  /** Regroupe des fiches par année (ordre : années décroissantes, puis « sans année »). */
  function byYear(fiches) {
    var y = years(fiches), out = [];
    y.list.forEach(function (a) { out.push({ annee: a, fiches: fiches.filter(function (f) { return f.annee === a; }) }); });
    if (y.undated) out.push({ annee: '', fiches: fiches.filter(function (f) { return !f.annee; }) });
    return out;
  }

  /** { laureats, distinctions } : un lauréat par fiche regroupée, quel que soit son nombre de prix. */
  function count(docs) {
    var g = groupFiches(docs);
    return { laureats: g.length, distinctions: g.reduce(function (n, f) { return n + f.distinctions.length; }, 0) };
  }

  /** Initiales pour l'emplacement de remplacement de la photo. */
  function initials(nom) {
    var p = clean(nom).split(' ').filter(Boolean);
    if (!p.length) return '';
    var a = p[0].charAt(0), b = p.length > 1 ? p[p.length - 1].charAt(0) : '';
    return (a + b).toUpperCase();
  }

  /**
   * Champs « prix » à enregistrer pour une liste de prix : les champs d'origine recopient le 1er prix ; le tableau n'existe qu'à partir de 2 prix
   * (null = à supprimer du document lors d'une modification).
   */
  function distinctionFields(list) {
    var d = (list || []).map(oneDist).filter(function (x) { return x.distinction; });
    var first = d[0] || oneDist({});
    return { distinction: first.distinction, matiere: first.matiere, niveau: first.niveau, distinctions: d.length > 1 ? d : null };
  }

  /** Contrôle du formulaire du Superadministrateur. Retourne { ok, error }. */
  function validate(form) {
    form = form || {};
    if (!clean(form.nom)) return { ok: false, error: 'Le nom de l’élève est obligatoire' };
    if (!clean(form.concours)) return { ok: false, error: 'Le concours est obligatoire' };
    var rows = (form.distinctions || []);
    if (!rows.length) return { ok: false, error: 'Ajoutez au moins un prix' };
    if (rows.length > MAX_DISTINCTIONS) return { ok: false, error: 'Vingt prix au maximum par fiche' };
    for (var i = 0; i < rows.length; i++) if (!clean(rows[i].distinction)) return { ok: false, error: 'Le prix n° ' + (i + 1) + ' n’a pas d’intitulé' };
    var seen = [];
    for (var j = 0; j < rows.length; j++) {
      var r = oneDist(rows[j]);
      if (seen.some(function (x) { return sameDist(x, r); })) return { ok: false, error: 'Le prix n° ' + (j + 1) + ' est déjà saisi (même intitulé, même matière)' };
      seen.push(r);
    }
    return { ok: true, error: '' };
  }

  return {
    NO_YEAR: NO_YEAR, MAX_DISTINCTIONS: MAX_DISTINCTIONS,
    clean: clean, fold: fold, yearLabel: yearLabel, yearSort: yearSort, medalClass: medalClass,
    distinctionsOf: distinctionsOf, fiche: fiche, groupFiches: groupFiches, years: years, concoursList: concoursList,
    filter: filter, byYear: byYear, count: count, initials: initials, distinctionFields: distinctionFields, validate: validate
  };
}));
