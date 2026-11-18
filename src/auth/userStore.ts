import fs from 'node:fs'
import path from 'node:path'
import { config } from '../config.js'
import { normalizeRole } from './roles.js'
import type { Role, StoredUser, UserImportResult, UserImportRow } from './types.js'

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

function sortKey(u: StoredUser): string {
  return u.lastLoginAt || u.updatedAt || u.createdAt || ''
}

/** All local users, newest activity first. */
export function listUsers(): StoredUser[] {
  return Object.values(readFile().users).sort((a, b) => {
    const kb = sortKey(b)
    const ka = sortKey(a)
    if (kb !== ka) return kb < ka ? -1 : 1
    return a.id.localeCompare(b.id)
  })
}

export type DirectoryUser = {
  id: string
  displayName: string
  phone?: string
}

/**
 * Fuzzy search local users by displayName / id / phone.
 * Empty query returns the most recently active users (up to limit).
 */
export function searchUsers(
  q: string,
  opts: { limit?: number } = {},
): DirectoryUser[] {
  const limit = Math.min(100, Math.max(1, Number(opts.limit) || 30))
  const needle = String(q || '')
    .trim()
    .toLowerCase()
  const all = listUsers().filter((u) => !u.disabled)
  const matched = needle
    ? all.filter((u) => {
        const name = (u.displayName || '').toLowerCase()
        const id = (u.id || '').toLowerCase()
        const phone = (u.phone || '').toLowerCase()
        return name.includes(needle) || id.includes(needle) || phone.includes(needle)
      })
    : all
  return matched.slice(0, limit).map((u) => {
    const row: DirectoryUser = { id: u.id, displayName: u.displayName || u.id }
    if (u.phone) row.phone = u.phone
    return row
  })
}

function normalizePhone(raw: unknown): string | undefined {
  const s = String(raw ?? '')
    .trim()
    .replace(/[\s-]/g, '')
  return s || undefined
}

/**
 * Upsert on login. Never overwrites role / grants / disabled / phone.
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

/**
 * Admin import / init. Creates with role=user; updates displayName + phone only.
 * Does not change role / grants / disabled / lastLoginAt.
 */
export function importUsers(rows: UserImportRow[]): UserImportResult {
  const data = readFile()
  const now = new Date().toISOString()
  let created = 0
  let updated = 0
  let skipped = 0
  const errors: UserImportResult['errors'] = []
  const touched: StoredUser[] = []
  const seenInBatch = new Set<string>()

  rows.forEach((raw, index) => {
    const id = String(raw?.id || '').trim()
    const displayName = String(raw?.displayName || '').trim()
    const phone = normalizePhone(raw?.phone)

    if (!id || !displayName) {
      errors.push({
        index,
        id: id || undefined,
        error: !id && !displayName ? 'missing_id_and_name' : !id ? 'missing_id' : 'missing_display_name',
      })
      skipped += 1
      return
    }
    if (seenInBatch.has(id)) {
      errors.push({ index, id, error: 'duplicate_in_batch' })
      skipped += 1
      return
    }
    seenInBatch.add(id)

    const existing = data.users[id]
    if (existing) {
      const next: StoredUser = {
        ...existing,
        displayName,
        updatedAt: now,
      }
      if (phone !== undefined) next.phone = phone
      else if (raw?.phone !== undefined && String(raw.phone).trim() === '') {
        delete next.phone
      }
      data.users[id] = next
      updated += 1
      touched.push(next)
      return
    }

    const createdUser: StoredUser = {
      id,
      displayName,
      role: 'user',
      grants: [],
      createdAt: now,
      updatedAt: now,
    }
    if (phone) createdUser.phone = phone
    data.users[id] = createdUser
    created += 1
    touched.push(createdUser)
  })

  if (created > 0 || updated > 0) writeFile(data)
  return { created, updated, skipped, errors, users: touched }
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
