import { useRef } from 'react'
import { gsap, useGsap } from '../hooks/gsap'
import { Dust, Img, Medallion } from '../components/ui'

const LETTERS = 'LYNAQE'.split('')

/** SCÈNE 01 — THE OPENING */
export default function Scene01() {
  const ref = useRef<HTMLElement>(null)

  useGsap(ref, ({ reduced }) => {
    if (reduced || !ref.current) return
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, delay: 0.25 })
    tl.from('[data-quote]', { opacity: 0, y: 20, duration: 1.1 })
      .from('[data-medal]', { scale: 0.55, opacity: 0, filter: 'blur(14px)', duration: 1.5 }, '-=0.3')
      .from('[data-char]', { yPercent: 115, duration: 1.1, stagger: 0.07 }, '-=0.9')
      .from('[data-sub]', { opacity: 0, letterSpacing: '1.1em', duration: 1.4 }, '-=0.7')
      .from('[data-desc]', { opacity: 0, y: 18, duration: 1, stagger: 0.18 }, '-=0.8')
      .from('[data-cue]', { opacity: 0, duration: 1 }, '-=0.2')

    // Profondeur au défilement : fond qui s'enfonce, contenu qui s'éloigne
    gsap.to('[data-bg]', { yPercent: 18, scale: 1.2, ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top top', end: 'bottom top', scrub: true } })
    gsap.to('[data-content]', { yPercent: -10, opacity: 0, ease: 'none', scrollTrigger: { trigger: ref.current, start: 'top top', end: 'bottom 35%', scrub: true } })
  })

  return (
    <section ref={ref} aria-labelledby="t-ouverture" className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy-950">
      <div data-bg className="absolute inset-0">
        <Img name="apercu" alt="" eager sizes="100vw" className="h-full w-full object-cover opacity-45" />
      </div>
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_35%,rgba(26,86,219,.28),transparent_60%),linear-gradient(to_bottom,rgba(3,11,24,.55),rgba(3,11,24,.2)_40%,#030b18_100%)]" />
      <Dust count={80} />

      <div data-content className="relative z-10 flex w-full flex-col items-center px-6 py-20 text-center">
        <p data-quote className="mb-8 max-w-xl font-display text-lg italic text-sky-200 sm:text-2xl">
          « L’excellence ne se construit pas par hasard. »
        </p>

        <div data-medal><Medallion size="clamp(116px, 17vh, 160px)" /></div>

        <h1 id="t-ouverture" aria-label="LYNAQE de Kaffrine" className="mt-8 font-display font-extrabold leading-[.88] text-paper">
          <span aria-hidden className="flex justify-center text-[min(21vw,24vh)] sm:text-[min(17vw,24vh)]">
            {LETTERS.map((c, i) => (
              <span key={i} className="mask-line"><span data-char>{c}</span></span>
            ))}
          </span>
          <span data-sub aria-hidden className="mt-3 block font-num text-[min(4.4vw,3vh)] font-medium uppercase tracking-[.5em] text-sand sm:text-[min(2.6vw,3.2vh)]">
            de Kaffrine
          </span>
        </h1>

        <p data-desc className="mt-10 max-w-2xl font-num text-sm font-light tracking-wide text-sky-200 sm:text-base">
          Lycée Nation Armée pour la Qualité et l’Équité
        </p>
        <p data-desc className="mt-3 max-w-2xl text-base text-slate-200 sm:text-lg">
          Une école d’excellence qui forme l’élite de demain à mieux servir la nation.
        </p>
      </div>

      <div data-cue className="absolute bottom-6 left-1/2 z-10 -translate-x-1/2 text-center font-num text-[11px] uppercase tracking-[.35em] text-sky-200/80">
        <div className="cue">
          Faire défiler
          <div aria-hidden className="mx-auto mt-2 h-8 w-px bg-gradient-to-b from-sky-200/80 to-transparent" />
        </div>
      </div>
    </section>
  )
}
