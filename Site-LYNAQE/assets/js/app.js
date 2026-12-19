/* ═══════════════════════════════════════════
   APP — Point d'entrée principal
   Chargement des données + initialisation de l'UI
═══════════════════════════════════════════ */

window.addEventListener('load', async function() {
  document.getElementById('mode-public').style.display = 'block';
  document.getElementById('mode-admin').style.display  = 'none';

  await loadFromFirestore();

  setTimeout(function() { document.getElementById('loader').classList.add('out'); }, 400);

  /* Rendu initial de toutes les pages */
  renderSiteConfig();
  renderSlider();
  renderPartners();
  renderAccueil();
  renderFAQ();
  renderLecons();
  renderAlbums();
  renderMilitaire();
  renderMilitaireCorps();
  if (typeof renderMilitaireDash === 'function') renderMilitaireDash();   // tuiles du tableau de bord militaire
  renderGallery('all');
  renderBanner();
  renderPalmares();
  renderJournal();

  /* Animations au scroll */
  setTimeout(initReveal, 600);

  /* Routage par hash (#/espace/asca/…) : ouvre directement la rubrique demandée par l'URL */
  if (window.ASCA && ASCA.boot) ASCA.boot();

  /* Adresse propre d'une rubrique publique (/palmares, /journal…) : ouvre la rubrique demandée (seo.js) */
  if (window.SEO) SEO.init();
});
