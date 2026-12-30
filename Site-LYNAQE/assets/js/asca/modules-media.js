/* ═══════════════════════════════════════════
   ASCA — Phase 4 : galerie privée.
   Circuit : le SURVEILLANT téléverse → l'ADMINISTRATEUR valide et vérifie le consentement → le SURVEILLANT du cycle
   publie. Les règles Firestore et Storage imposent ce circuit ; l'interface n'affiche que les actions permises.
   Les images sont réduites (1920 px) avant envoi ; les vidéos sont envoyées telles quelles (25 Mo au plus).
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA, esc = A.esc, D = A.Data, U = A.UI, Perm = A.Permissions, I = A.Insights, W = A.Workflow;
  A.Modules = A.Modules || {};
  var G = A.Modules.gallery = { _media: [], _albums: [] };
  var ms = function (v) { return W.toMs(v); };
  var MAX_SIDE = 1920;

  /** Ligne du journal d'envoi : icône Font Awesome + texte brut (le nom du fichier n'est jamais interprété comme du HTML). */
  function logLine(line, icon, text) {
    line.textContent = '';
    var ic = document.createElement('i');
    ic.className = 'fas ' + icon;
    ic.setAttribute('aria-hidden', 'true');
    line.appendChild(ic);
    line.appendChild(document.createTextNode(' ' + text));
  }

  /** Réduit une image (JPEG/PNG/WebP) à 1920 px et la ré-encode en JPEG ; renvoie le fichier d'origine si impossible. */
  async function shrink(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type) || typeof createImageBitmap !== 'function') return { blob: file, type: file.type, name: file.name };
    try {
      var bmp = await createImageBitmap(file), k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      if (k === 1 && file.size < 1.5 * 1024 * 1024 && file.type === 'image/jpeg') { bmp.close && bmp.close(); return { blob: file, type: file.type, name: file.name }; }
      var c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close && bmp.close();
      var blob = await new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.85); });
      if (!blob || blob.size >= file.size) return { blob: file, type: file.type, name: file.name };
      return { blob: blob, type: 'image/jpeg', name: file.name.replace(/\.[A-Za-z0-9]+$/, '') + '.jpg' };
    } catch (e) { return { blob: file, type: file.type, name: file.name }; }
  }

  function tile(m, p, ctx) {
    var url = A.safeUrl(m.url), isAdmin = Perm.can(p.role, 'gallery', 'validate', ctx), isSurv = p.role === 'surveillant' && m.cycle === p.cycle;
    var st = m.published ? U.chip('Publié', 'ok') : (m.validated ? (m.consentVerified ? U.chip('Validé · prêt à publier', 'asca') : U.chip('Validé · consentement à vérifier', 'warn')) : U.chip('À valider', 'warn'));
    var thumb = !url ? '<div class="asca-ph"><i class="fas fa-image"></i></div>' :
      (m.type === 'video' ? '<video' + LynBlob.attr(url, esc) + ' controls preload="metadata" playsinline></video>' : '<a' + LynBlob.attrHref(url, esc) + ' target="_blank" rel="noopener noreferrer"><img' + LynBlob.attr(url, esc) + ' alt="' + esc(m.caption || m.title || 'Photographie ASCA') + '" loading="lazy" decoding="async"></a>');
    var acts = [];
    if (isAdmin && !m.validated) acts.push('<label class="asca-check"><input type="checkbox" data-consent> Consentement vérifié</label><button type="button" class="asca-b ok" data-act="validate" data-id="' + esc(m._id) + '">Valider</button>');
    if (isAdmin && m.validated && !m.consentVerified) acts.push('<button type="button" class="asca-b ok" data-act="consent" data-id="' + esc(m._id) + '">Confirmer le consentement</button>');
    if (isAdmin && m.validated) acts.push('<button type="button" class="asca-b" data-act="unvalidate" data-id="' + esc(m._id) + '">Retirer la validation</button>');
    if (isSurv && m.validated && m.consentVerified && !m.published) acts.push('<button type="button" class="asca-b primary" data-act="publish" data-id="' + esc(m._id) + '"><i class="fas fa-globe"></i> Publier</button>');
    if ((isSurv || isAdmin) && m.published) acts.push('<button type="button" class="asca-b" data-act="unpublish" data-id="' + esc(m._id) + '">Dépublier</button>');
    if ((isSurv || isAdmin) && !m.validated) acts.push('<button type="button" class="asca-b" data-act="caption" data-id="' + esc(m._id) + '">Légende</button>');
    if ((isSurv && !m.published) || isAdmin) acts.push('<button type="button" class="asca-b danger" data-act="del" data-id="' + esc(m._id) + '">Supprimer</button>');
    return '<figure class="asca-tile" data-id="' + esc(m._id) + '">' + thumb + '<figcaption><div class="asca-tile-h">' + st + U.sim(m) + '</div>' +
      '<strong>' + esc(m.caption || m.title || 'Sans légende') + '</strong>' +
      '<small>' + esc(U.CYCLE[m.cycle] || m.cycle) + (m.albumTitle ? ' · ' + esc(m.albumTitle) : '') + (m.size ? ' · ' + esc(I.fmtSize(m.size)) : '') + '</small>' +
      (acts.length ? '<div class="asca-actions">' + acts.join('') + '</div>' : '') + '</figcaption></figure>';
  }

  G.render = async function (p, ctx) {
    var isAdmin = Perm.can(p.role, 'gallery', 'validate', ctx), canUpload = Perm.can(p.role, 'gallery', 'create', ctx);
    var mf = isAdmin ? [] : (p.role === 'surveillant' ? [['cycle', '==', p.cycle]] : [['validated', '==', true]]);
    var res = await Promise.all([D.list(A.COL.MEDIA, mf, 400), D.list('asca-albums', [], 200)]);
    G._media = res[0].sort(function (a, b) { return ms(b.createdAt) - ms(a.createdAt); }); G._albums = res[1].sort(function (a, b) { return String(a.title).localeCompare(b.title, 'fr'); });
    var albumF = G._album || '', statusF = G._status || '';
    var shown = G._media.filter(function (m) {
      if (albumF && m.albumId !== albumF) return false;
      if (statusF === 'pending') return !m.validated; if (statusF === 'ready') return m.validated && m.consentVerified && !m.published; if (statusF === 'published') return m.published;
      return true;
    });
    var cycles = p.role === 'surveillant' ? [p.cycle] : ['college', 'lycee', 'all'];
    var albumsFor = function (c) { return G._albums.filter(function (a) { return a.cycle === c || a.cycle === 'all'; }); };
    var upload = canUpload ? '<form class="asca-form" id="up-form" novalidate><h3>Téléverser des photos ou vidéos</h3><div class="asca-grid">' +
      (isAdmin ? U.field('Cycle', 'cycle', { options: cycles.map(function (c) { return [c, U.CYCLE[c]]; }), value: 'lycee' }) : '') +
      '<div class="asca-fld"><label for="f-album">Album</label><select id="f-album"><option value="">— Sans album —</option>' + albumsFor(isAdmin ? 'lycee' : p.cycle).map(function (a) { return '<option value="' + esc(a._id) + '" data-title="' + esc(a.title) + '">' + esc(a.title) + '</option>'; }).join('') + '</select></div>' +
      U.field('Légende (facultatif)', 'caption', { maxlength: 300, wide: true }) +
      '<div class="asca-fld wide"><label for="f-files">Fichiers *</label><input id="f-files" type="file" multiple accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"><small>Images JPEG, PNG, WebP, GIF (réduites à 1920 px) ; vidéos MP4, WebM, MOV — 25 Mo au plus par fichier. Chaque fichier devra être validé par l’administrateur, qui vérifie le consentement, avant toute publication.</small></div></div>' +
      '<div class="asca-actions"><button type="submit" class="asca-b primary"><i class="fas fa-cloud-arrow-up"></i> Téléverser</button></div><div class="asca-up-log" aria-live="polite"></div><div class="asca-msg" hidden></div></form>' : '';
    var albumForm = canUpload ? '<form class="asca-form" id="album-form" novalidate><h3>Nouvel album</h3><div class="asca-grid">' + U.field('Titre', 'atitle', { required: true, maxlength: 100 }) +
      (isAdmin ? U.field('Cycle', 'acycle', { options: cycles.map(function (c) { return [c, U.CYCLE[c]]; }), value: 'lycee' }) : '') + '</div><div class="asca-actions"><button type="submit" class="asca-b"><i class="fas fa-folder-plus"></i> Créer l’album</button></div><div class="asca-msg" hidden></div></form>' : '';
    var filters = '<div class="asca-grid"><div class="asca-fld"><label for="g-album">Album</label><select id="g-album"><option value="">Tous</option>' + G._albums.map(function (a) { return '<option value="' + esc(a._id) + '"' + (albumF === a._id ? ' selected' : '') + '>' + esc(a.title) + '</option>'; }).join('') + '</select></div>' +
      (canUpload ? '<div class="asca-fld"><label for="g-status">Situation</label><select id="g-status"><option value="">Toutes</option><option value="pending"' + (statusF === 'pending' ? ' selected' : '') + '>À valider</option><option value="ready"' + (statusF === 'ready' ? ' selected' : '') + '>Prêtes à publier</option><option value="published"' + (statusF === 'published' ? ' selected' : '') + '>Publiées</option></select></div>' : '') + '</div>';
    var lead = isAdmin ? 'Validez les médias téléversés et vérifiez le consentement (photographies d’élèves mineurs). Seuls les surveillants publient.' :
      (p.role === 'surveillant' ? 'Téléversez les médias de votre cycle. Après validation par l’administrateur, vous décidez de leur publication sur l’espace public.' : 'Médias validés de l’école. Aucune photographie n’est publique sans validation, consentement vérifié et publication par un surveillant.');
    return '<h2>Galerie privée</h2><p class="asca-lead">' + lead + '</p>' + upload + albumForm + filters +
      (shown.length ? '<div class="asca-gal">' + shown.map(function (m) { return tile(m, p, ctx); }).join('') + '</div>' : '<div class="asca-empty small"><i class="fas fa-images"></i><strong>Aucun média pour le moment</strong></div>') + '<div class="asca-msg" hidden></div>';
  };

  G.bind = function (root, p, ctx, refresh) {
    LynBlob.hydrate(root);   // médias privés (Vercel Blob) : adresses signées temporaires demandées avec le compte connecté
    var uid = A.state.user.uid, isAdmin = Perm.can(p.role, 'gallery', 'validate', ctx);
    function find(id) { return G._media.filter(function (m) { return m._id === id; })[0]; }
    var fa = root.querySelector('#g-album'), fs = root.querySelector('#g-status');
    if (fa) fa.addEventListener('change', function () { G._album = fa.value; refresh(); });
    if (fs) fs.addEventListener('change', function () { G._status = fs.value; refresh(); });

    // Albums proposés selon le cycle choisi (administration)
    var cyc = root.querySelector('#up-form #f-cycle');
    if (cyc) cyc.addEventListener('change', function () {
      var list = G._albums.filter(function (a) { return a.cycle === cyc.value || a.cycle === 'all'; });
      root.querySelector('#f-album').innerHTML = '<option value="">— Sans album —</option>' + list.map(function (a) { return '<option value="' + esc(a._id) + '" data-title="' + esc(a.title) + '">' + esc(a.title) + '</option>'; }).join('');
    });

    root.addEventListener('click', async function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var m = find(b.dataset.id); if (!m) return;
      var act = b.dataset.act, base = A.COL.MEDIA + '/' + m._id;
      try {
        U.busy(b, true);
        if (act === 'validate') {
          var consent = !!b.closest('.asca-actions').querySelector('[data-consent]').checked;
          await D.update(A.COL.MEDIA, m._id, { validated: true, consentVerified: consent, validatedBy: uid, validatedAt: D.ts(), updatedAt: D.ts() });
          await D.audit('media.validate', base, { validated: false }, { validated: true, consentVerified: consent }, '');
        } else if (act === 'consent') {
          await D.update(A.COL.MEDIA, m._id, { consentVerified: true, validatedBy: uid, updatedAt: D.ts() });
          await D.audit('media.consent', base, { consentVerified: false }, { consentVerified: true }, '');
        } else if (act === 'unvalidate') {
          if (!window.confirm('Retirer la validation' + (m.published ? ' (le média sera aussi dépublié)' : '') + ' ?')) return U.busy(b, false);
          await D.update(A.COL.MEDIA, m._id, { validated: false, consentVerified: false, published: false, validatedBy: uid, updatedAt: D.ts() });
          await D.audit('media.unvalidate', base, { validated: true, published: m.published }, { validated: false, published: false }, '');
        } else if (act === 'publish') {
          await D.update(A.COL.MEDIA, m._id, { published: true, publishedBy: uid, publishedAt: D.ts(), updatedAt: D.ts() });
          await D.audit('media.publish', base, { published: false }, { published: true }, '');
        } else if (act === 'unpublish') {
          var up = isAdmin ? { published: false, validatedBy: uid, updatedAt: D.ts() } : { published: false, publishedBy: uid, updatedAt: D.ts() };
          await D.update(A.COL.MEDIA, m._id, up);
          await D.audit('media.unpublish', base, { published: true }, { published: false }, '');
        } else if (act === 'caption') {
          var c = window.prompt('Légende :', m.caption || ''); if (c === null) return U.busy(b, false);
          await D.update(A.COL.MEDIA, m._id, { caption: c.trim().slice(0, 300), updatedAt: D.ts() });
        } else if (act === 'del') {
          if (!window.confirm('Supprimer définitivement ce média ?')) return U.busy(b, false);
          if (!LynBlob.legacy()) {
            // Vercel Blob : le fichier est supprimé AVANT la fiche (le serveur juge d'après la fiche encore présente : jamais un média publié par un surveillant)
            var rr = await LynBlob.remove([m.storagePath]);
            if (rr.failed.length) throw { code: 'blob/forbidden', message: 'Le fichier n’a pas pu être supprimé du stockage (média publié ou droits insuffisants). Rien n’a été supprimé.' };
            await D.del(A.COL.MEDIA, m._id);
          } else {   // ── Ancien code Firebase Storage (retour arrière) ──
            await D.del(A.COL.MEDIA, m._id);
            try { await storage.ref(m.storagePath).delete(); } catch (se) { console.warn('ASCA : fichier non supprimé (' + (se.code || se.message) + ')'); }
          }
          await D.audit('media.delete', base, { storagePath: m.storagePath, published: m.published }, null, '');
        }
        refresh();
      } catch (ex) { U.msg(root, 'err', D.explain(ex)); U.busy(b, false); }
    });

    var album = root.querySelector('#album-form');
    if (album) album.addEventListener('submit', async function (e) {
      e.preventDefault();
      var title = album.querySelector('#f-atitle').value.trim(); if (!title) return U.msg(album, 'err', 'Le titre est obligatoire.');
      var cycle = p.role === 'surveillant' ? p.cycle : album.querySelector('#f-acycle').value;
      var btn = album.querySelector('button[type=submit]'); U.busy(btn, true);
      try { await D.set('asca-albums', db.collection('asca-albums').doc().id, { title: title, cycle: cycle, createdBy: uid, createdAt: D.ts() }); refresh(); }
      catch (ex) { U.msg(album, 'err', D.explain(ex)); U.busy(btn, false); }
    });

    var form = root.querySelector('#up-form');
    if (form) form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var files = Array.prototype.slice.call(form.querySelector('#f-files').files || []);
      if (!files.length) return U.msg(form, 'err', 'Choisissez au moins un fichier.');
      var problems = files.map(I.validateMediaFile).filter(Boolean);
      if (problems.length) return U.msg(form, 'err', problems.join(' '));
      var cycle = p.role === 'surveillant' ? p.cycle : form.querySelector('#f-cycle').value;
      var sel = form.querySelector('#f-album'), opt = sel.options[sel.selectedIndex], albumId = sel.value || null, albumTitle = albumId ? opt.dataset.title : '';
      var caption = form.querySelector('#f-caption').value.trim(), log = form.querySelector('.asca-up-log'), btn = form.querySelector('button[type=submit]');
      U.busy(btn, true); log.innerHTML = ''; U.msg(form, '', '');
      var okN = 0, failed = [];
      for (var i = 0; i < files.length; i++) {
        var f = files[i], line = document.createElement('div'); logLine(line, 'fa-hourglass-half', f.name + '…'); log.appendChild(line);
        var id = db.collection(A.COL.MEDIA).doc().id, path = '', uploaded = false;
        try {
          var s = await shrink(f), size = s.blob.size;
          if (size > I.MEDIA_MAX) throw new Error('trop volumineux');
          path = 'asca-media/' + cycle + '/' + id + '/' + I.safeFileName(s.name);
          var url;
          if (!LynBlob.legacy()) {   // Vercel Blob (magasin privé) : chemin final = avec suffixe aléatoire ; adresse stable enregistrée dans la fiche
            var up = await LynBlob.upload(new File([s.blob], s.name, { type: s.type }), path);
            path = up.path; url = up.url; uploaded = true;
          } else {   // ── Ancien code Firebase Storage (retour arrière) ──
            var ref = storage.ref(path);
            await ref.put(s.blob, { contentType: s.type }); uploaded = true;
            url = await ref.getDownloadURL();
          }
          await D.set(A.COL.MEDIA, id, { title: f.name.replace(/\.[^.]+$/, '').slice(0, 100), caption: caption, albumId: albumId, albumTitle: albumTitle, cycle: cycle, type: I.mediaKind(s.type), contentType: s.type, size: size,
            storagePath: path, url: url, uploadedBy: uid, createdAt: D.ts(), validated: false, consentVerified: false, published: false });
          okN++; logLine(line, 'fa-check', f.name);
        } catch (ex) {
          if (uploaded) { if (!LynBlob.legacy()) LynBlob.remove([path]); else { try { await storage.ref(path).delete(); } catch (x) { /* fichier orphelin : nettoyable par le surveillant */ } } }
          failed.push(f.name); logLine(line, 'fa-xmark', f.name + ' — ' + D.explain(ex));
        }
      }
      if (okN) await D.audit('media.upload', A.COL.MEDIA, null, { count: okN, cycle: cycle }, '');
      if (failed.length) { U.msg(form, 'err', failed.length + ' fichier(s) non téléversé(s).'); U.busy(btn, false); if (okN) setTimeout(refresh, 1500); }
      else refresh();
    });
  };
})();
