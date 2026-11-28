import type { Block, Person, Profile } from '../types'

/** The daily Core & Abs session is stored as its own session log with this key, apart from the weekly program. */
export const CORE_KEY = 'core'
export const CORE_TITLE = 'Core & Abs'
export const CORE_MINUTES = 15

const L = (ex: string, sets: number, reps: [number, number], rest: number, note?: string, extra: { perSide?: boolean } = {}): Block => ({ type: 'lift', ex, sets, reps, rest, ...(note ? { note } : {}), ...extra })
const hold = (ex: string, sets: number, sec: number, rest: number, extra: { perSide?: boolean; note?: string } = {}): Block => ({ type: 'lift', ex, sets, hold: [sec, sec], rest, ...extra })

export interface CoreTemplate { id: string; focus: string; blocks: Block[] }
const dayNumber = (date: string) => Math.floor(Date.parse(date + 'T00:00:00Z') / 86_400_000)

/**
 * Four core sessions that rotate day by day, so the abs get lower, upper, oblique and deep-core work in turn.
 * Month 2 and 3 make the moves harder (longer holds, harder variations, an extra set on the first two moves).
 */
export function coreTemplates(month: number): CoreTemplate[] {
  const hard = month >= 2, top = month >= 3 ? 4 : 3
  const plank = hold('plank', 3, month >= 3 ? 60 : hard ? 50 : 40, 45, { note: 'Squeeze glutes, ribs down' })
  return [
    { id: 'lower', focus: 'Lower abs', blocks: [
      hard ? L('hanging-leg-raise', top, [10, 15], 60, 'Bent knees to straight legs as you get stronger') : L('hanging-knee-raise', top, [12, 15], 60, 'Curl the pelvis up, don’t swing'),
      L('reverse-crunch', 3, [12, 15], 45, 'Lift the hips, slow on the way down'),
      L('crunch-machine', 3, [12, 15], 60, 'Ribs to hips, round the spine'),
      hold('flutter-kicks', 3, hard ? 40 : 30, 30, { note: 'Lower back stays down' }),
      plank,
    ] },
    { id: 'machine', focus: 'Machine & weighted', blocks: [
      L('crunch-machine', top, [10, 15], 60, 'Add weight when 15 reps feel easy'),
      L('cable-crunch', 3, [12, 15], 60, 'Hips still, curl the ribs to the pelvis'),
      L('decline-sit-up', 3, [10, 15], 60, 'Curl up, do not throw yourself'),
      hard ? L('v-up', 3, [8, 12], 45, 'Reach for your toes, lower slowly') : L('weighted-crunch', 3, [12, 15], 45, 'Plate on the chest'),
      hold('hollow-hold', 3, hard ? 30 : 20, 30, { note: 'Bend the knees if your back arches' }),
    ] },
    { id: 'obliques', focus: 'Obliques & waist', blocks: [
      L('cable-woodchop', top, [10, 12], 45, 'Turn the torso, not the arms', { perSide: true }),
      L('russian-twist', 3, [16, 20], 45, 'Each side counts as one rep. Plate optional.'),
      L('bicycle-crunch', 3, [16, 20], 45, 'Slow pedal, rotate the ribs'),
      L('db-side-bend', 3, [12, 15], 45, 'Bend straight sideways', { perSide: true }),
      hold('side-plank', 2, month >= 3 ? 40 : 30, 30, { perSide: true, note: 'Each side' }),
    ] },
    { id: 'deep', focus: 'Deep core & stability', blocks: [
      hard ? L('ab-wheel-rollout', top, [8, 12], 60, 'From the knees. Stop before your lower back sags.') : L('dead-bug', top, [10, 10], 45, 'Slow. Press the lower back into the floor.'),
      L('pallof-press', 3, [10, 12], 45, 'Resist the twist', { perSide: true }),
      L('bird-dog', 3, [10, 10], 45, 'Hold the reach for a second'),
      hold('mountain-climber', 3, hard ? 40 : 30, 30, { note: 'Hips low, steady pace' }),
      plank,
    ] },
  ]
}

/** Today's core session: one of the four, picked from the date so it never repeats two days in a row. */
export function coreFor(month: number, date: string): CoreTemplate {
  const t = coreTemplates(month)
  return t[((dayNumber(date) % t.length) + t.length) % t.length]
}

export const DEFAULT_CARDIO_MIN = 30
export const coreOn = (person: Person, p: Pick<Profile, 'dailyCore'>) => p.dailyCore ?? person === 'vikas'
export const cardioTarget = (person: Person, p: Pick<Profile, 'cardioDaily'>) => p.cardioDaily ?? (person === 'vikas' ? DEFAULT_CARDIO_MIN : 0)
