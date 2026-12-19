import { beforeEach, describe, expect, it } from 'vitest'
import { apply, catalog, check, describe as say, type Proposal } from './coach'
import { useStore } from '../store'
import { PROGRAMS } from '../engine/program'

const P = (tool: Proposal['tool'], input: Record<string, unknown>): Proposal => ({ id: 'p', tool, input, status: 'open' })
const edited = () => useStore.getState().content.programs.vikas
const liftsOf = (day: 'mon' | 'tue') => edited()!.days[day].blocks.flatMap((b) => (b.type === 'lift' ? [b] : b.type === 'superset' ? b.items : []))

describe('coach: proposals', () => {
  beforeEach(() => { useStore.setState((s) => ({ ...s, content: { programs: {}, meals: {} }, contentAt: {} })) })
  const first = PROGRAMS.vikas.days.mon.blocks.find((b) => b.type === 'lift') as { ex: string }

  it('the catalog lists exercise ids the coach may use', () => {
    const c = catalog()
    expect(c).toContain(`${first.ex} = `)
    expect(c.split('\n').length).toBeGreaterThan(60)
  })
  it('rejects unknown sessions, exercises and values instead of changing the plan', () => {
    expect(check('vikas', P('swap_exercise', { day: 'xyz', from: first.ex, to: 'bike' }))).toMatch(/session/)
    expect(check('vikas', P('swap_exercise', { day: 'mon', from: first.ex, to: 'not-real' }))).toMatch(/library/)
    expect(check('vikas', P('swap_exercise', { day: 'mon', from: 'ghost', to: 'bike' }))).toMatch(/not in that session/)
    expect(check('vikas', P('set_split', { split: 'weird' }))).toBeTruthy()
    expect(apply('vikas', P('remove_exercise', { day: 'mon', ex: 'ghost' }))).toBeTruthy()
    expect(edited()).toBeUndefined()
  })
  it('swap, sets/reps, add and remove edit the plan', () => {
    expect(apply('vikas', P('swap_exercise', { day: 'mon', from: first.ex, to: 'lat-pulldown' }))).toBeNull()
    expect(liftsOf('mon').some((l) => l.ex === 'lat-pulldown')).toBe(true)
    expect(apply('vikas', P('set_sets_reps', { day: 'mon', ex: 'lat-pulldown', sets: 5, repsMin: 12, repsMax: 8 }))).toBeNull()
    const l = liftsOf('mon').find((x) => x.ex === 'lat-pulldown')!
    expect(l.sets).toBe(5); expect(l.reps).toEqual([8, 12])
    expect(apply('vikas', P('add_exercise', { day: 'mon', ex: 'bike', sets: 1, repsMin: 10, repsMax: 10 }))).toBeNull()
    expect(liftsOf('mon')[liftsOf('mon').length - 1].ex).toBe('bike')
    expect(apply('vikas', P('remove_exercise', { day: 'mon', ex: 'bike' }))).toBeNull()
    expect(liftsOf('mon').some((x) => x.ex === 'bike')).toBe(false)
  })
  it('settings tools write the profile', () => {
    apply('vikas', P('set_cardio_minutes', { minutes: 45 })); expect(useStore.getState().profiles.vikas.cardioDaily).toBe(45)
    apply('vikas', P('set_cardio_minutes', { minutes: 900 })); expect(useStore.getState().profiles.vikas.cardioDaily).toBe(120)
    apply('vikas', P('set_off_day', { day: 'sun' })); expect(useStore.getState().profiles.vikas.offDay).toBe('sun')
    apply('vikas', P('set_daily_core', { on: false })); expect(useStore.getState().profiles.vikas.dailyCore).toBe(false)
  })
  it('describes each change in plain words', () => {
    expect(say('vikas', P('set_cardio_minutes', { minutes: 20 }))).toBe('Daily cardio target → 20 min')
    expect(say('vikas', P('swap_exercise', { day: 'mon', from: first.ex, to: 'lat-pulldown' }))).toMatch(/swap .* → Lat Pulldown/)
  })
})
