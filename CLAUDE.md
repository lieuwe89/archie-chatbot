# CLAUDE.md — archie-chatbot

AI chatbot for the Groninger Archieven. Live at `playground.lieuwejongsma.nl/archie`.

**Stack:** React + Vite + Tailwind (client) · Node.js/Express + better-sqlite3 + LanceDB (server) · `bcrypt` + `jsonwebtoken` auth · multi-provider LLM abstraction (Gemini / Claude / OpenRouter) under `server/providers/`.

**Node 20.19.3** (`.nvmrc`): `better-sqlite3@12` does not compile against Node 25, so always run `eval "$(fnm env)"; fnm use 20.19.3` before scripts. Commands: `npm run dev` (server + client), `npm run build`, `npm start`.

**Search tools** registered in `server/archieTools.js` (Gemini-style function declarations, dispatched by `executeTool`): `searchArchieCatalog` (local OAI mirror), `searchAlleGroningers`, `searchBeeldbank`, `searchOpenArch`, plus Tavily-backed `searchGroningerarchieven` / `searchPoparchief…` / `searchFilmbank…` / `searchGroningerkentekens`. UI labels in `src/i18n/{nl,en}.json`: a new tool without a label falls through to `"{name} aangeroepen"`.

**OAI-PMH catalog:** `server/scripts/harvest.js` mirrors Groninger Archieven EAD finding aids into `$DATA_DIR/archie_catalog.db` (SQLite + FTS5). Details: `docs/oai-harvester.md`.

**Deployment:** Contabo VPS. Seed the catalog DB locally (`node server/scripts/harvest.js`, ~30 min), then upload it; never run the harvest on the live VM.
