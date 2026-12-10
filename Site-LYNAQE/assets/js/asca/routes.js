/* ═══════════════════════════════════════════
   ASCA — Routes (module pur, testable sous Node)
   Le site est une SPA sans routeur : on ajoute un routage par hash (#/…), sans toucher
   aux mécanismes existants (setMode / showPage). Structure fonctionnelle :

     #/                              Accueil
     #/pages/<page>                  Pages institutionnelles existantes
     #/espace/administration         Espace Administration
     #/espace/eleve                  Espace Élève
     #/espace/professeur             Espace Professeur
     #/espace/asca                   Rubrique ASCA (accueil)
     #/espace/asca/public[/<section>]  ASCA Public
     #/espace/asca/prive[/<module>]    ASCA Privé
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.ASCA = root.ASCA || {}; root.ASCA.Routes = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  /** Pages du site public déjà existantes (ids de #page-<id>). */
  var PAGES = ['accueil', 'palmares', 'lecon', 'journal', 'militaire', 'contacts'];

  /** Sections d'ASCA Public (ordre = ordre des onglets). */
  var PUBLIC_SECTIONS = [
    { id: 'presentation',        label: 'Présentation',          icon: 'fa-flag' },
    { id: 'classe-ambassadrice', label: 'Classe ambassadrice',   icon: 'fa-award' },
    { id: 'actualites',          label: 'Actualités',            icon: 'fa-newspaper' },
    { id: 'activites',           label: 'Activités',             icon: 'fa-broom' },
    { id: 'initiatives',         label: 'Initiatives citoyennes', icon: 'fa-lightbulb' },
    { id: 'galerie',             label: 'Galerie',               icon: 'fa-images' },
    { id: 'historique',          label: 'Historique',            icon: 'fa-clock-rotate-left' },
    { id: 'classements',         label: 'Classements',           icon: 'fa-ranking-star' }
  ];

  function clean(hash) {
    var h = String(hash == null ? '' : hash);
    h = h.split('?')[0].replace(/^#/, '');
    var parts = h.split('/').filter(function (s) { return s.length; }).map(function (s) {
      try { s = decodeURIComponent(s); } catch (e) { /* on garde la valeur brute */ }
      return s.toLowerCase();
    });
    return parts;
  }

  function isSlug(s) { return typeof s === 'string' && /^[a-z0-9-]{1,40}$/.test(s); }

  /**
   * Analyse un hash. Retourne un objet route, ou null si le hash n'est pas une route du site
   * (ex. une ancre quelconque) : dans ce cas l'application n'y touche pas.
   */
  function parse(hash) {
    var p = clean(hash);
    if (!p.length) {
      // Seul « #/ » désigne explicitement l'accueil ; un hash vide ou « # » ne déclenche aucune navigation.
      return /^#?\/$/.test(String(hash || '')) ? { mode: 'public', page: 'accueil' } : null;
    }
    if (p[0] === 'pages') {
      return { mode: 'public', page: PAGES.indexOf(p[1]) >= 0 ? p[1] : 'accueil' };
    }
    if (p[0] === 'espace') {
      if (p[1] === 'administration') return { mode: 'admin' };
      if (p[1] === 'eleve') return { mode: 'eleve' };
      if (p[1] === 'professeur') return { mode: 'prof' };
      if (p[1] === 'asca') {
        if (!p[2]) return { mode: 'asca', zone: 'accueil' };
        if (p[2] === 'public') {
          var known = PUBLIC_SECTIONS.some(function (s) { return s.id === p[3]; });
          return { mode: 'asca', zone: 'public', section: known ? p[3] : PUBLIC_SECTIONS[0].id };
        }
        if (p[2] === 'prive') {
          return { mode: 'asca', zone: 'prive', module: isSlug(p[3]) ? p[3] : null };
        }
        return { mode: 'asca', zone: 'accueil' };
      }
    }
    return null;
  }

  /** Construit le hash correspondant à une route (inverse de parse). */
  function build(route) {
    if (!route) return '#/';
    if (route.mode === 'public') return route.page && route.page !== 'accueil' ? '#/pages/' + route.page : '#/';
    if (route.mode === 'admin') return '#/espace/administration';
    if (route.mode === 'eleve') return '#/espace/eleve';
    if (route.mode === 'prof') return '#/espace/professeur';
    if (route.mode === 'asca') {
      if (route.zone === 'public') return '#/espace/asca/public' + (route.section ? '/' + route.section : '');
      if (route.zone === 'prive') return '#/espace/asca/prive' + (route.module ? '/' + route.module : '');
      return '#/espace/asca';
    }
    return '#/';
  }

  return { PAGES: PAGES, PUBLIC_SECTIONS: PUBLIC_SECTIONS, parse: parse, build: build };
}));
