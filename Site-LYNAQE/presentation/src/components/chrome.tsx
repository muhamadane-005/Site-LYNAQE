import { Component, useEffect, useState, type ReactNode } from 'react'
import { SCENES } from '../data/content'

/* ───────── Navigation entre scènes ───────── */
export function sceneTop(i: number) {
  const el = document.getElementById(SCENES[i].id)
  return el ? el.getBoundingClientRect().top + window.scrollY : 0
}
export function currentScene() {
  const y = window.scrollY + window.innerHeight * 0.35
  let idx = 0
  SCENES.forEach((s, i) => {
    const el = document.getElementById(s.id)
    if (el && el.getBoundingClientRect().top + window.scrollY <= y) idx = i
  })
  return idx
}
export function goToScene(i: number) {
  const k = Math.max(0, Math.min(SCENES.length - 1, i))
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  window.scrollTo({ top: sceneTop(k), behavior: reduced ? 'auto' : 'smooth' })
}

/** Index de la scène courante, mis à jour au défilement (rAF). */
export function useCurrentScene() {
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    let raf = 0
    const on = () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => setIdx(currentScene())) }
    on()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return idx
}

/* ───────── Barre de progression globale ───────── */
export function ProgressBar() {
  const [p, setP] = useState(0)
  useEffect(() => {
    let raf = 0
    const on = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const max = document.documentElement.scrollHeight - window.innerHeight
        setP(max > 0 ? Math.min(1, window.scrollY / max) : 0)
      })
    }
    on()
    window.addEventListener('scroll', on, { passive: true })
    window.addEventListener('resize', on)
    return () => { cancelAnimationFrame(raf); window.removeEventListener('scroll', on); window.removeEventListener('resize', on) }
  }, [])
  return (
    <div className="fixed inset-x-0 top-0 z-[100] h-[3px] bg-white/5" role="progressbar" aria-label="Progression de la présentation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(p * 100)}>
      <div className="h-full origin-left bg-gradient-to-r from-copper via-sand to-copper" style={{ transform: `scaleX(${p})` }} />
    </div>
  )
}

