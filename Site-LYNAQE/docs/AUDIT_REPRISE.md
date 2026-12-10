# Audit, reprise du développement et finalisation de l'espace Professeur

> Date : 6 décembre 2026. État : **développé et testé sur émulateurs. Rien n'est déployé, rien n'est commité** (voir §11).
> Aucune donnée de production n'a été lue ni modifiée ; aucun test n'a été fait sur le vrai Firebase.

## 1. État initial constaté

| Domaine | État |
|---|---|
| Site | SPA HTML/CSS/JS (Firebase compat 10.12.2). Pas de React ni de TypeScript, pas d'étape de build : la « compilation » = `node --check` + suites de tests |
| Production | Seules les phases ASCA 2 à 5 sont en ligne (règles Firestore + Hosting, 30/11/2026). Storage **non activé** |
| Module « Exercices, devoirs et GTD » | Commité (36f189f), non déployé |
| Refonte authentification (identifiant 8 car. + PIN 4 chiffres) + durcissement | Développée et testée, **non commitée, non déployée** |
| Espace Professeur | Entrée de menu commitée (959887e) mais **sans tableau de bord, sans classes, sans emploi du temps, sans affectations** |

## 2. Tâches interrompues retrouvées

1. Tableau de bord, « Mes classes » et « Emploi du temps » du professeur : absents.
2. Affectation des classes aux professeurs : champ texte libre sans contrôle, sans effet sur les droits.
3. Campagne de tests complète après le durcissement : jamais menée jusqu'au bout (coupure).
4. Test e2e de l'espace professeur : écrit mais en échec.

## 3. Erreurs détectées

| # | Erreur | Gravité |
|---|---|---|
| 1 | Un professeur pouvait cibler **n'importe quelle classe** et lire n'importe quelle fiche élève (règles) | Sécurité |
| 2 | Le formulaire de création de compte se **vidait** à la fin du premier chargement du panneau (saisie perdue) | Utilisation |
| 3 | À l'ouverture d'un panneau de comptes, la page était dessinée avec l'**état du panneau précédent** (ex. formulaire « Modifier un élève ») ; la création d'un professeur partait avec le type `ELEVE` et échouait (« La classe est obligatoire ») | Fonctionnel |
| 4 | Une réponse tardive du chargement d'un panneau pouvait **écraser** l'état d'un autre panneau | Fonctionnel |
| 5 | Erreurs console inutiles : espace élève et administration lisaient des documents refusés par les règles pour un compte d'un autre espace ou en attente de PIN personnel | Qualité |
| 6 | Tests e2e : attentes trop courtes pour le démarrage à froid des fonctions, ancien champ `#c-classes` | Tests |

## 4. Erreurs corrigées

Les six ci-dessus, dans `assets/js/admin/comptes.js`, `assets/js/pages/eleve.js`, `assets/js/admin/auth.js`, `firestore.rules`, `functions/src/core.js` et les tests concernés. Aucune règle de sécurité n'a été désactivée ou assouplie.

## 5. Fonctionnalités finalisées

- **Affectations** : le Super Administrateur coche les classes **réelles** (issues de `config/scolarite`, calculées à partir des élèves réels) ; le serveur calcule `cibleAllowed` (classe + GTD du niveau et de la série de cette classe). Les règles l'imposent.
- **Emploi du temps** : saisi par l'administration (créneaux jour, heures, matière, classe, salle), validé côté serveur (heures cohérentes, 60 créneaux maximum), consultable en lecture seule par le professeur. **Aucun créneau n'est inventé** : sans saisie, message honnête.
- **Tableau de bord professeur** : compteurs calculés sur les exercices réels (publiés / programmés / brouillons / archivés), classes et matières du profil, créneaux du jour, prochaine séance GTD, publications programmées, historique, alertes (aucune classe affectée).
- **Mes classes** : seules les classes affectées, liste des élèves (requête `classe == c` prouvable par les règles), accès aux exercices de la classe.

## 6. État de l'espace Professeur

Menu : Tableau de bord · Mes classes · Emploi du temps · Exercices de classe · GTD · Banque · Calendrier · Paramètres de sécurité. Aucune rubrique d'administration. Responsive vérifié (pas de défilement horizontal sur téléphone : tableau de bord, classes, emploi du temps).

Respect de l'internat : **aucun** dépôt numérique, correction ou retour par l'application ; la plateforme distribue, consulte, organise et archive.

