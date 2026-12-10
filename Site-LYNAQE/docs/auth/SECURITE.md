# Authentification LYNAQE — audit de sécurité et renforcement

> Audit du système d'authentification (identifiant 8 caractères + PIN 4 chiffres) puis corrections. **Toutes les corrections sont réelles, testées sur émulateurs (Firestore, Auth, Functions, Storage) et non déployées.** Le texte distingue ce qui est *vérifié par un test* de ce qui dépend de l'environnement de production.

## 1. Vulnérabilités relevées par l'audit

| # | Constat (système avant renforcement) | Gravité | Correction |
|---|---|---|---|
| V1 | Blocage à durée fixe (15 min) par identifiant seul : un tiers connaissant l'identifiant d'un élève pouvait l'enfermer à répétition ; aucune progression ; aucune détection des attaques distribuées | Élevée | Blocage **progressif** (5 → 15 → 30 → 60 → 120 → 240 → 480 min, plafonné) par identifiant **+ adresse**, blocage doux distribué (≥ 3 adresses), seuil par adresse adapté à un réseau scolaire, `adminUnlock` |
| V2 | L'adresse IP venait de la **première** entrée de `X-Forwarded-For` (forgeable par le navigateur) : contournement et empoisonnement des compteurs | Élevée | `functions/src/ip.js` : jamais `req.ip` d'Express ni les en-têtes bruts ; production = entrée la plus à **droite** ajoutée par l'infrastructure ; repli « inconnue » (jamais l'adresse du proxy) ; émulateur = en-tête de test réservé. **Un test a révélé que `req.ip` (dérivé de l'en-tête) était encore utilisé en repli : corrigé** |
| V3 | Les élèves, professeurs, responsables et surveillants gardaient le PIN public `0000` tant qu'ils ne le changeaient pas de leur plein gré | Élevée | PIN initial **temporaire pour tous** : écran de configuration obligatoire, aucun accès avant (règles + fonctions), `0000`, chiffres identiques et suites refusés, `0000` inutilisable ensuite |
| V4 | Super Administrateur créé avec les identifiants **publics** `00000000` / `0000` | Critique | Initialisation serveur avec identifiant **et** PIN aléatoires, affichés une seule fois, idempotente ; récupération par script `--confirm` (nouveaux accès aléatoires, sessions révoquées, journal « alerte ») |
| V5 | Un jeton valide ≤ 1 h après désactivation/réinitialisation ; les fonctions ne contrôlaient pas la révocation ; les règles Firestore/Storage non plus | Élevée | **Version de session** (`securityVersion` ↔ claim `sv`) vérifiée par les fonctions (`verifyIdToken(…, true)` + comparaison) **et** par les règles Firestore/Storage (`sessionOk()`) ; déconnexion du navigateur par écoute du compte |
| V6 | Aucune confirmation du PIN pour les opérations critiques ; seul le Super Administrateur était journalisé | Moyenne | **Réauthentification** (PIN redemandé, 15 min) des comptes privilégiés ; journal complet (connexions, échecs, PIN, créations, désactivations) ; alertes et pastille |
| V7 | Compteurs et journal indexés par SHA-256 sans secret (identifiants et IP retrouvables par énumération) | Moyenne | HMAC avec le poivre serveur ; aucune IP ni identifiant en clair ; TTL de 3 jours sur les compteurs |
| V8 | scrypt N=16384 ; pas de ré-hachage | Faible | N=32768, ré-hachage transparent à la connexion réussie |
| V9 | Règles Storage sans contrôle de compte actif | Moyenne | `sessionOk()` ajouté à toutes les fonctions d'autorisation Storage |
| V10 | App Check absent | Faible | Support optionnel côté fonctions (`ENFORCE_APPCHECK`) et clé de site côté navigateur ; procédure d'activation documentée (jamais en remplacement des contrôles serveur) |

## 2. Ce qui est prouvé par les tests

* **Blocage progressif et récupération** (`functions/test/core.test.js`) : 5 échecs → 5 min, puis 15 min, plafonné ; messages identiques pour un identifiant inconnu ; un attaquant bloqué n'empêche pas l'élève de se connecter depuis l'école ; attaque distribuée → blocage doux + alerte + `adminUnlock` ; réseau scolaire (12 erreurs de saisie dans la classe, personne bloqué) ; bourrage d'identifiants bloqué sans toucher l'école ; comptes privilégiés plus stricts.
* **Adresses forgées** (`units.test.js`, `callable.test.js`, `auth.e2e.mjs`) : en-têtes rotatifs sans effet sur le blocage ; valeurs invalides rejetées ; test sur les vraies fonctions.
* **PIN temporaire** : choix obligatoire pour élève, professeur, Super Administrateur ASCA, responsable de classe, surveillant et Super Administrateur ; aucune lecture/écriture possible tant qu'il n'est pas fait (règles) ; `0000` refusé ensuite.
* **Révocation immédiate** : après désactivation, le jeton encore valide ne lit plus rien (règles Firestore **et** Storage), ses opérations sensibles sont refusées avec demande de déconnexion, le navigateur est déconnecté automatiquement ; la réactivation ne « ressuscite » pas l'ancien jeton ; mêmes effets pour réinitialisation du PIN, modification du PIN, nouvel identifiant, récupération d'urgence.
* **Réauthentification** : sans confirmation récente, `FAILED_PRECONDITION` + invite du PIN dans l'interface ; mauvais PIN compté comme échec et bloqué ; fenêtre expirée → nouvelle demande.
* **Étanchéité** : un élève ne lit ni le compte d'un autre, ni les hachages, ni le journal, ne modifie ni rôle, ni version de session, ni état ; professeur/élève/responsable/surveillant sans accès aux fonctions d'administration ; Super Administrateur ASCA limité à son périmètre.
* **Journal** : aucun PIN, aucune IP en clair.

## 3. Limites de sécurité qui subsistent (à connaître)

1. **PIN à 4 chiffres** : 10 000 valeurs. La défense repose sur le poivre secret, le blocage progressif, la confidentialité de l'identifiant (≈ 10¹² possibilités) et les alertes — pas sur le PIN.
2. **PIN temporaire public** entre la création d'un compte et sa première connexion : remettre les identifiants en main propre ; désactiver les comptes non réclamés.
3. **Adresse IP en production non vérifiable ici** : le mode « proxy » suppose que l'infrastructure Google ajoute l'adresse réelle en fin de `X-Forwarded-For`. À vérifier après déploiement (`authWhoami` + en-tête forgé). Sinon, la limitation par adresse est inactive mais celle par identifiant reste entière.
4. **Aucun test n'a pu être fait contre Firebase réel** (réseau Google coupé pendant la mission, plan Blaze non activé) : les comportements propres à la production (IAM `serviceAccountTokenCreator`, secrets, App Check, en-têtes réels) restent à valider au déploiement.
5. **Jetons déjà téléchargés/fichiers déjà lus** : la révocation agit sur les accès futurs.
6. **Alertes** : visibles dans le journal ; pas d'envoi par e-mail/SMS.
7. **Données de classe lues par les professeurs** (voir `docs/exercices`) : un professeur lit la fiche élève (nom, matricule, classe, série) des classes qui lui sont affectées — pas de PIN ni de hachage.

## 4. Opérations restantes dans la console Firebase / Google Cloud

Plan Blaze · secret `PIN_PEPPER` · rôle IAM « Créateur de jetons de compte de service » · déploiement des index et de la politique **TTL** (`firestore.indexes.json`) · désactivation du fournisseur « E-mail/Mot de passe » · App Check (clé reCAPTCHA v3, observation puis application) · suppression de la clé de compte de service. Voir `EXPLOITATION.md`.
