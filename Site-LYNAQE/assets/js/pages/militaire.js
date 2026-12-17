/* ── Page Militaire ── */

function renderMilitaire() {
  var m = DB.militaire;
  cnt2('mil-s1', m.stats.exercices);
  cnt2('mil-s2', m.stats.heures);
  cnt2('mil-s3', m.stats.ceremonies);

  document.getElementById('mil-activites').innerHTML = m.activites.map(function(a, i) {
    return '<div class="mil-card reveal" style="animation-delay:' + i * .07 + 's">' +
      '<div class="mil-card-img"><img src="' + a.img + '" alt="' + a.tit + '"></div>' +
      '<div class="mil-card-body">' +
      '<span class="mil-tag">' + a.tag  + '</span>' +
      '<div class="mil-tit">'  + a.tit  + '</div>' +
      '<div class="mil-desc">' + a.desc + '</div>' +
      '<div class="mil-meta"><i class="fas fa-repeat" style="margin-right:5px;color:var(--kaki)"></i>' + a.freq + '</div>' +
      '</div></div>';
  }).join('');

  var ag = document.getElementById('mil-agenda');
  ag.innerHTML = m.agenda.length
    ? '<div class="actu-feed">' +
        m.agenda.map(function(e) {
          return '<div class="actu-it">' +
            '<div class="actu-dt" style="background:linear-gradient(135deg,var(--kaki),#8a9c30)">' + e.date + '</div>' +
            '<div><strong>' + e.tit + '</strong><br>' +
            '<span style="font-size:12px;color:var(--sll)">' + e.desc + '</span></div></div>';
        }).join('') +
      '</div>'
    : '<div class="actu-feed"><div style="padding:18px;text-align:center;color:var(--sll);font-size:13px">Aucun événement à venir.</div></div>';

  setTimeout(initReveal, 50);
}

/* ── Organisation et chaîne de commandement — personnes 100 % Firestore (collection militaire-corps) ──
   Cinq niveaux hiérarchiques institutionnels (définitions : OC_FN dans militaire-dash.js). Chaque fonction est une carte cliquable qui
   ouvre sa présentation ; le ou les titulaires viennent de Firestore (groupe « tier » de chaque membre). Aucun nom n'est inventé :
   une fonction sans titulaire affiche « Titulaire à renseigner ». */
var OC_LEVELS = [['colonel'], ['adjoint'], ['intendant', 'surveillant'], ['cmd1', 'cmd2'], ['chefs-garcons', 'chefs-filles']];

function ocHolders(f) {
  return DB.militaireCorps.filter(function(p) { return f.tiers.indexOf(p.tier) !== -1; })
    .sort(function(a, b) { return (a.ordre || 0) - (b.ordre || 0); });
}

function ocWho(f, hs) {
  if (f.category) {
    return '<span class="oc-who oc-count"><i class="fas fa-users" aria-hidden="true"></i> ' +
      (hs.length ? hs.length + (hs.length > 1 ? ' chefs de classe' : ' chef de classe') : 'Effectif à renseigner') + '</span>';
  }
  if (!hs.length) return '<span class="oc-who oc-none">Titulaire à renseigner</span>';
  var lone = hs.length === 1;
  return '<span class="oc-who">' + hs.slice(0, 2).map(function(p) {
    if (p.vacant) return '<span class="oc-holder oc-none">Information non communiquée</span>';
    return '<span class="oc-holder">' + (lone ? milAvatar(p, 'oc-av') : '') +
      '<span class="oc-name">' + escHtml(p.nom) + '</span>' + (lone && p.grade && p.nom.indexOf(p.grade) === -1 ? '<span class="oc-grade">' + escHtml(p.grade) + '</span>' : '') + '</span>';
  }).join('') + (hs.length > 2 ? '<span class="oc-holder oc-none">+ ' + (hs.length - 2) + ' autre(s)</span>' : '') + '</span>';
}

function ocCard(key, level) {
  var f = OC_FN[key], hs = ocHolders(f), on = MIL.fn === key;
  var search = escHtml((f.title + ' ' + f.sub + ' ' + hs.map(function(p) { return p.nom + ' ' + (p.grade || ''); }).join(' ')).toLowerCase());
  return '<div class="oc-node"><button type="button" class="oc-card oc-l' + level + (on ? ' is-selected' : '') + '" data-fn="' + key + '" data-search="' + search + '" ' +
    'aria-haspopup="dialog" aria-pressed="' + on + '" aria-label="' + escHtml(f.title + ' — ' + f.sub + ' : afficher la présentation de la fonction') + '">' +
    '<span class="oc-num" aria-hidden="true">Niveau ' + level + '</span>' +
    '<span class="oc-ico" aria-hidden="true"><i class="fas ' + f.ico + '"></i></span>' +
    '<strong class="oc-title">' + escHtml(f.title) + '</strong><span class="oc-sub">' + escHtml(f.sub) + '</span>' +
    ocWho(f, hs) +
    '<span class="oc-more">Voir la présentation <i class="fas fa-arrow-right" aria-hidden="true"></i></span>' +
    '<span class="oc-sel" aria-hidden="true"><i class="fas fa-check"></i></span></button></div>';
}

function renderMilitaireCorps() {
  var cont = document.getElementById('corps-militaire-container');
  if (!cont) return;
  var html = '<div class="oc-tools"><label class="mp-search"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>' +
    '<input type="search" id="org-q" placeholder="Rechercher une fonction ou un membre…" aria-label="Rechercher une fonction ou un membre dans l’organigramme" oninput="milOrgSearch(this.value)" value="' + escHtml(MIL.orgQ || '') + '"></label>' +
    '<span id="org-count" class="oc-count-msg" role="status" aria-live="polite"></span></div>' +
    '<p class="oc-hint"><i class="fas fa-hand-pointer" aria-hidden="true"></i> Cliquez sur une fonction pour afficher sa présentation.</p>' +
    '<ol class="oc-tree" aria-label="Chaîne de commandement, du niveau 1 au niveau 5">';
  OC_LEVELS.forEach(function(keys, i) {
    var n = keys.length, prev = i ? OC_LEVELS[i - 1].length : 0, conn = '';
    if (prev === 2) conn += '<div class="oc-merge" aria-hidden="true"></div>';
    if (i) conn += '<div class="oc-link" aria-hidden="true"></div>';
    if (n === 2) conn += '<div class="oc-split" aria-hidden="true"></div>';
    html += '<li class="oc-level" id="org-n' + (i + 1) + '" aria-label="Niveau ' + (i + 1) + (n === 2 ? ' : deux fonctions au même niveau hiérarchique' : '') + '">' + conn +
      '<div class="oc-row' + (n === 2 ? ' pair' : '') + '">' + keys.map(function(k) { return ocCard(k, i + 1); }).join('') + '</div></li>';
  });
  html += '</ol>';
  cont.innerHTML = html;
  if (MIL.orgQ) milOrgSearch(MIL.orgQ);
  setTimeout(initReveal, 50);
}
