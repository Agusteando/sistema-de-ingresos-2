<template>
  <div
    v-if="detailsExpanded"
    ref="detailsPlaceholder"
    class="student-detail-shell-placeholder"
    aria-hidden="true"
  ></div>
  <Teleport to="body" :disabled="!detailsExpanded">
    <div
      ref="detailsShell"
      :class="[
        'student-details-shell',
        {
          'student-details-shell--expanded': detailsExpanded,
          'is-detail-transitioning': detailTransitioning,
        },
      ]"
      :aria-expanded="detailsExpanded"
      :style="detailShellRootStyle"
      @keydown.esc.stop="setDetailsExpanded(false)"
    >
      <div
        :class="[
          'detail-expand-rail',
          { 'detail-expand-rail--expanded': detailsExpanded },
        ]"
      >
        <button
          class="detail-expand-zone"
          type="button"
          :aria-label="
            detailsExpanded
              ? 'Contraer panel del estado de cuenta'
              : 'Ampliar panel del estado de cuenta'
          "
          :aria-expanded="detailsExpanded"
          :title="
            detailsExpanded ? 'Contraer panel' : 'Ampliar estado de cuenta'
          "
          @click.stop="toggleDetailsExpanded"
        >
          <span class="detail-expand-preview" aria-hidden="true">
            <LucideMinimize2 v-if="detailsExpanded" :size="14" />
            <LucideMaximize2 v-else :size="14" />
          </span>
          <span class="detail-expand-copy">{{
            detailsExpanded ? "Contraer vista" : "Ampliar estado de cuenta"
          }}</span>
        </button>
        <button
          v-if="detailsExpanded"
          class="detail-shell-close"
          type="button"
          aria-label="Cerrar vista ampliada"
          title="Cerrar vista ampliada"
          @click.stop="setDetailsExpanded(false)"
        >
          <LucideX :size="18" />
        </button>
      </div>
      <section
        ref="accountCard"
        :class="[
          'account-card',
          {
            'account-card--embedded': !detailsExpanded,
            'account-card--workspace': detailsExpanded,
            'account-card--invoices': detailsExpanded && accountViewMode === 'invoices',
            'is-account-transitioning': detailTransitioning,
            'is-account-refreshing': isAccountRefreshing,
            'is-account-stale':
              accountStateSyncState.status === 'failed' &&
              accountStateSyncState.hasCache,
          },
        ]"
        role="region"
        aria-label="Estado de cuenta"
        :aria-expanded="detailsExpanded"
        :style="studentPresentationStyle(student)"
      >
        <UiGroupIcon
          v-if="!detailsExpanded"
          class="account-card-watermark"
          :class="{ 'is-missing-group': studentMissingGroup(student) }"
          :label="studentGroupLabel(student)"
          :missing="studentMissingGroup(student)"
        />

        <section
          v-if="!detailsExpanded"
          class="account-student-composition"
          :class="{
            inactive: student.estatus !== 'Activo',
            unenrolled: !isEnrolled,
          }"
          aria-label="Alumno seleccionado"
        >
          <UiGroupIcon
            class="account-student-watermark"
            :class="{ 'is-missing-group': studentMissingGroup(student) }"
            :label="studentGroupLabel(student)"
            :missing="studentMissingGroup(student)"
          />
          <div class="profile-main">
            <div class="profile-identity">
              <StudentAccountPhotoCard
                :student="student"
                :photo-url="photoUrl || ''"
                :photo-loading="photoLoading"
              />

              <div class="profile-copy">
                <h2 :title="student.nombreCompleto">
                  <span
                    v-if="student.estatus !== 'Activo'"
                    class="state-badge red"
                    >BAJA</span
                  >
                  <span v-else-if="!isEnrolled" class="state-badge orange"
                    >NO INSCRITO</span
                  >
                  <span
                    :class="
                      student.estatus !== 'Activo'
                        ? 'line-through decoration-red-400/50'
                        : ''
                    "
                    >{{ student.nombreCompleto }}</span
                  >
                </h2>
                <p>
                  <span class="student-code">{{ student.matricula }}</span>

                  <i></i>
                  {{ resolvedNivelLabel }} · {{ gradeVisualTitle(student) }} ·
                  {{ studentGroupInlineLabel(student) }}
                  <template v-if="student.matriculaAnterior">
                    <i></i>
                    Ant. {{ student.matriculaAnterior }}
                  </template>
                  <template v-if="student.matriculaSiguiente">
                    <i></i>
                    Sig. {{ student.matriculaSiguiente }}
                  </template>
                  <em v-if="student.estatus !== 'Activo'"
                    >(Motivo: {{ student.estatus }})</em
                  >
                </p>
                <div class="tipo-ingreso-row">
                  <span v-if="isEnrolled && student.estatus === 'Activo'" class="tipo-ingreso-badge inscrito">
                    <LucideShieldCheck :size="12" :stroke-width="2.4" />
                    Inscrito
                  </span>
                  <span
                    :class="['tipo-ingreso-badge', resolvedTipoIngreso.value]"
                    :title="`${resolvedTipoIngresoLabel} en ${selectedCicloLabel}`"
                  >
                    <LucideBuilding2
                      v-if="resolvedTipoIngreso.value === 'interno'"
                      :size="12"
                      :stroke-width="2.4"
                    />
                    <LucideGlobe2 v-else :size="12" :stroke-width="2.4" />
                    {{ resolvedTipoIngresoLabel }}
                  </span>
                  <span v-if="daycareUnitLabel" class="tipo-ingreso-badge inscrito" :title="'Origen guardería: ' + daycareUnitLabel">
                    <LucideBuilding2 :size="12" :stroke-width="2.4" />
                    Guardería · {{ daycareHistory?.unidades?.[0]?.nombre }}{{ daycareHistory?.unidades?.length > 1 ? ' +' + (daycareHistory.unidades.length - 1) : '' }}
                  </span>
                  <span
                    v-for="servicio in serviciosTags.slice(0, 5)"
                    :key="`service-inline-${servicio.clave}`"
                    class="student-service-mini"
                    :title="servicio.nombre"
                  >
                    <TallerServicioArtwork :catalog-key="servicio.clave || servicio.nombre" :size="22" />
                    {{ servicio.nombre }}
                  </span>
                  <button
                    :class="[
                      'student-service-mini',
                      'student-service-mini--add',
                      { active: accountViewMode === 'services' },
                    ]"
                    type="button"
                    :title="accountViewMode === 'services' ? 'Volver a Estado de Cuenta' : 'Talleres y servicios'"
                    @click="toggleServiciosView"
                  >
                    <LucideFileText v-if="accountViewMode === 'services'" :size="12" />
                    <LucidePlus v-else :size="12" />
                    {{ accountViewMode === 'services' ? 'Estado' : (serviciosTags.length ? 'Gestionar' : 'Agregar taller') }}
                  </button>
                </div>
                <div
                  v-if="student.customSections?.length"
                  class="detail-section-badges"
                >
                  <b
                    v-for="section in student.customSections"
                    :key="`detail-section-${student.matricula}-${section.id}`"
                    >{{ section.name }}</b
                  >
                </div>
              </div>
            </div>

            <div class="profile-financial-summary" :class="{ 'is-invoice': accountViewMode === 'invoices' }" :aria-label="accountViewMode === 'invoices' ? 'Total facturado' : 'Saldo pendiente'">
            <strong>${{ format(accountViewMode === 'invoices' ? studentInvoiceTotal : accountDebtTotal) }}</strong>
            <span>{{ accountViewMode === 'invoices' ? 'Facturado' : 'Saldo pendiente' }}</span>
          </div>
          <div class="profile-top-actions">
              <button
                class="plain-icon-button"
                @click="$emit('close')"
                title="Cerrar detalles"
              >
                <LucideX :size="20" />
              </button>
            </div>
          </div>

          <div
            class="profile-actions profile-toolbar"
            :class="{ 'has-selection': selectedDebts.length }"
            role="toolbar"
            aria-label="Acciones del alumno"
          >
            <button
              class="profile-action-button profile-action-button--primary profile-action-button--document-primary"
              title="Agregar documento"
              @click="showDocModal = true"
            >
              <LucideFilePlus :size="15" />
              <span class="profile-action-label">Agregar documento</span>
            </button>
            <button
              v-if="selectedDebts.length"
              class="profile-action-button profile-action-button--pay-compact"
              title="Pagar conceptos seleccionados"
              :disabled="!selectedDebts.length"
              @click="showPaymentModal = true"
            >
              <LucideCreditCard :size="15" />
              <span class="profile-action-label">Pagar</span>
              <span v-if="selectedDebts.length" class="profile-action-count">{{ selectedDebts.length }}</span>
            </button>
            <button
              v-if="canDepurarAsAdmin && selectedDebts.length === 1"
              type="button"
              class="profile-action-button profile-action-button--depuration"
              :disabled="!canDepurarDebt(selectedDebts[0])"
              :title="canDepurarDebt(selectedDebts[0])
                ? 'Depurar saldo del mes seleccionado'
                : 'Disponible únicamente con pago parcial, saldo pendiente e importe final definido'"
              @click="requestDepuracion(selectedDebts[0])"
            >
              <LucideShieldCheck :size="15" />
              <span class="profile-action-label">Depurar</span>
            </button>
            <button
              class="profile-action-button profile-action-button--receipt-compact"
              :class="{ 'has-selection': selectedReceiptCount > 0 }"
              type="button"
              :title="selectedReceiptCount
                ? `Descargar ${selectedReceiptCount} pago${selectedReceiptCount === 1 ? '' : 's'} seleccionado${selectedReceiptCount === 1 ? '' : 's'}`
                : 'Ver recibos y pagos individuales'"
              :disabled="!receiptablePaymentCount"
              @click="selectedReceiptCount ? downloadSelectedPayments() : openReceiptsWorkspace()"
            >
              <LucideDownload v-if="selectedReceiptCount" :size="15" />
              <LucideReceiptText v-else :size="15" />
              <span class="profile-action-label">Recibos</span>
              <span v-if="selectedReceiptCount || receiptablePaymentCount" class="profile-action-count">
                {{ selectedReceiptCount || receiptablePaymentCount }}
              </span>
            </button>
            <button
              class="profile-action-button"
              v-if="selectedDebts.length"
              title="Facturar conceptos seleccionados"
              :disabled="!selectedDebts.length"
              @click="showInvoiceModal = true"
            >
              <LucideFileText :size="15" />
              <span class="profile-action-label">Facturar</span>
            </button>
            <button
              class="profile-action-button profile-action-button--menu"
              type="button"
              aria-label="Más acciones"
              title="Más acciones"
              @click="showStudentActionsMenu"
            >
              <LucideMoreVertical :size="15" />
              <span class="profile-action-label">Más</span>
              <LucideChevronDown class="profile-action-caret" :size="14" />
            </button>
          </div>

          <section
            v-if="siblings.length"
            class="account-family-strip"
            aria-label="Familia y hermanos"
          >
            <div class="account-family-header">
              <h4>Familia / Hermanos</h4>
              <small>Control Escolar</small>
            </div>
            <div class="account-family-list">
              <button
                v-for="sib in siblings"
                :key="sib.matricula"
                @click="$emit('switch-student', sib.matricula)"
              >
                <LucideUsers :size="13" /> {{ sib.nombreCompleto }} ({{
                  sib.grado
                }})
              </button>
            </div>
          </section>
        </section>

        <div class="account-header" :class="{ 'account-header--ledger': !detailsExpanded && accountViewMode !== 'services' }">
          <div class="account-title-area">
            <div class="account-title-copy">
              <div class="account-title-row">
                <h3>{{ accountWorkspaceTitle }}</h3>
                <span
                  :class="[
                    'account-sync-indicator',
                    accountStateSyncState.status,
                    { 'is-hidden': !accountSyncVisible },
                  ]"
                  :title="accountStateSyncState.message"
                  :aria-hidden="!accountSyncVisible"
                  aria-live="polite"
                  role="button"
                  :tabindex="accountSyncVisible ? 0 : -1"
                  @click.stop="openFinancialSyncDiagnostics"
                  @keydown.enter.prevent="openFinancialSyncDiagnostics"
                  @keydown.space.prevent="openFinancialSyncDiagnostics"
                >
                  <i aria-hidden="true"></i>
                  <span class="account-sync-label">{{ accountSyncLabel }}</span>
                </span>
                <button
                  class="account-expediente-button"
                  type="button"
                  :class="{ complete: accountExpedienteProgress.complete }"
                  :title="accountExpedienteTitle"
                  @click.stop="emit('open-operator-info', accountOverlaySource)"
                >
                  <LucideShieldCheck :size="13" />
                  <span class="account-expediente-label">Expediente</span>
                  <span class="account-expediente-short">Exp.</span>
                  {{ accountExpedienteProgress.progress }}%
                </button>
              </div>
            </div>
          </div>

          <div v-if="detailsExpanded" class="account-expanded-student">
            <StudentAccountPhotoCard
              :student="student"
              :photo-url="photoUrl || ''"
              :photo-loading="photoLoading"
            />
            <div class="account-expanded-student-copy">
              <strong>{{ student.nombreCompleto }}</strong>
              <p>
                <span class="student-code">{{ student.matricula }}</span>
                <i></i>
                {{ resolvedNivelLabel }} · {{ gradeVisualTitle(student) }} ·
                {{ studentGroupInlineLabel(student) }}
              </p>
              <div
                v-if="accountMetaItems.length"
                class="account-student-meta"
                aria-label="Datos complementarios del alumno"
              >
                <span v-for="item in accountMetaItems" :key="item.label">
                  <small>{{ item.label }}</small
                  >{{ item.value }}
                </span>
              </div>
            </div>
            <span
              :class="['tipo-ingreso-badge', resolvedTipoIngreso.value]"
              :title="`${resolvedTipoIngresoLabel} en ${selectedCicloLabel}`"
            >
              <LucideBuilding2
                v-if="resolvedTipoIngreso.value === 'interno'"
                :size="12"
                :stroke-width="2.4"
              />
              <LucideGlobe2 v-else :size="12" :stroke-width="2.4" />
              {{ resolvedTipoIngresoLabel }}
            </span>
          </div>

          <template v-else>
            <template v-if="accountViewMode !== 'services'">
              <nav class="account-view-tabs" aria-label="Vistas del estado de cuenta">
                <button type="button" :class="{ active: accountViewMode === 'classic' }" @click="setAccountView('classic')">
                  <LucideFileText :size="14" /> Documentos
                </button>
                <button type="button" :class="{ active: accountViewMode === 'timeline' }" @click="setAccountView('timeline')">
                  <LucideHistory :size="14" /> Pagos
                  <span v-if="receiptablePaymentCount">{{ receiptablePaymentCount }}</span>
                </button>
                <button type="button" :class="{ active: accountViewMode === 'invoices' }" @click="setAccountView('invoices')">
                  <LucideReceiptText :size="14" /> Facturas
                  <span v-if="studentInvoiceCount">{{ studentInvoiceCount }}</span>
                </button>
              </nav>
              <label class="account-search-control">
                <LucideSearch :size="15" aria-hidden="true" />
                <input v-model="accountSearchValue" type="search" :placeholder="accountSearchPlaceholder" />
              </label>
              <div class="account-totals">
                <span>
                  <small>{{ accountViewMode === 'invoices' ? 'Facturado' : 'Deuda' }}</small>
                  <b>${{ format(accountViewMode === 'invoices' ? studentInvoiceTotal : accountDebtTotal) }}</b>
                </span>
              </div>
            </template>
            <button
              v-else
              type="button"
              class="account-view-toggle active"
              aria-label="Volver a Estado de Cuenta"
              title="Volver a Estado de Cuenta"
              @click="toggleServiciosView"
            >
              <LucideFileText :size="15" aria-hidden="true" />
            </button>
          </template>
        </div>

        <div
          v-if="detailsExpanded && !['services', 'invoices'].includes(accountViewMode)"
          class="account-summary-grid"
          aria-label="Resumen del estado de cuenta"
        >
          <article
            v-for="metric in accountSummaryMetrics"
            :key="metric.label"
            :class="[
              'account-summary-card',
              `account-summary-card--${metric.tone}`,
            ]"
          >
            <span>{{ metric.label }}</span>
            <strong>{{ metric.value }}</strong>
          </article>
        </div>

        <div v-if="detailsExpanded && accountViewMode !== 'services'" class="account-expanded-controls">
          <nav class="account-view-tabs account-view-tabs--expanded" aria-label="Vistas del estado de cuenta">
            <button type="button" :class="{ active: accountViewMode === 'classic' }" @click="setAccountView('classic')"><LucideFileText :size="14" /> Documentos</button>
            <button type="button" :class="{ active: accountViewMode === 'timeline' }" @click="setAccountView('timeline')"><LucideHistory :size="14" /> Pagos <span v-if="receiptablePaymentCount">{{ receiptablePaymentCount }}</span></button>
            <button type="button" :class="{ active: accountViewMode === 'invoices' }" @click="setAccountView('invoices')"><LucideReceiptText :size="14" /> Facturas <span v-if="studentInvoiceCount">{{ studentInvoiceCount }}</span></button>
          </nav>
          <label class="account-search-control account-search-control--expanded">
            <LucideSearch :size="15" aria-hidden="true" />
            <input v-model="accountSearchValue" type="search" :placeholder="accountSearchPlaceholder" />
          </label>
          <div class="account-totals">
            <span>
              <small>{{ accountViewMode === 'invoices' ? 'Facturado' : 'Deuda' }}</small>
              <b>${{ format(accountViewMode === 'invoices' ? studentInvoiceTotal : accountDebtTotal) }}</b>
            </span>
          </div>
          <button v-if="accountViewMode !== 'invoices'" class="account-filter-button" type="button" @click="showAccountFilterMenu">
            <LucideSlidersHorizontal :size="14" /> Filtros
          </button>
        </div>


        <div
          :class="[
            'account-workspace-body',
            {
              'account-workspace-body--expanded': detailsExpanded,
              'account-workspace-body--services': accountViewMode === 'services',
            },
          ]"
        >
          <Transition name="account-flow" mode="out-in">
            <section
              v-if="accountViewMode === 'services'"
              ref="accountTableWrap"
              class="student-services-panel student-services-panel--workspace"
              :class="{ open: showServiciosPanel }"
              :key="`${student.matricula}-services`"
              aria-label="Talleres y servicios"
            >
              <header class="student-services-head">
                <div>
                  <span>Talleres y Servicios</span>
                  <strong>{{ serviciosTags.length ? `${serviciosTags.length} activo${serviciosTags.length === 1 ? '' : 's'}` : 'Sin talleres' }}</strong>
                </div>
                <button type="button" class="student-services-toggle" @click="toggleServiciosPanel">
                  <LucidePlus v-if="!showServiciosPanel" :size="14" />
                  <LucideX v-else :size="14" />
                  {{ showServiciosPanel ? 'Cerrar' : 'Agregar' }}
                </button>
              </header>

              <div v-if="serviciosTags.length" class="student-services-tags">
                <span v-for="servicio in serviciosTags" :key="`service-tag-${servicio.clave}`" class="student-service-tag">
                  <TallerServicioArtwork :catalog-key="servicio.clave || servicio.nombre" :size="28" />
                  {{ servicio.nombre }}
                  <small v-if="servicio.directa === false" class="student-service-source">Concepto</small>
                  <button
                    type="button"
                    :disabled="savingServicio === servicio.clave"
                    :title="servicio.conceptosFinancieros?.length ? 'Quitar de Talleres; conserva cargos y pagos' : 'Quitar'"
                    @click="removeServicio(servicio)"
                  >
                    <LucideX :size="11" />
                  </button>
                </span>
              </div>
              <div v-else class="student-services-empty">Sin talleres o servicios registrados.</div>

              <button class="student-talleres-info-trigger" type="button" @click="showTalleresInfo = !showTalleresInfo">
                <span>Requiere información de Talleres</span>
                <small v-if="talleresHasContract !== null">Contrato: {{ talleresHasContract ? 'Sí' : 'No' }}</small>
                <LucidePlus v-if="!showTalleresInfo" :size="14" />
                <LucideX v-else :size="14" />
              </button>

              <section v-if="showTalleresInfo" class="student-talleres-info" aria-label="Información para Talleres">
                <header>
                  <strong>¿El alumno cuenta con contrato?</strong>
                  <LucideLoader2 v-if="talleresInfoLoading" :size="16" class="spin" aria-label="Cargando" />
                </header>
                <div class="student-contract-choice" role="group" aria-label="Estado del contrato">
                  <button type="button" :class="{ active: talleresHasContract === true }" @click="talleresHasContract = true">
                    <LucideShieldCheck :size="15" /> Sí
                  </button>
                  <button type="button" :class="{ active: talleresHasContract === false }" @click="talleresHasContract = false">
                    <LucideX :size="15" /> No
                  </button>
                </div>
                <label>
                  <span>Observaciones del contrato</span>
                  <textarea v-model="talleresContractObservations" rows="2" maxlength="2000" placeholder="Observaciones" />
                </label>
                <button class="student-talleres-info-save" type="button" :disabled="savingTalleresInfo" @click="saveTalleresInfo">
                  <LucideShieldCheck :size="14" /> {{ savingTalleresInfo ? 'Guardando…' : 'Guardar' }}
                </button>
              </section>

              <div v-if="showServiciosPanel" class="student-services-picker">
                <label class="student-services-search">
                  <LucideSearch :size="14" />
                  <input v-model="servicioSearch" type="search" placeholder="Buscar taller o servicio" />
                </label>
                <div class="student-services-catalog">
                  <button
                    v-for="servicio in availableServiciosCatalog"
                    :key="`service-option-${servicio.clave}`"
                    type="button"
                    :disabled="savingServicio === servicio.clave"
                    @click="addServicio(servicio)"
                  >
                    <TallerServicioArtwork :catalog-key="servicio.clave || servicio.nombre" :size="38" />
                    <span>{{ servicio.nombre }}</span>
                  </button>
                </div>
              </div>
            </section>
            <div
              v-else-if="accountViewMode === 'invoices'"
              ref="accountTableWrap"
              class="account-invoices-wrap"
              :key="`${student.matricula}-invoices`"
            >
              <StudentInvoiceLedger
                :invoices="filteredStudentInvoices"
                :loading="studentInvoicesLoading"
                :error="studentInvoicesError"
                :warning="studentInvoicesWarning"
                :highlight-invoice-id="invoiceHighlightId"
                :compact="!detailsExpanded"
                :page="studentInvoicePage"
                :pages="studentInvoicePages"
                :total="studentInvoiceTotalCount"
                @refresh="loadStudentInvoices({ force: true, page: studentInvoicePage })"
                @page-change="changeStudentInvoicePage"
                @download="downloadStudentInvoice"
                @email="emailStudentInvoice"
                @cancel="cancelStudentInvoice"
              />
            </div>
            <div
              v-else-if="accountViewMode === 'timeline'"
              ref="accountTableWrap"
              class="account-timeline-wrap"
              :key="`${student.matricula}-timeline`"
            >
              <div
                v-if="showBlockingAccountLoader"
                class="account-empty timeline-empty"
              >
                <span class="liquid-loader small" aria-hidden="true"
                  ><i></i><i></i><i></i
                ></span>
                Cargando estado de cuenta...
              </div>
              <div v-else-if="showAccountLoadFailure" class="account-empty timeline-empty">
                No se pudo cargar el estado de cuenta.
                <button type="button" @click="loadDebts({ useCache: false })">Reintentar</button>
              </div>
              <div
                v-else-if="!debts.length"
                class="account-empty muted timeline-empty"
              >
                Sin adeudos o documentos registrados en este ciclo escolar.
              </div>
              <div
                v-else-if="!filteredDebts.length"
                class="account-empty muted timeline-empty"
              >
                Sin resultados para la búsqueda actual.
              </div>
              <div v-else class="timeline-list">
                <article
                  v-for="group in accountTimelineGroups"
                  :key="`timeline-${group.documento}`"
                  class="timeline-card timeline-card--ledger"
                >
                  <header v-if="!group.paymentItems.length" class="timeline-card-header timeline-card-header--ledger">
                    <span class="timeline-card-selector" aria-hidden="true"><span></span></span>
                    <button
                      type="button"
                      class="timeline-card-copy"
                      :disabled="!group.segments.length"
                      :title="group.segments.length ? 'Ajustar concepto' : ''"
                      @click="group.segments.length && openTimelineSegmentChange(group, group.segments[0])"
                    >
                      <span class="timeline-card-title-row">
                        <strong>{{ group.conceptoNombre }}</strong>
                        <span class="timeline-card-status">Vigente</span>
                      </span>
                      <span class="timeline-card-subline">
                        Doc. {{ group.documento }} · {{ group.rangeLabel }}
                      </span>
                    </button>
                    <strong class="timeline-card-amount">
                      ${{ format(group.pendingTotal) }}
                    </strong>
                    <div class="timeline-card-actions">
                      <button
                        v-if="group.pendingDebts.length"
                        class="timeline-action primary"
                        type="button"
                        :title="`Pagar saldo de $${format(group.pendingTotal)}`"
                        aria-label="Pagar saldo pendiente"
                        @click="payTimelineGroup(group)"
                      >
                        <LucideCreditCard :size="15" />
                      </button>
                      <button
                        v-if="!group.paymentItems.length"
                        class="timeline-action"
                        type="button"
                        title="Facturar documento"
                        aria-label="Facturar documento"
                        @click="invoiceTimelineGroup(group)"
                      >
                        <LucideFileText :size="15" />
                      </button>
                    </div>
                  </header>

                  <PaymentLedgerRows
                    v-if="group.paymentItems.length"
                    :debts="group.allDebts"
                    :selected-keys="selectedPaymentKeyList"
                    :pending-total="group.pendingTotal"
                    :invoice-links="studentInvoiceLinks"
                    @toggle="togglePaymentSelection"
                    @receipt="downloadPaymentReceipt"
                    @invoice="invoicePaymentItem"
                    @open-invoice="openLinkedInvoice"
                    @cancel="openPaymentCancellation"
                    @pay="payTimelineGroup(group)"
                  />

                  <div
                    v-if="group.segments.length > 1"
                    class="timeline-segment-strip"
                    aria-label="Cambios del concepto"
                  >
                    <button
                      v-for="segment in group.segments"
                      :key="`${group.documento}-${segment.startMes}-${segment.endMes}-${segment.conceptoNombre}`"
                      type="button"
                      :class="[
                        'timeline-segment-chip',
                        timelineSegmentTone(segment),
                      ]"
                      :disabled="segment.cancelled"
                      @click="openTimelineSegmentChange(group, segment)"
                    >
                      <span>{{ timelineSegmentRange(segment) }}</span>
                      <strong>{{ segment.conceptoNombre }}</strong>
                    </button>
                  </div>

                  <div
                    v-if="group.linkedDifferentials.length"
                    class="timeline-differentials"
                  >
                    <div
                      v-for="item in group.linkedDifferentials"
                      :key="`diff-${group.documento}-${item.documento}`"
                      class="timeline-differential"
                    >
                      <span>Diferencia · Doc. {{ item.documento }}</span>
                      <strong>${{ format(item.saldo || item.monto) }}</strong>
                    </div>
                  </div>
                </article>
              </div>
            </div>
            <div
              v-else
              ref="accountTableWrap"
              class="account-table-wrap"
              :key="`${student.matricula}-classic`"
            >
              <table>
                <colgroup>
                  <col class="col-check" />
                  <col class="col-progress" />
                  <col class="col-concept" />
                  <col class="col-money col-amount" />
                  <col class="col-money col-payments" />
                  <col class="col-money col-balance" />
                  <col class="col-actions" />
                </colgroup>
                <thead>
                  <tr>
                    <th class="check-cell">
                      <input
                        type="checkbox"
                        @change="toggleAll"
                        :checked="allVisibleDebtsSelected"
                        class="debt-check"
                      />
                    </th>
                    <th class="progress-cell">Progreso</th>
                    <th>Concepto / Mes</th>
                    <th class="money-cell amount-cell">Importe</th>
                    <th class="money-cell payments-cell">Pagos</th>
                    <th class="money-cell balance-cell">Saldo</th>
                    <th class="menu-cell"></th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="showBlockingAccountLoader">
                    <td colspan="7" class="account-empty">
                      <span class="liquid-loader small" aria-hidden="true"
                        ><i></i><i></i><i></i
                      ></span>
                      Cargando estado de cuenta...
                    </td>
                  </tr>
                  <tr v-else-if="showAccountLoadFailure">
                    <td colspan="7" class="account-empty">
                      No se pudo cargar el estado de cuenta.
                      <button type="button" @click="loadDebts({ useCache: false })">Reintentar</button>
                    </td>
                  </tr>
                  <tr v-else-if="!debts.length">
                    <td colspan="7" class="account-empty muted">
                      Sin adeudos o documentos registrados en este ciclo
                      escolar.
                    </td>
                  </tr>
                  <tr v-else-if="!filteredDebts.length">
                    <td colspan="7" class="account-empty muted">
                      Sin resultados para la búsqueda actual.
                    </td>
                  </tr>
                  <template
                    v-else
                    v-for="(debt, debtIndex) in filteredDebts"
                    :key="debtRenderKey(debt, debtIndex)"
                  >
                    <tr
                      :class="{
                        selected: selectedDebts.includes(debt),
                        cleared:
                          Number(debt.pagosDepurados) > 0 && debt.saldo <= 0,
                        'is-depurated': Number(debt.pagosDepurados) > 0,
                      }"
                      class="debt-row"
                      @contextmenu.prevent="showDebtContextMenu($event, debt)"
                    >
                      <td class="check-cell" data-label="Seleccionar">
                        <input
                          type="checkbox"
                          :value="debt"
                          v-model="selectedDebts"
                          :disabled="debt.saldo <= 0"
                          class="debt-check"
                        />
                      </td>
                      <td class="progress-cell" data-label="Progreso">
                        <div class="progress-track">
                          <span
                            class="paid-progress"
                            :style="{
                              width: progressPaidWidth(debt),
                              backgroundColor: progressColor(debt),
                            }"
                          ></span>
                          <span
                            v-if="Number(debt.pagosDepurados) > 0"
                            class="cleanup-progress"
                            :style="{ width: progressCleanupWidth(debt) }"
                          ></span>
                        </div>
                        <em :class="{ complete: debt.saldo <= 0, 'is-depuration': Number(debt.pagosDepurados) > 0 }">{{
                          progressStatusLabel(debt)
                        }}</em>
                      </td>
                      <td class="concept-cell" data-label="Concepto / Mes">
                        <strong>{{ debt.conceptoNombre }}</strong>
                        <small>
                          {{ debt.mesLabel }}
                          <span
                            v-if="detailsExpanded && debt.documento"
                            class="concept-meta"
                            >Doc. {{ debt.documento }}</span
                          >
                          <span
                            v-if="detailsExpanded && Number(debt.beca || 0) > 0"
                            class="concept-meta"
                            >Beca {{ Number(debt.beca).toFixed(0) }}%</span
                          >
                          <span v-if="Number(debt.pagosDepurados) > 0" class="depuration-badge">Depurado</span>
                          <span v-if="debt.hasRecargo" class="recargo-badge"
                            >Recargo</span
                          >
                        </small>
                      </td>
                      <td class="money-cell amount-cell" data-label="Importe">
                        ${{ format(debt.subtotal) }}
                        <button
                          v-if="debt.montoFinalPendiente"
                          class="final-amount-link"
                          type="button"
                          @click="openTuitionAmount(debt, 'set')"
                        >
                          Fijar
                        </button>
                        <button
                          v-else-if="canAdjustFinalAmount(debt) && isFirstDocumentRow(debt)"
                          class="final-amount-link tuition-adjust-link"
                          type="button"
                          @click="openTuitionAmount(debt)"
                        >
                          Ajustar
                        </button>
                      </td>
                      <td class="money-cell payments-cell paid" data-label="Pagos">
                        <button
                          v-if="debt.historialPagos?.length"
                          class="payment-summary-button"
                          type="button"
                          title="Ver pagos individuales"
                          @click.stop="toggleDebtPaymentRows(debt)"
                        >
                          <strong>${{ format(debt.pagos) }}</strong>
                          <small v-if="Number(debt.pagosDepurados) > 0" class="depuration-payment">+${{ format(debt.pagosDepurados) }} depurado</small>
                          <small>
                            {{ isDebtPaymentRowsOpen(debt) ? 'Ocultar' : 'Mostrar pagos' }}
                          </small>
                        </button>
                        <span v-else>${{ format(debt.pagos) }}</span>
                      </td>
                      <td
                        class="money-cell balance-cell"
                        :class="{ danger: debt.saldo > 0 }"
                        data-label="Saldo"
                      >
                        ${{ format(debt.saldo) }}
                        <button v-if="canDepurarDebt(debt)" type="button" class="depuration-row-action"
                          title="Depurar saldo" @click.stop="requestDepuracion(debt)">
                          <LucideShieldCheck :size="13" /> Depurar
                        </button>
                      </td>
                      <td class="menu-cell" data-label="Opciones">
                        <button
                          @click="openConceptChange(debt)"
                          title="Ajustar concepto"
                        >
                          <LucideSettings :size="16" />
                        </button>
                        <button
                          v-if="canDirectCorrectConcept(debt)"
                          @click="openDirectConceptCorrection(debt)"
                          title="Cambiar concepto"
                        >
                          <LucidePencilLine :size="16" />
                        </button>
                        <button
                          v-if="debt.historialPagos?.length"
                          @click="toggleDebtPaymentRows(debt)"
                          title="Ver pagos individuales"
                        >
                          <LucideHistory :size="16" />
                        </button>
                      </td>
                    </tr>
                    <tr
                      v-if="debt.historialPagos?.length && isDebtPaymentRowsOpen(debt)"
                      class="debt-payment-ledger-row"
                    >
                      <td colspan="7" class="debt-payment-ledger-cell">
                        <PaymentLedgerRows
                          :debts="[debt]"
                          :selected-keys="selectedPaymentKeyList"
                          :invoice-links="studentInvoiceLinks"
                          @toggle="togglePaymentSelection"
                          @receipt="downloadPaymentReceipt"
                          @invoice="invoicePaymentItem"
                          @open-invoice="openLinkedInvoice"
                          @cancel="openPaymentCancellation"
                        />
                      </td>
                    </tr>

                  </template>
                </tbody>
              </table>
            </div>
          </Transition>
        </div>

        <div
          :class="[
            'account-footer',
            { 'account-footer--receipt-selection': selectedReceiptCount > 0 && accountViewMode !== 'invoices' },
          ]"
        >
          <div
            v-if="selectedReceiptCount && accountViewMode !== 'invoices'"
            class="account-footer-receipts"
          >
            <span
              class="account-footer-receipts__count"
              role="status"
              aria-live="polite"
            >
              <span>{{ selectedReceiptCount }}</span>
              pago{{ selectedReceiptCount === 1 ? '' : 's' }} seleccionado{{ selectedReceiptCount === 1 ? '' : 's' }}
            </span>
            <div class="account-footer-receipts__actions">
              <button
                type="button"
                class="account-footer-receipts__clear"
                @click="clearPaymentSelection"
              >
                Limpiar
              </button>
              <button
                type="button"
                class="account-footer-receipts__download"
                @click="downloadSelectedPayments"
              >
                <LucideDownload :size="14" />
                Descargar recibo
              </button>
            </div>
          </div>
          <span v-else>{{ accountViewMode === 'invoices' ? `${studentInvoiceCount} factura${studentInvoiceCount === 1 ? '' : 's'} encontrada${studentInvoiceCount === 1 ? '' : 's'}` : accountFooterLabel }}</span>
          <strong class="account-footer__total"
            >{{ accountViewMode === 'invoices' ? 'Total facturado' : 'Saldo actual' }} <b>${{ format(accountViewMode === 'invoices' ? studentInvoiceTotal : accountDebtTotal) }}</b></strong
          >
        </div>
      </section>

      <PaymentModal
        v-if="showPaymentModal"
        :debts="selectedDebts"
        :student="student"
        @close="showPaymentModal = false"
        @success="handleSuccess"
      />
      <DocumentModal
        v-if="showDocModal"
        :student="student"
        @close="showDocModal = false"
        @success="handleSuccess"
      />
      <InvoiceModal
        v-if="showInvoiceModal"
        :debts="selectedDebts"
        :student="accountOverlaySource"
        @close="showInvoiceModal = false"
        @success="handleInvoiceSuccess"
      />
      <PaymentCancelModal
        v-if="showPaymentCancelModal && selectedPaymentForCancel"
        :payment="selectedPaymentForCancel.payment"
        :debt="selectedPaymentForCancel.debt"
        @close="closePaymentCancellation"
        @success="handlePaymentCancellationSuccess"
      />
      <DepurationModal
        v-if="showDepurationModal && selectedDepurationDebt"
        :student="student"
        :debt="selectedDepurationDebt"
        :ciclo="selectedCicloKey"
        @close="closeDepuration"
        @success="handleDepurationSuccess"
      />
      <ConceptChangeModal
        v-if="showConceptModal"
        :debt="selectedConceptDebt"
        :student="student"
        @close="closeConceptModal"
        @success="handleSuccess"
      />
      <ConceptDirectCorrectionModal
        v-if="showDirectConceptModal"
        :debt="selectedDirectConceptDebt"
        :student="student"
        @close="closeDirectConceptModal"
        @success="handleSuccess"
      />
      <TuitionAmountModal
        v-if="showTuitionAmountModal"
        :debt="selectedTuitionDebt"
        :document-debts="selectedTuitionDocumentDebts"
        :mode="selectedTuitionMode"
        :ciclo="selectedCicloKey"
        @close="closeTuitionAmount"
        @success="handleSuccess"
      />
      <IngresoCycleModal
        v-if="showIngresoCycleModal"
        :student="student"
        :target-ciclo="selectedCicloKey"
        :current-tipo-ingreso="resolvedTipoIngreso"
        :photo-url="photoUrl || ''"
        :saving="savingIngresoCycle"
        :enrollment-concepts="tipoIngresoConcepts.length ? tipoIngresoConcepts : externalConcepts"
        @close="showIngresoCycleModal = false"
        @confirm="saveIngresoCycle"
      />
      <NoAdeudoModal
        v-if="showNoAdeudoModal"
        :students="[accountOverlaySource]"
        :ciclo="selectedCicloKey"
        @close="showNoAdeudoModal = false"
        @sent="handleNoAdeudoSent"
      />
    </div>
  </Teleport>
