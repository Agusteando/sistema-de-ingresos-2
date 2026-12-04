import { controlEscolarCentralQuery, getCentralTableColumns } from './control-escolar-central'
import { requestLocalCentralApi, usesLocalCentralApi } from './local-central-api'

export const readStoredStudentPhoto = async (matricula: string, planteles?: string[]): Promise<string | null> => {
  if (usesLocalCentralApi()) return requestLocalCentralApi('studentPhoto', { matricula })
  const columns = await getCentralTableColumns('matricula')
  if (!columns.has('foto') || !columns.has('matricula')) return null
  if (planteles && (!planteles.length || !columns.has('plantel'))) return null
  const scope = planteles ? ` AND UPPER(TRIM(plantel)) IN (${planteles.map(() => '?').join(', ')})` : ''
  const [row] = await controlEscolarCentralQuery<Array<{ foto: string | null }>>(
    `SELECT CASE WHEN OCTET_LENGTH(\`foto\`) BETWEEN 1 AND 2048 THEN CAST(\`foto\` AS CHAR) ELSE NULL END AS foto
     FROM \`matricula\` WHERE UPPER(TRIM(\`matricula\`)) = ?${scope} LIMIT 1`,
    [matricula, ...(planteles || [])]
  )
  const stored = String(row?.foto || '').trim()
  return stored && !/^data:/i.test(stored) ? stored : null
}
