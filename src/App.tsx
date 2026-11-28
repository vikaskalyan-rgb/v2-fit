import { Suspense, lazy, useEffect, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'framer-motion'
import { BookOpen, CalendarDays, Home, LineChart, Salad, Settings as Cog } from 'lucide-react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { useStore, type Tab } from './store'
import { NAME, PEOPLE, type Person } from './types'
import { Btn, Sheet, Skeletons, cx, spring } from './components/ui'
import { Onboarding, ProfileForm, InstallGuide } from './screens/Onboarding'
import { Today } from './screens/Today'
import { maybeAdjust } from './lib/adjust'
import { patchDay, purgeVarsha } from './db'
import { PLANS } from './engine/rotation'
import { useSync } from './lib/sync'
const Plan = lazy(() => import('./screens/Plan').then((m) => ({ default: m.Plan })))
const Diet = lazy(() => import('./screens/Diet').then((m) => ({ default: m.Diet })))
const Progress = lazy(() => import('./screens/Progress').then((m) => ({ default: m.Progress })))
const Library = lazy(() => import('./screens/Library').then((m) => ({ default: m.Library })))
const ExerciseDetail = lazy(() => import('./screens/Library').then((m) => ({ default: m.ExerciseDetail })))
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })))
const Editor = lazy(() => import('./screens/Editor').then((m) => ({ default: m.Editor })))
const Insights = lazy(() => import('./screens/Insights').then((m) => ({ default: m.Insights })))
const Review = lazy(() => import('./screens/Review').then((m) => ({ default: m.Review })))
const SessionScreen = lazy(() => import('./screens/Session').then((m) => ({ default: m.SessionScreen })))

const TABS: { id: Tab; label: string; icon: typeof Home }[] = [
  { id: 'today', label: 'Today', icon: Home }, { id: 'plan', label: 'Plan', icon: CalendarDays }, { id: 'diet', label: 'Diet', icon: Salad },
  { id: 'progress', label: 'Progress', icon: LineChart }, { id: 'library', label: 'Library', icon: BookOpen },
]

