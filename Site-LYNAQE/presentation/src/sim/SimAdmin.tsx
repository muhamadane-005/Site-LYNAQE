import { useEffect, useRef, type ReactNode } from 'react'
import { Medallion } from '../components/ui'
import { ADMIN_ROLES, type AdminRole, type RoleId } from '../data/content'
import { PANELS, type Block, type Cell } from './adminPanels'

/**
 * Reconstitution de l'espace d'administration : menus et panneaux repris de assets/js/admin/*.
 * Toutes les valeurs sont FICTIVES ; identifiants et noms réels volontairement absents.
 * Rendu décoratif (aria-hidden) : le sens est porté par les légendes de la scène.
 */

const BODY_H = 'h-[min(56vh,470px)]'

/* ───────── Briques d'interface ───────── */
const parseField = (s: string) => {
  const [label, value = ''] = s.split('|')
  return { label, value, select: value.endsWith('▾') }
}

function Field({ spec }: { spec: string }) {
  const { label, value, select } = parseField(spec)
  return (
    <div className="min-w-0 flex-1">
      <div className="mb-0.5 text-[9.5px] font-medium text-slate-400">{label}</div>
      <div className="flex items-center justify-between truncate rounded-md border border-line bg-navy-950/70 px-2 py-1 text-[10.5px] text-slate-500">
        <span className="truncate">{value.replace(' ▾', '') || ' '}</span>{select && <span className="ml-1 text-slate-600">▾</span>}
      </div>
    </div>
  )
}

function Action({ label }: { label: string }) {
  const tone = /Supprimer|Refuser|Retirer|🗑/.test(label) ? 'bg-red-500/20 text-red-300'
    : /Approuver|Marquer lu|Ouvrir/.test(label) ? 'bg-emerald-500/20 text-emerald-300'
    : 'bg-royal/30 text-sky-200'
  return <span className={`inline-block whitespace-nowrap rounded-md px-2 py-1 text-[10px] font-medium ${tone}`}>{label}</span>
}

function CellView({ c }: { c: Cell }) {
  if (c.startsWith('●')) return <span className="text-emerald-300">{c}</span>
  if (c.startsWith('○')) return <span className="text-red-300">{c}</span>
  if (/^[✎⏻🗑↑↓ ]+$/.test(c)) return <span className="tracking-widest text-slate-400">{c}</span>
  if (c === 'PDF') return <span className="text-red-300">PDF</span>
  const m = c.match(/^(.*?)\{(.+?)\}(.*)$/)
  if (m) return <>{m[1]}<span className="rounded bg-royal/25 px-1.5 py-0.5 text-[9.5px] text-sky-200">{m[2]}</span>{m[3]}</>
  return <>{c}</>
}

