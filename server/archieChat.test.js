import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runChat, MAX_STEPS, FALLBACK_REPLY, TURN_BUDGET_MS } from './archieChat.js'
import { OpenAICompatProvider } from './providers/openaiCompat.js'

// Fake OpenAI client: returns queued responses (or throws queued errors) and records requests.
function fakeClient(queue) {
  const requests = []
  return {
    requests,
    chat: { completions: { create: async req => {
      requests.push(structuredClone(req))
      const next = queue.shift()
      if (typeof next === 'function') return next(req)
      if (next instanceof Error) throw next
      return next
    } } }
  }
}
const toolCallMsg = (id, name, args) => ({ choices: [{ message: { role: 'assistant', content: null,
  tool_calls: [{ id, type: 'function', function: { name, arguments: args } }] } }] })
const textMsg = text => ({ choices: [{ message: { role: 'assistant', content: text } }] })
const statusError = status => Object.assign(new Error(`status ${status}`), { status })

test('tool results are paired by call id and history keeps only text turns', async () => {
  const client = fakeClient([toolCallMsg('call_1', 'searchAlleGroningers', '{"q":"Jan Mulder"}'), textMsg('Gevonden: https://x')])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm1', client })
  const out = await runChat({
    provider, tools: [{ type: 'function', function: { name: 'searchAlleGroningers' } }],
    executeTool: async (name, args) => ({ name, args, records: [1] }),
    systemInstruction: 'sys', history: [], message: 'Zoek Jan Mulder'
  })
  const second = client.requests[1].messages
  assert.equal(second[2].tool_calls[0].id, 'call_1')
  assert.deepEqual(second[3], { role: 'tool', tool_call_id: 'call_1', content: JSON.stringify({ name: 'searchAlleGroningers', args: { q: 'Jan Mulder' }, records: [1] }) })
  assert.equal(out.reply, 'Gevonden: https://x')
  assert.deepEqual(out.history, [{ role: 'user', content: 'Zoek Jan Mulder' }, { role: 'assistant', content: 'Gevonden: https://x' }])

  // Second turn replays history as content-bearing messages.
  client.requests.length = 0
  const queue = [textMsg('Archiefnummer 123')]
  provider.client = fakeClient(queue)
  const out2 = await runChat({ provider, tools: [], executeTool: async () => ({}), systemInstruction: 'sys', history: out.history, message: 'En het nummer?' })
  const msgs = provider.client.requests[0].messages
  assert.ok(msgs.every(m => typeof m.content === 'string' && m.content.length > 0))
  assert.equal(out2.history.length, 4)
})

test('bad tool JSON and throwing tools go back to the model as errors', async () => {
  const client = fakeClient([
    { choices: [{ message: { role: 'assistant', content: null, tool_calls: [
      { id: 'a', type: 'function', function: { name: 't', arguments: '{bad' } },
      { id: 'b', type: 'function', function: { name: 't', arguments: '{}' } }] } }] },
    textMsg('ok')
  ])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm1', client })
  const out = await runChat({ provider, tools: [{}], executeTool: async () => { throw new Error('boom') }, systemInstruction: 's', message: 'q' })
  const toolMsgs = client.requests[1].messages.filter(m => m.role === 'tool')
  assert.match(toolMsgs[0].content, /Invalid JSON/)
  assert.match(toolMsgs[1].content, /boom/)
  assert.equal(out.reply, 'ok')
})

test('loop stops after MAX_STEPS with tool_choice none on the last step', async () => {
  const queue = Array.from({ length: MAX_STEPS }, (_, i) => i < MAX_STEPS - 1 ? toolCallMsg(`c${i}`, 't', '{}') : textMsg('klaar'))
  const client = fakeClient(queue)
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm1', client })
  const out = await runChat({ provider, tools: [{}], executeTool: async () => ({}), systemInstruction: 's', message: 'q' })
  assert.equal(client.requests.length, MAX_STEPS)
  assert.equal(client.requests.at(-1).tool_choice, 'none')
  assert.equal(out.reply, 'klaar')
})

test('provider falls back on 429, empty choices, 404 and network errors, not on 401', async () => {
  const netErr = Object.assign(new Error('timeout'), { status: undefined })
  const client = fakeClient([statusError(429), { error: { message: 'upstream' } }, statusError(404), netErr, textMsg('hoi')])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'a,b,c,d,e', client })
  const res = await provider.chat([{ role: 'user', content: 'x' }])
  assert.equal(res.model, 'e')
  assert.deepEqual(client.requests.map(r => r.model), ['a', 'b', 'c', 'd', 'e'])

  const bad = new OpenAICompatProvider('openrouter', 'k', { models: 'a,b', client: fakeClient([statusError(401)]) })
  await assert.rejects(bad.chat([{ role: 'user', content: 'x' }]), /401/)
})

test('a tool call written as text becomes the fallback reply and is not stored in history', async () => {
  const client = fakeClient([textMsg('<tool_call><function=searchAlleGroningers><parameter=q>Mulder')])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm', client })
  const out = await runChat({ provider, tools: [{}], executeTool: async () => ({}), systemInstruction: 's', history: [], message: 'q' })
  assert.equal(out.reply, FALLBACK_REPLY)
  assert.deepEqual(out.history, [])
})

test('identical repeated tool calls are not executed twice', async () => {
  let runs = 0
  const client = fakeClient([toolCallMsg('a', 't', '{"q":1}'), toolCallMsg('b', 't', '{"q":1}'), textMsg('ok')])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm', client })
  const out = await runChat({ provider, tools: [{}], executeTool: async () => { runs++; return {} }, systemInstruction: 's', message: 'q' })
  assert.equal(runs, 1)
  assert.equal(out.toolCalls.length, 1)
  assert.match(client.requests[2].messages.at(-1).content, /already ran/)
})

test('turn time budget forces the final answer step early', async () => {
  let t = 0
  const client = fakeClient([toolCallMsg('a', 't', '{}'), textMsg('snel')])
  const provider = new OpenAICompatProvider('openrouter', 'k', { models: 'm', client })
  const out = await runChat({ provider, tools: [{}], executeTool: async () => { t += TURN_BUDGET_MS + 1; return {} }, systemInstruction: 's', message: 'q', now: () => t })
  assert.equal(client.requests.length, 2)
  assert.equal(client.requests[1].tool_choice, 'none')
  assert.equal(out.reply, 'snel')
})
