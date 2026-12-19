import { Fragment, useEffect, useRef, useState } from 'react'
import { Check, Send, Sparkles, Trash2, X } from 'lucide-react'
import { useStore, usePerson } from '../store'
import { useCoach, check, describe, fetchUsage, type CoachMsg, type CoachUsage } from '../lib/coach'
import { Btn, cx } from '../components/ui'

const STARTERS = [
  'Plan today’s session for me',
  'How did my last week go?',
  'Am I progressing on my lifts?',
  'Motivate me, I’m low on energy',
  'Swap an exercise I don’t like',
]

/** Tiny markdown: **bold**, "- " bullets, blank-line paragraphs. Nothing else, nothing injected as HTML. */
function Text({ t }: { t: string }) {
  const inline = (s: string) => s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => (p.startsWith('**') && p.endsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <Fragment key={i}>{p}</Fragment>))
  return <>{t.split('\n').map((line, i) => {
    if (!line.trim()) return <div key={i} className="h-2" />
    const m = /^\s*[-•*]\s+(.*)$/.exec(line)
    return m ? <div key={i} className="flex gap-2"><span className="accent-text">•</span><span>{inline(m[1])}</span></div> : <div key={i}>{inline(line)}</div>
  })}</>
}

function Bubble({ m }: { m: CoachMsg }) {
  const person = usePerson()
  const resolve = useCoach((s) => s.resolve)
  const [err, setErr] = useState<Record<string, string>>({})
  const mine = m.role === 'user'
  return (
    <div className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
      <div className={cx('max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[15px] leading-snug', mine ? 'accent-grad text-[#08080c]' : m.error ? 'bg-warn/10 border border-warn/40' : 'bg-s2 border border-line/60')}>
        <Text t={m.content} />
        {m.proposals?.map((p) => {
          const bad = p.status === 'open' ? check(person, p) : null
          return (
            <div key={p.id} className="mt-2.5 rounded-xl bg-bg/60 border border-line/60 p-2.5" data-testid="proposal">
              <div className="text-[13px] font-medium">{describe(person, p)}</div>
              {p.status === 'open' && (bad
                ? <div className="text-[12px] text-warn mt-1">Can’t apply: {bad}</div>
                : <div className="flex gap-2 mt-2">
                  <button type="button" data-testid="apply" onClick={() => { const e = resolve(m.id, p.id, 'apply'); if (e) setErr((x) => ({ ...x, [p.id]: e })) }} className="flex-1 min-h-[40px] rounded-xl accent-grad text-[#08080c] font-semibold text-[14px]">Apply</button>
                  <button type="button" onClick={() => resolve(m.id, p.id, 'dismiss')} className="min-h-[40px] px-3 rounded-xl bg-s2 border border-line/60 text-[14px] text-mute">Not now</button>
                </div>)}
              {p.status === 'applied' && <div className="text-[12px] text-ok mt-1 inline-flex items-center gap-1"><Check size={13} /> Applied</div>}
              {p.status === 'dismissed' && <div className="text-[12px] text-mute mt-1">Skipped</div>}
              {err[p.id] && <div className="text-[12px] text-warn mt-1">{err[p.id]}</div>}
            </div>)
        })}
      </div>
    </div>
  )
}

/** The chat itself. Used as the Coach tab and inside the floating sheet. */
function UsageBar() {
  const busy = useCoach((s) => s.busy)
  const n = useCoach((s) => s.msgs.length)
  const [u, setU] = useState<CoachUsage | null>(null)
  useEffect(() => { if (!busy) void fetchUsage().then(setU) }, [busy, n])
  if (!u || !u.enabled) return null
  const pct = Math.min(100, Math.round((u.spent / u.budget) * 100))
  const left = Math.max(0, u.budget - u.spent)
  const tone = pct >= 70 ? 'bg-warn' : 'bg-ok'
  const model = /haiku/i.test(u.model ?? '') ? 'Haiku' : /opus/i.test(u.model ?? '') ? 'Opus' : 'Sonnet'
  return (
    <div className="rounded-2xl bg-s2 border border-line/60 px-3 py-2" data-testid="coach-usage" role="group" aria-label="Coach usage">
      <div className="flex items-baseline justify-between text-[12px]">
        <span className="font-semibold">≈ ${u.spent.toFixed(2)} <span className="text-mute font-normal">of ${u.budget.toFixed(0)} credit used</span></span>
        <span className="text-mute">${left.toFixed(2)} left · {u.todayCalls} today · {model}</span>
      </div>
      <div className="h-1.5 rounded-full bg-line/60 mt-1.5 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}><div className={cx('h-full rounded-full', tone)} style={{ width: `${Math.max(2, pct)}%` }} /></div>
      <div className="text-[11px] text-mute mt-1">Estimate from tokens used. Your Anthropic console shows the exact balance.</div>
    </div>
  )
}

