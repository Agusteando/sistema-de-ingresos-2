import { createHash, timingSafeEqual } from 'node:crypto'

export const localCentralPaths = Object.freeze({
  health: '/api/local/v1/health',
  handoffUser: '/api/local/v1/auth/handoff-user',
  concepts: '/api/local/v1/concepts',
  conceptConfiguration: '/api/local/v1/concept-configuration',
  conceptSearch: '/api/local/v1/concepts/search',
  financialConcepts: '/api/local/v1/concepts/financial',
  schoolCycles: '/api/local/v1/school-cycles',
  studentOverlay: '/api/local/v1/students/overlay',
  studentPhoto: '/api/local/v1/students/photo',
  financialSiblings: '/api/local/v1/students/financial-siblings',
  studentOverlays: '/api/local/v1/students/overlays',
  stockSnapshots: '/api/local/v1/stock/snapshots',
  stockMovements: '/api/local/v1/stock/movements',
  stockPayment: '/api/local/v1/stock/payment',
  recargoPolicies: '/api/local/v1/recargos/policies',
  recargoGlobal: '/api/local/v1/recargos/global',
  recargoReconcile: '/api/local/v1/recargos/reconcile',
  fiscalProfile: '/api/local/v1/fiscal/profile',
  fiscalSave: '/api/local/v1/fiscal/save',
  fiscalIssue: '/api/local/v1/fiscal/issue',
  fiscalIssueContext: '/api/local/v1/fiscal/issue-context',
  fiscalReset: '/api/local/v1/fiscal/reset',
  fiscalIssuerCandidates: '/api/local/v1/fiscal/issuer-candidates',
  restoreReconciliation: '/api/local/v1/students/restore-reconciliation'
})

const paths = new Set(Object.values(localCentralPaths))
export const isLocalCentralApiPath = (path) => paths.has(path)

export const centralApiErrorCode = Object.freeze({
  configuration: 'CENTRAL_API_CONFIGURATION',
  unavailable: 'CENTRAL_API_UNAVAILABLE',
  rejected: 'CENTRAL_API_REJECTED',
  invalidResponse: 'CENTRAL_API_INVALID_RESPONSE'
})

const campusKey = (value) => typeof value === 'string' ? value.trim().toUpperCase() : ''
const validCampus = (value) => /^[A-Z0-9_-]{1,40}$/.test(value) && value !== 'GLOBAL'
const tokenPattern = '[A-Za-z0-9_-]{43,128}'
const tokenRegex = new RegExp('^' + tokenPattern + '$')
const bearerRegex = new RegExp('^Bearer (' + tokenPattern + ')$', 'i')
const digestPattern = /^[a-f0-9]{64}$/

export const verifyLocalCentralCredential = (configuredDigests, campus, authorization) => {
  const key = campusKey(campus)
  const token = bearerRegex.exec(authorization || '')?.[1]
  if (!validCampus(key) || !token || !configuredDigests) return null

  let digests
  try {
    digests = JSON.parse(configuredDigests)
  } catch {
    return null
  }
  if (!digests || typeof digests !== 'object' || Array.isArray(digests) || !Object.hasOwn(digests, key)) return null

  const expected = digests[key]
  if (typeof expected !== 'string' || !digestPattern.test(expected)) return null
  if (Object.values(digests).filter((digest) => digest === expected).length !== 1) return null
  const actual = createHash('sha256').update(token).digest()
  return timingSafeEqual(actual, Buffer.from(expected, 'hex')) ? key : null
}

const centralError = (code, statusCode, message) => Object.assign(new Error(message), { code, statusCode })

const configuredOrigin = (value) => {
  try {
    const url = new URL(value)
    if (url.protocol === 'https:' && url.pathname === '/' && !url.username && !url.password && !url.search && !url.hash) {
      return url.origin
    }
  } catch {}
  return ''
}

export const createLocalCentralClient = ({
  origin, campus, token, timeoutMs = 2000, fetchRequest = fetch, now = Date.now
}) => {
  const base = configuredOrigin(origin)
  const identity = campusKey(campus)
  let retryAfter = 0
  const unavailable = () => centralError(centralApiErrorCode.unavailable, 503, 'Aurora Central no está disponible.')

  return async (operation, payload) => {
    if (!Object.hasOwn(localCentralPaths, operation) || !base || !validCampus(identity) || !tokenRegex.test(token || '')) {
      throw centralError(centralApiErrorCode.configuration, 503, 'La conexión HTTPS de Aurora Local no está configurada.')
    }
    // Fiscal stamping is a single, non-replayed mutation. It has its own
    // deadline and must not be blocked by the short offline-read circuit.
    const fiscalIssue = operation === 'fiscalIssue'
    const issueUncertain = () => Object.assign(unavailable(), { data: { mutationUncertain: true } })
    const fiscalContext = operation === 'fiscalIssueContext'
    if (!fiscalIssue && !fiscalContext && now() < retryAfter) throw unavailable()

    const signal = AbortSignal.timeout(fiscalIssue ? 300_000 : fiscalContext ? 90_000 : timeoutMs)
    let response
    try {
      response = await fetchRequest(new URL(localCentralPaths[operation], base), {
        method: payload === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + token,
          'X-Aurora-Local-Campus': identity,
          ...(payload === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        body: payload === undefined ? undefined : JSON.stringify(payload),
        redirect: 'error',
        signal
      })
    } catch {
      if (fiscalIssue) throw issueUncertain()
      if (fiscalContext) throw unavailable()
      retryAfter = now() + 15_000
      throw unavailable()
    }

    if (fiscalIssue && response.status >= 500) {
      await response.body?.cancel().catch(() => {})
      throw issueUncertain()
    }
    if ([502, 503, 504].includes(response.status)) {
      await response.body?.cancel().catch(() => {})
      if (fiscalContext) throw unavailable()
      retryAfter = now() + 15_000
      throw unavailable()
    }
    if (!response.ok) {
      await response.body?.cancel().catch(() => {})
      throw centralError(centralApiErrorCode.rejected, response.status, 'Aurora Central rechazó la operación.')
    }

    let result
    try {
      result = await response.json()
    } catch {
      if (fiscalIssue) throw issueUncertain()
      if (signal.aborted) {
        if (fiscalContext) throw unavailable()
        retryAfter = now() + 15_000
        throw unavailable()
      }
    }
    if (!result || typeof result !== 'object' || !Object.hasOwn(result, 'data')) {
      if (fiscalIssue) throw issueUncertain()
      throw centralError(centralApiErrorCode.invalidResponse, 502, 'Aurora Central devolvió una respuesta inválida.')
    }
    return result.data
  }
}
