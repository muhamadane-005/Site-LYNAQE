# ASCA LYNAQE — Guide d'utilisation par rôle

> ⚠️ **Mise à jour — authentification centralisée.** Depuis la refonte de la connexion, tous les espaces utilisent un **identifiant de 8 caractères + un code PIN de 4 chiffres** (voir [`../auth/ARCHITECTURE.md`](../auth/ARCHITECTURE.md) et [`../auth/EXPLOITATION.md`](../auth/EXPLOITATION.md)). Dans ce document, les passages sur l'e-mail / le mot de passe, l'« e-mail technique », la réinitialisation par e-mail, la création de comptes par le surveillant ou par import CSV, la création de comptes dans la console Firebase et la page ASCA publique du site sont **remplacés** par ce nouveau système : seul le Super Administrateur ASCA crée les responsables de classe et les surveillants, par les Cloud Functions.


Accès : site du LYNAQE → bouton **Espace** (barre du haut) → **ASCA** → **Public** (sans connexion) ou **Privé** (avec un compte). Identifiant : celui remis par un responsable (ex. `2NDE-A-014`) et le mot de passe initial. **La déconnexion s'applique à tous les espaces du site.**

## Visiteur (sans compte) — ASCA Public
Présentation du programme, classe ambassadrice de la semaine, actualités, activités réalisées, initiatives publiées, galerie (photos et vidéos **validées, avec consentement et publiées**), historique, classements publiés. Aucune note individuelle, aucune conversation n'y apparaît jamais.

## Élève
- **Tableau de bord** : classe ambassadrice de la semaine, nouveautés.
- **Calendrier**, **Responsabilités**, **Classement** (consultation).
- **Initiatives** : proposer une initiative, **seul·e ou en groupe** (noms des camarades, un par ligne). Vous pouvez la modifier ou la retirer tant qu'elle est « Proposée » ; ensuite le surveillant l'étudie et la fait avancer.
- **Rapports** : lire les rapports validés de toutes les classes ambassadrices.
- **Messagerie** : lire les messages reçus (vous ne pouvez pas répondre ; seul l'administrateur de classe le peut).
- **Annonces**, **Galerie privée** (médias validés), **Notifications** (« Tout marquer comme lu »).

## Administrateur de classe
Tout ce que fait l'élève, plus :
- **Messagerie** : répondre à l'expéditeur d'un message reçu (votre réponse n'est lue que par lui et l'administration).
- **Rapports** : si votre classe est **la classe ambassadrice**, rédiger le rapport de la semaine (résumé et activités obligatoires pour soumettre), l'enregistrer en brouillon, le soumettre ; si une correction est demandée, la faire et soumettre à nouveau. Une fois validé, il est verrouillé.
- **Évaluations** (votre classe, lecture) : voir les journées validées.

## Surveillant (votre cycle uniquement)
- **Évaluations** : saisir les cinq critères (sur 20) de chaque classe de votre cycle, par jour ; enregistrer en brouillon, **soumettre** à l'administrateur. Un jour non évalué reste vide (jamais compté zéro).
- **Calendrier**, **Responsabilités**, **Classe ambassadrice** (désignation pour votre cycle ; une seule par cycle et par semaine ; modifier exige une justification).
- **Utilisateurs** : créer/désactiver les élèves et administrateurs de classe de votre cycle (création un à un ou import CSV) ; le mot de passe initial s'affiche une seule fois.
- **Rapports** : **valider** le rapport soumis de votre cycle, ou **demander une correction** (motif obligatoire).
- **Initiatives** : faire avancer le statut des initiatives de votre cycle (étude, acceptée, en préparation, en cours, réalisée, suspendue, refusée) ; chaque changement est conservé dans l'historique.
- **Annonces** et **Messagerie** : écrire à votre cycle, à une classe ou à une personne de votre cycle.
- **Galerie** : téléverser photos et vidéos (images réduites automatiquement), créer des albums ; après validation et vérification du consentement par l'administrateur, **vous décidez de la publication** sur l'espace public (et pouvez dépublier).
- **Statistiques**, **Archives** (consultation).

## Administrateur ASCA
- **Tout gérer** : classes, utilisateurs (tous rôles), calendrier, responsabilités, désignations, initiatives (créer, publier, corriger), annonces (y compris « tous »).
- **Évaluations** : **valider** (verrouille la journée) ; corriger une journée validée avec **justification** (tracée).
- **Classements** : consulter le classement en direct et **publier** un instantané sur l'espace public.
- **Galerie** : **valider** chaque média et **cocher « Consentement vérifié »** (photographies d'élèves mineurs) ; vous ne publiez pas (réservé aux surveillants), mais pouvez dépublier.
- **Rapports** : lire, **archiver** les rapports validés (la validation appartient aux surveillants).
- **Messagerie** : lire tous les messages (supervision) et écrire à tous.
- **Archives** : archiver une année scolaire (instantané définitif) et exporter le CSV.
- **Paramètres** : intitulés et coefficients des cinq critères (chaque modification crée une **nouvelle version** : les journées déjà validées ne sont jamais recalculées) ; matrice des permissions.
- **Journal d'audit** : consulter, filtrer et exporter toutes les opérations sensibles.

## Directeur des études, Colonel, encadrement militaire
**Lecture seule** (en attendant leur matrice spécifique) : tableau de bord, classes, calendrier, responsabilités, classe ambassadrice, évaluations, classements, rapports, initiatives, annonces, galerie validée, archives, statistiques. Ils ne lisent pas la messagerie et ne peuvent rien modifier.

## Les cinq critères communs (sur 20, coefficient 1 par défaut)
1. Entretien de la salle de classe · 2. Entretien des tables et du mobilier · 3. Vérification des lumières et de l'équipement · 4. Entretien des espaces communs · 5. Respect des consignes collectives.
Moyenne du jour = moyenne pondérée des cinq notes (journée **complète** seulement). Moyenne de la semaine = moyenne des journées complètes **validées**. Classement : rang décroissant, ex æquo au même rang, classes non évaluées à la fin. **Les tâches spécifiques ASCA n'entrent jamais dans le classement.**
