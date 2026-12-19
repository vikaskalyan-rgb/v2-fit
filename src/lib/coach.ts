import { create } from 'zustand'
import { db } from '../db'
import { useStore } from '../store'
import { istDate, istClock, istLong, position, addDays, weekdayOf } from '../engine/calendar'
import { PROGRAMS, resolveSession, weekMod } from '../engine/program'
import { offDayOf, weekPlan, weekStartOf } from '../engine/schedule'
import { EX, EXERCISES, exName } from '../data/exercises'
import { cardioTarget, coreOn } from '../data/core'
import { cardioTotals } from './cardio'
import { editProgram, setSplit } from './content'
import { askInClaude, inClaude } from './inClaude'
import { getCfg, syncNow } from './sync'
import { WD_LABEL, WEEKDAYS, type Block, type Lift, type Person, type ProgramDef, type SessionLog, type Weekday } from '../types'

/* ----------------------------- plan editing helpers ----------------------------- */
const lifts = (blocks: Block[]): Lift[] => blocks.flatMap((b) => (b.type === 'lift' ? [b] : b.type === 'superset' ? b.items : []))
const isDay = (d: unknown): d is Weekday => WEEKDAYS.includes(d as Weekday)
/** The plan as it is right now, including edits made a moment ago. */
const planOf = (p: Person): ProgramDef => useStore.getState().content.programs[p] ?? PROGRAMS[p]
const clamp = (n: unknown, lo: number, hi: number) => Math.min(hi, Math.max(lo, Math.round(Number(n))))

export type ToolName = 'swap_exercise' | 'set_sets_reps' | 'add_exercise' | 'remove_exercise' | 'set_split' | 'set_off_day' | 'set_cardio_minutes' | 'set_daily_core'
export interface Proposal { id: string; tool: ToolName; input: Record<string, unknown>; status: 'open' | 'applied' | 'dismissed' }
export interface CoachMsg { id: string; role: 'user' | 'assistant'; content: string; at: number; proposals?: Proposal[]; error?: boolean }

const dayTitle = (p: Person, d: Weekday) => `${WD_LABEL[d]} ${planOf(p).days[d].title}`

/** Why a proposal cannot be applied right now, or null when it can. */
export function check(p: Person, pr: Proposal): string | null {
  const i = pr.input
  const prog = planOf(p)
  switch (pr.tool) {
    case 'swap_exercise': {
      if (!isDay(i.day)) return 'Unknown session'
      if (!EX[String(i.to)]) return 'That exercise is not in the library'
      if (!lifts(prog.days[i.day].blocks).some((l) => l.ex === i.from)) return `${exName(String(i.from))} is not in that session any more`
      return null
    }
    case 'set_sets_reps': {
      if (!isDay(i.day)) return 'Unknown session'
      return lifts(prog.days[i.day].blocks).some((l) => l.ex === i.ex) ? null : `${exName(String(i.ex))} is not in that session`
    }
    case 'add_exercise': {
      if (!isDay(i.day)) return 'Unknown session'
      if (!EX[String(i.ex)]) return 'That exercise is not in the library'
      return lifts(prog.days[i.day].blocks).some((l) => l.ex === i.ex) ? 'Already in that session' : null
    }
    case 'remove_exercise': {
      if (!isDay(i.day)) return 'Unknown session'
      return lifts(prog.days[i.day].blocks).some((l) => l.ex === i.ex) ? null : `${exName(String(i.ex))} is not in that session`
    }
    case 'set_split': return i.split === 'hybrid' || i.split === 'bodypart' ? null : 'Unknown split'
    case 'set_off_day': return i.day === 'none' || isDay(i.day) ? null : 'Unknown day'
    case 'set_cardio_minutes': return Number.isFinite(Number(i.minutes)) ? null : 'Bad number'
    case 'set_daily_core': return typeof i.on === 'boolean' ? null : 'Bad value'
  }
  return 'Unknown change'
}

