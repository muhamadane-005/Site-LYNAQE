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

/* ── Corps militaire (organigramme) — 100% Firestore (collection militaire-corps) ──
   Niveaux hiérarchiques reliés par des lignes ; recherche d'un membre ; accès rapide à chaque niveau ;
   un clic (ou Entrée) sur une carte ouvre la fiche détaillée (voir militaire-dash.js). */
function corpsNode(p, kind) {
  var vacant = p.vacant ? ' card-vacant' : '';
  var cls = kind === 'big' ? 'card-authority' : 'card-medium' + vacant;
  var search = escHtml((p.nom + ' ' + (p.grade || '') + ' ' + (p.role || '')).toLowerCase());
  return '<div class="org-node"><div class="' + cls + ' org-card" role="button" tabindex="0" data-mid="' + escHtml(p._id) + '" data-search="' + search + '" aria-label="Fiche de ' + escHtml(p.nom) + '">' +
    '<span class="rank-badge ' + escHtml(p.badgeClass || 'badge-navy') + '">' + escHtml(p.badgeLabel || '') + '</span>' +
    milAvatar(p, 'chef-avatar') +
    '<div class="card-name"' + (p.vacant ? ' style="color:var(--muted)"' : '') + '>' + escHtml(p.nom) + '</div>' +
    '<div class="card-rank"' + (p.vacant ? ' style="color:#5a7a9a"' : '') + '>' + escHtml(p.grade || '') + '</div>' +
    '<div class="card-role">' + escHtml(p.role || '') + '</div>' +
    (p.vacant ? '<div class="vacant-label">Information non communiquée</div>' : '') +
    (kind === 'big' && p.description ? '<p class="card-desc">' + escHtml(p.description) + '</p>' : '') +
    '<span class="org-more">Voir la fiche <i class="fas fa-arrow-right" aria-hidden="true"></i></span></div></div>';
}

function chefCard(p, gendarme) {
  var search = escHtml((p.nom + ' ' + (gendarme ? 'gendarmerie' : 'retraite')).toLowerCase());
  return '<div class="card-chef' + (gendarme ? ' gendarme' : '') + ' org-card" role="button" tabindex="0" data-mid="' + escHtml(p._id) + '" data-search="' + search + '" aria-label="Fiche de ' + escHtml(p.nom) + '">' +
    milAvatar(p, 'chef-avatar') +
    '<div><div class="chef-name">' + escHtml(p.nom) + '</div>' +
    '<span class="chef-tag ' + (gendarme ? 'tag-gendarme' : 'tag-retraite') + '">' + (gendarme ? 'Gendarmerie' : 'Retraite') + '</span></div>' +
    '</div>';
}

function renderMilitaireCorps() {
  var cont = document.getElementById('corps-militaire-container');
  if (!cont) return;

  var byTier = function(t) { return DB.militaireCorps.filter(function(p) { return p.tier === t; }); };
  var autorite    = byTier('autorite-supreme')[0];
  var respForces  = byTier('responsable-forces')[0];
  var intendance  = byTier('intendance').concat(byTier('supervision'));
  var brigades    = byTier('brigade-1er-cycle').concat(byTier('brigade-2nd-cycle'));
  var retraites   = byTier('chef-retraite');
  var gendarmes   = byTier('chef-gendarme');

  if (!DB.militaireCorps.length) {
    cont.innerHTML = '<div class="empty"><span>🛡️</span><strong>Organigramme non encore publié</strong><small>Les membres du corps militaire apparaîtront ici dès leur publication.</small></div>';
    return;
  }

  var levels = [], link = '<div class="org-link" aria-hidden="true"></div>';
  function row(list, kind) { return '<div class="org-row' + (list.length > 1 && list.length <= 4 ? ' tree' : '') + '">' + list.map(function(p) { return corpsNode(p, kind); }).join('') + '</div>'; }
  if (autorite)   levels.push({ id: 'org-n1', lbl: 'Autorité suprême', html: row([autorite], 'big') });
  if (respForces) levels.push({ id: 'org-n2', lbl: 'Responsable des forces', html: row([respForces], 'big') });
  if (intendance.length) levels.push({ id: 'org-n3', lbl: 'Intendance et supervision', html: row(intendance, 'med') });
  if (brigades.length)   levels.push({ id: 'org-n4', lbl: 'Brigades', html: row(brigades, 'med') });

  var html = '<div class="org-tools"><label class="mp-search"><i class="fas fa-magnifying-glass" aria-hidden="true"></i>' +
    '<input type="search" id="org-q" placeholder="Rechercher un membre (nom, grade, fonction)…" aria-label="Rechercher un membre de l’organigramme" oninput="milOrgSearch(this.value)"></label>' +
    '<span id="org-count" class="org-count" role="status" aria-live="polite"></span>' +
    '<nav class="mp-chips" aria-label="Accès rapide aux niveaux">' +
    levels.map(function(l) { return '<button type="button" class="mp-chip" onclick="document.getElementById(\'' + l.id + '\').scrollIntoView({behavior:\'smooth\',block:\'center\'})">' + l.lbl + '</button>'; }).join('') +
    ((retraites.length || gendarmes.length) ? '<button type="button" class="mp-chip" onclick="document.getElementById(\'org-n5\').scrollIntoView({behavior:\'smooth\',block:\'start\'})">Chefs de classe</button>' : '') +
    '</nav></div><div class="org-tree">';
  html += levels.map(function(l, i) { return (i ? link : '') + '<section class="org-level" id="' + l.id + '" aria-label="' + l.lbl + '">' + l.html + '</section>'; }).join('');

  if (retraites.length || gendarmes.length) {
    html += (levels.length ? link : '') + '<section class="org-level org-chefs" id="org-n5" aria-label="Chefs de classe">' +
      '<div class="chapter"><h2>Chefs de Classe — Surveillants &amp; Encadrants</h2><div class="chapter-line"></div></div>' +
      '<p class="org-intro">Les chefs de classe assurent la présence, la discipline et l\'encadrement quotidien des élèves dans les classes et lors des déplacements.</p>';
    if (retraites.length) {
      html += '<div class="group-label"><span class="group-icon">🎗️</span><h3>Militaires en Retraite</h3><div class="gline"></div></div>' +
        '<div class="chefs-grid">' + retraites.map(function(p) { return chefCard(p, false); }).join('') + '</div>';
    }
    if (gendarmes.length) {
      html += '<div class="group-label" style="margin-top:40px"><span class="group-icon">🛡️</span><h3>Gendarmes en Activité</h3><div class="gline"></div></div>' +
        '<div class="chefs-grid">' + gendarmes.map(function(p) { return chefCard(p, true); }).join('') + '</div>';
    }
    html += '</section>';
  }
  html += '</div>';

  cont.innerHTML = html;
  setTimeout(initReveal, 50);
}
