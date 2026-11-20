/**
 * Optional plain-text overrides for template_card subtitle / main desc.
 * Rich layout (emphasis / rows) is built in code.
 */

export const DEFAULT_WORKSPACE_ADMIN_TEMPLATE =
  '{displayName}，您已成为工作区「{workspaceName}」的管理员'

export const DEFAULT_WORKSPACE_ADMIN_REVOKED_TEMPLATE =
  '{displayName}，您已不再是工作区「{workspaceName}」的管理员'

export const DEFAULT_MEMBER_ADDED_TEMPLATE =
  '{displayName}，您已加入工作区「{workspaceName}」'

export const DEFAULT_WELCOME_TEMPLATE = '{displayName}，欢迎使用 {appTitle}'

export type TemplateVars = Record<string, string>

export function renderTemplate(template: string, vars: TemplateVars): string {
  return String(template || '').replace(/\{([a-zA-Z0-9_]+)\}/g, (_m, key: string) => {
    if (Object.prototype.hasOwnProperty.call(vars, key)) {
      return vars[key] ?? ''
    }
    return ''
  })
}

export function resolveWorkspaceAdminTemplate(override: string | undefined | null): string {
  const trimmed = String(override || '').trim()
  return trimmed || DEFAULT_WORKSPACE_ADMIN_TEMPLATE
}

export function resolveWorkspaceAdminRevokedTemplate(
  override: string | undefined | null,
): string {
  const trimmed = String(override || '').trim()
  return trimmed || DEFAULT_WORKSPACE_ADMIN_REVOKED_TEMPLATE
}

export function resolveWelcomeTemplate(override: string | undefined | null): string {
  const trimmed = String(override || '').trim()
  return trimmed || DEFAULT_WELCOME_TEMPLATE
}

export function resolveMemberAddedTemplate(override: string | undefined | null): string {
  const trimmed = String(override || '').trim()
  return trimmed || DEFAULT_MEMBER_ADDED_TEMPLATE
}
