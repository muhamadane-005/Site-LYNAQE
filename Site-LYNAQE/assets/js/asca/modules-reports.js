/* ═══════════════════════════════════════════
   ASCA — Phase 3 : rapports hebdomadaires et initiatives citoyennes.
   Les droits réels sont dans firestore.rules ; l'interface n'affiche que ce que le rôle peut faire.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc, D = A.Data, U = A.UI, W = A.Workflow, S = A.Scoring, Perm = A.Permissions;
  A.Modules = A.Modules || {};

  function ms(v) { return W.toMs(v); }
  function fmtDT(v) { var t = ms(v); return t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dakar' }) : ''; }
  function para(text) { return esc(text).replace(/\n/g, '<br>'); }
  var STATUS_KIND = { brouillon: '', soumis: 'warn', a_corriger: 'off', valide: 'ok', archive: '' };

  /* ═════════════════ RAPPORTS HEBDOMADAIRES ═════════════════ */
  var R = A.Modules.reports = { _items: [], _p: null };

  function sections(content, editable, prefix) {
    return W.REPORT_SECTIONS.map(function (s) {
      var v = (content && content[s.id]) || '';
      if (editable) return U.field(s.label, prefix + s.id, { textarea: true, rows: 4, value: v, required: s.required, wide: true, hint: s.required ? 'Obligatoire pour soumettre.' : '' });
      return '<div class="asca-rep-sec"><h4>' + esc(s.label) + '</h4><p>' + (v ? para(v) : '<em>Non renseigné.</em>') + '</p></div>';
    }).join('');
  }

  function reportCard(r, p) {
    var isAuthor = p.role === 'admin_classe' && p.classeId === r.classeId && (R._ambClasses[r.weekId + '_' + r.cycle] === r.classeId);
    var who = { role: p.role, isAuthor: isAuthor }, st = r.status || 'brouillon', virtual = !r._id;
    var editable = W.reportEditable(st, who);
    var acts = virtual ? (isAuthor ? W.reportActions('brouillon', who) : []) : W.reportActions(st, who);
    // Un surveillant n'agit que dans son cycle (la règle serveur le garantit aussi).
    if (p.role === 'surveillant' && r.cycle !== p.cycle) acts = [];
    var key = esc(r.weekId + '_' + r.cycle);
    var head = '<header><div><h3>' + esc(U.fmtWeek(r.weekId)) + '</h3><small>' + esc(r.classeNom || '') + ' · ' + esc(U.CYCLE[r.cycle] || r.cycle) + '</small></div>' +
      '<div>' + U.chip(virtual ? 'À rédiger' : W.REPORT_STATUS[st], virtual ? 'warn' : STATUS_KIND[st]) + U.sim(r) + '</div></header>';
    var review = '';
    if (r.reviewComment && st === 'a_corriger') review = U.alert('warn', '<i class="fas fa-comment-dots"></i> <strong>Correction demandée :</strong> ' + para(r.reviewComment));
    else if (st === 'valide' || st === 'archive') review = '<p class="asca-note">Validé' + (r.validatedAt ? ' le ' + esc(fmtDT(r.validatedAt)) : '') + '. Ce rapport est verrouillé.</p>';
    var body = editable || virtual && isAuthor
      ? '<form class="asca-rep-form" data-key="' + key + '" novalidate><div class="asca-grid">' + sections(r.content, true, 'r-' + key + '-') + '</div><div class="asca-msg" hidden></div></form>'
      : sections(r.content, false);
    var correct = acts.some(function (a) { return a.id === 'correct'; })
      ? '<div class="asca-corr" data-corr="' + key + '" hidden>' + U.field('Motif de la correction demandée', 'c-' + key, { textarea: true, rows: 3, required: true, wide: true }) +
        '<div class="asca-actions"><button type="button" class="asca-b danger" data-act="correct-send" data-id="' + key + '">Envoyer la demande</button></div></div>' : '';
    var buttons = acts.map(function (a) {
      var kind = a.id === 'submit' || a.id === 'validate' ? 'primary' : (a.id === 'correct' ? 'danger' : '');
      return '<button type="button" class="asca-b ' + kind + '" data-act="' + (a.id === 'correct' ? 'correct-open' : a.id) + '" data-id="' + key + '">' + esc(a.label) + '</button>';
    }).join('');
    var open = (editable || (virtual && isAuthor) || st === 'soumis' || acts.length) ? ' open' : ''; // ouvert dès qu'une action est possible
    return '<details class="asca-evalcard asca-rep ' + (st === 'valide' || st === 'archive' ? 'locked' : '') + '"' + open + ' data-key="' + key + '"><summary>' + head + '</summary>' + review + body + correct +
      (buttons ? '<div class="asca-actions">' + buttons + '</div>' : '') + '</details>';
  }

  R.render = async function (p, ctx) {
    R._p = p; R._ambClasses = {};
    var reports = [], desigs = [], seen = {};
    // Tout membre de l'école connecté lit les rapports VALIDÉS ou archivés ; chacun lit en plus ce que son rôle autorise
    // (sa classe, son cycle ; l'administration et la Direction lisent tout).
    var sources = [];
    if (p.role === 'admin_asca' || ['directeur_etudes', 'colonel', 'encadrement'].indexOf(p.role) >= 0) sources.push(D.list(A.COL.REPORTS, [], 150));
    else {
      sources.push(D.list(A.COL.REPORTS, [['status', '==', 'valide']], 100), D.list(A.COL.REPORTS, [['status', '==', 'archive']], 100));
      if (p.role === 'admin_classe') sources.push(D.list(A.COL.REPORTS, [['classeId', '==', p.classeId]], 60));
      if (p.role === 'surveillant') sources.push(D.list(A.COL.REPORTS, [['cycle', '==', p.cycle]], 60));
    }
    (await Promise.all(sources)).forEach(function (l) { l.forEach(function (r) { if (!seen[r._id]) { seen[r._id] = true; reports.push(r); } }); });
    if (p.role === 'admin_classe' && p.classeId) desigs = await D.list(A.COL.AMBASSADORS, [['classeId', '==', p.classeId]], 40);
    desigs.forEach(function (d) { R._ambClasses[d.weekId + '_' + d.cycle] = d.classeId; });
    // Les cartes « À rédiger » : semaines où la classe est désignée mais où aucun rapport n'existe encore.
    var have = {}; reports.forEach(function (r) { have[r.weekId + '_' + r.cycle] = true; });
    var todo = desigs.filter(function (d) { return !have[d.weekId + '_' + d.cycle]; }).map(function (d) { return { weekId: d.weekId, cycle: d.cycle, classeId: d.classeId, classeNom: d.classeNom, status: null, content: {} }; });
    var all = todo.concat(reports).sort(function (a, b) { return String(b.weekId).localeCompare(a.weekId) || String(a.cycle).localeCompare(b.cycle); });
    R._items = all;
    var filter = R._filter || '';
    var shown = all.filter(function (r) { return !filter || (r.status || 'brouillon') === filter || (filter === 'a_rediger' && !r.status); });
    var lead = p.role === 'admin_classe'
      ? 'Le rapport de la semaine est rédigé par l’administrateur de la <strong>classe ambassadrice</strong>, puis soumis à validation. Une fois validé, il est verrouillé.'
      : 'Rapports hebdomadaires des classes ambassadrices. ' + (Perm.can(p.role, 'reports', 'validate', ctx) ? 'Vous validez les rapports soumis de votre cycle ou demandez une correction motivée.' : (p.role === 'admin_asca' ? 'La validation appartient aux surveillants ; vous archivez les rapports validés.' : 'Les rapports validés sont visibles de tous les membres de l’école.'));
    var tools = '<div class="asca-fld"><label for="rep-filter">Statut</label><select id="rep-filter"><option value="">Tous</option>' +
      Object.keys(W.REPORT_STATUS).map(function (k) { return '<option value="' + k + '"' + (filter === k ? ' selected' : '') + '>' + esc(W.REPORT_STATUS[k]) + '</option>'; }).join('') + '</select></div>';
    var empty = p.role === 'admin_classe' && !all.length
      ? U.alert('warn', '<i class="fas fa-circle-info"></i> Votre classe n’a pas encore été désignée classe ambassadrice : aucun rapport à rédiger pour le moment.')
      : '';
    return '<h2>Rapports hebdomadaires</h2><p class="asca-lead">' + lead + '</p>' + tools + empty +
      (shown.length ? shown.map(function (r) { return reportCard(r, p); }).join('') : (all.length ? '<div class="asca-empty small"><strong>Aucun rapport pour ce statut</strong></div>' : (empty ? '' : '<div class="asca-empty small"><i class="fas fa-seedling"></i><strong>Aucun rapport pour le moment</strong></div>'))) +
      '<div class="asca-msg" hidden></div>';
  };

  R.bind = function (root, p, ctx, refresh) {
    var f = root.querySelector('#rep-filter');
    if (f) f.addEventListener('change', function () { R._filter = f.value; refresh(); });

    function find(key) { return R._items.filter(function (r) { return (r.weekId + '_' + r.cycle) === key; })[0]; }
    function readContent(key) {
      var form = root.querySelector('form[data-key="' + key + '"]'), c = {};
      if (!form) return null;
      W.REPORT_SECTIONS.forEach(function (s) { c[s.id] = form.querySelector('#f-r-' + key + '-' + s.id).value; });
      return W.normalizeContent(c);
    }
    function err(key, text) {
      var form = root.querySelector('form[data-key="' + key + '"]');
      U.msg(form || root, 'err', text);
    }

    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var key = b.dataset.id, r = find(key), act = b.dataset.act, uid = A.state.user.uid;
      if (!r) return;
      if (act === 'correct-open') { var z = root.querySelector('[data-corr="' + key + '"]'); z.hidden = !z.hidden; return; }
      U.busy(b, true);
      try {
        if (act === 'save' || act === 'submit') {
          var content = readContent(key), submit = act === 'submit';
          var errors = W.validateReport(content, submit);
          if (errors.length) { err(key, errors.join(' ')); return U.busy(b, false); }
          var now = D.ts();
          if (!r._id) {
            await D.set(A.COL.REPORTS, key, { weekId: r.weekId, cycle: r.cycle, classeId: r.classeId, classeNom: r.classeNom || '', status: 'brouillon', content: content, authorUid: uid, createdAt: now, updatedAt: now });
            if (submit) await D.update(A.COL.REPORTS, key, { status: 'soumis', submittedAt: D.ts(), updatedAt: D.ts() });
          } else {
            var up = { content: content, status: submit ? 'soumis' : r.status, updatedAt: now };
            if (submit) up.submittedAt = now;
            await D.update(A.COL.REPORTS, key, up);
          }
          return refresh();
        }
        if (act === 'validate') {
          if (!window.confirm('Valider ce rapport ? Il sera verrouillé.')) return U.busy(b, false);
          await D.update(A.COL.REPORTS, key, { status: 'valide', validatedBy: uid, validatedAt: D.ts(), reviewedBy: uid, reviewedAt: D.ts() });
          await D.audit('report.validate', A.COL.REPORTS + '/' + key, { status: 'soumis' }, { status: 'valide' }, '');
          return refresh();
        }
        if (act === 'correct-send') {
          var ta = root.querySelector('#f-c-' + key), why = ta ? ta.value.trim() : '';
          if (!why) { U.msg(root, 'err', 'Le motif de la correction est obligatoire.'); return U.busy(b, false); }
          await D.update(A.COL.REPORTS, key, { status: 'a_corriger', reviewComment: why, reviewedBy: uid, reviewedAt: D.ts() });
          await D.audit('report.correction', A.COL.REPORTS + '/' + key, { status: 'soumis' }, { status: 'a_corriger' }, why);
          return refresh();
        }
        if (act === 'archive') {
          if (!window.confirm('Archiver ce rapport validé ?')) return U.busy(b, false);
          await D.update(A.COL.REPORTS, key, { status: 'archive', archivedBy: uid, archivedAt: D.ts() });
          await D.audit('report.archive', A.COL.REPORTS + '/' + key, { status: 'valide' }, { status: 'archive' }, '');
          return refresh();
        }
      } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });
  };

  /* ═════════════════ INITIATIVES CITOYENNES ═════════════════ */
  var I = A.Modules.initiatives = { _items: [], _classes: [] };

  I.render = async function (p, ctx) {
    var items = await D.list(A.COL.INITIATIVES, [], 200);
    I._items = items.sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); });
    var canAdmin = Perm.can(p.role, 'initiatives', 'admin', ctx), isStudent = p.role === 'eleve' || p.role === 'admin_classe', canPropose = canAdmin || isStudent;
    I._classes = canAdmin ? await D.list(A.COL.CLASSES, [], 100) : [];
    var filter = I._filter || '';
    var shown = I._items.filter(function (i) { return !filter || i.status === filter; });

    var form = canPropose ? '<form class="asca-form" id="ini-form" novalidate><h3 id="ini-title">Proposer une initiative</h3><input type="hidden" id="f-editing" value="">' +
      '<div class="asca-grid">' +
      U.field('Titre', 'title', { required: true, maxlength: 120, wide: true }) +
      (canAdmin ? U.field('Cycle concerné', 'cycle', { options: [['all', 'Tous les cycles'], ['college', 'Collège'], ['lycee', 'Lycée']], value: 'all' }) +
        U.field('Classe porteuse (facultatif)', 'classe', { options: [['', '—']].concat(I._classes.map(function (c) { return [c._id, c.nom + ' (' + (U.CYCLE[c.cycle] || c.cycle) + ')']; })) }) : '') +
      U.field('Objectif', 'objective', { textarea: true, rows: 2, wide: true, maxlength: 400 }) +
      U.field('Description', 'description', { textarea: true, rows: 3, wide: true, maxlength: 2000 }) +
      U.field('Avec qui ? (facultatif)', 'members', { textarea: true, rows: 2, wide: true, hint: 'Initiative seul ou en groupe : un nom par ligne, 10 personnes au plus.' }) +
      '</div><div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-lightbulb"></i> Enregistrer</button><button type="button" class="asca-b" data-act="cancel">Annuler</button></div><div class="asca-msg" hidden></div></form>' : '';

    var tools = '<div class="asca-fld"><label for="ini-filter">Statut</label><select id="ini-filter"><option value="">Tous</option>' +
      Object.keys(W.INITIATIVE_STATUS).map(function (k) { return '<option value="' + k + '"' + (filter === k ? ' selected' : '') + '>' + esc(W.INITIATIVE_STATUS[k]) + '</option>'; }).join('') + '</select></div>';

    var cards = shown.map(function (i) {
      var mine = p.role === 'admin_asca' || (p.role === 'surveillant' && i.cycle === p.cycle);
      var next = mine ? W.initiativeNext(i.status) : [];
      var hist = (Array.isArray(i.history) ? i.history : []).slice().reverse().map(function (h) {
        return '<li><strong>' + esc(W.INITIATIVE_STATUS[h.status] || h.status) + '</strong> · ' + esc(fmtDT(h.at)) + (h.note ? ' — ' + esc(h.note) : '') + '</li>';
      }).join('');
      return '<article class="asca-evalcard"><header><div><h3>' + esc(i.title) + '</h3><small>' + esc(U.CYCLE[i.cycle] || i.cycle || '') + (i.classeNom ? ' · ' + esc(i.classeNom) : '') + '</small></div>' +
        '<div>' + U.chip(W.INITIATIVE_STATUS[i.status] || i.status, i.status === 'realisee' ? 'ok' : (i.status === 'refusee' ? 'off' : 'warn')) + (i.published ? ' ' + U.chip('Publiée', 'asca') : '') + U.sim(i) + '</div></header>' +
        (i.authorName || (i.members && i.members.length) ? '<p class="asca-note"><i class="fas fa-user-group"></i> ' + (i.authorName ? 'Proposée par <strong>' + esc(i.authorName) + '</strong>' : '') + (i.members && i.members.length ? ' avec ' + i.members.map(esc).join(', ') : ' (seul·e)') + '</p>' : '') +
        (i.objective ? '<p><strong>Objectif :</strong> ' + esc(i.objective) + '</p>' : '') + (i.description ? '<p>' + para(i.description) + '</p>' : '') +
        (i.results ? '<p class="asca-note"><strong>Résultats :</strong> ' + esc(i.results) + '</p>' : '') +
        (next.length ? '<div class="asca-actions"><span class="asca-avg">Faire passer à :</span>' + next.map(function (s) { return '<button type="button" class="asca-b ' + (s === 'refusee' ? 'danger' : '') + '" data-act="advance" data-id="' + esc(i._id) + '" data-to="' + s + '">' + esc(W.INITIATIVE_STATUS[s]) + '</button>'; }).join('') + '</div>' : '') +
        (isStudent && W.proposalEditable(i, p.uid) ? '<div class="asca-actions"><button type="button" class="asca-b" data-act="edit" data-id="' + esc(i._id) + '">Modifier ma proposition</button>' +
          '<button type="button" class="asca-b danger" data-act="del" data-id="' + esc(i._id) + '">Retirer</button></div>' : '') +
        (canAdmin ? '<div class="asca-actions"><button type="button" class="asca-b" data-act="edit" data-id="' + esc(i._id) + '">Modifier</button>' +
          '<button type="button" class="asca-b ' + (i.published ? '' : 'ok') + '" data-act="publish" data-id="' + esc(i._id) + '">' + (i.published ? 'Retirer du public' : 'Publier sur l’espace public') + '</button>' +
          '<button type="button" class="asca-b danger" data-act="del" data-id="' + esc(i._id) + '">Supprimer</button></div>' : '') +
        (hist ? '<details class="asca-details"><summary>Historique du statut</summary><ul>' + hist + '</ul></details>' : '') + '</article>';
    }).join('');

    return '<h2>Initiatives citoyennes</h2><p class="asca-lead">' + (canAdmin ? 'Créez, publiez et suivez les projets citoyens, de « proposée » à « réalisée ». ' : (isStudent ? 'Proposez une initiative citoyenne, seul·e ou en groupe : le surveillant de votre cycle l’étudie et la fait avancer. Vous pouvez modifier ou retirer votre proposition tant qu’elle est « proposée ». ' : 'Suivi des projets citoyens. ')) +
      (p.role === 'surveillant' ? 'Vous faites avancer le statut des initiatives de votre cycle ; chaque changement est conservé dans l’historique.' : '') + '</p>' + form + tools +
      (cards || '<div class="asca-empty small"><i class="fas fa-lightbulb"></i><strong>Aucune initiative pour le moment</strong></div>') + '<div class="asca-msg" hidden></div>';
  };

  I.bind = function (root, p, ctx, refresh) {
    var form = root.querySelector('#ini-form'), uid = A.state.user.uid;
    var f = root.querySelector('#ini-filter');
    if (f) f.addEventListener('change', function () { I._filter = f.value; refresh(); });
    function find(id) { return I._items.filter(function (x) { return x._id === id; })[0]; }
    function reset() { if (!form) return; form.reset(); form.querySelector('#f-editing').value = ''; form.querySelector('#ini-title').textContent = 'Proposer une initiative'; }

    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act, i = find(b.dataset.id);
      if (act === 'cancel') return reset();
      if (!i) return;
      try {
        if (act === 'edit' && form) {
          form.querySelector('#f-editing').value = i._id; form.querySelector('#ini-title').textContent = 'Modifier l’initiative';
          ['title', 'cycle', 'objective', 'description'].forEach(function (k) { var el = form.querySelector('#f-' + k); if (el) el.value = i[k] || ''; });
          form.querySelector('#f-members').value = (i.members || []).join('\n');
          var cl = form.querySelector('#f-classe'); if (cl) cl.value = i.classeId || '';
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (act === 'publish') {
          var to = !i.published;
          await D.update(A.COL.INITIATIVES, i._id, { published: to, publishedAt: to ? D.ts() : null, updatedAt: D.ts(), updatedBy: uid });
          await D.audit(to ? 'initiative.publish' : 'initiative.unpublish', A.COL.INITIATIVES + '/' + i._id, { published: !to }, { published: to }, '');
          refresh();
        } else if (act === 'del') {
          if (!window.confirm('Supprimer cette initiative ?')) return;
          await D.del(A.COL.INITIATIVES, i._id); await D.audit('initiative.delete', A.COL.INITIATIVES + '/' + i._id, { title: i.title }, null, ''); refresh();
        } else if (act === 'advance') {
          var next = b.dataset.to, note = '';
          if (next === 'refusee' || next === 'suspendue') { note = window.prompt('Motif (facultatif) :', '') || ''; }
          var hist = (Array.isArray(i.history) ? i.history : []).concat([{ status: next, at: Date.now(), by: uid, note: note.trim() }]);
          U.busy(b, true);
          await D.update(A.COL.INITIATIVES, i._id, { status: next, history: hist, updatedAt: D.ts(), updatedBy: uid });
          await D.audit('initiative.status', A.COL.INITIATIVES + '/' + i._id, { status: i.status }, { status: next }, note.trim());
          refresh();
        }
      } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });

    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var g = function (n) { return form.querySelector('#f-' + n).value.trim(); }, editing = g('editing');
      if (!g('title')) return U.msg(form, 'err', 'Le titre est obligatoire.');
      var admin = Perm.can(p.role, 'initiatives', 'admin', ctx), members = W.parseMembers(g('members'));
      var data = { title: g('title'), objective: g('objective'), description: g('description'), members: members, updatedAt: D.ts(), updatedBy: uid };
      if (admin) {
        var cl = I._classes.filter(function (c) { return c._id === g('classe'); })[0];
        Object.assign(data, { cycle: g('cycle'), classeId: cl ? cl._id : null, classeNom: cl ? cl.nom : '' });
      }
      var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
      try {
        if (editing) await D.update(A.COL.INITIATIVES, editing, data);
        else {
          // L'élève propose dans SON cycle et SA classe (la règle serveur l'impose).
          if (!admin) Object.assign(data, { cycle: p.cycle, classeId: p.classeId || null, classeNom: p.classeNom || '' });
          await D.set(A.COL.INITIATIVES, db.collection(A.COL.INITIATIVES).doc().id, Object.assign(data, { status: 'proposee', history: [{ status: 'proposee', at: Date.now(), by: uid, note: '' }], published: false, createdBy: uid, authorName: p.nom || '', createdAt: D.ts() }));
        }
        refresh();
      } catch (ex) { U.msg(form, 'err', D.explain(ex)); U.busy(btn, false); }
    });
  };
})();