function BlockView({ b }: { b: Block }) {
  switch (b.k) {
    case 'stats':
      return <div className="mb-3 grid grid-cols-3 gap-2 sm:grid-cols-6">{b.items.map(([n, l]) => (
        <div key={l} className="rounded-lg border border-line bg-surface p-2 text-center"><div className="font-num text-lg font-semibold text-sand">{n}</div><div className="text-[9px] uppercase tracking-wide text-slate-400">{l}</div></div>
      ))}</div>
    case 'quick':
      return <div className="mb-3 grid grid-cols-2 gap-2">{b.items.map(([i, t, s]) => (
        <div key={t} className="rounded-lg border border-line bg-surface p-2.5"><div className="text-base">{i}</div><div className="text-[11px] font-semibold text-paper">{t}</div><div className="text-[10px] text-slate-400">{s}</div></div>
      ))}</div>
    case 'sec':
      return <div className="mb-2 mt-3 flex items-center gap-2 text-[11px] font-semibold text-paper"><span className="h-3.5 w-1 rounded bg-copper" />{b.text}</div>
    case 'alert': {
      const tone = b.tone === 'ok' ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200' : b.tone === 'warn' ? 'border-gold/40 bg-gold/10 text-sand' : 'border-sky/30 bg-royal/10 text-sky-200'
      return <div className={`mb-3 rounded-lg border px-3 py-2 text-[10.5px] leading-snug ${tone}`}>{b.tone === 'ok' ? '✔ ' : 'ⓘ '}{b.text}</div>
    }
    case 'table':
      return (
        <div className="mb-3 overflow-hidden rounded-lg border border-line">
          <div className="grid gap-2 bg-navy-800 px-2.5 py-1.5 text-[9px] uppercase tracking-wide text-slate-400" style={{ gridTemplateColumns: `repeat(${b.head.length}, minmax(0,1fr))` }}>{b.head.map((h, i) => <span key={i} className="truncate">{h}</span>)}</div>
          {b.rows.map((r, i) => (
            <div key={i} className="grid items-center gap-2 border-t border-line px-2.5 py-1.5 text-[10.5px] text-slate-300" style={{ gridTemplateColumns: `repeat(${b.head.length}, minmax(0,1fr))` }}>
              {r.map((c, j) => <span key={j} className="truncate"><CellView c={c} /></span>)}
            </div>
          ))}
        </div>
      )
    case 'rows':
      return <div className="mb-3 space-y-1.5">{b.items.map(([t, s, a], i) => (
        <div key={i} className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface px-3 py-2">
          <div className="min-w-0"><div className="truncate text-[11px] font-semibold text-paper">{t}</div><div className="truncate text-[10px] text-slate-400">{s}</div></div>
          {a && <Action label={a} />}
        </div>
      ))}</div>
    case 'cards':
      return <div className="mb-3 space-y-2">{b.items.map((c, i) => (
        <div key={i} className={`rounded-lg border border-line bg-surface p-2.5 ${c.unread ? 'border-l-2 border-l-red-400' : ''}`}>
          <div className="flex gap-4 text-[9.5px] text-slate-400"><span>📅 {c.meta[0]}</span><span>👤 {c.meta[1]}</span></div>
          {c.cat && <span className="mt-1 inline-block rounded bg-copper/20 px-1.5 py-0.5 text-[9.5px] text-sand">{c.cat}</span>}
          <div className="mt-1 text-[10.5px] text-slate-200">{c.txt}</div>
          {c.actions && <div className="mt-2 flex gap-1.5">{c.actions.map((a) => <Action key={a} label={a} />)}</div>}
        </div>
      ))}</div>
    case 'form': {
      const btn = b.tone === 'gold' ? 'bg-gold text-navy-950' : b.tone === 'kaki' ? 'bg-[#6b7a2a] text-white' : 'bg-royal text-white'
      return (
        <div className="mb-3 space-y-2 rounded-lg border border-line bg-surface/60 p-2.5">
          {b.rows.map((r, i) => <div key={i} className="flex gap-2">{r.map((f) => <Field key={f} spec={f} />)}</div>)}
          {b.btn && <span className={`inline-block rounded-md px-3 py-1.5 text-[10.5px] font-medium ${btn}`}>{b.btn}</span>}
        </div>
      )
    }
    case 'toggle':
      return (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-line bg-surface p-3">
          <div><div className="text-xs font-semibold text-paper">Statut actuel</div><div className="mt-0.5 text-[11px] text-slate-300">La boîte est <strong className="text-emerald-300">ouverte</strong>.</div></div>
          <span className="rounded-md bg-red-500/20 px-3 py-1.5 text-[10.5px] font-medium text-red-300">🔒 Fermer</span>
        </div>
      )
    case 'upload':
      return (
        <div className="mb-3 rounded-lg border-2 border-dashed border-line bg-surface/50 px-4 py-5 text-center">
          <div className="text-2xl">☁️</div>
          <div className="text-[11px] font-semibold text-paper">Cliquez ou glissez vos images ici</div>
          <div className="text-[9.5px] text-slate-400">JPG, PNG, WebP · Plusieurs fichiers acceptés</div>
        </div>
      )
  }
}

const Chip = ({ r }: { r: AdminRole }) => (
  <span className="rounded-full px-2.5 py-0.5 text-[10px] font-semibold" style={{ background: `${r.color}26`, color: r.color }}>{r.badge}</span>
)
const Avatar = ({ r, size = 30 }: { r: AdminRole; size?: number }) => (
  <span className="grid shrink-0 place-items-center rounded-lg font-num text-[11px] font-bold" style={{ width: size, height: size, background: `${r.color}26`, color: r.color }}>{r.init}</span>
)

const TopBar = ({ right }: { right?: ReactNode }) => (
  <div className="flex items-center gap-3 border-b border-line bg-navy-800/90 px-4 py-2">
    <Medallion size={26} glow={false} />
    <div className="text-xs font-semibold text-paper">Espace d’administration</div>
    <div className="ml-auto">{right}</div>
  </div>
)

