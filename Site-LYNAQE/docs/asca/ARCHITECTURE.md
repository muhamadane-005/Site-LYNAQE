# ASCA LYNAQE — Intégration au site : architecture et décisions

> ⚠️ **Mise à jour — authentification centralisée.** Depuis la refonte de la connexion, tous les espaces utilisent un **identifiant de 8 caractères + un code PIN de 4 chiffres** (voir [`../auth/ARCHITECTURE.md`](../auth/ARCHITECTURE.md) et [`../auth/EXPLOITATION.md`](../auth/EXPLOITATION.md)). Dans ce document, les passages sur l'e-mail / le mot de passe, l'« e-mail technique », la réinitialisation par e-mail, la création de comptes par le surveillant ou par import CSV, la création de comptes dans la console Firebase et la page ASCA publique du site sont **remplacés** par ce nouveau système : seul le Super Administrateur ASCA crée les responsables de classe et les surveillants, par les Cloud Functions.


> État : **Phases 1 à 5 réalisées (parties sans serveur).** Reste : la **mise en service** (procédure et garde-fous dans `EXPLOITATION.md`, à lancer seulement sur décision de la Direction) et tout ce qui exige des Cloud Functions (voir §10 à §13).
> **Rien n'est déployé en production.**
>
> Documents associés : [`EXPLOITATION.md`](EXPLOITATION.md) (mise en service, sauvegarde, déploiement, reprise) · [`SECURITE.md`](SECURITE.md) (modèle et risques) · [`GUIDE_UTILISATION.md`](GUIDE_UTILISATION.md) (par rôle) · [`../../tests/e2e/README.md`](../../tests/e2e/README.md) (parcours navigateur).

## 1. Examen du site existant (Phase 0)

| Point | Constat |
|---|---|
| Technologie | HTML + CSS + JavaScript « classique », **un seul `index.html`**, pas de React, pas de TypeScript, pas de Vite, pas de routeur |
| Navigation | 3 « modes » (`setMode('public' \| 'eleve' \| 'admin')`) + pages par `showPage(id)` |
| Firebase | SDK **compat 10.12.2** ; Auth + Firestore + Storage ; projet `lynaqe-kaffrine` ; Hosting sur la racine du dépôt ; **aucune Cloud Function** (`firebase.json` n'en contient pas) |
| Rôles existants | `users/{uid}.role` ∈ superadmin, proviseur, galerie, asca, lecon, gtd, eleve |
| ASCA existant | Page publique « ASCA » (rapport hebdomadaire, archives) alimentée par `config/asca` + panneaux d'administration associés |
| Style | `variables.css` (tokens bleu/blanc/ambre), Poppins / Playfair / Outfit |

**Décision technique : on reste en JavaScript classique.** Le brief demande de conserver les technologies présentes et de ne pas migrer arbitrairement. Introduire React/TypeScript/Vite aurait imposé une réécriture du site ou un second projet — ce que le brief interdit explicitement.

## 2. Structure fonctionnelle obtenue

```
SITE LYNAQE
├── ACCUEIL                       #/
├── PAGES                         #/pages/<palmares|lecon|asca|journal|militaire|contacts>   (pages existantes, inchangées)
└── ESPACE  (menu « Espace » de la barre supérieure)
    ├── ADMINISTRATION            #/espace/administration     (mode admin existant)
    ├── ÉLÈVE                     #/espace/eleve              (mode élève existant)
    └── ASCA                      #/espace/asca
        ├── PUBLIC                #/espace/asca/public[/<section>]
        └── PRIVÉ                 #/espace/asca/prive[/<module>]
```

Le site n'ayant pas de routeur, le routage se fait par **hash** (`#/…`), compatible avec Firebase Hosting, avec le bouton « précédent » et avec les liens partageables. Les boutons existants (`setMode`, `showPage`) continuent de fonctionner et mettent simplement l'URL à jour.

## 3. Fichiers ajoutés et modifiés

**Ajoutés**
- `assets/js/asca/routes.js` — routage (module pur, testé)
- `assets/js/asca/permissions.js` — rôles, modules, matrice de permissions (module pur, testé)
- `assets/js/asca/core.js` — navigation, intégration aux modes, authentification, accès Firestore
- `assets/js/asca/public.js` — ASCA Public
- `assets/js/asca/prive.js` — ASCA Privé
- `assets/css/asca.css` — styles (tokens du site)
- `tests/asca/*.test.js` — 24 tests (`node --test "tests/asca/*.test.js"`)

**Modifiés (changements minimes et additifs)**
- `index.html` : feuille de style, menu « Espace » (les boutons Administration et Élève **gardent leurs `id` et leur `setMode()`**), conteneur `#mode-asca`, 5 balises `<script>`
- `assets/js/nav.js` : `setMode` gère le mode `asca` (+3 lignes de hook) ; `showPage` appelle `ASCA.onPage` (+1 ligne)
- `assets/js/app.js` : `ASCA.boot()` une fois les données chargées (+2 lignes)
- `firestore.rules` : bloc ASCA ajouté **avant** la règle `users` ; aucune règle existante modifiée

## 4. Modèle de données (Phase 1)

Collections préfixées `asca-` pour ne jamais se mêler aux données existantes.

| Collection | Rôle | Lecture | Écriture |
|---|---|---|---|
| `asca-users/{uid}` | Profil ASCA : `role`, `actif`, `cycle`, `classeId`, `classeNom`, `nom` | soi-même ou administration | administration |
| `asca-classes` | Classes et cycles | compte ASCA actif | administration |
| `asca-news`, `asca-activities`, `asca-initiatives` | Contenus publics | **tous si `published == true`**, personnel ASCA sinon | administration |
| `asca-media` | Photos/vidéos | **tous si `published == true` ET `consentVerified == true`** | administration |
| `asca-public-rankings` | Classements agrégés par classe | tous si publié | administration |
| `asca-audit` | Journal d'audit | administration | **personne côté client** (Cloud Functions plus tard) |

La classe ambassadrice actuelle et l'historique réutilisent `config/asca` (données **existantes**, pas de doublon).

**Amorçage** : tant qu'aucun `asca-users/{uid}` n'existe, le **Super Admin existant** administre ASCA (nécessaire pour créer les premiers profils). Un utilisateur ne peut jamais s'attribuer lui-même un rôle (écriture réservée à l'administration).

