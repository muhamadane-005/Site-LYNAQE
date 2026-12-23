# Redirection des anciennes adresses Firebase vers www.lynaqekaffrine.com — audit v2

> **Statut : APPLIQUÉ.** Redirections 302 déployées le 22/12/2026 (aperçu `redirect-test` puis live), validées (connexion, réinitialisation de mot de passe, 46/46 + 115/115), puis passées en **301** le 23/12/2026. Seule la clé `hosting.redirects` de `firebase.json` a été ajoutée ; Authentication, Firestore, Storage et DNS n'ont pas été modifiés. Le texte ci-dessous est l'audit préalable. Retour arrière : console Firebase → Hosting → Historique → Rollback. Conserver les redirections au moins 1 an.
>
> Audit v2 du 22/12/2026. Il remplace la version du 20/12/2026 et en corrige deux points : l'aperçu doit être lancé avec `--no-authorized-domains` (voir 3.4), et la phase 302 doit rester courte (voir 4).

## 1. Situation constatée (requêtes GET en lecture seule, 22/12/2026)

| Chemin | `lynaqe-kaffrine.web.app` | `lynaqe-kaffrine.firebaseapp.com` | `www.lynaqekaffrine.com` |
|---|---|---|---|
| `/` | 200 (ancienne version du site, sans canonique) | identique | 200, Vercel (version actuelle) |
| `/palmares`, `/lecon-de-vie`, `/robots.txt` | 404 | 404 | 200 |
| `/vercel.json` | 404 | 404 | 404 |
| `/__/firebase/init.json`, `/__/firebase/init.js` | 200 | 200 | — |
| `/__/auth/handler`, `/iframe`, `/action`, `/links` | 200 | 200 | — |

Les deux anciennes adresses sont **un seul et même site Firebase Hosting**. Deux copies indexables concurrencent donc le domaine officiel. Les fichiers internes ne fuient pas (`hosting.ignore` : docs, tests, règles… renvoient 404).

