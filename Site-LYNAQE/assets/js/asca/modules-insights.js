/* ═══════════════════════════════════════════
   ASCA — Phase 4 : statistiques et archives par année scolaire.
   Statistiques : calculées à la demande à partir des évaluations VALIDÉES (jamais stockées, jamais de zéro inventé).
   Archives : instantané d'une année, créé par l'administrateur, que les règles interdisent de modifier ensuite ;
   il ne contient que des agrégats par classe (aucune note individuelle d'élève).
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc, D = A.Data, U = A.UI, Perm = A.Permissions, I = A.Insights, S = A.Scoring, W = A.Workflow;
  A.Modules = A.Modules || {};
  var ms = function (v) { return W.toMs(v); };
  var fmtDT = function (v) { var t = ms(v); return t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Dakar' }) : ''; };
  var num = function (v) { return v === null || v === undefined ? '—' : String(v).replace('.', ','); };

  /** Évaluations de l'année selon le rôle (l'administration et la Direction par plage de dates ; le surveillant par cycle). */
  async function loadEvals(p, year) {
    var b = I.yearBounds(year), list;
    if (p.role === 'surveillant') list = await D.list(A.COL.EVALUATIONS, [['cycle', '==', p.cycle]], 8000);
    else list = await D.list(A.COL.EVALUATIONS, [['date', '>=', b.from], ['date', '<=', b.to]], 8000);
    return list.filter(function (e) { return e.date >= b.from && e.date <= b.to; });
  }
  function classesFor(p, list) { return p.role === 'surveillant' ? list.filter(function (c) { return c.cycle === p.cycle; }) : list; }
  function yearSelect(id, years, cur) { return '<div class="asca-fld"><label for="' + id + '">Année scolaire</label><select id="' + id + '">' + years.map(function (y) { return '<option value="' + y + '"' + (y === cur ? ' selected' : '') + '>' + y.replace('-', ' – ') + '</option>'; }).join('') + '</select></div>'; }

  /* ───────── Graphiques SVG (aucune bibliothèque ; couleurs du site ; tableau équivalent fourni) ───────── */
  function lineChart(rows) {
    var W_ = 640, H = 220, L = 38, R = 12, T = 12, B = 30, n = rows.length;
    if (!n) return '';
    var x = function (i) { return L + (n === 1 ? (W_ - L - R) / 2 : i * (W_ - L - R) / (n - 1)); }, y = function (v) { return T + (20 - v) * (H - T - B) / 20; };
    var grid = [0, 5, 10, 15, 20].map(function (v) { return '<line x1="' + L + '" x2="' + (W_ - R) + '" y1="' + y(v) + '" y2="' + y(v) + '" class="g"/><text x="' + (L - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end">' + v + '</text>'; }).join('');
    function series(key, cls) {
      var pts = rows.map(function (r, i) { return r[key] === null ? null : [x(i), y(r[key]), r[key], r.weekId]; });
      var path = '', open = false;
      pts.forEach(function (pt) { if (!pt) { open = false; return; } path += (open ? 'L' : 'M') + pt[0].toFixed(1) + ' ' + pt[1].toFixed(1) + ' '; open = true; });
      return '<path d="' + path + '" class="s ' + cls + '"/>' + pts.filter(Boolean).map(function (pt) { return '<circle cx="' + pt[0].toFixed(1) + '" cy="' + pt[1].toFixed(1) + '" r="3.5" class="d ' + cls + '"><title>' + esc(pt[3] + ' : ' + num(pt[2])) + '</title></circle>'; }).join('');
    }
    var step = Math.max(1, Math.ceil(n / 8)), labels = rows.map(function (r, i) { return i % step === 0 ? '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(r.weekId.slice(5)) + '</text>' : ''; }).join('');
    return '<svg class="asca-chart" viewBox="0 0 ' + W_ + ' ' + H + '" role="img" aria-label="Moyenne hebdomadaire par cycle">' + grid + series('college', 'c1') + series('lycee', 'c2') + labels + '</svg>' +
      '<div class="asca-legend"><span><i class="asca-sw c1"></i> Collège</span><span><i class="asca-sw c2"></i> Lycée</span></div>';
  }
  function bars(rows, max) {
    return '<div class="asca-bars">' + rows.map(function (r) {
      var pct = r.value === null ? 0 : Math.max(2, Math.round(r.value / max * 100));
      return '<div class="asca-bar"><span class="asca-bar-l" title="' + esc(r.label) + '">' + esc(r.label) + (r.sub ? ' <small>' + esc(r.sub) + '</small>' : '') + '</span><span class="asca-bar-t"><i style="width:' + pct + '%" class="' + (r.cls || '') + '"></i></span><b>' + (r.value === null ? 'sans donnée' : num(r.value)) + '</b></div>';
    }).join('') + '</div>';
  }

  /* ═════════════════ STATISTIQUES ═════════════════ */
  var ST = A.Modules.stats = { _year: null };
  ST.render = async function (p, ctx) {
    var year = ST._year || I.currentSchoolYear();
    var admin = p.role === 'admin_asca', inst = ['directeur_etudes', 'colonel', 'encadrement'].indexOf(p.role) >= 0;
    var res = await Promise.all([
      loadEvals(p, year), D.list(A.COL.CLASSES, [], 200),
      D.list(A.COL.INITIATIVES, [], 300),
      (admin || inst) ? D.list(A.COL.REPORTS, [], 300) : D.list(A.COL.REPORTS, [['cycle', '==', p.cycle]], 200),
      admin ? D.list(A.COL.MEDIA, [], 500) : (p.role === 'surveillant' ? D.list(A.COL.MEDIA, [['cycle', '==', p.cycle]], 500) : D.list(A.COL.MEDIA, [['validated', '==', true]], 500))
    ]);
    var evals = res[0], classes = classesFor(p, res[1]).map(function (c) { return { id: c._id, nom: c.nom, cycle: c.cycle }; });
    var cfg = await D.criteriaResolver(evals), weeks = I.weeksOfYear(year), b = I.yearBounds(year);
    var st = I.statsFor(evals, classes, cfg, weeks);
    var reports = res[3].filter(function (r) { return weeks.indexOf(r.weekId) >= 0; });
    var inis = res[2].filter(function (i) { var t = ms(i.createdAt); if (!t) return false; var k = S.dateKey(new Date(t)); return k >= b.from && k <= b.to; });
    var media = res[4].filter(function (m) { var t = ms(m.createdAt); if (!t) return false; var k = S.dateKey(new Date(t)); return k >= b.from && k <= b.to; });
    var rStat = I.tally(reports), iStat = I.tally(inis);
    var years = I.yearsFrom(evals.map(function (e) { return e.date; }));
    if (years.indexOf(year) < 0) years.unshift(year);

    var T = st.totals;
    var kpi = function (icon, label, value, sub) { return '<div class="asca-stat"><div class="asca-stat-l"><i class="fas ' + icon + '"></i> ' + esc(label) + '</div><div class="asca-stat-v">' + esc(value) + '</div><div class="asca-stat-s">' + esc(sub || '') + '</div></div>'; };
    var cards = '<div class="asca-stats">' +
      kpi('fa-clipboard-check', 'Journées validées', T.validatedDays, T.weeksWithData + ' semaine(s) avec données') +
      kpi('fa-school', 'Classes évaluées', T.classesEvaluated + ' / ' + T.classes, 'au moins une journée validée') +
      kpi('fa-percent', 'Couverture', T.coverage === null ? '—' : T.coverage + ' %', 'journées validées / attendues') +
      kpi('fa-file-lines', 'Rapports validés', (rStat.valide || 0) + (rStat.archive || 0), reports.length + ' rapport(s) au total') +
      kpi('fa-lightbulb', 'Initiatives réalisées', iStat.realisee || 0, inis.length + ' proposée(s) cette année') +
      kpi('fa-images', 'Médias publiés', media.filter(function (m) { return m.published; }).length, media.length + ' média(s) au total') + '</div>';
    var classBars = st.perClass.length ? bars(st.perClass.map(function (c) { return { label: c.nom, sub: U.CYCLE[c.cycle] || '', value: c.average, cls: c.cycle === 'college' ? 'c1' : 'c2' }; }), 20) : '';
    var iniBars = Object.keys(W.INITIATIVE_STATUS).filter(function (k) { return iStat[k]; }).map(function (k) { return { label: W.INITIATIVE_STATUS[k], value: iStat[k], cls: k === 'realisee' ? 'ok' : '' }; });
    var repBars = Object.keys(W.REPORT_STATUS).filter(function (k) { return rStat[k]; }).map(function (k) { return { label: W.REPORT_STATUS[k], value: rStat[k], cls: k === 'valide' ? 'ok' : '' }; });
    var maxI = Math.max.apply(null, iniBars.concat(repBars).map(function (r) { return r.value; }).concat([1]));
    var table = st.perWeek.length ? U.table(['Semaine', 'Collège', 'Lycée', 'Classes classées', 'Journées'], st.perWeek.map(function (r) { return { cells: [esc(U.fmtWeek(r.weekId)), esc(num(r.college)), esc(num(r.lycee)), esc(r.classes), esc(r.days)] }; })) : '';
    return '<h2>Statistiques</h2><p class="asca-lead">Indicateurs de l’année scolaire, calculés à partir des évaluations <strong>validées</strong>. Une semaine ou une classe sans évaluation validée apparaît « sans donnée » : jamais comme un zéro.</p>' +
      yearSelect('st-year', years, year) + cards +
      (st.perWeek.length ? '<section class="asca-panel"><h3>Moyenne hebdomadaire par cycle</h3>' + lineChart(st.perWeek) + '<details class="asca-details"><summary>Voir les valeurs</summary>' + table + '</details></section>' : U.alert('', '<i class="fas fa-circle-info"></i> Aucune évaluation validée pour cette année scolaire : les graphiques apparaîtront dès la première validation.')) +
      (classBars ? '<section class="asca-panel"><h3>Moyenne par classe sur l’année</h3>' + classBars + '</section>' : '') +
      ((iniBars.length || repBars.length) ? '<div class="asca-two">' + (iniBars.length ? '<section class="asca-panel"><h3>Initiatives par statut</h3>' + bars(iniBars, maxI) + '</section>' : '') + (repBars.length ? '<section class="asca-panel"><h3>Rapports par statut</h3>' + bars(repBars, maxI) + '</section>' : '') + '</div>' : '');
  };
  ST.bind = function (root, p, ctx, refresh) {
    var s = root.querySelector('#st-year'); if (s) s.addEventListener('change', function () { ST._year = s.value; refresh(); });
  };

  /* ═════════════════ ARCHIVES ═════════════════ */
  var AR = A.Modules.archives = { _year: null, _docs: [] };
  function archiveCard(a) {
    var s = a.summary || {};
    var facts = [['Semaines classées', s.weeksWithRanking], ['Journées validées', s.validatedDays], ['Classes ambassadrices', s.ambassadorDesignations], ['Rapports validés', (s.reportsValidated || 0) + ' / ' + (s.reports || 0)], ['Initiatives réalisées', (s.initiativesDone || 0) + ' / ' + (s.initiatives || 0)], ['Médias publiés', (s.mediaPublished || 0) + ' / ' + (s.mediaTotal || 0)]];
    var weeks = (a.weeks || []).map(function (w) {
      return '<h4>' + esc(U.fmtWeek(w.weekId)) + '</h4>' + U.table(['Rang', 'Classe', 'Cycle', 'Moyenne', 'Journées'], w.rows.map(function (r) { return { cells: ['<strong>' + esc(r.rank) + '</strong>', esc(r.classe), esc(U.CYCLE[r.cycle] || r.cycle), esc(num(r.average)), esc(r.days)] }; }));
    }).join('');
    var amb = (a.ambassadors || []).length ? U.table(['Semaine', 'Cycle', 'Classe ambassadrice'], a.ambassadors.map(function (x) { return { cells: [esc(U.fmtWeek(x.weekId)), esc(U.CYCLE[x.cycle] || x.cycle), '<strong>' + esc(x.classe) + '</strong>'] }; })) : '<p class="asca-note">Aucune désignation.</p>';
    return '<article class="asca-evalcard locked"><header><div><h3>Année scolaire ' + esc(String(a.year).replace('-', ' – ')) + '</h3><small>Archivée le ' + esc(fmtDT(a.closedAt)) + ' · instantané non modifiable</small></div><div>' + U.chip('Archivée', 'ok') + '</div></header>' +
      '<div class="asca-facts">' + facts.map(function (f) { return '<div><b>' + esc(f[1] == null ? 0 : f[1]) + '</b><span>' + esc(f[0]) + '</span></div>'; }).join('') + '</div>' +
      '<details class="asca-details"><summary>Classements par semaine</summary>' + (weeks || '<p class="asca-note">Aucun classement.</p>') + '</details>' +
      '<details class="asca-details"><summary>Historique des classes ambassadrices</summary>' + amb + '</details>' +
      '<div class="asca-actions"><button type="button" class="asca-b" data-act="csv" data-id="' + esc(a._id) + '"><i class="fas fa-file-csv"></i> Exporter les classements (CSV)</button></div></article>';
  }
  AR.render = async function (p, ctx) {
    var canArchive = Perm.can(p.role, 'archives', 'archive', ctx);
    var docs = (await D.list('asca-archives', [], 60)).sort(function (a, b) { return String(b.year).localeCompare(a.year); });
    AR._docs = docs;
    var have = {}; docs.forEach(function (d) { have[d.year] = true; });
    var year = AR._year || I.currentSchoolYear();
    var years = I.yearsFrom([], new Date()); [-1, -2].forEach(function (k) { var cur = Number(I.currentSchoolYear().slice(0, 4)) + k; years.push(cur + '-' + (cur + 1)); });
    var form = canArchive ? '<form class="asca-form" id="arc-form" novalidate><h3>Archiver une année scolaire</h3><p class="asca-note">L’archive est un <strong>instantané définitif</strong> : classements par semaine, classes ambassadrices, rapports, initiatives et médias de l’année. Elle ne contient aucune note individuelle d’élève et ne peut plus être modifiée ni supprimée. Vérifiez que toutes les évaluations de l’année sont validées avant d’archiver.</p>' +
      '<div class="asca-grid">' + yearSelect('arc-year', years.filter(function (y, i, l) { return l.indexOf(y) === i; }).sort().reverse(), year) + '</div>' +
      '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-box-archive"></i> Archiver cette année</button></div><div class="asca-msg" hidden></div></form>' : '';
    return '<h2>Archives</h2><p class="asca-lead">Conservation par année scolaire : classements, classes ambassadrices, rapports, initiatives et médias.</p>' + form +
      (docs.length ? docs.map(archiveCard).join('') : '<div class="asca-empty small"><i class="fas fa-box-archive"></i><strong>Aucune année archivée pour le moment</strong></div>') + '<div class="asca-msg" hidden></div>';
  };
  AR.bind = function (root, p, ctx, refresh) {
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act="csv"]'); if (!b) return;
      var a = AR._docs.filter(function (d) { return d._id === b.dataset.id; })[0]; if (!a) return;
      U.download('asca-archive-' + a.year + '.csv', I.archiveCsv(a));
    });
    var y = root.querySelector('#arc-year'); if (y) y.addEventListener('change', function () { AR._year = y.value; });
    var form = root.querySelector('#arc-form'); if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var year = form.querySelector('#arc-year').value, btn = form.querySelector('button[type=submit]');
      if (AR._docs.some(function (d) { return d.year === year; })) return U.msg(form, 'err', 'L’année ' + year + ' est déjà archivée : une archive n’est jamais remplacée.');
      U.busy(btn, true); U.msg(form, '', '');
      try {
        var b = I.yearBounds(year);
        var res = await Promise.all([D.list(A.COL.EVALUATIONS, [['date', '>=', b.from], ['date', '<=', b.to]], 8000), D.list(A.COL.CLASSES, [], 300), D.list(A.COL.AMBASSADORS, [], 400), D.list(A.COL.REPORTS, [], 500), D.list(A.COL.INITIATIVES, [], 500), D.list(A.COL.MEDIA, [], 1000)]);
        var evals = res[0], pending = evals.filter(function (x) { return x.status !== 'validee'; }).length;
        if (pending && !window.confirm(pending + ' évaluation(s) de cette année ne sont pas validées : elles ne seront pas comptées dans l’archive. Archiver quand même ?')) return U.busy(btn, false);
        if (!window.confirm('Archiver définitivement l’année scolaire ' + year + ' ? Cette archive ne pourra plus être modifiée.')) return U.busy(btn, false);
        var cfg = await D.criteriaResolver(evals);
        var snap = I.buildArchive(year, { evals: evals, classes: res[1].map(function (c) { return { id: c._id, nom: c.nom, cycle: c.cycle }; }), config: cfg, ambassadors: res[2], reports: res[3], initiatives: res[4], media: res[5] });
        await D.set('asca-archives', year, Object.assign(D.clean(snap), { closedBy: A.state.user.uid, closedAt: D.ts() }));
        await D.audit('archive.create', 'asca-archives/' + year, null, snap.summary, '');
        refresh();
      } catch (ex) { U.msg(form, 'err', D.explain(ex)); U.busy(btn, false); }
    });
  };
})();
