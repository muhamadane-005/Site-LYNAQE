# CAHIER DES CHARGES — Version de suivi

## Site institutionnel public et plateforme numérique de gestion scolaire

### LYNAQE de Kaffrine

**Lycée Nation Armée pour la Qualité et l'Equité**

> **Note de cadrage.** Ce document reprend le cahier des charges original (v1.0) et l'annote pour refléter **l'état réel du code au 23/09/2026** (dossier `Site-LYNAQE/`). Chaque rubrique porte un statut. Le texte original du cahier est conservé afin de servir de cible ; seul l'état d'avancement est ajouté.
>
> **Légende des statuts**
> - ✅ **Fait** — implémenté et fonctionnel dans le code actuel
> - 🔶 **Partiel** — existe sous une forme réduite ou différente de ce qui est décrit
> - ⏳ **À faire** — non commencé
> - ➖ **Hors périmètre actuel** — aucune trace dans le code, ni modèle de données correspondant

---

## 0. SYNTHÈSE DE L'ÉTAT D'AVANCEMENT

Le projet existant est aujourd'hui un **site vitrine institutionnel + CMS de contenu éditorial** (SPA Firebase — `index.html` unique, pas de framework, pas de backend serveur). Ce n'est **pas encore** la plateforme de gestion scolaire (notes, bulletins, absences, paiements, dossiers élèves) décrite dans le cahier des charges.

