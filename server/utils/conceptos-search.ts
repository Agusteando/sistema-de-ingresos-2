import { controlEscolarCentralQuery, getCentralTableColumns } from './control-escolar-central'
import { normalizeCicloKey } from '../../shared/utils/ciclo'
import { readCentralConceptMediaForIds } from './conceptos-config'
import { requestLocalCentralApi, usesLocalCentralApi } from './local-central-api'

const escapeIdentifier = (value: string) => `\`${String(value).replace(/`/g, '``')}\``

const optionalConceptColumn = (columns: Set<string>, column: string, fallbackSql: string, alias = column) => {
  return columns.has(column) ? `${escapeIdentifier(column)} AS ${escapeIdentifier(alias)}` : `${fallbackSql} AS ${escapeIdentifier(alias)}`
}

const buildConceptSearchWhere = (search: string, params: any[], columns: Set<string>, sourceAlias = '') => {
  const prefix = sourceAlias ? `${sourceAlias}.` : ''
  if (!search) return ''

  const fields = [`CAST(${prefix}id AS CHAR)`, `${prefix}concepto`]
  if (columns.has('description')) fields.push(`${prefix}description`)
  if (columns.has('plantel')) fields.push(`${prefix}plantel`)
  if (columns.has('costo')) fields.push(`CAST(${prefix}costo AS CHAR)`)

  params.push(...fields.map(() => `%${search}%`))
  return ` AND (${fields.map((field) => `${field} LIKE ?`).join(' OR ')})`
}

export const readCentralConceptosForCycle = async (ciclo: unknown, search: string): Promise<Record<string, any>[]> => {
  if (usesLocalCentralApi()) return requestLocalCentralApi('conceptSearch', { ciclo: normalizeCicloKey(ciclo), search })
  const columns = await getCentralTableColumns('conceptos')
  const cicloKey = normalizeCicloKey(ciclo)
  const selectParts = [
    'id',
    'concepto',
    optionalConceptColumn(columns, 'costo', '0'),
    optionalConceptColumn(columns, 'description', "''"),
    optionalConceptColumn(columns, 'plantel', "''"),
    optionalConceptColumn(columns, 'eventual', '0'),
    optionalConceptColumn(columns, 'plazo', "'1'"),
    optionalConceptColumn(columns, 'ciclo', "''"),
    columns.has('image_url') ? '`image_url` AS `image_url`' : columns.has('imagen_url') ? '`imagen_url` AS `image_url`' : columns.has('imagen') ? '`imagen` AS `image_url`' : 'NULL AS `image_url`'
  ]

  const params: any[] = []
  let where = `WHERE concepto IS NOT NULL AND TRIM(concepto) <> ''`

  if (columns.has('ciclo') && cicloKey) {
    // Legacy databases have stored the same school year as 2026, 2026-2027,
    // 2026 - 2027 and other textual variants. The start year is the stable key.
    where += ` AND CAST(ciclo AS CHAR) LIKE ?`
    params.push(`%${cicloKey}%`)
  }

  where += buildConceptSearchWhere(search, params, columns)

  const rows = await controlEscolarCentralQuery<any[]>(`
    SELECT ${selectParts.join(', ')}
      FROM conceptos
      ${where}
     ORDER BY concepto ASC
  `, params)

  if (!rows.length && !search) {
    const totals = await controlEscolarCentralQuery<any[]>(`
      SELECT COUNT(*) AS total
      FROM conceptos
      WHERE concepto IS NOT NULL AND TRIM(concepto) <> ''
    `)
    console.warn('[conceptos] central returned no rows for requested cycle', {
      ciclo: cicloKey,
      totalConceptos: Number(totals?.[0]?.total || 0)
    })
  }

  const media = await readCentralConceptMediaForIds(rows.map((row) => Number(row?.id || 0)))
  return rows.map((row) => ({ ...row, image_url: row.image_url || media.get(Number(row?.id || 0)) || null }))
}
