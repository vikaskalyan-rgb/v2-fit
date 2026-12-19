/* Copied from server/src/coach.js so the in-Claude build can coach without the server. Keep in sync. */
const DAY: Record<string, unknown> = { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], description: 'Program session key (the weekday the session is listed under in the plan).' }

export const TOOLS: { name: string; description: string; input_schema: Record<string, unknown> }[] = [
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

