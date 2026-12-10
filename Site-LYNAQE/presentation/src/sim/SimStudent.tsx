import type { ReactNode } from 'react'
import { Img, Medallion } from '../components/ui'

/**
 * Reconstitution fidèle de l'espace élève (mêmes rubriques et libellés que le site).
 * Toutes les valeurs sont FICTIVES. Rendu purement décoratif (aria-hidden) : le sens est porté par les légendes.
 */

const TABS = ['Mon espace', 'GTD', 'GOSCO', 'Galerie']
const TAB_OF_STEP = [-1, 0, 1, 2, 2, 2, 3]

const Box = ({ label, value }: { label: string; value: string }) => (
  <div className="rounded-xl border border-line bg-surface p-3">
    <div className="text-[10px] uppercase tracking-wider text-slate-400">{label}</div>
    <div className="mt-0.5 text-sm font-semibold text-paper">{value}</div>
  </div>
)
const Title = ({ children }: { children: ReactNode }) => (
  <div className="mb-3 mt-1 flex items-center gap-2 text-sm font-semibold text-paper">
    <span className="h-4 w-1 rounded bg-copper" />{children}
  </div>
)
const Hero = ({ badge, title }: { badge: string; title: string }) => (
  <div className="relative mb-4 overflow-hidden rounded-xl bg-gradient-to-r from-navy-700 to-royal/50 px-5 py-4">
    <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] uppercase tracking-wider text-sky-200">{badge}</span>
    <div className="mt-1.5 font-display text-2xl font-bold">{title}</div>
  </div>
)
const Btn = ({ children, pulse = false }: { children: ReactNode; pulse?: boolean }) => (
  <span className={`relative inline-flex items-center gap-2 rounded-lg bg-royal px-4 py-2 text-xs font-medium text-white ${pulse ? 'shadow-[0_0_0_4px_rgba(59,130,246,.25)]' : ''}`}>
    {pulse && <span className="pulse-ring absolute inset-0 rounded-lg border border-sky" />}{children}
  </span>
)