export function describe(p: Person, pr: Proposal): string {
  const i = pr.input
  const day = isDay(i.day) ? dayTitle(p, i.day) : ''
  switch (pr.tool) {
    case 'swap_exercise': return `${day}: swap ${exName(String(i.from))} → ${exName(String(i.to))}`
    case 'set_sets_reps': return `${day}: ${exName(String(i.ex))} → ${[i.sets ? `${i.sets} sets` : '', i.repsMin || i.repsMax ? `${i.repsMin ?? i.repsMax}–${i.repsMax ?? i.repsMin} reps` : ''].filter(Boolean).join(', ')}`
    case 'add_exercise': return `${day}: add ${exName(String(i.ex))} · ${i.sets} × ${i.repsMin}–${i.repsMax}`
    case 'remove_exercise': return `${day}: remove ${exName(String(i.ex))}`
    case 'set_split': return `Switch to the ${i.split === 'bodypart' ? 'body-part' : 'hybrid'} split (resets your manual plan edits)`
    case 'set_off_day': return i.day === 'none' ? 'No fixed weekly day off' : `Weekly day off → ${WD_LABEL[i.day as Weekday]}`
    case 'set_cardio_minutes': return `Daily cardio target → ${i.minutes} min`
    case 'set_daily_core': return `Daily Core & Abs → ${i.on ? 'on' : 'off'}`
  }
  return String(pr.tool)
}

/** Applies a checked proposal to the app. Returns an error message, or null on success. */
export function apply(p: Person, pr: Proposal): string | null {
  const bad = check(p, pr)
  if (bad) return bad
  const i = pr.input
  const st = useStore.getState()
  switch (pr.tool) {
    case 'swap_exercise': editProgram(p, (g) => { for (const l of lifts(g.days[i.day as Weekday].blocks)) if (l.ex === i.from) l.ex = String(i.to) }); break
    case 'set_sets_reps': editProgram(p, (g) => {
      for (const l of lifts(g.days[i.day as Weekday].blocks)) if (l.ex === i.ex) {
        if (i.sets) l.sets = clamp(i.sets, 1, 8)
        if (i.repsMin || i.repsMax) { const a = clamp(i.repsMin ?? i.repsMax, 1, 40), b = clamp(i.repsMax ?? i.repsMin, 1, 40); l.reps = [Math.min(a, b), Math.max(a, b)]; delete l.hold }
      }
    }); break
    case 'add_exercise': editProgram(p, (g) => {
      const a = clamp(i.repsMin, 1, 40), b = clamp(i.repsMax, 1, 40)
      g.days[i.day as Weekday].blocks.push({ type: 'lift', ex: String(i.ex), sets: clamp(i.sets, 1, 8), reps: [Math.min(a, b), Math.max(a, b)], rest: clamp(i.restSec ?? 90, 20, 300) })
    }); break
    case 'remove_exercise': editProgram(p, (g) => {
      const d = g.days[i.day as Weekday]
      d.blocks = d.blocks.flatMap((b): Block[] => {
        if (b.type === 'lift') return b.ex === i.ex ? [] : [b]
        if (b.type === 'superset') { const items = b.items.filter((l) => l.ex !== i.ex); return items.length ? [{ ...b, items }] : [] }
        return [b]
      })
    }); break
    case 'set_split': setSplit(p, i.split as 'hybrid' | 'bodypart'); break
    case 'set_off_day': st.set((x) => { x.profiles[p].offDay = i.day as Weekday | 'none' }); break
    case 'set_cardio_minutes': st.set((x) => { x.profiles[p].cardioDaily = clamp(i.minutes, 0, 120) }); break
    case 'set_daily_core': st.set((x) => { x.profiles[p].dailyCore = !!i.on }); break
  }
  return null
}

/* ----------------------------- what the coach is told ----------------------------- */
export const catalog = (): string => EXERCISES.filter((e) => e.loadType !== 'cardio' || true).map((e) => `${e.id} = ${e.name} (${e.muscles.primary.join('/')})`).join('\n')

const setsText = (s: SessionLog, step: string) => (s.sets[step] ?? []).filter((x) => x.done).map((x) => (x.w ? `${x.w}x${x.r}` : `${x.r}`)).join(' ')

