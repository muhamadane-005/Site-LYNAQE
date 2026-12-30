/* VIE SCOLAIRE — activités et informations (publication sur la page publique) ; boîte à idées. */
(function () {
  var VS = window.VS, esc = VS.esc, M = VS.modules, head = VS.head;
  var PUB = { brouillon: ['Brouillon', 'gold'], publie: ['Publiée', 'green'], retire: ['Retirée', 'gray'] };
  var pubState = function (x) {
    if (x.publication === 'publie' && VS.ms(x.publishAt) > Date.now() + 1000) return ['Programmée le ' + VS.date(x.publishAt, true), 'blue'];
    return PUB[x.publication] || ['—', 'gray'];
  };

  /** Gestionnaire commun : kind = 'activites' | 'infos'. */
  function manager(kind) {
    var isAct = kind === 'activites', coll = isAct ? 'vs-activites' : 'vs-infos';
    var TITLE = isAct ? 'Activités en cours' : 'Informations', ONE = isAct ? 'activité' : 'information';
    return async function (el, ctx) {
      var list = [];
      el.innerHTML = head(ctx, TITLE, 'Publiées sur la page publique « Vie scolaire »') + VS.loading();
      async function load() { list = VS.docs(await VS.col(coll).where('orgId', '==', ctx.org).get()).sort(function (a, b) { return VS.ms(b.updatedAt) - VS.ms(a.updatedAt); }); }
      try { await load(); } catch (e) { el.innerHTML = head(ctx, TITLE, '') + VS.fail(e); return; }
      if (!ctx.alive()) return;
      draw();

      function draw() {
        el.innerHTML = head(ctx, TITLE, list.length + ' ' + ONE + '(s)', '<div class="vs-actions"><button class="btn-p" data-a="new"><i class="fas fa-plus"></i> ' + (isAct ? 'Nouvelle activité' : 'Nouvelle information') + '</button></div>') +
          (list.length ? '<div class="vs-tbl-wrap"><table class="vs-tbl"><thead><tr><th>Titre</th><th>' + (isAct ? 'Période' : 'Catégorie') + '</th><th>Publication</th><th>Actions</th></tr></thead><tbody>' + list.map(function (x) {
            var ps = pubState(x);
            return '<tr data-id="' + esc(x._id) + '"><td data-l="Titre">' + (x.image ? '<img class="vs-thumb" src="' + esc(x.image) + '" alt="" loading="lazy"> ' : '') + '<strong>' + esc(x.titre) + '</strong>' + (isAct ? '<div class="vs-muted">' + VS.badge(VS.ACT_STATUTS[x.statut] || x.statut, x.statut === 'en_cours' ? 'green' : x.statut === 'terminee' ? 'gray' : 'blue') + '</div>' : '') + '</td>' +
              '<td data-l="' + (isAct ? 'Période' : 'Catégorie') + '">' + (isAct ? esc(VS.date(x.dateDebut) + (x.dateFin ? ' → ' + VS.date(x.dateFin) : '')) : esc(x.categorie || '—')) + '</td><td data-l="Publication">' + VS.badge(ps[0], ps[1]) + '</td>' +
              '<td data-l="Actions" class="vs-row-actions"><button class="btn-s" data-k="edit"><i class="fas fa-pen"></i> Modifier</button>' +
              (x.publication === 'publie' ? '<button class="btn-s" data-k="retire"><i class="fas fa-eye-slash"></i> Retirer</button>' : '<button class="btn-p" data-k="publish"><i class="fas fa-globe"></i> Publier</button>') +
              (x.publication === 'brouillon' ? '<button class="btn-d" data-k="del" aria-label="Supprimer le brouillon"><i class="fas fa-trash"></i></button>' : '') + '</td></tr>';
          }).join('') + '</tbody></table></div>' : VS.empty('Aucune ' + ONE + ' pour le moment.', isAct ? 'fa-person-running' : 'fa-newspaper'));
        el.querySelector('[data-a="new"]').addEventListener('click', function () { form(null); });
        el.querySelectorAll('tbody tr').forEach(function (tr) {
          tr.addEventListener('click', async function (e) {
            var b = e.target.closest('[data-k]'); if (!b) return; var x = list.filter(function (z) { return z._id === tr.getAttribute('data-id'); })[0], k = b.getAttribute('data-k');
            try {
              if (k === 'edit') return form(x);
              if (k === 'publish') { if (!await VS.confirm('Publier « ' + x.titre + ' » maintenant sur la page publique ?', { ok: 'Publier' })) return; await patch(x, { publication: 'publie', publishAt: VS.ts() }); VS.toast('Publié.'); }
              if (k === 'retire') { if (!await VS.confirm('Retirer « ' + x.titre + ' » de la page publique ? Il reste conservé ici.', { ok: 'Retirer' })) return; await patch(x, { publication: 'retire' }); VS.toast('Retiré de la page publique.'); }
              if (k === 'del') { if (!await VS.confirm('Supprimer définitivement ce brouillon ?', { danger: true, ok: 'Supprimer' })) return; await VS.col(coll).doc(x._id).delete(); VS.toast('Brouillon supprimé.'); }
              await load(); if (ctx.alive()) draw();
            } catch (er) { VS.toast(VS.err(er), true); }
          });
        });
      }
      async function patch(x, change) {
        var data = Object.assign({}, x, change, { updatedAt: VS.ts(), auteurUid: ctx.uid }); delete data._id;
        await VS.col(coll).doc(x._id).set(data);
      }

      function form(x) {
        var v = x || { publication: 'brouillon', statut: 'a_venir' }, ps = x && x.publication === 'publie' ? (VS.ms(x.publishAt) > Date.now() + 1000 ? 'prog' : 'now') : (x && x.publication === 'retire' ? 'draft' : 'draft');
        var body = '<div class="vs-form"><div class="pf-fg"><label for="vp-t">Titre *</label><input id="vp-t" maxlength="200" value="' + esc(v.titre || '') + '"></div>' +
          (isAct ? '<div class="pf-fg"><label for="vp-d">Description</label><textarea id="vp-d" rows="4" maxlength="5000">' + esc(v.description || '') + '</textarea></div>' +
            '<div class="pf-row"><div class="pf-fg"><label for="vp-db">Date de début</label><input id="vp-db" type="datetime-local" value="' + esc(VS.toInput(v.dateDebut || new Date())) + '"></div><div class="pf-fg"><label for="vp-df">Date de fin</label><input id="vp-df" type="datetime-local" value="' + esc(VS.toInput(v.dateFin)) + '"></div></div>' +
            '<div class="pf-row"><div class="pf-fg"><label for="vp-l">Lieu</label><input id="vp-l" maxlength="200" value="' + esc(v.lieu || '') + '"></div><div class="pf-fg"><label for="vp-r">Responsable</label><input id="vp-r" maxlength="150" value="' + esc(v.responsable || '') + '"></div></div>' +
            '<div class="pf-fg"><label for="vp-s">Statut de l’activité</label><select id="vp-s">' + Object.keys(VS.ACT_STATUTS).map(function (k) { return '<option value="' + k + '"' + (v.statut === k ? ' selected' : '') + '>' + VS.ACT_STATUTS[k] + '</option>'; }).join('') + '</select></div>'
            : '<div class="pf-fg"><label for="vp-c">Contenu</label><textarea id="vp-c" rows="8" maxlength="20000">' + esc(v.contenu || '') + '</textarea></div>' +
              '<div class="pf-fg"><label for="vp-k">Catégorie</label><input id="vp-k" list="vp-kl" maxlength="80" value="' + esc(v.categorie || '') + '"><datalist id="vp-kl"><option value="Annonce"><option value="Rappel"><option value="Réunion"><option value="Résultats"><option value="Événement"></datalist></div>') +
          '<div class="pf-fg"><label for="vp-i">Image (facultative — JPEG, PNG ou WebP, 5 Mo au plus)</label>' + (v.image ? '<div class="vs-imgcur"><img class="vs-thumb" src="' + esc(v.image) + '" alt=""> <label class="vs-chk"><input type="checkbox" id="vp-ix"> retirer l’image</label></div>' : '') + '<input id="vp-i" type="file" accept="image/jpeg,image/png,image/webp"></div>' +
          '<fieldset class="vs-fs"><legend>Publication</legend>' +
          [['draft', 'Brouillon (visible seulement ici)'], ['now', 'Publier maintenant'], ['prog', 'Programmer la publication']].map(function (o) { return '<label class="vs-chk"><input type="radio" name="vp-p" value="' + o[0] + '"' + (ps === o[0] ? ' checked' : '') + '> ' + o[1] + '</label>'; }).join('') +
          '<div class="pf-fg" id="vp-pr" style="display:' + (ps === 'prog' ? 'block' : 'none') + '"><label for="vp-pa">Date et heure de publication</label><input id="vp-pa" type="datetime-local" value="' + esc(ps === 'prog' ? VS.toInput(v.publishAt) : VS.toInput(new Date(Date.now() + 3600000))) + '"></div></fieldset></div>';
        var d = VS.dialog({ title: x ? 'Modifier' : (isAct ? 'Nouvelle activité' : 'Nouvelle information'), wide: true, body: body, actions: [
          { label: 'Annuler', cls: 'btn-s', fn: function (h, close) { close(); } },
          { label: '<i class="fas fa-floppy-disk"></i> Enregistrer', cls: 'btn-p', fn: async function (h, close, btn) {
            var g = function (k) { return (h.querySelector('#vp-' + k) || { value: '' }).value.trim(); };
            if (!g('t')) { VS.toast('Le titre est obligatoire.', true); return; }
            var mode = h.querySelector('input[name="vp-p"]:checked').value, pa = VS.fromInput(g('pa'));
            if (mode === 'prog' && (!pa || pa.toMillis() <= Date.now())) { VS.toast('Choisissez une date de publication à venir.', true); return; }
            btn.disabled = true;
            var ref = x ? VS.col(coll).doc(x._id) : VS.col(coll).doc(), data;
            var image = x && x.image && !(h.querySelector('#vp-ix') && h.querySelector('#vp-ix').checked) ? x.image : '';
            var file = h.querySelector('#vp-i').files[0], uploadedNew = '';
            if (file) {
              if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 5 * 1024 * 1024) { VS.toast('Image refusée : JPEG, PNG ou WebP de 5 Mo au plus.', true); btn.disabled = false; return; }
              var path = 'vs/' + ctx.org + '/' + ref.id + '/' + Date.now() + '-' + file.name.replace(/[^A-Za-z0-9._-]/g, '_').slice(-60);
              try {
                if (!LynBlob.legacy()) { var up = await LynBlob.upload(file, path); image = up.url; uploadedNew = up.path; }   // Vercel Blob (magasin public) : droits du coordonnateur / président vérifiés par le serveur
                else { var r = storage.ref(path); await r.put(file, { contentType: file.type }); image = await r.getDownloadURL(); }   // ── Ancien code Firebase Storage (retour arrière) ──
              } catch (e) { VS.toast('Téléversement impossible : ' + (/^blob\//.test((e && e.code) || '') ? e.message : VS.err(e)), true); btn.disabled = false; return; }
            }
            var pub = mode === 'draft' ? (x && x.publication === 'retire' ? 'retire' : 'brouillon') : 'publie';
            var publishAt = mode === 'prog' ? pa : (mode === 'now' ? ((x && x.publication === 'publie' && VS.ms(x.publishAt) <= Date.now()) ? x.publishAt : VS.ts()) : (x ? x.publishAt : VS.ts()));
            data = { orgId: ctx.org, titre: g('t'), publication: pub, publishAt: publishAt, auteurUid: ctx.uid, createdAt: x ? x.createdAt : VS.ts(), updatedAt: VS.ts() };
            if (isAct) {
              Object.assign(data, { description: g('d'), lieu: g('l'), responsable: g('r'), statut: g('s') || 'a_venir', dateDebut: VS.fromInput(g('db')) || VS.Timestamp(new Date()) });
              var df = VS.fromInput(g('df')); if (df) data.dateFin = df;
            } else Object.assign(data, { contenu: g('c'), categorie: g('k') });
            if (image) data.image = image;
            try { await ref.set(data); } catch (e) { if (uploadedNew) LynBlob.remove([uploadedNew]); VS.toast(VS.err(e), true); btn.disabled = false; return; }   // fiche non enregistrée : l'image envoyée est nettoyée
            if (!LynBlob.legacy() && x && x.image && x.image !== data.image) LynBlob.remove([x.image]);                              // image remplacée ou retirée : l'ancien fichier Blob est supprimé (autres adresses ignorées)
            close(); VS.toast(mode === 'now' ? 'Publié sur la page publique.' : mode === 'prog' ? 'Publication programmée.' : 'Enregistré.');
            await load(); if (ctx.alive()) draw();
          } }] });
        d.querySelectorAll('input[name="vp-p"]').forEach(function (r) { r.addEventListener('change', function () { d.querySelector('#vp-pr').style.display = r.value === 'prog' && r.checked ? 'block' : 'none'; }); });
      }
    };
  }
  M.activites = manager('activites');
  M.infos = manager('infos');

  /* ═══════════ Boîte à idées ═══════════ */
  M.idees = async function (el, ctx) {
    var st = { list: [], f: '', open: false }, canManage = ctx.coord && (ctx.org === 'gosco' || VS.state.accesIdees === 'gestion');
    el.innerHTML = head(ctx, 'Boîte à idées', '') + VS.loading();
    async function load() {
      var r = await Promise.all([VS.col('idees').orderBy('createdAt', 'desc').limit(300).get().then(VS.docs), VS.col('config').doc('boite').get().then(function (s) { return s.exists && s.data().ouverte === true; }).catch(function () { return false; })]);
      st.list = r[0]; st.open = r[1];
    }
    try { await load(); } catch (e) { el.innerHTML = head(ctx, 'Boîte à idées', '') + VS.fail(e); return; }
    if (!ctx.alive()) return;
    draw();
    function draw() {
      var rows = st.list.filter(function (i) { return !st.f || (i.statut || 'recue') === st.f; });
      var by = {}; st.list.forEach(function (i) { var k = i.statut || 'recue'; by[k] = (by[k] || 0) + 1; });
      el.innerHTML = head(ctx, 'Boîte à idées', st.list.length + ' proposition(s) reçue(s)' + (canManage ? '' : ' · consultation seule')) +
        '<div class="vs-card vs-between"><div><strong>La boîte est ' + (st.open ? '<span class="vs-ok">ouverte</span>' : '<span class="vs-ko">fermée</span>') + '</strong><div class="vs-muted">Les élèves ' + (st.open ? 'peuvent' : 'ne peuvent pas') + ' envoyer une proposition.</div></div>' +
        (ctx.coord && ctx.org === 'gosco' ? '<button class="btn-toggle ' + (st.open ? 'closed' : 'open') + '" data-a="toggle"><i class="fas fa-' + (st.open ? 'lock' : 'lock-open') + '"></i> ' + (st.open ? 'Désactiver' : 'Activer') + '</button>' : '') + '</div>' +
        '<div class="vs-chips">' + Object.keys(VS.IDEE_STATUTS).map(function (k) { return '<button type="button" class="vs-chip' + (st.f === k ? ' on' : '') + '" data-f="' + k + '">' + esc(VS.IDEE_STATUTS[k]) + ' · ' + (by[k] || 0) + '</button>'; }).join('') + (st.f ? '<button type="button" class="vs-chip" data-f="">Tout afficher</button>' : '') + '</div>' +
        (rows.length ? rows.map(function (i) {
          var s = i.statut || 'recue';
          return '<article class="vs-idea" tabindex="0" role="button" data-id="' + esc(i._id) + '"><div class="vs-between"><span class="vs-muted"><i class="fas fa-calendar"></i> ' + esc(i.date || VS.date(i.createdAt)) + ' · ' + esc(i.cls || 'Anonyme') + '</span>' + VS.badge(VS.IDEE_STATUTS[s], { recue: 'blue', en_cours: 'gold', traitee: 'green', rejetee: 'gray' }[s]) + '</div>' +
            (i.cat ? '<span class="idea-cat">' + esc(i.cat) + '</span>' : '') + '<p>' + esc(String(i.txt || '').slice(0, 220)) + (String(i.txt || '').length > 220 ? '…' : '') + '</p></article>';
        }).join('') : VS.empty('Aucune proposition.', 'fa-lightbulb'));
      var tg = el.querySelector('[data-a="toggle"]');
      if (tg) tg.addEventListener('click', async function () {
        if (!await VS.confirm(st.open ? 'Désactiver la boîte à idées ? Les élèves ne pourront plus envoyer de proposition (les propositions reçues sont conservées).' : 'Activer la boîte à idées pour tous les élèves ?', { ok: st.open ? 'Désactiver' : 'Activer' })) return;
        try { await VS.col('config').doc('boite').set({ ouverte: !st.open }, { merge: true }); st.open = !st.open; if (typeof DB !== 'undefined') DB.boiteIdees.ouverte = st.open; if (typeof renderBanner === 'function') renderBanner(); VS.toast(st.open ? 'Boîte à idées activée.' : 'Boîte à idées désactivée.'); draw(); } catch (e) { VS.toast(VS.err(e), true); }
      });
      el.querySelectorAll('[data-f]').forEach(function (b) { b.addEventListener('click', function () { st.f = b.getAttribute('data-f'); draw(); }); });
      el.querySelectorAll('.vs-idea').forEach(function (a) {
        var go = function () { detail(st.list.filter(function (i) { return i._id === a.getAttribute('data-id'); })[0]); };
        a.addEventListener('click', go); a.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
      });
    }
    function detail(i) {
      var s = i.statut || 'recue';
      VS.dialog({ title: 'Proposition reçue le ' + (i.date || VS.date(i.createdAt)), wide: true, body: '<div class="vs-fiche"><p class="vs-muted">' + esc(i.cls || 'Anonyme') + (i.cat ? ' · ' + esc(i.cat) : '') + '</p><div class="vs-text">' + VS.nl(i.txt || '') + '</div>' +
        (i.traiteLe ? '<p class="vs-muted">Dernier traitement : ' + VS.date(i.traiteLe, true) + (i.traitePar ? '' : '') + '</p>' : '') + (i.note && !canManage ? '<h4 class="vs-h4">Note de suivi</h4><div class="vs-text">' + VS.nl(i.note) + '</div>' : '') + '</div>' +
        (canManage ? '<div class="vs-form"><label class="vs-lbl" for="vi-s">État de traitement</label><select id="vi-s">' + Object.keys(VS.IDEE_STATUTS).map(function (k) { return '<option value="' + k + '"' + (s === k ? ' selected' : '') + '>' + VS.IDEE_STATUTS[k] + '</option>'; }).join('') + '</select><label class="vs-lbl" for="vi-n">Note de suivi (interne)</label><textarea id="vi-n" rows="3" maxlength="1000">' + esc(i.note || '') + '</textarea></div>' : ''),
        actions: [{ label: 'Fermer', cls: 'btn-s', fn: function (h, close) { close(); } }].concat(canManage ? [{ label: '<i class="fas fa-floppy-disk"></i> Enregistrer', cls: 'btn-p', fn: async function (h, close) {
          var upd = { statut: h.querySelector('#vi-s').value, traitePar: ctx.uid, traiteLe: VS.ts(), note: h.querySelector('#vi-n').value.trim() };
          await VS.col('idees').doc(i._id).update(upd); close(); VS.toast('État enregistré.'); await load(); if (ctx.alive()) draw();
        } }] : []) });
    }
  };
})();
