import { randomUUID } from 'node:crypto'
import { requestLocalCentralApi, usesLocalCentralApi } from './local-central-api'
import { controlEscolarCentralQuery } from './control-escolar-central'
import { query } from './db'

// External schema is intentionally manual; this module only reads/writes central data.
const RECARGO_TABLE = 'concepto_recargo_config'
const GLOBAL_RECARGO_OVERRIDE_ID = 0
const DEFAULT_PERCENTAGE = 10
const DEFAULT_CUTOFF_DAY = 12
const CENTRAL_RETRY_MS = 15_000
const CENTRAL_OPERATION_TIMEOUT_MS = 1_800
const RECARGO_MIRROR_BATCH_SIZE = 100

export type RecargoPolicy = {
  conceptoId: number
  activo: boolean
  esServicio: boolean
  porcentaje: number
  diaLimite: number
  version: number
  updatedAt: string | null
  updatedBy: string | null
  source: 'central' | 'bridge'
  pendingSync: boolean
}

export type GlobalRecargoSettings = {
  allowRemovalAnyTime: boolean
  updatedAt: string | null
  updatedBy: string | null
  source: 'central' | 'bridge'
  pendingSync: boolean
}

type StoredRecargoRow = {
  concepto_id?: number | string | null
  activo?: number | string | boolean | null
  es_servicio?: number | string | boolean | null
  porcentaje?: number | string | null
  dia_limite?: number | string | null
  version?: number | string | null
  updated_at?: string | Date | null
  updated_by?: string | null
  pending_sync?: number | string | boolean | null
  sync_token?: string | null
}

type LegacyConceptRow = {
  id?: number | string | null
  eventual?: number | string | boolean | null
}

let centralUnavailableUntil = 0
let centralFailureLoggedAt = 0

const normalizeIds = (values: unknown[]) => Array.from(new Set(values
  .map(value => Number(value || 0))
  .filter(value => Number.isInteger(value) && value > 0)))

const boolFlag = (value: unknown) => ['1', 'true', 'si', 'sí', 'yes', 'on'].includes(String(value ?? '').trim().toLowerCase())

const normalizePercentage = (value: unknown) => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed >= 0 && parsed <= 100 ? parsed : DEFAULT_PERCENTAGE
}

const normalizeCutoffDay = (value: unknown) => {
  const parsed = Math.trunc(Number(value))
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 28 ? parsed : DEFAULT_CUTOFF_DAY
}

const rowToPolicy = (row: StoredRecargoRow, source: RecargoPolicy['source']): RecargoPolicy => ({
  conceptoId: Number(row.concepto_id || 0),
  activo: boolFlag(row.es_servicio) || boolFlag(row.activo),
  esServicio: boolFlag(row.es_servicio),
  porcentaje: normalizePercentage(row.porcentaje),
  diaLimite: normalizeCutoffDay(row.dia_limite),
  version: Math.max(0, Number(row.version || 0) || 0),
  updatedAt: row.updated_at ? String(row.updated_at) : null,
  updatedBy: row.updated_by ? String(row.updated_by) : null,
  source,
  pendingSync: boolFlag(row.pending_sync),
})

const legacyPolicy = (conceptoId: number, eventual: unknown, source: RecargoPolicy['source']): RecargoPolicy => ({
  conceptoId,
  activo: !boolFlag(eventual),
  esServicio: false,
  porcentaje: DEFAULT_PERCENTAGE,
  diaLimite: DEFAULT_CUTOFF_DAY,
  version: 0,
  updatedAt: null,
  updatedBy: null,
  source,
  pendingSync: false,
})

const enforceConceptEligibility = (policy: RecargoPolicy, concept?: LegacyConceptRow | null): RecargoPolicy => {
  if (!concept) return policy
  if (boolFlag(concept.eventual)) {
    return {
      ...policy,
      activo: false,
      esServicio: false,
    }
  }
  return {
    ...policy,
    activo: true,
  }
}

const emptyPolicy = (conceptoId: number, source: RecargoPolicy['source']): RecargoPolicy => ({
  conceptoId,
  activo: false,
  esServicio: false,
  porcentaje: DEFAULT_PERCENTAGE,
  diaLimite: DEFAULT_CUTOFF_DAY,
  version: 0,
  updatedAt: null,
  updatedBy: null,
  source,
  pendingSync: false,
})