</template>

<script setup>
import { isZeroChargeWithoutPayment, zeroChargeLabel } from '~/shared/utils/debtSettlement'
import { loadStudentPhoto, readStudentPhoto } from "~/utils/studentPhotos";
import {
  ref,
  computed,
  watch,
  nextTick,
  onMounted,
  onBeforeUnmount,
} from "vue";
import {
  LucideCreditCard,
  LucideFileText,
  LucideFilePlus,
  LucideHistory,
  LucideSettings,
  LucideBell,
  LucideAward,
  LucideUsers,
  LucideX,
  LucideUserX,
  LucideUserCheck,
  LucideLoader2,
  LucideShieldCheck,
  LucideTags,
  LucideCalendarClock,
  LucideBuilding2,
  LucideGlobe2,
  LucideMoreVertical,
  LucideSearch,
  LucideChevronDown,
  LucideMaximize2,
  LucideMinimize2,
  LucideSlidersHorizontal,
  LucidePencilLine,
  LucidePlus,
  LucideBadgeDollarSign,
  LucideReceiptText,
  LucideDownload,
} from "lucide-vue-next";
import { useState, useCookie } from "#app";
import { useToast } from "~/composables/useToast";
import { useContextMenu } from "~/composables/useContextMenu";
import { useOptimisticSync } from "~/composables/useOptimisticSync";
import { useAccountStateCacheSync } from "~/composables/useAccountStateCacheSync";
import { formatCicloLabel, normalizeCicloKey } from "~/shared/utils/ciclo";
import { DEFAULT_TALLER_SERVICIO_IMAGE, normalizeServicioClave, parseServiciosCsv } from "~/shared/utils/talleresServicios";
import {
  formatTipoIngresoValue,
  resolveTipoIngreso,
} from "~/shared/utils/tipoIngreso";
import { MAX_COMBINED_RECEIPT_PAYMENTS } from "~/shared/constants/paymentReceipt";
import {
  buildPaymentItems,
  isPaymentCancelled,
  paymentItemKey,
} from "~/shared/utils/paymentItems";
import { dedupePaymentTargets } from "~/shared/utils/paymentTarget";
import {
  gradeVisualTitle,
  studentGroupLabel,
  studentNivelLabel,
  studentPresentationStyle,
  resolveControlEscolarProgress,
} from "~/shared/utils/studentPresentation";
import PaymentModal from "./PaymentModal.vue";
import DocumentModal from "./DocumentModal.vue";
import InvoiceModal from "./InvoiceModal.vue";
import PaymentCancelModal from "./PaymentCancelModal.vue";
import DepurationModal from "./DepurationModal.vue";
import PaymentLedgerRows from "./PaymentLedgerRows.vue";
import StudentInvoiceLedger from "./StudentInvoiceLedger.vue";
import ConceptChangeModal from "./ConceptChangeModal.vue";
import ConceptDirectCorrectionModal from "./ConceptDirectCorrectionModal.vue";
import TuitionAmountModal from "./TuitionAmountModal.vue";
import IngresoCycleModal from "./IngresoCycleModal.vue";
import NoAdeudoModal from "~/components/NoAdeudoModal.vue";
import StudentAccountPhotoCard from "~/components/students/StudentAccountPhotoCard.vue";
import UiGroupIcon from "~/components/ui/UiGroupIcon.vue";

