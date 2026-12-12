import { useRef } from 'react'
import { gsap, revealAll, useGsap } from '../hooks/gsap'
import { Eyebrow } from '../components/ui'
import { DEFIS } from '../data/content'

// Positions éparpillées (desktop) : fragments d'une école « dispersée »
const POS = [
  { l: '3%', t: '2%', r: -3, d: -90 },
  { l: '38%', t: '-2%', r: 2, d: 60 },
  { l: '72%', t: '6%', r: -2, d: -50 },
  { l: '9%', t: '38%', r: 2, d: 100 },
  { l: '46%', t: '33%', r: -4, d: -70 },
  { l: '73%', t: '48%', r: 3, d: 80 },
  { l: '27%', t: '70%', r: -2, d: -110 },
]

/** SCÈNE 03 — LE CONSTAT (transition : le fond s'éclaircit en cercle) */
export default function Scene03() {
  const ref = useRef<HTMLElement>(null)

  useGsap(ref, ({ full, reduced }) => {
    const root = ref.current
    if (reduced || !root) return

    gsap.fromTo('[data-paper]', { clipPath: 'circle(0% at 50% 0%)' }, {
      clipPath: 'circle(150% at 50% 0%)', ease: 'none',
      scrollTrigger: { trigger: root, start: 'top 85%', end: 'top 10%', scrub: true },
    })
    revealAll(root)

    if (full) {
      gsap.utils.toArray<HTMLElement>('[data-frag]').forEach((el, i) => {
        gsap.to(el, {
          y: POS[i].d, rotate: POS[i].r * 2.2, ease: 'none',
          scrollTrigger: { trigger: '[data-field]', start: 'top bottom', end: 'bottom top', scrub: 0.8 },
        })
      })
    }
  })

  return (
    <section ref={ref} aria-labelledby="t-constat" className="relative overflow-hidden bg-navy-900">
      <div data-paper aria-hidden className="absolute inset-0 bg-paper" />
      <div className="relative mx-auto max-w-7xl px-6 py-24 text-navy-900 sm:px-10 lg:py-32">
        <Eyebrow n="03" dark>Le constat</Eyebrow>
        <h2 id="t-constat" data-reveal className="mt-6 max-w-5xl font-display text-[clamp(2.2rem,5.6vw,4.8rem)] font-bold leading-[1.05]">
          Une école ne vit pas uniquement dans ses <span className="text-royal">salles de classe</span>.
        </h2>
        <p data-reveal className="mt-6 max-w-2xl text-base leading-relaxed text-navy-700">
          Sept défis auxquels un établissement moderne doit répondre — et auxquels ce site entend apporter une réponse.
        </p>
        <p data-reveal className="mt-2 text-sm italic text-slate-500">
          Ce sont des problématiques visées, pas des constats mesurés dans l’établissement.
        </p>

        <ol data-field className="mt-14 grid gap-3 lg:relative lg:mt-20 lg:block lg:h-[680px]">
          {DEFIS.map((d, i) => (
            <li
              key={i}
              data-frag
              style={{ ['--l' as string]: POS[i].l, ['--t' as string]: POS[i].t, ['--r' as string]: `${POS[i].r}deg` }}
              className="flex gap-4 rounded-2xl border border-navy-900/10 bg-white p-5 shadow-[0_12px_40px_-18px_rgba(10,22,40,.35)] lg:absolute lg:left-[var(--l)] lg:top-[var(--t)] lg:w-[25%] lg:[rotate:var(--r)]"
            >
              <span className="font-num text-3xl font-semibold leading-none text-copper">{String(i + 1).padStart(2, '0')}</span>
              <span className="text-[15px] font-medium leading-snug">{d}</span>
            </li>
          ))}
        </ol>
      </div>
      {/* Fondu de sortie vers le bleu nuit de la scène suivante */}
      <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-48 bg-gradient-to-b from-transparent to-navy-800" />
    </section>
  )
}