export async function buildContext(person: Person): Promise<string> {
  const st = useStore.getState()
  const profile = st.profiles[person]
  const date = istDate()
  const pos = position(date, st.settings.programStart, st.settings.mergeDay0)
  const prog = planOf(person)
  const off = offDayOf(person, profile)
  const sessions = (await db.sessions.where('person').equals(person).sortBy('date')).filter((s) => s.finishedAt)
  const days = await db.days.where('person').equals(person).toArray()
  const skipMap = Object.fromEntries(days.filter((d) => d.skip).map((d) => [d.date, d.skip!]))
  const weights = (await db.weights.where('person').equals(person).sortBy('date')).slice(-30)
  const out: string[] = []
  out.push(`NOW: ${istLong()} ${istClock()} IST`)
  const mod = pos.phase === 'program' ? weekMod(pos.month, pos.weekInMonth) : null
  out.push(`PROGRAM: ${pos.phase === 'program' ? `month ${pos.month}, week ${pos.weekInMonth} of 4 (${mod!.name}: ${mod!.hint}; RIR ${mod!.rir}), overall week ${pos.weekIndex}` : pos.phase}; split=${profile.split ?? 'hybrid'}; weekly day off=${off ?? 'none'}`)
  out.push(`PERSON: ${profile.sex}, ${profile.age}y, ${profile.heightCm}cm, ${profile.weightKg}kg (profile). Goal: lean bulk (+0.25–0.35 kg/week). Daily cardio target ${cardioTarget(person, profile)} min; daily Core&Abs ${coreOn(person, profile) ? 'on' : 'off'}; gym time ${profile.gymTime}.`)

  if (pos.phase === 'program') {
    const ws = weekStartOf(date)
    const sched = weekPlan(person, ws, off, skipMap)
    const doneDates = new Set(sessions.filter((s) => s.key !== 'core').map((s) => s.date))
    out.push('THIS WEEK (calendar date → session that sits there):')
    sched.slots.forEach((sl) => {
      const def = prog.days[sl.session]
      const tag = sl.date === date ? ' ← TODAY' : ''
      const stt = sl.off ? 'day off' : sl.skipped ? 'skipped' : doneDates.has(sl.date) ? 'DONE' : sl.date < date && def.kind !== 'rest' ? 'MISSED' : ''
      out.push(`- ${sl.date} ${WD_LABEL[sl.day]}: ${sl.off ? 'Rest' : def.title} [key ${sl.session}] ${stt}${tag}`)
    })
    const today = sched.slots[weekdayIdx(date)]
    if (today && !today.off) {
      const res = resolveSession(person, pos.weekIndex, today.session, { squatApproved: profile.squatApproved })
      out.push(`TODAY'S PLANNED SESSION: ${res.def.title}${res.def.subtitle ? ` (${res.def.subtitle})` : ''}`)
      res.steps.filter((s) => s.kind === 'lift').forEach((s) => out.push(`  · ${s.ex} (${exName(s.ex)}) ${s.sets}×${s.reps ? s.reps.join('–') : s.hold ? `${s.hold.join('–')}s` : '?'} rest ${s.rest}s${s.star ? ' ★' : ''}`))
    }
  }

  out.push('PLAN (program key → lifts; weeks add/remove sets by week type):')
  for (const d of WEEKDAYS) {
    const def = prog.days[d]
    if (def.kind === 'rest') { out.push(`- ${d}: ${def.title}`); continue }
    const ls = lifts(def.blocks).map((l) => `${l.ex} ${l.sets}×${l.reps ? l.reps.join('–') : l.hold ? `${l.hold.join('–')}s` : '?'}`)
    out.push(`- ${d}: ${def.title}${def.subtitle ? ` (${def.subtitle})` : ''}: ${ls.join(', ') || def.blocks.map((b) => b.type).join(', ')}`)
  }

  const from = addDays(date, -28)
  const recent = sessions.filter((s) => s.date >= from && s.key !== 'core').slice(-14)
  out.push(`LAST 4 WEEKS OF WORKOUTS (${recent.length}; sets as weight×reps, only completed sets):`)
  for (const s of recent) {
    const lines = Object.keys(s.sets).map((step) => { const t = setsText(s, step); return t ? `${exName(s.exOf[step] ?? step)} ${t}` : '' }).filter(Boolean)
    out.push(`- ${s.date} ${s.title}${s.volume ? ` vol ${Math.round(s.volume)}kg` : ''}${s.mood ? ` mood ${s.mood}/5` : ''}${s.energy ? ` energy ${s.energy}/5` : ''}${s.notes ? ` note "${s.notes.slice(0, 80)}"` : ''}: ${lines.join('; ')}`)
  }
  if (!recent.length) out.push('- none logged yet')
  const prs = sessions.slice(-12).flatMap((s) => (s.prs ?? []).map((p) => `${s.date} ${exName(p)}`))
  if (prs.length) out.push(`RECENT PRs: ${prs.slice(-8).join('; ')}`)
  const coreDays = sessions.filter((s) => s.key === 'core' && s.date >= addDays(date, -7)).length
  const c7 = cardioTotals(sessions, days, addDays(date, -6), date)
  out.push(`LAST 7 DAYS: Core&Abs sessions ${coreDays}/7; cardio ${Math.round(c7.seconds / 60)} min total`)
  if (weights.length) {
    out.push(`BODYWEIGHT (kg, recent): ${weights.slice(-14).map((w) => `${w.date.slice(5)} ${w.kg}`).join(', ')}`)
    const a = weights.filter((w) => w.date <= addDays(date, -7)).slice(-3), b = weights.slice(-3)
    if (a.length && b.length) out.push(`  3-reading average now ${avg(b.map((w) => w.kg)).toFixed(1)} vs a week ago ${avg(a.map((w) => w.kg)).toFixed(1)}`)
  }
  const act = st.active[person]
  if (act) out.push(`WORKOUT IN PROGRESS: ${act.title}, step ${act.idx + 1}, started ${new Date(act.startedAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' })}; logged so far: ${Object.entries(act.sets).map(([k, v]) => `${k}: ${v.filter((x) => x.done).map((x) => `${x.w}x${x.r}`).join(' ')}`).filter((x) => !x.endsWith(': ')).join('; ') || 'nothing yet'}`)
  return out.join('\n').slice(0, 23000)
}
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length
const weekdayIdx = (date: string) => WEEKDAYS.indexOf(weekdayOf(date))

