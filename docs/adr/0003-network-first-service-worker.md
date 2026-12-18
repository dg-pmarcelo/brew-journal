# 0003. Network-first service worker

Status: Accepted

## Context
The app should open offline (weak kitchen Wi-Fi) and be installable to the home screen. Deploys should reach the user without manual cache busting.

## Decision
`sw.js` precaches the app files on install, then serves network-first and falls back to the cache when offline. Successful responses refresh the cache.

## Consequences
- Updates appear on the next online load; no version bump needed for normal deploys.
- New static files must be added to `FILES` in `sw.js` to be available offline on first visit.
- Bump `CACHE` only to purge old caches.
- Slightly slower loads on bad networks than cache-first, since the network is tried first.
