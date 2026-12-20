# Proposition — rediriger lynaqe-kaffrine.web.app et lynaqe-kaffrine.firebaseapp.com vers www.lynaqekaffrine.com

> **Statut : PROPOSITION. Rien n'est déployé ni appliqué.** `firebase.json` n'est pas modifié. Un déploiement Firebase Hosting ne sera lancé qu'avec l'accord explicite du responsable.

## 1. Situation constatée (20/12/2026)

| Adresse | Réponse | Contenu |
|---|---|---|
| `https://www.lynaqekaffrine.com` | 200, serveur **Vercel** | version actuelle (canonique, sitemap, SEO) |
| `https://lynaqe-kaffrine.web.app/` | 200 | **ancienne version** (titre `LYNAQE — Kaffrine`, sans canonique, sans `seo.js`, sans `/palmares` etc. : 404) |
| `https://lynaqe-kaffrine.firebaseapp.com/` | 200 | idem (même site Firebase Hosting) |

Conséquences pour Google : deux copies indexables d'un même site, sans canonique vers www, qui peuvent concurrencer le domaine officiel sur « LYNAQE » et diluer les liens. Les fichiers internes ne fuient pas sur ces adresses (`firebase.json` → `hosting.ignore` : docs, tests, règles… sont exclus ; vérifié : 404).

## 2. Contrainte critique : le domaine d'authentification

`assets/js/firebase.config.js` : `authDomain: "lynaqe-kaffrine.firebaseapp.com"`.

- Les e-mails de **réinitialisation de mot de passe** (`sendPasswordResetEmail`, utilisé dans `auth/universal.js:213` et `auth/accounts.js:147,191`, **sans** `actionCodeSettings`) contiennent un lien par défaut du type `https://lynaqe-kaffrine.firebaseapp.com/__/auth/action?...`.
- Ces pages `/__/auth/*` et `/__/firebase/*` sont fournies par Firebase Hosting (espace réservé). **Elles ne doivent jamais être redirigées**, sinon les liens de réinitialisation déjà envoyés ou à venir cessent de fonctionner.
- La connexion e-mail + mot de passe (`signInWithEmailAndPassword`) ne passe pas par ces pages, mais ne doit pas pour autant être testée « à la fin » : voir plan de test.

→ Toute redirection doit **exclure `/__/`**.

## 3. Options étudiées

| # | Option | Avantages | Inconvénients / risques |
|---|---|---|---|
| **A** | Redirections 301 dans `firebase.json` (`hosting.redirects`) vers www, **avec exclusion de `/__/`** | Seule solution qui transfère proprement le référencement (301) ; conserve chemin et paramètres ; réversible (rollback de version) | Exige un déploiement Hosting ; 301 mis en cache par les navigateurs (retour arrière lent) ; le domaine `firebaseapp.com` reste servi pour `/__/` (normal et nécessaire) |
| B | Rediriger seulement `web.app` et laisser `firebaseapp.com` | Évite tout risque sur l'authentification | **Impossible avec Firebase** : les règles ne distinguent pas le nom d'hôte, les deux adresses sont le même site |
| C | Ne rien rediriger ; redéployer la version actuelle (canonique → www sur chaque page) | Aucun risque sur l'authentification ; Google suit la canonique | Signal plus faible qu'un 301 ; deux sites à maintenir ; contenu public servi deux fois |
| D | Statu quo | Aucun | Doublon indexable permanent |

**Recommandation : option A**, déployée d'abord en aperçu, puis en 302 pendant quelques jours, puis en 301.

## 4. Patch proposé (à ne pas appliquer sans accord)

Fichier **unique** modifié : `Site-LYNAQE/firebase.json`, dans l'objet `"hosting"` (ajout de la clé `redirects`, le reste inchangé) :

```json
"redirects": [
  { "source": "/", "destination": "https://www.lynaqekaffrine.com/", "type": 302 },
  { "regex": "^/([^_].*)$", "destination": "https://www.lynaqekaffrine.com/:1", "type": 302 }
]
```

