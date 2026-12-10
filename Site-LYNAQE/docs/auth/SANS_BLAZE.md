# Authentification SANS forfait Blaze — API portable + site sur Firebase Hosting

> État : **développé et testé en local (émulateurs). Rien n'est déployé.** Ce document remplace, pour la mise en ligne, les étapes « Blaze / Cloud Functions / Secret Manager » de `EXPLOITATION.md`. Le code métier est **le même** ; seul le « porteur » change.

## 1. Architecture

Les Cloud Functions de Firebase exigent le forfait **Blaze**. Firebase Hosting, lui, **ne peut servir que des fichiers statiques** : il ne peut pas exécuter l'API d'authentification. La logique (`functions/src/core.js`) est donc exposée par une petite **API HTTP portable** qui doit tourner sur un **hébergeur Node distinct** (à choisir), tandis que le site reste sur Firebase Hosting :

```
Navigateur ─▶ Firebase Hosting (Spark, gratuit) : pages statiques
     │
     └─HTTPS─▶ API portable (hébergeur Node à choisir) ──(compte de service dédié)──▶ Firebase Auth + Firestore (Spark)
```

| Élément | Fichier | Rôle |
|---|---|---|
| Logique métier | `functions/src/core.js` (inchangé) | PIN haché, blocage progressif, révocation, réauthentification |
| Table des opérations | `functions/src/routes.js` | partagée avec les Cloud Functions |
| API portable | `functions/src/api.js`, `src/http.js`, `portable/boot.js` | jeton vérifié (révocation comprise), IP, erreurs, CORS |
| Serveur autonome | `functions/portable/server.js` | `node functions/portable/server.js` sur tout hébergeur Node, et essais locaux |
| Client | `assets/js/auth/universal.js`, `firebase.config.js` | `LYNAQE_API_URL` vide = Cloud Functions ; renseignée = API portable |

**Hébergeur retenu : Render (plan gratuit, service web Node)**, décrit par `render.yaml` (racine du dépôt). Tout autre hébergeur qui exécute `node functions/portable/server.js` convient aussi. Particularités du plan gratuit Render : le service **s'endort après ~15 min d'inactivité** et met alors **30 à 60 s** à repartir. Le navigateur envoie donc un « réveil » (`GET /healthz`, sans donnée) dès l'ouverture d'une page, et le service reste dans le quota gratuit d'heures mensuelles (un seul service permanent). Vérifiez les conditions d'usage et les quotas actuels de Render pour un établissement scolaire.

## 2. Sécurité — à lire

* **Le compte de service est le secret le plus sensible** : il permet de créer des comptes et d'écrire dans Firestore. Il vit dans les variables d'environnement de l'hébergeur de l'API, jamais dans le dépôt ni le navigateur. Compte **dédié** à droits minimaux (§3.1), **pas** la clé « Firebase Admin SDK » par défaut ; **supprimez** la clé oubliée dans « Téléchargements ».
* `PIN_PEPPER` est aussi un secret ; la **même valeur** sert à la migration des comptes. Gardez-la dans un gestionnaire de mots de passe : la perdre rend tous les PIN invalides.
* Un tiers héberge du code privilégié : c'est le compromis de la gratuité.
* **Adresse IP** : `IP_MODE=socket` (défaut) si le serveur reçoit directement la connexion ; `IP_MODE=proxy` + `IP_TRUSTED_HOPS` si un proxy de l'hébergeur écrase `X-Forwarded-For`. Ne jamais activer `proxy` sans proxy de confiance : l'en-tête serait forgeable. Contrôle au premier déploiement : `authWhoami`.
* **CORS** : `ALLOWED_ORIGINS` = origines du site (`https://lynaqe-kaffrine.web.app,https://lynaqe-kaffrine.firebaseapp.com`). Ce n'est pas une authentification ; la vraie protection est le jeton et le PIN.

## 3. Mise en service (rien n'est exécuté sans accord)

1. **Compte de service dédié** (Google Cloud → IAM → Comptes de service) : `lynaqe-api`, rôles **Utilisateur Cloud Datastore** + **Administrateur Firebase Authentication**, clé JSON hors du projet. **Contrôle avant de la confier à un tiers** : `node functions/scripts/check-service-account.mjs <clé.json>` — doit répondre « droits adaptés » (✔ lire Firestore et Auth ; ✔ refusé pour IAM, Storage et règles). La clé `firebase-adminsdk` par défaut est signalée INADAPTÉE.
2. **Render** : le dépôt git a pour racine le dossier parent : `render.yaml` (dans `Site-LYNAQE/`) n'est donc pas à la racine ; le plus simple est de créer un **Web Service** à la main (Root Directory `Site-LYNAQE/functions`, Build `npm ci --omit=dev`, Start `node portable/server.js`, Health check `/healthz`, plan Free, région Frankfurt, variables du `render.yaml`). Poussez le dépôt sur GitHub (**privé**), puis Render → *New → Blueprint* → choisissez le dépôt : `render.yaml` crée le service `lynaqe-api` (région Francfort, déploiement manuel). Saisissez dans le tableau de bord les deux secrets (`sync: false`, jamais dans le dépôt) : variables `FIREBASE_SERVICE_ACCOUNT`, `PIN_PEPPER` (≥ 32 caractères), `ALLOWED_ORIGINS`, éventuellement `IP_MODE`, `IP_TRUSTED_HOPS`. Contrôles : `GET https://<api>/healthz` → `ok` ; `POST https://<api>/api/authWhoami` avec `{"data":{}}` → votre adresse IP (source `xff`) ; la même requête avec un en-tête forgé `X-Forwarded-For: 1.2.3.4` doit renvoyer **la même adresse**. Si l'adresse est celle d'un serveur de l'hébergeur ou si l'en-tête forgé a un effet, ajustez `IP_TRUSTED_HOPS` (ou passez en `IP_MODE=socket`) **avant** toute ouverture aux utilisateurs.
3. **Brancher le site** : `LYNAQE_API_URL = 'https://<api>/api'` dans `assets/js/firebase.config.js`.
4. **Données, migration, règles** : suivre `EXPLOITATION.md` (sauvegarde, `migrate-accounts.mjs` en simulation puis application, index/TTL, `init-super-admin.mjs`), puis `firebase deploy --only firestore,hosting` (**pas** `functions`). Ordre impératif : **API en ligne et testée → migration des comptes → règles + pages**. Publier les pages avant que l'API réponde casserait la connexion.

## 4. Essais locaux
```
firebase emulators:start --only firestore,auth --project demo-lynaqe
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 GCLOUD_PROJECT=demo-lynaqe PIN_PEPPER=poivre-de-test-0123456789 ALLOWED_ORIGINS=http://127.0.0.1:5500 node functions/portable/server.js
node functions/scripts/init-super-admin.mjs     # Super Administrateur de TEST, local
# Live Server : http://127.0.0.1:5500/index.html?emulator=1&api=http://localhost:8788/api
```
Garde-fou : le mode émulateur est refusé si le projet ne commence pas par `demo-`.

## 5. Tests
* `firebase emulators:exec --only firestore,auth --project demo-lynaqe "node functions/test/run-portable.mjs"` — chaîne complète + contrôles HTTP contre le serveur portable.
* `E2E_API=http://localhost:8788/api node tests/e2e/auth.e2e.mjs` — parcours navigateur via l'API.
* **Non vérifié** : tout déploiement réel de l'API (aucun hébergeur n'est retenu).
