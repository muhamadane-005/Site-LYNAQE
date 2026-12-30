/* ═══════════════════════════════════════════
   ACCESSIBILITÉ DES ICÔNES (Font Awesome)
   Les icônes décoratives sont masquées aux lecteurs d'écran (aria-hidden="true"), y compris celles ajoutées plus tard
   par les scripts (panneaux, listes, messages). Le texte voisin ou le nom du bouton (aria-label, title) porte le sens.
   Une icône qui a déjà un nom (aria-label, role, title) ou un aria-hidden explicite n'est jamais modifiée.
   Aucun autre effet : pas de changement d'apparence, de texte ni de comportement.
═══════════════════════════════════════════ */
(function () {
  'use strict';
  var SEL = 'i[class*="fa-"]:not([aria-hidden]):not([aria-label]):not([role]):not([title])';

  function mark(node) {
    if (!node || node.nodeType !== 1) return;
    if (node.matches && node.matches(SEL)) node.setAttribute('aria-hidden', 'true');
    if (!node.firstElementChild) return;
    var list = node.querySelectorAll(SEL);
    for (var i = 0; i < list.length; i++) list[i].setAttribute('aria-hidden', 'true');
  }

  function start() {
    mark(document.body);
    if (!window.MutationObserver) return;
    new MutationObserver(function (records) {
      for (var r = 0; r < records.length; r++) {
        var added = records[r].addedNodes;
        for (var n = 0; n < added.length; n++) mark(added[n]);
      }
    }).observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
