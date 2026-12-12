/**
 * Contenu de la présentation.
 * RÈGLE : chaque fonctionnalité citée ici doit exister dans le site (voir docs/PHASE-1-2_audit-et-conception.md).
 * Aucune statistique d'impact, aucune donnée personnelle, aucune fonctionnalité future présentée comme disponible.
 */

export const SITE_URL = 'https://lynaqe-kaffrine.web.app/'
export const CONTACT = { tel: '78 923 08 78', email: 'lynaqekaffrine@gmail.com', adresse: 'Km 15, Kaffrine, Sénégal' }

export type SceneMeta = { id: string; n: string; label: string; notes: string }

export const SCENES: SceneMeta[] = [
  {
    id: 'ouverture', n: '01', label: 'Ouverture',
    notes: "Laisser l'animation se terminer. Poser la phrase : l'excellence ne se construit pas par hasard. Annoncer que l'on va parler du site numérique de l'établissement, pas seulement de l'école.",
  },
  {
    id: 'identite', n: '02', label: 'Identité',
    notes: "Insister sur LY-N-A-Q-E : Lycée, Nation, Armée, Qualité, Équité. Rappeler la création en 2026, l'année scolaire 2026-2027, les séries S1 et S2 et les deux tutelles.",
  },
  {
    id: 'constat', n: '03', label: 'Le constat',
    notes: "Précision importante à dire à voix haute : ce sont des défis auxquels une école moderne est confrontée et auxquels le site veut répondre. Ce ne sont pas des constats mesurés dans l'établissement.",
  },
  {
    id: 'reponse', n: '04', label: 'Notre réponse',
    notes: "Moment-clé. Laisser les sept pôles converger vers le portail. Survoler chaque pôle pour montrer les rubriques réelles qui s'y rattachent.",
  },
  {
    id: 'univers', n: '05', label: "L'univers du site",
    notes: "Dix rubriques réelles : sept publiques, trois réservées aux élèves connectés (Galerie, GTD, GOSCO). Ne pas parler de « Clubs » : cette rubrique n'existe pas dans le site actuel.",
  },
  {
    id: 'solutions', n: '06', label: 'Solutions en action',
    notes: "Pour chaque fonction : problématique, solution, fonctionnalité, bénéfice. Les fonctionnalités décrites sont celles qui existent aujourd'hui.",
  },
  {
    id: 'eleve', n: '07', label: "L'espace élève",
    notes: "Les écrans sont des SIMULATIONS fidèles, avec des données fictives. Le site réel contient des données d'élèves qui ne sont jamais montrées ici.",
  },
  {
    id: 'admin', n: '08', label: 'Administration',
    notes: "Trois temps : les comptes existants, les 20 panneaux du Super Admin, puis les panneaux des 5 autres espaces. Tout est simulé avec des données fictives ; les identifiants et noms réels ne sont pas affichés. Préciser qu'un profil élève est rattaché à un compte Firebase Authentication créé séparément.",
  },
  {
    id: 'communaute', n: '09', label: 'Communauté',
    notes: "Ce sont des bénéfices attendus, formulés au conditionnel, sans chiffres. Les perspectives (espaces enseignant et parent, notes, paiements) ne sont PAS disponibles aujourd'hui.",
  },
  {
    id: 'vision', n: '10', label: 'Vision finale',
    notes: "Conclure sur la phrase finale puis inviter à visiter le site officiel. Rester sur l'écran final pour les questions.",
  },
]

/* ───────── Scène 03 — défis (à résoudre, pas des constats mesurés) ───────── */
export const DEFIS = [
  'Des informations scolaires dispersées',
  'Une communication difficile à fédérer autour de toute la communauté',
  'Des activités et des événements sans point de rassemblement',
  'Des réussites d’élèves peu visibles',
  'Des initiatives scolaires qui méritent d’être valorisées',
  'Pas d’espace numérique dédié aux organisations et associations',
  'Un accès à l’information institutionnelle à améliorer',
]

