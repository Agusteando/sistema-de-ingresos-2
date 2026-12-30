<template>
  <div class="income-shell font-sans" :class="{ 'sidebar-collapsed': sidebarCollapsed, 'is-impersonating': isImpersonating }">
    <div v-if="isImpersonating" class="impersonation-banner" role="status">
      <span class="impersonation-banner-icon"><LucideEye :size="18" /></span>
      <div class="impersonation-banner-copy">
        <strong>Vista como {{ adminName }}</strong>
        <small>Estás usando exactamente sus roles y planteles.</small>
      </div>
      <button type="button" :disabled="stoppingImpersonation" @click="stopImpersonation">
        <LucideRefreshCw v-if="stoppingImpersonation" :size="15" class="animate-spin" />
        <LucideUndo2 v-else :size="15" />
        Volver a {{ impersonatorName }}
      </button>
    </div>
    <aside class="income-sidebar" :style="sidebarRootStyle">
      <button type="button" class="sidebar-collapse-button" :aria-label="sidebarCollapsed ? 'Expandir menú' : 'Contraer menú'" @click="toggleSidebar">
        <component :is="sidebarCollapsed ? LucidePanelLeftOpen : LucidePanelLeftClose" :size="18" />
      </button>
      <div class="sidebar-scale-shell">
        <div class="sidebar-design-canvas" :style="sidebarDesignCanvasStyle">
      <div class="sidebar-sheen"></div>
      <div class="sidebar-rings sidebar-rings-top"></div>
      <div class="sidebar-rings sidebar-rings-mid"></div>
      <div class="sidebar-rings sidebar-rings-low"></div>
      <div class="sidebar-arc"></div>
      <div class="sidebar-leaves">
        <i></i>
        <span></span>
        <span></span>
        <span></span>
        <span></span>
      </div>

      <NuxtLink to="/" class="sidebar-brand sidebar-brand-link" title="Inicio" aria-label="Inicio">
        <img
          src="/brand/institutional-emblem.webp"
          alt="IECS IEDIS"
          class="sidebar-logo"
        />
        <img
          src="/brand/aurora-logo-institutional.svg"
          alt="Aurora"
          class="sidebar-system-logo"
        />
      </NuxtLink>

      <nav class="sidebar-nav">
        <NuxtLink v-if="showFinancialNav" to="/" class="nav-item group" title="Alumnos" aria-label="Alumnos">
          <LucideUsers :size="22" stroke-width="2.2" /> <span class="nav-label">Alumnos</span>
        </NuxtLink>
        <NuxtLink v-if="isSuperAdmin" to="/dashboard" class="nav-item group" title="Dashboard" aria-label="Dashboard">
          <LucideZap :size="22" stroke-width="2" /> <span class="nav-label">Dashboard</span>
        </NuxtLink>
        <NuxtLink v-if="showFinancialNav" to="/deudores" class="nav-item group" title="Deudores" aria-label="Deudores">
          <LucideAlertTriangle :size="22" stroke-width="2" /> <span class="nav-label">Deudores</span>
        </NuxtLink>
        <NuxtLink v-if="showFinancialNav" to="/reportes" class="nav-item group" title="Reportes" aria-label="Reportes">
          <LucidePieChart :size="22" stroke-width="2" /> <span class="nav-label">Reportes</span>
        </NuxtLink>
        <NuxtLink v-if="showTalleresReportNav" to="/reporte-talleres" class="nav-item group" title="Reporte Talleres" aria-label="Reporte Talleres">
          <LucideClipboardList :size="22" stroke-width="2" /> <span class="nav-label">Reporte Talleres</span>
        </NuxtLink>
        <NuxtLink v-if="showFinancialNav" to="/cartas-no-adeudo" class="nav-item group" title="Historial de cartas de no adeudo" aria-label="Historial de cartas de no adeudo">
          <LucideHistory :size="22" stroke-width="2" /> <span class="nav-label">Historial de cartas</span>
        </NuxtLink>
        <NuxtLink v-if="showConceptosNav" to="/conceptos" class="nav-item group" title="Conceptos" aria-label="Conceptos">
          <LucideSettings :size="22" stroke-width="2" /> <span class="nav-label">Conceptos</span>
        </NuxtLink>
        <NuxtLink v-if="showFinancialNav" to="/facturas" class="nav-item group" title="Facturas CFDI" aria-label="Facturas CFDI">
          <LucideFileText :size="22" stroke-width="2" /> <span class="nav-label">Facturas CFDI</span>
        </NuxtLink>
        <NuxtLink v-if="showFinancialNav && activePlantel !== 'GLOBAL'" to="/mis-cfdi" class="nav-item group" title="Mis CFDI" aria-label="Mis CFDI">
          <LucideChartColumn :size="22" stroke-width="2" /> <span class="nav-label">Mis CFDI</span>
        </NuxtLink>
        <a v-if="showFinancialNav" href="http://localhost/Sistema%20de%20ingresos/login.php" class="nav-item group" target="_blank" rel="noopener" title="Sistema de Contingencia" aria-label="Sistema de Contingencia">
          <LucideExternalLink :size="22" stroke-width="2" /> <span class="nav-label">Sistema de Contingencia</span>
        </a>
        <NuxtLink to="/buscador" class="nav-item group" title="Buscador" aria-label="Buscador">
          <LucideSearch :size="22" stroke-width="2" /> <span class="nav-label">Buscador</span>
        </NuxtLink>
        <NuxtLink v-if="showControlEscolarNav" to="/control-escolar" class="nav-item group" title="Control Escolar" aria-label="Control Escolar">
          <LucideSchool :size="22" stroke-width="2" /> <span class="nav-label">Control Escolar</span>
        </NuxtLink>
        <NuxtLink v-if="isSuperAdmin" to="/exportacion-control-escolar" class="nav-item group" title="Exportación institucional" aria-label="Exportación institucional">
          <LucideFileSpreadsheet :size="22" stroke-width="2" /> <span class="nav-label">Exportación institucional</span>
        </NuxtLink>
        <NuxtLink v-if="showControlEscolarNav" to="/avance-control-escolar" class="nav-item group" title="Reporte Control Escolar" aria-label="Reporte Control Escolar">
          <LucideClipboardList :size="22" stroke-width="2" /> <span class="nav-label">Reporte Control Escolar</span>
        </NuxtLink>
        <NuxtLink v-if="showControlEscolarNav" to="/auditoria-control-escolar" class="nav-item group" title="Historial de cambios" aria-label="Historial de cambios">
          <LucideHistory :size="22" stroke-width="2" /> <span class="nav-label">Historial de cambios</span>
        </NuxtLink>
        <NuxtLink to="/usuarios" class="nav-item group" v-if="isSuperAdmin" title="Usuarios" aria-label="Usuarios">
          <LucideShield :size="22" stroke-width="2" /> <span class="nav-label">Usuarios</span>
        </NuxtLink>
        <NuxtLink to="/estado-equipos" class="nav-item group" v-if="isSuperAdmin" title="Estado de equipos" aria-label="Estado de equipos">
          <LucideMonitorCheck :size="22" stroke-width="2" /> <span class="nav-label">Estado de equipos</span>
        </NuxtLink>
        <NuxtLink to="/sql-console" class="nav-item group" v-if="isSuperAdmin" title="SQL Console" aria-label="SQL Console">
          <LucideDatabase :size="22" stroke-width="2" /> <span class="nav-label">SQL Console</span>
        </NuxtLink>
      </nav>

      <div class="sidebar-footer">
        <div ref="plantelSelectRef" class="plantel-block" v-if="route.path !== '/dashboard' && (userPlanteles.length > 1 || isSuperAdmin)">
          <label id="sidebar-plantel-label">Plantel</label>
          <div class="plantel-picker" :class="{ open: plantelMenuOpen }">
            <button
              type="button"
              class="plantel-select plantel-select-button"
              aria-haspopup="listbox"
              :aria-expanded="plantelMenuOpen ? 'true' : 'false'"
              aria-labelledby="sidebar-plantel-label sidebar-plantel-value"
              @click="togglePlantelMenu"
              @keydown.down.prevent="openPlantelMenu"
              @keydown.enter.prevent="togglePlantelMenu"
              @keydown.space.prevent="togglePlantelMenu"
              @keydown.esc.prevent="closePlantelMenu"
            >
              <LucideBuilding2 :size="21" />
              <span class="plantel-current">
                <strong id="sidebar-plantel-value" :title="activePlantelLabel">
                  <span class="plantel-label-full">{{ activePlantelLabel }}</span>
                  <span class="plantel-label-compact">{{ activePlantel === 'GLOBAL' ? 'GLOBAL' : activePlantel }}</span>
                </strong>
                <small v-if="activePlantel !== 'GLOBAL'" :class="`status-${activePlantelStatus.status}`">
                  <span class="plantel-status-dot" aria-hidden="true" />
                  {{ activePlantelStatus.message }}
                </small>
                <small v-else class="status-global">Vista consolidada</small>
              </span>
              <LucideChevronDown :size="16" />
            </button>

            <div
              v-if="plantelMenuOpen"
              class="plantel-options"
              role="listbox"
              aria-labelledby="sidebar-plantel-label"
            >
              <button
                v-if="isSuperAdmin"
                type="button"
                class="plantel-option global"
                :class="{ selected: activePlantel === 'GLOBAL' }"
                role="option"
                :aria-selected="activePlantel === 'GLOBAL' ? 'true' : 'false'"
                @click="selectPlantel('GLOBAL')"
              >
                <span class="plantel-option-main">
                  <span class="plantel-option-code">CONSOLIDADO</span>
                  <span class="plantel-option-message status-global">Vista global de administración</span>
                </span>
              </button>

              <button
                v-for="p in userPlanteles"
                :key="p"
                type="button"
                class="plantel-option"
                :title="`Plantel ${p} · ${getPlantelStatus(p).label}`"
                :class="{
                  selected: p === activePlantel,
                  offline: getPlantelStatus(p).status === 'offline'
                }"
                role="option"
                :aria-selected="p === activePlantel ? 'true' : 'false'"
                @click="selectPlantel(p)"
              >
                <span class="plantel-option-main">
                  <span class="plantel-option-code">PLANTEL {{ p }}</span>
                  <span class="plantel-option-message" :class="`status-${getPlantelStatus(p).status}`">
                    <span class="plantel-status-dot" aria-hidden="true" />
                    {{ getPlantelStatus(p).label }}
                  </span>
                </span>
              </button>
            </div>
          </div>

          <p v-if="activePlantel !== 'GLOBAL' && activePlantelStatus.status === 'offline'" class="plantel-status-note">
            {{ activePlantelStatus.action }}
          </p>
        </div>

        <div
          v-if="systemVersionLabel"
          class="system-version-card"
          :class="{
            'version-level-up': versionUpgradeActive,
            'version-level-up-success': versionUpgradePhase === 'success'
          }"
        >
          <div v-if="versionUpgradeActive" class="version-effect-orb" aria-hidden="true">
            <LucideRefreshCw v-if="versionUpgradePhase === 'syncing'" :size="14" />
            <LucideCheckCircle v-else :size="15" />
          </div>
          <span>Versión</span>
          <strong :class="{ 'version-number-bump': versionUpgradeActive }">
            <template v-if="versionUpgradeActive">
              <em>{{ previousSystemVersionLabel }}</em>
              <i aria-hidden="true">→</i>
              <em class="new-version">{{ systemVersionLabel }}</em>
            </template>
            <template v-else>{{ systemVersionLabel }}</template>
          </strong>
          <small v-if="versionUpgradeActive && versionUpgradeSummary" class="version-update-summary">{{ versionUpgradeSummary }}</small>
          <small v-else-if="systemVersionUpdatedLabel">{{ systemVersionUpdatedLabel }}</small>
        </div>

        <div class="admin-card">
          <div class="admin-profile">
            <div class="admin-avatar">
              <img v-if="adminPhoto" :src="adminPhoto" alt="Perfil" />
              <LucideUser v-else :size="18" />
            </div>
            <div class="admin-meta">
              <span>{{ adminName }}</span>
              <strong>{{ isSuperAdmin ? 'ADMIN' : 'USUARIO' }}</strong>
            </div>
          </div>
          <button @click="logout" title="Cerrar Sesión" class="logout-button">
            <LucideLogOut :size="18" />
          </button>
        </div>

        <StudentsCacheSyncIndicator v-if="showFinancialNav" />
        <ControlEscolarSyncIndicator v-if="showControlEscolarNav" />
      </div>
        </div>
      </div>
    </aside>

    <main class="income-main">
      <ServerConnectivityNotice />
      <header class="app-header" :class="{ 'cfdi-header': route.path === '/mis-cfdi' }">
        <div class="header-title">
          <h1>{{ currentRouteName }}</h1>
          <span
            class="internet-status"
            :class="{ 'is-offline': centralReachable === false, 'is-pending': centralReachable === null }"
            role="img"
            :aria-label="centralReachable === false ? 'Sin conexión al servidor central' : centralReachable === true ? 'Con conexión al servidor central' : 'Verificando conexión al servidor central'"
            :title="centralReachable === false ? 'Sin conexión al servidor central' : centralReachable === true ? 'Con conexión al servidor central' : 'Verificando conexión al servidor central'"
          >
            <LucideWifi :size="16" aria-hidden="true" />
          </span>
        </div>

        <div class="header-actions">
          <div v-if="isControlEscolarPage" class="control-header-tools" aria-label="Acciones de Control Escolar">
            <div
              class="control-topbar-plantel"
              :class="{ empty: !controlTopbarPlantel }"
              :title="controlTopbarPlantel ? `Plantel activo ${controlTopbarPlantel}` : 'Sin plantel activo'"
            >
              <LucideBuilding2 :size="15" />
              <span>{{ controlTopbarPlantel || 'Plantel' }}</span>
            </div>
            <button type="button" class="header-icon-action" :disabled="controlTopbarRefreshDisabled" title="Actualizar Control Escolar" aria-label="Actualizar Control Escolar" @click="emitControlTopbarAction('refresh')">
              <LucideRefreshCw :size="17" :class="{ 'animate-spin': controlTopbarBusy }" />
            </button>
            <button type="button" class="header-icon-action" :disabled="controlTopbarExportDisabled" title="Exportar base de matrícula" aria-label="Exportar base de matrícula" @click="emitControlTopbarAction('export-db')">
              <LucideFileSpreadsheet :size="17" />
            </button>
            <button type="button" class="header-icon-action" :disabled="controlTopbarImportDisabled" title="Importar base de matrícula" aria-label="Importar base de matrícula" @click="emitControlTopbarAction('import-db')">
              <LucideUpload :size="17" :class="{ 'animate-pulse': controlTopbarImporting }" />
            </button>
            <button type="button" class="header-icon-action header-icon-action-subtle" :title="controlTopbarSyncTitle" aria-label="Diagnóstico de sincronización" @click="openControlTopbarDiagnostics">
              <LucideCloud :size="17" />
            </button>
          </div>

          <button
            v-if="showTalleresOverview"
            ref="talleresTopbarButton"
            type="button"
            class="talleres-topbar-action"
            :class="{ 'is-returning': talleresReturnPulse }"
            title="Talleres"
            aria-label="Talleres"
            @pointerenter="prefetchTalleresOverview"
            @focus="prefetchTalleresOverview"
            @pointerdown="prefetchTalleresOverview"
            @click="openTalleresOverview"
          >
            <span class="talleres-topbar-glyph" aria-hidden="true">
              <i></i><i></i><i></i><i></i>
            </span>
          </button>

          <div v-if="showLocalSystemControls" class="aurora-runtime-controls">
            <div class="aurora-runtime-switch" role="group" aria-label="Versión de Aurora">
              <button
                type="button"
                class="aurora-runtime-option"
                :class="{ 'is-active': !localSystemRuntime }"
                :aria-pressed="!localSystemRuntime ? 'true' : 'false'"
                :title="localSystemRuntime ? 'Cambiar a Aurora En la nube' : 'Aurora En la nube activa'"
                @click="selectCloudSystem"
              >
                <LucideCloud :size="16" aria-hidden="true" />
                <span class="aurora-runtime-label aurora-runtime-label-full">Aurora En la nube</span>
                <span class="aurora-runtime-label aurora-runtime-label-compact">Aurora Nube</span>
              </button>

              <button
                v-if="localRuntimeOptionVisible"
                type="button"
                class="aurora-runtime-option"
                :class="{ 'is-active': localSystemRuntime }"
                :aria-pressed="localSystemRuntime ? 'true' : 'false'"
                :title="localSystemRuntime ? 'Aurora Local activa' : `Cambiar a Aurora Local · ${activePlantel}`"
                @click="selectLocalSystem"
              >
                <LucideMonitor :size="16" aria-hidden="true" />
                <span class="aurora-runtime-label aurora-runtime-label-full">Aurora Local</span>
                <span class="aurora-runtime-label aurora-runtime-label-compact">Aurora Local</span>
              </button>
            </div>

            <button
              v-if="localRuntimeOptionVisible && localUpdateActionVisible"
              type="button"
              class="local-update-action"
              :class="{ 'is-running': localUpdateActionPending, 'has-update': localUpdateAvailable }"
              :disabled="localUpdateActionDisabled"
              :aria-busy="localUpdateActionPending ? 'true' : 'false'"
              :aria-label="localUpdateActionAriaLabel"
              :title="localUpdateActionTitle"
              @click="startLocalSystemUpdate"
            >
              <LucideSettings v-if="localContextBuildPhase" :size="16" class="animate-spin" />
              <LucideShield v-else-if="localContextVerificationPhase" :size="16" />
              <LucideRefreshCw v-else :size="16" :class="{ 'animate-spin': localUpdateActionPending }" />
              <span class="local-update-action-label local-update-action-label-full">{{ localUpdateActionLabel }}</span>
              <span class="local-update-action-label local-update-action-label-compact">{{ localUpdateActionCompactLabel }}</span>
            </button>
          </div>
          <div v-if="showCicloPicker" ref="cicloPickerRef" class="ciclo-picker" :class="{ open: cicloMenuOpen }">
            <button
              type="button"
              class="ciclo-picker-button"
              aria-haspopup="listbox"
              :aria-expanded="cicloMenuOpen ? 'true' : 'false'"
              aria-labelledby="header-ciclo-label header-ciclo-value"
              @click="toggleCicloMenu"
              @keydown.down.prevent="openCicloMenu"
              @keydown.enter.prevent="toggleCicloMenu"
              @keydown.space.prevent="toggleCicloMenu"
              @keydown.esc.prevent="closeCicloMenu"
            >
              <span class="ciclo-picker-icon" aria-hidden="true">
                <LucideCalendarDays :size="17" />
              </span>
              <span class="ciclo-picker-current">
                <small id="header-ciclo-label">Ciclo</small>
                <strong id="header-ciclo-value">{{ activeCicloOption.label }}</strong>
              </span>
              <LucideChevronDown class="ciclo-picker-chevron" :size="16" />
            </button>

            <div
              v-if="cicloMenuOpen"
              class="ciclo-options"
              role="listbox"
              aria-labelledby="header-ciclo-label"
            >
              <button
                v-for="c in cycleOptions"
                :key="c.value"
                type="button"
                class="ciclo-option"
                :class="{ selected: c.value === activeCicloOption.value }"
                role="option"
                :aria-selected="c.value === activeCicloOption.value ? 'true' : 'false'"
                @click="selectCiclo(c.value)"
              >
                <span class="ciclo-option-main">
                  <strong>{{ c.label }}</strong>
                  <small>Clave {{ c.value }}</small>
                </span>
                <span v-if="c.value === activeCicloOption.value" class="ciclo-option-chip">Actual</span>
              </button>
            </div>
          </div>

        </div>
      </header>

      <div
        class="income-content"
        :class="{
          'income-content-dashboard': route.path === '/dashboard',
          'income-content-talleres-report': route.path === '/reporte-talleres',
          'income-content-audit': route.path === '/auditoria-control-escolar',
        }"
      >
        <slot />
      </div>
    </main>

    <TalleresOverviewDialog
      ref="talleresDialog"
      :eligible="showTalleresOverview"
      :auto-open="isStudentsPage"
      :plantel="activePlantel"
      :ciclo="activeCicloKey"
      :ciclo-label="activeCicloOption.label"
      :user-key="adminEmail"
      :target-element="talleresTopbarButton"
      @returned="handleTalleresReturned"
    />

    <ContextMenu />

    <div class="fixed bottom-6 right-6 z-[9999] flex flex-col gap-2 pointer-events-none">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        :class="[
          'pointer-events-auto px-4 py-3 rounded-lg shadow-lg flex items-center gap-2.5 text-sm font-medium text-white animate-[slideInRight_0.2s_ease-out] border-l-4',
          toast.type === 'success' ? 'bg-neutral-ink border-brand-leaf' : 'bg-neutral-ink border-accent-coral'
        ]"
      >
        <span class="toast-status-icon">
          <LucideCheckCircle v-if="toast.type === 'success'" :size="16" class="text-brand-leaf" />
          <LucideAlertCircle v-else :size="16" class="text-accent-coral" />
        </span>
        <span class="toast-copy">
          <strong v-if="toast.title">{{ toast.title }}</strong>
          <span>{{ toast.message }}</span>
          <small v-for="detail in toast.details" :key="detail">{{ detail }}</small>
        </span>
      </div>
    </div>

    <div
      v-if="syncState !== 'idle' && syncMessage"
      class="fixed bottom-8 left-1/2 -translate-x-1/2 bg-white/95 backdrop-blur-md px-5 py-2.5 rounded-full shadow-lg border flex items-center gap-2.5 z-[9999] text-xs font-bold uppercase tracking-widest transition-all duration-300"
      :class="{
        'border-gray-200 text-gray-600': syncState === 'pending',
        'border-brand-leaf text-brand-campus': syncState === 'synced',
        'border-accent-coral text-accent-coral': syncState === 'failed'
      }"
    >
      <LucideRefreshCw v-if="syncState === 'pending'" class="animate-spin text-brand-campus" :size="14" />
      <LucideCheckCircle v-else-if="syncState === 'synced'" class="text-brand-leaf" :size="14" />
      <LucideAlertCircle v-else class="text-accent-coral" :size="14" />
      {{ syncMessage }}
    </div>
  </div>
