/* ═══════════════════════════════════════════
   ASCA — Phase 3 : annonces, messagerie et notifications.

   - Annonces et messages ciblent une « audience » (tous / cycle / classe / personne) ; les règles Firestore
     vérifient la cohérence de la cible et le périmètre de l'expéditeur.
   - Réponse : réservée à l'administrateur de classe destinataire (règle serveur).
   - Notifications : flux CALCULÉ à partir des données que le compte a le droit de lire ; personne n'écrit une
     notification pour un tiers. L'envoi hors site (e-mail, push) exigera des Cloud Functions (plan Blaze).
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc, D = A.Data, U = A.UI, W = A.Workflow, S = A.Scoring, Perm = A.Permissions;
  A.Modules = A.Modules || {};

  function ms(v) { return W.toMs(v); }
  function fmtDT(v) { var t = ms(v); return t ? new Date(t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Dakar' }) : ''; }
  function para(text) { return esc(text).replace(/\n/g, '<br>'); }
  function uniq(list) { var seen = {}; return list.filter(function (x) { if (seen[x._id]) return false; seen[x._id] = true; return true; }); }
  function safe(promise) { return promise.catch(function (e) { console.warn('ASCA : lecture partielle (' + (e.code || e.message) + ')'); return []; }); }
  function audLabel(d, classes) {
    if (d.audKind === 'all') return 'Tous';
    if (d.audKind === 'cycle') return 'Cycle : ' + (U.CYCLE[d.audId] || d.audId);
    if (d.audKind === 'classe') { var c = (classes || []).filter(function (x) { return x._id === d.audId; })[0]; return 'Classe : ' + (c ? c.nom : d.audId); }
    return 'Personne';
  }

  /** Classes et comptes que l'expéditeur peut viser (le serveur contrôle aussi). */
  async function targets(p) {
    var cf = p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [];
    var classes = await safe(D.list(A.COL.CLASSES, cf, 100));
    var users = [];
    return { classes: classes, users: users };
  }
  async function recipients(p) {
    var f = p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [];
    var all = await safe(D.list(A.COL.USERS, f, 500));
    return all.filter(function (u) { return u.role === 'eleve' || u.role === 'admin_classe'; });
  }

  /** Champ « cible » : genre + valeur. */
  function targetFields(kinds, classes, cycles, users) {
    var K = { all: 'Tous les comptes', cycle: 'Un cycle', classe: 'Une classe', user: 'Une personne' };
    return U.field('Destinataires', 'kind', { options: kinds.map(function (k) { return [k, K[k]]; }), required: true }) +
      '<div class="asca-fld" id="aud-cycle" hidden><label for="f-cycleId">Cycle</label><select id="f-cycleId">' + cycles.map(function (c) { return '<option value="' + c + '">' + esc(U.CYCLE[c]) + '</option>'; }).join('') + '</select></div>' +
      '<div class="asca-fld" id="aud-classe" hidden><label for="f-classeId">Classe</label><select id="f-classeId">' + classes.map(function (c) { return '<option value="' + esc(c._id) + '">' + esc(c.nom) + ' (' + esc(U.CYCLE[c.cycle] || c.cycle) + ')</option>'; }).join('') + '</select></div>' +
      (users ? '<div class="asca-fld" id="aud-user" hidden><label for="f-userId">Personne</label><select id="f-userId">' + users.map(function (u) { return '<option value="' + esc(u._id) + '">' + esc((u.nom || u.email || u._id) + ' — ' + (Perm.ROLES[u.role] ? Perm.ROLES[u.role].label : u.role)) + '</option>'; }).join('') + '</select></div>' : '');
  }
  function bindTarget(form) {
    var kind = form.querySelector('#f-kind');
    function sync() {
      ['cycle', 'classe', 'user'].forEach(function (k) { var el = form.querySelector('#aud-' + k); if (el) el.hidden = kind.value !== k; });
    }
    kind.addEventListener('change', sync); sync();
  }
  /** Lit la cible choisie → { audKind, audId, audience, cycle } ou null (erreur affichée). */
  function readTarget(form, classes, users) {
    var kind = form.querySelector('#f-kind').value, id = '', cycle;
    if (kind === 'cycle') { id = form.querySelector('#f-cycleId').value; cycle = id; }
    else if (kind === 'classe') {
      id = form.querySelector('#f-classeId') ? form.querySelector('#f-classeId').value : '';
      var c = classes.filter(function (x) { return x._id === id; })[0]; if (!c) return null; cycle = c.cycle;
    } else if (kind === 'user') {
      id = form.querySelector('#f-userId') ? form.querySelector('#f-userId').value : '';
      var u = (users || []).filter(function (x) { return x._id === id; })[0]; if (!u || !u.cycle) return null; cycle = u.cycle;
    } else cycle = 'all';
    return { audKind: kind, audId: id, audience: W.audienceKey(kind, id), cycle: cycle };
  }

  /* ═════════════════ ANNONCES ═════════════════ */
  var AN = A.Modules.announcements = { _items: [], _classes: [] };

  /** Annonces visibles par ce compte (chaque requête respecte les règles : audience + statut publié, ou périmètre du surveillant). */
  AN.load = async function (p) {
    var C = A.COL.ANNOUNCEMENTS, jobs = [];
    if (p.role === 'admin_asca') jobs.push(safe(D.list(C, [], 150)));
    else if (p.role === 'surveillant') {
      jobs.push(safe(D.list(C, [['cycle', '==', p.cycle]], 100)));
      jobs.push(safe(D.list(C, [['audience', '==', 'all:'], ['status', '==', 'publiee']], 50)));
    } else if (['directeur_etudes', 'colonel', 'encadrement'].indexOf(p.role) >= 0) {
      jobs.push(safe(D.list(C, [['status', '==', 'publiee']], 150)));
    } else {
      W.audiencesFor(p).forEach(function (k) { jobs.push(safe(D.list(C, [['audience', '==', k], ['status', '==', 'publiee']], 50))); });
    }
    var res = await Promise.all(jobs);
    return uniq([].concat.apply([], res)).sort(function (a, b) { return ms(b.publishedAt || b.createdAt) - ms(a.publishedAt || a.createdAt); });
  };

  AN.render = async function (p, ctx) {
    var items = await AN.load(p);
    AN._items = items;
    var canCreate = Perm.can(p.role, 'announcements', 'create', ctx);
    var kinds = W.targetKinds(p.role, false);
    var t = canCreate ? await targets(p) : { classes: [] };
    AN._classes = t.classes;
    var cycles = p.role === 'surveillant' ? [p.cycle] : ['college', 'lycee'];
    var form = canCreate ? '<form class="asca-form" id="ann-form" novalidate><h3 id="ann-title">Nouvelle annonce</h3><input type="hidden" id="f-editing" value=""><div class="asca-grid">' +
      U.field('Titre', 'title', { required: true, maxlength: 140, wide: true }) +
      U.field('Message', 'body', { textarea: true, rows: 4, required: true, wide: true, maxlength: 4000 }) +
      targetFields(kinds, t.classes, cycles, null) +
      U.field('Statut', 'status', { options: Perm.can(p.role, 'announcements', 'publish', ctx) ? [['publiee', 'Publier maintenant'], ['brouillon', 'Enregistrer en brouillon']] : [['brouillon', 'Enregistrer en brouillon']] }) +
      '</div><div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-bullhorn"></i> Enregistrer</button><button type="button" class="asca-b" data-act="cancel">Annuler</button></div><div class="asca-msg" hidden></div></form>' : '';
    var canArchive = Perm.can(p.role, 'announcements', 'archive', ctx), canDel = Perm.can(p.role, 'announcements', 'delete', ctx);
    var cards = items.map(function (a) {
      var mine = p.role === 'admin_asca' || (p.role === 'surveillant' && a.cycle === p.cycle);
      var st = a.status === 'publiee' ? U.chip('Publiée', 'ok') : (a.status === 'archivee' ? U.chip('Archivée') : U.chip('Brouillon', 'warn'));
      return '<article class="asca-evalcard"><header><div><h3>' + esc(a.title) + '</h3><small>' + esc(audLabel(a, AN._classes)) + ' · ' + esc(fmtDT(a.publishedAt || a.createdAt)) + '</small></div><div>' + st + U.sim(a) + '</div></header>' +
        '<p>' + para(a.body) + '</p>' +
        (mine && canCreate ? '<div class="asca-actions">' +
          (a.status === 'brouillon' && Perm.can(p.role, 'announcements', 'publish', ctx) ? '<button type="button" class="asca-b ok" data-act="publish" data-id="' + esc(a._id) + '">Publier</button>' : '') +
          (a.status !== 'archivee' ? '<button type="button" class="asca-b" data-act="edit" data-id="' + esc(a._id) + '">Modifier</button>' : '') +
          (canArchive && a.status !== 'archivee' ? '<button type="button" class="asca-b" data-act="archive" data-id="' + esc(a._id) + '">Archiver</button>' : '') +
          (canDel ? '<button type="button" class="asca-b danger" data-act="del" data-id="' + esc(a._id) + '">Supprimer</button>' : '') + '</div>' : '') + '</article>';
    }).join('');
    return '<h2>Annonces</h2><p class="asca-lead">' + (canCreate ? 'Publiez une annonce générale ou ciblée par cycle ou par classe.' : 'Annonces qui vous sont destinées.') + '</p>' + form +
      (cards || '<div class="asca-empty small"><i class="fas fa-bullhorn"></i><strong>Aucune annonce pour le moment</strong></div>') + '<div class="asca-msg" hidden></div>';
  };

  AN.bind = function (root, p, ctx, refresh) {
    var form = root.querySelector('#ann-form'), uid = A.state.user.uid;
    function find(id) { return AN._items.filter(function (x) { return x._id === id; })[0]; }
    function reset() {
      if (!form) return; form.reset(); form.querySelector('#f-editing').value = ''; form.querySelector('#ann-title').textContent = 'Nouvelle annonce';
      form.querySelector('#f-kind').disabled = false; bindTargetSync(form);
    }
    function bindTargetSync(f) { var k = f.querySelector('#f-kind'); k.dispatchEvent(new Event('change')); }
    if (form) bindTarget(form);

    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act, a = find(b.dataset.id);
      if (act === 'cancel') return reset();
      if (!a) return;
      try {
        if (act === 'edit' && form) {
          form.querySelector('#f-editing').value = a._id; form.querySelector('#ann-title').textContent = 'Modifier l’annonce (la cible ne change pas)';
          form.querySelector('#f-title').value = a.title; form.querySelector('#f-body').value = a.body; form.querySelector('#f-status').value = a.status === 'publiee' ? 'publiee' : 'brouillon';
          var k = form.querySelector('#f-kind'); k.value = a.audKind; k.disabled = true; k.dispatchEvent(new Event('change'));
          form.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } else if (act === 'publish') {
          U.busy(b, true); await D.update(A.COL.ANNOUNCEMENTS, a._id, { status: 'publiee', publishedAt: D.ts(), updatedAt: D.ts() });
          await D.audit('announcement.publish', A.COL.ANNOUNCEMENTS + '/' + a._id, { status: a.status }, { status: 'publiee' }, ''); refresh();
        } else if (act === 'archive') {
          U.busy(b, true); await D.update(A.COL.ANNOUNCEMENTS, a._id, { status: 'archivee', updatedAt: D.ts() });
          await D.audit('announcement.archive', A.COL.ANNOUNCEMENTS + '/' + a._id, { status: a.status }, { status: 'archivee' }, ''); refresh();
        } else if (act === 'del') {
          if (!window.confirm('Supprimer cette annonce ?')) return;
          await D.del(A.COL.ANNOUNCEMENTS, a._id); await D.audit('announcement.delete', A.COL.ANNOUNCEMENTS + '/' + a._id, { title: a.title }, null, ''); refresh();
        }
      } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });

    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var g = function (n) { return form.querySelector('#f-' + n).value.trim(); }, editing = g('editing');
      if (!g('title') || !g('body')) return U.msg(form, 'err', 'Le titre et le message sont obligatoires.');
      var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
      try {
        if (editing) {
          var cur = find(editing), up = { title: g('title'), body: g('body'), status: g('status'), updatedAt: D.ts() };
          if (up.status === 'publiee' && cur && cur.status !== 'publiee') up.publishedAt = D.ts();
          await D.update(A.COL.ANNOUNCEMENTS, editing, up);
        } else {
          var tg = readTarget(form, AN._classes, null);
          if (!tg) { U.msg(form, 'err', 'Choisissez des destinataires valides.'); return U.busy(btn, false); }
          var now = D.ts();
          var data = { title: g('title'), body: g('body'), audience: tg.audience, audKind: tg.audKind, audId: tg.audId, cycle: tg.cycle, status: g('status'), authorUid: uid, authorRole: p.role, createdAt: now, updatedAt: now };
          if (data.status === 'publiee') data.publishedAt = now;
          var id = db.collection(A.COL.ANNOUNCEMENTS).doc().id;
          await D.set(A.COL.ANNOUNCEMENTS, id, data);
          if (data.status === 'publiee') await D.audit('announcement.publish', A.COL.ANNOUNCEMENTS + '/' + id, null, { audience: tg.audience }, '');
        }
        refresh();
      } catch (ex) { U.msg(form, 'err', D.explain(ex)); U.busy(btn, false); }
    });
  };

  /* ═════════════════ MESSAGERIE ═════════════════ */
  var MS = A.Modules.messaging = { _inbox: [], _sent: [], _classes: [], _users: [] };

  /** Messages reçus (par audience) et envoyés (par expéditeur). L'administrateur voit tout (supervision). */
  MS.load = async function (p) {
    var C = A.COL.MESSAGES, inbox = [], sent = [];
    if (p.role === 'admin_asca') sent = await safe(D.list(C, [], 150));
    else {
      if (Perm.can(p.role, 'messaging', 'create')) sent = await safe(D.list(C, [['senderUid', '==', p.uid]], 100));
      if (p.role === 'eleve' || p.role === 'admin_classe') inbox = uniq([].concat.apply([], await Promise.all(W.audiencesFor(p).map(function (k) { return safe(D.list(C, [['audience', '==', k]], 60)); }))));
    }
    var byDate = function (a, b) { return ms(b.createdAt) - ms(a.createdAt); };
    return { inbox: inbox.sort(byDate), sent: sent.sort(byDate) };
  };

  MS.render = async function (p, ctx) {
    var lists = await MS.load(p);
    MS._inbox = lists.inbox; MS._sent = lists.sent;
    var canSend = Perm.can(p.role, 'messaging', 'create', ctx), canReply = Perm.canSpecial(p.role, 'reply_message', ctx);
    var t = canSend ? await targets(p) : { classes: [] }, users = canSend ? await recipients(p) : [];
    MS._classes = t.classes; MS._users = users;
    var cycles = p.role === 'surveillant' ? [p.cycle] : ['college', 'lycee'];
    var form = canSend ? '<form class="asca-form" id="msg-form" novalidate><h3>Nouveau message</h3><div class="asca-grid">' +
      targetFields(W.targetKinds(p.role, true), t.classes, cycles, users) +
      U.field('Objet', 'subject', { required: true, maxlength: 140, wide: true }) +
      U.field('Message', 'body', { textarea: true, rows: 4, required: true, wide: true, maxlength: 4000 }) +
      '</div><div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-paper-plane"></i> Envoyer</button></div><div class="asca-msg" hidden></div></form>' : '';

    function replyUi(m) {
      return canReply ? '<div class="asca-actions"><button type="button" class="asca-b" data-act="reply-open" data-id="' + esc(m._id) + '"><i class="fas fa-reply"></i> Répondre</button></div>' +
        '<div class="asca-corr" data-reply="' + esc(m._id) + '" hidden>' + U.field('Votre réponse', 'rp-' + m._id, { textarea: true, rows: 3, wide: true, maxlength: 2000 }) +
        '<div class="asca-actions"><button type="button" class="asca-b primary" data-act="reply-send" data-id="' + esc(m._id) + '">Envoyer la réponse</button></div></div><div class="asca-replies" data-replies="' + esc(m._id) + '"></div>' : '';
    }
    var inbox = lists.inbox.map(function (m) {
      return '<article class="asca-evalcard"><header><div><h3>' + esc(m.subject) + '</h3><small>De ' + esc(m.senderName || 'l’équipe ASCA') + ' · ' + esc(fmtDT(m.createdAt)) + '</small></div><div>' + U.sim(m) + '</div></header><p>' + para(m.body) + '</p>' + replyUi(m) + '</article>';
    }).join('');
    var sent = lists.sent.map(function (m) {
      return '<article class="asca-evalcard"><header><div><h3>' + esc(m.subject) + '</h3><small>' + esc(audLabel(m, MS._classes)) + (p.role === 'admin_asca' ? ' · de ' + esc(m.senderName || m.senderUid) : '') + ' · ' + esc(fmtDT(m.createdAt)) + '</small></div><div>' + U.sim(m) + '</div></header><p>' + para(m.body) + '</p>' +
        '<div class="asca-actions"><button type="button" class="asca-b" data-act="replies" data-id="' + esc(m._id) + '"><i class="fas fa-comments"></i> Voir les réponses</button></div><div class="asca-replies" data-replies="' + esc(m._id) + '"></div></article>';
    }).join('');
    var note = !canReply && (p.role === 'eleve') ? U.alert('', '<i class="fas fa-circle-info"></i> Les messages sont en lecture seule : seuls les administrateurs de classe peuvent répondre.') : '';
    return '<h2>Messagerie</h2><p class="asca-lead">' + (canSend ? 'Messages individuels ou groupés. Les destinataires ne peuvent pas se répondre entre eux : seul l’administrateur de classe peut répondre à l’expéditeur.' : 'Messages qui vous sont adressés.') + '</p>' + note + form +
      (lists.inbox.length || !canSend ? '<h3>Reçus</h3>' + (inbox || '<div class="asca-empty small"><i class="fas fa-envelope-open"></i><strong>Aucun message reçu</strong></div>') : '') +
      (canSend ? '<h3>' + (p.role === 'admin_asca' ? 'Tous les messages' : 'Envoyés') + '</h3>' + (sent || '<div class="asca-empty small"><i class="fas fa-paper-plane"></i><strong>Aucun message envoyé</strong></div>') : '') +
      '<div class="asca-msg" hidden></div>';
  };

  function repliesHtml(list) {
    return list.length ? '<ul class="asca-reply-list">' + list.sort(function (a, b) { return ms(a.createdAt) - ms(b.createdAt); }).map(function (r) {
      return '<li><strong>' + esc(r.authorName || 'Administrateur de classe') + '</strong> · ' + esc(fmtDT(r.createdAt)) + '<br>' + para(r.body) + '</li>';
    }).join('') + '</ul>' : '<p class="asca-note">Aucune réponse.</p>';
  }

  MS.bind = function (root, p, ctx, refresh) {
    var form = root.querySelector('#msg-form'), uid = A.state.user.uid;
    if (form) bindTarget(form);
    var slot = function (id) { return root.querySelector('[data-replies="' + id + '"]'); };

    async function loadReplies(id, mine) {
      var q = db.collection(A.COL.MESSAGES).doc(id).collection('replies');
      // Expéditeur / administration : toutes les réponses ; administrateur de classe : les siennes (règle serveur).
      if (mine) q = q.where('authorUid', '==', uid);
      var s = await q.limit(100).get();
      return s.docs.map(function (d) { return Object.assign({ _id: d.id }, d.data()); });
    }
    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var act = b.dataset.act, id = b.dataset.id;
      try {
        if (act === 'replies') { var el = slot(id); el.innerHTML = repliesHtml(await loadReplies(id, false)); }
        else if (act === 'reply-open') {
          var z = root.querySelector('[data-reply="' + id + '"]'); z.hidden = !z.hidden;
          if (!z.hidden) { var s = slot(id); s.innerHTML = repliesHtml(await loadReplies(id, true)); }
        } else if (act === 'reply-send') {
          var ta = root.querySelector('#f-rp-' + id), text = ta ? ta.value.trim() : '';
          if (!text) return U.msg(root, 'err', 'Écrivez votre réponse.');
          U.busy(b, true);
          await db.collection(A.COL.MESSAGES).doc(id).collection('replies').add({ authorUid: uid, authorName: p.nom || '', body: text, createdAt: D.ts() });
          ta.value = ''; slot(id).innerHTML = repliesHtml(await loadReplies(id, true)); U.busy(b, false); U.msg(root, 'ok', 'Réponse envoyée.');
        }
      } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });

    if (!form) return;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var g = function (n) { return form.querySelector('#f-' + n).value.trim(); };
      if (!g('subject') || !g('body')) return U.msg(form, 'err', 'L’objet et le message sont obligatoires.');
      var tg = readTarget(form, MS._classes, MS._users);
      if (!tg) return U.msg(form, 'err', 'Choisissez des destinataires valides.');
      var btn = form.querySelector('button[type=submit]'); U.busy(btn, true);
      try {
        await D.set(A.COL.MESSAGES, db.collection(A.COL.MESSAGES).doc().id, { subject: g('subject'), body: g('body'), audience: tg.audience, audKind: tg.audKind, audId: tg.audId, cycle: tg.cycle, senderUid: uid, senderName: p.nom || '', senderRole: p.role, createdAt: D.ts() });
        refresh();
      } catch (ex) { U.msg(form, 'err', D.explain(ex)); U.busy(btn, false); }
    });
  };

  /* ═════════════════ NOTIFICATIONS ═════════════════ */
  var NT = A.Modules.notifications = {};

  /** Construit le flux des nouveautés de ce compte (chaque source est lue avec les droits du compte). */
  NT.items = async function (p, ctx) {
    var week = S.weekId(new Date()), items = [], jobs = [];
    var link = function (m) { return '#/espace/asca/prive/' + m; };

    jobs.push(AN.load(p).then(function (list) {
      list.filter(function (a) { return a.status === 'publiee' && a.authorUid !== p.uid; }).forEach(function (a) {
        items.push({ kind: 'announcement', icon: 'fa-bullhorn', title: 'Nouvelle annonce : ' + a.title, text: audLabel(a, []), at: ms(a.publishedAt || a.createdAt), link: link('announcements') });
      });
    }));
    if (p.role === 'eleve' || p.role === 'admin_classe') jobs.push(MS.load(p).then(function (l) {
      l.inbox.forEach(function (m) { items.push({ kind: 'message', icon: 'fa-envelope', title: 'Message : ' + m.subject, text: 'De ' + (m.senderName || 'l’équipe ASCA'), at: ms(m.createdAt), link: link('messaging') }); });
    }));
    jobs.push(safe(D.list(A.COL.RESPONSIBILITIES, [['weekId', '==', week]], 100)).then(function (list) {
      list.filter(function (r) {
        var cycleOk = !r.cycle || r.cycle === 'all' || !p.cycle || r.cycle === p.cycle;
        var classeOk = !r.classeId || !p.classeId || r.classeId === p.classeId;
        return cycleOk && (p.role === 'eleve' || p.role === 'admin_classe' ? classeOk : true);
      }).forEach(function (r) { items.push({ kind: 'responsibility', icon: 'fa-list-check', title: 'Responsabilité : ' + r.title, text: r.classeNom || 'Toutes les classes', at: ms(r.createdAt), link: link('responsibilities') }); });
    }));
    jobs.push(safe(D.list(A.COL.AMBASSADORS, [['weekId', '==', week]], 10)).then(function (list) {
      list.forEach(function (d) {
        var mine = p.classeId && d.classeId === p.classeId;
        items.push({ kind: 'designation', icon: 'fa-award', title: mine ? 'Votre classe est ambassadrice cette semaine' : 'Classe ambassadrice (' + (U.CYCLE[d.cycle] || d.cycle) + ') : ' + d.classeNom, text: U.fmtWeek(d.weekId), at: ms(d.designatedAt), link: link('ambassador') });
      });
    }));
    if (p.role === 'admin_classe' && p.classeId) {
      jobs.push(safe(D.list(A.COL.EVALUATIONS, [['classeId', '==', p.classeId], ['status', '==', 'validee']], 40)).then(function (list) {
        list.forEach(function (ev) { items.push({ kind: 'evaluation', icon: 'fa-clipboard-check', title: 'Évaluation du ' + ev.date + ' validée', text: ev.classeNom || '', at: ms(ev.validatedAt || ev.updatedAt), link: link('evaluations') }); });
      }));
      jobs.push(safe(D.list(A.COL.REPORTS, [['classeId', '==', p.classeId]], 30)).then(function (list) {
        list.forEach(function (r) {
          if (r.status === 'a_corriger') items.push({ kind: 'report', icon: 'fa-file-lines', title: 'Rapport ' + r.weekId + ' : correction demandée', text: r.reviewComment || '', at: ms(r.reviewedAt), link: link('reports') });
          if ((r.status === 'valide' || r.status === 'archive') && r.validatedAt) items.push({ kind: 'report', icon: 'fa-file-lines', title: 'Rapport ' + r.weekId + ' validé', text: '', at: ms(r.validatedAt), link: link('reports') });
        });
      }));
    }
    // Rapports validés : visibles de tous les membres de l'école (hors ceux de sa propre classe, déjà signalés plus haut).
    if (Perm.can(p.role, 'reports', 'read', ctx) && p.role !== 'admin_asca') {
      jobs.push(safe(D.list(A.COL.REPORTS, [['status', '==', 'valide']], 20)).then(function (list) {
        list.filter(function (r) { return !(p.role === 'admin_classe' && r.classeId === p.classeId); }).forEach(function (r) {
          if (r.validatedAt) items.push({ kind: 'report', icon: 'fa-file-lines', title: 'Rapport validé : ' + (r.classeNom || '') + ' · ' + r.weekId, text: U.CYCLE[r.cycle] || '', at: ms(r.validatedAt), link: link('reports') });
        });
      }));
    }
    // Initiatives : l'élève suit les siennes ; le surveillant voit les nouvelles propositions de son cycle.
    if (p.role === 'eleve' || p.role === 'admin_classe') {
      jobs.push(safe(D.list(A.COL.INITIATIVES, [['createdBy', '==', p.uid]], 30)).then(function (list) {
        list.forEach(function (i) {
          var h = Array.isArray(i.history) ? i.history[i.history.length - 1] : null;
          if (h && h.status !== 'proposee') items.push({ kind: 'initiative', icon: 'fa-lightbulb', title: 'Votre initiative « ' + i.title + ' » : ' + (W.INITIATIVE_STATUS[h.status] || h.status), text: h.note || '', at: Number(h.at) || 0, link: link('initiatives') });
        });
      }));
    }
    if (p.role === 'surveillant') {
      jobs.push(safe(D.list(A.COL.INITIATIVES, [['cycle', '==', p.cycle], ['status', '==', 'proposee']], 30)).then(function (list) {
        list.forEach(function (i) { items.push({ kind: 'initiative', icon: 'fa-lightbulb', title: 'Nouvelle initiative proposée : ' + i.title, text: (i.authorName || '') + (i.classeNom ? ' · ' + i.classeNom : ''), at: ms(i.createdAt), link: link('initiatives') }); });
      }));
    }
    if (p.role === 'surveillant') {
      jobs.push(safe(D.list(A.COL.REPORTS, [['cycle', '==', p.cycle], ['status', '==', 'soumis']], 40)).then(function (list) {
        list.forEach(function (r) { items.push({ kind: 'report', icon: 'fa-file-lines', title: 'Rapport à valider : ' + r.weekId + ' · ' + (r.classeNom || ''), text: U.CYCLE[r.cycle] || '', at: ms(r.submittedAt || r.updatedAt), link: link('reports') }); });
      }));
    }
    if (p.role === 'admin_asca') {
      jobs.push(safe(D.list(A.COL.EVALUATIONS, [['status', '==', 'soumise']], 200)).then(function (list) {
        if (list.length) items.push({ kind: 'evaluation', icon: 'fa-clipboard-check', title: list.length + ' évaluation' + (list.length > 1 ? 's' : '') + ' à valider', text: 'Soumises par les surveillants', at: Math.max.apply(null, list.map(function (x) { return ms(x.updatedAt); })), link: link('evaluations') });
      }));
    }
    await Promise.all(jobs);
    return items;
  };

  /** { feed, lastSeen } — lastSeen = null à la première visite. */
  NT.load = async function (p, ctx) {
    var seen = null;
    try { var s = await db.collection(A.COL.PREFS).doc(p.uid).get(); if (s.exists) seen = ms(s.data().lastSeen); } catch (e) { console.warn('ASCA : préférences indisponibles (' + (e.code || e.message) + ')'); }
    var items = await NT.items(p, ctx);
    return { feed: W.buildFeed(items, seen), lastSeen: seen };
  };

  NT.render = async function (p, ctx) {
    var r = await NT.load(p, ctx), n = W.countNew(r.feed);
    var list = r.feed.map(function (i) {
      return '<a class="asca-notif' + (i.isNew ? ' new' : '') + '" href="' + esc(i.link) + '"><i class="fas ' + esc(i.icon) + '"></i><span><strong>' + esc(i.title) + '</strong>' + (i.text ? '<small>' + esc(i.text) + '</small>' : '') + '</span><time>' + esc(fmtDT(i.at)) + '</time>' + (i.isNew ? '<em>nouveau</em>' : '') + '</a>';
    }).join('');
    return '<h2>Notifications</h2><p class="asca-lead">Les nouveautés qui vous concernent depuis 30 jours. ' + (r.lastSeen ? 'Dernière consultation : ' + esc(fmtDT(r.lastSeen)) + '.' : 'Première consultation.') + '</p>' +
      '<div class="asca-actions"><button type="button" class="asca-b" data-act="seen"' + (n || !r.lastSeen ? '' : ' disabled') + '><i class="fas fa-check-double"></i> Tout marquer comme lu' + (n ? ' (' + n + ')' : '') + '</button></div><div class="asca-msg" hidden></div>' +
      (list ? '<div class="asca-notifs">' + list + '</div>' : '<div class="asca-empty small"><i class="fas fa-bell-slash"></i><strong>Rien de nouveau</strong></div>') +
      '<p class="asca-note">Ces notifications sont calculées à partir de ce que vous avez le droit de consulter. L’envoi par e-mail ou sur téléphone n’est pas disponible pour l’instant.</p>';
  };

  NT.bind = function (root, p, ctx, refresh) {
    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act="seen"]'); if (!b) return;
      U.busy(b, true);
      try { await D.set(A.COL.PREFS, p.uid, { lastSeen: D.ts() }); refresh(); } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });
  };
})();
