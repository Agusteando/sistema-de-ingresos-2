import { runWithBridgeAgentId, query } from '../../utils/db'
import { readCentralConceptosForCycle } from '../../utils/conceptos-search'
import { automaticSchoolCycleKey, normalizeCicloKey } from '../../../shared/utils/ciclo'
import { normalizeEventualFlag } from '../../../shared/utils/conceptEventual'
import { enrichConceptosWithStock } from '../../utils/conceptos-stock'
import { createCentralConcepto, requireConceptosAdmin } from '../../utils/conceptos-config'
import { refreshLocalConceptMirror } from '../../utils/local-concept-mirror'

const normalizeConceptSemantics = <T extends Record<string, any>>(rows: T[]) => rows.map((row) => ({
  ...row,
  eventual: normalizeEventualFlag(row?.eventual),
}))

const readBridgeConceptosForCycle = async (event: any, ciclo: unknown, search: string) => runWithBridgeAgentId(event.context.dbBridgeAgentId, async () => {
  const cicloKey = normalizeCicloKey(ciclo)
  const params: any[] = [cicloKey]
  let where = 'ciclo = ?'

  if (search) {
    where += ' AND (concepto LIKE ? OR description LIKE ? OR CAST(id AS CHAR) = ?)'
    params.push(`%${search}%`, `%${search}%`, search)
  }

  const mediaTables = await query<any[]>(`SHOW TABLES LIKE 'concepto_media'`).catch(() => [])
  if (mediaTables.length) {
    const aliasedParams: any[] = [cicloKey]
    let aliasedWhere = 'c.ciclo = ?'
    if (search) {
      aliasedWhere += ' AND (c.concepto LIKE ? OR c.description LIKE ? OR CAST(c.id AS CHAR) = ?)'
      aliasedParams.push(`%${search}%`, `%${search}%`, search)
    }
    return await query(`
      SELECT c.id, c.concepto, c.costo, c.description, c.plantel, c.eventual, c.plazo, c.ciclo, m.image_url
      FROM conceptos c
      LEFT JOIN concepto_media m ON m.concepto_id = c.id AND IFNULL(m.activo, 1) = 1
      WHERE ${aliasedWhere}
      ORDER BY c.concepto ASC
    `, aliasedParams)
  }

  return await query(`
    SELECT id, concepto, costo, description, plantel, eventual, plazo, ciclo, NULL AS image_url
    FROM conceptos
    WHERE ${where}
    ORDER BY concepto ASC
  `, params)
})

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'no-store, max-age=0, must-revalidate')

  const method = event.node.req.method

  if (method === 'GET') {
    const { ciclo = automaticSchoolCycleKey(), q = '' } = getQuery(event)
    const search = String(Array.isArray(q) ? q[0] : q || '').trim()

    const plantel = String(getQuery(event).plantel || event.context.user?.active_plantel || event.context.dbBridgeAgentId || '').trim().toUpperCase()
    const stockPlantel = plantel && plantel !== 'GLOBAL' ? plantel : String(event.context.dbBridgeAgentId || event.context.user?.auth_home_plantel || 'PT').trim().toUpperCase()

    try {
      const rows = await readCentralConceptosForCycle(ciclo, search)
      void refreshLocalConceptMirror().catch((error) => console.warn('[conceptos] local mirror refresh failed', error))
      const enriched = await enrichConceptosWithStock(normalizeConceptSemantics(rows as any[]), stockPlantel)
      return enriched.conceptos
    } catch (error) {
      console.warn('[conceptos] central unavailable; falling back to Bridge conceptos.', error)
      const rows = await readBridgeConceptosForCycle(event, ciclo, search)
      const enriched = await enrichConceptosWithStock(normalizeConceptSemantics(rows as any[]), stockPlantel)
      return enriched.conceptos
    }
  }

  if (method === 'POST') {
    const user = await requireConceptosAdmin(event)
    const body = await readBody(event)
    const created = await createCentralConcepto(body, user)
    void refreshLocalConceptMirror(true).catch((error) => console.warn('[conceptos] local mirror refresh failed', error))
    return created
  }

  throw createError({ statusCode: 405, message: 'Metodo no permitido.' })
})
