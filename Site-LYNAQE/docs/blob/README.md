# Stockage de fichiers LYNAQE — Vercel Blob

Remplace Firebase Storage (jamais activé sur le projet `lynaqe-kaffrine`, offre gratuite Spark) par deux magasins **Vercel Blob** :

| Magasin | Contenu | Accès |
|---|---|---|
| `lynaqe-public` | photos et fichiers de la page Militaire, Paramètres du site, Palmarès, Journal, présentation ASCA, Vie scolaire | adresse durable (affichée aux visiteurs) |
| `lynaqe-private` | albums, médias ASCA, documents des exercices | **aucune adresse permanente** : adresses signées temporaires, délivrées après vérification des droits |

Les fichiers ne transitent jamais par une fonction Vercel (limite 4,5 Mo) : le navigateur les envoie directement au magasin avec une
**adresse d'envoi « presigned » à usage limité** (un chemin, un type, une taille, 10 minutes). Les fonctions s'authentifient auprès de Vercel
par **OIDC** (géré par Vercel) ; aucun jeton lecture/écriture (`BLOB_READ_WRITE_TOKEN`) n'est supposé ni utilisé.

## Architecture

```
navigateur ──(jeton Firebase)──> /api/blob/upload  ──> adresse d'envoi limitée ──> navigateur ──PUT direct──> Vercel Blob
navigateur ──(jeton Firebase)──> /api/blob/sign    ──> adresses signées (10 min ; 5 min visiteur)
navigateur (img/video) ────────> /api/blob/file?p= ──> 302 vers une adresse signée de 5 min
navigateur ──(jeton Firebase)──> /api/blob/delete  ──> suppression
```

| Fichier | Rôle |
|---|---|
| `api/_lib/policy.js` | **Table de politique centralisée** (qui peut écrire / lire / supprimer, types, tailles, chemins). Reflète `storage.rules` ; testée seule. |
| `api/_lib/auth.js`, `firestore-rest.js` | Identité : le jeton Firebase de l'utilisateur sert à lire `users/{uid}` (et `students`, `asca-users`, `vs-membres`) par l'API REST Firestore. Firestore valide le jeton **et** applique ses règles. Le rôle n'est jamais pris dans le jeton ni dans la requête. Aucune clé de compte de service. |
| `api/_lib/handlers.js` | `upload`, `sign`, `remove`, `file` (dépendances injectables). |
| `api/_lib/blob-adapter.js` | Seul fichier qui importe `@vercel/blob`. Chaque appel reçoit le `storeId` de SON magasin + le jeton OIDC ; l'envoi utilise `handleUploadPresigned` avec la clé de webhook de SON magasin. |
| `api/_lib/blob-config.js` | Association confirmée magasin LYNAQE ↔ groupe de variables Vercel (privé = `BLOB_*`, public = `BLOB2_*`). |
| `api/blob/*.js` | Points d'entrée minces des fonctions Vercel. |
| `assets/js/blob-storage.js` | **Module client unique** `LynBlob` (envoi, suppression, adresses signées, affichage). |
| `assets/js/vendor/vercel-blob-client.js` | SDK navigateur de Vercel (`uploadPresigned`), empaqueté (voir plus bas). |

### Adresses enregistrées dans Firestore

* magasin **public** : l'adresse https réelle du fichier ;
* magasin **privé** : adresse canonique `https://www.lynaqekaffrine.com/api/blob/file?p=<chemin>` — elle ne donne **aucun accès par elle-même** ;
  chaque lecture passe par le serveur, qui vérifie les droits puis délivre une adresse signée courte. Elle respecte les règles Firestore existantes
  (`asca-media` : `url` en `https://` et `storagePath` du bon format ; `exercices` : `documents[].path`).

### Règles de lecture des médias ASCA (visiteur sans compte)

Un visiteur ne reçoit une adresse signée que si la fiche Firestore `asca-media/{id}` vérifie **les trois conditions**
`published == true` **et** `consentVerified == true` **et** `validated == true` (revérifiées par le serveur, pas seulement par les règles Firestore),
et que le chemin demandé est exactement celui de la fiche. Une adresse signée n'est jamais une autorisation durable (5 minutes, lecture seule, un seul fichier).

