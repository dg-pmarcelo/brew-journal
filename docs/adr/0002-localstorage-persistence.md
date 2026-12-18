# 0002. Persist in localStorage

Status: Accepted

## Context
The app has no backend and one user per device. Data is small (a brew a day).

## Decision
Store `{ beans, brews, draft }` as JSON under the key `brewjournal.v1`. Provide JSON export/import and CSV export as the backup path. The in-progress brew (`draft`, including timer timestamps) is stored too, so a reload mid-brew keeps the timer.

## Consequences
- No accounts or sync. Data lives in one browser; clearing site data deletes it, so export regularly.
- The storage key and record shape are a contract with existing data. Changing them needs a migration that preserves old records (bump to `brewjournal.v2` and convert).
- If multi-device sync is ever needed, that is a new ADR.
