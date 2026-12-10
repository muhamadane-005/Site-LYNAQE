/* ═══════════════════════════════════════════
   STORE — État local de l'application + chargement Firestore
═══════════════════════════════════════════ */

var DB = {
  proviseur:   { nom: '', msg: '' },
  commandant:  { nom: '', msg: '' },
  stats: {
    // Texte libre (pas des nombres) — modifiable depuis l'admin (panneau "Chiffres clés")
    bac: 'À définir',
    elv: '7 distinctions',
    brs: 'À définir'
  },
  lecons:      [],
  asca:        { current: null, archives: [] },
  albums:      [],
  gtdGroupes:  [],
  students:    [], // chargé à la demande par l'admin (voir loadElevesAdmin dans admin/actions.js)

  // ── Espace Élève : données personnelles de membership (chargées après connexion, voir eleve.js) ──
  myGtdGroupes:    [], // groupes GTD dont l'élève connecté est membre (requête where membreUids array-contains)
  myGoscoMembership: null, // doc memberships/{uid}__gosco si membre, sinon null
  myGoscoRequest:    null, // doc join-requests/{uid}__gosco si une demande existe, sinon null
  militaireCorps: [], // organigramme du corps militaire — 100% Firestore désormais (voir admin panel "Corps militaire")
  galeriePhotos:  [], // grille "galerie moderne" — 100% Firestore désormais (voir admin panel "Photos")
  siteConfig: {
    // Valeurs de secours affichées avant le premier chargement Firestore (config/site).
    // Source de vérité réelle = Firestore ; modifiable depuis l'admin (panneau "Paramètres du site").
    nom: 'LYNAQE — Kaffrine',
    signification: "Lycée Nation Armée pour la Qualité et l'Équité",
    adresse: 'Km 15, Kaffrine, Sénégal',
    telephone: '78 923 08 78',
    email: 'lynaqekaffrine@gmail.com',
    anneeCreation: '2026',
    anneeScolaire: '2026-2027',
    devise: '',
    reseaux: {
      instagram: 'https://www.instagram.com/lynaqe_kaffrine',
      tiktok:    'https://www.tiktok.com/@lynaqe_kaffrine',
      youtube:   'https://www.youtube.com/@lynaqe_kaffrine',
      facebook:  'https://www.facebook.com/lynaqe.kaffrine'
    },
    // Diapositives du slider d'accueil — modifiable depuis l'admin (panneau "Paramètres du site")
    slides: [
      { img: 'assets/img/equipe robotique.png',        icon: 'fas fa-flask',           label: 'Excellence Scientifique',  title: 'Laboratoires de pointe', sub: 'Des équipements modernes au service de la science' },
      { img: 'assets/img/levée des couleur.webp',       icon: 'fas fa-flag',            label: 'Civisme & Patrie',         title: 'Levée des couleurs',     sub: 'Chaque Lundi, un acte de citoyenneté' },
      { img: 'assets/img/interclasse 2025.jpg',         icon: 'fas fa-person-running',  label: 'Sport & Dépassement',      title: 'Cross interclasse',      sub: "Esprit d'équipe et dépassement de soi" }
    ],
    // Partenaires affichés juste au-dessus du footer — modifiable depuis l'admin (panneau "Paramètres du site")
    partners: [
      { name: "Inspection d'Académie de Kaffrine",   logo: 'assets/img/logo IA kaffrine.png',           url: '', description: '', actif: true },
      { name: 'LYNAQE de Kaffrine',                   logo: 'assets/img/logo lynaqe shd.png',            url: '', description: '', actif: true },
      { name: 'Forces Armées du Sénégal',             logo: 'assets/img/logo-forces-armees-senegal.png', url: '', description: '', actif: true },
      { name: "Ministère de l'Éducation Nationale",   logo: 'assets/img/logo-ministere-education.png',   url: '', description: '', actif: true },
      { name: 'Force N',                              logo: 'assets/img/logo force N.png',               url: '', description: '', actif: true },
      { name: 'CPGE',                                 logo: 'assets/img/logo CPGE.png',                  url: '', description: '', actif: true }
    ]
  },
  gosco: {
    membres: [],
    projets: [],
    actus:   []
  },
  faq: [
    { q: 'Comment obtenir une permission week-end ?',                r: 'Dépôt au bureau du Commandant avant jeudi 12h. Confirmation téléphonique des parents obligatoire.' },
    { q: 'Quelle est la procédure en cas de problème disciplinaire ?', r: 'Incident consigné dans le carnet de liaison. Parents informés sous 24h.' },
    { q: 'Quelle tenue est autorisée ?',                             r: 'Tenue officielle LYNAQE obligatoire : polo drapeau, pantalon kaki.' },
    { q: "Quelles sont les conditions de l'internat ?",              r: "L'internat est obligatoire. Chambres de 4 à 6 élèves du même genre." }
  ],
  militaire: {
    stats:     { exercices: 24, heures: 180, ceremonies: 12 },
    activites: [
      { img: 'assets/img/défilé 4 avril 2026 kaffrine.jpeg', tag: 'Formation',  tit: 'Exercices de drill (défilé)',  desc: 'Entraînement à la discipline militaire.',    freq: 'Chaque matin'     },
      { img: 'assets/img/défilants.jpeg',                    tag: 'Sport',      tit: 'Chansons militaires',          desc: 'Marcher et vibrer ensemble',                 freq: 'Chaque jour'      },
      { img: 'assets/img/Civisme et citoyenneté 2.jpg',      tag: 'Civisme',    tit: 'Éducation civique',            desc: 'Cours sur les valeurs républicaines.',        freq: '1x par semaine'   },
      { img: 'assets/img/levée des couleur.webp',            tag: 'Cérémonie',  tit: 'Levée des couleurs',           desc: 'Cérémonie de lever du drapeau.',             freq: 'Chaque Lundi'     }
    ],
    agenda: []
  },
  boiteIdees:  { ouverte: false, idees: [] },
  contacts:    [], // messages du formulaire de contact public — lecture réservée au Super Admin
  joinRequests: [], // demandes d'adhésion GOSCO — chargé à la demande par l'admin
  palmares:    [],
  journal:     { numeros: [], actus: [] },
  leconImgs: {
    'Citoyenneté': 'assets/img/civisme et citoyenneté.jpg',
    'Respect':     'assets/img/visite des mamans.jpeg',
    'Résilience':  'assets/img/rendonnée.jpeg',
    'Solidarité':  'assets/img/dons.jpg',
    'Discipline':  'assets/img/lecon de vie.jpg'
  },
  albumImgs: [
    'assets/img/campus.jpg',
    'assets/img/nos élèves.jpeg',
    'assets/img/visite des mamans.jpeg'
  ],
  projetImgs: [
    'assets/img/visite à Gorée.png',
    'assets/img/culture peulhs.jpg'
  ]
};