const props = defineProps({
  student: Object,
  isEnrolled: { type: Boolean, default: true },
  externalConcepts: { type: Array, default: () => [] },
  tipoIngresoConcepts: { type: Array, default: () => [] },
  // Dev visual lab only: lets auth-heavy layouts render deterministic account rows.
  visualLabDebts: { type: Array, default: null },
  visualLabInvoices: { type: Array, default: null },
});
const emit = defineEmits([
  "refresh",
  "edit",
  "close",
  "switch-student",
  "baja",
  "restore",
  "photo-loaded",
  "manage-sections",
  "ingreso-cycle-updated",
  "open-operator-info",
]);
const { show } = useToast();
const { openMenu, closeMenu } = useContextMenu();
const { executeOptimistic } = useOptimisticSync();
const {
  accountStateSyncState,
  getAccountStateCacheKey,
  readCachedAccountState,
  writeCachedAccountState,
  setAccountStateSyncState,
} = useAccountStateCacheSync();
const state = useState("globalState");
const authRoleCookie = useCookie("auth_role");
const roleTokens = computed(() =>
  String(authRoleCookie.value || "")
    .split(",")
    .map((role) => role.trim().toLowerCase())
    .filter(Boolean),
);
const isSuperAdmin = computed(() => roleTokens.value.includes("superadmin"));
const canDepurarAsAdmin = computed(() =>
  isSuperAdmin.value,
);

const debts = ref([]);
const siblings = ref([]);
const siblingSource = ref("none");
const serviciosTags = ref([]);
const serviciosCatalog = ref([]);
const serviciosRaw = ref("");
const serviciosLoading = ref(false);
const showServiciosPanel = ref(false);
const servicioSearch = ref("");
const savingServicio = ref("");
const talleresInfoLoading = ref(false);
const showTalleresInfo = ref(false);
const savingTalleresInfo = ref(false);
const talleresHasContract = ref(null);
const talleresContractObservations = ref("");
const loading = ref(false);
const reminding = ref(false);
const selectedDebts = ref([]);
const showDepurationModal = ref(false);
const selectedDepurationDebt = ref(null);
const accountSearchQuery = ref("");
const invoiceSearchQuery = ref("");
const accountFilter = ref("all");
const accountViewMode = ref("classic");
const studentInvoices = ref([]);
const studentInvoicesLoading = ref(false);
const studentInvoicesError = ref("");
const studentInvoicesWarning = ref("");
const studentInvoicesLoadedKey = ref("");
const studentInvoicePage = ref(1);
const studentInvoicePages = ref(1);
const studentInvoiceTotalCount = ref(0);
const invoiceHighlightId = ref("");
const studentInvoiceFetchTimes = new Map();
let studentInvoicesRequestId = 0;
const detailsExpanded = ref(false);
const detailTransitioning = ref(false);
const accountWorkspaceTitle = computed(() =>
  accountViewMode.value === "services" ? "Talleres y Servicios" : "Estado de Cuenta",
);
const accountSearchValue = computed({
  get: () => accountViewMode.value === "invoices" ? invoiceSearchQuery.value : accountSearchQuery.value,
  set: (value) => {
    if (accountViewMode.value === "invoices") invoiceSearchQuery.value = value;
    else accountSearchQuery.value = value;
  },
});
const accountSearchPlaceholder = computed(() =>
  accountViewMode.value === "invoices"
    ? "Buscar folio, RFC o receptor..."
    : "Buscar concepto o mes...",
);
const setAccountView = (mode) => {
  accountViewMode.value = mode;
  if (mode === "invoices") {
    const matricula = String(props.student?.matricula || '').trim();
    const lastFetch = Number(studentInvoiceFetchTimes.get(matricula) || 0);
    const shouldRefresh = Boolean(matricula && Date.now() - lastFetch > 5 * 60 * 1000);
    void loadStudentInvoices({ force: shouldRefresh });
  }
};

const photoUrl = ref(null);
const photoLoading = ref(false);

const showPaymentModal = ref(false);
const showDocModal = ref(false);
const showInvoiceModal = ref(false);
const showPaymentCancelModal = ref(false);
const selectedPaymentForCancel = ref(null);
const selectedPaymentKeys = ref(new Set());
const expandedPaymentDebtKeys = ref(new Set());
const showConceptModal = ref(false);
const showDirectConceptModal = ref(false);
const showTuitionAmountModal = ref(false);
const showIngresoCycleModal = ref(false);
const showNoAdeudoModal = ref(false);
const savingIngresoCycle = ref(false);
const selectedConceptDebt = ref(null);
const selectedDirectConceptDebt = ref(null);
const selectedTuitionDebt = ref(null);
const selectedTuitionMode = ref('adjust');
const detailsShell = ref(null);
const detailsPlaceholder = ref(null);
const expandedShellBounds = ref(null);
const accountCard = ref(null);
const accountTableWrap = ref(null);
const hasRenderedAccountState = ref(false);
const visibleAccountContextKey = ref("");
const isAccountRefreshing = ref(false);
const ACCOUNT_REFRESH_MIN_VISIBLE_MS = 1200;
let accountRefreshStartedAt = 0;
let accountRefreshTimer = null;
let debtsRequestId = 0;

const format = (val) => Number(val || 0).toFixed(2);
const compactAccountText = (value) => String(value || "").trim();
const accountJoinedName = (...values) =>
  values.map(compactAccountText).filter(Boolean).join(" ");
const accountCentralOverlay = ref(null);
let accountOverlayRequestId = 0;
const normalizeAccountMatricula = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();
const extractAccountOverlayStudent = (payload) => {
  if (!payload || typeof payload !== "object") return null;
  const candidate =
    payload.student && typeof payload.student === "object"
      ? payload.student
      : payload.centralMatricula?.student &&
          typeof payload.centralMatricula.student === "object"
        ? payload.centralMatricula.student
        : payload;
  return [
    candidate.matricula,
    candidate.curp,
    candidate.padre,
    candidate.madre,
    candidate.nombrePadre,
    candidate.nombreMadre,
    candidate.emailPadre,
    candidate.emailMadre,
    candidate.telefonoPadre,
    candidate.telefonoMadre,
  ].some((value) => compactAccountText(value))
    ? candidate
    : null;
};
const accountOverlaySource = computed(() => ({
  ...(props.student || {}),
  ...(extractAccountOverlayStudent(props.student?.centralMatricula) || {}),
  ...(extractAccountOverlayStudent(accountCentralOverlay.value) || {}),
}));
const loadAccountMatriculaOverlay = async ({ force = false } = {}) => {
  const matricula = normalizeAccountMatricula(props.student?.matricula);
  if (!matricula) return;
  if (!force && props.student?.centralMatricula) {
    accountCentralOverlay.value = extractAccountOverlayStudent(
      props.student.centralMatricula,
    );
    return;
  }

  const requestId = ++accountOverlayRequestId;
  try {
    const response = await $fetch("/api/students/matricula-overlays", {
      method: "POST",
      body: { matriculas: [matricula] },
    });
    if (requestId !== accountOverlayRequestId || !response?.ok) return;
    const overlay = (response.overlays || [])
      .map(extractAccountOverlayStudent)
      .find((item) => normalizeAccountMatricula(item?.matricula) === matricula);
    if (overlay)
      accountCentralOverlay.value = extractAccountOverlayStudent(overlay);
  } catch (error) {
    // Optional enrichment must never block Estado de Cuenta.
  }
};
const accountCurpLabel = computed(() =>
  compactAccountText(accountOverlaySource.value.curp),
);
const accountFatherLabel = computed(() =>
  compactAccountText(
    accountJoinedName(
      accountOverlaySource.value.nombrePadre,
      accountOverlaySource.value.apellidoPaternoPadre,
      accountOverlaySource.value.apellidoMaternoPadre,
    ) ||
      accountOverlaySource.value.nombrePadreCompleto ||
      accountOverlaySource.value.padre,
  ),
);
const daycareHistory = ref(null);
let daycareRequestId = 0;
const daycareUnitLabel = computed(() => (daycareHistory.value?.unidades || [])
  .map((item) => item.nombre).filter(Boolean).join(" · "));
