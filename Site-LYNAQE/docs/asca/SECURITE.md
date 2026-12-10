# ASCA LYNAQE — Sécurité : modèle, garanties, risques résiduels

> ⚠️ **Mise à jour — authentification centralisée.** Depuis la refonte de la connexion, tous les espaces utilisent un **identifiant de 8 caractères + un code PIN de 4 chiffres** (voir [`../auth/ARCHITECTURE.md`](../auth/ARCHITECTURE.md) et [`../auth/EXPLOITATION.md`](../auth/EXPLOITATION.md)). Dans ce document, les passages sur l'e-mail / le mot de passe, l'« e-mail technique », la réinitialisation par e-mail, la création de comptes par le surveillant ou par import CSV, la création de comptes dans la console Firebase et la page ASCA publique du site sont **remplacés** par ce nouveau système : seul le Super Administrateur ASCA crée les responsables de classe et les surveillants, par les Cloud Functions.


## 1. Principes

1. **L'interface ne protège rien.** Les menus masquent des fonctions par confort ; tous les droits sont appliqués par `firestore.rules` et `storage.rules`, sur le serveur de Google. Un utilisateur qui modifie la page ne gagne aucun droit (démontré par les tests de contournement).
2. **Accès refusé par défaut.** Toute collection non listée est interdite ; chaque règle est écrite pour l'usage prévu, pas pour « tout permettre sauf… ».
3. **Aucune donnée fictive en production.** Les données de simulation (`simulation: true`, noms « SIM ») n'existent que dans les émulateurs.
4. **Aucun secret dans le navigateur.** La configuration Firebase du site est publique par nature ; les clés de compte de service ne sont jamais dans le dépôt (`.gitignore`) ni sur Hosting.
5. **L'existant n'est pas modifié.** Le diff des règles depuis la version d'origine ne contient que des ajouts.

## 2. Identité et rôles

Un compte de connexion (Firebase Authentication) **n'a aucun droit en soi**. Les droits viennent du profil `asca-users/{uid}` (`role`, `actif`, `cycle`, `classeId`), qu'**aucun utilisateur ne peut écrire pour lui-même** :
- création/modification : administrateur ASCA ; le surveillant gère uniquement les élèves et administrateurs de classe **de son cycle**, sans changer ni rôle ni cycle ;
- un compte désactivé perd immédiatement tout droit ; personne ne peut se réactiver ;
- 7 rôles : administrateur ASCA, surveillant (cycle), administrateur de classe (classe), élève, Directeur des études, Colonel, encadrement (ces trois derniers : **lecture seule**).

## 3. Ce que les règles garantissent (et que les tests vérifient)

| Domaine | Garantie |
|---|---|
| Évaluations | notes de 0 à 20, 5 clés exactement ; brouillon → soumise → validée (administrateur seul) → verrouillée ; correction d'une évaluation validée = administrateur + justification ; identité (date, classe, cycle) immuable ; une validée ne se supprime pas |
| Classe ambassadrice | une désignation par cycle et par semaine (identifiant `AAAA-Www_cycle`) : impossible d'en créer deux contradictoires ; modification = justification |
| Rapports | un par cycle et par semaine, **seule la classe désignée** les rédige ; validation par le **surveillant du cycle** ; validé = verrouillé ; jamais supprimés ; validés = lisibles de tous les membres connectés, jamais du public |
| Initiatives | proposition d'élève : statut « proposée », non publiée, dans son cycle et sa classe, 10 co-auteurs au plus ; historique du statut en **ajout seul** ; publication par l'administration |
| Annonces / messages | cible cohérente (cycle/classe/personne) ; le surveillant ne vise jamais un autre cycle ni « tous » ; messages **immuables** ; **réponse réservée à l'administrateur de classe destinataire** ; un destinataire ne voit jamais la réponse d'un autre ; la Direction ne lit pas la messagerie |
| Galerie | invariant imposé à chaque écriture : **publié ⇒ validé ET consentement vérifié** ; téléversement par le surveillant, validation par l'administrateur, **publication par le surveillant** (l'administrateur ne publie pas) ; Storage : types d'images/vidéos, 25 Mo, jamais d'écrasement |
| Archives | instantané créé par l'administrateur, **jamais modifié ni supprimé**, sans note individuelle |
| Journal d'audit | **ajout seul** : auteur et heure imposés par le serveur (impossible d'écrire au nom d'un autre ni d'antidater), jamais modifié ni supprimé, lisible par l'administrateur seul |
| Public (sans compte) | uniquement les contenus `published == true` (médias : + validé + consentement) ; jamais de note individuelle, de conversation ou de donnée administrative |

