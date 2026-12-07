<template>
  <main class="share-page">
    <section class="share-panel">
      <header><span class="brand">Aurora</span><span v-if="active" class="live"><i></i>Compartiendo pantalla</span></header>
      <h1>{{ active ? 'Pantalla compartida' : 'Compartir pantalla' }}</h1>
      <p>Estación {{ stationId || '—' }}</p>
      <p v-if="!active">Al seleccionar una pantalla, se enviará una captura a superadministración cada cinco segundos y cuando se solicite, mientras esta sesión esté activa. No se comparte audio. Puedes detenerla en cualquier momento.</p>
      <label v-if="!active && !starting && inviteToken">Nombre de la estación (opcional)<input v-model="name" maxlength="80" placeholder="Nombre del equipo" /></label>
      <video v-show="active" ref="preview" autoplay muted playsinline></video>
      <p class="status" role="status" aria-live="polite">{{ status }}</p>
      <button v-if="active || starting" class="stop" @click="stop('Sesión detenida. No se enviarán más capturas.')">Dejar de compartir</button>
      <button v-else class="start" :disabled="!inviteToken" @click="start">Compartir pantalla</button>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

definePageMeta({ layout: false })
useHead({ title: 'Compartir pantalla | Aurora', meta: [{ name: 'referrer', content: 'no-referrer' }] })

const stationId = ref('')
const inviteToken = ref('')
const name = ref('')
const status = ref('Cargando invitación…')
const active = ref(false)
const starting = ref(false)
const preview = ref<HTMLVideoElement | null>(null)
let stream: MediaStream | null = null
let token = ''
let generation = 0
let timer: ReturnType<typeof setTimeout> | undefined
let lastFrame = 0
let ack = 0

