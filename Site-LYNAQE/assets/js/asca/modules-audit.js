/* ═══════════════════════════════════════════
   ASCA — Phase 5 : journal d'audit (consultation, lecture seule, administrateur ASCA).
   Le journal est en AJOUT SEUL côté serveur : auteur et heure sont imposés par la règle, rien ne peut être modifié
   ni supprimé. Limite assumée (sans Cloud Functions) : l'événement est écrit par le navigateur après l'opération,
   donc le journal est infalsifiable mais pas garanti exhaustif.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc, D = A.Data, U = A.UI, Perm = A.Permissions, I = A.Insights;
  A.Modules = A.Modules || {};
  var AU = A.Modules.audit = { _rows: [], _users: {}, _f: { q: '', family: '', role: '', from: '', to: '' } };
  var LIMIT = 500;

  var LABEL = {
    'evaluation.validate': 'Évaluation validée', 'evaluation.correction': 'Évaluation corrigée', 'ambassador.designate': 'Classe ambassadrice désignée', 'ambassador.modify': 'Désignation modifiée',
    'user.create': 'Compte créé', 'user.activate': 'Compte réactivé', 'user.deactivate': 'Compte désactivé', 'user.delete': 'Compte supprimé', 'user.reset': 'Mot de passe réinitialisé', 'settings.criteria': 'Critères modifiés',
    'class.create': 'Classe créée', 'class.update': 'Classe modifiée', 'class.delete': 'Classe supprimée', 'report.validate': 'Rapport validé', 'report.correction': 'Correction de rapport demandée', 'report.archive': 'Rapport archivé',
    'initiative.status': 'Statut d’initiative modifié', 'initiative.publish': 'Initiative publiée', 'initiative.unpublish': 'Initiative retirée du public', 'initiative.delete': 'Initiative supprimée',
    'announcement.publish': 'Annonce publiée', 'announcement.archive': 'Annonce archivée', 'announcement.delete': 'Annonce supprimée', 'media.upload': 'Médias téléversés', 'media.validate': 'Média validé',
    'media.consent': 'Consentement confirmé', 'media.unvalidate': 'Validation retirée', 'media.publish': 'Média publié', 'media.unpublish': 'Média dépublié', 'media.delete': 'Média supprimé', 'archive.create': 'Année archivée'
  };
  function shortJson(v) {
    if (v == null) return '—';
    var t = JSON.stringify(v, function (k, x) { return x && x.toMillis ? new Date(x.toMillis()).toISOString() : x; });
    return t.length > 600 ? t.slice(0, 600) + '…' : t;
  }
  function nameOf(uid) { var u = AU._users[uid]; return u ? (u.nom || u.email || uid) : (uid || ''); }

  function view(rows) {
    var f = AU._f;
    var list = I.filterAudit(rows, f);
    var body = list.length ? U.table(['Date', 'Auteur', 'Action', 'Cible', 'Justification'], list.slice(0, 300).map(function (r) {
      var t = I.msOf(r.at);
      return { cells: [
        '<small>' + esc(t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dakar' }) : '') + '</small>',
        '<strong>' + esc(nameOf(r.actorUid)) + '</strong><br><small>' + esc(Perm.ROLES[r.actorRole] ? Perm.ROLES[r.actorRole].label : r.actorRole) + '</small>',
        esc(LABEL[r.action] || r.action) + '<br><small><code>' + esc(r.action) + '</code></small>',
        '<small>' + esc(r.target || '') + '</small>',
        esc(r.justification || '') + ((r.before != null || r.after != null) ? '<details class="asca-details"><summary>Détail</summary><small>Avant : <code>' + esc(shortJson(r.before)) + '</code><br>Après : <code>' + esc(shortJson(r.after)) + '</code></small></details>' : '')
      ] };
    }), 'Aucun événement ne correspond à ces critères') : '<div class="asca-empty small"><i class="fas fa-clipboard-list"></i><strong>Aucun événement ne correspond à ces critères</strong></div>';
    return { html: body, count: list.length, list: list };
  }

  AU.render = async function (p, ctx) {
    var res = await Promise.all([db.collection(A.COL.AUDIT).orderBy('at', 'desc').limit(LIMIT).get(), D.list(A.COL.USERS, [], 600)]);
    AU._rows = res[0].docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); });
    AU._users = {}; res[1].forEach(function (u) { AU._users[u._id] = u; });
    var f = AU._f, v = view(AU._rows);
    var roles = Object.keys(Perm.ROLES);
    return '<h2>Journal d’audit</h2><p class="asca-lead">Traçabilité des opérations sensibles : validations, corrections, comptes, désignations, publications, archives. Lecture seule : personne ne peut modifier ni supprimer une ligne.</p>' +
      U.alert('warn', '<i class="fas fa-triangle-exclamation"></i> Le journal est <strong>infalsifiable</strong> (auteur et heure imposés par le serveur) mais <strong>pas garanti exhaustif</strong> : sans Cloud Functions, chaque événement est écrit par le navigateur après l’opération. Les ' + LIMIT + ' derniers événements sont chargés.') +
      '<form class="asca-form" id="au-form" novalidate><div class="asca-grid">' +
      U.field('Recherche', 'q', { value: f.q, placeholder: 'action, cible, justification, auteur' }) +
      U.field('Type d’opération', 'family', { options: [['', 'Toutes']].concat(I.auditFamilies(AU._rows).map(function (x) { return [x, x]; })), value: f.family }) +
      U.field('Rôle de l’auteur', 'role', { options: [['', 'Tous']].concat(roles.map(function (r) { return [r, Perm.ROLES[r].label]; })), value: f.role }) +
      U.field('Du', 'from', { type: 'date', value: f.from }) + U.field('Au', 'to', { type: 'date', value: f.to }) +
      '</div><div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-filter"></i> Filtrer</button><button type="button" class="asca-b" data-act="reset">Réinitialiser</button>' +
      '<button type="button" class="asca-b" data-act="csv"><i class="fas fa-file-csv"></i> Exporter (CSV)</button><span class="asca-avg" id="au-count">' + v.count + ' événement' + (v.count > 1 ? 's' : '') + (v.count > 300 ? ' (300 affichés ; l’export contient tout)' : '') + '</span></div></form>' +
      '<div id="au-list">' + v.html + '</div>';
  };

  AU.bind = function (root, p, ctx, refresh) {
    var form = root.querySelector('#au-form');
    function read() { ['q', 'family', 'role', 'from', 'to'].forEach(function (k) { AU._f[k] = form.querySelector('#f-' + k).value.trim(); }); }
    form.addEventListener('submit', function (e) { e.preventDefault(); read(); var v = view(AU._rows); root.querySelector('#au-list').innerHTML = v.html; root.querySelector('#au-count').textContent = v.count + ' événement' + (v.count > 1 ? 's' : ''); });
    root.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      if (b.dataset.act === 'reset') { AU._f = { q: '', family: '', role: '', from: '', to: '' }; refresh(); }
      if (b.dataset.act === 'csv') { read(); U.download('asca-audit-' + A.Scoring.dateKey(new Date()) + '.csv', I.auditCsv(I.filterAudit(AU._rows, AU._f), nameOf)); }
    });
  };
})();
