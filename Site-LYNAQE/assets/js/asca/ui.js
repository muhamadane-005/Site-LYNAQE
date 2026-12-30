/* ═══════════════════════════════════════════
   ASCA — Petits composants d'interface partagés par les modules privés.
   Tout texte venant des données est échappé (A.esc).
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc;
  var U = A.UI = {};

  U.CYCLE = { college: 'Collège', lycee: 'Lycée', all: 'Tous les cycles' };
  U.sim = function (doc) { return doc && doc.simulation ? ' <span class="asca-sim" title="Donnée de simulation, jamais officielle">simulation</span>' : ''; };

  U.field = function (label, name, o) {
    o = o || {};
    var id = 'f-' + name, req = o.required ? ' required' : '', dis = o.disabled ? ' disabled' : '';
    var ctl;
    if (o.options) {
      ctl = '<select id="' + id + '" name="' + name + '"' + req + dis + '>' + o.options.map(function (x) {
        var v = Array.isArray(x) ? x[0] : x, l = Array.isArray(x) ? x[1] : x;
        return '<option value="' + esc(v) + '"' + (String(v) === String(o.value == null ? '' : o.value) ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('') + '</select>';
    } else if (o.textarea) {
      ctl = '<textarea id="' + id + '" name="' + name + '" rows="' + (o.rows || 3) + '"' + req + dis + (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + '>' + esc(o.value == null ? '' : o.value) + '</textarea>';
    } else {
      ctl = '<input id="' + id + '" name="' + name + '" type="' + (o.type || 'text') + '" value="' + esc(o.value == null ? '' : o.value) + '"' + req + dis +
        (o.placeholder ? ' placeholder="' + esc(o.placeholder) + '"' : '') + (o.min != null ? ' min="' + o.min + '"' : '') + (o.max != null ? ' max="' + o.max + '"' : '') +
        (o.step ? ' step="' + o.step + '"' : '') + (o.maxlength ? ' maxlength="' + o.maxlength + '"' : '') + '>';
    }
    return '<div class="asca-fld' + (o.wide ? ' wide' : '') + '"><label for="' + id + '">' + esc(label) + (o.required ? ' <span aria-hidden="true">*</span>' : '') + '</label>' + ctl + (o.hint ? '<small>' + esc(o.hint) + '</small>' : '') + '</div>';
  };

  U.table = function (head, rows, empty) {
    if (!rows.length) return '<div class="asca-empty small"><i class="fas fa-seedling"></i><strong>' + esc(empty || 'Aucun élément pour le moment') + '</strong></div>';
    return '<div class="asca-table-wrap"><table class="asca-table"><thead><tr>' + head.map(function (h) { return '<th>' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.map(function (r) { return '<tr' + (r.attrs ? ' ' + r.attrs : '') + '>' + r.cells.map(function (c) { return '<td>' + c + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>';
  };

  /* o.icon : icône avant le libellé ; o.iconEnd : icône après ; o.aria : nom accessible (obligatoire si le libellé est vide). */
  U.btn = function (label, act, o) {
    o = o || {};
    return '<button type="button" class="asca-b ' + (o.kind || '') + '" data-act="' + act + '"' + (o.id ? ' data-id="' + esc(o.id) + '"' : '') + (o.aria ? ' aria-label="' + esc(o.aria) + '" title="' + esc(o.aria) + '"' : '') + (o.disabled ? ' disabled' : '') + '>' +
      (o.icon ? '<i class="fas ' + o.icon + '"></i>' + (label ? ' ' : '') : '') + esc(label) + (o.iconEnd ? (label ? ' ' : '') + '<i class="fas ' + o.iconEnd + '"></i>' : '') + '</button>';
  };

  U.alert = function (kind, html) { return '<div class="asca-note-box ' + kind + '" role="' + (kind === 'err' ? 'alert' : 'status') + '">' + html + '</div>'; };
  U.msg = function (root, kind, text) {
    var el = root.querySelector('.asca-msg'); if (!el) return;
    el.className = 'asca-msg ' + kind; el.textContent = text; el.hidden = !text;
  };
  U.busy = function (btn, on) { if (btn) { btn.disabled = on; btn.classList.toggle('busy', on); } };

  U.chip = function (text, kind) { return '<span class="asca-st ' + (kind || '') + '">' + esc(text) + '</span>'; };
  U.fmtWeek = function (weekId) {
    var s = A.Scoring.weekStart(weekId); if (!s) return weekId;
    var e = A.Scoring.addDays(s, 6), f = function (d) { return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
    return weekId + ' · ' + f(s) + ' → ' + f(e);
  };
  U.fmtDay = function (key) {
    var d = A.Scoring.parseKey(key); if (!d) return key;
    return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  };
  /** Semaines proposées autour d'aujourd'hui : [-back, +fwd]. */
  U.weekOptions = function (back, fwd) {
    var now = new Date(), out = [];
    for (var i = -back; i <= fwd; i++) { var id = A.Scoring.weekId(A.Scoring.addDays(now, i * 7)); out.push([id, U.fmtWeek(id) + (i === 0 ? ' (en cours)' : '')]); }
    return out;
  };
  U.download = function (name, text, type) {
    var url = URL.createObjectURL(new Blob([text], { type: type || 'text/csv;charset=utf-8' }));
    var a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
  };
  U.csvCell = function (v) { v = String(v == null ? '' : v); return /[",;\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
})();
