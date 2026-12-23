# 0005. Schema v2: °C, g/mL, ratings out of 10, add-ins

Status: Accepted

## Context
Water temp was a word (Cold…Boiling), water level was free text, leftover water was typed in, ratings were 1–5, and there was no place to record what is added to the cup. We wanted numbers that can be compared and calculated.

## Decision
- `waterTemp` is °C. `waterAmount` is g/mL and replaces `waterLevel`.
- Leftover water is calculated as `waterAmount − yield` and not stored.
- `rating` is 1–10. A second nullable `drinkRating` rates the drink with additions.
- New nullable fields: `extraWater`, `cream`, `milk`, `syrup` (g/mL). The Brew flow gets a fourth step, Add-ins.
- The storage key stays `brewjournal.v1`. Saved data and exports carry `schema: 2`, and `migrate()` upgrades older data on load and import: ratings ×2, Cold/Warm/Hot/Boiling → 20/80/90/100 °C, old water level and typed leftover dropped.

## Consequences
- Old backups still import.
- Extraction stays 1–5 (it is a taste axis, not a score), and rule thresholds that used ratings now use the 1–10 scale.
- Leftover is approximate because the grounds absorb water.
- Future shape changes should bump `SCHEMA` and extend `migrate()`.