</template>

<script setup>
import { ref, computed, onMounted, onBeforeUnmount, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useCookie, useState } from '#app'
import {
  LucideUsers,
  LucideSearch,
  LucidePieChart,
  LucideChartColumn,
  LucideSettings,
  LucideFileText,
  LucideShield,
  LucideUser,
  LucideCheckCircle,
  LucideAlertCircle,
  LucideLogOut,
  LucideAlertTriangle,
  LucideRefreshCw,
  LucideCalendarDays,
  LucideSchool,
  LucideBuilding2,
  LucideChevronDown,
  LucideExternalLink,
  LucideEye,
  LucideDatabase,
  LucideClipboardList,
  LucidePanelLeftClose,
  LucidePanelLeftOpen,
  LucideUndo2,
  LucideZap,
  LucideMonitor,
  LucideCloud,
  LucideFileSpreadsheet,
  LucideUpload,
  LucideHistory,
  LucideWifi
} from 'lucide-vue-next'
import { centralPingUrl, probeCentralConnectivity } from '~/utils/centralConnectivity.mjs'
import { useToast } from '~/composables/useToast'
import { useOptimisticSync } from '~/composables/useOptimisticSync'
import ContextMenu from '~/components/ContextMenu.vue'
import StudentsCacheSyncIndicator from '~/components/students/StudentsCacheSyncIndicator.vue'
import ControlEscolarSyncIndicator from '~/components/students/ControlEscolarSyncIndicator.vue'
import TalleresOverviewDialog from '~/components/talleres/TalleresOverviewDialog.vue'
import { usePlantelAgentStatuses } from '~/composables/usePlantelAgentStatuses'
import { PLANTELES_LIST } from '~/utils/constants'
import { useActiveCiclo } from '~/composables/useActiveCiclo'
import { authCookieFlagEnabled, resolveClientAuthAccess } from '~/utils/authAccess'

const { toasts, show } = useToast()
const { syncState, syncMessage } = useOptimisticSync()
const route = useRoute()
const centralReachable = ref(null)
let centralProbeTimer = null
let centralProbeController = null
let centralProbeStopped = false
const pollCentralConnectivity = async () => {
  if (centralProbeStopped || centralProbeController) return
  const controller = new AbortController()
  centralProbeController = controller
  const deadline = window.setTimeout(() => controller.abort(), 3000)
  try {
    const url = centralPingUrl(localSystemRuntime, runtimeConfig.public.localSystemCloudUrl)
    const reachable = await probeCentralConnectivity(url, controller.signal)
    if (!centralProbeStopped) centralReachable.value = reachable
  } finally {
    window.clearTimeout(deadline)
    centralProbeController = null
    if (!centralProbeStopped) centralProbeTimer = window.setTimeout(pollCentralConnectivity, 5000)
  }
}

onMounted(pollCentralConnectivity)
onBeforeUnmount(() => {
  centralProbeStopped = true
  if (centralProbeTimer !== null) window.clearTimeout(centralProbeTimer)
  centralProbeController?.abort()
})

const SIDEBAR_WIDTH = 220
const SIDEBAR_COLLAPSED_WIDTH = 72
const SIDEBAR_COLLAPSED_STORAGE_KEY = 'income-sidebar-collapsed'
const sidebarCollapsed = ref(false)
const controlEscolarDetailOpen = useState('controlEscolarDetailOpen', () => false)
const controlDetailAutoCollapsed = ref(false)
const controlDetailRestoreCollapsed = ref(false)
const controlDetailUserOverride = ref(false)
// Natural sidebar flow keeps navigation readable without scaling an entire artboard.
const sidebarRootStyle = computed(() => {
  const width = sidebarCollapsed.value ? SIDEBAR_COLLAPSED_WIDTH : SIDEBAR_WIDTH
  return { width: `${width}px`, flexBasis: `${width}px` }
})
const sidebarDesignCanvasStyle = { width: '100%', height: '100%', transform: 'none' }

const { state, activeCicloKey, setActiveCiclo, cycleOptions } = useActiveCiclo()

const activeCicloOption = computed(() => (
  cycleOptions.value.find(ciclo => ciclo.value === activeCicloKey.value) || cycleOptions.value[0]
))

const openCicloMenu = () => {
  cicloMenuOpen.value = true
}

const closeCicloMenu = () => {
  cicloMenuOpen.value = false
}

const toggleCicloMenu = () => {
  if (cicloMenuOpen.value) {
    closeCicloMenu()
    return
  }

  openCicloMenu()
}

const selectCiclo = (value) => {
  closeCicloMenu()
  setActiveCiclo(value)
}

