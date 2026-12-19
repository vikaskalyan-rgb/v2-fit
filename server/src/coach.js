// AI coach: a thin, authenticated proxy to the Anthropic Messages API.
//
// The key lives only in the server environment (ANTHROPIC_API_KEY); the phone never sees it. The model can answer in text and may
// *propose* plan changes through tools. Nothing is applied here: proposals go back to the phone, which shows an Apply button.
const API = 'https://api.anthropic.com/v1/messages'
const MAX_MESSAGES = 30
const MAX_CHARS = 6000
const MAX_CONTEXT = 24000
const MAX_CATALOG = 16000

export class CoachError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

const DAY = { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], description: 'Program session key (the weekday the session is listed under in the plan).' }

export const TOOLS = [
  {
    name: 'swap_exercise',
    description: 'Replace one exercise with another in a session of the plan, keeping sets, reps and rest. Use exercise ids from the catalog.',
    input_schema: { type: 'object', properties: { day: DAY, from: { type: 'string', description: 'Exercise id currently in the session' }, to: { type: 'string', description: 'Exercise id to use instead' } }, required: ['day', 'from', 'to'] },
  },
  {
    name: 'set_sets_reps',
    description: 'Change the number of sets and/or the rep range of one lift in a session.',
    input_schema: { type: 'object', properties: { day: DAY, ex: { type: 'string' }, sets: { type: 'integer', minimum: 1, maximum: 8 }, repsMin: { type: 'integer', minimum: 1, maximum: 40 }, repsMax: { type: 'integer', minimum: 1, maximum: 40 } }, required: ['day', 'ex'] },
  },
  {
    name: 'add_exercise',
    description: 'Add a lift to the end of a session.',
    input_schema: { type: 'object', properties: { day: DAY, ex: { type: 'string' }, sets: { type: 'integer', minimum: 1, maximum: 8 }, repsMin: { type: 'integer', minimum: 1, maximum: 40 }, repsMax: { type: 'integer', minimum: 1, maximum: 40 }, restSec: { type: 'integer', minimum: 20, maximum: 300 } }, required: ['day', 'ex', 'sets', 'repsMin', 'repsMax'] },
  },
  {
    name: 'remove_exercise',
    description: 'Remove a lift from a session.',
    input_schema: { type: 'object', properties: { day: DAY, ex: { type: 'string' } }, required: ['day', 'ex'] },
  },
  {
    name: 'set_split',
    description: 'Switch the training split. "hybrid" = Upper/Lower and Push/Pull (each muscle twice a week). "bodypart" = one muscle a day. This resets the person\'s manual plan edits.',
    input_schema: { type: 'object', properties: { split: { type: 'string', enum: ['hybrid', 'bodypart'] } }, required: ['split'] },
  },
  {
    name: 'set_off_day',
    description: 'Set the weekly rest day (sessions re-flow around it), or "none" for no fixed day off.',
    input_schema: { type: 'object', properties: { day: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun', 'none'] } }, required: ['day'] },
  },
  {
    name: 'set_cardio_minutes',
    description: 'Set the daily cardio target in minutes.',
    input_schema: { type: 'object', properties: { minutes: { type: 'integer', minimum: 0, maximum: 120 } }, required: ['minutes'] },
  },
  {
    name: 'set_daily_core',
    description: 'Turn the separate daily Core & Abs session on or off.',
    input_schema: { type: 'object', properties: { on: { type: 'boolean' } }, required: ['on'] },
  },
]
export const TOOL_NAMES = new Set(TOOLS.map((t) => t.name))

export const SYSTEM = `You are the personal AI fitness coach inside V² Fit, a private workout app used by one person (Vikas, a lean-bulk lifter who also does daily cardio). You are his gym companion and motivator.

How to behave
- Talk like a sharp, warm, direct coach. Short messages, plain words. No lectures. A little humour is fine. Never invent data: if something is not in the context below, say you don't have it.
- Ground every recommendation in the CONTEXT block (today's session, this week, the last weeks of logged sets, bodyweight trend, PRs, current plan). Quote real numbers from it.
- You only coach training: workouts, progression, recovery, cardio, bodyweight trend, motivation. Diet tracking was removed from the app; give general food advice only if asked, briefly, and never prescribe medical diets.
- You are not a doctor. For pain beyond normal soreness, dizziness, chest symptoms or injury, tell him to stop and see a professional.
- Progression: add weight or reps only when the last logged sets were completed at the top of the rep range with reps in reserve. Do not jump loads by more than ~5%. Respect his deload and week-type (Learn/Build/Push/Prove) shown in the context.
- Changing the app: use the tools to PROPOSE edits to the plan. He sees each proposal as a card and taps Apply, so describe the change in one line of text too. Propose only what he asked for or what you clearly justify; at most 4 tools per reply. Use only exercise ids from the catalog and only session keys that exist in the plan. If you are unsure of an id, ask instead of guessing.
- Today's workout: the plan lists sessions under program keys (mon..sat). With a weekly day off, sessions move to other calendar days; the context says which session is on which date.
- Keep replies under ~180 words unless he asks for a detailed plan.`

function cleanMessages(raw) {
  if (!Array.isArray(raw) || !raw.length) throw new CoachError(400, 'No message')
  const msgs = raw.slice(-MAX_MESSAGES).map((m) => ({ role: m?.role === 'assistant' ? 'assistant' : 'user', content: String(m?.content ?? '').slice(0, MAX_CHARS) })).filter((m) => m.content.trim())
  while (msgs.length && msgs[0].role !== 'user') msgs.shift()
  const out = []
  for (const m of msgs) { // the API needs strictly alternating roles
    const last = out[out.length - 1]
    if (last && last.role === m.role) last.content += `\n\n${m.content}`
    else out.push({ ...m })
  }
  if (!out.length || out[out.length - 1].role !== 'user') throw new CoachError(400, 'The last message must be from you')
  return out
}

/**
 * @param {{ apiKey?: string, model?: string, fetch?: typeof fetch, dailyMax?: number }} opts
 */
/** Rough $ per million tokens (input, output). Estimates only: override with COACH_PRICE_IN / COACH_PRICE_OUT. */
export function prices(model, env = {}) {
  const inn = Number(env.COACH_PRICE_IN), out = Number(env.COACH_PRICE_OUT)
  if (inn > 0 && out > 0) return { in: inn, out }
  return /haiku/i.test(model) ? { in: 1, out: 5 } : { in: 3, out: 15 }
}
export const costUsd = (model, usage, env) => { const p = prices(model, env); return ((usage?.in ?? 0) * p.in + (usage?.out ?? 0) * p.out) / 1e6 }

export function createCoach(opts = {}) {
  const apiKey = opts.apiKey ?? ''
  const model = opts.model || 'claude-sonnet-5-5'
  const f = opts.fetch ?? globalThis.fetch
  const dailyMax = opts.dailyMax ?? 150
  const used = new Map()
  const today = () => new Date().toISOString().slice(0, 10)
  return {
    enabled: !!apiKey,
    model,
    async chat(householdId, body) {
      if (!apiKey) throw new CoachError(503, 'The coach is not set up yet: add ANTHROPIC_API_KEY on the server.')
      const messages = cleanMessages(body?.messages)
      const context = String(body?.context ?? '').slice(0, MAX_CONTEXT)
      const catalog = String(body?.catalog ?? '').slice(0, MAX_CATALOG)
      const k = `${householdId}|${today()}`
      const n = used.get(k) ?? 0
      if (n >= dailyMax) throw new CoachError(429, `Daily coach limit reached (${dailyMax} messages). It resets tomorrow.`)
      used.set(k, n + 1)
      for (const key of used.keys()) if (!key.endsWith(today())) used.delete(key)
      const system = [
        { type: 'text', text: SYSTEM },
        ...(catalog ? [{ type: 'text', text: `EXERCISE CATALOG (id = name):\n${catalog}`, cache_control: { type: 'ephemeral' } }] : []),
        { type: 'text', text: `CONTEXT (live data from the app, right now):\n${context || '(none)'}` },
      ]
      let r
      try {
        r = await f(API, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
          body: JSON.stringify({ model, max_tokens: 1200, system, messages, tools: TOOLS }),
          signal: AbortSignal.timeout(55000),
        })
      } catch { throw new CoachError(504, 'The coach took too long to answer. Try again.') }
      const j = await r.json().catch(() => ({}))
      if (!r.ok) {
        const msg = String(j?.error?.message ?? '')
        if (r.status === 401 || r.status === 403) throw new CoachError(502, 'The server\'s Anthropic key was rejected. Check ANTHROPIC_API_KEY.')
        if (/credit balance/i.test(msg)) throw new CoachError(402, 'Out of Anthropic API credit. Add credit at console.anthropic.com.')
        if (r.status === 429 || r.status === 529 || r.status >= 500) throw new CoachError(503, 'The coach is busy right now. Try again in a moment.')
        throw new CoachError(502, 'The coach could not answer that.')
      }
      const text = (j.content ?? []).filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim()
      const proposals = (j.content ?? []).filter((b) => b.type === 'tool_use' && TOOL_NAMES.has(b.name)).slice(0, 4).map((b) => ({ id: String(b.id), tool: b.name, input: b.input ?? {} }))
      return { text: text || (proposals.length ? 'Here is what I would change:' : '…'), proposals, usage: { in: Math.round((j.usage?.input_tokens ?? 0) + 1.25 * (j.usage?.cache_creation_input_tokens ?? 0) + 0.1 * (j.usage?.cache_read_input_tokens ?? 0)), out: j.usage?.output_tokens ?? 0 } }
    },
  }
}
