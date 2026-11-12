import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { normalizeRole } from './roles.js'
import type { Role, StoredUser } from './types.js'

type UsersFile = {
  version: 1
  users: Record<string, StoredUser>
}

function usersPath(): string {
  return config.auth.usersPath
}

function emptyFile(): UsersFile {
  return { version: 1, users: {} }
}

function readFile(): UsersFile {
  const p = usersPath()
  if (!fs.existsSync(p)) return emptyFile()
  try {
    const raw = JSON.parse(fs.readFileSync(p, 'utf8')) as UsersFile
    if (!raw || typeof raw !== 'object' || !raw.users) return emptyFile()
    return { version: 1, users: raw.users }
  } catch {
    return emptyFile()
  }
}

function writeFile(data: UsersFile): void {
  const p = usersPath()
  fs.mkdirSync(path.dirname(p), { recursive: true })
  const tmp = `${p}.${process.pid}.tmp`
  fs.writeFileSync(tmp, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
  fs.renameSync(tmp, p)
}

export function getUser(id: string): StoredUser | null {
  const u = readFile().users[id]
  return u || null
}

/**
 * Upsert on login. Never overwrites role / grants / disabled.
 */
export function upsertUserOnLogin(input: {
  id: string
  displayName: string
}): StoredUser {
  const id = String(input.id || '').trim()
  if (!id) throw new Error('invalid_user')
  const data = readFile()
  const now = new Date().toISOString()
  const existing = data.users[id]
  if (existing) {
    const next: StoredUser = {
      ...existing,
      displayName: String(input.displayName || existing.displayName || id).trim() || id,
      updatedAt: now,
      lastLoginAt: now,
    }
    data.users[id] = next
    writeFile(data)
    return next
  }
  const created: StoredUser = {
    id,
    displayName: String(input.displayName || id).trim() || id,
    role: normalizeRole(config.auth.defaultRole),
    grants: [],
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  }
  data.users[id] = created
  writeFile(data)
  return created
}

export function setUserRole(id: string, role: Role): StoredUser {
  const data = readFile()
  const existing = data.users[id]
  if (!existing) throw new Error('user_not_found')
  const now = new Date().toISOString()
  const next: StoredUser = {
    ...existing,
    role: normalizeRole(role),
    updatedAt: now,
  }
  data.users[id] = next
  writeFile(data)
  return next
}