export function CoachChat({ sheet = false }: { sheet?: boolean }) {
  const msgs = useCoach((s) => s.msgs)
  const busy = useCoach((s) => s.busy)
  const send = useCoach((s) => s.send)
  const clear = useCoach((s) => s.clear)
  const [text, setText] = useState('')
  const end = useRef<HTMLDivElement>(null)
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [msgs.length, busy])
  const go = (t: string) => { if (!t.trim() || busy) return; setText(''); void send(t) }
  const active = useStore((s) => s.active[s.person ?? 'vikas'])
  return (
    <div className={cx('flex flex-col', sheet ? 'min-h-full' : 'min-h-[calc(100dvh-13rem)]')}>
      <div className="flex-1 space-y-3 pb-4">
        <UsageBar />
        {!sheet && (
          <div className="flex items-center gap-2">
            <h1 className="display text-[30px] font-semibold flex-1">Coach</h1>
            {msgs.length > 0 && <button type="button" aria-label="Clear chat" onClick={() => { if (confirm('Clear this conversation? The coach will forget it.')) clear() }} className="w-11 h-11 grid place-items-center rounded-full bg-s2 border border-line/60 text-mute"><Trash2 size={17} /></button>}
          </div>)}
        {msgs.length === 0 && (
          <div className="rounded-2xl bg-s2 border border-line/60 p-4">
            <div className="flex items-center gap-2 font-semibold"><Sparkles size={18} className="accent-text" /> Your AI coach</div>
            <p className="text-[14px] text-mute mt-1.5">I see your plan, what you lifted over the last weeks, your bodyweight and today’s session. Ask me anything, or tell me what to change. I propose, you tap Apply.</p>
            <div className="flex flex-wrap gap-2 mt-3">{(active ? ['Help me with this workout', ...STARTERS.slice(1)] : STARTERS).map((s) => <button key={s} type="button" onClick={() => go(s)} className="min-h-[40px] px-3 rounded-full bg-bg/60 border border-line/60 text-[13px]">{s}</button>)}</div>
          </div>)}
        {msgs.map((m) => <Bubble key={m.id} m={m} />)}
        {busy && <div className="flex justify-start"><div className="rounded-2xl px-4 py-3 bg-s2 border border-line/60 text-mute text-[14px]" aria-live="polite"><span className="inline-flex gap-1 items-center">Coach is thinking<span className="animate-pulse">…</span></span></div></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); go(text) }} className="sticky bottom-0 -mx-4 px-4 pt-2 pb-3 bg-bg/90 backdrop-blur border-t border-line/40 flex gap-2 items-end">
        <textarea aria-label="Message the coach" data-testid="coach-input" value={text} onChange={(e) => setText(e.target.value)} rows={1} placeholder="Ask your coach…"
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); go(text) } }}
          className="flex-1 resize-none max-h-32 min-h-[48px] rounded-2xl bg-s2 border border-line/60 px-3.5 py-3 text-[16px] outline-none focus:border-a1/60" />
        <button type="submit" aria-label="Send" disabled={busy || !text.trim()} className="w-12 h-12 shrink-0 rounded-full accent-grad text-[#08080c] grid place-items-center disabled:opacity-40"><Send size={18} /></button>
      </form>
    </div>
  )
}

export const Coach = () => <CoachChat />

/** Full-screen coach over any screen, including a workout in progress. */
export function CoachSheet() {
  const open = useCoach((s) => s.open)
  const setOpen = useCoach((s) => s.setOpen)
  useEffect(() => {
    if (!open) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k)
  }, [open, setOpen])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-[90] bg-bg flex flex-col max-w-[520px] mx-auto h-dvh-full" role="dialog" aria-modal="true" aria-label="AI coach">
      <div className="safe-t shrink-0 glass border-b border-line/50"><div className="flex items-center gap-2 px-4 h-14">
        <Sparkles size={18} className="accent-text" /><div className="display text-[20px] font-semibold flex-1">Coach</div>
        <button type="button" aria-label="Close coach" onClick={() => setOpen(false)} className="w-11 h-11 grid place-items-center rounded-full bg-s2 border border-line/60"><X size={18} /></button>
      </div></div>
      <div className="flex-1 overflow-y-auto px-4 pt-4 safe-b"><CoachChat sheet /></div>
    </div>
  )
}

/** The round coach button that floats over every screen. */
export function CoachFab() {
  const setOpen = useCoach((s) => s.setOpen)
  return <Btn label="Ask your coach" onClick={() => setOpen(true)} className="!fixed right-4 bottom-[calc(76px+env(safe-area-inset-bottom))] z-30 !w-14 !h-14 !min-h-0 !rounded-full shadow-lg"><Sparkles size={22} /></Btn>
}
