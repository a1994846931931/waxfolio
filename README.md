# waxfolio

**a sealed reader** — small, self-hosted controlled PDF reading: encrypt at rest, decrypt for online preview.

Current scope: **upload / encrypt / store / read**. Open access is the default for local trials. Organizational login: `docs/Auth.md`. Do not expose open mode on untrusted networks.

## Quick start

```bash
cp .env.example .env
# Set FILE_ENCRYPTION_KEY (64 hex chars):
#   openssl rand -hex 32

npm install
npm run dev
```

Open in a browser:

- Reader: `http://localhost:3080/`
- Admin: `http://localhost:3080/admin`

(If `PUBLIC_PATH_PREFIX` is set, prepend that prefix to the paths.)

## Preview & watermark

The reader uses **PDF.js** (`pdfjs-dist`) to paint each page onto a canvas, then draws the watermark into the same bitmap (so “Save image” still includes it). Default text comes from `WATERMARK_LABEL` in `.env`. Stored PDFs on disk stay unmarked; fetching via the API can still yield a clean copy — locking down downloads needs auth and a download pipeline later.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server with reload |
| `npm run build` | Compile to `dist/` |
| `npm start` | Build, then run |
| `npm run start:prod` | Run existing `dist/` (build on the host first) |

## License

MIT. Third-party notices: `THIRD_PARTY_NOTICES.md`. Design: `docs/Design.md`. Auth: `docs/Auth.md`. UI: `docs/UI.md`.
