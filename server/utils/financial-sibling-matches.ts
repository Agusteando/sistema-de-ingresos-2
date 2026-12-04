import { controlEscolarCentralQuery, getCentralTableColumns } from './control-escolar-central'
import { buildParentSiblingSignature, type ParentSiblingSignature } from '../../shared/utils/parentSiblingMatch'

const parentMatchColumns = [
  'matricula',
  'nombre_padre', 'apellido_paterno_padre', 'apellido_materno_padre', 'nombre_padre_completo', 'padre',
  'nombre_madre', 'apellido_paterno_madre', 'apellido_materno_madre', 'nombre_madre_completo', 'madre',
]

const normalizeMatricula = (value: unknown) => String(value || '').trim().toUpperCase()

export type FinancialSiblingMatches = {
  matriculas: string[]
  source: 'control-escolar-no-matricula-field' | 'control-escolar-missing' |
    'control-escolar-parent-names-incomplete' | 'control-escolar-parent-names'
  match: Omit<ParentSiblingSignature, 'key' | 'complete'> | null
}

export async function readFinancialSiblingMatches(matricula: string): Promise<FinancialSiblingMatches> {
  const columns = await getCentralTableColumns('matricula')
  if (!columns.has('matricula')) return { matriculas: [], source: 'control-escolar-no-matricula-field', match: null }

  const projection = parentMatchColumns.filter(column => columns.has(column)).map(column => `\`${column}\``).join(', ')
  const rows = await controlEscolarCentralQuery<Record<string, unknown>[]>(`SELECT ${projection} FROM \`matricula\``)
  const student = rows.find(row => normalizeMatricula(row.matricula) === matricula)
  if (!student) return { matriculas: [], source: 'control-escolar-missing', match: null }

  const { key, complete, ...match } = buildParentSiblingSignature(student)
  if (!complete) return { matriculas: [], source: 'control-escolar-parent-names-incomplete', match }

  const matriculas = rows.flatMap(row => {
    const candidate = normalizeMatricula(row.matricula)
    return candidate && candidate !== matricula && buildParentSiblingSignature(row).key === key ? [candidate] : []
  })
  return { matriculas, source: 'control-escolar-parent-names', match }
}
