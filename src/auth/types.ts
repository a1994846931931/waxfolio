export type AuthMode = 'open' | 'sso'

export type Role = 'admin' | 'doc_admin' | 'reader' | 'auditor'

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
  disabled?: boolean
  createdAt: string
  updatedAt: string
  lastLoginAt?: string
}

export type SessionRecord = {
  userId: string
  displayName: string
  role: Role
  createdAt: number
  lastTouchedAt: number
  expiresAt: number
}
