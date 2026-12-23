# 0004. Suggestion rules live in rules.js as data

Status: Accepted

## Context
The "Try this next brew" card and the Insights suggestions need to be tunable without touching rendering code. The rules come from a JSON spec: roast baselines, and diagnostic rules with priorities, conditions, and actions.

## Decision
`rules.js` holds the spec as a `BREW_RULES` object, loaded by a plain script tag before `app.js`. `app.js` maps each brew to tags (`sour`, `bitter`, `stalled`, `sputtered_early`, `low_yield`), takes the lowest-priority-number rule whose conditions match, and shows its primary and secondary actions. Grind deltas are applied to the brew's grind and clamped to `typical_grind_range`.

## Consequences
- Tuning a rule means editing `rules.js` only. A JS file (not `.json`) avoids an async fetch and works offline through the service worker.
- How logged data becomes tags (e.g. extraction ≥ 4 means `bitter`, yield/dose 15% under your median means `low_yield`) is in `tagsOf()` in `app.js`. Those cutoffs are our choices, not from the spec.
- Rules are heuristics from general moka pot guidance, not validated against data.
