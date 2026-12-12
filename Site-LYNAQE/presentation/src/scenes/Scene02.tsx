import { useRef } from 'react'
import { gsap, revealAll, useGsap } from '../hooks/gsap'
import { Counter, Eyebrow, Img } from '../components/ui'
import { CONTACT } from '../data/content'

const HL = ({ children }: { children: string }) => <b className="copper-text font-semibold">{children}</b>

/** SCÈNE 02 — NOTRE IDENTITÉ */
export default function Scene02() {
  const ref = useRef<HTMLElement>(null)

  useGsap(ref, ({ reduced }) => {
    const root = ref.current
    if (reduced || !root) return
    revealAll(root)

    gsap.fromTo('[data-frame]', { clipPath: 'inset(100% 0% 0% 0%)' }, {
      clipPath: 'inset(0% 0% 0% 0%)', duration: 1.4, ease: 'power4.inOut',
      scrollTrigger: { trigger: '[data-frame]', start: 'top 85%', toggleActions: 'play none none none' },
    })
    gsap.fromTo('[data-parallax]', { yPercent: -9 }, {
      yPercent: 9, ease: 'none',
      scrollTrigger: { trigger: '[data-frame]', start: 'top bottom', end: 'bottom top', scrub: true },
    })
    gsap.from('[data-line] > span', {
      yPercent: 110, duration: 1.1, ease: 'power4.out', stagger: 0.18,
      scrollTrigger: { trigger: '[data-lines]', start: 'top 82%', toggleActions: 'play none none none' },
    })
    gsap.from('[data-stamp]', {
      scale: 1.25, opacity: 0, rotate: -3, duration: 0.7, ease: 'back.out(1.6)', stagger: 0.12,
      scrollTrigger: { trigger: '[data-stamps]', start: 'top 85%', toggleActions: 'play none none none' },
    })
  })

  return (
    <section ref={ref} aria-labelledby="t-identite" className="relative overflow-hidden bg-gradient-to-b from-navy-950 via-navy-800 to-navy-900 px-6 py-24 sm:px-10 lg:py-32">
      <div aria-hidden className="pointer-events-none absolute -right-40 top-20 h-[34rem] w-[34rem] rounded-full bg-royal/15 blur-3xl" />
      <div className="relative mx-auto grid max-w-7xl items-start gap-12 lg:grid-cols-12 lg:gap-16">

        {/* Image */}
        <div className="lg:col-span-5">
          <div data-frame className="relative aspect-[4/5] overflow-hidden rounded-[2rem] border border-white/10 shadow-[0_40px_100px_-30px_rgba(0,0,0,.9)]">
            <div data-parallax className="absolute -inset-[10%]">
              <Img name="campus" alt="Les bâtiments en briques et la cour du campus du LYNAQE" className="h-full w-full object-cover" sizes="(min-width:1024px) 40vw, 100vw" />
            </div>
            <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-950/80 via-transparent to-transparent" />
            <div className="absolute bottom-5 left-5 right-5 flex items-end justify-between">
              <span className="font-num text-xs uppercase tracking-[.3em] text-sky-200">{CONTACT.adresse.replace(', Sénégal', '')} · Sénégal</span>
              <span className="font-display text-5xl font-bold text-white/90">2026</span>
            </div>
          </div>
        </div>

        {/* Texte */}
        <div className="lg:col-span-7 lg:pt-6">
          <Eyebrow n="02">Notre identité</Eyebrow>

          <h2 id="t-identite" data-lines className="mt-6 font-display text-[clamp(2.4rem,6.4vw,5.4rem)] font-bold leading-[1.02]">
            <span data-line className="mask-line"><span>Une ambition.</span></span>
            <span data-line className="mask-line"><span className="text-sky-200">Une institution.</span></span>
            <span data-line className="mask-line"><span className="copper-text">Une génération.</span></span>
          </h2>

          <p data-reveal className="mt-8 max-w-2xl font-display text-xl leading-snug text-paper/90 sm:text-2xl">
            <HL>Ly</HL>cée <HL>N</HL>ation <HL>A</HL>rmée pour la <HL>Q</HL>ualité et l’<HL>É</HL>quité
          </p>
          <p data-reveal className="mt-4 max-w-xl text-base leading-relaxed text-slate-300">
            Une école d’excellence qui forme l’élite de demain à mieux servir la nation — au cœur de Kaffrine.
          </p>

          <div data-stamps className="mt-10 grid grid-cols-2 gap-3 sm:gap-4">
            <div data-stamp className="rounded-2xl border border-line bg-surface/70 p-5 backdrop-blur">
              <div className="font-num text-5xl font-semibold text-sand sm:text-6xl"><Counter from={2000} to={2026} /></div>
              <div className="mt-1 text-xs uppercase tracking-[.2em] text-slate-400">Année de création</div>
            </div>
            <div data-stamp className="rounded-2xl border border-line bg-surface/70 p-5 backdrop-blur">
              <div className="font-num text-3xl font-semibold leading-tight text-sand sm:text-4xl">2026-2027</div>
              <div className="mt-1 text-xs uppercase tracking-[.2em] text-slate-400">Année scolaire</div>
            </div>
            <div data-stamp className="rounded-2xl border border-line bg-surface/70 p-5 backdrop-blur">
              <div className="font-num text-3xl font-semibold leading-tight text-paper sm:text-4xl">Collège <span className="text-copper">&amp;</span> Lycée</div>
              <div className="mt-1 text-xs uppercase tracking-[.2em] text-slate-400">Niveaux d’enseignement</div>
            </div>
            <div data-stamp className="rounded-2xl border border-line bg-surface/70 p-5 backdrop-blur">
              <div className="font-num text-5xl font-semibold text-paper sm:text-6xl">S1 <span className="text-copper">·</span> S2</div>
              <div className="mt-1 text-xs uppercase tracking-[.2em] text-slate-400">Séries scientifiques</div>
            </div>
          </div>

          <div data-reveal className="mt-8">
            <div className="mb-3 font-num text-xs uppercase tracking-[.3em] text-slate-400">Deux tutelles</div>
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-3 rounded-full bg-white/95 py-2 pl-2 pr-5 text-sm font-medium text-navy-900">
                <img src="/img/logo-ministere.webp" alt="" width={40} height={40} loading="lazy" className="h-10 w-10 object-contain" />
                Ministère de l’Éducation nationale
              </span>
              <span className="flex items-center gap-3 rounded-full bg-white/95 py-2 pl-2 pr-5 text-sm font-medium text-navy-900">
                <img src="/img/logo-armees.webp" alt="" width={40} height={40} loading="lazy" className="h-10 w-10 object-contain" />
                Forces armées
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