/* ───────── Scène 04 — pôles de l'écosystème ───────── */
export type Pole = { id: string; label: string; short: string; desc: string; items: string[] }
export const POLES: Pole[] = [
  { id: 'comm', label: 'Communication institutionnelle', short: 'Communication', desc: 'Le visage public de l’établissement et les moyens de le joindre.', items: ['Accueil', 'Messages de la direction', 'Contacts & FAQ'] },
  { id: 'vie', label: 'Vie scolaire', short: 'Vie scolaire', desc: 'Les rituels et l’encadrement qui structurent le quotidien.', items: ['Leçon de vie', 'ASCA', 'Activités militaires'] },
  { id: 'reussite', label: 'Réussite et palmarès', short: 'Réussite', desc: 'Mettre en lumière les élèves primés.', items: ['Palmarès'] },
  { id: 'culture', label: 'Culture et créativité', short: 'Culture', desc: 'Garder la mémoire et raconter la vie du lycée.', items: ['Journal scolaire', 'Galerie photo'] },
  { id: 'orga', label: 'Organisations et associations', short: 'Organisations', desc: 'Des espaces dédiés aux groupes et au gouvernement scolaire.', items: ['GOSCO', 'GTD'] },
  { id: 'services', label: 'Services aux élèves', short: 'Services élèves', desc: 'Un espace personnel et un canal d’expression.', items: ['Espace élève', 'Boîte à idées'] },
  { id: 'admin', label: 'Administration numérique', short: 'Administration', desc: 'Les outils pour faire vivre le site.', items: ['Profils élèves', 'Gestion des contenus', 'Demandes d’adhésion', 'Messages reçus'] },
]

/* ───────── Scène 05 — rubriques ───────── */
export type Rubrique = {
  id: string; title: string; kind: 'public' | 'eleve'; line: string; img: string; alt: string; bullets: string[]
}
export const RUBRIQUES: Rubrique[] = [
  { id: 'accueil', title: 'Accueil', kind: 'public', line: 'La vie au LYNAQE et les messages de la direction.', img: 'visite-mamans', alt: 'Élèves du LYNAQE rassemblés', bullets: ['Diaporama', 'La vie au LYNAQE', 'Messages de la direction', 'Chiffres clés'] },
  { id: 'palmares', title: 'Palmarès', kind: 'public', line: 'Les élèves primés lors des grands concours nationaux et internationaux.', img: 'nos-eleves', alt: 'Élèves lors d’une remise de distinctions', bullets: ['Élèves primés', 'Concours nationaux et internationaux', 'Filtres'] },
  { id: 'lecon', title: 'Leçon de vie', kind: 'public', line: 'Chaque lundi, un élève partage une leçon de vie devant toute la communauté scolaire.', img: 'encadrants', alt: 'Encadrants et élèves réunis', bullets: ['Citoyenneté', 'Respect', 'Résilience', 'Solidarité', 'Discipline'] },
  { id: 'asca', title: 'ASCA', kind: 'public', line: 'Chaque semaine, une classe prend en charge l’entretien des locaux pédagogiques.', img: 'visite-ministere', alt: 'Élèves en rang lors d’une visite', bullets: ['Classe à l’honneur', 'Rapport de la semaine en PDF', 'Archives'] },
  { id: 'journal', title: 'Journal scolaire', kind: 'public', line: 'Les élèves reporters du LYNAQE vous informent.', img: 'arrivee-secondes', alt: 'Arrivée des élèves de seconde dans la cour', bullets: ['Numéros publiés', 'Actualités du journal'] },
  { id: 'militaire', title: 'Militaire', kind: 'public', line: 'Encadrement, discipline et sécurité : la composante militaire du lycée.', img: 'defilants', alt: 'Défilé lors d’une cérémonie', bullets: ['Organigramme et commandement', 'Chants militaires', 'Traditions et valeurs', 'Cérémonies et événements', 'Galerie militaire'] },
  { id: 'contacts', title: 'Contacts', kind: 'public', line: 'Joindre l’établissement et trouver une réponse.', img: 'campage', alt: 'Rassemblement des élèves sur le campus', bullets: ['Coordonnées', 'Plan d’accès', 'Formulaire de contact', 'FAQ'] },
  { id: 'galerie', title: 'Galerie', kind: 'eleve', line: 'La mémoire collective du lycée, en albums photo.', img: 'interclasse', alt: 'Équipe lors d’un tournoi interclasses', bullets: ['Albums photo', 'Filtres thématiques', 'Visionneuse plein écran'] },
  { id: 'gtd', title: 'GTD', kind: 'eleve', line: 'Chaque élève retrouve le groupe dont il est membre.', img: 'randonnee', alt: 'Élèves en randonnée', bullets: ['Mon groupe', 'Emploi du temps', 'Rapports'] },
  { id: 'gosco', title: 'GOSCO', kind: 'eleve', line: 'Le gouvernement scolaire élu du LYNAQE.', img: 'campus', alt: 'Bâtiments du campus du LYNAQE', bullets: ['Demande d’adhésion', 'Membres élus', 'Projets & actualités', 'Messagerie des membres'] },
]

