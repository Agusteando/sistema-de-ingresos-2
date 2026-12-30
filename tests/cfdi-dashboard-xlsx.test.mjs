import assert from 'node:assert/strict'
import test from 'node:test'
import { createJiti } from 'jiti'
import { buildCfdiReport, cfdiInvoice } from '../shared/utils/cfdiDashboard.ts'
import { createXlsxWorkbook } from '../server/utils/xlsx.ts'

const { buildCfdiDashboardXlsx } = await createJiti(import.meta.url).import('../server/utils/cfdi-dashboard-xlsx.ts')

// Aurora's writer uses stored (uncompressed) ZIP entries. Read the actual OOXML
// so that styles, cell types and filters are verified along with the values.
function xmlParts(buffer) {
  const parts = {}
  for (let i = 0; buffer.readUInt32LE(i) === 0x04034b50;) {
    assert.equal(buffer.readUInt16LE(i + 8), 0)
    const size = buffer.readUInt32LE(i + 18)
    const nameEnd = i + 30 + buffer.readUInt16LE(i + 26)
    const start = nameEnd + buffer.readUInt16LE(i + 28)
    parts[buffer.toString('utf8', i + 30, nameEnd)] = buffer.toString('utf8', start, start + size)
    i = start + size
  }
  return parts
}

test('Control Escolar keeps its original metadata and integer and text styles by default', () => {
  const parts = xmlParts(createXlsxWorkbook([{
    name: 'Resumen', title: 'Inscripción',
    columns: [{ key: 'grado', label: 'Grado' }, { key: 'total', label: 'Total', type: 'number' }],
    rows: [{ grado: 'Primero', total: 4 }], totalRow: { grado: 'Total', total: 4 },
  }]))
  assert.match(parts['docProps/core.xml'], /Reporte institucional de Control Escolar/)
  assert.match(parts['docProps/app.xml'], /Aurora · Control Escolar/)
  assert.match(parts['xl/styles.xml'], /<cellXfs count="11">/)
  const sheet = parts['xl/worksheets/sheet1.xml']
  assert.match(sheet, /IECS-IEDIS · Control Escolar/)
  assert.match(sheet, /<c r="A5" s="4" t="inlineStr"><is><t>Primero<\/t>/)
  assert.match(sheet, /<c r="B5" s="6"><v>4<\/v>/)
  assert.match(sheet, /<c r="B6" s="10"><v>4<\/v>/)
})

const invoice = {
  issuedAt: '2026-03-01 00:00:00', syncedAt: '2026-03-01 12:00:00', folio: '000013',
  uuid: '00000000-0000-0000-0000-000000000013', matricula: '00009', rfc: 'XAXX010101000',
  recipient: '=2+3 A&B <Socios>', usoCfdi: 'D10', paymentForm: '03', paymentRefs: '0042, 0043',
  status: 'valid', series: 'PM', cycle: '2026', amount: 100.01,
}
const data = {
  email: 'test@example.org', plantel: 'PM', year: 2026,
  rows: [invoice, { ...invoice, folio: '000014', uuid: '', syncedAt: '', amount: 3.05,
    status: 'canceled', cancellation: 'accepted' }, { ...invoice, recipient: 'DO_NOT_EXPORT' }].map(cfdiInvoice),
}

test('personal CFDI workbook keeps filters, exact totals, typed local dates and inert receiver text', () => {
  const report = buildCfdiReport(data, { month: 3, status: '', search: 'A&B' })
  const parts = xmlParts(buildCfdiDashboardXlsx(report))
  const workbook = parts['xl/workbook.xml']
  assert.match(workbook, /sheet name="Resumen mensual"/)
  assert.match(workbook, /sheet name="Detalle"/)
  assert.doesNotMatch(Object.values(parts).join(''), /Control Escolar|DO_NOT_EXPORT|<f[ >]/)
  const summary = parts['xl/worksheets/sheet1.xml']
  const detail = parts['xl/worksheets/sheet2.xml']
  for (const sheet of [summary, detail]) {
    for (const value of ['test@example.org', 'PM', '2026', 'Todos', 'A&amp;B']) assert.ok(sheet.includes(value))
    assert.match(sheet, /ySplit="4"[^>]*state="frozen"/)
  }
  assert.match(summary, /<autoFilter ref="A4:L5"/)
  assert.match(summary, /<c r="B6" s="10"><v>2<\/v>/)
  assert.match(summary, /<c r="C6" s="13"><v>103.06<\/v>/)
  assert.match(summary, /<c r="E6" s="13"><v>100.01<\/v>/)
  assert.match(summary, /<c r="L6" s="10"><v>1<\/v>/)
  assert.match(detail, /<autoFilter ref="A4:O6"/)
  assert.match(detail, /<c r="A5" s="14"><v>46082<\/v>/)
  assert.match(detail, /<c r="O5" s="14"><v>46082.5<\/v>/)
  assert.match(detail, /<c r="O6" s="15"\/>/)
  assert.match(detail, /t="inlineStr"><is><t>000013<\/t>/)
  assert.match(detail, /t="inlineStr"><is><t>=2\+3 A&amp;B &lt;Socios&gt;<\/t>/)
  assert.match(detail, /<c r="D6" s="12"><v>3.05<\/v>/)
  assert.match(detail, /<c r="D7" s="13"><v>103.06<\/v>/)
  assert.match(parts['xl/styles.xml'], /formatCode="dd\/mm\/yyyy hh:mm:ss"/)
})

test('annual export preserves all 12 monthly buckets and can represent zero activity', () => {
  const report = buildCfdiReport(data, { month: 0, status: 'pending', search: '' })
  const parts = xmlParts(buildCfdiDashboardXlsx(report))
  const summary = parts['xl/worksheets/sheet1.xml']
  assert.match(summary, /Enero/)
  assert.match(summary, /Diciembre/)
  assert.match(summary, /<autoFilter ref="A4:L16"/)
  assert.match(summary, /<c r="C17" s="13"><v>0<\/v>/)
  assert.match(parts['xl/worksheets/sheet2.xml'], /<autoFilter ref="A4:O4"/)
})
