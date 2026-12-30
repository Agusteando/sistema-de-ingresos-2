<script setup lang="ts">
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, CircleAlert, CircleCheck,
  FileSpreadsheet, Files, RefreshCw, Search, Users, Wallet, X } from 'lucide-vue-next'
import { buildCfdiReport, cfdiStates, cfdiYear, type CfdiFilters, type CfdiSnapshot } from '~/shared/utils/cfdiDashboard'
import { paymentFormOptions, useOptionsData } from '~/utils/invoiceLegacy'

const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto',
  'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']
const year = ref(cfdiYear())
const years = Array.from({ length: year.value - 2010 }, (_, i) => year.value - i)
const globalScope = useCookie('auth_active_plantel').value === 'GLOBAL'
const filters = reactive<CfdiFilters>({ month: 0, status: '', search: '' })
const filtered = computed(() => Boolean(filters.month || filters.status || filters.search.trim()))
const period = computed(() => filters.month ? months[filters.month - 1] + ' ' + year.value : 'Todo ' + year.value)
const snapshot = shallowRef<CfdiSnapshot>()
const loading = ref(!globalScope)
const exporting = ref(false)
const loadError = ref('')
const exportError = ref('')
const chartMetric = ref<'count' | 'total'>('count')
const hovered = ref(0)
const page = ref(1)
const pageSize = 12
const ledger = ref<HTMLElement>()
const currency = new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' })
const compact = new Intl.NumberFormat('es-MX', { notation: 'compact', maximumFractionDigits: 0 })
const money = (value: number) => currency.format(value)
const number = (value: number) => value.toLocaleString('es-MX')
const short = (value: number) => value < 1000 ? number(Math.round(value)) : compact.format(value).replace(/\s/g, '')
const date = (value: string) => value
  ? value.slice(8, 10) + ' ' + months[Number(value.slice(5, 7)) - 1].slice(0, 3).toLowerCase() + ' ' + value.slice(0, 4)
  : 'Sin fecha'
const payment = (value: string) => paymentFormOptions.find(item => item.value === value)?.label || value || '—'
const usage = (value: string) => useOptionsData.find(item => item.code === value)?.description || ''

// Month and status act as independent facets. Keep the alternatives visible
// while the figures, invoice list and export reflect all active filters.
const report = computed(() => snapshot.value && buildCfdiReport(snapshot.value, filters))
const annual = computed(() => !filters.month ? report.value : snapshot.value &&
  buildCfdiReport(snapshot.value, { ...filters, month: 0 }))
const distribution = computed(() => !filters.status ? report.value : snapshot.value &&
  buildCfdiReport(snapshot.value, { ...filters, status: '' }))
const states = computed(() => {
  const t = distribution.value?.totals
  if (!t) return []
  return (Object.keys(cfdiStates) as (keyof typeof cfdiStates)[])
    .filter(key => key !== 'other' || t.other || filters.status === key)
    .map(key => ({ key, name: cfdiStates[key], count: t[key], amount: t[`${key}Amount` as const] }))
})
const peak = computed(() => Math.max(1, ...(annual.value?.months.map(item => item[chartMetric.value]) || [])))
const selectedMonth = computed(() => annual.value?.months[(hovered.value || filters.month) - 1])
const pageCount = computed(() => Math.ceil((report.value?.rows.length || 0) / pageSize))
const pageRows = computed(() => report.value?.rows.slice((page.value - 1) * pageSize, page.value * pageSize))
const reset = () => Object.assign(filters, { month: 0, status: '', search: '' })
const changePage = (step: number) => {
  page.value += step
  ledger.value?.scrollIntoView({ block: 'start' })
}
watch(filters, () => { page.value = 1 })

let controller: AbortController | undefined
function reference(error: any) {
  const requestId = error?.response?.headers?.get('x-aurora-request-id') || error?.data?.data?.requestId
  return requestId ? ' Referencia ' + requestId : ''
}

async function refresh() {
  if (globalScope) return
  controller?.abort()
  controller = new AbortController()
  const { signal } = controller
  loading.value = true
  snapshot.value = undefined
  page.value = 1
  loadError.value = exportError.value = ''
  try {
    const data = await $fetch<CfdiSnapshot>('/api/invoices/mine', {
      method: 'POST', body: { year: year.value }, retry: 0, signal,
    })
    if (!signal.aborted) snapshot.value = data
  } catch (error) {
    if (!signal.aborted) loadError.value = 'No se pudo consultar tu facturación.' + reference(error)
  } finally {
    if (!signal.aborted) loading.value = false
  }
}
onMounted(refresh)
onBeforeUnmount(() => controller?.abort())

