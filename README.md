<p align="center">
  <img src="public/assets/logo-square.svg" width="96" height="96" alt="waxfolio" />
</p>

# waxfolio

**a sealed reader** — small, self-hosted controlled reading for PDF / DOCX / XLSX: encrypt at rest, decrypt for online preview. Legacy `.doc` / `.xls` import as PDF via server conversion.

Product mark: `public/assets/favicon.svg` (site / tab), `public/assets/logo-square.svg` and `logo-square-640.png` (WeChat Work and other square app slots). Mascot source sheets (not wired into UI yet): `docs/brand/`. Details: `docs/UI.md`.

Current scope: **upload / encrypt / store / read**, plus **workspaces** (isolation boundary with a sidebar switcher) and **document deep links** (`/?ws=&d=` — shareable short codes that do not grant access). Open access is the default for local trials. Organizational login: `docs/Auth.md`. Do not expose open mode on untrusted networks.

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

(Behind a reverse proxy, open the public prefix from `PUBLIC_PATH_PREFIX`; local direct access stays at the paths above.)

## Preview & watermark

Supported uploads: **PDF**, **DOCX**, **XLSX** as originals. Legacy **DOC** / **XLS** convert to **PDF** on import (reamkit; substitute fonts from local `@expo-google-fonts/*`, no CDN at convert time).

- **PDF:** PDF.js virtualizes near-viewport pages onto canvas (fit-width / zoom / page jump / keyboard nav), then stamps a tiled watermark into the bitmap (size/spacing scale with the page so zoom-out cannot open clean gaps; “Save image” still includes it).
- **DOCX / XLSX:** rendered in the browser (`docx-preview` / SheetJS) with a **CSS watermark overlay** (brick/stagger rows like the PDF stamp; still weaker than canvas — DevTools can remove it). Preview host blocks select/copy/cut/context menu and common copy shortcuts to reduce casual redistribution.

In SSO mode, logged-in viewers get `displayName · id`; otherwise the site default from settings / `WATERMARK_LABEL` is used. Stored blobs stay unmarked; fetching via the API can still yield a clean copy — locking down downloads needs a download pipeline later.

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server with reload |
| `npm run build` | Compile to `dist/` |
| `npm start` | Build, then run |
| `npm run start:prod` | Run existing `dist/` (build on the host first) |
| `./package.sh` | Build a release tarball (excludes `.env` / `data` / `node_modules`) |

Production layout, reverse-proxy path prefix (`BASE_URL` vs `PUBLIC_PATH_PREFIX`), optional PM2, and optional WeCom app messaging: `docs/Deploy.md`.

## License

MIT. Third-party notices: `THIRD_PARTY_NOTICES.md`. Design: `docs/Design.md`. Auth: `docs/Auth.md`. UI: `docs/UI.md`. Deploy: `docs/Deploy.md`.