const placeholders = (ids: number[]) => ids.map(() => '?').join(',')

const markCentralAvailable = () => {
  centralUnavailableUntil = 0
}

const markCentralUnavailable = (error: any) => {
  centralUnavailableUntil = Date.now() + CENTRAL_RETRY_MS
  if (Date.now() - centralFailureLoggedAt > CENTRAL_RETRY_MS) {
    centralFailureLoggedAt = Date.now()
    console.warn('[Recargos] Base central no disponible; se usa la configuración del bridge.', error?.message || error)
  }
}

const canTryCentral = () => Date.now() >= centralUnavailableUntil

const runCentral = async <T>(operation: () => Promise<T>) => {
  let timer: ReturnType<typeof setTimeout> | null = null
  try {
    return await Promise.race([
      operation(),
      new Promise<T>((_, reject) => {
        timer = setTimeout(() => {
          const error: any = new Error('La base central de recargos no respondió a tiempo.')
          error.code = 'RECARGO_CENTRAL_TIMEOUT'
          reject(error)
        }, CENTRAL_OPERATION_TIMEOUT_MS)
      }),
    ])
  } finally {
    if (timer) clearTimeout(timer)
  }
}

const readLegacyConceptsFromBridge = async (ids: number[]) => {
  if (!ids.length) return new Map<number, LegacyConceptRow>()
  const rows = await query<LegacyConceptRow[]>(
    `SELECT id, eventual FROM conceptos WHERE id IN (${placeholders(ids)})`,
    ids,
  )
  return new Map(rows.map(row => [Number(row.id || 0), row]))
}

const readLegacyConceptsFromCentral = async (ids: number[]) => {
  if (!ids.length) return new Map<number, LegacyConceptRow>()
  const rows = await runCentral(() => controlEscolarCentralQuery<LegacyConceptRow[]>(
    `SELECT id, eventual FROM conceptos WHERE id IN (${placeholders(ids)})`,
    ids,
  ))
  return new Map(rows.map(row => [Number(row.id || 0), row]))
}

const readBridgePolicies = async (conceptIds: number[]) => {
  const ids = normalizeIds(conceptIds)
  const result = new Map<number, RecargoPolicy>()
  if (!ids.length) return result

  const [rows, concepts] = await Promise.all([
    query<StoredRecargoRow[]>(
      `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync
       FROM ${RECARGO_TABLE}
       WHERE concepto_id IN (${placeholders(ids)})`,
      ids,
    ),
    readLegacyConceptsFromBridge(ids),
  ])
  rows.forEach(row => {
    const policy = rowToPolicy(row, 'bridge')
    if (policy.conceptoId) result.set(policy.conceptoId, enforceConceptEligibility(policy, concepts.get(policy.conceptoId)))
  })

  const missing = ids.filter(id => !result.has(id))
  missing.forEach((id) => {
    const concept = concepts.get(id)
    result.set(id, concept ? legacyPolicy(id, concept.eventual, 'bridge') : emptyPolicy(id, 'bridge'))
  })
  return result
}

export const readCentralRecargoPolicies = async (conceptIds: number[]) => {
  const ids = normalizeIds(conceptIds)
  const result = new Map<number, RecargoPolicy>()
  if (!ids.length) return result

  const rows = await runCentral(() => controlEscolarCentralQuery<StoredRecargoRow[]>(
    `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version,
       DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at, updated_by
     FROM ${RECARGO_TABLE}
     WHERE concepto_id IN (${placeholders(ids)})`,
    ids,
  ))
  const concepts = await readLegacyConceptsFromCentral(ids)
  rows.forEach(row => {
    const policy = rowToPolicy(row, 'central')
    if (policy.conceptoId) result.set(policy.conceptoId, enforceConceptEligibility(policy, concepts.get(policy.conceptoId)))
  })

  const missing = ids.filter(id => !result.has(id))
  missing.forEach((id) => {
    const concept = concepts.get(id)
    result.set(id, concept ? legacyPolicy(id, concept.eventual, 'central') : emptyPolicy(id, 'central'))
  })
  return result
}

