import { useRef, useState } from 'react'
import { gsap, revealAll, useCinematic, useGsap } from '../hooks/gsap'
import { Eyebrow, Img } from '../components/ui'
import { RUBRIQUES, type Rubrique } from '../data/content'

const PUBLIC = RUBRIQUES.filter((r) => r.kind === 'public')
const ELEVE = RUBRIQUES.filter((r) => r.kind === 'eleve')

function Panel({ r, i, cinematic }: { r: Rubrique; i: number; cinematic: boolean }) {
  const num = String(i + 1).padStart(2, '0')
  return (
    <article
      data-ph data-i={i}
      aria-label={`Rubrique ${num} : ${r.title}`}
      className={cinematic
        ? 'grid h-[70vh] w-[min(80vw,1100px)] shrink-0 grid-cols-5 gap-10'
        : 'grid gap-6 md:grid-cols-5 md:gap-8'}
    >
      <div className={`relative overflow-hidden rounded-[1.75rem] border border-white/10 shadow-[0_30px_80px_-30px_rgba(0,0,0,.9)] md:col-span-3 ${cinematic ? 'h-full' : 'aspect-[16/10]'}`}>
        <div data-ph-img className="relative h-full" style={cinematic ? { width: '114%', marginLeft: '-7%' } : undefined}>
          <Img name={r.img} alt={r.alt} className="h-full w-full object-cover" sizes="(min-width:1024px) 50vw, 100vw" />
        </div>
        <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-navy-950/70 via-transparent to-transparent" />
        <span className={`absolute left-4 top-4 rounded-full px-3 py-1 font-num text-[11px] font-semibold uppercase tracking-[.2em] backdrop-blur ${r.kind === 'public' ? 'bg-navy-950/70 text-sky-200' : 'bg-copper text-white'}`}>
          {r.kind === 'public' ? 'Public' : 'Réservé aux élèves connectés'}
        </span>
      </div>

      <div className="flex flex-col justify-center md:col-span-2">
        <div className="outline-num text-[clamp(4.5rem,10vw,9rem)]" aria-hidden>{num}</div>
        <h3 className="mt-4 font-display text-[clamp(1.9rem,3.2vw,3rem)] font-bold leading-tight">{r.title}</h3>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-300">{r.line}</p>
        <ul className="mt-5 flex flex-wrap gap-2">
          {r.bullets.map((b) => (
            <li key={b} className="rounded-full border border-sky/35 bg-royal/10 px-3 py-1 text-xs text-sky-200">{b}</li>
          ))}
        </ul>
      </div>
    </article>
  )
}

