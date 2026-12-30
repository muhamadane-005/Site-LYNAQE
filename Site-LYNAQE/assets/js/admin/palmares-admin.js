/* ═══════════════════════════════════════════════════════════════════════════
   ADMINISTRATION — Panneau « Palmarès » (Super Admin et rôle Galerie)

   Une FICHE de lauréat peut porter plusieurs prix (même élève, même année, même concours) :
     · « + Ajouter un autre prix » ajoute un prix (intitulé, matière, niveau) ; chaque prix se modifie ou se retire séparément ;
     · une fiche à un seul prix s'enregistre exactement comme avant (aucun champ nouveau) ;
     · à partir de deux prix, le tableau « distinctions » est ajouté et les champs d'origine recopient le 1er prix.
   Les fiches existantes se modifient (bouton « Modifier ») ; un prix se supprime sans supprimer la fiche ; la fiche entière se
   supprime après confirmation. La logique de données est dans assets/js/pages/palmares-logic.js (LynPalmares).
   Les règles Firestore de « palmares » ne sont pas modifiées (écriture : Super Admin / Administration / Galerie).
═══════════════════════════════════════════════════════════════════════════ */

var PAD = { editId: null, q: '', year: '' };   // fiche en cours de modification · recherche et année de la liste

function palmOpt(list, val, blank) {
  var h = blank ? '<option value="" selected>— Non précisée —</option>' : '';   // ancienne fiche sans valeur : on ne lui en invente pas une à l'enregistrement
  h += list.map(function (o) { return '<option' + (o === val ? ' selected' : '') + '>' + escHtml(o) + '</option>'; }).join('');
  if (val && list.indexOf(val) === -1) h += '<option selected>' + escHtml(val) + '</option>';   // valeur d'une ancienne fiche absente de la liste
  return h;
}

/** Un prix du formulaire. Les identifiants du 1er prix sont ceux d'origine (f-pdist, f-pmat, f-pniv). */
function palmRowHtml(i, d) {
  d = d || {};
  var sfx = i === 0 ? '' : '-' + i;
  return '<div class="palm-row" data-i="' + i + '">' +
    '<div class="palm-row-h"><strong class="palm-row-n">Prix ' + (i + 1) + '</strong>' +
      '<button type="button" class="btn-d palm-row-x" onclick="palmDelRow(this)" title="Retirer ce prix" aria-label="Retirer ce prix"><i class="fas fa-trash"></i></button></div>' +
    '<div class="pf-row">' +
      '<div class="pf-fg"><label for="f-pdist' + sfx + '">Distinction <span style="color:var(--red)">*</span></label><select id="f-pdist' + sfx + '" data-f="distinction">' + palmOpt(DISTINCTIONS, d.distinction) + '</select></div>' +
      '<div class="pf-fg"><label for="f-pmat' + sfx + '">Matière / Discipline</label><select id="f-pmat' + sfx + '" data-f="matiere">' + palmOpt(MATIERES_PALM, d.matiere, d._doc && !d.matiere) + '</select></div>' +
      '<div class="pf-fg"><label for="f-pniv' + sfx + '">Niveau</label><select id="f-pniv' + sfx + '" data-f="niveau">' + palmOpt(NIVEAUX_PALM, d.niveau, d._doc && !d.niveau) + '</select></div>' +
    '</div></div>';
}

/** Après un ajout ou un retrait : numéros « Prix n » et identifiants (le 1er prix garde les identifiants d'origine). */
function palmRenumber() {
  var rows = document.querySelectorAll('#palm-rows .palm-row');
  rows.forEach(function (r, i) {
    r.setAttribute('data-i', i);
    r.querySelector('.palm-row-n').textContent = 'Prix ' + (i + 1);
    var sfx = i === 0 ? '' : '-' + i;
    [['distinction', 'f-pdist'], ['matiere', 'f-pmat'], ['niveau', 'f-pniv']].forEach(function (p) {
      var s = r.querySelector('[data-f="' + p[0] + '"]'); s.id = p[1] + sfx;
      var l = s.parentNode.querySelector('label'); if (l) l.setAttribute('for', s.id);
    });
  });   // le bouton « retirer » d'un prix unique est masqué par la feuille de styles (.palm-row:only-child)
  var add = document.getElementById('palm-add-row');
  if (add) add.disabled = rows.length >= LynPalmares.MAX_DISTINCTIONS;
}

