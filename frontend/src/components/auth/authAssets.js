const base = (process.env.BASE_URL || '/').replace(/\/?$/, '/')

export function authIcon (name) {
  return `${base}Icons/auth-${name}.svg`
}