watch(
  [() => props.student?.matricula, accountCurpLabel],
  ([matricula, curp]) => {
    const requestId = ++daycareRequestId;
    daycareHistory.value = null;
    if (!matricula || !curp) return;
    void $fetch(`/api/students/${encodeURIComponent(matricula)}/daycare-history`)
      .then((payload) => {
        if (requestId === daycareRequestId && payload?.ok === true && payload?.found === true)
          daycareHistory.value = payload;
      }).catch(() => { /* Optional enrichment never blocks Estado de Cuenta. */ });
  },
  { immediate: true },
);
const accountMotherLabel = computed(() =>
  compactAccountText(
    accountJoinedName(
      accountOverlaySource.value.nombreMadre,
      accountOverlaySource.value.apellidoPaternoMadre,
      accountOverlaySource.value.apellidoMaternoMadre,
    ) ||
      accountOverlaySource.value.nombreMadreCompleto ||
      accountOverlaySource.value.madre,
  ),
);
const accountMetaItems = computed(() =>
  [
    { label: "CURP", value: accountCurpLabel.value },
    { label: "Padre", value: accountFatherLabel.value },
    { label: "Madre", value: accountMotherLabel.value },
    { label: "Origen guardería", value: daycareUnitLabel.value },
  ].filter((item) => item.value),
);

const normalizeServicioSearch = (value) =>
  String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase();
const servicioKeySet = computed(() => new Set(serviciosTags.value.map((item) => item.clave)));
const availableServiciosCatalog = computed(() => {
  const term = normalizeServicioSearch(servicioSearch.value).trim();
  return serviciosCatalog.value
    .filter((item) => !servicioKeySet.value.has(item.clave))
    .filter((item) => !term || [item.nombre, item.clave].some((value) => normalizeServicioSearch(value).includes(term)))
    .slice(0, 36);
});
const serviceImageFor = (value) => {
  const key = normalizeServicioClave(value);
  return serviciosCatalog.value.find((item) => item.clave === key)?.imagen || (key ? `/talleres-servicios/${key}.svg` : DEFAULT_TALLER_SERVICIO_IMAGE);
};
const resolveLocalServicios = () => {
  const raw = serviciosRaw.value || accountOverlaySource.value.servicio || accountOverlaySource.value.servicios || props.student?.servicio || props.student?.servicios;
  serviciosTags.value = parseServiciosCsv(raw).map((nombre) => {
    const clave = normalizeServicioClave(nombre);
    const catalogItem = serviciosCatalog.value.find((item) => item.clave === clave);
    return {
      clave,
      nombre: catalogItem?.nombre || nombre,
      imagen: catalogItem?.imagen || serviceImageFor(clave),
      source: catalogItem ? 'catalog' : 'legacy',
    };
  });
};
const applyServiciosPayload = (payload) => {
  if (!payload || typeof payload !== 'object') return;
  serviciosRaw.value = payload.raw || '';
  serviciosCatalog.value = Array.isArray(payload.catalog) ? payload.catalog : serviciosCatalog.value;
  serviciosTags.value = Array.isArray(payload.servicios) ? payload.servicios.map((item) => ({
    clave: normalizeServicioClave(item.clave || item.nombre),
    nombre: item.nombre || item.clave,
    imagen: item.imagen || serviceImageFor(item.clave || item.nombre),
    source: item.source || 'catalog',
    fuentes: Array.isArray(item.fuentes) ? item.fuentes : [],
    directa: item.directa !== false,
    conceptosFinancieros: Array.isArray(item.conceptosFinancieros) ? item.conceptosFinancieros : [],
  })) : serviciosTags.value;
};
const loadServicios = async () => {
  const matricula = normalizeAccountMatricula(props.student?.matricula);
  if (!matricula) return;
  serviciosLoading.value = true;
  try {
    const payload = await $fetch(`/api/students/${encodeURIComponent(matricula)}/servicios`);
    if (normalizeAccountMatricula(props.student?.matricula) !== matricula) return;
    applyServiciosPayload(payload);
  } catch (error) {
    try {
      const catalog = await $fetch('/api/talleres-servicios/catalogo');
      serviciosCatalog.value = Array.isArray(catalog?.catalog) ? catalog.catalog : serviciosCatalog.value;
    } catch (e) {}
    resolveLocalServicios();
  } finally {
    if (normalizeAccountMatricula(props.student?.matricula) === matricula) serviciosLoading.value = false;
  }
};
const loadTalleresInfo = async () => {
  const matricula = normalizeAccountMatricula(props.student?.matricula);
  if (!matricula) return;
  talleresInfoLoading.value = true;
  try {
    const payload = await $fetch(`/api/students/${encodeURIComponent(matricula)}/talleres-info`);
    if (normalizeAccountMatricula(props.student?.matricula) !== matricula) return;
    talleresHasContract.value = payload?.hasContract ?? null;
    talleresContractObservations.value = payload?.observations || "";
  } catch (error) {
    talleresHasContract.value = null;
    talleresContractObservations.value = "";
  } finally {
    if (normalizeAccountMatricula(props.student?.matricula) === matricula) talleresInfoLoading.value = false;
  }
};
const saveTalleresInfo = async () => {
  const matricula = normalizeAccountMatricula(props.student?.matricula);
  if (!matricula || savingTalleresInfo.value) return;
  savingTalleresInfo.value = true;
  try {
    const payload = await $fetch(`/api/students/${encodeURIComponent(matricula)}/talleres-info`, {
      method: "PUT",
      body: { hasContract: talleresHasContract.value, observations: talleresContractObservations.value },
    });
    talleresHasContract.value = payload?.hasContract ?? null;
    talleresContractObservations.value = payload?.observations || "";
    showTalleresInfo.value = false;
    show("Guardado", "success");
  } catch (error) {
    show(error?.data?.message || "No se pudo guardar la información para Talleres", "danger");
  } finally {
    savingTalleresInfo.value = false;
  }
};
const toggleServiciosPanel = () => {
  showServiciosPanel.value = !showServiciosPanel.value;
  if (showServiciosPanel.value && !serviciosCatalog.value.length) void loadServicios();
};
const toggleServiciosView = () => {
  if (accountViewMode.value === 'services') {
    accountViewMode.value = 'classic';
    return;
  }
  accountViewMode.value = 'services';
  showServiciosPanel.value = true;
  if (!serviciosCatalog.value.length) void loadServicios();
};
const mutateServicio = async (servicio, action) => {
  if (!props.student?.matricula || !servicio?.clave || savingServicio.value) return;
  savingServicio.value = servicio.clave;
  try {
    const payload = await $fetch(`/api/students/${encodeURIComponent(props.student.matricula)}/servicios`, {
      method: 'PUT',
      body: {
        action,
        servicio_clave: servicio.clave,
        servicio_nombre: servicio.nombre,
        plantel: props.student?.plantel || accountOverlaySource.value?.plantel || '',
      },
    });
    applyServiciosPayload(payload);
    servicioSearch.value = '';
    show(action === 'remove' ? 'Taller eliminado' : 'Taller agregado', 'success');
    emit('refresh');
    void loadAccountMatriculaOverlay({ force: true });
  } catch (error) {
    show(error?.data?.message || 'No se pudo actualizar talleres y servicios', 'danger');
  } finally {
    savingServicio.value = '';
  }
};
const addServicio = (servicio) => mutateServicio(servicio, 'add');
const removeServicio = (servicio) => {
  const backedByFinancialConcept = Array.isArray(servicio?.conceptosFinancieros)
    && servicio.conceptosFinancieros.length > 0;
  if (
    backedByFinancialConcept
    && !confirm(`Quitar ${servicio?.nombre || 'este taller'} de Talleres? El cargo y los pagos registrados se conservarán sin cambios.`)
  ) return;
  return mutateServicio(servicio, 'remove');
};

const accountExpedienteProgress = computed(() =>
  resolveControlEscolarProgress(accountOverlaySource.value),
);
const accountExpedienteTitle = computed(() => {
  const summary = accountExpedienteProgress.value.summary || "Expediente";
  const missing = (accountExpedienteProgress.value.missingFields || [])
    .map(
      (field) =>
        ({ curp: "CURP", padre: "Padre", madre: "Madre" })[field] || field,
    )
    .join(", ");
  return missing ? `${summary}: ${missing}` : summary;
});
watch(
  () => props.student?.matricula,
  () => {
    accountCentralOverlay.value = extractAccountOverlayStudent(
      props.student?.centralMatricula,
    );
    void loadAccountMatriculaOverlay();
  },
  { immediate: true },
);

watch(
  () => props.student?.centralMatricula,
  (overlay) => {
    if (overlay)
      accountCentralOverlay.value = extractAccountOverlayStudent(overlay);
  },
);

const normalizePhotoMatricula = (value) =>
  String(value || "")
    .trim()
    .toUpperCase();
const validDebts = computed(() => debts.value.filter((d) => d.saldo > 0));
const accountDebtTotal = computed(() =>
  validDebts.value.reduce((acc, debt) => acc + Number(debt?.saldo || 0), 0),
);
const accountPaidTotal = computed(() =>
  debts.value.reduce((acc, debt) => acc + Number(debt?.pagos || 0), 0),
);
const accountOverdueTotal = computed(() =>
  debts.value.reduce(
    (acc, debt) =>
      debt?.isLate && Number(debt?.saldo || 0) > 0
        ? acc + Number(debt.saldo || 0)
        : acc,
    0,
  ),
);
const accountUpcomingTotal = computed(() =>
  Math.max(accountDebtTotal.value - accountOverdueTotal.value, 0),
);
const normalizeSearchText = (value) =>
  String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
const filteredDebts = computed(() => {
  const query = normalizeSearchText(accountSearchQuery.value).trim();
  return debts.value.filter((debt) => {
    const matchesQuery =
      !query ||
      [debt?.conceptoNombre, debt?.mesLabel, debt?.mes, debt?.documento].some(
        (value) => normalizeSearchText(value).includes(query),
      );

    if (!matchesQuery) return false;
    if (accountFilter.value === "pending") return Number(debt?.saldo || 0) > 0;
    if (accountFilter.value === "paid") return Number(debt?.saldo || 0) <= 0;
    if (accountFilter.value === "overdue")
      return Boolean(debt?.isLate) && Number(debt?.saldo || 0) > 0;
    if (accountFilter.value === "recargo") return Boolean(debt?.hasRecargo);
    return true;
  });
});
const resolveDebtMonthNumber = (debt) => {
  const raw = String(debt?.mes || "").trim().toLowerCase();
  if (raw === "ev") return 1;
  const numeric = Number(debt?.mes || 1);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 1;
};

const sortDebtsByMonth = (items) =>
  [...items].sort((a, b) => {
    const byMonth = resolveDebtMonthNumber(a) - resolveDebtMonthNumber(b);
    if (byMonth) return byMonth;
    return String(a?.conceptoNombre || "").localeCompare(
      String(b?.conceptoNombre || ""),
      "es",
    );
  });

const buildSegmentsFromDebts = (items) => {
  const segments = [];
  sortDebtsByMonth(items).forEach((debt) => {
    const mes = resolveDebtMonthNumber(debt);
    const conceptoNombre =
      compactAccountText(debt?.conceptoNombre) || "Concepto";
    const last = segments[segments.length - 1];
    const sameSegment =
      last &&
      last.conceptoNombre === conceptoNombre &&
      last.endMes + 1 === mes &&
      !last.cancelled;

    if (sameSegment) {
      last.endMes = mes;
      last.endLabel = debt?.mesLabel || `Mes ${mes}`;
      last.months.push(mes);
      last.debts.push(debt);
      last.subtotal += Number(debt?.subtotal || 0);
      last.pagos += Number(debt?.pagos || 0);
      last.saldo += Number(debt?.saldo || 0);
      last.hasRecargo = last.hasRecargo || Boolean(debt?.hasRecargo);
      return;
    }

    segments.push({
      conceptoNombre,
      accion:
        debt?.originalConceptoNombre &&
        debt.originalConceptoNombre !== conceptoNombre
          ? "cambio"
          : "original",
      periodoId: debt?.linkedChangePeriodoId || null,
      startMes: mes,
      endMes: mes,
      startLabel: debt?.mesLabel || `Mes ${mes}`,
      endLabel: debt?.mesLabel || `Mes ${mes}`,
      months: [mes],
      debts: [debt],
      subtotal: Number(debt?.subtotal || 0),
      pagos: Number(debt?.pagos || 0),
      saldo: Number(debt?.saldo || 0),
      hasRecargo: Boolean(debt?.hasRecargo),
      cancelled: false,
    });
  });
  return segments;
};

const buildDifferentialsFromDebts = (items) => {
  const byDocument = new Map();
  items.forEach((debt) => {
    const documento = Number(debt?.documento || 0);
    if (!documento) return;
    const current = byDocument.get(documento) || {
      documento,
      conceptoNombre: debt?.conceptoNombre || "Diferencia",
      monto: 0,
      pagos: 0,
      saldo: 0,
    };
    current.monto += Number(debt?.subtotal || 0);
    current.pagos += Number(debt?.pagos || 0);
    current.saldo += Number(debt?.saldo || 0);
    byDocument.set(documento, current);
  });
  return Array.from(byDocument.values());
};

const accountTimelineGroups = computed(() => {
  const grouped = new Map();

  filteredDebts.value.forEach((debt, index) => {
    const documentId = Number(debt?.documento || 0);
    const parentId = Number(debt?.parentDocumento || 0);
    const groupId = parentId || documentId || `row-${index}`;
    const group = grouped.get(groupId) || {
      documento: groupId,
      rows: [],
      differentialRows: [],
    };

    if (parentId) group.differentialRows.push(debt);
    else group.rows.push(debt);
    grouped.set(groupId, group);
  });

  return Array.from(grouped.values()).map((group) => {
    const documentId = Number(group.documento || 0);
    const sourceDebt =
      debts.value.find((debt) => Number(debt?.documento || 0) === documentId) ||
      group.rows[0] ||
      group.differentialRows[0];
    const timeline = sourceDebt?.documentTimeline || null;
    const visibleRows = group.rows.length ? group.rows : group.differentialRows;
    const segments = buildSegmentsFromDebts(visibleRows);
    const timelineDifferentials = Array.isArray(timeline?.linkedDifferentials)
      ? timeline.linkedDifferentials
      : [];
    const visibleDifferentials = buildDifferentialsFromDebts(
      group.differentialRows,
    );
    const differentialByDocument = new Map();
    timelineDifferentials.forEach((item) => {
      const key = Number(item?.documento || 0);
      if (!key) return;
      differentialByDocument.set(key, {
        documento: key,
        conceptoNombre: item?.conceptoNombre || "Diferencia",
        monto: Number(item?.monto || 0),
        pagos: Number(item?.pagos || 0),
        saldo: Number(item?.saldo || 0),
      });
    });
    visibleDifferentials.forEach((item) => {
      const key = Number(item?.documento || 0);
      if (!key) return;
      differentialByDocument.set(key, item);
    });

    const allDebts = [
      ...debts.value.filter((debt) => Number(debt?.documento || 0) === documentId),
      ...debts.value.filter(
        (debt) => Number(debt?.parentDocumento || 0) === documentId,
      ),
    ];
    const resolvedDebts = allDebts.length ? allDebts : visibleRows;
    const paymentItems = buildPaymentItems(resolvedDebts);
    const pendingDebts = resolvedDebts.filter(
      (debt) => Number(debt?.saldo || 0) > 0,
    );
    const pendingTotal = pendingDebts.reduce(
      (sum, debt) => sum + Number(debt?.saldo || 0),
      0,
    );
    const totalMonths =
      segments.reduce((max, segment) => Math.max(max, Number(segment.endMes || 1)), 1) ||
      Number(timeline?.totalMonths || 1) ||
      1;
    const firstSegment = segments[0];
    const lastSegment = segments[segments.length - 1];
    const rangeLabel = firstSegment
      ? firstSegment.startMes === lastSegment.endMes
        ? timelineSegmentRange(firstSegment)
        : `Mes ${firstSegment.startMes}-${lastSegment.endMes}`
      : `${totalMonths} meses`;

    return {
      documento: group.documento,
      conceptoNombre:
        firstSegment?.conceptoNombre ||
        timeline?.conceptoNombre ||
        sourceDebt?.conceptoNombre ||
        "Concepto",
      totalMonths,
      rangeLabel,
      segments,
      linkedDifferentials: Array.from(differentialByDocument.values()),
      allDebts: resolvedDebts,
      paymentItems,
      pendingDebts,
      pendingTotal,
    };
  });
});