## 5. Sécurité

- **L'interface ne protège rien.** `permissions.js` construit le menu ; les droits réels sont dans `firestore.rules` (et, plus tard, les Cloud Functions).
- Accès par défaut **refusé** : toute collection non listée est interdite.
- Aucune donnée personnelle ni note individuelle sur l'espace public ; URL de médias limitées à `https://` ; tout texte affiché est échappé.
- Connexion : message d'erreur neutre (pas de distinction compte inconnu / mot de passe faux) ; réinitialisation de mot de passe à réponse neutre ; blocage **temporaire** côté interface seulement (jamais définitif) — la limitation réelle relève de Firebase.
- La session Firebase est **partagée** entre les espaces ; la déconnexion ASCA déconnecte aussi les autres (indiqué à l'écran).

### Tests de sécurité (exécutés sur l'émulateur)
`tests/rules/asca.rules.test.js` : **23 scénarios, tous réussis** (accès autorisés *et* refusés) pour le visiteur anonyme, l'élève sans/avec profil ASCA, le surveillant, l'administrateur ASCA actif et désactivé, le Super Admin (amorçage), les autres rôles du site, et la **non-régression** des règles existantes (config publique, albums réservés, formulaire de contact, attribution des rôles).
Points garantis par les tests : aucune auto-attribution de rôle ; compte désactivé = aucun droit ; journal d'audit non modifiable, même par un administrateur ; média public seulement si publié **et** consentement vérifié ; accès refusé par défaut à toute collection non listée.
Lancer : voir `tests/rules/README.md` (Java 21 requis).

### Suite de tests complète
| Suite | Commande | Résultat |
|---|---|---|
| Unitaires (routes, permissions, critères, calculs, identifiants, CSV, workflow Phase 3, statistiques/archives/médias/journal Phases 4-5) | `node --test "tests/asca/*.test.js"` | 86 / 86 |
| Règles Firestore **et Storage** (émulateurs) | `firebase emulators:exec --only firestore,storage --project demo-lynaqe "node --test --test-concurrency=1 tests/rules/asca.rules.test.js tests/rules/asca.phase2.rules.test.js tests/rules/asca.phase3.rules.test.js tests/rules/asca.phase4.rules.test.js tests/rules/asca.storage.rules.test.js"` | 170 / 170 |
| Intégration Phase 2 (émulateurs Firestore + Auth, comptes simulés, tous les rôles) | `tests/e2e/phase2.e2e.mjs` | 85 / 85 |
| Intégration Phase 3 (rapports, initiatives, annonces, messagerie, notifications, contournements) | `tests/e2e/phase3.e2e.mjs` | 91 / 91 |
| Intégration Phase 4 (émulateurs Firestore + Auth + Storage : galerie, statistiques, archives, public, mobile) | `tests/e2e/phase4.e2e.mjs` | 65 / 65 |
| Intégration Phase 5 (journal d'audit, matrice des permissions, accès refusés, mobile) | `tests/e2e/phase5.e2e.mjs` | 35 / 35 |
| Sauvegarde / vérification / restauration (émulateurs) | `scripts/test-backup.mjs` | 16 / 16 |
| Intégration navigateur (site existant, menu Espace, ASCA Public/Privé, 7 rôles, mobile) | `tests/e2e/phase1-site.e2e.mjs` | 87 / 87 |

Le test d'intégration a confirmé que le site d'origine produit **déjà** 6 erreurs de console « permissions insuffisantes » pour un visiteur non connecté (collections réservées aux élèves/admins) ; ASCA n'en ajoute **aucune**.

## 6. Hypothèses de travail (matrice par défaut, à valider par la Direction)

La matrice est **conservatrice** : seul ce que le cahier énonce est accordé. Points à trancher :
1. Qui **valide** les évaluations : par défaut l'Administrateur ASCA (les surveillants saisissent et modifient tant que non validé).
2. Le **rapport hebdomadaire** est rédigé par l'administrateur de la classe ambassadrice.
3. **Annonces** : publiables par l'Administrateur ASCA et les surveillants.
4. **Initiatives** : qui peut en proposer n'est pas précisé (les élèves n'ont que la lecture pour l'instant).
5. **Directeur des études, Colonel, encadrement militaire** : lecture seule en attendant leur matrice spécifique.
6. **Galerie** : seuls les surveillants publient (comme demandé) ; l'administrateur valide.

## 7. Feuille de route et prérequis

| Phase | Contenu | Prérequis |
|---|---|---|
| 1 ✅ | Structure, routes, accès, tableau de bord, ASCA Public | — |
| 2 ✅ (partie sans serveur) | Utilisateurs, classes, calendrier, responsabilités, classe ambassadrice, évaluations, classements, critères | — (voir §10 pour ce qui reste tributaire des Cloud Functions) |
| 3 ✅ (partie sans serveur) | Rapports, initiatives, messagerie, annonces, notifications (flux intégré) | — (l'envoi hors site des notifications exige des Cloud Functions : voir §11) |
| 4 ✅ (partie sans serveur) | Galerie, archives, statistiques, espace public enrichi | — (règles Storage écrites et testées ; voir §12 pour les limites) |
| 5 | Journal d'audit, paramètres, App Check, tests d'émulateur, documentation d'exploitation | JDK 21 |

### Décisions nécessaires avant la Phase 2
- **Cloud Functions** : nécessitent le plan **Blaze** (facturation à l'usage, avec quota gratuit). À confirmer.
- **Identifiant scolaire** : Firebase Authentication fonctionne par e-mail. Pour une connexion par matricule, il faut soit une Cloud Function de correspondance, soit une convention d'e-mail technique (ex. `<matricule>@…`). À choisir.
- **Cinq critères d'évaluation** : intitulés, coefficients et formule de la note finale (configurables, mais il faut des valeurs initiales).

## 8. Déploiement (à ne faire qu'après validation)

1. **Sauvegarde** : les règles actuelles sont dans l'historique Git (commit `0a4b1a8`).
2. Relire `git diff firestore.rules`.
3. Tester dans le simulateur de règles de la console Firebase.
4. `firebase deploy --only firestore:rules` (puis `--only hosting`). Ne jamais déployer sans cette séquence.
5. Créer le premier profil dans `asca-users` (document `{role:'admin_asca', actif:true, nom:'…'}`) avec l'UID du compte concerné.

## 9. Observations sur l'existant (non modifiées)
- La règle `users/{userId}` autorise **tout utilisateur connecté à lire tous les profils de rôle** (`allow read: if isAuthenticated()`). À restreindre (lecture de son propre document + administration).
- L'écran de connexion Admin affiche les identifiants de comptes de démonstration (`buildDemoRoles`).

## 10. Phase 2 — modules sans serveur (réalisée)

### Modules disponibles
Classes et cycles · Utilisateurs (création, activation, import CSV) · Calendrier (jour, semaine, mois) · Responsabilités · Classe ambassadrice · Évaluations · Classements · Paramètres (critères). Les autres modules restent « à venir ».

### Les cinq critères d'évaluation (choisis)
Ils reprennent les « tâches communes » du cahier des charges, donc comparables entre toutes les classes :
1. Entretien de la salle de classe · 2. Entretien des tables et du mobilier · 3. Vérification des lumières et de l'équipement · 4. Entretien des espaces communs · 5. Respect des consignes collectives.
Chacun est noté sur 20. **Coefficients égaux (1) par défaut**, intitulés et coefficients configurables (module Paramètres). Chaque modification crée une **nouvelle version** ; une évaluation conserve la version utilisée lors de sa saisie (modifier un coefficient ne réécrit jamais les journées déjà validées). Aucun critère ne correspond aux tâches spécifiques ASCA : elles **ne peuvent pas** influencer le classement.

### Règles de calcul (testées)
Moyenne journalière = Σ(note × coef) / Σ coef, sur une journée **complète** (5 notes). Moyenne hebdomadaire = moyenne des journées complètes **validées** ; une journée non évaluée est **exclue**, jamais comptée zéro ; un seul arrondi final (2 décimales, robuste aux flottants). Classement : rang décroissant, ex æquo au même rang (1, 2, 2, 4), classes non évaluées à la fin, évolution par rapport à la semaine précédente.

### Cycle de vie d'une évaluation (imposé par les règles Firestore)
brouillon → soumise (surveillant du cycle ou administrateur) → **validée** (administrateur seul) → **verrouillée**. Une évaluation validée ne se corrige que par l'administrateur, avec **justification** et signature, journalisées. Identité (date, classe, cycle) immuable ; notes 0 à 20 ; cinq clés exactement ; une validée ne peut pas être supprimée.

### Classe ambassadrice
Identifiant de document **AAAA-Www_cycle** : le serveur lui-même interdit deux désignations contradictoires pour un cycle et une semaine. Modifier exige une justification. *Hypothèse : une classe ambassadrice par cycle et par semaine* (à confirmer).

### Comptes : convention d'e-mail technique
Identifiant scolaire → `<identifiant normalisé>@asca.lynaqe.sn` (minuscules, sans accents). Une vraie adresse e-mail est acceptée telle quelle. Mot de passe initial **aléatoire** (cryptographique, 12 caractères), affiché **une seule fois** et jamais conservé. Import CSV avec détection des doublons et rapport d'erreurs ligne par ligne.
⚠️ **Limites assumées** : ces adresses ne reçoivent pas de courrier → pas de réinitialisation par e-mail (un responsable remet un nouvel identifiant) ; le domaine `asca.lynaqe.sn` est configurable (`EMAIL_DOMAIN`) et doit appartenir à l'école ou être remplacé.

### Journal d'audit (sans serveur)
Ajout seul : auteur et heure **imposés** par la règle (impossible d'écrire au nom d'un autre, d'antidater, de modifier ou supprimer). **Limite** : sans Cloud Functions, l'écriture de l'événement est faite par le navigateur après l'opération (non atomique) : le journal est infalsifiable mais pas garanti exhaustif.

### Écarts assumés avec le cahier des charges (tributaires du plan Blaze)
| Exigence | Réalisé aujourd'hui | Avec Cloud Functions |
|---|---|---|
| Création de comptes par le SDK Admin | Seconde instance Firebase côté navigateur | SDK Admin ; **inscription libre désactivable** dans la console |
| Calculs officiels côté serveur | Calcul dans le navigateur, **rien n'est stocké** ; l'administrateur peut *publier* un classement (instantané) | Calcul et publication côté serveur |
| Audit exhaustif et atomique | Ajout seul, auteur/heure imposés | Écriture serveur dans la même opération |
| Réinitialisation de mot de passe | Impossible pour les e-mails techniques | Possible via le SDK Admin |

### Points de sécurité à connaître
- **Inscription libre Firebase** : tant que la création de compte par e-mail/mot de passe est active dans Firebase Authentication, n'importe qui peut créer un compte de connexion avec la clé publique du site. Un tel compte n'a **aucun droit** (tout passe par `asca-users`, créé par un responsable), mais l'idéal est de la désactiver dès que les Cloud Functions seront en place.
- **Hébergement** : `firebase.json` publie tout le dossier (`"public": "."`). Les dossiers `tests/`, `docs/` et `presentation/` sont désormais **exclus du déploiement**. À examiner : `CAHIER_DES_CHARGES.md`, `firestore.rules` et `storage.rules` restent publiés.
- **Mode émulateur** : `?emulator=1` n'a d'effet que sur `localhost` et utilise un projet de démonstration ; jamais actif en production.
- **Index Firestore** : toutes les requêtes n'emploient que des égalités ou une plage sur un seul champ (aucun index composite requis).

### Hypothèses ajoutées (à valider)
Une classe ambassadrice par cycle et par semaine · le classement compare toutes les classes (filtrable par cycle) · coefficients initiaux égaux · classement publié = instantané décidé par l'administrateur.

## 11. Phase 3 — rapports, initiatives, annonces, messagerie, notifications (réalisée, sans serveur)

### Rapports hebdomadaires (`asca-reports/AAAA-Www_cycle`)
- **Un rapport par cycle et par semaine**, rédigeable **uniquement par l'administrateur de la classe désignée ambassadrice** (la règle serveur relit `asca-ambassadors` : se faire passer pour la classe désignée est refusé).
- Sections : résumé, activités (obligatoires pour soumettre), résultats, difficultés, propositions (4 000 caractères au plus).
- Statuts : **brouillon → soumis → (à corriger ↔ soumis) → validé → archivé**. Validation ou demande de correction (**motif obligatoire**) par le surveillant du cycle (décision de la Direction, voir plus bas) ; archivage par l'administrateur. Le relecteur ne réécrit **jamais** le contenu ; un rapport validé est verrouillé ; un rapport n'est **jamais supprimé**.
- Lecture : auteur, administrateur, surveillant du cycle, rôles institutionnels ; une fois validé, tout membre de l'école connecté (voir les décisions de la Direction). Aucune exposition au public sans compte.

### Initiatives (`asca-initiatives`, mêmes statuts que l'espace public)
Proposée → en étude → acceptée → en préparation → en cours → réalisée, plus refusée / suspendue. L'administration crée, modifie, publie (espace public) et supprime. Le **surveillant fait avancer le statut des initiatives de son cycle uniquement** : chaque changement ajoute une ligne à `history` (la règle impose « ajout d'une seule ligne, anciennes lignes inchangées, dernier statut = statut courant ») ; un statut final ne se rouvre que par l'administration.

### Annonces (`asca-announcements`) et messages (`asca-messages`)
- Destinataires par **audience** `genre:identifiant` (`all:`, `cycle:lycee`, `classe:<id>`, `user:<uid>`). La règle vérifie la **cohérence** de la cible et le **périmètre** de l'expéditeur : un surveillant ne vise jamais « tous » ni un autre cycle.
- Annonces : publiées par l'administrateur et les surveillants ; lues uniquement par leurs destinataires une fois « publiée » (les brouillons ne sont vus que du personnel du cycle) ; les rôles institutionnels lisent les annonces publiées.
- Messages : **immuables** (expéditeur et heure imposés par le serveur), jamais lisibles par la Direction, le Colonel ou l'encadrement. **Réponse : uniquement par l'administrateur de classe destinataire** ; ni l'élève, ni le surveillant, ni l'administrateur ne répondent. Les réponses ne sont lues que par l'expéditeur, l'administration et leur auteur (un destinataire ne voit jamais la réponse d'un autre).
- *Choix à confirmer* : l'administrateur ASCA **lit tous les messages** (supervision, conforme à la matrice « Messagerie : lecture, création »).

### Notifications (flux calculé, sans écriture par un tiers)
Nouvelle annonce, message reçu, responsabilité de la semaine, désignation de la classe ambassadrice, évaluation validée (administrateur de classe), rapport à valider / à corriger / validé, évaluations à valider (administrateur). Chaque source est lue **avec les droits du compte** : personne ne peut écrire une notification pour un autre. La date de dernière consultation est stockée dans `asca-prefs/{uid}` (horodatage serveur, propre au compte). Fenêtre de 30 jours, 40 éléments au plus ; à la première visite, rien n'est présenté comme « nouveau ».
⚠️ **Limite** : une notification n'apparaît que lorsque la personne ouvre l'espace. L'envoi hors site (e-mail, notification sur téléphone) et les rappels automatiques exigent des Cloud Functions (plan Blaze).

### Autres changements
- `A.ctx().isAmbassadrice` s'appuie maintenant sur la **désignation de la plateforme** (`asca-ambassadors`, semaine en cours) et non plus uniquement sur l'ancienne donnée `config/asca` (qui reste le repli). Le tableau de bord affiche aussi ces désignations.
- Tout événement sensible (validation, correction, archivage, publication) est inscrit au journal d'audit (mêmes limites qu'en §10).

### Décisions de la Direction (tranchées après la Phase 3, appliquées)
1. **Rapports validés visibles de tous les membres de l'école** : tout compte ASCA actif (élève, administrateur de classe, surveillant, Direction…) lit les rapports *validés ou archivés* ; les brouillons, rapports soumis ou à corriger restent réservés à l'auteur, au surveillant du cycle, à l'administration et à la Direction. Toujours **pas d'exposition publique** (visiteurs sans compte).
2. **Les élèves proposent des initiatives, seuls ou en groupe** : un élève (ou un administrateur de classe) crée une proposition « proposée », non publiée, dans son cycle et sa classe, avec jusqu'à 10 co-auteurs (noms libres, 80 caractères). Il la modifie ou la retire tant qu'elle est « proposée » ; ensuite seul le surveillant du cycle la fait avancer et l'administration la publie.
3. **L'administrateur lit tous les messages** (supervision) : conservé.
4. **Le surveillant du cycle valide les rapports** (et demande les corrections) ; l'**administrateur ne valide plus**, il archive. *Conséquence à connaître* : un cycle sans surveillant actif ne peut pas voir ses rapports validés.

## 12. Phase 4 — galerie, archives, statistiques, espace public (réalisée, sans serveur)

### Galerie privée (Firestore `asca-media`, `asca-albums` + Storage `asca-media/<cycle>/<id>/<fichier>`)
Circuit imposé par les règles : le **surveillant téléverse** → l'**administrateur valide et vérifie le consentement** (photographies d'élèves mineurs) → le **surveillant du cycle publie**, et seulement une fiche *validée ET consentement vérifié*. L'invariant « publié ⇒ validé ET consentement vérifié » est contrôlé à chaque écriture ; l'administrateur peut dépublier, jamais publier ; retirer une validation dépublie. Public = validé + consentement + publié ; membres connectés = médias validés ; personnel = son cycle.
- **Storage** : images JPEG/PNG/WebP/GIF et vidéos MP4/WebM/MOV, 25 Mo au plus, *jamais d'écrasement*, SVG et PDF refusés ; droits dérivés de la fiche Firestore (`firestore.get` dans `storage.rules`). Un fichier publié ne se supprime que par l'administrateur.
- **Client** : les images sont réduites à 1920 px (JPEG) avant l'envoi ; en cas d'échec de l'écriture de la fiche, le fichier envoyé est supprimé.
- ⚠️ **Limite connue de Firebase Storage** : l'URL de téléchargement enregistrée dans la fiche contient un jeton d'accès ; quiconque la possède voit le fichier, quelles que soient les règles. Les fiches non validées ne sont lisibles que par le personnel du cycle, donc l'URL n'est pas divulguée, mais une URL partagée volontairement reste valide. Pour une confidentialité stricte il faudrait des URL signées à durée limitée (Cloud Functions).
- Les médias **publiés** n'apparaissent publiquement que si la fiche remplit les trois conditions (Phase 1 durcie : `validated` ajouté).

### Archives par année scolaire (`asca-archives/AAAA-AAAA`)
Année scolaire = septembre → août ; une semaine appartient à l'année de son jeudi (règle ISO). L'administrateur crée un **instantané définitif** : classements par semaine, classes ambassadrices, rapports, initiatives, médias, sans aucune note individuelle d'élève. La règle interdit toute modification ou suppression (même par l'administrateur) et impose l'auteur et l'heure. Export CSV des classements. Lecture : administration, surveillants, Direction.
⚠️ L'archive est calculée dans le navigateur à partir des données validées (limite d'environ 8 000 évaluations par année) ; avec les Cloud Functions elle serait calculée côté serveur.

### Statistiques
Calculées à la demande, jamais stockées : journées validées, classes évaluées, taux de couverture, rapports, initiatives, médias ; courbe hebdomadaire par cycle et moyennes par classe (SVG sans bibliothèque, valeurs en tableau). Une semaine ou une classe sans évaluation validée est « sans donnée », **jamais un zéro**. Chaque rôle ne voit que son périmètre (surveillant : son cycle ; Direction : tout, en lecture).

### Espace public enrichi
Galerie regroupée par album avec vidéos ; historique des classes ambassadrices alimenté par les désignations publiées de la plateforme (repli sur l'historique existant du site).

## 13. Phase 5 — journal d'audit, paramètres, sécurité, exploitation (réalisée)

- **Journal d'audit** (module `audit`, administrateur seul, lecture seule) : tableau des 500 derniers événements avec libellés lisibles, auteurs nommés, détail « avant / après », filtres (texte, type d'opération, rôle, période) et export CSV. Il rappelle honnêtement sa limite : **infalsifiable mais pas garanti exhaustif** (écriture par le navigateur, §10). Tous les contenus sont échappés.
- **Paramètres** : la **matrice des permissions** (18 modules × 7 rôles, droits conditionnels signalés, hypothèses de travail) s'affiche sous les critères ; c'est la même source (`permissions.js`) que celle qui construit les menus.
- **App Check** (reCAPTCHA v3) : branché, **inactif tant que la clé publique n'est pas renseignée** ; procédure d'activation progressive (observation avant application) dans `EXPLOITATION.md` §8.
- **Hébergement** : `firebase.json` exclut désormais aussi `scripts/`, les journaux, `CAHIER_DES_CHARGES.md`, `firestore.rules`, `storage.rules` et `firestore.indexes.json` (le site ne les utilise pas).
- **Sauvegarde et restauration** (`scripts/`) : export en lecture seule de toutes les collections `asca-*` (avec sous-collections), de `config/asca`, **des règles actuellement déployées** et, en option, des médias ; empreintes SHA-256 et vérification ; restauration vérifiée, protégée par double confirmation en production, qui ne supprime rien. Testées sur émulateur (restauration à l'identique). Les sauvegardes et les clés de compte de service sont exclues de Git.
- **Tests de bout en bout dans le dépôt** (`tests/e2e/`), avec leur README ; tous les modules étant développés, le test de la Phase 1 simule un module absent pour vérifier le message « à venir ».
- **Documentation** : `EXPLOITATION.md` (mise en service, sauvegarde, déploiement pas à pas, retour arrière, incidents, quotas), `SECURITE.md` (principes, garanties testées, risques résiduels), `GUIDE_UTILISATION.md` (par rôle).