const adminPhoto = ref(null)
const adminName = ref(useCookie('auth_name').value || 'Usuario')
const adminEmail = ref(useCookie('auth_email').value || 'usuario')
const impersonatingCookie = useCookie('auth_impersonating')
const impersonatorNameCookie = useCookie('auth_impersonator_name')
const isImpersonating = computed(() => authCookieFlagEnabled(impersonatingCookie.value))
const impersonatorName = computed(() => String(impersonatorNameCookie.value || 'Superadmin'))
const stoppingImpersonation = ref(false)
const userRole = ref(useCookie('auth_role').value || 'plantel')
const hasControlEscolarCookie = useCookie('auth_has_control_escolar')
const hasFinancialAccessCookie = useCookie('auth_has_financial_access')
const activePlantel = ref(useCookie('auth_active_plantel').value || 'PT')
const plantelSelectRef = ref(null)
const plantelMenuOpen = ref(false)
const cicloPickerRef = ref(null)
const cicloMenuOpen = ref(false)
const { getPlantelStatus, loadPlantelStatuses } = usePlantelAgentStatuses()
const clientAccess = computed(() => resolveClientAuthAccess({
  role: userRole.value,
  hasControlEscolar: hasControlEscolarCookie.value,
  hasFinancialAccess: hasFinancialAccessCookie.value
}))
const roleTokens = computed(() => clientAccess.value.roles)
const isSuperAdmin = computed(() => clientAccess.value.isSuperAdmin)
const hasFinancialAccess = computed(() => clientAccess.value.financialAccess)
const hasControlEscolarAccess = computed(() => clientAccess.value.controlAccess)
const isControlEscolarOnly = computed(() => clientAccess.value.controlEscolarOnly)
const showControlEscolarNav = computed(() => hasControlEscolarAccess.value)
const userPlanteles = computed(() => {
  if (isSuperAdmin.value) return [...PLANTELES_LIST]

  const planteles = String(useCookie('auth_planteles').value || '')
    .split(',')
    .map(p => p.trim().toUpperCase())
    .filter(p => PLANTELES_LIST.includes(p))

  return planteles
})
const showTalleresReportNav = computed(() => isSuperAdmin.value || userPlanteles.value.length > 0)
const showFinancialNav = computed(() => hasFinancialAccess.value)
const hasConceptosAdminRole = computed(() => isSuperAdmin.value || roleTokens.value.some(role => ['admin', 'role_admin', 'conceptos_admin', 'role_conceptos'].includes(role)))
const showConceptosNav = computed(() => showFinancialNav.value && hasConceptosAdminRole.value)
const isStudentsPage = computed(() => route.path === '/' || route.path === '/alumnos')
const showTalleresOverview = computed(() => showFinancialNav.value && activePlantel.value !== 'GLOBAL')
const talleresTopbarButton = ref(null)
const talleresDialog = ref(null)
const talleresReturnPulse = ref(false)
let talleresReturnTimer = null
const prefetchTalleresOverview = () => talleresDialog.value?.prefetch?.(false)
const openTalleresOverview = () => talleresDialog.value?.open?.({ automatic: false, refresh: true })
const handleTalleresReturned = () => {
  talleresReturnPulse.value = false
  if (talleresReturnTimer && typeof window !== 'undefined') window.clearTimeout(talleresReturnTimer)
  nextTick(() => {
    talleresReturnPulse.value = true
    if (typeof window !== 'undefined') {
      talleresReturnTimer = window.setTimeout(() => { talleresReturnPulse.value = false }, 720)
    }
  })
}
const isControlEscolarPage = computed(() => route.path === '/control-escolar')
const showLocalSystemControls = computed(() => true)
const controlEscolarTopbarState = useState('controlEscolarTopbarState', () => ({
  plantel: '',
  studentsCount: 0,
  loading: false,
  importing: false,
  syncStatus: 'idle',
  syncMessage: ''
}))
const controlTopbarPlantel = computed(() => String(controlEscolarTopbarState.value?.plantel || '').trim())
const controlTopbarStudentsCount = computed(() => Number(controlEscolarTopbarState.value?.studentsCount || 0))
const controlTopbarBusy = computed(() => Boolean(controlEscolarTopbarState.value?.loading))
const controlTopbarImporting = computed(() => Boolean(controlEscolarTopbarState.value?.importing))
const controlTopbarRefreshDisabled = computed(() => !controlTopbarPlantel.value || controlTopbarBusy.value)
const controlTopbarExportDisabled = computed(() => !controlTopbarPlantel.value || controlTopbarStudentsCount.value <= 0)
const controlTopbarImportDisabled = computed(() => !controlTopbarPlantel.value || controlTopbarImporting.value)
const controlTopbarSyncTitle = computed(() => String(controlEscolarTopbarState.value?.syncMessage || 'Diagnóstico de sincronización de Control Escolar'))
const emitControlTopbarAction = (action) => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('control-escolar:topbar-action', { detail: { action } }))
}
const openControlTopbarDiagnostics = () => {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('control-escolar:open-sync-diagnostics'))
}
const showCicloPicker = computed(() => !['/dashboard', '/buscador', '/mis-cfdi'].includes(route.path))
const activePlantelLabel = computed(() => activePlantel.value === 'GLOBAL' ? 'CONSOLIDADO' : `PLANTEL ${activePlantel.value || 'PT'}`)
const activePlantelStatus = computed(() => activePlantel.value === 'GLOBAL'
  ? { status: 'unknown', online: true, label: 'Global', message: 'Vista consolidada', action: '' }
  : getPlantelStatus(activePlantel.value))

const runtimeConfig = useRuntimeConfig()
const localSystemRuntime = String(runtimeConfig.public?.localSystemMode || '').toLowerCase() === 'true'
const localSystemAgentPresent = ref(localSystemRuntime)
const localSystemLaunchAvailable = ref(false)
const localSystemLaunchUrl = ref('')
const localSystemLaunchMessage = ref('')
const localSystemLaunchPending = ref(!localSystemRuntime)
const localSystemLaunchCode = ref('')
const localSystemLaunchRequestId = ref('')
const localSystemStatus = ref(null)
const localSystemStatusPending = ref(false)
const localSystemCloudStatus = ref(null)
const localSystemInitialSha = ref('')
const localSystemLegacyUpdateRequired = ref(false)
const localSystemUpdateHandoffAcknowledged = ref(false)
let localSystemPollTimer = null
let localSystemUpdateWatchTimer = null
let localSystemUpdateWindow = null

const localSystemOperation = computed(() => localSystemStatus.value?.operation || {})
const localSystemUpdating = computed(() => Boolean(localSystemOperation.value?.running))
const localSystemUpdateAvailable = computed(() => Boolean(localSystemStatus.value?.updateAvailable))
const localSystemCloudOperation = computed(() => localSystemCloudStatus.value?.operation || {})
const localSystemCloudUpdating = computed(() => Boolean(localSystemCloudOperation.value?.running))
const localSystemCloudUpdateAvailable = computed(() => Boolean(localSystemCloudStatus.value?.updateAvailable))
const localSystemLocalUpdateEligible = computed(() => Boolean(localSystemStatus.value?.updateEligible))
const localSystemCloudUpdateEligible = computed(() => Boolean(localSystemCloudStatus.value?.updateEligible))
const AURORA_CLOUD_URL = 'https://aurora.casitaiedis.edu.mx'

// Aurora Local is a runtime choice whenever this plantel owns a matching agent.
// Whether the local web process is already answering is deliberately separate:
// the launch command may recover/start it, so transient availability must never
// make the Local choice disappear from the selector.
const localRuntimeOptionVisible = computed(() => localSystemRuntime || localSystemAgentPresent.value)
const localSystemUpdateEligible = computed(() => localSystemRuntime
  ? localSystemLocalUpdateEligible.value
  : (localSystemLaunchAvailable.value && localSystemCloudUpdateEligible.value))
const localUpdateActionPending = computed(() => localSystemRuntime
  ? localSystemUpdating.value
  : localSystemCloudUpdating.value)
const localUpdateAvailable = computed(() => localSystemRuntime
  ? localSystemUpdateAvailable.value
  : localSystemCloudUpdateAvailable.value)
const localUpdateActionVisible = computed(() => Boolean(
  localSystemUpdateEligible.value
  && (
    localUpdateActionPending.value
    || localSystemLegacyUpdateRequired.value
    || localUpdateAvailable.value
  )
))
const localUpdateActionDisabled = computed(() => (
  !localSystemUpdateEligible.value
  || !localUpdateActionVisible.value
  || localUpdateActionPending.value
))
const localContextOperationPhase = computed(() => String(
  (localSystemRuntime ? localSystemOperation.value : localSystemCloudOperation.value)?.phase || ''
))
const localContextBuildPhase = computed(() => ['dependencies', 'building'].includes(localContextOperationPhase.value))
const localContextVerificationPhase = computed(() => localContextOperationPhase.value === 'testing')
const localContextPhaseLabel = computed(() => {
  const phase = localContextOperationPhase.value
  if (phase === 'checking') return 'Buscando actualización'
  if (phase === 'downloading') return 'Descargando actualización'
  if (phase === 'dependencies') return 'Instalando dependencias'
  if (phase === 'building') return 'Compilando versión local'
  if (phase === 'testing') return 'Verificando versión local'
  if (phase === 'activating') return 'Activando versión local'
  if (phase === 'failed') return 'La actualización local falló'
  return ''
})
const localUpdateActionLabel = computed(() => {
  if (localSystemLegacyUpdateRequired.value) return 'Completar actualización local'
  return localUpdateActionPending.value ? 'Actualizando Aurora Local…' : 'Actualizar Aurora Local'
})
const localUpdateActionCompactLabel = computed(() => {
  if (localSystemLegacyUpdateRequired.value) return 'Completar'
  return localUpdateActionPending.value ? 'Actualizando…' : 'Actualizar'
})
const localUpdateActionTitle = computed(() => {
  if (localSystemLegacyUpdateRequired.value) return 'Completar actualización en la ventana local'
  if (localUpdateActionPending.value && isSuperAdmin.value && localContextPhaseLabel.value) {
    return localContextPhaseLabel.value
  }
  return localUpdateActionLabel.value
})
const localUpdateActionAriaLabel = computed(() => localUpdateActionLabel.value)

const applyLocalSystemVersion = (status) => {
  const current = status?.current
  if (!current) return
  const nextVersion = normalizeVersionLabel(current.version || current.shortSha || '')
  if (nextVersion) {
    systemVersionLabel.value = nextVersion
    systemVersionUpdatedLabel.value = current.builtAt
      ? `Compilado ${new Date(current.builtAt).toLocaleString('es-MX')}`
      : ''
  }
}

const localSystemDiagnosticSuffix = computed(() => {
  const parts = [localSystemLaunchCode.value, localSystemLaunchRequestId.value].filter(Boolean)
  return parts.length ? ` [${parts.join(' · ')}]` : ''
})


const loadLocalSystemLaunch = async (refresh = false) => {
  if (localSystemRuntime) return null
  if (activePlantel.value === 'GLOBAL') {
    localSystemAgentPresent.value = false
    localSystemLaunchAvailable.value = false
    localSystemLaunchUrl.value = ''
    localSystemCloudStatus.value = {
      ...(localSystemCloudStatus.value || {}),
      updateEligible: false,
      updateAvailable: false,
      operation: null
    }
    localSystemLaunchMessage.value = 'Selecciona un plantel para usar Aurora Local.'
    localSystemLaunchCode.value = 'LOCAL_SYSTEM_PLANTEL_REQUIRED'
    localSystemLaunchRequestId.value = ''
    return null
  }

  localSystemLaunchPending.value = true
  try {
    const info = await $fetch('/api/system/info', {
      query: refresh ? { refresh: Date.now() } : undefined
    })
    localSystemAgentPresent.value = Boolean(info?.agentPresent)
    localSystemLaunchAvailable.value = Boolean(info?.launchAvailable)
    localSystemLaunchUrl.value = String(info?.launchUrl || '')
    localSystemCloudStatus.value = {
      updateEligible: Boolean(info?.updateEligible),
      updateAvailable: Boolean(info?.updateAvailable),
      autoUpdateEnabled: info?.autoUpdateEnabled !== false,
      autoUpdateTriggered: Boolean(info?.autoUpdateTriggered),
      autoUpdateReason: String(info?.autoUpdateReason || ''),
      available: info?.available || null,
      installed: info?.installed || null,
      operation: info?.operation || null,
      checkError: String(info?.checkError || '')
    }
    localSystemLaunchMessage.value = String(
      info?.message
      || (info?.launchAvailable
        ? 'Aurora Local está disponible.'
        : 'Aurora Local no está disponible en este equipo.')
    )
    localSystemLaunchCode.value = String(info?.code || '')
    localSystemLaunchRequestId.value = String(info?.requestId || '')
    console.info('[SistemaRapidoDiag]', {
      event: 'status',
      plantel: activePlantel.value,
      available: Boolean(info?.launchAvailable),
      code: localSystemLaunchCode.value,
      requestId: localSystemLaunchRequestId.value,
      message: localSystemLaunchMessage.value,
      diagnostics: info?.diagnostics || null
    })
    return info
  } catch (error) {
    localSystemAgentPresent.value = false
    localSystemLaunchAvailable.value = false
    localSystemLaunchUrl.value = ''
    localSystemCloudStatus.value = {
      ...(localSystemCloudStatus.value || {}),
      updateEligible: false,
      updateAvailable: false,
      operation: null
    }
    const payload = error?.data?.data || error?.data || {}
    localSystemLaunchMessage.value = String(
      payload?.message
      || error?.message
      || 'No se pudo verificar Aurora Local.'
    )
    localSystemLaunchCode.value = String(payload?.code || 'LOCAL_SYSTEM_STATUS_FAILED')
    localSystemLaunchRequestId.value = String(payload?.requestId || '')
    console.error('[SistemaRapidoDiag]', {
      event: 'status_error',
      plantel: activePlantel.value,
      code: localSystemLaunchCode.value,
      requestId: localSystemLaunchRequestId.value,
      message: localSystemLaunchMessage.value,
      payload
    })
    return null
  } finally {
    localSystemLaunchPending.value = false
  }
}

const openLocalSystem = () => {
  if (localSystemRuntime || !localSystemAgentPresent.value || typeof window === 'undefined') return
  if (activePlantel.value === 'GLOBAL') {
    show('Selecciona un plantel.', 'danger')
    return
  }

  // Environment switching is intentionally a plain browser navigation.
  // /api/system/launch asks the already-routed plantel agent for a one-time
  // handoff URL and answers with HTTP 302. Update/build work is independent and
  // must never sit in front of this navigation path.
  const launchPath = `/api/system/launch?plantel=${encodeURIComponent(activePlantel.value)}`
  window.location.assign(launchPath)
}

const openCloudSystem = () => {
  if (typeof window === 'undefined') return
  window.location.assign(AURORA_CLOUD_URL)
}

const selectCloudSystem = () => {
  if (!localSystemRuntime) return
  openCloudSystem()
}

const selectLocalSystem = () => {
  if (localSystemRuntime || !localSystemAgentPresent.value) return
  openLocalSystem()
}

const scheduleLocalSystemPoll = (delay = 15000) => {
  if (typeof window === 'undefined') return
  if (localSystemPollTimer) window.clearTimeout(localSystemPollTimer)
  localSystemPollTimer = window.setTimeout(async () => {
    if (localSystemRuntime) {
      await loadLocalSystemStatus(false)
      scheduleLocalSystemPoll(localSystemUpdating.value ? 3000 : 15000)
      return
    }
    await loadLocalSystemLaunch(false)
    scheduleLocalSystemPoll(localSystemCloudUpdating.value ? 5000 : 60000)
  }, delay)
}

const loadLocalSystemStatus = async (refresh = false) => {
  if (!localSystemRuntime || localSystemStatusPending.value) return localSystemStatus.value
  localSystemStatusPending.value = true
  try {
    const status = await $fetch('/api/system/local-status', {
      query: refresh ? { refresh: 1 } : undefined
    })
    localSystemStatus.value = status
    applyLocalSystemVersion(status)

    const currentSha = String(status?.current?.sha || '')
    if (!localSystemInitialSha.value && currentSha) localSystemInitialSha.value = currentSha
    if (localSystemInitialSha.value && currentSha && currentSha !== localSystemInitialSha.value && !status?.operation?.running) {
      window.location.reload()
    }
    return status
  } catch (error) {
    localSystemStatus.value = {
      ...(localSystemStatus.value || {}),
      checkError: error?.data?.message || error?.message || 'No se pudo consultar el actualizador.'
    }
    return localSystemStatus.value
  } finally {
    localSystemStatusPending.value = false
  }
}

