# Page Militaire — dashboard à six panneaux

Ajouté le 11/12/2026. Rien n'est déployé : voir « Mise en ligne » ci-dessous.

## Ce qui existe
| Panneau (public) | Données Firestore | Gestion (espace Administration) |
|---|---|---|
| Organigramme militaire | `militaire-corps` (existant, inchangé) | « Corps militaire » (ajout, **modification** nouvelle, suppression) |
| Présentation du commandement | `militaire-corps` (paliers autorité suprême → brigades) | « Corps militaire » (champ *Description* = présentation) |
| Chants militaires | `militaire-chants` | « Chants militaires » |
| Traditions et valeurs | `militaire-valeurs` | « Traditions et valeurs » |
| Cérémonies et événements | `militaire-evenements` (+ agenda hérité `config/militaire`) | « Cérémonies et événements » |
| Galerie militaire | `militaire-photos` | « Galerie militaire » (albums = nom d'album commun) |

Chaque contenu a un champ `publie` : **brouillon** (false) ou **publié** (true). Le public ne reçoit que les publiés
(`where('publie','==',true)` exigé par les règles). Droits : Super Administrateur et Administration (`isManager()`), validés par `firestore.rules`.

## Limites connues (réelles)
- **Firebase Storage n'est pas activé** sur `lynaqe-kaffrine` (les deux buckets répondent 404). Aucun téléversement de fichier :
  photos, affiches, audio et documents sont référencés par **chemin du site** (`assets/…`) ou **lien https**.
  Les paroles se saisissent ou s'importent depuis un `.txt` (lu dans le navigateur).
- Les photos ne sont pas redimensionnées côté serveur : utiliser des images déjà optimisées (le site charge en différé).
- Un album n'est pas une entité séparée : c'est le nom commun donné à plusieurs photos (publier/dépublier/supprimer l'album agit sur ses photos).

## Mise en ligne (à faire par vous)
1. Déployer **d'abord** les règles : `firebase deploy --only firestore:rules --project lynaqe-kaffrine` (sans elles, les nouveaux panneaux affichent « Contenu momentanément indisponible » — aucune erreur bloquante).
2. Puis les pages : `firebase deploy --only hosting --project lynaqe-kaffrine` (et/ou votre déploiement Vercel habituel).
3. Saisir les contenus depuis l'espace Administration → rubriques « Chants militaires », « Traditions et valeurs », « Cérémonies et événements », « Galerie militaire ».

## Tests
```
# règles (32 scénarios de la page Militaire)
cd tests/rules && firebase emulators:exec --only firestore --project demo-lynaqe --config ../../firebase.json "node --test militaire.rules.test.js"
# navigateur (88 vérifications) — serveur du site : node tests/e2e/site-server.mjs
cd tests/e2e && firebase emulators:exec --only firestore,auth --project demo-lynaqe --config ../../firebase.json "node militaire.e2e.mjs"
```
