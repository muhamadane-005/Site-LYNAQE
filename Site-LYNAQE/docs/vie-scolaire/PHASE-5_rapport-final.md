# Vie scolaire (GOSCO / ASCO) — Rapport final (phases 3 à 5)

*Rédigé le 18/12/2026. Rien n'est commité, poussé ni déployé : tout est dans l'espace de travail, testé sur les émulateurs Firebase.*

## 1. Ce qui a été réalisé

**Administration**
- Le panneau « GOSCO » et le panneau des demandes d'adhésion sont retirés des menus. Les données anciennes (`config/gosco`, `memberships`, `join-requests`, `gosco-messages`) sont **conservées** en lecture seule (aucune suppression).
- « Décisions prises » n'existe nulle part dans le code : rien à supprimer (confirmé avec vous).
- La **boîte à idées** est gérée par le coordonnateur GOSCO : activer / désactiver, liste, détail, état de traitement (reçue, en cours d'examen, traitée, non retenue) avec note et trace (qui, quand). Les idées existantes sont conservées. Le Super Admin garde son panneau « Boîte à idées » (supervision).
- Nouveau panneau Super Admin « Vie scolaire » (supervision : effectifs par organisation, et droit d'accès de l'ASCO à la boîte à idées : aucun / consultation / traitement).
- Nouveau rôle **`vie_scolaire`** (coordonnateur) : créé par le Super Admin dans « Administration et ASCA », type « Coordonnateur Vie scolaire (GOSCO / ASCO) », avec les organisations qu'il coordonne.

**Espace privé du coordonnateur** (porte Administration, même menu hamburger que les autres espaces) : tableau de bord, membres (liste, recherche, filtres, fiche, affectation, modification, fin de mandat, réactivation, fonctions et présentation publique configurables), messagerie, programmes annuels, réunions et PV (lecture), activités, informations, boîte à idées. Commutateur GOSCO / ASCO si les deux sont coordonnées ; **données totalement indépendantes**.

**Espace élève** : une entrée « GOSCO » et/ou « ASCO » n'apparaît **que** pour un élève affecté (et disparaît en direct à la fin du mandat, sans reconnexion). Selon la fonction :
- **Président** : les fonctions du coordonnateur pour son organisation (tableau de bord, membres en lecture, messagerie, suivi des programmes, PV en lecture, activités, informations) — sans pouvoir affecter ni retirer de membres.
- **Vice-présidents (1er / 2e)** : « Gestion des réunions et procès-verbaux » (création, titre, date, lieu, ordre du jour, liste de présence générée automatiquement avec présent / absent / en retard, rédaction du PV, brouillon → finalisé, auteur et date, modification d'un PV finalisé avec motif obligatoire et version précédente conservée) + suivi des programmes.
- **Ministres** : « Mon programme annuel » (saisie directe, sans document), états non commencé / en cours / partiellement réalisé / réalisé / en retard, pourcentage, commentaires, historique ; visible du coordonnateur, du président et des vice-présidents.
- **Autres membres** : tableau de bord, membres, messagerie.

**Messagerie** : conversations individuelles et de groupe reliées aux vrais comptes, horodatage serveur, non-lus en temps réel (badge dans le menu), persistance. GOSCO et ASCO sont séparés.

**Page publique « Vie scolaire »** (nouvelle entrée de navigation et du pied de page) : présentation du site, présentation de chaque organisation (texte modifiable par le coordonnateur), activités en cours / à venir / terminées, actualités et informations, badge GOSCO ou ASCO sur chaque publication, filtre par organisation. **Seul le contenu explicitement publié et dont la date de publication est échue** est public (brouillons, programmées et retirées ne le sont jamais).

**Adhésion** : un élève ne peut plus demander à rejoindre le GOSCO/ASCO ; seul le coordonnateur de l'organisation affecte (fiche liée au vrai UID, jamais de second compte).

## 2. Fichiers

**Créés** : `assets/js/vs/core.js`, `modules-membres.js`, `modules-travail.js`, `modules-publier.js`, `hosts.js` ; `assets/css/vs.css` ; `tests/rules/vie-scolaire.rules.test.js` ; `tests/e2e/vie-scolaire.e2e.mjs` ; `docs/vie-scolaire/*`.

**Modifiés** : `firestore.rules`, `storage.rules`, `firestore.indexes.json`, `index.html`, `assets/js/admin/{auth,panels,actions,comptes}.js`, `assets/js/auth/{accounts,universal}.js`, `assets/js/{nav,store,app}.js`, `assets/js/pages/eleve.js`, tests `privnav` / `public-ux` / `public-theme` / `exercices` (comptes d'entrées) et les README des tests.

**Supprimé** : `assets/js/pages/gosco.js` (ancienne page GOSCO).

**Non touchés** : tout le module ASCA (programme d'entretien / classe ambassadrice, collections `asca-*`, rôle `asca`). L'ASCO n'a **aucun lien** avec l'ASCA.

## 3. Architecture Firestore

| Collection | Contenu | Écriture |
|---|---|---|
| `vs-organisations/{gosco\|asco}` | présentation publique, fonctions configurables, `accesIdees` (ASCO) | coordonnateur de l'org (`accesIdees` : Super Admin seul) |
| `vs-membres/{org}__{uid}` (+ `historique`) | affectation : nom, classe, fonction, niveau (président, vp1, vp2, ministre, autre), statut actif/terminé, dates | coordonnateur de l'org ou Super Admin ; **jamais l'élève** |
| `vs-programmes/{org}__{uid}` (+ `maj`) | programme annuel du ministre et historique des mises à jour | le ministre pour le sien |
| `vs-reunions/{id}` (+ `revisions`) | réunion, présences, PV, statut brouillon / finalisé, révision | vice-présidents (leurs PV) ; révisions en ajout seul |
| `vs-conversations/{id}` (+ `messages`) | conversations de l'org, participants, `lastRead` | coordonnateur / président créent ; participants répondent |
| `vs-activites`, `vs-infos` | publication brouillon / publié / retiré + `publishAt` | coordonnateur ou président de l'org |
| `idees` (existant) | + `statut`, `traitePar`, `traiteLe`, `note` | coordonnateur GOSCO (ASCO selon `accesIdees`) ; contenu intangible |
| `users/{uid}` (existant) | rôle `vie_scolaire` + `orgs` | Super Admin seul |
| Storage `vs/{org}/{docId}/…` | image facultative (JPEG/PNG/WebP < 5 Mo) | coordonnateur ou président actif de l'org |

Aucune Cloud Function, aucun Custom Claim, aucun mot de passe / PIN dans Firestore, aucun secret Admin dans le navigateur : les **règles** sont la seule autorité.

## 4. Rôles et permissions (résumé)

| | Super Admin | Coordonnateur | Président | VP1 / VP2 | Ministre | Autre membre | Élève non affecté / visiteur |
|---|---|---|---|---|---|---|---|
| Affecter / retirer des membres | ✔ | ✔ (son org) | ✘ | ✘ | ✘ | ✘ | ✘ |
| Membres de l'org (lecture) | ✔ | ✔ | ✔ | ✔ | ✔ | ✔ | ✘ |
| Messagerie | ✘ (étanche) | ✔ crée / répond | ✔ crée / répond | répond | répond | répond | ✘ |
| Rédiger PV et présences | ✘ | ✘ (lecture) | lecture | **✔** | ✘ | ✘ | ✘ |
| Programmes (suivi) | ✔ | ✔ | ✔ | ✔ | le sien | ✘ | ✘ |
| Activités / informations | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | public : le publié seulement |
| Boîte à idées | ✔ | ✔ GOSCO (ASCO selon le droit accordé) | ✘ | ✘ | ✘ | ✘ | envoi par élève actif (inchangé) |

## 5. Règles modifiées

`firestore.rules` : rôle `vie_scolaire` (et `orgs`) créable par le Super Admin seul ; bloc « vs-* » (voir §3) avec assistants `isVsCoord`, `vsActive`, `vsIs`, `vsLead`… (au plus 2 lectures par vérification, limite de 10 respectée) ; `join-requests` et `gosco-messages` : plus aucune création (historique en lecture) ; `idees` : lecture / traitement par le coordonnateur, suppression Super Admin seul ; `config/boite` : écriture aussi pour le coordonnateur GOSCO ; lecture de `students` pour le rôle `vie_scolaire`.
`storage.rules` : dossier `vs/{org}/{docId}/…`.
`firestore.indexes.json` : deux index composites (`vs-activites`, `vs-infos` : `publication` ↑, `publishAt` ↓).

## 6. Tests (émulateurs uniquement)

| Suite | Résultat |
|---|---|
| Règles Firestore + Storage, **toutes** les suites (users, asca 1-4 + storage, exercices + storage, admin-ops, leçons, prof-espace, **vie-scolaire**) | **338 / 338** |
| dont `vie-scolaire.rules.test.js` | 37 / 37 |
| `vie-scolaire.e2e.mjs` (navigateur, 13 volets, émulateurs) | **126 / 126** |
| Non-régression e2e : `privnav` 158/158 · `public-theme` 76/76 · `public-ux` 74/74 · `login` 54/54 · `admin-ops` 20/20 · `lecons` 77/77 · `comptes` 45/45 · `home-sections` 113/113 · `phase2` 86/86 · `phase3` 91/91 · `phase4` 65/65 · `phase5` 35/35 · `militaire` 118/118 · `exercices` 117/117 · `prof` 40/40 | tous verts |
| `phase1-site.e2e.mjs` | **non relancé** (exige Internet et le vrai projet Firebase en lecture) |

Les anciens tests qui supposaient l'ancien site ont été mis à jour (entrée GOSCO retirée du menu élève : 7 → 6 entrées ; sept pages publiques au lieu de six ; sur petit écran, `exercices` ouvre désormais le tiroir hamburger avant de choisir un panneau — dérive antérieure à cette mission, due au menu hamburger).

### 6 bis. Anomalies trouvées par les tests et corrigées
1. Identifiant HTML dupliqué (`vs-cm`) entre le panneau de discussion et le champ du message.
2. **Boucle d'écriture infinie** : une conversation redevenait « non lue » tant que l'horodatage serveur de `lastRead` était en attente (crash du navigateur) → horodatages « estimés » + une seule écriture par message.
3. La page publique était refusée quand l'horloge de l'appareil avance sur le serveur → requêtes bornées avec marges de repli, comme le module Exercices.
4. Un panneau quitté continuait d'écouter en arrière-plan (la messagerie marquait des messages comme lus alors qu'on était ailleurs) → arrêt des écoutes à la sortie de chaque panneau et de chaque onglet.
5. Test de règles périmé (champ `noms` requis par la règle des conversations) mis à jour.

### Comportements à connaître
- Une publication apparaît sur la page publique environ **3 secondes** après sa date (marge d'horloge, identique à Exercices).
- Les messages console « Error loading collection … » (albums, gtd, idées, contacts…) existent depuis toujours : l'application tente de charger des collections réservées à d'autres rôles. Ils sont ignorés par ce test e2e et n'ont aucun effet fonctionnel.

## 7. Opérations manuelles (à faire par vous)

**Déploiement (rien n'a été déployé, il faut votre accord explicite)** — dans cet ordre, sur le projet `lynaqe-kaffrine` :
1. `firebase deploy --only firestore:indexes` (créer les index d'abord : la page publique les exige ; la construction peut prendre quelques minutes).
2. `firebase deploy --only firestore:rules,storage`.
3. Hébergement (Vercel / `firebase deploy --only hosting` selon votre habitude).
Ne déployez pas le site avant les règles : l'ancien site continuerait à fonctionner avec les nouvelles règles, mais pas l'inverse.

**Création du compte du coordonnateur (Ousmane Niokhor Thiam) — vous-même, aucun script, aucune clé de service** :
1. Connectez-vous à l'espace **Administration** avec votre compte **Super Administrateur** (e-mail + code habituel).
2. Menu **« Administration et ASCA »** → bouton de création de compte.
3. *Catégorie de compte* : **Coordonnateur Vie scolaire (GOSCO / ASCO)**. Prénom : Ousmane Niokhor ; Nom : Thiam.
4. *Adresse e-mail* : l'adresse réelle d'Ousmane (c'est son identifiant). Laissez le *mot de passe initial* vide (il est généré) ou saisissez-en un (8 caractères minimum) ; laissez cochée la case d'envoi d'un e-mail pour qu'il choisisse son mot de passe.
5. *Organisations coordonnées* : cochez **GOSCO et ASCO** (il couvre les deux).
6. Enregistrez. Le mot de passe initial s'affiche **une seule fois** : remettez-le à Ousmane de façon sûre.
7. Ousmane se connecte par la porte **Administration** avec son e-mail : il arrive directement dans « Vie scolaire — LYNAQE Kaffrine ». Le compte est un document `users/{uid}` `{ role: 'vie_scolaire', orgs: ['gosco','asco'], actif: true }` ; aucune clé de service ni script n'intervient.
8. Pour la boîte à idées côté ASCO : onglet Super Admin « Vie scolaire » → choisir l'accès (aucun par défaut).

**Premier paramétrage par Ousmane** : *Membres* → « Fonctions et présentation » (texte public de chaque organisation), puis « Affecter un élève » pour le président, les vice-présidents, les ministres, etc. Le mandat d'un élève se termine d'un clic (le compte élève n'est jamais supprimé).

**Anciennes données GOSCO** : aucune migration automatique (les anciens « membres » n'étaient pas des affectations de fonction). Elles restent consultables en lecture seule dans Firestore ; un outil d'import explicite n'a pas été construit — dites-le-moi si vous le souhaitez.

## 8. Non vérifiable ici
- Les index composites et l'envoi réel d'images dans Storage n'ont pas été testés contre la production (aucun accès autorisé) ; la règle Storage `vs/{org}/{docId}/…` (et l'envoi d'image depuis le formulaire) **n'a pas de test automatique** : à vérifier à la main après déploiement (publier une activité avec une image en tant que coordonnateur).
- Aucun test n'a été fait en production : à effectuer après déploiement avec le vrai compte coordonnateur.
