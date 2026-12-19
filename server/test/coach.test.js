import test from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.js'
import { createCoach, TOOL_NAMES } from '../src/coach.js'

const KEY = 'k'.repeat(32)
const join = async (s) => (await s.call('POST', '/api/open', { body: { key: KEY, label: 'phone' } })).body.token
const reply = (content, status = 200, extra = {}) => async () => new Response(JSON.stringify({ content, usage: { input_tokens: 10, output_tokens: 5 }, ...extra }), { status })

test('coach: needs auth, and says so when no key is configured', async () => {
  const s = await startServer({ sharedKey: KEY, openLimit: 1000, coach: createCoach({ apiKey: '' }) })
  try {
    assert.equal((await s.call('POST', '/api/coach', { body: { messages: [{ role: 'user', content: 'hi' }] } })).status, 401)
    const t = await join(s)
    const r = await s.call('POST', '/api/coach', { token: t, body: { messages: [{ role: 'user', content: 'hi' }] } })
    assert.equal(r.status, 503); assert.match(r.body.error, /ANTHROPIC_API_KEY/)
    assert.equal((await s.call('GET', '/api/coach/status', { token: t })).body.enabled, false)
  } finally { await s.close() }
})

test('coach: sends key + context to Anthropic, returns text and only known tool proposals', async () => {
  let seen
  const fetch = async (url, init) => { seen = { url, init, body: JSON.parse(init.body) }; return reply([
    { type: 'text', text: 'Swap it.' },
    { type: 'tool_use', id: 't1', name: 'swap_exercise', input: { day: 'mon', from: 'a', to: 'b' } },
    { type: 'tool_use', id: 't2', name: 'rm_rf', input: {} },
  ])() }
  const s = await startServer({ sharedKey: KEY, openLimit: 1000, coach: createCoach({ apiKey: 'sk-test', fetch }) })
  try {
    const t = await join(s)
    const r = await s.call('POST', '/api/coach', { token: t, body: { messages: [{ role: 'user', content: 'x' }], context: 'TODAY: Upper A', catalog: 'a = A\nb = B' } })
    assert.equal(r.status, 200)
    assert.equal(r.body.text, 'Swap it.')
    assert.deepEqual(r.body.proposals.map((p) => p.tool), ['swap_exercise'])
    assert.ok(TOOL_NAMES.has('set_split'))
    assert.equal(seen.url, 'https://api.anthropic.com/v1/messages')
    assert.equal(seen.init.headers['x-api-key'], 'sk-test')
    assert.ok(seen.body.system.some((b) => b.text.includes('TODAY: Upper A')))
    assert.ok(seen.body.system.some((b) => b.text.includes('a = A') && b.cache_control))
    assert.equal((await s.call('GET', '/api/coach/status', { token: t })).body.enabled, true)
  } finally { await s.close() }
})

test('coach: messages are cleaned (alternating roles, ends on user) and errors are friendly', async () => {
  let body
  const fetch = async (_u, init) => { body = JSON.parse(init.body); return reply([{ type: 'text', text: 'ok' }])() }
  const c = createCoach({ apiKey: 'k', fetch })
  await c.chat('h', { messages: [{ role: 'assistant', content: 'old' }, { role: 'user', content: 'a' }, { role: 'user', content: 'b' }] })
  assert.deepEqual(body.messages.map((m) => m.role), ['user']); assert.match(body.messages[0].content, /a\n\nb/)
  await assert.rejects(() => c.chat('h', { messages: [{ role: 'assistant', content: 'x' }] }), /No message|last message/)
  const bad = createCoach({ apiKey: 'k', fetch: reply([], 401, { error: { message: 'x' } }) })
  await assert.rejects(() => bad.chat('h', { messages: [{ role: 'user', content: 'x' }] }), /rejected/)
  const broke = createCoach({ apiKey: 'k', fetch: async () => new Response(JSON.stringify({ error: { message: 'Your credit balance is too low' } }), { status: 400 }) })
  await assert.rejects(() => broke.chat('h', { messages: [{ role: 'user', content: 'x' }] }), /credit/)
})

test('coach: daily cap per household', async () => {
  const c = createCoach({ apiKey: 'k', dailyMax: 2, fetch: reply([{ type: 'text', text: 'ok' }]) })
  const m = { messages: [{ role: 'user', content: 'x' }] }
  await c.chat('h', m); await c.chat('h', m)
  await assert.rejects(() => c.chat('h', m), /Daily coach limit/)
  await c.chat('other', m)
})

test('coach: counts usage and reports an estimated spend against the budget', async () => {
  const fetch = async () => reply([{ type: 'text', text: 'ok' }], 200, { usage: { input_tokens: 1000000, output_tokens: 100000 } })()
  const s = await startServer({ sharedKey: KEY, openLimit: 1000, coach: createCoach({ apiKey: 'sk-test', model: 'claude-sonnet-5-5', fetch }), env: { COACH_BUDGET_USD: '10' } })
  try {
    const t = await join(s)
    const before = (await s.call('GET', '/api/coach/status', { token: t })).body
    assert.equal(before.spent, 0); assert.equal(before.budget, 10); assert.equal(before.calls, 0)
    await s.call('POST', '/api/coach', { token: t, body: { messages: [{ role: 'user', content: 'hi' }] } })
    const after = (await s.call('GET', '/api/coach/status', { token: t })).body
    assert.equal(after.calls, 1); assert.equal(after.todayCalls, 1)
    assert.ok(Math.abs(after.spent - 4.5) < 0.01, `spent ${after.spent}`) // 1M in x $3 + 0.1M out x $15
  } finally { await s.close() }
})
