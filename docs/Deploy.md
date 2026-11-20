# Deploy

Self-hosted Node deploy for **waxfolio**. Docker is optional and not required.

## Quick production run

```bash
cp .env.example .env
# set FILE_ENCRYPTION_KEY, and BASE_URL if not localhost

npm install
npm run build
npm run start:prod
```

Or unpack a release tarball from `./package.sh`, then:

```bash
npm install --omit=dev
npm run start:prod
```

## Environment contract (path prefix)

Reverse proxies often mount the app under a path (e.g. `https://host/docs/`) and may strip that prefix before forwarding.

| Variable | Meaning |
|----------|---------|
| `BASE_URL` | **Origin only** — `https://host` (no path). Used for absolute redirects / OAuth return URLs. |
| `PUBLIC_PATH_PREFIX` | Public URL prefix — `/docs` or empty for site root. Used for redirects, OAuth return URLs, and cookie `Path`. The Node process still serves at **root** (`/api`, `/`, …). |
| `DATA_DIR` | Optional override for catalog / blobs / sessions. |

**Do not** put the path into both variables. If `BASE_URL` contains a pathname, the process logs a warning — that pattern commonly causes missing or doubled prefixes.

Absolute URLs are built as: `BASE_URL` + `PUBLIC_PATH_PREFIX` + app path.

Trust proxy headers (`X-Forwarded-Proto`, `X-Forwarded-Host`, `X-Forwarded-For`) at your reverse proxy. Cookie `Secure` follows the forwarded protocol.

**Recommended nginx mode (strip prefix):** `location /prefix/` + `proxy_pass http://127.0.0.1:PORT/;` (trailing slash on `proxy_pass`). The browser keeps `/prefix/...`; nginx forwards `/...` to Node. Set `PUBLIC_PATH_PREFIX=/prefix` so login redirects and bridge callbacks still use the public path.

## Versioned directory layout (optional)

Useful when you want fast rollback without overwriting the running tree:

```text
/opt/waxfolio/
  .env                 # shared config (preferred)
  data/                # shared state: catalog, blobs, users, sessions
  logs/                # optional shared access logs
  v1/                  # one release (PM2 cwd)
  v2/
```

Rules:

- Unpack each release into a **new** directory (`vN`, or any name matching `v` + digits).
- Keep `.env` and `data/` on the **shared parent**. When the app directory name matches `v\d+…` and `DATA_DIR` is unset, data defaults to `../data`.
- The process loads `./.env` then `../.env` (local keys win).
- Switch versions by starting the process from the new directory (do not only restart an old cwd).

### Release tarball

```bash
./package.sh
# → waxfolio_v0.3.2_g<sha>_<timestamp>.tar.gz
```

The archive includes `dist/`, `public/`, lockfile, `deploy.sh`, `ecosystem.config.cjs`, license, and `.env.example`. It excludes `node_modules`, `.env`, `data/`, and `src/`.

### PM2 helper (optional)

```bash
mkdir -p /opt/waxfolio/v2
tar xzf waxfolio_v….tar.gz -C /opt/waxfolio/v2
cd /opt/waxfolio/v2
./deploy.sh    # npm install --omit=dev, replace PM2 process, start from this cwd
```

`deploy.sh` does **not** set an organization-specific path prefix. Configure `PUBLIC_PATH_PREFIX` in the shared `.env` when needed.

Without PM2, from the release directory:

```bash
npm install --omit=dev
npm run start:prod
```

## Reverse proxy sketch

Strip-prefix (recommended):

```nginx
location /your-prefix/ {
  proxy_pass http://127.0.0.1:3080/;   # trailing slash → strip /your-prefix
  proxy_http_version 1.1;
  proxy_set_header Host $host;
  proxy_set_header X-Real-IP $remote_addr;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Forwarded-Proto $scheme;
  proxy_set_header X-Forwarded-Prefix /your-prefix;
}
location = /your-prefix {
  return 301 https://$host/your-prefix/;
}
```

Then set:

```bash
BASE_URL=https://your.example
PUBLIC_PATH_PREFIX=/your-prefix
PORT=3080
```

Preserve-prefix also works (`proxy_pass http://127.0.0.1:PORT;` with no URI path): the app dual-mounts under `PUBLIC_PATH_PREFIX`. Prefer strip + env prefix so nginx configs stay consistent across services.

## Security notes

- Default auth mode is open for local trials — do not expose it on untrusted networks. See `docs/Auth.md`.
- Never ship `.env` or `data/` inside release archives or images.