**Délai de dépublication** : le serveur refuse immédiatement toute NOUVELLE demande d'un média dépublié, mais une adresse signée déjà délivrée reste valable jusqu'à 5 minutes, et la redirection `/api/blob/file` est mise en cache 2 minutes par le navigateur du visiteur : un média retiré peut donc rester visible chez un visiteur qui l'a déjà chargé pendant quelques minutes (7 au plus). Aucun moyen de rappeler une adresse signée ; pour raccourcir ce délai, réduire `SIGN_TTL_ANON_MS` et le `max-age` de `file()` dans `api/_lib/handlers.js`.

### Rôle `galerie`

Aucune extension de droits : il peut envoyer/supprimer/lire les albums (comme avant) et rien d'autre.
Le rôle `administration` ne lit pas les albums privés (comme dans `storage.rules`).

## Variables d'environnement (Vercel) — deux magasins, authentification OIDC

Vercel génère, pour chaque magasin connecté au projet, un groupe de variables préfixées :

| Groupe | Variables |
|---|---|
| 1 | `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` |
| 2 (préfixe `BLOB2_`) | `BLOB2_STORE_ID`, `BLOB2_WEBHOOK_PUBLIC_KEY` |

* L'authentification se fait par **OIDC** : `VERCEL_OIDC_TOKEN` est géré par Vercel (ne pas le créer, le code ne le lit pas directement).
* `BLOB_READ_WRITE_TOKEN` **n'est pas supposé** et n'est jamais utilisé. Le code obtient lui-même le jeton OIDC et le transmet avec le `storeId`
  de chaque appel : si l'OIDC est indisponible, l'opération **échoue de façon fermée** (le SDK retomberait sinon, en silence, sur un éventuel
  jeton lecture/écriture du projet et ignorerait le `storeId`).
