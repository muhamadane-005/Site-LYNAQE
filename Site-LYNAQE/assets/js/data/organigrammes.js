/* ═══════════════════════════════════════════════════════════════════════════
   DONNÉES DES DEUX ORGANIGRAMMES PUBLICS (page d'accueil)
   Source unique : « CORPS ET GRADE PERSONNEL PEDAGOGIQUE ET ADMINISTRATIF.docx »
     • Tableau 1 « LISTE DES PROFESSEURS »          (N°, Prénom(s), Nom, Discipline(s) enseignée(s))
     • Tableau 2 « LISTE DU PERSONNEL ADMINISTRATIF » (N°, Prénom(s), Nom, Fonction)
   Seules les informations présentes dans ce document sont utilisées : le document ne comporte ni grade ni
   corps ni lien hiérarchique pour ces deux listes — aucun n'est donc affiché ni inventé.
   Les noms, prénoms, disciplines et fonctions sont recopiés tels qu'ils figurent dans le document.

   POUR REMPLACER UNE PHOTO : renseigner le champ `photo` de la personne (chemin « assets/img/… » ou URL https).
   Tant que `photo` est vide, une image provisoire de PHOTO_PLACEHOLDERS est utilisée (voir plus bas) ;
   elle ne représente PAS la personne.
═══════════════════════════════════════════════════════════════════════════ */

/* Images provisoires (déjà présentes dans le projet, légères) — choisies de façon répartie, une par fiche sans photo. */
var PHOTO_PLACEHOLDERS = [
  'assets/img/bubliothèque.jpg',
  'assets/img/science.jpg',
  'assets/img/terrain de sport.jpg',
  'assets/img/apercu.jpg',
  'assets/img/campage.jpeg',
  'assets/img/LOGO_LYNAQE_SANS_bg.png'
];

/* ── A. Personnel administratif — 8 personnes ──
   `groupe` : regroupement d'AFFICHAGE déduit de l'intitulé de la fonction (le document ne donne pas de hiérarchie).
   `n` : numéro d'ordre dans le document. */
var ORG_ADMIN = {
  titre: 'Personnel administratif',
  racine: { titre: 'Administration du LYNAQE', sous: 'Lycée de la Nation Armée pour la Qualité et l’Équité (LYNAQE), Kaffrine, Sénégal' },
  groupes: [
    { id: 'direction', titre: 'Direction et coordination', icone: 'fa-landmark' },
    { id: 'vie-scolaire', titre: 'Vie scolaire', icone: 'fa-user-shield' },
    { id: 'examens', titre: 'Examens et concours', icone: 'fa-file-signature' },
    { id: 'numerique-doc', titre: 'Numérique et documentation', icone: 'fa-laptop-code' }
  ],
  membres: [
    { n: 1, groupe: 'direction',     prenom: 'Idrissa',          nom: 'KEBE',     role: 'Directeur des études',            photo: 'assets/img/Idrissa kébé.png' },
    { n: 2, groupe: 'direction',     prenom: 'Modou Dame',       nom: 'SECK',     role: 'SG',                              roleTitre: 'Secrétaire général', photo: '' },
    { n: 3, groupe: 'numerique-doc', prenom: 'Amadou Dieng',     nom: 'BA',       role: 'Référent numérique',              photo: '' },
    { n: 4, groupe: 'numerique-doc', prenom: 'Ibrahima Boly',    nom: 'NDOYE',    role: 'Bibliothécaire',                  photo: '' },
    { n: 5, groupe: 'vie-scolaire',  prenom: 'Ibrahima Moulaye', nom: 'CAMARA',   role: 'Surveillant 1er cycle',           photo: '' },
    { n: 6, groupe: 'examens',       prenom: 'Babacar Sakhir',   nom: 'NDAO',     role: 'Chargé des examens et concours',  photo: '' },
    { n: 7, groupe: 'vie-scolaire',  prenom: 'Cheikh',           nom: 'MBAYE',    role: 'Surveillant 2nd cycle',           photo: '' },
    { n: 8, groupe: 'vie-scolaire',  prenom: 'Marie',            nom: 'KONE',     role: 'Surveillante 1er cycle',          photo: '' }
  ]
};

/* ── B. Équipe pédagogique — 33 professeurs, regroupés par discipline enseignée ──
   `discipline` = valeur exacte de la colonne « Discipline(s) enseignée(s) » du document (abréviations conservées) ;
   `libelle` = forme d'affichage (seule correction : la faute « FAMILALE » du document est affichée « Familiale »). */
