/* ═══════════════════════════════════════════════════════════════════════════
   L'ÉQUIPE DU LYNAQE — page d'accueil : deux carrousels de cartes individuelles, JAMAIS fusionnés
     A. Personnel administratif   B. Équipe pédagogique (professeurs)
   Données : assets/js/data/organigrammes.js (issues du fichier institutionnel, jamais de Firestore ni d'invention) — inchangées.
   Chaque carte : photo, prénom, nom, fonction (administratif) ou discipline (professeur).
   Défilement et navigation : assets/js/marquee.js (même principe que le bandeau des partenaires). Style : assets/css/home-sections.css.
═══════════════════════════════════════════════════════════════════════════ */

/** Image d'une fiche : photo renseignée, sinon image provisoire répartie de façon stable (n° du document). */
function orgPhoto(m) {
  var u = String(m.photo || '').trim();
  if (/^(https:\/\/|assets\/)/i.test(u)) return { src: u, placeholder: false };
  return { src: PHOTO_PLACEHOLDERS[(m.n - 1) % PHOTO_PLACEHOLDERS.length], placeholder: true };
}

/** Une carte individuelle (élément de liste). `role` = fonction ou discipline ; `roleTitre` = intitulé développé d'une abréviation (ex. SG). */
function teamCard(m, role, roleTitre) {
  var p = orgPhoto(m), full = m.prenom + ' ' + m.nom;
  return '<li class="team-card' + (p.placeholder ? ' is-placeholder' : '') + '"><article aria-label="' + escHtml(full + ' — ' + (roleTitre || role)) + '">' +
    '<figure class="team-photo"><img src="' + escHtml(p.src) + '" alt="' + (p.placeholder ? '' : escHtml('Portrait de ' + full)) + '" width="222" height="244" loading="lazy" decoding="async" draggable="false"></figure>' +
    '<div class="team-body"><span class="team-first">' + escHtml(m.prenom) + '</span><span class="team-last">' + escHtml(m.nom) + '</span>' +
    '<span class="team-role">' + (roleTitre ? '<abbr title="' + escHtml(roleTitre) + '">' + escHtml(role) + '</abbr>' : escHtml(role)) + '</span></div></article></li>';
}

/** Une section = titre + compteur + commandes + carrousel. Les deux catégories utilisent chacune leur propre section. */
function teamSection(uid, titre, nb, cards, isPed) {
  return '<section class="team' + (isPed ? ' is-ped' : '') + '" id="team-' + uid + '" aria-labelledby="team-' + uid + '-t">' +
    '<div class="team-head"><h3 id="team-' + uid + '-t">' + escHtml(titre) + '</h3>' +
      '<span class="team-count">' + nb + ' personnes</span>' +
      '<div class="team-ctl">' +
        '<button type="button" class="team-btn" data-team="prev" aria-label="Cartes précédentes"><i class="fas fa-chevron-left" aria-hidden="true"></i></button>' +
        '<button type="button" class="team-btn" data-team="toggle" aria-label="Mettre en pause le défilement automatique"><i class="fas fa-pause" aria-hidden="true"></i></button>' +
        '<button type="button" class="team-btn" data-team="next" aria-label="Cartes suivantes"><i class="fas fa-chevron-right" aria-hidden="true"></i></button>' +
      '</div></div>' +
    '<div class="team-viewport" tabindex="0" role="group" aria-roledescription="carrousel" aria-label="' + escHtml(titre) + ' — ' + nb + ' personnes. Flèches gauche et droite pour parcourir.">' +
      '<ul class="team-track">' + cards + '</ul></div></section>';
}

function renderOrganigrammes() {
  var host = document.getElementById('orgs-container');
  if (!host || typeof ORG_ADMIN === 'undefined' || typeof ORG_PEDAGO === 'undefined') return;
  var byN = function (a, b) { return a.n - b.n; };

  /* A — Personnel administratif : ordre du document */
  var A = ORG_ADMIN;
  var cardsA = A.membres.slice().sort(byN).map(function (m) { return teamCard(m, m.role, m.roleTitre); }).join('');

  /* B — Équipe pédagogique : ordre du document ; la fonction affichée est la discipline (abréviations du document conservées) */
  var B = ORG_PEDAGO, disc = {};
  B.disciplines.forEach(function (d) { disc[d.id] = d.libelle; });
  var cardsB = B.membres.slice().sort(byN).map(function (m) { return teamCard(m, disc[m.discipline] || m.discipline); }).join('');

  var note = '<p class="team-note">Les photos affichées sont des images provisoires du site : elles ne représentent pas les personnes concernées et seront remplacées par leurs portraits officiels.</p>';
  host.innerHTML = teamSection('adm', A.titre, A.membres.length, cardsA, false) + teamSection('ped', B.titre, B.membres.length, cardsB, true) + note;

  /* Chaque carrousel est indépendant (son propre mouvement, sa propre pause) */
  if (typeof Marquee === 'function') {
    ['adm', 'ped'].forEach(function (uid) {
      var sec = document.getElementById('team-' + uid);
      new Marquee(sec.querySelector('.team-viewport'), {
        root: sec,
        prev: sec.querySelector('[data-team="prev"]'),
        next: sec.querySelector('[data-team="next"]'),
        toggle: sec.querySelector('[data-team="toggle"]'),
        speed: uid === 'adm' ? 34 : 38
      });
    });
  }
  if (typeof puScan === 'function') puScan();
}

/* Données statiques : aucun chargement réseau nécessaire. */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderOrganigrammes);
else renderOrganigrammes();
