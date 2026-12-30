/* ═══════════════════════════════════════════
   ASCA PRIVÉ — Planification : Calendrier · Responsabilités · Classe ambassadrice
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, Perm = A.Permissions, D = A.Data, U = A.UI, S = A.Scoring, esc = A.esc, COL = A.COL;
  A.Modules = A.Modules || {};

  var TYPE = { commune: 'Tâche commune (toutes les classes)', asca: 'Activité / tâche spécifique ASCA' };
  var DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  function cycleOptions(p) { return p.role === 'surveillant' ? [[p.cycle, U.CYCLE[p.cycle]]] : [['all', 'Tous les cycles'], ['college', 'Collège'], ['lycee', 'Lycée']]; }
  /** Le surveillant ne modifie que ce qui relève de son cycle (la règle serveur l'impose aussi). */
  function canWrite(p, item) { return p.role === 'admin_asca' || (p.role === 'surveillant' && item.cycle === p.cycle); }
  async function classesOf(p) {
    var f = p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [];
    return (await D.list(COL.CLASSES, f)).sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); });
  }
  function classOptions(classes, cycle) {
    return [['', '— aucune —']].concat(classes.filter(function (c) { return !cycle || cycle === 'all' || c.cycle === cycle; }).map(function (c) { return [c._id, c.nom]; }));
  }

  /* ═════════════════ CALENDRIER ═════════════════ */
  var cal = { view: 'month', anchor: null };

  function calRange(view, key) {
    var d = S.parseKey(key) || new Date(), start, end;
    if (view === 'day') { start = end = d; }
    else if (view === 'week') { start = S.weekStart(S.weekId(d)); end = S.addDays(start, 6); }
    else { var first = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1)); start = S.addDays(first, 1 - (first.getUTCDay() || 7)); end = S.addDays(start, 41); }
    return { start: start, end: end };
  }
  function shift(view, key, dir) {
    var d = S.parseKey(key);
    if (view === 'day') return S.dateKey(S.addDays(d, dir));
    if (view === 'week') return S.dateKey(S.addDays(d, 7 * dir));
    return S.dateKey(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1)));
  }

  A.Modules.calendar = {
    render: async function (p, ctx) {
      if (!cal.anchor) cal.anchor = D.today();
      var r = calRange(cal.view, cal.anchor), a = S.dateKey(r.start), b = S.dateKey(r.end);
      var events = (await D.list(COL.CALENDAR || 'asca-calendar', [['date', '>=', a], ['date', '<=', b]])).sort(function (x, y) { return x.date.localeCompare(y.date) || String(x.title).localeCompare(String(y.title), 'fr'); });
      var classes = await classesOf(p), canCreate = Perm.can(p.role, 'calendar', 'create', ctx);
      A.Modules.calendar._events = events; A.Modules.calendar._classes = classes;
      var today = D.today(), anchor = S.parseKey(cal.anchor);
      var chip = function (e) {
        var cls = 'asca-ev ' + (e.type === 'asca' ? 'asca' : 'commune');
        var label = esc(e.title) + (e.cycle && e.cycle !== 'all' ? ' <small>· ' + esc(U.CYCLE[e.cycle]) + '</small>' : '');
        return canWrite(p, e) ? '<button type="button" class="' + cls + '" data-act="edit" data-id="' + esc(e._id) + '">' + label + '</button>' : '<span class="' + cls + '">' + label + '</span>';
      };
      var body;
      if (cal.view === 'month') {
        var cells = '';
        for (var i = 0; i < 42; i++) {
          var d = S.addDays(r.start, i), k = S.dateKey(d), inMonth = d.getUTCMonth() === anchor.getUTCMonth();
          cells += '<div class="asca-cal-cell' + (inMonth ? '' : ' dim') + (k === today ? ' today' : '') + '"><span class="asca-cal-d">' + d.getUTCDate() + '</span>' +
            events.filter(function (e) { return e.date === k; }).map(chip).join('') + '</div>';
        }
        body = '<div class="asca-cal-head">' + DAYS.map(function (x) { return '<span>' + x + '</span>'; }).join('') + '</div><div class="asca-cal-grid">' + cells + '</div>';
      } else {
        var n = cal.view === 'day' ? 1 : 7, list = '';
        for (var j = 0; j < n; j++) {
          var dd = S.addDays(r.start, j), kk = S.dateKey(dd), evs = events.filter(function (e) { return e.date === kk; });
          list += '<section class="asca-cal-day' + (kk === today ? ' today' : '') + '"><h4>' + esc(U.fmtDay(kk)) + '</h4>' +
            (evs.length ? evs.map(function (e) { return '<div class="asca-cal-row">' + chip(e) + '<span class="asca-cal-meta">' + esc(TYPE[e.type] || '') + (e.zone ? ' · zone : ' + esc(e.zone) : '') + (e.classeNom ? ' · ' + esc(e.classeNom) : '') + '</span>' + (e.notes ? '<p>' + esc(e.notes) + '</p>' : '') + '</div>'; }).join('') : '<p class="asca-note">Rien de prévu.</p>') + '</section>';
        }
        body = list;
      }
      var title = cal.view === 'month' ? anchor.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : cal.view === 'week' ? 'Semaine ' + U.fmtWeek(S.weekId(anchor)) : U.fmtDay(cal.anchor);
      var tb = '<div class="asca-cal-bar"><div>' + U.btn('', 'prev', { icon: 'fa-chevron-left', aria: 'Période précédente' }) + ' ' + U.btn('Aujourd’hui', 'today') + ' ' + U.btn('', 'next', { icon: 'fa-chevron-right', aria: 'Période suivante' }) + '</div><strong class="asca-cal-title">' + esc(title) + '</strong><div class="asca-seg">' +
        ['day', 'week', 'month'].map(function (v) { return '<button type="button" data-act="view" data-id="' + v + '" class="' + (cal.view === v ? 'on' : '') + '">' + { day: 'Jour', week: 'Semaine', month: 'Mois' }[v] + '</button>'; }).join('') + '</div></div>';
      var legend = '<p class="asca-legend"><span class="asca-ev commune">Tâche commune</span> <span class="asca-ev asca">Activité / tâche spécifique ASCA</span></p>';
      var form = canCreate ? '<form class="asca-form" id="ev-form" novalidate><h3 id="ev-title">Ajouter une activité</h3><input type="hidden" id="f-editing" value=""><div class="asca-grid">' +
        U.field('Date', 'date', { type: 'date', required: true, value: cal.anchor }) + U.field('Intitulé', 'title', { required: true, maxlength: 80 }) +
        U.field('Type', 'type', { options: [['commune', TYPE.commune], ['asca', TYPE.asca]], required: true }) + U.field('Zone (facultatif)', 'zone', { maxlength: 60, placeholder: 'Ex : cour, bloc A' }) +
        U.field('Cycle concerné', 'cycle', { options: cycleOptions(p), required: true }) + U.field('Classe concernée (facultatif)', 'classe', { options: classOptions(classes, p.role === 'surveillant' ? p.cycle : 'all') }) +
        U.field('Notes (facultatif)', 'notes', { textarea: true, maxlength: 400, wide: true }) + '</div><div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-floppy-disk"></i> Enregistrer</button> ' + U.btn('Annuler', 'cancel') + ' <span id="ev-del"></span></div><div class="asca-msg" hidden></div></form>' : '';
      return '<h2>Calendrier</h2><p class="asca-lead">Activités, tâches communes et responsabilités planifiées.</p>' + tb + legend + body + form;
    },
    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.calendar, form = root.querySelector('#ev-form');
      function reset() { if (!form) return; form.reset(); form.querySelector('#f-editing').value = ''; form.querySelector('#ev-title').textContent = 'Ajouter une activité'; form.querySelector('#ev-del').innerHTML = ''; form.querySelector('#f-date').value = cal.anchor; }
      root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return; var act = b.dataset.act;
        if (act === 'prev') { cal.anchor = shift(cal.view, cal.anchor, -1); return refresh(); }
        if (act === 'next') { cal.anchor = shift(cal.view, cal.anchor, 1); return refresh(); }
        if (act === 'today') { cal.anchor = D.today(); return refresh(); }
        if (act === 'view') { cal.view = b.dataset.id; return refresh(); }
        if (act === 'cancel') return reset();
        var ev = M._events.filter(function (x) { return x._id === b.dataset.id; })[0];
        if (act === 'edit' && ev && form) {
          form.querySelector('#f-editing').value = ev._id; form.querySelector('#ev-title').textContent = 'Modifier l’activité';
          ['date', 'title', 'type', 'zone', 'cycle', 'notes'].forEach(function (k) { form.querySelector('#f-' + k).value = ev[k] || ''; });
          form.querySelector('#f-classe').value = ev.classeId || '';
          form.querySelector('#ev-del').innerHTML = U.btn('Supprimer', 'del', { id: ev._id, icon: 'fa-trash', kind: 'danger' }); form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (act === 'del' && ev) {
          if (!window.confirm('Supprimer cette activité ?')) return;
          try { await D.del('asca-calendar', ev._id); refresh(); } catch (err) { U.msg(root, 'err', D.explain(err)); }
        }
      });
      if (!form) return;
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = function (n) { return form.querySelector('#f-' + n).value.trim(); }, editing = f('editing');
        if (!S.parseKey(f('date'))) return U.msg(form, 'err', 'Date invalide.');
        if (!f('title')) return U.msg(form, 'err', 'L’intitulé est obligatoire.');
        var cl = M._classes.filter(function (c) { return c._id === f('classe'); })[0];
        var data = { date: f('date'), title: f('title'), type: f('type'), zone: f('zone'), cycle: p.role === 'surveillant' ? p.cycle : f('cycle'), classeId: cl ? cl._id : null, classeNom: cl ? cl.nom : '', notes: f('notes') };
        var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
        try {
          if (editing) await D.update('asca-calendar', editing, data); else await D.set('asca-calendar', D.newId ? D.newId() : db.collection('asca-calendar').doc().id, Object.assign(data, { createdAt: D.ts(), createdBy: A.state.user.uid }));
          cal.anchor = data.date; refresh();
        } catch (err) { U.msg(form, 'err', D.explain(err)); U.busy(btn, false); }
      });
    }
  };

  /* ═════════════════ RESPONSABILITÉS ═════════════════ */
  var resp = { week: null };
  var RT = { commune: 'Commune', specifique: 'Spécifique ASCA' };
  var RS = { a_faire: 'À faire', en_cours: 'En cours', fait: 'Fait' };

  A.Modules.responsibilities = {
    render: async function (p, ctx) {
      if (!resp.week) resp.week = S.weekId(new Date());
      var items = (await D.list('asca-responsibilities', [['weekId', '==', resp.week]])).sort(function (a, b) { return String(a.type).localeCompare(b.type) || String(a.title).localeCompare(String(b.title), 'fr'); });
      var classes = await classesOf(p), canCreate = Perm.can(p.role, 'responsibilities', 'create', ctx);
      A.Modules.responsibilities._items = items; A.Modules.responsibilities._classes = classes;
      var rows = items.map(function (r) {
        var w = canWrite(p, r);
        return { cells: ['<strong>' + esc(r.title) + '</strong>', r.type === 'specifique' ? U.chip(RT.specifique, 'asca') : U.chip(RT.commune, 'ok'), esc(r.zone || '—'), esc(r.classeNom || 'Toutes'), esc(U.CYCLE[r.cycle] || r.cycle), U.chip(RS[r.status] || r.status, r.status === 'fait' ? 'ok' : ''),
          w ? U.btn('Modifier', 'edit', { id: r._id, icon: 'fa-pen' }) + ' ' + U.btn('Supprimer', 'del', { id: r._id, icon: 'fa-trash', kind: 'danger' }) : ''] };
      });
      var form = canCreate ? '<form class="asca-form" id="resp-form" novalidate><h3 id="resp-title">Ajouter une responsabilité</h3><input type="hidden" id="f-editing" value=""><div class="asca-grid">' +
        U.field('Tâche', 'title', { required: true, maxlength: 80, placeholder: 'Ex : Entretien des tables' }) +
        U.field('Type', 'type', { options: [['commune', 'Tâche commune (toutes les classes)'], ['specifique', 'Tâche spécifique ASCA (classe ambassadrice)']], required: true }) +
        U.field('Zone (facultatif)', 'zone', { maxlength: 60 }) + U.field('Semaine', 'weekId', { options: U.weekOptions(2, 8), value: resp.week, required: true }) +
        U.field('Cycle', 'cycle', { options: cycleOptions(p), required: true }) + U.field('Classe (facultatif)', 'classe', { options: classOptions(classes, p.role === 'surveillant' ? p.cycle : 'all') }) +
        U.field('Statut', 'status', { options: [['a_faire', 'À faire'], ['en_cours', 'En cours'], ['fait', 'Fait']], required: true }) + '</div>' +
        '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-floppy-disk"></i> Enregistrer</button> ' + U.btn('Annuler', 'cancel') + '</div><div class="asca-msg" hidden></div></form>' : '';
      return '<h2>Responsabilités</h2><p class="asca-lead">Tâches communes à toutes les classes et tâches spécifiques ASCA.</p>' +
        U.alert('info', '<i class="fas fa-scale-balanced"></i> <strong>Règle absolue :</strong> les responsabilités supplémentaires de la classe ambassadrice (type « spécifique ASCA ») <strong>n’influencent jamais</strong> son classement. Seuls les cinq critères communs sont évalués.') +
        '<div class="asca-fld"><label for="resp-week">Semaine affichée</label><select id="resp-week">' + U.weekOptions(4, 8).map(function (w) { return '<option value="' + w[0] + '"' + (w[0] === resp.week ? ' selected' : '') + '>' + esc(w[1]) + '</option>'; }).join('') + '</select></div>' +
        U.table(['Tâche', 'Type', 'Zone', 'Classe', 'Cycle', 'Statut', ''], rows, 'Aucune responsabilité pour cette semaine') + form;
    },
    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.responsibilities, form = root.querySelector('#resp-form');
      root.querySelector('#resp-week').addEventListener('change', function (e) { resp.week = e.target.value; refresh(); });
      function reset() { if (!form) return; form.reset(); form.querySelector('#f-editing').value = ''; form.querySelector('#resp-title').textContent = 'Ajouter une responsabilité'; form.querySelector('#f-weekId').value = resp.week; }
      root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return;
        var r = M._items.filter(function (x) { return x._id === b.dataset.id; })[0];
        if (b.dataset.act === 'cancel') return reset();
        if (b.dataset.act === 'edit' && r && form) {
          form.querySelector('#f-editing').value = r._id; form.querySelector('#resp-title').textContent = 'Modifier la responsabilité';
          ['title', 'type', 'zone', 'weekId', 'cycle', 'status'].forEach(function (k) { form.querySelector('#f-' + k).value = r[k] || ''; }); form.querySelector('#f-classe').value = r.classeId || ''; form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (b.dataset.act === 'del' && r) { if (!window.confirm('Supprimer cette responsabilité ?')) return; try { await D.del('asca-responsibilities', r._id); refresh(); } catch (err) { U.msg(root, 'err', D.explain(err)); } }
      });
      if (!form) return;
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = function (n) { return form.querySelector('#f-' + n).value.trim(); }, editing = f('editing');
        if (!f('title')) return U.msg(form, 'err', 'La tâche est obligatoire.');
        if (!S.weekStart(f('weekId'))) return U.msg(form, 'err', 'Semaine invalide.');
        var cl = M._classes.filter(function (c) { return c._id === f('classe'); })[0];
        var data = { title: f('title'), type: f('type'), zone: f('zone'), weekId: f('weekId'), cycle: p.role === 'surveillant' ? p.cycle : f('cycle'), classeId: cl ? cl._id : null, classeNom: cl ? cl.nom : '', status: f('status') };
        var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
        try {
          if (editing) await D.update('asca-responsibilities', editing, data); else await D.set('asca-responsibilities', db.collection('asca-responsibilities').doc().id, Object.assign(data, { createdAt: D.ts(), createdBy: A.state.user.uid }));
          resp.week = data.weekId; refresh();
        } catch (err) { U.msg(form, 'err', D.explain(err)); U.busy(btn, false); }
      });
    }
  };

  /* ═════════════════ CLASSE AMBASSADRICE ═════════════════ */
  var amb = { week: null };

  A.Modules.ambassador = {
    render: async function (p, ctx) {
      var current = S.weekId(new Date()); if (!amb.week) amb.week = current;
      var cycles = p.role === 'surveillant' ? [p.cycle] : ['college', 'lycee'];
      var designs = await Promise.all(['college', 'lycee'].map(function (c) { return D.get('asca-ambassadors', amb.week + '_' + c).catch(function () { return null; }); }));
      var history = (await D.list('asca-ambassadors', [], 60)).sort(function (a, b) { return String(b.weekId).localeCompare(a.weekId) || String(a.cycle).localeCompare(b.cycle); }).slice(0, 20);
      var classes = await classesOf(p), canCreate = Perm.can(p.role, 'ambassador', 'create', ctx);
      A.Modules.ambassador._classes = classes; A.Modules.ambassador._designs = designs;
      var cards = ['college', 'lycee'].map(function (c, i) {
        var d = designs[i];
        return '<div class="asca-amb ' + (d ? 'set' : '') + '"><div class="asca-amb-l">' + esc(U.CYCLE[c]) + '</div><div class="asca-amb-v">' + (d ? '<i class="fas fa-award"></i> ' + esc(d.classeNom) : '—') + '</div>' +
          '<div class="asca-amb-s">' + (d ? 'Désignée' + (d.justification ? ' · modifiée (« ' + esc(d.justification) + ' »)' : '') : 'Aucune désignation') + '</div></div>';
      }).join('');
      var form = canCreate ? '<form class="asca-form" id="amb-form" novalidate><h3>Désigner / modifier la classe ambassadrice</h3><div class="asca-grid">' +
        U.field('Semaine', 'weekId', { options: U.weekOptions(1, 8), value: amb.week, required: true }) +
        U.field('Cycle', 'cycle', { options: cycles.map(function (c) { return [c, U.CYCLE[c]]; }), required: true, disabled: p.role === 'surveillant', value: cycles[0] }) +
        U.field('Classe', 'classe', { options: classOptions(classes, cycles[0]).slice(1), required: true }) +
        U.field('Justification', 'justification', { maxlength: 160, hint: 'Obligatoire pour modifier une désignation existante.' }) + '</div>' +
        '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-award"></i> Enregistrer la désignation</button></div><div class="asca-msg" hidden></div></form>' : '';
      var hist = U.table(['Semaine', 'Cycle', 'Classe'], history.map(function (h) { return { cells: [esc(U.fmtWeek(h.weekId)), esc(U.CYCLE[h.cycle]), '<strong>' + esc(h.classeNom) + '</strong>'] }; }), 'Aucune désignation enregistrée');
      return '<h2>Classe ambassadrice</h2><p class="asca-lead">Une classe est désignée par cycle et par semaine. Le serveur interdit deux désignations contradictoires : modifier une désignation existante exige une justification, journalisée.</p>' +
        '<div class="asca-fld"><label for="amb-week">Semaine affichée</label><select id="amb-week">' + U.weekOptions(4, 8).map(function (w) { return '<option value="' + w[0] + '"' + (w[0] === amb.week ? ' selected' : '') + '>' + esc(w[1]) + '</option>'; }).join('') + '</select></div>' +
        '<div class="asca-amb-grid">' + cards + '</div>' + form + '<h3>Historique</h3>' + hist;
    },
    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.ambassador, form = root.querySelector('#amb-form');
      root.querySelector('#amb-week').addEventListener('change', function (e) { amb.week = e.target.value; refresh(); });
      if (!form) return;
      var cyc = form.querySelector('#f-cycle'), sel = form.querySelector('#f-classe');
      cyc.addEventListener('change', function () { sel.innerHTML = classOptions(M._classes, cyc.value).slice(1).map(function (o) { return '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>'; }).join(''); });
      form.addEventListener('submit', async function (e) {
        e.preventDefault();
        var f = function (n) { return form.querySelector('#f-' + n).value.trim(); };
        var cycle = p.role === 'surveillant' ? p.cycle : f('cycle'), week = f('weekId'), cl = M._classes.filter(function (c) { return c._id === f('classe'); })[0];
        if (!cl) return U.msg(form, 'err', 'Choisissez une classe.');
        if (cl.cycle !== cycle) return U.msg(form, 'err', 'Cette classe n’appartient pas à ce cycle.');
        var id = week + '_' + cycle, btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
        try {
          var existing = await D.get('asca-ambassadors', id);
          if (existing && !f('justification')) { U.msg(form, 'err', 'Une désignation existe déjà pour ce cycle et cette semaine (' + existing.classeNom + ') : saisissez une justification pour la modifier.'); return U.busy(btn, false); }
          var data = { weekId: week, cycle: cycle, classeId: cl._id, classeNom: cl.nom, published: true, designatedBy: A.state.user.uid, designatedAt: D.ts() };
          if (existing) data.justification = f('justification');
          await D.set('asca-ambassadors', id, data);
          var audited = await D.audit(existing ? 'ambassador.modify' : 'ambassador.designate', 'asca-ambassadors/' + id, existing ? { classeNom: existing.classeNom } : null, { classeNom: cl.nom }, f('justification'));
          amb.week = week; refresh();
          if (!audited) U.msg(root, 'err', 'Désignation enregistrée, mais l’événement d’audit n’a pas pu être écrit.');
        } catch (err) { U.msg(form, 'err', D.explain(err)); U.busy(btn, false); }
      });
    }
  };
})();
