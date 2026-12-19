# Changelog

## [2.6.5] - 2026-12-19
### Fixed
- Blank page for returning visitors: the cache-first service worker kept a stale `index.html` whose bundle no longer existed. `sw.js` now caches nothing, clears old caches and reloads open tabs once
- Missing `/assets/*` files return 404 instead of `index.html`

## [2.6.4] - 2026-11-29
### Added
- `server/routes.test.js`: `npm test` loads every route in a child process, so a route that fails to load (like 2.6.2) fails the tests

## [2.6.3] - 2026-11-28
### Fixed
- Server failed to start in 2.6.2: backticks inside the system-prompt template literal

## [2.6.2] - 2026-11-28
### Fixed
- AlleGroningers results link to the deed page (`/zoeken-op-naam/deeds/{deed_id}`); `/persons/{uuid}` landed on not-found
- Catalog results get a working `url` on archieven.nl (by guid for EAD records, the stored MAIS query with `mivast=0` for index rows): groningerarchieven.nl/archieven, where the Handles resolve, shows a MAIS-Flexis error. `handle` stays as the citation; the system prompt says to link `url`
- Fallback catalog link puts the archive number in `micode` instead of `mizig`

## [2.6.1] - 2026-11-28
### Fixed
- `searchArchieCatalog` index results include `details` (the record's fields, max 800 chars), so the model sees e.g. destination and residence instead of a 12-word snippet
- `handle` is only set for real `hdl.handle.net` links; index rows' MAIS page links stay in `url` and are no longer presented as persistent Handles

## [2.6.0] - 2026-11-28
### Added
- Harvest of the nadere toegangen (`node server/scripts/harvest.js --prefix oai_mi`): prisoner registers, militia lists, voter and census lists, passports, refugee lists, estate inventories, charters, films and maps go into the catalog `items` table. `searchArchieCatalog` returns them as `type: "index"`; the system prompt says to search them next to AlleGroningers, which does not have them

## [2.5.1] - 2026-11-28
### Security
- `.dockerignore` excludes `.env` and `.env.*` (except `.env.example`), so API keys and the admin password are no longer baked into the Docker image; settings come from `env_file`

## [2.5.0] - 2026-11-28
### Fixed
- Tool-calling loop: tool results are now paired with their call id, so models see their own searches (broken for all providers before). Moved to `server/archieChat.js` (`runChat`) with a 6-step cap, a 90 s turn budget, a final no-tools answer step, duplicate-search guard and a fallback for tool calls written as text
- Multi-turn chat: session history now stores user/assistant text (`{role, content}`) including the final reply; every second turn used to send empty messages
- `searchOpenArch` uses the current Open Archieven API (`/1.1/records/search.json`)
- `searchAlleGroningers` deed type filter works (keywords in the full-text query, with pre-1811 types: trouwakte, doopakte, begraafakte)
- Europeana country filter maps ISO codes to names; catalog item snippets use the description column; catalog results mix archives and items
- Chat errors now show the server message instead of "no response"
- Admin settings write the repo-root `.env` that the server loads

### Changed
- One stateless OpenAI-compatible provider (`server/providers/openaiCompat.js`) replaces the Gemini/Claude/OpenRouter classes. Default: free OpenRouter models `nemotron-3.5-super-vl`, `nemotron-3-ultra`, `gemma-4-26b` with automatic fallback; `LLM_MODEL` (also in admin settings) overrides
- HTTP tools have a 10 s timeout and never throw; Beeldbank/Europeana rows capped at 8
- System prompt forbids stating opening hours, addresses, phone numbers or URLs no tool returned

### Added
- Per-IP rate limit on `/api/archie/chat` (`ARCHIE_RATE_LIMIT`, default 30 per 10 min); `trust proxy` for Caddy
- `npm test` (node:test) for the chat loop and model fallback

## [2.4.1] - 2026-07-10
### Removed
- Stale Fly.io artifacts after the July 2026 Contabo VPS migration: `fly.toml`, `.github/workflows/deploy.yml` (Fly deploy workflow), and `archie-redis-fly/` (Redis dropped; SQLite session store used instead)

### Changed
- README, deploy runbook, AGENTS.md, GEMINI.md, and OAI harvester doc rewritten to describe the VPS deployment (Docker Compose + Caddy, `/srv/data/archie-chatbot` bind mount, `deploy-vps.yml` CI)

## [2.4.0] - 2026-05-24
### Changed
- Dropped the `/archie/` subpath everywhere (Vite base, React Router basename, Express dual-mount, admin panel HTML, chat API endpoint) — app now serves clean paths under `archie-chatbot.lieuwejongsma.nl`
- Dropped Redis: `sessionStoreFactory` falls back to SQLite when `REDIS_URL` is unset, saving one container and the `archie-redis` Fly app

### Added
- VPS deploy artifacts: `docker-compose.yml` (binds `127.0.0.1:3004` → `:4008`), `.github/workflows/deploy-vps.yml` (build → GHCR → SSH deploy), Caddy site block, `deploy/env.example`, and runbook in `deploy/README.md`

## [2.3.0] - 2026-04-28
### Added
- Item-level harvesting in the OAI harvester: 780K+ item-level catalog entries extracted from EAD `dsc` components, searchable via `searchArchieCatalog`

### Fixed
- EAD extraction now handles components inside the `dsc` element and multiple `unitid` elements per component
- `DATA_DIR` env var configured properly; route imports deferred for correct module initialization

### Changed
- System prompt now emphasizes catalog search for personal-name queries

## [2.2.1] - 2026-04-27
### Fixed
- Tool-call labels in chat UI now show friendly names for every search tool (Groninger Archieven, OpenArch, Poparchief, Filmbank, Kentekens, archive catalog) instead of raw camelCase function names

## [2.2.0] - 2026-04-27
### Added
- OAI-PMH harvester (`server/scripts/harvest.js`) mirrors Groninger Archieven EAD finding aids into local SQLite/FTS5 (~3.9 MB, 2,757 records)
- `searchArchieCatalog` LLM tool for instant structured catalog search with persistent handle URLs and live-UI fallback
- System-prompt routing now prefers the local catalog over Tavily web search for fonds/inventory queries
- Reuse documentation at `docs/oai-harvester.md`

## [1.8.4] - 2026-04-07
### Fixed
- Chunked file upload (256 KB per request) to bypass proxy body-stream timeout on large PDFs

## [1.8.3] - 2026-04-06
### Added
- Persist LanceDB vector store and SQLite auth DB via Fly.io volume at `/data`

## [1.8.2] - 2026-04-06
### Fixed
- Move full PDF pipeline (extract → chunk → embed) to background job to avoid upload request timeout

## [1.8.1] - 2026-04-05
### Fixed
- Background async indexing to avoid proxy timeout on document upload

## [1.8.0] - 2026-04-04
### Added
- Batch embedding: up to 50 chunks per Gemini API call (~3× faster indexing)
- Upload progress indicator in admin panel

## [1.7.1] - 2026-03-31
### Fixed
- Auto-expand tool call panel when Beeldbank search returns images

## [1.7.0] - 2026-03-30
### Added
- Clickable links in chat responses
- Beeldbank image thumbnails rendered inline in tool call panel
- Persistent Handle identifiers (hdl.handle.net) preferred over direct URLs in genealogy results
- Fixed pdf-parse import for ESM

## [1.6.1] - 2026-03-25
### Fixed
- Serve chat API under `/archie/api/` for nginx-proxied deployments

## [1.6.0] - 2026-03-24
### Added
- Auto-create/update admin user from environment variables on startup

## [1.5.0] - 2026-03-20
### Added
- Initial Archie implementation: RAG system with LanceDB + Gemini embeddings
- Admin panel at `/archie/admin` for knowledge base management (upload, list, delete)
- Agentic chat loop with Gemini function calling
- AlleGroningers genealogy API integration
- Beeldbank Groningen image search integration
- Session management with 2-hour TTL
- One-time scraper to seed knowledge base from Groninger Archieven website
