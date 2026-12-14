export async function restoreSessionFromCookie ({ refresh, loadUser, setToken, setUser, clear }) {
  try {
    const refreshed = await refresh()
    const token = refreshed?.data?.token
    if (typeof token !== 'string' || !token) throw new Error('Missing access token')
    setToken(token)
    const profile = await loadUser()
    if (!profile?.data?.user) throw new Error('Missing current user')
    setUser(profile.data.user)
    return true
  } catch (_) {
    clear()
    return false
  }
}
