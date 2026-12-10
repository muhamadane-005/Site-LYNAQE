import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ScrollTrigger, gsap } from '../hooks/gsap'

/** Image WebP responsive (petit 800px / grand 1800px), chargement différé, échec silencieux. */
export function Img({
  name, alt, className = '', style, eager = false, sizes = '(min-width: 1024px) 60vw, 100vw', ratio,
}: {
  name: string; alt: string; className?: string; style?: CSSProperties; eager?: boolean; sizes?: string; ratio?: string
}) {
  const [failed, setFailed] = useState(false)
  if (failed) return <div className={`bg-navy-700 ${className}`} style={{ ...style, aspectRatio: ratio }} role="img" aria-label={alt} />
  return (
    <img
      src={`/img/${name}-lg.webp`}
      srcSet={`/img/${name}-sm.webp 800w, /img/${name}-lg.webp 1800w`}
      sizes={sizes}
      alt={alt}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={eager ? 'high' : 'auto'}
      onError={() => setFailed(true)}
      className={className}
      style={{ ...style, aspectRatio: ratio }}
    />
  )
}

/** Logo officiel (version recadrée en cercle) dans un médaillon cuivré. */
export function Medallion({ size = 180, glow = true, className = '' }: { size?: number | string; glow?: boolean; className?: string }) {
  return (
    <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
      {glow && <div aria-hidden className="absolute -inset-[18%] rounded-full bg-copper/25 blur-2xl" />}
      <div aria-hidden className="absolute -inset-[3px] rounded-full" style={{ background: 'conic-gradient(from 20deg,#c9841a,#f0c96a,#c9841a,#7a4d0d,#c9841a)' }} />
      <img
        src="/img/logo-lynaqe.webp" width={640} height={640} decoding="async"
        alt="Logo officiel du LYNAQE de Kaffrine"
        className="relative h-full w-full rounded-full bg-white object-cover"
      />
    </div>
  )
}

export function Eyebrow({ n, children, dark = false }: { n: string; children: ReactNode; dark?: boolean }) {
  return (
    <div data-reveal className={`flex items-center gap-3 font-num text-xs font-medium uppercase tracking-[.32em] ${dark ? 'text-navy-700' : 'text-sky-200'}`}>
      <span className="text-copper">{n}</span>
      <span aria-hidden className={`h-px w-10 ${dark ? 'bg-navy-700/40' : 'bg-sky-200/40'}`} />
      <span>{children}</span>
    </div>
  )
}

/** Étiquette obligatoire sur toute reconstitution d'interface. */
export function SimBadge({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-dashed border-copper/70 bg-copper/10 px-3 py-1 font-num text-[11px] font-semibold uppercase tracking-[.2em] text-sand ${className}`}>
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-copper" /> Simulation · données fictives
    </span>
  )
}

/** Fenêtre de navigateur stylisée pour les reconstitutions. */
export function DeviceFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <figure className="m-0 min-w-0 overflow-hidden rounded-2xl border border-line bg-navy-900 shadow-[0_30px_90px_-20px_rgba(0,0,0,.8)]" aria-label={`Reconstitution : ${title}`}>
      <div className="flex min-w-0 items-center gap-2 border-b border-line bg-navy-800 px-4 py-2.5">
        <span aria-hidden className="flex gap-1.5">
          <i className="h-2.5 w-2.5 rounded-full bg-[#ef4444]/70" /><i className="h-2.5 w-2.5 rounded-full bg-[#d4a017]/80" /><i className="h-2.5 w-2.5 rounded-full bg-[#22c55e]/70" />
        </span>
        <span className="ml-2 min-w-0 truncate rounded-md bg-navy-950/70 px-3 py-1 font-num text-[11px] tracking-wide text-slate-400">Aperçu simulé — {title}</span>
        <span className="ml-auto hidden shrink-0 sm:block"><SimBadge /></span>
      </div>
      <div className="relative">{children}</div>
      <figcaption className="border-t border-line bg-navy-800 px-4 py-2 sm:hidden"><SimBadge /></figcaption>
    </figure>
  )
}

/** Nombre qui s'anime à l'entrée dans l'écran (valeur finale affichée si mouvement réduit). */
export function Counter({ to, from = 0, duration = 1.8, format = (n: number) => String(Math.round(n)), className = '' }: {
  to: number; from?: number; duration?: number; format?: (n: number) => string; className?: string
}) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    el.textContent = format(from)
    const o = { v: from }
    const st = ScrollTrigger.create({
      trigger: el, start: 'top 88%', once: true,
      onEnter: () => gsap.to(o, { v: to, duration, ease: 'power2.out', onUpdate: () => { el.textContent = format(o.v) } }),
    })
    return () => st.kill()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [to, from])
  return <span ref={ref} className={className}>{format(to)}</span>
}

/** Poussière lumineuse (canvas) — suspendue hors écran, désactivée en mouvement réduit. */
export function Dust({ count = 70 }: { count?: number }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current
    if (!c || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const ctx = c.getContext('2d')
    if (!ctx) return
    let w = 0, h = 0, raf = 0, visible = true
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const resize = () => { w = c.clientWidth; h = c.clientHeight; c.width = w * dpr; c.height = h * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0) }
    resize()
    window.addEventListener('resize', resize)
    const n = window.innerWidth < 768 ? Math.round(count / 2) : count
    const ps = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: Math.random() * 1.6 + 0.4,
      vy: -(Math.random() * 0.25 + 0.05), vx: (Math.random() - 0.5) * 0.12, a: Math.random() * 0.5 + 0.15, tw: Math.random() * 6,
    }))
    const loop = () => {
      if (!visible) { raf = 0; return }
      ctx.clearRect(0, 0, w, h)
      for (const p of ps) {
        p.x += p.vx; p.y += p.vy; p.tw += 0.02
        if (p.y < -5) { p.y = h + 5; p.x = Math.random() * w }
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.283)
        ctx.fillStyle = `rgba(147,197,253,${p.a * (0.6 + 0.4 * Math.sin(p.tw))})`; ctx.fill()
      }
      raf = requestAnimationFrame(loop)
    }
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) loop() })
    io.observe(c)
    loop()
    return () => { cancelAnimationFrame(raf); io.disconnect(); window.removeEventListener('resize', resize) }
  }, [count])
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 h-full w-full" />
}
