import { createError } from 'h3'
import { normalizeExternalControlEscolarPlantel } from './control-escolar-plantel-routing'

// The API accepts only equivalent codes for a physical campus. Grade-level
// projections do not grant access to another campus's student records.
const legacyPlanteles = ['CM', 'CT', 'PMA', 'PMB', 'KM', 'KT'] as const
const localScope = (value: string) => {
  if (value === 'KM') return 'PREEM'
  if (value === 'KT') return 'PREET'
  return normalizeExternalControlEscolarPlantel(value) || value
}

export const localCentralStudentPlanteles = (campus: string) => {
  const scope = localScope(campus)
  return Array.from(new Set([campus, scope, ...legacyPlanteles.filter(alias => localScope(alias) === scope)]))
}

export const localCentralMatricula = (value: unknown) => {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 64) {
    throw createError({ statusCode: 400, message: 'Matrícula inválida.' })
  }
  return value.trim().toUpperCase()
}
