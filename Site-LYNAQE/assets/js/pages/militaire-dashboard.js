/* ═══════════════════════════════════════════════════════════════════════
   PAGE MILITAIRE — Dashboard à six panneaux (partie publique)
   1 Organigramme · 2 Commandement · 3 Chants · 4 Traditions et valeurs · 5 Cérémonies et événements · 6 Galerie
   Données : 100 % Firestore.
     - militaire-corps (existant)   → organigramme + commandement
     - militaire-chants / -valeurs / -evenements / -photos (nouveaux) → seuls les contenus `publie == true` sont demandés
   Aucune donnée n'est codée en dur ici : sans contenu publié, chaque panneau affiche un état vide honnête.
   Les médias sont référencés par lien (chemin du site « assets/… » ou URL https) : Firebase Storage n'est pas activé.
═══════════════════════════════════════════════════════════════════════ */

var MIL_COLS = {
  chants: 'militaire-chants', valeurs: 'militaire-valeurs', evenements: 'militaire-evenements', photos: 'militaire-photos'
};
DB.milContent = { chants: [], valeurs: [], evenements: [], photos: [], status: { chants: 'idle', valeurs: 'idle', evenements: 'idle', photos: 'idle' } };

var MIL_PANELS = [
  { k: 'organigramme', ico: 'fa-sitemap',        t: 'Organigramme militaire',     d: "La chaîne de commandement du corps militaire, du Colonel aux chefs de classe." },
  { k: 'commandement', ico: 'fa-user-shield',    t: 'Présentation du commandement', d: "Les responsables du commandement : grade, fonction et présentation." },
  { k: 'chants',       ico: 'fa-music',          t: 'Chants militaires',          d: "Paroles et enregistrements des chants du lycée." },
  { k: 'valeurs',      ico: 'fa-scale-balanced', t: 'Traditions et valeurs',      d: "Les valeurs, traditions et principes qui fondent la vie militaire du lycée." },
  { k: 'evenements',   ico: 'fa-flag',           t: 'Cérémonies et événements',   d: "Les rendez-vous à venir et la mémoire des cérémonies passées." },
  { k: 'galerie',      ico: 'fa-images',         t: 'Galerie militaire',          d: "Photos des activités, cérémonies et défilés." }
];

var MIL_TIER_LBL = {
  'autorite-supreme': 'Autorité suprême', 'responsable-forces': 'Responsable des forces', 'intendance': 'Intendance',
  'supervision': 'Supervision', 'brigade-1er-cycle': 'Brigade — 1er cycle', 'brigade-2nd-cycle': 'Brigade — 2nd cycle',
  'chef-retraite': 'Chef de classe (militaire en retraite)', 'chef-gendarme': 'Chef de classe (gendarme en activité)'
};
var MIL_CMD_TIERS = ['autorite-supreme', 'responsable-forces', 'intendance', 'supervision', 'brigade-1er-cycle', 'brigade-2nd-cycle'];
var MIL_MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
var MIL_UI = { active: 'organigramme', chantQ: '', chantCat: '', chantOpen: null, galAlbum: '', orgQ: '' };

