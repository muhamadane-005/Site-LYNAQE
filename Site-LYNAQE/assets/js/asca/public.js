/* ═══════════════════════════════════════════
   ASCA PUBLIC — accessible sans connexion.
   Règles : seuls des contenus publiés ET validés sont lus (les règles Firestore l'imposent aussi) ;
   aucune information personnelle, note individuelle, conversation ou donnée administrative.
   Aucune donnée fictive : tant que rien n'est publié, un état vide honnête s'affiche.
═══════════════════════════════════════════ */
(function () {
  var A = window.ASCA;
  var esc = A.esc;
  var SECTIONS = A.Routes.PUBLIC_SECTIONS;

  var OBJECTIFS = [
    'Promouvoir le civisme.', 'Améliorer la propreté de l’établissement.', 'Développer la discipline.',
    'Encourager la responsabilité collective.', 'Valoriser les initiatives des élèves.', 'Améliorer le cadre scolaire.',
    'Développer l’engagement citoyen.', 'Encourager l’excellence comportementale.'
  ];

  function empty(icon, title, note) {
    return '<div class="asca-empty"><i class="fas ' + icon + '"></i><strong>' + esc(title) + '</strong>' + (note ? '<small>' + esc(note) + '</small>' : '') + '</div>';
  }
  function emptyFor(res, label) {
    if (!res.ok) return empty('fa-circle-info', label + ' : contenu momentanément indisponible', 'Réessayez plus tard.');
    return empty('fa-seedling', 'Aucun contenu publié pour le moment', 'Les ' + label.toLowerCase() + ' validées apparaîtront ici.');
  }

  function sortByDateDesc(arr, key) {
    return arr.slice().sort(function (a, b) {
      var x = a[key] && a[key].toMillis ? a[key].toMillis() : 0, y = b[key] && b[key].toMillis ? b[key].toMillis() : 0;
      return y - x;
    });
  }

  var STATUT = { proposee: 'Proposée', etude: 'En étude', acceptee: 'Acceptée', preparation: 'En préparation', cours: 'En cours', realisee: 'Réalisée', refusee: 'Refusée', suspendue: 'Suspendue' };

  var RENDER = {
    presentation: async function () {
      return '<div class="asca-prose">' +
        '<h2>Le programme ASCA LYNAQE</h2>' +
        '<p class="asca-lead">« La citoyenneté s’organise, l’excellence se construit. »</p>' +
        '<p><strong>ASCA</strong> — Classe Ambassadrice de la Semaine à la Citoyenneté Active — concerne les élèves du collège et du lycée du LYNAQE.</p>' +
        '<p>Chaque semaine, une classe est désignée comme <strong>classe ambassadrice</strong>. Elle reçoit des responsabilités particulières et participe activement à la promotion des valeurs citoyennes. Parallèlement, toutes les classes participent aux évaluations communes.</p>' +
        '<h3>Nos objectifs</h3><ul class="asca-checks">' + OBJECTIFS.map(function (o) { return '<li><i class="fas fa-check"></i> ' + esc(o) + '</li>'; }).join('') + '</ul>' +
        '</div>';
    },

    'classe-ambassadrice': async function () {
      // Désignations de la plateforme (publiées) pour la semaine en cours ; à défaut, la donnée existante du site (config/asca).
      var week = A.Scoring.weekId(new Date()), r = await A.fetchPublished(A.COL.AMBASSADORS, { where: [['weekId', '==', week]] });
      if (r.docs.length) {
        return '<h2>Classe ambassadrice actuelle</h2><div class="asca-amb-grid">' + r.docs.sort(function (a, b) { return String(a.cycle).localeCompare(b.cycle); }).map(function (d) {
          return '<div class="asca-amb set"><div class="asca-amb-l">' + esc(d.cycle === 'lycee' ? 'Lycée' : 'Collège') + '</div><div class="asca-amb-v"><i class="fas fa-award"></i> ' + esc(d.classeNom) + '</div><div class="asca-amb-s">' + esc(A.Scoring.weekId(new Date())) + '</div></div>';
        }).join('') + '</div>';
      }
      var cur = (typeof DB !== 'undefined' && DB.asca) ? DB.asca.current : null;
      if (!cur) return '<h2>Classe ambassadrice actuelle</h2>' + empty('fa-award', 'Aucune classe ambassadrice désignée', 'La classe de la semaine sera affichée ici.');
      return '<h2>Classe ambassadrice actuelle</h2>' +
        '<div class="asca-hero-card"><div class="asca-hero-badge"><i class="fas fa-award"></i></div><div>' +
        '<div class="asca-hero-title">' + esc(cur.classe) + '</div>' +
        '<div class="asca-hero-sub"><i class="fas fa-calendar-week"></i> ' + esc(cur.semaine) + '</div></div></div>' +
        '<p class="asca-note">Le rapport de la semaine est disponible sur la <a href="#/pages/asca">page ASCA du site</a>.</p>';
    },

    actualites: async function () {
      var r = await A.fetchPublished(A.COL.NEWS);
      var docs = sortByDateDesc(r.docs, 'publishedAt');
      return '<h2>Actualités ASCA</h2>' + (docs.length ? '<div class="asca-list">' + docs.map(function (n) {
        return '<article class="asca-item"><div class="asca-item-date">' + esc(A.fmtDate(n.publishedAt)) + '</div>' +
          '<h3>' + esc(n.title) + '</h3><p>' + esc(n.excerpt || n.body || '') + '</p></article>';
      }).join('') + '</div>' : emptyFor(r, 'Actualités'));
    },

    activites: async function () {
      var r = await A.fetchPublished(A.COL.ACTIVITIES);
      var docs = sortByDateDesc(r.docs, 'date');
      return '<h2>Activités réalisées</h2>' + (docs.length ? '<div class="asca-list">' + docs.map(function (a) {
        return '<article class="asca-item"><div class="asca-item-date">' + esc(A.fmtDate(a.date)) + '</div>' +
          '<h3>' + esc(a.title) + '</h3><p>' + esc(a.description || '') + '</p></article>';
      }).join('') + '</div>' : emptyFor(r, 'Activités'));
    },

    initiatives: async function () {
      var r = await A.fetchPublished(A.COL.INITIATIVES);
      var docs = sortByDateDesc(r.docs, 'publishedAt');
      return '<h2>Initiatives citoyennes</h2>' + (docs.length ? '<div class="asca-list">' + docs.map(function (i) {
        return '<article class="asca-item"><span class="asca-chip">' + esc(STATUT[i.status] || '') + '</span>' +
          '<h3>' + esc(i.title) + '</h3><p>' + esc(i.objective || i.description || '') + '</p>' +
          (i.results ? '<p class="asca-note"><strong>Résultats :</strong> ' + esc(i.results) + '</p>' : '') + '</article>';
      }).join('') + '</div>' : emptyFor(r, 'Initiatives'));
    },

    galerie: async function () {
      // Public ET consentement vérifié (photographies d'élèves mineurs) : les deux conditions sont exigées par la règle serveur.
      var r = await A.fetchPublished(A.COL.MEDIA, { where: [['consentVerified', '==', true], ['validated', '==', true]], limit: 60 });
      // Une fiche n'est lue que si elle est validée, au consentement vérifié et publiée (règles serveur).
      var docs = sortByDateDesc(r.docs.filter(function (m) { return A.safeUrl(m.url); }), 'publishedAt');
      function fig(m) {
        var u = esc(A.safeUrl(m.url));
        return '<figure>' + (m.type === 'video'
          ? '<video src="' + u + '" controls preload="metadata" playsinline></video>'
          : '<img src="' + u + '" alt="' + esc(m.caption || m.title || 'Photographie ASCA') + '" loading="lazy" decoding="async">') +
          (m.caption ? '<figcaption>' + esc(m.caption) + '</figcaption>' : '') + '</figure>';
      }
      var groups = {}, order = [];
      docs.forEach(function (m) { var k = m.albumTitle || ''; if (!groups[k]) { groups[k] = []; order.push(k); } groups[k].push(m); });
      order.sort(function (a, b) { return (a === '') - (b === '') || a.localeCompare(b, 'fr'); }); // les médias sans album en dernier
      return '<h2>Galerie publique</h2>' + (docs.length ? order.map(function (k) {
        return (order.length > 1 || k ? '<h3>' + esc(k || 'Autres médias') + '</h3>' : '') + '<div class="asca-gallery">' + groups[k].map(fig).join('') + '</div>';
      }).join('') : emptyFor(r, 'Médias'));
    },

    historique: async function () {
      // Désignations de la plateforme (publiées) ; à défaut, l'historique existant du site (config/asca).
      var ds = await A.fetchPublished(A.COL.AMBASSADORS, { limit: 400 });
      if (ds.docs.length) {
        var rows = ds.docs.slice().sort(function (a, b) { return String(b.weekId).localeCompare(a.weekId) || String(a.cycle).localeCompare(b.cycle); });
        return '<h2>Historique des classes ambassadrices</h2><div class="asca-history">' + rows.map(function (d) {
          return '<div class="asca-history-row"><span><i class="fas fa-calendar-check"></i> ' + esc(d.weekId) + ' · ' + esc(d.cycle === 'lycee' ? 'Lycée' : 'Collège') + '</span><strong>' + esc(d.classeNom) + '</strong></div>';
        }).join('') + '</div>';
      }
      var arc = (typeof DB !== 'undefined' && DB.asca && DB.asca.archives) ? DB.asca.archives : [];
      return '<h2>Historique des classes ambassadrices</h2>' + (arc.length
        ? '<div class="asca-history">' + arc.map(function (a) {
            return '<div class="asca-history-row"><span><i class="fas fa-calendar-check"></i> ' + esc(a.semaine) + '</span><strong>' + esc(a.classe) + '</strong></div>';
          }).join('') + '</div>'
        : empty('fa-clock-rotate-left', 'Aucun historique pour le moment', 'Les classes ambassadrices passées apparaîtront ici.'));
    },

    classements: async function () {
      var r = await A.fetchPublished(A.COL.RANKINGS, { limit: 12 });
      var docs = sortByDateDesc(r.docs, 'publishedAt');
      var latest = docs[0];
      if (!latest || !Array.isArray(latest.rows) || !latest.rows.length) {
        return '<h2>Classements</h2>' + emptyFor(r, 'Classements');
      }
      // Seules des données agrégées par classe sont exposées (jamais de note individuelle).
      return '<h2>Classements</h2><p class="asca-note">' + esc(latest.period || '') + '</p>' +
        '<div class="asca-table-wrap"><table class="asca-table"><thead><tr><th>Rang</th><th>Classe</th><th>Cycle</th><th>Moyenne</th><th>Journées évaluées</th></tr></thead><tbody>' +
        latest.rows.map(function (x) {
          return '<tr><td><strong>' + esc(x.rank) + '</strong></td><td>' + esc(x.classe) + '</td><td>' + esc(x.cycle || '') + '</td><td>' + esc(x.average) + '</td><td>' + esc(x.days || '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
    }
  };

  var seq = 0; // jeton : un chargement lent d'une section ne doit jamais écraser la section choisie ensuite

  A.Public = {
    render: async function (sectionId) {
      var root = document.getElementById('asca-public'); if (!root) return;
      var mine = ++seq;
      var id = RENDER[sectionId] ? sectionId : SECTIONS[0].id;
      var nav = '<nav class="asca-tabs" aria-label="Sections ASCA Public">' + SECTIONS.map(function (s) {
        return '<a href="#/espace/asca/public/' + s.id + '"' + (s.id === id ? ' class="active" aria-current="page"' : '') + '><i class="fas ' + s.icon + '"></i> ' + esc(s.label) + '</a>';
      }).join('') + '</nav>';
      root.innerHTML = nav + '<div class="asca-body" id="asca-public-body" aria-busy="true"><div class="asca-loading"><i class="fas fa-spinner fa-spin"></i> Chargement…</div></div>';
      var html;
      try { html = await RENDER[id](); }
      catch (e) { console.warn('ASCA Public : erreur de rendu', e); html = empty('fa-triangle-exclamation', 'Une erreur est survenue', 'Réessayez plus tard.'); }
      var body = document.getElementById('asca-public-body');
      // On n'écrit que si l'utilisateur n'a pas changé de section pendant le chargement.
      if (body && mine === seq && A.state.zone === 'public') { body.innerHTML = html; body.setAttribute('aria-busy', 'false'); }
    }
  };
})();