export function SimStudent({ step }: { step: number }) {
  const tab = TAB_OF_STEP[step]
  return (
    <div aria-hidden className="select-none bg-navy-900 text-[13px] text-slate-200">
      {/* Barre du haut */}
      <div className="flex items-center gap-3 border-b border-line bg-navy-800/90 px-4 py-2">
        <Medallion size={26} glow={false} />
        <div className="leading-tight"><div className="text-xs font-semibold text-paper">LYNAQE — Kaffrine</div><div className="text-[9px] text-slate-400">Lycée Nation Armée pour la Qualité et l’Équité</div></div>
      </div>

      {/* Navigation élève (visible une fois connecté) */}
      {step > 0 && (
        <div className="flex items-center gap-1 overflow-hidden border-b border-line bg-navy-800/50 px-3 py-1.5 text-[11px]">
          {TABS.map((t, i) => (
            <span key={t} className={`rounded-lg px-3 py-1.5 ${i === tab ? 'bg-royal text-white' : 'text-slate-400'}`}>{t}</span>
          ))}
          <span className="ml-auto text-slate-500">Déconnexion</span>
        </div>
      )}

      <div key={step} className="fade-in h-[min(52vh,440px)] overflow-hidden p-4 sm:p-5">
        {step === 0 && (
          <div className="mx-auto mt-2 max-w-xs rounded-2xl border border-line bg-surface p-6 text-center">
            <div className="mx-auto mb-3 grid h-11 w-11 place-items-center rounded-full bg-royal/20 text-lg">🔒</div>
            <div className="font-display text-lg font-bold">Espace élève</div>
            <div className="mt-1 text-[11px] text-slate-400">Saisissez vos identifiants pour accéder à votre espace</div>
            <div className="mt-4 space-y-2 text-left">
              <div className="rounded-lg border border-line bg-navy-950/70 px-3 py-2 text-slate-500">prenom.nom@exemple.sn</div>
              <div className="rounded-lg border border-line bg-navy-950/70 px-3 py-2 tracking-widest text-slate-500">••••••••</div>
            </div>
            <div className="mt-3"><Btn pulse>Se connecter</Btn></div>
            <div className="mt-3 text-[11px] text-sky-300 underline">Mot de passe oublié ?</div>
          </div>
        )}

        {step === 1 && (
          <>
            <div className="mb-4 flex items-center justify-between rounded-xl bg-gradient-to-r from-copper/90 to-gold/90 px-4 py-2.5 text-navy-950">
              <span className="text-xs font-semibold">💡 La boîte à idées est ouverte !</span>
              <span className="rounded-md bg-navy-950/85 px-2.5 py-1 text-[10px] text-sand">Donner mon avis</span>
            </div>
            <Title>Bienvenue, Élève Démo</Title>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Box label="Matricule" value="SIM-0001" /><Box label="Classe" value="Classe démo" /><Box label="Niveau" value="Lycée" /><Box label="Série" value="S1" />
            </div>
            <Title>Accès rapides</Title>
            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              {['Mon GTD', 'GOSCO', 'Galerie'].map((t) => <div key={t} className="rounded-xl border border-line bg-surface p-3 text-sky-200">{t}</div>)}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <Hero badge="Mon groupe" title="Mon GTD" />
            <div className="rounded-xl border border-line bg-surface p-4">
              <div className="font-display text-lg font-bold">Groupe démo</div>
              <div className="mt-3 text-xs font-semibold text-paper">Emploi du temps</div>
              <div className="mt-1 divide-y divide-line text-[12px] text-slate-300">
                <div className="flex justify-between py-1"><span>Lundi</span><span>Matière démo 1</span></div>
                <div className="flex justify-between py-1"><span>Jeudi</span><span>Matière démo 2</span></div>
              </div>
              <div className="mt-3 text-xs font-semibold text-paper">Responsables</div>
              <div className="mt-1 flex gap-2 text-[11px]"><span className="rounded-full bg-copper/20 px-2.5 py-0.5 text-sand">Responsable démo (G)</span><span className="rounded-full bg-copper/20 px-2.5 py-0.5 text-sand">Responsable démo (F)</span></div>
              <div className="mt-3 text-xs font-semibold text-paper">Derniers rapports</div>
              <div className="mt-1 grid grid-cols-4 gap-2 rounded-lg bg-navy-950/60 px-3 py-2 text-[11px] text-slate-400">
                <span>Date</span><span>Matière</span><span>Travail</span><span>Absents</span>
                <span className="text-slate-300">—</span><span className="text-slate-300">Démo</span><span className="text-slate-300">Exemple</span><span className="text-slate-300">0</span>
              </div>
            </div>
          </>
        )}

        {step === 3 && (
          <>
            <Hero badge="Gouvernement élu" title="GOSCO" />
            <div className="rounded-2xl border border-line bg-surface p-8 text-center">
              <div className="text-3xl">🏛️</div>
              <div className="mt-2 font-display text-lg font-bold">Vous ne faites pas partie du GOSCO</div>
              <div className="mt-1 text-xs text-slate-400">Le GOSCO est le gouvernement scolaire élu du LYNAQE.</div>
              <div className="mt-4"><Btn pulse>✈ Demander à rejoindre le GOSCO</Btn></div>
            </div>
          </>
        )}

        {step === 4 && (
          <>
            <Hero badge="Gouvernement élu" title="GOSCO" />
            <div className="rounded-2xl border border-line bg-surface p-8 text-center">
              <div className="text-3xl">⏳</div>
              <div className="mt-2 font-display text-lg font-bold">Demande envoyée</div>
              <div className="mt-1 text-xs text-slate-400">Votre demande d’adhésion au GOSCO est en attente de traitement.</div>
              <div className="mx-auto mt-4 w-fit rounded-full border border-copper/60 bg-copper/10 px-3 py-1 text-[11px] text-sand">Statut : en attente</div>
            </div>
          </>
        )}

        {step === 5 && (
          <>
            <Title>Bienvenue, Élève Démo</Title>
            <div className="grid grid-cols-2 gap-2"><Box label="Votre rôle au GOSCO" value="Membre" /><Box label="Projets en cours" value="Projet démo" /></div>
            <Title>Communication du GOSCO</Title>
            <div className="space-y-2 rounded-xl border border-line bg-surface p-3 text-[12px]">
              <div className="max-w-[75%] rounded-lg bg-navy-950/70 p-2"><div className="text-[10px] font-semibold text-sky-300">Membre démo · Membre</div>Message de démonstration.</div>
              <div className="ml-auto max-w-[75%] rounded-lg bg-royal/30 p-2"><div className="text-[10px] font-semibold text-sand">Élève Démo · Membre</div>Réponse fictive.</div>
              <div className="flex gap-2 pt-1"><div className="flex-1 rounded-lg border border-line bg-navy-950/70 px-3 py-1.5 text-slate-500">Votre message aux membres du GOSCO…</div><Btn>Envoyer</Btn></div>
            </div>
          </>
        )}

        {step === 6 && (
          <>
            <div className="mb-3 flex flex-wrap gap-1.5 text-[10px]">
              {['Tout voir', 'Solidarité & dons', 'Aperçu LYNAQE', 'Remises de prix', 'Sport', 'Culture', 'Vie scolaire'].map((f, i) => (
                <span key={f} className={`rounded-full border px-2.5 py-1 ${i === 0 ? 'border-copper bg-copper/20 text-sand' : 'border-line text-slate-400'}`}>{f}</span>
              ))}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[['dons', 'Solidarité'], ['interclasse', 'Sport'], ['campus', 'Aperçu'], ['randonnee', 'Vie scolaire'], ['sport-s1', 'Sport'], ['seconde-2025', 'Vie scolaire']].map(([n, l]) => (
                <div key={n} className="relative overflow-hidden rounded-lg">
                  <Img name={n} alt="" className="aspect-[4/3] w-full object-cover" sizes="200px" />
                  <span className="absolute bottom-1 left-1 rounded bg-navy-950/75 px-1.5 py-0.5 text-[9px] text-sky-200">{l}</span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
