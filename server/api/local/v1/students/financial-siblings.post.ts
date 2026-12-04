import { readFinancialSiblingMatches } from '../../../../utils/financial-sibling-matches'
import { readLocalCentralBody, requireLocalCentralCampus } from '../../../../utils/local-central-api'
import { findCampusFinancialMatriculas, requireCampusFinancialMatricula } from '../../../../utils/local-central-financial-scope'
import { localCentralMatricula } from '../../../../utils/local-central-students'

export default defineEventHandler(async (event) => {
  const campus = await requireLocalCentralCampus(event)
  const { matricula: input } = await readLocalCentralBody(event)
  const matricula = localCentralMatricula(input)
  await requireCampusFinancialMatricula(campus, matricula)

  const matches = await readFinancialSiblingMatches(matricula)
  if (!matches.matriculas.length) return { data: matches }

  const allowed = await findCampusFinancialMatriculas(campus, matches.matriculas)
  return { data: { ...matches, matriculas: [...new Set(matches.matriculas)].filter(candidate => allowed.has(candidate)) } }
})
