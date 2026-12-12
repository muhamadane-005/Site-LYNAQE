import { useRef } from 'react'
import { gsap, revealAll, useGsap } from '../hooks/gsap'
import { Eyebrow } from '../components/ui'
import { ACTEURS, PERSPECTIVES } from '../data/content'

const OFFSETS = [60, 140, 20, 100] // décalages verticaux de départ (px) : les groupes se rejoignent en défilant

/** SCÈNE 09 — UNE NOUVELLE DIMENSION POUR LA COMMUNAUTÉ (bénéfices attendus, sans statistiques) */
export default function Scene09() {
  const ref = useRef<HTMLElement>(null)

  useGsap(ref, ({ full, lite }) => {
    const root = ref.current
    if (!root) return
    if (lite) { revealAll(root, 28); return }
    if (!full) return
    revealAll(root)

    gsap.utils.toArray<HTMLElement>('[data-actor]', root).forEach((el, i) => {
      gsap.fromTo(el, { y: OFFSETS[i], rotate: i % 2 ? 2 : -2, opacity: 0.4 }, {
        y: 0, rotate: 0, opacity: 1, ease: 'power2.out',
        scrollTrigger: { trigger: '[data-grid]', start: 'top 92%', end: 'top 35%', scrub: true },
      })
    })
    gsap.fromTo('[data-thread]', { scaleX: 0 }, {
      scaleX: 1, ease: 'none', transformOrigin: 'left center',
      scrollTrigger: { trigger: '[data-grid]', start: 'top 85%', end: 'top 30%', scrub: true },
    })
    gsap.utils.toArray<HTMLElement>('[data-benefit]', root).forEach((el) => {
      gsap.from(el, { x: -14, opacity: 0, duration: 0.6, ease: 'power2.out', scrollTrigger: { trigger: el, start: 'top 92%', toggleActions: 'play none none none' } })
    })
  })

  return (
    <section ref={ref} aria-labelledby="t-communaute" className="relative overflow-hidden bg-gradient-to-b from-navy-900 via-navy-800 to-navy-900 px-6 py-24 sm:px-10 lg:py-32">
      <div aria-hidden className="pointer-events-none absolute left-1/2 top-0 h-[30rem] w-[50rem] -translate-x-1/2 rounded-full bg-royal/15 blur-3xl" />
      <div className="relative mx-auto max-w-7xl">
        <Eyebrow n="09">Une nouvelle dimension</Eyebrow>
        <h2 id="t-communaute" data-reveal className="mt-6 max-w-4xl font-display text-[clamp(2.1rem,5vw,4.4rem)] font-bold leading-[1.06]">
          Construire une école <span className="copper-text">connectée, engagée et visible</span>.
        </h2>
        <p data-reveal className="mt-5 max-w-2xl text-slate-300">
          Bénéfices <strong className="text-sand">attendus</strong> pour chaque acteur. Aucune statistique d’impact n’est avancée.
        </p>

        <div data-grid className="relative mt-16">
          <div aria-hidden data-thread className="absolute left-0 right-0 top-[1.15rem] hidden h-px bg-gradient-to-r from-copper via-sand to-copper lg:block" />
          <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {ACTEURS.map((a, i) => (
              <li key={a.id} data-actor className="relative rounded-3xl border border-line bg-surface/80 p-6 pt-8 backdrop-blur">
                <span aria-hidden className="absolute left-6 top-[-0.4rem] grid h-6 w-6 place-items-center rounded-full border-2 border-sand bg-navy-900 font-num text-[11px] font-semibold text-sand lg:top-[0.7rem] lg:-translate-y-1/2 lg:translate-y-0">{i + 1}</span>
                <h3 className="font-display text-2xl font-bold">{a.label}</h3>
                <ul className="mt-4 space-y-3">
                  {a.benefits.map((b) => (
                    <li key={b} data-benefit className="flex gap-3 text-[15px] leading-snug text-slate-200">
                      <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-copper" />{b}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        </div>

        <div data-reveal className="mt-14 rounded-3xl border border-dashed border-copper/60 bg-copper/5 p-6 sm:p-8">
          <div className="font-num text-xs font-semibold uppercase tracking-[.3em] text-copper">Perspectives · pas encore disponibles</div>
          <p className="mt-2 text-sm text-slate-300">Objectifs de développement du projet, non présents dans le site aujourd’hui :</p>
          <ul className="mt-4 flex flex-wrap gap-2">
            {PERSPECTIVES.map((p) => <li key={p} className="rounded-full border border-copper/50 px-4 py-1.5 text-sm text-sand">{p}</li>)}
          </ul>
        </div>
      </div>
    </section>
  )
}
