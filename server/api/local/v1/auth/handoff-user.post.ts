import { findExternalAuthUserByEmail } from '../../../../utils/external-users'
import { isSuperAdminRole, parsePlanteles } from '../../../../utils/auth-session'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'

// The caller has already consumed a short-lived manager handoff ticket.
// This named operation exposes only the authorization projection, never a password
// or user directory. Scope normal accounts to the authenticated campus.
export default defineEventHandler(async (event) => {
  const campus = requireLocalCentralCampus(event)
  const { email: input } = await readLocalCentralBody(event)
  const email = typeof input === 'string' ? input.trim().toLowerCase() : ''
  if (!email || email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email)) {
    throw createError({ statusCode: 400, message: 'Correo inválido.' })
  }
  const user = await findExternalAuthUserByEmail(email)
  if (!user) return { data: null }
  if (!isSuperAdminRole(user.role) && !parsePlanteles(user.plantel).includes(campus)) {
    throw createError({ statusCode: 403, message: 'La cuenta no tiene acceso a este plantel.' })
  }
  return { data: {
    role: user.role, plantel: user.plantel,
    displayName: user.displayName, username: user.username,
    ingresosBlocked: user.ingresosBlocked,
    ingresos_blocked: user.ingresos_blocked
  } }
})
