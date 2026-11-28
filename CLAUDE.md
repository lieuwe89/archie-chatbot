# CLAUDE.md — archie-chatbot

AI chatbot for the Groninger Archieven. Live at `playground.lieuwejongsma.nl/archie`.

**Stack:** React + Vite + Tailwind (client) · Node.js/Express + better-sqlite3 + LanceDB (server) · `bcrypt` + `jsonwebtoken` auth · one stateless OpenAI-compatible LLM provider (`server/providers/openaiCompat.js`; `LLM_PROVIDER` = openrouter | gemini | claude, `LLM_MODEL` = comma-separated model list, later ones are fallbacks on 429/5xx). Default: free OpenRouter models. The tool loop lives in `server/archieChat.js` (`runChat`, tested by `npm test`).

**Node 20.19.3** (`.nvmrc`): `better-sqlite3@12` does not compile against Node 25, so always run `eval "$(fnm env)"; fnm use 20.19.3` before scripts. Commands: `npm run dev` (server + client), `npm run build`, `npm start`.

**Search tools** registered in `server/archieTools.js` (Gemini-style function declarations, dispatched by `executeTool`): `searchArchieCatalog` (local OAI mirror), `searchAlleGroningers`, `searchBeeldbank`, `searchOpenArch`, plus Tavily-backed `searchGroningerarchieven` / `searchPoparchief…` / `searchFilmbank…` / `searchGroningerkentekens`. UI labels in `src/i18n/{nl,en}.json`: a new tool without a label falls through to `"{name} aangeroepen"`.

**OAI-PMH catalog:** `server/scripts/harvest.js` mirrors Groninger Archieven EAD finding aids into `$DATA_DIR/archie_catalog.db` (SQLite + FTS5). Details: `docs/oai-harvester.md`.

**Deployment:** Contabo VPS. Seed the catalog DB locally (`node server/scripts/harvest.js`, ~30 min), then upload it; never run the harvest on the live VM.