/* ═══════ CHARGEMENT FIRESTORE ═══════ */
async function loadFromFirestore() {
  const collections = [
    { id: 'config/messages', target: (d) => {
        var x = d.data();
        DB.proviseur = { nom: x.pNom || '', msg: x.pMsg || '' };
        DB.commandant = { nom: x.cNom || '', msg: x.cMsg || '' };
      }
    },
    { id: 'config/stats', target: (d) => {
        var s = d.data();
        DB.stats = { bac: s.bac || DB.stats.bac, elv: s.elv || DB.stats.elv, brs: s.brs || DB.stats.brs };
      }
    },
    { id: 'config/boite', target: (d) => {
        DB.boiteIdees.ouverte = d.data().ouverte || false;
      }
    },
    { id: 'config/gosco', target: (d) => {
        var g = d.data();
        if (g.membres && g.membres.length) DB.gosco.membres = g.membres;
        DB.gosco.projets = g.projets || [];
        DB.gosco.actus = g.actus || [];
      }
    },
    { id: 'config/militaire', target: (d) => {
        var m = d.data();
        DB.militaire.stats = m.stats || DB.militaire.stats;
        DB.militaire.agenda = m.agenda || [];
      }
    },
    { id: 'config/journal', target: (d) => {
        var j = d.data();
        DB.journal.actus = j.actus || [];
      }
    },
    { id: 'config/site', target: (d) => {
        var s = d.data();
        DB.siteConfig = Object.assign({}, DB.siteConfig, s, {
          reseaux: Object.assign({}, DB.siteConfig.reseaux, s.reseaux || {})
        });
      }
    }
  ];

  const listCollections = [
    { name: 'lecons', target: (docs) => DB.lecons = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'albums', target: (docs) => DB.albums = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'gtd', target: (docs) => DB.gtdGroupes = docs.map(d => ({ ...d.data(), id: d.id })), sort: null },
    { name: 'faq', target: (docs) => { if (docs.length) DB.faq = docs.map(d => ({ ...d.data(), _id: d.id })); }, sort: 'createdAt', dir: 'asc' },
    { name: 'idees', target: (docs) => DB.boiteIdees.idees = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'contacts', target: (docs) => DB.contacts = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'palmares', target: (docs) => DB.palmares = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'journal-numeros', target: (docs) => DB.journal.numeros = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'createdAt', dir: 'desc' },
    { name: 'militaire-corps', target: (docs) => DB.militaireCorps = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'ordre', dir: 'asc' },
    { name: 'galerie-photos', target: (docs) => DB.galeriePhotos = docs.map(d => ({ ...d.data(), _id: d.id })), sort: 'ordre', dir: 'asc' },
  ];

  try {
    await Promise.all(collections.map(async (item) => {
      try {
        const d = await db.doc(item.id).get();
        if (d.exists) item.target(d);
      } catch(e) { console.error(`Error loading ${item.id}:`, e); }
    }));

    await Promise.all(listCollections.map(async (item) => {
      try {
        let q = db.collection(item.name);
        if (item.sort) q = q.orderBy(item.sort, item.dir || 'asc');
        const s = await q.get();
        item.target(s.docs);
      } catch(e) { console.error(`Error loading collection ${item.name}:`, e); }
    }));
  } catch (e) {
    console.error('Critical error during Firestore load:', e);
  }
}
