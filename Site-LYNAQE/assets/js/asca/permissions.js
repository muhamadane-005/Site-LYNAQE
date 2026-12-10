/* ═══════════════════════════════════════════
   ASCA — Rôles, modules et matrice de permissions (module pur, testable sous Node)

   SOURCE UNIQUE côté interface. IMPORTANT : ce fichier ne protège RIEN à lui seul. Il sert à
   construire le menu et à informer l'utilisateur. La sécurité réelle est appliquée par
   firestore.rules (et, pour les opérations sensibles, par des Cloud Functions) — jamais par le navigateur.

   PRINCIPE DE LA MATRICE : conservatrice. Seul ce que le cahier des charges énonce explicitement
   est accordé. Les points non tranchés sont listés dans HYPOTHESES (à valider par la Direction).
═══════════════════════════════════════════ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.ASCA = root.ASCA || {}; root.ASCA.Permissions = factory(); }
}(typeof self !== 'undefined' ? self : this, function () {

  var ACTIONS = ['read', 'create', 'update', 'delete', 'validate', 'publish', 'archive', 'admin'];

  var ROLES = {
    admin_asca:       { label: 'Administrateur ASCA',      scope: 'all'    },
    surveillant:      { label: 'Surveillant',              scope: 'cycle'  },
    admin_classe:     { label: 'Administrateur de classe', scope: 'classe' },
    eleve:            { label: 'Élève',                    scope: 'own'    },
    directeur_etudes: { label: 'Directeur des études',     scope: 'all'    },
    colonel:          { label: 'Colonel',                  scope: 'all'    },
    encadrement:      { label: 'Encadrement militaire',    scope: 'all'    }
  };

  /** phase = phase de développement prévue ; les modules non implémentés affichent « à venir ». */
  var MODULES = [
    { id: 'dashboard',        label: 'Tableau de bord',          icon: 'fa-gauge',            phase: 1, desc: 'Vue d’ensemble adaptée à votre rôle.' },
    { id: 'users',            label: 'Utilisateurs',             icon: 'fa-users',            phase: 2, desc: 'Création, activation, désactivation et réinitialisation des comptes (identifiant à 8 caractères + code PIN), par les Cloud Functions.' },
    { id: 'classes',          label: 'Classes et cycles',        icon: 'fa-school',           phase: 2, desc: 'Cycles (collège, lycée) et classes participant au programme.' },
    { id: 'calendar',         label: 'Calendrier',               icon: 'fa-calendar-days',    phase: 2, desc: 'Vues jour, semaine et mois ; activités, zones et affectations.' },
    { id: 'responsibilities', label: 'Responsabilités',          icon: 'fa-list-check',       phase: 2, desc: 'Tâches communes à toutes les classes et tâches spécifiques ASCA.' },
    { id: 'ambassador',       label: 'Classe ambassadrice',      icon: 'fa-award',            phase: 2, desc: 'Désignation de la classe ambassadrice d’une période, sans désignation contradictoire.' },
    { id: 'evaluations',      label: 'Évaluations',              icon: 'fa-clipboard-check',  phase: 2, desc: 'Cinq critères communs notés sur 20, évaluations quotidiennes, validation puis verrouillage.' },
    { id: 'rankings',         label: 'Classements',              icon: 'fa-ranking-star',     phase: 2, desc: 'Classement automatique des classes sur les critères communs comparables.' },
    { id: 'reports',          label: 'Rapports hebdomadaires',   icon: 'fa-file-lines',       phase: 3, desc: 'Rapport de la classe ambassadrice : brouillon, soumis, à corriger, validé, archivé.' },
    { id: 'initiatives',      label: 'Initiatives citoyennes',   icon: 'fa-lightbulb',        phase: 3, desc: 'Proposition et suivi des projets citoyens, de « proposée » à « réalisée ».' },
    { id: 'messaging',        label: 'Messagerie',               icon: 'fa-envelope',         phase: 3, desc: 'Messages individuels et groupés ; réponse limitée aux administrateurs de classe.' },
    { id: 'announcements',    label: 'Annonces',                 icon: 'fa-bullhorn',         phase: 3, desc: 'Annonces générales ou ciblées par cycle, classe ou groupe.' },
    { id: 'notifications',    label: 'Notifications',            icon: 'fa-bell',             phase: 3, desc: 'Nouvelle annonce, responsabilité, désignation, évaluation, message, rapport.' },
    { id: 'gallery',          label: 'Galerie privée',           icon: 'fa-images',           phase: 4, desc: 'Albums, photos et vidéos ; validation avant toute publication publique.' },
    { id: 'archives',         label: 'Archives',                 icon: 'fa-box-archive',      phase: 4, desc: 'Conservation par année scolaire des classes, calendriers, évaluations, rapports et médias.' },
    { id: 'stats',            label: 'Statistiques',             icon: 'fa-chart-column',     phase: 4, desc: 'Indicateurs et graphiques du programme.' },
    { id: 'audit',            label: 'Journal d’audit',          icon: 'fa-clipboard-list',   phase: 5, desc: 'Traçabilité des opérations sensibles ; non modifiable par les utilisateurs.' },
    { id: 'settings',         label: 'Paramètres',               icon: 'fa-gear',             phase: 5, desc: 'Intitulés et coefficients des critères, formule de la note finale, permissions.' },
    { id: 'security',         label: 'Paramètres de sécurité',   icon: 'fa-user-shield',      phase: 5, desc: 'Votre identifiant de connexion et votre code PIN.' }
  ];

  /** Modules effectivement développés (le reste est présenté honnêtement comme « à venir »). */
  var IMPLEMENTED = { dashboard: true, classes: true, users: true, calendar: true, responsibilities: true, ambassador: true, evaluations: true, rankings: true, settings: true,
    reports: true, initiatives: true, messaging: true, announcements: true, notifications: true,
    gallery: true, archives: true, stats: true, audit: true, security: true };

  var FULL = ['read', 'create', 'update', 'delete', 'validate', 'archive', 'admin'];
  var R = ['read'];
  // Les élèves proposent des initiatives (seuls ou en groupe), les modifient et les retirent tant qu'elles sont « proposées ».
  var STUDENT_INI = ['read', 'create', 'update', 'delete'];

  /**
   * MATRIX[rôle][module] = { actions: [...], when?: { <action>: '<condition>' } }
   * Condition connue : 'ambassadrice' (la classe de l'utilisateur est la classe ambassadrice en cours).
   */
  var MATRIX = {
    admin_asca: {
      dashboard: { actions: R }, users: { actions: FULL }, classes: { actions: FULL }, calendar: { actions: FULL },
      responsibilities: { actions: FULL }, ambassador: { actions: FULL }, evaluations: { actions: FULL },
      rankings: { actions: ['read', 'validate', 'archive'] },
      reports: { actions: ['read', 'archive'] }, // la validation d'un rapport appartient au surveillant (décision de la Direction)
      initiatives: { actions: FULL }, messaging: { actions: ['read', 'create'] },
      announcements: { actions: FULL.concat('publish') }, notifications: { actions: R },
      // « Seuls les surveillants de cycle peuvent publier » : l'administrateur valide mais ne publie pas.
      gallery: { actions: ['read', 'create', 'update', 'delete', 'validate', 'archive'] },
      archives: { actions: ['read', 'archive'] }, stats: { actions: R },
      audit: { actions: R }, // lecture seule pour tous, y compris l'administrateur
      settings: { actions: ['read', 'update', 'admin'] }, security: { actions: R }
    },
    surveillant: { // périmètre : son cycle (appliqué par les règles serveur)
      dashboard: { actions: R }, users: { actions: ['read'] }, classes: { actions: ['read', 'update'] },
      calendar: { actions: ['read', 'create', 'update', 'delete'] }, responsibilities: { actions: ['read', 'create', 'update', 'delete'] },
      ambassador: { actions: ['read', 'create', 'update'] }, evaluations: { actions: ['read', 'create', 'update'] },
      rankings: { actions: R }, reports: { actions: ['read', 'update', 'validate'] },
      initiatives: { actions: ['read', 'update'] }, messaging: { actions: ['read', 'create'] },
      announcements: { actions: ['read', 'create', 'update', 'publish'] }, notifications: { actions: R },
      gallery: { actions: ['read', 'create', 'update', 'delete', 'publish'] },
      archives: { actions: R }, stats: { actions: R }, security: { actions: R }
    },
    admin_classe: { // périmètre : sa classe
      dashboard: { actions: R }, calendar: { actions: R }, responsibilities: { actions: R }, ambassador: { actions: R },
      evaluations: { actions: R }, rankings: { actions: R },
      reports: { actions: ['read', 'create', 'update'], when: { create: 'ambassadrice', update: 'ambassadrice' } },
      initiatives: { actions: STUDENT_INI }, messaging: { actions: R }, announcements: { actions: R },
      notifications: { actions: R }, gallery: { actions: R }, security: { actions: R }
    },
    eleve: {
      dashboard: { actions: R }, calendar: { actions: R }, responsibilities: { actions: R }, ambassador: { actions: R },
      rankings: { actions: R }, initiatives: { actions: STUDENT_INI }, messaging: { actions: R }, announcements: { actions: R },
      notifications: { actions: R }, gallery: { actions: R }, reports: { actions: R }, security: { actions: R }
    }
  };

  // Accès institutionnels : lecture seule PAR DÉFAUT, en attente de la matrice spécifique de la Direction.
  var INSTITUTIONAL_READ = ['dashboard', 'classes', 'calendar', 'responsibilities', 'ambassador', 'evaluations', 'rankings',
    'reports', 'initiatives', 'announcements', 'notifications', 'gallery', 'archives', 'stats', 'security'];
  ['directeur_etudes', 'colonel', 'encadrement'].forEach(function (role) {
    MATRIX[role] = {};
    INSTITUTIONAL_READ.forEach(function (m) { MATRIX[role][m] = { actions: R }; });
  });

  /** Droits particuliers qui ne se réduisent pas à une action sur un module. */
  var SPECIAL = {
    // Observation participative des camarades : distincte des notes officielles, n'influence jamais les résultats.
    peer_observation: { roles: ['admin_classe'], when: 'ambassadrice' },
    // Seule exception à « les destinataires ne peuvent pas répondre » : réponse aux messages des surveillants.
    reply_message: { roles: ['admin_classe'], when: null }
  };

  var HYPOTHESES = [
    'Qui valide les évaluations : par défaut, l’Administrateur ASCA (les surveillants saisissent et modifient tant que non validé).',
    'Rapport hebdomadaire : rédigé par l’administrateur de la classe ambassadrice (la classe ambassadrice seule y est tenue).',
    'Annonces : publiables par l’Administrateur ASCA et par les surveillants (dans leur périmètre).',
    'Initiatives : proposées par les élèves, seuls ou en groupe (décision de la Direction) ; le surveillant du cycle les fait avancer.',
    'Directeur des études, Colonel, encadrement militaire : lecture seule en attente de leur matrice spécifique.',
    'Rapports : validés par le surveillant du cycle (décision de la Direction) ; une fois validés, visibles de tous les membres de l’école connectés (pas du public).',
    'Messagerie : l’administrateur ASCA lit tous les messages (décision de la Direction) ; seule l’administration de classe destinataire répond.'
  ];

  function isKnownRole(role) { return Object.prototype.hasOwnProperty.call(ROLES, role); }

  function condMet(cond, ctx) {
    if (!cond) return true;
    if (cond === 'ambassadrice') return !!(ctx && ctx.isAmbassadrice);
    return false; // condition inconnue → refus
  }

  /** L'utilisateur de ce rôle peut-il effectuer cette action sur ce module ? (ctx = { isAmbassadrice }) */
  function can(role, moduleId, action, ctx) {
    if (!isKnownRole(role) || ACTIONS.indexOf(action) < 0) return false;
    var m = MATRIX[role] && MATRIX[role][moduleId];
    if (!m || m.actions.indexOf(action) < 0) return false;
    return condMet(m.when && m.when[action], ctx);
  }

  function canSpecial(role, name, ctx) {
    var s = SPECIAL[name];
    if (!s || !isKnownRole(role) || s.roles.indexOf(role) < 0) return false;
    return condMet(s.when, ctx);
  }

  /** Modules que ce rôle peut au moins consulter, dans l'ordre du menu. */
  function modulesFor(role, ctx) {
    return MODULES.filter(function (mod) { return can(role, mod.id, 'read', ctx); });
  }

  /** Rôles autorisés (au moins lecture) sur un module, avec leurs actions — pour les pages d'information. */
  function whoCan(moduleId) {
    return Object.keys(ROLES).map(function (role) {
      var m = MATRIX[role] && MATRIX[role][moduleId];
      return m ? { role: role, label: ROLES[role].label, scope: ROLES[role].scope, actions: m.actions.slice(), when: m.when || null } : null;
    }).filter(Boolean);
  }

  function getModule(id) { return MODULES.filter(function (m) { return m.id === id; })[0] || null; }

  return {
    ACTIONS: ACTIONS, ROLES: ROLES, MODULES: MODULES, IMPLEMENTED: IMPLEMENTED, MATRIX: MATRIX, SPECIAL: SPECIAL,
    HYPOTHESES: HYPOTHESES, isKnownRole: isKnownRole, can: can, canSpecial: canSpecial,
    modulesFor: modulesFor, whoCan: whoCan, getModule: getModule
  };
}));
