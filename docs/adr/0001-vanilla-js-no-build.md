# 0001. Vanilla JS, no framework or build step

Status: Accepted

## Context
The app is a small single-user journal with four views. It must deploy as static files and stay easy to change months later without tooling upgrades.

## Decision
Use plain HTML, CSS and JavaScript in three files (`index.html`, `styles.css`, `app.js`). Views are string templates re-rendered from state. Events use one delegated listener keyed on `data-*` attributes. Charts are hand-written SVG.

## Consequences
- No install, bundler or dependency updates. Deploys by copying files.
- Re-rendering replaces the DOM, so inputs commit on `change` and are not re-rendered mid-typing.
- `app.js` will grow. If it gets hard to navigate, split into ES modules before considering a framework.
- Adopting a framework or build step needs a new ADR.
