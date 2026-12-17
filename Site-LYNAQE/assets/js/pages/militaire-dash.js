/* ═══════════════════════════════════════════════════════════════════════════
   PAGE MILITAIRE — Tableau de bord à cinq panneaux (partie publique)
   1 Organisation et chaîne de commandement (collection militaire-corps, rendu par renderMilitaireCorps)
   2 Chants   (militaire-chants)                       3 Traditions et valeurs (militaire-valeurs)
   4 Cérémonies et événements (militaire-evenements)   5 Galerie militaire (militaire-photos)
   Seuls les contenus PUBLIÉS (publie == true) sont lus : la requête porte where('publie','==',true), exigé par les règles Firestore.
   Aucune donnée codée en dur : tout provient de Firestore ; états de chargement, vide et erreur sont gérés.
═══════════════════════════════════════════════════════════════════════════ */

var MIL = {
  panel: 'organigramme',
  data: { chants: [], valeurs: [], evenements: [], photos: [] },
  state: { chants: 'idle', valeurs: 'idle', evenements: 'idle', photos: 'idle' },   // idle | loading | ok | error
  COLL: { chants: 'militaire-chants', valeurs: 'militaire-valeurs', evenements: 'militaire-evenements', photos: 'militaire-photos' },
  chantQ: '', chantCat: '', chantOpen: null, album: '', evTab: 'avenir', orgQ: '', fn: '',
  lightbox: { list: [], i: 0 }
};
var MIL_PANELS = [
  { id: 'organigramme', ico: 'fa-sitemap',          t: 'Organisation et chaîne de commandement', d: 'La hiérarchie, du Colonel aux chefs de classe.' },
  { id: 'chants',       ico: 'fa-music',            t: 'Chants militaires',       d: 'Paroles et enregistrements des chants du lycée.' },
  { id: 'valeurs',      ico: 'fa-landmark-flag',    t: 'Traditions et valeurs',   d: 'Les principes qui fondent la vie militaire du LYNAQE.' },
  { id: 'ceremonies',   ico: 'fa-flag',             t: 'Cérémonies et événements', d: 'Les rendez-vous à venir et les moments marquants.' },
  { id: 'galerie',      ico: 'fa-images',           t: 'Galerie militaire',       d: 'Les photos des activités et des cérémonies.' }
];
var MIL_COLL_OF = { chants: 'chants', valeurs: 'valeurs', ceremonies: 'evenements', galerie: 'photos' };

/* ── Utilitaires ── */
/** Adresse sûre : http(s) ou chemin relatif du site uniquement (jamais javascript:, data:…). Retourne '' sinon. */
function milUrl(u) {
  u = String(u || '').trim();
  if (MIL.allowBlob && /^blob:/i.test(u)) return u;   // aperçu d'un fichier local avant envoi (administration)
  return /^(https:\/\/|http:\/\/|assets\/|\/assets\/)/i.test(u) ? u : '';
}
function milParas(txt) {
  return String(txt || '').split(/\n{2,}/).map(function(p) { return p.trim(); }).filter(Boolean)
    .map(function(p) { return '<p>' + escHtml(p).replace(/\n/g, '<br>') + '</p>'; }).join('');
}
function milInitials(nom) {
  var w = String(nom || '').replace(/\b(Colonel|Commandant|Capitaine|Lieutenant|Adjudant|Sergent|Gendarme|Intendant)\b/gi, '').trim().split(/\s+/).filter(Boolean);
  return ((w[0] || '?').charAt(0) + (w.length > 1 ? w[w.length - 1].charAt(0) : '')).toUpperCase();
}
/** La photo « générique » du Colonel (assets/img/Colonel.jpg) avait été attribuée à tous les membres lors de l'import initial :
    elle n'est affichée que pour le Colonel lui-même ; les autres membres sans photo propre reçoivent leurs initiales. */
function milPhoto(p) {
  var u = milUrl(p.photo);
  if (u && /Colonel\.jpg$/i.test(u) && p.tier !== 'autorite-supreme') u = '';
  return u || milLocalPhoto(p);
}
/** Portraits déposés dans assets/commandement/ : utilisés tant qu'aucune photo propre n'est enregistrée dans la fiche (une photo
    téléversée depuis l'Administration reste prioritaire). Reconnaissance par le nom (famille, ou prénom + famille quand un homonyme existe : Ndiaye, Dieye) ; les autres membres gardent leurs initiales. */