/* ───────── Scène 06 — solutions (Problématique → Solution → Fonctionnalité → Bénéfice) ───────── */
export type Solution = {
  id: string; letter: string; title: string; where: 'Public' | 'Espace élève' | 'Administration'
  probleme: string; solution: string; fonction: string; benefice: string
}
export const SOLUTIONS: Solution[] = [
  { id: 'comm', letter: 'A', title: 'Communication et information', where: 'Public',
    probleme: 'Les informations de l’école sont éparpillées et difficiles à retrouver pour les familles et les visiteurs.',
    solution: 'Un portail unique qui rassemble le visage de l’établissement.',
    fonction: 'Accueil avec diaporama, vie au LYNAQE, messages du Commandant et du Directeur des études, chiffres clés ; liste des partenaires et des tutelles.',
    benefice: 'Une information institutionnelle accessible en quelques clics.' },
  { id: 'palmares', letter: 'B', title: 'Palmarès', where: 'Public',
    probleme: 'Les réussites des élèves restent peu visibles.',
    solution: 'Une vitrine dédiée aux distinctions.',
    fonction: 'Palmarès des élèves primés lors des concours nationaux et internationaux, avec filtres ; export PDF depuis l’administration.',
    benefice: 'L’effort est reconnu et donne envie de viser l’excellence.' },
  { id: 'lecon', letter: 'C', title: 'Leçon de vie', where: 'Public',
    probleme: 'Un message éducatif prononcé une fois peut vite être oublié.',
    solution: 'Le conserver et le rendre consultable.',
    fonction: 'Chaque lundi, un élève partage une leçon ; les leçons sont publiées et filtrables par thème : Citoyenneté, Respect, Résilience, Solidarité, Discipline.',
    benefice: 'Un répertoire de valeurs partagé par toute la communauté.' },
  { id: 'asca', letter: 'D', title: 'ASCA', where: 'Public',
    probleme: 'L’entretien hebdomadaire des locaux demande de la visibilité et de la reconnaissance.',
    solution: 'Rendre visible la classe de la semaine.',
    fonction: 'Classe à l’honneur, responsables, rapport de la semaine téléchargeable en PDF, archives des semaines précédentes.',
    benefice: 'Un suivi transparent et le travail des classes valorisé.' },
  { id: 'galjour', letter: 'E', title: 'Galerie et Journal', where: 'Public',
    probleme: 'Les moments forts et les actualités ne sont pas documentés au même endroit.',
    solution: 'Une mémoire visuelle et une presse scolaire.',
    fonction: 'Journal scolaire public (numéros publiés, actualités). Galerie d’albums photo avec filtres thématiques, recherche et visionneuse, réservée aux élèves connectés.',
    benefice: 'Les événements laissent une trace et font vivre la communauté.' },
  { id: 'gtd', letter: 'F', title: 'GTD', where: 'Espace élève',
    probleme: 'Le travail des groupes est difficile à suivre pour ceux qui en font partie.',
    solution: 'Un espace par groupe, visible de ses seuls membres.',
    fonction: '« Mon GTD » : emploi du temps, responsables, membres et derniers rapports (date, matière, travail, absents). L’administration crée les groupes et dépose les rapports.',
    benefice: 'Chacun retrouve l’information de son groupe au même endroit.' },
  { id: 'gosco', letter: 'G', title: 'GOSCO', where: 'Espace élève',
    probleme: 'Un gouvernement scolaire élu a besoin d’un lieu pour s’organiser.',
    solution: 'Un espace dédié à la vie associative des élèves.',
    fonction: 'Un élève non-membre peut demander à adhérer (envoyée, en attente, refusée) ; l’administration traite la demande. Un membre accède aux membres élus, projets, actualités et à la messagerie du GOSCO.',
    benefice: 'Une vie associative structurée et participative.' },
  { id: 'militaire', letter: 'H', title: 'Espace militaire', where: 'Public',
    probleme: 'La composante militaire du lycée est mal connue du public.',
    solution: 'La présenter simplement et fidèlement.',
    fonction: 'Un tableau de bord à six rubriques : organigramme du corps militaire (recherche d’un membre, fiche détaillée), présentation du commandement, chants militaires (paroles et enregistrement), traditions et valeurs, cérémonies et événements (à venir et passés) et galerie militaire. Les activités, programmes, agenda et effectifs-clés restent affichés. Seuls les contenus publiés par l’administration sont visibles.',
    benefice: 'Mieux comprendre l’encadrement du lycée.' },
  { id: 'contacts', letter: 'I', title: 'Contacts', where: 'Public',
    probleme: 'Il faut pouvoir joindre l’établissement facilement.',
    solution: 'Un point de contact unique.',
    fonction: 'Téléphone, e-mail, adresse, plan d’accès, questions fréquentes et formulaire de contact (message enregistré, lu par l’administration).',
    benefice: 'Une communication directe avec l’établissement.' },
]

