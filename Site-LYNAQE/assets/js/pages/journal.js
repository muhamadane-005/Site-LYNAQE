/* ── Page Journal scolaire ── */

function renderJournal() {
  var el = document.getElementById('journal-pub');
  if (!el) return;

  if (!DB.journal.numeros.length) {
    el.innerHTML = '<div class="empty" style="grid-column:1/-1"><span><i class="fas fa-newspaper" aria-hidden="true"></i></span><strong>Aucun numéro publié</strong><small>Le premier numéro apparaîtra ici.</small></div>';
  } else {
    el.innerHTML = DB.journal.numeros.map(function(n, i) {
      var coverH = n.img
        ? '<img src="' + escHtml(n.img) + '" alt="' + escHtml(n.titre) + '">'
        : '<div class="jcard-cover-placeholder"><i class="fas fa-newspaper"></i><span>' + escHtml(n.titre) + '</span></div>';
      var pdfH = n.pdfUrl
        ? '<a class="jbtn" href="' + escHtml(n.pdfUrl) + '" target="_blank" rel="noopener"><i class="fas fa-file-pdf"></i> Lire le PDF</a>'
        : '';
      return '<div class="jcard reveal" style="animation-delay:' + i * .07 + 's">' +
        '<div class="jcard-cover">' + coverH + '<span class="jcard-num">N°' + escHtml(n.numero || String(i + 1)) + '</span></div>' +
        '<div class="jcard-body">' +
        '<div class="jtit">'  + escHtml(n.titre)    + '</div>' +
        '<div class="jdate"><i class="fas fa-calendar" style="margin-right:4px"></i>' + escHtml(n.date || '') + '</div>' +
        '<div class="jdesc">' + escHtml(n.desc || '') + '</div>' +
        pdfH + '</div></div>';
    }).join('');
  }

  var af = document.getElementById('journal-actus');
  if (af) {
    af.innerHTML = DB.journal.actus.length
      ? DB.journal.actus.map(function(a) {
          return '<div class="jactu-it"><div class="jactu-tag">' + escHtml(a.tag || 'Actu') + '</div>' +
            '<div><strong>' + escHtml(a.titre) + '</strong><br>' +
            '<span style="font-size:12px;color:var(--sll)">' + escHtml(a.desc || '') + '</span></div></div>';
        }).join('')
      : '<div style="padding:18px;text-align:center;color:var(--sll);font-size:13px">Aucune actualité.</div>';
  }

  setTimeout(initReveal, 50);
}