const mirrorPoliciesToBridge = async (policies: RecargoPolicy[], pendingSync = false, protectExisting = false) => {
  const preservePending = (usesLocalCentralApi() || protectExisting) && !pendingSync
  const fields = ['activo', 'es_servicio', 'porcentaje', 'dia_limite', 'updated_at', 'updated_by', 'version', 'pending_sync']
  const assignments = fields.map(field => preservePending
    ? `${field} = IF(pending_sync = 1 OR version > VALUES(version), ${field}, VALUES(${field}))`
    : `${field} = VALUES(${field})`)
  const rowPlaceholders = '(?, ?, ?, ?, ?, ?, COALESCE(?, CURRENT_TIMESTAMP), ?, ?)'

  for (let offset = 0; offset < policies.length; offset += RECARGO_MIRROR_BATCH_SIZE) {
    const batch = policies.slice(offset, offset + RECARGO_MIRROR_BATCH_SIZE)
    const params = batch.flatMap(policy => [
      policy.conceptoId,
      policy.activo ? 1 : 0,
      policy.esServicio ? 1 : 0,
      policy.porcentaje,
      policy.diaLimite,
      policy.version,
      policy.updatedAt,
      policy.updatedBy,
      pendingSync ? 1 : 0,
    ])
    await query(
      `INSERT INTO ${RECARGO_TABLE}
        (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync)
       VALUES ${batch.map(() => rowPlaceholders).join(', ')}
       ON DUPLICATE KEY UPDATE ${assignments.join(', ')}`,
      params,
    )
  }
}

const mirrorPolicyToBridge = (policy: RecargoPolicy, pendingSync = false) =>
  mirrorPoliciesToBridge([policy], pendingSync)

const readPendingBridgePolicies = async () => {
  const rows = await query<StoredRecargoRow[]>(
    `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync
     FROM ${RECARGO_TABLE}
     WHERE pending_sync = 1
     ORDER BY updated_at ASC, concepto_id ASC`,
  )
  return rows.map(row => rowToPolicy(row, 'bridge'))
}

const readCentralPolicyRow = async (conceptoId: number) => {
  const rows = await runCentral(() => controlEscolarCentralQuery<StoredRecargoRow[]>(
    `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version,
       DATE_FORMAT(updated_at, '%Y-%m-%d %H:%i:%s') AS updated_at, updated_by
     FROM ${RECARGO_TABLE}
     WHERE concepto_id = ?
     LIMIT 1`,
    [conceptoId],
  ))
  return rows[0] ? rowToPolicy(rows[0], 'central') : null
}

export const readCentralGlobalRecargoPolicy = () => readCentralPolicyRow(GLOBAL_RECARGO_OVERRIDE_ID)

// Inputs to this function come from the campus's pending row read via Relay.
// A repeated global request can confirm identical state but cannot replace a newer edit.
export const reconcileCentralRecargoPolicy = async (intent: {
  id: number; active: boolean; service: boolean; expectedVersion: number | null; actor: string | null
}) => {
  const { id, active, service, expectedVersion, actor } = intent
  if (id === GLOBAL_RECARGO_OVERRIDE_ID) {
    if (expectedVersion === null) throw createError({ statusCode: 409, message: 'Falta la versión central de la excepción global.' })
    if (expectedVersion === 0) {
      await controlEscolarCentralQuery(`INSERT INTO ${RECARGO_TABLE}
        (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by)
        VALUES (0, ?, 0, ?, ?, 1, CURRENT_TIMESTAMP, ?)
        ON DUPLICATE KEY UPDATE concepto_id = concepto_id`,
      [active ? 1 : 0, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor])
    } else {
      await controlEscolarCentralQuery(`UPDATE ${RECARGO_TABLE}
        SET activo = ?, version = version + 1, updated_at = CURRENT_TIMESTAMP, updated_by = ?
        WHERE concepto_id = 0 AND version = ? AND NOT (activo <=> ?)`,
      [active ? 1 : 0, actor, expectedVersion, active ? 1 : 0])
    }
  } else {
    if (!active) throw createError({ statusCode: 409, message: 'Los recargos de un concepto solo se pueden activar.' })
    // The duplicate-key update preserves the established percentage and cutoff day.
    const changed = `NOT (${RECARGO_TABLE}.activo <=> 1) OR (VALUES(es_servicio) = 1 AND NOT (${RECARGO_TABLE}.es_servicio <=> 1))`
    await controlEscolarCentralQuery(`INSERT INTO ${RECARGO_TABLE}
      (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by)
      SELECT id, 1, ?, ?, ?, 1, CURRENT_TIMESTAMP, ? FROM conceptos
      WHERE id = ? AND LOWER(TRIM(CAST(COALESCE(eventual, 0) AS CHAR))) NOT IN ('1','true','si','sí','yes','on')
      ON DUPLICATE KEY UPDATE
        updated_at = IF(${changed}, CURRENT_TIMESTAMP, ${RECARGO_TABLE}.updated_at),
        updated_by = IF(${changed}, VALUES(updated_by), ${RECARGO_TABLE}.updated_by),
        version = IF(${changed}, ${RECARGO_TABLE}.version + 1, ${RECARGO_TABLE}.version),
        activo = 1, es_servicio = IF(VALUES(es_servicio) = 1, 1, ${RECARGO_TABLE}.es_servicio)`,
    [service ? 1 : 0, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor, id])

    const concept = (await readLegacyConceptsFromCentral([id])).get(id)
    if (!concept || boolFlag(concept.eventual)) throw createError({ statusCode: 409, message: 'El concepto central ya no admite recargos.' })
  }

  const saved = await readCentralPolicyRow(id)
  if (!saved || saved.activo !== active || (service && !saved.esServicio)) {
    throw createError({ statusCode: 409, message: 'Hay un cambio central más reciente en la configuración de recargos.' })
  }
  return saved
}

