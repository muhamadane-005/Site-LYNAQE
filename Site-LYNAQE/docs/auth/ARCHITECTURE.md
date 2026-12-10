# Authentification centralisée LYNAQE — architecture

> Public visé : la personne qui maintient le site et la plateforme Firebase.
> **État : développé et testé sur émulateurs ; NON déployé.** Voir `EXPLOITATION.md` pour la mise en service.

## 1. Principe

Un seul système de connexion pour tous les espaces : **identifiant personnel de 8 caractères** (lettres majuscules et chiffres, unique sur toute la plateforme) + **code PIN de 4 chiffres**.

```
Navigateur                    Cloud Functions (europe-west1)                 Firestore
──────────                    ─────────────────────────────                  ─────────
identifiant + PIN ──authLogin──▶ limitation des tentatives                    identifiants/{ID} → uid
                               vérifie le PIN (scrypt + poivre secret) ◀──── credentials/{uid}  (hachage, jamais lisible)
                               rôle lu dans comptes/{uid}            ◀──── comptes/{uid}        (registre)
jeton de session ◀───────────  createCustomToken(uid, {role, espace, pc?})
signInWithCustomToken(jeton)   → la session Firebase porte le MÊME uid qu'avant
```

* **Le PIN n'est jamais vérifié ni stocké dans le navigateur.** Firestore ne contient qu'un hachage (HMAC-SHA256 avec un **poivre** secret, puis scrypt N=16384, sel aléatoire par compte). Le poivre (`PIN_PEPPER`) est un secret Firebase (Secret Manager) : absent du dépôt et de Firestore.
* **Le rôle et l'espace viennent du serveur** (`comptes/{uid}`), jamais du formulaire : l'utilisateur est reconduit automatiquement dans son espace (`UAuth.goSpace`). Un compte qui ouvre le mauvais espace est redirigé vers le sien.
* **Même uid qu'avant la migration** : les règles de sécurité existantes (`users/{uid}.role`, `students/{uid}`, `asca-users/{uid}`), les groupes GTD, les exercices, les évaluations… restent liés aux mêmes comptes sans rien réécrire. C'est ce qui rend la migration sûre et réversible.

## 2. Rôles

| Rôle | Espace | Créé par | Document « métier » tenu à jour (lu par les règles) |
|---|---|---|---|
| `SUPER_ADMIN` | Administration | script d'initialisation (jamais depuis le navigateur) | `users/{uid}.role = superadmin` |
| `SUPER_ADMIN_ASCA` | ASCA | Super Administrateur | `asca-users/{uid}.role = admin_asca` |
| `ELEVE` | Élèves | Super Administrateur | `users/{uid}.role = eleve` + `students/{uid}` |
| `PROFESSEUR` | Professeurs | Super Administrateur | `users/{uid}.role = prof` (+ nom, matières, classes) |
| `RESPONSABLE_CLASSE` | ASCA | Super Administrateur ASCA | `asca-users/{uid}.role = admin_classe` |
| `SURVEILLANT` | ASCA | Super Administrateur ASCA | `asca-users/{uid}.role = surveillant` |
| `RESPONSABLE_GALERIE`, `RESPONSABLE_LECON`, `RESPONSABLE_GTD` | Administration | Super Administrateur | `users/{uid}.role = galerie / lecon / gtd` |

Les trois derniers ne figuraient pas dans la liste des six rôles demandés : ce sont des **rôles hérités du site** (galerie, leçon de vie, groupes GTD). Ils sont conservés (migrés, gérés, créables) pour ne casser aucune fonctionnalité métier existante.

**Matrice (vérifiée côté serveur à chaque appel, `functions/src/config.js` + `policy.js`)**

| Acteur | Peut créer / gérer |
|---|---|
| Super Administrateur | élèves, professeurs, Super Administrateur ASCA, responsables galerie/leçon/GTD **et** les comptes ASCA (désactiver, réinitialiser) ; jamais un autre Super Administrateur ; jamais son propre compte (désactivation) |
| Super Administrateur ASCA | **uniquement** responsables de classe et surveillants |
| Tous les autres | aucun compte |

## 3. Données (toutes écrites par le serveur)

