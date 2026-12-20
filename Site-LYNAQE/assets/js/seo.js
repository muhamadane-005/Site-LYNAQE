/* ═══════════════════════════════════════════
   SEO — adresses propres des rubriques publiques + balises de référencement par rubrique
   Le site est une application à page unique : chaque rubrique publique est un bloc « .page » affiché par showPage().
   Ce fichier donne à chacune une véritable adresse (/palmares, /journal…) que Vercel renvoie vers index.html (vercel.json),
   et met à jour titre, description, URL canonique et balises sociales. Il ne touche ni aux espaces privés, ni à Firebase,
   ni aux routes ASCA à base de « # ».
═══════════════════════════════════════════ */
(function () {
  var ORIGIN = 'https://www.lynaqekaffrine.com';
  var NOM = 'LYNAQE Kaffrine';

  /* Table des rubriques publiques. Les adresses correspondent EXACTEMENT à celles de sitemap.xml et de vercel.json. */
  var ROUTES = {
    'accueil': { path: '/', title: 'LYNAQE Kaffrine — Lycée de la Nation Armée pour la Qualité et l’Équité',
      desc: 'Site officiel du LYNAQE, Lycée de la Nation Armée pour la Qualité et l’Équité de Kaffrine (Sénégal) : palmarès, leçons de vie, journal, vie scolaire, activités militaires.' },
    'palmares': { path: '/palmares', title: 'Palmarès — élèves primés du LYNAQE de Kaffrine',
      desc: 'Le palmarès du LYNAQE, Lycée de la Nation Armée pour la Qualité et l’Équité de Kaffrine : les élèves primés lors des grands concours nationaux et internationaux.' },
    'lecon': { path: '/lecon-de-vie', title: 'Leçon de vie — LYNAQE Kaffrine',
      desc: 'Chaque lundi, un élève du LYNAQE de Kaffrine partage une leçon de vie devant la communauté scolaire : citoyenneté, respect, résilience, solidarité, discipline.' },
    'journal': { path: '/journal', title: 'Journal scolaire — LYNAQE Kaffrine',
      desc: 'Le journal scolaire du LYNAQE, lycée de Kaffrine : les numéros publiés et les actualités rédigées par les élèves reporters.' },
    'vie-scolaire': { path: '/vie-scolaire', title: 'Vie scolaire — GOSCO et ASCO au LYNAQE Kaffrine',
      desc: 'Activités et informations du Gouvernement scolaire (GOSCO) et de l’Assemblée scolaire (ASCO) du LYNAQE, lycée de la Nation Armée de Kaffrine.' },
    'militaire': { path: '/militaire', title: 'Activités militaires — LYNAQE, lycée à encadrement militaire de Kaffrine',
      desc: 'Le LYNAQE de Kaffrine, lycée à encadrement militaire : organisation et chaîne de commandement, chants, traditions et valeurs, cérémonies et galerie.' },
    'contacts': { path: '/contacts', title: 'Contacts et FAQ — LYNAQE Kaffrine',
      desc: 'Contacter le LYNAQE à Kaffrine (Sénégal) : téléphone, e-mail, adresse, plan d’accès, formulaire de contact et questions fréquentes.' }
  };
  var BY_PATH = {}; Object.keys(ROUTES).forEach(function (k) { BY_PATH[ROUTES[k].path] = k; });

  function setMeta(sel, attr, val) {
    var m = document.querySelector(sel);
    if (!m) {   // balise absente du HTML (canonique, og:url) : créée, avec la même valeur que l'en-tête HTTP « Link »
      m = document.createElement(sel.indexOf('link') === 0 ? 'link' : 'meta');
      var mt = sel.match(/\[(\w+)="([^"]+)"\]/); if (mt) m.setAttribute(mt[1], mt[2]);
      document.head.appendChild(m);
    }
    m.setAttribute(attr, val);
  }
  function head(id) {
    var r = ROUTES[id], url = ORIGIN + (r.path === '/' ? '/' : r.path);
    document.title = r.title;
    setMeta('meta[name="description"]', 'content', r.desc);
    setMeta('link[rel="canonical"]', 'href', url);
    setMeta('meta[property="og:title"]', 'content', r.title);
    setMeta('meta[property="og:description"]', 'content', r.desc);
    setMeta('meta[property="og:url"]', 'content', url);
    setMeta('meta[name="twitter:title"]', 'content', r.title);
    setMeta('meta[name="twitter:description"]', 'content', r.desc);
  }
  function pathOf(loc) { var p = (loc.pathname || '/').replace(/\/+$/, ''); return p === '' ? '/' : p; }

  /* Le routage ASCA existant (asca/core.js) garde « #/pages/<page> » dans l'adresse pour les rubriques qu'il connaît.
     On écrit ce même hash dans l'entrée d'historique que l'on crée : une navigation = une seule entrée, et ASCA ne rajoute rien. */
  function hashFor(id) {
    var R = window.ASCA && ASCA.Routes;
    return R && R.PAGES.indexOf(id) >= 0 ? R.build({ mode: 'public', page: id }) : '';
  }
  function sameUrl(id) {
    var h = hashFor(id), cur = location.hash;
    return pathOf(location) === ROUTES[id].path && (cur === h || (h === '#/' && cur === ''));
  }
  function setUrl(id, replace) {
    if (!window.history || !history.pushState) return;
    try { history[replace ? 'replaceState' : 'pushState']({ seo: id }, '', ROUTES[id].path + location.search + hashFor(id)); } catch (e) { /* adresse inchangée */ }
  }

  /** Appelé par showPage() pour les pages du site public : met à jour l'adresse et les balises. */
  function onPage(id) {
    if (!ROUTES[id]) return;
    head(id);
    if (sameUrl(id)) return;
    // Navigation pilotée par un lien « # » (ancienne adresse #/pages/…) : on normalise l'entrée courante au lieu d'en ajouter une
    setUrl(id, !!(window.ASCA && ASCA.state && ASCA.state.applying));
  }

  /** Réaffiche les balises de la rubrique publique courante (après un retour du mode privé vers le site public). */
  function refresh() {
    var el = document.querySelector('#mode-public .page.active');
    var id = el ? el.id.replace(/^page-/, '') : 'accueil';
    head(ROUTES[id] ? id : 'accueil');
  }

  function open(id) {
    var el = document.querySelector('#nav-menu .ni[onclick*="\'' + id + '\'"]');
    if (!sameUrl(id)) setUrl(id, true);   // l'adresse est déjà celle de la rubrique (ouverture directe, précédent/suivant) : on la normalise
    showPage(id, el);
  }

  /** Ouverture : si l'adresse est celle d'une rubrique publique (sans route ASCA « # »), affiche cette rubrique. */
  function init() {
    var id = BY_PATH[pathOf(location)];
    if (id && !/^#\/espace\//.test(location.hash) && id !== 'accueil') open(id);
    else head(id || 'accueil');
    window.addEventListener('popstate', function () {
      var R = window.ASCA && ASCA.Routes;
      var k = BY_PATH[pathOf(location)] || 'accueil';
      if (!document.getElementById('page-' + k)) return;
      // Une route « # » du routage ASCA qui ne correspond pas au chemin (#/espace/…, #/pages/autre) : c'est ASCA qui l'applique
      // (événement hashchange). Un simple changement de hash déclenche aussi « popstate » : on ne doit surtout pas réécrire l'adresse.
      if (R && R.parse(location.hash) && !sameUrl(k)) return;
      if (window.CURRENT_MODE && window.CURRENT_MODE !== 'public') {
        // Retour (bouton Précédent) d'un espace privé vers une entrée du site public sans route « # » : on rouvre le site public
        if (!R || !ASCA.state) return;
        ASCA.state.applying = true;
        try { setMode('public'); open(k); } finally { ASCA.state.applying = false; }
        return;
      }
      open(k);
    });
  }

  window.SEO = { ROUTES: ROUTES, onPage: onPage, refresh: refresh, init: init };
})();
