import { useRef, useState } from 'react'
import { gsap, useCinematic, useGsap } from '../hooks/gsap'
import { Eyebrow, Medallion } from '../components/ui'
import { POLES } from '../data/content'

const N = POLES.length
// Position finale de chaque pôle sur l'orbite (en % du carré de scène)
const ORBIT = POLES.map((_, i) => {
  const a = (-90 + (360 / N) * i) * (Math.PI / 180)
  return { x: 50 + 40 * Math.cos(a), y: 50 + 40 * Math.sin(a) }
})
// Point de départ éparpillé de chaque pôle (px) : l'école « dispersée » avant la convergence
const SCATTER: [number, number][] = [[-460, -260], [420, -300], [560, 40], [-520, 140], [330, 330], [-330, 360], [60, -420]]

/** SCÈNE 04 — NOTRE RÉPONSE : les pôles convergent vers le portail LYNAQE */
export default function Scene04() {
  const ref = useRef<HTMLElement>(null)
  const cinematic = useCinematic()
  const [auto, setAuto] = useState(-1)
  const [hover, setHover] = useState<number | null>(null)
  const shown = hover ?? (auto >= 0 ? auto : null)

  useGsap(ref, ({ full }) => {
    const root = ref.current
    if (!full || !root) return
    const nodes = gsap.utils.toArray<HTMLElement>('[data-node]', root)
    const lines = gsap.utils.toArray<SVGPathElement>('[data-link]', root)
    nodes.forEach((n, i) => gsap.set(n, { xPercent: -50, yPercent: -50, x: SCATTER[i][0], y: SCATTER[i][1], opacity: 0, scale: 0.5 }))
    gsap.set(lines, { strokeDashoffset: 1 })

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: root, start: 'top top', end: '+=260%', pin: true, scrub: 0.7, anticipatePin: 1,
        onUpdate: (s) => setAuto(s.progress < 0.62 ? -1 : Math.min(N - 1, Math.floor(((s.progress - 0.62) / 0.38) * N))),
      },
    })
    tl.from('[data-title]', { opacity: 0, y: 30, duration: 0.4 }, 0)
      .to(nodes, { opacity: 1, scale: 1, duration: 0.25, stagger: 0.03 }, 0.05)
      .to(nodes, { x: 0, y: 0, duration: 0.5, ease: 'power3.inOut', stagger: 0.02 }, 0.2)
      .to(lines, { strokeDashoffset: 0, duration: 0.25, stagger: 0.02 }, 0.55)
      .fromTo('[data-medal]', { scale: 0.85 }, { scale: 1.08, duration: 0.12, yoyo: true, repeat: 1, ease: 'sine.inOut' }, 0.6)
      .from('[data-detail]', { opacity: 0, x: -30, duration: 0.2 }, 0.7)
  }, [cinematic])

  return (
    <section ref={ref} aria-labelledby="t-reponse" className="relative overflow-hidden bg-gradient-to-b from-navy-800 to-navy-900">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_70%_50%,rgba(26,86,219,.28),transparent_55%)]" />

      <div className="relative mx-auto grid min-h-screen max-w-7xl items-center gap-10 px-6 py-20 sm:px-10 lg:grid-cols-12 lg:py-0">
        {/* Colonne texte */}
        <div className="lg:col-span-5">
          <div data-title>
            <Eyebrow n="04">Notre réponse</Eyebrow>
            <h2 id="t-reponse" className="mt-6 font-display text-[clamp(2rem,4.4vw,3.8rem)] font-bold leading-[1.08] text-paper">
              Et si toute la vie scolaire avait un <span className="copper-text">espace numérique commun</span> ?
            </h2>
          </div>

          {cinematic && <div data-detail aria-live="polite" className="mt-8 min-h-[11.5rem] rounded-2xl border border-line bg-navy-950/60 p-6 backdrop-blur">
            {shown === null ? (
              <p className="text-slate-300">Le portail <strong className="text-sand">LYNAQE</strong> réunit sept pôles autour d’un même point d’entrée. Survolez un pôle pour découvrir les rubriques réelles qui s’y rattachent.</p>
            ) : (
              <div key={shown} className="step-in">
                <h3 className="font-display text-2xl text-sand">{POLES[shown].label}</h3>
                <p className="mt-2 text-sm text-slate-300">{POLES[shown].desc}</p>
                <ul className="mt-4 flex flex-wrap gap-2">
                  {POLES[shown].items.map((it) => (
                    <li key={it} className="rounded-full border border-sky/40 bg-royal/15 px-3 py-1 text-xs text-sky-200">{it}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>}
        </div>

        {/* Mode cinématique : scène orbitale interactive */}
        {cinematic ? (
          <div className="relative lg:col-span-7">
            <div className="relative mx-auto aspect-square w-[min(80vh,46vw)]">
              <svg viewBox="0 0 100 100" aria-hidden className="absolute inset-0 h-full w-full overflow-visible">
                <circle cx="50" cy="50" r="40" fill="none" stroke="rgba(147,197,253,.12)" strokeDasharray="0.6 1.4" strokeWidth=".25" />
                {ORBIT.map((p, i) => (
                  <path
                    key={i} data-link d={`M50 50 L${p.x.toFixed(2)} ${p.y.toFixed(2)}`} pathLength={1}
                    strokeDasharray="1" fill="none" strokeWidth={shown === i ? 0.7 : 0.3}
                    stroke={shown === i ? '#f0c96a' : 'rgba(96,165,250,.55)'}
                    style={{ transition: 'stroke .3s, stroke-width .3s' }}
                  />
                ))}
              </svg>

              <div data-medal className="absolute left-1/2 top-1/2 w-[27%] -translate-x-1/2 -translate-y-1/2">
                <span aria-hidden className="pulse-ring absolute inset-0 rounded-full border border-copper" />
                <Medallion size="100%" />
                <div className="absolute -bottom-9 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-navy-900/90 px-3 py-1 font-num text-[11px] font-semibold uppercase tracking-[.3em] text-sand">Portail LYNAQE</div>
              </div>

              {POLES.map((p, i) => (
                <button
                  key={p.id} data-node
                  onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                  aria-label={`${p.label} : ${p.items.join(', ')}`}
                  style={{ left: `${ORBIT[i].x}%`, top: `${ORBIT[i].y}%` }}
                  className={`absolute whitespace-nowrap rounded-full border px-4 py-2.5 font-num text-[13px] font-medium backdrop-blur transition-colors ${shown === i ? 'border-gold bg-copper text-white shadow-[0_0_30px_rgba(201,132,26,.5)]' : 'border-sky/40 bg-navy-900/80 text-sky-200 hover:border-gold'}`}
                >
                  {p.short}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Mobile / tablette / mouvement réduit : liste lisible, sans animation d'épinglage */
          <div className="lg:col-span-7">
            <div className="mx-auto mb-8 flex w-fit flex-col items-center gap-3">
              <Medallion size={120} />
              <span className="font-num text-[11px] font-semibold uppercase tracking-[.3em] text-copper">Portail LYNAQE</span>
            </div>
            <ul className="grid gap-3 sm:grid-cols-2">
              {POLES.map((p) => (
                <li key={p.id} className="rounded-2xl border border-line bg-navy-900/85 p-5">
                  <h3 className="font-display text-xl text-sand">{p.label}</h3>
                  <p className="mt-1 text-sm text-slate-300">{p.desc}</p>
                  <ul className="mt-3 flex flex-wrap gap-1.5">
                    {p.items.map((it) => <li key={it} className="rounded-full border border-sky/40 px-2.5 py-0.5 text-xs text-sky-200">{it}</li>)}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  )
}
