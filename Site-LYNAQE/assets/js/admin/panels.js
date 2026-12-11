/* ═══════════════════════════════════════════
   ADMIN — Panneaux et formulaires
═══════════════════════════════════════════ */

var JOURS        = ['Lundi','Mardi','Mercredi','Jeudi','Vendredi','Samedi','Dimanche'];
var MATS         = ['Mathématiques','SVT','Français','Histoire-Géo','Anglais','Physiques','Chimie','Géographie','Histoire','Education Civique','Citoyenneté et droite de l\homme','Philosophie','Espagnol','Arabe','Education Physique et Sportive','Autre'];
var CONCOURS     = ["Concours général","Olympiade Francophonie de Mathématique","Olympiade International de l'IA","Miss Maths","Miss Science","Autre"];
var DISTINCTIONS  = ["Premier Prix","Deuxième Prix","Troisième Prix","Première accessite","Deuxième accessite","Médaille d'or","Médaille d'argent","Médaille de bronze","Mention","Diplôme","Autre"];
var MATIERES_PALM = ["Mathématiques","SVT","Histoire","Français","Anglais","Physique","Géographie","Philosophie","Chimie","Education Civique et Citoyenneté","Education Physique et Sportive","Arabe","Espagnol","Informatique","Autre"];
var NIVEAUX_PALM  = ["Niveau International","Niveau National","Niveau Régional","Niveau Local"];

var currentPanelId = null;

function openPanel(id, el) {
  currentPanelId = id;
  document.querySelectorAll('.sb-link').forEach(function(l) { l.classList.remove('active'); });
  if (el) el.classList.add('active');
  document.getElementById('adm-main').innerHTML = buildPanel(id);
  if (typeof afterOpenExoPanel === 'function') afterOpenExoPanel(id);   // module « Exercices et devoirs » : chargement des données
  if (typeof afterOpenComptesPanel === 'function') afterOpenComptesPanel(id);   // comptes (identifiant + PIN) : chargement des données
  if (typeof afterOpenMilPanel === 'function') afterOpenMilPanel(id);   // contenus militaires : chargement des brouillons et publications

  if (id === 'contacts-list' && typeof loadContactsAdmin === 'function') {
    loadContactsAdmin().then(function() {
      if (currentPanelId === 'contacts-list') document.getElementById('adm-main').innerHTML = buildPanel('contacts-list');
    });
  }
  // Ces panneaux permettent de lier un membre à son compte élève : la liste doit être à jour.
  if (['gtd-manage', 'gosco-admin', 'join-requests-admin'].indexOf(id) !== -1 && typeof loadElevesAdmin === 'function') {
    loadElevesAdmin().then(function() {
      if (currentPanelId === id) document.getElementById('adm-main').innerHTML = buildPanel(id);
    });
  }
  if (id === 'join-requests-admin' && typeof loadJoinRequestsAdmin === 'function') {
    // Recharge aussi gosco (pas seulement les demandes) : une demande peut viser une
    // configuration GOSCO mise à jour après la connexion de l'admin.
    Promise.all([loadJoinRequestsAdmin(), typeof loadFromFirestore === 'function' ? loadFromFirestore() : null]).then(function() {
      if (currentPanelId === 'join-requests-admin') document.getElementById('adm-main').innerHTML = buildPanel('join-requests-admin');
    });
  }
}

