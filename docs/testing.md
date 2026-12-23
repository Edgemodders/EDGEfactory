---
title: Tests
---

# Tests

Every test of EDGEfactory, with its steps for running again and each run's result. Hand tests are numbered steps the owner runs; automated checks run with `npm test` and in the **Check** workflow.

## Automated

| Check | What |
|---|---|
| `npm run typecheck` | The extension's types |
| `npm run build` | The bundle |
| `npm test` | Unit tests in `test/` (3 at S0: the docs link, the side bar's view and command, and EDGEfx's buttons file) |

## Hand tests

None yet. S0 has nothing to run by hand beyond the extension starting (F5, **Run EDGEfactory**: the EDGEfactory icon shows in the activity bar, and its Pipelines view links to the docs); not run.