/* ── Utilitaires ── */
function milSafeUrl(u) {
  u = String(u == null ? '' : u).trim();
  return (/^https:\/\/[^\s<>"]+$/.test(u) || /^assets\/[^<>"]+$/.test(u)) ? u : '';
}
function milInitials(name) {
  var w = String(name || '').split(/\s+/).filter(function(x) { return x && !/^(col|cdt|cne|cpt|lt|adc|sgt|gen|cl)\.?$/i.test(x) && /[A-Za-zÀ-ÿ]/.test(x.charAt(0)); });
  if (!w.length) return '?';
  return (w[0].charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
}
function milAvatar(p, cls) {
  var src = milSafeUrl(p.photo);
  return '<span class="md-av' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' +
    (src ? '<img src="' + escHtml(src) + '" alt="" loading="lazy" decoding="async" onerror="this.parentNode.textContent=\'' + escHtml(milInitials(p.nom)) + '\'">' : escHtml(milInitials(p.nom))) + '</span>';
}
function milById(id) { for (var i = 0; i < DB.militaireCorps.length; i++) if (DB.militaireCorps[i]._id === id) return DB.militaireCorps[i]; return null; }
function milPad(n) { return (n < 10 ? '0' : '') + n; }
function milTodayIso() { var d = new Date(); return d.getFullYear() + '-' + milPad(d.getMonth() + 1) + '-' + milPad(d.getDate()); }
function milByOrdre(a, b) { return (a.ordre == null ? 1e9 : a.ordre) - (b.ordre == null ? 1e9 : b.ordre); }
function milState(icon, title, small, btn) {
  return '<div class="md-state" role="status"><i class="fas ' + icon + '"></i><strong>' + escHtml(title) + '</strong>' + (small ? '<small>' + escHtml(small) + '</small>' : '') + (btn || '') + '</div>';
}
function milLoadingHtml() { return '<div class="md-skel" role="status" aria-label="Chargement"><div></div><div></div><div></div></div>'; }
function milErrorHtml() {
  return milState('fa-triangle-exclamation', 'Contenu momentanément indisponible', "Le chargement a échoué. Vérifiez votre connexion puis réessayez.",
    '<button type="button" class="md-btn" onclick="milLoadContent(true)"><i class="fas fa-rotate-right"></i> Réessayer</button>');
}
function milParas(txt) {
  return String(txt || '').split(/\n{2,}/).map(function(p) { return p.trim(); }).filter(Boolean)
    .map(function(p) { return '<p>' + escHtml(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
}

/* ── Modale accessible (profil, affiche) ── */
var MIL_MODAL = { el: null, opener: null, onKey: null };
function milCloseModal() {
  if (!MIL_MODAL.el) return;
  document.removeEventListener('keydown', MIL_MODAL.onKey, true);
  MIL_MODAL.el.remove();
  document.body.style.overflow = '';
  var o = MIL_MODAL.opener; MIL_MODAL = { el: null, opener: null, onKey: null, nav: null };
  if (o && document.contains(o)) o.focus();
}
function milOpenModal(inner, opts) {
  opts = opts || {};
  milCloseModal();
  var el = document.createElement('div');
  el.className = 'md-modal' + (opts.cls ? ' ' + opts.cls : '');
  el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-label', opts.label || 'Détail');
  el.innerHTML = inner;
  el.addEventListener('mousedown', function(e) { if (e.target === el) milCloseModal(); });
  el.addEventListener('click', function(e) { if (e.target.closest && e.target.closest('[data-md-close]')) milCloseModal(); });
  var opener = document.activeElement;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  var onKey = function(e) {
    if (e.key === 'Escape') { e.preventDefault(); milCloseModal(); return; }
    if (opts.onKey && opts.onKey(e)) return;
    if (e.key === 'Tab') {                       // piège à focus
      var f = el.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])');
      if (!f.length) return;
      var first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  };
  document.addEventListener('keydown', onKey, true);
  MIL_MODAL = { el: el, opener: opener, onKey: onKey };
  var x = el.querySelector('[data-md-close]'); if (x) x.focus();
  return el;
}

/* ── Construction du dashboard (une seule fois) ── */
function milBuildDash() {
  var root = document.getElementById('mil-dash');
  if (!root || root.getAttribute('data-built')) return;
  root.setAttribute('data-built', '1');

  var tiles = MIL_PANELS.map(function(p) {
    return '<button type="button" class="md-tile reveal" role="tab" id="mil-t-' + p.k + '" data-k="' + p.k + '" aria-controls="mil-p-' + p.k + '" aria-selected="' + (p.k === MIL_UI.active) + '" tabindex="' + (p.k === MIL_UI.active ? '0' : '-1') + '">' +
      '<span class="md-tile-ic"><i class="fas ' + p.ico + '"></i></span>' +
      '<span class="md-tile-t">' + p.t + '</span>' +
      '<span class="md-tile-d">' + p.d + '</span>' +
      '<span class="md-tile-f"><span class="md-tile-n" id="mil-n-' + p.k + '">&nbsp;</span><i class="fas fa-arrow-right md-tile-go" aria-hidden="true"></i></span>' +
      '</button>';
  }).join('');

  var head = function(k, extra) {
    var p = MIL_PANELS.filter(function(x) { return x.k === k; })[0];
    return '<div class="md-panel-head"><div><h3>' + p.t + '</h3><p>' + (extra || p.d) + '</p></div></div>';
  };

  root.innerHTML =
    '<p class="md-intro">Six rubriques présentent la composante militaire du lycée. Choisissez une rubrique pour consulter son contenu.</p>' +
    '<div class="md-tiles" role="tablist" aria-label="Rubriques de la page Militaire">' + tiles + '</div>' +

    '<section class="md-panel" role="tabpanel" id="mil-p-organigramme" aria-labelledby="mil-t-organigramme">' +
      head('organigramme', "L'ensemble des membres du corps militaire assure l'encadrement, la discipline et la sécurité au sein du lycée. Honneur, rigueur et dévouement sont leurs valeurs fondatrices.") +
      '<div class="org-bar"><div class="md-search"><i class="fas fa-search" aria-hidden="true"></i>' +
      '<input type="search" id="org-q" placeholder="Rechercher un nom, un grade, une fonction…" aria-label="Rechercher dans l\'organigramme" autocomplete="off"></div>' +
      '<span class="org-hint" id="org-hint" aria-live="polite">Sélectionnez une carte pour consulter le profil.</span></div>' +
      '<div class="org" id="corps-militaire-container"></div>' +
    '</section>' +

    '<section class="md-panel" role="tabpanel" id="mil-p-commandement" aria-labelledby="mil-t-commandement" hidden>' + head('commandement') + '<div id="mil-commandement"></div></section>' +
    '<section class="md-panel" role="tabpanel" id="mil-p-chants" aria-labelledby="mil-t-chants" hidden>' + head('chants') + '<div id="mil-chants"></div></section>' +
    '<section class="md-panel" role="tabpanel" id="mil-p-valeurs" aria-labelledby="mil-t-valeurs" hidden>' + head('valeurs') + '<div id="mil-valeurs"></div></section>' +
    '<section class="md-panel" role="tabpanel" id="mil-p-evenements" aria-labelledby="mil-t-evenements" hidden>' + head('evenements') + '<div id="mil-evenements"></div><div id="mil-agenda-wrap" class="md-legacy"></div></section>' +
    '<section class="md-panel" role="tabpanel" id="mil-p-galerie" aria-labelledby="mil-t-galerie" hidden>' + head('galerie') + '<div id="mil-galerie"></div></section>';

  /* Onglets : clic + flèches */
  var tabs = root.querySelectorAll('.md-tile');
  Array.prototype.forEach.call(tabs, function(t, i) {
    t.addEventListener('click', function() { milSelectPanel(t.getAttribute('data-k'), true); });
    t.addEventListener('keydown', function(e) {
      var n = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0; else if (e.key === 'End') n = tabs.length - 1;
      if (n !== null) { e.preventDefault(); tabs[n].focus(); milSelectPanel(tabs[n].getAttribute('data-k'), false); }
    });
  });

  /* Organigramme : clic sur une carte + recherche */
  var org = document.getElementById('corps-militaire-container');
  org.addEventListener('click', function(e) {
    var b = e.target.closest('[data-mid]'); if (b) milOpenProfile(b.getAttribute('data-mid'));
  });
  document.getElementById('org-q').addEventListener('input', function(e) { MIL_UI.orgQ = e.target.value; milOrgFilter(); });
  document.getElementById('mil-commandement').addEventListener('click', function(e) {
    var b = e.target.closest('[data-mid]'); if (b) milOpenProfile(b.getAttribute('data-mid'));
  });
  var cc = document.getElementById('mil-chants');
  cc.addEventListener('click', function(e) {
    var o = e.target.closest('[data-chant]'); if (o) { MIL_UI.chantOpen = o.getAttribute('data-chant'); milRenderChants(); milScrollPanel(); return; }
    if (e.target.closest('[data-chant-back]')) { MIL_UI.chantOpen = null; milRenderChants(); milScrollPanel(); return; }
    var c = e.target.closest('[data-cat]'); if (c) { MIL_UI.chantCat = c.getAttribute('data-cat'); milRenderChants(); }
  });
  cc.addEventListener('input', function(e) {
    if (e.target.id !== 'chant-q') return;
    MIL_UI.chantQ = e.target.value; var pos = e.target.selectionStart; milRenderChants();
    var q = document.getElementById('chant-q'); if (q) { q.focus(); try { q.setSelectionRange(pos, pos); } catch (x) {} }
  });
  document.getElementById('mil-evenements').addEventListener('click', function(e) {
    var p = e.target.closest('[data-poster]'); if (p) milOpenPoster(p.getAttribute('data-poster'));
  });
  document.getElementById('mil-galerie').addEventListener('click', function(e) {
    var a = e.target.closest('[data-album]'); if (a) { MIL_UI.galAlbum = a.getAttribute('data-album'); milRenderGalerie(); return; }
    var ph = e.target.closest('[data-ph]'); if (ph) milOpenLightbox(parseInt(ph.getAttribute('data-ph'), 10));
  });

  milRenderAll();
}

function milScrollPanel() {
  var p = document.getElementById('mil-p-' + MIL_UI.active);
  if (p && p.getBoundingClientRect().top < 0) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function milSelectPanel(k, scroll) {
  MIL_UI.active = k;
  MIL_PANELS.forEach(function(p) {
    var t = document.getElementById('mil-t-' + p.k), pn = document.getElementById('mil-p-' + p.k), on = p.k === k;
    if (t) { t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; }
    if (pn) pn.hidden = !on;
  });
  if (k === 'chants' && MIL_UI.chantOpen) { MIL_UI.chantOpen = null; milRenderChants(); }
  if (scroll) {
    var pn2 = document.getElementById('mil-p-' + k);
    if (pn2) setTimeout(function() { pn2.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
  }
}

/* ── Chargement des contenus publiés (appelé à l'ouverture de la page Militaire) ── */
function milOnShow() {
  milBuildDash();
  var st = DB.milContent.status;
  var need = Object.keys(st).some(function(k) { return st[k] === 'idle'; });
  if (need) milLoadContent(false);
}

function milLoadContent(force) {
  var keys = Object.keys(MIL_COLS), st = DB.milContent.status;
  keys.forEach(function(k) { if (force || st[k] === 'idle' || st[k] === 'error') st[k] = 'loading'; });
  milRenderAll();
  return Promise.all(keys.map(function(k) {
    if (st[k] !== 'loading') return null;
    /* Le filtre publie == true est exigé par les règles Firestore : un brouillon n'est jamais renvoyé au public. */
    return db.collection(MIL_COLS[k]).where('publie', '==', true).get().then(function(snap) {
      DB.milContent[k] = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); });
      st[k] = 'ok';
    }).catch(function(e) {
      console.error('Page Militaire — chargement de ' + MIL_COLS[k] + ' :', e);
      st[k] = 'error';
    });
  })).then(function() { milRenderAll(); });
}

function milRenderAll() {
  milRenderCorps();
  milRenderChants(); milRenderValeurs(); milRenderEvenements(); milRenderGalerie();
  milUpdateCounts();
}

function milUpdateCounts() {
  var set = function(k, t) { var e = document.getElementById('mil-n-' + k); if (e) e.textContent = t || ' '; };
  var c = DB.milContent, st = c.status, corps = DB.militaireCorps;
  var pl = function(n, s, p) { return n + ' ' + (n > 1 ? p : s); };
  set('organigramme', corps.length ? pl(corps.length, 'membre', 'membres') : '');
  set('commandement', corps.length ? pl(corps.filter(function(p) { return MIL_CMD_TIERS.indexOf(p.tier) !== -1; }).length, 'responsable', 'responsables') : '');
  var one = function(k, s, p) { set(k, st[k] === 'ok' ? (c[k].length ? pl(c[k].length, s, p) : 'Aucun publié') : st[k] === 'error' ? 'Indisponible' : st[k] === 'loading' ? 'Chargement…' : ''); };
  one('chants', 'chant', 'chants'); one('valeurs', 'article', 'articles'); one('galerie', 'photo', 'photos');
  if (st.evenements === 'ok') {
    var today = milTodayIso(), up = c.evenements.filter(function(e) { return e.dateIso >= today; }).length;
    set('evenements', up ? pl(up, 'à venir', 'à venir') : (c.evenements.length ? 'Aucun à venir' : 'Aucun publié'));
  } else set('evenements', st.evenements === 'error' ? 'Indisponible' : st.evenements === 'loading' ? 'Chargement…' : '');
}

/* ═════════ 1. ORGANIGRAMME ═════════ */
function milNode(p, top) {
  var vac = !!p.vacant;
  return '<button type="button" class="org-node' + (top ? ' top' : '') + (vac ? ' vacant' : '') + '" data-mid="' + escHtml(p._id) + '" data-q="' + escHtml([p.nom, p.grade, p.role].join(' ').toLowerCase()) + '" aria-label="Profil : ' + escHtml(p.nom || '') + (p.grade ? ', ' + escHtml(p.grade) : '') + '">' +
    (p.badgeLabel ? '<span class="rank-badge ' + escHtml(p.badgeClass || 'badge-navy') + '">' + escHtml(p.badgeLabel) + '</span>' : '') +
    milAvatar(p) +
    '<span class="org-n-name" style="display:block">' + escHtml(p.nom || '—') + '</span>' +
    (p.grade ? '<span class="org-n-rank">' + escHtml(p.grade) + '</span>' : '') +
    (p.role ? '<span class="org-n-role" style="display:block">' + escHtml(p.role) + '</span>' : '') +
    (vac ? '<span class="org-vacant-lbl" style="display:block">Information non communiquée</span>' : '') +
    '<span class="org-n-more"><i class="fas fa-id-card" aria-hidden="true"></i> Voir le profil</span>' +
  '</button>';
}
function milRow(list, top) {
  if (!list.length) return '';
  if (list.length === 1) return '<div class="org-row">' + milNode(list[0], top) + '</div>';
  return '<div class="org-row multi">' + list.map(function(p) { return '<div class="org-cell">' + milNode(p, false) + '</div>'; }).join('') + '</div>';
}
function milChefs(list, label, ico, tag) {
  if (!list.length) return '';
  return '<details class="org-sub-d"><summary><i class="fas ' + ico + '" aria-hidden="true"></i> ' + label +
    '<span class="cnt">' + list.length + '</span><i class="fas fa-chevron-right chev" aria-hidden="true"></i></summary><div class="org-chefs">' +
    list.map(function(p) {
      return '<button type="button" class="org-chef" data-mid="' + escHtml(p._id) + '" data-q="' + escHtml([p.nom, p.grade, p.role].join(' ').toLowerCase()) + '">' + milAvatar(p) +
        '<span><b>' + escHtml(p.nom || '—') + '</b><span class="org-chef-sub">' + tag + '</span></span></button>';
    }).join('') + '</div></details>';
}

function milRenderCorps() {
  var cont = document.getElementById('corps-militaire-container');
  if (!cont) { milBuildDash(); cont = document.getElementById('corps-militaire-container'); if (!cont) return; }
  var all = DB.militaireCorps.slice().sort(milByOrdre);
  var tier = function(t) { return all.filter(function(p) { return p.tier === t; }); };

  if (!all.length) {
    cont.innerHTML = milState('fa-shield-halved', 'Organigramme non encore publié', 'Les membres du corps militaire apparaîtront ici dès leur publication.');
  } else {
    var known = Object.keys(MIL_TIER_LBL);
    var others = all.filter(function(p) { return known.indexOf(p.tier) === -1; });
    var link = '<div class="org-link" aria-hidden="true"></div>';
    var lbl = function(t) { return '<div class="org-level-label">' + t + '</div>'; };
    var levels = [];
    var l1 = tier('autorite-supreme'), l2 = tier('responsable-forces'),
        l3 = tier('intendance').concat(tier('supervision')), l4 = tier('brigade-1er-cycle').concat(tier('brigade-2nd-cycle'));
    if (l1.length) levels.push(lbl('Autorité suprême') + milRow(l1, true));
    if (l2.length) levels.push(lbl('Responsable des forces') + milRow(l2, false));
    if (l3.length) levels.push(lbl('Intendance &amp; supervision') + milRow(l3, false));
    if (l4.length) levels.push(lbl('Commandement des brigades') + milRow(l4, false));
    if (others.length) levels.push(lbl('Autres membres') + milRow(others, false));
    var html = '<div class="org-tree">' + levels.join(link) + '</div>';

    var ret = tier('chef-retraite'), gen = tier('chef-gendarme');
    if (ret.length || gen.length) {
      html += '<div class="org-tree" style="padding-top:0"><div class="org-link" aria-hidden="true"></div>' +
        '<div class="org-level-label">Chefs de classe — surveillants &amp; encadrants</div>' +
        '<div class="org-sub"><p class="org-hint" style="margin-bottom:12px;max-width:62ch;line-height:1.7">Les chefs de classe assurent la présence, la discipline et l\'encadrement quotidien des élèves dans les classes et lors des déplacements.</p>' +
        milChefs(ret, 'Militaires en retraite', 'fa-ribbon', 'Retraite') + milChefs(gen, 'Gendarmes en activité', 'fa-shield-halved', 'Gendarmerie') + '</div></div>';
    }
    cont.innerHTML = html;
  }
  milOrgFilter();
  milRenderCommandement();
  milUpdateCounts();
  if (typeof initReveal === 'function') setTimeout(initReveal, 50);
}

function milOrgFilter() {
  var q = (MIL_UI.orgQ || '').trim().toLowerCase(), hint = document.getElementById('org-hint');
  var nodes = document.querySelectorAll('#corps-militaire-container [data-q]'), hits = 0;
  Array.prototype.forEach.call(nodes, function(n) {
    var m = !q || n.getAttribute('data-q').indexOf(q) !== -1;
    n.classList.toggle('dim', !!q && !m); n.classList.toggle('hit', !!q && m);
    if (q && m) { hits++; var d = n.closest('details'); if (d) d.open = true; }
  });
  if (hint) hint.textContent = q ? (hits ? hits + ' résultat' + (hits > 1 ? 's' : '') + ' — les autres cartes sont atténuées.' : 'Aucun membre ne correspond à « ' + MIL_UI.orgQ.trim() + ' ».') : 'Sélectionnez une carte pour consulter le profil.';
}

function milOpenProfile(id) {
  var p = milById(id); if (!p) return;
  var meta = [];
  if (MIL_TIER_LBL[p.tier]) meta.push('<span class="md-tag gold">' + escHtml(MIL_TIER_LBL[p.tier]) + '</span>');
  var bio = p.description ? '<div class="b">' + escHtml(p.description) + '</div>' : '<div class="b" style="color:var(--gray-500);font-style:italic">Aucune présentation n\'a encore été renseignée pour ce responsable.</div>';
  milOpenModal(
    '<div class="md-dlg md-prof"><button type="button" class="md-x" data-md-close aria-label="Fermer"><i class="fas fa-xmark"></i></button>' +
    milAvatar(p) + (p.grade ? '<div class="g">' + escHtml(p.grade) + '</div>' : '') +
    '<h4>' + escHtml(p.nom || '—') + '</h4>' +
    (p.role ? '<div class="r">' + escHtml(p.role) + '</div>' : '') +
    (p.vacant ? '<div class="r" style="font-style:italic;color:var(--gray-500)">Information non communiquée</div>' : '') +
    (meta.length ? '<div style="margin-top:12px">' + meta.join(' ') + '</div>' : '') + bio + '</div>',
    { label: 'Profil de ' + (p.nom || 'ce responsable') });
}

/* ═════════ 2. COMMANDEMENT ═════════ */
function milRenderCommandement() {
  var el = document.getElementById('mil-commandement'); if (!el) return;
  var list = DB.militaireCorps.filter(function(p) { return MIL_CMD_TIERS.indexOf(p.tier) !== -1; })
    .sort(function(a, b) { return (MIL_CMD_TIERS.indexOf(a.tier) - MIL_CMD_TIERS.indexOf(b.tier)) || milByOrdre(a, b); });
  if (!list.length) { el.innerHTML = milState('fa-user-shield', 'Aucun responsable publié', 'Les profils du commandement apparaîtront ici dès leur publication.'); return; }
  el.innerHTML = '<div class="md-cmd-grid">' + list.map(function(p) {
    var src = milSafeUrl(p.photo);
    return '<button type="button" class="md-cmd' + (p.vacant ? ' vacant' : '') + '" data-mid="' + escHtml(p._id) + '">' +
      '<span class="md-cmd-photo' + (src ? '' : ' nophoto') + '">' + (src ? '<img src="' + escHtml(src) + '" alt="Photo de ' + escHtml(p.nom || '') + '" loading="lazy" decoding="async">' : milAvatar(p)) + '</span>' +
      '<span class="md-cmd-body">' +
        (p.grade ? '<span class="md-cmd-grade">' + escHtml(p.grade) + '</span>' : '') +
        '<span class="md-cmd-name">' + escHtml(p.nom || '—') + '</span>' +
        (p.role ? '<span class="md-cmd-role">' + escHtml(p.role) + '</span>' : '') +
        (p.vacant ? '<span class="md-cmd-role" style="font-style:italic">Information non communiquée</span>' : '') +
        (p.description ? '<span class="md-cmd-bio">' + escHtml(p.description) + '</span>' : '') +
      '</span></button>';
  }).join('') + '</div>';
}

/* ═════════ 3. CHANTS ═════════ */
function milPanelStatus(k, el, emptyHtml) {
  var s = DB.milContent.status[k];
  if (s === 'loading' || s === 'idle') { el.innerHTML = milLoadingHtml(); return false; }
  if (s === 'error') { el.innerHTML = milErrorHtml(); return false; }
  if (!DB.milContent[k].length) { el.innerHTML = emptyHtml; return false; }
  return true;
}

function milRenderChants() {
  var el = document.getElementById('mil-chants'); if (!el) return;
  if (!milPanelStatus('chants', el, milState('fa-music', 'Aucun chant publié', 'Les chants militaires du lycée seront disponibles ici dès leur publication.'))) return;
  var all = DB.milContent.chants.slice().sort(function(a, b) { return milByOrdre(a, b) || String(a.titre).localeCompare(String(b.titre), 'fr'); });

  if (MIL_UI.chantOpen) {
    var c = all.filter(function(x) { return x._id === MIL_UI.chantOpen; })[0];
    if (c) { el.innerHTML = milChantFiche(c, false); milBindAudio(el); return; }
    MIL_UI.chantOpen = null;
  }
  var cats = []; all.forEach(function(c) { if (c.categorie && cats.indexOf(c.categorie) === -1) cats.push(c.categorie); });
  var q = MIL_UI.chantQ.trim().toLowerCase();
  var list = all.filter(function(c) {
    if (MIL_UI.chantCat && c.categorie !== MIL_UI.chantCat) return false;
    return !q || [c.titre, c.categorie, c.description, c.paroles].join(' ').toLowerCase().indexOf(q) !== -1;
  });
  el.innerHTML =
    '<div class="md-tools"><div class="md-search"><i class="fas fa-search" aria-hidden="true"></i><input type="search" id="chant-q" value="' + escHtml(MIL_UI.chantQ) + '" placeholder="Rechercher un titre ou une parole…" aria-label="Rechercher un chant" autocomplete="off"></div>' +
    (cats.length ? '<div class="md-chips" role="group" aria-label="Catégories"><button type="button" class="md-chip" data-cat="" aria-pressed="' + !MIL_UI.chantCat + '">Tous</button>' +
      cats.map(function(k) { return '<button type="button" class="md-chip" data-cat="' + escHtml(k) + '" aria-pressed="' + (MIL_UI.chantCat === k) + '">' + escHtml(k) + '</button>'; }).join('') + '</div>' : '') +
    '</div>' +
    (list.length ? '<div class="md-chants">' + list.map(function(c) {
      return '<button type="button" class="md-chant" data-chant="' + escHtml(c._id) + '"><span class="md-chant-t">' + escHtml(c.titre) + '</span>' +
        (c.description ? '<span class="md-chant-d">' + escHtml(c.description) + '</span>' : '') +
        '<span class="md-chant-f">' + (c.categorie ? '<span class="md-tag">' + escHtml(c.categorie) + '</span>' : '') +
        (milSafeUrl(c.audioUrl) ? '<span class="md-tag audio"><i class="fas fa-headphones" aria-hidden="true"></i> Audio</span>' : '') +
        '<span style="margin-left:auto">Lire les paroles <i class="fas fa-arrow-right" aria-hidden="true"></i></span></span></button>';
    }).join('') + '</div>' : milState('fa-magnifying-glass', 'Aucun chant ne correspond', 'Modifiez votre recherche ou choisissez une autre catégorie.'));
}

function milChantFiche(c, preview) {
  var audio = milSafeUrl(c.audioUrl), docu = milSafeUrl(c.docUrl);
  return '<article class="md-fiche">' +
    (preview ? '' : '<button type="button" class="md-btn md-fiche-back" data-chant-back><i class="fas fa-arrow-left" aria-hidden="true"></i> Tous les chants</button>') +
    (c.categorie ? '<span class="md-tag" style="margin-bottom:10px">' + escHtml(c.categorie) + '</span>' : '') +
    '<h4>' + escHtml(c.titre || 'Sans titre') + '</h4>' +
    (c.description ? '<p class="md-fiche-desc">' + escHtml(c.description) + '</p>' : '') +
    (audio ? '<div class="md-audio"><div class="md-audio-lbl"><i class="fas fa-headphones" aria-hidden="true"></i> Écouter</div>' +
      '<audio controls preload="none" src="' + escHtml(audio) + '">Votre navigateur ne sait pas lire cet enregistrement.</audio>' +
      '<div class="md-audio-err" role="alert" style="display:none;margin-top:8px;font-size:var(--text-xs);color:#fca5a5"><i class="fas fa-triangle-exclamation"></i> Cet enregistrement est momentanément indisponible.</div></div>' : '') +
    (c.paroles ? '<div class="md-lyrics" tabindex="0" aria-label="Paroles">' + escHtml(c.paroles) + '</div>' : '<div class="md-state"><strong>Paroles non renseignées</strong></div>') +
    ((audio || docu) ? '<div class="md-dl">' +
      (audio ? '<a class="md-btn" href="' + escHtml(audio) + '" download target="_blank" rel="noopener"><i class="fas fa-download" aria-hidden="true"></i> Télécharger l\'audio</a>' : '') +
      (docu ? '<a class="md-btn" href="' + escHtml(docu) + '" download target="_blank" rel="noopener"><i class="fas fa-file-arrow-down" aria-hidden="true"></i> Télécharger le document</a>' : '') + '</div>' : '') +
    '</article>';
}
function milBindAudio(scope) {
  var a = scope.querySelector('audio'); if (!a) return;
  a.addEventListener('error', function() { var e = scope.querySelector('.md-audio-err'); if (e) e.style.display = 'block'; });
}

/* ═════════ 4. TRADITIONS ET VALEURS ═════════ */
function milValeurHtml(v) {
  var img = milSafeUrl(v.image);
  return '<article class="md-val' + (img ? ' has-img' : '') + '"><div class="md-val-body"><h5>' + escHtml(v.titre) + '</h5>' + milParas(v.contenu) +
    (v.citation ? '<blockquote class="md-quote">« ' + escHtml(v.citation) + ' »' + (v.citationAuteur ? '<cite>— ' + escHtml(v.citationAuteur) + '</cite>' : '') + '</blockquote>' : '') + '</div>' +
    (img ? '<div class="md-val-img"><img src="' + escHtml(img) + '" alt="' + escHtml(v.titre) + '" loading="lazy" decoding="async"></div>' : '') + '</article>';
}
function milRenderValeurs() {
  var el = document.getElementById('mil-valeurs'); if (!el) return;
  if (!milPanelStatus('valeurs', el, milState('fa-scale-balanced', 'Aucun contenu publié', 'Les valeurs, traditions et principes du lycée seront présentés ici dès leur publication.'))) return;
  var groups = [['valeur', 'Nos valeurs'], ['tradition', 'Nos traditions'], ['principe', 'Nos principes']];
  el.innerHTML = groups.map(function(g) {
    var items = DB.milContent.valeurs.filter(function(v) { return v.rubrique === g[0]; }).sort(milByOrdre);
    return items.length ? '<div class="md-val-group"><h4>' + g[1] + '</h4>' + items.map(milValeurHtml).join('') + '</div>' : '';
  }).join('');
}

/* ═════════ 5. CÉRÉMONIES ET ÉVÉNEMENTS ═════════ */
function milEventHtml(e, past) {
  var p = String(e.dateIso || '').split('-'), day = parseInt(p[2], 10), mon = MIL_MOIS[parseInt(p[1], 10) - 1] || '', poster = milSafeUrl(e.affiche);
  return '<article class="md-ev' + (past ? ' past' : '') + (poster ? ' has-poster' : '') + '">' +
    '<div class="md-ev-date" aria-hidden="true"><b>' + (isNaN(day) ? '—' : day) + '</b><span>' + escHtml(mon) + '</span><small>' + escHtml(p[0] || '') + '</small></div>' +
    '<div><h5>' + escHtml(e.titre) + '</h5><div class="md-ev-meta">' +
      '<span class="md-tag ' + (past ? 'kaki' : 'gold') + '">' + (past ? 'Terminé' : (e.dateIso === milTodayIso() ? "Aujourd'hui" : 'À venir')) + '</span>' +
      '<span><i class="fas fa-calendar-day" aria-hidden="true"></i>' + (isNaN(day) ? '' : day + ' ' + escHtml(mon) + ' ' + escHtml(p[0])) + '</span>' +
      (e.heure ? '<span><i class="fas fa-clock" aria-hidden="true"></i>' + escHtml(e.heure) + '</span>' : '') +
      (e.lieu ? '<span><i class="fas fa-location-dot" aria-hidden="true"></i>' + escHtml(e.lieu) + '</span>' : '') + '</div>' +
      (e.description ? '<p>' + escHtml(e.description) + '</p>' : '') + '</div>' +
    (poster ? '<button type="button" class="md-ev-poster" data-poster="' + escHtml(poster) + '" aria-label="Agrandir l\'affiche : ' + escHtml(e.titre) + '"><img src="' + escHtml(poster) + '" alt="Affiche : ' + escHtml(e.titre) + '" loading="lazy" decoding="async"></button>' : '') +
  '</article>';
}
function milRenderEvenements() {
  var el = document.getElementById('mil-evenements'); if (!el) return;
  var legacy = (DB.militaire && DB.militaire.agenda) || [];
  var hasLegacy = legacy.length > 0;
  var s = DB.milContent.status.evenements;
  if (s === 'loading' || s === 'idle') { el.innerHTML = milLoadingHtml(); return; }
  if (s === 'error') { el.innerHTML = milErrorHtml(); return; }
  var list = DB.milContent.evenements, today = milTodayIso();
  var up = list.filter(function(e) { return e.dateIso >= today; }).sort(function(a, b) { return String(a.dateIso + (a.heure || '')).localeCompare(b.dateIso + (b.heure || '')); });
  var past = list.filter(function(e) { return e.dateIso < today; }).sort(function(a, b) { return String(b.dateIso + (b.heure || '')).localeCompare(a.dateIso + (a.heure || '')); });
  if (!list.length) { el.innerHTML = hasLegacy ? '' : milState('fa-flag', 'Aucun événement publié', 'Les cérémonies et événements militaires du lycée seront annoncés ici.'); return; }
  el.innerHTML =
    '<div class="md-ev-sec"><h4><i class="fas fa-bullhorn" aria-hidden="true"></i> À venir <span class="cnt">' + up.length + '</span></h4>' +
      (up.length ? '<div class="md-ev-list">' + up.map(function(e) { return milEventHtml(e, false); }).join('') + '</div>' : '<div class="md-state"><strong>Aucun événement à venir</strong><small>Les prochains rendez-vous seront annoncés ici.</small></div>') + '</div>' +
    '<div class="md-ev-sec past"><h4><i class="fas fa-clock-rotate-left" aria-hidden="true"></i> Événements passés <span class="cnt">' + past.length + '</span></h4>' +
      (past.length ? '<div class="md-ev-list">' + past.map(function(e) { return milEventHtml(e, true); }).join('') + '</div>' : '<div class="md-state"><strong>Aucun événement passé publié</strong></div>') + '</div>';
}
function milOpenPoster(src) {
  src = milSafeUrl(src); if (!src) return;
  milOpenModal('<div class="md-dlg" style="width:min(100%,760px)"><button type="button" class="md-x" data-md-close aria-label="Fermer"><i class="fas fa-xmark"></i></button>' +
    '<img src="' + escHtml(src) + '" alt="Affiche de l\'événement" style="width:100%;display:block;border-radius:var(--r)"></div>', { label: 'Affiche' });
}

/* ═════════ 6. GALERIE ═════════ */
var MIL_GAL = [];   // liste filtrée, utilisée par la lightbox
function milRenderGalerie() {
  var el = document.getElementById('mil-galerie'); if (!el) return;
  if (!milPanelStatus('photos', el, milState('fa-images', 'Aucune photo publiée', 'La galerie militaire sera alimentée au fil des cérémonies et des activités.'))) return;
  var all = DB.milContent.photos.slice().sort(function(a, b) { return milByOrdre(a, b); });
  var albums = []; all.forEach(function(p) { if (p.album && albums.indexOf(p.album) === -1) albums.push(p.album); });
  if (MIL_UI.galAlbum && albums.indexOf(MIL_UI.galAlbum) === -1) MIL_UI.galAlbum = '';
  MIL_GAL = all.filter(function(p) { return milSafeUrl(p.url) && (!MIL_UI.galAlbum || p.album === MIL_UI.galAlbum); });
  var cnt = function(a) { return all.filter(function(p) { return !a || p.album === a; }).length; };
  el.innerHTML =
    (albums.length ? '<div class="md-tools"><div class="md-chips" role="group" aria-label="Albums"><button type="button" class="md-chip" data-album="" aria-pressed="' + !MIL_UI.galAlbum + '">Tous (' + cnt('') + ')</button>' +
      albums.map(function(a) { return '<button type="button" class="md-chip" data-album="' + escHtml(a) + '" aria-pressed="' + (MIL_UI.galAlbum === a) + '">' + escHtml(a) + ' (' + cnt(a) + ')</button>'; }).join('') + '</div></div>' : '') +
    '<div class="md-gal">' + MIL_GAL.map(function(p, i) {
      return '<figure class="md-ph"><button type="button" data-ph="' + i + '" aria-label="Agrandir la photo' + (p.legende ? ' : ' + escHtml(p.legende) : '') + '">' +
        '<img src="' + escHtml(milSafeUrl(p.url)) + '" alt="' + escHtml(p.legende || 'Photo de la galerie militaire') + '" loading="lazy" decoding="async">' +
        ((p.legende || p.contexte) ? '<figcaption>' + escHtml(p.legende || '') + (p.contexte ? '<small>' + escHtml(p.contexte) + '</small>' : '') + '</figcaption>' : '') +
        '</button></figure>';
    }).join('') + '</div>';
}

function milOpenLightbox(i) {
  if (!MIL_GAL.length || isNaN(i)) return;
  var cur = i, sx = null;
  var el = milOpenModal(
    '<div class="md-lb-in"><button type="button" class="md-x" data-md-close aria-label="Fermer la visionneuse"><i class="fas fa-xmark"></i></button>' +
    '<button type="button" class="md-lb-nav prev" data-lb="-1" aria-label="Photo précédente"><i class="fas fa-chevron-left"></i></button>' +
    '<img id="md-lb-img" src="" alt="">' +
    '<div class="md-lb-cap" aria-live="polite"><span id="md-lb-cap"></span><small id="md-lb-ctx"></small></div><div class="md-lb-count" id="md-lb-count"></div>' +
    '<button type="button" class="md-lb-nav next" data-lb="1" aria-label="Photo suivante"><i class="fas fa-chevron-right"></i></button></div>',
    { cls: 'md-lb', label: 'Visionneuse de photos',
      onKey: function(e) { if (e.key === 'ArrowLeft') { go(-1); return true; } if (e.key === 'ArrowRight') { go(1); return true; } return false; } });
  function show() {
    var p = MIL_GAL[cur];
    var img = el.querySelector('#md-lb-img'); img.src = milSafeUrl(p.url); img.alt = p.legende || 'Photo de la galerie militaire';
    el.querySelector('#md-lb-cap').textContent = p.legende || '';
    el.querySelector('#md-lb-ctx').textContent = [p.album, p.contexte].filter(Boolean).join(' · ');
    el.querySelector('#md-lb-count').textContent = (cur + 1) + ' / ' + MIL_GAL.length;
    var nx = MIL_GAL[(cur + 1) % MIL_GAL.length]; if (nx) new Image().src = milSafeUrl(nx.url);   // précharge la suivante
  }
  function go(d) { cur = (cur + d + MIL_GAL.length) % MIL_GAL.length; show(); }
  el.addEventListener('click', function(e) { var b = e.target.closest('[data-lb]'); if (b) go(parseInt(b.getAttribute('data-lb'), 10)); });
  el.addEventListener('touchstart', function(e) { sx = e.changedTouches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', function(e) { if (sx === null) return; var dx = e.changedTouches[0].clientX - sx; sx = null; if (Math.abs(dx) > 50) go(dx < 0 ? 1 : -1); }, { passive: true });
  if (MIL_GAL.length < 2) Array.prototype.forEach.call(el.querySelectorAll('.md-lb-nav'), function(b) { b.style.display = 'none'; });
  show();
}
