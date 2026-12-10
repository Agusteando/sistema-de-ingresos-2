import { getWorkspaceDirectoryPhoto, isCasitaWorkspaceEmail } from '../../utils/google-workspace-directory'
import { makeLocalAvatar } from '../../../utils/localAvatar.mjs'

const avatarFallback = (event: Parameters<typeof setResponseHeader>[0], label: string) => {
  setResponseHeader(event, 'Content-Type', 'image/svg+xml; charset=utf-8')
  setResponseHeader(event, 'Cache-Control', 'private, max-age=60')
  return makeLocalAvatar(label)
}

export default defineEventHandler(async (event) => {
  const { email, name } = getQuery(event)
  const normalizedEmail = String(email || '').trim().toLowerCase()
  const fallbackLabel = String(name || normalizedEmail || 'User')

  if (!normalizedEmail || !isCasitaWorkspaceEmail(normalizedEmail)) {
    return avatarFallback(event, fallbackLabel)
  }

  try {
    const buffer = await getWorkspaceDirectoryPhoto(normalizedEmail)
    if (buffer) {
      setResponseHeader(event, 'Content-Type', 'image/jpeg')
      setResponseHeader(event, 'Cache-Control', 'public, max-age=86400, stale-while-revalidate=604800')
      return buffer
    }
  } catch (error: any) {
    console.warn(`[Directory Photo] Falling back for ${normalizedEmail}:`, error?.message || error)
  }

  return avatarFallback(event, fallbackLabel)
})
