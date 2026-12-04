import { createError, getHeader, getRequestWebStream, setResponseHeader, type H3Event } from 'h3'
import { isLocalSystemRuntime } from './local-system-manager'
import { createLocalCentralClient, localCentralPaths, verifyLocalCentralCredential } from './local-central-contract.mjs'

// Local has no legacy SQL transport. Missing HTTPS credentials mean offline,
// never a fallback to the central MySQL connection.
export const usesLocalCentralApi = () => isLocalSystemRuntime()

let localClient: ReturnType<typeof createLocalCentralClient> | undefined
export const requestLocalCentralApi = async <T>(operation: keyof typeof localCentralPaths, payload?: object): Promise<T> => {
  if (!localClient) {
    const config = useRuntimeConfig()
    localClient = createLocalCentralClient({
      origin: process.env.LOCAL_SYSTEM_CLOUD_URL || config.localSystemCloudUrl,
      campus: process.env.LOCAL_SYSTEM_PLANTEL || process.env.AGENT_ID || config.localSystemPlantel,
      token: process.env.LOCAL_SYSTEM_CENTRAL_API_TOKEN || ''
    })
  }
  return await localClient(operation, payload) as T
}

export const requireLocalCentralCampus = (event: H3Event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store')
  if (isLocalSystemRuntime()) throw createError({ statusCode: 404 })
  const campus = verifyLocalCentralCredential(
    process.env.AURORA_LOCAL_API_CAMPUS_TOKEN_HASHES,
    getHeader(event, 'x-aurora-local-campus'),
    getHeader(event, 'authorization')
  )
  if (!campus) throw createError({ statusCode: 401, message: 'Credencial de Aurora Local inválida.' })
  return campus
}

const invalidBody = () => createError({ statusCode: 400, message: 'Solicitud de Aurora Local inválida.' })

export const readLocalCentralBody = async (event: H3Event): Promise<Record<string, unknown>> => {
  const maximumBytes = 64 * 1024
  if (Number(getHeader(event, 'content-length')) > maximumBytes) throw createError({ statusCode: 413 })
  if (getHeader(event, 'content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') throw invalidBody()

  const reader = getRequestWebStream(event)?.getReader()
  if (!reader) throw invalidBody()
  const chunks: Buffer[] = []
  let bytes = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maximumBytes) {
        void reader.cancel().catch(() => {})
        throw createError({ statusCode: 413 })
      }
      chunks.push(Buffer.from(value))
    }
  } finally {
    reader.releaseLock()
  }

  let payload
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw invalidBody()
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw invalidBody()
  return payload
}
