/* ── Page Accueil ── */

function renderAccueil() {
  document.getElementById('pub-pnom').textContent = DB.proviseur.nom  || '—';
  document.getElementById('pub-pmsg').textContent = DB.proviseur.msg  || '—';
  document.getElementById('pub-cnom').textContent = DB.commandant.nom || '—';
  document.getElementById('pub-cmsg').textContent = DB.commandant.msg || '—';
  /* Signature discrète sous chaque message : le nom déjà enregistré (aucune donnée ajoutée) */
  var cs = document.getElementById('pub-csig'), ps = document.getElementById('pub-psig');
  if (cs) cs.textContent = DB.commandant.nom || '';
  if (ps) ps.textContent = DB.proviseur.nom  || '';
  /* Chiffres clés — texte libre, modifiable par le Super Admin (config/stats) */
  /* Une carte n'est affichée que si une valeur réelle est saisie : champ vide ou « à définir » = carte masquée (aucune valeur de remplacement).
     Les valeurs restent modifiables depuis l'admin (config/stats) ; la rubrique entière disparaît tant qu'aucune carte n'a de valeur. */
  var shown = 0;
  ['bac', 'elv', 'brs'].forEach(function(k) {
    var el = document.getElementById('st-' + k); if (!el) return;
    var v = String(DB.stats[k] == null ? '' : DB.stats[k]).trim();
    var vide = !v || /^(à|a)\s+d[ée]finir\.?$/i.test(v) || /^[-—–]+$/.test(v);
    el.textContent = vide ? '' : v;
    var card = el.closest('.scard'); if (card) card.style.display = vide ? 'none' : '';
    if (!vide) shown++;
  });
  var st = document.getElementById('stats-title'), sg = document.getElementById('stats-grid');
  if (st) st.style.display = shown ? '' : 'none';
  if (sg) sg.style.display = shown ? '' : 'none';
}

/* ── Slider d'accueil — 100% Firestore (config/site.slides), modifiable depuis l'admin ── */
function renderSlider() {
  var slider = document.getElementById('slider');
  var dots   = document.getElementById('sdots');
  if (!slider || !dots) return;

  slider.querySelectorAll('.slide').forEach(function(s) { s.remove(); });

  var slides = (DB.siteConfig.slides && DB.siteConfig.slides.length) ? DB.siteConfig.slides : [];
  slides.forEach(function(s, i) {
    var div = document.createElement('div');
    div.className = 'slide' + (i === 0 ? ' active' : '');
    div.innerHTML =
      /* 1re image chargée tout de suite ; les suivantes via data-bg (slider-fx.js les charge à l'approche : pas de téléchargement inutile) */
      (i === 0 ? '<div class="s-bg" style="background-image:url(\'' + escHtml(s.img || '') + '\')"></div>' : '<div class="s-bg" data-bg="' + escHtml(s.img || '') + '"></div>') +
      '<div class="s-ov"></div>' +
      '<div class="sc">' +
        '<div class="s-lbl"><i class="' + escHtml(s.icon || 'fas fa-star') + '"></i> ' + escHtml(s.label || '') + '</div>' +
        '<div class="s-tit">' + escHtml(s.title || '') + '</div>' +
        '<div class="s-sub">' + escHtml(s.sub || '') + '</div>' +
      '</div>';
    slider.insertBefore(div, dots);
  });

  cS = 0; nS = slides.length;
  if (typeof initSliderDots === 'function') initSliderDots();
}

/* ── Bandeau "Nos partenaires" — carrousel infini, 100% Firestore (config/site.partners) ── */
function renderPartners() {
  var section = document.getElementById('partners-section');
  var wrap    = document.querySelector('.partners-track-wrap');
  var track   = document.getElementById('partners-track');
  if (!section || !track) return;

  var all = (DB.siteConfig.partners || []).filter(function(p) { return p.actif !== false && p.logo; });
  if (!all.length) { section.style.display = 'none'; track.innerHTML = ''; return; }
  section.style.display = '';

  var reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  var repeat  = reduced ? 1 : Math.max(4, Math.ceil(12 / all.length));

  function buildBlock(hidden) {
    return all.map(function(p) {
      return '<div class="partner-logo"' + (hidden ? ' aria-hidden="true"' : '') + '>' +
               '<img src="' + escHtml(p.logo || '') + '" alt="' + (hidden ? '' : escHtml(p.name || 'Partenaire')) + '" loading="lazy">' +
             '</div>';
    }).join('');
  }

  var visibleOnce = buildBlock(false);
  var hiddenOnce  = buildBlock(true);
  var firstHalf   = visibleOnce;
  for (var r = 1; r < repeat; r++) firstHalf += hiddenOnce;

  if (reduced) {
    track.innerHTML = firstHalf;
    track.style.animation = 'none';
  } else {
    var secondHalf = '';
    for (var r2 = 0; r2 < repeat; r2++) secondHalf += hiddenOnce;
    track.innerHTML = firstHalf + secondHalf;
    track.style.animation = '';
    track.style.animationDuration = Math.max(18, repeat * all.length * 3.5) + 's';
  }

  /* Pause tactile (mobile) — équivalent du hover desktop */
  if (wrap && !wrap.dataset.touchBound) {
    wrap.dataset.touchBound = '1';
    wrap.addEventListener('touchstart', function() { track.classList.add('paused'); }, { passive: true });
    wrap.addEventListener('touchend',   function() { track.classList.remove('paused'); }, { passive: true });
    wrap.addEventListener('touchcancel', function() { track.classList.remove('paused'); }, { passive: true });
  }
}
