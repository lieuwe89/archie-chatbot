import OpenAI from 'openai'

// All three vendors expose an OpenAI-compatible Chat Completions endpoint,
// so one stateless client covers them and tool-call pairing stays native.
export const PRESETS = {
  openrouter: {
    baseURL: 'https://openrouter.ai/api/v1',
    // Order from the 2026-11-28 eval: super-vl fastest and most reliable, gemma often 429s.
    models: 'nvidia/nemotron-3.5-super-vl:free,nvidia/nemotron-3-ultra-550b-a55b:free,google/gemma-4-26b-a4b-it:free'
  },
  gemini: {
    baseURL: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    models: 'gemini-3.5-flash-lite'
  },
  claude: {
    baseURL: 'https://api.anthropic.com/v1/',
    models: 'claude-haiku-5-5'
  }
}

// Auth errors fail the same on every model; anything else (429, 5xx, timeouts, a retired
// :free model id answering 400/404) is worth trying the next model for.
const FATAL = new Set([401, 403])

export function toOpenAITools(declarations = []) {
  return declarations.map(tool => ({
    type: 'function',
    function: {
      name: tool.name,
      description: tool.description || '',
      parameters: {
        type: 'object',
        properties: tool.parameters?.properties || {},
        required: tool.parameters?.required || []
      }
    }
  }))
}

export class OpenAICompatProvider {
  constructor(name, apiKey, { models, client } = {}) {
    if (!apiKey) throw new Error('API key is required')
    const preset = PRESETS[name]
    if (!preset) throw new Error(`Unknown LLM provider: ${name}`)
    this.name = name
    this.models = (models || preset.models).split(',').map(m => m.trim()).filter(Boolean)
    this.client = client || new OpenAI({
      apiKey,
      baseURL: preset.baseURL,
      maxRetries: 0, // the model list is the retry
      timeout: 45_000,
      defaultHeaders: name === 'openrouter'
        ? { 'HTTP-Referer': 'https://playground.lieuwejongsma.nl/archie', 'X-Title': 'Archie Chatbot' }
        : undefined
    })
  }

  // messages: OpenAI-format array (system/user/assistant/tool). Stateless: safe for concurrent requests.
  // Returns { text, toolCalls: [{id, name, args, argsError}], message, model }.
  async chat(messages, tools, { toolChoice = 'auto' } = {}) {
    let lastError
    for (const model of this.models) {
      try {
        const response = await this.client.chat.completions.create({
          model,
          messages,
          tools: tools?.length ? tools : undefined,
          tool_choice: tools?.length ? toolChoice : undefined,
          max_tokens: 4096
        })
        const choice = response?.choices?.[0]
        if (!choice?.message) {
          // OpenRouter can answer 200 with {error} and no choices
          lastError = new Error(response?.error?.message || `Empty response from ${model}`)
          console.warn(`[Archie] ${model}: ${lastError.message}, trying next model`)
          continue
        }
        return { ...parseMessage(choice.message), model }
      } catch (error) {
        lastError = error
        if (FATAL.has(error?.status)) throw error
        console.warn(`[Archie] ${model} failed (${error?.status || error?.constructor?.name}: ${error?.message}), trying next model`)
      }
    }
    throw lastError || new Error('No models configured')
  }
}

export function parseMessage(message) {
  const toolCalls = (message.tool_calls || []).map(tc => {
    let args = {}
    let argsError = null
    try {
      args = JSON.parse(tc.function?.arguments || '{}')
    } catch {
      argsError = `Invalid JSON arguments: ${String(tc.function?.arguments).slice(0, 200)}`
    }
    return { id: tc.id, name: tc.function?.name, args, argsError }
  })
  // Keep the raw message (incl. vendor extras like Gemini thought signatures) so it can be replayed verbatim.
  const replay = { ...message, role: 'assistant', content: message.content || null }
  if (!toolCalls.length) delete replay.tool_calls
  return { text: message.content || '', toolCalls, message: replay }
}
