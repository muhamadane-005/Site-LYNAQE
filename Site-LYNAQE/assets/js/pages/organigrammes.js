/* ═══════════════════════════════════════════════════════════════════════════
   ORGANIGRAMMES PUBLICS — page d'accueil
   A. Personnel administratif   B. Équipe pédagogique
   Données : assets/js/data/organigrammes.js (issues du fichier institutionnel, jamais de Firestore ni d'invention).
   Rendu : racine → branches (fonctions / disciplines) → fiches individuelles, avec connecteurs en CSS (public.css).
═══════════════════════════════════════════════════════════════════════════ */

/** Image d'une fiche : photo renseignée, sinon image provisoire répartie de façon stable (n° du document). */
function orgPhoto(m) {
  var u = String(m.photo || '').trim();
  if (/^(https:\/\/|assets\/)/i.test(u)) return { src: u, placeholder: false };
  return { src: PHOTO_PLACEHOLDERS[(m.n - 1) % PHOTO_PLACEHOLDERS.length], placeholder: true };
}

function orgCard(m, role, roleTitre) {
  var p = orgPhoto(m), full = m.prenom + ' ' + m.nom;
  return '<li class="orgp-person"><article class="orgp-card' + (p.placeholder ? ' is-placeholder' : '') + '" tabindex="0" aria-label="' + escHtml(full + ' — ' + (roleTitre || role)) + '">' +
    '<span class="orgp-photo"><img src="' + escHtml(p.src) + '" alt="' + (p.placeholder ? '' : escHtml('Portrait de ' + full)) + '" width="54" height="54" loading="lazy" decoding="async"></span>' +
    '<div class="orgp-info"><div class="orgp-name">' + escHtml(full) + '</div>' +
    '<div class="orgp-role">' + (roleTitre ? '<abbr title="' + escHtml(roleTitre) + '">' + escHtml(role) + '</abbr>' : escHtml(role)) + '</div></div></article></li>';
}

function orgBranch(id, ico, titre, membres, cardFn, idx, uid) {
  var listId = 'orgp-' + uid + '-' + id.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
  return '<li class="orgp-branch" style="--pu-d:' + Math.min(idx, 8) * 0.07 + 's">' +
    '<button type="button" class="orgp-node" aria-expanded="true" aria-controls="' + listId + '">' +
      '<span class="oi"><i class="fas ' + ico + '" aria-hidden="true"></i></span>' +
      '<span class="ot">' + escHtml(titre) + '</span><span class="oq" aria-label="' + membres.length + ' personne' + (membres.length > 1 ? 's' : '') + '">' + membres.length + '</span>' +
      '<i class="fas fa-chevron-down oc" aria-hidden="true"></i></button>' +
    '<ul class="orgp-people" id="' + listId + '">' + membres.map(cardFn).join('') + '</ul></li>';
}

function orgChart(uid, titre, racine, rootIco, branches, nbPersonnes, noteHtml) {
  return '<div class="orgp" id="orgp-' + uid + '">' +
    '<div class="orgp-head"><h3 id="orgp-' + uid + '-t">' + escHtml(titre) + '</h3>' +
      '<span class="orgp-count">' + nbPersonnes + ' personnes</span>' +
      '<div class="orgp-tools"><button type="button" class="orgp-btn" data-orgp="expand"><i class="fas fa-expand" aria-hidden="true"></i> Tout déplier</button>' +
      '<button type="button" class="orgp-btn" data-orgp="collapse"><i class="fas fa-compress" aria-hidden="true"></i> Tout replier</button></div></div>' +
    '<div class="orgp-root"><i class="fas ' + rootIco + '" aria-hidden="true"></i><strong>' + escHtml(racine.titre) + '</strong><span>' + escHtml(racine.sous) + '</span></div>' +
    '<ul class="orgp-branches" aria-labelledby="orgp-' + uid + '-t">' + branches + '</ul>' + (noteHtml || '') + '</div>';
}

function renderOrganigrammes() {
  var host = document.getElementById('orgs-container');
  if (!host || typeof ORG_ADMIN === 'undefined' || typeof ORG_PEDAGO === 'undefined') return;

  /* A — Personnel administratif : branches = regroupements de fonctions */
  var A = ORG_ADMIN, nbA = A.membres.length;
  var brA = A.groupes.map(function(g, i) {
    var ms = A.membres.filter(function(m) { return m.groupe === g.id; }).sort(function(a, b) { return a.n - b.n; });
    return ms.length ? orgBranch(g.id, g.icone, g.titre, ms, function(m) { return orgCard(m, m.role, m.roleTitre); }, i, 'adm') : '';
  }).join('');

  /* B — Équipe pédagogique : branches = disciplines (abréviations du document conservées) */
  var B = ORG_PEDAGO, nbB = B.membres.length;
  var brB = B.disciplines.map(function(d, i) {
    var ms = B.membres.filter(function(m) { return m.discipline === d.id; }).sort(function(a, b) { return a.n - b.n; });
    return ms.length ? orgBranch(d.id, 'fa-book-open-reader', d.libelle, ms, function(m) { return orgCard(m, d.libelle); }, i, 'ped') : '';
  }).join('');

  var noteB = '<p class="orgp-note">Les photos affichées sont des images provisoires du site : elles ne représentent pas les personnes concernées et seront remplacées par leurs portraits officiels.</p>';
  host.innerHTML = orgChart('adm', A.titre, A.racine, 'fa-landmark', brA, nbA, '') + orgChart('ped', B.titre, B.racine, 'fa-graduation-cap', brB, nbB, noteB);

  host.addEventListener('click', function(e) {
    var tool = e.target.closest('[data-orgp]');
    if (tool) {
      var open = tool.dataset.orgp === 'expand';
      tool.closest('.orgp').querySelectorAll('.orgp-branch').forEach(function(b) { orgSetOpen(b, open); });
      return;
    }
    var node = e.target.closest('.orgp-node');
    if (node) orgSetOpen(node.closest('.orgp-branch'), node.getAttribute('aria-expanded') !== 'true');
  });
  if (typeof puScan === 'function') puScan();
}

function orgSetOpen(branch, open) {
  branch.classList.toggle('is-collapsed', !open);
  var n = branch.querySelector('.orgp-node');
  if (n) n.setAttribute('aria-expanded', open ? 'true' : 'false');
}

/* Données statiques : aucun chargement réseau nécessaire. */
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', renderOrganigrammes);
else renderOrganigrammes();