* Chaque appel porte **l'identifiant du magasin visé** ; l'envoi vérifie ses rappels avec **la clé de webhook de ce magasin** (le SDK lit par
  défaut `BLOB_WEBHOOK_PUBLIC_KEY` seulement, c'est-à-dire le groupe 1).
* Les deux magasins ont des groupes **différents** et doivent avoir des identifiants **différents** (sinon refus : un fichier privé pourrait être traité comme public).

### Association confirmée (écrite une seule fois dans `api/_lib/blob-config.js`, gelée)

| Magasin | Groupe | Variables |
|---|---|---|
| `lynaqe-private` | `BLOB` | `BLOB_STORE_ID`, `BLOB_WEBHOOK_PUBLIC_KEY` |
| `lynaqe-public` | `BLOB2` | `BLOB2_STORE_ID`, `BLOB2_WEBHOOK_PUBLIC_KEY` |

Aucune variable d'environnement ne peut modifier cette association (une valeur erronée ne peut pas échanger les deux magasins). Si une variable
manque, tout répond `503 store-not-configured` (échec fermé). Les valeurs (identifiants, clés) ne sont jamais écrites dans le code, ni renvoyées
au navigateur, ni journalisées. À définir pour chaque environnement (**Development**, **Preview**, **Production**) : Vercel → projet `site-lynaqe`
→ Settings → Environment Variables (variables générées par Vercel à la connexion des magasins).

### Séparation public / privé (défense en profondeur)

* La **table de politique** (`policy.js`) attribue chaque zone à un magasin (privé : `albums`, `asca-media`, `exercices` ; public : le reste).
* L'**adaptateur** refuse toute opération dont le magasin ne correspond pas à la zone du chemin (`store-mismatch`, aucun appel au SDK).
* L'autorisation d'envoi ou de lecture délivrée par Vercel doit porter le `storeId` attendu ; l'adresse signée doit viser l'hôte
  `<storeId>.private.blob.vercel-storage.com` du magasin privé — sinon elle est refusée.
* Le **client** refuse d'enregistrer un fichier d'une zone publique qui aurait atterri dans le magasin privé.
* Les fichiers privés n'ont jamais d'adresse permanente : seulement des adresses signées courtes, après vérification des droits.

### Diagnostic d'un `503 store-not-configured`

La réponse précise le **motif** et le **magasin** (listes fermées, jamais une valeur, jamais un jeton) :
`{ "error": "store-not-configured", "reason": "…", "store": "public|private", "seen": [ noms de variables Blob présentes ] }`.
`seen` (noms seulement, famille `BLOB…_STORE_ID` / `BLOB…_WEBHOOK_PUBLIC_KEY`) n'est fourni qu'à un compte connecté.

| `reason` | Signification | Correction |
|---|---|---|
| `store-id-absent` | `BLOB_STORE_ID` (privé) ou `BLOB2_STORE_ID` (public) n'existe pas dans l'environnement de la fonction | vérifier le nom exact, l'environnement (Preview) et la portée de branche, puis redéployer |
| `store-id-empty` | la variable existe mais est vide | renseigner la valeur, puis redéployer |
| `same-store-id` | les deux magasins ont le même identifiant (refusé pour les deux : échec fermé) | corriger l'association des variables |
| `webhook-key-absent` / `webhook-key-empty` | `…_WEBHOOK_PUBLIC_KEY` du magasin manque (exigée pour l'**envoi** seulement) | renseigner la variable, puis redéployer |
| `oidc` | aucun jeton OIDC pour la fonction | vérifier que l'OIDC (fédération de jetons) est disponible pour le projet et l'environnement |
| `association`, `same-group` | gardes internes (inatteignables tant que `blob-config.js` n'est pas modifié) | — |

Variables facultatives : `LYNAQE_FIREBASE_PROJECT` (défaut `lynaqe-kaffrine`), `LYNAQE_FIRESTORE_BASE` (tests : émulateur).

## Déploiement

* `package.json` : dépendances de production `@vercel/blob` et `@vercel/oidc` (versions exactes) ; `firebase-admin` n'est qu'un outil de test (`devDependencies`).
* `vercel.json` : `installCommand: npm ci --omit=dev` (rien de superflu installé en production) ; `functions.api/**/*.js.maxDuration = 15`.
* `.vercelignore` ne doit exclure ni `api/`, ni `package.json`, ni `package-lock.json`.
* Conséquence connue : `/package.json`, `/package-lock.json` et les sources de `/api` sont servis publiquement (noms de dépendances seulement, aucun secret).

## Retour arrière (rollback)

Le code Firebase Storage est conservé derrière `LynBlob.legacy()` : `window.LYNAQE_STORAGE_BACKEND = 'firebase'` (ou, en test local seulement,
`?emulator=1&storage=firebase`) réactive l'ancien chemin. Le script `firebase-storage-compat.js` et la constante `storage` restent chargés.
Ils ne seront retirés qu'après validation complète.

## Reconstruire le client navigateur

`assets/js/vendor/vercel-blob-client.js` est généré, non modifié à la main (SDK `@vercel/blob` 3.0.1, Apache-2.0) :

```bash
mkdir blobpkg && cd blobpkg && npm init -y && npm i @vercel/blob@3.0.1 esbuild@0.25
echo "import { uploadPresigned } from '@vercel/blob/client'; globalThis.VercelBlobClient = { uploadPresigned }" > entry.mjs
npx esbuild entry.mjs --bundle --format=iife --target=es2019 --minify --outfile=out/client.js
# puis envelopper : (function(process){ <contenu de out/client.js> })({env:{}});   ← `process` simulé localement, sans variable globale
# et remettre l'en-tête de commentaire (version, licence) en tête du fichier.
```

## Tests

| Commande | Contenu |
|---|---|
| `npm run test:blob` | politique, fonctions API (faux Firestore/Blob), adaptateur, module client |
| `node tests/seo/check-seo.mjs` | contrôles de déploiement (dépendances, `vercel.json`, fichiers servis) |
| `tests/e2e/blob.e2e.mjs` | navigateur réel : champs photo, Militaire, albums, exercices, Vie scolaire (voir `tests/e2e/README.md`) |
| `tests/e2e/blob-asca.e2e.mjs` | navigateur réel : présentation ASCA et médias ASCA (visiteur, consentement, publication) |

Ces tests n'utilisent **jamais** Vercel : les vraies fonctions `api/blob/*` tournent contre le Firestore de l'émulateur avec un faux magasin Blob en mémoire.

## Liste de vérification manuelle sur la Preview (avant toute mise en production)

⚠ Une Preview utilise le **même projet Firebase de production** (Auth + Firestore) : tout ce qui est créé pendant les essais est réel.
Utiliser des comptes de test, des titres « TEST » et supprimer les essais ensuite.

1. Configuration : se connecter en Super Admin et envoyer une diapositive de test : si l'interface répond « stockage non configuré » (503), une variable `BLOB_*` / `BLOB2_*` manque, ou l'OIDC est indisponible pour cet environnement. `GET /api/blob/file?p=albums/x/y.png` sans compte → `403`.
2. Super Admin : diapositive, logo partenaire, photo Palmarès, couverture Journal, page Militaire (photo, audio mp3, corps) : l'image s'affiche sur le site public.
3. Rôle `administration` : mêmes envois sur la page Militaire ; **pas** de lecture des albums.
4. Rôle `galerie` : publier un album (3 photos), le supprimer ; envoi refusé ailleurs (Paramètres, Militaire).
5. Élève actif : voit l'album (images chargées) ; élève désactivé : ne voit rien.
6. Professeur : exercice avec PDF + image ; l'élève ciblé ouvre l'aperçu PDF (⚠ vérifier le rendu PDF dans l'iframe) ; un élève d'une autre classe n'y accède pas ; dupliquer ; supprimer un brouillon.
7. Superadministrateur ASCA (`asca_contenu`) : image de la présentation ASCA ; un Super Admin ordinaire est refusé.
8. Surveillant ASCA : envoi d'une image et d'une **vidéo** (lecture, avance/retour dans la vidéo = requêtes Range) ; validation par l'admin ; consentement ; publication ; la page publique ASCA affiche le média ; dépublier → disparaît ; suppression d'un média non publié.
9. Vie scolaire : image d'une activité/info (coordonnateur, président) ; refus côté de l'autre organisation.
10. Visiteur sans compte : ne peut lire aucun album, aucun exercice, aucun média non publié (`/api/blob/file?p=…` → 403).
11. Adresse signée copiée puis rouverte après 10 minutes : refusée.
12. Console du navigateur : aucune erreur `Firebase Storage` ; dans l'onglet Réseau, aucun jeton lecture/écriture ni jeton OIDC (seule l'adresse d'envoi limitée, de 10 minutes, apparaît).

## Points à confirmer sur la Preview (non vérifiables en local)

* Vercel installe bien `@vercel/blob` depuis le `package.json` racine avec `npm ci --omit=dev` et exécute les fonctions sous Node 22.
* Rendu d'un PDF privé dans l'iframe d'aperçu (adresse signée ; en-têtes du magasin).
* Lecture vidéo avec avance rapide (Range) depuis une adresse signée.
* Disponibilité des variables (`BLOB_*`, `BLOB2_*`) et de l'OIDC dans l'environnement Preview.
* Flux d'envoi « presigned » de bout en bout sur un vrai magasin (`issueSignedToken` en OIDC, suffixe aléatoire sur un chemin signé, envoi en morceaux au-delà de 8 Mo) : non vérifiable en local, le SDK n'a été exercé que par des essais sur faux SDK.
* Que l'hôte des adresses signées soit bien `<storeId>.<private|public>.blob.vercel-storage.com` (déduit du code du SDK 3.0.1 ; contrôle d'hôte de l'adaptateur) et que `issueSignedToken` accepte bien `allowedContentTypes` / `maximumSizeInBytes` pour un magasin **privé** et que l'adresse signée de lecture soit acceptée avec `access: 'private'`.

## Limites connues

* Pas de limitation de débit (rate limiting) sur `/api/blob/*`.
* Nettoyage des fichiers orphelins : au mieux côté client ; un surveillant ASCA peut supprimer un fichier sans fiche pendant 15 minutes après son envoi.
* La documentation d'origine (`docs/`, cahier des charges) mentionne encore Firebase Storage.