function buildPanel(id) {

  /* ── Gestion des comptes (identifiant + PIN) : élèves, professeurs, responsables, journal, paramètres de sécurité ── */
  if (typeof buildComptesPanel === 'function') { var _cp = buildComptesPanel(id); if (_cp !== null && _cp !== undefined) return _cp; }

  /* ── Page Militaire : chants, traditions et valeurs, cérémonies et événements, galerie (militaire-admin.js) ── */
  if (typeof buildMilPanel === 'function') { var _mp = buildMilPanel(id); if (_mp !== null && _mp !== undefined) return _mp; }

  /* ── Module « Exercices et devoirs » (professeur) + comptes professeurs et niveaux/séries (Super Admin) ── */
  if (typeof buildExoPanel === 'function') { var _xp = buildExoPanel(id); if (_xp !== null && _xp !== undefined) return _xp; }

  /* ── Vue d'ensemble ── */
  if (id === 'overview') {
    return '<div class="p-title">Vue d\'ensemble</div><div class="p-sub">Tableau de bord — LYNAQE Kaffrine</div>' +
      '<div class="p-stats">' +
      '<div class="p-stat"><div class="p-stat-n">' + DB.lecons.length   + '</div><div class="p-stat-l">Leçons</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + DB.albums.length   + '</div><div class="p-stat-l">Albums</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + (DB.asca.archives.length + (DB.asca.current ? 1 : 0)) + '</div><div class="p-stat-l">ASCA</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + DB.gtdGroupes.length + '</div><div class="p-stat-l">GTD</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + DB.palmares.length  + '</div><div class="p-stat-l">Palmarès</div></div>' +
      '<div class="p-stat"><div class="p-stat-n">' + DB.journal.numeros.length + '</div><div class="p-stat-l">Journal</div></div>' +
      '</div>' +
      '<div class="p-sec">Accès rapide</div>' +
      '<div class="p-quick">' +
      '<div class="p-qcard" onclick="openPanel(\'palmares-admin\',null)"><i class="fas fa-trophy" style="color:var(--gold)"></i><div class="qt">Palmarès</div><div class="qs">' + DB.palmares.length + ' distinction(s)</div></div>' +
      '<div class="p-qcard" onclick="openPanel(\'journal-admin\',null)"><i class="fas fa-newspaper" style="color:var(--blue)"></i><div class="qt">Journal scolaire</div><div class="qs">' + DB.journal.numeros.length + ' numéro(s)</div></div>' +
      '<div class="p-qcard" onclick="openPanel(\'boite-admin\',null)"><i class="fas fa-lightbulb" style="color:var(--gold)"></i><div class="qt">Boîte à idées</div><div class="qs">Statut : ' + (DB.boiteIdees.ouverte ? '<span style="color:var(--green)">Ouverte</span>' : '<span style="color:var(--red)">Fermée</span>') + '</div></div>' +
      '<div class="p-qcard" onclick="openPanel(\'gtd-manage\',null)"><i class="fas fa-microscope" style="color:var(--blue)"></i><div class="qt">Gérer les GTD</div><div class="qs">' + DB.gtdGroupes.length + ' groupe(s)</div></div>' +
      '</div>';
  }

  /* ── Paramètres du site (config/site — source unique) ── */
  if (id === 'site-config') {
    var c = DB.siteConfig, r = c.reseaux || {};
    return '<div class="p-title">Paramètres du site</div>' +
      '<div class="p-sub">Source unique des coordonnées et de l\'identité affichées sur tout le site public (topbar, pied de page, page Contact)</div>' +
      '<div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Signification (sous-titre du logo)</label><input id="f-site-sign" value="' + escHtml(c.signification) + '"></div>' +
      '<div class="pf-fg"><label>Devise / slogan</label><input id="f-site-devise" value="' + escHtml(c.devise || '') + '" placeholder="À définir"></div></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Téléphone</label><input id="f-site-tel" value="' + escHtml(c.telephone) + '"></div>' +
      '<div class="pf-fg"><label>E-mail</label><input id="f-site-email" value="' + escHtml(c.email) + '"></div></div>' +
      '<div class="pf-fg"><label>Adresse</label><input id="f-site-adresse" value="' + escHtml(c.adresse) + '"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Année de création</label><input id="f-site-anneec" value="' + escHtml(c.anneeCreation) + '"></div>' +
      '<div class="pf-fg"><label>Année scolaire</label><input id="f-site-anneesc" value="' + escHtml(c.anneeScolaire) + '"></div></div>' +
      '<div class="p-sec" style="font-size:12px">Réseaux sociaux</div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Instagram</label><input id="f-site-instagram" value="' + escHtml(r.instagram || '') + '"></div>' +
      '<div class="pf-fg"><label>TikTok</label><input id="f-site-tiktok" value="' + escHtml(r.tiktok || '') + '"></div></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>YouTube</label><input id="f-site-youtube" value="' + escHtml(r.youtube || '') + '"></div>' +
      '<div class="pf-fg"><label>Facebook</label><input id="f-site-facebook" value="' + escHtml(r.facebook || '') + '"></div></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="saveSiteConfig()"><i class="fas fa-floppy-disk"></i> Enregistrer</button></div>' +
      '</div>' +

      '<div class="p-sec">Diapositives du slider (page d\'accueil)</div>' +
      (c.slides && c.slides.length
        ? c.slides.map(function(s, i) {
            return '<div class="pub-row"><div><strong>' + escHtml(s.title || '(sans titre)') + '</strong><br>' +
              '<small>' + escHtml(s.label || '') + ' · ' + escHtml(s.img || '') + '</small></div>' +
              '<button class="btn-d" onclick="delSlide(' + i + ')"><i class="fas fa-trash"></i></button></div>';
          }).join('')
        : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune diapositive — le slider sera vide.</div>') +
      '<div class="p-form" style="margin-top:12px">' +
      '<div class="pf-fg"><label>Image (chemin, ex : assets/img/mon-image.jpg)</label><input id="f-sl-img" placeholder="assets/img/…"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Badge (petit texte du haut)</label><input id="f-sl-label" placeholder="Ex: Excellence Scientifique"></div>' +
      '<div class="pf-fg"><label>Icône Font Awesome (optionnel)</label><input id="f-sl-icon" placeholder="Ex: fas fa-flask" value="fas fa-star"></div></div>' +
      '<div class="pf-fg"><label>Titre</label><input id="f-sl-title" placeholder="Ex: Laboratoires de pointe"></div>' +
      '<div class="pf-fg"><label>Sous-titre</label><input id="f-sl-sub" placeholder="Ex: Des équipements modernes au service de la science"></div>' +
      '<div class="p-alert pa-info" style="margin:8px 0"><i class="fas fa-circle-info"></i> L\'image doit déjà exister dans <code>assets/img/</code> du projet (pas d\'upload ici).</div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addSlide()"><i class="fas fa-plus"></i> Ajouter la diapositive</button></div>' +
      '</div>' +

      '<div class="p-sec">Nos partenaires (bandeau au-dessus du pied de page)</div>' +
      (c.partners && c.partners.length
        ? c.partners.map(function(p, i) {
            return '<div class="pub-row"><div><strong>' + escHtml(p.name || '(sans nom)') + '</strong> ' +
              (p.actif === false ? '<span style="color:var(--red);font-weight:700">· désactivé</span>' : '<span style="color:var(--green);font-weight:700">· actif</span>') + '<br>' +
              '<small>' + escHtml(p.logo || '') + '</small></div>' +
              '<div style="display:flex;gap:4px">' +
              '<button class="btn-s" style="padding:4px 8px" onclick="movePartner(' + i + ',-1)" title="Monter"' + (i === 0 ? ' disabled' : '') + '><i class="fas fa-arrow-up"></i></button>' +
              '<button class="btn-s" style="padding:4px 8px" onclick="movePartner(' + i + ',1)" title="Descendre"' + (i === c.partners.length - 1 ? ' disabled' : '') + '><i class="fas fa-arrow-down"></i></button>' +
              '<button class="btn-s" style="padding:4px 8px" onclick="togglePartnerActif(' + i + ')" title="' + (p.actif === false ? 'Activer' : 'Désactiver') + '"><i class="fas fa-power-off"></i></button>' +
              '<button class="btn-d" onclick="delPartner(' + i + ')"><i class="fas fa-trash"></i></button>' +
              '</div></div>';
          }).join('')
        : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun partenaire — le bandeau sera masqué sur le site.</div>') +
      '<div class="p-form" style="margin-top:12px">' +
      '<div class="pf-row"><div class="pf-fg"><label>Nom du partenaire</label><input id="f-pt-name" placeholder="Ex: Ministère de l\'Éducation Nationale"></div>' +
      '<div class="pf-fg"><label>Logo (chemin, ex : assets/img/mon-logo.png)</label><input id="f-pt-logo" placeholder="assets/img/…"></div></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Lien (optionnel)</label><input id="f-pt-url" placeholder="https://…"></div>' +
      '<div class="pf-fg"><label>Description (optionnelle, usage interne)</label><input id="f-pt-desc" placeholder="Ex: Partenaire institutionnel"></div></div>' +
      '<div class="p-alert pa-info" style="margin:8px 0"><i class="fas fa-circle-info"></i> Le logo est affiché de façon purement visuelle (non cliquable) dans le bandeau ; l\'image doit déjà exister dans <code>assets/img/</code>.</div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addPartner()"><i class="fas fa-plus"></i> Ajouter le partenaire</button></div>' +
      '</div>';
  }

  /* ── Chiffres clés (page d'accueil) ── */
  if (id === 'stats-admin') {
    var st = DB.stats;
    return '<div class="p-title">Chiffres clés</div><div class="p-sub">Affichés sur la page d\'accueil — texte libre, pas forcément des nombres</div>' +
      '<div class="p-form">' +
      '<div class="pf-fg"><label>Taux de réussite au baccalauréat</label><input id="f-st-bac" value="' + escHtml(st.bac) + '" placeholder="Ex: 92% ou À définir"></div>' +
      '<div class="pf-fg"><label>Prix au Concours général</label><input id="f-st-elv" value="' + escHtml(st.elv) + '" placeholder="Ex: 7 distinctions"></div>' +
      '<div class="pf-fg"><label>Taux de réussite au BFEM</label><input id="f-st-brs" value="' + escHtml(st.brs) + '" placeholder="Ex: 88% ou À définir"></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="saveStats()"><i class="fas fa-floppy-disk"></i> Enregistrer</button></div>' +
      '</div>';
  }

  /* ── Corps militaire (organigramme) ── */
  if (id === 'militaire-corps-admin') {
    window.__mcEditId = null;   // toute (ré)ouverture du panneau repart d'un formulaire vierge : « Ajouter » ne peut jamais écraser un membre laissé en modification
    var tierLbl = {
      'autorite-supreme': 'Autorité suprême', 'responsable-forces': 'Responsable des forces',
      'intendance': 'Intendance', 'supervision': 'Supervision',
      'brigade-1er-cycle': 'Brigade 1er cycle', 'brigade-2nd-cycle': 'Brigade 2nd cycle',
      'chef-retraite': 'Chef de classe (retraite)', 'chef-gendarme': 'Chef de classe (gendarme)'
    };
    var listH = DB.militaireCorps.length
      ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Nom</th><th>Grade</th><th>Groupe</th><th>Ordre</th><th></th></tr></thead><tbody>' +
        DB.militaireCorps.map(function(p) {
          return '<tr><td><strong>' + escHtml(p.nom) + '</strong></td><td>' + escHtml(p.grade || '—') + '</td>' +
            '<td>' + escHtml(tierLbl[p.tier] || p.tier) + '</td><td>' + (p.ordre != null ? p.ordre : '—') + '</td>' +
            '<td><div class="mad-acts"><button class="btn-s" onclick="editMilitaireCorps(\'' + p._id + '\')"><i class="fas fa-pen"></i> Modifier</button>' +
            '<button class="btn-d" onclick="delMilitaireCorps(\'' + p._id + '\')" aria-label="Supprimer"><i class="fas fa-trash"></i></button></div></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun membre publié.</div>' +
        (window.__militaireCorpsSeedAvailable
          ? '<div class="btn-row"><button class="btn-s" onclick="seedMilitaireCorps()"><i class="fas fa-rotate"></i> Importer les 20 membres actuellement affichés sur le site (une seule fois)</button></div>'
          : '');
    return '<div class="p-title">Corps militaire</div><div class="p-sub">' + DB.militaireCorps.length + ' membre(s) — organigramme de la page Militaire</div>' + listH +
      '<div class="p-sec" id="mc-form-title">Ajouter un membre</div><div class="p-form" id="mc-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Nom complet</label><input id="f-mc-nom" placeholder="Ex: Colonel Cheikhna Dieng"></div><div class="pf-fg"><label>Grade</label><input id="f-mc-grade" placeholder="Ex: Colonel"></div></div>' +
      '<div class="pf-fg"><label>Rôle / fonction</label><input id="f-mc-role" placeholder="Ex: Autorité Suprême de l\'Encadrement Militaire"></div>' +
      '<div class="pf-fg"><label>Description</label><textarea id="f-mc-desc" placeholder="Paragraphe descriptif (optionnel pour les chefs de classe)"></textarea></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Groupe (position dans l\'organigramme)</label><select id="f-mc-tier">' +
        Object.keys(tierLbl).map(function(t) { return '<option value="' + t + '">' + tierLbl[t] + '</option>'; }).join('') +
      '</select></div><div class="pf-fg"><label>Badge affiché</label><input id="f-mc-badge" placeholder="Ex: MILITAIRE, Intendance, 1er Cycle…"></div></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Couleur du badge</label><select id="f-mc-badgeclass"><option value="badge-gold">Or</option><option value="badge-silver">Argent</option><option value="badge-navy">Navy</option><option value="badge-teal">Teal</option></select></div>' +
      '<div class="pf-fg"><label>Ordre d\'affichage</label><input id="f-mc-ordre" type="number" value="' + (DB.militaireCorps.length + 1) + '"></div></div>' +
      '<div class="pf-fg"><label>Photo (chemin ou URL)</label><input id="f-mc-photo" placeholder="assets/img/… (Storage indisponible pour l\'instant)"></div>' +
      '<div class="btn-row"><button class="btn-p btn-kaki" id="mc-save" onclick="addMilitaireCorps()"><i class="fas fa-plus-circle"></i> Ajouter</button><button class="btn-s" id="mc-cancel" style="display:none" onclick="openPanel(\'militaire-corps-admin\', document.querySelector(\'.sb-link.active\'))">Annuler la modification</button></div></div>';
  }

  /* ── Photos galerie (grille "moderne") ── */
  if (id === 'photos-manage') {
    var catLbl = { solidarite: 'Solidarité & Dons', apercu: 'Aperçu LYNAQE', remises: 'Remises de Prix', sport: 'Sport', culture: 'Culture', vie: 'Vie Scolaire' };
    var listH2 = DB.galeriePhotos.length
      ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Titre</th><th>Catégorie</th><th>Ordre</th><th></th></tr></thead><tbody>' +
        DB.galeriePhotos.map(function(p) {
          return '<tr><td><strong>' + escHtml(p.title) + '</strong></td><td>' + escHtml(catLbl[p.cat] || p.cat) + '</td><td>' + (p.ordre != null ? p.ordre : '—') + '</td>' +
            '<td><button class="btn-d" onclick="delGaleriePhoto(\'' + p._id + '\')"><i class="fas fa-trash"></i></button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune photo publiée.</div>' +
        (window.__galeriePhotosSeedAvailable
          ? '<div class="btn-row"><button class="btn-s" onclick="seedGaleriePhotos()"><i class="fas fa-rotate"></i> Importer les 18 photos actuellement affichées sur le site (une seule fois)</button></div>'
          : '');
    return '<div class="p-title">Photos (grille galerie élève)</div><div class="p-sub">' + DB.galeriePhotos.length + ' photo(s)</div>' + listH2 +
      '<div class="p-sec">Ajouter une photo</div><div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Titre</label><input id="f-gp-title" placeholder="Ex: Cérémonie de remise des prix"></div><div class="pf-fg"><label>Catégorie</label><select id="f-gp-cat">' +
        Object.keys(catLbl).map(function(k) { return '<option value="' + k + '">' + catLbl[k] + '</option>'; }).join('') +
      '</select></div></div>' +
      '<div class="pf-fg"><label>Sous-titre</label><input id="f-gp-sub" placeholder="Ex: Excellence académique · LYNAQE Kaffrine"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Image (chemin ou URL)</label><input id="f-gp-img" placeholder="assets/img/… (Storage indisponible pour l\'instant)"></div><div class="pf-fg"><label>Ordre d\'affichage</label><input id="f-gp-ordre" type="number" value="' + (DB.galeriePhotos.length + 1) + '"></div></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addGaleriePhoto()"><i class="fas fa-plus-circle"></i> Ajouter</button></div></div>';
  }

  /* ── Palmarès ── */
  if (id === 'palmares-admin') {
    var listH = DB.palmares.length
      ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Élève</th><th>Concours</th><th>Matière</th><th>Distinction</th><th>Niveau</th><th>Année</th><th></th></tr></thead><tbody>' +
        DB.palmares.map(function(p) {
          return '<tr>' +
            '<td><strong>' + escHtml(p.nom) + '</strong>' + (p.classe ? '<br><small style="color:var(--sll)">' + escHtml(p.classe) + '</small>' : '') + '</td>' +
            '<td>' + escHtml(p.concours || '—') + '</td>' +
            '<td>' + escHtml(p.matiere  || '—') + '</td>' +
            '<td><span class="bdg bdg-b">' + escHtml(p.distinction) + '</span></td>' +
            '<td>' + escHtml(p.niveau   || '—') + '</td>' +
            '<td>' + escHtml(p.annee    || '—') + '</td>' +
            '<td><button class="btn-d" onclick="delPalmares(\'' + p._id + '\')"><i class="fas fa-trash"></i></button></td>' +
          '</tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucune distinction enregistrée.</div>';

    return '<div class="p-title">Palmarès</div>' +
      '<div class="p-sub">' + DB.palmares.length + ' distinction(s) publiée(s) ' +
      '<button class="btn-s" style="margin-left:15px; font-size:11px; padding:4px 10px; cursor:pointer" onclick="exportPalmaresPDF()"><i class="fas fa-file-pdf"></i> Exporter PDF</button></div>' +
      listH +
      '<div class="p-sec">Ajouter une distinction</div>' +
      '<div class="p-form">' +

        /* Ligne 1 : Nom + Classe */
        '<div class="pf-row">' +
          '<div class="pf-fg"><label>Nom complet de l\'élève <span style="color:var(--red)">*</span></label><input id="f-pnom" placeholder="Ex: Mouhamadane Fall"></div>' +
          '<div class="pf-fg"><label>Classe</label><input id="f-pcls" placeholder="Ex: Première S2"></div>' +
        '</div>' +

        /* Ligne 2 : Concours + Matière */
        '<div class="pf-row">' +
          '<div class="pf-fg"><label>Concours <span style="color:var(--red)">*</span></label><select id="f-pconc">' + CONCOURS.map(function(c) { return '<option>' + c + '</option>'; }).join('') + '</select></div>' +
          '<div class="pf-fg"><label>Matière / Discipline</label><select id="f-pmat">' + MATIERES_PALM.map(function(m) { return '<option>' + m + '</option>'; }).join('') + '</select></div>' +
        '</div>' +

        /* Ligne 3 : Distinction + Niveau */
        '<div class="pf-row">' +
          '<div class="pf-fg"><label>Distinction <span style="color:var(--red)">*</span></label><select id="f-pdist">' + DISTINCTIONS.map(function(d) { return '<option>' + d + '</option>'; }).join('') + '</select></div>' +
          '<div class="pf-fg"><label>Niveau</label><select id="f-pniv">' + NIVEAUX_PALM.map(function(n) { return '<option>' + n + '</option>'; }).join('') + '</select></div>' +
        '</div>' +

        /* Ligne 4 : Année + Photo */
        '<div class="pf-row">' +
          '<div class="pf-fg"><label>Année scolaire</label><input id="f-pannee" placeholder="Ex: 2025/2026"></div>' +
          '<div class="pf-fg"><label>Photo de l\'élève (URL — optionnel)</label><input id="f-pimg" placeholder="https://…"></div>' +
        '</div>' +

        '<div class="p-alert pa-info" style="margin-top:8px">' +
          '<i class="fas fa-circle-info"></i> ' +
          'Si une photo est fournie, elle remplacera l\'icône médaille sur la carte publique.' +
        '</div>' +

        '<div class="btn-row">' +
          '<button class="btn-p btn-gold" onclick="addPalmares()">' +
            '<i class="fas fa-trophy"></i> Ajouter au palmarès' +
          '</button>' +
        '</div>' +

      '</div>';
  }

  /* ── Journal ── */
  if (id === 'journal-admin') {
    var numH = DB.journal.numeros.length
      ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>N°</th><th>Titre</th><th>Date</th><th>PDF</th><th></th></tr></thead><tbody>' +
        DB.journal.numeros.map(function(n) {
          return '<tr><td>' + escHtml(n.numero || '') + '</td><td>' + escHtml(n.titre) + '</td><td>' + escHtml(n.date || '') + '</td>' +
            '<td>' + (n.pdfUrl ? '<a href="' + escHtml(n.pdfUrl) + '" target="_blank" style="color:var(--red);font-size:11px"><i class="fas fa-file-pdf"></i> PDF</a>' : '—') + '</td>' +
            '<td><button class="btn-d" onclick="delJournalNumero(\'' + n._id + '\')"><i class="fas fa-trash"></i></button></td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun numéro publié.</div>';
    var actH = DB.journal.actus.length
      ? DB.journal.actus.map(function(a, i) { return '<div class="pub-row"><div><strong>' + escHtml(a.titre) + '</strong><br><small>' + escHtml(a.desc || '') + '</small></div><button class="btn-d" onclick="delJournalActu(' + i + ')">Retirer</button></div>'; }).join('')
      : '';
    return '<div class="p-title">Journal scolaire</div><div class="p-sub">' + DB.journal.numeros.length + ' numéro(s) publié(s)</div>' + numH +
      '<div class="p-sec">Publier un numéro</div><div class="p-form" style="margin-bottom:20px">' +
      '<div class="pf-row"><div class="pf-fg"><label>Numéro</label><input id="f-jnum" placeholder="Ex: 1"></div><div class="pf-fg"><label>Date de parution</label><input id="f-jdate" placeholder="Ex: Juin 2025"></div></div>' +
      '<div class="pf-fg"><label>Titre du numéro</label><input id="f-jtit" placeholder="Ex: L\'excellence au quotidien"></div>' +
      '<div class="pf-fg"><label>Description</label><textarea id="f-jdesc" placeholder="Sommaire, thème principal…"></textarea></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Lien PDF (URL Drive, etc.)</label><input id="f-jpdf" placeholder="https://drive.google.com/…"></div><div class="pf-fg"><label>Image de couverture (URL)</label><input id="f-jimg" placeholder="https://… (optionnel)"></div></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addJournalNumero()"><i class="fas fa-rocket"></i> Publier ce numéro</button></div></div>' +
      '<div class="p-sec">Actualités du journal</div><div class="p-form">' + actH +
      '<div class="pf-row" style="margin-top:12px"><div class="pf-fg"><label>Titre</label><input id="f-jatit" placeholder="Ex: Atelier d\'écriture"></div><div class="pf-fg"><label>Tag</label><input id="f-jatag" placeholder="Ex: Atelier, Reportage…"></div></div>' +
      '<div class="pf-fg"><label>Description</label><input id="f-jadesc" placeholder="Courte description…"></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addJournalActu()"><i class="fas fa-plus"></i> Ajouter</button></div></div>';
  }

  /* ── GTD Manage ── */
  if (id === 'gtd-manage') {
    var listH = DB.gtdGroupes.length
      ? DB.gtdGroupes.map(function(g) {
          var matsG = (g.edt || []).map(function(e) { return e.jour.substring(0, 3) + ':' + e.mat.substring(0, 4); }).join(' | ');
          return '<div class="gtd-admin-card"><div><div class="gac-nom">' + g.nom + '</div>' +
            '<div class="gac-sub">Resp. : ' + g.respG + ' & ' + g.respF + ' · ' + (g.membres || []).length + ' membre(s) · ' + (g.rapports || []).length + ' rapport(s)</div>' +
            '<div class="gac-tags"><span class="gac-tag"><i class="fas fa-calendar"></i> ' + matsG + '</span></div></div>' +
            '<button class="btn-d" onclick="delGTD(\'' + g.id + '\')"><i class="fas fa-trash"></i> Supprimer</button></div>';
        }).join('')
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun groupe GTD créé.</div>';
    return '<div class="p-title">Gérer les groupes GTD</div><div class="p-sub">' + DB.gtdGroupes.length + ' groupe(s)</div>' + listH +
      '<div class="p-sec">Créer un nouveau groupe</div><div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Nom du groupe</label><input id="f-gnom" placeholder="Ex: GTD1"></div><div class="pf-fg" style="display:flex;flex-direction:column;justify-content:flex-end"><div class="p-alert pa-info" style="margin:0;font-size:11px"><i class="fas fa-info-circle"></i> Seuls le nom, les responsables et les membres sont visibles sur le site public.</div></div></div>' +
      '<div class="p-sec" style="font-size:12px;margin-top:6px">Emploi du temps</div>' +
      '<div id="edt-fields">' + buildEdtFields() + '</div>' +
      '<button type="button" onclick="addEdtRow()" style="font-size:12px;color:var(--blue);background:none;border:none;margin-bottom:14px;font-family:Poppins,sans-serif;padding:4px 0;display:flex;align-items:center;gap:6px"><i class="fas fa-plus-circle"></i> Ajouter un créneau</button>' +
      '<div class="pf-row"><div class="pf-fg"><label>Responsable garçon</label><input id="f-respg" placeholder="Ex: Mouhamadane Fall"></div><div class="pf-fg"><label>Responsable fille</label><input id="f-respf" placeholder="Ex: Fatimata Thiam"></div></div>' +
      '<div class="pf-fg"><label>Membres (6 max) — nom affiché publiquement, et compte élève optionnel pour « Mon GTD »</label><div class="member-inputs" id="member-inputs">' + buildMemberInputs() + '</div></div>' +
      '<div class="p-alert pa-info" style="margin-top:8px"><i class="fas fa-circle-info"></i> Le compte du responsable se crée depuis le panneau <strong>Élèves</strong> (Firebase Authentication + profil), pas ici. Pour qu\'un membre voie ce groupe dans « Mon GTD », liez-le à son compte élève ci-dessus.</div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addGTDGroupe()"><i class="fas fa-plus-circle"></i> Créer le groupe</button></div></div>';
  }

  /* ── Messages ── */
  if (id === 'messages') {
    return '<div class="p-title">Messages d\'accueil</div><div class="p-sub">Le Colonel apparaît en premier sur la page d\'accueil</div><div class="p-form">' +
      '<div class="p-sec" style="margin-top:0">Commandant (affiché en 1er)</div>' +
      '<div class="pf-fg"><label>Nom complet</label><input id="f-cnom" value="' + escHtml(DB.commandant.nom) + '"></div>' +
      '<div class="pf-fg"><label>Message</label><textarea id="f-cmsg">' + escHtml(DB.commandant.msg) + '</textarea></div>' +
      '<div class="p-sec">Directeur des études (affiché en 2ème)</div>' +
      '<div class="pf-fg"><label>Nom complet</label><input id="f-pnom" value="' + escHtml(DB.proviseur.nom) + '"></div>' +
      '<div class="pf-fg"><label>Message</label><textarea id="f-pmsg">' + escHtml(DB.proviseur.msg) + '</textarea></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="saveMessages()"><i class="fas fa-floppy-disk"></i> Enregistrer & publier</button></div></div>';
  }

  /* ── Albums list ── */
  if (id === 'albums-list') {
    return '<div class="p-title">Albums publiés</div><div class="p-sub">' + DB.albums.length + ' album(s)</div>' +
      (DB.albums.length
        ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Album</th><th>Date</th><th>Photos</th><th></th></tr></thead><tbody>' +
          DB.albums.map(function(a) { return '<tr><td>' + a.nom + '</td><td>' + a.date + '</td><td>' + a.nb + '</td><td><button class="btn-d" onclick="delAlbum(\'' + a._id + '\')"><i class="fas fa-trash"></i></button></td></tr>'; }).join('') + '</tbody></table></div>'
        : '<div class="p-alert pa-info">Aucun album.</div>');
  }

  /* ── Albums new ── */
  if (id === 'albums-new') {
    return '<div class="p-title">Publier un album</div><div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Nom de l\'album</label><input id="f-anom" placeholder="Ex: Levée des couleurs – Mai 2025"></div><div class="pf-fg"><label>Date</label><input id="f-adate" placeholder="Ex: Mai 2025"></div></div>' +
      '<div class="pf-fg"><label>Sélectionner les images <span style="color:var(--red)">*</span></label>' +
      '<div class="gal-upload-zone" id="gal-dropzone" onclick="document.getElementById(\'gal-input\').click()" ondragover="event.preventDefault();this.classList.add(\'drag\')" ondragleave="this.classList.remove(\'drag\')" ondrop="this.classList.remove(\'drag\');event.preventDefault();handleGalFiles(event.dataTransfer.files)">' +
      '<input type="file" id="gal-input" accept="image/*" multiple style="display:none" onchange="handleGalFiles(this.files)">' +
      '<i class="fas fa-cloud-arrow-up" style="font-size:36px;margin-bottom:12px;display:block;color:var(--bll)"></i>' +
      '<div style="font-size:14px;font-weight:700;margin-bottom:6px">Cliquez ou glissez vos images ici</div>' +
      '<div style="font-size:11px;color:var(--sll)">JPG, PNG, WebP · Plusieurs fichiers acceptés</div></div></div>' +
      '<div id="gal-preview-wrap" style="display:none;margin-top:14px">' +
      '<div style="font-size:12px;font-weight:700;color:var(--slate);margin-bottom:10px;text-transform:uppercase;letter-spacing:.5px"><i class="fas fa-images" style="margin-right:6px;color:var(--bll)"></i>Aperçu — <span id="gal-preview-count">0</span> image(s)</div>' +
      '<div id="gal-previews" class="gal-previews"></div>' +
      '<button type="button" style="font-size:12px;color:var(--red);background:none;border:none;font-family:Poppins,sans-serif;margin-top:8px;padding:4px 0;display:flex;align-items:center;gap:6px;cursor:pointer" onclick="clearGalFiles()"><i class="fas fa-xmark"></i> Tout effacer</button></div>' +
      '<div id="gal-progress-wrap" style="display:none;margin-top:16px"><div style="font-size:12px;font-weight:700;color:var(--slate);margin-bottom:6px"><i class="fas fa-spinner fa-spin" style="margin-right:6px;color:var(--bll)"></i><span id="gal-progress-txt">Envoi en cours…</span></div><div style="background:var(--border);border-radius:10px;height:6px;overflow:hidden"><div id="gal-progress-bar" style="height:100%;width:0%;background:linear-gradient(90deg,var(--blue),var(--bll));border-radius:10px;transition:width .3s"></div></div></div>' +
      '<div class="btn-row" style="margin-top:18px"><button class="btn-p" id="btn-publish-album" onclick="addAlbum()"><i class="fas fa-rocket"></i> Publier l\'album</button><button class="btn-s" onclick="openPanel(\'albums-list\',null)">Annuler</button></div></div>';
  }

  /* ── Leçons ── */
  if (id === 'lecons-list') {
    return '<div class="p-title">Leçons publiées</div><div class="p-sub">' + DB.lecons.length + ' leçon(s)</div>' +
      (DB.lecons.length
        ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Date</th><th>Thème</th><th>Titre</th><th>Élève</th><th></th></tr></thead><tbody>' +
          DB.lecons.map(function(l) { return '<tr><td>' + l.date + '</td><td><span class="bdg bdg-b">' + l.theme + '</span></td><td>' + l.titre.substring(0, 20) + '…</td><td>' + l.eleve + '</td><td><button class="btn-d" onclick="delLecon(\'' + l._id + '\')"><i class="fas fa-trash"></i></button></td></tr>'; }).join('') + '</tbody></table></div>'
        : '<div class="p-alert pa-info">Aucune leçon.</div>');
  }
  if (id === 'lecons-new') {
    return '<div class="p-title">Publier une leçon de vie</div><div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Date</label><input id="f-ldate" placeholder="Ex: Lundi 28 avril 2025"></div><div class="pf-fg"><label>Thème</label><select id="f-ltheme"><option>Citoyenneté</option><option>Respect</option><option>Résilience</option><option>Solidarité</option><option>Discipline</option></select></div></div>' +
      '<div class="pf-fg"><label>Titre de la leçon</label><input id="f-ltit" placeholder="Ex: L\'engagement civique…"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Élève</label><input id="f-lelv" placeholder="Prénom NOM"></div><div class="pf-fg"><label>Classe</label><input id="f-lcls" placeholder="Ex: Terminale S2"></div></div>' +
      '<div class="pf-fg"><label>Extrait / résumé</label><textarea id="f-lexc" placeholder="Résumé de la leçon…"></textarea></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Cette leçon a une vidéo ?</label><select id="f-lvid" onchange="toggleVideoUrl()"><option value="0">Non</option><option value="1">Oui</option></select></div><div class="pf-fg" id="f-vurl-wrap" style="display:none"><label>URL de la vidéo <span style="color:var(--red)">*</span></label><input id="f-vurl" placeholder="https://youtube.com/…"></div></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addLecon()"><i class="fas fa-rocket"></i> Publier la leçon</button></div></div>';
  }

  /* ── GTD rapports (responsable) ── */
  if (id === 'gtd-rapports-list') {
    var g = DB.gtdGroupes.find(function(x) { return x.id === cGtdId; });
    if (!g) return '<div class="p-alert pa-warn">Groupe introuvable.</div>';
    var raps = g.rapports || [];
    return '<div class="p-title">Rapports — ' + g.nom + '</div><div class="p-sub">' + raps.length + ' rapport(s)</div>' +
      (raps.length
        ? '<div class="p-tbl-wrap"><table class="p-tbl"><thead><tr><th>Date</th><th>Matière</th><th>Travail</th><th>Absents</th></tr></thead><tbody>' +
          raps.map(function(r) { return '<tr><td>' + r.date + '</td><td>' + r.mat + '</td><td>' + r.trav + '</td><td>' + r.abs + '</td></tr>'; }).join('') + '</tbody></table></div>'
        : '<div class="p-alert pa-info">Aucun rapport.</div>');
  }
  if (id === 'gtd-rapport-new') {
    var g = DB.gtdGroupes.find(function(x) { return x.id === cGtdId; });
    if (!g) return '<div class="p-alert pa-warn">Groupe introuvable.</div>';
    var matOpts = (g.edt && g.edt.length)
      ? g.edt.map(function(e) { return '<option>' + e.mat + '</option>'; }).join('')
      : MATS.map(function(m) { return '<option>' + m + '</option>'; }).join('');
    return '<div class="p-title">Déposer un rapport</div><div class="p-sub">' + g.nom + '</div><div class="p-form">' +
      '<div class="pf-row"><div class="pf-fg"><label>Date de la séance</label><input id="f-rdate" type="date"></div><div class="pf-fg"><label>Matière</label><select id="f-rmat">' + matOpts + '</select></div></div>' +
      '<div class="pf-fg"><label>Travail effectué</label><input id="f-rtrav" placeholder="Ex: Exercices chapitre 4…"></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Absents</label><input id="f-rabs" type="number" min="0" max="8" value="0"></div><div class="pf-fg"><label>Observations</label><input id="f-robs" placeholder="Points à revoir…"></div></div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addRapportGTD()"><i class="fas fa-rocket"></i> Soumettre</button></div></div>';
  }

  /* ── GOSCO ── */
  if (id === 'gosco-admin') {
    var projsH = (DB.gosco.projets.length || DB.gosco.actus.length)
      ? '<div class="p-sec">Publiés</div>' +
        DB.gosco.projets.map(function(p, i) { return '<div class="pub-row"><div><strong>' + p.titre + '</strong><br><small>' + p.desc.substring(0, 50) + '</small></div><button class="btn-d" onclick="delProjet(' + i + ')">Retirer</button></div>'; }).join('') +
        DB.gosco.actus.map(function(a, i)   { return '<div class="pub-row"><strong>' + a.date + '</strong> — ' + a.texte + ' <button class="btn-d" onclick="delActu(' + i + ')" style="margin-left:8px">Retirer</button></div>'; }).join('')
      : '';
    var membresH = DB.gosco.membres.length
      ? DB.gosco.membres.map(function(m, i) {
          return '<div class="pub-row"><div><strong>' + escHtml(m.nom) + '</strong><br><small>' + escHtml(m.role) + (m.classe ? ' — ' + escHtml(m.classe) : '') +
            (m.uid ? ' · <span style="color:var(--green)"><i class="fas fa-link"></i> compte lié</span>' : ' · <span style="color:var(--sll)">compte non lié</span>') + '</small></div>' +
            '<button class="btn-d" onclick="delGoscoMembre(' + i + ')">Retirer</button></div>';
        }).join('')
      : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun membre publié.</div>' +
        (window.__goscoMembresSeedAvailable
          ? '<button class="btn-s" style="margin-top:8px" onclick="seedGoscoMembres()"><i class="fas fa-rotate"></i> Importer les 7 membres actuellement affichés sur le site (une seule fois)</button>'
          : '');
    return '<div class="p-title">Gestion GOSCO</div>' +
      '<div class="p-sec" style="margin-top:0">Membres élus</div>' + membresH +
      '<div class="p-form" style="margin:12px 0 20px">' +
      '<div class="pf-row"><div class="pf-fg"><label>Nom</label><input id="f-gm-nom" placeholder="Ex: Baye Alé WADE"></div><div class="pf-fg"><label>Rôle</label><input id="f-gm-role" placeholder="Ex: Président"></div></div>' +
      '<div class="pf-row"><div class="pf-fg"><label>Classe</label><input id="f-gm-classe" placeholder="Ex: 5M1 A (optionnel)"></div>' +
      '<div class="pf-fg"><label>Compte élève lié (optionnel)</label><select id="f-gm-uid"><option value="">— Aucun (affichage seul, pas d\'accès Espace Élève) —</option>' + studentOptionsRaw() + '</select></div></div>' +
      '<div class="p-alert pa-info" style="margin:0 0 10px"><i class="fas fa-circle-info"></i> Lier un compte élève donne accès à « Communication du GOSCO » dans son Espace Élève, avec ce nom et ce rôle exacts.</div>' +
      '<div class="btn-row"><button class="btn-p" onclick="addGoscoMembre()"><i class="fas fa-plus"></i> Ajouter</button></div></div>' +
      '<div class="p-sec">Ajouter un projet</div>' +
      '<div class="p-form" style="margin-bottom:20px"><div class="pf-fg"><label>Titre</label><input id="f-ptit" placeholder="Ex: Journée citoyenne"></div><div class="pf-fg"><label>Description</label><textarea id="f-pdesc"></textarea></div><div class="btn-row"><button class="btn-p" onclick="addProjet()"><i class="fas fa-rocket"></i> Publier</button></div></div>' +
      '<div class="p-sec">Ajouter une actualité</div>' +
      '<div class="p-form" style="margin-bottom:20px"><div class="pf-row"><div class="pf-fg"><label>Date</label><input id="f-adt" placeholder="Ex: 10 mai"></div><div class="pf-fg"><label>Texte</label><input id="f-atxt" placeholder="Ex: Réunion mensuelle…"></div></div><div class="btn-row"><button class="btn-p" onclick="addActu()"><i class="fas fa-rocket"></i> Publier</button></div></div>' + projsH;
  }

  /* ── FAQ ── */
  if (id === 'faq-admin') {
    return '<div class="p-title">FAQ</div>' +
      DB.faq.map(function(f) { return '<div class="pub-row"><div><strong>' + f.q + '</strong><br><small>' + f.r.substring(0, 60) + '…</small></div><button class="btn-d" onclick="delFaq(\'' + f._id + '\')"><i class="fas fa-trash"></i></button></div>'; }).join('') +
      '<div class="p-sec">Ajouter</div><div class="p-form"><div class="pf-fg"><label>Question</label><input id="f-fq" placeholder="Ex: Comment s\'inscrire ?"></div><div class="pf-fg"><label>Réponse</label><textarea id="f-fr"></textarea></div><div class="btn-row"><button class="btn-p" onclick="addFaq()"><i class="fas fa-plus"></i> Ajouter</button></div></div>';
  }

  /* ── Militaire ── */
  if (id === 'militaire-admin') {
    return '<div class="p-title">Page Militaire</div><div class="p-sec" style="margin-top:0">Chiffres clés</div>' +
      '<div class="p-form" style="margin-bottom:20px">' +
      '<div class="pf-row"><div class="pf-fg"><label>Chefs de classe</label><input id="f-ms1" type="number" value="' + DB.militaire.stats.exercices + '"></div><div class="pf-fg"><label>Militaires en retraite</label><input id="f-ms2" type="number" value="' + DB.militaire.stats.heures + '"></div></div>' +
      '<div class="pf-fg"><label>Gendarmes en activités</label><input id="f-ms3" type="number" value="' + DB.militaire.stats.ceremonies + '"></div>' +
      '<div class="btn-row"><button class="btn-p btn-kaki" onclick="saveMilStats()"><i class="fas fa-floppy-disk"></i> Enregistrer</button></div></div>' +
      '<div class="p-sec">Agenda militaire</div>' +
      '<div class="p-form" style="margin-bottom:20px">' +
      '<div class="pf-row"><div class="pf-fg"><label>Date</label><input id="f-mdate" placeholder="Ex: 15 mai"></div><div class="pf-fg"><label>Titre</label><input id="f-mtit" placeholder="Ex: Exercice de manœuvres"></div></div>' +
      '<div class="pf-fg"><label>Description</label><input id="f-mdesc"></div>' +
      '<div class="btn-row"><button class="btn-p btn-kaki" onclick="addMilAgenda()"><i class="fas fa-rocket"></i> Ajouter</button></div></div>' +
      (DB.militaire.agenda.length
        ? '<div class="p-sec">Agenda publié</div>' +
          DB.militaire.agenda.map(function(e, i) { return '<div class="pub-row"><div><strong>' + e.date + ' — ' + e.tit + '</strong><br><small>' + e.desc + '</small></div><button class="btn-d" onclick="delMilAgenda(' + i + ')">Retirer</button></div>'; }).join('')
        : '');
  }

  /* ── Boîte à idées ── */
  if (id === 'boite-admin') {
    var st = DB.boiteIdees.ouverte;
    return '<div class="p-title">Boîte à idées</div><div class="p-form">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">' +
      '<div><div style="font-size:15px;font-weight:700;margin-bottom:4px">Statut actuel</div>' +
      '<div style="font-size:13px">La boîte est <strong style="color:' + (st ? 'var(--green)' : 'var(--red)') + '"> ' + (st ? 'ouverte' : 'fermée') + '</strong>.</div></div>' +
      '<button class="btn-toggle ' + (st ? 'closed' : 'open') + '" onclick="toggleBoite()"><i class="fas fa-' + (st ? 'lock' : 'lock-open') + '"></i> ' + (st ? 'Fermer' : 'Ouvrir') + '</button></div></div>';
  }

  /* ── Idées reçues ── */
  if (id === 'idees-list') {
    return '<div class="p-title">Idées reçues</div><div class="p-sub">' + DB.boiteIdees.idees.length + ' suggestion(s)</div>' +
      (DB.boiteIdees.idees.length
        ? DB.boiteIdees.idees.map(function(x) {
            return '<div class="idea-card"><div class="idea-meta"><span><i class="fas fa-calendar" style="margin-right:5px"></i>' + x.date + '</span><span><i class="fas fa-user" style="margin-right:5px"></i>' + x.cls + '</span></div><span class="idea-cat">' + x.cat + '</span><div class="idea-txt">' + x.txt + '</div></div>';
          }).join('')
        : '<div class="p-alert pa-info">Aucune idée reçue.</div>');
  }

  /* ── Messages de contact (formulaire public) ── */
  if (id === 'contacts-list') {
    var nonLus = DB.contacts.filter(function(c) { return !c.lu; }).length;
    return '<div class="p-title">Messages de contact</div><div class="p-sub">' + DB.contacts.length + ' message(s)' + (nonLus ? ' · <strong style="color:var(--red)">' + nonLus + ' non lu(s)</strong>' : '') + '</div>' +
      (DB.contacts.length
        ? DB.contacts.map(function(c) {
            return '<div class="idea-card" style="' + (c.lu ? '' : 'border-left:3px solid var(--red)') + '">' +
              '<div class="idea-meta"><span><i class="fas fa-calendar" style="margin-right:5px"></i>' + escHtml(c.date || '') + '</span><span><i class="fas fa-user" style="margin-right:5px"></i>' + escHtml(c.nom) + '</span></div>' +
              '<span class="idea-cat">' + escHtml(c.qualite || 'Visiteur') + '</span>' +
              '<div class="idea-txt">' + escHtml(c.message) + '</div>' +
              '<div class="btn-row" style="margin-top:10px">' +
                (c.lu
                  ? '<button class="btn-s" onclick="toggleContactLu(\'' + c._id + '\')"><i class="fas fa-envelope"></i> Marquer non lu</button>'
                  : '<button class="btn-p" onclick="toggleContactLu(\'' + c._id + '\')"><i class="fas fa-envelope-open"></i> Marquer lu</button>') +
                ' <button class="btn-d" onclick="delContactMsg(\'' + c._id + '\')"><i class="fas fa-trash"></i> Supprimer</button>' +
              '</div>' +
            '</div>';
          }).join('')
        : '<div class="p-alert pa-info"><i class="fas fa-circle-info"></i> Aucun message reçu.</div>');
  }

  /* ── Demandes d'adhésion (GOSCO) ── */
  if (id === 'join-requests-admin') {
    var reqs = DB.joinRequests || [];
    var pending = reqs.filter(function(r) { return r.status === 'pending'; });
    var processed = reqs.filter(function(r) { return r.status !== 'pending'; });

    var pendingH = pending.length
      ? pending.map(function(r) {
          var label = r.type === 'gosco' ? 'GOSCO' : 'Autre';
          return '<div class="idea-card">' +
            '<div class="idea-meta"><span><i class="fas fa-user" style="margin-right:5px"></i>' + escHtml(r.nom) + '</span><span><i class="fas fa-layer-group" style="margin-right:5px"></i>' + escHtml(label) + '</span></div>' +
            '<div class="pf-row" style="margin-top:8px"><div class="pf-fg"><label>Rôle à attribuer si approuvé</label><input id="f-jr-role-' + r._id + '" value="Membre"></div></div>' +
            '<div class="btn-row"><button class="btn-p" onclick="approveJoinRequest(\'' + r._id + '\')"><i class="fas fa-check"></i> Approuver</button> <button class="btn-d" onclick="rejectJoinRequest(\'' + r._id + '\')"><i class="fas fa-xmark"></i> Refuser</button></div>' +
          '</div>';
        }).join('')
      : '<div class="p-alert pa-ok"><i class="fas fa-check-circle"></i> Aucune demande en attente.</div>';

    var processedH = processed.length
      ? '<div class="p-sec">Historique</div>' + processed.map(function(r) {
          var label = r.type === 'gosco' ? 'GOSCO' : 'Autre';
          var ok = r.status === 'approved';
          return '<div class="pub-row"><div><strong>' + escHtml(r.nom) + '</strong> — ' + escHtml(label) +
            '<br><small style="color:' + (ok ? 'var(--green)' : 'var(--red)') + '">' + (ok ? 'Approuvée' : 'Refusée') + '</small></div></div>';
        }).join('')
      : '';

    return '<div class="p-title">Demandes d\'adhésion</div><div class="p-sub">' + pending.length + ' en attente · ' + reqs.length + ' au total</div>' + pendingH + processedH;
  }

  return '<div class="p-title">' + id + '</div>';
}

/* ── Helpers formulaires ── */
var edtCount = 1;

function buildEdtFields() {
  edtCount = 1;
  return '<div class="edt-admin-row" id="edt-row-0"><label>Créneau 1</label>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
    '<select id="edt-jour-0">' + JOURS.map(function(j) { return '<option>' + j + '</option>'; }).join('') + '</select>' +
    '<select id="edt-mat-0">'  + MATS.map(function(m)  { return '<option>' + m + '</option>'; }).join('') + '</select>' +
    '</div></div>';
}

function addEdtRow() {
  var c   = edtCount;
  var div = document.createElement('div');
  div.className = 'edt-admin-row'; div.id = 'edt-row-' + c;
  div.innerHTML = '<label>Créneau ' + (c + 1) + '</label>' +
    '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">' +
    '<select id="edt-jour-' + c + '">' + JOURS.map(function(j) { return '<option>' + j + '</option>'; }).join('') + '</select>' +
    '<select id="edt-mat-'  + c + '">' + MATS.map(function(m)  { return '<option>' + m + '</option>'; }).join('') + '</select>' +
    '</div>';
  document.getElementById('edt-fields').appendChild(div);
  edtCount++;
}

function buildMemberInputs() {
  var h = '';
  for (var i = 0; i < 6; i++) {
    h += '<div class="pf-row" style="margin-bottom:6px">' +
      '<input id="mbr-' + i + '" placeholder="Membre ' + (i + 1) + ' — nom (optionnel)">' +
      '<select id="mbr-uid-' + i + '"><option value="">— Compte élève lié (optionnel) —</option>' + studentOptionsRaw() + '</select>' +
      '</div>';
  }
  return h;
}

/* Options <option> pour tous les comptes élèves connus — utilisé pour lier un membre GTD/GOSCO à son compte */
function studentOptionsRaw() {
  return (DB.students || []).map(function(s) {
    var label = ((s.prenom || '') + ' ' + (s.nom || '')).trim() + (s.classe ? ' — ' + s.classe : '') || s.uid;
    return '<option value="' + s.uid + '">' + escHtml(label) + '</option>';
  }).join('');
}

function toggleVideoUrl() {
  var v = gv('f-lvid') === '1';
  var w = document.getElementById('f-vurl-wrap');
  if (w) w.style.display = v ? 'block' : 'none';
}

function toggleSerieField() {
  var w = document.getElementById('f-eserie-wrap');
  if (w) w.style.display = gv('f-eniveau') === 'Lycée' ? 'block' : 'none';
}
