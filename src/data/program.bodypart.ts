import type { Block, Lift, ProgramDef } from '../types'

/**
 * VIKAS, body-part split: one muscle per day. Chest, Back, Legs, Shoulders, Biceps, Triceps, then Sunday rest.
 * (With Friday off, Biceps moves to Saturday and Triceps to Sunday. The schedule engine does that on its own.)
 * Each muscle is trained once a week, so each session has more sets for its muscle than the Upper/Lower plan does.
 */
const L = (ex: string, sets: number, reps: [number, number], rest: number, extra: Partial<Lift> = {}): Block => ({ type: 'lift', ex, sets, reps, rest, ...extra })
const star = { star: true }

const finder = (ex: string): Block => ({ type: 'lift', ex, sets: 3, reps: [10, 10], rest: 75, note: '2–3 light sets × 10 at RIR 4–5. The third set is optional. Log every weight.' })

export const bodypartProgram: ProgramDef = {
  person: 'vikas',
  why: [
    'One muscle per day: chest day, back day, leg day, shoulder day, then biceps and triceps on their own days.',
    'Each muscle gets one big session a week, so every muscle has more sets in that session and more days to recover.',
    'Biceps and triceps get their own day, but they are also worked on chest, back and shoulder days. Do not skip those days.',
    'Abs and cardio are separate every day, so none of these sessions has abs in it.',
  ],
  days: {
    mon: { key: 'chest', title: 'Chest', subtitle: 'Chest day', minutes: 55, kind: 'upper', blocks: [
      L('bb-bench-press', 4, [6, 8], 150, star),
      L('incline-db-press', 3, [8, 12], 120, star),
      L('machine-chest-press', 3, [8, 12], 90),
      L('pec-deck', 3, [12, 15], 60, { note: 'Pec deck or cable fly' }),
      L('cable-fly', 2, [12, 15], 60),
      L('assisted-dips', 2, [8, 12], 90, { note: 'Lean forward to keep it on the chest' }),
    ] },
    tue: { key: 'back', title: 'Back', subtitle: 'Back day', minutes: 60, kind: 'upper', blocks: [
      L('assisted-pull-up', 4, [6, 10], 120, { ...star, note: 'Track the assistance kg; less is better.' }),
      L('lat-pulldown', 3, [8, 10], 120, { note: 'Wide, overhand grip' }),
      L('chest-supported-row', 3, [8, 10], 120, { ...star, note: 'Machine or incline dumbbells' }),
      L('seated-cable-row', 3, [10, 12], 90),
      L('single-arm-db-row', 3, [10, 12], 60, { perSide: true }),
      L('face-pull', 2, [12, 15], 60),
    ] },
    wed: { key: 'legs', title: 'Legs', subtitle: 'Leg day', minutes: 70, kind: 'lower', blocks: [
      L('back-squat', 4, [6, 8], 150, { ...star, gate: { flag: 'squatApproved', label: 'Trainer approved my squat form', use: { ex: 'goblet-squat', reps: [10, 12], note: 'Goblet squat while you learn. Switch to the barbell squat once a trainer approves your form.' } } }),
      L('bb-romanian-deadlift', 3, [8, 10], 120, star),
      L('leg-press', 3, [10, 12], 120),
      L('lying-leg-curl', 3, [10, 12], 90),
      L('leg-extension', 2, [12, 15], 60),
      L('standing-calf-raise', 4, [10, 15], 60),
    ] },
    thu: { key: 'shoulders', title: 'Shoulders', subtitle: 'Shoulder day', minutes: 55, kind: 'upper', blocks: [
      L('seated-db-shoulder-press', 4, [8, 10], 120, star),
      L('machine-shoulder-press', 3, [10, 12], 90),
      L('cable-lateral-raise', 3, [12, 15], 45, { ...star, perSide: true }),
      L('db-lateral-raise', 3, [12, 15], 60),
      L('reverse-pec-deck', 3, [12, 15], 60),
      L('face-pull', 2, [12, 15], 60),
    ] },
    fri: { key: 'biceps', title: 'Biceps', subtitle: 'Biceps day', minutes: 45, kind: 'upper', blocks: [
      L('ez-bar-curl', 4, [8, 12], 75, star),
      L('incline-db-curl', 3, [10, 12], 60),
      L('hammer-curl', 3, [10, 12], 60),
      L('cable-curl', 3, [10, 15], 45),
      L('db-curl', 2, [12, 15], 45, { note: 'Lighter, slow lowering' }),
    ] },
    sat: { key: 'triceps', title: 'Triceps', subtitle: 'Triceps day', minutes: 45, kind: 'upper', blocks: [
      L('close-grip-bench-press', 4, [8, 10], 120, star),
      L('overhead-cable-triceps-extension', 3, [10, 15], 60, star),
      L('cable-triceps-pushdown', 3, [10, 15], 60),
      L('ez-bar-skull-crusher', 3, [10, 12], 75),
      L('assisted-dips', 2, [8, 12], 90, { note: 'Stay upright to keep it on the triceps' }),
    ] },
    sun: { key: 'rest', title: 'Rest', minutes: 0, kind: 'rest', note: 'Rest day. Eat well, sleep well. Abs and cardio still happen.', blocks: [] },
  },
  months: {
    2: {
      note: 'Month 2 swaps',
      swap: {
        'incline-db-press': { ex: 'incline-smith-press' },
        'lat-pulldown': { ex: 'neutral-grip-pulldown', note: 'Neutral grip' },
        'seated-cable-row': { ex: 't-bar-row' },
        'machine-chest-press': { ex: 'flat-db-press' },
        'pec-deck': { ex: 'low-to-high-cable-fly', note: undefined },
        'db-curl': { ex: 'cable-curl' },
        'machine-shoulder-press': { ex: 'arnold-press' },
      },
    },
    3: {
      note: 'Month 3: heavier squat and bench, deadlift added. Everything else returns to the Month 1 exercises at heavier loads.',
      swap: {
        'back-squat': { sets: 4, reps: [5, 6] },
        'bb-bench-press': { sets: 4, reps: [5, 7] },
        'bb-romanian-deadlift': { sets: 2, reps: [8, 10] },
      },
      prepend: { wed: [L('trap-bar-deadlift', 3, [5, 5], 150, { note: 'Trap-bar or conventional deadlift' })] },
    },
  },
  day0: [
    finder('goblet-squat'), finder('machine-chest-press'), finder('lat-pulldown'), finder('seated-cable-row'),
    finder('db-romanian-deadlift'), finder('seated-db-shoulder-press'), finder('db-lateral-raise'),
    { type: 'lift', ex: 'plank', sets: 2, hold: [30, 30], rest: 45 },
    { type: 'lift', ex: 'bb-bench-press', sets: 2, reps: [10, 10], rest: 90, note: 'Empty bar only, with a spotter or trainer present.' },
  ],
  milestones: [
    { id: 'pullup-1', label: 'First unassisted pull-up' },
    { id: 'pullup-10', label: '10 strict pull-ups' },
    { id: 'bench-bw5', label: 'Bench bodyweight × 5' },
    { id: 'squat-125', label: 'Squat 1.25× bodyweight × 5' },
    { id: 'streak-12', label: '12-week streak' },
  ],
}