/* ───────── Scène 07 — espace élève (simulation) ───────── */
export const ELEVE_STEPS = [
  { title: 'Connexion', text: 'L’élève se connecte avec son compte. Après trois échecs, l’accès est verrouillé 30 secondes ; un lien de réinitialisation du mot de passe est proposé.' },
  { title: 'Mon espace', text: 'Il consulte son profil — matricule, classe, niveau, série — et accède rapidement à ses espaces. La boîte à idées lui est ouverte.' },
  { title: 'Mon GTD', text: 'Il ne voit que le ou les groupes dont il est membre : emploi du temps, responsables, membres, derniers rapports.' },
  { title: 'GOSCO — non-membre', text: 'S’il n’est pas membre du GOSCO, il peut demander à le rejoindre.' },
  { title: 'Demande envoyée', text: 'La demande est enregistrée et passe « en attente de traitement » par l’administration.' },
  { title: 'GOSCO — membre', text: 'Une fois admis, il retrouve son rôle, les membres élus, les projets et la messagerie du GOSCO.' },
  { title: 'Galerie', text: 'Il parcourt les albums photo du lycée avec des filtres thématiques et une visionneuse plein écran.' },
]

/* ───────── Scène 08 — administration (simulation) ─────────
 * Source : assets/js/admin/auth.js (BASE_ROLES) et panels.js (buildPanel).
 * Les noms de personnes et les identifiants de connexion réels ne sont volontairement PAS repris. */
