# brew-journal

Mobile-first, zero-backend journal for daily Moka pot brews. Vanilla HTML/CSS/JS, no build step.

- Data lives in `localStorage` (key `brewjournal.v1`). Export JSON/CSV and import JSON from the Insights tab.
- The brew timer holds a Wake Lock so the screen stays on (needs HTTPS or localhost).
- Brew flow: Prep → Timer → Finish → Add-ins. Coffee and drink are rated 1–10; leftover water is calculated.
- Gear: moka pots and bean bags are inventories (Gear tab); the grinder is a Baratza Encore.
- Suggestions come from the rules in `rules.js`.

## Run

    python3 -m http.server 8000   # then open http://localhost:8000

## Deploy

Static files only: `index.html`, `styles.css`, `app.js`. Point Vercel or GitHub Pages at the repo root.

## Try it

Brew tab → "Load sample data" adds one bag and six brews (the latest is pending taste), so Insights and "Clone Yesterday's Brew" work immediately.

## Icons

`icon.svg` is the source. `icon-192.png`, `icon-512.png` and `apple-touch-icon.png` (180px) are rendered from it. The artwork stays inside the central safe zone so it works as a maskable icon.
