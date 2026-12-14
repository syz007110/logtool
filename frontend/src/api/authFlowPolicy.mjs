export function pageOwnsAuthError (config) {
  return config?._authFlow === true
}