const clearLocalSystemUpdateWatch = () => {
  if (localSystemUpdateWatchTimer && typeof window !== 'undefined') {
    window.clearTimeout(localSystemUpdateWatchTimer)
  }
  localSystemUpdateWatchTimer = null
}

const openLocalSystemUpdateWindow = () => {
  if (typeof window === 'undefined') return null
  const popup = window.open('', 'aurora-local-update', 'popup=yes,width=520,height=720')
  if (!popup) return null
  try {
    popup.document.open()
    popup.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Actualizando Aurora</title><style>html,body{height:100%;margin:0;font-family:Inter,system-ui,sans-serif;background:#f7faf8;color:#173326}body{display:grid;place-items:center}.box{text-align:center;padding:32px}.spin{width:30px;height:30px;margin:0 auto 16px;border:3px solid #dce7df;border-top-color:#3c8050;border-radius:50%;animation:s .8s linear infinite}@keyframes s{to{transform:rotate(360deg)}}h1{font-size:18px;margin:0 0 7px}p{font-size:14px;color:#607067;margin:0}</style></head><body><div class="box"><div class="spin"></div><h1>Preparando…</h1><p>Esta ventana continuará con la actualización.</p></div></body></html>`)
    popup.document.close()
  } catch {}
  return popup
}

const handleLocalSystemUpdateMessage = (event) => {
  if (!localSystemUpdateWindow || event.source !== localSystemUpdateWindow) return
  const payload = event?.data || {}
  if (payload?.type !== 'aurora-local-update') return

  const status = String(payload?.status || '').toLowerCase()
  if (status === 'started') {
    localSystemUpdateHandoffAcknowledged.value = true
    localSystemLegacyUpdateRequired.value = false
    localSystemCloudStatus.value = {
      ...(localSystemCloudStatus.value || {}),
      operation: {
        ...(localSystemCloudStatus.value?.operation || {}),
        running: true,
        phase: 'checking',
        message: 'Preparando la actualización'
      }
    }
    return
  }

  if (status === 'ready') {
    clearLocalSystemUpdateWatch()
    localSystemUpdateHandoffAcknowledged.value = true
    localSystemLegacyUpdateRequired.value = false
    localSystemCloudStatus.value = {
      ...(localSystemCloudStatus.value || {}),
      operation: null,
      installed: payload?.sha
        ? { ...(localSystemCloudStatus.value?.installed || {}), sha: String(payload.sha) }
        : localSystemCloudStatus.value?.installed || null
    }
    show('Actualización lista.', 'success')
    return
  }

  if (status === 'failed') {
    clearLocalSystemUpdateWatch()
    localSystemUpdateHandoffAcknowledged.value = true
    localSystemLegacyUpdateRequired.value = false
    localSystemCloudStatus.value = {
      ...(localSystemCloudStatus.value || {}),
      operation: null
    }
    show(String(payload?.message || 'No se pudo completar la actualización.'), 'danger')
  }
}

const watchCloudLocalUpdate = ({ baselineSha = '', popup = null } = {}) => {
  clearLocalSystemUpdateWatch()
  const startedAt = Date.now()
  let sawRunningOperation = false
  let consecutiveErrors = 0

  const poll = async () => {
    try {
      const info = await loadLocalSystemLaunch(true)
      if (!info) throw new Error('status-unavailable')
      consecutiveErrors = 0

      const operation = info?.operation || {}
      const running = Boolean(operation?.running)
      const phase = String(operation?.phase || '').toLowerCase()
      const installedSha = String(info?.installed?.sha || '')
      if (running) sawRunningOperation = true

      if (baselineSha && installedSha && installedSha !== baselineSha) {
        clearLocalSystemUpdateWatch()
        localSystemLegacyUpdateRequired.value = false
        show('Actualización lista.', 'success')
        try { popup?.focus?.() } catch {}
        return
      }

      if (!running && phase === 'failed') {
        clearLocalSystemUpdateWatch()
        localSystemLegacyUpdateRequired.value = false
        show(String(operation?.error || operation?.message || 'No se pudo completar la actualización.'), 'danger')
        return
      }

      // A compatible local Aurora starts the manager almost immediately. If the
      // manager never reports an operation, the installed bundle consumed the
      // handoff with the legacy redirect and cannot understand intent=update.
      if (!sawRunningOperation && !localSystemUpdateHandoffAcknowledged.value && Date.now() - startedAt > 9000) {
        clearLocalSystemUpdateWatch()
        localSystemLegacyUpdateRequired.value = true
        localSystemCloudStatus.value = {
          ...(localSystemCloudStatus.value || {}),
          operation: null
        }
        try { popup?.focus?.() } catch {}
        show('La versión local anterior se abrió sin iniciar la actualización. Pulsa el icono ↻ en esa ventana una vez.', 'danger')
        return
      }

      if (sawRunningOperation && !running && Date.now() - startedAt > 25 * 60 * 1000) {
        clearLocalSystemUpdateWatch()
        show('No fue posible confirmar la nueva versión.', 'danger')
        return
      }
    } catch {
      consecutiveErrors += 1
      // Brief status interruptions are expected while the local runner changes.
      if (consecutiveErrors > 100 && Date.now() - startedAt > 10 * 60 * 1000) {
        clearLocalSystemUpdateWatch()
        show('No fue posible confirmar la actualización.', 'danger')
        return
      }
    }
    if (typeof window !== 'undefined') {
      localSystemUpdateWatchTimer = window.setTimeout(poll, 1800)
    }
  }

  if (typeof window !== 'undefined') {
    localSystemUpdateWatchTimer = window.setTimeout(poll, 900)
  }
}

const startLocalSystemUpdate = async () => {
  if (localUpdateActionDisabled.value || !localUpdateActionVisible.value) return

  if (!localSystemRuntime && localSystemLegacyUpdateRequired.value && localSystemUpdateWindow && !localSystemUpdateWindow.closed) {
    try { localSystemUpdateWindow.focus() } catch {}
    show('Completa esta actualización inicial con el icono ↻ de la ventana local.', 'danger')
    return
  }

  const popup = !localSystemRuntime ? openLocalSystemUpdateWindow() : null
  if (!localSystemRuntime && !popup) {
    show('Permite la ventana emergente para actualizar en este equipo.', 'danger')
    return
  }

  try {
    if (localSystemRuntime) {
      await $fetch('/api/system/local-update', { method: 'POST' })
      localSystemStatus.value = {
        ...(localSystemStatus.value || {}),
        operation: {
          ...(localSystemStatus.value?.operation || {}),
          running: true,
          phase: 'checking',
          message: 'Buscando la versión más reciente'
        }
      }
    } else {
      localSystemLegacyUpdateRequired.value = false
      localSystemUpdateHandoffAcknowledged.value = false
      localSystemUpdateWindow = popup
      const baselineSha = String(localSystemCloudStatus.value?.installed?.sha || '')
      localSystemCloudStatus.value = {
        ...(localSystemCloudStatus.value || {}),
        operation: {
          ...(localSystemCloudStatus.value?.operation || {}),
          running: true,
          phase: 'checking',
          message: 'Preparando la actualización'
        }
      }
      const result = await $fetch('/api/system/update', {
        method: 'POST',
        body: { plantel: activePlantel.value }
      })
      const launchUrl = String(result?.launchUrl || '')
      if (!launchUrl) throw new Error('No se recibió el acceso a la instalación de este equipo.')
      const effectiveBaselineSha = String(result?.installedSha || baselineSha)
      popup.location.href = launchUrl
      watchCloudLocalUpdate({ baselineSha: effectiveBaselineSha, popup })
      return
    }

    show('Actualización iniciada.', 'success')
    scheduleLocalSystemPoll(1000)
  } catch (error) {
    if (!localSystemRuntime) {
      clearLocalSystemUpdateWatch()
      localSystemCloudStatus.value = {
        ...(localSystemCloudStatus.value || {}),
        operation: null
      }
      try { popup?.close?.() } catch {}
    }
    show(error?.data?.message || error?.message || 'No se pudo iniciar la actualización.', 'danger')
  }
}

const systemVersionLabel = ref('')
const systemVersionUpdatedLabel = ref('')
const previousSystemVersionLabel = ref('')
const versionUpgradeActive = ref(false)
const versionUpgradePhase = ref('idle')
const versionUpgradeSummary = ref('')
let versionUpgradeSuccessTimer = null
let versionUpgradeDoneTimer = null

const lastSeenVersionCookie = useCookie('aurora_last_seen_version', { maxAge: 60 * 60 * 24 * 365 })
const lastSeenVersionCountCookie = useCookie('aurora_last_seen_version_count', { maxAge: 60 * 60 * 24 * 365 })

const normalizeVersionLabel = (value) => String(value || '').trim()

const countFromVersionLabel = (value) => {
  const match = normalizeVersionLabel(value).match(/(\d+)$/)
  return match ? Number(match[1]) : 0
}

const compactCommitTitle = (value) => {
  const clean = String(value || '').replace(/\s+/g, ' ').trim()
  return clean.length > 76 ? `${clean.slice(0, 73)}…` : clean
}

const clearVersionUpgradeTimers = () => {
  if (versionUpgradeSuccessTimer) window.clearTimeout(versionUpgradeSuccessTimer)
  if (versionUpgradeDoneTimer) window.clearTimeout(versionUpgradeDoneTimer)
  versionUpgradeSuccessTimer = null
  versionUpgradeDoneTimer = null
}

const startVersionUpgradeEffect = ({ previousLabel, nextLabel, count, updates }) => {
  if (typeof window === 'undefined') return
  clearVersionUpgradeTimers()
  previousSystemVersionLabel.value = previousLabel
  versionUpgradeActive.value = true
  versionUpgradePhase.value = 'syncing'
  versionUpgradeSummary.value = `${count} actualización${count === 1 ? '' : 'es'} aplicada${count === 1 ? '' : 's'}`

  const commitMessages = (Array.isArray(updates) ? updates : [])
    .slice(0, Math.min(3, Math.max(1, count)))
    .map(update => compactCommitTitle(update?.title || update?.message || update?.description))
    .filter(Boolean)

  show(`(${count}) Actualizaciones aplicadas:`, 'success', {
    title: `${previousLabel} → ${nextLabel}`,
    details: commitMessages,
    duration: 6400
  })

  versionUpgradeSuccessTimer = window.setTimeout(() => {
    versionUpgradePhase.value = 'success'
  }, 850)

  versionUpgradeDoneTimer = window.setTimeout(() => {
    versionUpgradeActive.value = false
    versionUpgradePhase.value = 'idle'
    previousSystemVersionLabel.value = ''
    versionUpgradeSummary.value = ''
  }, 3600)
}

const loadSystemVersion = async () => {
  if (localSystemRuntime) {
    await loadLocalSystemStatus(false)
    return
  }

  try {
    const result = await $fetch('/api/login/updates')
    const nextVersionLabel = normalizeVersionLabel(result?.versionLabel || '')
    const nextVersionCount = Number(result?.totalCount || countFromVersionLabel(nextVersionLabel) || 0)
    const previousVersionLabel = normalizeVersionLabel(lastSeenVersionCookie.value || '')
    const previousVersionCount = Number(lastSeenVersionCountCookie.value || countFromVersionLabel(previousVersionLabel) || 0)

    systemVersionLabel.value = nextVersionLabel
    systemVersionUpdatedLabel.value = result?.lastUpdatedLabel ? `Actualizado ${result.lastUpdatedLabel}` : ''

    if (!result?.ok || !nextVersionLabel || !nextVersionCount) return

    if (!previousVersionLabel) {
      lastSeenVersionCookie.value = nextVersionLabel
      lastSeenVersionCountCookie.value = String(nextVersionCount || countFromVersionLabel(nextVersionLabel) || 0)
      return
    }

    if (previousVersionLabel !== nextVersionLabel) {
      const appliedCount = Math.max(1, nextVersionCount && previousVersionCount ? nextVersionCount - previousVersionCount : 1)
      startVersionUpgradeEffect({
        previousLabel: previousVersionLabel,
        nextLabel: nextVersionLabel,
        count: appliedCount,
        updates: result?.updates || []
      })
      lastSeenVersionCookie.value = nextVersionLabel
      lastSeenVersionCountCookie.value = String(nextVersionCount || countFromVersionLabel(nextVersionLabel) || 0)
    }
  } catch {}
}

const openPlantelMenu = () => {
  plantelMenuOpen.value = true
  loadPlantelStatuses({ force: true })
}

const closePlantelMenu = () => {
  plantelMenuOpen.value = false
}

const togglePlantelMenu = () => {
  if (plantelMenuOpen.value) {
    closePlantelMenu()
    return
  }

  openPlantelMenu()
}

const handlePlantelDocumentPointerDown = (event) => {
  if (!plantelMenuOpen.value || !plantelSelectRef.value) return
  if (plantelSelectRef.value.contains(event.target)) return

  closePlantelMenu()
}

const handleCicloDocumentPointerDown = (event) => {
  if (!cicloMenuOpen.value || !cicloPickerRef.value) return
  if (cicloPickerRef.value.contains(event.target)) return

  closeCicloMenu()
}

const selectPlantel = async (plantel) => {
  const normalizedPlantel = String(plantel || '').trim().toUpperCase()
  if (normalizedPlantel !== 'GLOBAL' && !PLANTELES_LIST.includes(normalizedPlantel)) return

  if (normalizedPlantel === activePlantel.value) {
    closePlantelMenu()
    if (normalizedPlantel !== 'GLOBAL') loadPlantelStatuses({ force: true, plantel: normalizedPlantel })
    return
  }

  activePlantel.value = normalizedPlantel
  closePlantelMenu()
  await switchPlantel(normalizedPlantel)
}

const setSidebarCollapsed = (collapsed, options = {}) => {
  const { persist = true } = options
  sidebarCollapsed.value = Boolean(collapsed)
  if (persist && typeof window !== 'undefined') {
    localStorage.setItem(SIDEBAR_COLLAPSED_STORAGE_KEY, sidebarCollapsed.value ? '1' : '0')
  }
}

const toggleSidebar = () => {
  if (isControlEscolarPage.value && controlEscolarDetailOpen.value) {
    controlDetailUserOverride.value = true
  }
  setSidebarCollapsed(!sidebarCollapsed.value, { persist: true })
}

const reconcileControlDetailSidebar = (isDetailWorkspaceOpen) => {
  if (!isControlEscolarPage.value || !isDetailWorkspaceOpen) {
    if (controlDetailAutoCollapsed.value && !controlDetailUserOverride.value) {
      setSidebarCollapsed(controlDetailRestoreCollapsed.value, { persist: false })
    }
    controlDetailAutoCollapsed.value = false
    controlDetailUserOverride.value = false
    return
  }

  if (controlDetailAutoCollapsed.value) return
  controlDetailRestoreCollapsed.value = sidebarCollapsed.value
  controlDetailUserOverride.value = false
  controlDetailAutoCollapsed.value = true
  if (!sidebarCollapsed.value) setSidebarCollapsed(true, { persist: false })
}

watch(
  [isControlEscolarPage, controlEscolarDetailOpen],
  ([isPage, isOpen]) => reconcileControlDetailSidebar(Boolean(isPage && isOpen)),
  { immediate: true },
)


const consumeLocalUpdateHandoffState = async () => {
  if (!localSystemRuntime) return
  const state = String(route.query.local_update || '').trim().toLowerCase()
  if (!state) return

  if (state === 'started' || state === 'running') {
    show('Actualización iniciada.', 'success')
  } else if (state === 'failed') {
    show('No se pudo iniciar la actualización.', 'danger')
  }

  const query = { ...route.query }
  delete query.local_update
  await navigateTo({ path: route.path, query }, { replace: true })
}

onMounted(async () => {
  if (typeof window !== 'undefined') {
    sidebarCollapsed.value = localStorage.getItem(SIDEBAR_COLLAPSED_STORAGE_KEY) === '1'
  }
  reconcileControlDetailSidebar(Boolean(isControlEscolarPage.value && controlEscolarDetailOpen.value))
  if (typeof window !== 'undefined') {
    window.addEventListener('message', handleLocalSystemUpdateMessage)
    document.addEventListener('pointerdown', handlePlantelDocumentPointerDown)
    document.addEventListener('pointerdown', handleCicloDocumentPointerDown)
  }

  if (activePlantel.value !== 'GLOBAL') {
    loadPlantelStatuses({ force: true, plantel: activePlantel.value })
  }

  await loadSystemVersion()
  if (localSystemRuntime) {
    await loadLocalSystemStatus(false)
    await consumeLocalUpdateHandoffState()
    scheduleLocalSystemPoll(localSystemUpdating.value ? 3000 : 15000)
  } else {
    await loadLocalSystemLaunch(false)
    scheduleLocalSystemPoll(localSystemCloudUpdating.value ? 5000 : 60000)
  }

  try {
    const res = await $fetch('/api/admin/profile')
    if (res.photoUrl) adminPhoto.value = res.photoUrl
  } catch (e) {}
})

onBeforeUnmount(() => {
  clearVersionUpgradeTimers()
  clearLocalSystemUpdateWatch()
  if (localSystemPollTimer && typeof window !== 'undefined') window.clearTimeout(localSystemPollTimer)
  localSystemPollTimer = null
  if (talleresReturnTimer && typeof window !== 'undefined') window.clearTimeout(talleresReturnTimer)
  talleresReturnTimer = null
  if (typeof window !== 'undefined') {
    window.removeEventListener('message', handleLocalSystemUpdateMessage)
    document.removeEventListener('pointerdown', handlePlantelDocumentPointerDown)
    document.removeEventListener('pointerdown', handleCicloDocumentPointerDown)
  }
})

const currentRouteName = computed(() => {
  if (route.path === '/') return 'Alumnos'
  if (route.path === '/buscador') return 'Buscador'
  if (route.path === '/deudores') return 'Deudores'
  if (route.path === '/reportes') return 'Centro de reportes'
  if (route.path === '/reporte-talleres') return 'Reporte Talleres'
  if (route.path === '/dashboard') return 'Dashboard'
  if (route.path === '/cartas-no-adeudo') return 'Historial de cartas de no adeudo'
  if (route.path === '/conceptos') return 'Conceptos'
  if (route.path === '/facturas') return 'Facturas CFDI'
  if (route.path === '/mis-cfdi') return 'Mis CFDI'
  if (route.path === '/usuarios') return 'Usuarios'
  if (route.path === '/estado-equipos') return 'Estado de equipos'
  if (route.path === '/sql-console') return 'SQL Console'
  if (route.path === '/control-escolar') return 'Control Escolar'
  if (route.path === '/avance-control-escolar') return 'Reporte Control Escolar'
  if (route.path === '/auditoria-control-escolar') return 'Auditoría Control Escolar'
  return 'SISTEMA DE INGRESOS'
})

const switchPlantel = async (plantel = activePlantel.value) => {
  const previousPlantel = useCookie('auth_active_plantel').value || 'PT'

  try {
    const response = await $fetch('/api/auth/switch', { method: 'POST', body: { plantel } })
    if (response?.redirectTo && response.redirectTo !== route.path && route.path !== '/control-escolar' && route.path !== '/avance-control-escolar' && route.path !== '/auditoria-control-escolar' && route.path !== '/reporte-talleres' && route.path !== '/buscador') {
      window.location.href = response.redirectTo
      return
    }
    window.location.reload()
  } catch (e) {
    activePlantel.value = previousPlantel
    show('No tienes acceso a este plantel.', 'danger')
  }
}

const stopImpersonation = async () => {
  if (stoppingImpersonation.value) return
  stoppingImpersonation.value = true
  try {
    const response = await $fetch('/api/auth/impersonation/stop', { method: 'POST' })
    window.location.href = response?.redirectTo || '/usuarios'
  } catch (error) {
    stoppingImpersonation.value = false
    show(error?.data?.message || error?.message || 'No se pudo regresar a la cuenta de superadministrador.', 'danger')
  }
}

const logout = async () => {
  await $fetch('/api/auth/logout', { method: 'POST' })
  window.location.href = '/login'
}
</script>

<style scoped>
.income-shell {
  display: flex;
  height: 100vh;
  min-width: 0;
  overflow: hidden;
  background:
    radial-gradient(circle at 54% 7%, rgba(142, 193, 83, 0.09), transparent 17rem),
    linear-gradient(180deg, #ffffff 0%, #f9fbfa 100%);
}

.income-sidebar {
  position: relative;
  z-index: 20;
  display: flex;
  width: 260px;
  flex-shrink: 0;
  flex-direction: column;
  overflow: visible;
  border: 1px solid rgba(200, 219, 204, 0.86);
  border-radius: 34px;
  background:
    radial-gradient(ellipse at 71% -4%, rgba(249, 255, 246, 0.95) 0 6.6rem, rgba(229, 247, 221, 0.58) 6.7rem, transparent 11rem),
    radial-gradient(ellipse at 8% 41%, rgba(233, 249, 229, 0.72), transparent 13rem),
    linear-gradient(155deg, rgba(255, 255, 255, 0.96) 0%, rgba(246, 253, 245, 0.94) 28%, rgba(228, 248, 222, 0.88) 58%, rgba(248, 253, 249, 0.96) 100%);
  box-shadow:
    14px 0 38px rgba(56, 89, 66, 0.075),
    inset 0 0 0 1px rgba(255, 255, 255, 0.82),
    inset -26px 0 48px rgba(201, 238, 191, 0.28);
  color: #1b2a45;
}

.sidebar-collapse-button {
  position: absolute;
  top: 16px;
  right: -13px;
  z-index: 60;
  display: inline-flex;
  width: 34px;
  height: 34px;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(210, 225, 213, 0.95);
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.98);
  color: #2d7132;
  box-shadow: 0 10px 22px rgba(22, 38, 65, 0.12);
  cursor: pointer;
}

.sidebar-collapse-button:hover {
  background: #f3fbf1;
}

/* Compact icon rail used by manual collapse and Control Escolar detail focus mode. */
.income-shell.sidebar-collapsed .income-sidebar {
  border-radius: 0 22px 22px 0;
  background:
    radial-gradient(circle at 50% 5%, rgba(142, 193, 83, 0.18), transparent 112px),
    linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(246, 251, 247, 0.96));
  box-shadow: 8px 0 26px rgba(15, 23, 42, 0.05);
}