function palmAddRow() {
  var box = document.getElementById('palm-rows'); if (!box) return;
  var n = box.querySelectorAll('.palm-row').length;
  if (n >= LynPalmares.MAX_DISTINCTIONS) { toast2('Vingt prix au maximum par fiche', 'var(--red)', 'fa-circle-xmark'); return; }
  box.insertAdjacentHTML('beforeend', palmRowHtml(n, { distinction: DISTINCTIONS[0], matiere: '', niveau: '' }));
  /* le nouveau prix reprend les listes avec leur 1re valeur : l'administrateur n'a qu'à choisir */
  palmRenumber();
  var last = box.lastElementChild; if (last) { var s = last.querySelector('select'); if (s) s.focus(); }
}

function palmDelRow(btn) {
  var box = document.getElementById('palm-rows'); if (!box) return;
  if (box.querySelectorAll('.palm-row').length < 2) { toast2('Une fiche doit garder au moins un prix', 'var(--red)', 'fa-circle-xmark'); return; }
  var row = btn.closest('.palm-row'); if (row) row.parentNode.removeChild(row);
  palmRenumber();
}

function palmReadForm() {
  var rows = [];
  document.querySelectorAll('#palm-rows .palm-row').forEach(function (r) {
    rows.push({
      distinction: r.querySelector('[data-f="distinction"]').value,
      matiere: r.querySelector('[data-f="matiere"]').value,
      niveau: r.querySelector('[data-f="niveau"]').value
    });
  });
  return { nom: gv('f-pnom'), classe: gv('f-pcls'), concours: gv('f-pconc'), annee: gv('f-pannee'), distinctions: rows };
}

function palmDocById(id) { return DB.palmares.find(function (p) { return p._id === id; }) || null; }

/** Années déjà utilisées (pour la liste déroulante du formulaire et le filtre de la liste). */
function palmKnownYears() {
  return LynPalmares.years(DB.palmares.map(LynPalmares.fiche));
}

/* ── Liste des fiches : regroupée par année, filtrable ── */
function palmListHtml() {
  if (!DB.palmares.length) return '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune distinction enregistrée.</div>';
  var q = LynPalmares.fold(PAD.q);
  var grouped = LynPalmares.groupFiches(DB.palmares), sizeOf = {};
  grouped.forEach(function (g) { g.ids.forEach(function (id) { sizeOf[id] = g.ids.length; }); });
  var fiches = LynPalmares.filter(DB.palmares.map(LynPalmares.fiche), { year: PAD.year }).filter(function (f) {
    return !q || LynPalmares.fold(f.nom + ' ' + f.classe + ' ' + f.concours).indexOf(q) !== -1;
  });
  if (!fiches.length) return '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune fiche ne correspond à cette recherche.</div>';
  return LynPalmares.byYear(fiches).map(function (g) {
    return '<div class="palm-adm-year"><span>' + escHtml(g.annee || 'Année non précisée') + '</span><small>' + g.fiches.length + ' fiche(s)</small></div>' +
      '<div class="p-tbl-wrap"><table class="p-tbl palm-adm-tbl"><thead><tr><th>Élève</th><th>Concours</th><th>Prix</th><th></th></tr></thead><tbody>' +
      g.fiches.map(function (f) {
        var multi = f.distinctions.length > 1;
        var prizes = f.distinctions.map(function (d, i) {
          var txt = d.distinction + (d.matiere ? ' · ' + d.matiere : '') + (d.niveau ? ' · ' + d.niveau : '');
          return '<span class="bdg bdg-b palm-adm-prize">' + escHtml(txt) +
            (multi ? '<button type="button" class="palm-adm-x" onclick="delPalmDistinction(\'' + f.key + '\',' + i + ')" title="Supprimer ce prix seulement" aria-label="Supprimer le prix ' + escHtml(d.distinction) + '"><i class="fas fa-xmark" aria-hidden="true"></i></button>' : '') + '</span>';
        }).join('');
        var shared = sizeOf[f.key] > 1 ? '<br><small class="palm-adm-note"><i class="fas fa-link"></i> Affichée sur une seule carte avec ' + (sizeOf[f.key] - 1) + ' autre(s) fiche(s) du même élève, même année, même concours</small>' : '';
        return '<tr' + (PAD.editId === f.key ? ' class="palm-adm-editing"' : '') + '>' +
          '<td><strong>' + escHtml(f.nom) + '</strong>' + (f.classe ? '<br><small style="color:var(--sll)">' + escHtml(f.classe) + '</small>' : '') + '</td>' +
          '<td>' + escHtml(f.concours || '—') + '</td>' +
          '<td><div class="palm-adm-prizes">' + prizes + '</div>' + shared + '</td>' +
          '<td class="palm-adm-act"><button class="btn-s" onclick="editPalmares(\'' + f.key + '\')" title="Modifier la fiche"><i class="fas fa-pen"></i></button> ' +
          '<button class="btn-d" onclick="delPalmares(\'' + f.key + '\')" title="Supprimer toute la fiche"><i class="fas fa-trash"></i></button></td>' +
        '</tr>';
      }).join('') + '</tbody></table></div>';
  }).join('');
}