| Bloc du cahier | Statut global | Résumé |
| --- | --- | --- |
| Site institutionnel public (§7) | 🔶 Partiel | Un site public riche existe, mais avec une **arborescence différente** de celle demandée (voir §4.1) : vie scolaire/militaire/associative bien couverte, volet « institutionnel classique » (présentation, administration, formations, internat, cantine) quasi absent. |
| Espace Administrateur (§8) | 🔶 Partiel | Authentification Firebase + rôles + règles de sécurité en place ; mais c'est un CMS de contenu (leçons, albums, GTD, palmarès…), pas une administration de comptes/élèves. |
| Espace Direction (§9) | 🔶 Très partiel | Un rôle « Proviseur » existe (message d'accueil, rapports GTD, un onglet « à valider » vide). Aucune gestion élèves/classes/pédagogie/bulletins. |
| Espace Enseignant (§10) | ➖ Non fait | Pas d'espace enseignant au sens pédagogique. Les rôles « Resp. ASCA/Leçon/Galerie/GTD » gèrent du contenu, pas des classes ou des notes. |
| Espace Élève (§11) | 🔶 Très partiel | Existe mais limité à 3 rubriques : mon groupe GTD, mes clubs, galerie. Pas de notes/bulletins/absences. |
| Espace Parent (§12) | ➖ Non fait | Aucun rôle, aucune donnée parent dans le modèle actuel. |
| Espace Comptabilité (§13) | ➖ Non fait | Aucune notion de frais/paiement dans le modèle actuel. |
| Gestion scolaire (élèves, classes, matières, notes, bulletins, absences, EDT) §14-18 | ➖ Non fait | Aucune de ces entités n'existe dans Firestore aujourd'hui. |
| Notifications multicanal (§19) | 🔶 Amorcé | Notification interne minimale (boîte à idées) ; e-mail/SMS/WhatsApp non intégrés. |
| Internat / Cantine (§20-21) | ⏳ Quasi rien | Une seule mention en FAQ pour l'internat ; rien pour la cantine. |
| Clubs / vie scolaire / militaire (§22) | ✅ Fait | Bien plus développé que ce que demandait le cahier (organigramme militaire complet, GOSCO, GTD, ASCA). |
| Modèle de données (§23) | ➖ Non fait | Seules les entités éditoriales existent (leçons, albums, clubs, FAQ, GTD, palmarès, journal) + `users{role, gtdId}`. Aucune entité Élève/Enseignant/Classe/Note/Bulletin/Paiement. |
| Architecture technique (§24) | 🔶 Différente | Firebase Auth + Firestore + Storage en place. **MS SQL absent**, pas de backend serveur. Frontend en HTML/CSS/JS vanilla, pas de framework. |
| Sécurité (§25) | 🔶 Partiel | Auth + règles Firestore par rôle actives. Faille Storage (écriture ouverte) **corrigée le 23/09/2026** — voir §25. Journalisation et sauvegarde restent à faire. |

---

## 1. INFORMATIONS GÉNÉRALES

| Rubrique | Informations |
| --- | --- |
| **Établissement** | LYNAQE de Kaffrine |
| **Signification** | Lycée Nation Armée pour la Qualité et l'Equité |
| **Statut** | Établissement public |
| **Localisation** | Kaffrine, Sénégal |
| **Téléphone** | 78 923 08 78 |
| **E-mail** | lynaqekaffrine@gmail.com |
| **Site actuel** | https://lynaqe-kaffrine.web.app/ |
| **Année de création** | 2026 |
| **Année scolaire concernée** | 2026-2027 |
| **Devise / slogan** | À définir |
| **Activités** | Enseignement, activités sportives et culturelles |
| **Internat** | Oui |
| **Cantine** | Oui |

> **✅ Corrigé le 23/09/2026.** Le footer, la page Contact (`index.html`) et le pied de page des PDF ASCA (`assets/js/pages/asca.js`) affichaient encore des coordonnées de **placeholder** (`33 333 33 33` / `contact@lynaqe.sn`). Ils affichent désormais les coordonnées officielles : `78 923 08 78` / `lynaqekaffrine@gmail.com`.

### Description de l'établissement

*(inchangé — cf. version originale)*

---

## 2. PRÉSENTATION DU PROJET

*(objectif cible inchangé)*

> **État actuel : 🔶 Partiel.** L'existant couvre bien la partie « site institutionnel public » côté vie scolaire/associative/militaire, mais la « plateforme privée de gestion scolaire » (élèves, enseignants, classes, notes, bulletins, paiements…) n'existe pas encore. La plateforme privée actuelle est un back-office de publication de contenu à 6 rôles éditoriaux (superadmin, proviseur, galerie, asca, lecon, gtd), différents des 6 rôles métier visés par ce cahier (Administrateur, Direction, Enseignant, Élève, Parent, Comptabilité).

---

## 3. OBJECTIFS DU PROJET

| # | Objectif | État actuel |
| --- | --- | --- |
| 1 | Valoriser l'établissement | ✅ Site public riche : palmarès, vie militaire, GOSCO, GTD, clubs, galerie, journal scolaire |
| 2 | Centraliser la gestion scolaire | ⏳ Aucune plateforme scolaire commune ; le CMS actuel ne gère que du contenu éditorial |
| 3 | Faciliter le suivi des élèves (notes, bulletins, absences) | ⏳ Non démarré |
| 4 | Faciliter le travail des enseignants (saisie notes, évaluations) | ➖ Aucun espace enseignant pédagogique |
| 5 | Faciliter le travail de la direction | 🔶 Espace « Proviseur » existant mais limité à un message d'accueil, des rapports GTD et un onglet « à valider » actuellement vide |
| 6 | Impliquer les parents | ➖ Aucun espace parent |
| 7 | Moderniser le suivi financier | ➖ Aucun module financier |
| 8 | Améliorer la communication (interne, e-mail, WhatsApp, SMS) | 🔶 Notification interne minimale via la « boîte à idées » ; aucun canal e-mail/SMS/WhatsApp intégré |

---

## 4. PÉRIMÈTRE DU PROJET

### 4.1 Site institutionnel public

| Rubrique prévue | État actuel |
| --- | --- |
| Accueil | ✅ Fait — slider, messages direction, stats clés, footer |
| Présentation du LYNAQE (histoire, mission, vision, valeurs) | ⏳ Pas de page dédiée |
| Mot du responsable de l'établissement | 🔶 Partiel — « Messages de la direction » sur l'accueil (Commandant + Directeur des études), mais pas de page dédiée séparée ni de responsable d'établissement identifié comme tel |
| Administration | ⏳ Pas de page |
| Enseignants | ⏳ Pas de page (seuls les noms d'encadrants de clubs apparaissent) |
| Classes | ⏳ Pas de page dédiée à l'organisation des classes |
| Formations et filières (S1/S2) | ⏳ Pas de page |
| Actualités | 🔶 Couvert partiellement par le Journal scolaire et les actualités GOSCO, sans rubrique « Actualités » générique unifiée |
| Événements | 🔶 Dispersé (agenda militaire, archives ASCA), pas de page « Événements » dédiée |
| Galerie photos et vidéos | ✅ Fait — page Galerie avec filtres par catégorie, lightbox, albums |
| Résultats scolaires | 🔶 Le Palmarès couvre les distinctions/concours ; pas de page « résultats » (taux de réussite bac/BFEM déjà affichés en page d'accueil sous forme de 2 chiffres clés) |
| Vie scolaire | ✅ Fait — répartie sur plusieurs pages (Leçon de vie, ASCA, GOSCO) |
| Clubs et activités | ✅ Fait |
| Internat | ⏳ Une seule mention en FAQ, pas de page dédiée |
| Cantine | ⏳ Aucune mention dans le code actuel |
| Contact | 🔶 Coordonnées, carte Google Maps et FAQ présentes ; le formulaire de contact **n'envoie rien** (bouton déclenche juste un message de confirmation visuel) |
| Localisation | ✅ Fait — intégrée à la page Contact (carte interactive) |
| Connexion | 🔶 Pas de bouton unique « Connexion » avec redirection automatique par rôle ; deux boutons distincts dans la barre du haut (« Espace élève » / « Espace admin ») que l'utilisateur choisit lui-même |

### 4.2 Plateforme privée

| Espace prévu | État actuel |
| --- | --- |
| Administrateur | 🔶 « Super Admin » existant, mais rôle de gestion de **contenu** (leçons, albums, GTD, palmarès, journal, GOSCO, clubs, FAQ, militaire, boîte à idées), pas d'administration technique de comptes |
| Direction | 🔶 Rôle « Proviseur » très limité (voir §9) |
| Enseignant | ➖ Non implémenté |
| Élève | 🔶 Espace élève limité à GTD/Clubs/Galerie |
| Parent | ➖ Non implémenté |
| Comptabilité | ➖ Non implémenté |

Les rôles réellement définis dans le code (`assets/js/admin/auth.js`, `firestore.rules`) sont : **superadmin, proviseur, galerie, asca, lecon, gtd**, plus une valeur `eleve` gérée à part sans tableau de bord dédié.

---

## 5. ORGANISATION PÉDAGOGIQUE

> **État actuel : ➖ Non modélisé.** Il n'existe aujourd'hui aucune notion de « classe » scolaire (collège/lycée, niveau, série S1/S2) ni d'« année scolaire » dans Firestore. Le seul regroupement d'élèves qui existe est le **groupe GTD** (Groupe de Travail Disciplinaire), qui est une structure transversale d'activité (6 élèves mixtes + 2 responsables), pas une classe au sens réglementaire.

*(contenu cible original inchangé : Collège/Lycée, séries S1/S2, gestion multi-années scolaires à partir de 2026-2027)*

---

## 6. UTILISATEURS ET RÔLES

| Rôle du cahier | Existe dans le code ? | Rôle réel le plus proche |
| --- | --- | --- |
| Visiteur | ✅ | Visiteur du site public |
| Administrateur | 🔶 | `superadmin` (contenu, pas comptes/élèves) |
| Direction | 🔶 | `proviseur` (message + rapports GTD + validation vide) |
| Enseignant | ➖ | — |
| Élève | 🔶 | `eleve` (GTD/Clubs/Galerie uniquement) |
| Parent | ➖ | — |
| Comptabilité | ➖ | — |
| *(non prévus par le cahier)* | ✅ | `galerie`, `asca`, `lecon`, `gtd` — rôles éditoriaux propres au site actuel |

---

## 7. SITE INSTITUTIONNEL PUBLIC

> **État actuel global : 🔶 Partiel — périmètre différent.** Le menu public réellement en ligne (`index.html` #nav) est : **Accueil, Palmarès, Leçon de vie, ASCA, Galerie, Journal, GTD, GOSCO, Clubs, Militaire, Contacts**, plus une bannière « Boîte à idées ». Il ne correspond pas terme à terme aux rubriques 7.1 à 7.16 ci-dessous ; le tableau §4.1 fait la correspondance détaillée.

### 7.1 Page d'accueil — ✅ Fait
Slider (3 diapositives), messages de la direction (Commandant + Directeur des études), 3 statistiques clés, footer avec réseaux sociaux, accès rapides via la nav. *(Chiffres clés actuellement à `0` ou `—` tant que non renseignés dans Firestore `config/stats`.)*

### 7.2 à 7.4 — Présentation / Mot du responsable / Administration — ⏳ / 🔶
Pas de rubriques dédiées ; seul le bloc « Messages de la direction » de la page d'accueil s'en rapproche partiellement.

### 7.5 Enseignants — ⏳ À faire
### 7.6 Formations et filières — ⏳ À faire
### 7.7 Classes — ⏳ À faire

### 7.8 Actualités / 7.9 Événements — 🔶 Partiel
Le **Journal scolaire** (numéros publiés + fil d'actualités) et les **actualités GOSCO** remplissent une partie de ce rôle, sans rubrique unifiée « Actualités/Événements ».

### 7.10 Galerie — ✅ Fait
Filtres par catégorie (solidarité, aperçu, remises de prix, sport, culture, vie scolaire), lightbox, recherche d'albums.

### 7.11 Résultats scolaires — 🔶 Partiel
Le **Palmarès** présente les distinctions individuelles (concours), pas des résultats d'examens agrégés. Les taux bac/BFEM existent comme 2 chiffres sur l'accueil.

### 7.12 Vie scolaire — ✅ Fait (répartie sur plusieurs pages : Leçon de vie, ASCA, GOSCO, Clubs)
### 7.13 Internat — ⏳ Une ligne de FAQ seulement
### 7.14 Cantine — ⏳ Rien
### 7.15 Contact — 🔶 Partiel
Coordonnées (à corriger, voir §1), carte Google Maps intégrée, FAQ dynamique (Firestore `faq`). Le **formulaire de contact ne transmet aucune donnée** (pas d'e-mail envoyé, pas d'enregistrement Firestore) : à implémenter.

### 7.16 Connexion — 🔶 Partiel
Deux boutons séparés (« Espace élève », « Espace admin ») dans la barre supérieure plutôt qu'un bouton unique redirigeant automatiquement selon le rôle après authentification.

---

## 8. ESPACE ADMINISTRATEUR

### 8.1 Tableau de bord — 🔶 Partiel
Le panneau « Vue d'ensemble » du rôle `superadmin` affiche des compteurs de **contenu** (nombre de leçons, d'albums, de rapports ASCA, de groupes GTD, d'entrées palmarès, de numéros de journal) — pas les indicateurs attendus (élèves, enseignants, classes, utilisateurs actifs, infos système).

### 8.2 Gestion des utilisateurs — ⏳ À faire
Aucune interface de création/modification/désactivation de compte ni d'attribution de rôle. L'attribution du champ `role` (et `gtdId`) sur un document `users/{uid}` se fait manuellement, hors application (console Firebase).

### 8.3 Gestion des permissions — ✅ Fait (pour le périmètre actuel)
`firestore.rules` applique des permissions par rôle pour chaque collection (`config`, `palmares`, `lecons`, `albums`, `gtd`, `clubs`, `faq`, `journal`, `idees`, `users`). Fonctionne correctement pour les rôles éditoriaux existants.

### 8.4 Authentification — 🔶 Partiel
Firebase Authentication (email/mot de passe) opérationnel, avec verrouillage anti-brute-force côté client (3 tentatives → blocage 30 s). **Manquants** : récupération de mot de passe, changement de mot de passe depuis l'interface, contrôle de session avancé.

### 8.5 Journalisation — ⏳ À faire
Aucune collection de logs ; aucune opération sensible n'est tracée actuellement.

### 8.6 Sauvegarde — ⏳ À faire
Aucune stratégie de sauvegarde documentée ou automatisée au-delà des mécanismes par défaut de Firebase.

---

## 9. ESPACE DIRECTION

> **État actuel : 🔶 Très partiel.** Le rôle `proviseur` (menu : *Mon message*, *Rapports GTD*, *À valider*) est la seule approximation de cet espace.

- 9.1 Tableau de bord (effectifs, classes, résultats, absences…) — ➖ Non fait
- 9.2 Gestion des élèves — ➖ Non fait
- 9.3 Gestion des classes — ➖ Non fait
- 9.4 Gestion pédagogique (matières, notes, bulletins…) — ➖ Non fait
- 9.5 Absences et retards — ➖ Non fait
- 9.6 Bulletins — ➖ Non fait
- 9.7 Passage en classe supérieure — ➖ Non fait
- 9.8 Conseils de classe — ➖ Non fait ; le panneau « À valider » existe mais est un texte statique (« Aucun contenu en attente »), sans logique de validation réelle derrière.

Le seul point réellement fonctionnel de cet espace : le Proviseur peut consulter tous les rapports déposés par les responsables de groupes GTD (`gtd-rapports-proviseur`).

---

## 10. ESPACE ENSEIGNANT

> **État actuel : ➖ Non implémenté.** Il n'existe pas de rôle « enseignant » associé à des classes/matières/élèves. Les rôles `asca`, `lecon`, `galerie`, `gtd` sont des **responsables de contenu** (ils publient des rapports, des leçons, des albums), pas des enseignants gérant une pédagogie de classe. Aucune des fonctions 10.1 à 10.9 (saisie de notes, moyennes, absences, appréciations, emploi du temps, exports) n'existe.

---

## 11. ESPACE ÉLÈVE

> **État actuel : 🔶 Très partiel.** L'espace élève (`mode-eleve`) comprend 3 rubriques seulement, gérées par `assets/js/pages/eleve.js` :

| Rubrique du cahier | État actuel |
| --- | --- |
| Tableau de bord (identité, classe, EDT, notifications) | ➖ |
| Notes | ➖ |
| Moyennes | ➖ |
| Bulletins | ➖ |
| Absences et retards | ➖ |
| Examens et résultats | ➖ |
| Documents scolaires | ➖ |
| **Mon groupe GTD** (rapports déposés, membres) | ✅ Fait |
| **Mes clubs** | ✅ Fait |
| **Galerie** | ✅ Fait (reprend la galerie publique) |

---

## 12. ESPACE PARENT

> **État actuel : ➖ Non implémenté.** Aucun rôle « parent », aucune notion de lien parent-élève dans le modèle de données actuel.

---

## 13. ESPACE COMPTABILITÉ

> **État actuel : ➖ Non implémenté.** Aucune entité frais/paiement/reçu dans Firestore aujourd'hui. Les rubriques 13.1 à 13.6 (frais, modes de paiement, enregistrement, situation financière, tableau de bord, reçus PDF) restent entièrement à construire.

*(Note : `jsPDF` + `jspdf-autotable` sont déjà chargés dans `index.html`, ce qui facilitera la génération future de reçus/bulletins PDF, mais aucun usage de génération de documents scolaires/financiers n'est câblé pour l'instant.)*

---

## 14. GESTION DES INSCRIPTIONS

> **État actuel : ➖ Non implémenté.** Aucune collection « élèves » (matricule, nom, classe, année scolaire, parent/tuteur…). Le seul lien élève↔structure existant est `users.gtdId`, qui rattache un compte à un groupe GTD — insuffisant pour une gestion d'inscription/réinscription.

---

## 15. GESTION DES EMPLOIS DU TEMPS

> **État actuel : ➖ Non implémenté.**

---

## 16. GESTION DES ABSENCES ET RETARDS

> **État actuel : ➖ Non implémenté** en tant que module de suivi. À ne pas confondre avec le champ libre « absents » (`r.abs`) que l'on trouve dans un rapport GTD — c'est un simple texte saisi par le responsable de groupe, sans lien avec une fiche élève, une justification ou des statistiques.

---

## 17. GESTION DES NOTES, MOYENNES ET RÉSULTATS

> **État actuel : ➖ Non implémenté.** Aucune des entités Note / Évaluation / Moyenne / Rang / Bulletin n'existe. Les rubriques 17.1 à 17.6 restent entièrement à concevoir et à développer.

---

## 18. CONSEILS DE CLASSE

> **État actuel : ➖ Non implémenté** (voir aussi §9.8 — le panneau « À valider » est un simple espace réservé sans logique).

---

## 19. NOTIFICATIONS ET COMMUNICATION

| Canal prévu | État actuel |
| --- | --- |
| Notifications internes | 🔶 Limité à la « Boîte à idées » (soumission + consultation par le Super Admin) ; pas de système de notification générique par utilisateur |
| E-mail | ⏳ À faire |
| WhatsApp | ⏳ À faire |
| SMS | ⏳ À faire |
| Déclencheurs (bulletin publié, absence, annonce…) | ➖ Sans objet tant que les modules sources (bulletins, absences) n'existent pas |

---

## 20. INTERNAT

> **État actuel : ⏳ Quasi rien.** Une seule ligne dans la FAQ publique (« L'internat est obligatoire. Chambres de 4 à 6 élèves du même genre. »). Aucune page dédiée, aucune gestion des internes.

---

## 21. CANTINE

> **État actuel : ⏳ Rien.** Aucune trace de contenu, page ou donnée relative à la cantine dans le code actuel.

---

## 22. CLUBS, SPORTS ET ACTIVITÉS CULTURELLES

> **État actuel : ✅ Fait — et même au-delà du cahier.** C'est aujourd'hui la partie la plus développée du site :
> - Page **Clubs** (5 clubs avec nom, description, encadrant, horaire, gérable en admin) ;
> - Page **Militaire** avec statistiques, activités/agenda et un **organigramme complet du corps militaire** (Colonel → Commandant → Capitaines → Chefs de classe/Gendarmes) ;
> - **GOSCO** (gouvernement scolaire élu : membres, projets, actualités) ;
> - **GTD** (groupes de travail disciplinaires avec rapports) ;
> - **ASCA** (rotation hebdomadaire d'entretien des locaux, avec archives) ;
> - **Leçon de vie** (publication hebdomadaire filtrable par thème).
>
> Point non couvert : la gestion des **membres** de clubs (adhésion, listes nominatives) reste à faire, comme prévu par le cahier (§22, dernier paragraphe).

---

## 23. MODÈLE DE DONNÉES

> **État actuel : ➖ Grand écart.** Les collections Firestore qui existent réellement aujourd'hui sont éditoriales, pas scolaires :
>
> **Existant** (`assets/js/store.js`) : `config/messages`, `config/stats`, `config/asca`, `config/boite`, `config/gosco`, `config/militaire`, `config/journal`, `lecons`, `albums`, `gtd` (groupes + rapports imbriqués), `clubs`, `faq`, `idees`, `palmares`, `journal-numeros`, `users` (`role`, `gtdId`).
>
> **Manquant intégralement** : Élève, Parent, Enseignant (au sens pédagogique), Classe (scolaire), Matière, Année scolaire, Période, Évaluation, Note, Absence, Retard, Bulletin, Paiement, Frais, Emploi du temps, Notification structurée.
>
> Toutes les entités listées en §23 du cahier original restent à concevoir et à implémenter — c'est le plus gros chantier restant du projet.

---

## 24. ARCHITECTURE TECHNIQUE

### 24.1 Technologies confirmées — 🔶 Différent du cahier

| Techno prévue | État actuel |
| --- | --- |
| Firebase Authentication | ✅ En place (email/mot de passe) |
| Cloud Firestore | ✅ Base de données principale actuelle |
| Firebase Storage | 🔶 Configuré, utilisé pour les albums de la galerie ; règles à durcir (voir §25) |
| Microsoft SQL Server / MS SQL | ➖ **Absent du code actuel.** Aucune connexion, aucun backend serveur ne référence MS SQL. Le site est une SPA 100 % Firebase (pas de serveur applicatif). Son rôle (§24.5) reste entièrement à définir si cette techno est toujours souhaitée. |

Frontend actuel : HTML/CSS/JS « vanilla » (pas de React/Vue/Angular), `index.html` + `assets/css/*` + `assets/js/*`. Hébergement : **Firebase Hosting** (`firebase.json`, `.firebaserc`), cohérent avec le §28 du cahier (`lynaqe-kaffrine.web.app`).

### 24.2 Firebase Authentication — ✅ Fait pour l'essentiel
Connexion sécurisée et déconnexion opérationnelles. Récupération de compte et changement de mot de passe : ⏳ à ajouter à l'UI.

### 24.3 Firestore — ✅ Fait pour le périmètre actuel
Règles de sécurité par rôle en place et cohérentes avec les rôles éditoriaux existants (`firestore.rules`). Elles devront être largement étendues quand les entités scolaires (élève, note, bulletin, paiement…) seront introduites, avec des règles de type « un élève ne voit que ses propres données », « un parent ne voit que ses enfants », etc. (§25.2).

### 24.4 Firebase Storage — ✅ Corrigé le 23/09/2026
`storage.rules` autorisait auparavant `allow write: if true` sur `/albums/**` (écriture ouverte à tout le monde, protection reposant uniquement sur l'interface). La règle vérifie désormais le rôle Firestore de l'utilisateur authentifié (`superadmin` ou `galerie`) via `firestore.get(...)`, sur le même modèle que `firestore.rules`. **À faire après déploiement** : redéployer les règles Storage (`firebase deploy --only storage`) pour qu'elles prennent effet en production.

### 24.5 MS SQL — ➖ À clarifier
Non utilisé actuellement. À déterminer avec l'établissement si cette technologie doit être introduite pour la partie gestion scolaire (base secondaire, reporting…) ou si tout doit rester sur Firestore.

---

## 25. SÉCURITÉ

| Exigence | État actuel |
| --- | --- |
| 25.1 Authentification requise pour les espaces privés | ✅ Fait (Firebase Auth) |
| 25.2 Autorisation par rôle | 🔶 Fait pour les rôles éditoriaux actuels ; à concevoir entièrement pour les futurs rôles scolaires (élève ne voit que ses données, parent ne voit que ses enfants…) |
| 25.3 Protection des données des mineurs | ⏳ Sans objet tant qu'aucune donnée élève n'est collectée ; à concevoir avec les futures entités |
| 25.4 HTTPS | ✅ Fait (Firebase Hosting sert en HTTPS par défaut) |
| 25.5 Validation des données saisies | 🔶 Partielle — le formulaire de contact et certains champs admin n'ont pas de validation stricte visible |
| 25.6 Journalisation | ⏳ À faire (voir §8.5) |
| 25.7 Sauvegarde | ⏳ À faire (voir §8.6) |

> **✅ Point de sécurité corrigé le 23/09/2026** : `storage.rules` ouvrait l'écriture Storage à tout le monde (`allow write: if true`) ; restreint désormais aux rôles `superadmin`/`galerie` authentifiés (voir §24.4). Pense à redéployer les règles (`firebase deploy --only storage`).

---

## 26. PROTECTION DES DONNÉES DES ÉLÈVES

> **État actuel : ⏳ À faire.** Aucune donnée élève personnelle n'est encore collectée par l'application ; les principes de minimisation, contrôle d'accès par rôle et traçabilité devront être appliqués dès la conception des entités Élève/Parent/Note/Bulletin.

---

## 27. DESIGN ET IDENTITÉ VISUELLE

> **État actuel : ✅ Fait.** Une charte graphique cohérente est déjà en place (`assets/css/variables.css`) : dégradé bleu marine → bleu roi (`#070f1e` → `#1a56db`), blanc, touches marron/ambre (`#c9841a` → `#d4a017`) — conforme à l'esprit « institutionnel + moderne » demandé en §27.1. Le logo officiel est intégré (plusieurs variantes dans `assets/img/`). De nombreuses photos réelles de l'établissement sont utilisées dans la galerie, l'accueil et les pages activités.

### 27.4 Responsive design — 🔶 À vérifier
La structure CSS est modulaire et pensée pour le responsive, mais un test systématique mobile/tablette (notamment sur les pages les plus riches : Militaire, Galerie) reste à faire.

---

## 28. HÉBERGEMENT ET NOM DE DOMAINE

> **État actuel : ✅ Cohérent avec le cahier.** Hébergement Firebase déjà configuré (`firebase.json`, `.firebaserc`), site accessible sur `lynaqe-kaffrine.web.app`. Le passage à un nom de domaine institutionnel dédié reste à faire, comme prévu.

---

## 29. PERFORMANCES

> **État actuel : 🔶 Non mesuré.** Aucun audit de performance (Lighthouse ou équivalent) n'a été réalisé dans le cadre de cette revue. Le site étant une SPA statique sans backend, les temps de chargement dépendent surtout du poids des images (`assets/img/` contient de nombreuses photos haute résolution et une vidéo `.mp4`) — un passage en revue de l'optimisation des médias est recommandé avant mise en production.

---

## 30. ACCESSIBILITÉ

> **État actuel : ⏳ Non audité.** Pas de vérification formelle des contrastes, textes alternatifs ou navigation clavier à ce stade.

---

## 31. ADMINISTRATION DU CONTENU PUBLIC

> **État actuel : ✅ Fait — c'est la fonctionnalité la plus aboutie de la plateforme privée actuelle.** Les utilisateurs autorisés peuvent déjà gérer sans toucher au code : messages d'accueil, palmarès, journal, GOSCO, clubs, FAQ, militaire, boîte à idées, leçons de vie, rapports ASCA, groupes et rapports GTD, albums photo.

---

## 32. STATISTIQUES ET TABLEAUX DE BORD

> **État actuel : 🔶 Partiel.** Le tableau de bord Super Admin affiche des compteurs de contenu (leçons, albums, ASCA, GTD, palmarès, journal). Les indicateurs pédagogiques, administratifs et comptables décrits au §32 du cahier (effectifs, moyennes, taux de réussite, inscriptions, montants dus/encaissés…) restent à construire, en même temps que les modules de données correspondants.

---

## 33. EXPORTS ET DOCUMENTS

> **État actuel : 🔶 Amorcé techniquement.** Les librairies `jsPDF` et `jspdf-autotable` sont déjà chargées dans `index.html`, ce qui prépare la génération de PDF (bulletins, reçus, listes) prévue par le cahier — mais aucune fonctionnalité d'export n'est encore câblée dans le code actuel.

---

## 34. GESTION DES ANNÉES SCOLAIRES

> **État actuel : ➖ Non implémenté.** Aucune notion d'année scolaire active/archivée dans Firestore aujourd'hui.

---

## 35. GESTION DES PASSAGES EN CLASSE SUPÉRIEURE

> **État actuel : ➖ Non implémenté.**

---

## 36. NOTIFICATIONS — ARCHITECTURE

> **État actuel : ⏳ À faire.** Aucune architecture modulaire de notification (interne/e-mail/SMS/WhatsApp) n'existe encore ; seule la « boîte à idées » constitue un embryon de canal interne.

---

## 37. PLANNING PRÉVISIONNEL

> **État actuel : à recadrer.** Le planning original (J+3 à mise en production) supposait un projet démarrant de zéro. Dans les faits, **le site public et le CMS éditorial sont déjà largement avancés** ; le travail restant à planifier concerne quasi exclusively les modules de gestion scolaire (§8.2, §9 à §18, §23, §34-35) et le module financier (§13). Un nouveau planning, focalisé sur ce périmètre restant, est recommandé plutôt que de reprendre le calendrier original tel quel.

---

## 38. LIVRABLES ATTENDUS

| Livrable | État actuel |
| --- | --- |
| Site public (pages institutionnelles, actualités, galerie, contact) | 🔶 Partiel — voir §4.1/§7 |
| Espace Administrateur | 🔶 Existe en tant que CMS de contenu |
| Espace Direction | 🔶 Très partiel |
| Espace Enseignant | ➖ Non fait |
| Espace Élève | 🔶 Très partiel |
| Espace Parent | ➖ Non fait |
| Espace Comptabilité | ➖ Non fait |
| Authentification | ✅ Fait |
| Gestion des utilisateurs/élèves/enseignants/classes/matières | ➖ Non fait |
| Emplois du temps, absences, retards | ➖ Non fait |
| Notes, moyennes, rangs, examens, bulletins | ➖ Non fait |
| Conseils de classe, inscriptions, affectations, passages | ➖ Non fait |
| Documents, paiements | ➖ Non fait |
| Notifications | 🔶 Amorcé |
| Configuration Firebase / règles de sécurité / documentation | 🔶 Configuration de base faite ; documentation utilisateur et procédure de sauvegarde à écrire |

---

## 39. CRITÈRES D'ACCEPTATION

> État actuel par bloc de critères (numérotation reprise du cahier original) :

- **Authentification (1-3)** — ✅ Fait pour le périmètre actuel de rôles ; à revalider une fois les rôles Direction/Enseignant/Élève/Parent/Comptabilité réellement introduits.
- **Gestion scolaire (4-14)** — ➖ Non vérifiable, ces fonctionnalités n'existent pas encore.
- **Parents (15-18)** — ➖ Non vérifiable.
- **Comptabilité (19-27)** — ➖ Non vérifiable.
- **Site public (28-34)** — 🔶 Pages publiques fonctionnelles et site responsive dans l'ensemble (28-29 ✅) ; actualités/événements partiels (30-31 🔶) ; galerie ✅ (32) ; contact/localisation ✅ (33-34, sous réserve de la correction des coordonnées en §1).
- **Sécurité (35-39)** — 🔶 HTTPS ✅ (35) ; règles d'accès correctes pour le périmètre actuel, y compris Storage depuis correction du 23/09/2026 (36 ✅, voir §25) ; pas de données scolaires privées exposées puisqu'elles n'existent pas encore (37 sans objet) ; journalisation et sauvegarde à faire (38-39 ⏳).
- **Performance (40-42)** — 🔶 Non auditée formellement à ce stade.

---

## 40. ÉLÉMENTS RESTANT À DÉFINIR

*(inchangé — toujours valable : devise, responsable, historique, mission/vision/valeurs, classes/matières/coefficients/notation, règles internat/cantine, frais comptables, choix technique frontend/backend/MS SQL, hébergement et domaine définitifs.)*

> **Ajout suite à cette revue** : clarifier si **MS SQL** est toujours souhaité, sachant que l'application actuelle fonctionne entièrement sur Firebase sans aucun backend serveur — ce choix a un impact direct sur l'architecture des futurs modules scolaires.

---

## 41. ÉVOLUTION FUTURE DE LA PLATEFORME

*(inchangé — vision cible conservée telle quelle : application mobile, gestion avancée internat/cantine, paiement en ligne, signature électronique, QR codes, bibliothèque, IA, etc. Aucun de ces éléments n'est amorcé dans le code actuel.)*

---

## 42. CONCLUSION

Le projet dispose déjà d'une **base solide côté site institutionnel et vie scolaire** : identité visuelle aboutie, hébergement Firebase opérationnel, authentification et règles de sécurité par rôle fonctionnelles, et un CMS éditorial complet permettant à l'établissement de publier lui-même son contenu (leçons de vie, palmarès, journal, GOSCO, clubs, ASCA, galerie, corps militaire).

Le chantier restant est **la partie « gestion scolaire »** proprement dite, qui constitue l'essentiel de ce cahier des charges à partir du §8 (au-delà du CMS actuel) : élèves, enseignants, classes, matières, notes, bulletins, absences, paiements, et les espaces Direction/Enseignant/Parent/Comptabilité. C'est un projet à part entière, qui peut s'appuyer sur l'architecture Firebase déjà en place mais nécessitera une extension importante du modèle de données (§23) et des règles de sécurité (§25).

---

## ANNEXE A — SYNTHÈSE DES ESPACES (état actuel)

| Espace | Description cible | État actuel |
| --- | --- | --- |
| 1. Administrateur | Gestion technique, utilisateurs, rôles, sécurité, configuration | 🔶 CMS de contenu uniquement |
| 2. Direction | Supervision élèves, classes, résultats, bulletins | 🔶 Message + rapports GTD + validation vide |
| 3. Enseignant | Classes, notes, évaluations, absences | ➖ Non fait |
| 4. Élève | Notes, moyennes, bulletins, EDT, documents | 🔶 GTD/Clubs/Galerie uniquement |
| 5. Parent | Suivi enfant : notes, absences, paiements | ➖ Non fait |
| 6. Comptabilité | Frais, paiements, reçus, états financiers | ➖ Non fait |

## ANNEXE B — TECHNOLOGIES (cible vs actuel)

| Technologie annoncée | État actuel |
| --- | --- |
| Firebase Authentication | ✅ Utilisé |
| Cloud Firestore | ✅ Utilisé (collections éditoriales uniquement) |
| Firebase Storage | 🔶 Utilisé pour les albums ; règles à durcir |
| MS SQL | ➖ Absent du code |
| Hébergement Firebase | ✅ Utilisé (`lynaqe-kaffrine.web.app`) |
| Interface responsive Web | 🔶 Probable mais non auditée formellement |
| HTTPS/SSL | ✅ Via Firebase Hosting |
| Génération de documents PDF | 🔶 Librairies chargées (jsPDF), aucun usage câblé |
| Système de notifications multicanal | ⏳ Seule la boîte à idées existe |

---

**Version : 1.1 — Document de suivi, adapté à l'état réel du code**
**Année scolaire : 2026-2027**
**Établissement : LYNAQE de Kaffrine**
**Dernière revue de code : 23/09/2026**