| Collection | Contenu | Accès navigateur |
|---|---|---|
| `identifiants/{ID}` | `{ uid }` — index d'unicité de l'identifiant | **aucun** |
| `credentials/{uid}` | identifiant, hachage, sel, paramètres, `mustChange` | **aucun** |
| `comptes/{uid}` | identifiant, rôle, espace, nom, résumé, `actif`, `mustChange`, **`securityVersion`** (version de session), `lockEpoch`, `accessModifiedAt`, `sessionsRevokedAt`, `reauthUntilMs`, dates | lecture : son propre compte ; Super Administrateur : tous ; Super Administrateur ASCA : responsables de classe + surveillants. **Aucune écriture** |
| `auth-attempts/{clé}` | compteurs de tentatives (clés hachées) | **aucun** |
| `auth-journal/{id}` | journal des opérations sensibles (jamais de PIN) | lecture : Super Administrateur ; jamais modifiable |

## 4. Cloud Functions (`functions/`)

| Fonction | Rôle |
|---|---|
| `authLogin` | identifiant + PIN → jeton de session. Message identique pour identifiant inconnu / mauvais PIN ; temps de calcul égalisé ; compte désactivé signalé seulement après un PIN correct |
| `authChangePin` | l'utilisateur modifie son PIN (ancien PIN exigé, 4 chiffres, confirmation) |
| `authChangeCredentials` | Super Administrateur : nouvel identifiant **et** nouveau PIN (obligatoire à la première connexion) |
| `authReauth` | comptes privilégiés : PIN redemandé avant une opération critique (fenêtre de 15 min) |
| `authWhoami` | diagnostic : adresse retenue par le serveur et mode de confiance (aucun secret) |
| `adminCreateAccount` | création d'un compte (connexion Firebase + identifiant unique + PIN TEMPORAIRE 0000 + profils métier) |
| `adminSetActive` / `adminResetPin` / `adminUnlock` / `adminRegenerateId` / `adminUpdateProfile` | désactiver/réactiver (sessions révoquées), PIN → temporaire 0000, débloquer, nouvel identifiant, modifier le profil |

## 5. Protections (état après le renforcement — voir `SECURITE.md` pour l'audit détaillé)

