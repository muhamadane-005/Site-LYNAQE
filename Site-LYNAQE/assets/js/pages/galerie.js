/* ── Page Galerie ── */

/* ── Rendu de la grille — 100% Firestore (collection galerie-photos) ── */
var galleryGrid = document.getElementById('galleryGrid');
var currentGalleryFilter = 'all';

/* Icône Font Awesome de chaque catégorie (badge des photos). Les libellés enregistrés avant le passage aux icônes
   commencent par un emoji ou « ✦ » : ce préfixe est retiré à l'affichage (les données Firestore ne sont pas modifiées). */
var GAL_CAT_ICON = { solidarite: 'fa-handshake', apercu: 'fa-star', remises: 'fa-trophy', sport: 'fa-futbol', culture: 'fa-masks-theater', vie: 'fa-book' };
function galBadgeIcon(cat) {
  return Object.prototype.hasOwnProperty.call(GAL_CAT_ICON, cat) ? '<i class="fas ' + GAL_CAT_ICON[cat] + '" aria-hidden="true"></i> ' : '';
}
function galBadgeText(label) {
  return String(label || '').replace(/^(?:[\uD800-\uDBFF][\uDC00-\uDFFF]|[\u2190-\u21FF\u2300-\u23FF\u2460-\u27BF\u2B00-\u2BFF\uFE0F\u200D]|\s)+/, '');
}

function renderGallery(filter) {
  if (filter !== undefined) currentGalleryFilter = filter;
  if (!galleryGrid) return;
  galleryGrid.innerHTML = '';

  if (!DB.galeriePhotos.length) {
    galleryGrid.innerHTML = '<div class="empty" style="grid-column:1/-1"><span><i class="fas fa-camera" aria-hidden="true"></i></span><strong>Aucune photo publiée</strong></div>';
    return;
  }

  DB.galeriePhotos.forEach(function(item) {
    var div = document.createElement('div');
    div.className = 'gallery-item' + (currentGalleryFilter !== 'all' && item.cat !== currentGalleryFilter ? ' hidden' : '');
    div.innerHTML =
      '<img src="' + escHtml(item.img) + '" alt="' + escHtml(item.title) + '" loading="lazy"/>' +
      '<div class="overlay">' +
      '<span class="overlay-badge ' + escHtml(item.badge || '') + '">' + galBadgeIcon(item.cat) + escHtml(galBadgeText(item.label)) + '</span>' +
      '<div class="overlay-title">' + escHtml(item.title) + '</div>' +
      '<div class="overlay-sub">'   + escHtml(item.sub || '') + '</div>' +
      '</div>';
    div.addEventListener('click', function() { openLightbox(item); });
    galleryGrid.appendChild(div);
  });
}

/* ── Filtres ── */
var filterBar = document.getElementById('filterBar');
if (filterBar) {
  filterBar.addEventListener('click', function(e) {
    var btn = e.target.closest('.filter-btn');
    if (!btn) return;
    document.querySelectorAll('.filter-btn').forEach(function(b) { b.classList.remove('active'); });
    btn.classList.add('active');
    renderGallery(btn.dataset.filter);
  });
}

/* ── Lightbox ── */
var lb       = document.getElementById('lightbox');
var lbImg    = document.getElementById('lbImg');
var lbTitle  = document.getElementById('lbTitle');
var lbSub    = document.getElementById('lbSub');

function openLightbox(item) {
  lbImg.src           = item.img;
  lbTitle.textContent = item.title;
  lbSub.textContent   = item.sub;
  lb.classList.add('open');
}

var lbClose = document.getElementById('lbClose');
if (lbClose) lbClose.addEventListener('click', function() { lb.classList.remove('open'); });
if (lb)      lb.addEventListener('click', function(e) { if (e.target === lb) lb.classList.remove('open'); });
document.addEventListener('keydown', function(e) { if (e.key === 'Escape' && lb) lb.classList.remove('open'); });

/* ── Albums (section Galerie du site public) ── */
function renderAlbums() {
  var q    = (document.getElementById('gsearch') || {}).value || '';
  q = q.toLowerCase();
  var list = DB.albums.filter(function(a) { return !q || a.nom.toLowerCase().includes(q) || a.date.toLowerCase().includes(q); });
  var el   = document.getElementById('galerie-pub');
  if (!list.length) { el.innerHTML = '<div class="empty" style="grid-column:1/-1"><span><i class="fas fa-camera" aria-hidden="true"></i></span><strong>Aucun album</strong></div>'; return; }
  el.innerHTML = list.map(function(a, i) {
    var img = a.img || DB.albumImgs[i % DB.albumImgs.length];
    return '<div class="acard reveal">' +
      '<div class="athumb"><img' + LynBlob.attr(img) + ' alt="' + a.nom + '" loading="lazy"><div class="athumb-ov"><i class="fas fa-expand"></i> Voir l\'album</div></div>' +
      '<div class="ainfo2"><div class="aname">' + a.nom + '</div>' +
      '<div class="acnt"><i class="fas fa-calendar" style="margin-right:4px"></i>' + a.date + ' · ' + a.nb + ' photo' + (a.nb > 1 ? 's' : '') + '</div></div></div>';
  }).join('');
  LynBlob.hydrate(el);   // albums privés (Vercel Blob) : adresses signées temporaires, demandées au serveur avec le compte connecté
  setTimeout(initReveal, 50);
}