- `^/([^_].*)$` : tout chemin **ne commençant pas par `_`** → exclut `/__/auth/…` et `/__/firebase/…` ; chemin et paramètres (`?x=1`) conservés. Aucune page du site ne commence par `_`.
- Le fragment `#/espace/...` est conservé par les navigateurs lors d'une redirection : les anciens liens profonds ASCA continuent de fonctionner sur www.
- Passer `"type"` de 302 à 301 une fois validé.

### Ce qui a été vérifié (émulateur Hosting local, dossier jetable, aucun déploiement)

- La syntaxe `regex` + `:1` est acceptée et produit `301 https://www.lynaqekaffrine.com/palmares`, `/a/b?x=1` → `…/a/b?x=1`, `/assets/js/app.js` → idem.
- Avec l'exclusion `[^_]`, `/__/firebase/init.json` reste servi (200) et `/__/auth/handler` n'est pas redirigé.
- La forme `"source": "/:path*"` n'est **pas** reconnue (aucune redirection) : ne pas l'utiliser.
- **Non confirmé par l'émulateur** : la redirection de la racine `/` (l'émulateur sert `index.html` avant les redirections ; en production Firebase évalue les redirections avant les fichiers statiques, mais cela doit être vérifié en aperçu). Si la racine n'était pas redirigée en production, on ajouterait une redirection pour `/index.html` ; le comportement réel est à constater à l'étape « aperçu » ci-dessous.

## 5. Plan de déploiement sécurisé (chaque étape demande un accord explicite)

1. **Aperçu** : `firebase hosting:channel:deploy redirection-test --expires 2d` → URL temporaire `lynaqe-kaffrine--redirection-test-xxxx.web.app`. Le site live n'est pas touché. Vérifier : `/` et `/palmares` redirigent vers www ; `/__/auth/action` et `/__/firebase/init.json` répondent comme avant.
2. **Mise en ligne en 302** : `firebase deploy --only hosting` (le 302 n'est pas mis en cache durablement). Vérifier les mêmes URL sur `web.app` et `firebaseapp.com`.
3. **Test d'authentification** (réel, par le responsable) : demander une réinitialisation de mot de passe pour un compte de test, ouvrir le lien reçu (il pointe sur `firebaseapp.com/__/auth/action…`) et vérifier qu'il s'affiche ; connexion à chaque espace sur www.
4. **Après quelques jours sans incident** : passer `type` à **301** et redéployer.
5. **Retour arrière** : console Firebase → Hosting → Historique des versions → *Rollback* (immédiat côté serveur ; les navigateurs qui ont reçu un 301 le gardent en cache : d'où l'étape 302).

## 6. Risques résumés

| Risque | Gravité | Parade |
|---|---|---|
| Liens de réinitialisation de mot de passe cassés | Élevée | Exclusion `/__/` + test réel à l'étape 3 |
| 301 mis en cache en cas d'erreur | Moyenne | 302 d'abord |
| Anciennes pages sans équivalent sur www | Faible | Le site est une application à page unique ; toutes les anciennes URL se terminent sur l'accueil ou une rubrique |
| Boucle de redirection | Faible | www est servi par Vercel (en-tête `Server: Vercel` vérifié), pas par Firebase |
| Redéploiement de tout le dossier (`public: "."`) | Faible | Seules les redirections répondent ; le contenu envoyé reste filtré par `hosting.ignore` |
| Domaines autorisés Firebase Auth | À vérifier | Console Firebase → Authentication → Paramètres → Domaines autorisés : `www.lynaqekaffrine.com` et `lynaqekaffrine.com` doivent y figurer si un flux par fenêtre/redirection est un jour utilisé (non nécessaire aujourd'hui) |

## 7. Fichiers concernés

- À modifier : `Site-LYNAQE/firebase.json` (clé `hosting.redirects`).
- Aucun autre fichier. Pas de DNS, pas de règles Firestore/Storage, pas de changement du code du site.
- Commande de déploiement : `firebase deploy --only hosting` (jamais `--only firestore` ni `storage`).