const pushPolicyToCentral = async (policy: RecargoPolicy) => {
  await runCentral(() => controlEscolarCentralQuery(
    `INSERT INTO ${RECARGO_TABLE}
      (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by)
     VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, ?)
     ON DUPLICATE KEY UPDATE
       activo = VALUES(activo),
       es_servicio = VALUES(es_servicio),
       porcentaje = VALUES(porcentaje),
       dia_limite = VALUES(dia_limite),
       version = version + 1,
       updated_at = CURRENT_TIMESTAMP,
       updated_by = VALUES(updated_by)`,
    [policy.conceptoId, policy.activo ? 1 : 0, policy.esServicio ? 1 : 0, policy.porcentaje, policy.diaLimite, policy.updatedBy],
  ))
  const saved = await readCentralPolicyRow(policy.conceptoId)
  if (!saved) throw new Error('La configuración central de recargo no pudo confirmarse.')
  return saved
}

const deliverRecargoIntent = async (id: number, token: string) => {
  const saved = await requestLocalCentralApi<RecargoPolicy>('recargoReconcile', { conceptoId: id, token })
  if (!saved || saved.conceptoId !== id || saved.source !== 'central') throw new Error('Confirmación central de recargos inválida.')
  const result = await query<{ affectedRows: number }>(`UPDATE ${RECARGO_TABLE}
    SET activo = ?, es_servicio = ?, porcentaje = ?, dia_limite = ?, version = ?,
        updated_at = COALESCE(?, CURRENT_TIMESTAMP), updated_by = ?, pending_sync = 0,
        sync_token = NULL, sync_expected_version = NULL
    WHERE concepto_id = ? AND pending_sync = 1 AND sync_token = ?`,
  [saved.activo ? 1 : 0, saved.esServicio ? 1 : 0, saved.porcentaje, saved.diaLimite, saved.version,
    saved.updatedAt, saved.updatedBy, id, token])
  return Number(result.affectedRows) === 1 ? saved : null
}

const tryDeliverRecargoIntent = async (id: number, token: string) => {
  if (!canTryCentral()) return null
  try {
    return await deliverRecargoIntent(id, token)
  } catch (error: any) {
    if (error?.statusCode === 409) {
      console.info('[Recargos] Se conserva el cambio pendiente de conciliación.', { conceptoId: id })
    } else {
      markCentralUnavailable(error)
    }
    return null
  }
}

