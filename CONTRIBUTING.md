# Contributing

Thanks for helping. Bug reports, indicators, data-feed adapters and docs fixes are all welcome.

## Setup

```bash
git clone https://github.com/egorfedorov/deskr-terminal.git
cd deskr-terminal
npm install
npm run demo        # builds and serves http://localhost:5173/examples/
npm test            # unit tests (node:test + jsdom)
npm run typecheck
```

## Ground rules

- **Zero runtime dependencies.** The core is plain TypeScript and Canvas 2D. React is an optional peer dependency used only by `deskr-terminal/react`.
- **No network calls from the core.** Everything goes through a `DataFeed` adapter.
- **Indicators:** one value per bar, `NaN` until warm, **no lookahead** (a value at bar *i* may only use bars ≤ *i*). The test suite checks this for every built-in indicator; add yours to `src/indicators.ts` and it is covered automatically.
- **No keys or secrets** in code, examples or tests. Sample feeds use public market-data endpoints only.
- Keep the look flat and crisp: no gradients, no shadows on the chart.
- TypeScript `strict`. Run `npm run typecheck && npm test` before you open a PR.

## Pull requests

1. Fork, branch from `main`, keep the change focused.
2. Add or update a test when you change behaviour.
3. Describe what changed and how you checked it (a short screen recording helps for UI changes).

By contributing you agree that your contribution is licensed under the MIT License.

## Reporting security issues

Please do not open a public issue. See [SECURITY.md](SECURITY.md).
