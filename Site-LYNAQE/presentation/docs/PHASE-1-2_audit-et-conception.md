# Présentation cinématique LYNAQE — Phase 1 (audit) & Phase 2 (conception)

> Statut : proposition à valider avant tout développement. Aucun fichier du site (`index.html`, `assets/`, règles Firebase, données Firestore) n'a été modifié.

---

## PHASE 1 — AUDIT

### 1.1 Ce que la référence AeroReborn nous apprend (principes, pas identité)
Page lue le 18/11/2026. Principes réutilisables :
- **Un récit en actes**, pas une liste de sections : accroche → constat → question → solution → preuve (étude de cas) → méthode → feuille de route → remerciement.
- **« Rien d'inventé, chaque fait sourcé »** : la crédibilité vient de la rigueur. À transposer : *chaque affirmation de la présentation renvoie à une fonctionnalité réelle du site*.
- **Un seul fil conducteur par scène** (« un chiffre par acte », « la machine est le héros »). Pour LYNAQE : *l'élève est le héros*.
- **Narration + contrôles de présentateur** (flèches, N notes, F plein écran, D démo, R relecture). À reprendre : navigation clavier + mode présentateur.
- **Défauts à éviter** : bouton de démo pointant vers `localhost`, dates incohérentes entre sections, compteurs à 0 si l'animation ne se déclenche pas.

### 1.2 Identité visuelle réelle du site
| Élément | Valeur relevée |
|---|---|
| Logo officiel | Écusson bleu, livre ouvert + silhouette, ruban cuivre « LYNAQE ». Fichier détourée : `assets/img/LOGO_LYNAQE_SANS_bg.png` (autres variantes : `LOGO LYNAQE.png`, `logo lynaqe shd.png`…). **À confirmer : quelle variante est « officielle »** |
| Bleus | `#030b18` → `#070f1e` → `#0a1628` → `#0d2040` → `#1a56db` → `#3b82f6` → `#60a5fa` |
| Accent chaud | Marron/ambre `#c9841a`, doré `#d4a017` (reprend le ruban du logo) |
| Neutres | `#f8fafc` (blanc), `#94a3b8` (texte secondaire) |
| Polices | Poppins (texte), Playfair Display (titres sérif), Outfit (affichage) |
| Photo forte | `campus.jpg` : bâtiments en briques ocre/orangé autour d'une cour — la teinte brique dialogue avec le cuivre du logo |
| Logos partenaires | `logo-forces-armees-senegal.png`, `logo-ministere-education.png`, `logo IA kaffrine.png`, `logo force N.png`, `logo CPGE.png` |
| Photos de vie scolaire | ~45 images (défilé du 4 avril 2026, visites, interclasses, équipes, robotique, civisme, dons…) |

Remarque : les tokens de `variables.css` définissent déjà un thème sombre bleu. La présentation peut les réutiliser tels quels.

### 1.3 Ce que le site fait RÉELLEMENT (vérifié dans le code)
**Architecture** : SPA HTML/CSS/JS vanilla (un `index.html`, pas de React/Tailwind/TypeScript), Firebase Auth + Firestore + Storage, hébergement Firebase Hosting (`lynaqe-kaffrine.web.app`, répond 200).

**Navigation publique** (barre du haut) : Accueil · Palmarès · Leçon de vie · ASCA · Journal · Militaire · Contacts.

**Espace élève** (connexion obligatoire ; accès = `users/{uid}.role = "eleve"` ET `students/{uid}.actif = true`) :
- *Mon espace* : matricule, classe, niveau, série + accès rapides
- *GTD* (Mon groupe), *GOSCO*, *Galerie*
- Bannière **Boîte à idées** réservée aux élèves connectés
- GOSCO : si non-membre → **demande d'adhésion** (en attente / refusée / renvoyer) ; si membre → **chat GOSCO en temps réel** + membres, projets, actualités
- Réinitialisation du mot de passe par e-mail ; verrouillage 30 s après 3 échecs

