# Parcours de bout en bout (navigateur)

Scripts [Playwright](https://playwright.dev) qui pilotent un vrai navigateur contre le site servi en local et les **émulateurs Firebase** (projet de démonstration `demo-lynaqe`, aucune donnée réelle). Ils créent des comptes et des données de simulation (« SIM ») et vérifient chaque rôle, y compris des tentatives de contournement direct de Firestore et de Storage.

| Script | Contenu | Émulateurs |
|---|---|---|
| `phase1-site.e2e.mjs` | menu *Espace*, ASCA Public/Privé, 7 rôles, navigation, mobile, site existant non régressé | aucun (lit le vrai projet Firebase en lecture publique : **Internet requis**) |
| `phase2.e2e.mjs` | classes, utilisateurs (CSV, e-mail technique), critères, désignations, calendrier, évaluations, classement | firestore, auth |
| `phase3.e2e.mjs` | rapports, initiatives des élèves, annonces, messagerie, notifications | firestore, auth |
| `phase4.e2e.mjs` | galerie (téléversement réel dans Storage), statistiques, archives, espace public | firestore, auth, **storage** |
| `phase5.e2e.mjs` | journal d'audit, matrice des permissions, accès refusés, mobile | firestore, auth |
| `auth.e2e.mjs` | **authentification centralisée** : tests 1 à 7 (Super Administrateur, élève, professeur, Super Administrateur ASCA, sécurité entre rôles, partie publique, régression) avec les VRAIES Cloud Functions | **functions**, firestore, auth, storage |
| `exercices.e2e.mjs` | module Exercices, devoirs et GTD : scénarios 1 à 5, professeurs, ciblage, documents réels, notifications, programme, contournements, mobile | firestore, auth, **storage** |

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
- **Connexion** : depuis la refonte, les parcours se connectent par identifiant + PIN. Les scripts `phase2` à `phase5` testent les modules ASCA avec des sessions simulées (jeton) ; la connexion elle-même est testée dans `auth.e2e.mjs`. Les comptes de simulation sont créés par `lib/accounts.mjs` (même code que les Cloud Functions). `functions/.secret.local` doit contenir `PIN_PEPPER=poivre-de-test-0123456789`.
- `FIREBASE_SDK_FALLBACK=1` : sert le SDK Firebase depuis le paquet npm local (Google injoignable) ; la version npm peut différer de celle du site.
- Le site n'active le mode émulateur que sur `localhost` avec `?emulator=1` : jamais en production.
- `phase4.e2e.mjs` assouplit **en mémoire** la règle « URL https seulement » car l'émulateur Storage sert des adresses `http://127.0.0.1:9199` ; la règle déployée reste stricte.
- Les attentes de temps sont volontairement larges : sur une machine chargée ou un réseau lent, un échec isolé sur un délai n'est pas une régression — relancer avant de conclure.