function url(action: string, extra: Record<string, string> = {}) {
  return '/api/stations/share?' + new URLSearchParams({ action, id: stationId.value, ...extra })
}
async function send(action: string, credential: string, extra: Record<string, string> = {}, body?: Blob) {
  const headers: Record<string, string> = { Authorization: 'Bearer ' + credential }
  if (body) headers['Content-Type'] = 'image/jpeg'
  const result = await fetch(url(action, extra), { method: 'POST', headers, body, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(5000) })
  if (!result.ok) throw Object.assign(new Error('HTTP ' + result.status), { status: result.status })
  return result.json()
}
function revoke(credential: string) {
  if (!credential) return
  void fetch(url('stop'), { method: 'POST', headers: { Authorization: 'Bearer ' + credential }, credentials: 'omit', cache: 'no-store', keepalive: true }).catch(() => {})
}
function stop(reason = 'Sesión detenida.') {
  generation++
  clearTimeout(timer)
  const oldToken = token
  token = ''
  active.value = false
  starting.value = false
  stream?.getTracks().forEach(track => track.stop())
  stream = null
  if (preview.value) preview.value.srcObject = null
  status.value = reason
  revoke(oldToken)
}
async function frame() {
  const video = preview.value
  if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return null
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 1600 / video.videoWidth, 900 / video.videoHeight)
  canvas.width = Math.max(1, Math.floor(video.videoWidth * scale))
  canvas.height = Math.max(1, Math.floor(video.videoHeight * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo preparar la captura.')
  context.drawImage(video, 0, 0, canvas.width, canvas.height)
  for (const quality of [0.72, 0.5, 0.3]) {
    const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', quality))
    if (blob && blob.size <= 1024 * 1024) return blob
  }
  throw new Error('La imagen excede el límite.')
}
async function tick(epoch: number) {
  if (epoch !== generation || !active.value || !token) return
  const track = stream?.getVideoTracks()[0]
  if (!track || track.readyState !== 'live') { stop('La pantalla dejó de compartirse.'); return }
  try {
    const requested = Number((await send('poll', token)).requested)
    if (epoch !== generation) return
    if (Date.now() - lastFrame >= 5000 || (requested > ack && Date.now() - lastFrame >= 1200)) {
      const blob = await frame()
      if (epoch !== generation) return
      if (blob) {
        await send('frame', token, { ack: String(requested) }, blob)
        if (epoch !== generation) return
        lastFrame = Date.now()
        ack = requested
        status.value = 'Última captura: ' + new Date(lastFrame).toLocaleTimeString('es-MX')
      }
    }
  } catch (error: any) {
    if (epoch !== generation) return
    if ([401, 403, 404].includes(error?.status)) { stop('La sesión terminó. Solicita un nuevo enlace.'); return }
    status.value = 'Sin conexión. Reintentando…'
  }
  if (epoch === generation) timer = setTimeout(() => void tick(epoch), 1000)
}
async function start() {
  if (!inviteToken.value || starting.value || active.value) return
  if (!navigator.mediaDevices?.getDisplayMedia) { status.value = 'Abre este enlace en Chrome o Edge actualizado, mediante HTTPS.'; return }
  const epoch = ++generation
  starting.value = true
  status.value = 'Selecciona la pantalla que deseas compartir.'
  try {
    const capture = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 2, max: 5 } }, audio: false })
    if (epoch !== generation) { capture.getTracks().forEach(track => track.stop()); return }
    stream = capture
    const track = capture.getVideoTracks()[0]
    if (!track || track.readyState !== 'live') throw new Error('No se seleccionó una pantalla.')
    track.addEventListener('ended', () => stop('La pantalla dejó de compartirse.'), { once: true })
    track.addEventListener('mute', () => stop('La pantalla dejó de estar disponible.'), { once: true })
    const credential = inviteToken.value
    const result = await send('start', credential, { name: name.value })
    if (epoch !== generation) { revoke(result.sessionId); return }
    token = result.sessionId
    inviteToken.value = ''
    if (!preview.value) throw new Error('Vista previa no disponible.')
    preview.value.srcObject = capture
    await preview.value.play()
    if (epoch !== generation) return
    lastFrame = 0
    ack = 0
    active.value = true
    starting.value = false
    status.value = 'Conectando…'
    void tick(epoch)
  } catch (error: any) {
    if (epoch !== generation) return
    if ([401, 403, 404, 409].includes(error?.status)) inviteToken.value = ''
    stop(error?.name === 'NotAllowedError' ? 'No se autorizó compartir la pantalla.' : 'No se pudo iniciar. Reintenta o solicita un nuevo enlace.')
  }
}
const onHide = () => stop()
onMounted(() => {
  const params = new URLSearchParams(window.location.hash.slice(1))
  const id = params.get('id') || ''
  const invitation = params.get('token') || ''
  if (/^\d{6,20}$/.test(id) && /^[a-f0-9-]{36}$/i.test(invitation)) {
    stationId.value = id
    inviteToken.value = invitation
    name.value = (params.get('name') || '').slice(0, 80)
    status.value = 'Lista para iniciar.'
  } else status.value = 'Se requiere un enlace de invitación de superadministración.'
  window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
  window.addEventListener('pagehide', onHide)
})
onBeforeUnmount(() => { window.removeEventListener('pagehide', onHide); stop() })
</script>

<style scoped>
.share-page{min-height:100vh;display:grid;place-items:center;background:#eef4f1;color:#20302c;padding:20px;font-family:Montserrat,sans-serif}.share-panel{width:min(100%,680px);background:white;padding:clamp(22px,4vw,40px);border:1px solid #dce6e0;border-radius:20px;display:grid;gap:14px}.share-panel header{display:flex;align-items:center;justify-content:space-between;gap:8px}.brand{font-family:Fredoka,Montserrat,sans-serif;font-weight:600;font-size:24px;color:#276b58}.live{font-size:12px;color:#276b58;display:flex;align-items:center;gap:7px}.live i{width:9px;height:9px;border-radius:50%;background:#2a8c62}.share-panel h1{font-family:Fredoka,Montserrat,sans-serif;font-size:30px;margin:0}.share-panel p{font-size:14px;line-height:1.6;margin:0;color:#53665d}.share-panel label{display:grid;gap:7px;font-size:12px;font-weight:700}.share-panel input{border:1px solid #c9d8d0;border-radius:9px;padding:11px;font:inherit}.share-panel video{width:100%;max-height:50vh;object-fit:contain;background:#15221d;border-radius:10px}.share-panel .status{font-size:12px;min-height:20px}.start,.stop{border:0;border-radius:10px;color:white;font:700 14px Montserrat,sans-serif;padding:14px;cursor:pointer}.start{background:#226a54}.stop{background:#a42c38}.start:disabled{opacity:.45;cursor:default}
</style>