/* ----------------------------------- chat ----------------------------------- */
const KEY = 'v2fit-coach'
const MAX_KEEP = 80
const load = (): CoachMsg[] => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
const save = (m: CoachMsg[]) => { try { localStorage.setItem(KEY, JSON.stringify(m.slice(-MAX_KEEP))) } catch { /* private mode */ } }
const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`

interface CoachState {
  msgs: CoachMsg[]
  open: boolean
  busy: boolean
  setOpen: (o: boolean) => void
  send: (text: string) => Promise<void>
  resolve: (msgId: string, propId: string, how: 'apply' | 'dismiss') => string | null
  clear: () => void
}

/** What the model is told about earlier turns: text, plus a line saying what happened to each proposal (it never sees raw tool calls). */
function history(msgs: CoachMsg[], person: Person): { role: 'user' | 'assistant'; content: string }[] {
  return msgs.filter((m) => !m.error).map((m) => ({
    role: m.role,
    content: m.content + (m.proposals?.length ? `\n[Proposed: ${m.proposals.map((p) => `${describe(person, p)} — ${p.status === 'open' ? 'not decided yet' : p.status}`).join('; ')}]` : ''),
  }))
}

export const useCoach = create<CoachState>((set, get) => ({
  msgs: load(),
  open: false,
  busy: false,
  setOpen: (open) => set({ open }),
  clear: () => { save([]); set({ msgs: [] }) },
  resolve: (msgId, propId, how) => {
    const person = useStore.getState().person ?? 'vikas'
    let err: string | null = null
    const msgs = get().msgs.map((m) => (m.id !== msgId ? m : { ...m, proposals: m.proposals?.map((p) => {
      if (p.id !== propId || p.status !== 'open') return p
      if (how === 'dismiss') return { ...p, status: 'dismissed' as const }
      err = apply(person, p)
      return err ? p : { ...p, status: 'applied' as const }
    }) }))
    save(msgs); set({ msgs })
    return err
  },
  send: async (text) => {
    const t = text.trim()
    if (!t || get().busy) return
    const person = useStore.getState().person ?? 'vikas'
    // Anything still undecided is treated as dismissed once you move on, so the coach never assumes it happened.
    const prev = get().msgs.map((m) => ({ ...m, proposals: m.proposals?.map((p) => (p.status === 'open' ? { ...p, status: 'dismissed' as const } : p)) }))
    const msgs = [...prev, { id: uid(), role: 'user' as const, content: t, at: Date.now() }]
    save(msgs); set({ msgs, busy: true })
    const fail = (message: string) => { const m = [...get().msgs, { id: uid(), role: 'assistant' as const, content: message, at: Date.now(), error: true }]; save(m); set({ msgs: m, busy: false }) }
    try {
      if (inClaude()) {
        const context = await buildContext(person)
        const transcript = history(msgs, person).map((h) => `${h.role === 'user' ? 'Vikas' : 'Coach'}: ${h.content}`).join('\n\n')
        const a = await askInClaude(transcript, context, catalog())
        const reply: CoachMsg = { id: uid(), role: 'assistant', content: a.text || (a.proposals.length ? 'Here is what I would change:' : '…'), at: Date.now(), proposals: a.proposals.map((p) => ({ id: p.id, tool: p.tool as ToolName, input: p.input, status: 'open' as const })) }
        const m = [...get().msgs, reply]; save(m); set({ msgs: m, busy: false })
        return
      }
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return fail('You are offline. The coach needs a connection; your workout logging still works.')
      if (!getCfg()) await syncNow()
      const cfg = getCfg()
      if (!cfg) return fail('The coach needs your sync key (Settings → Sync) so it can reach the server.')
      const context = await buildContext(person)
      const ctl = new AbortController(); const to = setTimeout(() => ctl.abort(), 60000)
      let r: Response
      try {
        r = await fetch(`${cfg.api}/api/coach`, { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.token}` }, body: JSON.stringify({ messages: history(msgs, person), context, catalog: catalog() }) })
      } finally { clearTimeout(to) }
      const j = (await r.json().catch(() => ({}))) as { text?: string; proposals?: { id: string; tool: ToolName; input: Record<string, unknown> }[]; error?: string }
      if (!r.ok) return fail(j.error ?? `The coach is unavailable (${r.status}).`)
      const reply: CoachMsg = { id: uid(), role: 'assistant', content: j.text ?? '…', at: Date.now(), proposals: (j.proposals ?? []).map((p) => ({ id: p.id, tool: p.tool, input: p.input, status: 'open' as const })) }
      const m = [...get().msgs, reply]; save(m); set({ msgs: m, busy: false })
    } catch (e) {
      const code = (e as { code?: string }).code
      if (inClaude()) return fail(code === 'rate_limited' ? 'Your Claude plan is rate-limited right now. Try again in a few minutes.' : code === 'not_granted' ? 'Allow the app to ask Claude when prompted, then send again.' : (e as Error).message || 'Claude could not answer that. Try again.')
      fail((e as Error).name === 'AbortError' ? 'The coach took too long to answer. Try again.' : 'Could not reach the coach. Check your connection and try again.')
    }
  },
}))

export interface CoachUsage { enabled: boolean; model: string | null; budget: number; spent: number; month: number; calls: number; todayCalls: number }
/** What the coach has cost so far (an estimate kept by the server), or null when it cannot be read. */
export async function fetchUsage(): Promise<CoachUsage | null> {
  try {
    const cfg = getCfg()
    if (!cfg || inClaude()) return null
    const r = await fetch(`${cfg.api}/api/coach/status`, { headers: { Authorization: `Bearer ${cfg.token}` } })
    return r.ok ? ((await r.json()) as CoachUsage) : null
  } catch { return null }
}
