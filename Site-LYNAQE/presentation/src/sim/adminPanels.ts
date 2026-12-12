/**
 * Définition des panneaux d'administration reconstitués (source : assets/js/admin/panels.js).
 * Libellés de champs, colonnes et boutons repris du site ; TOUTES les valeurs sont fictives.
 * Syntaxe d'un champ : « Libellé » ou « Libellé|valeur » ; une valeur terminée par « ▾ » est une liste déroulante.
 */

export type Cell = string // « ● … » vert · « ○ … » rouge · « {…} » pastille
export type Block =
  | { k: 'stats'; items: [string, string][] }
  | { k: 'quick'; items: [string, string, string][] }
  | { k: 'table'; head: string[]; rows: Cell[][] }
  | { k: 'form'; rows: string[][]; btn?: string; tone?: 'blue' | 'gold' | 'kaki' }
  | { k: 'alert'; tone: 'info' | 'ok' | 'warn'; text: string }
  | { k: 'rows'; items: [string, string, string?][] }
  | { k: 'sec'; text: string }
  | { k: 'cards'; items: { meta: [string, string]; cat?: string; txt: string; unread?: boolean; actions?: string[] }[] }
  | { k: 'toggle' }
  | { k: 'upload' }
export type PanelDef = { title: string; sub?: string; subBtn?: string; blocks: Block[] }

const ND = '00'