var MIL_PORTRAITS = [
  [/\bsakho\b/, 'Capitaine Sakho Lô.jpeg'], [/\bndao\b/, 'Commandant Mamadou Bassirou Ndao.jpeg'],
  [/\b(camara|kamara)\b/, 'Adjudant Chef Oumar Kamara.jpeg'], [/\b(nguirane|ngirane)\b/, 'Adjudant Chef Moustapha Nguirane.jpeg'],
  [/\bsarr\b/, 'Adjudant Major Pathé Sarr.jpeg'], [/\bndiour\b/, 'Adjudant Major Secka Ndiour.jpeg'], [/\bseck\b/, 'Adjudant Major Bassirou Seck.jpeg'],
  [/\bgning(ue)?\b/, 'Gendarme Agnès Marème Gning.jpeg'],
  [/\bel hadj\b/, 'Adjudant Chef El Hadj Dièye (Sécrétaire du commandant d\'établissement.jpeg'], [/\bbabacar\b.*\bndiaye\b/, 'Adjudant Major Babacar Ndiaye (Infirmier).jpeg']
];
function milLocalPhoto(p) {
  if (!p || p.vacant || !p.nom) return '';
  var n = String(p.nom).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  for (var i = 0; i < MIL_PORTRAITS.length; i++) if (MIL_PORTRAITS[i][0].test(n)) return 'assets/commandement/' + encodeURI(MIL_PORTRAITS[i][1]);
  return '';
}
function milAvatar(p, cls) {
  var u = milPhoto(p);
  return u ? '<img src="' + escHtml(u) + '" alt="" class="' + (cls || 'chef-avatar') + '" loading="lazy" decoding="async">'
           : '<span class="' + (cls || 'chef-avatar') + ' mil-initials" aria-hidden="true">' + escHtml(milInitials(p.nom)) + '</span>';
}
function milToDate(v) { return v && v.toDate ? v.toDate() : (v ? new Date(v) : null); }
function milState(kind, msg, retry) {
  return '<div class="mp-state mp-' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '">' + msg +
    (retry ? '<button type="button" class="mp-btn" onclick="milReload()"><i class="fas fa-rotate"></i> Réessayer</button>' : '') + '</div>';
}
function milEmpty(ico, titre, sub) {
  return '<div class="mp-state mp-empty"><i class="fas ' + ico + '" aria-hidden="true"></i><strong>' + escHtml(titre) + '</strong><small>' + escHtml(sub) + '</small></div>';
}

/* ── Chargement (une fois par session ; relu après une modification dans l'espace Administration) ── */
async function milLoad(kind, force) {
  if (!force && (MIL.state[kind] === 'ok' || MIL.state[kind] === 'loading')) return;
  MIL.state[kind] = 'loading';
  try {
    var snap = await db.collection(MIL.COLL[kind]).where('publie', '==', true).get();
    MIL.data[kind] = snap.docs.map(function(d) { return Object.assign({}, d.data(), { _id: d.id }); });
    MIL.state[kind] = 'ok';
  } catch (e) {
    console.error('Militaire — chargement ' + kind + ' :', e);
    MIL.state[kind] = 'error';
  }
}
function milReload() { MIL.state.chants = MIL.state.valeurs = MIL.state.evenements = MIL.state.photos = 'idle'; milShowPanel(MIL.panel); }
function milInvalidate() { MIL.state.chants = MIL.state.valeurs = MIL.state.evenements = MIL.state.photos = 'idle'; }

/* ── Tableau de bord : tuiles + panneaux ── */
function renderMilitaireDash() {
  var tiles = document.getElementById('mil-tiles');
  if (!tiles) return;
  if (!tiles.children.length) {
    tiles.innerHTML = MIL_PANELS.map(function(p, i) {
      return '<button type="button" role="tab" class="mdash-tile" id="mil-tab-' + p.id + '" data-panel="' + p.id + '" aria-controls="mil-p-' + p.id + '" ' +
        'aria-selected="false" tabindex="-1" style="animation-delay:' + (i * .06) + 's">' +
        '<span class="mdash-ico"><i class="fas ' + p.ico + '" aria-hidden="true"></i></span>' +
        '<span class="mdash-t">' + p.t + '</span><span class="mdash-d">' + p.d + '</span>' +
        '<span class="mdash-go" aria-hidden="true"><i class="fas fa-arrow-right"></i></span></button>';
    }).join('');
    tiles.addEventListener('click', function(e) { var b = e.target.closest('.mdash-tile'); if (b) milShowPanel(b.dataset.panel, true); });
    tiles.addEventListener('keydown', function(e) {
      var k = e.key; if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Home', 'End'].indexOf(k) === -1) return;
      var ids = MIL_PANELS.map(function(p) { return p.id; }), i = ids.indexOf(MIL.panel);
      i = k === 'Home' ? 0 : k === 'End' ? ids.length - 1 : (i + (k === 'ArrowRight' || k === 'ArrowDown' ? 1 : -1) + ids.length) % ids.length;
      e.preventDefault(); milShowPanel(ids[i], false); document.getElementById('mil-tab-' + ids[i]).focus();
    });
  }
  milShowPanel(MIL.panel, false);
}

