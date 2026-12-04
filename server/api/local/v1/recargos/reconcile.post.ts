import { getDbTransport, runRawSqlStatement, runWithBridgeAgentId } from '../../../../utils/db'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { reconcileCentralRecargoPolicy } from '../../../../utils/recargo-config'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const body = await readLocalCentralBody(event)
  const { conceptoId, token } = body
  if (Object.keys(body).length !== 2 || typeof conceptoId !== 'number' || !Number.isSafeInteger(conceptoId) ||
      conceptoId < 0 || conceptoId > 2147483647 || typeof token !== 'string' ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(token)) {
    throw createError({ statusCode: 400, message: 'Referencia pendiente inválida.' })
  }
  if (getDbTransport() !== 'bridge') throw createError({ statusCode: 503, message: 'Bridge de plantel no disponible.' })

  const [pending] = await runWithBridgeAgentId(campus, () => runRawSqlStatement<Array<{
    activo: number | string; es_servicio: number | string; sync_expected_version: number | string | null; updated_by: string | null
  }>>(`SELECT activo, es_servicio, sync_expected_version, updated_by FROM concepto_recargo_config
       WHERE concepto_id = ? AND sync_token = ? AND pending_sync = 1 LIMIT 1`, [conceptoId, token]))
  if (!pending) throw createError({ statusCode: 409, message: 'La referencia pendiente ya cambió en el plantel.' })
  const expectedVersion = pending.sync_expected_version === null ? null : Number(pending.sync_expected_version)
  if (conceptoId === 0 && (expectedVersion === null || !Number.isSafeInteger(expectedVersion) || expectedVersion < 0)) {
    throw createError({ statusCode: 409, message: 'Versión central pendiente inválida.' })
  }
  const policy = await reconcileCentralRecargoPolicy({
    id: conceptoId, active: Number(pending.activo) === 1, service: conceptoId > 0 && Number(pending.es_servicio) === 1,
    expectedVersion, actor: pending.updated_by,
  })
  return { data: policy }
})
