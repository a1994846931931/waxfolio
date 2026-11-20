import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import dotenv from 'dotenv'

/** App root: parent of `src/` (dev) or `dist/` (prod). */
const appRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

// Version dir `.env` first; shared parent `.env` fills missing keys (dotenv does not override).
dotenv.config({ path: path.join(appRoot, '.env') })
dotenv.config({ path: path.join(appRoot, '..', '.env') })

function requireHexKey(value: string | undefined): Buffer {
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) {
    throw new Error(
      'FILE_ENCRYPTION_KEY must be 64 hex characters (32 bytes). See .env.example',
    )
  }
  return Buffer.from(value, 'hex')
}

function normalizePrefix(raw: string | undefined): string {
  if (!raw) return ''
  let p = raw.trim()
  if (!p.startsWith('/')) p = `/${p}`
  if (p.endsWith('/')) p = p.slice(0, -1)
  return p === '/' ? '' : p
}

/** Versioned deploy dirs look like v63 / V35 / v1.2 — shared state lives one level up. */
function isVersionedDeployDirName(name: string): boolean {
  return /^[vV]\d+/.test(name)
}

function resolveDataDir(): string {
  if (process.env.DATA_DIR) {
    return path.resolve(process.env.DATA_DIR)
  }
  if (isVersionedDeployDirName(path.basename(appRoot))) {
    return path.resolve(appRoot, '..', 'data')
  }
  return path.resolve(appRoot, 'data')
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/$/, '')
  try {
    const u = new URL(trimmed)
    if (u.pathname && u.pathname !== '/') {
      console.warn(
        `[waxfolio] BASE_URL should be origin only (no path). Got "${u.pathname}". ` +
          `Put the path in PUBLIC_PATH_PREFIX to avoid doubled or missing prefixes.`,
      )
    }
  } catch {
    /* ignore invalid URL; downstream may still work for local trials */
  }
  return trimmed
}

const dataDir = resolveDataDir()
const maxUploadMb = Number(process.env.MAX_UPLOAD_MB || '50')

const bridgeBaseUrl = (process.env.WECOM_OAUTH_BASE_URL || '').trim().replace(/\/$/, '')
const bridgeClientId = (process.env.WECOM_OAUTH_CLIENT_ID || '').trim()
const bridgeSecret = (process.env.AUTH_BRIDGE_SECRET || '').trim()
const bridgeConfigured = Boolean(bridgeBaseUrl && bridgeClientId && bridgeSecret)

const wecomMessageEnabled = process.env.WECOM_MESSAGE_ENABLED === '1'
const wecomMessageDryRun = process.env.WECOM_MESSAGE_DRY_RUN === '1'
const wecomCorpId = (process.env.WECOM_CORP_ID || '').trim()
const wecomAgentIdRaw = (process.env.WECOM_AGENT_ID || '').trim()
const wecomAgentId = wecomAgentIdRaw ? Number(wecomAgentIdRaw) : 0
const wecomAgentSecret = (process.env.WECOM_AGENT_SECRET || '').trim()
const wecomHasCredentials = Boolean(
  wecomCorpId && wecomAgentIdRaw && Number.isFinite(wecomAgentId) && wecomAgentId > 0 && wecomAgentSecret,
)
/** Enabled + (dry-run without secrets, or full credentials). */
const wecomMessageReady =
  wecomMessageEnabled && (wecomMessageDryRun || wecomHasCredentials)

