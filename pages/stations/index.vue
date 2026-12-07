<template>
  <main class="station-page">
    <header class="station-bar">
      <div>
        <NuxtLink to="/dashboard" class="back">← Aurora</NuxtLink>
        <h1>Estaciones <span>{{ onlineCount }} / {{ rows.length }}</span></h1>
        <p>Capturas en vivo · Solo sesiones autorizadas</p>
      </div>
      <div class="actions">
        <button class="secondary" @click="refresh" :disabled="loading">Actualizar vista</button>
        <button class="primary" @click="requestCapture()" :disabled="!onlineCount || busy">Capturar todas</button>
      </div>
    </header>
    <p v-if="message" class="notice" role="status">{{ message }}</p>
    <p v-if="unavailable" class="notice" role="alert">No se pudo conectar. Reintentando…</p>
    <section class="station-grid" aria-label="Estaciones">
      <article v-for="station in rows" :key="station.id" class="station-card">
        <header>
          <div class="identity">
            <strong>{{ station.name }}</strong>
            <small v-if="station.name !== station.id">{{ station.id }}</small>
          </div>
          <span class="state" :class="{ live: station.online }"><i></i>{{ station.online ? 'En vivo' : 'Sin conexión' }}</span>
        </header>
        <button v-if="hasImage(station)" class="preview" @click="enlarge(station.id)" :aria-label="'Ampliar ' + station.name">
          <img :src="imageUrl(station)" :alt="'Pantalla de ' + station.name" @error="markFailed(station)" />
        </button>
        <div v-else class="preview empty">{{ station.online ? 'Esperando captura…' : 'Sin sesión activa' }}</div>
        <footer>
          <small>{{ station.capturedAt ? formatTime(station.capturedAt) : '—' }}</small>
          <button v-if="station.online" class="secondary small" :disabled="busy || station.pending" @click="requestCapture(station.id)">{{ station.pending ? 'Solicitada…' : 'Capturar' }}</button>
          <button v-else class="secondary small" :disabled="busy" @click="invite(station.id)">Generar enlace</button>
        </footer>
        <div v-if="invitations[station.id] && !station.online" class="invitation">
          <a :href="invitations[station.id].url" target="_blank" rel="noopener noreferrer">Abrir sesión de pantalla</a>
          <button type="button" class="secondary small" @click="downloadInvitation(station.id)">Descargar invitación</button>
          <small>Un uso · 10 min</small>
        </div>
      </article>
    </section>
    <dialog ref="dialog" class="station-dialog" @close="selectedId = null" @click.self="closeImage">
      <div v-if="selected" class="dialog-inner">
        <header><strong>{{ selected.name }}</strong><button class="secondary" @click="closeImage" autofocus>Cerrar</button></header>
        <img v-if="hasImage(selected)" :src="imageUrl(selected)" :alt="'Pantalla de ' + selected.name" @error="markFailed(selected)" />
        <p v-else>Sin captura disponible.</p>
      </div>
    </dialog>
  </main>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'

definePageMeta({ layout: false })
useHead({ title: 'Estaciones | Aurora', meta: [{ name: 'referrer', content: 'no-referrer' }] })

type Station = { id: string; name: string; online: boolean; capturedAt: number | null; version: number; pending: boolean }
const rows = ref<Station[]>([])
const loading = ref(false)
const unavailable = ref(false)
const busy = ref(false)
const message = ref('')
const selectedId = ref<string | null>(null)
const selected = computed(() => rows.value.find(row => row.id === selectedId.value))
const onlineCount = computed(() => rows.value.filter(row => row.online).length)
const failed = ref<Record<string, number>>({})
const invitations = ref<Record<string, { url: string; expiresAt: number }>>({})
const dialog = ref<HTMLDialogElement | null>(null)
let timer: ReturnType<typeof setInterval> | undefined
let disposed = false

const formatTime = (value: number) => new Date(value).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const imageUrl = (row: Station) => '/api/stations/image?' + new URLSearchParams({ id: row.id, v: String(row.version) })
const hasImage = (row: Station) => row.online && !!row.version && failed.value[row.id] !== row.version
const markFailed = (row: Station) => { failed.value[row.id] = row.version }
function closeImage() { dialog.value?.close(); selectedId.value = null }
function enlarge(id: string) { selectedId.value = id; dialog.value?.showModal() }
watch(selected, row => { if (!row?.online) closeImage() })

