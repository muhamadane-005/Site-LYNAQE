import { StepsScene } from '../components/StepsScene'
import { SimStudent } from '../sim/SimStudent'
import { ELEVE_STEPS } from '../data/content'

/** SCÈNE 07 — L'ESPACE ÉLÈVE (simulation fidèle, données fictives) */
export default function Scene07() {
  return (
    <StepsScene
      id="eleve" n="07" label="L’espace élève"
      title={<>L’élève devient <span className="copper-text">acteur</span> de son environnement numérique.</>}
      intro="Parcours simulé : de la connexion à la messagerie du GOSCO."
      steps={ELEVE_STEPS}
      frameTitle="espace élève"
      render={(s) => <SimStudent step={s} />}
    />
  )
}
