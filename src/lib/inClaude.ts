import { TOOLS, SYSTEM } from './coachSpec'

/** True when the app runs as a Claude artifact: there the page can ask Claude directly, on the viewer's own plan. */
type Sample = ((input: string, opts?: Record<string, unknown>) => Promise<{ text: string }>) & Record<string, unknown>
export const inClaude = () => typeof (globalThis as { claude?: { use?: unknown } }).claude?.use === 'function'

export interface Asked { text: string; proposals: { id: string; tool: string; input: Record<string, unknown> }[] }

export async function askInClaude(transcript: string, context: string, catalog: string): Promise<Asked> {
  const claude = (globalThis as unknown as { claude: { use: (n: string) => Promise<unknown> } }).claude
  const sample = (await claude.use('sample')) as Sample | null
  if (!sample) throw new Error('Claude is not available in this view. Open the app from your Claude artifacts list.')
  const proposals: Asked['proposals'] = []
  const tools = TOOLS.map((t) => ({
    name: t.name, description: t.description, inputSchema: t.input_schema,
    execute: async (input: Record<string, unknown>) => {
      if (proposals.length >= 4) return 'Limit reached: at most 4 proposals per reply.'
      proposals.push({ id: `${t.name}-${Date.now().toString(36)}${proposals.length}`, tool: t.name, input })
      return 'Queued. Vikas will see a card and tap Apply; nothing has changed yet. Describe the change in one line of text.'
    },
  }))
  const prompt = `${SYSTEM}\n\nEXERCISE CATALOG (id = name):\n${catalog}\n\nCONTEXT (live data from the app, right now):\n${context || '(none)'}\n\nCONVERSATION SO FAR (oldest first; reply to the last message from Vikas):\n${transcript}`
  const r = await sample(prompt, { tools, cache: false, modelTier: 'complex' })
  return { text: (r.text ?? '').trim(), proposals }
}
