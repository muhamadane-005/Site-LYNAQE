/* VIE SCOLAIRE — « hôtes » des modules : espace privé du coordonnateur (Administration), espace élève, supervision du Super Admin, page publique.
   Les droits réels sont dans firestore.rules / storage.rules ; ici on ne fait qu'afficher ce que le compte peut utiliser. */
(function () {
  var VS = window.VS, esc = VS.esc;

  /* ═════════════ Supervision du Super Administrateur ═════════════ */
  VS.modules.supervision = async function (el, ctx) {
    el.innerHTML = '<div class="vs-head"><div><div class="p-title">Vie scolaire — supervision</div><div class="p-sub">GOSCO et ASCO (Assemblée scolaire)</div></div></div>' + VS.loading();
    var data = {};
    try {
      for (var k in VS.ORGS) { data[k] = { members: await VS.members(k), org: await VS.orgDoc(k) }; }
    } catch (e) { el.innerHTML = VS.fail(e); return; }
    if (!ctx.alive()) return;
    el.innerHTML = '<div class="vs-head"><div><div class="p-title">Vie scolaire — supervision</div><div class="p-sub">GOSCO et ASCO (Assemblée scolaire) · l’affectation des membres revient au coordonnateur de chaque organisation</div></div></div><div class="vs-grid">' +
      Object.keys(VS.ORGS).map(function (k) {
        var act = data[k].members.filter(function (m) { return m.statut === 'actif'; }), by = {}; act.forEach(function (m) { by[m.niveau] = (by[m.niveau] || 0) + 1; });
        return '<section class="vs-card"><h3>' + VS.orgBadge(k) + ' ' + esc(VS.ORGS[k].nom) + '</h3><p class="vs-muted">' + act.length + ' membre(s) en fonction · ' + (data[k].members.length - act.length) + ' mandat(s) terminé(s)</p><ul class="vs-list">' +
          Object.keys(VS.NIVEAUX).filter(function (n) { return by[n]; }).map(function (n) { return '<li><span>' + esc(VS.NIVEAUX[n]) + '</span><strong>' + by[n] + '</strong></li>'; }).join('') + '</ul>' +
          (k === 'asco' ? '<label class="vs-lbl" for="vs-ai">Accès du coordonnateur ASCO à la boîte à idées</label><select id="vs-ai"><option value="aucun">Aucun accès</option><option value="lecture">Consultation seule</option><option value="gestion">Consultation et traitement</option></select><button class="btn-p" id="vs-ai-save" type="button"><i class="fas fa-floppy-disk"></i> Enregistrer</button>' : '') + '</section>';
      }).join('') + '</div>';
    var sel = el.querySelector('#vs-ai'); if (sel) {
      sel.value = data.asco.org.accesIdees || 'aucun';
      el.querySelector('#vs-ai-save').addEventListener('click', async function () {
        try { await VS.col('vs-organisations').doc('asco').set({ nom: VS.ORGS.asco.nom, sigle: 'ASCO', accesIdees: sel.value, updatedAt: VS.ts() }, { merge: true }); VS.toast('Accès à la boîte à idées enregistré.'); } catch (e) { VS.toast(VS.err(e), true); }
      });
    }
  };

  /* ═════════════ Hôte « Administration » (coordonnateur Vie scolaire, Super Admin) ═════════════ */
  var PANELS = { 'vs-dash': 'dashboard', 'vs-membres': 'membres', 'vs-messages': 'messagerie', 'vs-reunions': 'reunions', 'vs-programmes': 'programmes', 'vs-activites': 'activites', 'vs-infos': 'infos', 'vs-idees': 'idees', 'vs-super': 'supervision' };
  var unsubUnread = null;
  function orgs() { var me = VS.me(); return me && me.kind === 'coord' ? me.orgs : []; }
  function curOrg() { var o = orgs(); if (!VS.state.org || o.indexOf(VS.state.org) < 0) VS.state.org = o[0] || 'gosco'; return VS.state.org; }
  window.buildVsPanel = function (id) {
    if (!PANELS[id]) return null;
    if (id === 'vs-super') return '<div class="vs-host" id="vs-mod"></div>';
    var o = orgs(), sw = o.length > 1 ? '<div class="vs-orgsw" role="tablist" aria-label="Organisation">' + o.map(function (k) { return '<button type="button" role="tab" aria-selected="' + (k === curOrg()) + '" class="' + (k === curOrg() ? 'on' : '') + '" onclick="VSHost.setOrg(\'' + k + '\')"><i class="fas ' + VS.ORGS[k].ico + '"></i> ' + VS.ORGS[k].sigle + '</button>'; }).join('') + '</div>' : '';
    return sw + '<div class="vs-host" id="vs-mod"></div>';
  };
  window.afterOpenVsPanel = async function (id) {
    if (VS.state.hostEl) { VS.unmount(VS.state.hostEl); VS.state.hostEl = null; }       // le panneau quitté n'écoute plus rien
    if (!PANELS[id]) return;
    var el = document.getElementById('vs-mod'); if (!el) return;
    VS.state.hostEl = el;
    if (id === 'vs-super') return VS.mount(el, 'supervision', {});
    var org = curOrg(); await VS.orgDoc('asco');           // droit de l'ASCO sur la boîte à idées (affichage)
    if (id === 'vs-idees') {
      var c = VS.ctx(org, null);
      if (!c.ideas) { el.innerHTML = '<div class="vs-head"><div><div class="p-title">Boîte à idées</div></div></div><div class="p-alert pa-info vs-alert"><i class="fas fa-circle-info"></i> La boîte à idées est gérée par le coordonnateur du GOSCO. Pour l’ASCO, ce droit est accordé par le Super Administrateur (aucun accès accordé pour le moment).</div>'; return; }
    }
    VS.mount(el, PANELS[id], VS.ctx(org, null));
  };
  window.VSHost = window.VSHost || {};
  VSHost.setOrg = function (o) { VS.state.org = o; if (typeof openPanel === 'function' && window.currentPanelId) openPanel(window.currentPanelId, document.querySelector('.sb-link.active')); };
  VSHost.onDashboard = function () {
    if (unsubUnread) { unsubUnread(); unsubUnread = null; }
    var me = VS.me(); if (!me || me.kind !== 'coord') return;
    unsubUnread = VS.watchUnread(me.orgs, me.uid, function (n) {
      var l = document.querySelector('.sb-link[onclick*="vs-messages"]'); if (!l) return;
      var b = l.querySelector('.vs-badge-n'); if (!b) { b = document.createElement('span'); b.className = 'vs-badge-n'; b.setAttribute('aria-live', 'polite'); l.appendChild(b); }
      b.textContent = n ? n : ''; b.style.display = n ? '' : 'none'; b.setAttribute('aria-label', n + ' message(s) non lu(s)');
    });
  };

  /* ═════════════ Hôte « Espace élève » ═════════════ */
  var stu = { mb: {}, unsubs: [], unsubUnread: null, tab: {}, built: false };
  var TABS = function (c) {
    var t = [['dashboard', 'Tableau de bord', 'fa-gauge']];
    t.push(['membres', 'Membres', 'fa-users']);
    t.push(['messagerie', 'Messagerie', 'fa-envelope']);
    if (c.myProg) t.push(['monprogramme', 'Mon programme annuel', 'fa-list-check']);
    if (c.seeProgs) t.push(['programmes', 'Programmes annuels', 'fa-chart-line']);
    if (c.writePv) t.push(['reunions', 'Gestion des réunions et procès-verbaux', 'fa-file-signature']);
    else if (c.readPv) t.push(['reunions', 'Procès-verbaux', 'fa-file-signature']);
    if (c.lead) { t.push(['activites', 'Activités', 'fa-person-running']); t.push(['infos', 'Informations', 'fa-bullhorn']); }
    return t;
  };
  function ensureNav(org) {
    var menu = document.getElementById('en-menu'); if (!menu) return null;
    var id = 'en-vs-' + org, it = document.getElementById(id);
    if (!it) {
      it = document.createElement('div'); it.id = id; it.className = 'en-item vs-en'; it.setAttribute('data-vs-org', org);
      it.innerHTML = '<i class="fas ' + VS.ORGS[org].ico + '"></i> ' + VS.ORGS[org].sigle + '<span class="en-badge" id="en-badge-vs-' + org + '"></span>';
      it.onclick = function () { showPage('vs-' + org, it); };
      var sec = [].slice.call(menu.querySelectorAll('.en-item')).filter(function (n) { return /securite/.test(n.getAttribute('onclick') || ''); })[0];
      menu.insertBefore(it, sec || menu.querySelector('.en-logout'));
    }
    var content = document.getElementById('eleve-content');
    if (content && !document.getElementById('page-vs-' + org)) {
      var pg = document.createElement('div'); pg.id = 'page-vs-' + org; pg.className = 'page vs-page';
      pg.innerHTML = '<div class="sec"><div class="vs-student" id="vs-st-' + org + '"></div></div>';
      content.appendChild(pg);
    }
    return it;
  }
  function dropNav(org) {
    var it = document.getElementById('en-vs-' + org); if (it) it.remove();
    var pg = document.getElementById('page-vs-' + org);
    if (pg) { if (pg.classList.contains('active') && typeof showPage === 'function') showPage('eleve-accueil', document.querySelector('#en-menu .en-item')); VS.unmount(pg.querySelector('.vs-student')); pg.remove(); }
  }
  /** Lit les affectations de l'élève connecté et (dé)monte ses entrées de menu. Appelé à la connexion et à chaque changement de fiche. */
  VSHost.initStudent = async function () {
    var me = VS.me(); if (!me || me.kind !== 'student') return;
    stu.unsubs.forEach(function (f) { try { f(); } catch (e) { /* ignoré */ } }); stu.unsubs = [];
    var active = [];
    for (var org in VS.ORGS) {
      var mb = await VS.myMembership(org, me.uid); stu.mb[org] = mb;
      if (mb && mb.statut === 'actif') { active.push(org); ensureNav(org); } else dropNav(org);
      (function (o) {
        try {
          stu.unsubs.push(VS.col('vs-membres').doc(o + '__' + me.uid).onSnapshot(function (s) {
            var now = s.exists ? s.data() : null, was = stu.mb[o];
            if (s.metadata.hasPendingWrites) return;
            var changed = (!!now && now.statut === 'actif') !== (!!was && was.statut === 'actif') || (now && was && (now.niveau !== was.niveau || now.fonction !== was.fonction));
            if (changed) VSHost.initStudent();           // fonction attribuée, modifiée ou retirée : le menu se met à jour sans reconnexion
          }, function () { /* lecture refusée : les règles font foi */ }));
        } catch (e) { /* ignoré */ }
      })(org);
    }
    if (stu.unsubUnread) { stu.unsubUnread(); stu.unsubUnread = null; }
    if (active.length) stu.unsubUnread = VS.watchUnread(active, me.uid, function (n, per) {
      active.forEach(function (o) { var b = document.getElementById('en-badge-vs-' + o); if (b) { b.textContent = per[o] || ''; b.style.display = per[o] ? '' : 'none'; } });
    });
    // L'espace élève réclame la fiche des menus : les entrées ajoutées doivent être accessibles au clavier (voir priv-nav.js)
    var cur = document.querySelector('#mode-eleve .page.active');
    if (cur && /^page-vs-/.test(cur.id)) VSHost.onPage(cur.id.replace(/^page-/, ''));
  };
  VSHost.onPage = function (pageId) {
    var org = pageId.replace(/^vs-/, ''), host = document.getElementById('vs-st-' + org), me = VS.me(); if (!host || !me) return;
    VS.myMembership(org, me.uid).then(function (mb) {
      stu.mb[org] = mb;
      if (!mb || mb.statut !== 'actif') { dropNav(org); return; }
      var c = VS.ctx(org, mb), tabs = TABS(c), cur = stu.tab[org];
      if (!cur || !tabs.some(function (t) { return t[0] === cur; })) cur = tabs[0][0];
      stu.tab[org] = cur;
      VS.unmount(host);
      host.innerHTML = '<div class="vs-st-head"><span class="vs-st-ico" style="--c:' + VS.ORGS[org].col + '"><i class="fas ' + VS.ORGS[org].ico + '"></i></span><div><h2>' + esc(VS.ORGS[org].sigle) + ' — ' + esc(VS.ORGS[org].nom) + '</h2><p>' + esc(mb.fonction) + ' · mandat en cours depuis le ' + VS.date(mb.debut || mb.createdAt) + '</p></div></div>' +
        '<nav class="vs-tabs" role="tablist" aria-label="Modules ' + esc(VS.ORGS[org].sigle) + '">' + tabs.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (t[0] === cur) + '" class="' + (t[0] === cur ? 'on' : '') + '" data-t="' + t[0] + '"><i class="fas ' + t[2] + '"></i> ' + esc(t[1]) + '</button>'; }).join('') + '</nav><div class="vs-host" id="vs-mod-' + org + '"></div>';
      host.querySelector('.vs-tabs').addEventListener('click', function (e) { var b = e.target.closest('[data-t]'); if (!b) return; stu.tab[org] = b.getAttribute('data-t'); VSHost.onPage(pageId); });
      var mod = host.querySelector('#vs-mod-' + org);
      VS.orgDoc('asco').then(function () { VS.mount(mod, cur, c); });
    });
  };
  VSHost.leave = function (pageId) { var h = document.getElementById('vs-st-' + String(pageId).replace(/^vs-/, '')); if (h) VS.unmount(h); };
  VSHost.reset = function () {   // déconnexion : plus aucune écoute, plus aucune entrée
    stu.unsubs.forEach(function (f) { try { f(); } catch (e) { /* ignoré */ } }); stu.unsubs = [];
    if (stu.unsubUnread) { stu.unsubUnread(); stu.unsubUnread = null; }
    Object.keys(VS.ORGS).forEach(dropNav); stu.mb = {}; stu.tab = {};
  };

  /* ═════════════ Page publique « Vie scolaire » ═════════════ */
  VSHost.renderPublic = async function () {
    var el = document.getElementById('vs-public'); if (!el) return;
    el.innerHTML = VS.loading();
    var q = function (c) { return VS.bounded(function (now) { return VS.col(c).where('publication', '==', 'publie').where('publishAt', '<=', now).orderBy('publishAt', 'desc').limit(100); }).then(VS.docs); };
    var r;
    try { r = await Promise.all([q('vs-activites'), q('vs-infos'), VS.orgDoc('gosco'), VS.orgDoc('asco')]); }
    catch (e) { el.innerHTML = VS.fail(e); return; }
    var acts = r[0], infos = r[1], od = { gosco: r[2], asco: r[3] };
    var TXT = { gosco: 'Le Gouvernement scolaire (GOSCO) rassemble les élèves chargés de porter la voix de leurs camarades et de piloter les projets de la vie de l’établissement.', asco: 'L’Assemblée scolaire (ASCO) est l’espace de délibération et de proposition des élèves : elle accompagne la vie collective du lycée.' };
    var card = function (a, isAct) {
      return '<article class="vsp-card vsp-' + esc(a.orgId) + '">' + (a.image ? '<img src="' + esc(a.image) + '" alt="" loading="lazy">' : '') + '<div class="vsp-body"><div class="vsp-meta">' + VS.orgBadge(a.orgId) + (isAct ? VS.badge(VS.ACT_STATUTS[a.statut] || a.statut, a.statut === 'en_cours' ? 'green' : a.statut === 'terminee' ? 'gray' : 'blue') : (a.categorie ? VS.badge(a.categorie, 'gray') : '')) + '</div>' +
        '<h3>' + esc(a.titre) + '</h3><p>' + VS.nl(String(isAct ? a.description : a.contenu).slice(0, isAct ? 400 : 600) || '') + '</p>' +
        '<ul class="vsp-info">' + (isAct ? '<li><i class="fas fa-calendar"></i> ' + VS.date(a.dateDebut) + (a.dateFin ? ' → ' + VS.date(a.dateFin) : '') + '</li>' + (a.lieu ? '<li><i class="fas fa-location-dot"></i> ' + esc(a.lieu) + '</li>' : '') + (a.responsable ? '<li><i class="fas fa-user"></i> ' + esc(a.responsable) + '</li>' : '') : '<li><i class="fas fa-calendar"></i> ' + VS.date(a.publishAt) + '</li>') + '</ul></div></article>';
    };
    var grp = function (t, ico, list) { return list.length ? '<h3 class="vsp-h"><i class="fas ' + ico + '"></i> ' + t + '</h3><div class="vsp-grid">' + list.map(function (a) { return card(a, true); }).join('') + '</div>' : ''; };
    var f = VS.state.pubFilter || '';
    var show = function (x) { return !f || x.orgId === f; };
    var A = acts.filter(show), I = infos.filter(show);
    el.innerHTML = '<div class="vsp-intro"><p>La <strong>vie scolaire</strong> du LYNAQE s’organise autour de deux instances d’élèves, chacune avec son équipe, ses projets et ses informations. Retrouvez ici, en direct, ce qu’elles publient.</p></div>' +
      '<div class="vsp-orgs">' + ['gosco', 'asco'].map(function (k) { return '<section class="vsp-org vsp-' + k + '"><span class="vsp-ico"><i class="fas ' + VS.ORGS[k].ico + '"></i></span><h3>' + VS.ORGS[k].sigle + ' — ' + VS.ORGS[k].nom + '</h3><p>' + esc(od[k].presentation || TXT[k]) + '</p></section>'; }).join('') + '</div>' +
      '<div class="vsp-filter" role="group" aria-label="Filtrer par organisation">' + [['', 'Tout'], ['gosco', 'GOSCO'], ['asco', 'ASCO']].map(function (o) { return '<button type="button" class="' + (f === o[0] ? 'on' : '') + '" data-f="' + o[0] + '">' + o[1] + '</button>'; }).join('') + '</div>' +
      (A.length ? grp('Activités en cours', 'fa-person-running', A.filter(function (a) { return a.statut === 'en_cours'; })) + grp('Prochaines activités', 'fa-calendar-plus', A.filter(function (a) { return a.statut === 'a_venir'; })) + grp('Activités terminées', 'fa-flag-checkered', A.filter(function (a) { return a.statut === 'terminee'; })) : '<div class="vs-state"><i class="fas fa-calendar"></i> Aucune activité publiée pour le moment.</div>') +
      '<h3 class="vsp-h"><i class="fas fa-bullhorn"></i> Actualités et informations</h3>' + (I.length ? '<div class="vsp-grid">' + I.map(function (a) { return card(a, false); }).join('') + '</div>' : '<div class="vs-state"><i class="fas fa-newspaper"></i> Aucune information publiée pour le moment.</div>');
    el.querySelectorAll('.vsp-filter [data-f]').forEach(function (b) { b.addEventListener('click', function () { VS.state.pubFilter = b.getAttribute('data-f'); VSHost.renderPublic(); }); });
  };
})();
