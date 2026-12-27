/* ═══════════════════════════════════════════
   ASCA — Page publique « Présentation » : contenu administrable (module pur, testable sous Node)

   Le contenu de la page n'est plus écrit en dur dans public.js : il est décrit par un objet simple, enregistré dans Firestore
   (asca-presentation/publie pour les visiteurs, asca-presentation/brouillon pour le Superadministrateur ASCA) :

     contenu = { titre, sections: [ { id, titre, blocs: [ { id, type, … } ] } ] }

   Types de blocs :  paragraphe { texte }  ·  accroche { texte } (citation mise en avant)  ·  soustitre { texte }
                     liste { items: [texte] }  ·  image { url, alt, legende }  ·  bouton { libelle, lien }

   Texte : les mots entourés de ** ** sont mis en gras ; tout le reste est ÉCHAPPÉ (jamais de HTML saisi par l'utilisateur).
   CONTENU_ORIGINE reprend exactement le texte qui était dans le code : tant que rien n'est publié (première installation,
   panne de lecture), c'est lui qui est affiché — la page publique n'est jamais vide.
   La sécurité réelle est appliquée par firestore.rules / storage.rules ; ce module ne fait que normaliser, valider et rendre.
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.ASCA = root.ASCA || {}; root.ASCA.Presentation = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  var TYPES = ['paragraphe', 'accroche', 'soustitre', 'liste', 'image', 'bouton'];
  var TYPE_INFO = {
    paragraphe: { label: 'Paragraphe',            icon: 'fa-align-left',   help: 'Un paragraphe de texte.' },
    accroche:   { label: 'Phrase mise en avant',  icon: 'fa-quote-left',   help: 'Une citation ou une phrase d’accroche, en grand.' },
    soustitre:  { label: 'Sous-titre',            icon: 'fa-heading',      help: 'Un intertitre à l’intérieur de la section.' },
    liste:      { label: 'Liste à puces',         icon: 'fa-list-check',   help: 'Une liste de points (une ligne = une puce).' },
    image:      { label: 'Image',                 icon: 'fa-image',        help: 'Une illustration avec sa légende.' },
    bouton:     { label: 'Bouton',                icon: 'fa-arrow-pointer', help: 'Un bouton qui mène vers un lien.' }
  };
  var LIMITS = { titre: 160, sectionTitre: 160, texte: 4000, item: 300, items: 30, sections: 30, blocs: 30, url: 1000, legende: 300, alt: 200, libelle: 80 };

  /** Contenu publié tant que rien n'est enregistré dans Firestore : EXACTEMENT le texte d'origine de la page. */
  var CONTENU_ORIGINE = {
    titre: 'Le programme ASCA LYNAQE',
    sections: [
      { id: 'sec-intro', titre: '', blocs: [
        { id: 'b-accroche', type: 'accroche', texte: '« La citoyenneté s’organise, l’excellence se construit. »' },
        { id: 'b-asca', type: 'paragraphe', texte: '**ASCA** — Classe Ambassadrice de la Semaine à la Citoyenneté Active — concerne les élèves du collège et du lycée du LYNAQE.' },
        { id: 'b-semaine', type: 'paragraphe', texte: 'Chaque semaine, une classe est désignée comme **classe ambassadrice**. Elle reçoit des responsabilités particulières et participe activement à la promotion des valeurs citoyennes. Parallèlement, toutes les classes participent aux évaluations communes.' }
      ] },
      { id: 'sec-objectifs', titre: 'Nos objectifs', blocs: [
        { id: 'b-objectifs', type: 'liste', items: [
          'Promouvoir le civisme.', 'Améliorer la propreté de l’établissement.', 'Développer la discipline.',
          'Encourager la responsabilité collective.', 'Valoriser les initiatives des élèves.', 'Améliorer le cadre scolaire.',
          'Développer l’engagement citoyen.', 'Encourager l’excellence comportementale.'
        ] }
      ] }
    ]
  };

  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function origine() { return clone(CONTENU_ORIGINE); }
  function str(v, max) { return String(v == null ? '' : v).replace(/\r\n?/g, '\n').slice(0, max); }
  function defaultEsc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  var seqId = 0;
  /** Identifiant local d'une section ou d'un bloc (stable pendant l'édition ; sert à l'ordre et aux tests). */
  function newId(prefix) { seqId += 1; return (prefix || 'x') + '-' + Date.now().toString(36) + seqId.toString(36) + Math.random().toString(36).slice(2, 5); }

  /** Adresse d'une image : https://, http://, assets/… (jamais javascript:, data:, ni autre schéma). Retourne l'adresse ou ''. */
  function safeImage(u) {
    u = String(u == null ? '' : u).trim();
    return /^(https:\/\/|http:\/\/|assets\/|\.\/assets\/|\/assets\/)[^\s<>"']*$/i.test(u) && u.length <= LIMITS.url ? u : '';
  }
  /** Lien d'un bouton : https://, http://, adresse interne du site (#/…) ou assets/… Retourne le lien ou ''. */
  function safeLink(u) {
    u = String(u == null ? '' : u).trim();
    return /^(https:\/\/|http:\/\/|#\/|assets\/|\.\/assets\/|\/assets\/)[^\s<>"']*$/i.test(u) && u.length <= LIMITS.url ? u : '';
  }
  function isExternal(u) { return /^https?:\/\//i.test(u); }

  /** Remet en forme un bloc brut ; retourne null si le type est inconnu. */
  function normBloc(b) {
    if (!b || typeof b !== 'object' || TYPES.indexOf(b.type) < 0) return null;
    var o = { id: str(b.id, 60) || newId('b'), type: b.type };
    if (b.type === 'paragraphe' || b.type === 'accroche') o.texte = str(b.texte, LIMITS.texte);
    else if (b.type === 'soustitre') o.texte = str(b.texte, LIMITS.sectionTitre).replace(/\n+/g, ' ');
    else if (b.type === 'liste') o.items = (Array.isArray(b.items) ? b.items : []).map(function (x) { return str(x, LIMITS.item).replace(/\n+/g, ' ').trim(); }).filter(Boolean).slice(0, LIMITS.items);
    else if (b.type === 'image') { o.url = str(b.url, LIMITS.url).trim(); o.alt = str(b.alt, LIMITS.alt).replace(/\n+/g, ' '); o.legende = str(b.legende, LIMITS.legende).replace(/\n+/g, ' '); }
    else if (b.type === 'bouton') { o.libelle = str(b.libelle, LIMITS.libelle).replace(/\n+/g, ' '); o.lien = str(b.lien, LIMITS.url).trim(); }
    return o;
  }

  /** Remet en forme un contenu brut (lu dans Firestore ou saisi) : types, tailles et quantités bornés, identifiants uniques. Retourne null si ce n'est pas un contenu. */
  function normalize(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.sections)) return null;
    var seen = {};
    function uniq(id, prefix) { id = id || newId(prefix); while (seen[id]) id = newId(prefix); seen[id] = 1; return id; }
    var sections = raw.sections.slice(0, LIMITS.sections).map(function (s) {
      if (!s || typeof s !== 'object') return null;
      var blocs = (Array.isArray(s.blocs) ? s.blocs : []).slice(0, LIMITS.blocs).map(normBloc).filter(Boolean);
      blocs.forEach(function (b) { b.id = uniq(b.id, 'b'); });
      return { id: uniq(str(s.id, 60), 's'), titre: str(s.titre, LIMITS.sectionTitre).replace(/\n+/g, ' '), blocs: blocs };
    }).filter(Boolean);
    return { titre: str(raw.titre, LIMITS.titre).replace(/\n+/g, ' '), sections: sections };
  }

  /** Deux contenus sont-ils identiques (après remise en forme) ? Sert à distinguer « enregistré » de « publié ». */
  function same(a, b) {
    var x = normalize(a), y = normalize(b);
    return !!x && !!y && JSON.stringify(x) === JSON.stringify(y);
  }

  /** Nouveau bloc vide du type demandé. */
  function newBloc(type) {
    var b = { id: newId('b'), type: type };
    if (type === 'paragraphe' || type === 'accroche' || type === 'soustitre') b.texte = '';
    else if (type === 'liste') b.items = [];
    else if (type === 'image') { b.url = ''; b.alt = ''; b.legende = ''; }
    else if (type === 'bouton') { b.libelle = ''; b.lien = ''; }
    return b;
  }
  function newSection(titre) { return { id: newId('s'), titre: titre || '', blocs: [] }; }

  /** Déplace l'élément d'indice i d'un cran (dir = -1 vers le haut, +1 vers le bas). Retourne le nouvel indice (ou i si impossible). */
  function move(arr, i, dir) {
    var j = i + dir;
    if (!Array.isArray(arr) || i < 0 || i >= arr.length || j < 0 || j >= arr.length) return i;
    var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    return j;
  }

  /** Bloc vide, donc sans effet sur la page publique ? */
  function blocVide(b) {
    if (b.type === 'liste') return !b.items.length;
    if (b.type === 'image') return !safeImage(b.url);
    if (b.type === 'bouton') return !b.libelle.trim() || !safeLink(b.lien);
    return !String(b.texte || '').trim();
  }

  /**
   * Erreurs BLOQUANTES pour la publication (liste de { chemin, message }) :
   * titre obligatoire, au moins un bloc affichable, adresses d'images et liens de boutons valides.
   */
  function validate(raw) {
    var c = normalize(raw), errs = [];
    if (!c) return [{ chemin: '', message: 'Le contenu est illisible.' }];
    if (!c.titre.trim()) errs.push({ chemin: 'titre', message: 'Le titre principal est obligatoire.' });
    var affichables = 0;
    c.sections.forEach(function (s, i) {
      var nom = 'Section ' + (i + 1) + (s.titre ? ' (« ' + s.titre + ' »)' : '');
      s.blocs.forEach(function (b, j) {
        var where = nom + ', bloc ' + (j + 1) + ' (' + TYPE_INFO[b.type].label.toLowerCase() + ')';
        if (b.type === 'image') {
          if (b.url.trim() && !safeImage(b.url)) errs.push({ chemin: s.id + '/' + b.id, message: where + ' : l’adresse de l’image doit commencer par https:// ou assets/.' });
          else if (!b.url.trim()) errs.push({ chemin: s.id + '/' + b.id, message: where + ' : choisissez une image ou saisissez son adresse (ou supprimez ce bloc).' });
        } else if (b.type === 'bouton') {
          if (!b.libelle.trim()) errs.push({ chemin: s.id + '/' + b.id, message: where + ' : le texte du bouton est obligatoire.' });
          if (!b.lien.trim()) errs.push({ chemin: s.id + '/' + b.id, message: where + ' : le lien du bouton est obligatoire.' });
          else if (!safeLink(b.lien)) errs.push({ chemin: s.id + '/' + b.id, message: where + ' : le lien doit commencer par https://, #/ ou assets/.' });
        }
        if (!blocVide(b)) affichables++;
      });
    });
    if (!affichables) errs.push({ chemin: '', message: 'Ajoutez au moins un bloc de contenu : la page ne peut pas être publiée vide.' });
    return errs;
  }

  /** Texte courant → HTML : échappé, puis **gras** → <strong>. */
  function inline(text, esc) {
    return (esc || defaultEsc)(text).replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  }

  function renderBloc(b, esc) {
    if (blocVide(b)) return '';
    if (b.type === 'paragraphe') return '<p>' + inline(b.texte, esc).replace(/\n/g, '<br>') + '</p>';
    if (b.type === 'accroche') return '<p class="asca-lead">' + inline(b.texte, esc).replace(/\n/g, '<br>') + '</p>';
    if (b.type === 'soustitre') return '<h4 class="asca-pres-sub">' + inline(b.texte, esc) + '</h4>';
    if (b.type === 'liste') return '<ul class="asca-checks">' + b.items.map(function (x) { return '<li><i class="fas fa-check"></i> ' + inline(x, esc) + '</li>'; }).join('') + '</ul>';
    if (b.type === 'image') {
      var cap = b.legende.trim();
      return '<figure class="asca-pres-fig"><img src="' + esc(safeImage(b.url)) + '" alt="' + esc(b.alt.trim() || cap) + '" loading="lazy" decoding="async">' + (cap ? '<figcaption>' + esc(cap) + '</figcaption>' : '') + '</figure>';
    }
    // bouton
    var href = safeLink(b.lien), ext = isExternal(href);
    return '<p class="asca-pres-actions"><a class="asca-pres-btn" href="' + esc(href) + '"' + (ext ? ' target="_blank" rel="noopener noreferrer"' : '') + '>' + esc(b.libelle.trim()) + (ext ? ' <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>' : ' <i class="fas fa-arrow-right" aria-hidden="true"></i>') + '</a></p>';
  }

  /**
   * Contenu → HTML de la page publique (même balisage et mêmes classes que l'ancienne page écrite en dur :
   * .asca-prose > h2 + sections [h3 + blocs]). `esc` = fonction d'échappement du site.
   */
  function render(raw, esc) {
    var c = normalize(raw) || origine(); esc = esc || defaultEsc;
    return '<div class="asca-prose"><h2>' + esc(c.titre) + '</h2>' + c.sections.map(function (s) {
      return (s.titre.trim() ? '<h3>' + esc(s.titre) + '</h3>' : '') + s.blocs.map(function (b) { return renderBloc(b, esc); }).join('');
    }).join('') + '</div>';
  }

  /** État de publication pour l'interface : 'origine' | 'modifie' | 'enregistre' | 'publie'. */
  function etat(o) {
    // o = { brouillon, publie, dirty }  (contenus normalisables ou null)
    if (o.dirty) return 'modifie';
    var effectif = o.publie || CONTENU_ORIGINE;
    if (same(o.brouillon, effectif)) return o.publie ? 'publie' : 'origine';
    return 'enregistre';
  }

  return {
    TYPES: TYPES, TYPE_INFO: TYPE_INFO, LIMITS: LIMITS, CONTENU_ORIGINE: CONTENU_ORIGINE,
    origine: origine, clone: clone, normalize: normalize, same: same, validate: validate, render: render, inline: inline,
    newBloc: newBloc, newSection: newSection, newId: newId, move: move, blocVide: blocVide,
    safeImage: safeImage, safeLink: safeLink, isExternal: isExternal, etat: etat
  };
}));
