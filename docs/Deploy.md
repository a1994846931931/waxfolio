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
# → waxfolio_v2.0.0_g<sha>_<timestamp>.tar.gz   # filename uses package.json version; 2.0.0 is illustrative only
```

The archive includes `dist/`, `public/`, lockfile, `deploy.sh`, `ecosystem.config.cjs`, license, and `.env.example`. It excludes `node_modules`, `.env`, `data/`, and `src/`.

### PM2 helper (optional)

```bash
mkdir -p /opt/waxfolio/v2
tar xzf waxfolio_v2.0.0_g….tar.gz -C /opt/waxfolio/v2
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

## WeCom app messaging (optional)

Off by default. Separate from the OAuth login bridge (`WECOM_OAUTH_*`).

| Variable | Default | Meaning |
|----------|---------|---------|
| `WECOM_MESSAGE_ENABLED` | `0` | Master switch (`1` to enable) |
| `WECOM_CORP_ID` | empty | Corp ID |
| `WECOM_AGENT_ID` | empty | Custom app AgentId |
| `WECOM_AGENT_SECRET` | empty | Custom app Secret |
| `WECOM_MESSAGE_DRY_RUN` | `0` | `1` = log only (secrets optional) |
| `WECOM_MSG_TEMPLATE_WORKSPACE_ADMIN` | empty | Optional admin-grant body override |
| `WECOM_MSG_TEMPLATE_WORKSPACE_ADMIN_REVOKED` | empty | Optional admin-revoked body override |
| `WECOM_MSG_TEMPLATE_MEMBER_ADDED` | empty | Optional member-added body override |
| `WECOM_MSG_TEMPLATE_WELCOME` | empty | Optional welcome body override |

When enabled, waxfolio can send template cards via the WeCom app: (1) after a user is **newly** granted workspace admin outside the add-members dialog; (2) when a workspace admin is **demoted or removed** (not self-resign; reader-only removals stay silent); (3) when a workspace admin adds members with `notify: true`; (4) system-admin probes from Settings → 通知. `touser` = local user id / SSO userid. Membership writes never fail because of messaging errors.

**Dry-run (no WeCom account needed):**

```bash
WECOM_MESSAGE_ENABLED=1
WECOM_MESSAGE_DRY_RUN=1
```

Then appoint an admin; server logs show `[wecom/message] dry-run` with `touser` and body.

**UI probe:** System settings → 通知 → 欢迎通知 / 管理员通知（选工作区 + 用户）。

**API probe (system admin session cookie required):**

```bash
curl -sS -X POST "$BASE_URL$PUBLIC_PATH_PREFIX/api/system/wecom/welcome" \
  -H 'Content-Type: application/json' \
  -H "Cookie: …" \
  -d '{"userIds":["your-userid"]}'

curl -sS -X POST "$BASE_URL$PUBLIC_PATH_PREFIX/api/system/wecom/admin-granted" \
  -H 'Content-Type: application/json' \
  -H "Cookie: …" \
  -d '{"workspaceId":"default","userIds":["your-userid"]}'
```

Also: `POST /api/system/wecom/test-message` with optional `{ "userId", "workspaceId" }`.

App must allow「发送应用消息」; recipients must be in the app’s visible range. Sender display name/icon come from the WeCom admin console, not from waxfolio env.

Cards use `template_card` and point buttons at `/open-browser?u=…` (same-origin only). That page tells users to copy the link into a system browser. Set `BASE_URL` to a phone-reachable origin so icons and the bridge page load.

## Security notes

- Default auth mode is open for local trials — do not expose it on untrusted networks. See `docs/Auth.md`.
- Never ship `.env` or `data/` inside release archives or images.
