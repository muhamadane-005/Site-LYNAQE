import { useRef } from 'react'
import { gsap, useGsap } from '../hooks/gsap'
import { Dust, Img, Medallion } from '../components/ui'
import { CONTACT, SITE_URL } from '../data/content'

/** SCÈNE 10 — THE FINAL VISION */
export default function Scene10() {
  const ref = useRef<HTMLElement>(null)

  useGsap(ref, ({ reduced }) => {
    const root = ref.current
    if (reduced || !root) return
    gsap.fromTo('[data-bg]', { scale: 1.25, yPercent: -8 }, {
      scale: 1, yPercent: 8, ease: 'none',
      scrollTrigger: { trigger: root, start: 'top bottom', end: 'bottom bottom', scrub: true },
    })
    const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, scrollTrigger: { trigger: root, start: 'top 55%', toggleActions: 'play none none none' } })
    tl.from('[data-quote]', { opacity: 0, y: 24, duration: 1 })
      .from('[data-medal]', { scale: 0.6, opacity: 0, filter: 'blur(14px)', duration: 1.3 }, '-=0.4')
      .from('[data-char]', { yPercent: 115, duration: 1, stagger: 0.04 }, '-=0.8')
      .from('[data-vow]', { opacity: 0, y: 18, duration: 0.9 }, '-=0.5')
      .from('[data-tri]', { opacity: 0, y: 18, duration: 0.8, stagger: 0.25 }, '-=0.3')
      .from('[data-cta]', { opacity: 0, y: 18, duration: 0.8 }, '-=0.2')
  })

  const words = ['LYNAQE', 'DE KAFFRINE']

  return (
    <section ref={ref} aria-labelledby="t-vision" className="relative flex min-h-screen items-center justify-center overflow-hidden bg-navy-950">
      <div data-bg className="absolute -inset-[6%]">
        <Img name="levee-couleurs" alt="" sizes="100vw" className="h-full w-full object-cover opacity-35" />
      </div>
      <div aria-hidden className="absolute inset-0 bg-[radial-gradient(ellipse_at_50%_40%,rgba(26,86,219,.3),transparent_62%),linear-gradient(to_bottom,#0a1628,rgba(3,11,24,.55)_35%,#030b18)]" />
      <Dust count={55} />

      <div className="relative z-10 flex w-full flex-col items-center px-6 py-24 text-center">
        <p data-quote className="mb-8 max-w-2xl font-display text-lg italic text-sky-200 sm:text-2xl">
          « Former l’élite de demain, c’est aussi préparer son environnement d’aujourd’hui. »
        </p>
        <div data-medal><Medallion size="clamp(110px, 16vh, 150px)" /></div>

        <h2 id="t-vision" aria-label="LYNAQE de Kaffrine" className="mt-8 font-display font-extrabold leading-[.95]">
          {words.map((w, wi) => (
            <span key={w} aria-hidden className={`flex justify-center ${wi === 0 ? 'text-[min(15vw,17vh)] text-paper' : 'mt-1 text-[min(7.2vw,8vh)] tracking-[.18em] text-sand'}`}>
              {w.split('').map((c, i) => <span key={i} className="mask-line"><span data-char>{c === ' ' ? ' ' : c}</span></span>)}
            </span>
          ))}
        </h2>

        <p data-vow className="mt-8 font-num text-lg font-light tracking-wide text-paper sm:text-2xl">L’excellence au service de la nation.</p>
        <p className="mt-4 flex flex-wrap justify-center gap-x-4 font-display text-xl italic text-sand sm:text-2xl">
          <span data-tri>Une école.</span><span data-tri>Une ambition.</span><span data-tri>Un avenir.</span>
        </p>

        <div data-cta className="mt-12 flex flex-col items-center gap-4">
          <a
            href={SITE_URL} target="_blank" rel="noopener noreferrer"
            className="group inline-flex items-center gap-3 rounded-full bg-copper px-8 py-4 font-num text-sm font-semibold uppercase tracking-[.2em] text-white shadow-[0_18px_50px_-12px_rgba(201,132,26,.7)] transition hover:bg-gold hover:shadow-[0_18px_60px_-8px_rgba(212,160,23,.8)]"
          >
            Découvrir le site officiel
            <span aria-hidden className="transition-transform group-hover:translate-x-1">→</span>
          </a>
          <div className="text-xs text-slate-400">{CONTACT.adresse} · {CONTACT.tel} · {CONTACT.email}</div>
        </div>
      </div>
    </section>
  )
}