**Administration** (rôles superadmin, proviseur, galerie, asca, lecon, gtd) — actions réellement présentes : slides d'accueil, partenaires, statistiques, messages de direction, corps militaire, galerie/albums, membres GOSCO, palmarès (+ export PDF), journal (numéros + actus), leçons de vie, ASCA (+ PDF), groupes GTD + rapports, projets/actus GOSCO, FAQ, agenda militaire, messages de contact, boîte à idées, **demandes d'adhésion (approuver/refuser)**, **gestion des élèves** (créer/modifier/activer-désactiver/supprimer un profil).

**Collections Firestore identifiées** : `users`, `students`, `gtd`, `memberships`, `join-requests`, `gosco-messages`, `contacts`, plus les collections éditoriales (config, palmares, lecons, albums, clubs, faq, journal, idees).

### 1.4 ⚠️ Écarts entre le brief et la réalité (à trancher — je ne présenterai rien d'inexistant)
| Point du brief | Réalité constatée | Traitement proposé |
|---|---|---|
| **« Clubs »** (rubrique + « Mes Clubs ») | Aucune occurrence de « club » dans le code (HTML/JS). Seules des images de clubs existent. Le cahier des charges le marque pourtant « ✅ ». | Présenter comme **perspective / à confirmer**, ou le retirer. À vérifier avec vous. |
| **Galerie, GTD, GOSCO** « rubriques du site » | Ce sont des pages de l'**espace élève** (connexion requise), pas du menu public. | Les montrer comme « espaces réservés aux élèves ». |
| **« Ma Galerie »** | La galerie élève est une galerie d'albums commune, pas une galerie personnelle. | Appeler « Galerie » (pas « Ma Galerie »). |
| **« Création des comptes »** (admin) | L'admin crée le **profil** élève (`students` + rôle) mais doit fournir l'**UID** d'un compte créé à part dans la console Firebase Authentication. | Dire « gestion des profils élèves », pas « création de comptes » automatique. |
| **« Gestion des informations personnelles »** (élève) | L'élève **consulte** son profil ; il ne le modifie pas. | Dire « consulte son profil ». |
| **Parents, enseignants, notes, bulletins, paiements, absences** | Inexistants (cahier §0). | Section **« Perspectives »** clairement étiquetée, sans maquette présentée comme opérationnelle. |
| **Chiffres clés de l'accueil** | Lus dans `config/stats` : à `0`/« — » tant que non renseignés. | **Aucun chiffre inventé.** On n'affiche que des faits vérifiables (année 2026, 2 séries, 11 rubriques…). |
| **Brief tronqué** | Le message s'arrête à « S'assurer que toutes… » (fin de la Phase 4). | Je suppose : « …les fonctionnalités annoncées existent réellement ». À confirmer. |

### 1.5 Contraintes de confidentialité
Les espaces élève/admin affichent des données réelles (noms, matricules, messages). **Aucune capture ne sera prise avec de vraies données.** Les écrans connectés seront soit des captures d'un compte de démonstration fictif, soit des reconstitutions fidèles **étiquetées « simulation »**.

---

## PHASE 2 — CONCEPTION

### 2.1 Décision technique (recommandation)
Le site est en vanilla JS. Le brief privilégie React/TypeScript/Tailwind/GSAP **dans un espace distinct**. Proposition :

- Dossier **`presentation/`** (déjà créé), projet **Vite + React + TypeScript + Tailwind + GSAP/ScrollTrigger**. Zéro impact sur `index.html`, `assets/`, `firebase.json`, règles et données.
- **Pas de Three.js** (pas de besoin 3D réel) ; **pas de Motion** (GSAP suffit). La visualisation de la scène 04 se fait en SVG animé.
- Build statique (`presentation/dist`) publiable ensuite comme second site Firebase Hosting ou sur GitHub Pages / Vercel, **sans toucher** au site actuel.
- La présentation n'appelle **pas** Firebase : contenu statique → aucune exposition de clés ni de données.