/** Remet le haut du contenu en vue (sous l'en-tête collant) après un changement de rubrique. */
function milScrollToMain(main) {
  var r = main.getBoundingClientRect();
  if (r.top < 0 || r.top > window.innerHeight * 0.5) {
    var top = r.top + window.pageYOffset - (window.innerWidth <= 900 ? 170 : 140);
    window.scrollTo({ top: Math.max(0, top), behavior: window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
}

async function milShowPanel(id, scroll) {
  if (!MIL_PANELS.some(function(p) { return p.id === id; })) id = 'organigramme';
  MIL.panel = id;
  MIL_PANELS.forEach(function(p) {
    var t = document.getElementById('mil-tab-' + p.id), s = document.getElementById('mil-p-' + p.id), on = p.id === id;
    if (t) { t.classList.toggle('active', on); t.setAttribute('aria-selected', on ? 'true' : 'false'); t.tabIndex = on ? 0 : -1; }
    if (s) s.hidden = !on;
  });
  var strip = document.getElementById('mil-tiles'), act = document.getElementById('mil-tab-' + id);
  if (strip && act && strip.scrollWidth > strip.clientWidth) strip.scrollLeft = Math.max(0, act.offsetLeft - 8);   // mobile : la rubrique active reste visible dans la bande
  var box = document.getElementById('mil-p-' + id);
  var crumb = document.getElementById('mil-crumb');
  if (crumb) crumb.textContent = MIL_PANELS.filter(function(p) { return p.id === id; })[0].t;
  var main = document.getElementById('mdash-main');
  if (scroll && main) milScrollToMain(main);
  if (id === 'organigramme') { renderMilitaireCorps(); return; }
  var kind = MIL_COLL_OF[id], body = box && box.querySelector('.mp-body');
  if (!body) return;
  if (MIL.state[kind] !== 'ok') {
    body.innerHTML = milState('loading', '<span class="mp-spin" aria-hidden="true"></span> Chargement…');
    await milLoad(kind);
    if (MIL.panel !== id) return;   // l'utilisateur a changé de rubrique pendant le chargement
  }
  if (MIL.state[kind] === 'error') { body.innerHTML = milState('error', '<i class="fas fa-triangle-exclamation"></i> Impossible de charger cette rubrique pour le moment.', true); return; }
  if (id === 'chants') renderMilChants();
  else if (id === 'valeurs') renderMilValeurs();
  else if (id === 'ceremonies') renderMilEvenements();
  else if (id === 'galerie') renderMilGalerie();
}

/* ═════════ Fenêtre modale commune (fiche d'un responsable, aperçu administration) ═════════ */
var milModalReturn = null;
function milModal(html, label) {
  var m = document.getElementById('mil-modal');
  if (!m) { m = document.createElement('div'); m.id = 'mil-modal'; m.className = 'mil-modal'; document.body.appendChild(m); }
  if (!m.classList.contains('open')) milModalReturn = document.activeElement;
  m.classList.remove('lightbox');
  m.innerHTML = '<div class="mil-modal-bg" data-close="1"></div><div class="mil-modal-box" role="dialog" aria-modal="true" aria-label="' + escHtml(label || 'Détail') + '" tabindex="-1">' +
    '<button type="button" class="mil-modal-x" data-close="1" aria-label="Fermer"><i class="fas fa-xmark"></i></button>' + html + '</div>';
  m.classList.add('open'); document.body.classList.add('mil-noscroll');
  m.onclick = function(e) { if (e.target.dataset && e.target.dataset.close || e.target.closest('.mil-modal-x')) milModalClose(); };
  var box = m.querySelector('.mil-modal-box'); box.focus();
  m.onkeydown = function(e) {
    if (e.key === 'Escape') { milModalClose(); return; }
    if (e.key !== 'Tab') return;
    var f = box.querySelectorAll('button, a[href], audio, input, [tabindex]:not([tabindex="-1"])'); if (!f.length) return;
    var a = f[0], z = f[f.length - 1];
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  };
}
function milModalClose() {
  var m = document.getElementById('mil-modal'); if (!m) return;
  m.classList.remove('open', 'lightbox'); m.innerHTML = ''; document.body.classList.remove('mil-noscroll');
  if (milModalReturn && milModalReturn.focus) try { milModalReturn.focus(); } catch (e) { /* élément disparu */ }
}

/* ═════════ 1. ORGANISATION ET CHAÎNE DE COMMANDEMENT — fonctions cliquables, présentation dans la fenêtre modale commune ═════════
   Les textes ci-dessous présentent chaque FONCTION en termes généraux (issus des indications de l'établissement) ; ils ne contiennent
   aucun nom. Les titulaires viennent de Firestore (militaire-corps) ; leur biographie éventuelle s'affiche dans leur fiche. */
var OC_CHEFS = {
  lead: 'Les chefs de classe assurent la présence, la discipline et l’encadrement quotidien des élèves dans les classes et lors des déplacements. Ils exercent les mêmes responsabilités auprès des élèves, qu’ils soient militaires à la retraite ou gendarmes en activité.',
  missions: ['Encadrer les élèves de leur classe', 'Accompagner les élèves dans leur quotidien', 'Assurer le suivi des élèves']
};
var OC_FN = {
  'colonel':   { ico: 'fa-star', title: 'Le Colonel', sub: 'Chef de l’établissement', tiers: ['autorite-supreme'], up: [], down: ['adjoint'],
    lead: 'Le Colonel est le chef de l’établissement. Il assure la direction générale du lycée et veille à son bon fonctionnement.',
    missions: ['Assurer la direction générale de l’établissement', 'Veiller au bon fonctionnement de l’établissement'] },
  'adjoint':   { ico: 'fa-user-shield', title: 'L’Adjoint du Colonel', sub: 'Seconde le Colonel', tiers: ['responsable-forces'], up: ['colonel'], down: ['intendant', 'surveillant'],
    lead: 'L’Adjoint du Colonel seconde le Colonel dans ses responsabilités et participe à la coordination de l’établissement.',
    missions: ['Seconder le Colonel dans ses responsabilités', 'Participer à la coordination et au suivi des activités de l’établissement'] },
  'intendant': { ico: 'fa-boxes-stacked', title: 'L’Intendant', sub: 'Intendance et gestion logistique', tiers: ['intendance'], up: ['adjoint'], down: ['cmd1', 'cmd2'],
    lead: 'L’Intendant est chargé de l’intendance et de la gestion logistique de l’établissement.',
    missions: ['Assurer l’intendance de l’établissement', 'Gérer la logistique'] },
  'surveillant': { ico: 'fa-bed', title: 'Le Surveillant des internats', sub: 'Vie en internat', tiers: ['surveillant-internats', 'supervision'], up: ['adjoint'], down: ['cmd1', 'cmd2'],
    lead: 'Le Surveillant des internats est chargé de l’organisation et du suivi de la vie en internat.',
    missions: ['Organiser la vie en internat', 'Assurer le suivi de la vie en internat'] },
  'cmd1':      { ico: 'fa-medal', title: 'Commandant du 1er cycle', sub: 'Élèves du 1er cycle', tiers: ['brigade-1er-cycle'], up: ['intendant', 'surveillant'], down: ['chefs-garcons', 'chefs-filles'],
    lead: 'Le Commandant du 1er cycle assure l’encadrement, la discipline et le suivi des élèves du 1er cycle.',
    missions: ['Encadrer les élèves du 1er cycle', 'Veiller à la discipline', 'Assurer le suivi des élèves de son cycle'] },
  'cmd2':      { ico: 'fa-medal', title: 'Commandant du 2e cycle', sub: 'Élèves du 2e cycle', tiers: ['brigade-2nd-cycle'], up: ['intendant', 'surveillant'], down: ['chefs-garcons', 'chefs-filles'],
    lead: 'Le Commandant du 2e cycle assure l’encadrement, la discipline et le suivi des élèves du 2e cycle.',
    missions: ['Encadrer les élèves du 2e cycle', 'Veiller à la discipline', 'Assurer le suivi des élèves de son cycle'] },
  'chefs-garcons': { ico: 'fa-person', title: 'Chefs de classe des garçons', sub: 'Militaires à la retraite', tiers: ['chef-retraite'], category: true, up: ['cmd1', 'cmd2'], down: [], lead: OC_CHEFS.lead, missions: OC_CHEFS.missions, other: 'chefs-filles' },
  'chefs-filles':  { ico: 'fa-person-dress', title: 'Chefs de classe des filles', sub: 'Gendarmes en activité', tiers: ['chef-gendarme'], category: true, up: ['cmd1', 'cmd2'], down: [], lead: OC_CHEFS.lead, missions: OC_CHEFS.missions, other: 'chefs-garcons' }
};
function milLevelOf(key) {
  for (var i = 0; i < OC_LEVELS.length; i++) if (OC_LEVELS[i].indexOf(key) !== -1) return i + 1;
  return 0;
}
function milHolderBtn(p, back) {
  if (p.vacant) return '<div class="ocm-holder ocm-vacant"><span>Information non communiquée</span></div>';
  return '<button type="button" class="ocm-holder" data-open-mid="' + escHtml(p._id) + '" data-back="' + escHtml(back) + '">' + milAvatar(p, 'ocm-av') +
    '<span class="ocm-hn"><b>' + escHtml(p.nom) + '</b><small>' + escHtml([p.grade, p.role].filter(Boolean).join(' — ')) + '</small></span><i class="fas fa-chevron-right" aria-hidden="true"></i></button>';
}
function milFnLinks(keys) {
  return keys.map(function(k) { return '<button type="button" class="ocm-go" data-fn-go="' + k + '">' + escHtml(OC_FN[k].title) + '</button>'; }).join('');
}
function milFnHtml(key) {
  var f = OC_FN[key], lv = milLevelOf(key), hs = ocHolders(f);
  var who;
  if (f.category) {
    who = '<h4>' + escHtml(f.sub) + ' <em>' + hs.length + '</em></h4>' + (hs.length
      ? '<div class="ocm-grid">' + hs.map(function(p) { return milHolderBtn(p, key); }).join('') + '</div>'
      : '<p class="mil-prof-none">Les noms seront renseignés prochainement par l’administration.</p>');
  } else {
    who = '<h4>' + (hs.length > 1 ? 'Titulaires' : 'Titulaire') + '</h4>' + (hs.length
      ? '<div class="ocm-grid">' + hs.map(function(p) { return milHolderBtn(p, key); }).join('') + '</div>'
      : '<p class="mil-prof-none">Titulaire à renseigner par l’administration.</p>');
  }
  var nav = '';
  if (f.up.length) nav += '<div class="ocm-navrow"><span>Niveau précédent</span>' + milFnLinks(f.up) + '</div>';
  if (f.other) nav += '<div class="ocm-navrow"><span>Même niveau</span>' + milFnLinks([f.other]) + '</div>';
  else if (OC_LEVELS[lv - 1].length > 1) nav += '<div class="ocm-navrow"><span>Même niveau</span>' + milFnLinks(OC_LEVELS[lv - 1].filter(function(k) { return k !== key; })) + '</div>';
  if (f.down.length) nav += '<div class="ocm-navrow"><span>Niveau suivant</span>' + milFnLinks(f.down) + '</div>';
  return '<div class="ocm"><header class="ocm-head"><span class="ocm-ico" aria-hidden="true"><i class="fas ' + f.ico + '"></i></span><div>' +
    '<span class="ocm-lv">Niveau ' + lv + ' sur 5</span><h3>' + escHtml(f.title) + '</h3><p class="ocm-sub">' + escHtml(f.sub) + '</p></div></header>' +
    '<p class="ocm-lead">' + escHtml(f.lead) + '</p>' +
    '<h4>Missions</h4><ul class="ocm-list">' + f.missions.map(function(m) { return '<li>' + escHtml(m) + '</li>'; }).join('') + '</ul>' +
    who + '<h4>Place dans la hiérarchie</h4><div class="ocm-nav">' + nav + '</div>' +
    '<p class="ocm-note"><i class="fas fa-circle-info" aria-hidden="true"></i> Présentation générale de la fonction ; le détail des attributions pourra être complété par l’administration.</p></div>';
}
function milFnMark() {
  document.querySelectorAll('#corps-militaire-container .oc-card').forEach(function(c) {
    var on = c.getAttribute('data-fn') === MIL.fn;
    c.classList.toggle('is-selected', on); c.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
}
function milFnOpen(key) {
  if (!OC_FN[key]) return;
  MIL.fn = key; milFnMark();
  milModal(milFnHtml(key), OC_FN[key].title);
}

function milProfileHtml(p, back) {
  var bio = p.biographie || p.description || '';
  return (back && OC_FN[back] ? '<button type="button" class="mp-btn ocm-back" data-fn-go="' + escHtml(back) + '"><i class="fas fa-arrow-left" aria-hidden="true"></i> ' + escHtml(OC_FN[back].title) + '</button>' : '') +
    '<div class="mil-prof">' + milAvatar(p, 'mil-prof-av') +
    '<span class="mil-prof-grade">' + escHtml(p.grade || '') + '</span><h3>' + escHtml(p.nom) + '</h3>' +
    (p.role ? '<div class="mil-prof-role">' + escHtml(p.role) + '</div>' : '') +
    (p.vacant ? '<p class="mil-prof-none">Information non communiquée.</p>' : '') +
    (bio ? '<div class="mil-prof-bio">' + milParas(bio) + '</div>' : (p.vacant ? '' : '<p class="mil-prof-none">Aucune présentation renseignée.</p>')) + '</div>';
}
function milOpenProfile(id, back) {
  var p = DB.militaireCorps.filter(function(x) { return x._id === id; })[0];
  if (p) milModal(milProfileHtml(p, back), p.nom);
}
function milOrgSearch(q) {
  MIL.orgQ = String(q || '').toLowerCase().trim();
  var n = 0;
  document.querySelectorAll('#corps-militaire-container .oc-card').forEach(function(el) {
    var hit = !MIL.orgQ || (el.getAttribute('data-search') || '').indexOf(MIL.orgQ) !== -1;
    el.classList.toggle('oc-dim', !hit); if (hit && MIL.orgQ) n++;
  });
  var s = document.getElementById('org-count');
  if (s) s.textContent = MIL.orgQ ? (n ? n + ' fonction(s) trouvée(s)' : 'Aucun résultat') : '';
}
document.addEventListener('click', function(e) {
  var t = e.target; if (!t || !t.closest) return;
  var c = t.closest('.oc-card[data-fn]'); if (c) { milFnOpen(c.getAttribute('data-fn')); return; }
  var g = t.closest('[data-fn-go]'); if (g) { milFnOpen(g.getAttribute('data-fn-go')); return; }
  var h = t.closest('[data-open-mid]'); if (h) { milOpenProfile(h.getAttribute('data-open-mid'), h.getAttribute('data-back')); return; }
  var b = t.closest('.mev-aff'); if (b) milOpenImage(b.getAttribute('data-aff'), b.getAttribute('data-titre'));
});

/* ═════════ 3. CHANTS MILITAIRES ═════════ */
function milChantDetail(c, preview) {
  var audio = milUrl(c.audioUrl), fichier = milUrl(c.fichierUrl);
  return (preview ? '' : '<button type="button" class="mp-btn mp-back" onclick="milChantClose()"><i class="fas fa-arrow-left"></i> Tous les chants</button>') +
    '<article class="mc-detail">' +
    '<header><span class="mp-tag">' + escHtml(c.categorie || 'Chant') + '</span><h3>' + escHtml(c.titre || 'Sans titre') + '</h3>' +
    (c.description ? '<p class="mc-desc">' + escHtml(c.description) + '</p>' : '') + '</header>' +
    (audio ? '<div class="mc-audio"><i class="fas fa-headphones" aria-hidden="true"></i><audio controls preload="none" src="' + escHtml(audio) + '">Votre navigateur ne sait pas lire cet enregistrement.</audio></div>' : '') +
    (c.paroles ? '<div class="mc-lyrics" tabindex="0" aria-label="Paroles">' + escHtml(c.paroles) + '</div>' : '<p class="mp-note">Les paroles de ce chant ne sont pas encore publiées.</p>') +
    (fichier ? '<a class="mp-btn" href="' + escHtml(fichier) + '" target="_blank" rel="noopener" download><i class="fas fa-download"></i> Télécharger ' + escHtml(c.fichierNom || 'le document associé') + '</a>' : '') +
    '</article>';
}
function renderMilChants() {
  var body = document.querySelector('#mil-p-chants .mp-body'); if (!body) return;
  var all = MIL.data.chants.slice().sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0) || String(a.titre).localeCompare(String(b.titre), 'fr'); });
  if (!all.length) { body.innerHTML = milEmpty('fa-music', 'Aucun chant publié pour le moment', 'Les chants militaires apparaîtront ici dès leur publication.'); return; }
  if (MIL.chantOpen) {
    var c = all.filter(function(x) { return x._id === MIL.chantOpen; })[0];
    if (c) { body.innerHTML = milChantDetail(c); return; }
    MIL.chantOpen = null;
  }
  var cats = []; all.forEach(function(c) { var k = c.categorie || ''; if (k && cats.indexOf(k) === -1) cats.push(k); });
  var q = MIL.chantQ.toLowerCase();
  var list = all.filter(function(c) {
    return (!MIL.chantCat || c.categorie === MIL.chantCat) && (!q || (c.titre + ' ' + (c.description || '') + ' ' + (c.paroles || '')).toLowerCase().indexOf(q) !== -1);
  });
  body.innerHTML = '<div class="mp-tools"><label class="mp-search"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>' +
    '<input type="search" id="mc-q" placeholder="Rechercher un chant ou une parole…" aria-label="Rechercher un chant" value="' + escHtml(MIL.chantQ) + '"></label>' +
    (cats.length ? '<div class="mp-chips" role="group" aria-label="Catégories"><button type="button" class="mp-chip' + (MIL.chantCat ? '' : ' on') + '" data-cat="">Tous</button>' +
      cats.map(function(k) { return '<button type="button" class="mp-chip' + (MIL.chantCat === k ? ' on' : '') + '" data-cat="' + escHtml(k) + '">' + escHtml(k) + '</button>'; }).join('') + '</div>' : '') + '</div>' +
    '<div id="mc-list">' + milChantList(list) + '</div>';
  var qi = document.getElementById('mc-q');
  qi.addEventListener('input', function() { MIL.chantQ = qi.value; document.getElementById('mc-list').innerHTML = milChantList(milChantFilter()); });
  body.querySelectorAll('.mp-chip').forEach(function(b) { b.addEventListener('click', function() { MIL.chantCat = b.dataset.cat; renderMilChants(); }); });
}
function milChantFilter() {
  var q = MIL.chantQ.toLowerCase();
  return MIL.data.chants.filter(function(c) { return (!MIL.chantCat || c.categorie === MIL.chantCat) && (!q || (c.titre + ' ' + (c.description || '') + ' ' + (c.paroles || '')).toLowerCase().indexOf(q) !== -1); })
    .sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0) || String(a.titre).localeCompare(String(b.titre), 'fr'); });
}
function milChantList(list) {
  if (!list.length) return milEmpty('fa-magnifying-glass', 'Aucun chant ne correspond', 'Essayez un autre mot ou une autre catégorie.');
  return '<ul class="mc-list">' + list.map(function(c) {
    return '<li><button type="button" class="mc-item" onclick="milChantOpen(\'' + escHtml(c._id) + '\')">' +
      '<span class="mc-ico"><i class="fas ' + (milUrl(c.audioUrl) ? 'fa-circle-play' : 'fa-music') + '" aria-hidden="true"></i></span>' +
      '<span class="mc-txt"><strong>' + escHtml(c.titre) + '</strong>' + (c.description ? '<small>' + escHtml(c.description) + '</small>' : '') + '</span>' +
      (c.categorie ? '<span class="mp-tag">' + escHtml(c.categorie) + '</span>' : '') +
      (milUrl(c.audioUrl) ? '<span class="mc-badge" title="Enregistrement disponible"><i class="fas fa-headphones" aria-hidden="true"></i><span class="sr-only">Audio</span></span>' : '') +
      '</button></li>';
  }).join('') + '</ul>';
}
function milChantOpen(id) { MIL.chantOpen = id; renderMilChants(); var b = document.getElementById('mil-p-chants'); if (b) b.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
function milChantClose() { MIL.chantOpen = null; renderMilChants(); }

/* ═════════ 4. TRADITIONS ET VALEURS ═════════ */
function milValeurHtml(v) {
  var img = milUrl(v.image);
  return '<article class="mv-item' + (img ? ' has-img' : '') + '">' +
    (img ? '<figure class="mv-fig"><img src="' + escHtml(img) + '" alt="" loading="lazy" decoding="async"></figure>' : '') +
    '<div class="mv-txt"><h4>' + escHtml(v.titre || '') + '</h4>' + milParas(v.contenu) +
    (v.citation ? '<blockquote><p>« ' + escHtml(v.citation) + ' »</p>' + (v.auteurCitation ? '<footer>— ' + escHtml(v.auteurCitation) + '</footer>' : '') + '</blockquote>' : '') + '</div></article>';
}
function renderMilValeurs() {
  var body = document.querySelector('#mil-p-valeurs .mp-body'); if (!body) return;
  if (!MIL.data.valeurs.length) { body.innerHTML = milEmpty('fa-landmark-flag', 'Contenu à venir', 'Les traditions et les valeurs de l’établissement seront présentées ici dès leur publication.'); return; }
  var groups = [['valeur', 'Nos valeurs'], ['principe', 'Nos principes'], ['tradition', 'Nos traditions']];
  body.innerHTML = groups.map(function(g) {
    var items = MIL.data.valeurs.filter(function(v) { return v.type === g[0]; }).sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0); });
    return items.length ? '<section class="mv-group"><h3 class="mv-h">' + g[1] + '</h3>' + items.map(milValeurHtml).join('') + '</section>' : '';
  }).join('');
}

