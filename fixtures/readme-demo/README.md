# README demo fixture

Ephemeral data used only by `npm run screenshots`.

- **Source of truth:** `scripts/capture-readme-screenshots.mjs` rebuilds sample folders/files via the HTTP API.
- **`runtime/`:** temporary `DATA_DIR` for that run (gitignored). Never point production or local `./data` here.
- Screenshots land in `docs/screenshots/` — see that folder’s README for viewport and naming rules.
