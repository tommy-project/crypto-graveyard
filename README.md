# Crypto Graveyard

A read-only graveyard of dead memecoins — verified by contract address, not
vibes. Static front-end (no backend, no build step) served as-is by GitHub
Pages. Live price/liquidity comes from the public DexScreener API with a
snapshot fallback, so the graveyard never renders empty.

## Contents

- `index.html` — single-page shell (header, stats bar, controls, graveyard
  grid, detail panel).
- `src/css/graveyard.css` — styling.
- `src/js/` — modules: `app.js` (entry), `dexscreener.js`, `render.js`,
  `detail.js`, `filters.js`, `bury.js`, `stats.js`.
- `src/data/graveyard.json` — curated death registry (the seed data).
- `LICENSE` — MIT.

## Data

The registry ships with 15 verified-dead Solana tokens, keyed by contract
address (names repeat; never trust a name search). Each entry stores a
last-known snapshot of price/liquidity/market-cap plus a source URL. See
`.kiro/specs/crypto-graveyard/` for the design, tasks, and research notes.

## Deploy

The site is fully static: `index.html` plus `src/` served from the repo
root, with no build step, no secrets, and no API key. Two ways to publish:

- **GitHub Pages (workflow):** push to `main` and
  `.github/workflows/pages.yml` uploads the repo root as the Pages
  artifact and deploys it. Enable Pages with *Settings → Pages → Source:
  GitHub Actions*.
- **GitHub Pages (deploy from branch):** alternatively set *Settings →
  Pages → Source: Deploy from a branch*, branch `main`, folder `/ (root)*.

Once enabled, the site is served at
`https://<owner>.github.io/<repo-name>/`. All asset paths in `index.html`
and `src/` are relative, so the subpath works with no configuration.

The site also works offline / from `file://`: if the DexScreener API is
unreachable, the graveyard renders from the bundled snapshots.

## License

MIT — see [LICENSE](LICENSE). Copyright (c) 2026 Tommy Wijaya.