export type RoleId = 'superadmin' | 'proviseur' | 'galerie' | 'asca' | 'lecon' | 'gtd'
export type AdminRole = {
  id: RoleId; name: string; role: string; badge: string; init: string; color: string
  menu: { id: string; lbl: string }[]; note?: string
}
export const ADMIN_ROLES: Record<RoleId, AdminRole> = {
  superadmin: {
    id: 'superadmin', name: 'Super Admin', role: 'Administrateur général', badge: 'Super Admin', init: 'SA', color: '#60a5fa',
    menu: [
      { id: 'overview', lbl: 'Vue d’ensemble' }, { id: 'site-config', lbl: 'Paramètres du site' }, { id: 'stats-admin', lbl: 'Chiffres clés' },
      { id: 'eleves-manage', lbl: 'Élèves' }, { id: 'gtd-manage', lbl: 'Gérer les GTD' }, { id: 'messages', lbl: 'Messages accueil' },
      { id: 'palmares-admin', lbl: 'Palmarès' }, { id: 'journal-admin', lbl: 'Journal scolaire' }, { id: 'gosco-admin', lbl: 'GOSCO' },
      { id: 'faq-admin', lbl: 'FAQ' }, { id: 'militaire-admin', lbl: 'Militaire' }, { id: 'militaire-corps-admin', lbl: 'Corps militaire' },
      { id: 'mil-chants', lbl: 'Chants militaires' }, { id: 'mil-valeurs', lbl: 'Traditions et valeurs' }, { id: 'mil-events', lbl: 'Cérémonies militaires' }, { id: 'mil-photos', lbl: 'Galerie militaire' },
      { id: 'boite-admin', lbl: 'Boîte à idées' }, { id: 'idees-list', lbl: 'Idées reçues' }, { id: 'contacts-list', lbl: 'Messages de contact' },
      { id: 'join-requests-admin', lbl: 'Demandes d’adhésion' },
    ],
  },
  proviseur: {
    id: 'proviseur', name: 'Proviseur', role: 'Proviseur civil', badge: 'Proviseur', init: 'PR', color: '#93c5fd',
    menu: [{ id: 'messages', lbl: 'Mon message' }, { id: 'gtd-rapports-proviseur', lbl: 'Rapports GTD' }, { id: 'validation', lbl: 'À valider' }],
  },
  galerie: {
    id: 'galerie', name: 'Resp. Galerie', role: 'Responsable galerie', badge: 'Galerie', init: 'RG', color: '#22b8d6',
    menu: [{ id: 'albums-list', lbl: 'Mes albums' }, { id: 'albums-new', lbl: 'Publier un album' }, { id: 'photos-manage', lbl: 'Photos (grille)' }],
  },
  asca: {
    id: 'asca', name: 'Resp. ASCA', role: 'Responsable ASCA', badge: 'ASCA', init: 'RA', color: '#e8a020',
    menu: [{ id: 'asca-curr', lbl: 'Semaine actuelle' }, { id: 'asca-new', lbl: 'Nouveau rapport' }],
  },
  lecon: {
    id: 'lecon', name: 'Resp. Leçon', role: 'Responsable Leçon', badge: 'Leçon', init: 'RL', color: '#34d399',
    menu: [{ id: 'lecons-list', lbl: 'Leçons publiées' }, { id: 'lecons-new', lbl: 'Nouvelle leçon' }],
  },
  gtd: {
    id: 'gtd', name: 'Responsable GTD', role: 'Responsable de groupe', badge: 'GTD', init: 'G', color: '#e8a020',
    note: 'un compte par groupe',
    menu: [{ id: 'gtd-rapports-list', lbl: 'Nos rapports' }, { id: 'gtd-rapport-new', lbl: 'Déposer un rapport' }],
  },
}

export type AdminStep = { role: RoleId | 'login' | 'comptes'; panel?: string; group: string; title: string; text: string }

/** Partie A — accès et comptes */
export const ADMIN_STEPS_A: AdminStep[] = [
  { role: 'login', group: 'Accès', title: 'Connexion sécurisée', text: 'L’administration se connecte par e-mail et mot de passe (Firebase Authentication). L’écran propose des raccourcis par rôle qui pré-remplissent l’identifiant ; le mot de passe reste à saisir. Trois échecs verrouillent l’accès 30 secondes.' },
  { role: 'comptes', group: 'Accès', title: 'Les comptes existants', text: 'Six types de comptes d’administration existent, chacun avec ses propres panneaux : Super Admin (20), Proviseur (3), Galerie (3), ASCA (2), Leçon (2) et GTD (2, un compte par groupe). Le compte élève de la scène précédente en est un septième.' },
]

