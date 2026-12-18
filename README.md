# brew-journal

Mobile-first, zero-backend journal for daily Moka pot brews. Vanilla HTML/CSS/JS, no build step.

- Data lives in `localStorage` (key `brewjournal.v1`). Export JSON/CSV and import JSON from the Insights tab.
- The brew timer holds a Wake Lock so the screen stays on (needs HTTPS or localhost).
- Default gear: 6-cup Diego Moka pot, Baratza Encore.

## Run

    python3 -m http.server 8000   # then open http://localhost:8000

## Deploy

Static files only: `index.html`, `styles.css`, `app.js`. Point Vercel or GitHub Pages at the repo root.

## Try it

Brew tab → "Load sample data" adds one bag and six brews (the latest is pending taste), so Insights and "Clone Yesterday's Brew" work immediately.
