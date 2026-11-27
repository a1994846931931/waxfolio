<p align="center">
  <img src="public/assets/logo-square-640.png" width="96" height="96" alt="waxfolio" />
</p>

# waxfolio

**a sealed reader** — small, self-hosted controlled reading for PDF / DOCX / XLSX: encrypt at rest, decrypt for online preview. Legacy `.doc` / `.xls` import as PDF via server conversion.

Product mark: `public/assets/favicon.svg` (site / tab), `public/assets/logo-square.svg` and `logo-square-640.png` (WeChat Work and other square app slots). Mascot source sheets (not wired into UI yet): `docs/brand/`. Details: `docs/UI.md`.

## What it is

waxfolio is a **controlled reading** surface for teams that need documents online without treating every preview as a free download:

- **Encrypt at rest** — uploaded blobs are stored encrypted; the reader decrypts for preview in session.
- **Workspaces** — each workspace is an isolation boundary (catalog, members, uploads) with a sidebar switcher.
- **Document deep links** — `/?ws=<workspaceId>&d=<fileId>` (the 16-char file id) is a shareable pointer. The link does **not** grant access; the recipient must already be allowed to read that workspace.
- **Open mode** for local trials; organizational login for real deploys (`docs/Auth.md`). Do not expose open mode on untrusted networks.

<p align="center">
  <img src="docs/screenshots/reader-library.png" width="720" alt="Reader library with demo Guides folder" />
</p>

<p align="center">
  <img src="docs/screenshots/reader-deeplink.png" width="720" alt="Document opened via deep link with Copy link feedback" />
</p>

Current scope: **upload / encrypt / store / read**, plus workspaces and non-granting deep links. Screenshots above are produced by `npm run screenshots` from a disposable demo `DATA_DIR` (never your local `./data`).

## Reading experience

- **PDF:** PDF.js virtualizes near-viewport pages onto canvas (fit-width / zoom / page jump / keyboard nav), then stamps a tiled watermark into the bitmap. Watermark size and spacing scale with the page so zoom-out cannot open clean gaps; “Save image” still includes it.
- **DOCX / XLSX:** rendered in the browser (`docx-preview` / SheetJS) with a **CSS watermark overlay** (brick/stagger rows like the PDF stamp; still weaker than canvas — DevTools can remove it). Preview host blocks select/copy/cut/context menu and common copy shortcuts to reduce casual redistribution.
- **Copy link** in the reader toolbar builds a URL with `ws` + `d` for colleagues who already have permission.

<p align="center">
  <img src="docs/screenshots/reader-pdf.png" width="720" alt="PDF preview with tiled watermark and zoom controls" />
</p>

Supported uploads: **PDF**, **DOCX**, **XLSX** as originals. Legacy **DOC** / **XLS** convert to **PDF** on import (reamkit; substitute fonts from local `@expo-google-fonts/*`, no CDN at convert time).

In SSO mode, logged-in viewers get `displayName · id`; otherwise the site default from settings / `WATERMARK_LABEL` is used. Stored blobs stay unmarked; fetching via the API can still yield a clean copy — locking down downloads needs a download pipeline later.

## Workspaces & admin

Readers browse the library; workspace managers upload, organize folders, and manage members from **工作区管理**. The workspace switcher lives in the sidebar (not the top nav). System settings (brand, watermark label, users, notifications) are separate peer pages for system admins — see `docs/UI.md`.

<p align="center">
  <img src="docs/screenshots/admin-files.png" width="720" alt="Workspace admin files view with upload card" />
</p>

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

## Scripts

| Command | Description |
|---------|-------------|
| `npm run dev` | Dev server with reload |
| `npm run build` | Compile to `dist/` |
| `npm start` | Build, then run |
| `npm run start:prod` | Run existing `dist/` (build on the host first) |
| `./package.sh` | Build a release tarball (excludes `.env` / `data` / `node_modules`) |
| `npm run screenshots` | Rebuild demo data and refresh `docs/screenshots/*.png` (isolated port / DATA_DIR) |

Production layout, reverse-proxy path prefix (`BASE_URL` vs `PUBLIC_PATH_PREFIX`), optional PM2, and optional WeCom app messaging: `docs/Deploy.md`. Screenshot conventions: `docs/screenshots/README.md`.

## License

MIT. Third-party notices: `THIRD_PARTY_NOTICES.md`. Design: `docs/Design.md`. Auth: `docs/Auth.md`. UI: `docs/UI.md`. Deploy: `docs/Deploy.md`.
