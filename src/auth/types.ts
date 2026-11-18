export type AuthMode = 'open' | 'sso'

/** Global role only. Workspace admin/reader live on workspaces.json lists. */
export type Role = 'admin' | 'user'

/** Per-workspace role derived from workspaces.json adminIds / readerIds. */
export type WorkspaceRole = 'workspace_admin' | 'reader'

export type AuthUser = {
  id: string
  displayName: string
  role: Role
  grants: string[]
  effectiveGrants: string[]
}

export type StoredUser = {
  id: string
  displayName: string
  role: Role
  grants: string[]
  /** Optional contact; set via admin import, not overwritten on login. */
  phone?: string
  disabled?: boolean
  createdAt: string
  updatedAt: string
  lastLoginAt?: string
}

export type UserImportRow = {
  id: string
  displayName: string
  phone?: string
}

export type UserImportResult = {
  created: number
  updated: number
  skipped: number
  errors: Array<{ index: number; id?: string; error: string }>
  users: StoredUser[]
}

export type SessionRecord = {
  userId: string
  displayName: string
  role: Role
  createdAt: number
  lastTouchedAt: number
  expiresAt: number
}
