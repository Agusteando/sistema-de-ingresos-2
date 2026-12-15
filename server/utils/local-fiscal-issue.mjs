const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const text = value => typeof value === 'string' ? value.trim() : ''
const error = (statusCode, message, data) => Object.assign(new Error(message), { statusCode, data })
const uncertain = () => error(502, 'No se pudo confirmar la emisión del CFDI.', { mutationUncertain: true })
const statusOf = value => Number.isInteger(Number(value)) && Number(value) >= 400 && Number(value) <= 599 ? Number(value) : 500
const validCampus = campus => typeof campus === 'string' && /^[A-Z0-9_-]{1,40}$/.test(campus) && campus !== 'GLOBAL'
const hasInvoice = response => response?.success === true && Boolean(text(response.invoice_id) || text(response.factura?.id))

export function fiscalIssuePayload(body) {
  if (!record(body) || !record(body.companyData) || !record(body.invoiceData) || !record(body.invoiceData.customer)) {
    throw error(400, 'Datos fiscales y de factura requeridos.')
  }
  const matricula = text(body.invoiceData.customer.matricula)
  if (!matricula || matricula.length > 64) throw error(400, 'Matrícula inválida.')
  const { localTracking: _localTracking, ...invoice } = body
  return { matricula: matricula.toUpperCase(), invoice }
}

// The authenticated Local server (not its browser) owns the physical
// campus database. Validate membership there before transmitting fiscal data.
// Never infer student ownership from a matricula prefix or a fiscal issuer.
const validatedMatricula = value => {
  const matricula = text(value).toUpperCase()
  if (!matricula || matricula.length > 64) throw error(400, 'Matrícula inválida.')
  return matricula
}

async function requireLocalMember(matricula, campus, containsStudent) {
  if (!validCampus(campus)) throw error(403, 'Plantel local no autorizado.')
  if (!await containsStudent(matricula)) throw error(404, 'Alumno no encontrado en el plantel autorizado.')
}

export async function issueFromLocal(body, campus, containsStudent, request) {
  const { matricula, invoice } = fiscalIssuePayload(body)
  await requireLocalMember(matricula, campus, containsStudent)
  const result = await request('fiscalIssue', { campus, invoice })
  if (result?.ok === true && hasInvoice(result.response)) return result.response
  if (result?.ok === false && Number.isInteger(result.statusCode) && result.statusCode >= 400 && result.statusCode <= 599) {
    throw error(result.statusCode, 'Aurora no pudo completar la emisión del CFDI.', result.data)
  }
  throw uncertain()
}

// The gateway accepts requests only after existing machine-grant verification.
// Its trust boundary is the authenticated campus server's membership check;
// it never opens a remote SQL connection or uses browser-supplied tracking.
export async function issueAtCentral(body, campus, issue, onFailure = () => {}) {
  if (!validCampus(campus) || !record(body) || body.campus !== campus) throw error(403, 'Plantel no autorizado.')
  const { invoice } = fiscalIssuePayload(body.invoice)
  try {
    const response = await issue(invoice)
    if (!hasInvoice(response)) throw uncertain()
    return { ok: true, response }
  } catch (cause) {
    const statusCode = statusOf(cause?.statusCode || cause?.status || cause?.response?.status)
    const data = record(cause?.data) ? cause.data : {}
    const providerStatus = data.providerStatus ? statusOf(data.providerStatus) : undefined
    const mutationUncertain = Boolean(data.mutationUncertain) || statusCode >= 500 ||
      /No repitas la operación sin verificar/i.test(text(data.providerMessage) || text(cause?.message))
    onFailure({ statusCode, providerStatus, mutationUncertain, errorCode: text(cause?.code).slice(0, 120),
      providerCode: text(data.providerCode).slice(0, 120) })
    return { ok: false, statusCode, data: {
      mutationUncertain,
      providerStatus,
      providerMessage: statusCode < 500 ? text(data.providerMessage).slice(0, 500) || 'Solicitud fiscal rechazada.' : undefined,
      providerCode: text(data.providerCode).slice(0, 120) || undefined,
      providerPath: text(data.providerPath).slice(0, 240) || undefined,
    } }
  }
}

// Read-only prefill and recovery use the same trusted machine boundary. Recovery
// must work without local Facturapi keys even when stamping's response is lost.
const contextKinds = new Set(['profile', 'recovery'])
export async function fiscalContextFromLocal(kind, value, campus, containsStudent, request) {
  if (!contextKinds.has(kind)) throw error(400, 'Consulta fiscal inválida.')
  const matricula = validatedMatricula(value)
  await requireLocalMember(matricula, campus, containsStudent)
  const result = await request('fiscalIssueContext', { campus, matricula, kind })
  if (result?.success !== true || (kind === 'recovery' && !Array.isArray(result.invoices)) ||
      (kind === 'profile' && !Object.hasOwn(result, 'data'))) {
    throw error(502, 'No se pudo verificar la información fiscal.')
  }
  return result
}

export async function fiscalContextAtCentral(body, campus, getProfile, listForTaxId) {
  if (!validCampus(campus) || !record(body) || body.campus !== campus) throw error(403, 'Plantel no autorizado.')
  if (!contextKinds.has(body.kind)) throw error(400, 'Consulta fiscal inválida.')
  const matricula = validatedMatricula(body.matricula)
  const profile = await getProfile(matricula)
  if (body.kind === 'profile') return profile
  const taxId = text(profile?.data?.tax_id).toUpperCase()
  if (!taxId) return { success: true, total: 0, pages: 1, page: 1, limit: 100, sort_by: 'created_at', sort_dir: 'desc', invoices: [] }
  return listForTaxId(taxId)
}
