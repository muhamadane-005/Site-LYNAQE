import { useRef, type ReactNode } from 'react'
import { revealAll, useCinematic, useGsap, usePinnedSteps } from '../hooks/gsap'
import { DeviceFrame, Eyebrow, SimBadge } from './ui'

type Step = { title: string; text: string; group?: string }
const pad = (n: number) => String(n).padStart(2, '0')

/**
 * Scène « simulation pas à pas » (espace élève, administration) :
 * ordinateur → scène épinglée, l'étape change avec le défilement ;
 * mobile / mouvement réduit → toutes les étapes empilées, lisibles.
 *
 * compact     : liste de nombreuses étapes → compteur + barre de progression au lieu de la liste complète.
 * collapsible : (mobile) l'aperçu simulé de chaque étape est repliable pour garder une page courte.
 */
export function StepsScene({ id, n, label, title, intro, steps, frameTitle, render, tint = 'from-navy-900 to-navy-800', vhPerStep = 58, compact = false, collapsible = false }: {
  id: string; n: string; label: string; title: ReactNode; intro: string; steps: Step[]; frameTitle: string
  render: (step: number) => ReactNode; tint?: string; vhPerStep?: number; compact?: boolean; collapsible?: boolean
}) {
  const ref = useRef<HTMLElement>(null)
  const cinematic = useCinematic()
  const active = usePinnedSteps(ref, steps.length, vhPerStep)

  useGsap(ref, ({ lite }) => { if (lite && ref.current) revealAll(ref.current, 28) })

  return (
    <section ref={ref} aria-labelledby={`t-${id}`} className={`relative overflow-hidden bg-gradient-to-b ${tint}`}>
      <div aria-hidden className="pointer-events-none absolute -left-24 top-1/3 h-[28rem] w-[28rem] rounded-full bg-royal/15 blur-3xl" />

      {cinematic ? (
        <div className="relative mx-auto grid h-screen max-w-7xl items-center gap-10 px-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <Eyebrow n={n}>{label}</Eyebrow>
            <h2 id={`t-${id}`} className="mt-5 font-display text-[clamp(1.9rem,3.4vw,3.1rem)] font-bold leading-[1.1]">{title}</h2>
            <p className="mt-3 text-sm text-slate-300">{intro}</p>

            {compact ? (
              <div className="mt-6" aria-label="Progression">
                <div className="font-num text-xs font-semibold uppercase tracking-[.25em] text-copper">{steps[active].group}</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="font-num text-4xl font-semibold text-sand">{pad(active + 1)}</span>
                  <span className="font-num text-sm text-slate-500">/ {pad(steps.length)}</span>
                </div>
                <div className="mt-2 flex gap-[3px]" aria-hidden>
                  {steps.map((s, i) => (
                    <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i === active ? 'bg-sand' : i < active ? 'bg-copper' : 'bg-white/10'} ${i > 0 && steps[i - 1].group !== s.group ? 'ml-1.5' : ''}`} />
                  ))}
                </div>
                <h3 key={active} aria-current="step" className="fade-in mt-4 font-display text-2xl font-bold">{steps[active].title}</h3>
              </div>
            ) : (
              <ol className="mt-6 grid gap-1" aria-label="Étapes">
                {steps.map((s, i) => (
                  <li key={s.title} aria-current={i === active ? 'step' : undefined} className={`flex items-center gap-3 rounded-lg px-3 py-1.5 text-sm transition-all duration-300 ${i === active ? 'bg-copper/15 font-medium text-sand' : 'text-slate-500'}`}>
                    <span className={`font-num text-xs ${i === active ? 'text-copper' : ''}`}>{pad(i + 1)}</span>{s.title}
                  </li>
                ))}
              </ol>
            )}
            <p key={active} aria-live="polite" className={`step-in min-h-[5.5rem] border-l-2 border-copper pl-4 text-[15px] leading-relaxed text-paper/95 ${compact ? 'mt-3' : 'mt-5'}`}><span>{steps[active].text}</span></p>
          </div>
          <div className="lg:col-span-7">
            <DeviceFrame title={frameTitle}>{render(active)}</DeviceFrame>
          </div>
        </div>
      ) : (
        <div className="relative mx-auto max-w-3xl px-6 py-24 sm:px-10">
          <Eyebrow n={n}>{label}</Eyebrow>
          <h2 id={`t-${id}`} className="mt-5 font-display text-[clamp(1.9rem,6vw,2.8rem)] font-bold leading-[1.1]">{title}</h2>
          <p className="mt-3 text-sm text-slate-300">{intro}</p>
          <div className="mt-4"><SimBadge /></div>
          <div className="mt-10 grid grid-cols-[minmax(0,1fr)] gap-12">
            {steps.map((s, i) => (
              <div key={`${s.group}-${s.title}`} data-reveal className="min-w-0">
                <div className="mb-1 font-num text-xs uppercase tracking-[.25em] text-copper">{s.group ? `${s.group} · ` : ''}Étape {i + 1} · {s.title}</div>
                <p className="mb-4 text-[15px] leading-relaxed text-paper/95">{s.text}</p>
                {collapsible ? (
                  <details open={i === 0} className="group">
                    <summary className="cursor-pointer rounded-lg border border-line bg-surface/60 px-4 py-2.5 font-num text-xs uppercase tracking-[.2em] text-sky-200 marker:content-none">
                      <span className="group-open:hidden">Voir l’aperçu simulé ▾</span><span className="hidden group-open:inline">Masquer l’aperçu ▴</span>
                    </summary>
                    <div className="mt-3"><DeviceFrame title={frameTitle}>{render(i)}</DeviceFrame></div>
                  </details>
                ) : (
                  <DeviceFrame title={frameTitle}>{render(i)}</DeviceFrame>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
