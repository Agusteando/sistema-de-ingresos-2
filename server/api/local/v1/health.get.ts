import { controlEscolarCentralQuery } from '../../../utils/control-escolar-central'
import { requireLocalCentralCampus } from '../../../utils/local-central-api'

export default defineEventHandler(async (event) => {
  await requireLocalCentralCampus(event)
  try {
    const rows = await controlEscolarCentralQuery<Array<{ ok: number; databaseName: string }>>(
      'SELECT 1 AS ok, DATABASE() AS databaseName'
    )
    if (Number(rows[0]?.ok) === 1) return { data: rows }
  } catch {
    // The SQL helper reports the server-side failure without disclosing it to callers.
  }
  throw createError({ statusCode: 503, message: 'La base central no está disponible.' })
})