/* ═════════ 5. CÉRÉMONIES ET ÉVÉNEMENTS ═════════ */
function milIsUpcoming(e, now) {
  var d = milToDate(e.dateDebut); if (!d) return false;
  if (e.avecHeure) return d.getTime() >= now.getTime();
  var end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1); return end.getTime() > now.getTime();   // sans heure : valable toute la journée
}
function milEventHtml(e, upcoming) {
  var d = milToDate(e.dateDebut), aff = milUrl(e.affiche);
  var jour = d ? d.toLocaleDateString('fr-FR', { day: '2-digit' }) : '--', mois = d ? d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '') : '';
  var long = d ? d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : '';
  var heure = d && e.avecHeure ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }).replace(':', ' h ') : '';
  return '<article class="mev ' + (upcoming ? 'upcoming' : 'past') + '">' +
    '<div class="mev-date" aria-hidden="true"><b>' + jour + '</b><span>' + escHtml(mois) + '</span></div>' +
    '<div class="mev-body"><div class="mev-top"><span class="mev-pill">' + (upcoming ? 'À venir' : 'Passé') + '</span>' +
    '<time class="mev-time">' + escHtml(long) + (heure ? ' · ' + escHtml(heure) : '') + '</time></div>' +
    '<h4>' + escHtml(e.titre) + '</h4>' + (e.lieu ? '<div class="mev-lieu"><i class="fas fa-location-dot" aria-hidden="true"></i> ' + escHtml(e.lieu) + '</div>' : '') +
    (e.description ? '<p>' + escHtml(e.description) + '</p>' : '') + '</div>' +
    (aff ? '<button type="button" class="mev-aff" data-aff="' + escHtml(aff) + '" data-titre="' + escHtml(e.titre) + '" aria-label="Voir l’affiche : ' + escHtml(e.titre) + '"><img src="' + escHtml(aff) + '" alt="" loading="lazy" decoding="async"></button>' : '') +
    '</article>';
}
function renderMilEvenements() {
  var body = document.querySelector('#mil-p-ceremonies .mp-body'); if (!body) return;
  var now = new Date(), up = [], past = [];
  MIL.data.evenements.forEach(function(e) { (milIsUpcoming(e, now) ? up : past).push(e); });
  up.sort(function(a, b) { return milToDate(a.dateDebut) - milToDate(b.dateDebut); });
  past.sort(function(a, b) { return milToDate(b.dateDebut) - milToDate(a.dateDebut); });
  if (!up.length && !past.length) { body.innerHTML = milEmpty('fa-flag', 'Aucun événement publié', 'Les cérémonies et les événements militaires apparaîtront ici dès leur publication.'); return; }
  var tab = MIL.evTab === 'passes' ? 'passes' : 'avenir', list = tab === 'avenir' ? up : past;
  body.innerHTML = '<div class="mp-chips mev-tabs" role="tablist" aria-label="Période">' +
    '<button type="button" role="tab" class="mp-chip' + (tab === 'avenir' ? ' on' : '') + '" aria-selected="' + (tab === 'avenir') + '" data-t="avenir">À venir <em>' + up.length + '</em></button>' +
    '<button type="button" role="tab" class="mp-chip' + (tab === 'passes' ? ' on' : '') + '" aria-selected="' + (tab === 'passes') + '" data-t="passes">Passés <em>' + past.length + '</em></button></div>' +
    '<div class="mev-list">' + (list.length ? list.map(function(e) { return milEventHtml(e, tab === 'avenir'); }).join('') :
      milEmpty('fa-calendar', tab === 'avenir' ? 'Aucun événement à venir' : 'Aucun événement passé', tab === 'avenir' ? 'Revenez bientôt : le prochain rendez-vous sera annoncé ici.' : 'L’historique se constituera au fil des événements.')) + '</div>';
  body.querySelectorAll('.mev-tabs .mp-chip').forEach(function(b) { b.addEventListener('click', function() { MIL.evTab = b.dataset.t; renderMilEvenements(); }); });
}