/** Partie B — les 20 panneaux de l'espace Super Admin */
const SA = 'Espace Super Admin'
export const ADMIN_STEPS_B: AdminStep[] = [
  { role: 'superadmin', panel: 'overview', group: SA, title: 'Vue d’ensemble', text: 'Tableau de bord : compteurs de contenu (leçons, albums, ASCA, GTD, palmarès, journal) et accès rapides vers Palmarès, Journal, Boîte à idées et GTD.' },
  { role: 'superadmin', panel: 'site-config', group: SA, title: 'Paramètres du site', text: 'Source unique de l’identité et des coordonnées affichées sur tout le site : signification, devise, téléphone, e-mail, adresse, années, réseaux sociaux. On y gère aussi les diapositives du slider d’accueil et les partenaires (ordre, activation, suppression).' },
  { role: 'superadmin', panel: 'stats-admin', group: SA, title: 'Chiffres clés', text: 'Les trois chiffres de la page d’accueil — réussite au baccalauréat, prix au Concours général, réussite au BFEM — saisis en texte libre.' },
  { role: 'superadmin', panel: 'eleves-manage', group: SA, title: 'Élèves', text: 'Liste des comptes élèves (matricule, classe, série, statut) avec modifier, activer ou désactiver, supprimer. Le compte de connexion se crée dans la console Firebase Authentication ; on copie ensuite son UID pour créer le profil scolaire.' },
  { role: 'superadmin', panel: 'gtd-manage', group: SA, title: 'Gérer les GTD', text: 'Création d’un groupe : nom, emploi du temps (jour et matière), responsables garçon et fille, jusqu’à 6 membres, avec compte élève lié en option pour alimenter « Mon GTD ».' },
  { role: 'superadmin', panel: 'messages', group: SA, title: 'Messages accueil', text: 'Les messages du Commandant (affiché en premier) et du Directeur des études, publiés sur la page d’accueil.' },
  { role: 'superadmin', panel: 'palmares-admin', group: SA, title: 'Palmarès', text: 'Liste des distinctions, ajout (élève, classe, concours, matière, distinction, niveau, année, photo) et export PDF.' },
  { role: 'superadmin', panel: 'journal-admin', group: SA, title: 'Journal scolaire', text: 'Publication d’un numéro (numéro, date, titre, description, lien PDF, couverture) et gestion des actualités du journal.' },
  { role: 'superadmin', panel: 'gosco-admin', group: SA, title: 'GOSCO', text: 'Membres élus (rôle, classe, compte élève lié en option), projets et actualités. Lier un compte donne à l’élève l’accès à la messagerie du GOSCO.' },
  { role: 'superadmin', panel: 'faq-admin', group: SA, title: 'FAQ', text: 'Les questions fréquentes de la page Contacts : ajout et suppression.' },
  { role: 'superadmin', panel: 'militaire-admin', group: SA, title: 'Militaire', text: 'Page Militaire : les trois chiffres (chefs de classe, militaires en retraite, gendarmes en activité) et l’agenda militaire.' },
  { role: 'superadmin', panel: 'militaire-corps-admin', group: SA, title: 'Corps militaire', text: 'Organigramme et présentation du commandement : nom, grade, fonction, biographie, groupe, badge, couleur, ordre d’affichage et photo. Chaque membre peut être modifié ; sans photo, ses initiales s’affichent.' },
  { role: 'superadmin', panel: 'mil-chants', group: SA, title: 'Chants militaires', text: 'Titre, catégorie, description, paroles saisies ou importées depuis un fichier texte, enregistrement audio et document associé. Brouillon ou publié, aperçu avant publication, modification, suppression avec confirmation. Le public ne voit que les chants publiés.' },
  { role: 'superadmin', panel: 'mil-valeurs', group: SA, title: 'Traditions et valeurs', text: 'Traditions, valeurs et principes : titre, type, texte en paragraphes, citation et illustration facultatives. Publication, dépublication, modification et suppression. Rien n’est affiché tant que rien n’est publié.' },
  { role: 'superadmin', panel: 'mil-events', group: SA, title: 'Cérémonies militaires', text: 'Titre, date, heure facultative, lieu, description et affiche facultative. Le site classe lui-même les événements en « à venir » et « passés ».' },
  { role: 'superadmin', panel: 'mil-photos', group: SA, title: 'Galerie militaire', text: 'Photos ajoutées par adresse ou par téléversement (lorsque le stockage de fichiers est activé ; plusieurs à la fois, réduites automatiquement), avec légende, album et date. Publication, dépublication, modification, suppression avec confirmation.' },
  { role: 'superadmin', panel: 'boite-admin', group: SA, title: 'Boîte à idées', text: 'Ouvrir ou fermer la boîte à idées, réservée aux élèves connectés.' },
  { role: 'superadmin', panel: 'idees-list', group: SA, title: 'Idées reçues', text: 'Les suggestions des élèves : date, classe, catégorie et texte.' },
  { role: 'superadmin', panel: 'contacts-list', group: SA, title: 'Messages de contact', text: 'Les messages du formulaire de contact : marquer lu ou non lu, supprimer ; les messages non lus sont signalés.' },
  { role: 'superadmin', panel: 'join-requests-admin', group: SA, title: 'Demandes d’adhésion', text: 'Les demandes d’adhésion au GOSCO en attente : on choisit le rôle à attribuer puis on approuve ou on refuse. L’historique des demandes traitées est conservé.' },
]