async function refresh() {
  if (loading.value || disposed) return
  loading.value = true
  try {
    const response = await fetch('/api/stations', { credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) })
    if (!response.ok) throw new Error(String(response.status))
    const data = await response.json()
    if (disposed) return
    rows.value = data.stations
    unavailable.value = false
    for (const [id, invitation] of Object.entries(invitations.value)) {
      if (invitation.expiresAt <= Date.now() || rows.value.some(row => row.id === id && row.online)) delete invitations.value[id]
    }
  } catch {
    rows.value = []
    unavailable.value = true
    closeImage()
  } finally { loading.value = false }
}
async function control(action: string, id?: string) {
  const query = new URLSearchParams({ action })
  if (id) query.set('id', id)
  const response = await fetch('/api/stations/control?' + query, { method: 'POST', credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}
async function requestCapture(id?: string) {
  if (busy.value) return
  busy.value = true
  try {
    const result = await control('capture', id)
    message.value = result.requested ? 'Captura solicitada: ' + result.requested : 'No hay sesiones activas.'
    await refresh()
  } catch { message.value = 'No se pudo solicitar la captura. Intenta nuevamente.' }
  finally { busy.value = false }
}
async function invite(id: string) {
  if (busy.value) return
  busy.value = true
  try {
    const result = await control('invite', id)
    const hash = new URLSearchParams({ id, token: result.token })
    invitations.value[id] = { url: location.origin + '/stations/share#' + hash, expiresAt: result.expiresAt }
    message.value = 'Abre el enlace en la estación correspondiente.'
  } catch { message.value = 'No se pudo generar el enlace. Intenta nuevamente.' }
  finally { busy.value = false }
}
function downloadInvitation(id: string) {
  const invitation = invitations.value[id]
  if (!invitation || invitation.expiresAt <= Date.now()) return
  const url = URL.createObjectURL(new Blob([JSON.stringify(invitation)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'aurora-station-' + id + '.json'
  try {
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
onMounted(() => { void refresh(); timer = setInterval(refresh, 3000) })
onBeforeUnmount(() => { disposed = true; clearInterval(timer); closeImage() })
</script>

<style scoped>
.station-page{min-height:100vh;background:#f5f7f7;color:#20302c;padding:clamp(14px,2.2vw,32px);font-family:Montserrat,sans-serif}
.station-bar{position:sticky;top:0;z-index:2;background:#f5f7f7;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:12px 0 20px;flex-wrap:wrap}
.back{color:#276b58;font-size:12px;font-weight:700}.station-bar h1{font-family:Fredoka,Montserrat,sans-serif;font-size:32px;line-height:1.1;margin:8px 0 4px}.station-bar h1 span{font-family:Montserrat,sans-serif;font-size:14px;color:#437462;font-weight:600;vertical-align:middle}.station-bar p{font-size:12px;color:#64736e;margin:0}.actions{display:flex;gap:8px;flex-wrap:wrap}
.primary,.secondary{font-family:inherit;font-weight:700;font-size:13px;border-radius:9px;padding:10px 14px;cursor:pointer}.primary{background:#226a54;color:white;border:1px solid #226a54}.secondary{background:white;color:#285c4b;border:1px solid #d8e3df}.primary:disabled,.secondary:disabled{opacity:.55;cursor:default}.small{font-size:11px;padding:6px 10px}.notice{font-size:12px;color:#48675d;padding:8px 0;margin:0}
.station-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,260px),1fr));gap:14px}.station-card{background:white;border:1px solid #dce4e0;border-radius:14px;overflow:hidden;min-width:0}.station-card header,.station-card footer{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:10px 12px}.identity{display:grid;min-width:0;gap:2px}.identity strong{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.station-card small{font-size:11px;color:#64736e}.state{font-size:10px;color:#64736e;white-space:nowrap;display:flex;gap:5px;align-items:center}.state i{width:7px;height:7px;background:#a7b3af;border-radius:50%}.state.live{color:#277052}.state.live i{background:#2a8c62}.preview{width:100%;aspect-ratio:16/9;background:#14201d;display:grid;place-items:center;overflow:hidden;border:none;padding:0}.preview img{width:100%;height:100%;object-fit:contain}.preview:not(.empty){cursor:zoom-in}.empty{background:#edf1ef;font-size:12px;color:#63756e}.invitation{padding:9px 12px;border-top:1px solid #dce4e0;display:flex;gap:8px;flex-wrap:wrap;align-items:center}.invitation a{font-size:11px;color:#276b58;text-decoration:underline}
.station-dialog{border:0;border-radius:14px;padding:0;background:#192520;color:white;width:min(96vw,1600px);max-width:96vw;max-height:96vh;margin:auto}.station-dialog::backdrop{background:#0b1511dc}.dialog-inner header{padding:12px 16px;display:flex;align-items:center;justify-content:space-between}.dialog-inner img{display:block;width:100%;height:auto;max-height:85vh;object-fit:contain}.dialog-inner p{padding:20px}
</style>