### 2.2 Direction artistique
- **Fond** : bleu nuit `#070f1e` → `#0d2040`, transitions vers blanc cassé `#f8fafc` pour les scènes « lumière » (constat → réponse).
- **Accent** : cuivre `#c9841a` (ruban du logo), utilisé avec parcimonie (chiffres, filets, curseur).
- **Typo** : titres monumentaux en **Playfair Display** (prestige institutionnel), texte en **Poppins/Outfit**, chiffres en **Outfit** très grands.
- **Image** : `campus.jpg` (briques) en plein écran avec masque bleu, grain léger, parallaxe ; photos de vie scolaire réelles.
- **Motif graphique signature** : le **ruban/chevron du logo** comme fil horizontal qui traverse les scènes ; l'**écusson** comme point de convergence.
- Aucun look « template SaaS » : grilles asymétriques, grands vides, un seul message par écran.

### 2.3 Storyboard (10 scènes)
| # | Scène | Mise en scène | Contenu vérifié |
|---|---|---|---|
| 01 | **Opening** | Noir-bleu, écusson qui se dessine, « LYNAQE / DE KAFFRINE » monumental, poussière lumineuse, indicateur « faire défiler » | Nom, signification, phrase d'institution |
| 02 | **Identité** | Composition éditoriale asymétrique, `campus.jpg` en parallaxe, 4 faits qui se posent comme des tampons | Kaffrine · 2026 · Collège & Lycée · S1/S2 · 2 tutelles (logos Ministère + Forces armées) |
| 03 | **Le constat** | Fond clair, 7 « fragments » (informations, communication, événements, réussites, initiatives, associations, accès) flottent dispersés | Libellé « défis auxquels le site entend répondre » — pas des constats mesurés |
| 04 | **Notre réponse** | **Scène-phare.** Les fragments sont aspirés vers l'écusson ; 7 pôles en orbite, survol = détail ; SVG interactif | Pôles du brief rattachés à de vraies rubriques |
| 05 | **L'univers du site** | Défilement horizontal épinglé : une « salle » par rubrique réelle, transition par balayage du ruban | Accueil, Palmarès, Leçon, ASCA, Journal, Militaire, Contacts (publiques) + Galerie, GTD, GOSCO (élèves) ; Clubs = à confirmer |
| 06 | **Solutions en action** | Pour chaque fonction : Problématique → Solution → Fonctionnalité → Bénéfice, avec écran réel | Uniquement ce qui existe |
| 07 | **Espace élève** | Cadre d'appareil, parcours simulé : connexion → Mon espace → GTD → GOSCO (demande d'adhésion → chat) → Galerie | Écrans étiquetés « compte démo fictif » |
| 08 | **Administration** | Panneau latéral qui se déploie : profils élèves, contenus, demandes d'adhésion | Liste d'actions réelles (§1.3), sans faux tableau de bord |
| 09 | **Pour la communauté** | 4 colonnes (élèves, enseignants, administration, visiteurs) qui s'assemblent en constellation | Bénéfices **attendus**, formulés au conditionnel, zéro statistique |
| 10 | **Final Vision** | Retour à l'écusson, titre final, bouton vers `lynaqe-kaffrine.web.app` | « L'excellence au service de la nation. Une école. Une ambition. Un avenir. » |

### 2.4 Navigation & accessibilité
Barre de progression globale · points de navigation par scène · clavier (←/→/↑/↓, Espace, Home/End, N notes présentateur, F plein écran) · `prefers-reduced-motion` (versions statiques) · images en lazy-loading, WebP/AVIF redimensionnés (certaines sources font 2–3 Mo) · mobile : épinglage désactivé, scènes empilées plus légères.

### 2.5 Décisions à valider
1. Stack React/TS/Tailwind/GSAP dans `presentation/` — OK ?
2. Quelle variante du logo est l'**officielle** ?
3. **Clubs** : à retirer, ou existe-t-il hors de ce dossier (version en ligne plus récente) ?
4. Captures des espaces connectés : **compte de démonstration fictif** à créer par vous, ou reconstitutions étiquetées « simulation » ?
5. Hébergement final de la présentation (Firebase 2e site, Vercel, GitHub Pages) ?
