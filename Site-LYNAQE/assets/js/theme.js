/* ═══════════════════════════════════════════════════════════════════════════════════════════════
   Bouton de thème du site public (clair / sombre).
   - Thème clair = apparence d'origine, par défaut pour tout nouveau visiteur (aucune détection du système).
   - Le choix est mémorisé dans localStorage (clé « lynaqe-theme ») et réappliqué AVANT l'affichage par le petit script
     de <head> de index.html (pas de flash de thème clair au rechargement) ; ce fichier ne fait que brancher le bouton.
   - Seul l'attribut `data-theme` de <html> change : toutes les couleurs sombres sont dans assets/css/public-dark.css et
     ne s'appliquent qu'au site public (#mode-public). Aucune donnée, aucune route, aucun appel Firebase.
═══════════════════════════════════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var KEY = 'lynaqe-theme';
  var root = document.documentElement;
  var timer = null;

  function lire() {
    try { return localStorage.getItem(KEY) === 'dark' ? 'dark' : 'light'; } catch (e) { return 'light'; }
  }
  function ecrire(t) {
    try { localStorage.setItem(KEY, t); } catch (e) { /* stockage indisponible (navigation privée…) : le choix vaut pour la session */ }
  }

  function appliquer(t) {
    if (t === 'dark') root.setAttribute('data-theme', 'dark'); else root.removeAttribute('data-theme');
    var b = document.getElementById('theme-toggle');
    if (b) {
      var sombre = t === 'dark';
      b.setAttribute('aria-label', sombre ? 'Passer au thème clair' : 'Passer au thème sombre');
      b.setAttribute('title', sombre ? 'Thème clair' : 'Thème sombre');
      b.setAttribute('data-theme-actuel', t);
    }
  }

  /* Transition douce : la classe n'existe que le temps du fondu (voir public-dark.css). */
  function basculer() {
    var suivant = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    root.classList.add('theme-switching');
    appliquer(suivant);
    ecrire(suivant);
    clearTimeout(timer);
    timer = setTimeout(function () { root.classList.remove('theme-switching'); }, 520);
  }

  appliquer(lire());
  var bouton = document.getElementById('theme-toggle');
  if (bouton) bouton.addEventListener('click', basculer);

  /* Plusieurs onglets ouverts : le thème suit le dernier choix. */
  window.addEventListener('storage', function (e) { if (e.key === KEY) appliquer(lire()); });
})();