export const PANELS: Record<string, PanelDef> = {
  overview: {
    title: 'Vue d’ensemble', sub: 'Tableau de bord — LYNAQE Kaffrine',
    blocks: [
      { k: 'stats', items: [[ND, 'Leçons'], [ND, 'Albums'], [ND, 'ASCA'], [ND, 'GTD'], [ND, 'Palmarès'], [ND, 'Journal']] },
      { k: 'sec', text: 'Accès rapide' },
      { k: 'quick', items: [['🏆', 'Palmarès', '00 distinction(s)'], ['📰', 'Journal scolaire', '00 numéro(s)'], ['💡', 'Boîte à idées', 'Statut : Ouverte'], ['🔬', 'Gérer les GTD', '00 groupe(s)']] },
    ],
  },

  'site-config': {
    title: 'Paramètres du site', sub: 'Source unique des coordonnées et de l’identité affichées sur tout le site public',
    blocks: [
      { k: 'form', rows: [['Signification (sous-titre du logo)|…', 'Devise / slogan|À définir'], ['Téléphone|…', 'E-mail|…'], ['Adresse|…'], ['Année de création|…', 'Année scolaire|…']], btn: 'Enregistrer' },
      { k: 'sec', text: 'Réseaux sociaux' },
      { k: 'form', rows: [['Instagram', 'TikTok'], ['YouTube', 'Facebook']] },
      { k: 'sec', text: 'Diapositives du slider (page d’accueil)' },
      { k: 'rows', items: [['Titre de diapositive démo', 'Badge · assets/img/…', '🗑']] },
      { k: 'sec', text: 'Nos partenaires (bandeau au-dessus du pied de page)' },
      { k: 'rows', items: [['Partenaire démo · actif', 'assets/img/…', '↑ ↓ ⏻ 🗑']] },
    ],
  },

  'stats-admin': {
    title: 'Chiffres clés', sub: 'Affichés sur la page d’accueil — texte libre, pas forcément des nombres',
    blocks: [{ k: 'form', rows: [['Taux de réussite au baccalauréat|Ex : 92 % ou À définir'], ['Prix au Concours général|Ex : 7 distinctions'], ['Taux de réussite au BFEM|Ex : 88 % ou À définir']], btn: 'Enregistrer' }],
  },

  'eleves-manage': {
    title: 'Élèves', sub: '00 compte(s) élève',
    blocks: [
      { k: 'alert', tone: 'info', text: 'La création du compte de connexion (e-mail / mot de passe) se fait dans la console Firebase Authentication. Copiez ensuite l’UID généré ci-dessous pour créer le profil scolaire de l’élève.' },
      { k: 'table', head: ['Élève', 'Matricule', 'Classe', 'Statut', ''], rows: [
        ['Élève Démo 01', 'SIM-0001', 'Classe démo {S1}', '● Actif', '✎ ⏻ 🗑'],
        ['Élève Démo 02', 'SIM-0002', 'Classe démo {S2}', '● Actif', '✎ ⏻ 🗑'],
        ['Élève Démo 03', 'SIM-0003', 'Classe démo', '○ Désactivé', '✎ ⏻ 🗑'],
      ] },
      { k: 'sec', text: 'Ajouter / mettre à jour un élève' },
      { k: 'form', rows: [['UID Firebase Authentication *|Copié depuis la console', 'E-mail (identifiant de connexion)|…'], ['Nom|…', 'Prénom|…'], ['Matricule|…', 'Année scolaire|2026-2027'], ['Niveau|Lycée ▾', 'Classe|…'], ['Série (si Lycée)|S1 ▾', 'Compte actif|Oui ▾']], btn: 'Enregistrer l’élève' },
    ],
  },

  'gtd-manage': {
    title: 'Gérer les groupes GTD', sub: '00 groupe(s)',
    blocks: [
      { k: 'rows', items: [['GTD démo', 'Resp. : Responsable démo & Responsable démo · 6 membre(s) · 0 rapport(s)', '🗑 Supprimer']] },
      { k: 'sec', text: 'Créer un nouveau groupe' },
      { k: 'form', rows: [['Nom du groupe|Ex : GTD1'], ['Créneau 1 — jour|Lundi ▾', 'Créneau 1 — matière|Mathématiques ▾'], ['Responsable garçon|…', 'Responsable fille|…'], ['Membre 1 — nom (optionnel)|…', 'Compte élève lié (optionnel)|— ▾']], btn: 'Créer le groupe' },
      { k: 'alert', tone: 'info', text: 'Le compte du responsable se crée depuis le panneau Élèves (Firebase Authentication + profil), pas ici.' },
    ],
  },

  messages: {
    title: 'Messages d’accueil', sub: 'Le Colonel apparaît en premier sur la page d’accueil',
    blocks: [
      { k: 'sec', text: 'Commandant (affiché en 1er)' },
      { k: 'form', rows: [['Nom complet|…'], ['Message|…']] },
      { k: 'sec', text: 'Directeur des études (affiché en 2ème)' },
      { k: 'form', rows: [['Nom complet|…'], ['Message|…']], btn: 'Enregistrer & publier' },
    ],
  },

  'palmares-admin': {
    title: 'Palmarès', sub: '00 distinction(s) publiée(s)', subBtn: 'Exporter PDF',
    blocks: [
      { k: 'table', head: ['Élève', 'Concours', 'Matière', 'Distinction', 'Niveau', 'Année', ''], rows: [['Élève Démo', 'Concours démo', 'Matière démo', '{Distinction}', 'Niveau démo', 'AAAA/AAAA', '🗑']] },
      { k: 'sec', text: 'Ajouter une distinction' },
      { k: 'form', rows: [['Nom complet de l’élève *|…', 'Classe|Ex : Première S2'], ['Concours *|Concours général ▾', 'Matière / Discipline|Mathématiques ▾'], ['Distinction *|Premier Prix ▾', 'Niveau|Niveau National ▾'], ['Année scolaire|Ex : 2025/2026', 'Photo de l’élève (URL — optionnel)|https://…']], btn: 'Ajouter au palmarès', tone: 'gold' },
    ],
  },

  'journal-admin': {
    title: 'Journal scolaire', sub: '00 numéro(s) publié(s)',
    blocks: [
      { k: 'table', head: ['N°', 'Titre', 'Date', 'PDF', ''], rows: [['0', 'Titre démo', 'Mois AAAA', 'PDF', '🗑']] },
      { k: 'sec', text: 'Publier un numéro' },
      { k: 'form', rows: [['Numéro|Ex : 1', 'Date de parution|Ex : Juin 2025'], ['Titre du numéro|…'], ['Description|Sommaire, thème principal…'], ['Lien PDF (URL Drive, etc.)|https://…', 'Image de couverture (URL)|optionnel']], btn: 'Publier ce numéro' },
      { k: 'sec', text: 'Actualités du journal' },
      { k: 'form', rows: [['Titre|…', 'Tag|Ex : Atelier, Reportage…'], ['Description|Courte description…']], btn: 'Ajouter' },
    ],
  },

  'gosco-admin': {
    title: 'Gestion GOSCO',
    blocks: [
      { k: 'sec', text: 'Membres élus' },
      { k: 'rows', items: [['Membre démo', 'Rôle démo — Classe démo · compte lié', 'Retirer'], ['Membre démo', 'Rôle démo · compte non lié', 'Retirer']] },
      { k: 'form', rows: [['Nom|…', 'Rôle|Ex : Président'], ['Classe|optionnel', 'Compte élève lié (optionnel)|— Aucun ▾']], btn: 'Ajouter' },
      { k: 'sec', text: 'Ajouter un projet' },
      { k: 'form', rows: [['Titre|…'], ['Description|…']], btn: 'Publier' },
      { k: 'sec', text: 'Ajouter une actualité' },
      { k: 'form', rows: [['Date|Ex : 10 mai', 'Texte|…']], btn: 'Publier' },
    ],
  },

  'faq-admin': {
    title: 'FAQ',
    blocks: [
      { k: 'rows', items: [['Question démo ?', 'Réponse démo…', '🗑'], ['Question démo ?', 'Réponse démo…', '🗑']] },
      { k: 'sec', text: 'Ajouter' },
      { k: 'form', rows: [['Question|Ex : Comment s’inscrire ?'], ['Réponse|…']], btn: 'Ajouter' },
    ],
  },

  'militaire-admin': {
    title: 'Page Militaire',
    blocks: [
      { k: 'sec', text: 'Chiffres clés' },
      { k: 'form', rows: [['Chefs de classe|0', 'Militaires en retraite|0'], ['Gendarmes en activités|0']], btn: 'Enregistrer', tone: 'kaki' },
      { k: 'sec', text: 'Agenda militaire' },
      { k: 'form', rows: [['Date|Ex : 15 mai', 'Titre|…'], ['Description|…']], btn: 'Ajouter', tone: 'kaki' },
      { k: 'sec', text: 'Agenda publié' },
      { k: 'rows', items: [['Date — Titre démo', 'Description démo', 'Retirer']] },
    ],
  },

  'militaire-corps-admin': {
    title: 'Corps militaire', sub: '00 membre(s) — alimente l’organigramme et la présentation du commandement',
    blocks: [
      { k: 'table', head: ['Nom', 'Grade', 'Groupe', 'Ordre', ''], rows: [['Membre démo', 'Grade démo', 'Autorité suprême', '1', '✎ 🗑'], ['Membre démo', 'Grade démo', 'Brigade 1er cycle', '2', '✎ 🗑']] },
      { k: 'sec', text: 'Ajouter un membre' },
      { k: 'form', rows: [['Nom complet *|…', 'Grade|…'], ['Fonction|…'], ['Présentation / biographie|Facultatif'], ['Groupe (position dans l’organigramme)|Autorité suprême ▾', 'Badge affiché|Ex : 1er Cycle…'], ['Couleur du badge|Or ▾', 'Ordre d’affichage|1'], ['Photo officielle|https://… ou assets/img/…']], btn: 'Ajouter', tone: 'kaki' },
    ],
  },

  'mil-chants': {
    title: 'Chants militaires', sub: '00 élément(s) — 00 publié(s), 00 brouillon(s). La page publique n’affiche que les éléments publiés.',
    blocks: [
      { k: 'table', head: ['Titre', 'Détail', 'Statut', ''], rows: [['Chant démo', 'Catégorie démo', '● Publié', 'Dépublier ✎ 🗑'], ['Chant démo', '—', '○ Brouillon', 'Publier ✎ 🗑']] },
      { k: 'sec', text: 'Ajouter' },
      { k: 'form', rows: [['Titre *|Ex : Le chant de la Brigade', 'Catégorie|Ex : Marche, Hymne'], ['Description|Courte présentation (facultatif)'], ['Paroles|Une ligne par vers, une ligne vide entre les couplets'], ['Enregistrement audio|https://… ou assets/audio/…'], ['Document associé (téléchargement)|https://… (PDF, texte…)'], ['Ordre d’affichage|1']], btn: 'Publier', tone: 'kaki' },
      { k: 'alert', tone: 'info', text: 'Aperçu avant publication, enregistrement en brouillon, import des paroles depuis un fichier texte.' },
    ],
  },

  'mil-valeurs': {
    title: 'Traditions et valeurs', sub: '00 élément(s) — 00 publié(s), 00 brouillon(s). La page publique n’affiche que les éléments publiés.',
    blocks: [
      { k: 'table', head: ['Titre', 'Détail', 'Statut', ''], rows: [['Élément démo', 'Valeur', '● Publié', 'Dépublier ✎ 🗑'], ['Élément démo', 'Tradition', '○ Brouillon', 'Publier ✎ 🗑']] },
      { k: 'sec', text: 'Ajouter' },
      { k: 'form', rows: [['Titre *|…', 'Type|Valeur ▾'], ['Contenu|Séparez les paragraphes par une ligne vide'], ['Citation (facultatif)|…', 'Auteur de la citation|…'], ['Illustration (facultatif)|https://… ou assets/img/…'], ['Ordre d’affichage|1']], btn: 'Publier', tone: 'kaki' },
    ],
  },

  'mil-events': {
    title: 'Cérémonies et événements', sub: '00 élément(s) — 00 publié(s), 00 brouillon(s). La page publique n’affiche que les éléments publiés.',
    blocks: [
      { k: 'table', head: ['Titre', 'Détail', 'Statut', ''], rows: [['Événement démo', 'JJ/MM/AAAA HH:MM', '● Publié', 'Dépublier ✎ 🗑'], ['Événement démo', 'JJ/MM/AAAA', '○ Brouillon', 'Publier ✎ 🗑']] },
      { k: 'sec', text: 'Ajouter' },
      { k: 'form', rows: [['Titre *|…'], ['Date *|JJ/MM/AAAA', 'Heure (facultatif)|HH:MM'], ['Lieu|…'], ['Description|…'], ['Affiche ou photo (facultatif)|https://… ou assets/img/…']], btn: 'Publier', tone: 'kaki' },
    ],
  },

  'mil-photos': {
    title: 'Galerie militaire', sub: '00 élément(s) — 00 publié(s), 00 brouillon(s). La page publique n’affiche que les éléments publiés.',
    blocks: [
      { k: 'table', head: ['Photo', 'Détail', 'Statut', ''], rows: [['Légende démo · Album démo', 'Date démo', '● Publié', 'Dépublier ✎ 🗑'], ['Photo sans légende', '—', '○ Brouillon', 'Publier ✎ 🗑']] },
      { k: 'sec', text: 'Ajouter' },
      { k: 'form', rows: [['Photo *|https://… ou assets/img/…'], ['Légende|…', 'Album|…'], ['Date ou contexte|…', 'Ordre d’affichage|1']], btn: 'Publier', tone: 'kaki' },
    ],
  },

  'boite-admin': {
    title: 'Boîte à idées',
    blocks: [{ k: 'toggle' }],
  },

  'idees-list': {
    title: 'Idées reçues', sub: '00 suggestion(s)',
    blocks: [{ k: 'cards', items: [
      { meta: ['JJ/MM/AAAA', 'Classe démo'], cat: 'Catégorie', txt: 'Texte d’une suggestion fictive saisie par un élève.' },
      { meta: ['JJ/MM/AAAA', 'Classe démo'], cat: 'Catégorie', txt: 'Autre suggestion fictive.' },
    ] }],
  },

  'contacts-list': {
    title: 'Messages de contact', sub: '00 message(s) · 1 non lu(s)',
    blocks: [{ k: 'cards', items: [
      { meta: ['JJ/MM/AAAA', 'Nom démo'], cat: 'Parent d’élève', txt: 'Message fictif envoyé depuis le formulaire de contact.', unread: true, actions: ['Marquer lu', 'Supprimer'] },
      { meta: ['JJ/MM/AAAA', 'Nom démo'], cat: 'Visiteur', txt: 'Message fictif déjà lu.', actions: ['Marquer non lu', 'Supprimer'] },
    ] }],
  },

  'join-requests-admin': {
    title: 'Demandes d’adhésion', sub: '2 en attente · 3 au total',
    blocks: [
      { k: 'cards', items: [
        { meta: ['Élève Démo 05', 'GOSCO'], txt: 'Rôle à attribuer si approuvé : Membre', actions: ['Approuver', 'Refuser'] },
        { meta: ['Élève Démo 06', 'GOSCO'], txt: 'Rôle à attribuer si approuvé : Membre', actions: ['Approuver', 'Refuser'] },
      ] },
      { k: 'sec', text: 'Historique' },
      { k: 'rows', items: [['Élève Démo 07 — GOSCO', 'Refusée']] },
    ],
  },

  /* ───── Espace Proviseur ───── */
  'gtd-rapports-proviseur': {
    title: 'Rapports GTD — Vue proviseur', sub: 'Tous les rapports déposés par les responsables de groupe',
    blocks: [
      { k: 'sec', text: 'GTD démo A (1 rapport)' },
      { k: 'table', head: ['Date', 'Matière', 'Travail effectué', 'Absents'], rows: [['JJ/MM', 'Matière démo', 'Exercices fictifs', '0']] },
      { k: 'sec', text: 'GTD démo B (0 rapport)' },
      { k: 'alert', tone: 'info', text: 'Aucun rapport pour ce groupe.' },
    ],
  },
  validation: {
    title: 'À valider',
    blocks: [{ k: 'alert', tone: 'ok', text: 'Aucun contenu en attente.' }],
  },

  /* ───── Espace Galerie ───── */
  'albums-list': {
    title: 'Albums publiés', sub: '00 album(s)',
    blocks: [{ k: 'table', head: ['Album', 'Date', 'Photos', ''], rows: [['Album démo', 'Mois AAAA', '0', '🗑'], ['Album démo', 'Mois AAAA', '0', '🗑']] }],
  },
  'albums-new': {
    title: 'Publier un album',
    blocks: [
      { k: 'form', rows: [['Nom de l’album|Ex : Levée des couleurs', 'Date|Ex : Mai 2025']] },
      { k: 'upload' },
      { k: 'form', rows: [], btn: 'Publier l’album' },
    ],
  },
  'photos-manage': {
    title: 'Photos (grille galerie élève)', sub: '00 photo(s)',
    blocks: [
      { k: 'table', head: ['Titre', 'Catégorie', 'Ordre', ''], rows: [['Photo démo', 'Solidarité & Dons', '1', '🗑'], ['Photo démo', 'Sport', '2', '🗑']] },
      { k: 'sec', text: 'Ajouter une photo' },
      { k: 'form', rows: [['Titre|…', 'Catégorie|Vie Scolaire ▾'], ['Sous-titre|…'], ['Image (chemin ou URL)|assets/img/…', 'Ordre d’affichage|3']], btn: 'Ajouter' },
    ],
  },

  /* ───── Espace ASCA ───── */
  'asca-curr': {
    title: 'Semaine ASCA',
    blocks: [{ k: 'alert', tone: 'ok', text: 'Rapport « Semaine démo » — Classe démo publié.   [ Retirer ]' }],
  },
  'asca-new': {
    title: 'Nouveau rapport ASCA',
    blocks: [{ k: 'form', rows: [['Classe à l’honneur|Ex : Terminale S2', 'Semaine|Ex : S15 — 21 au 25 avril'], ['Responsable garçon|Prénom NOM', 'Responsable fille|Prénom NOM'], ['Contenu du rapport|Détaillez les tâches effectuées…']], btn: 'Publier' }],
  },

  /* ───── Espace Leçon ───── */
  'lecons-list': {
    title: 'Leçons publiées', sub: '00 leçon(s)',
    blocks: [{ k: 'table', head: ['Date', 'Thème', 'Titre', 'Élève', ''], rows: [['JJ/MM', '{Citoyenneté}', 'Titre démo…', 'Élève Démo', '🗑'], ['JJ/MM', '{Respect}', 'Titre démo…', 'Élève Démo', '🗑']] }],
  },
  'lecons-new': {
    title: 'Publier une leçon de vie',
    blocks: [{ k: 'form', rows: [['Date|Ex : Lundi 28 avril 2025', 'Thème|Citoyenneté ▾'], ['Titre de la leçon|…'], ['Élève|Prénom NOM', 'Classe|Ex : Terminale S2'], ['Extrait / résumé|Résumé de la leçon…'], ['Cette leçon a une vidéo ?|Non ▾']], btn: 'Publier la leçon' }],
  },

  /* ───── Espace GTD ───── */
  'gtd-rapports-list': {
    title: 'Rapports — GTD démo', sub: '1 rapport(s)',
    blocks: [{ k: 'table', head: ['Date', 'Matière', 'Travail', 'Absents'], rows: [['JJ/MM/AAAA', 'Matière démo', 'Exercices fictifs', '0']] }],
  },
  'gtd-rapport-new': {
    title: 'Déposer un rapport', sub: 'GTD démo',
    blocks: [{ k: 'form', rows: [['Date de la séance|jj/mm/aaaa', 'Matière|Matière du groupe ▾'], ['Travail effectué|Ex : Exercices chapitre 4…'], ['Absents|0', 'Observations|Points à revoir…']], btn: 'Soumettre' }],
  },
}
