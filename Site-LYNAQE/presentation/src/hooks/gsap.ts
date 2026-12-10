import { useEffect, useLayoutEffect, useState, type RefObject } from 'react'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'

gsap.registerPlugin(ScrollTrigger)
export { gsap, ScrollTrigger }

export type Mode = { full: boolean; lite: boolean; reduced: boolean }

export const FULL_QUERY = '(min-width: 1024px) and (prefers-reduced-motion: no-preference)'

/**
 * Construit des animations GSAP selon le contexte :
 *  - full    : ordinateur → expérience cinématique complète (épinglage, parallaxe…)
 *  - lite    : tablette/mobile → apparitions simples, pas d'épinglage
 *  - reduced : prefers-reduced-motion → aucune animation, tout est visible
 * Tout est nettoyé automatiquement au démontage / changement de contexte.
 */
export function useGsap(
  scope: RefObject<HTMLElement | null>,
  build: (mode: Mode) => void,
  deps: unknown[] = [],
) {
  useLayoutEffect(() => {
    const mm = gsap.matchMedia(scope.current ?? undefined)
    mm.add(
      {
        full: FULL_QUERY,
        lite: '(max-width: 1023px) and (prefers-reduced-motion: no-preference)',
        reduced: '(prefers-reduced-motion: reduce)',
      },
      (ctx) => build(ctx.conditions as Mode),
    )
    return () => mm.revert()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
}

/** true uniquement quand l'expérience cinématique complète est active. */
export function useCinematic() {
  const [v, setV] = useState(() => typeof window !== 'undefined' && window.matchMedia(FULL_QUERY).matches)
  useEffect(() => {
    const m = window.matchMedia(FULL_QUERY)
    const f = () => setV(m.matches)
    m.addEventListener('change', f)
    return () => m.removeEventListener('change', f)
  }, [])
  return v
}

/** Apparition douce de tous les éléments [data-reveal] d'une scène. */
export function revealAll(scope: HTMLElement, y = 36) {
  gsap.utils.toArray<HTMLElement>('[data-reveal]', scope).forEach((el) => {
    gsap.from(el, {
      y, opacity: 0, duration: 0.9, ease: 'power3.out',
      scrollTrigger: { trigger: el, start: 'top 90%', toggleActions: 'play none none none' },
    })
  })
}

/**
 * Épingle une scène et renvoie l'étape active (0…count-1) selon le défilement.
 * Hors mode cinématique, ne fait rien (la scène affiche alors toutes ses étapes).
 */
export function usePinnedSteps(
  sectionRef: RefObject<HTMLElement | null>,
  count: number,
  vhPerStep = 75,
) {
  const [active, setActive] = useState(0)
  useGsap(sectionRef, ({ full }) => {
    if (!full || !sectionRef.current) return
    ScrollTrigger.create({
      trigger: sectionRef.current,
      start: 'top top',
      end: `+=${count * vhPerStep}%`,
      pin: true,
      anticipatePin: 1,
      onUpdate: (self) => setActive(Math.min(count - 1, Math.floor(self.progress * count))),
    })
  }, [count])
  return active
}