function palmAdminFilter() {
  PAD.q = gv('palm-q'); PAD.year = gv('palm-ay');
  var el = document.getElementById('palm-list'); if (el) el.innerHTML = palmListHtml();
}

/* ── Panneau ── */
function buildPalmaresPanel() {
  var ed = PAD.editId ? palmDocById(PAD.editId) : null;
  if (PAD.editId && !ed) PAD.editId = null;
  var fe = ed ? LynPalmares.fiche(ed) : null;
  var rows = fe ? fe.distinctions.map(function (d) { return { distinction: d.distinction, matiere: d.matiere, niveau: d.niveau, _doc: true }; }) : [{ distinction: DISTINCTIONS[0], matiere: MATIERES_PALM[0], niveau: NIVEAUX_PALM[0] }];
  if (!rows.length) rows = [{ distinction: DISTINCTIONS[0], matiere: MATIERES_PALM[0], niveau: NIVEAUX_PALM[0] }];
  var cnt = LynPalmares.count(DB.palmares), ys = palmKnownYears();

  var tools = DB.palmares.length
    ? '<div class="palm-adm-tools">' +
        '<input id="palm-q" type="search" placeholder="Rechercher un élève, une classe, un concours…" value="' + escHtml(PAD.q) + '" oninput="palmAdminFilter()" aria-label="Rechercher une fiche">' +
        '<select id="palm-ay" onchange="palmAdminFilter()" aria-label="Filtrer par année"><option value="">Toutes les années</option>' +
          ys.list.map(function (a) { return '<option value="' + escHtml(a) + '"' + (PAD.year === a ? ' selected' : '') + '>' + escHtml(a) + '</option>'; }).join('') +
          (ys.undated ? '<option value="' + LynPalmares.NO_YEAR + '"' + (PAD.year === LynPalmares.NO_YEAR ? ' selected' : '') + '>Année non précisée</option>' : '') +
        '</select></div>'
    : '';

  return '<div class="p-title">Palmarès</div>' +
    '<div class="p-sub">' + cnt.laureats + ' lauréat(s) · ' + cnt.distinctions + ' distinction(s) publiée(s) ' +
    '<button class="btn-s" style="margin-left:15px; font-size:11px; padding:4px 10px; cursor:pointer" onclick="exportPalmaresPDF()"><i class="fas fa-file-pdf"></i> Exporter PDF</button></div>' +
    tools + '<div id="palm-list">' + palmListHtml() + '</div>' +

    '<div class="p-sec" id="palm-form-t">' + (fe ? 'Modifier la fiche de ' + escHtml(fe.nom) : 'Ajouter un lauréat') + '</div>' +
    '<div class="p-form" id="palm-form">' +
      (fe ? '<div class="p-alert pa-info"><i class="fas fa-pen"></i> Vous modifiez une fiche existante. Les prix non touchés restent intacts. <button class="btn-s" style="margin-left:8px" onclick="palmCancelEdit()">Annuler la modification</button></div>' : '') +

      /* Identité du lauréat */
      '<div class="pf-row">' +
        '<div class="pf-fg"><label for="f-pnom">Nom complet de l\'élève <span style="color:var(--red)">*</span></label><input id="f-pnom" placeholder="Ex: Mouhamadane Fall" value="' + escHtml(fe ? fe.nom : '') + '"></div>' +
        '<div class="pf-fg"><label for="f-pcls">Classe</label><input id="f-pcls" placeholder="Ex: Première S2" value="' + escHtml(fe ? fe.classe : '') + '"></div>' +
      '</div>' +
      '<div class="pf-row">' +
        '<div class="pf-fg"><label for="f-pconc">Concours <span style="color:var(--red)">*</span></label><select id="f-pconc">' + palmOpt(CONCOURS, fe ? fe.concours : '') + '</select></div>' +
        '<div class="pf-fg"><label for="f-pannee">Année scolaire</label><input id="f-pannee" list="palm-years-dl" placeholder="Ex: 2025/2026" value="' + escHtml(fe ? fe.annee : '') + '" autocomplete="off">' +
          '<datalist id="palm-years-dl">' + ys.list.map(function (a) { return '<option value="' + escHtml(a) + '">'; }).join('') + '</datalist></div>' +
      '</div>' +

      /* Prix de la fiche */
      '<div class="palm-prizes-h"><i class="fas fa-medal"></i> Prix et distinctions de cette fiche</div>' +
      '<div id="palm-rows">' + rows.map(function (d, i) { return palmRowHtml(i, d); }).join('') + '</div>' +
      '<div class="btn-row" style="margin-top:4px"><button type="button" class="btn-s" id="palm-add-row" onclick="palmAddRow()"><i class="fas fa-plus"></i> Ajouter un autre prix</button></div>' +

      /* Photo */
      '<div class="pf-row" style="margin-top:14px">' +
        pfPhotoField('f-pimg', 'Photo de l\'élève (optionnel)', 'https://… ou assets/img/…') +
      '</div>' +
      (fe && fe.img ? '<div class="palm-adm-photo"><img src="' + escHtml(fe.img) + '" alt="Photo actuelle"><div><strong>Photo actuelle conservée</strong> si le champ ci-dessus reste vide.' +
        '<label class="palm-adm-chk"><input type="checkbox" id="f-pimg-del"> Retirer la photo</label></div></div>' : '') +

      '<div class="p-alert pa-info" style="margin-top:8px">' +
        '<i class="fas fa-circle-info"></i> ' +
        'Une fiche = un lauréat pour une année : tous ses prix s\'affichent sur une seule carte publique. Sans photo, la carte affiche les initiales de l\'élève.' +
      '</div>' +

      '<div class="btn-row">' +
        '<button class="btn-p btn-gold" id="palm-save" onclick="addPalmares()">' +
          (fe ? '<i class="fas fa-floppy-disk"></i> Enregistrer les modifications' : '<i class="fas fa-trophy"></i> Ajouter au palmarès') +
        '</button>' +
        (fe ? '<button class="btn-s" onclick="palmCancelEdit()">Annuler</button>' : '') +
      '</div>' +
    '</div>';
}

