# Tests des règles de sécurité Firestore et Storage

Vérifie `firestore.rules` et `storage.rules` sur les **émulateurs** (aucun contact avec le vrai projet Firebase).

**Toute la suite (261 scénarios (233 Firestore + 28 Storage) : ASCA phases 1 à 4 + module Exercices + authentification par e-mail et rôles users/{uid})** :
```bash
firebase emulators:exec --only firestore,storage --project demo-lynaqe "node --test --test-concurrency=1 tests/rules/users.rules.test.js tests/rules/asca.rules.test.js tests/rules/asca.phase2.rules.test.js tests/rules/asca.phase3.rules.test.js tests/rules/asca.phase4.rules.test.js tests/rules/asca.storage.rules.test.js tests/rules/exercices.rules.test.js tests/rules/exercices.storage.rules.test.js"
```
Les règles Storage (`asca.storage.rules.test.js`) exigent l'émulateur `storage` en plus de `firestore` (elles lisent les fiches Firestore).

**Opérations d’administration** (paramètres du site, boîte à idées, création de comptes, lecture stricte de `actif`) : `tests/rules/admin-ops.rules.test.js` (à ajouter à la liste ci-dessus ; 25 scénarios).

**Leçons de vie** : `tests/rules/lecons.rules.test.js` (lecture publique, écriture réservée au Super Admin ; à ajouter à la liste ci-dessus).

**Vie scolaire (GOSCO / ASCO)** : `tests/rules/vie-scolaire.rules.test.js` (37 scénarios : affectation par le seul coordonnateur, étanchéité GOSCO/ASCO, aucune auto-attribution, programmes, PV et révisions, messagerie, publication publique, boîte à idées, fin de mandat, héritage en lecture seule ; à ajouter à la liste ci-dessus).

**Page publique « Présentation » de l’ASCA (Superadministrateur ASCA)** : `tests/rules/asca-presentation.rules.test.js` (33 scénarios Firestore + Storage : lecture publique de la seule version publiée, brouillon réservé au rôle `asca_contenu`, écriture et publication refusées à tous les autres rôles, contenu et version contrôlés, étanchéité avec le reste d’ASCA, création du rôle par le Super Administrateur seul, images ; à ajouter à la liste ci-dessus ; émulateurs `firestore,storage`).

## Prérequis
- Node 18+ et `firebase-tools` (`npm i -g firebase-tools`)
- **Java 21** (l'émulateur Firestore l'exige)

## Lancer (depuis la racine du site)
```bash
cd tests/rules && npm install && cd ../..
# Windows (Git Bash) — adapter JAVA_HOME à votre JDK 21 :
export JAVA_HOME="/c/Users/<vous>/.tools/jdk21" PATH="$JAVA_HOME/bin:$PATH"
firebase emulators:exec --only firestore --project demo-lynaqe "node --test tests/rules/asca.rules.test.js"
```

Les tests couvrent les accès **autorisés et refusés** pour : visiteur anonyme, élève sans profil ASCA, élève avec profil, surveillant, administrateur ASCA actif et désactivé, Super Admin (amorçage), autres rôles d'administration du site, et la **non-régression** des règles existantes.