const visibleValidDebts = computed(() =>
  filteredDebts.value.filter((debt) => Number(debt.saldo || 0) > 0),
);
const allVisibleDebtsSelected = computed(() => {
  if (!visibleValidDebts.value.length) return false;
  const selectedKeys = new Set(selectedDebts.value.map(debtKey));
  return visibleValidDebts.value.every((debt) =>
    selectedKeys.has(debtKey(debt)),
  );
});
const accountFooterLabel = computed(() => {
  if (!debts.value.length) return "Sin conceptos en este ciclo";
  return `Mostrando ${filteredDebts.value.length} de ${debts.value.length} conceptos`;
});
const accountSummaryMetrics = computed(() => [
  {
    label: "Saldo actual",
    value: `$${format(accountDebtTotal.value)}`,
    tone: "success",
  },
  {
    label: "Pagos",
    value: `$${format(accountPaidTotal.value)}`,
    tone: "success",
  },
  {
    label: "Saldo vencido",
    value: `$${format(accountOverdueTotal.value)}`,
    tone: "danger",
  },
  {
    label: "Saldo por vencer",
    value: `$${format(accountUpcomingTotal.value)}`,
    tone: "info",
  },
]);
const selectedCicloKey = computed(() => normalizeCicloKey(state.value.ciclo));
const selectedCicloLabel = computed(() =>
  formatCicloLabel(selectedCicloKey.value),
);
const resolvedNivelLabel = computed(() => studentNivelLabel(props.student));
const studentMissingGroup = (student) => !studentGroupLabel(student);

const studentGroupInlineLabel = (student) => {
  const group = studentGroupLabel(student);
  return group ? group : "Sin grupo";
};
const accountCacheOptions = computed(() => ({
  matricula: props.student?.matricula || "",
  ciclo: selectedCicloKey.value,
}));
const currentAccountContextKey = computed(() =>
  getAccountStateCacheKey(accountCacheOptions.value),
);
const showBlockingAccountLoader = computed(
  () =>
    loading.value && !hasRenderedAccountState.value && debts.value.length === 0,
);
const showAccountLoadFailure = computed(() =>
  !loading.value && !hasRenderedAccountState.value && accountStateSyncState.value.status === 'failed' && !debts.value.length,
);
const accountSyncVisible = computed(
  () =>
    accountStateSyncState.value.status !== "idle" &&
    Boolean(accountStateSyncState.value.message),
);
const accountSyncLabel = computed(
  () =>
    ({
      cached: "Datos locales",
      syncing: "Actualizando",
      updated: "Actualizado",
      failed: "Sin actualizar",
      idle: "",
    })[accountStateSyncState.value.status] || "",
);
const resolvedTipoIngreso = computed(() =>
  resolveTipoIngreso(props.student, selectedCicloKey.value, {
    enrollmentConcepts: props.tipoIngresoConcepts.length ? props.tipoIngresoConcepts : props.externalConcepts,
  }),
);
const resolvedTipoIngresoLabel = computed(() =>
  formatTipoIngresoValue(resolvedTipoIngreso.value),
);
const progressPaidWidth = (debt) =>
  `${isZeroChargeWithoutPayment(debt) ? 0 : Math.min(100, Number(debt.porcentajePagoReal ?? debt.porcentajePagado) || 0)}%`;
const progressCleanupWidth = (debt) =>
  `${Math.min(100, Number(debt.porcentajeDepurado) || 0)}%`;
const progressColor = (debt) =>
  Number(debt.porcentajePagado) >= 100 && Number(debt.pagosDepurados) <= 0
    ? "#70b34f"
    : "#d8b449";
const progressStatusLabel = (debt) => {
  const noCharge = zeroChargeLabel(debt);
  if (noCharge) return noCharge;
  const paid = Math.round(Number(debt.porcentajePagado) || 0);
  if (Number(debt.pagosDepurados) > 0 && debt.saldo <= 0) return "100%";
  if (paid >= 100 || debt.saldo <= 0) return "100%";
  return `${Math.max(0, Math.min(100, paid))}%`;
};

const timelineSegmentRange = (segment) => {
  const start = Number(segment?.startMes || 1);
  const end = Number(segment?.endMes || start);
  return start === end ? `Mes ${start}` : `Mes ${start}-${end}`;
};
const timelineSegmentTone = (segment) => {
  if (segment?.cancelled || segment?.accion === "cancelacion")
    return "cancelled";
  if (segment?.accion === "cambio") return "changed";
  return "base";
};
const debtKey = (debt) => `${debt?.documento || ""}-${debt?.mes || ""}`;
const debtRenderKey = (debt, index) => {
  const baseKey = debtKey(debt);
  let occurrence = 0;

  for (let cursor = 0; cursor < index; cursor += 1) {
    if (debtKey(filteredDebts.value[cursor]) === baseKey) occurrence += 1;
  }

  return occurrence ? `${baseKey}::${occurrence}` : baseKey;
};

const detailShellStyle = computed(() => {
  if (!detailsExpanded.value || !expandedShellBounds.value) return {};
  return {
    "--detail-expanded-left": `${expandedShellBounds.value.left}px`,
    "--detail-expanded-width": `${expandedShellBounds.value.width}px`,
  };
});
const detailShellRootStyle = computed(() => detailShellStyle.value);

const getExpandedBoundsReference = () => {
  if (detailsExpanded.value && detailsPlaceholder.value)
    return detailsPlaceholder.value;
  const element = detailsShell.value;
  return element?.closest?.(".student-detail-panel") || element;
};

const updateExpandedShellBounds = () => {
  if (typeof window === "undefined") return;

  const reference = getExpandedBoundsReference();
  const rect = reference?.getBoundingClientRect?.();
  if (!rect) return;

  const viewportWidth = Math.max(
    320,
    window.innerWidth ||
      document.documentElement?.clientWidth ||
      rect.right ||
      0,
  );
  const minimumUsefulWidth = Math.min(360, viewportWidth);
  const left = Math.max(
    0,
    Math.min(Math.round(rect.left), viewportWidth - minimumUsefulWidth),
  );
  const width = Math.max(minimumUsefulWidth, Math.ceil(viewportWidth - left));

  expandedShellBounds.value = { left, width };
};

let expandedBoundsFrame = null;
const scheduleExpandedShellBoundsUpdate = () => {
  if (typeof window === "undefined" || !detailsExpanded.value) return;
  if (expandedBoundsFrame) window.cancelAnimationFrame(expandedBoundsFrame);
  expandedBoundsFrame = window.requestAnimationFrame(() => {
    expandedBoundsFrame = null;
    updateExpandedShellBounds();
  });
};

const finishDetailLayoutTransition = (element) => {
  detailTransitioning.value = false;
  if (!element) return;

  element.style.transition = "";
  element.style.transformOrigin = "";
  element.style.transform = "";
};

const setDetailsExpanded = async (expanded) => {
  if (detailsExpanded.value === expanded || detailTransitioning.value) return;

  const element = detailsShell.value;
  if (!element || typeof window === "undefined") {
    detailsExpanded.value = expanded;
    return;
  }

  if (expanded) updateExpandedShellBounds();

  const first = element.getBoundingClientRect();
  detailTransitioning.value = true;
  detailsExpanded.value = expanded;
  closeMenu();
  await nextTick();
  if (expanded) updateExpandedShellBounds();

  const last = element.getBoundingClientRect();
  const deltaX = first.left - last.left;
  const deltaY = first.top - last.top;
  const scaleX = first.width / Math.max(last.width, 1);
  const scaleY = first.height / Math.max(last.height, 1);

  element.style.transformOrigin = "top right";
  element.style.transform = `translate(${deltaX}px, ${deltaY}px) scale(${scaleX}, ${scaleY})`;
  element.style.transition = "none";

  element.getBoundingClientRect();

  window.requestAnimationFrame(() => {
    element.style.transition =
      "transform 620ms cubic-bezier(0.16, 1, 0.3, 1), border-color 240ms ease, box-shadow 240ms ease";
    element.style.transform = "";

    window.setTimeout(() => finishDetailLayoutTransition(element), 660);
  });
};

const toggleDetailsExpanded = () => setDetailsExpanded(!detailsExpanded.value);

onMounted(() => {
  if (typeof window === "undefined") return;
  window.addEventListener("resize", scheduleExpandedShellBoundsUpdate, {
    passive: true,
  });
  window.visualViewport?.addEventListener?.(
    "resize",
    scheduleExpandedShellBoundsUpdate,
    { passive: true },
  );
});

const clearAccountRefreshTimer = () => {
  if (!accountRefreshTimer) return;
  clearTimeout(accountRefreshTimer);
  accountRefreshTimer = null;
};

const startAccountRefresh = () => {
  clearAccountRefreshTimer();
  accountRefreshStartedAt = Date.now();
  if (!isAccountRefreshing.value) isAccountRefreshing.value = true;
};

const stopAccountRefresh = () => {
  if (!isAccountRefreshing.value) return;

  clearAccountRefreshTimer();
  const elapsed = Date.now() - accountRefreshStartedAt;
  const remaining = Math.max(ACCOUNT_REFRESH_MIN_VISIBLE_MS - elapsed, 0);

  accountRefreshTimer = setTimeout(() => {
    isAccountRefreshing.value = false;
    accountRefreshTimer = null;
  }, remaining);
};

const resetAccountInteraction = () => {
  selectedDebts.value = [];
  selectedPaymentKeys.value = new Set();
  expandedPaymentDebtKeys.value = new Set();
  selectedPaymentForCancel.value = null;
  selectedConceptDebt.value = null;
  selectedTuitionDebt.value = null;
  selectedTuitionMode.value = 'adjust';
  showPaymentModal.value = false;
  showDocModal.value = false;
  showInvoiceModal.value = false;
  showPaymentCancelModal.value = false;
  showConceptModal.value = false;
  showTuitionAmountModal.value = false;
  showNoAdeudoModal.value = false;
};

const applyAccountDebts = async (
  nextDebts,
  { preserveInteraction = true } = {},
) => {
  const scrollEl = accountTableWrap.value;
  const scrollTop = scrollEl?.scrollTop || 0;
  const selectedKeys = preserveInteraction
    ? new Set(selectedDebts.value.map(debtKey))
    : new Set();
  const selectedConceptKey =
    preserveInteraction && selectedConceptDebt.value
      ? debtKey(selectedConceptDebt.value)
      : null;
  const freshDebts = dedupePaymentTargets(Array.isArray(nextDebts) ? nextDebts : []);

  debts.value = freshDebts;
  hasRenderedAccountState.value = true;

  if (preserveInteraction) {
    const preserveInvoiceSelection = showInvoiceModal.value;
    const refreshedSelection = freshDebts.filter(
      (debt) =>
        selectedKeys.has(debtKey(debt)) &&
        (preserveInvoiceSelection || Number(debt.saldo || 0) > 0),
    );
    selectedDebts.value =
      preserveInvoiceSelection &&
      selectedDebts.value.length &&
      !refreshedSelection.length
        ? selectedDebts.value
        : refreshedSelection;
    const freshDebtKeys = new Set(freshDebts.map(debtKey));
    expandedPaymentDebtKeys.value = new Set(
      Array.from(expandedPaymentDebtKeys.value).filter((key) =>
        freshDebtKeys.has(key),
      ),
    );
    prunePaymentSelection(freshDebts);
    if (selectedConceptKey) {
      selectedConceptDebt.value =
        freshDebts.find((debt) => debtKey(debt) === selectedConceptKey) ||
        selectedConceptDebt.value;
    }
  } else {
    resetAccountInteraction();
  }

  await nextTick();
  if (scrollEl && accountTableWrap.value === scrollEl) {
    accountTableWrap.value.scrollTop = scrollTop;
  }
};

const loadDebts = async (options = {}) => {
  if (!props.student?.matricula) return;

  const { useCache = true, preserveInteraction = true } = options || {};
  const requestId = ++debtsRequestId;
  const cicloKey = selectedCicloKey.value;
  const cacheOptions = accountCacheOptions.value;
  const contextKey = currentAccountContextKey.value;
  const contextChanged = visibleAccountContextKey.value !== contextKey;

  if (contextChanged) {
    visibleAccountContextKey.value = contextKey;
    hasRenderedAccountState.value = false;
    accountSearchQuery.value = "";
    accountFilter.value = "all";
    resetAccountInteraction();
  }

  const shouldPreserveInteraction = preserveInteraction && !contextChanged;
  if (Array.isArray(props.visualLabDebts)) {
    await applyAccountDebts(props.visualLabDebts, {
      preserveInteraction: shouldPreserveInteraction,
    });
    loading.value = false;
    setAccountStateSyncState({
      status: "updated",
      message: "Visual lab con datos sinteticos.",
      lastUpdatedAt: new Date().toISOString(),
      recordCount: props.visualLabDebts.length,
      hasCache: true,
      error: null,
    });
    return;
  }

  const cached = useCache ? readCachedAccountState(cacheOptions) : null;
  const hasCachedAccountState = Boolean(cached);
  if (contextChanged && !hasCachedAccountState) {
    debts.value = [];
  }
  const hadVisibleAccountState =
    hasRenderedAccountState.value || debts.value.length > 0;

  if (hasCachedAccountState) {
    await applyAccountDebts(cached.debts, {
      preserveInteraction: shouldPreserveInteraction,
    });
    loading.value = false;
    setAccountStateSyncState({
      status: "cached",
      message: "Mostrando estado de cuenta desde caché local.",
      lastUpdatedAt: cached.savedAt,
      recordCount: cached.count,
      hasCache: true,
      error: null,
    });
  } else if (!hadVisibleAccountState) {
    loading.value = true;
  } else {
    loading.value = false;
  }

  setAccountStateSyncState({
    status: "syncing",
    message: hasCachedAccountState
      ? "Estado de cuenta visible desde caché local mientras se actualiza."
      : "Actualizando estado de cuenta en segundo plano.",
    recordCount: hasCachedAccountState ? cached.count : debts.value.length,
    hasCache: hasCachedAccountState || hadVisibleAccountState,
    error: null,
  });

  try {
    const res = await $fetch(`/api/students/${props.student.matricula}/debts`, {
      params: { ciclo: cicloKey },
      retry: 0,
      timeout: 60000,
    });
    if (
      requestId !== debtsRequestId ||
      currentAccountContextKey.value !== contextKey
    )
      return;

    const freshDebts = Array.isArray(res) ? res : [];
    await applyAccountDebts(freshDebts, {
      preserveInteraction: shouldPreserveInteraction,
    });
    const cacheWritten = writeCachedAccountState(cacheOptions, freshDebts);
    const updatedAt = new Date().toISOString();

    setAccountStateSyncState({
      status: "updated",
      message: cacheWritten
        ? "Estado de cuenta actualizado y guardado en caché local."
        : "Estado de cuenta actualizado. No se pudo guardar la caché local.",
      lastUpdatedAt: updatedAt,
      recordCount: freshDebts.length,
      hasCache: cacheWritten || hasCachedAccountState,
      error: cacheWritten ? null : "account-cache-write-failed",
    });
  } catch (e) {
    if (
      requestId !== debtsRequestId ||
      currentAccountContextKey.value !== contextKey
    )
      return;

    const canKeepWorking =
      hasCachedAccountState ||
      hasRenderedAccountState.value ||
      debts.value.length > 0;
    setAccountStateSyncState({
      status: "failed",
      message: canKeepWorking
        ? "No se pudo actualizar. Se conserva el estado de cuenta disponible."
        : "No se pudo cargar el estado de cuenta.",
      recordCount: debts.value.length,
      hasCache: canKeepWorking,
      error: e?.data?.message || e?.message || "account-state-sync-failed",
    });

    if (!canKeepWorking)
      console.error("[EstadoCuentaDebug] Estado de Cuenta error", e);
  } finally {
    if (
      requestId === debtsRequestId &&
      currentAccountContextKey.value === contextKey
    )
      loading.value = false;
  }
};

