# Parcours de bout en bout (navigateur)

Scripts [Playwright](https://playwright.dev) qui pilotent un vrai navigateur contre le site servi en local et les **émulateurs Firebase** (projet de démonstration `demo-lynaqe`, aucune donnée réelle). Ils créent des comptes et des données de simulation (« SIM ») et vérifient chaque rôle, y compris des tentatives de contournement direct de Firestore et de Storage.

| Script | Contenu | Émulateurs |
|---|---|---|
| `phase1-site.e2e.mjs` | menu *Espace*, ASCA Public/Privé, 7 rôles, navigation, mobile, site existant non régressé | aucun (lit le vrai projet Firebase en lecture publique : **Internet requis**) |
| `phase2.e2e.mjs` | classes, utilisateurs (CSV, e-mail technique), critères, désignations, calendrier, évaluations, classement | firestore, auth |
| `phase3.e2e.mjs` | rapports, initiatives des élèves, annonces, messagerie, notifications | firestore, auth |
| `phase4.e2e.mjs` | galerie (téléversement réel dans Storage), statistiques, archives, espace public | firestore, auth, **storage** |
| `phase5.e2e.mjs` | journal d'audit, matrice des permissions, accès refusés, mobile | firestore, auth |
| `login.e2e.mjs` | **connexion par e-mail** : Super Admin (e-mail + PIN préfixé, blocage 60 s), administration, professeur, élève, ASCA, redirection vers l'espace du rôle, comptes désactivés/sans profil, désactivation en direct, changement de PIN, droits sur `users`, mot de passe oublié | firestore, auth |
| `exercices.e2e.mjs` | module Exercices, devoirs et GTD : scénarios 1 à 5, professeurs, ciblage, documents réels, notifications, programme, contournements, mobile | firestore, auth, **storage** |
| `militaire.e2e.mjs` | **page Militaire** : tableau de bord à cinq rubriques (organisation et chaîne de commandement, chants, traditions et valeurs, cérémonies, galerie), contenus publiés seulement, gestion dans l’Administration (brouillon/publication, aperçu, import des paroles, téléversements Storage, suppression), droits par rôle, règles, mobile | firestore, auth, **storage** |
| `public-ux.e2e.mjs` | **refonte UX/UI du site public** : navigation bureau + menu hamburger/drawer mobile (aria, clavier, Échap, fermeture automatique), accès aux six pages publiques, **deux carrousels d’équipe** (personnel administratif 8 cartes, équipe pédagogique 33 cartes par discipline) comparés à une transcription indépendante du fichier institutionnel, connecteurs, photos provisoires locales, repli des branches, animations et « mouvement réduit », absence de défilement horizontal (390 / 768 / 1024 / 1360 px), espaces privés non affectés. Émulateurs : auth, firestore. Captures : `shots/ux-*.png`. |
| `home-sections.e2e.mjs` | **page d’accueil affinée** (`home-sections.css`, `slider-fx.js`, `marquee.js`) : slider (fondu, flèches, indicateurs, compteur, pause, avance automatique, survol, balayage tactile, mouvement réduit), **messages de la direction en deux niveaux** (Colonel puis Directeur des études, empilés, photo à gauche, message juste après la carte, lisibilité), **deux carrousels d’équipe continus et séparés** (8 et 33 cartes, défilement, pause au survol, flèches, bouton pause, clavier, indépendance, mouvement réduit), absence de débordement 320 → 1360 px, non-régression, aucune erreur JS | firestore, auth |
| `public-theme.e2e.mjs` | **thème visuel du site public** (`assets/css/public-theme.css`, inspiré du modèle « Kindergarten » de Weblium) : feuille et polices (Nunito, Roboto) chargées, héros décoratif (pastilles masquées aux lecteurs d’écran), **contrastes WCAG AA mesurés** (navigation, titres, badges, pied de page, statistiques), aucun débordement horizontal sur 6 pages × 5 largeurs (320 à 1360 px), menu mobile et zones tactiles, « mouvement réduit », focus clavier, et **non-régression des espaces privés** (barre supérieure, élève, administration, ASCA restent sombres). Émulateurs : auth, firestore. |
| `lecons.e2e.mjs` | **Gestion des Leçons de vie** (Super Admin) + page publique en cartes horizontales empilées : panneau, validations, création / modification / suppression réelles, date de publication (leçon future masquée), thèmes, présentateur, lien YouTube présent/absent, export .txt (vrai téléchargement), anciennes leçons, mobile, droits, XSS | firestore, auth |
| `admin-ops.e2e.mjs` | **opérations d’administration réelles** : enregistrement des paramètres du site et des chiffres clés, ouverture/fermeture de la boîte à idées (valeurs relues dans Firestore), refus d’un professeur avec **message de diagnostic précis** (rôle insuffisant, règles différentes, session absente) et détail technique en console, lecture stricte du champ `actif` à la connexion (null / texte / false refusés), droits conservés du rôle « administration ». Émulateurs : auth, firestore. |
| `privnav.e2e.mjs` | **navigation des espaces privés** (`priv-nav.js`, `priv-nav.css`) : menu hamburger + tiroir latéral jusqu’à 900 px pour Administration (Super Admin, Administration, Galerie, Professeur), ASCA privé (Administrateur ASCA, Surveillant, Responsable de classe) et Espace élève ; entrées du menu comparées **exactement** à la configuration de chaque rôle (aucun ajout/retrait), ouverture/fermeture (bouton, croix, clic extérieur, Échap, piège de focus), ouverture de **tous** les panneaux autorisés, panneau actif conservé, refus maintenu en accès direct, adaptation automatique au redimensionnement, ordinateur inchangé, aucun débordement horizontal, aucune erreur JS, site public intact. Captures : `shots/privnav-*.png`. Émulateurs : auth, firestore. |

## Lancer
```bash
cd tests/e2e && npm install && cd ../rules && npm install && cd ../..      # une fois
# Java 21 requis (émulateur Firestore). Navigateur : Edge par défaut ; sinon BROWSER_PATH=<chemin d'un chrome/msedge>.
node tests/e2e/site-server.mjs &                                           # sert le site sur http://localhost:8099
cd tests/e2e
firebase emulators:exec --only firestore,auth,storage --project demo-lynaqe --config ../../firebase.json "node phase4.e2e.mjs"
```
Chaque script affiche `✔`/`✖` par vérification et se termine par `Résultat : N réussis, M échecs` (code de sortie ≠ 0 s'il y a un échec). Les captures d'écran sont écrites dans `tests/e2e/shots/` (ignoré par Git).

## À savoir
- **Connexion** : tous les comptes se connectent par e-mail (Firebase Authentication, plan gratuit) ; la connexion est testée dans `login.e2e.mjs`. Les scripts `phase2` à `phase5` utilisent des sessions simulées par jeton (`lib/accounts.mjs`, SDK Admin sur émulateurs). ⚠ Leurs sections « création de comptes par le Super Admin ASCA » (phase2 A2/E) et les scripts `exercices.e2e.mjs` / `prof.e2e.mjs` dépendaient des Cloud Functions supprimées : à réécrire avec l'étape « création de comptes » (SecondaryAuth).
- `FIREBASE_SDK_FALLBACK=1` : sert le SDK Firebase depuis le paquet npm local (Google injoignable) ; la version npm peut différer de celle du site.
- Le site n'active le mode émulateur que sur `localhost` avec `?emulator=1` : jamais en production.
- `phase4.e2e.mjs` assouplit **en mémoire** la règle « URL https seulement » car l'émulateur Storage sert des adresses `http://127.0.0.1:9199` ; la règle déployée reste stricte.
- Les attentes de temps sont volontairement larges : sur une machine chargée ou un réseau lent, un échec isolé sur un délai n'est pas une régression — relancer avant de conclure.
