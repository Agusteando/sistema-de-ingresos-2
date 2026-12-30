// Keep the on-screen figures and the full Excel report on one set of rules.
export const cfdiYear = (date = new Date()) => Number(
  new Intl.DateTimeFormat('en', { timeZone: 'America/Mexico_City', year: 'numeric' }).format(date),
)

export const cfdiStates = {
  valid: 'Vigentes', pending: 'En cancelación', canceled: 'Canceladas', other: 'Otros estados',
}
type Status = keyof typeof cfdiStates
export type CfdiFilters = { month: number, status: Status | '', search: string }
const text = (value: unknown) => String(value ?? '').trim()
const searchable = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

function invoiceState(state: string, cancellation: string): Status {
  if (state === 'canceled' || state === 'cancelled' || cancellation === 'accepted') return 'canceled'
  if (cancellation === 'pending') return 'pending'
  if (state === 'valid' && ['none', 'rejected'].includes(cancellation)) return 'valid'
  return 'other'
}

export function cfdiInvoice(row: Record<string, unknown>) {
  const cancellation = text(row.cancellation).toLowerCase() || 'none'
  const status = invoiceState(text(row.status).toLowerCase(), cancellation)
  const cancellationLabels: Record<string, string> = {
    none: 'Sin solicitud', pending: 'Pendiente', accepted: 'Aceptada', rejected: 'Rechazada',
  }
  const amount = Number(row.amount)
  const issuedAt = text(row.issuedAt)
  if (!text(row.amount) || !Number.isFinite(amount) || !/^\d{4}-(0[1-9]|1[0-2])-\d{2} /.test(issuedAt)) {
    throw new Error('Invalid invoice record')
  }
  return {
    issuedAt, amount, status,
    statusLabel: { valid: 'Vigente', pending: 'En cancelación', canceled: 'Cancelada', other: 'Otro estado' }[status],
    cancellationLabel: cancellationLabels[cancellation] || 'Por revisar',
    folio: text(row.folio) || (text(row.series) + text(row.folioNumber)),
    series: text(row.series), uuid: text(row.uuid), matricula: text(row.matricula),
    recipient: text(row.recipient), rfc: text(row.rfc).toUpperCase(), usage: text(row.usoCfdi),
    paymentForm: text(row.paymentForm), paymentRefs: text(row.paymentRefs),
    cycle: text(row.cycle), syncedAt: text(row.syncedAt),
  }
}
export type CfdiInvoice = ReturnType<typeof cfdiInvoice>
export type CfdiData = { email: string, plantel: string, year: number, rows: CfdiInvoice[] }
export type CfdiSnapshot = CfdiData & { version: string }

function metrics(rows: CfdiInvoice[]) {
  const counts = { valid: 0, pending: 0, canceled: 0, other: 0 }
  const cents = { ...counts }
  const recipients = new Set<string>()
  for (const row of rows) {
    counts[row.status]++
    cents[row.status] += Math.round(row.amount * 100)
    if (row.rfc) recipients.add(row.rfc)
  }
  return {
    ...counts, count: rows.length, recipients: recipients.size,
    total: (cents.valid + cents.pending + cents.canceled + cents.other) / 100,
    validAmount: cents.valid / 100, pendingAmount: cents.pending / 100,
    canceledAmount: cents.canceled / 100, otherAmount: cents.other / 100,
  }
}

export function buildCfdiReport(data: CfdiData, filters: CfdiFilters) {
  const { year, email, plantel } = data
  const { month, status } = filters
  const search = filters.search.trim()
  const needle = searchable(search)
  const buckets = Array.from({ length: 12 }, (): CfdiInvoice[] => [])
  const rows = data.rows.filter(row => {
    const index = Number(row.issuedAt.slice(5, 7)) - 1
    if (month && month !== index + 1) return false
    if (status && status !== row.status) return false
    if (needle && !searchable([row.folio, row.uuid, row.matricula, row.rfc, row.recipient,
      row.paymentRefs, row.usage, row.paymentForm, row.series].join(' ')).includes(needle)) return false
    buckets[index].push(row)
    return true
  })
  const months = buckets.map((items, i) => ({ month: i + 1, ...metrics(items) }))
    .filter(item => !month || item.month === month)
  return {
    year, email, plantel, month, search, status: status ? cfdiStates[status] : 'Todos',
    totals: metrics(rows), months, rows,
  }
}
export type CfdiReport = ReturnType<typeof buildCfdiReport>
