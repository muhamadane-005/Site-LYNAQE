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
      { id: 'lecons-admin',        ico: 'fas fa-book-open',      lbl: 'Gestion des Leçons de vie' },
      { id: 'vs-super',            ico: 'fas fa-landmark',       lbl: 'Vie scolaire'       },
      { id: 'faq-admin',           ico: 'fas fa-circle-question',lbl: 'FAQ'                },
      { id: 'militaire-admin',     ico: 'fas fa-shield-halved',  lbl: 'Militaire'          },
      { id: 'militaire-corps-admin', ico: 'fas fa-users-gear',   lbl: 'Corps militaire'    },
      { id: 'mil-chants',          ico: 'fas fa-music',          lbl: 'Chants militaires'  },
      { id: 'mil-valeurs',         ico: 'fas fa-landmark-flag',  lbl: 'Traditions et valeurs' },
      { id: 'mil-events',          ico: 'fas fa-flag',           lbl: 'Cérémonies militaires' },
      { id: 'mil-photos',          ico: 'fas fa-images',         lbl: 'Galerie militaire'  },
      { id: 'boite-admin',         ico: 'fas fa-lightbulb',      lbl: 'Boîte à idées'      },
      { id: 'idees-list',          ico: 'fas fa-list',           lbl: 'Idées reçues'       },
      { id: 'contacts-list',       ico: 'fas fa-envelope-open-text', lbl: 'Messages de contact' },
      { id: 'prof-manage',         ico: 'fas fa-chalkboard-user', lbl: 'Professeurs'        },
      { id: 'resp-manage',         ico: 'fas fa-user-gear',      lbl: 'Administration et ASCA' },
      { id: 'scolarite-manage',    ico: 'fas fa-layer-group',    lbl: 'Niveaux, séries, classes' },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  // Administration : mêmes droits de gestion que le Super Admin sur les contenus, les annonces et les fiches élèves ; JAMAIS de gestion de comptes
  // (professeurs, responsables, journal de sécurité) ni de boîte de réception (idées, contacts) — ce que les règles Firestore imposent aussi.
  administration: {
    name: 'Administration', role: 'Administration du lycée', badge: 'Administration',
    avStyle: 'background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff',
    badgeStyle: 'background:rgba(20,184,166,.18);color:#0f766e',
    init: 'AD',
    menu: [
      { id: 'overview',            ico: 'fas fa-chart-pie',      lbl: 'Vue d\'ensemble'    },
      { id: 'site-config',         ico: 'fas fa-gear',           lbl: 'Paramètres du site' },
      { id: 'stats-admin',         ico: 'fas fa-chart-bar',      lbl: 'Chiffres clés'      },
      { id: 'eleves-manage',       ico: 'fas fa-user-graduate',  lbl: 'Élèves'             },
      { id: 'gtd-manage',          ico: 'fas fa-microscope',     lbl: 'Gérer les GTD'      },
      { id: 'messages',            ico: 'fas fa-pen-to-square',  lbl: 'Messages accueil'   },
      { id: 'palmares-admin',      ico: 'fas fa-trophy',         lbl: 'Palmarès'           },
      { id: 'journal-admin',       ico: 'fas fa-newspaper',      lbl: 'Journal scolaire'   },
      { id: 'faq-admin',           ico: 'fas fa-circle-question',lbl: 'FAQ'                },
      { id: 'militaire-admin',     ico: 'fas fa-shield-halved',  lbl: 'Militaire'          },
      { id: 'militaire-corps-admin', ico: 'fas fa-users-gear',   lbl: 'Corps militaire'    },
      { id: 'mil-chants',          ico: 'fas fa-music',          lbl: 'Chants militaires'  },
      { id: 'mil-valeurs',         ico: 'fas fa-landmark-flag',  lbl: 'Traditions et valeurs' },
      { id: 'mil-events',          ico: 'fas fa-flag',           lbl: 'Cérémonies militaires' },
      { id: 'mil-photos',          ico: 'fas fa-images',         lbl: 'Galerie militaire'  },
      { id: 'boite-admin',         ico: 'fas fa-lightbulb',      lbl: 'Boîte à idées'      },
      { id: 'scolarite-manage',    ico: 'fas fa-layer-group',    lbl: 'Niveaux, séries, classes' },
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
  // Coordonnateur Vie scolaire (GOSCO et/ou ASCO selon users.orgs) : espace privé de coordination
  vie_scolaire: {
    name: 'Coordonnateur', role: 'Vie scolaire — GOSCO et ASCO', badge: 'Vie scolaire',
    avStyle: 'background:linear-gradient(135deg,#e8a020,#f5c050);color:#2a1a00',
    badgeStyle: 'background:rgba(232,160,32,.18);color:#f5c050',
    init: 'VS',
    menu: [
      { id: 'vs-dash',       ico: 'fas fa-gauge-high',     lbl: 'Tableau de bord'    },
      { id: 'vs-membres',    ico: 'fas fa-users',          lbl: 'Membres'            },
      { id: 'vs-messages',   ico: 'fas fa-envelope',       lbl: 'Messagerie'         },
      { id: 'vs-programmes', ico: 'fas fa-list-check',     lbl: 'Programmes annuels' },
      { id: 'vs-reunions',   ico: 'fas fa-file-signature', lbl: 'Procès-verbaux'     },
      { id: 'vs-activites',  ico: 'fas fa-person-running', lbl: 'Activités'          },
      { id: 'vs-infos',      ico: 'fas fa-bullhorn',       lbl: 'Informations'       },
      { id: 'vs-idees',      ico: 'fas fa-lightbulb',      lbl: 'Boîte à idées'      },
      { id: 'securite', ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
    ]
  },
  // Superadministrateur ASCA : gère UNIQUEMENT le contenu de la page publique « Présentation » de l'ASCA (aucun autre panneau ; règles Firestore/Storage identiques)
  asca_contenu: {
    name: 'Superadministrateur ASCA', role: 'Contenu public de l’ASCA', badge: 'Superadmin ASCA',
    avStyle: 'background:linear-gradient(135deg,#0f766e,#14b8a6);color:#fff',
    badgeStyle: 'background:rgba(20,184,166,.18);color:#5eead4',
    init: 'SA',
    menu: [
      { id: 'asca-presentation', ico: 'fas fa-flag',        lbl: 'Page « Présentation »' },
      { id: 'securite',          ico: 'fas fa-user-shield', lbl: 'Paramètres de sécurité' }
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

/* ── Session Persistence ──
   Le rôle vient de users/{uid} (écrit par le Super Administrateur seul). Un compte désactivé ou sans profil est déconnecté par universal.js. */
firebase.auth().onAuthStateChanged(async function(user) {
  if (user) {
    try {
      var doc = await db.collection('users').doc(user.uid).get();
      if (firebase.auth().currentUser !== user) return;           // déconnexion / changement de compte pendant la lecture
      if (doc.exists) {
        var userData = doc.data();
        if (window.UAuth && !UAuth.isActif(userData.actif)) return;   // compte désactivé : universal.js ferme la session
        var space = window.UAuth && UAuth.ROLE_SPACE && UAuth.ROLE_SPACE[userData.role];
        if (space === 'ELEVES' || space === 'ASCA') {
          // Compte d'un autre espace (élève, ASCA) : on le conduit automatiquement dans SON espace, jamais dans celui-ci.
          document.getElementById('adm-dash').style.display = 'none';
          document.getElementById('adm-login').style.display = 'block';
          if (window.CURRENT_MODE === 'admin' || window.CURRENT_MODE === 'prof') UAuth.goSpace(space);
          return;
        }
        // IMPORTANT : recharger les données protégées (gtd, gosco, albums…) AVANT de
        // construire le tableau de bord. Sans ça, un admin qui se connecte sur une page tout
        // juste chargée hérite du chargement anonyme initial (souvent vide, faute de droits) et
        // des écrans comme "Demandes d'adhésion" affichent des données manquantes alors
        // qu'elles existent bien côté Firestore.
        await loadFromFirestore();
        window.CURRENT_USER_DOC = userData;   // nom et matières du professeur (module « Exercices et devoirs »)
        setupAdminDashboard(userData.role, userData.gtdId || null);
      } else {
        // Aucun profil users/{uid} : universal.js déconnecte ce compte (les règles lui refusent tout, de toute façon).
        document.getElementById('adm-dash').style.display = 'none';
        document.getElementById('adm-login').style.display = 'block';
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

/* Connexion universelle : adresse e-mail + code (PIN de 4 chiffres du Super Administrateur, ou mot de passe), vérifiés par Firebase Authentication.
   Le rôle vient du profil users/{uid} ; l'utilisateur est conduit automatiquement dans son espace (voir universal.js). */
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
  if (s) s.textContent = prof ? 'Réservé aux professeurs du LYNAQE. Saisissez votre adresse e-mail et votre mot de passe pour accéder à vos exercices et devoirs.'
                              : 'Saisissez votre adresse e-mail et votre code pour accéder à votre espace d\'administration';
  var ic = document.querySelector('#adm-login .al-icon i');
  if (ic) ic.className = prof ? 'fas fa-chalkboard-user' : 'fas fa-lock';
  var hd = document.getElementById('adm-hd-title');
  var coordVs = ADM_SESSION && (ADM_SESSION.role === 'vie_scolaire' || ADM_SESSION.role === 'asca_contenu');   // titre propre à leur espace
  if (hd && !coordVs) hd.innerHTML = prof ? '<i class="fas fa-chalkboard-user"></i> Espace Professeur — LYNAQE Kaffrine'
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

  if (cRole === 'vie_scolaire' && window.CURRENT_USER_DOC && CURRENT_USER_DOC.nom) {
    r = Object.assign({}, r, { name: CURRENT_USER_DOC.nom, init: VS.initials(CURRENT_USER_DOC.nom) });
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

  var hd = document.getElementById('adm-hd-title');
  if (hd && cRole === 'vie_scolaire') hd.innerHTML = '<i class="fas fa-landmark"></i> Vie scolaire — LYNAQE Kaffrine';
  else if (hd && cRole === 'asca_contenu') hd.innerHTML = '<i class="fas fa-flag"></i> ASCA — Contenu public — LYNAQE Kaffrine';
  else if (hd && window.CURRENT_MODE === 'admin') hd.innerHTML = '<i class="fas fa-shield-halved"></i> Administration — LYNAQE Kaffrine';
  if (window.VSHost && VSHost.onDashboard) VSHost.onDashboard();

  openPanel(r.menu[0].id, nav.querySelector('.sb-link'));
}

async function doLogout() {
  await firebase.auth().signOut();
}