Le contrôle est reproductible : `node tests/seo/check-redirects.mjs --mode=baseline` (34 contrôles réussis sur l'état actuel).

## 2. Contrainte critique : l'authentification

- `assets/js/firebase.config.js` : `authDomain: "lynaqe-kaffrine.firebaseapp.com"`.
- `sendPasswordResetEmail` (`auth/universal.js:213`, `auth/accounts.js:147,191`) est appelé **sans `actionCodeSettings`**. Les e-mails de réinitialisation, déjà envoyés ou à venir, contiennent donc un lien `https://lynaqe-kaffrine.firebaseapp.com/__/auth/action?…`.
- Les chemins `/__/auth/*` et `/__/firebase/*` sont servis par Firebase Hosting (espace réservé). **Ils ne doivent jamais être redirigés.**
- La connexion e-mail + mot de passe (`signInWithEmailAndPassword`) n'utilise ni popup ni redirection, donc pas ces pages. Seule la réinitialisation de mot de passe en dépend.
- Dans le dépôt, `web.app` et `firebaseapp.com` n'apparaissent que dans `firebase.config.js` et `CAHIER_DES_CHARGES.md` (informatif). Aucune autre dépendance du code.

## 3. Solution proposée

### 3.1 Modification (un seul fichier)

`Site-LYNAQE/firebase.json`, dans l'objet `"hosting"` : ajout de la clé `redirects`, le reste est inchangé. Le contenu exact est dans [redirections-firebase.proposition.json](redirections-firebase.proposition.json) (fichier lu par aucun outil Firebase) :

```json
"redirects": [
  { "source": "/", "destination": "https://www.lynaqekaffrine.com/", "type": 302 },
  { "regex": "^/([^_].*)$", "destination": "https://www.lynaqekaffrine.com/:1", "type": 302 }
]
```

- Règle 1 : la racine. Règle 2 : tout chemin **ne commençant pas par `_`**. Cela exclut `/__/auth/…` et `/__/firebase/…`, et conserve le chemin et la chaîne de requête.
- Le fragment `#/espace/…` est conservé par les navigateurs : les anciens liens profonds ASCA arrivent sur www.
- Phase 2 : remplacer `302` par `301` dans les deux règles.
- Pas de règle par hôte : les règles Firebase ne distinguent pas `web.app` de `firebaseapp.com` (documenté : un seul site). Les deux adresses sont donc redirigées ensemble. Il n'existe pas de variante « seulement web.app ».

### 3.2 Pourquoi `/__/` est protégé deux fois

1. D'après la documentation Hosting, les espaces réservés `/__/*` passent **avant** les redirections configurées. C'est une déduction de l'ordre de priorité publié, non une phrase explicite : elle sera confirmée en aperçu (étape 2).
2. L'exclusion `[^_]` dans la regex protège même si l'ordre était différent. Dans l'émulateur local, une regex fourre-tout redirigeait bien `/__/…` : l'exclusion y est nécessaire.

### 3.3 Ce qui n'est pas documenté et doit être vérifié en aperçu

- Le comportement de la règle « `/` » en production (l'émulateur sert `index.html` avant les redirections et ne peut pas le confirmer).
- La conservation de la chaîne de requête (constatée dans l'émulateur, non garantie par la documentation).
- Les pages `/__/auth/*` réelles (l'émulateur ne les fournit pas).

Si la racine n'était pas redirigée, on ajouterait une règle pour `/index.html` (déjà couverte par la regex) ; la décision se prend sur le constat de l'aperçu, pas avant.

### 3.4 Effet de bord à éviter : domaines autorisés d'Authentication

D'après `firebase hosting:channel:deploy --help` (CLI 15.38.1 installé), le déploiement d'un canal d'aperçu **synchronise par défaut les domaines du canal avec les « domaines autorisés » de Firebase Authentication**. Cela modifierait la configuration Auth, ce qui est exclu. Il faut ajouter **`--no-authorized-domains`**.

## 4. Conséquences SEO de 302 puis 301

D'après la documentation Google Search Central sur les redirections :

| Redirection | Effet sur Google |
|---|---|
| 301 / 308 (permanente) | La cible (www) est affichée dans les résultats ; les signaux sont transférés ; pas de perte de PageRank ; la migration prend « quelques semaines ou plus ». |
| 302 / 307 (temporaire) | L'**ancienne adresse reste affichée** dans les résultats : la consolidation vers www est retardée. Aucune durée au-delà de laquelle Google la traiterait comme permanente n'est garantie. |

Conséquences pratiques :

- **Une phase 302 longue est contre-productive.** Elle prolonge justement le problème visé (les anciennes adresses restent indexées). Elle ne se justifie que pour valider l'authentification et pouvoir revenir en arrière sans cache navigateur.
- Recommandation : validation complète en aperçu → **302 live de 24 à 72 h** avec un test réel de réinitialisation → 301. Passer directement en 301 après un aperçu réussi est défendable, car le retour arrière reste possible côté serveur.
- Conserver les redirections 301 **au moins 1 an** (Google), idéalement indéfiniment. Googlebot suit jusqu'à 10 sauts ; ici il y en a un seul.
- L'outil « Changement d'adresse » de la Search Console ne s'applique pas ici (`web.app` est un domaine partagé, non vérifiable). On peut ajouter les deux anciennes adresses comme propriétés « préfixe d'URL » pour suivre la désindexation, sans obligation.
- `robots.txt` : il répond 404 sur les anciennes adresses ; il sera redirigé vers celui de www, qui autorise l'exploration. C'est souhaité : Google doit pouvoir crawler les redirections. Le comportement exact de Google sur un `robots.txt` redirigé n'est pas détaillé dans la documentation consultée ; l'effet attendu reste neutre.

## 5. Risques et parades

| Risque | Gravité | Parade / vérification |
|---|---|---|
| Liens de réinitialisation de mot de passe cassés | Élevée | Exclusion `/__/` ; `check-redirects` sur l'aperçu ; **test réel** d'un e-mail de réinitialisation pendant la phase 302 |
| 301 mise en cache par les navigateurs, donc retour arrière lent | Moyenne | Phase 302 d'abord ; retour arrière côté serveur immédiat |
| Règle « `/` » ou requête non conforme en production | Moyenne | Constat sur l'aperçu avant toute mise en ligne |
| L'aperçu modifie les domaines autorisés d'Auth | Moyenne | `--no-authorized-domains` ; contrôle visuel de la liste dans la console avant/après |
| Redéploiement de tout le dossier (`public: "."`) | Faible | `hosting.ignore` filtre déjà les fichiers internes ; seules les redirections répondent pour les chemins publics |
| Boucle de redirection | Faible | www est servi par Vercel (`Server: Vercel` vérifié) : pas de retour vers Firebase. Contrôlé par `check-redirects` (étape « un seul saut ») |
| Anciens liens profonds | Faible | Le site est une application à page unique ; chemin et fragment sont conservés |
| Retour arrière | — | **Console uniquement** : Hosting → Historique des versions → Rollback (aucune commande CLI de rollback ; `hosting:clone` n'en est pas un) |

Non concerné : `www.lynaqekaffrine.com` (Vercel) n'est pas modifié ; aucun lien interne du site ne pointe vers les anciennes adresses.

## 6. Plan de déploiement (chaque étape après accord explicite)

0. **Aucune action Firebase** : tests locaux uniquement (voir 7). **Fait.**
1. **Aperçu**, sans toucher au site live ni à Auth :
   ```
   firebase hosting:channel:deploy redirect-test --expires 2d --no-authorized-domains
   ```
   Appliquer d'abord les règles 302 à `firebase.json` (les canaux utilisent leur propre configuration). Puis :
   ```
   node tests/seo/check-redirects.mjs --mode=302 --host=https://<URL-du-canal>
   ```
2. **Mise en ligne en 302** (live) :
   ```
   firebase deploy --only hosting
   node tests/seo/check-redirects.mjs --mode=302
   ```
   Jamais `--only firestore`, `--only storage` ni `--only auth`.
3. **Test réel d'authentification** (par le responsable) : demander la réinitialisation du mot de passe d'un compte de test, ouvrir le lien reçu (`firebaseapp.com/__/auth/action…`) et finir le changement ; connexion à chaque espace sur www.
4. **Passage en 301** après 24–72 h sans incident : remplacer `302` par `301`, puis `firebase deploy --only hosting` et `node tests/seo/check-redirects.mjs --mode=301`.
5. **Suivi** (facultatif) : propriétés Search Console des anciennes adresses ; conserver les redirections ≥ 1 an.
6. **Retour arrière** : console Firebase → Hosting → Historique → Rollback.

## 7. Tests disponibles (aucun déploiement)

| Commande | Rôle | Résultat actuel |
|---|---|---|
| `node tests/seo/test-redirects.mjs` | Émulateur Hosting local sur dossier jetable (hors dépôt) avec les règles de la proposition : redirections, query, `/__/` jamais redirigé | 17/17 réussis |
| `node tests/seo/check-redirects.mjs --mode=baseline` | GET en lecture seule sur les deux anciennes adresses : état avant modification | 34/34 réussis |
| `node tests/seo/check-redirects.mjs --mode=302\|301 [--host=…]` | Après aperçu ou mise en ligne : statut, `Location`, chemins `/__/` intacts, un seul saut vers www | Échoue volontairement avant déploiement (témoin négatif) |

Limites : l'émulateur ne reproduit ni la règle « `/` » ni les pages `/__/auth/*` réelles ; ces deux points ne se confirment que sur l'aperçu, puis sur le live.

## 8. Fichiers concernés

- **À modifier après accord** : `Site-LYNAQE/firebase.json` (clé `hosting.redirects`). Aucun autre fichier de configuration.
- Ajoutés, sans effet sur le déploiement : `docs/seo/redirections-firebase.proposition.json`, `tests/seo/test-redirects.mjs`, `tests/seo/check-redirects.mjs`. Ils sont exclus des déploiements (`.vercelignore`, `hosting.ignore`).
- Inchangés : code du site, DNS, règles Firestore/Storage, configuration Authentication, Vercel.
