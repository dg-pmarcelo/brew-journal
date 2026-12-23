# AGENTS.md

brew-journal is a mobile-first, zero-backend web app for logging daily Moka pot brews. Vanilla HTML/CSS/JS, no build step, all data in `localStorage`. Deployed as static files (Vercel or GitHub Pages).

## Commands

- Serve locally: `python3 -m http.server 8000` (service worker and Wake Lock need localhost or HTTPS)
- Syntax check: `node --check app.js && node --check sw.js`
- No test suite yet. After changes, load the app, use "Load sample data" on the Brew tab, and click through Clone → Timer → Finish → History → Insights.

## Principles

- Choose the simplest thing that works. Three similar lines beat a premature abstraction.
- Don't add features, settings, or dependencies that weren't asked for.
- Read before writing: follow the patterns already in `app.js` (state `S`, `render()`, `data-*` attributes with one delegated click handler).
- Comments explain why, not what. Names should make the code readable on their own.

## Boundaries

- **Ask first:** adding a dependency, build step, framework, or backend; changing the stored data shape; adding a new top-level file.
- **Never:** rename the `brewjournal.v1` storage key or change record fields without a migration that keeps existing data; commit secrets; edit the PNG icons by hand (re-render them from `icon.svg`).
- **Always:** keep it usable one-handed on a phone (large tap targets, dark low-contrast palette); escape user text with `esc()` before putting it in HTML; update `README.md` when behavior changes.

## Data and offline

- Shape of `beans`, `pots` and `brews` is defined by `seed()` and `saveBrew()` in `app.js`. A brew with `rating == null` is "Pending Taste". Ratings are 1–10; extraction is 1–5.
- Stored data carries `schema` (`SCHEMA` in `app.js`). Changing a record field means bumping it and extending `migrate()` so old data and imports still load.
- Suggestion rules and pot notes are data in `rules.js`; how logged data maps to rule tags is `tagsOf()` in `app.js`.
- `sw.js` is network-first with a cache fallback. Add new static files to its `FILES` list.

## Docs

- Record hard-to-reverse decisions as short ADRs in `docs/adr/` (context, decision, consequences). Don't edit an accepted ADR; add a new one that supersedes it. Index: `docs/adr/README.md`.
