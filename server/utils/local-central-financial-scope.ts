import { createError } from 'h3'
import { getDbTransport, runRawSqlStatement, runWithBridgeAgentId } from './db'

export async function findCampusFinancialMatriculas(campus: string, matriculas: string[]) {
  if (getDbTransport() !== 'bridge') {
    throw createError({ statusCode: 503, message: 'Bridge de plantel no disponible.' })
  }
  const unique = Array.from(new Set(matriculas))
  const allowed = new Set<string>()
  for (let offset = 0; offset < unique.length; offset += 250) {
    const batch = unique.slice(offset, offset + 250)
    const params = batch.map(() => '?').join(', ')
    const sql = `SELECT DISTINCT UPPER(TRIM(matricula)) AS matricula FROM base WHERE UPPER(TRIM(matricula)) IN (${params})`
    const rows = await runWithBridgeAgentId(campus, () => runRawSqlStatement<Array<{ matricula: string }>>(sql, batch))
    for (const row of rows) allowed.add(row.matricula)
  }
  return allowed
}

export async function requireCampusFinancialMatricula(campus: string, matricula: string) {
  if (!(await findCampusFinancialMatriculas(campus, [matricula])).has(matricula)) {
    throw createError({ statusCode: 404, message: 'Alumno no encontrado en el plantel autorizado.' })
  }
}