/* ───────── Points de navigation (desktop) + indicateur (mobile) ───────── */
export function SceneNav({ current }: { current: number }) {
  return (
    <>
      <nav aria-label="Scènes de la présentation" className="fixed right-5 top-1/2 z-[95] hidden -translate-y-1/2 lg:block">
        <ul className="flex flex-col items-end gap-3">
          {SCENES.map((s, i) => (
            <li key={s.id}>
              <button
                onClick={() => goToScene(i)}
                aria-label={`Scène ${s.n} : ${s.label}`}
                aria-current={i === current ? 'step' : undefined}
                className="group flex items-center gap-3"
              >
                <span className={`rounded-full bg-navy-950/80 px-3 py-1 font-num text-[11px] tracking-[.18em] text-sky-200 uppercase opacity-0 backdrop-blur transition group-hover:opacity-100 group-focus-visible:opacity-100`}>
                  {s.label}
                </span>
                <span className={`block rounded-full transition-all ${i === current ? 'h-3 w-3 bg-copper shadow-[0_0_0_4px_rgba(201,132,26,.25)]' : 'h-2 w-2 bg-sky-200/40 group-hover:bg-sky-200'}`} />
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <div className="fixed bottom-4 right-4 z-[95] rounded-full border border-line bg-navy-950/85 px-3 py-1.5 font-num text-xs tracking-[.2em] text-sky-200 backdrop-blur lg:hidden" aria-hidden>
        <span className="text-copper">{SCENES[current].n}</span> / 10
      </div>
    </>
  )
}

/* ───────── Mode présentateur : notes (N), aide (?), plein écran (F) ───────── */
export function Presenter({ current }: { current: number }) {
  const [notes, setNotes] = useState(false)
  const [help, setHelp] = useState(false)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
      if (e.metaKey || e.ctrlKey || e.altKey) return
      switch (e.key) {
        case 'ArrowRight': case 'PageDown': e.preventDefault(); goToScene(currentScene() + 1); break
        case 'ArrowLeft': case 'PageUp': e.preventDefault(); goToScene(currentScene() - 1); break
        case 'Home': e.preventDefault(); goToScene(0); break
        case 'End': e.preventDefault(); goToScene(SCENES.length - 1); break
        case 'n': case 'N': setNotes((v) => !v); break
        case 'f': case 'F':
          if (document.fullscreenElement) void document.exitFullscreen()
          else void document.documentElement.requestFullscreen?.()
          break
        case '?': case 'h': case 'H': setHelp((v) => !v); break
        case 'Escape': setHelp(false); setNotes(false); break
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <>
      <div className="fixed bottom-4 left-4 z-[95] hidden items-center gap-2 opacity-40 transition-opacity focus-within:opacity-100 hover:opacity-100 lg:flex">
        <button onClick={() => setHelp(true)} className="rounded-full border border-line bg-navy-950/85 px-3 py-1.5 font-num text-[11px] tracking-[.18em] text-sky-200 uppercase backdrop-blur transition hover:border-copper hover:text-sand">
          ? Raccourcis
        </button>
        <button onClick={() => setNotes((v) => !v)} aria-pressed={notes} className="rounded-full border border-line bg-navy-950/85 px-3 py-1.5 font-num text-[11px] tracking-[.18em] text-sky-200 uppercase backdrop-blur transition hover:border-copper hover:text-sand">
          N Notes
        </button>
      </div>

      {notes && (
        <aside role="note" aria-label="Notes du présentateur" className="fixed inset-x-4 bottom-16 z-[96] mx-auto max-w-3xl rounded-2xl border border-copper/50 bg-navy-950/95 p-5 shadow-2xl backdrop-blur fade-in">
          <div className="mb-1 font-num text-[11px] font-semibold uppercase tracking-[.25em] text-copper">Notes · scène {SCENES[current].n} — {SCENES[current].label}</div>
          <p className="text-sm leading-relaxed text-slate-200">{SCENES[current].notes}</p>
        </aside>
      )}

      {help && (
        <div className="fixed inset-0 z-[120] grid place-items-center bg-navy-950/80 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="Raccourcis clavier" onClick={() => setHelp(false)}>
          <div className="w-full max-w-md rounded-2xl border border-line bg-navy-900 p-6 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <h2 className="font-display text-2xl">Raccourcis clavier</h2>
            <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-5 gap-y-2 text-sm">
              {[
                ['← →  /  PgUp PgDn', 'Scène précédente / suivante'],
                ['↑ ↓  /  Espace', 'Défiler'],
                ['Début / Fin', 'Première / dernière scène'],
                ['N', 'Notes du présentateur'],
                ['F', 'Plein écran'],
                ['?', 'Cette aide'],
                ['Échap', 'Fermer'],
              ].map(([k, v]) => (
                <div key={k} className="contents"><dt className="font-num text-sand">{k}</dt><dd className="text-slate-300">{v}</dd></div>
              ))}
            </dl>
            <button onClick={() => setHelp(false)} className="mt-6 w-full rounded-xl bg-copper px-4 py-2.5 text-sm font-medium text-white transition hover:bg-gold">Fermer</button>
          </div>
        </div>
      )}
    </>
  )
}

/* ───────── Gestion d'erreur ───────── */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="grid min-h-screen place-items-center bg-navy-950 p-8 text-center">
        <div>
          <h1 className="font-display text-3xl">Une erreur est survenue</h1>
          <p className="mt-3 text-slate-300">La présentation n’a pas pu s’afficher correctement.</p>
          <button onClick={() => location.reload()} className="mt-6 rounded-xl bg-copper px-5 py-2.5 text-white">Recharger</button>
        </div>
      </div>
    )
  }
}