**Couverture** : 170 scénarios de règles (accès autorisés **et** refusés pour chaque rôle, y compris visiteur, compte désactivé, autre cycle, autre classe), 86 tests unitaires des calculs et de la logique métier, parcours navigateur (tous les rôles, mobile, tentatives de contournement direct de Firestore et de Storage). Voir `ARCHITECTURE.md` §5 pour les commandes.

## 4. Protections côté navigateur

- Tout texte venant des données est **échappé** avant affichage (test : une justification contenant `<script>` est affichée comme texte, rien ne s'exécute).
- Les URL d'images et de vidéos doivent être en **https** (règle serveur et affichage) ; le SVG est refusé comme format d'image (il peut contenir du script).
- Connexion : message d'erreur neutre (aucune distinction compte inconnu / mauvais mot de passe) ; blocage **temporaire** après plusieurs échecs côté interface (la limitation réelle relève de Firebase) ; la déconnexion s'applique à tous les espaces (session partagée, indiqué à l'écran).
- Mot de passe initial : aléatoire (générateur cryptographique), affiché **une seule fois**, jamais conservé.
- App Check (reCAPTCHA v3) : prévu et optionnel, voir `EXPLOITATION.md` §8.

## 5. Risques résiduels (assumés et documentés)

| Risque | Gravité | Atténuation / décision |
|---|---|---|
| **Inscription libre** Firebase Authentication encore ouverte (création de compte par la clé publique) | faible : un compte sans profil n'a aucun droit | à désactiver dès que les Cloud Functions existent ; surveiller la liste des comptes de connexion |
| **Lien de téléchargement** d'un média = jeton d'accès | moyenne pour des photos de mineurs | les fiches non validées ne sont lisibles que par le personnel du cycle ; ne jamais partager un lien ; URL signées avec Cloud Functions |
| Journal d'audit **non exhaustif** | moyenne | infalsifiable mais écrit par le navigateur ; Cloud Functions pour l'atomicité |
| Calculs côté navigateur | faible | les écritures sont contrôlées par les règles (une note hors 0–20, un statut hors circuit, une désignation contradictoire sont refusés) |
| Clé de compte de service (sauvegarde) | élevée si elle fuit | hors dépôt, hors Hosting, supprimée de la console après usage ; rotation régulière |
| Sauvegardes (`backups/`) = données personnelles | élevée si elles fuient | exclues de Git, stockage chiffré hors ligne, accès restreint |
| Consentement : vérifié par un humain (case à cocher de l'administrateur) | métier | procédure de recueil des autorisations parentales à définir par la Direction ; l'application impose seulement qu'il soit coché avant toute publication |

## 6. Observations sur le site existant (non modifiées, à traiter séparément)

- La règle `users/{userId}` autorise **tout utilisateur connecté à lire tous les profils de rôle** (`allow read: if isAuthenticated()`). À restreindre à son propre document et à l'administration.
- L'écran de connexion Admin liste des identifiants de comptes de démonstration (`buildDemoRoles`).
- Le site charge des collections réservées (élèves, albums…) pour les visiteurs et produit des erreurs de permission en console : comportement d'origine, sans effet de sécurité.

## 7. Signaler une vulnérabilité

Désactiver immédiatement le ou les comptes concernés (*Utilisateurs → Désactiver*), faire une sauvegarde (`EXPLOITATION.md` §3), conserver le journal d'audit (export CSV), puis corriger les règles et rejouer **toute** la suite de tests avant de redéployer.
