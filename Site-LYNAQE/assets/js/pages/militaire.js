/* ── Page Militaire ──
   Chiffres clés, activités et agenda (existants) ; le dashboard à six panneaux (organigramme, commandement, chants,
   traditions et valeurs, cérémonies et événements, galerie) est dans militaire-dashboard.js. */

function renderMilitaire() {
  var m = DB.militaire;
  cnt2('mil-s1', m.stats.exercices);
  cnt2('mil-s2', m.stats.heures);
  cnt2('mil-s3', m.stats.ceremonies);

  document.getElementById('mil-activites').innerHTML = m.activites.map(function(a, i) {
    return '<div class="mil-card reveal" style="animation-delay:' + i * .07 + 's">' +
      '<div class="mil-card-img"><img src="' + a.img + '" alt="' + a.tit + '" loading="lazy" decoding="async"></div>' +
      '<div class="mil-card-body">' +
      '<span class="mil-tag">' + a.tag  + '</span>' +
      '<div class="mil-tit">'  + a.tit  + '</div>' +
      '<div class="mil-desc">' + a.desc + '</div>' +
      '<div class="mil-meta"><i class="fas fa-repeat" style="margin-right:5px;color:var(--kaki)"></i>' + a.freq + '</div>' +
      '</div></div>';
  }).join('');

  /* Dashboard (construit une seule fois) */
  if (typeof milBuildDash === 'function') milBuildDash();

  /* Agenda saisi avant l'arrivée des événements datés (config/militaire.agenda) : conservé, affiché dans le panneau « Cérémonies et événements ». */
  var ag = document.getElementById('mil-agenda-wrap');
  if (ag) {
    ag.innerHTML = m.agenda.length
      ? '<div class="stitle kaki-t"><div class="ic"><i class="fas fa-calendar" style="color:var(--kaki)"></i></div> Agenda militaire</div>' +
        '<div class="actu-feed">' +
        m.agenda.map(function(e) {
          return '<div class="actu-it">' +
            '<div class="actu-dt" style="background:linear-gradient(135deg,var(--kaki),#8a9c30)">' + escHtml(e.date || '') + '</div>' +
            '<div><strong>' + escHtml(e.tit || '') + '</strong><br>' +
            '<span style="font-size:12px;color:var(--sll)">' + escHtml(e.desc || '') + '</span></div></div>';
        }).join('') +
        '</div>'
      : '';
    if (typeof milRenderEvenements === 'function') milRenderEvenements();
  }

  setTimeout(initReveal, 50);
}

/* ── Corps militaire (organigramme + commandement) — 100 % Firestore (collection militaire-corps) ── */
function renderMilitaireCorps() {
  if (typeof milRenderCorps === 'function') milRenderCorps();
}