## 7. État GTD

Création à l'avance, ciblage niveau/série, programmation, consultation des GTD programmés et historique : fonctionnels et testés. Un professeur ne propose que les niveaux/séries de ses classes ; l'élève distingue exercice de classe et GTD.

## 8. État de la publication programmée

Mécanisme **gratuit, sans Cloud Function planifiée** : la règle Firestore n'autorise la lecture par l'élève que si `publishAt <= request.time` (heure du **serveur**), et l'élève interroge via REST avec l'heure serveur de chaque requête. Un exercice programmé ou en brouillon est **invisible** pour l'élève tant que la date n'est pas atteinte (vérifié e2e). Ce n'est donc pas un simple filtre côté interface.
Limite : pas de notification push à l'heure de publication (aucun système de notification n'existait ; un envoi planifié exigerait Cloud Scheduler, **payant**, non activé).

## 9. État de la sécurité

- Authentification serveur (Cloud Functions), PIN haché (scrypt + pepper), verrouillage progressif, révocation immédiate des sessions (`securityVersion`), réauthentification des comptes privilégiés, journal/alertes, PIN temporaire changé obligatoirement à la première connexion.
- Règles : un professeur ne lit que les élèves de ses classes et ne cible que ses affectations (testé : classe voisine, collection entière, modification refusées ; contournement navigateur refusé).
- Aucun secret côté navigateur ; aucun compte administrateur fictif ; aucun compte réel modifié.
- **Non vérifié en conditions réelles** : tout a été testé sur émulateurs (voir §10).

## 10. Tests et résultats (émulateurs, projet `demo-lynaqe`)

| Suite | Résultat |
|---|---|
| Fonctions — unitaires | 13 / 13 |
| Fonctions — cœur + scripts | 24 / 24 |
| Fonctions — appels (callable) | 3 / 3 |
| Règles Firestore + Storage | 267 / 267 |
| e2e authentification | 122 / 122 |
| e2e exercices et GTD | 117 / 117 |
| e2e **espace professeur** | 40 / 40 |
| e2e ASCA phase 2 | 83 / 83 |
| e2e ASCA phase 3 | 91 / 91 |
| e2e ASCA phase 4 | 65 / 65 |
| e2e ASCA phase 5 | 35 / 35 |
| Syntaxe (`node --check`) des fichiers JS modifiés | OK |

Transparence : lors d'une campagne enchaînée, les phases 3 et 4 et le test professeur ont expiré une fois à l'ouverture d'une page (charge de la machine) ; relancés, ils passent. Sources des phases 1 (site public) **non exécutable hors ligne** : elle exige le vrai Firebase ; ses attentes de navigation ont été adaptées mais **pas exécutées**.

## 11. Tâches restantes

- **Décision de la Direction** : les rôles ASCA « élève » et « institutionnel » ne sont plus créables (seuls responsable de classe et surveillant le sont) ; à confirmer.
- Pièces jointes : dépendent de **Storage, non activé** en production (règles et tests prêts).
- Notification à l'heure de publication : non réalisée (payant).
- Essais sur le vrai Firebase (aucun n'a été fait).
- Valider visuellement sur de vrais appareils (tests responsive automatisés seulement).
- 41 fichiers modifiés + fichiers nouveaux : **non commités**.

## 12. Prochaines étapes avant mise en ligne

Suivre `docs/auth/EXPLOITATION.md` dans l'ordre, **à faire par vous dans la console** (rien n'est fait automatiquement) :
1. Passer au forfait **Blaze** (obligatoire pour les Cloud Functions) — décision payante, la vôtre.
2. Créer le secret `PIN_PEPPER` ; accorder le rôle IAM `serviceAccountTokenCreator` au compte de service des fonctions.
3. **Sauvegarder** l'état actuel, puis lancer la migration des comptes en **simulation** (`dry-run`) et l'examiner avant toute application.
4. Créer les index et la durée de vie (TTL) de `auth-attempts.expireAt`.
5. Initialiser le Super Administrateur (identifiant et PIN aléatoires, affichés une fois).
6. Déployer fonctions → règles → pages, dans cet ordre ; désactiver le fournisseur Email/Mot de passe ; activer App Check (facultatif).
7. Supprimer la clé de compte de service oubliée dans « Téléchargements ».
8. Activer Storage seulement si vous voulez les pièces jointes.