const stageRecargoIntent = async (id: number, active: boolean, service: boolean, actor: string | null, observedVersion: number | null = null) => {
  const token = randomUUID()
  await query(`INSERT INTO ${RECARGO_TABLE}
      (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync, sync_token, sync_expected_version)
    VALUES (?, ?, ?, ?, ?, 1, CURRENT_TIMESTAMP, ?, 1, ?, ?)
    ON DUPLICATE KEY UPDATE
      sync_expected_version = IF(concepto_id = 0, COALESCE(?, IF(pending_sync = 1, sync_expected_version, version)), NULL),
      activo = VALUES(activo), es_servicio = IF(concepto_id = 0 OR VALUES(es_servicio) = 1, VALUES(es_servicio), es_servicio),
      version = version + 1, updated_at = CURRENT_TIMESTAMP, updated_by = VALUES(updated_by),
      pending_sync = 1, sync_token = VALUES(sync_token)`,
  [id, active ? 1 : 0, service ? 1 : 0, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor, token,
    id === 0 ? observedVersion ?? 0 : null, observedVersion])
  return await tryDeliverRecargoIntent(id, token)
}

let recargoFlush: Promise<boolean> | undefined
const flushCampusRecargoIntents = async () => {
  const pending = await query<StoredRecargoRow[]>(`SELECT concepto_id, sync_token FROM ${RECARGO_TABLE}
    WHERE pending_sync = 1 ORDER BY updated_at, concepto_id`)
  for (const row of pending) {
    if (!canTryCentral()) break
    const id = Number(row.concepto_id)
    let token = row.sync_token
    if (!token && id > 0) {
      // A legacy activation/service flag can be replayed monotonically.
      // A legacy global edit has no known baseline and must stay pending.
      const candidate = randomUUID()
      const result = await query<{ affectedRows: number }>(`UPDATE ${RECARGO_TABLE} SET sync_token = ?, updated_at = updated_at
        WHERE concepto_id = ? AND pending_sync = 1 AND sync_token IS NULL`, [candidate, id])
      if (Number(result.affectedRows) === 1) token = candidate
    }
    if (token) await tryDeliverRecargoIntent(id, token)
  }
  return canTryCentral()
}

export const flushPendingRecargoPolicies = async () => {
  if (!canTryCentral()) return false
  if (usesLocalCentralApi()) {
    recargoFlush ||= flushCampusRecargoIntents().finally(() => { recargoFlush = undefined })
    return await recargoFlush
  }
  const pending = await readPendingBridgePolicies()
  if (!pending.length) return true

  try {
    for (const policy of pending) {
      const saved = await pushPolicyToCentral(policy)
      await mirrorPolicyToBridge(saved, false)
    }
    markCentralAvailable()
    return true
  } catch (error) {
    markCentralUnavailable(error)
    return false
  }
}

type RecargoReadOptions = {
  deferMirror?: (work: () => Promise<void>) => void
  onTiming?: (step: string, ms: number) => void
}

export const loadRecargoPolicies = async (conceptIds: unknown[], options: RecargoReadOptions = {}) => {
  const ids = normalizeIds(conceptIds)
  if (!ids.length) return new Map<number, RecargoPolicy>()

  const localHttps = usesLocalCentralApi()
  const deferMirror = localHttps ? undefined : options.deferMirror
  const timed = async <T>(step: string, operation: () => Promise<T>) => {
    const started = Date.now()
    try {
      return await operation()
    } finally {
      options.onTiming?.(step, Date.now() - started)
    }
  }

  const readFallback = () => timed('bridge-fallback', () => readBridgePolicies(ids))
  const bridgePolicies = deferMirror ? undefined : await readFallback()
  if (!canTryCentral()) return bridgePolicies ?? readFallback()

  try {
    await timed('pending-reconciliation', flushPendingRecargoPolicies)
    if (!canTryCentral()) return bridgePolicies ?? readFallback()

    const centralPolicies = await timed('central-read', async () => localHttps
      ? new Map((await requestLocalCentralApi<RecargoPolicy[]>('recargoPolicies', { ids })).map(policy => [policy.conceptoId, policy]))
      : await readCentralRecargoPolicies(ids))
    const mirror = () => timed('bridge-mirror', () =>
      mirrorPoliciesToBridge([...centralPolicies.values()], false, Boolean(deferMirror)))
    if (deferMirror) {
      deferMirror(() => mirror().catch((error) => {
        console.warn('[Recargos] No se pudo actualizar la copia del plantel.', {
          code: error?.code || 'RECARGO_BRIDGE_MIRROR_FAILED'
        })
      }))
    } else {
      await mirror()
    }

    if (localHttps) {
      for (const [id, policy] of await readBridgePolicies(ids)) {
        if (policy.pendingSync || policy.version > (centralPolicies.get(id)?.version ?? 0)) centralPolicies.set(id, policy)
      }
    }
    markCentralAvailable()
    return centralPolicies
  } catch (error) {
    markCentralUnavailable(error)
    return bridgePolicies ?? readFallback()
  }
}

