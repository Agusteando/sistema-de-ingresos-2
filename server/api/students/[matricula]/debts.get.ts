import { runWithBridgeAgentId, query, getDbTransport } from "../../../utils/db";
import { automaticSchoolCycleKey, normalizeCicloKey } from "../../../../shared/utils/ciclo";
import {
  isInProjectedPlantelScopeForCiclo,
  normalizePlantel,
  plantelCandidatesForProjectedScope,
} from "../../../../shared/utils/grado";
import { resolveProjectedAmount } from "../../../utils/monto-final";
import { normalizeBecaTypes } from "../../../utils/becaTypes";
import { isDepuradoPayment, isOtherCampusPayment } from "../../../utils/payment-classification";
import { readBestStockSnapshots, stockMapByConceptId, uncontrolledStockSnapshot } from '../../../utils/conceptos-stock';
import { loadFinancialConceptMap, resolveConceptDisplayName } from '../../../utils/financial-concept';
import {
  getDocumentoPeriodoSchema,
  periodoLifecycleSelect,
} from "../../../utils/documento-periods";
import { loadActiveCobranzaConvention } from "../../../utils/cobranza-convenio";
import {
  normalizeDateKey,
  resolveLateFeeTiming,
  shouldApplyLateFee,
} from "../../../utils/cobranza-period";
import { calculateLateFeeSubtotal } from '../../../../shared/utils/recargo';
import { loadRecargoPolicies } from '../../../utils/recargo-config';
import { dedupePaymentTargets } from '../../../../shared/utils/paymentTarget';
import { parseDocumentMonths, schoolMonthLabel } from '../../../../shared/utils/documentMonths';
import { resolveInlineConceptDifference } from '../../../../shared/utils/conceptDifference';

const cicloQueryValues = (cicloKey: string) => {
  const key = String(cicloKey || "").trim();
  const numeric = Number(key);
  return Array.from(
    new Set(
      [
        key,
        Number.isFinite(numeric) ? `${key}-${numeric + 1}` : "",
      ].filter(Boolean),
    ),
  );
};

const cicloInClause = (values: string[]) => values.map(() => "?").join(",");
const truthyFlag = (value: unknown) =>
  ["1", "true", "si", "sí", "yes", "on"].includes(String(value ?? "").trim().toLowerCase());

