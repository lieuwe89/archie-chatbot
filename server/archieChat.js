// Tool-calling loop for Archie. Pure: provider and executeTool are injected, so it is testable offline.
export const MAX_STEPS = 6
export const TURN_BUDGET_MS = 90_000
const MAX_TOOL_RESULT_CHARS = 12_000
export const MAX_HISTORY_MESSAGES = 20
export const FALLBACK_REPLY = 'Ik kon geen antwoord formuleren. Probeer je vraag anders te stellen.'
const FINAL_NUDGE = 'Beantwoord de vraag nu met de informatie die je al gevonden hebt. Roep geen tools meer aan. / Answer now with what you found; do not call tools.'

// Some free models (Nemotron) write a tool call as text instead of using the API field.
const TEXT_TOOL_CALL = /<tool_call>|<function=|<\/?tool_call/i

export async function runChat({ provider, tools, executeTool, systemInstruction, history = [], message, now = Date.now }) {
  const messages = [
    { role: 'system', content: systemInstruction },
    ...history,
    { role: 'user', content: message }
  ]
  const toolCalls = []
  const seen = new Map()
  const deadline = now() + TURN_BUDGET_MS
  let model

  for (let step = 0; step < MAX_STEPS; step++) {
    // Last step (by count or time): no tools, explicit instruction to answer.
    const lastStep = step === MAX_STEPS - 1 || now() > deadline
    if (lastStep) messages.push({ role: 'user', content: FINAL_NUDGE })
    const response = await provider.chat(messages, tools, { toolChoice: lastStep ? 'none' : 'auto' })
    model = response.model

    if (!response.toolCalls.length || lastStep) {
      const text = response.text.trim()
      const reply = text && !TEXT_TOOL_CALL.test(text) ? text : FALLBACK_REPLY
      // A failed reply is not stored, so the next turn does not build on garbage.
      const turn = reply === FALLBACK_REPLY ? [] : [{ role: 'user', content: message }, { role: 'assistant', content: reply }]
      return { reply, toolCalls, model, history: [...history, ...turn].slice(-MAX_HISTORY_MESSAGES) }
    }

    messages.push(response.message)
    const results = await Promise.all(response.toolCalls.map(async tc => {
      const key = `${tc.name}:${JSON.stringify(tc.args)}`
      if (tc.argsError) return { ...tc, result: { error: tc.argsError } }
      if (seen.has(key)) {
        return { ...tc, duplicate: true, result: { note: 'You already ran this exact search in this turn; the result is unchanged. Use it, try a different query, or answer.' } }
      }
      seen.set(key, true)
      try {
        return { ...tc, result: await executeTool(tc.name, tc.args) }
      } catch (error) {
        return { ...tc, result: { error: `Tool ${tc.name} failed: ${error.message}` } }
      }
    }))

    for (const r of results) {
      if (!r.duplicate) toolCalls.push({ name: r.name, args: r.args, result: r.result })
      let content = JSON.stringify(r.result ?? null)
      if (content.length > MAX_TOOL_RESULT_CHARS) {
        content = content.slice(0, MAX_TOOL_RESULT_CHARS) + '… [truncated]'
      }
      messages.push({ role: 'tool', tool_call_id: r.id, content })
    }
  }
  throw new Error('unreachable: the last step always returns')
}
