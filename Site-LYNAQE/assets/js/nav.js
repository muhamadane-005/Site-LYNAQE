/* ═══════════════════════════════════════════
   NAV — Navigation entre modes et pages + Slider
═══════════════════════════════════════════ */

/* ── Basculer entre mode public, élève et admin ── */
function setMode(m) {
  /* Un professeur connecté n'a qu'un espace : « Professeur » (même s'il clique sur « Administration »). */
  if (m === 'admin' && window.ADM_SESSION && ADM_SESSION.role === 'prof') m = 'prof';
  /* Un compte connecté qui ouvre l'espace d'un autre rôle est conduit automatiquement dans le sien. */
  if (window.UAuth && UAuth.guard) m = UAuth.guard(m) || m;
  document.getElementById('mode-public').style.display = m === 'public' ? 'block' : 'none';
  document.getElementById('mode-eleve').style.display  = m === 'eleve'  ? 'block' : 'none';
  /* « Professeur » est une entrée du menu Espace au même niveau qu'Administration : elle réutilise
     le même écran de connexion/tableau de bord (un seul espace, pas de doublon), présenté en mode professeur. */
  document.getElementById('mode-admin').style.display  = (m === 'admin' || m === 'prof') ? 'block' : 'none';
  window.CURRENT_MODE = m;
  if (typeof applyAdminMode === 'function') applyAdminMode(m);

  document.getElementById('btn-public').classList.toggle('active', m === 'public');
  document.getElementById('btn-eleve').classList.toggle('active', m === 'eleve');
  document.getElementById('btn-admin').classList.toggle('active',  m === 'admin');
  var btnProf = document.getElementById('btn-prof');
  if (btnProf) btnProf.classList.toggle('active', m === 'prof');

  /* Rubrique ASCA (Espace → ASCA) et menu « Espace » — ajout, sans effet sur les autres modes */
  var modeAsca = document.getElementById('mode-asca');
  if (modeAsca) modeAsca.style.display = m === 'asca' ? 'block' : 'none';
  var btnAsca = document.getElementById('btn-asca');
  if (btnAsca) btnAsca.classList.toggle('active', m === 'asca');
  var btnEspace = document.getElementById('btn-espace');
  if (btnEspace) btnEspace.classList.toggle('active', m === 'eleve' || m === 'admin' || m === 'prof' || m === 'asca');

  if (m === 'public') { window.scrollTo({ top: 0, behavior: 'smooth' }); setTimeout(initReveal, 200); }
  if (m === 'eleve' && typeof renderEspaceEleveGate === 'function') renderEspaceEleveGate();
  if (window.ASCA && ASCA.onMode) ASCA.onMode(m);
  if (m === 'public' && window.SEO) SEO.refresh();   // ASCA a remis le titre d'origine : on réaffiche celui de la rubrique (seo.js)
}

/* ── Afficher une page (site public ou espace élève — même mécanisme) ──
   Scopé à #mode-public ou #mode-eleve pour que les deux espaces ne se marchent pas dessus
   (tous deux utilisent la classe .page). */
function showPage(id, el) {
  var pg = document.getElementById('page-' + id);
  if (!pg) return;
  var scope = pg.closest('#mode-public, #mode-eleve') || document;

  scope.querySelectorAll('.page').forEach(function(p) { p.classList.remove('active'); });
  pg.classList.add('active');

  scope.querySelectorAll('.ni, .en-item').forEach(function(n) { n.classList.remove('active'); });
  if (el) el.classList.add('active');

  if (id === 'militaire' && typeof renderMilitaireDash === 'function') renderMilitaireDash();   // rubrique active (contenus publiés relus au besoin)
  if (id === 'gtd') { if (typeof renderMyGTD === 'function') renderMyGTD(); }
  if (id === 'securite' && window.UAuth) UAuth.mountSecurity(document.getElementById('eleve-securite'));
  if (id === 'exercices' && typeof renderExercicesPage === 'function') renderExercicesPage();
  if (id === 'programme' && typeof renderProgramme === 'function') renderProgramme();
  /* Vie scolaire : modules de l'élève (président, vice-présidents, ministres, membres) et page publique */
  if (window.VSHost) {
    [].forEach.call(document.querySelectorAll('#mode-eleve .vs-page'), function (p) { if (p.id !== 'page-' + id) VSHost.leave(p.id.replace(/^page-/, '')); });
    if (/^vs-/.test(id)) VSHost.onPage(id);
    if (id === 'vie-scolaire') VSHost.renderPublic();
  }
  if (id === 'galerie') {
    if (typeof renderAlbums === 'function') renderAlbums();
    if (typeof renderGallery === 'function') renderGallery('all');
  }

  window.scrollTo({ top: 0, behavior: 'smooth' });
  setTimeout(initReveal, 200);
  if (window.SEO && scope && scope.id === 'mode-public') SEO.onPage(id);   // adresse propre + balises SEO de la rubrique publique (seo.js)
  if (window.ASCA && ASCA.onPage) ASCA.onPage(id, scope && scope.id);
}

/* ── Slider (nombre de diapositives dynamique, voir renderSlider() dans accueil.js) ── */
var cS = 0, nS = 0, slT;

function initSliderDots() {
  var dc = document.getElementById('sdots');
  if (!dc) return;
  dc.innerHTML = '';
  for (var i = 0; i < nS; i++) {
    var d = document.createElement('button');
    d.className = 'dot' + (i === 0 ? ' active' : '');
    d.onclick = (function(x) { return function() { goSlide(x); }; })(i);
    dc.appendChild(d);
  }
}

function goSlide(n) {
  if (!nS) return;
  var slides = document.querySelectorAll('#slider .slide');
  if (slides[cS]) slides[cS].classList.remove('active');
  cS = (n + nS) % nS;
  if (slides[cS]) slides[cS].classList.add('active');
  document.querySelectorAll('.dot').forEach(function(d, i) { d.classList.toggle('active', i === cS); });
}

function chSlide(d) { goSlide(cS + d); }

var slEl = document.getElementById('slider');
if (slEl) {
  slEl.addEventListener('mouseenter', function() { clearInterval(slT); });
  slEl.addEventListener('mouseleave', function() { slT = setInterval(function() { chSlide(1); }, 5000); });
}
slT = setInterval(function() { chSlide(1); }, 5000);
