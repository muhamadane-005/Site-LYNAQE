import { useEffect, type ComponentType } from 'react'
import { ScrollTrigger } from './hooks/gsap'
import { ErrorBoundary, Presenter, ProgressBar, SceneNav, useCurrentScene } from './components/chrome'
import { SCENES } from './data/content'
import Scene01 from './scenes/Scene01'
import Scene02 from './scenes/Scene02'
import Scene03 from './scenes/Scene03'
import Scene04 from './scenes/Scene04'
import Scene05 from './scenes/Scene05'
import Scene06 from './scenes/Scene06'
import Scene07 from './scenes/Scene07'
import Scene08 from './scenes/Scene08'
import Scene09 from './scenes/Scene09'
import Scene10 from './scenes/Scene10'

const COMPONENTS: ComponentType[] = [Scene01, Scene02, Scene03, Scene04, Scene05, Scene06, Scene07, Scene08, Scene09, Scene10]

export default function App() {
  const current = useCurrentScene()

  // Les images et les polices modifient la hauteur de la page : on recalcule les points de déclenchement.
  useEffect(() => {
    const refresh = () => ScrollTrigger.refresh()
    window.addEventListener('load', refresh)
    void document.fonts?.ready.then(refresh)
    return () => window.removeEventListener('load', refresh)
  }, [])

  return (
    <ErrorBoundary>
      <a href="#ouverture" className="skip-link">Aller au contenu</a>
      <ProgressBar />
      <SceneNav current={current} />
      <Presenter current={current} />
      <main>
        {SCENES.map((s, i) => {
          const Scene = COMPONENTS[i]
          // Le conteneur (non épinglé) garde une position stable pour la navigation, même si la scène est épinglée.
          return <div key={s.id} id={s.id} data-scene><Scene /></div>
        })}
      </main>
    </ErrorBoundary>
  )
}
