import fetch from 'node-fetch'
import { recordSearchRequest } from './archieSearchMonitor.js'
import { openCatalogDb, search as catalogSearch, searchItems as searchItemsDb } from './database/archieCatalog.js'

const BEELDBANK_API_KEY = process.env.BEELDBANK_API_KEY || 'fd45b590-346a-11e5-a2cb-0800200c9a66'
const GENEALOGY_API_KEY = process.env.GENEALOGY_API_KEY || '6976bb7e-0c61-4f03-bf5b-df645d5fd086'
const TAVILY_API_KEY = process.env.TAVILY_API_KEY
const EUROPEANA_API_KEY = process.env.EUROPEANA_API_KEY || 'operanvialey'

// Domains available for Tavily web search
const TAVILY_DOMAINS = [
  'groningerarchieven.nl',
  'poparchiefgroningen.nl',
  'filmbankgroningen.nl',
  'groningerkentekens.nl'
]

// Gemini function declarations
export const toolDeclarations = [
  {
    name: 'searchArchieCatalog',
    description: 'Search the local mirror of Groninger Archieven inventory finding aids (EAD records harvested via OAI-PMH) and their nadere toegangen (indexes: prisoners, militia lists, voters 1797, census 1839, passports, Belgian refugees 1914-18, estate inventories, charters, films, maps; type "index"). Returns archive numbers, titles, creators, date ranges, and persistent handle URLs. PREFER this over searchGroningerarchieven for any question about specific fonds, collections, inventories, or historical institutions/families that may have an archive number. Free, instant, structured data.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query in Dutch or English. Diacritics are folded (a == ä). Multiple words are AND-combined. Append * for prefix match (e.g. "godlin*"). Use OR/NEAR for boolean queries.'
        },
        limit: {
          type: 'number',
          description: 'Number of results to return. Default 10, max 25.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchGroningerarchieven',
    description: 'Search groningerarchieven.nl via web search for general institutional information (opening hours, visitor info, news pages) or any topic NOT covered by searchArchieCatalog. Prefer searchArchieCatalog first for actual catalog/inventory queries.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchAlleGroningers',
    description: 'Search genealogical records (birth, marriage, death, baptism registers, etc.) in the Groninger Archieven via AlleGroningers. Use multiple calls with different parameters to find comprehensive results.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Keyword search query. Can be a name, place, or combination. Supports wildcards (*, ?) and fuzzy search (~).'
        },
        fuzzy: {
          type: 'boolean',
          description: 'If true, automatically perform a fuzzy search (spelling variations) on each word of the query.'
        },
        deed_type: {
          type: 'string',
          description: 'Type of record: "doop" (baptism), "huwelijk" (marriage), "overlijden" (death), "geboorte" (birth), "begraven" (burial). Applied as a keyword added to the full-text query.'
        },
        gemeente: {
          type: 'string',
          description: 'Municipality, e.g. "Groningen", "Appingedam". Applied as a keyword added to the full-text query, so it also matches residence/place fields.'
        },
        rows: {
          type: 'number',
          description: 'Number of results to return. Default 5, max 20.'
        },
        start: {
          type: 'number',
          description: 'Offset for pagination. Default 0.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchBeeldbank',
    description: 'Search historical images and photographs in Beeldbank Groningen. Use for visual records, building photos, maps, portraits.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Keyword search query.'
        },
        rows: {
          type: 'number',
          description: 'Number of results to return. Default 5, max 8.'
        },
        start: {
          type: 'number',
          description: 'Offset for pagination. Default 0.'
        },
        from_date: {
          type: 'string',
          description: 'Start of date range filter, e.g. "1900".'
        },
        to_date: {
          type: 'string',
          description: 'End of date range filter, e.g. "1950".'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchOpenArch',
    description: 'Search genealogical data across many Dutch archives via OpenArch.nl. Useful when AlleGroningers yields no results.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query (name, place). Supports wildcards (*, ?) and fuzzy search (~).'
        },
        fuzzy: {
          type: 'boolean',
          description: 'If true, automatically perform a fuzzy search (spelling variations) on each word of the query.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchPoparchiefGroningen',
    description: 'Search poparchiefgroningen.nl for information about pop music, pop culture, concerts, bands, venues, and current cultural events in Groningen. Use this tool whenever the question is about pop music, pop culture, or contemporary cultural life in Groningen.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query, e.g. a band name, venue, or event.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchFilmbankGroningen',
    description: 'Search filmbankgroningen.nl for information about films, videos, cinema, and moving image collections related to Groningen. Use this tool whenever the words "film", "video", "cinema", or "documentaire" appear in the question.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query, e.g. a film title, director, or subject.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchGroningerkentekens',
    description: 'Search groningerkentekens.nl for information about historical vehicle licence plates (kentekens) from the province of Groningen.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query, e.g. a licence plate number, vehicle type, or owner name.'
        }
      },
      required: ['q']
    }
  },
  {
    name: 'searchEuropeana',
    description: 'Search Europeana — the European digital cultural heritage aggregator — for digitized items (images, books, maps, paintings, 3D objects, audio/video) from thousands of European museums, libraries, and archives. Use for broad cultural heritage questions, items beyond the Groningen region, Dutch Golden Age art, pan-European heritage, or when local tools yield no results.',
    parameters: {
      type: 'object',
      properties: {
        q: {
          type: 'string',
          description: 'Search query. Supports field search, e.g. who:"Rembrandt" or title:"Groningen". Multiple words are AND-combined.'
        },
        rows: {
          type: 'number',
          description: 'Number of results to return. Default 5, max 8.'
        },
        type: {
          type: 'string',
          description: 'Filter by media type: IMAGE, TEXT, VIDEO, SOUND, or 3D.'
        },
        country: {
          type: 'string',
          description: 'Filter by providing country: ISO code ("nl", "de", "fr") or English name ("Netherlands").'
        }
      },
      required: ['q']
    }
  }
]

