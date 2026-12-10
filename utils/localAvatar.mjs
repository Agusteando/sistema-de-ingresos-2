const escapeXml = value => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

export const makeLocalAvatar = (label, { background = '#eef2ff', color = '#4f46e5' } = {}) => {
  const parts = String(label || 'User').trim().split(/\s+/).filter(Boolean)
  const first = Array.from(parts[0] || 'U')
  const last = Array.from(parts[parts.length - 1] || '')
  const initials = (parts.length > 1 ? first[0] + last[0] : first.slice(0, 2).join(''))
    .toUpperCase()
    .replace(/[\u0000-\u001f\u007f-\u009f\ud800-\udfff\ufffe\uffff]/gu, '')
  const safeInitials = escapeXml(initials || 'U')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" rx="64" fill="${background}"/><text x="64" y="70" text-anchor="middle" dominant-baseline="middle" font-family="Arial,Helvetica,sans-serif" font-size="42" font-weight="700" fill="${color}">${safeInitials}</text></svg>`
}

export const localAvatarDataUrl = (label, palette) =>
  `data:image/svg+xml,${encodeURIComponent(makeLocalAvatar(label, palette))}`