.income-shell.sidebar-collapsed .sidebar-collapse-button {
  top: 18px;
  right: -15px;
  width: 32px;
  height: 32px;
}

.income-shell.sidebar-collapsed .sidebar-scale-shell {
  overflow: visible;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas {
  width: 84px;
  min-width: 84px;
  height: 100%;
  align-items: center;
  overflow: visible;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-brand {
  display: grid;
  width: 100%;
  place-items: center;
  padding: 24px 12px 18px;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-logo {
  max-width: 42px;
  max-height: 36px;
  margin: 0;
  filter: drop-shadow(0 8px 14px rgba(31, 111, 52, 0.1));
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-system-logo,
.income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-brand h2,
.income-shell.sidebar-collapsed .nav-label,
.income-shell.sidebar-collapsed .sidebar-footer,
.income-shell.sidebar-collapsed .sidebar-rings,
.income-shell.sidebar-collapsed .sidebar-arc,
.income-shell.sidebar-collapsed .sidebar-leaves {
  display: none;
}

.income-shell.sidebar-collapsed .sidebar-sheen {
  opacity: 0.24;
  background: radial-gradient(circle at 50% 0, rgba(255, 255, 255, 0.9), transparent 116px);
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-nav {
  width: 100%;
  align-items: center;
  gap: 9px;
  overflow: visible;
  padding: 4px 12px 14px;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item {
  position: relative;
  width: 48px;
  min-width: 48px;
  min-height: 48px;
  justify-content: center;
  gap: 0;
  border: 1px solid transparent;
  border-radius: 16px;
  padding: 0;
  background: rgba(255, 255, 255, 0.52);
  box-shadow: none;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item svg {
  width: 21px;
  height: 21px;
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item:hover {
  border-color: rgba(130, 184, 105, 0.3);
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 12px 24px rgba(31, 76, 40, 0.1);
  transform: translateY(-1px);
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item.router-link-active {
  border-color: rgba(85, 158, 72, 0.32);
  background: linear-gradient(180deg, #effbea, #ffffff);
  box-shadow:
    0 12px 24px rgba(31, 76, 40, 0.12),
    inset 0 1px 0 rgba(255, 255, 255, 0.95);
}

.income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item.router-link-active::before {
  content: "";
  position: absolute;
  left: -12px;
  top: 50%;
  width: 4px;
  height: 24px;
  border-radius: 999px;
  background: linear-gradient(180deg, #86c859, #2f913f);
  transform: translateY(-50%);
}

.sidebar-scale-shell {
  position: relative;
  z-index: 2;
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.sidebar-design-canvas {
  position: relative;
  display: flex;
  height: 900px;
  flex-direction: column;
  overflow: hidden;
  transform-origin: top left;
  will-change: transform;
}

.income-sidebar::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  background:
    linear-gradient(98deg, rgba(255, 255, 255, 0.72), transparent 31%),
    radial-gradient(ellipse at 86% 77%, rgba(180, 235, 201, 0.32), transparent 17rem);
  pointer-events: none;
}

.income-sidebar::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: 4;
  border-radius: inherit;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.52);
  pointer-events: none;
}

.sidebar-brand {
  position: relative;
  z-index: 3;
  padding: 38px 24px 31px;
  text-align: center;
}

.sidebar-brand-link {
  display: block;
  color: inherit;
  text-decoration: none;
  cursor: pointer;
  transition: opacity 150ms ease, transform 150ms ease;
}

.sidebar-brand-link:hover {
  opacity: 0.92;
  transform: translateY(-1px);
}

.sidebar-logo {
  display: block;
  max-height: 48px;
  max-width: 106px;
  margin: 0 auto 12px;
  object-fit: contain;
}

.sidebar-system-logo {
  display: block;
  width: min(100%, 182px);
  height: auto;
  margin: 0 auto 10px;
  object-fit: contain;
}

.sidebar-brand h2 {
  margin: 0;
  color: #267447;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.12em;
  text-transform: uppercase;
}

.sidebar-nav {
  position: relative;
  z-index: 3;
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  padding: 2px 18px 14px;
}

.nav-item {
  display: flex;
  min-height: 43px;
  align-items: center;
  gap: 13px;
  border-radius: 12px;
  padding: 0 17px;
  color: #33405b;
  font-size: 0.9rem;
  font-weight: 650;
  text-decoration: none;
  transition: color 160ms ease, background 160ms ease, box-shadow 160ms ease, transform 160ms ease;
}

.nav-item svg {
  flex-shrink: 0;
  color: #33405b;
  transition: color 160ms ease;
}

.nav-item:hover {
  background: rgba(255, 255, 255, 0.62);
  color: #286d2b;
  transform: translateX(1px);
}

.nav-item:hover svg,
.nav-item.router-link-active svg {
  color: #2e7c2e;
}

.nav-item.router-link-active {
  background: linear-gradient(90deg, rgba(224, 246, 217, 0.78) 0%, rgba(255, 255, 255, 0.96) 72%);
  box-shadow:
    0 12px 31px rgba(44, 95, 56, 0.09),
    inset 0 1px 0 rgba(255, 255, 255, 0.92);
  color: #1e6b23;
}

.sidebar-footer {
  position: relative;
  z-index: 3;
  display: flex;
  flex-direction: column;
  gap: 15px;
  padding: 0 20px 23px;
}

.plantel-block label {
  display: block;
  margin-bottom: 7px;
  color: #2a5d4a;
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.plantel-select,
.system-version-card,
.admin-card {
  display: flex;
  align-items: center;
  border: 1px solid rgba(210, 225, 213, 0.9);
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.88);
  box-shadow:
    0 12px 24px rgba(58, 112, 71, 0.07),
    inset 0 1px 0 rgba(255, 255, 255, 0.95);
}

.plantel-select {
  height: 42px;
  gap: 10px;
  padding: 0 13px;
  color: #286d2b;
}

.plantel-block {
  position: relative;
}

.plantel-picker {
  position: relative;
}

.plantel-select-button {
  width: 100%;
  min-height: 42px;
  height: auto;
  border: 1px solid rgba(210, 225, 213, 0.9);
  cursor: pointer;
  text-align: left;
}

.plantel-select-button svg:last-child {
  flex: 0 0 auto;
  transition: transform 160ms ease;
}

.plantel-picker.open .plantel-select-button svg:last-child {
  transform: rotate(180deg);
}

.plantel-current,
.plantel-option-main {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 3px;
}

.plantel-current strong,
.plantel-option-code {
  overflow: hidden;
  color: #1e2d49;
  font-size: 0.78rem;
  font-weight: 900;
  line-height: 1.05;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plantel-label-compact {
  display: none;
}

.plantel-option-code {
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  overflow-wrap: anywhere;
  line-height: 1.2;
}

.plantel-current small,
.plantel-option-message {
  display: inline-flex;
  min-width: 0;
  align-items: center;
  gap: 5px;
  overflow: hidden;
  color: #667185;
  font-size: 0.58rem;
  font-weight: 850;
  line-height: 1.1;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.plantel-option-message {
  font-size: 0.7rem;
  font-weight: 650;
  line-height: 1.2;
}

/* The consolidated option has a sentence-length status; do not truncate it. */
.plantel-option.global .plantel-option-message {
  display: block;
  overflow: visible;
  white-space: normal;
  overflow-wrap: anywhere;
}

.plantel-status-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 999px;
  background: #94a3b8;
  box-shadow: 0 0 0 3px rgba(148, 163, 184, 0.12);
}

.status-online {
  color: #207b37 !important;
}

.status-online .plantel-status-dot,
.plantel-option-message.status-online .plantel-status-dot {
  background: #22a947;
  box-shadow: 0 0 0 3px rgba(34, 169, 71, 0.13);
}

.status-offline {
  color: #b42318 !important;
}

.status-offline .plantel-status-dot,
.plantel-option-message.status-offline .plantel-status-dot {
  background: #e5483e;
  box-shadow: 0 0 0 3px rgba(229, 72, 62, 0.13);
}

.status-global {
  color: #286d2b !important;
}

.plantel-options {
  position: absolute;
  right: 0;
  bottom: calc(100% + 8px);
  left: 0;
  z-index: 50;
  display: grid;
  gap: 5px;
  max-height: 280px;
  overflow-y: auto;
  border: 1px solid rgba(205, 222, 211, 0.96);
  border-radius: 16px;
  background: rgba(255, 255, 255, 0.98);
  padding: 7px;
  box-shadow: 0 22px 46px rgba(25, 45, 72, 0.16);
}

.plantel-option {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 8px;
  border: 0;
  border-radius: 12px;
  background: transparent;
  padding: 9px 8px;
  cursor: pointer;
  text-align: left;
}

.plantel-option:hover,
.plantel-option.selected {
  background: #f0faee;
}

.plantel-option.offline:hover,
.plantel-option.offline.selected {
  background: #fff3f0;
}

.plantel-status-note {
  margin: 7px 2px 0;
  color: #9f2f27;
  font-size: 0.61rem;
  font-weight: 800;
  line-height: 1.35;
}

.system-version-card {
  position: relative;
  display: grid;
  gap: 3px;
  padding: 10px 12px;
  color: #244736;
  overflow: hidden;
  transition: border-color 260ms ease, box-shadow 260ms ease, transform 260ms ease;
}

.system-version-card::after {
  position: absolute;
  inset: -40% auto -40% -65%;
  width: 58%;
  content: '';
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.82), transparent);
  opacity: 0;
  transform: rotate(16deg) translateX(-20%);
}

.system-version-card.version-level-up {
  border-color: rgba(52, 211, 153, 0.68);
  box-shadow: 0 12px 26px rgba(25, 118, 80, 0.16), inset 0 0 0 1px rgba(255, 255, 255, 0.52);
  transform: translateY(-1px);
}

.system-version-card.version-level-up::after {
  animation: versionSheen 1150ms cubic-bezier(.22, 1, .36, 1) forwards;
}

.system-version-card.version-level-up-success {
  border-color: rgba(34, 197, 94, 0.8);
}

.system-version-card span {
  color: #2a5d4a;
  font-size: 0.62rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  line-height: 1;
  text-transform: uppercase;
}

.system-version-card strong {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: #17351f;
  font-size: 0.93rem;
  font-weight: 950;
  line-height: 1.1;
}

.system-version-card strong em,
.system-version-card strong i {
  font-style: normal;
}

.system-version-card strong em:first-child {
  color: #6d8376;
  transform: translateY(1px) scale(0.92);
}

.system-version-card strong i {
  color: #1a8a51;
  font-size: 0.82rem;
  animation: versionArrowPop 950ms cubic-bezier(.2, 1.25, .3, 1) both;
}

.system-version-card strong .new-version {
  color: #0f6f3b;
  animation: versionNumberBump 1250ms cubic-bezier(.2, 1.25, .3, 1) both;
}

.version-effect-orb {
  position: absolute;
  top: 8px;
  right: 9px;
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
  border-radius: 999px;
  background: radial-gradient(circle at 35% 30%, #ffffff, #dcfce7 52%, #86efac);
  color: #168747;
  box-shadow: 0 8px 18px rgba(22, 135, 71, 0.28);
}

.version-level-up .version-effect-orb svg {
  animation: versionOrbSpin 850ms linear infinite;
}

.version-level-up-success .version-effect-orb svg {
  animation: versionCheckPop 420ms cubic-bezier(.2, 1.35, .32, 1) both;
}

.system-version-card small {
  overflow: hidden;
  color: #658070;
  font-size: 0.68rem;
  font-weight: 760;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.system-version-card .version-update-summary {
  color: #16723e;
}

.toast-status-icon {
  display: inline-flex;
  align-self: flex-start;
  margin-top: 1px;
}

.toast-copy {
  display: grid;
  min-width: 0;
  gap: 1px;
}

.toast-copy strong {
  color: #f8fafc;
  font-size: 0.78rem;
  font-weight: 900;
  letter-spacing: 0.01em;
}

.toast-copy span {
  line-height: 1.25;
}

.toast-copy small {
  max-width: 300px;
  overflow: hidden;
  color: rgba(226, 232, 240, 0.78);
  font-size: 0.68rem;
  font-weight: 650;
  line-height: 1.24;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@keyframes versionSheen {
  0% { opacity: 0; transform: rotate(16deg) translateX(-10%); }
  24% { opacity: 1; }
  100% { opacity: 0; transform: rotate(16deg) translateX(320%); }
}

@keyframes versionNumberBump {
  0% { opacity: 0; transform: translateY(8px) scale(0.82); filter: blur(2px); }
  56% { opacity: 1; transform: translateY(-2px) scale(1.14); filter: blur(0); }
  100% { opacity: 1; transform: translateY(0) scale(1); filter: blur(0); }
}

@keyframes versionArrowPop {
  0% { opacity: 0; transform: translateX(-5px) scale(0.7); }
  60% { opacity: 1; transform: translateX(1px) scale(1.16); }
  100% { opacity: 1; transform: translateX(0) scale(1); }
}

@keyframes versionOrbSpin {
  to { transform: rotate(360deg); }
}

@keyframes versionCheckPop {
  0% { opacity: 0; transform: rotate(-25deg) scale(0.55); }
  72% { opacity: 1; transform: rotate(0deg) scale(1.18); }
  100% { opacity: 1; transform: rotate(0deg) scale(1); }
}

.admin-card {
  min-height: 66px;
  justify-content: space-between;
  padding: 10px 11px;
}

.admin-profile {
  display: flex;
  min-width: 0;
  align-items: center;
  gap: 12px;
}

.admin-avatar {
  display: flex;
  width: 37px;
  height: 37px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  border-radius: 999px;
  background: #edf7ec;
  color: #2d6d38;
}

.admin-avatar img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.admin-meta {
  display: flex;
  min-width: 0;
  flex-direction: column;
  gap: 2px;
}

.admin-meta span {
  max-width: 135px;
  overflow: hidden;
  color: #1c2a43;
  font-size: 0.73rem;
  font-weight: 800;
  line-height: 1.2;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.admin-meta strong {
  color: #2a8a2f;
  font-size: 0.62rem;
  font-weight: 800;
}

.logout-button {
  display: flex;
  height: 34px;
  width: 34px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: #68748a;
  transition: background 160ms ease, color 160ms ease;
}

.logout-button:hover {
  background: rgba(232, 63, 75, 0.09);
  color: #e83f4b;
}

.sidebar-sheen,
.sidebar-rings,
.sidebar-arc,
.sidebar-leaves {
  pointer-events: none;
  position: absolute;
}

.sidebar-sheen {
  z-index: 1;
  inset: 0;
  background:
    linear-gradient(104deg, rgba(255, 255, 255, 0.54) 0 19%, transparent 31%),
    radial-gradient(circle at 74% 4%, rgba(255, 255, 255, 0.86), transparent 8.8rem);
}

.sidebar-rings {
  border-radius: 999px;
  z-index: 1;
  opacity: 0.5;
}

.sidebar-rings-top {
  right: -6.3rem;
  top: -6.7rem;
  width: 19rem;
  height: 19rem;
  background: repeating-radial-gradient(circle, rgba(104, 163, 70, 0.13) 0 1px, transparent 1px 6px);
}

.sidebar-rings-mid {
  right: -9.7rem;
  top: 20.7rem;
  width: 25rem;
  height: 25rem;
  opacity: 0.42;
  background: repeating-radial-gradient(circle, rgba(88, 164, 65, 0.16) 0 1px, transparent 1px 5px);
}

.sidebar-rings-low {
  left: -8.7rem;
  bottom: -8.9rem;
  width: 19rem;
  height: 19rem;
  opacity: 0.28;
  background: repeating-radial-gradient(circle, rgba(68, 154, 81, 0.2) 0 1px, transparent 1px 7px);
}

.sidebar-arc {
  z-index: 1;
  right: -2.7rem;
  top: 22.2rem;
  width: 13rem;
  height: 18rem;
  border: 1px solid rgba(91, 168, 78, 0.18);
  border-left-color: transparent;
  border-bottom-color: transparent;
  border-radius: 50%;
  transform: rotate(20deg);
}

.sidebar-leaves {
  z-index: 1;
  left: 68px;
  bottom: 100px;
  width: 170px;
  height: 212px;
  opacity: 0.77;
}

.sidebar-leaves span {
  position: absolute;
  display: block;
  border-radius: 100% 0 100% 0;
  background: linear-gradient(145deg, rgba(117, 196, 122, 0.62), rgba(50, 168, 126, 0.22));
  transform-origin: 100% 100%;
}

.sidebar-leaves i {
  position: absolute;
  left: 51px;
  bottom: 23px;
  display: block;
  width: 142px;
  height: 142px;
  border-top: 1px solid rgba(255, 255, 255, 0.82);
  border-radius: 50%;
  transform: rotate(-27deg);
}

.sidebar-leaves span:nth-of-type(1) {
  left: 2px;
  bottom: 25px;
  width: 82px;
  height: 132px;
  background: linear-gradient(145deg, rgba(142, 210, 126, 0.72), rgba(74, 188, 139, 0.2));
  transform: rotate(-43deg);
}

.sidebar-leaves span:nth-of-type(2) {
  left: 56px;
  bottom: 72px;
  width: 92px;
  height: 158px;
  background: linear-gradient(145deg, rgba(114, 211, 160, 0.55), rgba(41, 174, 124, 0.18));
  transform: rotate(-27deg);
}

.sidebar-leaves span:nth-of-type(3) {
  left: 45px;
  bottom: 2px;
  width: 120px;
  height: 165px;
  background: linear-gradient(145deg, rgba(82, 181, 93, 0.52), rgba(31, 162, 132, 0.16));
  transform: rotate(-62deg);
}

.sidebar-leaves span:nth-of-type(4) {
  left: 116px;
  bottom: 34px;
  width: 102px;
  height: 136px;
  background: linear-gradient(145deg, rgba(39, 157, 91, 0.35), rgba(33, 171, 138, 0.11));
  transform: rotate(-84deg);
}

.income-main {
  position: relative;
  display: flex;
  min-width: 0;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  background:
    radial-gradient(circle at 42% -3%, rgba(142, 193, 83, 0.13), transparent 15rem),
    linear-gradient(180deg, #ffffff 0%, #fafbfc 100%);
}

.income-main::before {
  content: "";
  position: absolute;
  z-index: 0;
  top: 68px;
  left: min(28vw, 360px);
  width: 360px;
  height: 120px;
  opacity: 0.38;
  background:
    repeating-radial-gradient(ellipse at 50% 0%, rgba(126, 181, 92, 0.18) 0 1px, transparent 1px 5px);
  clip-path: ellipse(50% 45% at 50% 0%);
  pointer-events: none;
}

.app-header {
  position: sticky;
  top: 0;
  z-index: 18;
  display: flex;
  height: 64px;
  flex-shrink: 0;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid #dfe6ef;
  background: rgba(255, 255, 255, 0.9);
  padding: 0 30px;
  backdrop-filter: blur(14px);
}

.app-header h1 {
  margin: 0;
  color: #142641;
  font-size: 1.32rem;
  font-weight: 850;
  letter-spacing: -0.01em;
}

.header-title {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.header-title h1 {
  min-width: 0;
}

.internet-status {
  display: inline-flex;
  flex: 0 0 16px;
  color: #15803d;
}

.internet-status.is-offline {
  color: #dc2626;
}

.internet-status.is-pending {
  visibility: hidden;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 12px;
}

.talleres-topbar-action {
  position: relative;
  width: 40px;
  height: 40px;
  flex: 0 0 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(195, 219, 194, 0.96);
  border-radius: 13px;
  background: linear-gradient(145deg, rgba(242, 251, 239, 0.98), #ffffff);
  color: #35743b;
  box-shadow: 0 8px 18px rgba(35, 91, 45, 0.06);
  cursor: pointer;
  transition: transform 150ms ease, border-color 150ms ease, box-shadow 150ms ease, background 150ms ease;
}

.talleres-topbar-action:hover {
  border-color: rgba(86, 151, 71, 0.55);
  background: #fff;
  box-shadow: 0 12px 24px rgba(35, 91, 45, 0.12);
  transform: translateY(-1px);
}

.talleres-topbar-action:active {
  transform: translateY(0) scale(.96);
}

.talleres-topbar-glyph {
  width: 19px;
  height: 19px;
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 2px;
  padding: 1px;
}

.talleres-topbar-glyph i {
  display: block;
  border-radius: 3px;
}

.talleres-topbar-glyph i:nth-child(1) { background: #72b64f; border-radius: 5px 2px 2px; }
.talleres-topbar-glyph i:nth-child(2) { background: #33a57d; border-radius: 2px 5px 2px 2px; }
.talleres-topbar-glyph i:nth-child(3) { background: #2a8fa4; border-radius: 2px 2px 2px 5px; }
.talleres-topbar-glyph i:nth-child(4) { background: #e6a635; border-radius: 2px 2px 5px; }

.talleres-topbar-action.is-returning {
  animation: talleresTopbarReceive 680ms cubic-bezier(.22, .9, .24, 1) both;
}

@keyframes talleresTopbarReceive {
  0% { transform: scale(.84); box-shadow: 0 0 0 0 rgba(83, 151, 72, .34); }
  42% { transform: scale(1.12); box-shadow: 0 0 0 8px rgba(83, 151, 72, .11); }
  72% { transform: scale(.97); box-shadow: 0 0 0 4px rgba(83, 151, 72, .06); }
  100% { transform: scale(1); box-shadow: 0 8px 18px rgba(35, 91, 45, 0.06); }
}

.control-header-tools {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.control-topbar-plantel,
.header-icon-action {
  display: inline-flex;
  height: 40px;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(210, 225, 213, 0.9);
  border-radius: 13px;
  background: rgba(255, 255, 255, 0.92);
  color: #274057;
  box-shadow: 0 8px 18px rgba(22, 38, 65, 0.045);
}

.control-topbar-plantel {
  gap: 7px;
  min-width: 72px;
  padding: 0 12px;
  color: #276f34;
  font-size: 0.78rem;
  font-weight: 900;
  letter-spacing: 0.035em;
  text-transform: uppercase;
}

.control-topbar-plantel.empty {
  color: #68778a;
}

.header-icon-action {
  width: 40px;
  cursor: pointer;
  transition: transform 150ms ease, border-color 150ms ease, background 150ms ease, box-shadow 150ms ease, color 150ms ease;
}

.header-icon-action:hover:not(:disabled) {
  border-color: rgba(82, 143, 67, 0.5);
  background: #fff;
  color: #276f34;
  box-shadow: 0 12px 22px rgba(31, 76, 40, 0.09);
  transform: translateY(-1px);
}

.header-icon-action:disabled {
  cursor: not-allowed;
  color: #a5afbd;
  background: rgba(247, 249, 250, 0.88);
  box-shadow: none;
}

.header-icon-action-subtle {
  color: #657287;
  opacity: 0.82;
}

.aurora-runtime-controls {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.aurora-runtime-switch {
  display: inline-flex;
  align-items: stretch;
  padding: 3px;
  border: 1px solid #dce5e0;
  border-radius: 14px;
  background: #f4f7f5;
  box-shadow: inset 0 1px 2px rgba(32, 55, 43, 0.04);
}

.aurora-runtime-option {
  position: relative;
  display: inline-flex;
  min-height: 36px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  padding: 0 12px;
  color: #64716a;
  font: inherit;
  font-size: 0.78rem;
  font-weight: 820;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: background 150ms ease, color 150ms ease, box-shadow 150ms ease, transform 150ms ease;
}

.aurora-runtime-option:hover:not(.is-active):not(:disabled) {
  background: rgba(255, 255, 255, 0.68);
  color: #33483c;
}

.aurora-runtime-option:focus-visible {
  z-index: 1;
  outline: 3px solid rgba(77, 145, 87, 0.2);
  outline-offset: 2px;
}

.aurora-runtime-option.is-active {
  background: #edf7ef;
  color: #1f6632;
  box-shadow: 0 1px 3px rgba(35, 70, 47, 0.08), 0 0 0 1px rgba(91, 151, 106, 0.2);
  cursor: default;
}

.aurora-runtime-option.is-active::after {
  content: '';
  width: 5px;
  height: 5px;
  flex: 0 0 5px;
  border-radius: 999px;
  background: #3f8a51;
}

.aurora-runtime-option:disabled {
  cursor: wait;
  opacity: 0.64;
}

.aurora-runtime-label-compact {
  display: none;
}

.local-update-action {
  display: inline-flex;
  min-height: 42px;
  align-items: center;
  justify-content: center;
  gap: 7px;
  border: 1px solid #dbe4df;
  border-radius: 12px;
  background: #fff;
  padding: 0 13px;
  color: #52636d;
  font: inherit;
  font-size: 0.8rem;
  font-weight: 850;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease, color 150ms ease;
}

.local-update-action-label {
  line-height: 1;
}

.local-update-action-label-compact {
  display: none;
}

.local-update-action:hover:not(:disabled) {
  border-color: #92b79b;
  background: #f8fbf8;
  color: #245d33;
}

.local-update-action:focus-visible {
  outline: 3px solid rgba(77, 145, 87, 0.2);
  outline-offset: 2px;
}

.local-update-action.has-update {
  border-color: #9fc7a8;
  background: #f4faf5;
  color: #28633a;
}

.local-update-action.is-running,
.local-update-action:disabled {
  cursor: default;
  color: #65766d;
  background: #f8faf9;
}

.header-home-button {
  display: inline-flex;
  height: 46px;
  align-items: center;
  border: 1px solid #dfe6ef;
  border-radius: 15px;
  background: rgba(255, 255, 255, 0.88);
  color: #20304d;
  box-shadow: 0 10px 22px rgba(22, 38, 65, 0.04);
}

.ciclo-picker {
  position: relative;
  min-width: 206px;
}

.ciclo-picker-button {
  display: inline-flex;
  width: 100%;
  height: 50px;
  align-items: center;
  gap: 12px;
  border: 1px solid rgba(210, 225, 213, 0.92);
  border-radius: 16px;
  background:
    linear-gradient(180deg, rgba(255, 255, 255, 0.96), rgba(248, 252, 249, 0.9));
  color: #20304d;
  padding: 0 14px;
  cursor: pointer;
  text-align: left;
  box-shadow:
    0 12px 26px rgba(22, 38, 65, 0.06),
    inset 0 1px 0 rgba(255, 255, 255, 0.98);
  transition:
    transform 160ms ease,
    border-color 160ms ease,
    box-shadow 160ms ease,
    background 160ms ease;
}

.ciclo-picker-button:hover,
.ciclo-picker.open .ciclo-picker-button {
  border-color: rgba(111, 174, 79, 0.48);
  box-shadow:
    0 16px 30px rgba(31, 76, 40, 0.09),
    inset 0 1px 0 rgba(255, 255, 255, 0.98);
  transform: translateY(-1px);
}

.ciclo-picker-button:focus-visible {
  outline: 3px solid rgba(101, 167, 68, 0.18);
  outline-offset: 2px;
}

.ciclo-picker-icon {
  display: inline-grid;
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  place-items: center;
  border-radius: 12px;
  color: #2d7132;
  background: rgba(232, 246, 229, 0.92);
}

.ciclo-picker-current,
.ciclo-option-main {
  display: grid;
  min-width: 0;
  flex: 1;
  gap: 2px;
}

.ciclo-picker-current small,
.ciclo-option-main small {
  overflow: hidden;
  color: #667185;
  font-size: 0.68rem;
  font-weight: 850;
  line-height: 1.05;
  text-overflow: ellipsis;
  text-transform: uppercase;
  white-space: nowrap;
}

.ciclo-picker-current strong,
.ciclo-option-main strong {
  overflow: hidden;
  color: #1e2d49;
  font-size: 1rem;
  font-weight: 900;
  line-height: 1.05;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ciclo-picker-chevron {
  flex: 0 0 auto;
  color: #5d6d82;
  transition: transform 160ms ease;
}

.ciclo-picker.open .ciclo-picker-chevron {
  transform: rotate(180deg);
}

.ciclo-options {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  z-index: 60;
  display: grid;
  width: min(250px, calc(100vw - 36px));
  gap: 6px;
  border: 1px solid rgba(205, 222, 211, 0.96);
  border-radius: 18px;
  background: rgba(255, 255, 255, 0.98);
  padding: 8px;
  box-shadow: 0 24px 48px rgba(25, 45, 72, 0.16);
}

.ciclo-option {
  display: flex;
  width: 100%;
  align-items: center;
  gap: 10px;
  border: 0;
  border-radius: 13px;
  background: transparent;
  padding: 10px 9px;
  cursor: pointer;
  text-align: left;
  transition: background 140ms ease, transform 140ms ease;
}

.ciclo-option:hover,
.ciclo-option.selected {
  background: #f0faee;
}

.ciclo-option:hover {
  transform: translateY(-1px);
}

.ciclo-option-chip {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  padding: 5px 7px;
  color: #286d2b;
  background: #e9f7e7;
  font-size: 0.52rem;
  font-weight: 950;
  line-height: 1;
  text-transform: uppercase;
}

.header-home-button {
  width: 46px;
  justify-content: center;
  transition: transform 160ms ease, box-shadow 160ms ease;
}

.header-home-button:hover {
  transform: translateY(-1px);
  box-shadow: 0 14px 24px rgba(22, 38, 65, 0.08);
}

.header-home-button {
  border-color: transparent;
  background: linear-gradient(135deg, #78b854 0%, #4a8a42 100%);
  color: #fff;
}

.income-content {
  position: relative;
  z-index: 1;
  display: flex;
  min-height: 0;
  flex: 1;
  flex-direction: column;
  overflow: hidden;
  padding: 18px 30px 16px;
}

.income-content.income-content-dashboard,
.income-content.income-content-talleres-report,
.income-content.income-content-audit {
  overflow-x: hidden;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  scrollbar-gutter: stable;
}

.income-sidebar {
  flex: 0 0 auto;
}

@media (max-height: 920px) and (min-width: 1081px) {
  .app-header {
    height: 60px;
  }

  .income-content {
    padding-top: 14px;
    padding-bottom: 14px;
  }

  .sidebar-brand {
    padding-top: 32px;
    padding-bottom: 25px;
  }

  .sidebar-nav {
    gap: 7px;
  }

  .nav-item {
    min-height: 41px;
  }

  .sidebar-footer {
    gap: 13px;
    padding-bottom: 20px;
  }
}

@media (max-width: 1180px) {
  .income-sidebar {
    width: 238px;
  }

  .app-header,
  .income-content {
    padding-left: 28px;
    padding-right: 28px;
  }
}

@media (max-width: 860px) {
  .income-shell {
    overflow: auto;
  }

  .income-sidebar {
    width: 220px;
  }

  .app-header {
    gap: 16px;
  }

  .header-actions {
    gap: 10px;
  }

  .control-header-tools {
    gap: 6px;
  }

  .control-topbar-plantel {
    min-width: 48px;
    padding: 0 10px;
  }

  .control-topbar-plantel svg {
    display: none;
  }

  .header-icon-action {
    width: 38px;
    height: 38px;
  }

  .aurora-runtime-switch {
    padding: 2px;
  }

  .aurora-runtime-option {
    min-height: 36px;
    padding-inline: 9px;
    font-size: 0.73rem;
  }

  .aurora-runtime-label-full {
    display: none;
  }

  .aurora-runtime-label-compact {
    display: inline;
  }

  .ciclo-picker {
    min-width: 158px;
  }

  .ciclo-picker-button {
    height: 40px;
    padding-inline: 10px;
  }

  .ciclo-picker-icon {
    width: 26px;
    height: 26px;
  }
}


/* fixed-artboard sidebar scaling: preserve the same sidebar composition under OS/browser scaling. */
.sidebar-design-canvas .sidebar-brand {
  padding: 38px 24px 31px;
  text-align: center;
}

.sidebar-design-canvas .sidebar-logo {
  max-height: 48px;
  max-width: 106px;
  margin: 0 auto 14px;
}

.sidebar-design-canvas .sidebar-nav {
  display: flex;
  flex: 1 1 auto;
  grid-template-columns: none;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  padding: 2px 18px 14px;
}

.sidebar-design-canvas .nav-item {
  min-height: 43px;
  gap: 13px;
  border-radius: 12px;
  padding: 0 17px;
  font-size: 0.9rem;
}

.sidebar-design-canvas .sidebar-footer {
  gap: 15px;
  padding: 0 20px 23px;
}

.sidebar-design-canvas .plantel-select {
  height: auto;
  min-height: 42px;
}

.sidebar-design-canvas .admin-card {
  min-height: 66px;
}

.sidebar-design-canvas .sidebar-sheen,
.sidebar-design-canvas .sidebar-rings,
.sidebar-design-canvas .sidebar-arc,
.sidebar-design-canvas .sidebar-leaves {
  display: block;
}

/* Premium desktop shell: lighter navigation for a 1280x800 effective viewport. */
.income-shell,
.income-shell * {
  letter-spacing: 0;
}

.income-shell {
  background: linear-gradient(180deg, #fbfcfe 0%, #f5f8fb 100%);
}

.income-sidebar {
  border-width: 0 1px 0 0;
  border-color: rgba(215, 226, 220, 0.9);
  border-radius: 0 24px 24px 0;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.97), rgba(248,252,248,0.94)),
    radial-gradient(circle at 75% 10%, rgba(142, 193, 83, 0.12), transparent 160px);
  box-shadow: 10px 0 32px rgba(15, 23, 42, 0.045);
}

.income-sidebar::before,
.income-sidebar::after,
.sidebar-sheen,
.sidebar-rings,
.sidebar-arc,
.sidebar-leaves {
  opacity: 0.18;
}

.sidebar-design-canvas .sidebar-brand {
  padding: 28px 22px 24px;
}

.sidebar-design-canvas .sidebar-logo {
  max-height: 46px;
  max-width: 108px;
  margin-bottom: 12px;
}

.sidebar-design-canvas .sidebar-system-logo {
  width: min(100%, 194px);
  margin-bottom: 10px;
}

.sidebar-design-canvas .sidebar-brand h2 {
  color: #2e6f3d;
  font-size: 0.72rem;
  letter-spacing: 0;
}

.sidebar-design-canvas .sidebar-nav {
  gap: 7px;
  padding: 2px 16px 12px;
}

.sidebar-design-canvas .nav-item {
  min-height: 44px;
  gap: 12px;
  border-radius: 13px;
  padding: 0 15px;
  font-size: 0.92rem;
  font-weight: 700;
}

.sidebar-design-canvas .nav-item svg {
  width: 21px;
  height: 21px;
}

.sidebar-design-canvas .sidebar-footer {
  gap: 12px;
  padding: 0 16px 20px;
}

.sidebar-design-canvas .plantel-select {
  height: auto;
  min-height: 48px;
  border-radius: 13px;
}

.sidebar-design-canvas .admin-card {
  min-height: 62px;
  border-radius: 14px;
  padding: 10px 11px;
}

.app-header {
  height: 70px;
  padding: 0 28px;
  border-bottom-color: #e6edf5;
  background: rgba(255, 255, 255, 0.94);
}

.app-header h1 {
  font-size: 1.55rem;
  line-height: 1;
}

.income-main::before {
  opacity: 0.16;
}

.income-content {
  padding: 16px 24px 18px;
}

@media (max-height: 840px) and (min-width: 1081px) {
  .income-content {
    padding-top: 10px;
    padding-bottom: 10px;
  }
}




.impersonation-banner {
  position: fixed;
  z-index: 10020;
  top: 12px;
  left: 50%;
  width: min(680px, calc(100vw - 32px));
  min-height: 48px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 10px 8px 12px;
  border: 1px solid #93c5fd;
  border-radius: 16px;
  background: rgba(239, 246, 255, .97);
  color: #183153;
  box-shadow: 0 18px 46px rgba(30, 64, 175, .22);
  backdrop-filter: blur(14px);
  transform: translateX(-50%);
}

.impersonation-banner-icon {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 11px;
  color: #fff;
  background: #2563eb;
}

.impersonation-banner-copy {
  min-width: 0;
  flex: 1;
}

.impersonation-banner-copy strong,
.impersonation-banner-copy small {
  display: block;
}

.impersonation-banner-copy strong {
  overflow: hidden;
  color: #173b78;
  font-size: 12px;
  font-weight: 950;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.impersonation-banner-copy small {
  margin-top: 2px;
  color: #55709c;
  font-size: 10px;
  font-weight: 750;
}

.impersonation-banner button {
  min-height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  padding: 0 12px;
  border: 1px solid #1d4ed8;
  border-radius: 11px;
  color: #fff;
  background: #1d4ed8;
  font-size: 11px;
  font-weight: 900;
  cursor: pointer;
}

.impersonation-banner button:disabled {
  opacity: .6;
  cursor: wait;
}

.income-shell.is-impersonating .app-header {
  padding-top: 58px;
  height: 122px;
}

@media (max-width: 720px) {
  .impersonation-banner {
    align-items: flex-start;
    flex-wrap: wrap;
  }

  .impersonation-banner button {
    width: 100%;
  }

  .income-shell.is-impersonating .app-header {
    padding-top: 98px;
    height: 162px;
  }
}
/* Premium mobile shell: the desktop sidebar becomes a thumb-friendly bottom action rail. */
@media (max-width: 820px) {
  .income-shell {
    position: relative;
    box-sizing: border-box;
    height: 100dvh;
    min-width: 0;
    overflow: hidden;
    padding-bottom: calc(78px + env(safe-area-inset-bottom));
    background: linear-gradient(180deg, #fbfcfe 0%, #f4f8fb 100%);
  }

  .income-main {
    width: 100%;
    min-width: 0;
    height: 100%;
    min-height: 0;
    overflow: hidden;
  }

  .income-content {
    min-width: 0;
    padding: 10px 10px 8px;
    overflow: hidden;
  }


  .income-content.income-content-dashboard,
  .income-content.income-content-talleres-report,
  .income-content.income-content-audit {
    overflow-x: hidden;
    overflow-y: auto;
    overscroll-behavior-y: contain;
    -webkit-overflow-scrolling: touch;
  }

  .app-header {
    height: 58px;
    min-height: 58px;
    gap: 10px;
    padding: 0 10px;
    border-bottom-color: rgba(222, 231, 240, 0.9);
    background: rgba(255, 255, 255, 0.96);
  }

  .app-header h1 {
    max-width: 34vw;
    overflow: hidden;
    font-size: 1.02rem;
    line-height: 1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .header-actions {
    min-width: 0;
    gap: 6px;
  }

  .control-header-tools {
    gap: 5px;
  }

  .control-topbar-plantel,
  .header-icon-action {
    height: 38px;
    border-radius: 13px;
  }

  .control-topbar-plantel {
    min-width: 42px;
    padding: 0 9px;
    font-size: 0.72rem;
  }

  .control-topbar-plantel svg {
    display: none;
  }

  .header-icon-action {
    width: 38px;
  }

  .talleres-topbar-action {
    width: 38px;
    height: 38px;
    flex-basis: 38px;
    border-radius: 13px;
  }

  .ciclo-picker {
    min-width: 112px;
  }

  .ciclo-picker-button {
    height: 38px;
    gap: 6px;
    border-radius: 13px;
    padding: 0 8px;
  }

  .ciclo-picker-icon {
    display: none;
  }

  .ciclo-picker-current small {
    font-size: 0.56rem;
  }

  .ciclo-picker-current strong {
    font-size: 0.74rem;
  }

  .ciclo-options {
    position: fixed;
    top: 64px;
    right: 10px;
    width: min(280px, calc(100vw - 20px));
  }

  .income-sidebar,
  .income-shell.sidebar-collapsed .income-sidebar {
    position: fixed;
    z-index: 90;
    right: max(10px, env(safe-area-inset-right));
    bottom: max(8px, env(safe-area-inset-bottom));
    left: max(10px, env(safe-area-inset-left));
    width: auto !important;
    height: 66px;
    flex-basis: auto !important;
    border: 1px solid rgba(205, 222, 211, 0.94);
    border-radius: 24px;
    background:
      linear-gradient(180deg, rgba(255, 255, 255, 0.98), rgba(247, 252, 248, 0.96)),
      radial-gradient(circle at 8% 0%, rgba(142, 193, 83, 0.14), transparent 140px);
    box-shadow:
      0 18px 44px rgba(15, 23, 42, 0.16),
      inset 0 1px 0 rgba(255, 255, 255, 0.95);
    overflow: visible;
  }

  .sidebar-collapse-button {
    display: none;
  }

  .income-sidebar::before,
  .income-sidebar::after,
  .sidebar-sheen,
  .sidebar-rings,
  .sidebar-arc,
  .sidebar-leaves,
  .sidebar-brand {
    display: none !important;
  }

  .sidebar-scale-shell,
  .income-shell.sidebar-collapsed .sidebar-scale-shell {
    width: 100%;
    height: 100%;
    overflow: visible;
  }

  .sidebar-design-canvas,
  .income-shell.sidebar-collapsed .sidebar-design-canvas {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    width: 100% !important;
    min-width: 0 !important;
    height: 100% !important;
    padding: 7px;
    overflow: visible;
    transform: none !important;
  }

  .sidebar-design-canvas .sidebar-footer,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-footer {
    display: flex !important;
    grid-column: 1;
    grid-row: 1;
    width: auto;
    min-width: 0;
    gap: 0;
    padding: 0 7px 0 0;
  }

  .sidebar-design-canvas .sidebar-footer > :not(.plantel-block) {
    display: none !important;
  }

  .sidebar-design-canvas .plantel-block {
    width: 92px;
    min-width: 0;
  }

  .sidebar-design-canvas .plantel-block label,
  .sidebar-design-canvas .plantel-current small,
  .sidebar-design-canvas .plantel-select-button svg:last-child {
    display: none;
  }

  .sidebar-design-canvas .plantel-select,
  .sidebar-design-canvas .plantel-select-button {
    width: 100%;
    height: 50px;
    min-height: 50px;
    gap: 6px;
    padding: 0 8px;
    border-radius: 18px;
    background: linear-gradient(180deg, #effbea, #fff);
    color: #2a7731;
    box-shadow: inset 0 1px 0 rgba(255,255,255,.95);
  }

  .sidebar-design-canvas .plantel-select svg:first-child {
    width: 17px;
    height: 17px;
  }

  .plantel-label-full {
    display: none;
  }

  .plantel-label-compact {
    display: inline;
  }

  .sidebar-design-canvas .plantel-current strong {
    max-width: 48px;
    overflow: hidden;
    color: #1e6b23;
    font-size: .68rem;
    font-weight: 950;
    line-height: 1;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .plantel-options {
    position: fixed;
    z-index: 120;
    right: max(10px, env(safe-area-inset-right));
    bottom: calc(86px + env(safe-area-inset-bottom));
    left: max(10px, env(safe-area-inset-left));
    width: auto;
    max-height: min(64dvh, 420px);
    overflow-y: auto;
    border-radius: 22px;
    box-shadow: 0 24px 54px rgba(15, 23, 42, 0.22);
  }

  .sidebar-design-canvas .sidebar-nav,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-nav {
    display: flex;
    grid-column: 2;
    grid-row: 1;
    width: 100%;
    min-width: 0;
    height: 100%;
    flex: 1 1 auto;
    flex-direction: row;
    align-items: center;
    gap: 7px;
    overflow-x: auto;
    overflow-y: hidden;
    padding: 0;
    scrollbar-width: none;
  }

  .sidebar-design-canvas .sidebar-nav::-webkit-scrollbar {
    display: none;
  }

  .sidebar-design-canvas .nav-item,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item {
    display: inline-flex;
    min-width: 58px;
    width: auto;
    height: 50px;
    min-height: 50px;
    flex: 0 0 auto;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    border: 1px solid transparent;
    border-radius: 18px;
    padding: 0 8px;
    background: rgba(255, 255, 255, 0.52);
    color: #42516a;
    font-size: 0.58rem;
    font-weight: 850;
    line-height: 1;
    text-align: center;
    transform: none;
  }

  .sidebar-design-canvas .nav-item svg,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item svg {
    width: 19px;
    height: 19px;
  }

  .sidebar-design-canvas .nav-item .nav-label,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item .nav-label {
    display: block;
    max-width: 64px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sidebar-design-canvas .nav-item.router-link-active,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item.router-link-active {
    border-color: rgba(85, 158, 72, 0.3);
    background: linear-gradient(180deg, #effbea, #fff);
    color: #1e6b23;
    box-shadow: 0 10px 22px rgba(31, 76, 40, 0.1);
  }

  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item.router-link-active::before {
    display: none;
  }

  .fixed.bottom-6.right-6 {
    right: 10px;
    bottom: calc(86px + env(safe-area-inset-bottom));
    left: 10px;
  }
}

@media (max-width: 430px) {
  .app-header h1 {
    max-width: 24vw;
  }

  .aurora-runtime-switch {
    padding: 2px;
    border-radius: 12px;
  }

  .aurora-runtime-option {
    min-height: 34px;
    gap: 5px;
    padding-inline: 8px;
    font-size: 0.7rem;
  }

  .aurora-runtime-label-full {
    display: none;
  }

  .aurora-runtime-label-compact {
    display: inline;
  }

  .local-update-action {
    min-height: 38px;
    gap: 6px;
    padding-inline: 9px;
    font-size: 0.72rem;
  }

  .local-update-action-label-full {
    display: none;
  }

  .local-update-action-label-compact {
    display: inline;
  }

  .control-header-tools .header-icon-action-subtle {
    display: none;
  }

  .sidebar-design-canvas .plantel-block {
    width: 82px;
  }

  .sidebar-design-canvas .nav-item,
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item {
    min-width: 54px;
    padding-inline: 7px;
  }
}


/* Readable desktop navigation: brand, flexible route list, then compact context. */
@media (min-width: 761px) {
  .income-sidebar { border-radius: 0; background: linear-gradient(180deg, #fff, #f5faf4); box-shadow: none; }
  .sidebar-design-canvas { min-height: 0; will-change: auto; }
  .sidebar-design-canvas .sidebar-brand { display: flex; align-items: center; gap: 9px; min-height: 86px; flex: 0 0 auto; padding: 16px 12px; }
  .sidebar-design-canvas .sidebar-logo { width: 72px; max-height: 54px; margin: 0; flex: 0 0 auto; }
  .sidebar-design-canvas .sidebar-system-logo { width: 112px; margin: 0; }
  .sidebar-design-canvas .sidebar-nav { min-height: 0; flex: 1 1 0; gap: 3px; padding: 4px 10px 10px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
  .sidebar-design-canvas .nav-item { min-height: 38px; flex: 0 0 auto; gap: 10px; padding: 8px 10px; border-radius: 8px; font-size: 13px; font-weight: 500; line-height: 1.3; box-shadow: none; transform: none; }
  .sidebar-design-canvas .nav-item svg { width: 18px; height: 18px; flex: 0 0 auto; }
  .sidebar-design-canvas .nav-item.router-link-active { background: #edf3e6; color: var(--brand-iecs-secondary); font-weight: 600; box-shadow: inset 3px 0 var(--brand-iecs); }
  .sidebar-design-canvas .sidebar-footer { flex: 0 0 auto; gap: 6px; padding: 10px; border-top: 1px solid #e2eae2; }
  .sidebar-design-canvas .plantel-block > label { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); }
  .sidebar-design-canvas .plantel-select { min-height: 44px; padding: 7px 9px; gap: 7px; border-radius: 8px; box-shadow: none; }
  .sidebar-design-canvas .plantel-current strong { font-size: 12px; font-weight: 600; }
  .sidebar-design-canvas .plantel-current small { font-size: 11px; font-weight: 500; }
  .sidebar-design-canvas .system-version-card { grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: 2px 7px; padding: 5px 8px; border: 0; border-radius: 6px; box-shadow: none; background: transparent; }
  .sidebar-design-canvas .system-version-card > span { font-size: 12px; font-weight: 400; letter-spacing: 0; text-transform: none; }
  .sidebar-design-canvas .system-version-card > strong { font-size: 12px; font-weight: 600; }
  .sidebar-design-canvas .system-version-card > small { grid-column: 1 / -1; font-size: 11px; font-weight: 400; }
  .sidebar-design-canvas .admin-card { min-height: 46px; padding: 6px 8px; border: 0; border-radius: 8px; background: transparent; box-shadow: none; }
  .sidebar-design-canvas .admin-profile { gap: 8px; }
  .sidebar-design-canvas .admin-avatar { width: 30px; height: 30px; }
  .sidebar-design-canvas .admin-meta span { font-size: 12px; font-weight: 500; }
  .sidebar-design-canvas .admin-meta strong { font-size: 11px; font-weight: 500; }
  .sidebar-design-canvas .sidebar-footer :deep(.students-cache-sync) { min-height: 28px; padding-block: 4px; box-shadow: none; }
  .income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-brand { min-height: 86px; padding: 18px 0; }
  .income-shell.sidebar-collapsed .sidebar-design-canvas .sidebar-nav { min-height: 0; overflow-y: auto; padding-inline: 10px; gap: 5px; }
  .income-shell.sidebar-collapsed .sidebar-design-canvas .nav-item { min-height: 40px; height: 40px; width: 44px; min-width: 44px; border-radius: 9px; }
}
/* Mis CFDI uses a calendar year. Keep both system options and the title reachable. */
@media (max-width: 520px) {
  .cfdi-header .header-title { flex-shrink: 0; }
  .cfdi-header .aurora-runtime-option { width: 38px; padding: 0; }
  .cfdi-header .aurora-runtime-label,
  .cfdi-header .local-update-action-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
}
</style>