var ORG_PEDAGO = {
  titre: 'Équipe pédagogique',
  racine: { titre: 'Équipe pédagogique du LYNAQE', sous: 'Professeurs regroupés par discipline enseignée' },
  disciplines: [
    { id: 'ANGLAIS',           libelle: 'Anglais' },
    { id: 'ARABE',             libelle: 'Arabe' },
    { id: 'ECONOMIE FAMILALE', libelle: 'Économie familiale' },
    { id: 'EPS',               libelle: 'EPS' },
    { id: 'ESPAGNOL',          libelle: 'Espagnol' },
    { id: 'HG',                libelle: 'HG' },
    { id: 'LE',                libelle: 'LE' },
    { id: 'LHG',               libelle: 'LHG' },
    { id: 'LM',                libelle: 'LM' },
    { id: 'MATHS',             libelle: 'Maths' },
    { id: 'MSP',               libelle: 'MSP' },
    { id: 'MSVT',              libelle: 'MSVT' },
    { id: 'PHILOSOPHIE',       libelle: 'Philosophie' },
    { id: 'SP',                libelle: 'SP' },
    { id: 'SVT',               libelle: 'SVT' }
  ],
  membres: [
    { n: 1,  prenom: 'Modou',                  nom: 'BEYE',     discipline: 'ESPAGNOL' },
    { n: 2,  prenom: 'Modou',                  nom: 'CISSE',    discipline: 'PHILOSOPHIE' },
    { n: 3,  prenom: 'Mouhamed',               nom: 'CISSE',    discipline: 'ARABE' },
    { n: 4,  prenom: 'Ababacar Malick',        nom: 'CORREA',   discipline: 'LE' },
    { n: 5,  prenom: 'Alassane',               nom: 'DIALLO',   discipline: 'MATHS' },
    { n: 6,  prenom: 'Alime',                  nom: 'DIALLO',   discipline: 'ARABE' },
    { n: 7,  prenom: 'Ibrahima',               nom: 'DIAMANKA', discipline: 'MATHS' },
    { n: 8,  prenom: 'Sidya',                  nom: 'DIATTA',   discipline: 'LHG' },
    { n: 9,  prenom: 'Theophile',              nom: 'DIATTA',   discipline: 'EPS' },
    { n: 10, prenom: 'Youssouph',              nom: 'DIATTA',   discipline: 'ANGLAIS' },
    { n: 11, prenom: 'Alla',                   nom: 'DIONGUE',  discipline: 'MATHS' },
    { n: 12, prenom: 'Ibou',                   nom: 'DIOP',     discipline: 'MATHS' },
    { n: 13, prenom: 'Moustapha',              nom: 'DIOP',     discipline: 'ARABE' },
    { n: 14, prenom: 'El Hadji Harouna',       nom: 'DIOUF',    discipline: 'SVT' },
    { n: 15, prenom: 'El Mamadou',             nom: 'DRAME',    discipline: 'MSP' },
    { n: 16, prenom: 'Thierno Seydi',          nom: 'FALL',     discipline: 'SP' },
    { n: 17, prenom: 'Mouhamed Bachir',        nom: 'GAYE',     discipline: 'SP' },
    { n: 18, prenom: 'Boubacar',               nom: 'KAMARA',   discipline: 'SVT' },
    { n: 19, prenom: 'Abdoul',                 nom: 'KOME',     discipline: 'ANGLAIS' },
    { n: 20, prenom: 'Malick Waly',            nom: 'MANE',     discipline: 'EPS' },
    { n: 21, prenom: 'Cheikh Tidiane',         nom: 'NDAO',     discipline: 'MSVT' },
    { n: 22, prenom: 'El Hadji Thiebo Adame',  nom: 'NDAO',     discipline: 'LM' },
    { n: 23, prenom: 'Daouda',                 nom: 'NDIAYE',   discipline: 'ARABE' },
    { n: 24, prenom: 'Francois Amadou',        nom: 'NDIONE',   discipline: 'EPS' },
    { n: 25, prenom: 'Abdou Karim',            nom: 'SALL',     discipline: 'HG' },
    { n: 26, prenom: 'Therese Ngone',          nom: 'SARR',     discipline: 'HG' },
    { n: 27, prenom: 'Ibrahima',               nom: 'SOUMARE',  discipline: 'ECONOMIE FAMILALE' },
    { n: 28, prenom: 'Fadel',                  nom: 'SOW',      discipline: 'MSVT' },
    { n: 29, prenom: 'Ousmane Niokhor',        nom: 'THIAM',    discipline: 'HG' },
    { n: 30, prenom: 'Talla',                  nom: 'THIAM',    discipline: 'LM' },
    { n: 31, prenom: 'Antoine',                nom: 'THIARE',   discipline: 'SP' },
    { n: 32, prenom: 'Tahibou',                nom: 'TINE',     discipline: 'SVT' },
    { n: 33, prenom: 'Elhadji Ibrahima',       nom: 'WATHIE',   discipline: 'ANGLAIS' }
  ]
};
