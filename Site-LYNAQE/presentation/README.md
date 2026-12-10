# Présentation cinématique — LYNAQE de Kaffrine

Expérience web de scrollytelling qui présente le site institutionnel de LYNAQE de Kaffrine.
**Projet indépendant du site** : il ne modifie ni `index.html`, ni `assets/`, ni les règles Firebase, ni Firestore, et il n'appelle pas Firebase.

- **Stack** : Vite · React 19 · TypeScript · Tailwind CSS 4 · GSAP + ScrollTrigger
- **10 scènes** : Ouverture · Identité · Constat · Réponse · Univers du site · Solutions · Espace élève · Administration · Communauté · Vision finale

## Lancer en local
```bash
cd presentation
npm install
npm run dev        # http://localhost:5173
npm run build      # vérifie les types + génère dist/
npm run preview    # sert dist/ sur http://localhost:4173
```

## Navigation
`← →` / `PgUp PgDn` scène précédente/suivante · `↑ ↓` / `Espace` défiler · `Début`/`Fin` · `N` notes du présentateur · `F` plein écran · `?` aide.
Points de navigation à droite (ordinateur), barre de progression en haut.

## Règles de contenu (à respecter à chaque modification)
1. **Rien d'inventé** : chaque fonctionnalité citée dans `src/data/content.ts` doit exister dans le site.
2. **Écrans connectés = simulations** : `src/sim/*` reconstitue l'espace élève et l'administration avec des **données fictives** et l'étiquette « Simulation ». Ne jamais y mettre de vraies données d'élèves.
3. **Perspectives** (espaces enseignant/parent, notes, paiements) : affichées comme *non disponibles*.
4. **Aucune statistique d'impact.**
5. « Clubs » est volontairement absent (rubrique inexistante dans le site actuel).

## Images
Les photos sont optimisées en WebP (800 px + 1800 px) dans `public/img/` et **versionnées** : le déploiement n'a pas besoin des originaux.
Pour régénérer (originaux dans `../assets/img`, jamais modifiés) : `npm run images`.
Logo utilisé : `assets/img/cropped_circle_image (2).png` (→ `public/img/logo-lynaqe.webp`).

## Accessibilité & performance
`prefers-reduced-motion` : aucune animation, tout le contenu est affiché statiquement. Mobile/tablette : pas d'épinglage, apparitions simples, moitié moins de particules. Images en lazy-loading avec `srcset`. JS ≈ 133 Ko gzip.

## Déploiement sur Vercel
Depuis le dépôt GitHub : **Add New → Project → importer le dépôt**, puis :
- **Root Directory** : `presentation`
- Framework : Vite (détecté) · Build : `npm run build` · Output : `dist` (déjà dans `vercel.json`)

Après le premier déploiement, mettez l'URL obtenue dans les réseaux/QR si besoin. Le bouton final pointe vers `https://lynaqe-kaffrine.web.app/`.
