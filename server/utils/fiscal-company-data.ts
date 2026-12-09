import { controlEscolarCentralQuery as queryCompanyData } from './control-escolar-central'
import { requestLocalCentralApi, usesLocalCentralApi } from './local-central-api'

const text = (value: unknown) => String(value ?? '').trim()
const upper = (value: unknown) => text(value).toUpperCase()

const IEDIS_PREFIXES = new Set(['PT', 'PM', 'SM', 'ST', 'DM'])
const IECS_SERIES = new Set(['CM', 'CT'])

export type FacturapiAccount = 'IEDIS' | 'IECS' | 'SILVIA'

export const normalizeTaxId = (value: unknown) => String(value ?? '')
  .normalize('NFKC')
  .replace(/[\p{White_Space}\p{Cf}]+/gu, '')
  .toUpperCase()

export const accountFromHints = ({
  facturaCon,
  matricula,
  series,
}: {
  facturaCon?: unknown
  matricula?: unknown
  series?: unknown
}): FacturapiAccount | null => {
  const explicit = upper(facturaCon)
  if (explicit === 'IEDIS' || explicit === 'IECS' || explicit === 'SILVIA') return explicit

  const normalizedSeries = upper(series)
  if (normalizedSeries) return IECS_SERIES.has(normalizedSeries) ? 'IECS' : 'IEDIS'

  const prefix = upper(matricula).slice(0, 2)
  if (prefix) return IEDIS_PREFIXES.has(prefix) ? 'IEDIS' : 'IECS'
  return null
}

type FiscalIdentity = { matricula: string; tax_id: string; factura_con: string | null }
type FiscalCompanyProfile = FiscalIdentity & {
  legal_name: string
  tax_system: string
  email: string
  zip: string
  nombreAlumno: string
  CURP: string
  nivelEducativo: string
  autRVOE: string
}

export const fiscalProfileForMatricula = async (matricula: unknown): Promise<FiscalIdentity | null> => {
  const normalized = text(matricula)
  if (!normalized) return null
  if (usesLocalCentralApi()) return requestLocalCentralApi('fiscalProfile', { matricula: normalized, identityOnly: true })
  const [profile] = await queryCompanyData<FiscalIdentity[]>(
    `SELECT matricula, tax_id, factura_con
     FROM company_data
     WHERE matricula = ?
     LIMIT 1`,
    [normalized],
  )
  return profile || null
}

export const getCfdiCompanyData = async (matricula: unknown): Promise<{ success: true; data: FiscalCompanyProfile | null }> => {
  const normalized = text(matricula)
  if (!normalized) return { success: true, data: null }

  if (usesLocalCentralApi()) {
    const data = await requestLocalCentralApi<FiscalCompanyProfile | null>('fiscalProfile', { matricula: normalized })
    return { success: true, data }
  }
  const [profile] = await queryCompanyData<FiscalCompanyProfile[]>(
    `SELECT matricula, legal_name, tax_id, tax_system, email, zip,
            nombreAlumno, CURP, nivelEducativo, autRVOE, factura_con
     FROM company_data
     WHERE matricula = ?
     LIMIT 1`,
    [normalized],
  )
  return { success: true, data: profile || null }
}

export const persistCompanyData = async (body: any, matricula: string, facturaCon: unknown) => {
  const companyData = body?.companyData
  if (!companyData || !matricula) return

  const requiredFields = [
    'legal_name', 'tax_id', 'email', 'tax_system', 'zip',
    'nombreCompleto', 'CURP', 'nivelEducativo', 'autRVOE',
  ]
  const missing = requiredFields.find((field) => !text(companyData?.[field]))
  if (missing) {
    const message = `El campo '${missing}' en companyData es requerido.`
    throw createError({
      statusCode: 400,
      statusMessage: 'Datos fiscales incompletos',
      message,
      data: { providerMessage: message },
    })
  }

  if (usesLocalCentralApi()) {
    await requestLocalCentralApi('fiscalSave', { matricula, companyData, facturaCon: upper(facturaCon) })
    return
  }
  await queryCompanyData(
    `INSERT INTO company_data (
       matricula, legal_name, tax_id, tax_system, email, zip,
       nombreAlumno, CURP, nivelEducativo, autRVOE, factura_con
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       legal_name = VALUES(legal_name),
       tax_id = VALUES(tax_id),
       tax_system = VALUES(tax_system),
       email = VALUES(email),
       zip = VALUES(zip),
       nombreAlumno = VALUES(nombreAlumno),
       CURP = VALUES(CURP),
       nivelEducativo = VALUES(nivelEducativo),
       autRVOE = VALUES(autRVOE),
       factura_con = VALUES(factura_con),
       updated_at = CURRENT_TIMESTAMP`,
    [
      matricula,
      text(companyData.legal_name),
      normalizeTaxId(companyData.tax_id),
      text(companyData.tax_system),
      text(companyData.email),
      text(companyData.zip),
      text(companyData.nombreCompleto),
      upper(companyData.CURP),
      text(companyData.nivelEducativo),
      text(companyData.autRVOE),
      upper(facturaCon) || null,
    ],
  )
}


export type FiscalIssuerCandidate = { account: FacturapiAccount; uniqueMatricula: string }

export async function findFiscalIssuerCandidates(
  taxId: string,
  allow?: (matriculas: string[]) => Promise<ReadonlySet<string>>
): Promise<FiscalIssuerCandidate[]> {
  if (usesLocalCentralApi()) return requestLocalCentralApi('fiscalIssuerCandidates', { taxId })
  const rows = await queryCompanyData<Array<{ matricula: string; factura_con: string | null }>>(
    `SELECT DISTINCT matricula, factura_con
     FROM company_data
     WHERE UPPER(TRIM(tax_id)) = ?`,
    [taxId],
  )
  const allowed = allow && await allow(rows.map(row => upper(row.matricula)).filter(Boolean))
  const byIssuer = new Map<FacturapiAccount, { all: Set<string>; scoped: boolean }>()
  for (const row of rows) {
    const account = accountFromHints({ facturaCon: row.factura_con, matricula: row.matricula })
    if (!account) continue
    const group = byIssuer.get(account) || { all: new Set<string>(), scoped: false }
    const matricula = text(row.matricula)
    if (matricula) group.all.add(matricula)
    if (!allowed || allowed.has(upper(matricula))) group.scoped = true
    byIssuer.set(account, group)
  }
  return Array.from(byIssuer, ([account, group]) => ({
    account,
    scoped: group.scoped,
    uniqueMatricula: group.all.size === 1 ? [...group.all][0] : ''
  })).filter(group => group.scoped).map(({ account, uniqueMatricula }) => ({ account, uniqueMatricula }))
}

export async function resetSavedFiscalCompany(matricula: string) {
  if (usesLocalCentralApi()) {
    await requestLocalCentralApi('fiscalReset', { matricula, confirmed: true })
    return
  }
  // The issuer is routing metadata for existing CFDIs, not reusable receiver
  // data. Preserve it and the row; never delete or mutate an invoice or payment.
  // nivelEducativo is constrained in production; retain the valid student level.
  // It is not a saved receiver by itself.
  await queryCompanyData(
    `UPDATE company_data
     SET legal_name = '', tax_id = '', email = '', zip = '',
         tax_system = '', nombreAlumno = '', CURP = '', autRVOE = '',
         updated_at = CURRENT_TIMESTAMP
     WHERE matricula = ?`,
    [matricula],
  )
}