export const loadStudentDebts = (event: any, overrides: { matricula?: string; ciclo?: string; accountRead?: boolean } = {}) =>
  runWithBridgeAgentId(event.context.dbBridgeAgentId, async () => {
    const matricula = overrides.matricula || event.context.params?.matricula;
    const { ciclo = automaticSchoolCycleKey(), fechaPago = "" } = overrides.ciclo
      ? { ciclo: overrides.ciclo, fechaPago: "" }
      : getQuery(event);
    const cicloKey = normalizeCicloKey(ciclo);
    if (!matricula)
      throw createError({ statusCode: 400, message: "Matrícula requerida" });

    const normalizedMatricula = matricula.trim();
    const cicloValues = cicloQueryValues(cicloKey);
    let stage = 'start';
    let stageAt = Date.now();
    const mark = (nextStage: string) => {
      if (!overrides.accountRead) return;
      const now = Date.now();
      console.info('[AccountStateStage]', JSON.stringify({
        requestId: String(event.context.auroraRequestId || ''),
        plantel: String(event.context.dbBridgeAgentId || event.context.user?.active_plantel || ''),
        transport: getDbTransport(),
        stage: nextStage, previousStage: stage, previousMs: now - stageAt,
      }));
      stage = nextStage;
      stageAt = now;
    };

    mark('documentos');
    const documentos = await query<any[]>(
      `
    SELECT
      d.documento, d.matricula, d.costo, d.montoFinal, d.meses, d.plazo,
      d.beca, d.becaNombre, d.becaTipos, d.becaMotivo, d.becaMonto, d.becaPorcentaje,
      d.becaCartaGenerada, d.ciclo, d.concepto, d.conceptoNombre, d.eventual
    FROM documentos d
    WHERE d.matricula = ?
      AND CAST(d.ciclo AS CHAR) IN (${cicloInClause(cicloValues)})
      AND LOWER(TRIM(CAST(d.estatus AS CHAR))) = 'activo'
  `,
      [normalizedMatricula, ...cicloValues],
    );

    mark('pagos');
    const pagosRows = await query<any[]>(
      `
    SELECT folio, folio_plantel, documento, mes, mesReal, recargo, monto, fecha, fecha_original, fecha_modificada_at, fecha_modificada_por, formaDePago, concepto, conceptoNombre, estatus, depurado, depurado_por, depurado_fecha, pago_otro_plantel, plantel_pago
    FROM referenciasdepago
    WHERE matricula = ?
      AND CAST(ciclo AS CHAR) IN (${cicloInClause(cicloValues)})
    ORDER BY fecha DESC, folio DESC
  `,
      [normalizedMatricula, ...cicloValues],
    );

    // Schema rollout is optional for reads. A missing audit column must never
    // take down the existing Estado de Cuenta in production.
    if (pagosRows.some((p) => isDepuradoPayment(p)
      && String(p.formaDePago || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim() === 'depuracion')) {
      try {
        const motivos = await query<any[]>(`
          SELECT folio, depurado_motivo FROM referenciasdepago
          WHERE matricula = ? AND CAST(ciclo AS CHAR) IN (${cicloInClause(cicloValues)})
            AND COALESCE(depurado, 0) = 1
        `, [normalizedMatricula, ...cicloValues]);
        const motiveByFolio = new Map(motivos.map((p: any) => [String(p.folio), String(p.depurado_motivo || '')]));
        pagosRows.forEach((p) => { p.depurado_motivo = motiveByFolio.get(String(p.folio)) || ''; });
      } catch (error: any) {
        console.warn('[Depuracion] Audit reason not yet available', { matricula: normalizedMatricula, code: error?.code || 'SCHEMA_PENDING' });
      }
    }

    mark('student-scope');
    const [studentRef] = await query<any[]>(
      `SELECT matricula, plantel, nivel as nivelBase, grado as gradoBase, ciclo as cicloBase FROM base WHERE matricula = ? LIMIT 1`,
      [normalizedMatricula],
    );

    const hasLegacyFinancialEvidence = documentos.length > 0 || pagosRows.length > 0;
    if (!studentRef && !hasLegacyFinancialEvidence) return [];

    const user = event.context.user;
    const isScopedToActivePlantel =
      !user.isSuperAdmin ||
      (user.isSuperAdmin && user.active_plantel !== "GLOBAL");

    if (studentRef) {
      const projectedPlantelInScope = isInProjectedPlantelScopeForCiclo(
        studentRef.gradoBase,
        studentRef.plantel,
        studentRef.cicloBase,
        cicloKey,
        studentRef.nivelBase,
        isScopedToActivePlantel ? user.active_plantel : "GLOBAL",
      );

      if (!projectedPlantelInScope) {
        const activePlantelKey = normalizePlantel(user.active_plantel);
        const basePlantelKey = normalizePlantel(studentRef.plantel);
        const plantelCandidates = isScopedToActivePlantel
          ? plantelCandidatesForProjectedScope(activePlantelKey)
          : [];
        const basePlantelAllowed =
          !isScopedToActivePlantel ||
          plantelCandidates.includes(basePlantelKey);

        if (!hasLegacyFinancialEvidence) {
          console.info("[EstadoCuentaDebug] Estado de Cuenta filtered by scope", {
            matricula: normalizedMatricula,
            selectedCicloRaw: ciclo,
            normalizedCicloKey: cicloKey,
            cicloQueryValues: cicloValues,
            basePlantel: basePlantelKey,
            activePlantel: activePlantelKey || "GLOBAL",
            hasLegacyFinancialEvidence,
            returnedDocumentosCount: documentos.length,
            returnedReferenciasCount: pagosRows.length,
          });
          return [];
        }

        console.info("[EstadoCuentaDebug] Estado de Cuenta scope bypassed by legacy financial evidence", {
          matricula: normalizedMatricula,
          selectedCicloRaw: ciclo,
          normalizedCicloKey: cicloKey,
          cicloQueryValues: cicloValues,
          basePlantel: basePlantelKey,
          activePlantel: activePlantelKey || "GLOBAL",
          basePlantelAllowed,
          returnedDocumentosCount: documentos.length,
          returnedReferenciasCount: pagosRows.length,
        });
      }
    } else {
      console.info("[EstadoCuentaDebug] Estado de Cuenta loaded without base row using legacy financial evidence", {
        matricula: normalizedMatricula,
        selectedCicloRaw: ciclo,
        normalizedCicloKey: cicloKey,
        cicloQueryValues: cicloValues,
        returnedDocumentosCount: documentos.length,
        returnedReferenciasCount: pagosRows.length,
      });
    }

    mark('document-periods');
    let periodRows: any[] = [];
    if (documentos.length) {
      try {
        const periodoSchema = await getDocumentoPeriodoSchema();
        periodRows = await query<any[]>(
          `
        SELECT id, documento, start_mes, end_mes, concepto_id, conceptoNombre, costo, montoFinal, accion, estatus, ${periodoLifecycleSelect(periodoSchema)}
        FROM documento_concepto_periodos
        WHERE documento IN (${documentos.map(() => "?").join(",")}) AND LOWER(TRIM(CAST(estatus AS CHAR))) = 'activo'
        ORDER BY documento ASC, start_mes ASC, id ASC
      `,
          documentos.map((doc) => doc.documento),
        );
      } catch (error: any) {
        console.warn("[EstadoCuentaDebug] documento_concepto_periodos unavailable; legacy documentos will render without period overrides", {
          matricula: normalizedMatricula,
          selectedCicloRaw: ciclo,
          normalizedCicloKey: cicloKey,
          message: error?.message || error,
        });
        periodRows = [];
      }
    }

    mark('financial-concepts');
    const conceptMap = await loadFinancialConceptMap([
      ...documentos.map((doc) => doc.concepto),
      ...periodRows.map((period) => period.concepto_id),
      ...pagosRows.map((payment) => payment.concepto),
    ], cicloKey, { accountRead: overrides.accountRead });

    documentos.forEach((doc) => {
      doc.conceptoNombre = resolveConceptDisplayName(doc.conceptoNombre, doc.concepto, conceptMap);
    });
    periodRows.forEach((period) => {
      if (!Number(period.concepto_id || 0)) return;
      period.conceptoNombre = resolveConceptDisplayName(period.conceptoNombre, period.concepto_id, conceptMap);
    });
    pagosRows.forEach((payment) => {
      payment.conceptoNombre = resolveConceptDisplayName(payment.conceptoNombre, payment.concepto, conceptMap);
    });

    const periodsByDocument = new Map<number, any[]>();
    periodRows.forEach((period) => {
      const key = Number(period.documento);
      const list = periodsByDocument.get(key) || [];
      list.push(period);
      periodsByDocument.set(key, list);
    });

    const differentialParentByDocument = new Map<number, number>();
    const differentialPeriodByDocument = new Map<number, any>();
    periodRows.forEach((period) => {
      const diferencialDocumento = Number(period.diferencial_documento || 0);
      if (!diferencialDocumento) return;
      differentialParentByDocument.set(
        diferencialDocumento,
        Number(period.documento),
      );
      differentialPeriodByDocument.set(diferencialDocumento, period);
    });

    const debtRowsByDocumentMes = new Map<string, any>();
    const deferredRecargo: { mirror?: () => Promise<void> } = {};
    const cloudAccount = overrides.accountRead && getDbTransport() === 'bridge' && typeof event.waitUntil === 'function';
    mark('recargo-policies');
    const recargoPolicyByConcept = await loadRecargoPolicies([
      ...documentos.map((doc) => doc.concepto),
      ...periodRows.map((period) => period.concepto_id),
    ], cloudAccount ? {
      deferMirror: (work) => { deferredRecargo.mirror = work; },
      onTiming: (step, ms) => {
        console.info('[AccountRecargoStage]', JSON.stringify({
          requestId: String(event.context.auroraRequestId || ''),
          plantel: String(event.context.dbBridgeAgentId || event.context.user?.active_plantel || ''),
          step, ms,
        }));
      },
    } : undefined);

    mark('db-clock');
    const debts = [];
    const [dbClock] = await query<any[]>(
      `SELECT DATE_FORMAT(CURRENT_DATE(), '%Y-%m-%d') AS currentDate`,
    );
    const dbCurrentDateKey = String(dbClock?.currentDate || new Date().toISOString().slice(0, 10));
    const requestedDateKey = normalizeDateKey(fechaPago);
    if (fechaPago && !requestedDateKey) {
      throw createError({ statusCode: 400, message: 'La fecha del pago no es válida.' });
    }
    const currentDateKey = requestedDateKey || dbCurrentDateKey;
    mark('cobranza-convention');
    const activeConvention = await loadActiveCobranzaConvention({
      matricula: normalizedMatricula,
      ciclo: cicloKey,
      currentDate: currentDateKey,
    });

    mark('calculate');
    for (const doc of documentos) {
      const isEventual = truthyFlag(doc.eventual);
      const beca = parseFloat(doc.beca) || 0;

      const documentMonths = isEventual
        ? [1]
        : parseDocumentMonths(doc.plazo, doc.meses);

      for (const mes of documentMonths) {
        const mesStr = isEventual ? "ev" : String(mes);
        const mesNumber = isEventual ? 1 : mes;
        const activePeriod = (
          periodsByDocument.get(Number(doc.documento)) || []
        ).find((period) => {
          const startMes = Number(period.start_mes || 1);
          const endMes =
            period.end_mes == null
              ? Number.POSITIVE_INFINITY
              : Number(period.end_mes);
          return mesNumber >= startMes && mesNumber <= endMes;
        });

        if (activePeriod?.accion === "cancelacion") continue;

        const conceptoNombre =
          activePeriod?.conceptoNombre || doc.conceptoNombre;
        const projected = resolveProjectedAmount(doc, activePeriod);
        const costoBase = projected.baseCost;
        const totalOriginal = projected.amount;
        const rawInlineDifference = Number(activePeriod?.diferencia_monto || 0);
        const diferenciaMonto = resolveInlineConceptDifference({
          activePeriod,
          periods: periodsByDocument.get(Number(doc.documento)) || [],
          originalConceptId: doc.concepto,
          month: mesNumber,
        });

        if (
          rawInlineDifference > 0 &&
          diferenciaMonto === 0 &&
          activePeriod?.accion === "cambio" &&
          Number(activePeriod?.start_mes || 1) === mesNumber &&
          !Number(activePeriod?.diferencial_documento || 0)
        ) {
          console.warn("[EstadoCuentaDebug] Diferencia ignorada sin cambio real de concepto", {
            documento: Number(doc.documento),
            periodoId: Number(activePeriod?.id || 0) || null,
            mes: mesNumber,
            conceptoId: Number(activePeriod?.concepto_id || doc.concepto || 0),
            diferenciaMonto: rawInlineDifference,
          });
        }

        // Preserve the full payment history for audit/actions, but only vigente rows affect balances.
        const historialPagosDelMes = pagosRows.filter(
          (p) =>
            String(p.documento) === String(doc.documento) &&
            (String(p.mes) === mesStr || String(p.mes) === String(mes)),
        );
        const pagosDelMes = historialPagosDelMes.filter(
          (p) => String(p.estatus || "").trim().toLowerCase() === "vigente",
        );

        const pagosAplicadosDelMes = pagosDelMes.filter(
          (p) => !isDepuradoPayment(p),
        );
        const depuracionesDelMes = pagosDelMes.filter(isDepuradoPayment);
        const pagosTotalMes = pagosAplicadosDelMes.reduce(
          (sum, p) => sum + parseFloat(p.monto),
          0,
        );
        const depuradoTotalMes = depuracionesDelMes.reduce(
          (sum, p) => sum + parseFloat(p.monto),
          0,
        );
        const resueltoTotalMes = pagosTotalMes + depuradoTotalMes;
        const conceptoId = Number(activePeriod?.concepto_id || doc.concepto || 0);
        const catalogConcept = conceptMap.get(conceptoId);
        const recargoEligible = !isEventual && !Boolean(catalogConcept?.eventual);
        const hasRecargoManual = recargoEligible && pagosDelMes.some(
          (p) => String(p.recargo) === "1",
        );
        const hasPayment = pagosDelMes.some((p) => Number(p.monto || 0) > 0);

        // The optional Diferencia belongs to the transition month of this same
        // documento. It is not a second financial document. Legacy adjustments
        // that already have diferencial_documento keep their historical behavior.
        let subtotal = totalOriginal + diferenciaMonto;
        let saldoAntes = subtotal - resueltoTotalMes;

        const recargoPolicy = recargoPolicyByConcept.get(conceptoId);
        const recargoTiming = resolveLateFeeTiming({
          ciclo: cicloKey,
          schoolMonth: mes,
          currentDateValue: currentDateKey,
          cutoffDay: recargoPolicy?.diaLimite ?? 12,
          isService: false,
        });
        const paymentDeadline = recargoTiming.deadline;
        const isLate = recargoTiming.isAfterDeadline;
        const appliesLateFee = shouldApplyLateFee({
          eligible: recargoEligible,
          enabled: recargoEligible && Boolean(recargoPolicy?.activo),
          hasManualLateFee: hasRecargoManual,
          hasPayment,
          hasActiveConvention: Boolean(activeConvention),
          isAfterDeadline: isLate,
          balanceBeforeLateFee: saldoAntes,
        });

        if (appliesLateFee) {
          subtotal =
            calculateLateFeeSubtotal(totalOriginal, recargoPolicy?.porcentaje ?? 10) +
            diferenciaMonto;
          saldoAntes = subtotal - resueltoTotalMes;
        }
        if (saldoAntes < 0) saldoAntes = 0;

        const mesLabel = isEventual
          ? "Cargo Único"
          : schoolMonthLabel(mes);

        debts.push({
          documento: doc.documento,
          concepto: doc.concepto,
          conceptoId,
          periodoId: activePeriod?.id || null,
          conceptoNombre,
          isEventual,
          recurring: !isEventual && documentMonths.length > 1,
          totalMonths: documentMonths.length,
          applicableMonths: isEventual ? ['ev'] : documentMonths,
          periodoAccion: activePeriod?.accion || 'original',
          mes: mesStr, // Pass the parsed mes value ('ev' or numeric string) for reliable future binding
          mesLabel,
          costoOriginal: totalOriginal,
          costoBase,
          diferenciaMonto,
          montoFinal:
            projected.source === "period"
              ? activePeriod?.montoFinal
              : doc.montoFinal,
          montoFinalPendiente: projected.pending,
          montoFinalSource: projected.source,
          subtotal,
          pagos: pagosTotalMes,
          pagosRegistrados: pagosTotalMes,
          resuelto: resueltoTotalMes,
          pagosDepurados: depuradoTotalMes,
          saldo: saldoAntes,
          beca,
          becaNombre:
            normalizeBecaTypes(doc.becaNombre || doc.becaTipos).selected.join(
              ", ",
            ) ||
            doc.becaNombre ||
            doc.becaTipos ||
            "",
          becaTipos:
            normalizeBecaTypes(doc.becaTipos || doc.becaNombre).selected.join(
              ", ",
            ) ||
            doc.becaTipos ||
            doc.becaNombre ||
            "",
          becaMotivo: doc.becaMotivo || "",
          becaMonto: Number(doc.becaMonto || 0),
          becaPorcentaje: Number(doc.becaPorcentaje || beca || 0),
          becaCartaGenerada: String(doc.becaCartaGenerada || "") === "1",
          porcentajePagado:
            subtotal > 0
              ? Math.min(100, (resueltoTotalMes * 100) / subtotal).toFixed(1)
              : 100,
          porcentajePagoReal:
            subtotal > 0
              ? Math.min(100, (pagosTotalMes * 100) / subtotal).toFixed(1)
              : 0,
          porcentajeDepurado:
            subtotal > 0
              ? Math.min(100, (depuradoTotalMes * 100) / subtotal).toFixed(1)
              : 0,
          isLate,
          hasRecargo: appliesLateFee,
          recargoEligible,
          recargoActivo: recargoEligible && Boolean(recargoPolicy?.activo),
          recargoServicio: false,
          recargoPorcentaje: recargoEligible ? Number(recargoPolicy?.porcentaje ?? 10) : 0,
          recargoDiaLimite: Number(recargoPolicy?.diaLimite ?? 12),
          recargoPendingSync: Boolean(recargoPolicy?.pendingSync),
          recargoManual: recargoEligible && hasRecargoManual,
          hasPayment,
          convenioActivo: Boolean(activeConvention),
          fechaLimiteRecargo: recargoEligible ? paymentDeadline : null,
          originalConceptoNombre: doc.conceptoNombre,
          isDifferentialDocument: differentialParentByDocument.has(
            Number(doc.documento),
          ),
          parentDocumento:
            differentialParentByDocument.get(Number(doc.documento)) || null,
          linkedChangePeriodoId:
            differentialPeriodByDocument.get(Number(doc.documento))?.id || null,
          historialPagos: historialPagosDelMes.map((p) => ({
            ...p,
            depurado: isDepuradoPayment(p),
            pagoOtroPlantel: isOtherCampusPayment(p),
            plantelPago: p.plantel_pago || null,
            cancelado: ["cancelada", "cancelado"].includes(
              String(p.estatus || "").trim().toLowerCase(),
            ),
          })),
        });
      }
    }

    const monthLabelFor = (mes: number, isEventual = false) =>
      isEventual ? "Cargo Único" : schoolMonthLabel(mes);
    debts.forEach((debt: any) => {
      debtRowsByDocumentMes.set(
        `${Number(debt.documento)}:${debt.mes === "ev" ? 1 : Number(debt.mes || 1)}`,
        debt,
      );
    });

    const documentTimelineById = new Map<number, any>();

    documentos.forEach((doc: any) => {
      const documentoId = Number(doc.documento);
      const isEventual = truthyFlag(doc.eventual);
      const applicableMonths = isEventual ? [1] : parseDocumentMonths(doc.plazo, doc.meses);
      const totalMonths = applicableMonths.length;
      const firstMonth = applicableMonths[0] || 1;
      const lastMonth = applicableMonths[applicableMonths.length - 1] || firstMonth;
      const docPeriods = periodsByDocument.get(documentoId) || [];
      const monthStates: any[] = [];

      for (const mes of applicableMonths) {
        const activePeriod = docPeriods.find((period) => {
          const startMes = Number(period.start_mes || 1);
          const endMes =
            period.end_mes == null
              ? Number.POSITIVE_INFINITY
              : Number(period.end_mes);
          return mes >= startMes && mes <= endMes;
        });
        const key = `${documentoId}:${mes}`;
        const debt = debtRowsByDocumentMes.get(key);
        const cancelled = activePeriod?.accion === "cancelacion";
        monthStates.push({
          mes,
          mesLabel: monthLabelFor(mes, isEventual),
          conceptoNombre: cancelled
            ? "Cancelado"
            : activePeriod?.conceptoNombre || doc.conceptoNombre,
          accion: cancelled
            ? "cancelacion"
            : activePeriod?.accion === "cambio"
              ? "cambio"
              : "original",
          periodoId: activePeriod?.id || null,
          subtotal: Number(debt?.subtotal || 0),
          pagos: Number(debt?.pagos || 0),
          saldo: Number(debt?.saldo || 0),
          hasRecargo: Boolean(debt?.hasRecargo),
          cancelled,
        });
      }

      const segments: any[] = [];
      monthStates.forEach((month) => {
        const last = segments[segments.length - 1];
        const sameSegment =
          last &&
          last.conceptoNombre === month.conceptoNombre &&
          last.accion === month.accion &&
          last.periodoId === month.periodoId &&
          last.endMes + 1 === month.mes;

        if (sameSegment) {
          last.endMes = month.mes;
          last.endLabel = month.mesLabel;
          last.months.push(month.mes);
          last.subtotal += month.subtotal;
          last.pagos += month.pagos;
          last.saldo += month.saldo;
          last.hasRecargo = last.hasRecargo || month.hasRecargo;
          return;
        }

        segments.push({
          conceptoNombre: month.conceptoNombre,
          accion: month.accion,
          periodoId: month.periodoId,
          startMes: month.mes,
          endMes: month.mes,
          startLabel: month.mesLabel,
          endLabel: month.mesLabel,
          months: [month.mes],
          subtotal: month.subtotal,
          pagos: month.pagos,
          saldo: month.saldo,
          hasRecargo: month.hasRecargo,
          cancelled: month.cancelled,
        });
      });

      const linkedDifferentials = docPeriods
        .filter((period) => Number(period.diferencial_documento || 0) > 0)
        .map((period) => {
          const differentialDocumento = Number(period.diferencial_documento);
          const differentialDebts = debts.filter(
            (debt: any) => Number(debt.documento) === differentialDocumento,
          );
          return {
            documento: differentialDocumento,
            periodoId: period.id,
            conceptoNombre:
              differentialDebts[0]?.conceptoNombre ||
              `Diferencia · ${period.conceptoNombre || doc.conceptoNombre}`,
            monto: Number(period.diferencia_monto || 0),
            pagos: differentialDebts.reduce(
              (sum: number, debt: any) => sum + Number(debt.pagos || 0),
              0,
            ),
            saldo: differentialDebts.reduce(
              (sum: number, debt: any) => sum + Number(debt.saldo || 0),
              0,
            ),
          };
        });

      documentTimelineById.set(documentoId, {
        documento: documentoId,
        conceptoNombre: doc.conceptoNombre,
        totalMonths,
        applicableMonths: isEventual ? ['ev'] : applicableMonths,
        firstMonth: isEventual ? 1 : firstMonth,
        lastMonth: isEventual ? 1 : lastMonth,
        isEventual,
        segments,
        linkedDifferentials,
        hasChanges:
          segments.some((segment) => segment.accion !== "original") ||
          linkedDifferentials.length > 0,
        subtotal: segments.reduce(
          (sum, segment) => sum + Number(segment.subtotal || 0),
          0,
        ),
        pagos: segments.reduce(
          (sum, segment) => sum + Number(segment.pagos || 0),
          0,
        ),
        saldo:
          segments.reduce(
            (sum, segment) => sum + Number(segment.saldo || 0),
            0,
          ) +
          linkedDifferentials.reduce(
            (sum, differential) => sum + Number(differential.saldo || 0),
            0,
          ),
      });
    });

    const stockPlantel = normalizePlantel(studentRef?.plantel || user.active_plantel || event.context.dbBridgeAgentId || '');
    const stockConceptIds = Array.from(new Set(debts
      .map((debt: any) => Number(debt.conceptoId || debt.concepto || 0))
      .filter((id: number) => id > 0)));
    mark('stock');
    const stockPayload = await readBestStockSnapshots({ plantel: stockPlantel, conceptoIds: stockConceptIds }, { accountRead: overrides.accountRead });
    const stockByConcept = stockMapByConceptId(stockPayload.snapshots);

    debts.forEach((debt: any) => {
      debt.documentTimeline =
        documentTimelineById.get(Number(debt.documento)) || null;
      const conceptoId = Number(debt.conceptoId || debt.concepto || 0);
      debt.stock = stockByConcept.get(conceptoId) || uncontrolledStockSnapshot(conceptoId, stockPlantel, stockPayload.source);
    });

    const uniqueDebts = dedupePaymentTargets(debts);

    if (uniqueDebts.length !== debts.length) {
      console.warn("[Payments] Se descartaron adeudos duplicados para el mismo documento/mes.", {
        matricula: normalizedMatricula,
        ciclo: cicloKey,
        received: debts.length,
        unique: uniqueDebts.length,
      });
    }

    console.info("[EstadoCuentaDebug] Estado de Cuenta DB result", {
      matricula: normalizedMatricula,
      selectedCicloRaw: ciclo,
      normalizedCicloKey: cicloKey,
      cicloQueryValues: cicloValues,
      returnedDocumentosCount: documentos.length,
      returnedReferenciasCount: pagosRows.length,
      renderedConceptosCount: uniqueDebts.length,
    });

    mark('complete');
    if (deferredRecargo.mirror) event.waitUntil(deferredRecargo.mirror());
    return uniqueDebts;
  });

export default defineEventHandler((event) => loadStudentDebts(event, { accountRead: true }));