const globalSettingsFromPolicy = (policy: RecargoPolicy): GlobalRecargoSettings => ({
  allowRemovalAnyTime: Boolean(policy.activo),
  updatedAt: policy.updatedAt,
  updatedBy: policy.updatedBy,
  source: policy.source,
  pendingSync: policy.pendingSync,
})

const readBridgeGlobalRecargoSettings = async () => {
  const rows = await query<StoredRecargoRow[]>(
    `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync
     FROM ${RECARGO_TABLE}
     WHERE concepto_id = ?
     LIMIT 1`,
    [GLOBAL_RECARGO_OVERRIDE_ID],
  )
  return globalSettingsFromPolicy(
    rows[0] ? rowToPolicy(rows[0], 'bridge') : emptyPolicy(GLOBAL_RECARGO_OVERRIDE_ID, 'bridge'),
  )
}

export const loadGlobalRecargoSettings = async (): Promise<GlobalRecargoSettings> => {
  const bridgeSettings = await readBridgeGlobalRecargoSettings()
  if (!canTryCentral()) return bridgeSettings

  try {
    await flushPendingRecargoPolicies()
    if (!canTryCentral()) return bridgeSettings

    const centralPolicy = usesLocalCentralApi()
      ? await requestLocalCentralApi<RecargoPolicy | null>('recargoGlobal')
      : await readCentralGlobalRecargoPolicy()
    if (!centralPolicy) {
      markCentralAvailable()
      return bridgeSettings
    }

    await mirrorPolicyToBridge(centralPolicy, false)
    markCentralAvailable()
    if (usesLocalCentralApi()) {
      const current = await readBridgeGlobalRecargoSettings()
      if (current.pendingSync) return current
    }
    return globalSettingsFromPolicy(centralPolicy)
  } catch (error) {
    markCentralUnavailable(error)
    return bridgeSettings
  }
}

export const setGlobalRecargoRemovalOverride = async ({
  enabled,
  updatedBy,
}: {
  enabled: unknown
  updatedBy?: string | null
}) => {
  const actor = String(updatedBy || '').trim().slice(0, 255) || null
  const policy: RecargoPolicy = {
    ...emptyPolicy(GLOBAL_RECARGO_OVERRIDE_ID, 'bridge'),
    activo: typeof enabled === 'boolean' ? enabled : boolFlag(enabled),
    version: 1,
    updatedAt: null,
    updatedBy: actor,
  }

  if (usesLocalCentralApi()) {
    let observedVersion: number | null = null
    if (canTryCentral()) {
      try {
        const current = await requestLocalCentralApi<RecargoPolicy | null>('recargoGlobal')
        observedVersion = current?.version ?? 0
      } catch (error) {
        markCentralUnavailable(error)
      }
    }
    const saved = await stageRecargoIntent(GLOBAL_RECARGO_OVERRIDE_ID, policy.activo, false, actor, observedVersion)
    return saved ? globalSettingsFromPolicy(saved) : await readBridgeGlobalRecargoSettings()
  }

  if (canTryCentral()) {
    try {
      const saved = await pushPolicyToCentral(policy)
      await mirrorPolicyToBridge(saved, false)
      markCentralAvailable()
      return globalSettingsFromPolicy(saved)
    } catch (error) {
      markCentralUnavailable(error)
    }
  }

  await mirrorPolicyToBridge(policy, true)
  return await readBridgeGlobalRecargoSettings()
}

const readSavedBridgePolicy = async (id: number) => {
  const rows = await query<StoredRecargoRow[]>(
    `SELECT concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync
     FROM ${RECARGO_TABLE}
     WHERE concepto_id = ?
     LIMIT 1`,
    [id],
  )
  const fallback = rows[0] ? rowToPolicy(rows[0], 'bridge') : emptyPolicy(id, 'bridge')
  if (!usesLocalCentralApi()) fallback.pendingSync = true
  return fallback
}

