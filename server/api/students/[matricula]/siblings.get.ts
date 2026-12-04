import { runWithBridgeAgentId, query } from '../../../utils/db'
import { requestLocalCentralApi, usesLocalCentralApi } from '../../../utils/local-central-api'
import { readFinancialSiblingMatches, type FinancialSiblingMatches } from '../../../utils/financial-sibling-matches'
import { automaticSchoolCycleKey, normalizeCicloKey } from '../../../../shared/utils/ciclo'
import { isInProjectedPlantelScopeForCiclo } from '../../../../shared/utils/grado'

const normalizeMatricula = (value: unknown) => String(value || '').trim().toUpperCase()
const isScopedToActivePlantel = (user: any) => !user?.isSuperAdmin || (user?.isSuperAdmin && user?.active_plantel !== 'GLOBAL')
const filterProjectedSiblings = (siblings: any[], cicloKey: string, user: any) => {
  const plantelScope = isScopedToActivePlantel(user) ? user.active_plantel : 'GLOBAL'
  return siblings.filter((sibling) => isInProjectedPlantelScopeForCiclo(
    sibling.grado,
    sibling.plantel,
    sibling.ciclo,
    cicloKey,
    sibling.nivel,
    plantelScope
  ))
}

const loadBaseSiblingsByMatriculas = async (matriculas: string[], currentMatricula: string) => {
  const normalizedCurrent = normalizeMatricula(currentMatricula)
  const normalizedMatriculas = Array.from(new Set(
    matriculas
      .map(normalizeMatricula)
      .filter((candidate) => candidate && candidate !== normalizedCurrent)
  ))

  if (!normalizedMatriculas.length) return []

  const placeholders = normalizedMatriculas.map(() => '?').join(',')
  return query<any[]>(`
    SELECT matricula, nombreCompleto, plantel, nivel, grado, grupo, ciclo
    FROM base
    WHERE UPPER(TRIM(matricula)) IN (${placeholders}) AND estatus = 'Activo'
  `, normalizedMatriculas)
}

const loadControlEscolarParentNameSiblings = async (matricula: string, cicloKey: string, user: any) => {
  const normalizedMatricula = normalizeMatricula(matricula)
  if (!normalizedMatricula) {
    return { siblings: [], source: 'none', familyKey: null, match: null }
  }

  try {
    const { matriculas, source, match } = usesLocalCentralApi()
      ? await requestLocalCentralApi<FinancialSiblingMatches>('financialSiblings', { matricula: normalizedMatricula })
      : await readFinancialSiblingMatches(normalizedMatricula)
    const baseSiblings = await loadBaseSiblingsByMatriculas(matriculas, matricula)

    return {
      siblings: filterProjectedSiblings(baseSiblings, cicloKey, user).map((sibling) => ({
        ...sibling,
        siblingMatchSource: 'control-escolar-parent-names',
        siblingMatchReason: 'Mismo padre y misma madre registrados',
      })),
      source,
      familyKey: null,
      match,
    }
  } catch (error: any) {
    const code = String(error?.code || error?.data?.code || '').toUpperCase()
    const message = String(error?.message || '')
    if (code && !['ER_BAD_FIELD_ERROR', 'ER_NO_SUCH_TABLE'].includes(code)) {
      console.warn('[students:siblings] Control Escolar parent-name lookup unavailable', { code, message })
    }
    return {
      siblings: [],
      source: 'control-escolar-unavailable',
      familyKey: null,
      match: null,
    }
  }
}

export default defineEventHandler(async (event) => runWithBridgeAgentId(event.context.dbBridgeAgentId, async () => {
  const matricula = event.context.params?.matricula
  const { ciclo = automaticSchoolCycleKey() } = getQuery(event)
  const cicloKey = normalizeCicloKey(ciclo)
  const user = event.context.user

  const [student] = await query<any[]>(`
    SELECT matricula
    FROM base
    WHERE matricula = ?
    LIMIT 1
  `, [matricula])

  if (!student) return { siblings: [], source: 'none', familyKey: null, match: null }

  // Familia / hermanos is read-only in Alumnos-Financiero. It is derived only
  // from Control Escolar matricula parent names: same normalized father full
  // name AND same normalized mother full name.
  return loadControlEscolarParentNameSiblings(String(matricula || ''), cicloKey, user)
}))
