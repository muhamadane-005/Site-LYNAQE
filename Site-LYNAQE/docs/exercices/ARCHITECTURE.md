# Module « Exercices, devoirs et GTD » — architecture, décisions, mise en service

> État : **développé et testé sur émulateurs, non déployé en production.**
> Principe non négociable : la plateforme **distribue, consulte, organise et archive** les exercices. Les élèves travaillent **sur papier** et remettent leurs travaux **directement aux professeurs**. Il n'existe ni dépôt de copies, ni remise, ni correction en ligne, ni suivi de réalisation, ni note. Ce module est indépendant de « Notes et évaluations ».

## 1. Examen de l'existant (avant toute modification)

| Point | Constat |
|---|---|
| Technologie | HTML/CSS/JS classique, Firebase compat 10.12.2 (Auth, Firestore, Storage), un seul `index.html` ; pas de React ni de routeur |
| Espaces | `setMode('public' \| 'eleve' \| 'admin' \| 'prof' \| 'asca')`, pages par `showPage(id)` ; le tableau de bord d'administration est **piloté par le rôle** (`BASE_ROLES` dans `admin/auth.js`, panneaux via `openPanel` / `buildPanel`) |
| **Professeur** | **N'existe pas** : rôles existants = superadmin, proviseur, galerie, asca, lecon, gtd, eleve. Aucun espace professeur à « modifier » : il est créé |
| Espace GTD existant | `gtd/{groupId}` = groupes (nom, responsables, emploi du temps, membres, rapports), `membreUids` ; page « Mon GTD » (`pages/gtd.js`, `renderMyGTD`). **Les GTD existants sont des groupes nominatifs, pas des (niveau, série)** |
| Élèves | `students/{uid}` : `classe` (**texte libre**, ex. « Terminale S2 », « Première S1C », « 5M1 A »), `niveau` (**seulement « Collège » ou « Lycée »**), `serie` (« S1 » / « S2 » / vide), `actif` |
| Notifications | **Aucun système existant** |
| Niveaux, séries, matières | Aucune configuration : séries codées en dur dans le formulaire élève (S1, S2) ; liste de matières `MATS` (panels.js) |
| Documents | Storage utilisé pour les albums ; **Storage n'est pas activé sur le projet de production** (voir §9) |

### Conséquence de conception
Le cahier des charges demande de cibler « niveau + série » : le champ `niveau` existant (Collège/Lycée) est trop grossier, et `classe` est un texte libre. J'ai donc ajouté **un seul champ** aux fiches élèves, `niveauScolaire` (Collège, Seconde, Première, Terminale), **déduit du texte de la classe** (jamais deviné : « indéterminé » sinon) et **corrigeable** dans la fiche. Les niveaux, séries et classes proposés aux professeurs sont **calculés à partir des élèves actifs réels** (aucune série codée en dur : une Terminale S3 n'apparaît que si des élèves y sont).

## 2. Fichiers modifiés et ajoutés

**Ajoutés** : `assets/js/exercices-logic.js` (règles métier pures, testées), `assets/js/pages/exercices.js` (côté élève), `assets/js/admin/exercices.js` (côté professeur + Super Admin), `assets/css/exercices.css`, `tests/exercices/logic.test.js`, `tests/rules/exercices.rules.test.js`, `tests/rules/exercices.storage.rules.test.js`, `tests/e2e/exercices.e2e.mjs`.