/* ═════════ 6. GALERIE MILITAIRE ═════════ */
function renderMilGalerie() {
  var body = document.querySelector('#mil-p-galerie .mp-body'); if (!body) return;
  var all = MIL.data.photos.filter(function(p) { return milUrl(p.url); }).sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0); });
  if (!all.length) { body.innerHTML = milEmpty('fa-images', 'Aucune photo publiée', 'Les photos des activités militaires apparaîtront ici dès leur publication.'); return; }
  var albums = []; all.forEach(function(p) { if (p.album && albums.indexOf(p.album) === -1) albums.push(p.album); });
  if (MIL.album && albums.indexOf(MIL.album) === -1) MIL.album = '';
  var list = all.filter(function(p) { return !MIL.album || p.album === MIL.album; });
  MIL.lightbox.list = list;
  body.innerHTML = (albums.length ? '<div class="mp-chips" role="group" aria-label="Albums"><button type="button" class="mp-chip' + (MIL.album ? '' : ' on') + '" data-al="">Toutes <em>' + all.length + '</em></button>' +
    albums.map(function(a) { return '<button type="button" class="mp-chip' + (MIL.album === a ? ' on' : '') + '" data-al="' + escHtml(a) + '">' + escHtml(a) + '</button>'; }).join('') + '</div>' : '') +
    '<ul class="mg-grid">' + list.map(function(p, i) {
      return '<li><button type="button" class="mg-item" onclick="milLbOpen(' + i + ')" aria-label="Agrandir la photo : ' + escHtml(p.legende || 'sans légende') + '">' +
        '<img src="' + escHtml(p.url) + '" alt="' + escHtml(p.legende || '') + '" loading="lazy" decoding="async">' +
        (p.legende || p.dateInfo ? '<span class="mg-cap">' + (p.legende ? '<b>' + escHtml(p.legende) + '</b>' : '') + (p.dateInfo ? '<small>' + escHtml(p.dateInfo) + '</small>' : '') + '</span>' : '') + '</button></li>';
    }).join('') + '</ul>';
  body.querySelectorAll('.mp-chip').forEach(function(b) { b.addEventListener('click', function() { MIL.album = b.dataset.al; renderMilGalerie(); }); });
}
function milOpenImage(url, titre) {
  MIL.lightbox.list = [{ url: url, legende: titre }]; milLbOpen(0);
}
function milLbOpen(i) {
  var list = MIL.lightbox.list; if (!list.length) return;
  MIL.lightbox.i = (i + list.length) % list.length;
  var p = list[MIL.lightbox.i], multi = list.length > 1;
  milModal('<figure class="mlb"><img src="' + escHtml(p.url) + '" alt="' + escHtml(p.legende || '') + '">' +
    '<figcaption>' + (p.legende ? '<b>' + escHtml(p.legende) + '</b>' : '') + (p.dateInfo ? ' <small>' + escHtml(p.dateInfo) + '</small>' : '') +
    (multi ? ' <small class="mlb-n">' + (MIL.lightbox.i + 1) + ' / ' + list.length + '</small>' : '') + '</figcaption></figure>' +
    (multi ? '<button type="button" class="mlb-nav prev" onclick="milLbOpen(' + (MIL.lightbox.i - 1) + ')" aria-label="Photo précédente"><i class="fas fa-chevron-left"></i></button>' +
      '<button type="button" class="mlb-nav next" onclick="milLbOpen(' + (MIL.lightbox.i + 1) + ')" aria-label="Photo suivante"><i class="fas fa-chevron-right"></i></button>' : ''), p.legende || 'Photo');
  var m = document.getElementById('mil-modal'); m.classList.add('lightbox');
  var base = m.onkeydown;
  m.onkeydown = function(e) {
    if (multi && e.key === 'ArrowRight') { e.preventDefault(); milLbOpen(MIL.lightbox.i + 1); }
    else if (multi && e.key === 'ArrowLeft') { e.preventDefault(); milLbOpen(MIL.lightbox.i - 1); }
    else base(e);
  };
}