const loadSiblings = async () => {
  try {
    const res = await $fetch(
      `/api/students/${props.student.matricula}/siblings`,
      {
        params: { ciclo: normalizeCicloKey(state.value.ciclo) },
      },
    );
    siblings.value = Array.isArray(res) ? res : res?.siblings || [];
    siblingSource.value = Array.isArray(res) ? "legacy" : res?.source || "none";
  } catch (e) {}
};

const clearSiblingLinks = async () => {
  if (!siblings.value.length || siblingSource.value !== "local") return;
  if (!confirm("Limpiar los vinculos familiares locales de este grupo?"))
    return;

  try {
    await $fetch(`/api/students/${props.student.matricula}/siblings`, {
      method: "DELETE",
    });
    siblings.value = [];
    siblingSource.value = "none";
    show("Vinculos familiares limpiados", "success");
    emit("refresh");
  } catch (e) {
    show("Error al limpiar vinculos familiares", "danger");
  }
};

let photoRetryTimer = null;
let photoLoadVersion = 0;
let photoDisposed = false;
const loadPhoto = async (attempt = 0, version = ++photoLoadVersion) => {
  const matricula = normalizePhotoMatricula(props.student?.matricula);
  if (!matricula || !process.client || photoDisposed) return;
  if (attempt === 0) {
    clearTimeout(photoRetryTimer);
    photoRetryTimer = null;
    photoUrl.value = readStudentPhoto(matricula) || props.student?.photoUrl || null;
  }
  const isCurrent = () => !photoDisposed && version === photoLoadVersion && normalizePhotoMatricula(props.student?.matricula) === matricula;
  photoLoading.value = true;
  try {
    const photo = await loadStudentPhoto(matricula, { refreshMissing: attempt === 0 });
    if (!isCurrent()) return;
    if (photo) {
      photoUrl.value = photo;
      emit("photo-loaded", { matricula, photoUrl: photo });
    }
  } catch (error) {
    if (isCurrent() && attempt < 3) {
      photoRetryTimer = setTimeout(() => {
        photoRetryTimer = null;
        if (isCurrent()) loadPhoto(attempt + 1, version);
      }, [4000, 12000, 30000][attempt]);
    } else if (isCurrent()) {
      console.warn("[StudentPhoto] Detail lookup did not recover", { matricula, status: error?.statusCode || error?.response?.status || 0 });
    }
  } finally {
    if (isCurrent()) photoLoading.value = false;
  }
};

watch(
  () => [
    props.student?.matricula,
    normalizeCicloKey(state.value.ciclo),
  ],
  () => {
    showTalleresInfo.value = false;
    if (props.student) {
      loadDebts({ useCache: true });
      loadSiblings();
      loadServicios();
      loadTalleresInfo();
    }
  },
  { immediate: true },
);

watch(
  () => ({
    status: accountStateSyncState.value.status,
    hasCache: accountStateSyncState.value.hasCache,
    rendered: hasRenderedAccountState.value,
    count: debts.value.length,
  }),
  ({ status, hasCache, rendered, count }) => {
    if (status === "syncing" && (hasCache || rendered || count > 0)) {
      startAccountRefresh();
    } else {
      stopAccountRefresh();
    }
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  photoDisposed = true;
  photoLoadVersion++;
  clearTimeout(photoRetryTimer);
  if (typeof window !== "undefined") {
    window.removeEventListener("resize", scheduleExpandedShellBoundsUpdate);
    window.visualViewport?.removeEventListener?.(
      "resize",
      scheduleExpandedShellBoundsUpdate,
    );
    if (expandedBoundsFrame) window.cancelAnimationFrame(expandedBoundsFrame);
  }
  clearAccountRefreshTimer();
  finishDetailLayoutTransition(detailsShell.value);
});

watch(
  () => props.student?.matricula,
  () => {
    accountSearchQuery.value = "";
    accountFilter.value = "all";
    selectedPaymentKeys.value = new Set();
    expandedPaymentDebtKeys.value = new Set();
    photoUrl.value = null;
    photoLoading.value = false;
    if (props.student) {
      loadPhoto();
      loadServicios();
    }
  },
  { immediate: true },
);

watch(detailsExpanded, (expanded) => {
  if (expanded) {
    scheduleExpandedShellBoundsUpdate();
  } else {
    expandedShellBounds.value = null;
  }
});

watch(
  () => props.student?.matricula,
  () => {
    closeMenu();
    if (detailsExpanded.value) setDetailsExpanded(false);
  },
);

const toggleAll = (e) => {
  const visibleKeys = new Set(visibleValidDebts.value.map(debtKey));

  if (e.target.checked) {
    const hiddenSelectedDebts = selectedDebts.value.filter(
      (debt) => !visibleKeys.has(debtKey(debt)),
    );
    selectedDebts.value = [...hiddenSelectedDebts, ...visibleValidDebts.value];
    return;
  }

  selectedDebts.value = selectedDebts.value.filter(
    (debt) => !visibleKeys.has(debtKey(debt)),
  );
};
const allPaymentItems = computed(() => buildPaymentItems(debts.value));
const receiptablePaymentCount = computed(() =>
  allPaymentItems.value.filter((item) => !item.cancelled).length,
);
const selectedPaymentKeyList = computed(() =>
  Array.from(selectedPaymentKeys.value),
);
const selectedPaymentItems = computed(() =>
  allPaymentItems.value.filter(
    (item) =>
      !item.cancelled &&
      selectedPaymentKeys.value.has(paymentItemKey(item)),
  ),
);
const selectedReceiptCount = computed(() => selectedPaymentItems.value.length);
const studentInvoiceCount = computed(() =>
  Math.max(studentInvoiceTotalCount.value, studentInvoices.value.length),
);
const studentInvoiceTotal = computed(() =>
  studentInvoices.value
    .filter((invoice) => {
      const status = String(invoice?.status || '').toLowerCase();
      const cancellation = String(invoice?.cancellationStatus || '').toLowerCase();
      return status !== 'canceled' && cancellation !== 'accepted';
    })
    .reduce((sum, invoice) => sum + Number(invoice?.total || 0), 0),
);
const filteredStudentInvoices = computed(() => {
  const queryValue = String(invoiceSearchQuery.value || '').trim().toLowerCase();
  if (!queryValue) return studentInvoices.value;
  return studentInvoices.value.filter((invoice) => {
    const sourceText = (invoice?.sourcePayments || [])
      .map((source) => [source?.folio, source?.folioPlantel, source?.documento, source?.concepto, source?.ciclo].filter(Boolean).join(' '))
      .join(' ');
    return [
      invoice?.folio,
      invoice?.uuid,
      invoice?.providerInvoiceId,
      invoice?.receiverName,
      invoice?.receiverTaxId,
      invoice?.receiverEmail,
      sourceText,
    ].some((value) => String(value || '').toLowerCase().includes(queryValue));
  });
});
const studentInvoiceLinks = computed(() => {
  const links = {};
  studentInvoices.value.forEach((invoice) => {
    const status = String(invoice?.status || '').toLowerCase();
    const cancellation = String(invoice?.cancellationStatus || '').toLowerCase();
    // A cancellation already in progress must not reserve the payment: users can
    // refacture immediately while the SAT/provider finishes resolving the prior CFDI.
    if (status === 'canceled' || ['accepted', 'pending', 'verifying'].includes(cancellation)) return;
    (invoice?.sourcePayments || []).forEach((source) => {
      if (source?.folio) links[`folio:${source.folio}`] = invoice;
      const folioPlantel = String(source?.folioPlantel || '').trim().toUpperCase();
      if (folioPlantel) links[`plantel:${folioPlantel}`] = invoice;
    });
  });
  return links;
});

const legacyInvoiceCancellationStatus = (invoice) => {
  const raw = String(
    invoice?.cancellation_status
      || invoice?.cancel_status
      || invoice?.cancel_status_code
      || '',
  ).trim().toLowerCase();
  const label = String(
    invoice?.cancel_status_label
      || invoice?.cancellation_status_label
      || '',
  ).trim().toLowerCase();
  const combined = `${raw} ${label}`;
  if (combined.includes('pending') || combined.includes('pendiente')) return 'pending';
  if (combined.includes('accepted') || combined.includes('acept')) return 'accepted';
  if (combined.includes('rejected') || combined.includes('rechaz')) return 'rejected';
  if (combined.includes('cancel')) return 'accepted';
  return raw && raw !== 'null' ? raw : 'none';
};

const normalizeLegacyInvoice = (invoice) => {
  const providerInvoiceId = String(invoice?.invoice_id || invoice?.id || '').trim();
  const series = String(invoice?.series || invoice?.serie || '').trim().toUpperCase();
  const folioNumber = invoice?.folio_number ?? invoice?.folioNumber ?? '';
  const folio = String(invoice?.folio || `${series}${folioNumber || ''}`).trim();
  const externalId = String(invoice?.external_id || invoice?.externalId || '').trim();

  return {
    id: providerInvoiceId,
    providerInvoiceId,
    uuid: String(invoice?.uuid || invoice?.cfdi_uuid || '').trim(),
    series,
    folioNumber,
    folio,
    status: String(invoice?.status || '').trim().toLowerCase() || 'valid',
    cancellationStatus: legacyInvoiceCancellationStatus(invoice),
    issuedAt: invoice?.created_at || invoice?.issued_at || invoice?.date || '',
    receiverName: String(invoice?.customer_name || invoice?.customer?.legal_name || '').trim(),
    receiverTaxId: String(invoice?.customer_tax_id || invoice?.customer?.tax_id || '').trim().toUpperCase(),
    receiverEmail: String(invoice?.customer_email || invoice?.customer?.email || '').trim(),
    total: Number(invoice?.total || invoice?.amount || 0),
    paymentForm: String(invoice?.payment_form || '').trim(),
    sourcePayments: externalId ? [{ folioPlantel: externalId }] : [],
    actionable: Boolean(providerInvoiceId),
  };
};

const LEGACY_INVOICE_API_URL = '/api';

const fetchLegacyInvoices = async ({
  matricula = '',
  tax_id,
  q = '',
  status = '',
  cancel_status = '',
  date_from = '',
  date_to = '',
  series = '',
  sort_by = 'created_at',
  sort_dir = 'desc',
  page = 1,
  limit = 20,
}) => {
  const params = new URLSearchParams({
    matricula,
    tax_id,
    q,
    status,
    cancel_status,
    date_from,
    date_to,
    series,
    sort_by,
    sort_dir,
    page: String(page),
    limit: String(limit),
  });

  Object.keys([...params]).forEach((key) => {
    if (!params.get(key) || params.get(key) === '') params.delete(key);
  });

  const response = await fetch(`${LEGACY_INVOICE_API_URL}/invoices?${params.toString()}`);
  const result = await response.json();
  if (!result?.success) throw new Error(result?.error || 'Error al listar las facturas.');
  return result;
};

const LEGACY_INVOICE_PAGE_LIMIT = 20;

const loadStudentInvoices = async ({ force = false, silent = false, page = studentInvoicePage.value } = {}) => {
  const matricula = String(props.student?.matricula || '').trim();
  const requestedPage = Math.max(1, Number(page) || 1);
  if (!matricula) return;
  if (Array.isArray(props.visualLabDebts)) {
    studentInvoices.value = Array.isArray(props.visualLabInvoices) ? props.visualLabInvoices : [];
    studentInvoicePage.value = 1;
    studentInvoicePages.value = 1;
    studentInvoiceTotalCount.value = studentInvoices.value.length;
    studentInvoicesLoading.value = false;
    studentInvoicesError.value = '';
    studentInvoicesWarning.value = '';
    studentInvoicesLoadedKey.value = `${matricula}|visual`;
    return;
  }

  const key = `${matricula}|${requestedPage}`;
  if (!force && studentInvoicesLoadedKey.value === key) return;
  const requestId = ++studentInvoicesRequestId;
  if (!silent || !studentInvoices.value.length) studentInvoicesLoading.value = true;
  studentInvoicesError.value = '';
  studentInvoicesWarning.value = '';

  try {
    const companyResponse = await fetch(
      `${LEGACY_INVOICE_API_URL}/getCompanyData?matricula=${encodeURIComponent(matricula)}`,
    );
    const companyResult = await companyResponse.json();
    if (!companyResult?.success || !companyResult?.data) {
      throw new Error(companyResult?.error || 'No se pudo cargar la información fiscal del alumno.');
    }

    const taxId = String(companyResult.data.tax_id || '').trim().toUpperCase();
    if (!/^([A-ZÑ&]{3,4}) ?(?:- ?)?(\d{2})(\d{2})(\d{2})([A-Z\d]{3})$/i.test(taxId)) {
      throw new Error('El alumno no tiene un RFC fiscal válido guardado.');
    }

    const result = await fetchLegacyInvoices({
      matricula,
      tax_id: taxId,
      q: '',
      status: '',
      cancel_status: '',
      date_from: '',
      date_to: '',
      series: '',
      sort_by: 'created_at',
      sort_dir: 'desc',
      page: requestedPage,
      limit: LEGACY_INVOICE_PAGE_LIMIT,
    });

    if (requestId !== studentInvoicesRequestId || String(props.student?.matricula || '').trim() !== matricula) return;
    const invoices = Array.isArray(result?.invoices) ? result.invoices : [];
    const resolvedPage = Math.max(1, Number(result?.page) || requestedPage);
    const resolvedPages = Math.max(1, Number(result?.pages) || 1);
    studentInvoices.value = invoices.map(normalizeLegacyInvoice);
    studentInvoicePage.value = Math.min(resolvedPage, resolvedPages);
    studentInvoicePages.value = resolvedPages;
    studentInvoiceTotalCount.value = Math.max(0, Number(result?.total) || invoices.length);
    studentInvoicesLoadedKey.value = `${matricula}|${studentInvoicePage.value}`;
    studentInvoiceFetchTimes.set(matricula, Date.now());
  } catch (error) {
    if (requestId !== studentInvoicesRequestId) return;
    studentInvoicesError.value = error?.data?.message || error?.message || 'No se pudo cargar el historial de facturas.';
    if (studentInvoices.value.length) {
      studentInvoicesWarning.value = `No se pudo actualizar el listado del proveedor. Se conservan los datos visibles. ${studentInvoicesError.value}`;
    }
    if (!silent) show(studentInvoicesError.value, 'danger');
  } finally {
    if (requestId === studentInvoicesRequestId) studentInvoicesLoading.value = false;
  }
};

const changeStudentInvoicePage = (page) => {
  const nextPage = Math.min(studentInvoicePages.value, Math.max(1, Number(page) || 1));
  if (nextPage === studentInvoicePage.value || studentInvoicesLoading.value) return;
  studentInvoicePage.value = nextPage;
  void loadStudentInvoices({ force: true, page: nextPage });
};

const downloadStudentInvoice = (invoice, format) => {
  if (!invoice?.providerInvoiceId) return;
  const url = `/api/downloadInvoice/${encodeURIComponent(invoice.providerInvoiceId)}/${format}?matricula=${encodeURIComponent(props.student?.matricula || '')}`;
  window.open(url, '_blank', 'noopener');
};

const emailStudentInvoice = async (invoice) => {
  if (!invoice?.providerInvoiceId) return;
  const email = window.prompt('Correo para enviar la factura:', invoice.receiverEmail || props.student?.correo || '');
  if (email === null) return;
  if (!/^\S+@\S+\.\S+$/.test(String(email || '').trim())) {
    show('El correo electrónico no es válido.', 'danger');
    return;
  }
  try {
    const response = await $fetch('/api/sendInvoiceEmail', {
      method: 'POST',
      body: { invoice_id: invoice.providerInvoiceId, email: String(email).trim(), matricula: props.student?.matricula || '' },
    });
    if (response?.success === false) {
      throw new Error(response?.error || response?.message || 'El proveedor no pudo enviar la factura.');
    }
    show('Factura enviada por correo.', 'success');
  } catch (error) {
    show(error?.data?.message || error?.message || 'No se pudo enviar la factura.', 'danger');
  }
};

