# Référencement (SEO) du site public LYNAQE Kaffrine

Domaine canonique : `https://www.lynaqekaffrine.com` (l'apex `lynaqekaffrine.com` redirige vers www — réglage Vercel, non modifié).

## Principe

Le site est une application à page unique : chaque rubrique publique est un bloc `#page-<id>` affiché par `showPage()`. Sans URL propre, Google ne verrait qu'une seule page. Sans framework ni étape de build, on a donc :

1. **De vraies adresses** : `/`, `/palmares`, `/lecon-de-vie`, `/journal`, `/vie-scolaire`, `/militaire`, `/contacts`.
   - `vercel.json` renvoie chaque adresse vers `index.html` (réécriture, pas de redirection : l'adresse reste affichée).
   - Aucune règle fourre-tout : `/robots.txt`, `/sitemap.xml`, `/assets/…` ne sont jamais interceptés, et une adresse inconnue renvoie toujours la page 404.
2. **`assets/js/seo.js`** : à chaque changement de rubrique publique, met à jour l'adresse (History API), le titre, la description, la canonique et les balises Open Graph / Twitter. Il gère aussi Précédent/Suivant et l'ouverture directe d'une adresse.
3. **Canonique** : donnée par l'en-tête HTTP `Link: <…>; rel="canonical"` (vercel.json, pour les robots qui n'exécutent pas JavaScript) et par `seo.js` (valeur identique). Le HTML ne contient volontairement pas de canonique statique : `index.html` est servi pour toutes les rubriques, une canonique figée `/` y serait fausse.
4. **Données structurées** (`index.html`, JSON-LD) : `WebSite` + `HighSchool` (nom officiel, noms alternatifs LYNAQE / LYNAQE Kaffrine, adresse Kaffrine – SN, coordonnées de la carte, réseaux sociaux du pied de page). Aucun téléphone ni e-mail : modifiables depuis l'administration, donc non figés.
5. **Sémantique** : un seul `<h1>` par rubrique (celui de l'accueil est réservé aux lecteurs d'écran, `sr-only`), titres de section en `role="heading" aria-level="2"`, liens du pied de page avec un vrai `href`, `alt` explicites. L'apparence des titres est inchangée (les règles CSS visent `h1, h2`).

## Cohabitation avec le routage ASCA

`asca/core.js` gère déjà `#/pages/<page>` et `#/espace/…`. `seo.js` ne les remplace pas :

- une navigation = **une seule** entrée d'historique, contenant le chemin propre **et** le hash ASCA (`/journal#/pages/journal`) ;
- les anciennes adresses `/#/pages/palmares` fonctionnent toujours et sont normalisées en `/palmares` ;
- les routes des espaces privés (`#/espace/…`) restent prioritaires et ne sont jamais référencées ;
- le bouton Précédent depuis un espace privé ramène au site public, avec le titre de la rubrique.

Modifications hors `seo.js` : `nav.js` (appel à `SEO.onPage` / `SEO.refresh`), `app.js` (`SEO.init()`), `asca/core.js` (une ligne : réaffiche le titre de la rubrique après le reset du titre d'origine).

## Fichiers

| Fichier | Rôle |
|---|---|
| `robots.txt` | autorise le site public ; exclut `/docs/`, `/tests/`, `/scripts/` ; déclare le sitemap. Ce n'est **pas** une protection. |
| `sitemap.xml` | les 7 adresses publiques, sans `lastmod` (aucune date inventée). |
| `vercel.json` | réécritures des 6 rubriques + en-têtes `Link` canoniques. |
| `assets/js/seo.js` | table des routes (titres, descriptions), mise à jour des balises, historique. |
| `tests/seo/check-seo.mjs` | contrôles statiques ; avec `--live`, contrôle la production. |
| `tests/e2e/seo.e2e.mjs` | parcours navigateur (émulateurs auth + firestore). |

## Fichiers internes exclus du déploiement (`.vercelignore`)

Le fichier `.vercelignore` (à la racine du site, c'est-à-dire du dossier déployé) retire du déploiement Vercel : `docs/`, `tests/`, `scripts/`, `presentation/`, `CAHIER_DES_CHARGES.md`, les règles et la configuration Firebase, `package*.json`, les sauvegardes, clés et journaux. Ils **restent dans le dépôt GitHub**. Seuls `index.html`, `404.html`, `robots.txt`, `sitemap.xml`, `vercel.json` et `assets/` sont publiés.

- Ne jamais y ajouter `vercel.json` (lu par Vercel), `robots.txt`, `sitemap.xml`, `404.html`, `index.html` ni `assets/`.
- Pour republier la présentation : retirer la ligne `/presentation/`.
- `node tests/seo/check-seo.mjs` (section « Déploiement ») simule le filtre et échoue si un fichier interne devient servi ou si un fichier indispensable est exclu ; avec `--live`, il vérifie que les chemins internes renvoient 404 en production.

## Contenu éditorial (phase 2)

- **Nom officiel** dans les textes visibles : « Lycée de la Nation Armée pour la Qualité et l’Équité (LYNAQE) » ; localisation : « Kaffrine, Sénégal » uniquement (aucune adresse précise). « Lycée militaire » n'est **pas** utilisé dans les contenus visibles ni les titres : on écrit « lycée à encadrement militaire » (appellation à faire valider par la direction).
- **Accueil** : section `#presentation` (texte statique, indexable) après le diaporama : mission, organisation pédagogique, encadrement militaire, valeurs et internat ; chaque carte renvoie à une rubrique par un vrai `<a href>`. Toutes les affirmations proviennent d'informations déjà publiées sur le site (message du Directeur des études, pied de page, organigramme).
- **Chiffres clés** : une carte sans valeur réelle (champ vide ou « à définir », toute casse) est masquée ; tout le bloc disparaît si aucune carte n'a de valeur. Les valeurs restent saisies depuis l'administration (`config/stats`).
- **Introductions** (`.pg-intro`) sur Palmarès, Journal, Militaire, Contacts ; **« Voir aussi »** (`.seealso`) en bas de chaque rubrique (3 liens `<a href>` vers d'autres rubriques).
- **Journal** : la rubrique et son adresse restent en ligne, mais `/journal` est volontairement **absent de `sitemap.xml`** tant qu'aucun numéro ni actualité n'est publié. Pour le réinsérer : ajouter l'entrée dans `sitemap.xml` et vider `JOURNAL_EN_ATTENTE` dans `tests/seo/check-seo.mjs`.
- **Données issues de Firestore (non modifiables depuis le code)** : le sous-titre de l'en-tête (`config/site.signification`) et les diapositives du diaporama (`config/site.slides`). Valeurs de secours alignées dans `store.js`, mais les valeurs de production se corrigent dans l'administration (Paramètres du site).
- **Anciennes adresses Firebase** : voir `PROPOSITION_redirection-anciennes-adresses-firebase.md` (audit v2 ; redirections 301 appliquées le 23/12/2026) ; tests : `tests/seo/test-redirects.mjs` (local) et `tests/seo/check-redirects.mjs` (lecture seule).

## Ajouter une rubrique publique

1. `index.html` : bloc `#page-<id>` avec **un** `<h1>` et entrée de menu.
2. `assets/js/seo.js` : entrée dans `ROUTES` (chemin à un seul segment, titre et description uniques).
3. `vercel.json` : réécriture **et** en-tête `Link` pour ce chemin.
4. `sitemap.xml` : l'adresse.
5. `node tests/seo/check-seo.mjs` : les quatre doivent concorder.

## Vérifier

```bash
node tests/seo/check-seo.mjs            # fichiers du dépôt
node tests/seo/check-seo.mjs --live     # après déploiement : https://www.lynaqekaffrine.com
```

## Après chaque déploiement (actions manuelles)

- Google Search Console : propriété `https://www.lynaqekaffrine.com`, soumettre `sitemap.xml`, demander l'indexation de l'accueil.
- Inspecter une adresse (`/palmares`) : « Page indexable », canonique choisie = celle déclarée.
