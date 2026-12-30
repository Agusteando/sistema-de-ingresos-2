import type { CfdiReport } from '../../shared/utils/cfdiDashboard'
import { createXlsxWorkbook } from './xlsx'

const months = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

// Report dates are already Mexican wall times. Excel stores days since
// 1899-12-30, so use UTC arithmetic without shifting the local hour.
function excelDate(value: string) {
  if (!value) return null
  const ms = Date.parse(value.replace(' ', 'T') + 'Z')
  return Number.isFinite(ms) ? (ms - Date.UTC(1899, 11, 30)) / 86_400_000 : value
}

const amount = (key: string, label: string) => ({
  key, label: label + ' (MXN)', type: 'number' as const, format: 'amount' as const, width: 27,
})

export function buildCfdiDashboardXlsx(report: CfdiReport) {
  const period = report.month ? `${months[report.month - 1]} de ${report.year}` : String(report.year)
  const subtitle = [
    report.email, 'Plantel ' + report.plantel, 'Estado: ' + report.status,
    report.search && 'Búsqueda: ' + report.search,
  ].filter(Boolean).join('  ·  ')

  return createXlsxWorkbook([
    {
      name: 'Resumen mensual',
      title: `Mis CFDI · ${period} · Resumen mensual`,
      subtitle,
      columns: [
        { key: 'month', label: 'Mes de emisión', width: 22 },
        { key: 'count', label: 'Generadas', type: 'number', width: 16 },
        amount('total', 'Generado'),
        { key: 'valid', label: 'Vigentes', type: 'number', width: 15 },
        amount('validAmount', 'Vigente'),
        { key: 'pending', label: 'En cancelación', type: 'number', width: 20 },
        amount('pendingAmount', 'En cancelación'),
        { key: 'canceled', label: 'Canceladas', type: 'number', width: 17 },
        amount('canceledAmount', 'Cancelado'),
        { key: 'other', label: 'Otros estados', type: 'number', width: 19 },
        amount('otherAmount', 'Otros estados'),
        { key: 'recipients', label: 'RFC distintos', type: 'number', width: 18 },
      ],
      rows: report.months.map(row => ({ ...row, month: months[row.month - 1] })),
      totalRow: { ...report.totals, month: 'Total del periodo' },
    },
    {
      name: 'Detalle',
      title: `Mis CFDI · ${period} · Detalle de facturas`,
      subtitle,
      columns: [
        { key: 'issuedAt', label: 'Fecha de emisión', type: 'number', format: 'datetime', width: 24 },
        { key: 'folio', label: 'Folio', width: 18 },
        { key: 'statusLabel', label: 'Estado', width: 24 },
        amount('amount', 'Importe'),
        { key: 'matricula', label: 'Matrícula', width: 17 },
        { key: 'rfc', label: 'RFC del receptor', width: 21 },
        { key: 'recipient', label: 'Nombre o razón social', width: 42 },
        { key: 'uuid', label: 'Folio fiscal (UUID)', width: 42 },
        { key: 'series', label: 'Serie', width: 12 },
        { key: 'usage', label: 'Uso de CFDI', width: 22 },
        { key: 'paymentForm', label: 'Forma de pago', width: 30 },
        { key: 'paymentRefs', label: 'Folios de pago', width: 32 },
        { key: 'cycle', label: 'Ciclo escolar', width: 18 },
        { key: 'cancellationLabel', label: 'Cancelación', width: 24 },
        { key: 'syncedAt', label: 'Última sincronización', type: 'number', format: 'datetime', width: 27 },
      ],
      rows: report.rows.map(row => ({ ...row, issuedAt: excelDate(row.issuedAt), syncedAt: excelDate(row.syncedAt) })),
      totalRow: { issuedAt: 'Total generado', amount: report.totals.total },
    },
  ], 'CFDI')
}