export default function App() {
  const person = useStore((s) => s.person)
  const profiles = useStore((s) => s.profiles)
  const theme = useStore((s) => s.settings.theme)
  const flags = useStore((s) => s.flags)
  const tab = useStore((s) => s.tab)
  const contentRev = useStore((s) => s.contentRev)
  const sync = useSync()
  const overlay = useStore((s) => s.overlay)
  const toast = useStore((s) => s.toast)
  const me = useStore((s) => s.me)
  const [meal, setMeal] = useState<{ slot: string; date: string; person: Person } | null>(null)
  const { setTab, open, setPerson } = useStore.getState()
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    // iPhones keep the home-screen app alive for days, so look for a new version whenever it comes back to the front, and hourly.
    onRegisteredSW(_url, reg) {
      if (!reg) return
      const check = () => { if (navigator.onLine) void reg.update().catch(() => undefined) }
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') check() })
      setInterval(check, 60 * 60 * 1000)
    },
  })

  useEffect(() => {
    const root = document.documentElement
    const mq = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const light = theme === 'light' || (theme === 'system' && mq.matches)
      root.classList.toggle('light', light)
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', light ? '#F4F4F8' : '#0B0B0F')
    }
    apply(); mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [theme])
  useEffect(() => { document.documentElement.dataset.person = person ?? 'vikas'; if (person) void maybeAdjust(person) }, [person])
  // Open on your own profile every time the app starts (the other one is a tap away).
  useEffect(() => { const m = useStore.getState().me; if (m && useStore.getState().profiles[m].onboarded) setPerson(m) }, []) // eslint-disable-line
  // Reminder taps: "Ate it" arrives as a message; a plain tap (iPhone) arrives as a message or as ?meal= in the address.
  useEffect(() => {
    const ok = (d: { slot?: string; date?: string; person?: string }) => !!d.slot && /^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') && d.person === 'vikas'
    const q = new URLSearchParams(location.search)
    const first = { slot: q.get('meal') ?? undefined, date: q.get('date') ?? undefined, person: q.get('p') ?? undefined }
    if (ok(first)) { setMeal(first as { slot: string; date: string; person: Person }); history.replaceState(null, '', location.pathname) }
    const on = (e: MessageEvent) => {
      const d = e.data ?? {}
      if (!ok(d)) return
      if (d.type === 'v2fit-ate') { void patchDay(d.person, d.date, (x) => { x.eaten[d.slot] = true }); useStore.getState().say('Meal logged') }
      else if (d.type === 'v2fit-meal') setMeal({ slot: d.slot, date: d.date, person: d.person })
    }
    navigator.serviceWorker?.addEventListener('message', on)
    return () => navigator.serviceWorker?.removeEventListener('message', on)
  }, [])
  useEffect(() => { void navigator.storage?.persist?.().catch(() => false) }, [])
  useEffect(() => { void purgeVarsha().catch(() => undefined) }, [])
  useEffect(() => { document.getElementById('main')?.scrollTo(0, 0) }, [tab, person])

  const full = !!overlay && ['session', 'exercise', 'settings', 'review', 'editor', 'insights'].includes(overlay.type)
  const ready = flags.disclaimer && person && profiles[person].onboarded
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true

  return (
    <MotionConfig reducedMotion="user">
      <div className="grain h-dvh-full">
        <div className="aura" />
        {!ready ? <Onboarding /> : (
          <div className="relative z-10 h-dvh-full flex flex-col max-w-[520px] mx-auto">
            <div className="contents" {...(full ? ({ inert: '' } as object) : {})}>
            <header className="safe-t shrink-0 glass border-b border-line/50 z-20">
              <div className="flex items-center gap-2 px-4 h-14">
                <div className="display text-[22px] font-bold accent-grad-text select-none" aria-label="V squared Fit">V²</div>
                <div className="flex-1 flex justify-center">
                </div>
                <button type="button" aria-label="Settings" onClick={() => open({ type: 'settings' })} className="relative w-11 h-11 grid place-items-center rounded-full bg-s2 border border-line/60"><Cog size={18} />{sync.linked && <span data-testid="sync-dot" data-state={sync.state} className={cx('absolute top-2 right-2 w-2.5 h-2.5 rounded-full border border-bg', sync.state === 'idle' ? 'bg-ok' : sync.state === 'syncing' ? 'bg-a1 animate-pulse' : 'bg-warn')} />}</button>
              </div>
            </header>
            {me && person && person !== me && (
              <div className="shrink-0 px-4 py-2 flex items-center gap-3 bg-s2 border-b border-line/50 text-[13px]" data-testid="viewing-banner">
                <span className="flex-1">Viewing <b>{NAME[person]}</b>. Anything you log goes on {NAME[person]}’s record.</span>
                <button type="button" onClick={() => setPerson(me)} className="min-h-[36px] px-3 rounded-xl accent-grad text-[#08080c] font-semibold">Back to mine</button>
              </div>)}
            <main className="flex-1 overflow-y-auto no-scrollbar" id="main">
              <AnimatePresence mode="wait">
                <motion.div key={tab + person} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="px-4 pt-4 pb-8">
                  <Suspense fallback={<Skeletons n={4} />} key={contentRev}>
                    {tab === 'today' && <Today />}
                    {tab === 'plan' && <Plan />}
                    {tab === 'diet' && <Diet />}
                    {tab === 'progress' && <Progress />}
                    {tab === 'library' && <Library />}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </main>
            <nav className="shrink-0 glass border-t border-line/50 safe-b z-20" aria-label="Main">
              <div className="grid grid-cols-5">
                {TABS.map((t) => (
                  <button key={t.id} type="button" onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}
                    className={cx('relative min-h-[58px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium', tab === t.id ? 'accent-text' : 'text-mute')}>
                    {tab === t.id && <motion.span layoutId="tabdot" className="absolute top-0 h-[3px] w-8 rounded-full accent-grad" transition={spring} />}
                    <t.icon size={21} />{t.label}
                  </button>))}
              </div>
            </nav>
            </div>
            <Suspense fallback={null}>
              {overlay?.type === 'session' && <SessionScreen key="session" />}
              {overlay?.type === 'exercise' && <ExerciseDetail key="ex" id={overlay.id} />}
              {overlay?.type === 'settings' && <Settings key="settings" />}
              {overlay?.type === 'insights' && <Insights key="insights" />}
              {overlay?.type === 'editor' && <Editor key="editor" />}
              {overlay?.type === 'review' && <Review key="review" />}
              {overlay?.type === 'profile' && <ProfileForm key="profile" person={overlay.person} sheet />}
            </Suspense>
            <Sheet open={!!meal} onClose={() => setMeal(null)} title={meal ? `${PLANS[meal.person].slots.find((x) => x.id === meal.slot)?.label ?? 'Meal'}: did you eat it?` : ''}>
              <div className="grid grid-cols-2 gap-3 pb-2" data-testid="meal-prompt">
                <Btn kind="primary" onClick={() => { if (meal) { void patchDay(meal.person, meal.date, (x) => { x.eaten[meal.slot] = true }); useStore.getState().say('Meal logged') } setMeal(null) }}>Ate it</Btn>
                <Btn kind="soft" onClick={() => setMeal(null)}>Skip</Btn>
              </div>
            </Sheet>
            <InstallGuide open={overlay?.type === 'install' || (!standalone && !flags.install && !overlay)} />
          </div>
        )}
        <AnimatePresence>
          {toast && <motion.div role="status" initial={{ y: 30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 30, opacity: 0 }} className="fixed z-[90] left-1/2 -translate-x-1/2 bottom-24 px-4 py-3 rounded-2xl glass border border-line text-[14px] font-medium max-w-[88vw] text-center">{toast}</motion.div>}
          {needRefresh && <motion.div role="alert" initial={{ y: -30, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="fixed z-[95] left-1/2 -translate-x-1/2 top-[calc(env(safe-area-inset-top)+64px)] px-4 py-2 rounded-2xl glass border border-a1/40 text-[14px] flex items-center gap-3">
            Update available <button type="button" className="min-h-[40px] px-3 rounded-xl accent-grad text-[#08080c] font-semibold" onClick={() => updateServiceWorker(true)}>Reload</button></motion.div>}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}
