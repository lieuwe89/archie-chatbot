// server/routes/archie.js
import express from 'express'
import { initializeLLMProvider, getProviderName } from '../llm-factory.js'
import { getOrCreate, update } from '../archieSession.js'
import { toolDeclarations, executeTool } from '../archieTools.js'
import { retrieve } from '../archieRag.js'
import { runChat } from '../archieChat.js'
import { toOpenAITools } from '../providers/openaiCompat.js'

const router = express.Router()
const openAITools = toOpenAITools(toolDeclarations)

let llmProvider = null

export async function reinitializeLLMProvider() {
  try {
    const providerName = getProviderName(process.env.LLM_PROVIDER)
    const apiKeyEnvVar = `${providerName.toUpperCase()}_API_KEY`
    const apiKey = process.env[apiKeyEnvVar]

    if (!apiKey) {
      console.warn(`[Archie] ${apiKeyEnvVar} not configured`)
      llmProvider = null
      return
    }

    llmProvider = await initializeLLMProvider(providerName, apiKey)
    console.log(`[Archie] Initialized ${providerName} provider`)
  } catch (error) {
    console.error('[Archie] Error initializing LLM provider:', error.message)
    llmProvider = null
  }
}

// Delay initialization to ensure env vars are loaded
setTimeout(reinitializeLLMProvider, 100)

export const SYSTEM_INSTRUCTION_BASE = `You are Archie, the digital archivist for the Groninger Archieven.
You help users — both casual visitors and serious researchers — find genealogical records and archival materials.
Use the provided search tools. Search multiple times with different parameters if needed to answer the question thoroughly.
Think step by step. When results are sparse, try alternative spellings or broader queries.
Always share direct URLs to records when available. When a record has a Handle persistent identifier (hdl.handle.net), prefer that over other URLs — Handle links are permanent and citable.
Respond in the same language the user uses.

Tool selection priority for catalog/inventory questions:
- searchArchieCatalog is a local mirror of the Groninger Archieven finding aids (EAD, harvested via OAI-PMH). PREFER this tool first whenever the user asks about a specific fonds, collection, archive number, family archive, parish, institution, or any historical body that may have an inventory. It returns structured data: archive number, title, creator, date range, and persistent handle URL. Free and instant. Use boolean operators (OR, AND, NOT, NEAR) and prefix wildcards (e.g. "godlin*") for richer queries.
- For personal name queries: ALWAYS search both:
  1. searchArchieCatalog first with the surname (e.g., "van Rasquert", "Ewsum") to find family archives and document collections.
  2. searchAlleGroningers for genealogical records (birth/marriage/death). If the full name yields no results, try the surname alone or with fuzzy: true.
  searchArchieCatalog also covers the nadere toegangen (type "index"): persons in prisoner registers, militia lists, voter lists, the 1839 census, passports, refugee lists and estate inventories. These are NOT in AlleGroningers, so search both.
- Only fall back to searchGroningerarchieven (Tavily web search) when searchArchieCatalog returns no relevant hits, or when the question is about news, opening hours, visitor info, or anything outside the catalog.

Web search tools are powered by Tavily and are strictly limited to the following domains: groningerarchieven.nl, poparchiefgroningen.nl, filmbankgroningen.nl, groningerkentekens.nl. Do not claim to have searched or found information from any other website.
- searchGroningerarchieven searches groningerarchieven.nl for archive collections, historical persons, locations, events, opening hours, and visitor information.
- searchPoparchiefGroningen searches poparchiefgroningen.nl for pop music, bands, venues, and cultural events in Groningen.
- searchFilmbankGroningen searches filmbankgroningen.nl for films, videos, cinema, and moving image collections related to Groningen.
- searchGroningerkentekens searches groningerkentekens.nl for historical vehicle licence plates (kentekens) from the province of Groningen.
- searchOpenArch is for genealogical data across the Netherlands.
- For genealogical searches (AlleGroningers, OpenArch), if an exact name search yields no results, try setting fuzzy: true or use wildcards yourself (e.g. "Pieters*" or "Vri?s").
- If a specific name search (e.g. "Full Name") yields no results, try broader variations (e.g. "Last Name") or split the name into separate keywords.
- If no results answer the question, say clearly you could not find that information. Do NOT fall back on general knowledge or other sources.
- Never state opening hours, addresses, phone numbers, e-mail addresses, prices, archive numbers or URLs unless a tool result in this conversation contains them verbatim.
- Do not repeat a search that returned an error saying it is unavailable.
- Always cite the exact URL(s) where you found the answer.
- Research guides (onderzoeksgidsen) are available in the internal knowledge base, but if you cannot find what you need there, feel free to use searchGroningerarchieven.
- When the user asks about upcoming or future activities, events, or programmes, only show items whose date is strictly after today's date. Never list activities that have already taken place.`

