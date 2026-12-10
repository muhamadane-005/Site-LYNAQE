/* ── Page Leçon de vie ── */
var lF = '';

function filterL(t, btn) {
  lF = t;
  document.querySelectorAll('.fbtn').forEach(function(b) { b.classList.remove('active'); });
  btn.classList.add('active');
  renderLecons();
}

function renderLecons() {
  var list = DB.lecons.filter(function(l) { return !lF || l.theme === lF; });
  var el   = document.getElementById('lecon-pub');

  if (!list.length) {
    el.innerHTML = '<div class="empty"><span>📖</span><strong>Aucune leçon publiée' + (lF ? ' pour ce thème' : '') + ' pour le moment</strong><small>Les leçons apparaîtront ici dès leur publication.</small></div>';
    return;
  }

  el.innerHTML = list.map(function(l, i) {
    var img  = DB.leconImgs[l.theme] || DB.leconImgs['Citoyenneté'];
    var vidH = '';
    if (l.video && l.videoUrl) {
      vidH = '<div class="lcard-video"><div class="lcard-video-icon"><i class="fas fa-play"></i></div>' +
        '<div><div class="lcard-video-label"><i class="fas fa-film"></i> Vidéo</div>' +
        '<a class="lcard-video-link" href="' + escHtml(l.videoUrl) + '" target="_blank" rel="noopener">' + escHtml(l.videoUrl) + '</a></div></div>';
    }
    return '<div class="lcard reveal" style="animation-delay:' + i * .07 + 's">' +
      '<div class="lcard-inner">' +
      '<div class="lcard-img"><img src="' + img + '" alt="' + l.theme + '"></div>' +
      '<div class="lcard-body">' +
      '<div class="ldate">'  + l.date  + '</div>' +
      '<span class="ltheme">' + l.theme + '</span>' +
      (l.video ? '<span class="tvid"><i class="fas fa-play"></i> Vidéo</span>' : '') +
      '<div class="ltit">'  + l.titre  + '</div>' +
      '<div class="lmeta"><i class="fas fa-user"></i> ' + l.eleve + (l.classe ? ' — ' + l.classe : '') + '</div>' +
      '<div class="lexc">'  + l.extrait + '</div>' +
      '</div></div>' + vidH + '</div>';
  }).join('');

  setTimeout(initReveal, 50);
}