/** SCÈNE 05 — L'UNIVERS DU SITE : traversée horizontale des rubriques réelles */
export default function Scene05() {
  const ref = useRef<HTMLElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const barRef = useRef<HTMLDivElement>(null)
  const cinematic = useCinematic()
  const [current, setCurrent] = useState(0)

  useGsap(ref, ({ full, lite }) => {
    const root = ref.current
    const track = trackRef.current
    if (!root || !track) return
    if (lite) { revealAll(root, 28); return }
    if (!full) return

    const dist = () => Math.max(0, track.scrollWidth - window.innerWidth)
    // Mis à jour à chaque image de l'animation (et non au défilement brut) pour rester synchrone avec ce qui est affiché
    let tween: gsap.core.Tween | undefined
    const sync = () => {
      if (barRef.current && tween) barRef.current.style.transform = `scaleX(${tween.progress()})`
      // Rubrique la plus proche du centre de l'écran
      const mid = window.innerWidth / 2
      let best = 0, bestD = Infinity
      root.querySelectorAll<HTMLElement>('[data-ph]').forEach((el) => {
        const r = el.getBoundingClientRect()
        const d = Math.abs(r.left + r.width / 2 - mid)
        if (d < bestD) { bestD = d; best = Number(el.dataset.i) }
      })
      setCurrent(best)
    }
    tween = gsap.to(track, {
      x: () => -dist(), ease: 'none', onUpdate: sync,
      scrollTrigger: {
        trigger: root, start: 'top top', end: () => `+=${Math.round(dist() * 0.6)}`, pin: true, scrub: 0.6, anticipatePin: 1, invalidateOnRefresh: true,
      },
    })
    gsap.utils.toArray<HTMLElement>('[data-ph]', root).forEach((el) => {
      const img = el.querySelector('[data-ph-img]')
      if (!img) return
      gsap.fromTo(img, { xPercent: -6 }, { xPercent: 6, ease: 'none', scrollTrigger: { trigger: el, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true } })
    })
  }, [cinematic])

  const intro = (
    <div className={cinematic ? 'flex w-[min(44vw,560px)] shrink-0 flex-col justify-center pr-6' : 'mb-12'}>
      <Eyebrow n="05">L’univers du site</Eyebrow>
      <h2 id="t-univers" className="mt-6 font-display text-[clamp(2.1rem,4.4vw,4rem)] font-bold leading-[1.08]">
        Un établissement.<br />Plusieurs univers.<br /><span className="copper-text">Une seule plateforme.</span>
      </h2>
      <p className="mt-6 max-w-md text-slate-300">Dix rubriques réelles du site : sept ouvertes à tous, trois réservées aux élèves connectés.</p>
      {cinematic && <div className="mt-8 font-num text-xs uppercase tracking-[.3em] text-sky-200/70">Faire défiler → </div>}
    </div>
  )

  const divider = (
    <div
      data-ph-divider
      className={cinematic ? 'flex h-[70vh] w-[min(34vw,420px)] shrink-0 flex-col items-center justify-center rounded-[1.75rem] border border-dashed border-copper/60 bg-copper/5 p-8 text-center' : 'my-12 rounded-3xl border border-dashed border-copper/60 bg-copper/5 p-8 text-center'}
    >
      <div aria-hidden className="mb-4 grid h-14 w-14 place-items-center rounded-full border border-copper text-2xl">🔒</div>
      <h3 className="font-display text-2xl text-sand">Espace réservé aux élèves</h3>
      <p className="mt-2 text-sm text-slate-300">Ces trois rubriques demandent une connexion avec un compte élève actif.</p>
    </div>
  )

  return (
    <section ref={ref} aria-labelledby="t-univers" className="relative overflow-hidden bg-gradient-to-b from-navy-900 via-navy-800 to-navy-900">
      <div aria-hidden className="pointer-events-none absolute left-1/3 top-0 h-[30rem] w-[40rem] rounded-full bg-royal/15 blur-3xl" />

      {cinematic ? (
        <div className="relative h-screen">
          <div ref={trackRef} className="flex h-full items-center gap-[5vw] pl-[8vw] pr-[10vw]">
            {intro}
            {PUBLIC.map((r, i) => <Panel key={r.id} r={r} i={i} cinematic />)}
            {divider}
            {ELEVE.map((r, i) => <Panel key={r.id} r={r} i={PUBLIC.length + i} cinematic />)}
          </div>
          {/* Ruban de progression + compteur */}
          <div className="absolute inset-x-[8vw] bottom-16 flex items-center gap-5">
            <span className="font-num text-sm tracking-[.2em] text-sky-200"><span className="text-copper">{String(current + 1).padStart(2, '0')}</span> / 10</span>
            <div className="h-px flex-1 bg-white/15"><div ref={barRef} className="h-[3px] origin-left -translate-y-px bg-gradient-to-r from-copper to-sand" style={{ transform: 'scaleX(0)' }} /></div>
          </div>
        </div>
      ) : (
        <div className="relative mx-auto max-w-6xl px-6 py-24 sm:px-10">
          {intro}
          <div className="grid gap-14">{PUBLIC.map((r, i) => <div key={r.id} data-reveal><Panel r={r} i={i} cinematic={false} /></div>)}</div>
          {divider}
          <div className="grid gap-14">{ELEVE.map((r, i) => <div key={r.id} data-reveal><Panel r={r} i={PUBLIC.length + i} cinematic={false} /></div>)}</div>
        </div>
      )}
    </section>
  )
}
