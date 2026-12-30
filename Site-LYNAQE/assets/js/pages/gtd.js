/* ── Page GTD — « Mon GTD » (espace élève) ──
   Un élève ne voit que le(s) groupe(s) dont il est membre (DB.myGtdGroupes,
   chargé via une requête .where('membreUids','array-contains',uid) dans eleve.js,
   protégée côté serveur par la même condition dans firestore.rules). ── */

function renderMyGTD() {
  // Exercices préparés par les professeurs pour les séances de GTD (affichés au-dessus des groupes, module « Exercices »)
  if (typeof renderGtdExercices === 'function') renderGtdExercices();
  var cont = document.getElementById('my-gtd-list');
  if (!cont) return;

  var groups = DB.myGtdGroupes || [];

  if (!groups.length) {
    cont.innerHTML =
      '<div class="empty-state">' +
        '<div class="empty-icon"><i class="fas fa-microscope" aria-hidden="true"></i></div>' +
        '<div class="empty-title">Aucun groupe GTD</div>' +
        '<div class="empty-txt">Vous n\'êtes actuellement affecté à aucun GTD. Contactez l\'administration si vous pensez qu\'il s\'agit d\'une erreur.</div>' +
      '</div>';
    return;
  }

  cont.innerHTML = groups.map(function(grp) {
    var edtH = (grp.edt || []).map(function(e) {
      return '<div class="edt-row"><span class="edt-jour">' + escHtml(e.jour) + '</span><span class="edt-mat">' + escHtml(e.mat) + '</span></div>';
    }).join('');

    var raps = grp.rapports || [];
    var rapsH = raps.length
      ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Date</th><th>Matière</th><th>Travail</th><th>Absents</th></tr></thead><tbody>' +
        raps.slice(0, 10).map(function(r) {
          return '<tr><td>' + escHtml(r.date || '') + '</td><td>' + escHtml(r.mat || '') + '</td><td>' + escHtml(r.trav || '') + '</td><td>' + escHtml(r.abs || '0') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="p-alert pa-info" style="margin:0"><i class="fas fa-circle-info"></i> Aucun rapport déposé pour le moment.</div>';

    return '<div class="gdetail" style="margin-bottom:18px">' +
      '<div class="gdtit">' + escHtml(grp.nom) + '</div>' +

      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;color:#e6edf3">Emploi du temps</div>' +
      '<div style="margin-bottom:14px">' + (edtH || '<span style="color:var(--sll);font-size:12px">Non défini</span>') + '</div>' +

      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;color:#e6edf3">Responsables</div>' +
      '<div class="chips" style="margin-bottom:14px">' +
        (grp.respG ? '<span class="chip r"><i class="fas fa-person" aria-hidden="true"></i><span class="sr-only">Responsable garçons : </span> ' + escHtml(grp.respG) + '</span>' : '') +
        (grp.respF ? '<span class="chip r"><i class="fas fa-person-dress" aria-hidden="true"></i><span class="sr-only">Responsable filles : </span> ' + escHtml(grp.respF) + '</span>' : '') +
      '</div>' +

      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;color:#e6edf3">Membres</div>' +
      '<div class="chips" style="margin-bottom:14px">' +
        (grp.membres || []).map(function(m) { return '<span class="chip">' + escHtml(m) + '</span>'; }).join('') +
      '</div>' +

      '<div style="font-size:13px;font-weight:700;margin-bottom:8px;color:#e6edf3">Derniers rapports</div>' +
      rapsH +
    '</div>';
  }).join('');
}