const cancelStudentInvoice = async (invoice) => {
  if (!invoice?.providerInvoiceId) return;
  const motive = window.prompt('Motivo de cancelación SAT (01, 02, 03, 04):', '03');
  if (!motive) return;
  const normalizedMotive = String(motive).trim();
  if (!['01', '02', '03', '04'].includes(normalizedMotive)) {
    show('El motivo SAT debe ser 01, 02, 03 o 04.', 'danger');
    return;
  }
  let substitutionFolio = '';
  if (normalizedMotive === '01') {
    substitutionFolio = String(window.prompt('UUID de la factura que sustituye:', '') || '').trim();
    if (!substitutionFolio) {
      show('El motivo 01 requiere el UUID de sustitución.', 'danger');
      return;
    }
  }
  if (!window.confirm(`Solicitar la cancelación de la factura ${invoice.folio || invoice.providerInvoiceId}?`)) return;

  try {
    const response = await $fetch(`/api/invoices/${encodeURIComponent(invoice.providerInvoiceId)}/cancel`, {
      method: 'POST',
      body: {
        matricula: props.student?.matricula || '',
        motive: normalizedMotive,
        ...(substitutionFolio ? { substitution_folio: substitutionFolio } : {}),
      },
    });
    if (response?.success === false) {
      throw new Error(response?.error || response?.message || 'El proveedor rechazó la cancelación.');
    }
    show('Solicitud de cancelación enviada.', 'success');
    await loadStudentInvoices({ force: true });
  } catch (error) {
    show(error?.data?.message || error?.message || 'No se pudo solicitar la cancelación.', 'danger');
  }
};

const openLinkedInvoice = (invoice) => {
  if (!invoice) return;
  invoiceHighlightId.value = String(invoice.providerInvoiceId || invoice.id || '');
  invoiceSearchQuery.value = invoice.folio || invoice.providerInvoiceId || '';
  setAccountView('invoices');
};

watch(
  () => props.student?.matricula,
  (matricula, previousMatricula) => {
    if (matricula !== previousMatricula) {
      studentInvoices.value = [];
      studentInvoicesLoadedKey.value = '';
      studentInvoicePage.value = 1;
      studentInvoicePages.value = 1;
      studentInvoiceTotalCount.value = 0;
      invoiceSearchQuery.value = '';
      invoiceHighlightId.value = '';
    }
    void loadStudentInvoices({ force: false, silent: accountViewMode.value !== 'invoices' });
  },
  { immediate: true },
);

const isDepurationLedgerItem = (item) =>
  String(item?.payment?.formaDePago || '').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').toLowerCase().trim() === 'depuracion';

const prunePaymentSelection = (debtList = debts.value) => {
  const validKeys = new Set(
    buildPaymentItems(debtList)
      .filter((item) => !item.cancelled && !isDepurationLedgerItem(item))
      .map(paymentItemKey),
  );
  selectedPaymentKeys.value = new Set(
    Array.from(selectedPaymentKeys.value).filter((key) => validKeys.has(key)),
  );
};

watch(
  allPaymentItems,
  () => {
    prunePaymentSelection();
  },
  { immediate: true },
);

const togglePaymentSelection = (item) => {
  if (!item || item.cancelled || isDepurationLedgerItem(item)) return;
  const key = paymentItemKey(item);
  const next = new Set(selectedPaymentKeys.value);

  if (next.has(key)) {
    next.delete(key);
  } else if (next.size < MAX_COMBINED_RECEIPT_PAYMENTS) {
    next.add(key);
  } else {
    show(
      `Solo puedes combinar hasta ${MAX_COMBINED_RECEIPT_PAYMENTS} pagos por recibo.`,
      "danger",
    );
    return;
  }

  selectedPaymentKeys.value = next;
};

const clearPaymentSelection = () => {
  selectedPaymentKeys.value = new Set();
};

const downloadPaymentReceipt = (item) => {
  const folio = Number(item?.payment?.folio);
  if (!Number.isInteger(folio) || folio <= 0 || item?.cancelled || isDepurationLedgerItem(item)) return;
  downloadReceiptPdf([folio]);
};

const downloadSelectedPayments = () => {
  const folios = selectedPaymentItems.value.map((item) => item.payment?.folio);
  if (!folios.length) return;
  downloadReceiptPdf(folios);
};

const invoicePaymentItem = (item) => {
  if (!item?.debt || !item?.payment || item?.cancelled || isDepurationLedgerItem(item)) return;
  invoicePaymentReceipt(item.debt, item.payment);
};

const openReceiptsWorkspace = async () => {
  accountViewMode.value = "timeline";
  await nextTick();
  accountTableWrap.value
    ?.querySelector?.(".payment-ledger-row")
    ?.scrollIntoView?.({ block: "nearest", behavior: "smooth" });
};

const isDebtPaymentRowsOpen = (debt) =>
  expandedPaymentDebtKeys.value.has(debtKey(debt));

const toggleDebtPaymentRows = (debt) => {
  if (!debt?.historialPagos?.length) return;
  const key = debtKey(debt);
  const next = new Set(expandedPaymentDebtKeys.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  expandedPaymentDebtKeys.value = next;
};

const openPaymentCancellation = (item) => {
  if (!item?.payment || isPaymentCancelled(item.payment)) return;
  selectedPaymentForCancel.value = item;
  showPaymentCancelModal.value = true;
};

const closePaymentCancellation = () => {
  showPaymentCancelModal.value = false;
  selectedPaymentForCancel.value = null;
};

const handlePaymentCancellationSuccess = async () => {
  closePaymentCancellation();
  await loadDebts({ useCache: false });
  emit("refresh");
};

const downloadReceiptPdf = (folios = []) => {
  const normalizedFolios = Array.from(
    new Set(
      (Array.isArray(folios) ? folios : [folios])
        .map((folio) => Number(folio))
        .filter((folio) => Number.isInteger(folio) && folio > 0),
    ),
  );
  if (!normalizedFolios.length) return;

  const params = new URLSearchParams({
    folios: normalizedFolios.join(","),
    download: "1",
  });
  const link = document.createElement("a");
  link.href = `/api/payments/receipt-pdf?${params.toString()}`;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
};

const printBeca = () => {
  window.open(
    `/print/beca?matricula=${props.student.matricula}`,
    "_blank",
    "width=850,height=800",
  );
};

const showAccountFilterMenu = (event) => {
  openMenu(event, [
    {
      label: "Todos",
      icon: LucideSlidersHorizontal,
      action: () => {
        accountFilter.value = "all";
      },
    },
    {
      label: "Pendientes",
      icon: LucideCreditCard,
      action: () => {
        accountFilter.value = "pending";
      },
    },
    {
      label: "Pagados",
      icon: LucideShieldCheck,
      action: () => {
        accountFilter.value = "paid";
      },
    },
    {
      label: "Vencidos",
      icon: LucideBell,
      action: () => {
        accountFilter.value = "overdue";
      },
    },
    {
      label: "Con recargo",
      icon: LucideFilePlus,
      action: () => {
        accountFilter.value = "recargo";
      },
    },
  ]);
};

const showStudentActionsMenu = (event) => {
  const selectedDebt = selectedDebts.value.length === 1 ? selectedDebts.value[0] : null;
  const menuItems = [
    { label: detailsExpanded.value ? "Contraer estado de cuenta" : "Ampliar estado de cuenta", icon: LucideMaximize2, action: toggleDetailsExpanded },
    { label: "Pagar conceptos seleccionados", icon: LucideCreditCard, disabled: !selectedDebts.value.length, action: () => { showPaymentModal.value = true; } },
    { label: "Facturar conceptos seleccionados", icon: LucideFileText, disabled: !selectedDebts.value.length, action: () => { showInvoiceModal.value = true; } },
    ...(canDepurarAsAdmin.value && selectedDebt ? [{
      label: "Depurar saldo seleccionado",
      icon: LucideShieldCheck,
      class: "text-blue-700 hover:bg-blue-50",
      disabled: !canDepurarDebt(selectedDebt),
      action: () => requestDepuracion(selectedDebt),
    }] : []),
    { label: "Ciclo de ingreso", icon: LucideCalendarClock, action: () => { showIngresoCycleModal.value = true; } },
    ...(props.student.estatus === "Activo"
      ? [{ label: "Dar de baja", icon: LucideUserX, class: "text-red-700 hover:bg-red-50", action: () => emit("baja", props.student) }]
      : [{ label: "Restaurar a Activo", icon: LucideUserCheck, class: "text-emerald-700 hover:bg-emerald-50", action: () => emit("restore", props.student) }]),
    {
      label: "Editar",
      icon: LucideSettings,
      action: () => emit("edit", props.student),
    },
  ];

  menuItems.push(
    { label: "-" },
    {
      label: "Secciones",
      icon: LucideTags,
      action: () => emit("manage-sections", props.student),
    },
    { label: "Carta beca", icon: LucideAward, action: printBeca },
    {
      label: "Carta no adeudo",
      icon: LucideShieldCheck,
      action: () => {
        showNoAdeudoModal.value = true;
      },
    },
    {
      label: reminding.value ? "Enviando aviso..." : "Enviar aviso",
      icon: reminding.value ? LucideLoader2 : LucideBell,
      disabled:
        reminding.value || !validDebts.value.length || !props.student?.correo,
      action: sendReminder,
    },
  );

  openMenu(event, menuItems);
};

const sendReminder = async () => {
  if (!props.student.correo)
    return show("El alumno no cuenta con correo registrado", "danger");
  const total = validDebts.value.reduce((s, d) => s + d.saldo, 0);
  reminding.value = true;

  try {
    await executeOptimistic(
      () =>
        $fetch("/api/reminders/send", {
          method: "POST",
          body: {
            correo: props.student.correo,
            asunto: "Recordatorio de pago - Estado de Cuenta",
            mensaje: `Le recordamos amablemente que el alumno presenta un saldo pendiente de $${total.toFixed(2)} MXN.`,
          },
        }),
      () => {},
      () => {},
      {
        pending: "Enviando aviso...",
        success: "Aviso enviado",
        error: "Error al enviar",
      },
    );
  } finally {
    reminding.value = false;
  }
};

const canDepurarDebt = (debt) =>
  canDepurarAsAdmin.value && debt && Number(debt.documento) > 0 &&
  Number(debt.saldo || 0) > 0 && Number(debt.pagos ?? 0) > 0 &&
  !debt.montoFinalPendiente;

const requestDepuracion = (debt) => {
  if (!canDepurarDebt(debt)) return;
  selectedDepurationDebt.value = debt;
  showDepurationModal.value = true;
};
const closeDepuration = () => {
  showDepurationModal.value = false;
  selectedDepurationDebt.value = null;
};
const handleDepurationSuccess = async (result) => {
  closeDepuration();
  show(result?.notification?.delivered === false
    ? "Depuración aplicada. No se confirmó el aviso de Telegram."
    : "Saldo depurado", result?.notification?.delivered === false ? "danger" : "success");
  await loadDebts({ useCache: false });
  emit('refresh');
};

const openConceptChange = (debt) => {
  selectedConceptDebt.value = debt;
  showConceptModal.value = true;
};

const closeConceptModal = () => {
  showConceptModal.value = false;
  selectedConceptDebt.value = null;
};

const canAdjustFinalAmount = (debt) =>
  Boolean(
    debt?.documento &&
      debt?.recurring &&
      !debt?.isEventual &&
      !debt?.montoFinalPendiente,
  );

const isFirstDocumentRow = (debt) => {
  const first = filteredDebts.value.find(
    (candidate) => Number(candidate?.documento) === Number(debt?.documento),
  );
  return first === debt || String(first?.mes) === String(debt?.mes);
};

const selectedTuitionDocumentDebts = computed(() => {
  const documento = Number(selectedTuitionDebt.value?.documento || 0);
  if (!documento) return [];
  return debts.value.filter(
    (debt) => Number(debt?.documento || 0) === documento,
  );
});

const openTuitionAmount = (debt, mode = 'adjust') => {
  if (mode === 'adjust' && !canAdjustFinalAmount(debt)) return;
  if (mode === 'set' && !debt?.montoFinalPendiente) return;
  selectedTuitionDebt.value = debt;
  selectedTuitionMode.value = mode;
  showTuitionAmountModal.value = true;
};

const closeTuitionAmount = () => {
  showTuitionAmountModal.value = false;
  selectedTuitionDebt.value = null;
  selectedTuitionMode.value = 'adjust';
};

const canDirectCorrectConcept = (debt) =>
  Boolean(
    isSuperAdmin.value &&
      debt?.documento &&
      !debt?.documentTimeline?.hasChanges,
  );

const openDirectConceptCorrection = (debt) => {
  if (!canDirectCorrectConcept(debt)) return;
  selectedDirectConceptDebt.value = debt;
  showDirectConceptModal.value = true;
};

const closeDirectConceptModal = () => {
  showDirectConceptModal.value = false;
  selectedDirectConceptDebt.value = null;
};

const payTimelineGroup = (group) => {
  const pending = group?.pendingDebts || [];
  if (!pending.length) return;
  selectedDebts.value = pending;
  showPaymentModal.value = true;
};

const invoiceTimelineGroup = (group) => {
  const items = group?.allDebts || [];
  if (!items.length) return;
  selectedDebts.value = items;
  showInvoiceModal.value = true;
};

const openTimelineSegmentChange = (group, segment) => {
  if (!group || !segment || segment.cancelled) return;
  const targetDebt =
    debts.value.find((debt) => {
      const debtMonth =
        String(debt?.mes || "").toLowerCase() === "ev"
          ? 1
          : Number(debt?.mes || 1);
      return (
        Number(debt?.documento) === Number(group.documento) &&
        debtMonth === Number(segment.startMes || 1)
      );
    }) ||
    debts.value.find(
      (debt) => Number(debt?.documento) === Number(group.documento),
    );

  if (targetDebt) openConceptChange(targetDebt);
};

const invoicePaymentReceipt = (debt, payment) => {
  selectedDebts.value = [
    {
      ...debt,
      ...payment,
      conceptoNombre: payment.conceptoNombre || debt.conceptoNombre,
      monto: Number(payment.monto || 0),
      pagos: Number(payment.monto || 0),
      saldo: Number(payment.monto || 0),
      saldoAntes: Number(payment.monto || 0),
      formaDePago: payment.formaDePago || debt.formaDePago || "99",
      folio_plantel: payment.folio_plantel || "",
      external_id: payment.folio_plantel || "",
      mesLabel: debt.mesLabel || payment.mesReal || payment.mes,
      plantel: debt.plantel || props.student?.plantel || "",
    },
  ];
  showInvoiceModal.value = true;
};

const showDebtContextMenu = (event, debt) => {
  const canPay = debt.saldo > 0;
  const menuItems = [
    {
      label: canPay ? "Pagar este concepto" : "Completado",
      icon: LucideCreditCard,
      disabled: !canPay,
      action: () => {
        selectedDebts.value = [debt];
        showPaymentModal.value = true;
      },
    },
    {
      label: "Facturar",
      icon: LucideFileText,
      action: () => {
        selectedDebts.value = [debt];
        showInvoiceModal.value = true;
      },
    },
    {
      label: "Ver pagos",
      icon: LucideHistory,
      disabled: !debt.historialPagos?.length,
      action: () => toggleDebtPaymentRows(debt),
    },
    { label: "-" },
  ];

  if (debt.montoFinalPendiente) {
    menuItems.push({
      label: "Fijar monto final",
      icon: LucideSettings,
      action: () => openTuitionAmount(debt, 'set'),
    });
    menuItems.push({ label: "-" });
  }

  if (canAdjustFinalAmount(debt)) {
    menuItems.push({
      label: "Ajustar monto final",
      icon: LucideBadgeDollarSign,
      action: () => openTuitionAmount(debt),
    });
    menuItems.push({ label: "-" });
  }

  if (canDepurarDebt(debt)) {
    menuItems.push({
      label: "Depurar saldo",
      icon: LucideShieldCheck,
      class: "text-blue-700 hover:bg-blue-50",
      action: () => requestDepuracion(debt),
    });
    menuItems.push({ label: "-" });
  }

  if (canDirectCorrectConcept(debt)) {
    menuItems.push({
      label: "Cambiar concepto",
      icon: LucidePencilLine,
      action: () => openDirectConceptCorrection(debt),
    });
  }

  menuItems.push({
    label: "Ajustar concepto",
    icon: LucideSettings,
    action: () => openConceptChange(debt),
  });
  openMenu(event, menuItems);
};

const saveIngresoCycle = async (payload) => {
  if (!props.student?.matricula || savingIngresoCycle.value) return;
  const ciclo =
    typeof payload === "object" && payload !== null ? payload.ciclo : payload;
  savingIngresoCycle.value = true;

  try {
    const res = await $fetch(
      `/api/students/${props.student.matricula}/ingreso-cycle`,
      {
        method: "PUT",
        body: {
          ciclo,
          targetCiclo: payload?.targetCiclo || selectedCicloKey.value,
          targetNivel: payload?.targetNivel,
          targetGrado: payload?.targetGrado,
          tipoIngresoOverrideActivo: payload?.tipoIngresoOverrideActivo,
          tipoIngresoOverride: payload?.tipoIngresoOverride,
        },
      },
    );

    showIngresoCycleModal.value = false;
    show("Ciclo y posición actualizados", "success");
    emit(
      "ingreso-cycle-updated",
      res?.student || {
        matricula: props.student.matricula,
        ciclo,
        cicloBase: ciclo,
      },
    );
    emit("refresh");
  } catch (e) {
    show(
      e?.data?.message || "No se pudo actualizar el ciclo y la posición",
      "danger",
    );
  } finally {
    savingIngresoCycle.value = false;
  }
};

const handleNoAdeudoSent = (response) => {
  showNoAdeudoModal.value = false;
  const sent = Number(response?.sent || 0);
  const failed = Number(response?.failed || 0);
  show(
    `${sent} carta${sent === 1 ? "" : "s"} de no adeudo enviada${sent === 1 ? "" : "s"}${failed ? `; ${failed} fallida${failed === 1 ? "" : "s"}` : ""}.`,
    failed ? "warning" : "success",
  );
  emit("refresh");
};

const handleSuccess = () => {
  showPaymentModal.value = false;
  showDocModal.value = false;
  showInvoiceModal.value = false;
  closeConceptModal();
  closeDirectConceptModal();
  closeTuitionAmount();
  selectedDebts.value = [];
  loadDebts({ useCache: false, preserveInteraction: false });
  loadServicios();
  void loadAccountMatriculaOverlay({ force: true });
  emit("refresh");
};

const handleInvoiceSuccess = (invoice) => {
  invoiceHighlightId.value = String(invoice?.invoice_id || invoice?.localInvoiceId || '');
  studentInvoicesLoadedKey.value = '';
  studentInvoicePage.value = 1;
  void loadStudentInvoices({ force: true, page: 1 });
  loadDebts({ useCache: false, preserveInteraction: true });
};
</script>

<style scoped>
.profile-action-button--depuration {
  border-color: #b7d5f4;
  background: #eaf4ff;
  color: #165da9;
}
.profile-action-button--depuration:hover:not(:disabled) {
  border-color: #7db2e8;
  background: #d8ebff;
}
.account-view-tabs {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  min-width: 0;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding: 3px;
}

.account-view-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  min-height: 29px;
  border: 0;
  border-radius: 7px;
  background: transparent;
  padding: 0 8px;
  color: #64748b;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
}

