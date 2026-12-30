/* ═══════════════════════════════════════════
   ASCA PRIVÉ — Évaluations quotidiennes et classement des classes

   Cycle de vie d'une évaluation : brouillon → soumise → VALIDÉE (administrateur) → verrouillée.
   Une évaluation validée ne se corrige que par l'administration, avec justification journalisée.
   Une journée non évaluée n'existe pas : elle est exclue des moyennes, jamais transformée en zéro.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, Perm = A.Permissions, D = A.Data, U = A.UI, S = A.Scoring, C = A.Criteria, esc = A.esc, COL = A.COL;
  A.Modules = A.Modules || {};
  var EVAL = 'asca-evaluations', PUB = 'asca-public-rankings';

  var STATUS = { brouillon: ['Brouillon', ''], soumise: ['Soumise', 'warn'], validee: ['Validée · verrouillée', 'ok'] };
  var evalState = { date: null };
  var rk = { week: null, cycle: 'all' };

  function numOrNull(v) { v = String(v).trim().replace(',', '.'); return v === '' ? null : Number(v); }
  function evalId(date, classeId) { return date + '_' + classeId; }

  /* ═════════════════ ÉVALUATIONS ═════════════════ */
  A.Modules.evaluations = {
    render: async function (p, ctx) {
      var date = evalState.date || D.today(); evalState.date = date;
      var cfg = await D.criteria(), canEnter = Perm.can(p.role, 'evaluations', 'create', ctx);
      var evFilter = [['date', '==', date]];
      if (p.role === 'surveillant') evFilter.push(['cycle', '==', p.cycle]);
      if (p.role === 'admin_classe') { if (!p.classeId) return '<h2>Évaluations</h2>' + U.alert('warn', 'Aucune classe n’est associée à votre compte : contactez un responsable ASCA.'); evFilter.push(['classeId', '==', p.classeId]); }
      var classes = (await D.list(COL.CLASSES, p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [])).sort(function (a, b) { return String(a.cycle).localeCompare(b.cycle) || String(a.nom).localeCompare(String(b.nom), 'fr'); });
      if (p.role === 'admin_classe') classes = classes.filter(function (c) { return c._id === p.classeId; });
      var evals = await D.list(EVAL, evFilter), byClass = {}; evals.forEach(function (e) { byClass[e.classeId] = e; });
      var resolver = await D.criteriaResolver(evals);
      var M = A.Modules.evaluations; M._cfg = cfg; M._classes = classes; M._byClass = byClass; M._resolver = resolver; M._date = date;
      var validate = Perm.can(p.role, 'evaluations', 'validate', ctx);

      var cards = classes.map(function (c) {
        var e = byClass[c._id], status = e ? e.status : null, locked = status === 'validee', editable = canEnter && !locked && (p.role === 'admin_asca' || c.cycle === p.cycle);
        var crit = (e ? resolver(e) : cfg), sc = e ? e.scores || {} : {};
        var avg = e ? S.dailyAverage(sc, crit) : null;
        var inputs = crit.criteria.map(function (k) {
          return '<label class="asca-score"><span title="' + esc(k.hint) + '">' + esc(k.label) + ' <small>×' + k.coef + '</small></span><input type="number" inputmode="decimal" min="0" max="20" step="0.5" data-k="' + k.key + '" value="' + (sc[k.key] == null ? '' : sc[k.key]) + '" placeholder="/20"' + (editable ? '' : ' disabled') + '></label>';
        }).join('');
        var actions = '';
        if (editable) actions = U.btn('Enregistrer le brouillon', 'save', { id: c._id, icon: 'fa-floppy-disk' }) + ' ' + U.btn('Soumettre', 'submit', { id: c._id, icon: 'fa-paper-plane', kind: 'primary' }) +
          (validate && e ? ' ' + U.btn('Valider', 'validate', { id: c._id, icon: 'fa-lock', kind: 'ok' }) : '');
        else if (locked && validate) actions = U.btn('Corriger (exceptionnel)', 'correct', { id: c._id, icon: 'fa-pen' });
        return '<section class="asca-evalcard' + (locked ? ' locked' : '') + '" data-class="' + esc(c._id) + '"><header><div><h3>' + esc(c.nom) + U.sim(c) + '</h3><small>' + esc(U.CYCLE[c.cycle] || '') + '</small></div>' +
          (status ? U.chip(STATUS[status][0], STATUS[status][1]) : U.chip('Non évaluée', 'off')) + '</header>' +
          '<div class="asca-scores">' + inputs + '</div>' +
          '<label class="asca-fld wide"><span>Observation (facultatif)</span><input type="text" data-k="comment" maxlength="200" value="' + esc(e ? e.comment || '' : '') + '"' + (editable ? '' : ' disabled') + '></label>' +
          '<div class="asca-evalfoot"><div class="asca-avg">Moyenne de la journée <strong data-avg>' + (avg === null ? '—' : avg.toFixed(2)) + '</strong><small> /20 · proposée</small></div><div class="asca-actions">' + actions + '</div></div>' +
          (locked && validate ? '<div class="asca-corr" hidden><label class="asca-fld wide"><span>Justification de la correction *</span><input type="text" data-k="justification" maxlength="200"></label>' + U.btn('Enregistrer la correction', 'save-correction', { id: c._id, icon: 'fa-floppy-disk', kind: 'primary' }) + '</div>' : '') + '</section>';
      }).join('');

      var bar = '<div class="asca-cal-bar"><div>' + U.btn('Jour précédent', 'prev', { icon: 'fa-chevron-left' }) + ' ' + U.btn('Aujourd’hui', 'today') + ' ' + U.btn('Jour suivant', 'next', { iconEnd: 'fa-chevron-right' }) + '</div>' +
        '<div class="asca-fld"><label for="ev-date">Journée évaluée</label><input type="date" id="ev-date" value="' + date + '"></div></div>';
      return '<h2>Évaluations</h2><p class="asca-lead">' + esc(U.fmtDay(date)) + ' · ' + esc(U.fmtWeek(S.weekId(S.parseKey(date)))) + '</p>' +
        U.alert('info', '<i class="fas fa-circle-info"></i> Cinq critères communs notés sur 20 (critères version <strong>' + cfg.version + '</strong>). Une journée doit être <strong>complète</strong> pour être validée. Une évaluation validée est verrouillée.' + (canEnter ? '' : ' Vous consultez en lecture seule.')) +
        bar + (cards || '<div class="asca-empty small"><i class="fas fa-school"></i><strong>Aucune classe à évaluer</strong><small>Créez d’abord les classes dans « Classes et cycles ».</small></div>') + '<div class="asca-msg" hidden></div>';
    },

    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.evaluations;
      function card(id) { return root.querySelector('.asca-evalcard[data-class="' + id + '"]'); }
      function read(cardEl, cfg) {
        var scores = {}, ok = true;
        C.KEYS.forEach(function (k) {
          var inp = cardEl.querySelector('[data-k="' + k + '"]'); var v = inp ? numOrNull(inp.value) : null;
          if (v !== null && !C.isValidScore(v)) ok = false; scores[k] = v;
        });
        return { ok: ok, scores: scores, comment: cardEl.querySelector('[data-k="comment"]').value.trim() };
      }
      function cfgFor(id) { var e = M._byClass[id]; return e ? M._resolver(e) : M._cfg; }
      function setAvg(cardEl, id) {
        var r = read(cardEl), el = cardEl.querySelector('[data-avg]'), a = r.ok ? S.dailyAverage(r.scores, cfgFor(id)) : null;
        el.textContent = a === null ? '—' : a.toFixed(2);
      }
      root.addEventListener('input', function (e) { var c = e.target.closest('.asca-evalcard'); if (c && e.target.dataset.k && e.target.dataset.k !== 'comment' && e.target.dataset.k !== 'justification') setAvg(c, c.dataset.class); });

      function nav(delta) { evalState.date = S.dateKey(S.addDays(S.parseKey(evalState.date), delta)); refresh(); }
      var dateEl = root.querySelector('#ev-date'); if (dateEl) dateEl.addEventListener('change', function () { if (S.parseKey(dateEl.value)) { evalState.date = dateEl.value; refresh(); } });

      async function persist(id, status, btn) {
        var c = M._classes.filter(function (x) { return x._id === id; })[0], cardEl = card(id), e = M._byClass[id], r = read(cardEl);
        if (!r.ok) { U.msg(root, 'err', 'Chaque note doit être comprise entre 0 et 20.'); return; }
        U.busy(btn, true);
        try {
          var data = { date: M._date, weekId: S.weekId(S.parseKey(M._date)), classeId: c._id, classeNom: c.nom, cycle: c.cycle, scores: r.scores, comment: r.comment, status: status,
            criteriaVersion: e ? e.criteriaVersion : M._cfg.version, byUid: e ? e.byUid : A.state.user.uid, updatedAt: D.ts() };
          if (c.simulation) data.simulation = true; // une évaluation de classe simulée reste marquée simulation
          await D.set(EVAL, evalId(M._date, c._id), data); refresh();
        } catch (err) { U.msg(root, 'err', D.explain(err)); U.busy(btn, false); }
      }

      root.addEventListener('click', async function (ev) {
        var b = ev.target.closest('[data-act]'); if (!b) return; var act = b.dataset.act, id = b.dataset.id;
        if (act === 'prev') return nav(-1); if (act === 'next') return nav(1);
        if (act === 'today') { evalState.date = D.today(); return refresh(); }
        if (act === 'save') return persist(id, 'brouillon', b);
        if (act === 'submit') return persist(id, 'soumise', b);
        var cardEl = id && card(id), e = id && M._byClass[id];
        if (act === 'validate' && e) {
          var r = read(cardEl);
          if (!r.ok || !C.KEYS.every(function (k) { return r.scores[k] !== null; })) return U.msg(root, 'err', 'Une journée doit être complète (cinq notes) pour être validée.');
          if (!window.confirm('Valider cette évaluation ? Elle sera verrouillée : seule l’administration pourra la corriger, avec justification.')) return;
          U.busy(b, true);
          try {
            // On enregistre d'abord les notes affichées, puis on valide : la validation porte sur ce que l'administrateur a sous les yeux.
            if (JSON.stringify(r.scores) !== JSON.stringify(e.scores) || r.comment !== (e.comment || '')) await D.update(EVAL, e._id, { scores: r.scores, comment: r.comment, status: 'soumise', updatedAt: D.ts() });
            await D.update(EVAL, e._id, { status: 'validee', validatedBy: A.state.user.uid, validatedAt: D.ts(), updatedAt: D.ts() });
            await D.audit('evaluation.validate', EVAL + '/' + e._id, { status: e.status }, { status: 'validee', scores: r.scores }); refresh();
          } catch (err) { U.msg(root, 'err', D.explain(err)); U.busy(b, false); }
        }
        if (act === 'correct' && cardEl) {
          cardEl.querySelectorAll('input[data-k]').forEach(function (i) { i.disabled = false; }); cardEl.querySelector('.asca-corr').hidden = false; b.disabled = true;
        }
        if (act === 'save-correction' && e) {
          var rc = read(cardEl), just = cardEl.querySelector('[data-k="justification"]').value.trim();
          if (!rc.ok) return U.msg(root, 'err', 'Chaque note doit être comprise entre 0 et 20.');
          if (!just) return U.msg(root, 'err', 'Une justification est obligatoire pour corriger une évaluation validée.');
          U.busy(b, true);
          try {
            await D.update(EVAL, e._id, { scores: rc.scores, comment: rc.comment, justification: just, correctedBy: A.state.user.uid, updatedAt: D.ts() });
            var ok = await D.audit('evaluation.correction', EVAL + '/' + e._id, { scores: e.scores }, { scores: rc.scores }, just);
            refresh(); if (!ok) U.msg(root, 'err', 'Correction enregistrée, mais l’événement d’audit n’a pas pu être écrit.');
          } catch (err) { U.msg(root, 'err', D.explain(err)); U.busy(b, false); }
        }
      });
    }
  };

  /* ═════════════════ CLASSEMENT ═════════════════ */
  var LIVE_ROLES = ['admin_asca', 'surveillant', 'directeur_etudes', 'colonel', 'encadrement'];

  A.Modules.rankings = {
    render: async function (p, ctx) {
      var current = S.weekId(new Date()); if (!rk.week) rk.week = current;
      var live = LIVE_ROLES.indexOf(p.role) >= 0, M = A.Modules.rankings, snapshot = null, rows = null, note = '';
      try { snapshot = await D.get(PUB, rk.week); } catch (e) { /* lecture refusée ou indisponible : traité plus bas */ }
      if (live) {
        var f = p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [];
        // Les documents Firestore portent leur identifiant dans _id ; le calcul attend { id, nom, cycle }
        var classes = (await D.list(COL.CLASSES, f)).map(function (c) { return { id: c._id, nom: c.nom, cycle: c.cycle }; }), prev = S.previousWeekId(rk.week);
        var evals = (await D.list(EVAL, [['weekId', '==', rk.week]].concat(f))).concat(await D.list(EVAL, [['weekId', '==', prev]].concat(f)));
        var resolver = await D.criteriaResolver(evals);
        rows = S.rankWeek(classes, evals, rk.week, resolver);
        M._rows = rows;
        note = '<i class="fas fa-calculator"></i> Calcul effectué ici à partir des évaluations <strong>validées</strong> uniquement (aucune valeur stockée). Les calculs officiels côté serveur viendront avec les Cloud Functions.' + (p.role === 'surveillant' ? ' Vous voyez les classes de votre cycle.' : '');
      } else if (snapshot && Array.isArray(snapshot.rows)) {
        rows = snapshot.rows.map(function (r) { return Object.assign({ evolution: null, status: r.rank ? 'classée' : 'non évaluée' }, r); });
        note = '<i class="fas fa-bullhorn"></i> Classement publié par l’administration.';
      }
      if (rows && rk.cycle !== 'all') rows = rows.filter(function (r) { return r.cycle === rk.cycle; });
      var table = rows ? U.table(['Rang', 'Classe', 'Cycle', 'Moyenne /20', 'Journées évaluées', 'Évolution', 'Statut'], rows.map(function (r) {
        var evo = r.evolution == null ? '—' : (r.evolution > 0 ? '<span class="up"><i class="fas fa-caret-up" aria-hidden="true"></i> +' + r.evolution.toFixed(2) + '</span>' : r.evolution < 0 ? '<span class="down"><i class="fas fa-caret-down" aria-hidden="true"></i> ' + r.evolution.toFixed(2) + '</span>' : '= 0,00');
        return { cells: [r.rank ? '<strong class="asca-rank">' + r.rank + '</strong>' : '—', '<strong>' + esc(r.classe) + '</strong>', esc(U.CYCLE[r.cycle] || r.cycle || ''), r.average == null ? '—' : Number(r.average).toFixed(2), esc(r.days != null ? r.days : '—'), evo, U.chip(r.status || '', r.status === 'classée' ? 'ok' : 'off')] };
      }), 'Aucune classe à classer') : U.alert('warn', 'Le classement de cette semaine n’a pas encore été publié par l’administration.');
      var canPublish = p.role === 'admin_asca' && rows && rows.some(function (r) { return r.rank; });
      var weekSel = '<div class="asca-cal-bar"><div class="asca-fld"><label for="rk-week">Semaine</label><select id="rk-week">' + U.weekOptions(8, 0).map(function (w) { return '<option value="' + w[0] + '"' + (w[0] === rk.week ? ' selected' : '') + '>' + esc(w[1]) + '</option>'; }).join('') + '</select></div>' +
        '<div class="asca-fld"><label for="rk-cycle">Cycle</label><select id="rk-cycle">' + [['all', 'Tous'], ['college', 'Collège'], ['lycee', 'Lycée']].map(function (c) { return '<option value="' + c[0] + '"' + (c[0] === rk.cycle ? ' selected' : '') + '>' + c[1] + '</option>'; }).join('') + '</select></div></div>';
      return '<h2>Classements</h2><p class="asca-lead">Classement des classes sur les <strong>cinq critères communs</strong> comparables. Les tâches spécifiques ASCA n’y entrent jamais ; les journées non évaluées sont exclues, jamais comptées zéro.</p>' +
        weekSel + (note ? U.alert('info', note) : '') + (snapshot && live ? U.alert('ok', '<i class="fas fa-circle-check"></i> Ce classement a été publié (' + esc(A.fmtDate(snapshot.publishedAt)) + ').') : '') + table +
        (canPublish ? '<div class="asca-actions">' + U.btn(snapshot ? 'Republier ce classement' : 'Publier ce classement', 'publish', { icon: 'fa-bullhorn', kind: 'primary' }) + '</div>' : '') + '<div class="asca-msg" hidden></div>';
    },
    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.rankings;
      root.querySelector('#rk-week').addEventListener('change', function (e) { rk.week = e.target.value; refresh(); });
      root.querySelector('#rk-cycle').addEventListener('change', function (e) { rk.cycle = e.target.value; refresh(); });
      root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-act="publish"]'); if (!b) return;
        if (!window.confirm('Publier ce classement ? Il deviendra visible dans l’espace public ASCA (classes et moyennes uniquement).')) return;
        U.busy(b, true);
        try {
          var rows = M._rows.filter(function (r) { return r.rank; }).map(function (r) { return { rank: r.rank, classe: r.classe, cycle: r.cycle, average: r.average, days: r.days, evolution: r.evolution }; });
          var data = { weekId: rk.week, period: U.fmtWeek(rk.week), rows: rows, published: true, publishedAt: D.ts(), publishedBy: A.state.user.uid, note: 'Calcul effectué dans le navigateur à partir des évaluations validées.' };
          await D.set(PUB, rk.week, data);
          await D.audit('ranking.publish', PUB + '/' + rk.week, null, { weekId: rk.week, classes: rows.length }); refresh();
        } catch (err) { U.msg(root, 'err', D.explain(err)); U.busy(b, false); }
      });
    }
  };
})();
