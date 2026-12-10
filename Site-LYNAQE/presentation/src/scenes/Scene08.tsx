import { StepsScene } from '../components/StepsScene'
import { SimAdmin } from '../sim/SimAdmin'
import { ADMIN_STEPS_A, ADMIN_STEPS_B, ADMIN_STEPS_C, type AdminStep } from '../data/content'

const renderOf = (steps: AdminStep[]) => (i: number) => <SimAdmin role={steps[i].role} panel={steps[i].panel} />

/**
 * SCÈNE 08 — L'ADMINISTRATION ET LA GESTION (simulation fidèle, données fictives)
 * Trois temps : A) accès et comptes existants · B) les 16 panneaux du Super Admin · C) les panneaux des 5 autres espaces.
 */
export default function Scene08() {
  return (
    <>
      <StepsScene
        id="admin" n="08" label="Administration"
        title={<>Une plateforme pensée aussi pour ceux qui <span className="copper-text">font fonctionner l’école</span>.</>}
        intro="Parcours simulé : l’accès sécurisé, puis les comptes d’administration qui existent."
        steps={ADMIN_STEPS_A} frameTitle="espace d’administration" tint="from-navy-800 to-navy-900"
        render={renderOf(ADMIN_STEPS_A)}
      />
      <StepsScene
        id="admin-super" n="08" label="Espace Super Admin"
        title={<>Le Super Admin : <span className="copper-text">16 panneaux</span> pour tout le site.</>}
        intro="Chaque panneau du menu, reconstitué avec ses vrais champs, colonnes et boutons."
        steps={ADMIN_STEPS_B} frameTitle="espace Super Admin" tint="from-navy-900 to-navy-800"
        compact vhPerStep={44} collapsible render={renderOf(ADMIN_STEPS_B)}
      />
      <StepsScene
        id="admin-autres" n="08" label="Les autres espaces"
        title={<>Cinq autres espaces, <span className="copper-text">chacun son périmètre</span>.</>}
        intro="Proviseur, Galerie, ASCA, Leçon et GTD : chaque responsable ne voit que ses panneaux."
        steps={ADMIN_STEPS_C} frameTitle="espaces d’administration" tint="from-navy-800 to-navy-900"
        compact vhPerStep={44} collapsible render={renderOf(ADMIN_STEPS_C)}
      />
    </>
  )
}