function palmRefresh() {
  var m = document.getElementById('adm-main');
  if (m && currentPanelId === 'palmares-admin') m.innerHTML = buildPalmaresPanel();
}

function editPalmares(id) {
  if (!palmDocById(id)) return;
  PAD.editId = id; palmRefresh();
  var t = document.getElementById('palm-form-t'); if (t && t.scrollIntoView) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function palmCancelEdit() { PAD.editId = null; palmRefresh(); }

/* ── Écritures ── */
async function palmUpdate(id, data) {
  fbSaving(true);
  try { await db.collection('palmares').doc(id).update(data); return true; }
  catch (e) { await fbFail(e, 'modification palmares/' + id); return false; }
  finally { fbSaving(false); }
}

/** Applique à la copie locale ce qui vient d'être enregistré (le champ « distinctions » est retiré quand il ne reste qu'un prix). */
function palmApplyLocal(p, data, dists) {
  Object.keys(data).forEach(function (k) { if (k !== 'distinctions') p[k] = data[k]; });
  if (dists) p.distinctions = dists; else delete p.distinctions;
}

/** Création d'une fiche, ou enregistrement des modifications d'une fiche existante (même bouton). */
async function addPalmares() {
  var form = palmReadForm();
  var v = LynPalmares.validate(form);
  if (!v.ok) { toast2(v.error, 'var(--red)', 'fa-circle-xmark'); return; }

  if (PF.busy) return; PF.busy = true;
  var ph = await pfPhotoResolve('f-pimg', 'palmares');   // photo facultative : adresse saisie OU fichier téléversé (Storage)
  if (!ph.ok) { PF.busy = false; return; }

  var editing = PAD.editId ? palmDocById(PAD.editId) : null;
  var img;
  if (editing) img = ph.url ? ph.url : ((document.getElementById('f-pimg-del') || {}).checked ? null : (editing.img || null));
  else img = ph.url || null;

  var f = LynPalmares.distinctionFields(form.distinctions);
  var data = {
    nom:         form.nom,
    classe:      form.classe || '',
    concours:    form.concours,
    matiere:     f.matiere,
    distinction: f.distinction,
    niveau:      f.niveau,
    annee:       LynPalmares.yearLabel(form.annee),
    img:         img
  };

  if (editing) {
    data.distinctions = f.distinctions || firebase.firestore.FieldValue.delete();
    var okU = await palmUpdate(editing._id, data); PF.busy = false;
    if (!okU) { pfDiscard(ph.path); return; }
    palmApplyLocal(editing, data, f.distinctions);
    PAD.editId = null;
    renderPalmares();
    toast2('Fiche mise à jour', null, 'fa-circle-check');
    palmRefresh();
    return;
  }

  if (f.distinctions) data.distinctions = f.distinctions;     // au moins deux prix
  data.createdAt = firebase.firestore.FieldValue.serverTimestamp();
  var id = await fbAdd('palmares', data); PF.busy = false;
  if (!id) { pfDiscard(ph.path); return; }

  data._id = id;
  DB.palmares.unshift(data);
  renderPalmares();
  toast2('Distinction publiée sur la page Palmarès !', null, 'fa-trophy');
  palmRefresh();
}

async function delPalmares(id) {
  var p = palmDocById(id);
  var n = p ? LynPalmares.distinctionsOf(p).length : 1;
  if (!confirmDel('Supprimer toute la fiche' + (p && p.nom ? ' de ' + p.nom : '') + (n > 1 ? ' et ses ' + n + ' prix' : '') + ' ? Cette action est définitive.')) return;
  var ok = await fbDel('palmares', id); if (!ok) return;
  DB.palmares = DB.palmares.filter(function (x) { return x._id !== id; });
  if (PAD.editId === id) PAD.editId = null;
  renderPalmares(); palmRefresh();
}

/** Supprime UN prix d'une fiche (la fiche et ses autres prix restent intacts). */
async function delPalmDistinction(id, idx) {
  var p = palmDocById(id); if (!p) return;
  var list = LynPalmares.distinctionsOf(p);
  if (list.length < 2) { toast2('C\'est le seul prix de la fiche : supprimez la fiche entière', 'var(--red)', 'fa-circle-xmark'); return; }
  var d = list[idx]; if (!d) return;
  if (!confirmDel('Supprimer le prix « ' + d.distinction + (d.matiere ? ' · ' + d.matiere : '') + ' » de cette fiche ? Les autres prix sont conservés.')) return;
  list.splice(idx, 1);
  var f = LynPalmares.distinctionFields(list);
  var data = { matiere: f.matiere, distinction: f.distinction, niveau: f.niveau, distinctions: f.distinctions || firebase.firestore.FieldValue.delete() };
  var ok = await palmUpdate(id, data); if (!ok) return;
  palmApplyLocal(p, data, f.distinctions);
  if (PAD.editId === id) PAD.editId = null;
  renderPalmares(); palmRefresh();
  toast2('Prix supprimé de la fiche', null, 'fa-circle-check');
}

async function exportPalmaresPDF() {
  if (!DB.palmares.length) { toast2('Rien à exporter', 'var(--red)', 'fa-circle-xmark'); return; }

  try {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();

    // Header
    doc.setFontSize(20);
    doc.setTextColor(40);
    doc.text('LYNAQE — Kaffrine', 105, 20, { align: 'center' });

    doc.setFontSize(14);
    doc.setTextColor(100);
    doc.text('PALMARÈS DES DISTINCTIONS', 105, 30, { align: 'center' });

    doc.setDrawColor(200);
    doc.line(20, 35, 190, 35);

    // Une ligne par prix (une fiche à plusieurs prix donne plusieurs lignes, sous le même élève)
    const tableData = [];
    LynPalmares.byYear(DB.palmares.map(LynPalmares.fiche)).forEach(g => g.fiches.forEach(f => {
      f.distinctions.forEach(d => tableData.push([
        f.nom + (f.classe ? ' (' + f.classe + ')' : ''),
        f.concours || '—',
        d.matiere || '—',
        d.distinction || '—',
        d.niveau || '—',
        f.annee || '—'
      ]));
    }));

    doc.autoTable({
      startY: 40,
      head: [['Élève', 'Concours', 'Matière', 'Distinction', 'Niveau', 'Année']],
      body: tableData,
      styles: { fontSize: 9, cellPadding: 3 },
      headStyles: { fillColor: [26, 86, 219], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [245, 245, 245] },
    });

    // Footer
    const pageCount = doc.internal.getNumberOfPages();
    for(let i = 1; i <= pageCount; i++) {
      doc.setPage(i);
      doc.setFontSize(8);
      doc.setTextColor(150);
      doc.text('Document officiel généré par l\'administration LYNAQE', 105, 285, { align: 'center' });
      doc.text('Page ' + i + ' sur ' + pageCount, 105, 290, { align: 'center' });
    }

    doc.save('Palmares_LYNAQE_Kaffrine.pdf');
    toast2('PDF généré avec succès !', null, 'fa-circle-check');
  } catch (e) {
    console.error(e);
    toast2('Erreur lors de la génération du PDF', 'var(--red)', 'fa-circle-xmark');
  }
}
