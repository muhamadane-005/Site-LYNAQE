# Vie scolaire (GOSCO / ASCO) — Phases 1 et 2 : audit et conception

*Rédigé le 18/12/2026. Aucune ligne de code du site n'a été modifiée à ce stade.*

## PHASE 1 — AUDIT DE L'EXISTANT

### 1.1 Contraintes techniques de la plateforme
| Constat | Conséquence pour la conception |
|---|---|
| Plan **Firebase Spark (gratuit)** : pas de Cloud Functions, donc pas de Custom Claims ni de SDK Admin utilisable depuis l'application. | « Côté serveur » = **règles Firestore** uniquement. Les rôles sont des documents Firestore lus par les règles ; aucun secret Admin n'existe dans le navigateur (et il n'y en aura pas). |
| Le rôle d'un compte vient de `users/{uid}.role`, écrit **par le Super Admin seul** (règles). Rôles applicatifs : `administration`, `eleve`, `prof`, `asca`. | Un élève ne peut jamais modifier son rôle. Je réutilise exactement ce principe pour les fonctions GOSCO/ASCO. |
| Comptes créés depuis l'application par le Super Admin (instance Firebase secondaire, `assets/js/auth/accounts.js`) : `users/{uid}` + `students/{uid}` (élève). Un seul compte Authentication par personne. | Aucune création de compte élève dans ce chantier : on **associe** un élève existant par son UID. |
| Les règles Firestore autorisent au plus 10 `get()/exists()` par requête. | Les permissions se calculent en **1 à 2 lectures** (profil `users` + une affectation à identifiant déterministe `{org}__{uid}`). |
| Le menu mobile hamburger commun (`priv-nav.js`) équipe déjà Administration, Professeur, ASCA privé et Espace élève. | Le nouvel espace privé Vie scolaire utilisera le même composant. |

### 1.2 GOSCO actuel (à transformer)
- **Administration** : panneau `gosco-admin` (membres, projets, actualités publiés dans `config/gosco`, import « seed » des membres) et panneau `join-requests-admin` (demandes d'adhésion, type `gosco`). Présents dans les menus **Super Admin** et **Administration**.
- **Espace élève** : page `#page-gosco` (réservée aux membres), avec un **bouton « Demander à rejoindre le GOSCO »** (`requestJoinGosco`) et un chat de groupe unique.
- **Collections** : `config/gosco` (membres/projets/actus, lecture = élèves actifs), `memberships/{uid}__gosco` (écriture admin seulement, lecture par l'intéressé), `join-requests/{uid}__gosco` (création par l'élève), `gosco-messages` (chat unique de tous les membres).
- Règles liées : `isGoscoMember()`, `memberships`, `join-requests`, `gosco-messages`, `config/gosco`.

### 1.3 « Décisions prises » — **n'existe pas**
Recherche faite dans `index.html`, `assets/js/**` (y compris ASCA) et les menus de rôles : **aucun volet, collection ni règle nommé « Décisions prises »**. Il n'y a donc **rien à supprimer ni à migrer** pour 1.2. (Seule une mention existe dans les documents de présentation, non liés au site.) → Point à confirmer avec vous (voir §Décisions).

### 1.4 Boîte à idées actuelle
- `config/boite.ouverte` (lecture publique, écriture `isManager()`), pilotée par le panneau `boite-admin` ; liste dans `idees-list`.
- `idees/{id}` : **création** par un élève actif ; **lecture / modification / suppression : Super Admin seul**. Aucun champ d'état de traitement n'existe : le champ `statut` sera ajouté sans toucher aux messages existants (absent = « reçue »).

### 1.5 ASCA existant — **sans rapport avec l'Assemblée scolaire**
ASCA est un **programme d'entretien et de classe ambassadrice** (19 modules : classes, calendrier, évaluations, classements, rapports, messagerie, annonces…), avec ses propres comptes (`users.role = 'asca'` + `asca-users`), 18 collections `asca-*`, et un espace public/privé. Il n'a **aucune ressemblance fonctionnelle** avec « ASCO = Assemblée scolaire ». Risque identifié : une seule lettre sépare les deux sigles.
→ **ASCA n'est ni modifié, ni supprimé, ni fusionné.** Les nouvelles données utilisent le préfixe **`vs-`** (jamais `asca-`), l'ASCO est identifié par `orgId = 'asco'`. Dans les interfaces, l'intitulé complet « Assemblée scolaire (ASCO) » sera toujours affiché.

### 1.6 Composants réutilisables
- `priv-nav.js/css` (menu hamburger), tableaux de bord de l'administration (`#adm-dash`), cartes/badges/tableaux (`components.css`, `admin.css`), `UAuth` (garde d'espace, observation du profil), modèle de **publication programmée** (`exercices` : `status` + `publishAt <= request.time` dans les règles), modèle de **messagerie** `asca-messages` (conversation + réponses), `Accounts` (création de comptes, déjà « élève », réutilisée telle quelle), tests e2e émulateurs (`tests/e2e/lib/accounts.mjs`).
- Nom de collision : l'espace élève a déjà une page **« Mon programme »** (emploi du temps). Le nouveau module s'appellera **« Mon programme annuel »** et sera placé dans une section distincte « Vie scolaire ».

## PHASE 2 — CONCEPTION

### 2.1 Principes
1. **Une seule source de vérité des fonctions : Firestore, jamais le navigateur.** Une affectation = un document `vs-membres/{org}__{uid}` (ID déterministe : un élève ne peut avoir qu'un mandat par organisation) lié à l'UID Authentication réel.
2. **Séparation GOSCO / ASCO par `orgId`** dans chaque document et dans chaque règle ; aucune donnée partagée ; aucune reprise automatique des membres d'une organisation dans l'autre.
3. **Le coordonnateur est un compte `users`** (rôle nouveau `vie_scolaire`, écrit par le Super Admin seul, avec `orgs: ['gosco','asco']`) ; **les présidents, vice-présidents et ministres restent des comptes `eleve`** : leur fonction vient de `vs-membres`, modifiable **uniquement** par le coordonnateur de l'organisation (ou le Super Admin).
4. **Un seul jeu de modules, deux hôtes** : les écrans (membres, fiches, messagerie, PV, programmes, activités, infos, idées) sont codés une fois (`assets/js/vs/`) et montés soit dans l'espace privé du coordonnateur, soit dans l'espace élève (présidents, VP, ministres), selon les droits.
5. Les règles Firestore appliquent tout ; l'interface ne fait que masquer.

### 2.2 Rôles et niveaux
`vs-membres.niveau` ∈ `president | vp1 | vp2 | ministre | autre`. Le libellé de la fonction (« Ministre de la Santé »…) est **libre et configurable** par organisation (`vs-organisations/{org}.fonctions`) ; seul le `niveau` pilote les droits.

### 2.3 Données Firestore (préfixe `vs-`)
| Collection | Contenu | Écriture |
|---|---|---|
| `vs-organisations/{gosco\|asco}` | nom, présentation publique, liste configurable des fonctions (clé, libellé, niveau), année, droit « idées » (ASCO) | coordonnateur de l'org, Super Admin |
| `vs-membres/{org}__{uid}` | uid, orgId, photo de profil/nom/prénom/classe/série (copie à l'affectation), fonction, niveau, statut (`actif`/`termine`), dates de mandat ; sous-collection `historique` (ajout seul) | coordonnateur de l'org, Super Admin |
| `vs-programmes/{org}__{uid}` | titre, description, objectifs, activités, calendrier, dates, résultats attendus, statut (`non_commence`, `en_cours`, `partiel`, `realise`, `en_retard`), avancement ; sous-collection `maj` (historique + commentaire, ajout seul) | **le ministre auteur** seul (son propre UID, niveau `ministre`, mandat actif) ; lecture : coordonnateur, président, VP de l'org |
| `vs-reunions/{id}` | orgId, titre, date, lieu, ordre du jour, présences `{uid: {nom, statut: present/absent/retard}}`, compte rendu, statut `brouillon`/`finalise`, auteur, révision ; sous-collection `revisions` (ajout seul, copie de la version précédente) | création/édition : VP1, VP2 de l'org et coordonnateur ; finalisé = modification seulement avec révision tracée |
| `vs-conversations/{id}` + `messages/{m}` | orgId, participants (UID), type `direct`/`groupe`, `lastRead[uid]`, horodatages | participants de la même org uniquement ; `lastRead` : on ne modifie que sa propre clé |
| `vs-activites/{id}` | orgId, titre, description, dates, lieu, responsable, statut (`a_venir`/`en_cours`/`terminee`), image, publication (`brouillon`/`programme`/`publie`/`retire`, `publishAt`) | coordonnateur, président de l'org |
| `vs-infos/{id}` | orgId, titre, contenu, catégorie, image, publication idem | coordonnateur, président de l'org |
| `idees/{id}` (existant) | + `statut`, `traitePar`, `traiteLe`, note | Super Admin, coordonnateur GOSCO ; ASCO selon `vs-organisations/asco.accesIdees` (lecture seule par défaut) |

**Lecture publique** : uniquement `vs-activites`/`vs-infos` avec `publication == 'publie'` et `publishAt <= request.time` (mécanisme déjà utilisé par les exercices), et `vs-organisations` (présentation). Brouillons, membres, PV, programmes, messages : jamais publics.

**Héritage conservé, jamais supprimé** : `memberships/{uid}__gosco`, `join-requests`, `gosco-messages`, `config/gosco`, `idees`. Les règles les passent en **lecture seule / création refusée aux élèves** (la fonction « demander à rejoindre » disparaît). Un outil du coordonnateur propose d'**importer** les anciens membres GOSCO dans `vs-membres` (acte explicite, jamais automatique).

### 2.4 Matrice des permissions
(C = créer, L = lire, M = modifier, S = supprimer / mettre fin ; « org » = uniquement son organisation)
| Action | Super Admin | Coordonnateur (org) | Président (org) | VP1 / VP2 (org) | Ministre | Membre simple | Élève non membre |
|---|---|---|---|---|---|---|---|
| Affecter / modifier / terminer un mandat | tout | **org** | ✗ | ✗ | ✗ | ✗ | ✗ |
| Lire membres et fiches | tout | org | org | org | org (liste) | org (liste) | ✗ |
| Programmes annuels | L | L org | L org | L org | **C/M le sien** | ✗ | ✗ |
| Réunions et PV | L | L org (finalisés et brouillons) | L org | **C/M leurs PV** (brouillon, finalisation, modification tracée) | ✗ | ✗ | ✗ |
| Listes de présence | L | L org | L org | **C/M leurs PV** | ✗ | ✗ | ✗ |
| Messagerie | ✗ (pas de lecture privée) | org | org | org | org | org | ✗ |
| Activités et informations | tout | C/M/publier org | C/M/publier org | ✗ | ✗ | ✗ | ✗ |
| Boîte à idées : ouvrir/fermer, traiter | **oui** | GOSCO : oui ; ASCO : selon droit | ✗ | ✗ | ✗ | ✗ | envoi seul (existant) |
| Données de l'autre organisation | selon rôle | ✗ | ✗ | ✗ | ✗ | ✗ | ✗ |
La messagerie n'est volontairement **pas lisible par le Super Admin** (conversations privées) ; il garde le contrôle des comptes et des affectations.

### 2.5 Interfaces
- **Espace privé « Vie scolaire »** (coordonnateur) : nouveau mode `vs` avec `UAuth` (espace `VIE_SCOLAIRE`), sidebar + menu hamburger commun ; sélecteur **GOSCO | ASCO** (le coordonnateur a les deux). Volets : Tableau de bord, Membres (liste, recherche, filtre, fiche, affectation), Programmes, Messagerie, Procès-verbaux, Communication et activités, Boîte à idées (GOSCO).
- **Espace élève** : section « Vie scolaire » ajoutée **uniquement** si une affectation active existe — président (tous les volets de gestion de son org, sauf affectations), VP (« Gestion des réunions et procès-verbaux »), ministre (« Mon programme annuel »), tous : « Messagerie ». La page GOSCO élève actuelle devient la messagerie et la fiche de son mandat.
- **Public** : page « Vie scolaire » (présentation, GOSCO, ASCO, actualités, activités en cours/à venir), badge d'organisation par publication.
- **Administration** : suppression de `gosco-admin` des menus ; `join-requests-admin` retiré du menu (documents conservés) ; boîte à idées : le Super Admin garde ses panneaux.

### 2.6 Création du compte du coordonnateur (sans rien créer en production)
Le guide final suivra l'implémentation. Principe : le Super Admin crée le compte **depuis l'application** (Comptes › type « Coordonnateur Vie scolaire »), qui écrit `users/{uid}` avec `role: 'vie_scolaire'` et `orgs: ['gosco','asco']` ; aucune clé Admin, aucune Custom Claim (impossible sur le plan gratuit). Je ne crée aucun compte.

### 2.7 Règles de sécurité prévues
`isVsCoord(org)` (profil `users` : rôle `vie_scolaire`, actif, `org in orgs`), `vsMember(org)` (affectation active), `vsLevel(org)`. Un élève ne peut ni créer ni modifier `vs-membres` (ni son niveau) ; programmes et PV vérifient `request.auth.uid`, l'organisation et le niveau ; l'identité (`uid`, `orgId`, auteur) est immuable ; les sous-collections d'historique sont en ajout seul ; la révocation d'un mandat (`statut: termine`) retire immédiatement tous les droits côté règles.

### 2.8 Tests prévus
Suite e2e émulateurs `vie-scolaire.e2e.mjs` + tests de règles (`tests/rules`) couvrant les 20 points de la mission, en particulier : isolation GOSCO/ASCO, tentatives d'auto-attribution, accès par un élève non membre, PV finalisé, messagerie lue/non lue, publication publique des seuls contenus publiés.
