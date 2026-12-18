/* VIE SCOLAIRE — messagerie interne, réunions / procès-verbaux / présences, programmes annuels. */
(function () {
  var VS = window.VS, esc = VS.esc, M = VS.modules, head = VS.head;
  var byMs = function (f) { return function (a, b) { return VS.ms(b[f]) - VS.ms(a[f]); }; };

  /* ═══════════ Messagerie ═══════════ */
  M.messagerie = function (el, ctx) {
    var st = { convs: [], members: [], sel: null, unsubMsgs: null, msgs: [] };
    el.innerHTML = head(ctx, 'Messagerie', 'Conversations privées de l’organisation', ctx.lead ? '<div class="vs-actions"><button class="btn-p" data-a="new"><i class="fas fa-pen-to-square"></i> Nouveau message</button></div>' : '') +
      '<div class="vs-chat"><aside class="vs-chat-list" id="vs-cl" aria-label="Conversations">' + VS.loading() + '</aside><section class="vs-chat-main" id="vs-cm">' + VS.empty('Sélectionnez une conversation.', 'fa-comments') + '</section></div>';
    var list = el.querySelector('#vs-cl'), main = el.querySelector('#vs-cm');
    VS.members(ctx.org).then(function (m) { st.members = m.filter(function (x) { return x.statut === 'actif'; }); }).catch(function () { /* liste des destinataires indisponible */ });
    var unsub = VS.col('vs-conversations').where('orgId', '==', ctx.org).where('participants', 'array-contains', ctx.uid).onSnapshot(function (snap) {
      if (!ctx.alive()) return;
      st.convs = VS.docs(snap).sort(byMs('lastMessageAt'));
      drawList();
      if (st.sel) { var c = st.convs.filter(function (x) { return x._id === st.sel; })[0]; if (c && VS.isUnread(c, ctx.uid)) markRead(c); }
    }, function (e) { list.innerHTML = VS.fail(e); });
    ctx.onSnap(unsub); ctx.onSnap(function () { if (st.unsubMsgs) st.unsubMsgs(); });
    var nb = el.querySelector('[data-a="new"]'); if (nb) nb.addEventListener('click', compose);

    function title(c) {
      if (c.titre) return c.titre;
      var others = (c.participants || []).filter(function (u) { return u !== ctx.uid; }).map(function (u) { return (c.noms && c.noms[u]) || 'Membre'; });
      return others.join(', ') || 'Conversation';
    }
    function drawList() {
      list.innerHTML = st.convs.length ? st.convs.map(function (c) {
        var un = VS.isUnread(c, ctx.uid);
        return '<button type="button" class="vs-conv' + (c._id === st.sel ? ' on' : '') + (un ? ' unread' : '') + '" data-id="' + esc(c._id) + '"><span class="vs-conv-t">' + (c.type === 'groupe' ? '<i class="fas fa-user-group"></i> ' : '') + esc(title(c)) + (un ? ' <i class="vs-dot" aria-label="non lu"></i>' : '') + '</span>' +
          '<span class="vs-conv-p">' + esc(c.lastMessageText || '') + '</span><span class="vs-conv-d">' + (c.lastMessageAt ? VS.date(c.lastMessageAt, true) : '') + '</span></button>';
      }).join('') : VS.empty('Aucune conversation.', 'fa-comment-slash');
      list.querySelectorAll('.vs-conv').forEach(function (b) { b.addEventListener('click', function () { open(b.getAttribute('data-id')); }); });
    }
    function markRead(c) {
      var key = c._id + ':' + VS.ms(c.lastMessageAt); if (st.marked === key) return; st.marked = key;      // une seule écriture par message reçu
      var upd = {}; upd['lastRead.' + ctx.uid] = VS.ts();
      VS.col('vs-conversations').doc(c._id).update(upd).catch(function () { /* non bloquant */ });
    }
    function open(id) {
      st.sel = id; if (st.unsubMsgs) st.unsubMsgs();
      var c = st.convs.filter(function (x) { return x._id === id; })[0]; if (!c) return;
      el.classList.add('vs-chat-open'); drawList();
      main.innerHTML = '<div class="vs-chat-top"><button type="button" class="vs-back" aria-label="Retour aux conversations"><i class="fas fa-arrow-left"></i></button><div><strong>' + esc(title(c)) + '</strong><div class="vs-muted">' + (c.participants || []).length + ' participant(s)</div></div></div>' +
        '<div class="vs-msgs" id="vs-msgs" aria-live="polite">' + VS.loading() + '</div>' +
        '<form class="vs-send" id="vs-send"><textarea id="vs-txt" rows="2" maxlength="4000" placeholder="Votre message…" aria-label="Votre message"></textarea><button class="btn-p" type="submit" aria-label="Envoyer"><i class="fas fa-paper-plane"></i></button></form>';
      main.querySelector('.vs-back').addEventListener('click', function () { el.classList.remove('vs-chat-open'); st.sel = null; drawList(); });
      st.unsubMsgs = VS.col('vs-conversations').doc(id).collection('messages').orderBy('createdAt', 'asc').limit(300).onSnapshot(function (snap) {
        var box = main.querySelector('#vs-msgs'); if (!box) return;
        var ms = VS.docs(snap);
        box.innerHTML = ms.length ? ms.map(function (m) {
          var mine = m.senderId === ctx.uid;
          return '<div class="vs-msg' + (mine ? ' mine' : '') + '"><div class="vs-msg-h"><strong>' + esc(m.senderName || '') + '</strong><span>' + (m.createdAt ? VS.date(m.createdAt, true) : 'envoi…') + '</span></div><div class="vs-msg-t">' + VS.nl(m.text) + '</div></div>';
        }).join('') : VS.empty('Aucun message.', 'fa-comment');
        box.scrollTop = box.scrollHeight;
      }, function (e) { var box = main.querySelector('#vs-msgs'); if (box) box.innerHTML = VS.fail(e); });
      if (VS.isUnread(c, ctx.uid)) markRead(c);
      main.querySelector('#vs-send').addEventListener('submit', async function (ev) {
        ev.preventDefault();
        var ta = main.querySelector('#vs-txt'), txt = ta.value.trim(); if (!txt) return;
        var btn = main.querySelector('#vs-send button'); btn.disabled = true;
        try {
          var ref = VS.col('vs-conversations').doc(id), b = db.batch(), upd = { lastMessageAt: VS.ts(), lastMessageBy: ctx.uid, lastMessageText: txt.slice(0, 120) };
          upd['lastRead.' + ctx.uid] = VS.ts();
          b.set(ref.collection('messages').doc(), { text: txt, senderId: ctx.uid, senderName: ctx.nom, createdAt: VS.ts() });
          b.update(ref, upd);
          await b.commit(); ta.value = '';
        } catch (e) { VS.toast(VS.err(e), true); } finally { btn.disabled = false; ta.focus(); }
      });
    }
    function compose() {
      var cand = st.members.filter(function (m) { return m.uid !== ctx.uid; });
      var d = VS.dialog({ title: 'Nouveau message', wide: true, body: '<div class="vs-form">' +
        '<label class="vs-lbl">Destinataires <span class="vs-muted">(' + cand.length + ' membre(s))</span></label>' +
        '<div class="vs-tools"><input type="search" id="vs-rf" placeholder="Filtrer…" aria-label="Filtrer les destinataires"><button type="button" class="btn-s" id="vs-all">Tout sélectionner</button></div>' +
        '<div class="vs-rcpt" id="vs-rl">' + cand.map(function (m) { return '<label class="vs-chk vs-r" data-n="' + esc((m.nom + ' ' + (m.fonction || '')).toLowerCase()) + '"><input type="checkbox" value="' + esc(m.uid) + '"> <span><strong>' + esc(m.nom) + '</strong><em>' + esc(m.fonction || '') + '</em></span></label>'; }).join('') + '</div>' +
        '<label class="vs-lbl" for="vs-ct" id="vs-ctl" style="display:none">Objet de la discussion de groupe</label><input id="vs-ct" maxlength="150" style="display:none" placeholder="Ex : Préparation de la rentrée">' +
        '<label class="vs-lbl" for="vs-cmsg">Message</label><textarea id="vs-cmsg" rows="4" maxlength="4000"></textarea></div>', actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); } },
        { label: '<i class="fas fa-paper-plane"></i> Envoyer', cls: 'btn-p', fn: async function (h, close) {
          var uids = [].map.call(h.querySelectorAll('#vs-rl input:checked'), function (i) { return i.value; }), txt = h.querySelector('#vs-cmsg').value.trim();
          if (!uids.length) { VS.toast('Choisissez au moins un destinataire.', true); return; }
          if (!txt) { VS.toast('Écrivez votre message.', true); return; }
          var all = [ctx.uid].concat(uids), direct = uids.length === 1;
          var exist = direct ? st.convs.filter(function (c) { return c.type === 'direct' && c.participants.indexOf(uids[0]) >= 0; })[0] : null;
          var noms = {}; noms[ctx.uid] = ctx.nom; st.members.forEach(function (m) { if (all.indexOf(m.uid) >= 0) noms[m.uid] = m.nom; });
          var ref = exist ? VS.col('vs-conversations').doc(exist._id) : VS.col('vs-conversations').doc(), b = db.batch();
          var last = { lastMessageAt: VS.ts(), lastMessageBy: ctx.uid, lastMessageText: txt.slice(0, 120) };
          if (exist) { var u = Object.assign({}, last); u['lastRead.' + ctx.uid] = VS.ts(); b.update(ref, u); }
          else {
            var lr = {}; lr[ctx.uid] = VS.ts();
            var c = Object.assign({ orgId: ctx.org, type: direct ? 'direct' : 'groupe', participants: all, noms: noms, createdBy: ctx.uid, createdAt: VS.ts(), lastRead: lr }, last);
            var t = h.querySelector('#vs-ct').value.trim(); if (!direct && t) c.titre = t;
            b.set(ref, c);
          }
          b.set(ref.collection('messages').doc(), { text: txt, senderId: ctx.uid, senderName: ctx.nom, createdAt: VS.ts() });
          await b.commit(); close(); VS.toast('Message envoyé.'); setTimeout(function () { if (ctx.alive()) open(ref.id); }, 600);
        } }] });
      var rl = d.querySelector('#vs-rl'), sync = function () {
        var n = rl.querySelectorAll('input:checked').length; var show = n > 1;
        d.querySelector('#vs-ct').style.display = show ? '' : 'none'; d.querySelector('#vs-ctl').style.display = show ? '' : 'none';
      };
      rl.addEventListener('change', sync);
      d.querySelector('#vs-all').addEventListener('click', function () { var vis = [].filter.call(rl.querySelectorAll('.vs-r'), function (r) { return r.style.display !== 'none'; }); var all = vis.every(function (r) { return r.querySelector('input').checked; }); vis.forEach(function (r) { r.querySelector('input').checked = !all; }); sync(); });
      d.querySelector('#vs-rf').addEventListener('input', function (e) { var q = e.target.value.toLowerCase(); rl.querySelectorAll('.vs-r').forEach(function (r) { r.style.display = r.getAttribute('data-n').indexOf(q) >= 0 ? '' : 'none'; }); });
    }
  };

  /* ═══════════ Réunions, procès-verbaux et listes de présence ═══════════ */
  M.reunions = async function (el, ctx) {
    var st = { list: [], q: '', statut: '' };
    el.innerHTML = head(ctx, 'Procès-verbaux', ctx.writePv ? 'Gestion des réunions et procès-verbaux' : 'Archives des réunions', ctx.writePv ? '<div class="vs-actions"><button class="btn-p" data-a="new"><i class="fas fa-plus"></i> Nouvelle réunion</button></div>' : '') + VS.loading();
    async function load() {
      var q = VS.col('vs-reunions').where('orgId', '==', ctx.org);
      if (!ctx.coord && ctx.level !== 'president') q = q.where('auteurUid', '==', ctx.uid);   // un vice-président retrouve SES procès-verbaux
      st.list = VS.docs(await q.get()).sort(byMs('date'));
    }
    try { await load(); } catch (e) { el.innerHTML = head(ctx, 'Procès-verbaux', '') + VS.fail(e); return; }
    if (!ctx.alive()) return;
    draw();

    function counts(r) { var c = { present: 0, absent: 0, retard: 0 }; Object.keys(r.presences || {}).forEach(function (u) { c[(r.presences[u] || {}).statut] = (c[(r.presences[u] || {}).statut] || 0) + 1; }); return c; }
    function draw() {
      var q = st.q.toLowerCase(), rows = st.list.filter(function (r) { return (!st.statut || r.statut === st.statut) && (!q || (r.titre + ' ' + (r.lieu || '') + ' ' + (r.auteurNom || '')).toLowerCase().indexOf(q) >= 0); });
      el.innerHTML = head(ctx, 'Procès-verbaux', ctx.writePv ? 'Gestion des réunions et procès-verbaux' : st.list.length + ' réunion(s) archivée(s)', ctx.writePv ? '<div class="vs-actions"><button class="btn-p" data-a="new"><i class="fas fa-plus"></i> Nouvelle réunion</button></div>' : '') +
        '<div class="vs-tools"><input type="search" id="vs-q" placeholder="Rechercher une réunion…" value="' + esc(st.q) + '" aria-label="Rechercher"><select id="vs-s" aria-label="Statut"><option value="">Tous les statuts</option><option value="brouillon"' + (st.statut === 'brouillon' ? ' selected' : '') + '>Brouillons</option><option value="finalise"' + (st.statut === 'finalise' ? ' selected' : '') + '>Finalisés</option></select></div>' +
        (rows.length ? '<div class="vs-tbl-wrap"><table class="vs-tbl"><thead><tr><th>Réunion</th><th>Date</th><th>Présences</th><th>Auteur</th><th>Statut</th></tr></thead><tbody>' + rows.map(function (r) {
          var c = counts(r);
          return '<tr tabindex="0" role="button" data-id="' + esc(r._id) + '"><td data-l="Réunion"><strong>' + esc(r.titre) + '</strong><div class="vs-muted">' + esc(r.lieu || '') + '</div></td><td data-l="Date">' + VS.date(r.date) + '</td>' +
            '<td data-l="Présences">' + c.present + ' présent(s) · ' + c.absent + ' absent(s) · ' + c.retard + ' en retard</td><td data-l="Auteur">' + esc(r.auteurNom || '') + '</td>' +
            '<td data-l="Statut">' + (r.statut === 'finalise' ? VS.badge('Finalisé' + (r.revision > 1 ? ' · rév. ' + r.revision : ''), 'green') : VS.badge('Brouillon', 'gold')) + '</td></tr>';
        }).join('') + '</tbody></table></div>' : VS.empty(st.list.length ? 'Aucune réunion ne correspond.' : 'Aucune réunion enregistrée.', 'fa-file-signature'));
      var q1 = el.querySelector('#vs-q'); q1.addEventListener('input', function () { st.q = q1.value; var p = q1.selectionStart; draw(); var n = el.querySelector('#vs-q'); n.focus(); try { n.setSelectionRange(p, p); } catch (e) { /* ignoré */ } });
      el.querySelector('#vs-s').addEventListener('change', function (e) { st.statut = e.target.value; draw(); });
      var nb = el.querySelector('[data-a="new"]'); if (nb) nb.addEventListener('click', function () { editor(null); });
      el.querySelectorAll('tbody tr').forEach(function (tr) {
        var go = function () { var r = st.list.filter(function (x) { return x._id === tr.getAttribute('data-id'); })[0]; if (r) view(r); };
        tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    }

    async function view(r) {
      var mine = ctx.writePv && r.auteurUid === ctx.uid, c = counts(r);
      var revs = (ctx.coord && r.revision > 1) ? await VS.col('vs-reunions').doc(r._id).collection('revisions').get().then(VS.docs).catch(function () { return []; }) : [];
      var pres = Object.keys(r.presences || {}).map(function (u) { return Object.assign({ uid: u }, r.presences[u]); }).sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); });
      var tone = { present: 'green', absent: 'red', retard: 'gold' };
      var body = '<div class="vs-fiche"><p>' + (r.statut === 'finalise' ? VS.badge('Procès-verbal finalisé', 'green') : VS.badge('Brouillon', 'gold')) + ' ' + VS.orgBadge(ctx.org) + '</p>' +
        '<dl class="vs-dl"><dt>Date</dt><dd>' + VS.date(r.date, true) + '</dd><dt>Lieu</dt><dd>' + esc(r.lieu || '—') + '</dd><dt>Rédigé par</dt><dd>' + esc(r.auteurNom || '—') + '</dd><dt>Dernière modification</dt><dd>' + VS.date(r.updatedAt, true) + ' (révision ' + (r.revision || 1) + ')</dd>' +
        (r.motifModification ? '<dt>Motif de la dernière modification</dt><dd>' + esc(r.motifModification) + '</dd>' : '') + '</dl>' +
        '<h4 class="vs-h4">Ordre du jour</h4><div class="vs-text">' + (r.ordreDuJour ? VS.nl(r.ordreDuJour) : '<span class="vs-muted">Non renseigné</span>') + '</div>' +
        '<h4 class="vs-h4">Compte rendu</h4><div class="vs-text">' + (r.compteRendu ? VS.nl(r.compteRendu) : '<span class="vs-muted">Non rédigé</span>') + '</div>' +
        '<h4 class="vs-h4">Liste de présence <span class="vs-muted">— ' + c.present + ' présent(s), ' + c.absent + ' absent(s), ' + c.retard + ' en retard</span></h4>' +
        '<div class="vs-tbl-wrap"><table class="vs-tbl"><tbody>' + pres.map(function (p) { return '<tr><td data-l="Membre">' + esc(p.nom) + '</td><td data-l="Statut">' + VS.badge(VS.PRES[p.statut] || p.statut, tone[p.statut]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        (revs.length ? '<h4 class="vs-h4"><i class="fas fa-clock-rotate-left"></i> Versions antérieures conservées</h4><ul class="vs-timeline">' + revs.sort(byMs('at')).map(function (v) { return '<li><b>' + VS.date(v.at, true) + '</b> — révision ' + v.revision + ' remplacée, par ' + esc(v.auteurNom || '') + '</li>'; }).join('') + '</ul>' : '') + '</div>';
      VS.dialog({ title: r.titre, wide: true, body: body, actions: [
        { label: 'Fermer', cls: 'btn-s', fn: function (h, close) { close(); } }
      ].concat(mine ? [{ label: '<i class="fas fa-pen"></i> ' + (r.statut === 'finalise' ? 'Modifier (avec motif)' : 'Continuer la rédaction'), cls: 'btn-p', fn: function (h, close) { close(); editor(r); } }] : [])
        .concat(mine && r.statut === 'brouillon' ? [{ label: '<i class="fas fa-trash"></i> Supprimer le brouillon', cls: 'btn-d', fn: async function (h, close) { if (!await VS.confirm('Supprimer définitivement ce brouillon ?', { danger: true, ok: 'Supprimer' })) return; await VS.col('vs-reunions').doc(r._id).delete(); close(); VS.toast('Brouillon supprimé.'); await load(); draw(); } }] : []) });
    }

    async function editor(r) {
      var members; try { members = (await VS.members(ctx.org)).filter(function (m) { return m.statut === 'actif'; }).sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); }); } catch (e) { VS.toast(VS.err(e), true); return; }
      var pres = (r && r.presences) || {};
      var rows = members.map(function (m) {
        var cur = (pres[m.uid] && pres[m.uid].statut) || 'present';
        return '<tr data-u="' + esc(m.uid) + '" data-n="' + esc(m.nom) + '"><td data-l="Membre"><strong>' + esc(m.nom) + '</strong><div class="vs-muted">' + esc(m.fonction || '') + '</div></td><td data-l="Présence"><div class="vs-seg" role="radiogroup" aria-label="Présence de ' + esc(m.nom) + '">' +
          ['present', 'absent', 'retard'].map(function (k) { return '<label class="vs-seg-' + k + '"><input type="radio" name="p_' + esc(m.uid) + '" value="' + k + '"' + (cur === k ? ' checked' : '') + '><span>' + VS.PRES[k] + '</span></label>'; }).join('') + '</div></td></tr>';
      }).join('');
      var final = r && r.statut === 'finalise';
      var body = '<div class="vs-form">' + (final ? '<div class="p-alert pa-info vs-alert"><i class="fas fa-lock"></i> Ce procès-verbal est finalisé : toute modification est tracée (motif obligatoire, version précédente conservée).</div>' : '') +
        '<div class="pf-row"><div class="pf-fg"><label for="vs-t">Titre de la réunion *</label><input id="vs-t" maxlength="200" value="' + esc(r ? r.titre : '') + '"></div><div class="pf-fg"><label for="vs-d">Date et heure *</label><input id="vs-d" type="datetime-local" value="' + esc(r ? VS.toInput(r.date) : VS.toInput(new Date())) + '"></div></div>' +
        '<div class="pf-fg"><label for="vs-l">Lieu</label><input id="vs-l" maxlength="200" value="' + esc(r ? r.lieu || '' : '') + '"></div>' +
        '<div class="pf-fg"><label for="vs-o">Ordre du jour</label><textarea id="vs-o" rows="4" maxlength="6000" placeholder="1. …&#10;2. …">' + esc(r ? r.ordreDuJour || '' : '') + '</textarea></div>' +
        '<div class="pf-fg"><label>Liste de présence <span class="vs-muted">— générée à partir des ' + members.length + ' membre(s) de ' + VS.ORGS[ctx.org].sigle + '</span></label><div class="vs-tools"><button type="button" class="btn-s" data-all="present">Tous présents</button><button type="button" class="btn-s" data-all="absent">Tous absents</button></div>' +
        (members.length ? '<div class="vs-tbl-wrap"><table class="vs-tbl"><tbody id="vs-pt">' + rows + '</tbody></table></div>' : '<p class="vs-muted">Aucun membre enregistré : le coordonnateur doit d’abord affecter les membres.</p>') + '</div>' +
        '<div class="pf-fg"><label for="vs-c">Procès-verbal (compte rendu)</label><textarea id="vs-c" rows="9" maxlength="30000">' + esc(r ? r.compteRendu || '' : '') + '</textarea></div></div>';
      var d = VS.dialog({ title: r ? 'Modifier la réunion' : 'Nouvelle réunion', wide: true, body: body, actions: [
        { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); } },
        { label: '<i class="fas fa-floppy-disk"></i> Enregistrer', cls: 'btn-s', fn: function (h, close) { return persist(h, close, 'brouillon'); } },
        { label: '<i class="fas fa-circle-check"></i> Finaliser le PV', cls: 'btn-p', fn: function (h, close) { return persist(h, close, 'finalise'); } }
      ] });
      if (final) d.querySelector('[data-act="1"]').style.display = 'none';   // un PV finalisé ne revient jamais au brouillon
      d.addEventListener('click', function (e) { var b = e.target.closest('[data-all]'); if (!b) return; d.querySelectorAll('#vs-pt input[value="' + b.getAttribute('data-all') + '"]').forEach(function (i) { i.checked = true; }); });

      async function persist(h, close, statut) {
        var titre = h.querySelector('#vs-t').value.trim(), date = VS.fromInput(h.querySelector('#vs-d').value);
        if (!titre) { VS.toast('Le titre est obligatoire.', true); return; }
        if (!date) { VS.toast('La date est obligatoire.', true); return; }
        var presences = {}; h.querySelectorAll('#vs-pt tr').forEach(function (tr) { var u = tr.getAttribute('data-u'), v = tr.querySelector('input:checked'); presences[u] = { nom: tr.getAttribute('data-n'), statut: v ? v.value : 'present' }; });
        if (statut === 'finalise' && !await VS.confirm('Finaliser ce procès-verbal ?\nIl devient consultable par le coordonnateur et le président. Toute modification ultérieure sera tracée (motif obligatoire).', { ok: 'Finaliser' })) return;
        var motif = null;
        if (r && r.statut === 'finalise') { motif = await VS.prompt('Motif de la modification du procès-verbal finalisé :'); if (!motif) return; }
        var data = { orgId: ctx.org, titre: titre, date: date, lieu: h.querySelector('#vs-l').value.trim(), ordreDuJour: h.querySelector('#vs-o').value.trim(), presences: presences, compteRendu: h.querySelector('#vs-c').value.trim(), statut: statut,
          auteurUid: r ? r.auteurUid : ctx.uid, auteurNom: r ? r.auteurNom : ctx.nom, revision: r ? r.revision + 1 : 1, updatedAt: VS.ts() };
        if (motif) data.motifModification = motif;
        if (statut === 'finalise') data.finaliseLe = (r && r.finaliseLe) || VS.ts();
        var ref = r ? VS.col('vs-reunions').doc(r._id) : VS.col('vs-reunions').doc(), b = db.batch();
        data.createdAt = r ? r.createdAt : VS.ts();
        if (r && r.statut === 'finalise') {
          var old = Object.assign({}, r); delete old._id;
          b.set(ref.collection('revisions').doc(String(r.revision)), Object.assign(old, { by: ctx.uid, at: VS.ts() }));
        }
        if (r) b.update(ref, data); else b.set(ref, data);
        try { await b.commit(); } catch (e) { VS.toast(VS.err(e), true); return; }
        close(); VS.toast(statut === 'finalise' ? 'Procès-verbal finalisé.' : 'Brouillon enregistré.'); await load(); if (ctx.alive()) draw();
      }
    }
  };

  /* ═══════════ Programmes annuels ═══════════ */
  /** Suivi des programmes (coordonnateur, président, vice-présidents). */
  M.programmes = async function (el, ctx) {
    el.innerHTML = head(ctx, 'Programmes annuels', 'Suivi des ministres') + VS.loading();
    var ministres, progs;
    try {
      var r = await Promise.all([VS.members(ctx.org), VS.col('vs-programmes').where('orgId', '==', ctx.org).get().then(VS.docs)]);
      ministres = r[0].filter(function (m) { return m.niveau === 'ministre' && m.statut === 'actif'; }).sort(function (a, b) { return String(a.nom).localeCompare(String(b.nom), 'fr'); });
      progs = {}; r[1].forEach(function (p) { progs[p.uid] = p; });
    } catch (e) { el.innerHTML = head(ctx, 'Programmes annuels', '') + VS.fail(e); return; }
    if (!ctx.alive()) return;
    var done = ministres.filter(function (m) { return progs[m.uid]; }), tot = done.reduce(function (t, m) { return t + (Number(progs[m.uid].avancement) || 0); }, 0), avg = done.length ? Math.round(tot / done.length) : 0;
    var by = {}; done.forEach(function (m) { by[progs[m.uid].statut] = (by[progs[m.uid].statut] || 0) + 1; });
    el.innerHTML = head(ctx, 'Programmes annuels', done.length + ' programme(s) déposé(s) sur ' + ministres.length + ' ministre(s)') +
      '<div class="vs-card"><h3><i class="fas fa-chart-line"></i> Niveau d’avancement global</h3>' + VS.bar(avg) + '<p class="vs-muted">Moyenne : <strong>' + avg + ' %</strong></p><div class="vs-chips">' +
      Object.keys(VS.PROG_STATUTS).filter(function (k) { return by[k]; }).map(function (k) { return VS.badge(VS.PROG_STATUTS[k] + ' · ' + by[k], VS.progTone[k]); }).join(' ') + (ministres.length - done.length ? ' ' + VS.badge('Aucun programme · ' + (ministres.length - done.length), 'gray') : '') + '</div></div>' +
      (ministres.length ? '<div class="vs-tbl-wrap"><table class="vs-tbl"><thead><tr><th>Ministre</th><th>Programme</th><th>État</th><th>Avancement</th><th>Dernière mise à jour</th></tr></thead><tbody>' + ministres.map(function (m) {
        var p = progs[m.uid];
        return '<tr tabindex="0" role="button" data-u="' + esc(m.uid) + '"><td data-l="Ministre"><div class="vs-who">' + VS.avatar(m) + '<div><strong>' + esc(m.nom) + '</strong><div class="vs-muted">' + esc(m.fonction || '') + '</div></div></div></td>' +
          '<td data-l="Programme">' + (p ? esc(p.titre) : '<span class="vs-muted">Non déposé</span>') + '</td><td data-l="État">' + (p ? VS.badge(VS.PROG_STATUTS[p.statut], VS.progTone[p.statut]) : '—') + '</td>' +
          '<td data-l="Avancement">' + (p ? VS.bar(p.avancement) + '<small>' + (p.avancement || 0) + ' %</small>' : '—') + '</td><td data-l="Mise à jour">' + (p ? VS.date(p.updatedAt, true) : '—') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : VS.empty('Aucun ministre en fonction : le coordonnateur doit affecter les ministres.', 'fa-user-tie'));
    el.querySelectorAll('tbody tr').forEach(function (tr) {
      var go = function () { var u = tr.getAttribute('data-u'), p = progs[u], m = ministres.filter(function (x) { return x.uid === u; })[0]; detail(m, p); };
      tr.addEventListener('click', go); tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
    });
    async function detail(m, p) {
      var maj = p ? await VS.col('vs-programmes').doc(ctx.org + '__' + m.uid).collection('maj').orderBy('at', 'desc').limit(50).get().then(VS.docs).catch(function () { return []; }) : [];
      var sec = function (t, v) { return v ? '<h4 class="vs-h4">' + t + '</h4><div class="vs-text">' + VS.nl(v) + '</div>' : ''; };
      VS.dialog({ title: 'Programme de ' + m.nom, wide: true, body: p ? '<div class="vs-fiche"><h3>' + esc(p.titre) + '</h3><p>' + VS.badge(VS.PROG_STATUTS[p.statut], VS.progTone[p.statut]) + '</p>' + VS.bar(p.avancement) + '<p class="vs-muted">' + (p.avancement || 0) + ' % — mis à jour le ' + VS.date(p.updatedAt, true) + '</p>' +
        sec('Description générale', p.description) + sec('Objectifs', p.objectifs) + sec('Activités prévues', p.activites) + sec('Calendrier prévisionnel', p.calendrier) + sec('Dates importantes', p.dates) + sec('Résultats attendus', p.resultats) +
        (maj.length ? '<h4 class="vs-h4"><i class="fas fa-clock-rotate-left"></i> Historique des mises à jour</h4><ul class="vs-timeline">' + maj.map(function (x) { return '<li><b>' + VS.date(x.at, true) + '</b> — ' + esc(VS.PROG_STATUTS[x.statut] || x.statut) + ', ' + (x.avancement || 0) + ' %' + (x.commentaire ? '<br><span>' + VS.nl(x.commentaire) + '</span>' : '') + '</li>'; }).join('') + '</ul>' : '') + '</div>'
        : VS.empty('Ce ministre n’a pas encore déposé son programme annuel.', 'fa-hourglass-half'), actions: [{ label: 'Fermer', cls: 'btn-s', fn: function (h, close) { close(); } }] });
    }
  };

  /** « Mon programme annuel » : saisie directe par écrit, suivi de l'avancement (ministre). */
  M.monprogramme = async function (el, ctx) {
    var id = ctx.org + '__' + ctx.uid, ref = VS.col('vs-programmes').doc(id), cur = null, maj = [];
    el.innerHTML = head(ctx, 'Mon programme annuel', ctx.member ? ctx.member.fonction : '') + VS.loading();
    try {
      var s = await ref.get(); cur = s.exists ? s.data() : null;
      maj = await ref.collection('maj').orderBy('at', 'desc').limit(30).get().then(VS.docs).catch(function () { return []; });
    } catch (e) { el.innerHTML = head(ctx, 'Mon programme annuel', '') + VS.fail(e); return; }
    if (!ctx.alive()) return;
    var v = cur || { statut: 'non_commence', avancement: 0 };
    var f = function (k, lbl, rows, ph) { return '<div class="pf-fg"><label for="vp-' + k + '">' + lbl + '</label><textarea id="vp-' + k + '" rows="' + rows + '" maxlength="8000" placeholder="' + esc(ph || '') + '">' + esc(v[k] || '') + '</textarea></div>'; };
    el.innerHTML = head(ctx, 'Mon programme annuel', ctx.member ? ctx.member.fonction : '') +
      (cur ? '<div class="vs-card"><div class="vs-between">' + VS.badge(VS.PROG_STATUTS[cur.statut], VS.progTone[cur.statut]) + '<span class="vs-muted">Mis à jour le ' + VS.date(cur.updatedAt, true) + '</span></div>' + VS.bar(cur.avancement) + '</div>'
        : '<div class="p-alert pa-info vs-alert"><i class="fas fa-circle-info"></i> Vous n’avez pas encore rédigé votre programme annuel. Saisissez-le directement ci-dessous : aucun document à importer.</div>') +
      '<form class="vs-form vs-card" id="vp-form"><div class="pf-fg"><label for="vp-titre">Titre du programme *</label><input id="vp-titre" maxlength="200" value="' + esc(v.titre || '') + '"></div>' +
      f('description', 'Description générale', 4) + f('objectifs', 'Objectifs', 4) + f('activites', 'Activités prévues', 5) + f('calendrier', 'Calendrier prévisionnel', 4, 'Ex : Octobre — … ; Janvier — …') + f('dates', 'Dates importantes', 3) + f('resultats', 'Résultats attendus', 4) +
      '<h4 class="vs-h4">Suivi de l’avancement</h4><div class="pf-row"><div class="pf-fg"><label for="vp-statut">État d’avancement</label><select id="vp-statut">' + Object.keys(VS.PROG_STATUTS).map(function (k) { return '<option value="' + k + '"' + (v.statut === k ? ' selected' : '') + '>' + VS.PROG_STATUTS[k] + '</option>'; }).join('') + '</select></div>' +
      '<div class="pf-fg"><label for="vp-av">Avancement : <output id="vp-avo">' + (v.avancement || 0) + '</output> %</label><input id="vp-av" type="range" min="0" max="100" step="5" value="' + (v.avancement || 0) + '"></div></div>' +
      '<div class="pf-fg"><label for="vp-com">Commentaire sur l’évolution (facultatif)</label><textarea id="vp-com" rows="3" maxlength="2000" placeholder="Ce qui a été réalisé, difficultés rencontrées…"></textarea></div>' +
      '<div class="btn-row"><button class="btn-p" type="submit"><i class="fas fa-floppy-disk"></i> Enregistrer mon programme</button></div></form>' +
      (maj.length ? '<div class="vs-card"><h3><i class="fas fa-clock-rotate-left"></i> Historique de mes mises à jour</h3><ul class="vs-timeline">' + maj.map(function (x) { return '<li><b>' + VS.date(x.at, true) + '</b> — ' + esc(VS.PROG_STATUTS[x.statut] || x.statut) + ', ' + (x.avancement || 0) + ' %' + (x.commentaire ? '<br><span>' + VS.nl(x.commentaire) + '</span>' : '') + '</li>'; }).join('') + '</ul></div>' : '');
    var av = el.querySelector('#vp-av'); av.addEventListener('input', function () { el.querySelector('#vp-avo').textContent = av.value; });
    el.querySelector('#vp-form').addEventListener('submit', async function (e) {
      e.preventDefault();
      var g = function (k) { return el.querySelector('#vp-' + k).value.trim(); };
      if (!g('titre')) { VS.toast('Le titre du programme est obligatoire.', true); return; }
      var data = { uid: ctx.uid, orgId: ctx.org, nom: ctx.nom, titre: g('titre'), description: g('description'), objectifs: g('objectifs'), activites: g('activites'), calendrier: g('calendrier'), dates: g('dates'), resultats: g('resultats'), statut: g('statut'), avancement: Number(av.value), updatedAt: VS.ts(), createdAt: cur ? cur.createdAt : VS.ts() };
      var btn = el.querySelector('#vp-form button'); btn.disabled = true;
      try {
        var b = db.batch(); b.set(ref, data);
        b.set(ref.collection('maj').doc(), { statut: data.statut, avancement: data.avancement, commentaire: g('com'), by: ctx.uid, byNom: ctx.nom, at: VS.ts() });
        await b.commit(); VS.toast('Programme enregistré : il est visible du coordonnateur, du président et des vice-présidents.');
        if (ctx.alive()) M.monprogramme(el, ctx);
      } catch (er) { VS.toast(VS.err(er), true); btn.disabled = false; }
    });
  };
})();
