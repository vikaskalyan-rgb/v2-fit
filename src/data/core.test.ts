import { describe, expect, it } from 'vitest'
import { coreFor, coreTemplates, cardioTarget, coreOn } from './core'
import { resolveCore } from '../engine/program'
import { EX } from './exercises'

describe('daily core session', () => {
  it('has four templates of five moves; every move exists and trains the abs or obliques', () => {
    for (const month of [1, 2, 3]) {
      const t = coreTemplates(month)
      expect(t).toHaveLength(4)
      for (const tpl of t) {
        expect(tpl.blocks).toHaveLength(5)
        for (const b of tpl.blocks) {
          if (b.type !== 'lift') throw new Error('core blocks are lifts')
          expect(EX[b.ex], b.ex).toBeTruthy()
          expect([...EX[b.ex].muscles.primary, ...EX[b.ex].muscles.secondary].some((m) => m === 'abs' || m === 'obliques'), b.ex).toBe(true)
        }
      }
    }
  })
  it('includes the crunch machine and uses at least 15 different moves across the rotation', () => {
    const ids = new Set(coreTemplates(1).flatMap((t) => t.blocks.map((b) => (b.type === 'lift' ? b.ex : ''))))
    expect(ids.has('crunch-machine')).toBe(true)
    expect(ids.size).toBeGreaterThanOrEqual(15)
  })
  it('rotates day by day and never repeats on consecutive days', () => {
    const days = ['2026-11-28', '2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']
    const f = days.map((d) => coreFor(1, d).id)
    for (let i = 1; i < f.length; i++) expect(f[i]).not.toBe(f[i - 1])
    expect(new Set(f.slice(0, 4)).size).toBe(4)
  })
  it('resolves into five steps and gets harder after month 1', () => {
    const m1 = resolveCore(2, '2026-11-28'), m2 = resolveCore(6, '2026-11-28')
    expect(m1.steps).toHaveLength(5); expect(m1.def.kind).toBe('core')
    expect(JSON.stringify(m1.steps.map((s) => s.ex))).not.toBe(JSON.stringify(m2.steps.map((s) => s.ex)))
  })
  it('defaults: on for Vikas with 30 min cardio, overridable', () => {
    expect(coreOn('vikas', {})).toBe(true); expect(coreOn('vikas', { dailyCore: false })).toBe(false)
    expect(cardioTarget('vikas', {})).toBe(30); expect(cardioTarget('vikas', { cardioDaily: 45 })).toBe(45)
  })
})

import { BODYPART_PROGRAMS, basePlan, DEFAULT_PROGRAMS, PROGRAMS } from '../engine/program'
import { programOk } from '../lib/content'
import { resolveSession } from '../engine/program'

describe('body-part split', () => {
  const bp = BODYPART_PROGRAMS.vikas
  it('passes the shape check and every exercise exists', () => {
    expect(programOk(bp)).toBe(true)
    for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const)
      for (const b of bp.days[d].blocks) for (const e of ('ex' in b ? [(b as { ex: string }).ex] : [])) expect(EX[e], e).toBeTruthy()
  })
  it('gives biceps and triceps their own days', () => {
    expect(bp.days.fri.title).toMatch(/Biceps/); expect(bp.days.sat.title).toMatch(/Triceps/); expect(bp.days.mon.title).toMatch(/Chest/)
  })
  it('basePlan picks by split, default hybrid', () => {
    expect(basePlan('vikas')).toBe(DEFAULT_PROGRAMS.vikas)
    expect(basePlan('vikas', 'bodypart')).toBe(bp)
  })
  it('resolves for months 1-3 without throwing', () => {
    const keep = PROGRAMS.vikas
    PROGRAMS.vikas = bp
    try {
      for (const w of [1, 5, 9]) for (const d of ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const) {
        const r = resolveSession('vikas', w, d)
        expect(r.steps.length, `${w} ${d}`).toBeGreaterThan(0)
        for (const st of r.steps) if (st.kind !== 'mobility') expect(EX[st.ex], st.ex).toBeTruthy()
      }
      expect(resolveSession('vikas', 1, 'fri').def.title).toMatch(/Biceps/)
    } finally { PROGRAMS.vikas = keep }
  })
})
