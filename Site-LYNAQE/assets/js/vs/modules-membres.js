/* VIE SCOLAIRE — tableau de bord, membres (fiches, affectations) et configuration de l'organisation. */
(function () {
  var VS = window.VS, esc = VS.esc, M = VS.modules;

  var norm = function (s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase(); };
  var uniqSort = function (arr, f) { return arr.slice().sort(function (a, b) { return f(a).localeCompare(f(b), 'fr'); }); };
  function head(ctx, title, sub, extra) {
    var o = VS.ORGS[ctx.org];
    return '<div class="vs-head"><div><div class="p-title">' + esc(title) + '</div><div class="p-sub">' + VS.orgBadge(ctx.org) + ' ' + esc(o.nom) + (sub ? ' · ' + esc(sub) : '') + '</div></div>' + (extra || '') + '</div>';
  }
  VS.head = head;
  var levelLabel = function (m) { return m.fonction || VS.NIVEAUX[m.niveau] || '—'; };
  var avatar = function (m, big) {
    return m.photo ? '<img class="vs-av' + (big ? ' vs-av-lg' : '') + '" src="' + esc(m.photo) + '" alt="" loading="lazy">'
      : '<span class="vs-av' + (big ? ' vs-av-lg' : '') + '" aria-hidden="true">' + esc(VS.initials(m.nom)) + '</span>';
  };
  VS.avatar = avatar;

  /* ═══════════ Tableau de bord ═══════════ */
  M.dashboard = async function (el, ctx) {
    el.innerHTML = head(ctx, 'Tableau de bord', '') + VS.loading();
    var org = ctx.org, safe = function (p) { return p.then(function (s) { return VS.docs(s); }).catch(function () { return null; }); };
    var pubQuery = function (c) { return VS.bounded(function (now) { return VS.col(c).where('publication', '==', 'publie').where('publishAt', '<=', now).orderBy('publishAt', 'desc').limit(60); }); };
    var res = await Promise.all([
      safe(VS.col('vs-membres').where('orgId', '==', org).get()),
      ctx.seeProgs ? safe(VS.col('vs-programmes').where('orgId', '==', org).get()) : Promise.resolve(null),
      ctx.lead ? safe(VS.col('vs-activites').where('orgId', '==', org).get()) : safe(pubQuery('vs-activites')),
      ctx.lead ? safe(VS.col('vs-infos').where('orgId', '==', org).get()) : safe(pubQuery('vs-infos')),
      ctx.readPv ? safe(ctx.coord || ctx.level === 'president' ? VS.col('vs-reunions').where('orgId', '==', org).get() : VS.col('vs-reunions').where('orgId', '==', org).where('auteurUid', '==', ctx.uid).get()) : Promise.resolve(null),
      ctx.ideas ? safe(VS.col('idees').orderBy('createdAt', 'desc').limit(5).get()) : Promise.resolve(null)
    ]);
    if (!ctx.alive()) return;
    var members = (res[0] || []).filter(function (m) { return m.statut === 'actif'; }), progs = res[1];
    var acts = (res[2] || []).filter(function (a) { return a.orgId === org; }), infos = (res[3] || []).filter(function (a) { return a.orgId === org; });
    var reus = res[4], idees = res[5];
    var h = head(ctx, 'Tableau de bord', ctx.coord ? 'Coordination' : (ctx.member ? levelLabel(ctx.member) : ''));

    var byN = {}; members.forEach(function (m) { byN[m.niveau] = (byN[m.niveau] || 0) + 1; });
    var enCours = acts.filter(function (a) { return a.statut === 'en_cours' && a.publication === 'publie'; });
    h += '<div class="p-stats">' +
      '<div class="p-stat"><div class="p-stat-n">' + members.length + '</div><div class="p-stat-l">Membres</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + enCours.length + '</div><div class="p-stat-l">Activités en cours</div></div>' +
      (progs ? '<div class="p-stat"><div class="p-stat-n">' + progs.length + '</div><div class="p-stat-l">Programmes annuels</div></div>' : '') +
      (reus ? '<div class="p-stat"><div class="p-stat-n">' + reus.length + '</div><div class="p-stat-l">Réunions</div></div>' : '') +
      '</div>';

    h += '<div class="vs-grid">';
    h += '<section class="vs-card"><h3><i class="fas fa-users"></i> Répartition des membres</h3>' + (members.length
      ? '<ul class="vs-list">' + Object.keys(VS.NIVEAUX).filter(function (k) { return byN[k]; }).map(function (k) { return '<li><span>' + esc(VS.NIVEAUX[k]) + '</span><strong>' + byN[k] + '</strong></li>'; }).join('') + '</ul>'
      : VS.empty('Aucun membre affecté pour le moment.', 'fa-user-plus')) + '</section>';

    if (progs) {
      var ministres = members.filter(function (m) { return m.niveau === 'ministre'; }), by = {}, tot = 0;
      progs.forEach(function (p) { by[p.statut] = (by[p.statut] || 0) + 1; tot += Number(p.avancement) || 0; });
      var avg = progs.length ? Math.round(tot / progs.length) : 0;
      h += '<section class="vs-card"><h3><i class="fas fa-list-check"></i> Avancement des programmes</h3>' +
        '<p class="vs-muted">' + progs.length + ' programme(s) sur ' + ministres.length + ' ministre(s)</p>' + VS.bar(avg) + '<p class="vs-muted">Avancement moyen : <strong>' + avg + ' %</strong></p>' +
        '<div class="vs-chips">' + Object.keys(VS.PROG_STATUTS).filter(function (k) { return by[k]; }).map(function (k) { return VS.badge(VS.PROG_STATUTS[k] + ' · ' + by[k], VS.progTone[k]); }).join(' ') + '</div></section>';
    }
    h += '<section class="vs-card"><h3><i class="fas fa-person-running"></i> Activités en cours</h3>' + (enCours.length
      ? '<ul class="vs-list">' + enCours.slice(0, 5).map(function (a) { return '<li><span>' + esc(a.titre) + '</span><small>' + VS.date(a.dateFin || a.dateDebut) + '</small></li>'; }).join('') + '</ul>'
      : VS.empty('Aucune activité en cours.', 'fa-calendar')) + '</section>';
    h += '<section class="vs-card"><h3><i class="fas fa-bullhorn"></i> Dernières communications</h3>' + (infos.length
      ? '<ul class="vs-list">' + uniqSort(infos, function (x) { return String(1e15 - VS.ms(x.publishAt)); }).slice(0, 5).map(function (a) { return '<li><span>' + esc(a.titre) + '</span><small>' + VS.date(a.publishAt) + (a.publication !== 'publie' ? ' · ' + esc(a.publication) : '') + '</small></li>'; }).join('') + '</ul>'
      : VS.empty('Aucune information publiée.', 'fa-newspaper')) + '</section>';
    if (reus) h += '<section class="vs-card"><h3><i class="fas fa-file-signature"></i> Dernières réunions</h3>' + (reus.length
      ? '<ul class="vs-list">' + reus.sort(function (a, b) { return VS.ms(b.date) - VS.ms(a.date); }).slice(0, 5).map(function (r) { return '<li><span>' + esc(r.titre) + '</span><small>' + VS.date(r.date) + ' · ' + (r.statut === 'finalise' ? 'finalisé' : 'brouillon') + '</small></li>'; }).join('') + '</ul>'
      : VS.empty('Aucune réunion enregistrée.', 'fa-file')) + '</section>';
    if (idees) h += '<section class="vs-card"><h3><i class="fas fa-lightbulb"></i> Dernières propositions reçues</h3>' + (idees.length
      ? '<ul class="vs-list">' + idees.map(function (i) { return '<li><span>' + esc(String(i.txt || '').slice(0, 90)) + '</span><small>' + esc(i.date || '') + ' · ' + esc(VS.IDEE_STATUTS[i.statut || 'recue']) + '</small></li>'; }).join('') + '</ul>'
      : VS.empty('Aucune proposition reçue.', 'fa-lightbulb')) + '</section>';
    h += '</div>';
    el.innerHTML = h;
  };

  /* ═══════════ Membres ═══════════ */
  M.membres = async function (el, ctx) {
    var st = { list: [], q: '', niveau: '', statut: 'actif', orgDoc: null, students: null };
    el.innerHTML = head(ctx, 'Membres', '') + VS.loading();
    try { st.list = await VS.members(ctx.org); st.orgDoc = await VS.orgDoc(ctx.org); } catch (e) { el.innerHTML = head(ctx, 'Membres', '') + VS.fail(e); return; }
    if (!ctx.alive()) return;
    draw();

    function draw() {
      var q = norm(st.q), rows = uniqSort(st.list.filter(function (m) {
        return (!st.statut || m.statut === st.statut) && (!st.niveau || m.niveau === st.niveau) && (!q || norm(m.nom + ' ' + m.classe + ' ' + m.fonction).indexOf(q) >= 0);
      }), function (m) { return String(Object.keys(VS.NIVEAUX).indexOf(m.niveau)) + norm(m.nom); });
      var actifs = st.list.filter(function (m) { return m.statut === 'actif'; }).length;
      el.innerHTML = head(ctx, 'Membres', actifs + ' membre(s) actif(s)', ctx.manage ? '<div class="vs-actions"><button class="btn-p" data-a="add"><i class="fas fa-user-plus"></i> Affecter un élève</button><button class="btn-s" data-a="cfg"><i class="fas fa-sliders"></i> Fonctions et présentation</button></div>' : '') +
        '<div class="vs-tools"><input type="search" id="vs-q" placeholder="Rechercher un membre (nom, classe, fonction)…" value="' + esc(st.q) + '" aria-label="Rechercher">' +
        '<select id="vs-fn" aria-label="Filtrer par fonction"><option value="">Toutes les fonctions</option>' + Object.keys(VS.NIVEAUX).map(function (k) { return '<option value="' + k + '"' + (st.niveau === k ? ' selected' : '') + '>' + esc(VS.NIVEAUX[k]) + '</option>'; }).join('') + '</select>' +
        '<select id="vs-st" aria-label="Filtrer par statut"><option value="actif"' + (st.statut === 'actif' ? ' selected' : '') + '>Mandats en cours</option><option value="termine"' + (st.statut === 'termine' ? ' selected' : '') + '>Mandats terminés</option><option value=""' + (!st.statut ? ' selected' : '') + '>Tous</option></select></div>' +
        (rows.length ? '<div class="vs-tbl-wrap"><table class="vs-tbl"><thead><tr><th>Membre</th><th>Classe</th><th>Fonction</th><th>Statut</th></tr></thead><tbody>' + rows.map(function (m) {
          return '<tr tabindex="0" role="button" data-id="' + esc(m._id) + '" aria-label="Ouvrir la fiche de ' + esc(m.nom) + '"><td data-l="Membre"><div class="vs-who">' + avatar(m) + '<strong>' + esc(m.nom) + '</strong></div></td>' +
            '<td data-l="Classe">' + esc((m.classe || '—') + (m.serie ? ' ' + m.serie : '')) + '</td><td data-l="Fonction">' + esc(levelLabel(m)) + '</td>' +
            '<td data-l="Statut">' + (m.statut === 'actif' ? VS.badge('En fonction', 'green') : VS.badge('Mandat terminé', 'gray')) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : VS.empty(st.list.length ? 'Aucun membre ne correspond à votre recherche.' : 'Aucun membre affecté à cette organisation pour le moment.', 'fa-users'));
      var q1 = el.querySelector('#vs-q');
      q1.addEventListener('input', function () { st.q = q1.value; var p = q1.selectionStart; draw(); var n = el.querySelector('#vs-q'); n.focus(); try { n.setSelectionRange(p, p); } catch (e) { /* ignoré */ } });
      el.querySelector('#vs-fn').addEventListener('change', function (e) { st.niveau = e.target.value; draw(); });
      el.querySelector('#vs-st').addEventListener('change', function (e) { st.statut = e.target.value; draw(); });
      var a1 = el.querySelector('[data-a="add"]'); if (a1) a1.addEventListener('click', function () { affect(null); });
      var a2 = el.querySelector('[data-a="cfg"]'); if (a2) a2.addEventListener('click', function () { config(); });
      el.querySelectorAll('tbody tr').forEach(function (tr) {
        var open = function () { var m = st.list.filter(function (x) { return x._id === tr.getAttribute('data-id'); })[0]; if (m) fiche(m); };
        tr.addEventListener('click', open);
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
      });
    }

    /* — Fiche individuelle — */
    async function fiche(m) {
      var d = VS.dialog({ title: 'Fiche du membre', wide: true, body: VS.loading() });
      var box = d.querySelector('.vs-modal-body');
      var jobs = [
        ctx.coord ? VS.col('students').doc(m.uid).get().then(function (s) { return s.exists ? s.data() : null; }).catch(function () { return null; }) : Promise.resolve(null),
        (m.niveau === 'ministre' && ctx.seeProgs) ? VS.col('vs-programmes').doc(m._id).get().then(function (s) { return s.exists ? s.data() : null; }).catch(function () { return null; }) : Promise.resolve(null),
        (m.niveau === 'ministre' && ctx.seeProgs) ? VS.col('vs-programmes').doc(m._id).collection('maj').orderBy('at', 'desc').limit(30).get().then(VS.docs).catch(function () { return []; }) : Promise.resolve([]),
        ctx.manage ? VS.col('vs-membres').doc(m._id).collection('historique').orderBy('at', 'desc').limit(30).get().then(VS.docs).catch(function () { return []; }) : Promise.resolve([])
      ];
      var r = await Promise.all(jobs), stu = r[0], prog = r[1], maj = r[2], hist = r[3];
      var h = '<div class="vs-fiche"><div class="vs-fiche-top">' + avatar(m, true) + '<div><h3>' + esc(m.nom) + '</h3><p class="vs-muted">' + esc((m.classe || '—') + (m.serie ? ' · série ' + m.serie : '')) + '</p>' +
        '<p>' + VS.badge(levelLabel(m), 'blue') + ' ' + (m.statut === 'actif' ? VS.badge('En fonction', 'green') : VS.badge('Mandat terminé', 'gray')) + '</p></div></div>' +
        '<dl class="vs-dl"><dt>Organisation</dt><dd>' + esc(VS.ORGS[ctx.org].sigle + ' — ' + VS.ORGS[ctx.org].nom) + '</dd>' +
        '<dt>Début du mandat</dt><dd>' + VS.date(m.debut || m.createdAt) + '</dd>' + (m.fin ? '<dt>Fin du mandat</dt><dd>' + VS.date(m.fin) + '</dd>' : '') +
        (stu ? '<dt>Informations scolaires</dt><dd>' + esc([stu.niveau, stu.niveauScolaire, stu.anneeScolaire && ('année ' + stu.anneeScolaire), stu.matricule && ('matricule ' + stu.matricule)].filter(Boolean).join(' · ') || '—') + '</dd>' : '') +
        (m.note ? '<dt>Note</dt><dd>' + VS.nl(m.note) + '</dd>' : '') + '</dl>';
      if (m.niveau === 'ministre' && ctx.seeProgs) {
        h += '<h4 class="vs-h4"><i class="fas fa-list-check"></i> Programme annuel</h4>' + (prog
          ? '<p><strong>' + esc(prog.titre) + '</strong> ' + VS.badge(VS.PROG_STATUTS[prog.statut] || prog.statut, VS.progTone[prog.statut]) + '</p>' + VS.bar(prog.avancement) + '<p class="vs-muted">' + (prog.avancement || 0) + ' % · mis à jour le ' + VS.date(prog.updatedAt, true) + '</p>'
          : '<p class="vs-muted">Aucun programme enregistré pour le moment.</p>') +
          (maj.length ? '<h4 class="vs-h4">Historique des mises à jour</h4><ul class="vs-timeline">' + maj.map(function (x) { return '<li><b>' + VS.date(x.at, true) + '</b> — ' + esc(VS.PROG_STATUTS[x.statut] || x.statut) + ', ' + (x.avancement || 0) + ' %' + (x.commentaire ? '<br><span>' + VS.nl(x.commentaire) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '');
      }
      if (hist.length) h += '<h4 class="vs-h4"><i class="fas fa-clock-rotate-left"></i> Historique du mandat</h4><ul class="vs-timeline">' + hist.map(function (x) { return '<li><b>' + VS.date(x.at, true) + '</b> — ' + esc({ affectation: 'Affectation', modification: 'Modification', fin: 'Fin du mandat', reactivation: 'Réactivation' }[x.action] || x.action) + ' · ' + esc(x.fonction || '') + ' <span class="vs-muted">(par ' + esc(x.byNom || '') + ')</span></li>'; }).join('') + '</ul>';
      h += '</div>';
      box.innerHTML = h;
      if (ctx.manage) {
        var foot = document.createElement('div'); foot.className = 'vs-modal-foot';
        foot.innerHTML = '<button class="btn-s" data-k="edit"><i class="fas fa-pen"></i> Modifier la fonction</button>' + (m.statut === 'actif'
          ? '<button class="btn-d" data-k="end"><i class="fas fa-user-slash"></i> Mettre fin au mandat</button>' : '<button class="btn-p" data-k="back"><i class="fas fa-rotate-left"></i> Réactiver le mandat</button>');
        d.querySelector('.vs-modal-box').appendChild(foot);
        foot.addEventListener('click', async function (e) {
          var k = e.target.closest('[data-k]'); if (!k) return; k = k.getAttribute('data-k');
          if (k === 'edit') { d.close(); affect(m); }
          if (k === 'end') {
            if (!await VS.confirm('Mettre fin au mandat de ' + m.nom + ' (' + levelLabel(m) + ') ?\nSes accès à l’espace ' + VS.ORGS[ctx.org].sigle + ' sont retirés immédiatement. Son compte élève n’est pas supprimé et l’historique est conservé.', { danger: true, ok: 'Mettre fin au mandat' })) return;
            await save(m, Object.assign({}, m, { statut: 'termine', fin: VS.ts() }), 'fin'); d.close();
          }
          if (k === 'back') { var back = Object.assign({}, m, { statut: 'actif', debut: VS.ts() }); delete back.fin; await save(m, back, 'reactivation'); d.close(); }
        });
      }
    }

    async function save(existing, data, action) {
      var me = VS.me(), id = ctx.org + '__' + data.uid, ref = VS.col('vs-membres').doc(id), b = db.batch();
      var doc = {}; ['uid', 'orgId', 'nom', 'prenom', 'classe', 'serie', 'photo', 'fonction', 'fonctionCle', 'niveau', 'statut', 'debut', 'fin', 'note', 'creePar', 'createdAt'].forEach(function (k) { if (data[k] !== undefined && data[k] !== null && data[k] !== '') doc[k] = data[k]; });
      doc.updatedAt = VS.ts();
      if (!existing) { doc.creePar = me.uid; doc.createdAt = VS.ts(); doc.debut = VS.ts(); }
      b.set(ref, doc);
      b.set(ref.collection('historique').doc(), { action: action, fonction: doc.fonction, niveau: doc.niveau, statut: doc.statut, by: me.uid, byNom: me.nom, at: VS.ts() });
      try { await b.commit(); } catch (e) { VS.toast(VS.err(e), true); throw e; }
      VS.toast(action === 'affectation' ? 'Élève affecté.' : action === 'fin' ? 'Mandat terminé.' : 'Modification enregistrée.');
      st.list = await VS.members(ctx.org); if (ctx.alive()) draw();
    }

    /* — Affectation / modification d'une fonction — */
    async function affect(existing) {
      var fns = st.orgDoc.fonctions, picked = existing ? { uid: existing.uid, nom: existing.nom, prenom: existing.prenom, classe: existing.classe, serie: existing.serie, photo: existing.photo } : null;
      var cur = existing && (fns.filter(function (f) { return f.cle === existing.fonctionCle; })[0] || fns.filter(function (f) { return f.niveau === existing.niveau; })[0]);
      var body = '<div class="vs-form">' +
        (existing ? '<p class="vs-who">' + avatar(existing) + '<strong>' + esc(existing.nom) + '</strong></p>' :
          '<label class="vs-lbl" for="vs-find">Élève (nom, prénom, matricule ou e-mail)</label><input type="search" id="vs-find" placeholder="Commencez à taper pour rechercher…" autocomplete="off"><div id="vs-res" class="vs-res" role="listbox"><p class="vs-muted">Chargement de la liste des élèves…</p></div><p id="vs-pick" class="vs-pick"></p>') +
        '<label class="vs-lbl" for="vs-fns">Fonction</label><select id="vs-fns">' + fns.map(function (f) { return '<option value="' + esc(f.cle) + '"' + (cur && cur.cle === f.cle ? ' selected' : '') + '>' + esc(f.label) + ' (' + esc(VS.NIVEAUX[f.niveau]) + ')</option>'; }).join('') + '</select>' +
        '<div id="vs-free-row"><label class="vs-lbl" for="vs-free">Intitulé précis de la fonction</label><input id="vs-free" maxlength="120" placeholder="Ex : Ministre de la Santé et de l’hygiène" value="' + esc(existing && (!cur || cur.libre) ? existing.fonction : '') + '"></div>' +
        '<label class="vs-lbl" for="vs-note">Note (facultatif)</label><input id="vs-note" maxlength="500" value="' + esc(existing && existing.note || '') + '"></div>';
      var d = VS.dialog({ title: existing ? 'Modifier la fonction' : 'Affecter un élève à ' + VS.ORGS[ctx.org].sigle, body: body, actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); } },
        { label: '<i class="fas fa-floppy-disk"></i> Enregistrer', cls: 'btn-p', fn: async function (h, close) {
          if (!picked) { VS.toast('Choisissez un élève dans la liste.', true); return; }
          var f = fns.filter(function (x) { return x.cle === h.querySelector('#vs-fns').value; })[0], free = h.querySelector('#vs-free').value.trim();
          var label = f.libre ? (free || f.label) : f.label;
          if (!existing) {
            var dup = st.list.filter(function (x) { return x.uid === picked.uid && x.statut === 'actif'; })[0];
            if (dup) { VS.toast('Cet élève est déjà membre en fonction (' + levelLabel(dup) + ').', true); return; }
          }
          var prev = existing || st.list.filter(function (x) { return x.uid === picked.uid; })[0] || null;   // mandat terminé : on réactive la même fiche
          var data = Object.assign({}, prev || {}, { uid: picked.uid, orgId: ctx.org, nom: picked.nom, prenom: picked.prenom, classe: picked.classe, serie: picked.serie, photo: picked.photo, fonction: label, fonctionCle: f.cle, niveau: f.niveau, statut: 'actif', note: h.querySelector('#vs-note').value.trim() });
          if (prev && prev.statut === 'termine') { data.debut = VS.ts(); delete data.fin; }
          close();
          await save(prev, data, existing ? 'modification' : 'affectation');
        } }
      ] });
      var fnsSel = d.querySelector('#vs-fns'), freeRow = d.querySelector('#vs-free-row');
      var sync = function () { var f = fns.filter(function (x) { return x.cle === fnsSel.value; })[0]; freeRow.style.display = f && f.libre ? '' : 'none'; };
      fnsSel.addEventListener('change', sync); sync();
      if (!existing) loadStudents(d, function (s) { picked = s; d.querySelector('#vs-pick').innerHTML = '<i class="fas fa-circle-check"></i> Élève choisi : <strong>' + esc(s.nom) + '</strong> — ' + esc((s.classe || '') + (s.serie ? ' ' + s.serie : '')); });
    }
    async function loadStudents(d, onPick) {
      var res = d.querySelector('#vs-res'), inp = d.querySelector('#vs-find');
      try {
        if (!st.students) st.students = VS.docs(await VS.col('students').get()).filter(function (s) { return s.actif !== false; });
      } catch (e) { res.innerHTML = VS.fail(e); return; }
      var activeUids = {}; st.list.forEach(function (m) { if (m.statut === 'actif') activeUids[m.uid] = m; });
      function show() {
        var q = norm(inp.value).trim();
        var list = st.students.filter(function (s) { return !q || norm([s.prenom, s.nom, s.matricule, s.email, s.classe].join(' ')).indexOf(q) >= 0; });
        uniqSort(list, function (s) { return norm(s.nom + ' ' + s.prenom); });
        res.innerHTML = list.length ? list.slice(0, 40).map(function (s) {
          var nom = ((s.prenom || '') + ' ' + (s.nom || '')).trim(), dej = activeUids[s._id];
          return '<button type="button" class="vs-opt" role="option" data-id="' + esc(s._id) + '"' + (dej ? ' disabled' : '') + '><strong>' + esc(nom) + '</strong><span>' + esc((s.classe || '') + (s.serie ? ' ' + s.serie : '') + (s.matricule ? ' · ' + s.matricule : '')) + '</span>' + (dej ? '<em>déjà ' + esc(levelLabel(dej)) + '</em>' : '') + '</button>';
        }).join('') + (list.length > 40 ? '<p class="vs-muted">Affinez la recherche pour voir les ' + (list.length - 40) + ' autres élèves.</p>' : '') : '<p class="vs-muted">Aucun élève ne correspond.</p>';
      }
      show(); inp.addEventListener('input', show);
      res.addEventListener('click', function (e) {
        var b = e.target.closest('.vs-opt'); if (!b || b.disabled) return;
        var s = st.students.filter(function (x) { return x._id === b.getAttribute('data-id'); })[0];
        res.querySelectorAll('.vs-opt').forEach(function (o) { o.classList.toggle('on', o === b); });
        onPick({ uid: s._id, nom: ((s.prenom || '') + ' ' + (s.nom || '')).trim() || s.email, prenom: s.prenom || '', classe: s.classe || '', serie: s.serie || '', photo: typeof s.photoURL === 'string' && s.photoURL.length <= 1000 ? s.photoURL : '' });
      });
    }

    /* — Configuration : présentation publique et fonctions — */
    function config() {
      var od = st.orgDoc, fns = od.fonctions.map(function (f) { return Object.assign({}, f); });
      function rows() {
        return fns.map(function (f, i) {
          return '<div class="vs-fnrow" data-i="' + i + '"><input class="vs-fn-l" value="' + esc(f.label) + '" maxlength="80" aria-label="Libellé de la fonction"><select class="vs-fn-n" aria-label="Niveau de droits">' +
            Object.keys(VS.NIVEAUX).map(function (k) { return '<option value="' + k + '"' + (f.niveau === k ? ' selected' : '') + '>' + esc(VS.NIVEAUX[k]) + '</option>'; }).join('') + '</select>' +
            '<label class="vs-chk"><input type="checkbox" class="vs-fn-f"' + (f.libre ? ' checked' : '') + '> intitulé libre</label><button type="button" class="btn-d" data-del="' + i + '" aria-label="Retirer cette fonction"><i class="fas fa-trash"></i></button></div>';
        }).join('');
      }
      var d = VS.dialog({ title: 'Fonctions et présentation — ' + VS.ORGS[ctx.org].sigle, wide: true, body:
        '<div class="vs-form"><label class="vs-lbl" for="vs-pres">Présentation publique (page Vie scolaire du site)</label><textarea id="vs-pres" rows="4" maxlength="2000" placeholder="Rôle et missions de l’organisation…">' + esc(od.presentation || '') + '</textarea>' +
        '<label class="vs-lbl">Fonctions disponibles <span class="vs-muted">— le niveau détermine les droits (Président, Vice-présidents, Ministre, Autre)</span></label><div id="vs-fnrows">' + rows() + '</div>' +
        '<button type="button" class="btn-s" id="vs-addfn"><i class="fas fa-plus"></i> Ajouter une fonction</button></div>', actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); } },
        { label: '<i class="fas fa-floppy-disk"></i> Enregistrer', cls: 'btn-p', fn: async function (h, close) {
          var out = [];
          h.querySelectorAll('.vs-fnrow').forEach(function (r, i) {
            var l = r.querySelector('.vs-fn-l').value.trim(); if (!l) return;
            var prev = fns[i] || {};
            out.push({ cle: prev.cle || ('f' + Date.now().toString(36) + i), label: l, niveau: r.querySelector('.vs-fn-n').value, libre: r.querySelector('.vs-fn-f').checked });
          });
          if (!out.length) { VS.toast('Au moins une fonction est nécessaire.', true); return; }
          var data = { nom: VS.ORGS[ctx.org].nom, sigle: VS.ORGS[ctx.org].sigle, presentation: h.querySelector('#vs-pres').value.trim(), fonctions: out, updatedAt: VS.ts() };
          try { await VS.col('vs-organisations').doc(ctx.org).set(data, { merge: true }); } catch (e) { VS.toast(VS.err(e), true); return; }
          st.orgDoc = Object.assign({}, od, data); close(); VS.toast('Configuration enregistrée.');
        } }] });
      var zone = d.querySelector('#vs-fnrows');
      var readBack = function () { fns = [].map.call(zone.querySelectorAll('.vs-fnrow'), function (r, i) { return Object.assign({}, fns[i] || {}, { label: r.querySelector('.vs-fn-l').value, niveau: r.querySelector('.vs-fn-n').value, libre: r.querySelector('.vs-fn-f').checked }); }); };
      d.querySelector('#vs-addfn').addEventListener('click', function () { readBack(); fns.push({ cle: '', label: '', niveau: 'autre', libre: true }); zone.innerHTML = rows(); });
      zone.addEventListener('click', function (e) { var b = e.target.closest('[data-del]'); if (!b) return; readBack(); fns.splice(+b.getAttribute('data-del'), 1); zone.innerHTML = rows(); });
    }
  };
})();