**Modifiés (ajouts seulement ; aucune fonction existante réécrite)** :
- `index.html` : CSS + 3 scripts ; 2 entrées de menu élève **après** « Galerie » (les index des raccourcis existants ne bougent pas) ; pastille de nouveautés sur « GTD » ; conteneur `my-gtd-exos` au-dessus de `my-gtd-list` ; 2 pages (`page-exercices`, `page-programme`).
- `assets/js/pages/gtd.js` : **1 ligne** au début de `renderMyGTD` (affiche les exercices au-dessus des groupes ; le reste de la page est inchangé).
- `assets/js/pages/eleve.js` : chargement des exercices en fin de `loadMyMemberships` (erreur isolée : ne gêne rien d'autre).
- `assets/js/nav.js` : 2 lignes dans `showPage`.
- `assets/js/admin/auth.js` : rôle `prof` dans `BASE_ROLES` ; 2 entrées Super Admin ; mémorisation du profil.
- `assets/js/admin/panels.js` : 2 crochets (`buildPanel`, `openPanel`) + champ « Niveau scolaire » dans la fiche élève.
- `assets/js/admin/actions.js` : `niveauScolaire` à l'enregistrement/lecture d'un élève.
- `firestore.rules`, `storage.rules`, `firestore.indexes.json`.

## 3. Intégration à l'espace GTD existant

On **ne crée pas** de second espace GTD et on ne reconstruit rien. La page « Mon GTD » affiche désormais, **au-dessus** des groupes existants (inchangés : emploi du temps, responsables, membres, rapports), une section « Exercices des séances GTD » : *séances de la semaine*, *prochaines séances GTD*, *anciennes séances* (repliées). Un élève sans groupe GTD voit tout de même les exercices destinés à son niveau et à sa série.

## 4. Modèle de données

`exercices/{id}` — type `classe` ou `gtd`, `titre`, `consignes`, `matiere`, `chapitre`, `infos`, **`cibleKeys`**, `classes` (classe) ou `niveau` + `serie` (GTD), `seanceDate` (AAAA-MM-JJ) et `seanceHeure` (facultative) pour un GTD, `dateRealisation` pour une classe, **`publishAt`** (date de publication, distincte de la séance), `status` (brouillon · programmé · publié · archivé), `profUid`, `profNom`, `documents` (nom, chemin Storage, taille, type — **pas d'URL** : l'adresse est résolue à l'ouverture, sous contrôle des règles), `revision`, `createdAt`, `updatedAt`, `modifiedAt`, `archivedAt`, `sourceId`.

`cibleKeys` : `classe:Terminale S1` ; `gtd:Terminale|S1` ; `gtd:Terminale|*` (toutes les séries). Un élève reçoit un exercice si **l'une de ses clés** y figure ; ses clés viennent de **sa propre fiche** : sa classe, `niveauScolaire|serie`, `niveauScolaire|*`. Le professeur ne sélectionne **jamais** d'élève et ne lit **jamais** les fiches des élèves.

Autres : `config/scolarite` (niveaux, séries, classes réels — écrit par le Super Admin), `users/{uid}` rôle `prof` (+ `nom`, `matieres`), `exercices-prefs/{uid}` (dernière consultation des nouveautés), `exercices-favoris/{uid}`. **Aucune collection de remises, de copies, de réponses ou de notes.**

## 5. Publication programmée sans serveur

Un exercice « programmé » devient lisible **à l'heure de publication, sans intervention de personne ni Cloud Function** : la règle serveur impose `publishAt <= heure du serveur` à la lecture, et un brouillon n'a **jamais** de `publishAt` (invariant imposé à l'écriture). Vérifié sur l'émulateur : un exercice programmé dans 2,5 s est refusé puis devient lisible sans aucune écriture.
Deux détails techniques importants :
1. Le serveur **refuse toute requête dont la borne de publication est postérieure à son horloge**, même de 30 secondes. L'application cale donc l'horloge de l'appareil sur celle du serveur (en-tête `Date` de l'hébergement, délai maximum de 4 s pour ne jamais retarder l'espace de l'élève), applique une marge de 3 s, et se replie sur des marges plus larges si l'horloge de l'appareil est très en avance.
2. **Avec le SDK Firebase du navigateur, l'heure vue par les règles peut être celle de l'ouverture de la connexion** (constaté sur l'émulateur : elle vieillit avec la page et retardait les publications récentes). Les exercices de l'élève sont donc demandés par **requêtes HTTP (REST)**, dont l'heure serveur est celle de chaque requête ; le SDK n'est qu'un repli. À vérifier une fois en production (voir §9, contrôle final).
**Conséquence : une publication apparaît chez l'élève ~3 s après l'heure choisie**, dès qu'il ouvre ou recharge la page (les données de plus d'une minute sont rechargées à l'ouverture d'une page, et toutes les 5 minutes pendant qu'il la consulte).

## 6. Rôles et permissions (appliqués par `firestore.rules` / `storage.rules`)

| Rôle | Peut |
|---|---|
| **Professeur** (`prof`) | créer des exercices (classe et GTD) ; lire, modifier, archiver **les siens** ; supprimer un **brouillon** ou une publication **programmée pas encore échue** ; téléverser des documents **dans son dossier** |
| **Élève actif** | lire les exercices qui le ciblent, **une fois la publication échue** ; favoris et dernière consultation propres |
| **Super Admin** | lire tout, supprimer, créer les comptes professeurs, enregistrer la configuration niveaux/séries/classes |
| **Proviseur** | lire tout |
| Autres rôles, visiteurs, élèves désactivés | rien |

Un exercice **publié ou archivé ne se supprime pas** (le professeur l'archive : consignes et documents conservés ; la direction seule peut supprimer). Auteur, type et date de création sont **immuables** ; la version augmente de 1 à chaque enregistrement.

## 7. Notifications (calculées, sans écriture pour un tiers)

À l'ouverture de l'espace, l'élève voit « Nouveautés » : **nouvel exercice** (au moment où la publication est échue) ou **exercice modifié** après publication, avec matière, titre, date de séance et professeur ; pastille sur « GTD » et « Exercices » ; **un clic ouvre directement l'exercice** dans l'espace GTD existant (ou la page Exercices). « Tout marquer comme lu » enregistre la date de dernière consultation (propre à l'élève). Limite : pas d'envoi hors site (e-mail/téléphone) sans Cloud Functions.

## 8. Fonctions élève et professeur

**Professeur** (Administration → compte professeur) : *Exercices de classe*, *Exercices GTD* (formulaire avec niveau, série **issus de la configuration réelle**, « toutes les séries », date et heure de séance, date de publication immédiate ou programmée, brouillon), documents (PDF, Word, images), *Ma banque* (par matière et chapitre : réutiliser, dupliquer, republier pour d'autres destinataires — les documents sont copiés), *Calendrier et historique* (grille mensuelle des séances GTD, prochaines/passées/programmées/brouillons/archivées, historique des publications). Rappel permanent : travail sur papier.
**Élève** : page GTD enrichie, page *Exercices* (recherche, filtres matière / professeur / chapitre / période, favoris, aperçu PDF et images, téléchargement, impression d'un exercice, archives), page *Mon programme de travail* (exercices de classe + GTD de la semaine, visuellement distincts, cliquables, sans aucune saisie).

## 9. Prérequis de mise en service (à faire dans cet ordre)

1. **Activer Firebase Storage** (console ; le plan Blaze peut être exigé) — *sans lui tout fonctionne sauf les pièces jointes* : l'enregistrement d'un exercice avec document échoue avec un message clair, un exercice sans document fonctionne.
2. Sauvegarde vérifiée (`docs/asca/EXPLOITATION.md` §3), tests, relecture du diff des règles.
3. `firebase deploy --only firestore:indexes` — **index composite** `exercices (cibleKeys CONTAINS, publishAt ASC)` : sa construction prend quelques minutes ; **les élèves ne verront aucun exercice tant qu'il n'est pas « Activé »** (console Firestore → Index).
4. `firebase deploy --only firestore:rules,storage` puis `--only hosting`.
5. Super Admin → **Niveaux, séries, classes** → *Enregistrer la configuration et compléter les fiches* (donne leur `niveauScolaire` aux élèves existants ; liste ceux dont le niveau reste indéterminé à corriger à la main).
6. Super Admin → **Professeurs** : créer le compte (prénom, nom, matricule, matières, classes) — l'identifiant de 8 caractères et le PIN initial 0000 sont générés par les Cloud Functions (voir `docs/auth/`). Les professeurs se connectent par **Espace → Professeur** (`#/espace/professeur`), au même niveau qu'Administration, Élève et ASCA : un seul espace par rôle (un professeur qui clique sur « Administration » est conduit dans l'espace Professeur ; un autre compte est refusé dans l'espace Professeur sans être déconnecté). L'écran réutilise la connexion et le tableau de bord pilotés par le rôle, il n'y a donc pas de seconde application.

## 10. Tests

| Suite | Résultat |
|---|---|
| Unitaires de la logique (`tests/exercices/logic.test.js`) : niveaux déduits, ciblage, visibilité, validation, séances, programme, filtres, notifications | 26 / 26 |
| Règles Firestore (`tests/rules/exercices.rules.test.js`) : scénarios 1 à 4, publication programmée, requêtes de liste, permissions, **absence de toute remise numérique**, non-régression | 46 / 46 |
| Règles Storage (`tests/rules/exercices.storage.rules.test.js`) | 12 / 12 |
| Parcours navigateur (`tests/e2e/exercices.e2e.mjs`) : scénarios 1 à 5 de bout en bout, documents réels, notifications, programme, favoris, impression, contournements, mobile | 112 / 112 |

Constats faits grâce aux tests, corrigés : la **première visite** d'un élève fixe automatiquement son point de départ des nouveautés (sinon rien n'était jamais « nouveau ») ; le menu de l'espace élève, qui **débordait déjà de la page sur téléphone** (451 px pour 390), défile désormais dans son cadre.

## 11. Limites assumées

- Le niveau scolaire est **déduit du texte libre de la classe** : une classe au nom inhabituel sera « indéterminée » et devra être précisée dans la fiche élève (l'élève ne reçoit alors pas de GTD jusque-là, jamais de devinette).
- Publication à ~3 s près (voir §5) ; **contrôle à faire une fois en production** : publier un exercice « immédiat » et vérifier qu'il apparaît sans recharger la page de l'élève au-delà de quelques secondes (le comportement de l'heure des règles sur connexion longue n'a été observé que sur l'émulateur). Pas d'envoi de notifications hors du site.
- Les URL de téléchargement Storage contiennent un jeton d'accès ; elles ne sont **jamais enregistrées** dans la base (résolues à l'ouverture, sous contrôle des règles) mais restent valables pour qui les reçoit.
- Les pièces jointes d'un exercice dupliqué sont copiées côté navigateur (best effort).

## 12. Espace professeur complet (tableau de bord, classes, emploi du temps, affectations)

> Ajouté lors de la reprise du projet. **Aucune donnée fictive** : chaque écran lit des données réelles (profil, exercices, élèves) et dit honnêtement quand elles manquent.

| Écran | Source des données | Remarques |
|---|---|---|
| **Tableau de bord** (`pr-dash`) | `users/{uid}` (matières, classes, emploi du temps) + ses `exercices` | compteurs publiés / programmés / brouillons / archivés ; classes et matières ; cours du jour ; prochaines séances GTD ; publications programmées ; historique des publications ; avertissements (aucune classe affectée, scolarité non enregistrée) |
| **Mes classes** (`pr-classes`) | `users/{uid}.classes` + `students` (requête `where classe == …`) | niveau, série, effectif, exercices de la classe ; liste des élèves **chargée à la demande** |
| **Emploi du temps** (`pr-edt`) | `users/{uid}.emploiDuTemps` | **saisi par l'administration** (panneau « Professeurs ») ; lecture seule ; vide ⇒ message explicite |

**Affectations (sécurité par les règles, pas par l'interface)** — `functions/src/core.js` calcule à la création/modification d'un professeur :
* `classes` : choisies parmi les classes **réelles** (`config/scolarite`) ;
* `cibleAllowed` : `classe:<classe>` pour chaque classe + `gtd:<niveau>|<série>` et `gtd:<niveau>|*` d'après les **élèves réels** de ces classes ;
* `emploiDuTemps` : créneaux validés (jour, heures cohérentes, matière), triés.

`firestore.rules` : (1) un professeur lit une fiche `students` **seulement si sa classe figure dans `users/{uid}.classes`** (requête filtrée obligatoire) ; (2) `exoFieldsOk` impose `cibleKeys ⊆ cibleAllowed` quand ce champ existe — un professeur sans classe affectée ne peut donc rien diffuser (brouillons seulement), et un compte antérieur à cette gestion (sans `cibleAllowed`) n'est pas restreint (compatibilité) jusqu'à ce que l'administration renseigne ses classes. Le formulaire d'exercice ne propose que les classes, niveaux et séries du périmètre ; les règles restent juges.

**Ce qui n'existe volontairement pas** : dépôt de copies, correction en ligne, notes, suivi des devoirs rendus (internat : le travail se fait sur papier, les professeurs vivent avec les élèves). **Emploi du temps** : le cahier des charges le prévoit (§10.5) mais aucune donnée n'existait ; il est donc **saisi par l'administration** plutôt qu'inventé. Un emploi du temps de l'établissement complet (toutes classes, toutes matières) reste à concevoir.

**Données lues par un professeur sur les élèves de ses classes** : nom, prénom, matricule, classe, série, niveau (la fiche contient aussi l'année scolaire ; **jamais** de PIN ni de hachage, qui sont dans `credentials`, illisible).