/** Partie C — les panneaux des 5 autres espaces */
export const ADMIN_STEPS_C: AdminStep[] = [
  { role: 'proviseur', panel: 'messages', group: 'Espace Proviseur', title: 'Mon message', text: 'Le proviseur modifie les messages d’accueil (Commandant et Directeur des études).' },
  { role: 'proviseur', panel: 'gtd-rapports-proviseur', group: 'Espace Proviseur', title: 'Rapports GTD', text: 'Vue proviseur : tous les rapports déposés par les responsables de groupe, groupe par groupe.' },
  { role: 'proviseur', panel: 'validation', group: 'Espace Proviseur', title: 'À valider', text: 'Réservé aux contenus en attente de validation. Aujourd’hui, le panneau indique « Aucun contenu en attente ».' },
  { role: 'galerie', panel: 'albums-list', group: 'Espace Galerie', title: 'Mes albums', text: 'Albums publiés : nom, date, nombre de photos, suppression.' },
  { role: 'galerie', panel: 'albums-new', group: 'Espace Galerie', title: 'Publier un album', text: 'Nom et date de l’album, puis ajout des images par glisser-déposer, avec aperçu et barre de progression.' },
  { role: 'galerie', panel: 'photos-manage', group: 'Espace Galerie', title: 'Photos (grille)', text: 'Photos de la grille de la galerie élève : titre, catégorie, ordre d’affichage, ajout et suppression.' },
  { role: 'asca', panel: 'asca-curr', group: 'Espace ASCA', title: 'Semaine actuelle', text: 'Indique si le rapport de la semaine est publié ; il peut être retiré.' },
  { role: 'asca', panel: 'asca-new', group: 'Espace ASCA', title: 'Nouveau rapport', text: 'Classe à l’honneur, semaine, responsables garçon et fille, contenu du rapport.' },
  { role: 'lecon', panel: 'lecons-list', group: 'Espace Leçon', title: 'Leçons publiées', text: 'Leçons de vie publiées : date, thème, titre, élève, suppression.' },
  { role: 'lecon', panel: 'lecons-new', group: 'Espace Leçon', title: 'Nouvelle leçon', text: 'Date, thème (Citoyenneté, Respect, Résilience, Solidarité, Discipline), titre, élève, classe, résumé et vidéo en option.' },
  { role: 'gtd', panel: 'gtd-rapports-list', group: 'Espace GTD', title: 'Nos rapports', text: 'Le responsable de groupe consulte les rapports de son propre groupe.' },
  { role: 'gtd', panel: 'gtd-rapport-new', group: 'Espace GTD', title: 'Déposer un rapport', text: 'Date de la séance, matière (parmi celles de l’emploi du temps du groupe), travail effectué, absents et observations.' },
]

/* ───────── Scène 09 — bénéfices attendus ───────── */
export const ACTEURS = [
  { id: 'eleves', label: 'Élèves', benefits: ['Meilleur accès aux informations', 'Participation à la vie scolaire', 'Valorisation des réussites', 'Découverte des organisations et des groupes'] },
  { id: 'enseignants', label: 'Enseignants', benefits: ['Meilleure visibilité des initiatives pédagogiques', 'Valorisation des activités éducatives', 'Accès à un espace institutionnel commun'] },
  { id: 'administration', label: 'Administration', benefits: ['Centralisation de certaines informations', 'Valorisation de l’établissement', 'Communication institutionnelle structurée'] },
  { id: 'partenaires', label: 'Partenaires et visiteurs', benefits: ['Découverte de l’établissement', 'Compréhension de ses missions', 'Accès aux informations utiles'] },
]
export const PERSPECTIVES = ['Espaces enseignant et parent', 'Notes, bulletins et absences', 'Suivi des paiements']
