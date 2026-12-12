import { useRef } from 'react'
import { revealAll, useCinematic, useGsap, usePinnedSteps } from '../hooks/gsap'
import { Eyebrow } from '../components/ui'
import { SOLUTIONS, type Solution } from '../data/content'

const ROWS: { key: keyof Pick<Solution, 'probleme' | 'solution' | 'fonction' | 'benefice'>; label: string; tone: string }[] = [
  { key: 'probleme', label: 'Problématique', tone: 'border-slate-500 text-slate-400' },
  { key: 'solution', label: 'Solution', tone: 'border-sky text-sky-300' },
  { key: 'fonction', label: 'Fonctionnalité', tone: 'border-gold text-sand' },
  { key: 'benefice', label: 'Bénéfice', tone: 'border-emerald-400 text-emerald-300' },
]

function SolutionCard({ s }: { s: Solution }) {
  return (
    <article aria-label={`${s.letter}. ${s.title}`} className="rounded-3xl border border-line bg-surface/80 p-6 shadow-2xl backdrop-blur sm:p-8">
      <div className="step-in">
        <header className="flex flex-wrap items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-full bg-copper font-num text-lg font-semibold text-white">{s.letter}</span>
          <h3 className="font-display text-[clamp(1.6rem,2.8vw,2.4rem)] font-bold leading-tight">{s.title}</h3>
          <span className={`ml-auto rounded-full border px-3 py-1 font-num text-[11px] uppercase tracking-[.18em] ${s.where === 'Public' ? 'border-sky/50 text-sky-200' : 'border-copper text-sand'}`}>{s.where}</span>
        </header>
        <div className="mt-6 grid gap-4">
          {ROWS.map((r, i) => (
            <div key={r.key} className="grid gap-x-5 gap-y-1 sm:grid-cols-[11.5rem_1fr]">
              <div className={`border-l-2 pl-3 font-num text-xs font-semibold uppercase tracking-[.2em] ${r.tone}`}>
                <span aria-hidden className="mr-2 opacity-60">{i + 1}</span>{r.label}
              </div>
              <p className={`text-[15px] leading-relaxed ${r.key === 'probleme' ? 'text-slate-400' : 'text-paper/95'}`}>{s[r.key]}</p>
            </div>
          ))}
        </div>
      </div>
    </article>
  )
}

/** SCÈNE 06 — LES SOLUTIONS EN ACTION : Problématique → Solution → Fonctionnalité → Bénéfice */
export default function Scene06() {
  const ref = useRef<HTMLElement>(null)
  const cinematic = useCinematic()
  const active = usePinnedSteps(ref, SOLUTIONS.length, 58)

  useGsap(ref, ({ lite }) => { if (lite && ref.current) revealAll(ref.current, 28) })

  const title = (
    <>
      <Eyebrow n="06">Les solutions en action</Eyebrow>
      <h2 id="t-solutions" className="mt-6 font-display text-[clamp(2rem,3.8vw,3.4rem)] font-bold leading-[1.1]">
        Du simple accès à l’information à une véritable <span className="copper-text">expérience scolaire</span>.
      </h2>
    </>
  )

  return (
    <section ref={ref} aria-labelledby="t-solutions" className="relative overflow-hidden bg-gradient-to-b from-navy-900 to-navy-800">
      <div aria-hidden className="pointer-events-none absolute -right-32 top-1/4 h-[30rem] w-[30rem] rounded-full bg-royal/15 blur-3xl" />

      {cinematic ? (
        <div className="relative mx-auto grid h-screen max-w-7xl items-center gap-12 px-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            {title}
            <ol className="mt-8 grid grid-cols-1 gap-1.5" aria-label="Fonctionnalités">
              {SOLUTIONS.map((s, i) => (
                <li key={s.id} aria-current={i === active ? 'step' : undefined}
                  className={`flex items-center gap-3 rounded-xl px-3 py-1.5 transition-all duration-300 ${i === active ? 'bg-copper/15 text-sand' : 'text-slate-500'}`}>
                  <span className={`font-num text-sm font-semibold ${i === active ? 'text-copper' : ''}`}>{s.letter}</span>
                  <span className={`text-sm ${i === active ? 'font-medium' : ''}`}>{s.title}</span>
                  <span aria-hidden className={`ml-auto h-px transition-all duration-500 ${i === active ? 'w-12 bg-copper' : 'w-0'}`} />
                </li>
              ))}
            </ol>
          </div>
          <div className="lg:col-span-7"><SolutionCard key={active} s={SOLUTIONS[active]} /></div>
        </div>
      ) : (
        <div className="relative mx-auto max-w-4xl px-6 py-24 sm:px-10">
          {title}
          <div className="mt-12 grid gap-8">
            {SOLUTIONS.map((s) => <div key={s.id} data-reveal><SolutionCard s={s} /></div>)}
          </div>
        </div>
      )}
    </section>
  )
}