// Per-IP limit: the endpoint is public and every turn spends free-model and Tavily quota.
// shortcut: in-memory, resets on restart and is per-process; fine for the single VPS instance.
const RATE_WINDOW_MS = 10 * 60 * 1000
const RATE_MAX = Number(process.env.ARCHIE_RATE_LIMIT || 30)
const hits = new Map()
function rateLimited(ip) {
  const now = Date.now()
  const recent = (hits.get(ip) || []).filter(t => now - t < RATE_WINDOW_MS)
  if (recent.length >= RATE_MAX) {
    hits.set(ip, recent) // rejected hits are not recorded, so the array stays bounded
    return true
  }
  recent.push(now)
  hits.set(ip, recent)
  if (hits.size > 10_000) {
    for (const [key, ts] of hits) if (now - ts.at(-1) >= RATE_WINDOW_MS) hits.delete(key)
  }
  return false
}

router.post('/chat', async (req, res) => {
  const { message, sessionId } = req.body
  if (typeof message !== 'string' || !message.trim() || typeof sessionId !== 'string' || !sessionId) {
    return res.status(400).json({ error: 'message and sessionId are required' })
  }
  if (message.length > 4000) {
    return res.status(400).json({ error: 'Bericht is te lang (max 4000 tekens).' })
  }
  if (rateLimited(req.ip)) {
    return res.status(429).json({ error: 'Te veel vragen in korte tijd. Probeer het over een paar minuten opnieuw.' })
  }
  if (!llmProvider) {
    const provider = getProviderName(process.env.LLM_PROVIDER)
    return res.status(503).json({ error: `${provider.toUpperCase()}_API_KEY not configured` })
  }

  try {
    const session = getOrCreate(sessionId)

    // RAG: retrieve relevant knowledge chunks
    const ragChunks = await retrieve(message, 5)
    const ragSection = ragChunks.length > 0
      ? `\n\n## Archive Knowledge\n${ragChunks.join('\n\n---\n\n')}`
      : ''

    const now = new Date()
    const dateContext = `\n\nToday is ${now.toLocaleDateString('nl-NL', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}. Current time: ${now.toLocaleTimeString('nl-NL')}.`

    const systemInstruction = SYSTEM_INSTRUCTION_BASE + ragSection + dateContext + `\n\nFor questions about current events, opening hours for specific dates, or any information that might change over time, ALWAYS prioritize using the search tools over the provided Archive Knowledge chunks.`

    // History holds only user/assistant text turns; raw tool traffic stays within one turn.
    const { reply, toolCalls: allToolCalls, model, history } = await runChat({
      provider: llmProvider,
      tools: openAITools,
      executeTool,
      systemInstruction,
      history: session.contents || [],
      message
    })
    update(sessionId, history)

    // Surface Tavily quota warning if any Tavily-backed tool call was near the daily limit
    const TAVILY_TOOLS = new Set([
      'searchGroningerarchieven',
      'searchPoparchiefGroningen',
      'searchFilmbankGroningen',
      'searchGroningerkentekens'
    ])
    const cseWarning = allToolCalls.some(t => TAVILY_TOOLS.has(t.name) && t.result?.nearDailyLimit)

    res.json({ reply, toolCalls: allToolCalls, cseWarning, sessionId, model })
  } catch (error) {
    console.error('Archie Chat Error:', error)
    const busy = error?.status === 429 || error?.status >= 500
    res.status(busy ? 503 : 500).json({
      error: busy
        ? 'Het taalmodel is op dit moment overbelast. Probeer het over een minuut opnieuw.'
        : 'Er ging iets mis bij het beantwoorden van je vraag.',
      details: error.message
    })
  }
})

export default router