export const config = {
  appRoot,
  port: Number(process.env.PORT || '3080'),
  baseUrl: normalizeBaseUrl(process.env.BASE_URL || 'http://localhost:3080'),
  publicPathPrefix: normalizePrefix(process.env.PUBLIC_PATH_PREFIX),
  dataDir,
  blobsDir: path.join(dataDir, 'blobs'),
  brandDir: path.join(dataDir, 'brand'),
  /** Custom topbar logo (PNG); absence means no custom logo. */
  logoPath: path.join(dataDir, 'brand', 'logo.png'),
  catalogPath: path.join(dataDir, 'catalog.json'),
  workspacesPath: path.join(dataDir, 'workspaces.json'),
  settingsPath: path.join(dataDir, 'settings.json'),
  fileEncryptionKey: requireHexKey(process.env.FILE_ENCRYPTION_KEY),
  maxUploadBytes: Math.max(1, maxUploadMb) * 1024 * 1024,
  /** Default preview watermark; overridden by settings.reader.watermarkLabel when set. */
  watermarkLabel: (process.env.WATERMARK_LABEL || '内部预览').trim() || '内部预览',
  auth: {
    bridgeConfigured,
    bridgeBaseUrl,
    clientId: bridgeClientId,
    bridgeSecret,
    bridgeIss: (process.env.AUTH_BRIDGE_ISS || 'wecom-oauth').trim() || 'wecom-oauth',
    bridgeAud: (process.env.AUTH_BRIDGE_AUD || '').trim(),
    bridgeGoPath: (process.env.WECOM_OAUTH_GO_PATH || '/api/v1/wecom/go').trim() || '/api/v1/wecom/go',
    sessionSecret: (process.env.AUTH_SESSION_SECRET || '').trim(),
    sessionTtlMs: Math.max(
      60_000,
      Number(process.env.AUTH_SESSION_TTL_MS || String(4 * 60 * 60 * 1000)),
    ),
    sessionTouchIntervalMs: Math.max(
      30_000,
      Number(process.env.AUTH_SESSION_TOUCH_INTERVAL_MS || String(5 * 60 * 1000)),
    ),
    sessionPersist: process.env.AUTH_SESSION_PERSIST !== '0',
    usersPath: process.env.AUTH_USERS_FILE
      ? path.resolve(process.env.AUTH_USERS_FILE)
      : path.join(dataDir, 'users.json'),
    sessionsPath: path.join(dataDir, 'sessions.json'),
    defaultRole: (process.env.AUTH_DEFAULT_ROLE || 'user').trim() || 'user',
  },
  /**
   * Optional WeCom (企业微信) app messaging — off by default for open-source deploys.
   * Login bridge (`WECOM_OAUTH_*`) is separate; messaging uses corp agent credentials.
   */
  wecomMessage: {
    enabled: wecomMessageEnabled,
    dryRun: wecomMessageDryRun,
    ready: wecomMessageReady,
    corpId: wecomCorpId,
    agentId: wecomAgentId,
    agentSecret: wecomAgentSecret,
    templateWorkspaceAdmin: (process.env.WECOM_MSG_TEMPLATE_WORKSPACE_ADMIN || '').trim(),
    templateWorkspaceAdminRevoked: (
      process.env.WECOM_MSG_TEMPLATE_WORKSPACE_ADMIN_REVOKED || ''
    ).trim(),
    templateMemberAdded: (process.env.WECOM_MSG_TEMPLATE_MEMBER_ADDED || '').trim(),
    templateWelcome: (process.env.WECOM_MSG_TEMPLATE_WELCOME || '').trim(),
  },
}

/** Safe status for system-admin UI (no secrets). */
export function getWecomMessagePublicStatus(): {
  enabled: boolean
  ready: boolean
  dryRun: boolean
} {
  return {
    enabled: config.wecomMessage.enabled,
    ready: config.wecomMessage.ready,
    dryRun: config.wecomMessage.dryRun,
  }
}

/** Warn once at boot when messaging is requested but not ready. */
export function warnWecomMessageConfig(): void {
  if (!config.wecomMessage.enabled) return
  if (config.wecomMessage.ready) return
  console.warn(
    '[wecom/message] WECOM_MESSAGE_ENABLED=1 but credentials incomplete ' +
      '(need WECOM_CORP_ID, WECOM_AGENT_ID, WECOM_AGENT_SECRET) and DRY_RUN is off — sends will be skipped',
  )
}

export function ensureDataDirs(): void {
  fs.mkdirSync(config.blobsDir, { recursive: true })
  fs.mkdirSync(config.brandDir, { recursive: true })
  if (!fs.existsSync(config.catalogPath)) {
    fs.writeFileSync(
      config.catalogPath,
      `${JSON.stringify({ version: 1, folders: [], files: [] }, null, 2)}\n`,
      'utf8',
    )
  }
  // workspaces.json is created lazily by workspaceStore.ensureWorkspaces()
  if (!fs.existsSync(config.settingsPath)) {
    fs.writeFileSync(
      config.settingsPath,
      `${JSON.stringify(
        {
          version: 1,
          brand: { title: 'waxfolio' },
          reader: { watermarkLabel: '' },
        },
        null,
        2,
      )}\n`,
      'utf8',
    )
  }
}
