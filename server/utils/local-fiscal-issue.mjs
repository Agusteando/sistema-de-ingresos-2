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
export async function issueFromLocal(body, campus, containsStudent, request) {
  if (!validCampus(campus)) throw error(403, 'Plantel local no autorizado.')
  const { matricula, invoice } = fiscalIssuePayload(body)
  if (!await containsStudent(matricula)) throw error(404, 'Alumno no encontrado en el plantel autorizado.')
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