export const setRecargoPolicyActive = async ({
  conceptoId,
  activo,
  updatedBy,
}: {
  conceptoId: unknown
  activo: unknown
  updatedBy?: string | null
}) => {
  const id = Number(conceptoId || 0)
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, message: 'Concepto inválido.' })
  }

  const normalizedActive = typeof activo === 'boolean' ? activo : boolFlag(activo)
  if (!normalizedActive) {
    throw createError({ statusCode: 403, message: 'Los recargos no se pueden desactivar.' })
  }
  const actor = String(updatedBy || '').trim().slice(0, 255) || null

  if (usesLocalCentralApi()) {
    return await stageRecargoIntent(id, true, false, actor) || await readSavedBridgePolicy(id)
  }

  if (canTryCentral()) {
    try {
      await runCentral(() => controlEscolarCentralQuery(
        `INSERT INTO ${RECARGO_TABLE}
          (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by)
         VALUES (?, ?, 0, ?, ?, 1, CURRENT_TIMESTAMP, ?)
         ON DUPLICATE KEY UPDATE
           activo = VALUES(activo),
           version = version + 1,
           updated_at = CURRENT_TIMESTAMP,
           updated_by = VALUES(updated_by)`,
        [id, normalizedActive ? 1 : 0, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor],
      ))
      const saved = await readCentralPolicyRow(id)
      if (!saved) throw new Error('La configuración central de recargo no pudo confirmarse.')
      await mirrorPolicyToBridge(saved, false)
      markCentralAvailable()
      return saved
    } catch (error) {
      markCentralUnavailable(error)
    }
  }

  await query(
    `INSERT INTO ${RECARGO_TABLE}
      (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync)
     VALUES (?, ?, 0, ?, ?, 1, CURRENT_TIMESTAMP, ?, 1)
     ON DUPLICATE KEY UPDATE
       activo = VALUES(activo),
       version = version + 1,
       updated_at = CURRENT_TIMESTAMP,
       updated_by = VALUES(updated_by),
       pending_sync = 1`,
    [id, normalizedActive ? 1 : 0, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor],
  )

  return await readSavedBridgePolicy(id)
}

export const markRecargoConceptAsService = async ({
  conceptoId,
  updatedBy,
}: {
  conceptoId: unknown
  updatedBy?: string | null
}) => {
  const id = Number(conceptoId || 0)
  if (!Number.isInteger(id) || id <= 0) {
    throw createError({ statusCode: 400, message: 'Concepto inválido.' })
  }

  const actor = String(updatedBy || '').trim().slice(0, 255) || null

  if (usesLocalCentralApi()) {
    return await stageRecargoIntent(id, true, true, actor) || await readSavedBridgePolicy(id)
  }

  if (canTryCentral()) {
    try {
      await runCentral(() => controlEscolarCentralQuery(
        `INSERT INTO ${RECARGO_TABLE}
          (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by)
         VALUES (?, 1, 1, ?, ?, 1, CURRENT_TIMESTAMP, ?)
         ON DUPLICATE KEY UPDATE
           activo = 1,
           es_servicio = 1,
           version = version + 1,
           updated_at = CURRENT_TIMESTAMP,
           updated_by = VALUES(updated_by)`,
        [id, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor],
      ))
      const saved = await readCentralPolicyRow(id)
      if (!saved) throw new Error('La clasificación central del servicio no pudo confirmarse.')
      await mirrorPolicyToBridge(saved, false)
      markCentralAvailable()
      return saved
    } catch (error) {
      markCentralUnavailable(error)
    }
  }

  await query(
    `INSERT INTO ${RECARGO_TABLE}
      (concepto_id, activo, es_servicio, porcentaje, dia_limite, version, updated_at, updated_by, pending_sync)
     VALUES (?, 1, 1, ?, ?, 1, CURRENT_TIMESTAMP, ?, 1)
     ON DUPLICATE KEY UPDATE
       activo = 1,
       es_servicio = 1,
       version = version + 1,
       updated_at = CURRENT_TIMESTAMP,
       updated_by = VALUES(updated_by),
       pending_sync = 1`,
    [id, DEFAULT_PERCENTAGE, DEFAULT_CUTOFF_DAY, actor],
  )

  return await readSavedBridgePolicy(id)
}