* **PIN personnel obligatoire pour TOUS** : le PIN `0000` n'est qu'un code **temporaire d'initialisation** (comptes créés, migrés ou réinitialisés). À la première connexion, un écran de configuration bloque tout le reste (les règles Firestore refusent tout à la session « en attente », les fonctions aussi) jusqu'au choix d'un PIN personnel ; `0000`, les chiffres identiques et les suites (1234…) sont refusés ; ensuite `0000` ne fonctionne plus.
* **Blocage progressif des tentatives** (compteurs HMAC, ni identifiant ni IP en clair) : par identifiant **+ adresse** (5 échecs → 5 min, puis 15, 30, 60, 120, 240, 480 min — plafonné, jamais définitif ; 3 échecs → 15 min… pour les comptes privilégiés) ; par identifiant seul en cas d'attaque **distribuée** (12 échecs depuis ≥ 3 adresses → blocage doux ≤ 2 h) ; par adresse en cas de bourrage d'identifiants (80 échecs avec ≥ 8 identifiants → 5 min…, seuil volontairement haut pour un réseau scolaire partagé). Un attaquant ne peut donc pas enfermer un élève qui se connecte depuis l'école ; l'administration peut **débloquer** un compte (`adminUnlock`) sans changer son PIN.
* **Adresse IP de référence jamais dictée par le navigateur** (`functions/src/ip.js`) : mode « socket » (émulateur, défaut hors proxy) = adresse de la connexion seulement, tous les en-têtes de transfert ignorés et signalés ; mode « proxy » (production) = `X-Forwarded-For` lu **depuis la droite** (entrées ajoutées par l'infrastructure), `X-Real-IP` & co. jamais lus, adresses invalides rejetées. La protection principale reste l'identifiant ; l'IP n'est qu'un complément. `authWhoami` permet de vérifier après déploiement.
* **Sessions révocables immédiatement** : chaque compte porte `securityVersion` ; le jeton porte `sv`. Désactivation, réactivation, modification du PIN, réinitialisation, nouvel identifiant → version incrémentée + jetons Firebase révoqués. **Règles Firestore et Storage** (`sessionOk()`) et **toutes les fonctions** (`verifyIdToken(..., checkRevoked = true)` + comparaison de version) refusent aussitôt un ancien jeton ; le navigateur est déconnecté en quelques secondes (écoute de `comptes/{uid}`).
* **Comptes privilégiés** (`SUPER_ADMIN`, `SUPER_ADMIN_ASCA`) : **réauthentification** (PIN redemandé, fenêtre de 15 min) avant toute opération critique sur les comptes ; seuils de blocage plus stricts ; historique des connexions, des échecs, des modifications de PIN, des créations et désactivations ; **alertes** (blocage, tentatives distribuées, bourrage, nouvelle adresse, en-têtes forgés, récupération d'urgence) visibles dans le journal de sécurité avec pastille ; chacun consulte l'historique de SON compte.
* **Initialisation du Super Administrateur** sans identifiants publics : script serveur, identifiant et PIN **aléatoires** affichés une seule fois, idempotent, jamais appelé par un déploiement ; récupération par `recover-super-admin.mjs --confirm` (nouvel accès aléatoires, sessions révoquées, journal « alerte »).
* **Hachage** : HMAC-SHA256 avec poivre serveur puis scrypt N=32768 (sel unique) ; ré-hachage transparent des anciens paramètres à la connexion réussie.
* **Sessions côté navigateur** : jeton lié à l'onglet (`SESSION`), déconnexion après **30 min d'inactivité** et au plus **12 h**.
* **App Check** (optionnel, à activer après enregistrement du site) : `ENFORCE_APPCHECK=true` pour les fonctions ; voir `EXPLOITATION.md` §7.
* **Règles Firestore / Storage** : plus aucune écriture de rôle, de compte ni d'état de sécurité depuis le navigateur ; toute opération privilégiée passe par les fonctions.

## 6. Ce qui a été supprimé

| Supprimé | Remplacé par |
|---|---|
| Connexion par e-mail + mot de passe (trois formulaires) | formulaire unique identifiant + PIN |
| Comptes de démonstration affichés sur la page de connexion | rien |
| « Mot de passe oublié » par e-mail | réinitialisation par l'administration (PIN → 0000) |
| Création de comptes dans la console Firebase puis copie de l'UID | création depuis les panneaux d'administration |
| Création de comptes ASCA depuis le navigateur (seconde instance Firebase) et import CSV d'utilisateurs ASCA | `adminCreateAccount` (+ création groupée d'élèves par CSV côté Super Administrateur) |
| Rôles **Proviseur** et **Responsable ASCA** (menus, panneaux « Mon message / À valider / Semaine actuelle / Nouveau rapport », règles) | — (leurs données ne sont pas supprimées) |
| **Page ASCA publique** du site (menu, route `#/pages/asca`, page, lecture publique de `config/asca`) | l'espace ASCA reste accessible par « Espace → ASCA » |

## 7. Limites assumées et points ouverts

1. **Un PIN à 4 chiffres n'a que 10 000 valeurs.** La sécurité repose sur le secret du poivre, sur le blocage progressif côté serveur et sur la confidentialité de l'identifiant (8 caractères ≈ 10¹² possibilités), pas sur le PIN lui-même. Un attaquant qui connaîtrait l'identifiant d'un élève et disposerait de nombreuses adresses distinctes peut encore tenter ses chances ; le blocage doux du compte et l'alerte limitent ce risque sans l'annuler.
2. **Le PIN `0000` est temporaire et public** : entre la création d'un compte et la première connexion de son titulaire, quiconque connaît l'identifiant peut le prendre (et choisir ainsi le PIN). Remettre l'identifiant **en main propre** et inviter à se connecter tout de suite ; un compte non réclamé peut être réinitialisé/désactivé.
3. **Adresse IP en production** : le mode « proxy » suppose que l'infrastructure Google ajoute l'adresse réelle en fin de `X-Forwarded-For` ; à vérifier après déploiement avec `authWhoami` en envoyant un en-tête forgé (voir `EXPLOITATION.md`). Si l'adresse n'est pas fiable, définir `IP_TRUST_MODE=socket` : la limitation par adresse devient inopérante mais la limitation par identifiant (principale) reste entière.
4. **Révocation côté Cloud Storage** : prise en compte par les règles à chaque requête (comme Firestore), mais un fichier déjà téléchargé reste évidemment possédé.
5. **Rôles ASCA hors des six rôles** (élève ASCA, Directeur des études, Colonel, encadrement) : le code et les règles existent encore, mais **aucun mécanisme ne crée plus ces comptes**.
6. **Ancien mot de passe e-mail** : les comptes Firebase existants conservent leur mot de passe tant que le fournisseur « E-mail/Mot de passe » n'est pas désactivé dans la console (voir `EXPLOITATION.md` §2). L'interface ne le propose plus.
7. **Plan Blaze** et Secret Manager requis pour les Cloud Functions ; alertes **par e-mail/SMS non incluses** (elles s'affichent dans le journal de sécurité).