const HTTP_TIMEOUT_MS = 10000
const MAX_ROWS = 8

// fetch + timeout + ok-check; throws Error with a short message (callers are wrapped by executeTool)
async function getJson(url, init = {}) {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), HTTP_TIMEOUT_MS)
  try {
    const response = await fetch(url, { ...init, signal: ctrl.signal })
    if (!response.ok) throw new Error(`HTTP ${response.status}`)
    return await response.json()
  } catch (e) {
    throw new Error(e.name === 'AbortError' ? `timeout after ${HTTP_TIMEOUT_MS / 1000}s` : e.message)
  } finally {
    clearTimeout(timer)
  }
}

const capRows = (rows, max = MAX_ROWS) => Math.max(1, Math.min(parseInt(rows, 10) || 5, max))

// Shared helper: search via Tavily, optionally restricted to specific domains
async function searchSite(q, includeDomains) {
  if (!TAVILY_API_KEY) {
    return { error: 'Website search is not available right now. Do not retry this tool. Tell the user you could not check the website and refer them to https://www.groningerarchieven.nl for current information.' }
  }

  const monitor = recordSearchRequest()

  try {
    const body = {
      api_key: TAVILY_API_KEY,
      query: q,
      max_results: 5,
      search_depth: 'advanced'
    }
    if (includeDomains && includeDomains.length > 0) {
      body.include_domains = includeDomains
    }

    const data = await getJson('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    })

    const results = (data.results || []).map(item => ({
      title: item.title,
      url: item.url,
      snippet: (item.content || '').slice(0, 400)
    }))

    if (results.length === 0) {
      console.log(`[Tavily] No results for "${q}" (domains: ${includeDomains?.join(', ') || 'all'})`)
    }

    return {
      results,
      total: results.length,
      usageToday: monitor.count,
      nearDailyLimit: monitor.nearLimit
    }
  } catch (e) {
    console.error('[Tavily FETCH ERROR]', e)
    return { error: `Network error reaching Tavily: ${e.message}` }
  }
}

async function searchGroningerarchieven({ q }) {
  return searchSite(q, ['groningerarchieven.nl'])
}

async function searchPoparchiefGroningen({ q }) {
  return searchSite(q, ['poparchiefgroningen.nl'])
}

async function searchFilmbankGroningen({ q }) {
  return searchSite(q, ['filmbankgroningen.nl'])
}

async function searchGroningerkentekens({ q }) {
  return searchSite(q, ['groningerkentekens.nl'])
}

function applyFuzzy(q) {
  if (!q) return q
  // Split by space, add ~ to each word if not already present and not a wildcard
  return q.split(/\s+/)
    .map(word => {
      if (word.length < 3) return word // too short for fuzzy
      if (word.includes('*') || word.includes('?') || word.includes('~')) return word
      return `${word}~`
    })
    .join(' ')
}

async function searchOpenArch({ q, fuzzy, rows = 8 }) {
  try {
    const params = new URLSearchParams({
      name: fuzzy ? applyFuzzy(q) : q,
      lang: 'nl',
      number_show: capRows(rows)
    })
    const data = await getJson(`https://api.openarch.nl/1.1/records/search.json?${params}`)
    const records = (data.response?.docs || []).map(d => {
      const e = d.eventdate
      return {
        source: 'OpenArch',
        title: d.personname,
        role: d.relationtype,
        event: d.eventtype,
        date: e?.year ? [e.year, e.month, e.day].filter(Boolean).join('-') : null,
        place: Array.isArray(d.eventplace) ? d.eventplace.join(', ') : d.eventplace,
        archive: d.archive_org || d.archive,
        source_type: d.sourcetype,
        url: d.url
      }
    })
    return { records, total: data.response?.number_found }
  } catch (e) {
    console.error('[OpenArch API ERROR]', e.message)
    return { error: `OpenArch API error: ${e.message}` }
  }
}

// The Memorix person API ignores filter params; it does full-text AND on q, so filters are appended as words.
// OR groups include the pre-1811 church-record types (trouwakte, doopakte, begraafakte), else old records vanish.
const MARRIAGE = '(huwelijksakte OR trouwakte OR contract)'
const BIRTH = '(geboorteakte OR doopakte)'
const DEATH = '(overlijdensakte OR begraafakte)'
const DEED_WORDS = {
  doop: 'doopakte', dopen: 'doopakte', baptism: 'doopakte',
  huwelijk: MARRIAGE, trouw: MARRIAGE, marriage: MARRIAGE,
  overlijden: DEATH, overlijdens: DEATH, death: DEATH,
  geboorte: BIRTH, birth: BIRTH,
  begraven: 'begraafakte', begrafenis: 'begraafakte', burial: 'begraafakte'
}

async function searchAlleGroningers({ q, fuzzy, deed_type, gemeente, rows = 5, start = 0 }) {
  try {
    let query = fuzzy ? applyFuzzy(q) : q
    if (deed_type) query += ` ${DEED_WORDS[String(deed_type).toLowerCase()] || deed_type}`
    if (gemeente) query += ` ${gemeente}`
    const params = new URLSearchParams({
      apiKey: GENEALOGY_API_KEY,
      q: query,
      rows: capRows(rows, 20),
      start
    })

    const url = `https://webservices.memorix.nl/genealogy/person?${params}`
    const data = await getJson(url)
    const total = data.metadata?.pagination?.total
    const records = (data.person || []).map(p => {
      const handleRaw = p.handle || p.pid || p.persistent_id || p.metadata?.handle || p.metadata?.pid
      const handle = handleRaw
        ? (handleRaw.startsWith('http') ? handleRaw : `https://hdl.handle.net/${handleRaw}`)
        : null
      return {
        source: 'AlleGroningers',
        title: p.metadata?.person_display_name || q,
        date: p.metadata?.datum,
        deed_type: p.metadata?.deed_type_title,
        municipality: p.metadata?.register_gemeente,
        register: p.metadata?.register_naam,
        occupation: p.metadata?.beroep,
        // the site has no person page; /persons/{uuid} lands on not-found, the deed page is its own permalink
        url: handle || `https://www.allegroningers.nl/zoeken-op-naam/deeds/${p.deed_id}`,
        handle: handle || null
      }
    })
    return { records, total }
  } catch (e) {
    return { error: `AlleGroningers API error: ${e.message}` }
  }
}

let _catalogDb = null
function getCatalogDb() {
  if (!_catalogDb) {
    _catalogDb = openCatalogDb()
    // openCatalogDb silently creates an empty DB at a wrong DATA_DIR; make that visible.
    if (!_catalogDb.prepare('SELECT 1 FROM inventories LIMIT 1').get()) {
      console.warn('[Archie] Catalog DB is empty: check DATA_DIR or run server/scripts/harvest.js')
    }
  }
  return _catalogDb
}

const FTS_OPERATORS = /^(AND|OR|NOT|NEAR)$/

function sanitizeFtsQuery(raw) {
  if (!raw || typeof raw !== 'string') return null
  const trimmed = raw.trim()
  if (!trimmed) return null
  const tokens = trimmed.split(/\s+/).map(tok => {
    if (FTS_OPERATORS.test(tok)) return tok
    const cleaned = tok.replace(/["()]/g, '')
    if (!cleaned) return null
    if (/^[A-Za-z0-9_]+\*?$/.test(cleaned)) return cleaned
    return `"${cleaned.replace(/"/g, '""')}"`
  }).filter(Boolean)
  return tokens.length ? tokens.join(' ') : null
}

// groningerarchieven.nl/archieven (where the Handles resolve) fails with a MAIS-Flexis error;
// archieven.nl serves the same MAIS records, but only with mivast=0.
function catalogViewUrl(r) {
  const guid = r.handle?.match(/hdl\.handle\.net\/21\.12105\/([0-9A-F]+)/i)?.[1]
  if (guid) return `https://www.archieven.nl/nl/zoeken?mivast=0&mizig=0&miadt=5&miguid=${guid}`
  const mais = r.handle?.match(/groningerarchieven\.nl\/[^?]*\?(.*)$/)?.[1]
  if (mais) return `https://www.archieven.nl/nl/zoeken?${mais.replace(/(^|&)mivast=\d+/, '$1mivast=0')}`
  return r.handle || `https://www.archieven.nl/nl/zoeken?mivast=0&mizig=210&miadt=5&micode=${encodeURIComponent(r.archive_no)}&miview=inv2`
}

async function searchArchieCatalog({ q, limit = 10 }) {
  const ftsQuery = sanitizeFtsQuery(q)
  if (!ftsQuery) return { error: 'Empty or invalid query.' }
  const safeLimit = Math.max(1, Math.min(parseInt(limit, 10) || 10, 25))

  try {
    const db = getCatalogDb()

    // Search both archives and items, merge results by relevance
    const archiveRows = catalogSearch(db, ftsQuery, safeLimit)
    const itemRows = searchItemsDb(db, ftsQuery, safeLimit)

    const toRecord = (kind, r) => {
      const type = kind === 'item' && r.guid?.startsWith('mi-') ? 'index' : kind
      return {
        source: `Groninger Archieven (${type})`,
        type,
        title: r.title,
        archive_no: r.archive_no,
        repository_code: r.repository_code,
        creator: r.creator,
        date_from: r.date_from,
        date_to: r.date_to,
        snippet: r.snippet,
        // index rows are short label/value lists; the 12-word snippet drops the useful fields
        ...(type === 'index' ? { details: r.description?.slice(0, 800) } : {}),
        // index rows store a plain MAIS page link here; only hdl.handle.net is a persistent Handle
        handle: r.handle?.includes('hdl.handle.net') ? r.handle : null,
        url: catalogViewUrl(r),
      }
    }

    // Interleave so both kinds show up even when one has many hits
    const records = []
    for (let i = 0; i < safeLimit && records.length < safeLimit; i++) {
      if (archiveRows[i]) records.push(toRecord('archive', archiveRows[i]))
      if (itemRows[i] && records.length < safeLimit) records.push(toRecord('item', itemRows[i]))
    }

    return { records, total: records.length, query: ftsQuery }
  } catch (e) {
    console.error('[archieCatalog ERROR]', e)
    return { error: `Catalog search failed: ${e.message}` }
  }
}

async function searchBeeldbank({ q, rows = 5, start = 0, from_date, to_date }) {
  try {
    const params = new URLSearchParams({
      apiKey: BEELDBANK_API_KEY,
      q,
      rows: capRows(rows),
      start
    })
    if (from_date) params.set('from_date', from_date)
    if (to_date) params.set('to_date', to_date)

    const url = `https://webservices.memorix.nl/mediabank/media?${params}`
    const data = await getJson(url)
    const total = data.metadata?.pagination?.total
    const records = (data.media || []).map(item => {
      const date = Array.isArray(item.metadata)
        ? item.metadata.find(m => m.field === 'date')?.value
        : null
      const creator = Array.isArray(item.metadata)
        ? item.metadata.find(m => m.field === 'creator')?.value
        : null
      const handleRaw = item.handle || item.pid || item.persistent_id
        || (Array.isArray(item.metadata) ? item.metadata.find(m => m.field === 'handle' || m.field === 'pid')?.value : null)
      const handle = handleRaw
        ? (handleRaw.startsWith('http') ? handleRaw : `https://hdl.handle.net/${handleRaw}`)
        : null
      return {
        source: 'Beeldbank Groningen',
        title: item.title || 'Afbeelding',
        date,
        creator,
        description: item.description ? String(item.description).slice(0, 300) : undefined,
        url: handle || `https://www.beeldbankgroningen.nl/beelden/detail/${item.id}`,
        handle: handle || null,
        thumbnail: item.asset?.[0]?.thumb?.small // the client renders an image grid from this
      }
    })
    return { records, total }
  } catch (e) {
    return { error: `Beeldbank API error: ${e.message}` }
  }
}

// Europeana's COUNTRY facet wants English names, not ISO codes
const EUROPEANA_COUNTRIES = {
  nl: 'Netherlands', de: 'Germany', fr: 'France', be: 'Belgium', it: 'Italy', es: 'Spain',
  gb: 'United Kingdom', uk: 'United Kingdom', at: 'Austria', dk: 'Denmark', se: 'Sweden',
  no: 'Norway', fi: 'Finland', pl: 'Poland', pt: 'Portugal', ch: 'Switzerland', ie: 'Ireland'
}

async function searchEuropeana({ q, rows = 5, type, country }) {
  try {
    const params = new URLSearchParams({
      wskey: EUROPEANA_API_KEY,
      query: q,
      rows: capRows(rows),
      profile: 'standard'
    })
    if (type) params.append('qf', `TYPE:${type}`)
    if (country) params.append('qf', `COUNTRY:${EUROPEANA_COUNTRIES[String(country).toLowerCase()] || country}`)

    const url = `https://api.europeana.eu/record/v2/search.json?${params}`
    const data = await getJson(url)

    const records = (data.items || []).map(item => ({
      source: 'Europeana',
      title: Array.isArray(item.title) ? item.title[0] : item.title,
      creator: Array.isArray(item.dcCreator) ? item.dcCreator[0] : item.dcCreator,
      date: Array.isArray(item.year) ? item.year[0] : item.year,
      type: item.type,
      institution: Array.isArray(item.dataProvider) ? item.dataProvider[0] : item.dataProvider,
      country: Array.isArray(item.country) ? item.country[0] : item.country,
      description: String((Array.isArray(item.dcDescription) ? item.dcDescription[0] : item.dcDescription) || '').slice(0, 300) || undefined,
      url: `https://www.europeana.eu/item${item.id}`,
      thumbnail: item.edmPreview?.[0] || null
    }))

    return { records, total: data.totalResults }
  } catch (e) {
    console.error('[Europeana ERROR]', e.message)
    return { error: `Europeana API error: ${e.message}` }
  }
}

export async function executeTool(name, args = {}) {
  try {
    return await dispatchTool(name, args || {})
  } catch (e) {
    return { error: `Tool ${name} failed: ${e.message}` }
  }
}

async function dispatchTool(name, args) {
  switch (name) {
    case 'searchArchieCatalog': return searchArchieCatalog(args)
    case 'searchGroningerarchieven': return searchGroningerarchieven(args)
    case 'searchPoparchiefGroningen': return searchPoparchiefGroningen(args)
    case 'searchFilmbankGroningen': return searchFilmbankGroningen(args)
    case 'searchGroningerkentekens': return searchGroningerkentekens(args)
    case 'searchAlleGroningers': return searchAlleGroningers(args)
    case 'searchBeeldbank': return searchBeeldbank(args)
    case 'searchOpenArch': return searchOpenArch(args)
    case 'searchEuropeana': return searchEuropeana(args)
    default: return { error: `Unknown tool: ${name}` }
  }
}
