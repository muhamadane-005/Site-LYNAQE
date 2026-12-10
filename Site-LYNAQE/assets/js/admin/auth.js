/* ═══════════════════════════════════════════
   ADMIN — Authentification (Sécurisée via Firebase Auth)
═══════════════════════════════════════════ */

var BASE_ROLES = {
  superadmin: {
    name: 'Super Admin', role: 'Administrateur général', badge: 'Super Admin',
    avStyle: 'background:linear-gradient(135deg,var(--blue),var(--bll));color:#fff',
    badgeStyle: 'background:linear-gradient(135deg,var(--blue),var(--bll));color:#fff',
    init: 'SA',
    menu: [
      { id: 'overview',            ico: 'fas fa-chart-pie',      lbl: 'Vue d\'ensemble'    },
      { id: 'site-config',         ico: 'fas fa-gear',           lbl: 'Paramètres du site' },
      { id: 'stats-admin',         ico: 'fas fa-chart-bar',      lbl: 'Chiffres clés'      },
      { id: 'eleves-manage',       ico: 'fas fa-user-graduate',  lbl: 'Élèves'             },
      { id: 'gtd-manage',          ico: 'fas fa-microscope',     lbl: 'Gérer les GTD'      },
      { id: 'messages',            ico: 'fas fa-pen-to-square',  lbl: 'Messages accueil'   },
      { id: 'palmares-admin',      ico: 'fas fa-trophy',         lbl: 'Palmarès'           },
      { id: 'journal-admin',       ico: 'fas fa-newspaper',      lbl: 'Journal scolaire'   },
      { id: 'gosco-admin',         ico: 'fas fa-university',     lbl: 'GOSCO'              },
      { id: 'faq-admin',           ico: 'fas fa-circle-question',lbl: 'FAQ'                },
      { id: 'militaire-admin',     ico: 'fas fa-shield-halved',  lbl: 'Militaire'          },
      { id: 'militaire-corps-admin', ico: 'fas fa-users-gear',   lbl: 'Corps militaire'    },
      { id: 'boite-admin',         ico: 'fas fa-lightbulb',      lbl: 'Boîte à idées'      },
      { id: 'idees-list',          ico: 'fas fa-list',           lbl: 'Idées reçues'       },
      { id: 'contacts-list',       ico: 'fas fa-envelope-open-text', lbl: 'Messages de contact' },
      { id: 'join-requests-admin', ico: 'fas fa-user-plus',      lbl: 'Demandes d\'adhésion' },
      { id: 'prof-manage',         ico: 'fas fa-chalkboard-user', lbl: 'Professeurs'        },
      { id: 'resp-manage',         ico: 'fas fa-user-gear',      lbl: 'Responsables et ASCA' },
      { id: 'scolarite-manage',    ico: 'fas fa-layer-group',    lbl: 'Niveaux, séries, classes' },
      { id: 'auth-journal',        ico: 'fas fa-clipboard-list', lbl: 'Journal de sécurité' },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  galerie: {
    name: 'Resp. Galerie', role: 'Responsable galerie', badge: 'Galerie',
    avStyle: 'background:rgba(8,145,178,.15);color:#0891b2',
    badgeStyle: 'background:rgba(8,145,178,.15);color:#0891b2',
    init: 'RG',
    menu: [
      { id: 'albums-list',   ico: 'fas fa-images',          lbl: 'Mes albums'       },
      { id: 'albums-new',    ico: 'fas fa-cloud-arrow-up',  lbl: 'Publier un album' },
      { id: 'photos-manage', ico: 'fas fa-camera-retro',    lbl: 'Photos (grille)'  },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  lecon: {
    name: 'Resp. Leçon', role: 'Responsable Leçon', badge: 'Leçon',
    avStyle: 'background:rgba(16,185,129,.15);color:#065f46',
    badgeStyle: 'background:rgba(16,185,129,.15);color:#065f46',
    init: 'RL',
    menu: [
      { id: 'lecons-list', ico: 'fas fa-list',        lbl: 'Leçons publiées'  },
      { id: 'lecons-new',  ico: 'fas fa-plus-circle', lbl: 'Nouvelle leçon'   },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  gtd: {
    name: 'Responsable GTD', role: 'Responsable de groupe', badge: 'GTD',
    avStyle: 'background:rgba(232,160,32,.18);color:#92400e',
    badgeStyle: 'background:rgba(232,160,32,.18);color:#92400e',
    init: 'G',
    menu: [
      { id: 'gtd-rapports-list',  ico: 'fas fa-list',        lbl: 'Nos rapports'     },
      { id: 'gtd-rapport-new',    ico: 'fas fa-plus-circle', lbl: 'Déposer un rapport' },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  // Professeur : exercices de classe, exercices GTD, banque personnelle, calendrier (module « Exercices et devoirs »)
  prof: {
    name: 'Professeur', role: 'Exercices et devoirs', badge: 'Professeur',
    avStyle: 'background:rgba(59,130,246,.18);color:#93c5fd',
    badgeStyle: 'background:rgba(59,130,246,.18);color:#93c5fd',
    init: 'P',
    menu: [
      { id: 'pr-dash',    ico: 'fas fa-gauge-high',     lbl: 'Tableau de bord'     },
      { id: 'pr-classes', ico: 'fas fa-people-roof',    lbl: 'Mes classes'         },
      { id: 'pr-edt',     ico: 'fas fa-clock',          lbl: 'Emploi du temps'     },
      { id: 'ex-classe', ico: 'fas fa-chalkboard',     lbl: 'Exercices de classe' },
      { id: 'ex-gtd',    ico: 'fas fa-microscope',     lbl: 'Exercices GTD'       },
      { id: 'ex-banque', ico: 'fas fa-box-archive',    lbl: 'Ma banque'           },
      { id: 'ex-cal',    ico: 'fas fa-calendar-days',  lbl: 'Calendrier et historique' },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  }
};

function getGtdRole(g) {
  if (!g) return BASE_ROLES.gtd;
  return {
    name: g.respG + ' & ' + g.respF, role: 'Responsables ' + g.nom, badge: g.nom,
    avStyle: 'background:rgba(232,160,32,.18);color:#92400e',
    badgeStyle: 'background:rgba(232,160,32,.18);color:#92400e',
    init: g.nom.replace('GTD', 'G'),
    menu: [
      { id: 'gtd-rapports-list',  ico: 'fas fa-list',        lbl: 'Nos rapports'     },
      { id: 'gtd-rapport-new',    ico: 'fas fa-plus-circle', lbl: 'Déposer un rapport' },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ],
    gtdId: g.id
  };
}

var cRole = null, cGtdId = null;

/* ── Session Persistence ── */
firebase.auth().onAuthStateChanged(async function(user) {
  if (user) {
    try {
      // PIN temporaire non encore remplacé : les règles de sécurité refusent toute lecture tant que le PIN personnel n'est pas choisi
      // (l'écran de changement obligatoire s'en charge, puis la session est rétablie). Inutile — et bruyant — de lire avant.
      var tk0 = await user.getIdTokenResult();
      if (tk0.claims && tk0.claims.pc) return;
      var doc = await db.collection('users').doc(user.uid).get();
      if (doc.exists) {
        var userData = doc.data();
        // IMPORTANT : recharger les données protégées (gtd, gosco, albums…) AVANT de
        // construire le tableau de bord. Sans ça, un admin qui se connecte sur une page tout
        // juste chargée hérite du chargement anonyme initial (souvent vide, faute de droits) et
        // des écrans comme "Demandes d'adhésion" affichent des données manquantes alors
        // qu'elles existent bien côté Firestore.
        await loadFromFirestore();
        window.CURRENT_USER_DOC = userData;   // nom et matières du professeur (module « Exercices et devoirs »)
        setupAdminDashboard(userData.role, userData.gtdId || null);
      } else {
        // IMPORTANT : ne JAMAIS déconnecter ici. Ce compte peut être un compte
        // élève pur (géré indépendamment par assets/js/pages/eleve.js via students/{uid}) :
        // le déconnecter de force casserait sa connexion à l'Espace Élève.
        console.warn('Utilisateur authentifié sans document users/{uid} — pas un compte admin (peut-être un compte élève).');
        document.getElementById('adm-dash').style.display = 'none';
        document.getElementById('adm-login').style.display = 'block';
        // Compte d'un autre espace (élève, ASCA…) : on le conduit automatiquement dans SON espace, jamais dans celui-ci.
        user.getIdTokenResult().then(function (t) {
          var esp = t.claims && t.claims.espace;
          if (esp && esp !== 'ADMINISTRATION' && esp !== 'PROFESSEURS' && window.UAuth && (window.CURRENT_MODE === 'admin' || window.CURRENT_MODE === 'prof')) UAuth.goSpace(esp);
        }).catch(function () {});
        var err = document.getElementById('al-err');
        if (err) {
          err.style.display = 'block';
          err.innerHTML = '<i class="fas fa-circle-exclamation"></i> Ce compte ne relève pas de cet espace : vous allez être dirigé vers le vôtre. Sinon, reconnectez-vous depuis la page de connexion.';
        }
      }
    } catch (e) {
      console.error('Erreur lors de la récupération du rôle :', e);
    }
  } else {
    ADM_SESSION = null;
    document.getElementById('adm-login').style.display = 'block';
    document.getElementById('adm-dash').style.display  = 'none';
  }
});

/* Connexion universelle : identifiant (8 caractères) + code PIN (4 chiffres), vérifiés par les Cloud Functions.
   Le rôle vient du serveur ; l'utilisateur est conduit automatiquement dans son espace (voir universal.js). */
function doLogin() {
  return UAuth.submitLogin({ id: 'al-user', pin: 'al-pass', err: 'al-err', btn: 'al-btn' });
}
/* ── Présentation selon l'entrée choisie dans le menu Espace ──
   « Administration » et « Professeur » sont deux entrées du menu Espace (même niveau) qui partagent
   le même écran de connexion et le même tableau de bord : un seul espace par rôle, aucun doublon.
   Un compte professeur n'a qu'une porte : l'entrée « Professeur » ; les autres comptes d'administration
   n'ont que l'entrée « Administration ». */
var ADM_SESSION = null;   // { role, gtdId } du compte connecté (null = personne)

function applyAdminMode(m) {
  if (m !== 'admin' && m !== 'prof') return;
  var prof = m === 'prof';
  var t = document.getElementById('al-title-t'), s = document.getElementById('al-sub-t');
  if (t) t.textContent = prof ? 'Espace Professeur — Connexion' : 'Connexion sécurisée';
  if (s) s.textContent = prof ? 'Réservé aux professeurs du LYNAQE. Saisissez votre identifiant et votre code PIN pour accéder à vos exercices et devoirs.'
                              : 'Saisissez vos identifiants pour accéder à votre espace d\'administration';
  var ic = document.querySelector('#adm-login .al-icon i');
  if (ic) ic.className = prof ? 'fas fa-chalkboard-user' : 'fas fa-lock';
  var hd = document.getElementById('adm-hd-title');
  if (hd) hd.innerHTML = prof ? '<i class="fas fa-chalkboard-user"></i> Espace Professeur — LYNAQE Kaffrine'
                              : '<i class="fas fa-shield-halved"></i> Administration — LYNAQE Kaffrine';
  var demo = document.getElementById('al-demo');
  if (demo) demo.style.display = prof ? 'none' : '';
  var err = document.getElementById('al-err');
  if (err) { err.style.display = 'none'; err.innerHTML = ''; }
  // Déjà connecté : réévaluer seulement si l'écran ne correspond pas à l'entrée choisie
  // (sinon on garde le panneau ouvert, comme avant).
  if (ADM_SESSION) {
    var dashShown = document.getElementById('adm-dash').style.display === 'block';
    var mismatch = prof ? ADM_SESSION.role !== 'prof' : ADM_SESSION.role === 'prof';
    if (mismatch || !dashShown) setupAdminDashboard(ADM_SESSION.role, ADM_SESSION.gtdId);
  }
}

function setupAdminDashboard(roleId, gtdId) {
  cRole  = roleId;
  cGtdId = gtdId;
  ADM_SESSION = { role: roleId, gtdId: gtdId };

  var inProfSpace = window.CURRENT_MODE === 'prof';
  if (cRole === 'prof' && !inProfSpace) {
    // Un professeur connecté depuis « Administration » est conduit dans son espace : il n'y en a qu'un.
    if (typeof setMode === 'function' && window.CURRENT_MODE === 'admin') { setMode('prof'); return; }
  }
  if (cRole !== 'prof' && inProfSpace) {
    document.getElementById('adm-dash').style.display  = 'none';
    document.getElementById('adm-login').style.display = 'block';
    var perr = document.getElementById('al-err');
    if (perr) {
      perr.style.display = 'block';
      perr.innerHTML = '<i class="fas fa-circle-exclamation"></i> Ce compte n\'est pas un compte professeur. Utilisez « Espace → Administration » (ou « Élève » pour un compte élève).';
    }
    return;
  }

  if (cRole === 'eleve') {
    // Compte élève connecté (session persistée) qui atterrit sur l'Espace Admin :
    // ne pas laisser l'écran vide — expliquer et rediriger plutôt que d'afficher du vide.
    document.getElementById('adm-dash').style.display  = 'none';
    document.getElementById('adm-login').style.display = 'block';
    var err = document.getElementById('al-err');
    if (err) {
      err.style.display = 'block';
      err.innerHTML = '<i class="fas fa-circle-exclamation"></i> Ce compte est un compte élève : il relève de l’Espace Élève (vous êtes déjà connecté). ' +
        'Déconnectez-vous depuis l’Espace Élève pour utiliser un autre compte.';
    }
    return;
  }

  var r = (cRole === 'gtd')
    ? getGtdRole(DB.gtdGroupes.find(function(x) { return x.id === cGtdId; }))
    : BASE_ROLES[cRole];

  if (!r) {
    console.error('Rôle inconnu :', roleId);
    return;
  }

  if (cRole === 'prof' && window.CURRENT_USER_DOC && CURRENT_USER_DOC.nom) {
    r = Object.assign({}, r, { name: CURRENT_USER_DOC.nom, init: CURRENT_USER_DOC.nom.split(/\s+/).map(function (w) { return w.charAt(0); }).join('').slice(0, 2).toUpperCase() });
  }

  document.getElementById('adm-login').style.display = 'none';
  document.getElementById('adm-dash').style.display  = 'block';

  var av = document.getElementById('sb-av');
  av.textContent = r.init;
  av.style.cssText = r.avStyle + ';width:46px;height:46px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:15px;margin-bottom:9px;';

  document.getElementById('sb-name').textContent = r.name;
  document.getElementById('sb-role').textContent = r.role;

  var bdg = document.getElementById('sb-badge');
  bdg.textContent  = r.badge;
  bdg.style.cssText = r.badgeStyle + ';display:inline-block;font-size:10px;padding:3px 10px;border-radius:20px;font-weight:700';

  var chip = document.getElementById('adm-role-chip');
  chip.textContent  = r.badge;
  chip.style.cssText = r.badgeStyle + ';font-size:11px;padding:4px 12px;border-radius:20px;';

  var nav = document.getElementById('sb-nav');
  nav.innerHTML = r.menu.map(function(m) {
    return '<div class="sb-link" onclick="openPanel(\'' + m.id + '\',this)"><i class="' + m.ico + '"></i>' + m.lbl + '</div>';
  }).join('');

  openPanel(r.menu[0].id, nav.querySelector('.sb-link'));
  if (cRole === 'superadmin' && typeof cptAlertBadge === 'function') cptAlertBadge();   // alertes de sécurité des dernières 24 h
}

async function doLogout() {
  await firebase.auth().signOut();
}
