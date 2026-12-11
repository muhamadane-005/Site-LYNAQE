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

/* ── Corps militaire (organigramme) — 100% Firestore (collection militaire-corps) ── */
function corpsCard(p, big) {
  var vacant = p.vacant ? ' card-vacant' : '';
  var nameStyle = p.vacant ? ' style="color:var(--muted)"' : '';
  var rankStyle = p.vacant ? ' style="color:#5a7a9a"' : '';
  return '<div class="' + (big ? 'card-authority' : 'card-medium' + vacant) + '">' +
    '<span class="rank-badge ' + (p.badgeClass || 'badge-navy') + '">' + escHtml(p.badgeLabel || '') + '</span>' +
    '<img src="' + escHtml(p.photo || 'assets/img/Colonel.jpg') + '" alt="' + escHtml(p.grade || '') + '" class="chef-avatar">' +
    '<div class="card-name"' + nameStyle + '>' + escHtml(p.nom) + '</div>' +
    '<div class="card-rank"' + rankStyle + '>' + escHtml(p.grade || '') + '</div>' +
    '<div class="card-role">' + escHtml(p.role || '') + '</div>' +
    (p.vacant ? '<div class="vacant-label">Information non communiquée</div>' : '') +
    (p.description ? '<p class="card-desc"' + (big ? '' : ' style="font-size:.78rem"') + '>' + escHtml(p.description) + '</p>' : '') +
    '</div>';
}

function chefCard(p, gendarme) {
  return '<div class="card-chef' + (gendarme ? ' gendarme' : '') + '">' +
    '<img src="' + escHtml(p.photo || 'assets/img/Colonel.jpg') + '" alt="" class="chef-avatar">' +
    '<div class="chef-name">' + escHtml(p.nom) + '</div>' +
    '<span class="chef-tag ' + (gendarme ? 'tag-gendarme' : 'tag-retraite') + '">' + (gendarme ? 'Gendarmerie' : 'Retraite') + '</span>' +
    '</div>';
}

function renderMilitaireCorps() {
  var cont = document.getElementById('corps-militaire-container');
  if (!cont) return;

  var byTier = function(t) { return DB.militaireCorps.filter(function(p) { return p.tier === t; }); };
  var autorite    = byTier('autorite-supreme')[0];
  var respForces  = byTier('responsable-forces')[0];
  var intendance  = byTier('intendance');
  var supervision = byTier('supervision');
  var brigade1    = byTier('brigade-1er-cycle');
  var brigade2    = byTier('brigade-2nd-cycle');
  var retraites   = byTier('chef-retraite');
  var gendarmes   = byTier('chef-gendarme');

  if (!DB.militaireCorps.length) {
    cont.innerHTML = '<div class="empty"><span>🛡️</span><strong>Organigramme non encore publié</strong><small>Les membres du corps militaire apparaîtront ici dès leur publication.</small></div>';
    return;
  }

  var html = '';

  if (autorite) {
    html += '<div class="chapter"><div class="chapter-line"></div></div>' + corpsCard(autorite, true);
  }
  if (respForces) {
    html += '<div class="tree-connector"><div class="tree-line"></div><div class="tree-dot"></div></div>' +
      '<div class="chapter"><div class="chapter-line"></div></div>' + corpsCard(respForces, true);
  }
  if (intendance.length || supervision.length) {
    html += '<div class="tree-connector"><div class="tree-line"></div><div class="tree-dot"></div></div>' +
      '<div class="chapter"><div class="chapter-line"></div></div>' +
      '<div class="cards-grid" style="max-width:680px;margin:0 auto">' +
      intendance.concat(supervision).map(function(p) { return corpsCard(p, false); }).join('') +
      '</div>';
  }
  if (brigade1.length || brigade2.length) {
    html += '<div class="tree-connector"><div class="tree-line"></div><div class="tree-dot"></div></div>' +
      '<div class="chapter"><div class="chapter-line"></div></div>' +
      '<div class="cards-grid" style="max-width:680px;margin:0 auto">' +
      brigade1.concat(brigade2).map(function(p) { return corpsCard(p, false); }).join('') +
      '</div>';
  }
  if (retraites.length || gendarmes.length) {
    html += '<div class="tree-connector"><div class="tree-line"></div><div class="tree-dot"></div></div>' +
      '<div class="chapter"><h2>Chefs de Classe — Surveillants &amp; Encadrants</h2><div class="chapter-line"></div></div>' +
      '<p style="color:var(--muted);font-size:.87rem;max-width:700px;line-height:1.7;margin-bottom:8px">' +
      "Les chefs de classe assurent la présence, la discipline et l'encadrement quotidien des élèves dans les classes et lors des déplacements." +
      '</p>';
    if (retraites.length) {
      html += '<div class="group-label"><span class="group-icon">🎗️</span><h3 style="text-align:center">Militaires en Retraite</h3><div class="gline"></div></div>' +
        '<div class="chefs-grid">' + retraites.map(function(p) { return chefCard(p, false); }).join('') + '</div>';
    }
    if (gendarmes.length) {
      html += '<div class="group-label" style="margin-top:40px"><span class="group-icon">🛡️</span><h3>Gendarmes en Activité</h3><div class="gline"></div></div>' +
        '<div class="chefs-grid">' + gendarmes.map(function(p) { return chefCard(p, true); }).join('') + '</div>';
    }
  }

  cont.innerHTML = html;
  setTimeout(initReveal, 50);
}