/* ───────── Vues ───────── */
function Login() {
  return (
    <>
      <TopBar />
      <div className={`fade-in ${BODY_H} overflow-hidden p-4`}>
        <div className="mx-auto max-w-sm rounded-2xl border border-line bg-surface p-5 text-center">
          <div className="mx-auto mb-2 grid h-10 w-10 place-items-center rounded-full bg-royal/20">🔒</div>
          <div className="font-display text-lg font-bold">Connexion sécurisée</div>
          <div className="mt-0.5 text-[10.5px] text-slate-400">Saisissez vos identifiants pour accéder à votre espace d’administration</div>
          <div className="mt-3 space-y-1.5 text-left">
            <div className="rounded-lg border border-line bg-navy-950/70 px-3 py-1.5 text-[11px] text-slate-500">identifiant@exemple.sn</div>
            <div className="rounded-lg border border-line bg-navy-950/70 px-3 py-1.5 text-[11px] tracking-widest text-slate-500">••••••••</div>
          </div>
          <div className="relative mt-3 inline-flex rounded-lg bg-royal px-4 py-1.5 text-[11px] font-medium text-white shadow-[0_0_0_4px_rgba(59,130,246,.25)]"><span className="pulse-ring absolute inset-0 rounded-lg border border-sky" />Se connecter</div>
          <div className="mt-3 border-t border-line pt-2.5 text-left text-[9.5px] uppercase tracking-wider text-slate-500">Raccourcis par rôle</div>
          <div className="mt-1.5 grid gap-1">
            {(['superadmin', 'proviseur', 'galerie', 'asca', 'lecon'] as RoleId[]).map((id) => (
              <div key={id} className="flex items-center justify-between rounded-lg border border-line bg-navy-950/50 px-2.5 py-1 text-left">
                <span className="text-[10.5px] font-semibold text-paper">{ADMIN_ROLES[id].name}</span>
                <span className="text-[9.5px] text-slate-500">Identifiant : ••••••••@••••</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}

function Accounts() {
  const list = Object.values(ADMIN_ROLES)
  return (
    <>
      <TopBar right={<span className="text-[10px] text-slate-400">6 types de comptes</span>} />
      <div className={`fade-in ${BODY_H} overflow-hidden p-4`}>
        <div className="mb-2 text-sm font-semibold text-paper">Comptes d’administration</div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {list.map((r) => (
            <div key={r.id} className="rounded-xl border border-line bg-surface p-3">
              <div className="flex items-center gap-2"><Avatar r={r} size={34} /><div className="min-w-0 leading-tight"><div className="truncate text-[11px] font-semibold text-paper">{r.name}</div><div className="truncate text-[9.5px] text-slate-400">{r.role}</div></div></div>
              <div className="mt-2 flex items-center justify-between"><Chip r={r} /><span className="font-num text-[10px] text-slate-300">{r.menu.length} panneau{r.menu.length > 1 ? 'x' : ''}</span></div>
              {r.note && <div className="mt-1.5 text-[9.5px] italic text-slate-500">{r.note}</div>}
            </div>
          ))}
        </div>
        <div className="mt-2.5 rounded-lg border border-dashed border-copper/50 bg-copper/5 px-3 py-2 text-[10px] text-sand">+ Compte élève : espace élève distinct (scène 07)</div>
      </div>
    </>
  )
}

function Workspace({ roleId, panel }: { roleId: RoleId; panel?: string }) {
  const r = ADMIN_ROLES[roleId]
  const active = panel ?? r.menu[0].id
  const def = PANELS[active]
  const listRef = useRef<HTMLUListElement>(null)

  // Garde l'entrée de menu active visible quand la liste est longue (20 entrées pour le Super Admin)
  useEffect(() => {
    const ul = listRef.current
    const el = ul?.querySelector<HTMLElement>('[data-active="true"]')
    if (ul && el) ul.scrollTo({ top: Math.max(0, el.offsetTop - 70), behavior: 'smooth' })
  }, [active])

  return (
    <>
      <TopBar right={<Chip r={r} />} />
      <div className={`grid ${BODY_H} grid-cols-[8.8rem_1fr]`}>
        <aside className="flex min-h-0 flex-col border-r border-line bg-navy-800/40">
          <div className="flex items-center gap-2 border-b border-line p-2"><Avatar r={r} size={28} /><div className="min-w-0 leading-tight"><div className="truncate text-[10px] font-semibold text-paper">{r.name}</div><div className="truncate text-[8.5px] text-slate-400">{r.role}</div></div></div>
          <ul ref={listRef} className="relative min-h-0 flex-1 overflow-hidden p-1.5 text-[10px]">
            {r.menu.map((m) => (
              <li key={m.id} data-active={m.id === active} className={`mb-0.5 truncate rounded-md px-2 py-1.5 transition-colors ${m.id === active ? 'bg-royal text-white' : 'text-slate-400'}`}>{m.lbl}</li>
            ))}
          </ul>
        </aside>

        <div className="relative min-w-0 overflow-hidden">
          <div key={roleId + active} className="fade-in h-full overflow-hidden p-3.5">
            <div className="font-display text-base font-bold leading-tight text-paper">{def.title}</div>
            {(def.sub || def.subBtn) && (
              <div className="mb-2.5 mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-slate-400">{def.sub}{def.subBtn && <span className="rounded bg-royal/30 px-2 py-0.5 text-sky-200">📄 {def.subBtn}</span>}</div>
            )}
            {!def.sub && !def.subBtn && <div className="mb-2.5" />}
            {def.blocks.map((b, i) => <BlockView key={i} b={b} />)}
          </div>
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-navy-900 to-transparent" />
        </div>
      </div>
    </>
  )
}

export function SimAdmin({ role, panel }: { role: RoleId | 'login' | 'comptes'; panel?: string }) {
  return (
    <div aria-hidden className="select-none bg-navy-900 text-[13px] text-slate-200">
      {role === 'login' ? <Login /> : role === 'comptes' ? <Accounts /> : <Workspace roleId={role} panel={panel} />}
    </div>
  )
}
