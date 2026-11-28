import { OpenAICompatProvider, PRESETS } from './providers/openaiCompat.js'

export async function initializeLLMProvider(providerName, apiKey) {
  // LLM_MODEL: optional comma-separated list; later entries are fallbacks on 429/5xx.
  return new OpenAICompatProvider(getProviderName(providerName), apiKey, { models: process.env.LLM_MODEL })
}

export function getProviderName(providerName) {
  const normalized = (providerName || 'openrouter').toLowerCase()
  if (!PRESETS[normalized]) {
    throw new Error(`Unknown provider: ${providerName}. Supported: ${Object.keys(PRESETS).join(', ')}`)
  }
  return normalized
}