.account-view-tabs button:hover,
.account-view-tabs button.active {
  background: #fff;
  color: #285d32;
  box-shadow: inset 0 -2px #3f9138;
}

.account-view-tabs button > span {
  min-width: 16px;
  border-radius: 999px;
  background: #e9f4e8;
  padding: 1px 5px;
  color: #285d32;
  font-size: 12px;
  text-align: center;
}

.account-view-tabs--expanded {
  flex: none;
}


.student-details-shell:not(.student-details-shell--expanded) .account-view-tabs {
  grid-area: view;
  justify-self: center;
}

.account-expanded-controls {
  grid-template-columns: auto minmax(0, 1fr) auto auto;
}

.account-invoices-wrap {
  min-height: 0;
  overflow: auto;
}

.account-invoices-wrap :deep(.student-invoice-ledger) {
  min-height: 100%;
}

@container student-detail-panel (max-width: 700px) {

  .student-details-shell:not(.student-details-shell--expanded) .account-view-tabs {
    justify-self: stretch;
  }

  .student-details-shell:not(.student-details-shell--expanded) .account-view-tabs button {
    flex: 1 1 0;
    justify-content: center;
  }
}

@container student-detail-panel (max-width: 470px) {

  .student-details-shell:not(.student-details-shell--expanded) .account-view-tabs {
    width: 100%;
  }
}

@media (max-width: 760px) {
  .account-view-tabs button {
    padding: 0 6px;
    font-size: 12px;
  }

  .account-view-tabs button svg {
    display: none;
  }

  .account-expanded-controls {
    grid-template-columns: minmax(0, 1fr) auto;
  }

  .account-expanded-controls .account-view-tabs,
  .account-expanded-controls .account-search-control {
    grid-column: 1 / -1;
    width: 100%;
  }
}

.account-timeline-wrap {
  min-height: 0;
  overflow: auto;
  border: 1px solid var(--students-border-soft, #edf2f7);
  border-radius: 13px;
  background: #fff;
  box-shadow: 0 8px 18px rgba(21, 35, 60, 0.03);
}

.timeline-empty {
  min-height: 190px;
  border: 0;
  border-radius: 13px;
  background: #fbfcfe;
}

.timeline-list {
  display: grid;
}

.timeline-card {
  display: grid;
  overflow: hidden;
  border: 0;
  border-bottom: 1px solid #edf2f7;
  border-radius: 0;
  background: #fff;
}

.timeline-card:last-child {
  border-bottom: 0;
}

.timeline-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-height: 42px;
  padding: 6px 10px;
  background: #fff;
}

.timeline-card-header--ledger {
  display: grid;
  grid-template-columns: 28px minmax(0, 1fr) minmax(78px, auto) 136px;
  min-height: 48px;
}

.timeline-card-selector {
  display: grid;
  width: 24px;
  height: 24px;
  place-items: center;
}

.timeline-card-selector > span {
  width: 17px;
  height: 17px;
  border: 1.5px solid #bdcad8;
  border-radius: 6px;
  background: #fff;
}

.timeline-card-copy {
  display: block;
  min-width: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  padding: 0;
  text-align: left;
}

.timeline-card-copy:disabled {
  cursor: default;
}

.timeline-card-title-row {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  margin: 0;
}

.timeline-card-copy .timeline-card-title-row > strong {
  display: block;
  overflow: hidden;
  color: #17243c;
  font-size: 0.7rem;
  font-weight: 850;
  letter-spacing: -0.015em;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-card-status {
  display: inline-flex;
  flex: 0 0 auto;
  margin: 0;
  overflow: visible;
  border-radius: 999px;
  background: #eaf7e8;
  color: #2e7d32;
  padding: 2px 6px;
  font-size: 0.52rem;
  font-weight: 850;
  letter-spacing: 0.02em;
  line-height: normal;
}

.timeline-card-copy .timeline-card-subline {
  display: block;
  margin-top: 2px;
  overflow: hidden;
  color: #7c8899;
  font-size: 0.59rem;
  font-weight: 690;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.timeline-card-amount {
  color: #2f8040;
  font-size: 0.72rem;
  font-weight: 880;
  text-align: right;
  white-space: nowrap;
}

.timeline-card-actions {
  display: inline-flex;
  flex: 0 0 auto;
  justify-content: flex-end;
  gap: 4px;
  opacity: 0;
  transform: translateX(4px);
  transition: opacity 150ms ease, transform 150ms ease;
}

.timeline-card-header--ledger:hover,
.timeline-card-header--ledger:focus-within {
  background: #f8fbf8;
  box-shadow: inset 3px 0 0 rgba(69, 163, 65, 0.62);
}

.timeline-card-header--ledger:hover .timeline-card-actions,
.timeline-card-header--ledger:focus-within .timeline-card-actions {
  opacity: 1;
  transform: translateX(0);
}

.timeline-action {
  display: inline-grid;
  width: 28px;
  height: 28px;
  border: 1px solid #dce5ee;
  border-radius: 9px;
  background: #fff;
  color: #386f55;
  cursor: pointer;
  padding: 0;
  place-items: center;
  transition: border-color 140ms ease, background 140ms ease, color 140ms ease, transform 140ms ease;
}

.timeline-action:hover:not(:disabled) {
  border-color: #bcd9c4;
  background: #eef8f0;
  color: #246b3d;
  transform: translateY(-1px);
}

.timeline-action.primary {
  border-color: #c9e1c5;
  background: #f2faf0;
  color: #2e7d32;
}

@media (hover: none) {
  .timeline-card-actions {
    opacity: 1;
    transform: none;
  }
}

.timeline-segment-strip {
  display: flex;
  gap: 5px;
  overflow-x: auto;
  border-top: 1px solid #f0f3f7;
  padding: 5px 10px;
  scrollbar-width: thin;
}

.timeline-segment-chip {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
  height: 26px;
  border: 1px solid #e0e8f0;
  border-radius: 9px;
  background: #fbfcfe;
  color: #657286;
  cursor: pointer;
  padding: 0 8px;
  white-space: nowrap;
}

.timeline-segment-chip:hover:not(:disabled) {
  border-color: #c8ddc3;
  background: #f5faf4;
}

.timeline-segment-chip span {
  color: #8a96a8;
  font-size: 0.55rem;
  font-weight: 760;
}

.timeline-segment-chip strong {
  max-width: 220px;
  overflow: hidden;
  color: #344258;
  font-size: 0.59rem;
  font-weight: 820;
  text-overflow: ellipsis;
}

.timeline-segment-chip.cancelled {
  border-color: #f0d7d5;
  background: #fff8f7;
  cursor: default;
  opacity: 0.82;
}

.timeline-differentials {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  border-top: 1px solid #f0f3f7;
  padding: 6px 10px;
}

.timeline-differential {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid #f0dfb8;
  border-radius: 9px;
  background: #fffaf0;
  color: #806018;
  padding: 5px 8px;
  font-size: 0.61rem;
  font-weight: 820;
}

.timeline-differential strong {
  color: #624808;
}

.debt-payment-ledger-row {
  background: #f8fafc;
}

.debt-payment-ledger-cell {
  padding: 0 !important;
}

.debt-payment-ledger-cell :deep(.payment-ledger-rows) {
  border-top: 0;
  border-bottom: 1px solid #e8eef4;
}

.account-footer--receipt-selection {
  gap: 10px;
}

.account-footer-receipts {
  display: flex;
  flex: 1 1 auto;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  gap: 10px;
}

.account-footer-receipts__count {
  min-width: 0;
  overflow: hidden;
  color: #526176;
  font-size: 0.66rem;
  font-weight: 730;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.account-footer-receipts__count > span {
  color: #2e7d32;
  font-size: 0.78rem;
  font-weight: 880;
}

.account-footer-receipts__actions {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  gap: 6px;
}

.account-footer-receipts button {
  height: 28px;
  border-radius: 9px;
  cursor: pointer;
  padding: 0 9px;
  font-size: 0.62rem;
  font-weight: 820;
}

.account-footer-receipts__clear {
  border: 1px solid transparent;
  background: transparent;
  color: #68768a;
}

.account-footer-receipts__download {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  border: 1px solid #bcd9b7;
  background: #45a341;
  color: #fff;
}

.profile-action-button--receipt-compact.has-selection {
  border-color: #a9d2a2;
  background: #eaf7e8;
  color: #28772f;
}


.student-details-shell:not(.student-details-shell--expanded) .account-timeline-wrap {
  border-radius: 10px;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-header {
  min-height: 36px;
  padding: 5px 8px;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-header--ledger {
  grid-template-columns: 24px minmax(0, 1fr) minmax(70px, auto) 128px;
  gap: 7px;
  min-height: 42px;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-copy .timeline-card-title-row > strong {
  font-size: 0.64rem;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-copy .timeline-card-subline {
  font-size: 0.54rem;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-status {
  font-size: 0.5rem;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-amount {
  font-size: 0.68rem;
}

.student-details-shell:not(.student-details-shell--expanded) .timeline-action {
  width: 28px;
  height: 28px;
  border-radius: 9px;
}

@container student-details (max-width: 520px) {
  .student-details-shell:not(.student-details-shell--expanded) .debt-payment-ledger-row {
    display: block;
    margin: -3px 0 8px;
    border: 1px solid var(--students-border-soft, #edf2f7);
    border-radius: 12px;
    overflow: hidden;
  }

  .student-details-shell:not(.student-details-shell--expanded) .debt-payment-ledger-cell {
    display: block !important;
    width: 100%;
    padding: 0 !important;
  }
}

@media (max-width: 760px) {
  .account-footer--receipt-selection .account-footer__total {
    display: none;
  }

  .account-footer-receipts__clear {
    display: none;
  }

  .account-footer-receipts {
    width: 100%;
  }

  .timeline-card-header {
    min-height: 40px;
    gap: 8px;
  }

  .timeline-card-header--ledger {
    grid-template-columns: 26px minmax(0, 1fr) auto;
  }

  .timeline-card-header--ledger .timeline-card-amount {
    grid-column: 3;
    grid-row: 1;
  }

  .timeline-card-header--ledger .timeline-card-actions {
    grid-column: 2 / -1;
    justify-content: flex-start;
  }

  .timeline-card-copy .timeline-card-subline {
    max-width: 58vw;
  }

  .timeline-card-actions {
    gap: 4px;
  }

}

.student-service-source {
  display:inline-flex;
  align-items:center;
  min-height:18px;
  padding:0 5px;
  border-radius:999px;
  background:#eef5ff;
  color:#486d9d;
  font-size:8px;
  font-weight:850;
  letter-spacing:.02em;
}
.student-talleres-info-trigger {
  width: 100%;
  margin-top: 10px;
  min-height: 38px;
  border: 1px solid var(--color-border, #dfe4e8);
  border-radius: 10px;
  background: #fff;
  color: #27323a;
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 8px;
  padding: 8px 10px;
  text-align: left;
  font-size: 11px;
  font-weight: 750;
  cursor: pointer;
}
.student-talleres-info-trigger small { color: #73808a; font-size: 10px; font-weight: 650; }
.student-talleres-info {
  margin-top: 8px;
  padding: 10px;
  border: 1px solid var(--color-border, #dfe4e8);
  border-radius: 12px;
  background: #f8fafb;
}
.student-talleres-info header { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:8px; }
.student-talleres-info header strong { font-size: 11px; }
.student-contract-choice { display:grid; grid-template-columns:1fr 1fr; gap:6px; margin-bottom:8px; }
.student-contract-choice button {
  min-height: 34px; border:1px solid #dfe4e8; background:#fff; border-radius:9px;
  display:flex; align-items:center; justify-content:center; gap:5px; font-weight:750; font-size:11px; cursor:pointer;
}
.student-contract-choice button.active { border-color:#7ca98a; background:#edf6ef; color:#2f6b42; }
.student-talleres-info label { display:block; }
.student-talleres-info label > span { display:block; font-size:9px; font-weight:800; color:#73808a; text-transform:uppercase; margin-bottom:5px; }
.student-talleres-info textarea { width:100%; resize:vertical; border:1px solid #dfe4e8; border-radius:9px; padding:8px 9px; font:inherit; font-size:11px; background:#fff; }
.student-talleres-info-save { margin-top:8px; min-height:34px; padding:0 12px; border:0; border-radius:9px; background:#27323a; color:#fff; display:inline-flex; align-items:center; gap:5px; font-size:11px; font-weight:800; cursor:pointer; }
.student-talleres-info-save:disabled { opacity:.55; cursor:default; }

/* Invoices omit summary cards, so their expanded grid has one fewer row. */
.account-card--workspace.account-card--invoices { grid-template-rows: 94px 40px minmax(0, 1fr) 48px; }

/* Ledger summaries use the same typography as their payment and invoice rows. */
.student-details-shell .account-timeline-wrap { border-radius: 10px; box-shadow: none; }
.student-details-shell .timeline-card-copy .timeline-card-title-row > strong { font-size: 13px; font-weight: 500; line-height: 1.35; white-space: normal; overflow-wrap: anywhere; letter-spacing: normal; }
.student-details-shell .timeline-card-copy .timeline-card-subline { font-size: 11px; font-weight: 450; white-space: normal; }
.student-details-shell .timeline-card-status { font-size: 10px; font-weight: 500; }
.student-details-shell .timeline-card-amount { font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; color: #263c33; }
.student-details-shell .timeline-action { width: 30px; height: 30px; border-radius: 7px; }

.student-details-shell:not(.student-details-shell--expanded) .timeline-card-header--ledger,
.student-details-shell--expanded .timeline-card-header--ledger { grid-template-columns: 24px minmax(0, 1fr) auto auto; min-height: 48px; padding: 6px 10px; }
.student-details-shell:not(.student-details-shell--expanded) .timeline-card-copy .timeline-card-title-row > strong { font-size: 13px; font-weight: 500; }
.student-details-shell:not(.student-details-shell--expanded) .timeline-card-copy .timeline-card-subline { font-size: 11px; font-weight: 450; }
.student-details-shell:not(.student-details-shell--expanded) .timeline-card-status { font-size: 10px; font-weight: 500; }
.student-details-shell:not(.student-details-shell--expanded) .timeline-card-amount { font-size: 13px; font-weight: 600; }
.student-details-shell:not(.student-details-shell--expanded) .timeline-action { width: 30px; height: 30px; border-radius: 7px; }
</style>
