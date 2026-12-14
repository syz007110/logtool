export function qrSessionMode ({ enabled, inDingTalk, emergency, activeTab, authenticated, visibilityState }) {
  if (!enabled || inDingTalk || emergency || activeTab !== 'dingtalk' || authenticated) return 'inactive'
  return visibilityState === 'hidden' ? 'deferred' : 'active'
}