async function download() {
  const data = snapshot.value
  if (!data || exporting.value) return
  const { signal } = controller!
  exporting.value = true
  exportError.value = ''
  const month = filters.month ? '-' + String(filters.month).padStart(2, '0') : ''
  try {
    const file = await $fetch<Blob>('/api/invoices/mine', {
      method: 'POST', body: { year: data.year, version: data.version, export: true, ...filters },
      responseType: 'blob', retry: 0, signal,
    })
    if (signal.aborted) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = `Mis-CFDI-${data.plantel}-${data.year}${month}.xlsx`
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  } catch (error: any) {
    if (!signal.aborted) exportError.value = error?.response?.status === 409
      ? 'Cambió la información. Actualiza el panel antes de exportar.'
      : 'No se pudo descargar el reporte.' + reference(error)
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div class="cfdi-page">
    <p v-if="globalScope" class="feedback">Selecciona un plantel para ver tus CFDI.</p>
    <div v-else class="workspace">
      <div class="toolbar">
        <div class="identity">
          <strong>Facturación personal</strong>
          <span v-if="snapshot">{{ snapshot.email }} · {{ snapshot.plantel }}</span>
        </div>
        <div class="controls">
          <label class="year"><CalendarDays :size="16" />
            <select v-model="year" aria-label="Año de emisión" @change="refresh">
              <option v-for="y in years" :key="y" :value="y">{{ y }}</option>
            </select>
          </label>
          <select v-model="filters.month" aria-label="Mes de emisión">
            <option :value="0">Todo el año</option>
            <option v-for="(name, i) in months" :key="name" :value="i + 1">{{ name }}</option>
          </select>
          <button class="refresh" aria-label="Actualizar" title="Actualizar datos de Aurora" :disabled="loading" @click="refresh">
            <RefreshCw :size="17" :class="{ 'animate-spin': loading }" />
          </button>
          <button class="btn btn-primary export" :disabled="!report?.totals.count || exporting" @click="download">
            <FileSpreadsheet :size="17" />{{ exporting ? 'Preparando…' : 'Exportar Excel' }}
          </button>
        </div>
      </div>

      <div v-if="loadError || exportError" class="feedback" role="alert">
        <CircleAlert :size="19" /> <span>{{ loadError || exportError }}</span>
        <button @click="refresh">{{ loadError ? 'Reintentar' : 'Actualizar datos' }}</button>
      </div>
      <div v-if="loading" class="feedback" role="status">Consultando tus CFDI de {{ year }}…</div>
      <template v-else-if="report && annual && distribution">
        <div class="filterbar">
          <label class="search">
            <Search :size="16" />
            <input v-model="filters.search" maxlength="100" type="search" aria-label="Buscar facturas"
              title="Folio, UUID, RFC, receptor, matrícula o referencia de pago"
              placeholder="Folio, RFC, UUID o matrícula" />
          </label>
          <button v-if="filters.status" class="active-filter" @click="filters.status = ''">
            {{ cfdiStates[filters.status] }} <X :size="14" />
          </button>
          <button v-if="filtered" class="reset" @click="reset">Limpiar filtros</button>
          <span class="scope">{{ period }} · MXN</span>
        </div>

        <section class="kpis" :aria-label="'Resumen de ' + period" aria-live="polite">
          <article><Files :size="18" /><span>CFDI generados</span><strong>{{ number(report.totals.count) }}</strong></article>
          <article><Wallet :size="18" /><span>Importe generado</span><strong>{{ money(report.totals.total) }}</strong></article>
          <article class="valid"><CircleCheck :size="18" /><span>Importe vigente</span><strong>{{ money(report.totals.validAmount) }}</strong></article>
          <article><Users :size="18" /><span>RFC distintos</span><strong>{{ number(report.totals.recipients) }}</strong></article>
        </section>

        <div class="analysis-grid">
          <section class="panel trend">
            <div class="panel-head">
              <h2>Emisión mensual · {{ year }}</h2>
              <div class="toggle" role="group" aria-label="Mostrar en la gráfica">
                <button :aria-pressed="chartMetric === 'count'" @click="chartMetric = 'count'">CFDI</button>
                <button :aria-pressed="chartMetric === 'total'" @click="chartMetric = 'total'">Importe</button>
              </div>
            </div>
            <div class="bars" :class="{ amounts: chartMetric === 'total' }" @mouseleave="hovered = 0">
              <button v-for="item in annual.months" :key="item.month" :data-month="item.month"
                class="month-bar" :aria-pressed="filters.month === item.month"
                :aria-label="`${months[item.month - 1]}, ${item.count} CFDI, ${money(item.total)}`"
                @click="filters.month = filters.month === item.month ? 0 : item.month"
                @mouseenter="hovered = item.month" @focus="hovered = item.month" @blur="hovered = 0">
                <span class="bar-track">
                  <span class="bar" :style="{ '--size': (100 * item[chartMetric] / peak) + '%' }">
                    <b>{{ short(item[chartMetric]) }}</b>
                  </span>
                </span>
                <span>{{ months[item.month - 1].slice(0, 3) }}</span>
                <b v-if="chartMetric === 'total'" class="mobile-amount">{{ money(item.total) }}</b>
              </button>
            </div>
            <p class="chart-caption">
              <template v-if="selectedMonth">
                {{ months[selectedMonth.month - 1] }} · {{ number(selectedMonth.count) }} CFDI · {{ money(selectedMonth.total) }}
              </template>
              <template v-else>Selecciona un mes para ver sus facturas.</template>
            </p>
          </section>
          <section class="panel breakdown">
            <div class="panel-head">
              <h2>Estado de los CFDI</h2>
              <button v-if="filters.status" class="reset" @click="filters.status = ''">Ver todos</button>
            </div>
            <div class="stack" aria-hidden="true">
              <span v-for="state in states" :key="state.key" :data-status="state.key"
                :style="{ flexGrow: state.count }" />
            </div>
            <button v-for="state in states" :key="state.key" :data-status="state.key" class="state-row"
              :aria-pressed="filters.status === state.key"
              @click="filters.status = filters.status === state.key ? '' : state.key">
              <span>{{ state.name }}</span><b>{{ number(state.count) }}</b>
              <strong>{{ money(state.amount) }}</strong>
            </button>
          </section>
        </div>

        <section ref="ledger" class="panel ledger">
          <div class="panel-head">
            <h2>Facturas <span>{{ number(report.totals.count) }}</span></h2>
            <span>{{ period }}{{ filters.status ? ' · ' + report.status : '' }}</span>
          </div>
          <div v-if="!report.rows.length" class="empty">
            <Files :size="24" />
            <strong>{{ filtered ? 'Sin coincidencias para estos filtros.' : 'No hay CFDI registrados a tu nombre en este año.' }}</strong>
            <button v-if="filtered" class="reset" @click="reset">Limpiar filtros</button>
          </div>
          <template v-else>
            <div class="columns headings" aria-hidden="true">
              <span>Folio</span><span>Emisión</span><span>Receptor</span><span>Estado</span><span>Importe</span>
            </div>
            <details v-for="(row, i) in pageRows" :key="[page, i, row.uuid, row.folio, row.issuedAt].join('-')" class="invoice">
              <summary class="columns">
                <strong class="folio">{{ row.folio || 'Sin folio' }}</strong>
                <span class="date">{{ date(row.issuedAt) }}</span>
                <span class="recipient"><b>{{ row.recipient || 'Sin nombre' }}</b><small>{{ row.rfc || 'Sin RFC' }}</small></span>
                <span class="badge-status" :data-status="row.status">{{ row.statusLabel }}</span>
                <strong class="amount">{{ money(row.amount) }}</strong>
                <ChevronDown :size="16" />
              </summary>
              <dl>
                <div class="wide"><dt>Folio fiscal (UUID)</dt><dd>{{ row.uuid || 'Sin registrar' }}</dd></div>
                <div><dt>Matrícula</dt><dd>{{ row.matricula || '—' }}</dd></div>
                <div><dt>Cancelación</dt><dd>{{ row.cancellationLabel }}</dd></div>
                <div class="wide"><dt>Uso de CFDI</dt><dd>{{ row.usage || '—' }} {{ usage(row.usage) }}</dd></div>
                <div><dt>Forma de pago</dt><dd>{{ payment(row.paymentForm) }}</dd></div>
                <div><dt>Folios de pago</dt><dd>{{ row.paymentRefs || '—' }}</dd></div>
                <div><dt>Emitida</dt><dd>{{ date(row.issuedAt) }} · {{ row.issuedAt.slice(11) }}</dd></div>
                <div><dt>Última sincronización</dt><dd>{{ date(row.syncedAt) }} {{ row.syncedAt.slice(11) }}</dd></div>
                <div><dt>Serie</dt><dd>{{ row.series || '—' }}</dd></div>
                <div><dt>Ciclo escolar</dt><dd>{{ row.cycle || '—' }}</dd></div>
              </dl>
            </details>
          </template>
          <nav v-if="pageCount > 1" class="pagination" aria-label="Páginas de facturas">
            <button aria-label="Página anterior" :disabled="page === 1" @click="changePage(-1)"><ChevronLeft :size="17" /></button>
            {{ page }} de {{ pageCount }}
            <button aria-label="Página siguiente" :disabled="page === pageCount" @click="changePage(1)"><ChevronRight :size="17" /></button>
          </nav>
        </section>
        <p class="note">Solo se incluyen CFDI registrados en Aurora con tu cuenta y plantel. Los estados reflejan la última sincronización.
          El importe vigente excluye las cancelaciones pendientes. Excel incluye todas las páginas filtradas.</p>
      </template>
    </div>
  </div>
</template>

<style scoped src="~/assets/css/pages/mis-cfdi.css"></style>
