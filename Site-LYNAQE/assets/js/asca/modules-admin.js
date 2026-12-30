/* ═══════════════════════════════════════════
   ASCA PRIVÉ — Modules d'administration : Classes et cycles · Utilisateurs · Paramètres (critères)
   Interface commune : A.Modules[id] = { render(p, ctx) → HTML (async), bind(root, p, ctx, refresh) }
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, Perm = A.Permissions, D = A.Data, U = A.UI, I = A.Identifiers, Criteria = A.Criteria, esc = A.esc;
  A.Modules = A.Modules || {};
  var COL = A.COL;

  /** Filtre de périmètre : le surveillant ne lit que son cycle (la règle serveur l'impose aussi). */
  function scope(p) { return p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : []; }
  function byName(a, b) { return String(a.nom || '').localeCompare(String(b.nom || ''), 'fr'); }
  async function loadClasses(p) { return (await D.list(COL.CLASSES, scope(p))).sort(function (a, b) { return String(a.cycle).localeCompare(b.cycle) || byName(a, b); }); }

  /* ═════════════════ CLASSES ET CYCLES ═════════════════ */
  A.Modules.classes = {
    render: async function (p, ctx) {
      var classes = await loadClasses(p), canCreate = Perm.can(p.role, 'classes', 'create', ctx), canEdit = Perm.can(p.role, 'classes', 'update', ctx), canDel = Perm.can(p.role, 'classes', 'delete', ctx);
      var rows = classes.map(function (c) {
        return { attrs: 'data-id="' + esc(c._id) + '"', cells: [
          '<strong>' + esc(c.nom) + '</strong>' + U.sim(c), esc(U.CYCLE[c.cycle] || c.cycle), esc(c.niveau || '—'), esc(c.effectif != null ? c.effectif : '—'),
          (canEdit ? U.btn('Modifier', 'edit', { id: c._id, icon: 'fa-pen' }) : '') + (canDel ? ' ' + U.btn('Supprimer', 'del', { id: c._id, icon: 'fa-trash', kind: 'danger' }) : '')
        ] };
      });
      var cycles = p.role === 'surveillant' ? [[p.cycle, U.CYCLE[p.cycle]]] : [['college', 'Collège'], ['lycee', 'Lycée']];
      var form = (canCreate || canEdit) ? '<form class="asca-form" id="class-form" novalidate><h3 id="class-form-title">Ajouter une classe</h3><input type="hidden" id="f-editing" value="">' +
        '<div class="asca-grid">' + U.field('Nom de la classe', 'nom', { required: true, maxlength: 40, placeholder: 'Ex : 2nde A' }) +
        U.field('Cycle', 'cycle', { options: cycles, required: true, disabled: p.role === 'surveillant' }) +
        U.field('Niveau (facultatif)', 'niveau', { maxlength: 30, placeholder: 'Ex : Seconde' }) + U.field('Effectif (facultatif)', 'effectif', { type: 'number', min: 0, max: 200 }) + '</div>' +
        '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-floppy-disk"></i> Enregistrer</button> ' + U.btn('Annuler', 'cancel') + '</div><div class="asca-msg" hidden></div></form>' : '';
      return '<h2>Classes et cycles</h2><p class="asca-lead">Classes participant au programme, par cycle (collège, lycée).' + (p.role === 'surveillant' ? ' Vous voyez et modifiez les classes de votre cycle.' : '') + '</p>' +
        U.table(['Classe', 'Cycle', 'Niveau', 'Effectif', ''], rows, 'Aucune classe enregistrée') + form;
    },
    bind: function (root, p, ctx, refresh) {
      var form = root.querySelector('#class-form'), cache = {};
      root.querySelectorAll('tr[data-id]').forEach(function (tr) { cache[tr.dataset.id] = tr; });
      function reset() { if (!form) return; form.reset(); form.querySelector('#f-editing').value = ''; form.querySelector('#class-form-title').textContent = 'Ajouter une classe'; form.querySelector('#f-nom').disabled = false; if (p.role === 'surveillant') form.querySelector('#f-cycle').value = p.cycle; }
      root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return;
        var id = b.dataset.id;
        if (b.dataset.act === 'cancel') return reset();
        if (b.dataset.act === 'edit' && form) {
          var cells = cache[id].querySelectorAll('td');
          form.querySelector('#f-editing').value = id; form.querySelector('#class-form-title').textContent = 'Modifier la classe';
          form.querySelector('#f-nom').value = cells[0].textContent.replace(/simulation$/, '').trim(); form.querySelector('#f-nom').disabled = true; // l'identifiant dérive du nom : on ne le renomme pas
          form.querySelector('#f-cycle').value = cells[1].textContent === 'Lycée' ? 'lycee' : 'college'; form.querySelector('#f-niveau').value = cells[2].textContent === '—' ? '' : cells[2].textContent;
          form.querySelector('#f-effectif').value = cells[3].textContent === '—' ? '' : cells[3].textContent; form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        if (b.dataset.act === 'del') {
          if (!window.confirm('Supprimer cette classe ? Les évaluations déjà enregistrées pour cette classe resteront dans les archives.')) return;
          try { await D.del(COL.CLASSES, id); await D.audit('class.delete', COL.CLASSES + '/' + id, { id: id }, null); refresh(); } catch (err) { U.msg(root, 'err', D.explain(err)); }
        }
      });
      if (!form) return;
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var nom = form.querySelector('#f-nom').value.trim(), cycle = form.querySelector('#f-cycle').value, editing = form.querySelector('#f-editing').value;
        var niveau = form.querySelector('#f-niveau').value.trim(), eff = form.querySelector('#f-effectif').value;
        if (!nom) return U.msg(form, 'err', 'Le nom est obligatoire.');
        if (cycle !== 'college' && cycle !== 'lycee') return U.msg(form, 'err', 'Cycle invalide.');
        if (eff !== '' && (isNaN(Number(eff)) || Number(eff) < 0)) return U.msg(form, 'err', 'Effectif invalide.');
        var id = editing || I.normalizeId(cycle + '-' + nom);
        if (!id) return U.msg(form, 'err', 'Nom inutilisable.');
        var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
        try {
          if (!editing && await D.get(COL.CLASSES, id)) { U.msg(form, 'err', 'Cette classe existe déjà dans ce cycle.'); return U.busy(btn, false); }
          var data = { nom: nom, cycle: cycle, niveau: niveau, effectif: eff === '' ? null : Number(eff) };
          if (editing) await D.update(COL.CLASSES, id, data); else await D.set(COL.CLASSES, id, Object.assign(data, { createdAt: D.ts(), createdBy: A.state.user.uid }));
          await D.audit(editing ? 'class.update' : 'class.create', COL.CLASSES + '/' + id, null, data);
          refresh();
        } catch (err) { U.msg(form, 'err', D.explain(err)); U.busy(btn, false); }
      });
    }
  };

  /* ═════════════════ UTILISATEURS (comptes ASCA) ═════════════════
     Les comptes se créent par adresse e-mail et mot de passe : SEUL le Super Administrateur les crée (règles Firestore : users/{uid}),
     via la seconde instance Firebase en mémoire (assets/js/auth/accounts.js). L'administrateur ASCA peut désactiver / réactiver un compte
     ASCA (asca-users) et envoyer l'e-mail de réinitialisation du mot de passe. */
  var ROLE_LABEL = function (r) { return Perm.ROLES[r] ? Perm.ROLES[r].label : r; };
  var UA = function () { return window.UAuth; };
  var TYPE_OF = { admin_classe: 'RESPONSABLE_CLASSE', surveillant: 'SURVEILLANT', admin_asca: 'SUPER_ADMIN_ASCA' };
  var isSuper = function () { return !!(UA() && UA().session && UA().session.role === 'superadmin'); };

  /** Identifiants à remettre : adresse e-mail + mot de passe initial (affichés une seule fois, jamais conservés). */
  function credsBox(list) {
    return '<div class="asca-creds"><strong>Identifiants à remettre</strong>' + U.table(['Nom', 'Adresse e-mail (identifiant)', 'Mot de passe initial'], list.map(function (c) { return { cells: [esc(c.nom || ''), '<code>' + esc(c.email) + '</code>', '<code>' + esc(c.password || '') + '</code>'] }; })) +
      '<p class="asca-note">À remettre une seule fois : le mot de passe n’est conservé nulle part. Chacun peut le remplacer dans « Paramètres de sécurité » ou via « Mot de passe oublié ».</p>' +
      '<div class="asca-actions">' + U.btn('Télécharger (CSV)', 'dl-creds', { icon: 'fa-download' }) + '</div></div>';
  }

  A.Modules.users = {
    render: async function (p, ctx) {
      var users = (await D.list(COL.USERS, scope(p))).sort(byName), classes = await loadClasses(p);
      var pending = A.Modules.users._pending; A.Modules.users._pending = null;
      A.Modules.users._users = users; A.Modules.users._classes = classes;
      var sa = isSuper(), canManage = sa || p.role === 'admin_asca';
      var rows = users.map(function (u) {
        var self = u._id === A.state.user.uid, manage = canManage && !self && (u.role === 'admin_classe' || u.role === 'surveillant');
        return { attrs: 'data-id="' + esc(u._id) + '"', cells: [
          '<strong>' + esc(u.nom || '—') + '</strong>' + U.sim(u), '<code>' + esc(u.email || '—') + '</code>', esc(ROLE_LABEL(u.role)), esc(U.CYCLE[u.cycle] || '—'), esc(u.classeNom || '—'),
          u.actif ? U.chip('Actif', 'ok') : U.chip('Désactivé', 'off'),
          (manage ? U.btn(u.actif ? 'Désactiver' : 'Réactiver', 'toggle', { id: u._id, icon: 'fa-power-off' }) + (u.email ? ' ' + U.btn('E-mail de réinitialisation', 'reset', { id: u._id, icon: 'fa-key' }) : '') : '')
        ] };
      });
      var form = sa ? '<form class="asca-form" id="user-form" novalidate><h3>Créer un compte</h3>' +
        '<div class="asca-grid">' + U.field('Catégorie', 'type', { options: [['RESPONSABLE_CLASSE', 'Responsable de classe'], ['SURVEILLANT', 'Surveillant']], required: true }) +
        U.field('Prénom', 'prenom', { required: true, maxlength: 60 }) + U.field('Nom', 'nom', { required: true, maxlength: 60 }) +
        U.field('Adresse e-mail (identifiant de connexion)', 'email', { type: 'email', required: true, maxlength: 160 }) +
        U.field('Mot de passe initial (vide = généré)', 'pass', { maxlength: 80 }) +
        U.field('Classe (responsable de classe)', 'classe', { options: [['', '—']].concat(classes.map(function (c) { return [c._id, c.nom + ' (' + (U.CYCLE[c.cycle] || '') + ')']; })) }) +
        U.field('Responsabilité (responsable de classe)', 'resp', { maxlength: 120, placeholder: 'Ex : Hygiène des locaux' }) +
        U.field('Cycle (surveillant)', 'cycle', { options: [['', '—'], ['college', 'Collège'], ['lycee', 'Lycée']] }) + '</div>' +
        '<p class="asca-note">La personne se connecte avec son adresse e-mail. Le profil est enregistré dans <code>users</code> et dans <code>asca-users</code>.</p>' +
        '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-user-plus"></i> Créer le compte</button></div><div class="asca-msg" hidden></div></form>'
        : (p.role === 'admin_asca' ? '<p class="asca-note">La création des comptes est réservée au Super Administrateur (menu Administration → « Administration et ASCA »). Vous pouvez désactiver ou réactiver un compte de votre périmètre.</p>' : '');
      return '<h2>Utilisateurs</h2><p class="asca-lead">Aucune inscription libre : les comptes sont créés par le Super Administrateur.' + (p.role === 'surveillant' ? ' Vous consultez les comptes de votre cycle.' : '') + '</p>' +
        (pending ? pending.html : '') + U.table(['Nom', 'Adresse e-mail', 'Rôle', 'Cycle', 'Classe', 'Statut', ''], rows, 'Aucun utilisateur pour le moment') + form;
    },
    bind: function (root, p, ctx, refresh) {
      var M = A.Modules.users, form = root.querySelector('#user-form');
      var done = function (kind, html, creds) { M._pending = { html: U.alert(kind, html) + (creds ? credsBox(creds) : '') }; M._last = creds || []; refresh(); };
      root.addEventListener('click', async function (e) {
        var b = e.target.closest('[data-act]'); if (!b) return;
        var act = b.dataset.act, id = b.dataset.id, u = M._users.filter(function (x) { return x._id === id; })[0];
        try {
          if (act === 'toggle' && u) { await window.Accounts.setActive(id, TYPE_OF[u.role] || 'ASCA', !u.actif, { ascaOnly: !isSuper() }); refresh(); }
          else if (act === 'reset' && u) {
            if (!window.confirm('Envoyer à ' + (u.email || 'cette personne') + ' un e-mail de réinitialisation du mot de passe ?')) return;
            await window.Accounts.sendReset(u.email); U.msg(root, 'ok', 'E-mail de réinitialisation envoyé.');
          } else if (act === 'dl-creds') {
            U.download('comptes-asca.csv', 'nom;email;mot_de_passe_initial\n' + (M._last || []).map(function (c) { return U.csvCell(c.nom) + ';' + U.csvCell(c.email) + ';' + U.csvCell(c.password || ''); }).join('\n'));
          }
        } catch (err) { U.msg(root, 'err', UA().explain(err)); }
      });
      if (!form) return;
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var f = function (n) { return form.querySelector('#f-' + n).value.trim(); };
        var btn = form.querySelector('button[type=submit]'); U.busy(btn, true); U.msg(form, '', '');
        var type = f('type'), cl = M._classes.filter(function (c) { return c._id === f('classe'); })[0];
        if (!f('prenom') || !f('nom')) { U.msg(form, 'err', 'Prénom et nom sont obligatoires.'); return U.busy(btn, false); }
        if (type === 'RESPONSABLE_CLASSE' && !cl) { U.msg(form, 'err', 'Choisissez la classe du responsable.'); return U.busy(btn, false); }
        if (type === 'SURVEILLANT' && !f('cycle')) { U.msg(form, 'err', 'Choisissez le cycle du surveillant.'); return U.busy(btn, false); }
        try {
          var r = await window.Accounts.create({ type: type, email: f('email'), password: f('pass'), sendReset: true, profil: { prenom: f('prenom'), nom: f('nom'), classeId: cl ? cl._id : null, responsabilite: f('resp'), cycle: f('cycle') } });
          done('ok', '<i class="fas fa-circle-check"></i> Compte créé.', [{ nom: r.nom, email: r.email, password: r.password }]);
        } catch (err) { U.msg(form, 'err', UA().explain(err)); U.busy(btn, false); }
      });
    }
  };

  /* ═════════════════ PARAMÈTRES DE SÉCURITÉ (tous les rôles ASCA) ═════════════════ */
  A.Modules.security = {
    render: async function () { return '<div id="asca-sec"></div>'; },
    bind: function (root) { UA().mountSecurity(root.querySelector('#asca-sec')); }
  };

  /* ═════════════════ PARAMÈTRES — critères d'évaluation ═════════════════ */
  /** Matrice des permissions (lecture seule) : ce que l'INTERFACE propose à chaque rôle ; les règles du serveur font foi. */
  var ABBR = { read: ['L', 'Lecture'], create: ['C', 'Création'], update: ['M', 'Modification'], delete: ['S', 'Suppression'], validate: ['V', 'Validation'], publish: ['P', 'Publication'], archive: ['A', 'Archivage'], admin: ['<i class="fas fa-star" role="img" aria-label="Administration"></i>', 'Administration'] };   // icône Font Awesome (nom accessible : « Administration »)
  function permissionMatrix() {
    var roles = Object.keys(Perm.ROLES);
    var head = '<tr><th>Module</th>' + roles.map(function (r) { return '<th>' + esc(Perm.ROLES[r].label) + '</th>'; }).join('') + '</tr>';
    var rows = Perm.MODULES.map(function (m) {
      return '<tr><td><strong>' + esc(m.label) + '</strong></td>' + roles.map(function (r) {
        var cell = Perm.MATRIX[r] && Perm.MATRIX[r][m.id];
        if (!cell) return '<td class="asca-pm-none">—</td>';
        return '<td>' + cell.actions.map(function (a) {
          var cond = cell.when && cell.when[a] ? ' (si classe ambassadrice)' : '';
          return '<abbr title="' + esc(ABBR[a][1] + cond) + '">' + ABBR[a][0] + (cond ? '*' : '') + '</abbr>';
        }).join(' ') + '</td>';
      }).join('') + '</tr>';
    }).join('');
    // légende : le mot suit déjà le symbole, l'étoile y est donc décorative (sinon « Administration » serait lu deux fois)
    var legend = Object.keys(ABBR).map(function (a) { return '<span><b>' + (a === 'admin' ? '<i class="fas fa-star" aria-hidden="true"></i>' : ABBR[a][0]) + '</b> ' + esc(ABBR[a][1]) + '</span>'; }).join(' · ');
    return '<section class="asca-panel"><h3>Matrice des permissions</h3>' +
      '<p class="asca-note">Ce tableau décrit ce que l’interface propose à chaque rôle. La sécurité réelle est appliquée par les règles du serveur (Firestore et Storage), qui sont testées scénario par scénario. <strong>* : seulement si la classe est la classe ambassadrice.</strong></p>' +
      '<div class="asca-table-wrap"><table class="asca-table asca-pm">' + '<thead>' + head + '</thead><tbody>' + rows + '</tbody></table></div>' +
      '<p class="asca-legend2">' + legend + '</p>' +
      '<p class="asca-note">Droits particuliers : la <strong>réponse aux messages</strong> est réservée à l’administrateur de classe destinataire ; l’<strong>observation des camarades</strong> est réservée à l’administrateur de la classe ambassadrice (distincte des notes officielles). Le Directeur des études, le Colonel et l’encadrement militaire sont en <strong>lecture seule</strong> en attendant leur matrice spécifique.</p>' +
      '<details class="asca-details"><summary>Hypothèses de travail validées ou à valider</summary><ul>' + Perm.HYPOTHESES.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></details></section>';
  }

  A.Modules.settings = {
    render: async function (p, ctx) {
      var cfg = await D.criteria(), canEdit = Perm.can(p.role, 'settings', 'update', ctx);
      A.Modules.settings._cfg = cfg;
      var rows = cfg.criteria.map(function (c, i) {
        return '<div class="asca-crit"><span class="asca-crit-n">' + (i + 1) + '</span>' +
          U.field('Intitulé', 'label-' + c.key, { value: c.label, maxlength: 80, disabled: !canEdit, required: true }) +
          U.field('Précision (facultatif)', 'hint-' + c.key, { value: c.hint, maxlength: 120, disabled: !canEdit }) +
          U.field('Coefficient', 'coef-' + c.key, { type: 'number', value: c.coef, min: 0.5, max: 10, step: 0.5, disabled: !canEdit, required: true }) + '</div>';
      }).join('');
      return '<h2>Paramètres</h2><p class="asca-lead">Les cinq critères communs notés sur 20, qui s’appliquent à <strong>toutes</strong> les classes. Les tâches spécifiques ASCA n’ont aucun critère : elles ne peuvent pas influencer le classement.</p>' +
        U.alert('info', '<i class="fas fa-circle-info"></i> Version actuelle : <strong>' + cfg.version + '</strong>. Chaque évaluation conserve la version utilisée lors de sa saisie : modifier un coefficient ne réécrit jamais les journées déjà validées.') +
        '<form class="asca-form" id="crit-form" novalidate><h3>Critères d’évaluation</h3>' + rows +
        (canEdit ? '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-floppy-disk"></i> Enregistrer (nouvelle version)</button></div>' : '<p class="asca-note">Modifiable par l’Administrateur ASCA.</p>') + '<div class="asca-msg" hidden></div></form>' + permissionMatrix();
    },
    bind: function (root, p, ctx, refresh) {
      var form = root.querySelector('#crit-form'); if (!form || !Perm.can(p.role, 'settings', 'update', ctx)) return;
      form.addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var cur = A.Modules.settings._cfg;
        var next = { version: cur.version + 1, formula: cur.formula, criteria: Criteria.KEYS.map(function (k) {
          return { key: k, label: form.querySelector('#f-label-' + k).value, hint: form.querySelector('#f-hint-' + k).value, coef: Number(form.querySelector('#f-coef-' + k).value) };
        }) };
        var v = Criteria.validate(next);
        if (!v.ok) return U.msg(form, 'err', v.errors.join(' '));
        var same = JSON.stringify(v.config.criteria) === JSON.stringify(cur.criteria);
        if (same) return U.msg(form, 'ok', 'Aucune modification.');
        var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
        try {
          var payload = Object.assign({}, v.config, { updatedAt: D.ts(), updatedBy: A.state.user.uid });
          await D.set('asca-settings', 'evaluation-v' + v.config.version, payload); // instantané conservé
          await D.set('asca-settings', 'evaluation', payload);                       // version en vigueur
          await D.audit('settings.criteria', 'asca-settings/evaluation', cur, v.config);
          D.clearCriteria(); refresh();
        } catch (err) { U.msg(form, 'err', D.explain(err)); U.busy(btn, false); }
      });
    }
  };
})();
