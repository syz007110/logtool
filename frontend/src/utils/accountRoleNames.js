const roleLabels = new Map([
  ['super_admin', 'auth.roleSuperAdmin'],
  ['user', 'users.roleUser']
])

export function getAccountRoleNames (user, t) {
  return (user?.authorization?.roles ?? []).map(code => {
    const key = roleLabels.get(code)
    return { code, label: key ? t(key) : code }
  })
}
